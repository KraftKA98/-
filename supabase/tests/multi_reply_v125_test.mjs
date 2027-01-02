// Серверные проверки v125 («Ответить на несколько») на закрытом стенде: копия структуры рабочей базы без данных пользователей.
// Запуск: STAND_DB=gimi_v125 node supabase/tests/multi_reply_v125_test.mjs
// Откат проверяется на отдельной копии базы (STAND_DB_RB, по умолчанию gimi_v125_rb): схема до миграции и после отката совпадает.
// Роли: гость, покупатель, продавец, посторонний, администратор-не-участник, владелец магазина, назначенный сотрудник,
// сотрудник без задачи «переписка», неназначенный сотрудник, убранный сотрудник, заблокированная пара, ограниченный аккаунт.
import { execFile, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const base = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres' };
const env = { ...base, PGDATABASE: process.env.STAND_DB || 'gimi_v125' };
const RB = process.env.STAND_DB_RB || (process.env.STAND_DB ? process.env.STAND_DB + '_rb' : 'gimi_v125_rb');
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const args = sql => ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql];
const admin = sql => execFileSync('psql', args(sql), { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const as = uid => uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);` : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
const fail = e => ({ error: String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] });
const parse = out => { const last = out.split('\n').filter(Boolean).pop(); try { return JSON.parse(last); } catch { return last; } };
const run = (uid, sql) => { try { return parse(admin(`${as(uid)} ${sql};`)); } catch (e) { return fail(e); } };
const together = calls => Promise.all(calls.map(([uid, sql]) => new Promise(resolve => execFile('psql', args(`${as(uid)} select pg_sleep(0.15); ${sql};`), { env, encoding: 'utf8' }, (error, stdout, stderr) => resolve(error ? fail({ stderr }) : parse(stdout.trim()))))));
const J = value => q(JSON.stringify(value)) + '::jsonb';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const section = name => console.log('\n— ' + name);
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); /* только стенд: посев не должен упираться в ограничение частоты */
const uuid = () => admin('select gen_random_uuid()');

const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
const user = name => { const id = admin(`insert into auth.users (email) values (${q('v125-' + name + '-' + stamp + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do update set display_name = excluded.display_name`); return id; };
const apiSql = (action, data = {}) => `select public.gimi_multi_reply_v125(${q(action)}, ${J(data)})`;
const api = (uid, action, data = {}) => run(uid, apiSql(action, data));
const comfort = (uid, action, data = {}) => run(uid, `select public.hochu_comfort_v54(${q(action)}, ${J(data)})`);
const team = (uid, action, data = {}) => run(uid, `select public.gimi_deal_team_v120(${q(action)}, ${J(data)})`);
const social = (uid, action, data = {}) => run(uid, `select public.hochu_social_v27(${q(action)}, ${J(data)})`);
const wish = (uid, title) => { calm(); return run(uid, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(uid)}, ${q(title)}, 'Нужен новый, с гарантией и чеком', ${q('Техника v125 ' + stamp)}, 'Екатеринбург', 70000) returning to_jsonb(id)`); };
const offer = (uid, request, text = 'Новый, гарантия год, самовывоз из магазина') => run(uid, `insert into public.offers (request_id, seller_id, price, description) values (${q(request)}, ${q(uid)}, 65000, ${q(text)}) returning to_jsonb(id)`);
const choose = (uid, offerId, text = 'Новый, гарантия год, самовывоз из магазина') => run(uid, `select to_jsonb(public.stand_select_offer(${q(offerId)}::uuid, 65000, ${q(text)})::text)`);
const license = uid => admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(uid)}, 'business', now() + interval '30 days', 'Проверка командных функций на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
const shop = (uid, name) => admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(uid)}, ${q(name)}, ${q('https://example.test/' + stamp)}, 'Екатеринбург') returning id`);
/* Обычное сообщение прежним путём (v54): так же отправляет сайт. */
const say = (uid, kind, ctx, body, extra = {}) => { const r = comfort(uid, 'send', { kind, context_id: ctx, body, token: uuid(), ...extra }); if (!r?.id) throw Error('посев сообщения: ' + JSON.stringify(r)); return r.id; };
const openDm = (uid, other) => { const r = run(uid, `select to_jsonb(public.hochu_direct_chat_open_v237(${q(other)}::uuid))`); if (typeof r !== 'string') throw Error('личный чат: ' + JSON.stringify(r)); return r; };
const count = sql => Number(admin(`select count(*) from ${sql}`));
const offerMsgs = ctx => count(`public.messages where offer_id = ${q(ctx)}`);
const dmMsgs = ctx => count(`public.hochu_direct_messages_v237 where chat_id = ${q(ctx)}`);
const bodyOf = (kind, id) => admin(`select body from public.${kind === 'direct' ? 'hochu_direct_messages_v237' : 'messages'} where id = ${q(id)}`);
const items = (ids, text = n => 'Ответ ' + n) => ids.map((id, n) => ({ id, answer: text(n + 1) }));
const denied = r => /Переписка недоступна|Войди в доступный аккаунт|permission denied/.test(r?.error || '');
const badSource = r => /Некоторые выбранные сообщения недоступны/.test(r?.error || '');
const metaOf = (uid, kind, ctx, id, extra = {}) => { const r = api(uid, 'meta', { kind, context_id: ctx, ids: [id], ...extra }); return r?.messages?.find(m => m.message_id === id) || r; };

const [buyer, seller, seller2, stranger, moder, owner, m1, m2, m3, friend, frozen] = ['buyer', 'seller', 'seller2', 'stranger', 'moder', 'owner', 'm1', 'm2', 'm3', 'friend', 'frozen'].map(user);
admin(`insert into public.hochu_admins (user_id) values (${q(moder)}) on conflict do nothing`);

(async () => {
  // ───────────────────────── 1. Доступ ─────────────────────────
  section('1. Гость, ограничения, посев');
  check('гость не может вызвать функцию', /permission denied|Войди/.test(api(null, 'limits').error || ''));
  check('гость не может отправить и прочитать', [['send', {}], ['meta', {}], ['check', {}]].every(([a, d]) => /permission denied|Войди/.test(api(null, a, d).error || '')));
  const lim = api(buyer, 'limits');
  check('ограничения сообщаются сервером: 10 сообщений, 600 и 1800 символов', lim.items === 10 && lim.answer === 600 && lim.total === 1800, lim);
  check('неизвестное действие отклоняется', /Неизвестное действие/.test(api(buyer, 'drop').error || ''));

  const W = wish(buyer, 'Ноутбук для работы'), O = offer(seller, W), O2 = offer(seller2, W);
  calm();
  const sQ = ['Есть в наличии, какой цвет нужен?', 'Доставка нужна или самовывоз?', 'Нужен ли чек на организацию?'].map(t => say(seller, 'offer', O, t));
  const bQ = ['Какая гарантия?', 'Можно ли дешевле?'].map(t => say(buyer, 'offer', O, t));
  const foreign = say(seller2, 'offer', O2, 'Сообщение из другого диалога');
  const D = openDm(buyer, friend), D2 = openDm(buyer, stranger);
  const fQ = ['Привет! Когда созвонимся?', 'Ты получил посылку?', 'Что с оплатой?'].map(t => say(friend, 'direct', D, t));
  const myDm = say(buyer, 'direct', D, 'Моё сообщение в личном чате');
  const foreignDm = say(stranger, 'direct', D2, 'Сообщение из другого личного чата');
  check('посев: переписка по предложению и личные чаты созданы', offerMsgs(O) === 5 && dmMsgs(D) === 4 && dmMsgs(D2) === 1);

  // ───────────────────────── 2. Отправка в переписке по предложению ─────────────────────────
  section('2. Переписка по предложению: один структурированный ответ');
  calm();
  const before = { msgs: offerMsgs(O), rate: count(`public.hochu_rate_events_v15 where user_id = ${q(buyer)}`), notes: count(`public.notifications where recipient_id = ${q(seller)} and title = 'Новое сообщение'`) };
  const t1 = uuid();
  const r1 = api(buyer, 'send', { kind: 'offer', context_id: O, token: t1, items: [{ id: sQ[0], answer: '  Чёрный  ' }, { id: sQ[1], answer: 'Самовывоз.\r\nЗавтра после 18:00' }, { id: sQ[2], answer: 'Да, <b>нужен</b> & "срочно"' }] });
  check('покупатель отправил ответ на три сообщения продавца', !!r1.id && r1.duplicate === false, r1);
  check('создано ровно одно сообщение', offerMsgs(O) === before.msgs + 1);
  check('в лимите частоты учтено одно сообщение', count(`public.hochu_rate_events_v15 where user_id = ${q(buyer)}`) === before.rate + 1 && count(`gimi_launch_private.rate_windows where actor = ${q(buyer)} and kind = 'message' and used = 1`) === 2);
  check('продавец получил одно уведомление прежнего вида', count(`public.notifications where recipient_id = ${q(seller)} and title = 'Новое сообщение'`) === before.notes + 1);
  const body1 = bodyOf('offer', r1.id);
  check('текст сообщения — понятный список ответов без служебной разметки', body1 === 'Ответ на 3 сообщения:\n1) Чёрный\n2) Самовывоз.\nЗавтра после 18:00\n3) Да, <b>нужен</b> & "срочно"', body1);
  check('текст сообщения не содержит цитат исходных сообщений', !/цвет нужен|самовывоз\?|организацию/.test(body1));
  const m1b = metaOf(buyer, 'offer', O, r1.id), m1s = metaOf(seller, 'offer', O, r1.id);
  check('отправитель видит пары «цитата → ответ» по порядку', m1b.items?.length === 3 && m1b.items.every((it, n) => it.pos === n + 1 && it.source?.id === sQ[n]) && m1b.items[0].source.body === 'Есть в наличии, какой цвет нужен?' && m1b.items[0].answer === 'Чёрный', m1b);
  check('получатель видит те же пары', JSON.stringify(m1s) === JSON.stringify(m1b), m1s);
  check('ответ хранится как введён (экранирует сайт при показе)', m1b.items[2].answer === 'Да, <b>нужен</b> & "срочно"' && m1b.items[1].answer === 'Самовывоз.\nЗавтра после 18:00');
  check('обычные сообщения в ответе meta не появляются', (r => r.messages?.length === 1)(api(buyer, 'meta', { kind: 'offer', context_id: O, ids: [...sQ, ...bQ, r1.id] })));
  check('ответ на одно сообщение тоже допустим', (r => !!r.id && bodyOf('offer', r.id) === 'Ответ на 1 сообщение:\n1) Год')(api(seller, 'send', { kind: 'offer', context_id: O, token: uuid(), items: [{ id: bQ[0], answer: 'Год' }] })));
  const long = sQ.concat(bQ).length;
  const sLong = say(seller, 'offer', O, 'Д'.repeat(700));
  check('длинная цитата отдаётся коротко (240 символов) с пометкой', (m => m.items[0].source.body.length === 240 && m.items[0].source.long === true)(metaOf(buyer, 'offer', O, api(buyer, 'send', { kind: 'offer', context_id: O, token: uuid(), items: [{ id: sLong, answer: 'Понял' }] }).id)), long);

  // ───────────────────────── 3. Подмена идентификаторов ─────────────────────────
  section('3. Чужие, свои, удалённые и несуществующие сообщения');
  calm();
  const n3 = offerMsgs(O), n3d = dmMsgs(D);
  const tryOffer = ids => api(buyer, 'send', { kind: 'offer', context_id: O, token: uuid(), items: items(ids) });
  check('сообщение из другого диалога по предложению отклонено', badSource(tryOffer([sQ[0], foreign])), tryOffer([foreign]));
  check('сообщение из личного чата отклонено в переписке по предложению', badSource(tryOffer([fQ[0]])));
  check('несуществующий идентификатор отклонён', badSource(tryOffer([uuid()])));
  check('собственное сообщение отклонено', badSource(tryOffer([sQ[0], bQ[0]])));
  check('продавец не может сослаться на своё сообщение как на входящее', badSource(api(seller, 'send', { kind: 'offer', context_id: O, token: uuid(), items: items([sQ[0]]) })));
  check('сообщение переписки по предложению отклонено в личном чате', badSource(api(buyer, 'send', { kind: 'direct', context_id: D, token: uuid(), items: items([sQ[0]]) })));
  check('сообщение из чужого личного чата отклонено', badSource(api(buyer, 'send', { kind: 'direct', context_id: D, token: uuid(), items: items([fQ[0], foreignDm]) })));
  check('своё сообщение в личном чате отклонено', badSource(api(buyer, 'send', { kind: 'direct', context_id: D, token: uuid(), items: items([myDm]) })));
  check('ответ сервера не различает чужое, своё и несуществующее', new Set([tryOffer([foreign]).error, tryOffer([uuid()]).error, tryOffer([bQ[0]]).error]).size === 1);
  check('после отклонённых попыток новых сообщений нет', offerMsgs(O) === n3 && dmMsgs(D) === n3d);
  const chk = api(buyer, 'check', { kind: 'offer', context_id: O, ids: [sQ[0], sQ[1], bQ[0], foreign, fQ[0]] });
  check('предварительная проверка: входящие — можно, свои и чужие — нельзя', chk.ok?.length === 2 && chk.bad?.length === 3 && chk.ok.includes(sQ[0]) && chk.bad.includes(foreign) && chk.bad.includes(bQ[0]), chk);
  check('meta не отдаёт пары по идентификатору сообщения из чужой переписки', (r => r.messages?.length === 0)(api(seller2, 'meta', { kind: 'offer', context_id: O2, ids: [r1.id] })));

  // ───────────────────────── 4. Посторонние ─────────────────────────
  section('4. Посторонний, администратор-не-участник, скрытое желание');
  for (const [who, name] of [[stranger, 'посторонний'], [moder, 'администратор, не участвующий в переписке,'], [seller2, 'продавец другого предложения']]) {
    check(name + ' не может отправить, прочитать и проверить', denied(api(who, 'send', { kind: 'offer', context_id: O, token: uuid(), items: items([sQ[0]]) })) && denied(api(who, 'meta', { kind: 'offer', context_id: O, ids: [r1.id] })) && denied(api(who, 'check', { kind: 'offer', context_id: O, ids: [sQ[0]] })));
  }
  check('посторонний не может работать с чужим личным чатом', denied(api(stranger, 'send', { kind: 'direct', context_id: D, token: uuid(), items: items([fQ[0]]) })) && denied(api(stranger, 'meta', { kind: 'direct', context_id: D, ids: [fQ[0]] })));
  check('несуществующая переписка и неизвестный тип — тот же отказ', denied(api(buyer, 'send', { kind: 'offer', context_id: uuid(), token: uuid(), items: items([sQ[0]]) })) && denied(api(buyer, 'meta', { kind: 'group', context_id: O, ids: [] })) && denied(api(buyer, 'meta', { kind: 'offer', context_id: 'не-uuid', ids: [] })));
  admin(`update public.requests set is_hidden = true where id = ${q(W)}`);
  check('по скрытому желанию отправка и чтение закрыты', denied(api(buyer, 'send', { kind: 'offer', context_id: O, token: uuid(), items: items([sQ[0]]) })) && denied(api(seller, 'meta', { kind: 'offer', context_id: O, ids: [r1.id] })));
  admin(`update public.requests set is_hidden = false where id = ${q(W)}`);
  check('после отклонённых попыток новых сообщений нет', offerMsgs(O) === n3 + 0);

  // ───────────────────────── 5. Количество и длина ─────────────────────────
  section('5. Количество, длина, пустые ответы');
  calm();
  const many = []; for (let i = 0; i < 12; i += 1) many.push(say(seller, 'offer', O, 'Вопрос номер ' + (i + 1))); calm();
  const n5 = offerMsgs(O);
  const send5 = (list, token = uuid()) => api(buyer, 'send', { kind: 'offer', context_id: O, token, items: list });
  check('11 сообщений отклонено с объяснением', /не больше чем на 10 сообщений/.test(send5(items(many.slice(0, 11))).error || ''));
  check('пустой список отклонён', /Выбери сообщения/.test(send5([]).error || '') && /Выбери сообщения/.test(api(buyer, 'send', { kind: 'offer', context_id: O, token: uuid() }).error || '') && /Выбери сообщения/.test(api(buyer, 'send', { kind: 'offer', context_id: O, token: uuid(), items: 'строка' }).error || ''));
  check('пустой ответ и ответ из пробелов отклонены', /Напиши ответ на каждое/.test(send5([{ id: many[0], answer: 'Да' }, { id: many[1], answer: '' }]).error || '') && /Напиши ответ на каждое/.test(send5([{ id: many[0], answer: ' \n\t ' }]).error || '') && /Напиши ответ на каждое/.test(send5([{ id: many[0] }]).error || ''));
  check('ответ длиннее 600 символов отклонён', /до 600 символов/.test(send5([{ id: many[0], answer: 'я'.repeat(601) }]).error || ''));
  check('общий объём больше 1800 символов отклонён', /до 1800 символов/.test(send5(items(many.slice(0, 4), () => 'я'.repeat(451))).error || ''));
  check('одно сообщение дважды отклонено', /выбрано дважды/.test(send5(items([many[0], many[0]])).error || ''));
  check('без метки отправки и с неверной меткой отклонено', /метки отправки/.test(api(buyer, 'send', { kind: 'offer', context_id: O, items: items([many[0]]) }).error || '') && /метки отправки/.test(send5(items([many[0]]), 'abc').error || ''));
  check('неверные элементы списка отклонены', /Проверь выбранные сообщения/.test(send5(['x']).error || '') && /Проверь выбранные сообщения/.test(send5([{ id: 'не-uuid', answer: 'а' }]).error || ''));
  check('после отклонённых попыток новых сообщений нет', offerMsgs(O) === n5);
  const full = send5(items(many.slice(0, 10), () => 'я'.repeat(180)));
  check('ровно 10 сообщений и ровно 1800 символов проходят', !!full.id && offerMsgs(O) === n5 + 1, full);
  check('текст такого сообщения укладывается в прежний предел 2000 символов', (b => b.length <= 2000 && b.startsWith('Ответ на 10 сообщений:\n1) я'))(bodyOf('offer', full.id)));
  check('в лимите частоты такой ответ — одно сообщение', count(`public.hochu_rate_events_v15 where user_id = ${q(buyer)}`) === 1);
  check('meta: больше 200 идентификаторов за запрос отклонено', /До 200 сообщений/.test(api(buyer, 'meta', { kind: 'offer', context_id: O, ids: Array.from({ length: 201 }, () => full.id) }).error || '') && /До 200/.test(api(buyer, 'meta', { kind: 'offer', context_id: O }).error || ''));

  // ───────────────────────── 6. Повтор и одновременные запросы ─────────────────────────
  section('6. Метка отправки: повтор, двойное нажатие, одновременные запросы');
  calm();
  const n6 = offerMsgs(O), t6 = uuid(), p6 = { kind: 'offer', context_id: O, token: t6, items: items(many.slice(0, 2)) };
  const a6 = api(buyer, 'send', p6), b6 = api(buyer, 'send', p6);
  check('повтор с той же меткой возвращает то же сообщение', !!a6.id && b6.id === a6.id && a6.duplicate === false && b6.duplicate === true, [a6, b6]);
  check('повтор не создал второе сообщение и не занял лимит', offerMsgs(O) === n6 + 1 && count(`public.hochu_rate_events_v15 where user_id = ${q(buyer)}`) === 1);
  check('та же метка с другим содержимым отклонена', /уже отправлен с другим содержимым/.test(api(buyer, 'send', { ...p6, items: items(many.slice(0, 2), n => 'Другой ' + n) }).error || '') && /уже отправлен с другим содержимым/.test(api(buyer, 'send', { ...p6, items: items(many.slice(1, 3)) }).error || ''));
  check('чужая метка не мешает другому отправителю', !!api(seller, 'send', { kind: 'offer', context_id: O, token: t6, items: items([bQ[0]]) }).id);
  const n6b = offerMsgs(O), t6b = uuid(), p6b = { kind: 'offer', context_id: O, token: t6b, items: items(many.slice(2, 5)) };
  const par = await together(Array.from({ length: 5 }, () => [buyer, apiSql('send', p6b)]));
  check('пять одновременных запросов с одной меткой — одно сообщение', par.every(r => r.id === par[0].id && !!r.id) && par.filter(r => r.duplicate === false).length === 1 && offerMsgs(O) === n6b + 1, par);
  check('после гонки пары сохранены один раз', count(`gimi_v125_private.items where message_id = ${q(par[0].id)}`) === 3 && count(`gimi_v125_private.multi where token = ${q(t6b)} and sender_id = ${q(buyer)}`) === 1);
  const n6c = offerMsgs(O);
  const par2 = await together([[buyer, apiSql('send', { kind: 'offer', context_id: O, token: uuid(), items: items(many.slice(5, 7)) })], [buyer, apiSql('send', { kind: 'offer', context_id: O, token: uuid(), items: items(many.slice(5, 7)) })]]);
  check('два одновременных запроса с разными метками — два сообщения (как у обычной отправки)', par2.every(r => !!r.id) && par2[0].id !== par2[1].id && offerMsgs(O) === n6c + 2, par2);

  // ───────────────────────── 7. Лимиты частоты ─────────────────────────
  section('7. Лимиты частоты действуют как для обычного сообщения');
  calm();
  admin(`insert into public.hochu_rate_events_v15 (user_id, kind, source_id) select ${q(buyer)}, 'message', gen_random_uuid() from generate_series(1, 60)`);
  const n7 = offerMsgs(O), multi7 = count('gimi_v125_private.multi'), r7 = send5(items(many.slice(7, 9)));
  check('при исчерпанном часовом лимите ответ отклонён', /limit exceeded|Достигнут лимит|Слишком много/i.test(r7.error || ''), r7);
  check('отклонённый по лимиту ответ ничего не создал', offerMsgs(O) === n7 && count('gimi_v125_private.multi') === multi7);
  calm();
  admin(`insert into gimi_launch_private.rate_windows (actor, kind, window_at, seconds, used) values (${q(buyer)}, 'message', to_timestamp(floor(extract(epoch from clock_timestamp()) / 60) * 60), 60, 30)`);
  check('при исчерпанном минутном окне ответ отклонён, текст ошибки понятный', /Слишком много действий/.test(send5(items(many.slice(7, 9))).error || ''));
  calm();
  check('после сброса окна тот же ответ отправляется', !!send5(items(many.slice(7, 9))).id);

  // ───────────────────────── 8. Личный чат, блокировка, ограниченный аккаунт ─────────────────────────
  section('8. Личный чат, заблокированная пара, ограниченный аккаунт');
  calm();
  const n8 = dmMsgs(D), r8 = api(buyer, 'send', { kind: 'direct', context_id: D, token: uuid(), items: [{ id: fQ[0], answer: 'Завтра в 12' }, { id: fQ[2], answer: 'Оплатил вчера' }] });
  check('ответ на два сообщения в личном чате создал одно сообщение', !!r8.id && dmMsgs(D) === n8 + 1, r8);
  check('список диалогов показывает осмысленный текст', (rows => rows.some(x => x.chat_id === D && x.last_message === 'Ответ на 2 сообщения:\n1) Завтра в 12\n2) Оплатил вчера' && Number(x.unread_count) >= 1))(run(friend, `select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.hochu_direct_inbox_v237() t`)));
  check('обе стороны личного чата видят пары', [buyer, friend].every(u => (m => m.items?.length === 2 && m.items[1].source.id === fQ[2] && m.items[1].answer === 'Оплатил вчера')(metaOf(u, 'direct', D, r8.id))));
  check('собеседник отвечает на входящие ему сообщения', !!api(friend, 'send', { kind: 'direct', context_id: D, token: uuid(), items: items([myDm, r8.id]) }).id);
  check('поиск по переписке находит текст ответа', (r => r.rows?.some(x => x.id === r8.id))(run(friend, `select public.hochu_chat_tools_v37('search', ${J({ kind: 'direct', id: D, mode: 'messages', query: 'оплатил вчера' })})`)));
  admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(friend)}, ${q(buyer)})`);
  const n8b = dmMsgs(D);
  check('заблокированная пара: отправка, чтение и проверка закрыты для обеих сторон', [buyer, friend].every(u => denied(api(u, 'send', { kind: 'direct', context_id: D, token: uuid(), items: items([u === buyer ? fQ[1] : myDm]) })) && denied(api(u, 'meta', { kind: 'direct', context_id: D, ids: [r8.id] })) && denied(api(u, 'check', { kind: 'direct', context_id: D, ids: [fQ[1]] }))) && dmMsgs(D) === n8b);
  admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(friend)} and other_id = ${q(buyer)}`);
  const WF = wish(frozen, 'Желание ограниченного'), OF = offer(seller, WF); calm();
  const fz = say(seller, 'offer', OF, 'Вопрос ограниченному покупателю'), fz2 = say(frozen, 'offer', OF, 'Вопрос продавцу от покупателя');
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(frozen)}, 'Проверка на стенде')`);
  check('ограниченный аккаунт не может отправить и прочитать', denied(api(frozen, 'send', { kind: 'offer', context_id: OF, token: uuid(), items: items([fz]) })) && denied(api(frozen, 'meta', { kind: 'offer', context_id: OF, ids: [fz] })) && denied(api(frozen, 'limits')));
  check('собеседник ограниченного аккаунта тоже не может ему ответить', denied(api(seller, 'send', { kind: 'offer', context_id: OF, token: uuid(), items: items([fz2]) })) && offerMsgs(OF) === 2);
  admin(`delete from public.hochu_suspensions where user_id = ${q(frozen)}`);
  check('после снятия ограничения отправка работает', !!api(frozen, 'send', { kind: 'offer', context_id: OF, token: uuid(), items: items([fz]) }).id);

  // ───────────────────────── 9. Удаление исходного и самого сообщения ─────────────────────────
  section('9. Удаление исходного сообщения и структурированного ответа');
  calm();
  const srcA = say(seller, 'offer', O, 'Секретный вопрос, который потом удалят'), srcB = say(seller, 'offer', O, 'Обычный вопрос');
  const t9 = uuid(), r9 = api(buyer, 'send', { kind: 'offer', context_id: O, token: t9, items: [{ id: srcA, answer: 'Ответ на секретный' }, { id: srcB, answer: 'Ответ на обычный' }] });
  admin(`delete from public.messages where id = ${q(srcA)}`);
  const m9 = metaOf(buyer, 'offer', O, r9.id), m9s = metaOf(seller, 'offer', O, r9.id);
  check('после удаления исходного сообщения цитата не отдаётся, ответ остаётся', m9.items?.length === 2 && m9.items[0].source === null && m9.items[0].answer === 'Ответ на секретный' && m9.items[1].source?.id === srcB, m9);
  check('получателю цитата удалённого сообщения тоже не отдаётся', m9s.items?.[0].source === null && !JSON.stringify(m9s).includes('Секретный вопрос'));
  check('в базе не осталось ни текста, ни идентификатора удалённого сообщения', count(`gimi_v125_private.items where source_id = ${q(srcA)}`) === 0 && !bodyOf('offer', r9.id).includes('Секретный') && admin(`select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_schema = 'gimi_v125_private' and table_name = 'items'`) === 'answer,message_id,pos,source_id');
  check('повтор с прежней меткой после удаления исходного возвращает то же сообщение', (r => r.id === r9.id && r.duplicate === true)(api(buyer, 'send', { kind: 'offer', context_id: O, token: t9, items: [{ id: srcA, answer: 'Ответ на секретный' }, { id: srcB, answer: 'Ответ на обычный' }] })));
  check('новый ответ на удалённое сообщение невозможен', badSource(api(buyer, 'send', { kind: 'offer', context_id: O, token: uuid(), items: items([srcA]) })) && api(buyer, 'check', { kind: 'offer', context_id: O, ids: [srcA, srcB] }).bad?.includes(srcA));
  admin(`delete from public.messages where id = ${q(r9.id)}`);
  check('удаление структурированного ответа убирает его пары', count(`gimi_v125_private.multi where message_id = ${q(r9.id)}`) === 0 && count(`gimi_v125_private.items where message_id = ${q(r9.id)}`) === 0 && (r => r.messages?.length === 0)(api(buyer, 'meta', { kind: 'offer', context_id: O, ids: [r9.id] })));
  const dA = say(friend, 'direct', D, 'Личный вопрос под удаление'), r9d = api(buyer, 'send', { kind: 'direct', context_id: D, token: uuid(), items: items([dA, fQ[1]]) });
  admin(`delete from public.hochu_direct_messages_v237 where id = ${q(dA)}`);
  check('личный чат: после удаления исходного цитата не отдаётся', (m => m.items?.[0].source === null && m.items[1].source?.id === fQ[1])(metaOf(friend, 'direct', D, r9d.id)));
  const gone = user('gone'), WG = wish(buyer, 'Желание для удаляемого продавца'), OG = offer(gone, WG); calm();
  const gq = say(gone, 'offer', OG, 'Вопрос от продавца, чей аккаунт удалят'), rg = api(buyer, 'send', { kind: 'offer', context_id: OG, token: uuid(), items: items([gq]) });
  let cascade = ''; try { admin(`delete from public.offers where id = ${q(OG)}`); } catch (e) { cascade = String(e.stderr || e).slice(0, 200); }
  check('удаление предложения (каскад сообщений) не оставляет связей', cascade === '' && count(`gimi_v125_private.multi where message_id = ${q(rg.id)}`) === 0 && count(`gimi_v125_private.items where source_id = ${q(gq)}`) === 0, cascade);

  // ───────────────────────── 10. Сотрудник магазина ─────────────────────────
  section('10. Сотрудник магазина (v120): назначенный, без задачи, неназначенный, убранный');
  license(owner); const S = shop(owner, 'Магазин Проверка v125');
  for (const uid of [m1, m2, m3]) { social(owner, 'team_invite', { shop_id: S, user_id: uid, role: 'manager' }); social(uid, 'team_accept', { shop_id: S, accept: true }); }
  const WS = wish(buyer, 'Монитор 27 дюймов'), OS = offer(owner, WS); choose(buyer, OS);
  const dealS = admin(`select id from public.deals where request_id = ${q(WS)}`);
  const WS2 = wish(buyer, 'Клавиатура'), OS2 = offer(owner, WS2); choose(buyer, OS2);
  const dealS2 = admin(`select id from public.deals where request_id = ${q(WS2)}`);
  calm();
  const cq = ['Когда можно забрать?', 'Есть ли кабель в комплекте?', 'Работаете в субботу?'].map(t => say(buyer, 'offer', OS, t));
  const ownMsg = say(owner, 'offer', OS, 'Сообщение владельца магазина');
  const a10 = team(owner, 'assign', { deal_id: dealS, employee_id: m1, tasks: ['chat'], expected: 0 });
  const a10b = team(owner, 'assign', { deal_id: dealS2, employee_id: m3, tasks: ['prepare'], expected: 0 });
  check('посев: сотрудник назначен на сделку с задачей «переписка»', a10.assignment?.employee_id === m1 && a10b.assignment?.employee_id === m3, [a10, a10b]);
  calm();
  const n10 = offerMsgs(OS), notes10 = count(`public.notifications where recipient_id = ${q(buyer)} and offer_id = ${q(OS)} and title = 'Новое сообщение'`);
  const t10 = uuid(), r10 = api(m1, 'send', { kind: 'offer', deal_id: dealS, token: t10, items: items(cq.slice(0, 2), n => 'Ответ сотрудника ' + n) });
  check('назначенный сотрудник отправил ответ на сообщения покупателя', !!r10.id && offerMsgs(OS) === n10 + 1 && admin(`select sender_id from public.messages where id = ${q(r10.id)}`) === m1, r10);
  check('покупатель получил одно уведомление, в лимите сотрудника одно сообщение', count(`public.notifications where recipient_id = ${q(buyer)} and offer_id = ${q(OS)} and title = 'Новое сообщение'`) === notes10 + 1 && count(`public.hochu_rate_events_v15 where user_id = ${q(m1)}`) === 1);
  check('повтор сотрудника с той же меткой не создаёт дубль', (r => r.id === r10.id && r.duplicate === true)(api(m1, 'send', { kind: 'offer', deal_id: dealS, token: t10, items: items(cq.slice(0, 2), n => 'Ответ сотрудника ' + n) })) && offerMsgs(OS) === n10 + 1);
  check('сотрудник, покупатель и владелец видят пары', [[m1, { deal_id: dealS }], [m1, { context_id: OS }], [buyer, { context_id: OS }], [owner, { context_id: OS }]].every(([u, where]) => (r => r.messages?.[0]?.items?.length === 2 && r.messages[0].items[0].source.id === cq[0])(api(u, 'meta', { kind: 'offer', ids: [r10.id], ...where }))));
  check('в диалоге сотрудника сообщение читается обычным текстом', (r => r.messages?.some(x => x.id === r10.id && x.body.startsWith('Ответ на 2 сообщения:\n1) Ответ сотрудника 1')))(team(m1, 'chat_list', { deal_id: dealS })));
  check('сотрудник не может сослаться на сообщение владельца, своё и из другой сделки', badSource(api(m1, 'send', { kind: 'offer', deal_id: dealS, token: uuid(), items: items([ownMsg]) })) && badSource(api(m1, 'send', { kind: 'offer', deal_id: dealS, token: uuid(), items: items([r10.id]) })) && badSource(api(m1, 'send', { kind: 'offer', deal_id: dealS, token: uuid(), items: items([cq[2], sQ[0]]) })));
  check('покупатель отвечает на сообщение сотрудника как на входящее', !!api(buyer, 'send', { kind: 'offer', context_id: OS, token: uuid(), items: items([r10.id, ownMsg]) }).id);
  check('владелец магазина не может сослаться на сообщение своего сотрудника', badSource(api(owner, 'send', { kind: 'offer', context_id: OS, token: uuid(), items: items([r10.id]) })) && !!api(owner, 'send', { kind: 'offer', context_id: OS, token: uuid(), items: items([cq[2]]) }).id);
  check('неназначенный сотрудник не имеет доступа', [{ deal_id: dealS }, { context_id: OS }].every(where => denied(api(m2, 'send', { kind: 'offer', token: uuid(), items: items([cq[0]]), ...where })) && denied(api(m2, 'meta', { kind: 'offer', ids: [r10.id], ...where })) && denied(api(m2, 'check', { kind: 'offer', ids: [cq[0]], ...where }))));
  check('сотрудник без задачи «переписка» не имеет доступа', denied(api(m3, 'send', { kind: 'offer', deal_id: dealS2, token: uuid(), items: items([cq[0]]) })) && denied(api(m3, 'meta', { kind: 'offer', deal_id: dealS2, ids: [] })));
  check('назначенный сотрудник не имеет доступа к другой сделке магазина', denied(api(m1, 'meta', { kind: 'offer', deal_id: dealS2, ids: [] })) && denied(api(m1, 'send', { kind: 'offer', context_id: OS2, token: uuid(), items: items([cq[0]]) })));
  admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(buyer)}, ${q(m1)})`);
  const n10b = offerMsgs(OS);
  check('сотрудник, заблокированный покупателем, отправить не может', /ограничена/.test(api(m1, 'send', { kind: 'offer', deal_id: dealS, token: uuid(), items: items([cq[2]]) }).error || '') && offerMsgs(OS) === n10b);
  admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(buyer)} and other_id = ${q(m1)}`);
  const un = team(owner, 'unassign', { deal_id: dealS, expected: a10.assignment?.id });
  const n10c = offerMsgs(OS);
  check('убранный сотрудник сразу теряет отправку, чтение и проверку', un.changed === true && denied(api(m1, 'send', { kind: 'offer', deal_id: dealS, token: uuid(), items: items([cq[2]]) })) && denied(api(m1, 'meta', { kind: 'offer', deal_id: dealS, ids: [r10.id] })) && denied(api(m1, 'check', { kind: 'offer', context_id: OS, ids: [cq[2]] })) && offerMsgs(OS) === n10c, un);
  check('убранный сотрудник не получает прежний ответ даже по своей метке', denied(api(m1, 'send', { kind: 'offer', deal_id: dealS, token: t10, items: items(cq.slice(0, 2), n => 'Ответ сотрудника ' + n) })));
  check('сообщение убранного сотрудника остаётся у покупателя и владельца с парами', [buyer, owner].every(u => metaOf(u, 'offer', OS, r10.id).items?.length === 2));

  // ───────────────────────── 11. Прежние функции ─────────────────────────
  section('11. Обычные сообщения, одиночный ответ и старые записи');
  calm();
  const plain = say(seller, 'offer', O, 'Обычное сообщение после обновления');
  const single = comfort(buyer, 'send', { kind: 'offer', context_id: O, body: 'Одиночный ответ', reply_id: plain, token: uuid() });
  const cm = comfort(buyer, 'chat_meta', { kind: 'offer', context_id: O, ids: [single.id, r1.id, plain] });
  check('обычная отправка и одиночный ответ работают как раньше', !!single.id && cm.replies?.length === 1 && cm.replies[0].message_id === single.id && cm.replies[0].message?.id === plain, cm);
  check('структурированный ответ не числится одиночным ответом', !cm.replies.some(r => r.message_id === r1.id) && count(`hochu_comfort_private.replies where message_id = ${q(r1.id)}`) === 0);
  check('на структурированный ответ можно ответить одиночным ответом и закрепить его', !!comfort(seller, 'send', { kind: 'offer', context_id: O, body: 'Спасибо', reply_id: r1.id, token: uuid() }).id && !comfort(seller, 'pin', { kind: 'offer', context_id: O, message_id: r1.id, enabled: true }).error);
  check('прямая вставка сообщения участником (старый клиент) работает', typeof run(buyer, `insert into public.messages (offer_id, sender_id, body) values (${q(O)}, ${q(buyer)}, 'Прямая вставка') returning to_jsonb(id)`) === 'string');
  check('обычная отправка в личном чате работает', typeof run(buyer, `select to_jsonb(public.hochu_direct_send_v237(${q(D)}::uuid, 'Обычное личное'))`) === 'string');
  const old = run(seller, `insert into public.messages (offer_id, sender_id, body) values (${q(O)}, ${q(seller)}, E'Ответ на 2 сообщения:\\n1) старое\\n2) похожее') returning to_jsonb(id)`);
  admin(`update public.messages set created_at = now() - interval '400 days' where id = ${q(old)}`);
  check('старое сообщение с похожим текстом остаётся обычным', (r => r.messages?.length === 0)(api(buyer, 'meta', { kind: 'offer', context_id: O, ids: [old, plain] })));
  check('участник не читает закрытые таблицы напрямую', /permission denied/.test(run(buyer, 'select count(*) from gimi_v125_private.multi').error || '') && /permission denied/.test(run(buyer, 'select count(*) from gimi_v125_private.items').error || ''));
  check('чтение сообщений участниками по-прежнему идёт через прежние политики', Number(run(buyer, `select count(*) from public.messages where offer_id = ${q(O)}`)) === offerMsgs(O) && Number(run(stranger, `select count(*) from public.messages where offer_id = ${q(O)}`)) === 0);

  // ───────────────────────── 12. Откат ─────────────────────────
  section('12. Откат на копии базы: схема до миграции и после отката совпадает');
  try {
    /* В CI второй базы нет: копию делаем сами из базы этого теста и удаляем после проверки. */
    if (process.env.STAND_DB && !process.env.STAND_DB_RB) {
      const top = sql => execFileSync('psql', ['-X', '-q', '-c', sql], { env: { ...base, PGDATABASE: 'postgres' }, stdio: ['ignore', 'pipe', 'pipe'] });
      top(`drop database if exists "${RB}"`);
      top(`create database "${RB}" template "${process.env.STAND_DB}"`);
      process.on('exit', () => top(`drop database if exists "${RB}"`));
    }
    const envRb = { ...base, PGDATABASE: RB };
    const dump = () => execFileSync('pg_dump', ['-s', '--no-owner'], { env: envRb, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).split('\n').filter(l => !/^\\(un)?restrict /.test(l)).join('\n');
    const file = f => execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', path.join(ROOT, f)], { env: envRb, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const sqlRb = sql => execFileSync('psql', args(sql), { env: envRb, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    const has = () => sqlRb(`select (select count(*) from pg_namespace where nspname = 'gimi_v125_private') || '/' || (select count(*) from pg_proc where proname = 'gimi_multi_reply_v125') || '/' || (select count(*) from pg_trigger where tgname = 'gimi_multi_v125_deleted')`);
    if (has() !== '0/0/0') file('supabase/rollback/20261222120000_gimi_multi_reply_v125_rollback.sql');
    const before = dump();
    file('supabase/migrations/20261222120000_gimi_multi_reply_v125.sql');
    check('миграция применилась на копии', has() === '1/1/2', has());
    file('supabase/migrations/20261222120000_gimi_multi_reply_v125.sql');
    check('повторное применение миграции не ломает схему', has() === '1/1/2');
    const mid = dump();
    /* Данные до отката: сообщение со связями, чтобы откат шёл не по пустым таблицам. */
    sqlRb(`insert into auth.users (email) values (${q('v125-rb-' + stamp + '@test.local')})`);
    sqlRb(`insert into gimi_v125_private.multi (message_id, kind, context_id, sender_id, token, fingerprint) select gen_random_uuid(), 'offer', gen_random_uuid(), id, gen_random_uuid(), 'x' from auth.users where email = ${q('v125-rb-' + stamp + '@test.local')}`);
    sqlRb(`insert into gimi_v125_private.items (message_id, pos, source_id, answer) select message_id, 1, gen_random_uuid(), 'ответ' from gimi_v125_private.multi`);
    file('supabase/rollback/20261222120000_gimi_multi_reply_v125_rollback.sql');
    const after = dump();
    sqlRb(`delete from auth.users where email = ${q('v125-rb-' + stamp + '@test.local')}`);
    check('после отката объектов v125 нет', has() === '0/0/0', has());
    check('схема после отката совпадает со схемой до миграции', before === after && before.length > 100000, { before: before.length, after: after.length });
    check('миграция действительно меняла схему (сравнение не пустое)', mid !== before && /gimi_multi_reply_v125/.test(mid) && !/gimi_v125_private/.test(before));
    file('supabase/rollback/20261222120000_gimi_multi_reply_v125_rollback.sql');
    check('повторный откат безопасен', has() === '0/0/0');
  } catch (e) { check('откат на копии базы выполнен', false, String(e.stderr || e).slice(0, 400)); }

  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
