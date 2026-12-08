// Серверные проверки v119 (наличие в предложении) на закрытом стенде: локальная копия структуры рабочей базы без данных пользователей.
// Запуск: STAND_DB=gimi_v117_b node supabase/tests/availability_v119_test.mjs
// Роли: гость, покупатель (автор желания), продавец, второй продавец, посторонний.
import { execFile, execFileSync } from 'node:child_process';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_v117_b' };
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
const check = (name, ok, detail = '') => { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const section = name => console.log('\n— ' + name);

const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
const user = name => { const id = admin(`insert into auth.users (email) values (${q('v119-' + name + '-' + stamp + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do nothing`); return id; };
const wish = (uid, title = 'Смартфон для проверки наличия') => run(uid, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(uid)}, ${q(title)}, 'Нужен новый, с гарантией и чеком', ${q('Смартфоны v119 ' + stamp)}, 'Екатеринбург', 70000) returning to_jsonb(id)`);
const api = (uid, action, data = {}) => run(uid, `select public.gimi_offer_availability_v119(${q(action)}, ${J(data)})`);
const send = (uid, request, availability, extra = {}) => run(uid, `select public.gimi_offer_send_v119(${J({ request_id: request, price: 65000, valid_until: null, description: 'Условия предложения:\nНаличие: Ожидается поставка\n\nНовый, гарантия год', ...extra })}, ${availability ? J(availability) : 'null'})`);
const plain = (uid, request) => run(uid, `insert into public.offers (request_id, seller_id, price, description) values (${q(request)}, ${q(uid)}, 64000, 'Есть в наличии, новый, гарантия год') returning to_jsonb(id)`);
const one = (uid, offer) => api(uid, 'get', { offer_ids: [offer] }).items?.[0] || null;
const notes = (uid, offer) => JSON.parse(admin(`select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'body', body, 'read', read_at is not null, 'request_id', request_id) order by created_at, id), '[]') from public.notifications where recipient_id = ${q(uid)} and offer_id = ${q(offer)} and title not like 'Новое предложение%'`));
const day = shift => admin(`select (gimi_v119_private.today() + ${shift})::text`);
const offerCount = request => Number(admin(`select count(*) from public.offers where request_id = ${q(request)}`));

const [buyer, seller, seller2, stranger, buyer2, buyer3] = ['buyer', 'seller', 'seller2', 'stranger', 'buyer2', 'buyer3'].map(user);
const W = wish(buyer);
const D5 = day(5), D9 = day(9), D12 = day(12), D20 = day(20);

(async () => {
  // ───────────────────────── 1. Отправка предложения с наличием ─────────────────────────
  section('1. Предложение с наличием одной операцией');
  check('гость не может вызвать функции', /permission denied|Войдите/.test(api(null, 'get', { offer_ids: [] }).error || '') && /permission denied|Войдите/.test(send(null, W, { status: 'in_stock' }).error || ''));
  const before = offerCount(W);
  check('прошедшая дата отклоняется, предложение при этом не создаётся', /уже прошла/.test(send(seller, W, { status: 'expected', expected_from: day(-3) }).error || '') && offerCount(W) === before);
  check('конец периода раньше начала отклоняется', /раньше начала/.test(send(seller, W, { status: 'expected', expected_from: D9, expected_to: D5 }).error || '') && offerCount(W) === before);
  check('несуществующая дата отклоняется, а не подменяется', /Некорректная дата/.test(send(seller, W, { status: 'expected', expected_from: '2027-02-31' }).error || ''));
  check('дата в произвольном виде отклоняется', /Некорректная дата/.test(send(seller, W, { status: 'expected', expected_from: '20.12.2026' }).error || ''));
  check('«ожидается» без даты отклоняется', /Укажите предполагаемую дату/.test(send(seller, W, { status: 'expected' }).error || ''));
  check('дата дальше чем через год отклоняется', /не позже чем через год/.test(send(seller, W, { status: 'expected', expected_from: day(400) }).error || ''));
  check('неизвестное наличие отклоняется', /Укажите наличие/.test(send(seller, W, { status: 'soon' }).error || ''));
  check('комментарий длиннее 300 символов отклоняется', /не длиннее 300/.test(send(seller, W, { status: 'to_order', note: 'я'.repeat(301) }).error || '') && offerCount(W) === before);
  const sent = send(seller, W, { status: 'expected', expected_from: D5, expected_to: D9, note: '  Едет   со склада поставщика ' });
  const O = sent.id;
  check('предложение с ожидаемым поступлением сохранено', typeof O === 'string' && offerCount(W) === before + 1, sent);
  const s1 = one(buyer, O);
  check('покупатель видит наличие, период, комментарий; пробелы в комментарии нормализованы', s1?.role === 'buyer' && s1.status === 'expected' && s1.expected_from === D5 && s1.expected_to === D9 && s1.note === 'Едет со склада поставщика' && s1.active === true && s1.overdue === false && s1.revision === 1 && s1.term_revision === 1, s1);
  check('продавец видит то же и свою роль', one(seller, O)?.role === 'seller' && one(seller, O).status === 'expected');
  check('при создании вместе с предложением отдельного уведомления о наличии нет', notes(buyer, O).length === 0, notes(buyer, O));
  check('повторная отправка предложения тем же продавцом отклоняется прежней защитой от дублей', /duplicate|уже|unique/i.test(send(seller, W, { status: 'in_stock' }).error || '') && offerCount(W) === before + 1);
  const single = send(seller2, wish(buyer2, 'Одна дата'), { status: 'expected', expected_from: D5, expected_to: D5 });
  check('период из одной даты хранится как одна дата', one(seller2, single.id)?.expected_to === null && one(seller2, single.id)?.expected_from === D5, single);

  // ───────────────────────── 2. Старые предложения и доступ ─────────────────────────
  section('2. Старые предложения и права доступа');
  const O2 = plain(seller2, W);
  const old = one(buyer, O2);
  check('старое предложение без данных: нейтральное состояние, без ошибок', old?.status === null && old.revision === 0 && old.overdue === false && old.answer === null && Array.isArray(old.history) && old.history.length === 0, old);
  check('посторонний не получает данные о наличии', api(stranger, 'get', { offer_ids: [O, O2] }).items?.length === 0);
  check('продавец не видит наличие чужого предложения', api(seller2, 'get', { offer_ids: [O] }).items?.length === 0);
  const byRequest = api(buyer, 'get', { request_id: W }).items || [];
  check('автор желания получает наличие всех предложений по желанию', byRequest.length === 2 && byRequest.every(i => i.role === 'buyer'), byRequest);
  check('продавец по желанию получает только своё предложение', (api(seller2, 'get', { request_id: W }).items || []).map(i => i.offer_id).join() === O2);
  check('посторонний по желанию не получает ничего', api(stranger, 'get', { request_id: W }).items?.length === 0);
  check('некорректные идентификаторы не приводят к ошибке сервера', api(buyer, 'get', { offer_ids: ['x', null, 12] }).items?.length === 0 && api(buyer, 'get', { request_id: 'x' }).items?.length === 0);
  check('закрытые таблицы недоступны напрямую', /permission denied/.test(run(buyer, `select count(*) from gimi_v119_private.availability`).error || '') && /permission denied/.test(run(seller, `update gimi_v119_private.wait_answers set answer = 'wait'`).error || ''));
  check('покупатель не может менять наличие', /не найдено/.test(api(buyer, 'set', { offer_id: O, status: 'in_stock' }).error || ''));
  check('посторонний и чужой продавец не могут менять наличие', /не найдено/.test(api(stranger, 'set', { offer_id: O, status: 'in_stock' }).error || '') && /не найдено/.test(api(seller2, 'arrived', { offer_id: O }).error || ''));
  check('продавец и посторонний не могут отвечать за покупателя', /не найдено/.test(api(seller, 'answer', { offer_id: O, answer: 'wait', term_revision: 1 }).error || '') && /не найдено/.test(api(stranger, 'answer', { offer_id: O, answer: 'wait', term_revision: 1 }).error || ''));
  check('неизвестное действие отклоняется', /Неизвестное действие/.test(api(buyer, 'drop', {}).error || ''));

  // ───────────────────────── 3. Ответ покупателя ─────────────────────────
  section('3. «Готов ждать» и «Нужен раньше»');
  check('ответ по старому предложению без данных невозможен', /только для товара, который ожидается/.test(api(buyer, 'answer', { offer_id: O2, answer: 'wait', term_revision: 0 }).error || ''));
  check('ответ с устаревшей версией срока отклоняется', /Срок изменился/.test(api(buyer, 'answer', { offer_id: O, answer: 'wait', term_revision: 7 }).error || ''));
  check('неизвестный ответ отклоняется', /Выберите ответ/.test(api(buyer, 'answer', { offer_id: O, answer: 'maybe', term_revision: 1 }).error || ''));
  const w1 = api(buyer, 'answer', { offer_id: O, answer: 'wait', term_revision: 1 });
  check('«Готов ждать» сохраняется', w1.changed === true && w1.answer?.answer === 'wait' && w1.answer.stale === false, w1);
  check('«Готов ждать» не выбирает продавца и не закрывает желание', admin(`select count(*) from public.deals where request_id = ${q(W)}`) === '0' && admin(`select status from public.requests where id = ${q(W)}`) === 'open');
  check('продавец видит ответ покупателя', one(seller, O)?.answer?.answer === 'wait');
  let sn = notes(seller, O);
  check('продавец получил одно уведомление со ссылкой на предложение и желание', sn.length === 1 && sn[0].title === 'Покупатель готов ждать' && sn[0].request_id === W && /не выбор продавца/.test(sn[0].body), sn);
  const w1b = api(buyer, 'answer', { offer_id: O, answer: 'wait', term_revision: 1 });
  check('повтор того же ответа ничего не меняет и не создаёт уведомлений', w1b.changed === false && notes(seller, O).length === 1, w1b);
  const pair = await together([[buyer, `select public.gimi_offer_availability_v119('answer', ${J({ offer_id: O, answer: 'sooner', term_revision: 1 })})`], [buyer, `select public.gimi_offer_availability_v119('answer', ${J({ offer_id: O, answer: 'sooner', term_revision: 1 })})`]]);
  sn = notes(seller, O);
  check('два одновременных одинаковых ответа: одно изменение, непрочитанное уведомление обновлено, а не продублировано', pair.filter(r => r.changed === true).length === 1 && pair.filter(r => r.changed === false).length === 1 && sn.length === 1 && sn[0].title === 'Покупателю нужно раньше', [pair.map(r => r.changed ?? r.error), sn]);
  admin(`update public.notifications set read_at = now() where recipient_id = ${q(seller)} and offer_id = ${q(O)}`);
  api(buyer, 'answer', { offer_id: O, answer: 'wait', term_revision: 1 });
  sn = notes(seller, O);
  check('после прочтения прежнего уведомления новое изменение ответа приходит новым уведомлением', sn.length === 2 && sn[1].title === 'Покупатель готов ждать' && sn[1].read === false, sn);

  // ───────────────────────── 4. Продавец меняет срок ─────────────────────────
  section('4. Изменение срока и подтверждение покупателем');
  check('правка с устаревшей версией отклоняется', /уже изменено/.test(api(seller, 'set', { offer_id: O, status: 'expected', expected_from: D12, revision: 9 }).error || ''));
  const c1 = api(seller, 'set', { offer_id: O, status: 'expected', expected_from: D12, expected_to: D20, note: 'Едет со склада поставщика', revision: 1 });
  check('продавец изменил срок: новая версия срока', c1.changed === true && c1.revision === 2 && c1.term_revision === 2 && c1.expected_from === D12 && c1.expected_to === D20, c1);
  let bn = notes(buyer, O);
  check('покупатель получил одно уведомление об изменении срока: новый срок и прежний', bn.length === 1 && bn[0].title === 'Продавец изменил срок поступления' && /было: сейчас нет, ожидается/.test(bn[0].body) && bn[0].request_id === W, bn);
  const c1b = api(seller, 'set', { offer_id: O, status: 'expected', expected_from: D12, expected_to: D20, note: 'Едет со склада поставщика', revision: 1 });
  check('повтор того же запроса после обрыва связи: без новой версии и без второго уведомления', c1b.changed === false && c1b.revision === 2 && notes(buyer, O).length === 1, c1b);
  const st = one(buyer, O);
  check('прежний ответ «Готов ждать» помечен устаревшим, видны прежние даты', st.answer?.stale === true && st.answer.previous?.expected_from === D5 && st.answer.previous?.expected_to === D9, st.answer);
  check('подтверждение со старой версией срока отклоняется', /Срок изменился/.test(api(buyer, 'answer', { offer_id: O, answer: 'wait', term_revision: 1 }).error || ''));
  const w2 = api(buyer, 'answer', { offer_id: O, answer: 'wait', term_revision: 2 });
  check('покупатель подтвердил ожидание на новый срок', w2.changed === true && w2.answer.stale === false && w2.answer.term_revision === 2, w2);
  const c2 = api(seller, 'set', { offer_id: O, status: 'expected', expected_from: D12, expected_to: D20, note: 'Уже на таможне', revision: 2 });
  check('изменение только комментария: срок прежний, ответ остаётся действительным, уведомления нет', c2.changed === true && c2.revision === 3 && c2.term_revision === 2 && one(buyer, O).answer.stale === false && notes(buyer, O).length === 1, c2);
  const race = await together([[seller, `select public.gimi_offer_availability_v119('set', ${J({ offer_id: O, status: 'expected', expected_from: D9, revision: 3 })})`], [seller, `select public.gimi_offer_availability_v119('set', ${J({ offer_id: O, status: 'expected', expected_from: D20, revision: 3 })})`]]);
  check('две одновременные разные правки: одна сохранена, вторая получает отказ «уже изменено»', race.filter(r => r.changed === true).length === 1 && race.filter(r => /уже изменено/.test(r.error || '')).length === 1, race.map(r => r.changed ?? r.error));
  check('история хранит значимые изменения по порядку', (() => { const h = one(seller, O).history; return h.length === 4 && h.map(x => x.kind).join() === 'term,note,term,created' && h[3].expected_from === D5; })(), one(seller, O).history);
  bn = notes(buyer, O);
  check('непрочитанное уведомление покупателя обновлено под последний срок, дублей нет', bn.length === 1, bn);

  // ───────────────────────── 5. Срок прошёл ─────────────────────────
  section('5. Срок поступления прошёл');
  admin(`alter table gimi_v119_private.availability disable trigger all; update gimi_v119_private.availability set expected_from = gimi_v119_private.today() - 4, expected_to = gimi_v119_private.today() - 1 where offer_id = ${q(O)}; alter table gimi_v119_private.availability enable trigger all`);
  const late = one(buyer, O);
  check('после даты состояние помечено «требует уточнения»', late.overdue === true && late.status === 'expected', late);
  check('пока срок не уточнён, ответ покупателя не принимается', /Срок поступления прошёл/.test(api(buyer, 'answer', { offer_id: O, answer: 'sooner', term_revision: late.term_revision }).error || ''));
  const fix = api(seller, 'set', { offer_id: O, status: 'expected', expected_from: D9, revision: late.revision });
  check('продавец обновил дату — отметка снята', fix.changed === true && fix.overdue === false && fix.expected_to === null, fix);

  // ───────────────────────── 6. Товар поступил ─────────────────────────
  section('6. Товар поступил');
  admin(`update public.notifications set read_at = now() where recipient_id = ${q(buyer)} and offer_id = ${q(O)}`);
  const ar = api(seller, 'arrived', { offer_id: O });
  check('продавец отметил поступление: «в наличии», даты сняты, время поступления записано', ar.changed === true && ar.status === 'in_stock' && ar.expected_from === null && !!ar.arrived_at, ar);
  bn = notes(buyer, O);
  check('покупатель получил уведомление о поступлении', bn.length === 2 && bn[1].title === 'Товар поступил к продавцу' && bn[1].read === false, bn);
  const ar2 = api(seller, 'arrived', { offer_id: O });
  check('повторная отметка ничего не меняет и не шлёт уведомление', ar2.changed === false && notes(buyer, O).length === 2, ar2);
  check('после поступления ответ «ждать / раньше» больше не принимается', /только для товара, который ожидается/.test(api(buyer, 'answer', { offer_id: O, answer: 'wait', term_revision: ar.term_revision }).error || ''));
  check('отметить поступление для «под заказ» нельзя', (() => { const x = send(seller, wish(buyer2, 'Под заказ'), { status: 'to_order' }); return /только для ожидаемого/.test(api(seller, 'arrived', { offer_id: x.id }).error || ''); })());

  // ───────────────────────── 7. Настройки, блокировки, ограничения ─────────────────────────
  section('7. Настройки уведомлений, блокировки, ограничения');
  const W3 = wish(buyer, 'Желание с выключенными уведомлениями');
  const O3 = send(seller, W3, { status: 'expected', expected_from: D5 }).id;
  admin(`insert into hochu_guidance_private.offer_watches (request_id, buyer_id, enabled) values (${q(W3)}, ${q(buyer)}, false)`);
  const quiet = api(seller, 'set', { offer_id: O3, status: 'expected', expected_from: D9, revision: 1 });
  check('покупатель отключил уведомления о предложениях по желанию — изменение сохранено, уведомления нет', quiet.changed === true && notes(buyer, O3).length === 0, [quiet, notes(buyer, O3)]);
  const W4 = wish(buyer, 'Желание с блокировкой');
  const O4 = send(seller2, W4, { status: 'expected', expected_from: D5 }).id;
  admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(buyer)}, ${q(seller2)})`);
  const blocked = api(seller2, 'set', { offer_id: O4, status: 'expected', expected_from: D9, revision: 1 });
  check('при блокировке между сторонами уведомление не создаётся', (blocked.changed === true || !!blocked.error) && notes(buyer, O4).length === 0, [blocked, notes(buyer, O4)]);
  admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(buyer)}`);
  const W5 = wish(buyer2, 'Давнее предложение');
  const O5 = plain(seller, W5);
  admin(`alter table public.offers disable trigger user; update public.offers set created_at = now() - interval '2 days' where id = ${q(O5)}; alter table public.offers enable trigger user`);
  const lateSet = api(seller, 'set', { offer_id: O5, status: 'expected', expected_from: D5, revision: 0 });
  check('продавец дополнил давно отправленное предложение — покупатель получает уведомление «указал наличие»', lateSet.changed === true && notes(buyer2, O5).length === 1 && notes(buyer2, O5)[0].title === 'Продавец указал наличие', [lateSet, notes(buyer2, O5)]);
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(seller2)}, 'проверка v119')`);
  check('приостановленный аккаунт не может менять наличие', /недоступен/.test(api(seller2, 'set', { offer_id: O2, status: 'in_stock', revision: 0 }).error || ''));
  admin(`delete from public.hochu_suspensions where user_id = ${q(seller2)}`);
  admin(`insert into gimi_launch_private.rate_windows (actor, kind, window_at, seconds, used) values (${q(seller2)}, 'avail_v119', to_timestamp(floor(extract(epoch from clock_timestamp()) / 3600) * 3600), 3600, 40) on conflict (actor, kind, seconds, window_at) do update set used = 40`);
  check('ограничение частоты правок действует', /Слишком много действий/.test(api(seller2, 'set', { offer_id: O2, status: 'in_stock', revision: 0 }).error || ''));
  admin(`delete from gimi_launch_private.rate_windows where actor = ${q(seller2)} and kind = 'avail_v119'`);

  // ───────────────────────── 8. Сделка и неактуальные предложения ─────────────────────────
  section('8. Выбор продавца, снимок условий, закрытые желания');
  const W6 = wish(buyer3, 'Желание для сделки');
  const O6 = send(seller, W6, { status: 'expected', expected_from: D5, expected_to: D9 }, { description: 'Новый, гарантия год, привезу сам' }).id;
  const O7 = send(seller2, W6, { status: 'in_stock' }, { description: 'Есть в наличии, новый' }).id;
  api(buyer3, 'answer', { offer_id: O6, answer: 'wait', term_revision: 1 });
  const sel = run(buyer3, `select to_jsonb(public.gimi_select_offer_v58(${q(O6)}::uuid, 65000, 'Новый, гарантия год, привезу сам')::text)`);
  const deal = admin(`select id from public.deals where request_id = ${q(W6)}`);
  check('покупатель отдельно выбрал продавца — появилась сделка', !!deal && !sel?.error, sel);
  check('в сделке сохранён снимок наличия на момент выбора', admin(`select status || '|' || expected_from || '|' || expected_to from gimi_v119_private.deal_terms where deal_id = ${q(deal)}`) === `expected|${D5}|${D9}`);
  const inDeal = api(seller, 'set', { offer_id: O6, status: 'expected', expected_from: D12, revision: 1 });
  const after = one(buyer3, O6);
  check('во время сделки продавец может уточнить срок; согласованное при выборе значение сохраняется рядом', inDeal.changed === true && after.expected_from === D12 && after.agreed?.expected_from === D5 && after.agreed?.expected_to === D9 && after.answer?.stale === true, after);
  check('предложение проигравшего продавца неактуально: правка отклоняется, чтение работает', /неактуально/.test(api(seller2, 'set', { offer_id: O7, status: 'to_order', revision: 1 }).error || '') && one(seller2, O7)?.active === false && one(seller2, O7).status === 'in_stock');
  run(buyer, `select public.hochu_request_set_status_v220(${q(W)}::uuid, 'closed')`);
  check('после закрытия желания правки и ответы отклоняются, данные читаются', /неактуально/.test(api(seller, 'set', { offer_id: O, status: 'to_order', revision: one(seller, O).revision }).error || '') && one(buyer, O)?.active === false, one(buyer, O));
  admin(`delete from public.offers where id = ${q(O3)}`);
  check('удаление предложения удаляет его наличие и историю', admin(`select (select count(*) from gimi_v119_private.availability where offer_id = ${q(O3)}) + (select count(*) from gimi_v119_private.availability_history where offer_id = ${q(O3)}) + (select count(*) from gimi_v119_private.notices where offer_id = ${q(O3)})`) === '0');

  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
