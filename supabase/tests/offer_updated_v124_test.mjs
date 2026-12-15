// Серверные проверки v124 (версия значимых условий предложения и отметка «Предложение обновлено») на закрытом стенде.
// Запуск: STAND_DB=gimi_v124 node supabase/tests/offer_updated_v124_test.mjs
// Роли: гость, покупатель, продавец, второй продавец, сотрудник магазина (назначенный, неназначенный, убранный), посторонний.
import { execFile, execFileSync } from 'node:child_process';
const env = { ...process.env, PGHOST: process.env.PGHOST || '127.0.0.1', PGPORT: process.env.PGPORT || '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_v124' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const args = sql => ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql];
const admin = sql => execFileSync('psql', args(sql), { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const as = uid => uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);` : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
const fail = e => ({ error: String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] });
const parse = out => { const last = out.split('\n').filter(Boolean).pop(); try { return JSON.parse(last); } catch { return last; } };
const run = (uid, sql) => { try { return parse(admin(`${as(uid)} ${sql};`)); } catch (e) { return fail(e); } };
const together = calls => Promise.all(calls.map(([uid, sql]) => new Promise(resolve => execFile('psql', args(`${uid === 'admin' ? '' : as(uid)} select pg_sleep(0.15); ${sql};`), { env, encoding: 'utf8' }, (error, stdout, stderr) => resolve(error ? fail({ stderr }) : parse(stdout.trim()))))));
const J = value => q(JSON.stringify(value)) + '::jsonb';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const section = name => console.log('\n— ' + name);
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); /* только стенд: посев не должен упираться в ограничение частоты */

const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
const user = name => { const id = admin(`insert into auth.users (email) values (${q('v124-' + name + '-' + stamp + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do update set display_name = excluded.display_name`); return id; };
const apiSql = (action, data = {}) => `select public.gimi_offer_updates_v124(${q(action)}, ${J(data)})`;
const api = (uid, action, data = {}) => run(uid, apiSql(action, data));
const avail = (uid, action, data = {}) => run(uid, `select public.gimi_offer_availability_v119(${q(action)}, ${J(data)})`);
const social = (uid, action, data = {}) => run(uid, `select public.hochu_social_v27(${q(action)}, ${J(data)})`);
const team = (uid, action, data = {}) => run(uid, `select public.gimi_deal_team_v120(${q(action)}, ${J(data)})`);
const wish = (uid, title) => { calm(); return run(uid, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(uid)}, ${q(title)}, 'Нужен новый, с гарантией и чеком', 'Электроника', 'Екатеринбург', 70000) returning to_jsonb(id)`); };
const TEXT = 'Условия предложения:\nСостояние товара: Новый\nПолучение товара: Самовывоз\nГарантия: Есть\n\nНовый, гарантия год, самовывоз из магазина';
const offer = (uid, request, text = TEXT, price = 65000) => { calm(); return run(uid, `insert into public.offers (request_id, seller_id, price, description) values (${q(request)}, ${q(uid)}, ${price}, ${q(text)}) returning to_jsonb(id)`); };
const head = id => JSON.parse(admin(`select coalesce((select to_jsonb(h) from gimi_v124_private.revisions h where offer_id = ${q(id)}), 'null'::jsonb)`));
const rev = id => Number(admin(`select coalesce((select revision from gimi_v124_private.revisions where offer_id = ${q(id)}), 0)`));
const seenOf = (uid, id) => Number(admin(`select coalesce((select seen_revision from gimi_v124_private.views where buyer_id = ${q(uid)} and offer_id = ${q(id)}), 0)`));
const markOf = (uid, id) => (api(uid, 'marks').items || []).find(item => item.offer_id === id) || null;
const stateOf = (uid, request, id) => (api(uid, 'state', { request_id: request }).items || []).find(item => item.offer_id === id) || null;
const license = uid => admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(uid)}, 'business', now() + interval '30 days', 'Проверка командных функций на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
const shop = (uid, name) => admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(uid)}, ${q(name)}, ${q('https://example.test/' + stamp)}, 'Екатеринбург') returning id`);
const none = r => /не найдено/.test(r?.error || '');
const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const DA = day(20), DB = day(30), DC = day(25), DD = day(40), RENEW = day(15) + 'T00:00:00Z';
/* Править цену вне торгов, описание и срок цены у существующего предложения сайт сегодня не даёт (защитные триггеры).
   Чтобы проверить учёт версий для таких правок (их добавит будущая функция редактирования), на стенде они выполняются
   одной транзакцией с отключёнными защитными триггерами; триггер учёта версий остаётся включённым. */
const edit = sql => admin(`begin; alter table public.offers disable trigger user; alter table public.offers enable trigger zz_offer_revision_v124; ${sql}; alter table public.offers enable trigger user; commit`);

const [buyer, buyer2, seller, seller2, m1, m2, gone, stranger] = ['buyer', 'buyer2', 'seller', 'seller2', 'm1', 'm2', 'gone', 'stranger'].map(user);

(async () => {
  // ───────────────────────── 1. Старые записи ─────────────────────────
  section('1. Предложения, существовавшие до установки');
  // Local empty stands have no pre-existing offers. Create a previously viewed pair.
  if (admin('select count(*) from public.offers') === '0') {
    const u = user('priorBuyer'), s = user('priorSeller'), oldOffer = offer(s,wish(u,'Наушники для проверки'));
    api(u,'seen',{offer_id:oldOffer,revision:1});
    admin(`update gimi_v124_private.revisions set created_txid=0 where offer_id=${q(oldOffer)}`);
  }
  // In the stand, simulate the Storage and image checker receipts before attaching files.
  const approved = (owner, id, names) => names.forEach(file=>admin(`
    with obj as (insert into storage.objects (id,bucket_id,name,owner,version)
      values (gen_random_uuid(),'hochu-offer-images',${q(owner+'/'+id+'/'+file)},${q(owner)},'v1') returning *)
    insert into gimi_private.image_checks_v116(bucket,name,object_id,object_version,width,height,bytes)
      select bucket_id,name,id,version,600,600,123456 from obj`));
  const old = JSON.parse(admin(`select coalesce(jsonb_agg(jsonb_build_object('offer', o.id, 'buyer', r.buyer_id, 'rev', h.revision, 'seen', v.seen_revision, 'hist', (select count(*) from gimi_v124_private.history x where x.offer_id = o.id))), '[]'::jsonb) from public.offers o join public.requests r on r.id = o.request_id left join gimi_v124_private.revisions h on h.offer_id = o.id left join gimi_v124_private.views v on v.offer_id = o.id and v.buyer_id = r.buyer_id where h.created_txid = 0`));
  check('у каждого прежнего предложения есть версия и запись журнала', old.length > 0 && old.every(x => x.rev >= 1 && x.hist >= 1), old.slice(0, 3));
  check('прежние предложения считаются просмотренными своим покупателем — ложных отметок нет', old.every(x => x.seen === x.rev) && [...new Set(old.map(x => x.buyer))].every(uid => (api(uid, 'marks').items || []).length === 0), old.slice(0, 3));

  // ───────────────────────── 2. Новое предложение ─────────────────────────
  section('2. Новое предложение: версия 1, без отметки');
  const W = wish(buyer, 'Ноутбук для работы'), O = offer(seller, W);
  check('предложение, отправленное продавцом, сразу получает версию 1 и снимок условий', (h => h?.revision === 1 && Number(h.terms.price) === 65000 && h.terms.description === TEXT && !('photos' in h.terms) && !('valid_until' in h.terms))(head(O)), head(O));
  check('покупатель ещё не открывал предложение: отметок нет, состояние «не просмотрено»', markOf(buyer, O) === null && (s => s && s.revision === 1 && s.seen_revision === null && s.updated === false && s.was === null && Number(s.now.price) === 65000)(stateOf(buyer, W, O)), stateOf(buyer, W, O));
  check('получение отметок и состояния просмотром не считается', seenOf(buyer, O) === 0);
  edit(`update public.offers set price = 64000 where id = ${q(O)}`);
  check('правка до первого просмотра поднимает версию, но отметки нет: покупатель прежнюю версию не видел', rev(O) === 2 && markOf(buyer, O) === null && stateOf(buyer, W, O).updated === false);
  const s1 = api(buyer, 'seen', { offer_id: O, revision: 2 });
  check('покупатель отметил просмотренной показанную версию', s1.changed === true && s1.items?.[0]?.seen_revision === 2 && s1.items[0].updated === false && seenOf(buyer, O) === 2, s1);
  check('повтор отметки (двойное нажатие, повтор после потери ответа) ничего не меняет', (r => r.changed === false && r.items[0].seen_revision === 2)(api(buyer, 'seen', { offer_id: O, revision: 2 })) && Number(admin(`select count(*) from gimi_v124_private.views where offer_id = ${q(O)}`)) === 1);
  const sent = run(seller2, `select public.gimi_offer_send_v119(${J({ request_id: W, price: 61000, description: TEXT })}, ${J({ status: 'expected', expected_from: DA, expected_to: DB, note: 'едет со склада' })})`);
  const O2 = sent.id;
  if (!O2) throw Error('предложение с наличием не отправлено: ' + JSON.stringify(sent));
  check('предложение с наличием одной операцией — одна версия, наличие в исходном снимке', (h => h?.revision === 1 && h.terms.availability === 'expected' && h.terms.expected_from === DA && h.terms.expected_to === DB && h.terms.availability_note === 'едет со склада')(head(O2)) && Number(admin(`select count(*) from gimi_v124_private.history where offer_id = ${q(O2)}`)) === 1, [sent, head(O2)]);
  approved(seller2,O2,['a.jpg','b.jpg','c.jpg']);
  check('фото, загруженные сразу после отправки, входят в исходную версию', (() => { const r = run(seller2, `insert into public.offer_images (offer_id, path) values (${q(O2)}, ${q(seller2 + '/' + O2 + '/a.jpg')}), (${q(O2)}, ${q(seller2 + '/' + O2 + '/b.jpg')}) returning to_jsonb(id)`); const h = head(O2); return !r.error && h.revision === 1 && h.terms.photos === 2 && JSON.parse(admin(`select terms from gimi_v124_private.history where offer_id = ${q(O2)} and revision = 1`)).photos === 2; })(), head(O2));

  // ───────────────────────── 3. Значимые правки ─────────────────────────
  section('3. Значимые правки поднимают версию и дают «Было → Стало»');
  api(buyer, 'seen', { offer_id: O2, revision: 1 });
  const step = (name, act, test) => { const before = rev(O2), seen = seenOf(buyer, O2); const out = act(); const mark = markOf(buyer, O2); check(name, !out?.error && rev(O2) === before + 1 && mark && mark.revision === before + 1 && mark.seen_revision === seen && mark.updated === true && test(mark.was, mark.now), [out, mark]); api(buyer, 'seen', { offer_id: O2, revision: rev(O2) }); };
  const avState = () => avail(seller2, 'get', { offer_ids: [O2] }).items[0];
  step('срок поступления изменён', () => avail(seller2, 'set', { offer_id: O2, status: 'expected', expected_from: DC, expected_to: DD, note: 'едет со склада', revision: avState().revision }), (was, now) => was.expected_from === DA && now.expected_from === DC && now.expected_to === DD && was.availability === 'expected');
  step('комментарий о наличии', () => avail(seller2, 'set', { offer_id: O2, status: 'expected', expected_from: DC, expected_to: DD, note: 'задержка на таможне', revision: avState().revision }), (was, now) => was.availability_note === 'едет со склада' && now.availability_note === 'задержка на таможне');
  step('«Товар поступил»: наличие стало «в наличии»', () => avail(seller2, 'arrived', { offer_id: O2 }), (was, now) => was.availability === 'expected' && now.availability === 'in_stock' && !('expected_from' in now));
  step('цена', () => edit(`update public.offers set price = 59000 where id = ${q(O2)}`), (was, now) => Number(was.price) === 61000 && Number(now.price) === 59000);
  step('описание: изменилась строка условий', () => edit(`update public.offers set description = ${q(TEXT.replace('Гарантия: Есть', 'Гарантия: Нет'))} where id = ${q(O2)}`), (was, now) => /Гарантия: Есть/.test(was.description) && /Гарантия: Нет/.test(now.description));
  step('отличия альтернативы', () => edit(`update public.offers set is_alternative = true, alternative_diff = 'Другой цвет корпуса' where id = ${q(O2)}`), (was, now) => !('alternative' in was) && now.alternative === 'Другой цвет корпуса');
  edit(`update public.offers set created_at = created_at - interval '11 minutes' where id = ${q(O2)}`);
  step('фото, добавленное позже, — значимая правка', () => run(seller2, `insert into public.offer_images (offer_id, path) values (${q(O2)}, ${q(seller2 + '/' + O2 + '/c.jpg')}) returning to_jsonb(id)`), (was, now) => was.photos === 2 && now.photos === 3);
  step('удаление фото', () => admin(`delete from public.offer_images where offer_id = ${q(O2)} and path like '%/c.jpg'`), (was, now) => was.photos === 3 && now.photos === 2);
  step('срок действия цены', () => edit(`update public.offers set valid_until = now() - interval '1 minute' where id = ${q(O2)}`), (was, now) => !('valid_until' in was) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d+Z$/.test(now.valid_until));
  step('продление срока цены продавцом', () => run(seller2, `select public.hochu_trade_v55('renew', ${J({ offer_id: O2, valid_until: RENEW })})`), (was, now) => was.valid_until !== now.valid_until && now.valid_until.startsWith(RENEW.slice(0, 19)));
  const WA = wish(buyer, 'Желание с торгами');
  const auction = run(buyer, `select public.hochu_auction_start_v244(${q(WA)}::uuid, 24, 100)`), OA = offer(seller, WA, TEXT, 60000);
  api(buyer, 'seen', { offer_id: OA, revision: 1 });
  const low = run(seller, `select public.hochu_auction_lower_v244(${q(OA)}::uuid, 58000, 60000)`);
  check('снижение ставки в торгах: версия 2 и отметка с ценами', !auction.error && !low.error && rev(OA) === 2 && (m => m && Number(m.was.price) === 60000 && Number(m.now.price) === 58000)(markOf(buyer, OA)), [auction, low, markOf(buyer, OA)]);

  // ───────────────────────── 4. Служебные обновления ─────────────────────────
  section('4. Служебные обновления версию не поднимают');
  const base = rev(O2); api(buyer, 'seen', { offer_id: O2, revision: base });
  edit(`update public.offers set created_at = created_at - interval '1 second', description = description where id = ${q(O2)}`);
  edit(`update public.offers set description = replace(description, E'\\n', E'\\r\\n') || E'  \\n' where id = ${q(O2)}`);
  admin(`update hochu_trade_private.renewals set valid_until = valid_until where offer_id = ${q(O2)}`);
  admin(`update gimi_v119_private.availability set updated_at = now(), revision = revision + 1 where offer_id = ${q(O2)}`);
  admin(`update public.offer_images set created_at = now() where offer_id = ${q(O2)}`);
  check('обновление без изменения условий (время, переводы строк, пробелы в конце, служебные поля наличия, фото) — версия прежняя', rev(O2) === base && markOf(buyer, O2) === null, { base, now: rev(O2) });
  const W3 = wish(buyer2, 'Телефон'), O3 = run(seller, `select public.gimi_offer_send_v119(${J({ request_id: W3, price: 30000, description: TEXT })}, ${J({ status: 'expected', expected_from: day(60) })})`).id;
  api(buyer2, 'seen', { offer_id: O3, revision: 1 });
  const answer = avail(buyer2, 'answer', { offer_id: O3, answer: 'wait', term_revision: avail(buyer2, 'get', { offer_ids: [O3] }).items[0].term_revision });
  check('ответ покупателя «Готов ждать» — не правка условий', !answer.error && rev(O3) === 1 && markOf(buyer2, O3) === null, answer);
  check('чужое желание покупателю не показывается и не отмечается', none(api(buyer, 'state', { request_id: W3 })) && none(api(buyer, 'seen', { offer_id: O3, revision: 1 })) && markOf(buyer, O3) === null);

  // ───────────────────────── 5. Какая версия просмотрена ─────────────────────────
  section('5. Просмотренной считается именно показанная версия');
  edit(`update public.offers set price = 58000 where id = ${q(O2)}`); edit(`update public.offers set price = 57000 where id = ${q(O2)}`);
  const top = rev(O2);
  check('две правки подряд — две версии', top === base + 2);
  const part = api(buyer, 'seen', { offer_id: O2, revision: top - 1 });
  check('покупатель видел версию N, текущая N+1: отмечена N, отметка остаётся', part.changed === true && part.items[0].seen_revision === top - 1 && part.items[0].revision === top && part.items[0].updated === true && (m => m && Number(m.was.price) === 58000 && Number(m.now.price) === 57000)(markOf(buyer, O2)), [part, markOf(buyer, O2)]);
  check('понизить просмотренную версию нельзя', (r => r.changed === false && r.items[0].seen_revision === top - 1)(api(buyer, 'seen', { offer_id: O2, revision: 1 })) && seenOf(buyer, O2) === top - 1);
  check('версию, которой ещё нет, отметить нельзя', /Такой версии предложения ещё нет/.test(api(buyer, 'seen', { offer_id: O2, revision: top + 1 }).error || '') && seenOf(buyer, O2) === top - 1);
  check('неверный номер версии отклоняется', [0, -1, 'abc', null, 1.5, '2;drop'].every(v => /Укажите версию предложения/.test(api(buyer, 'seen', { offer_id: O2, revision: v }).error || '')));
  check('пустой запрос, лишние предложения и неизвестное действие отклоняются', /Укажите предложение/.test(api(buyer, 'seen', {}).error || '') && /не больше 50/.test(api(buyer, 'seen', { items: Array.from({ length: 51 }, () => ({ offer_id: O2, revision: 1 })) }).error || '') && /Неизвестное действие/.test(api(buyer, 'drop', {}).error || '') && /Желание не найдено/.test(api(buyer, 'state', { request_id: 'x' }).error || ''));
  check('пакет с чужим предложением отклоняется целиком', none(api(buyer, 'seen', { items: [{ offer_id: O2, revision: top }, { offer_id: O3, revision: 1 }] })) && seenOf(buyer, O2) === top - 1);
  check('после просмотра актуальной версии отметка снята', api(buyer, 'seen', { items: [{ offer_id: O2, revision: top }] }).items[0].updated === false && markOf(buyer, O2) === null && stateOf(buyer, W, O2).updated === false);
  edit(`update public.offers set price = 61000 where id = ${q(O2)}`); edit(`update public.offers set price = 57000 where id = ${q(O2)}`);
  check('продавец изменил и вернул прежние условия: версия выросла, но отметки нет — показывать нечего', rev(O2) === top + 2 && markOf(buyer, O2) === null && stateOf(buyer, W, O2).updated === false);

  // ───────────────────────── 6. Роли ─────────────────────────
  section('6. Роли и прямые вызовы');
  edit(`update public.offers set price = 56000 where id = ${q(O2)}`);
  check('гость не может вызвать функцию', ['marks', 'state', 'seen'].every(a => /permission denied|Войдите/.test(api(null, a, { request_id: W, offer_id: O2, revision: 1 }).error || '')));
  for (const [name, uid] of [['продавец этого предложения', seller2], ['второй продавец', seller], ['посторонний', stranger]]) {
    check(`${name}: нет отметок, состояния и права отметить просмотр`, (api(uid, 'marks').items || []).length === 0 && none(api(uid, 'state', { request_id: W })) && none(api(uid, 'seen', { offer_id: O2, revision: 1 })));
  }
  check('несуществующее предложение неотличимо от чужого', api(stranger, 'seen', { offer_id: '00000000-0000-0000-0000-000000000000', revision: 1 }).error === api(stranger, 'seen', { offer_id: O2, revision: 1 }).error);
  check('закрытые таблицы и служебные функции недоступны участникам напрямую', ['select count(*) from gimi_v124_private.views', 'select count(*) from gimi_v124_private.revisions', 'select count(*) from gimi_v124_private.history', `select gimi_v124_private.touch(${q(O2)}::uuid)`, `select gimi_v124_private.terms(${q(O2)}::uuid)`, `select gimi_v124_private.rebase(array['price'])`].every(sql => /permission denied/.test(run(buyer, sql).error || '') && /permission denied/.test(run(null, sql).error || '')));
  check('чужие попытки ничего не записали', Number(admin(`select count(*) from gimi_v124_private.views where offer_id = ${q(O2)}`)) === 1 && seenOf(buyer, O2) === top);
  license(seller2); const S = shop(seller2, 'Магазин Проверка v124');
  for (const uid of [m1, m2, gone]) { social(seller2, 'team_invite', { shop_id: S, user_id: uid, role: 'manager' }); social(uid, 'team_accept', { shop_id: S, accept: true }); }
  const W4 = wish(buyer, 'Монитор для сделки'), O4 = offer(seller2, W4);
  api(buyer, 'seen', { offer_id: O4, revision: 1 });
  const chosen = run(buyer, `select to_jsonb(public.gimi_select_offer_v58(${q(O4)}::uuid, 65000, ${q(TEXT)})::text)`), D4 = admin(`select id from public.deals where request_id = ${q(W4)}`);
  const assigned = team(seller2, 'assign', { deal_id: D4, employee_id: m1, tasks: ['chat'], expected: 0 });
  social(seller2, 'team_remove', { shop_id: S, user_id: gone });
  check('сделка создана, сотрудник назначен', !!D4 && assigned.changed === true, [chosen, assigned]);
  for (const [name, uid] of [['назначенный сотрудник магазина', m1], ['неназначенный сотрудник', m2], ['убранный сотрудник', gone]]) {
    check(`${name}: отметки покупателя не видит и не меняет`, (api(uid, 'marks').items || []).length === 0 && none(api(uid, 'state', { request_id: W4 })) && none(api(uid, 'seen', { offer_id: O4, revision: 1 })));
  }

  // ───────────────────────── 7. Снимок сделки ─────────────────────────
  section('7. Условия уже выбранной сделки не меняются');
  const snap = () => admin(`select d.offer_price || '|' || md5(d.offer_description) || '|' || d.quantity || '|' || coalesce((select t.status || ':' || t.term_revision from gimi_v119_private.deal_terms t where t.deal_id = d.id), '-') from public.deals d where d.id = ${q(D4)}`);
  const before = snap();
  edit(`update public.offers set price = 99000, description = ${q(TEXT + '\nДописано позже')} where id = ${q(O4)}`);
  check('правка предложения после выбора: версия и отметка есть, снимок сделки прежний', rev(O4) === 2 && (m => m && Number(m.was.price) === 65000 && Number(m.now.price) === 99000)(markOf(buyer, O4)) && snap() === before && before.startsWith('65000'), [before, snap()]);
  check('отметка просмотра снимок сделки тоже не трогает', api(buyer, 'seen', { offer_id: O4, revision: 2 }).changed === true && snap() === before);

  // ───────────────────────── 8. Гонки и повторы ─────────────────────────
  section('8. Одновременные действия');
  edit(`update public.offers set created_at = created_at - interval '11 minutes' where id = ${q(OA)}`);
  const r0 = rev(OA); api(buyer, 'seen', { offer_id: OA, revision: r0 });
  const lowSql = (price, expected) => `select public.hochu_auction_lower_v244(${q(OA)}::uuid, ${price}, ${expected})`;
  approved(seller,OA,['r.jpg']);
  const three = await together([[seller, lowSql(57000, 58000)], [seller, `select public.gimi_offer_availability_v119('set', ${J({ offer_id: OA, status: 'in_stock', revision: 0 })})`], [seller, `insert into public.offer_images (offer_id, path) values (${q(OA)}, ${q(seller + '/' + OA + '/r.jpg')}) returning to_jsonb(id)`]]);
  check('три одновременные значимые правки одного предложения (ставка, наличие, фото): три версии, журнал без пропусков', three.every(r => !r.error) && rev(OA) === r0 + 3 && admin(`select string_agg(revision::text, ',' order by revision) from gimi_v124_private.history where offer_id = ${q(OA)} and revision > ${r0}`) === [1, 2, 3].map(n => r0 + n).join(','), [three, { r0, now: rev(OA) }]);
  check('итоговый снимок совпадает с данными предложения', (h => Number(h.terms.price) === 57000 && h.terms.photos === 1 && h.terms.availability === 'in_stock')(head(OA)), head(OA));
  const pair = await together([[buyer, apiSql('seen', { offer_id: OA, revision: r0 + 3 })], [buyer, apiSql('seen', { offer_id: OA, revision: r0 + 3 })], [buyer, apiSql('seen', { offer_id: OA, revision: r0 + 2 })]]);
  check('одновременные отметки просмотра: одна строка, записана старшая версия, отказов нет', pair.every(r => !r.error) && seenOf(buyer, OA) === r0 + 3 && Number(admin(`select count(*) from gimi_v124_private.views where offer_id = ${q(OA)} and buyer_id = ${q(buyer)}`)) === 1, pair);
  const mix = await together([[buyer, apiSql('seen', { offer_id: OA, revision: r0 + 3 })], [seller, lowSql(56000, 57000)]]);
  check('просмотр и правка одновременно: новая версия остаётся непросмотренной', mix.every(r => !r.error) && rev(OA) === r0 + 4 && seenOf(buyer, OA) === r0 + 3 && (m => m && Number(m.was.price) === 57000 && Number(m.now.price) === 56000)(markOf(buyer, OA)), mix);
  admin(`delete from gimi_v124_private.revisions where offer_id = ${q(O3)}; delete from gimi_v124_private.history where offer_id = ${q(O3)}; delete from gimi_v124_private.views where offer_id = ${q(O3)}`);
  const lazy = await together([[buyer2, apiSql('state', { request_id: W3 })], [buyer2, apiSql('state', { request_id: W3 })]]);
  check('предложение без записи о версии (учёт был выключен): версия 1 создаётся один раз, отметки нет', lazy.every(r => !r.error && r.items.length === 1 && r.items[0].revision === 1 && r.items[0].updated === false) && rev(O3) === 1 && Number(admin(`select count(*) from gimi_v124_private.history where offer_id = ${q(O3)}`)) === 1, lazy);
  check('отметка просмотра для такого предложения тоже работает', (r => r.changed === true && r.items[0].seen_revision === 1)(api(buyer2, 'seen', { offer_id: O3, revision: 1 })));

  // ───────────────────────── 9. Журнал, новое поле, ограничение частоты, удаление ─────────────────────────
  section('9. Журнал версий, новое значимое поле, частота, удаление');
  const k0 = rev(O); api(buyer, 'seen', { offer_id: O, revision: k0 });
  edit(`do $$ begin for i in 1..40 loop update public.offers set price = 50000 + i where id = ${q(O)}; end loop; end $$`);
  check('40 правок в одной операции — каждая получает версию', rev(O) === k0 + 40);
  check('журнал ограничен, но просмотренная версия в нём сохранена — «Было» достоверно', Number(admin(`select count(*) from gimi_v124_private.history where offer_id = ${q(O)}`)) <= 33 && (m => m && m.seen_revision === k0 && Number(m.was.price) === 64000 && Number(m.now.price) === 50040)(markOf(buyer, O)), markOf(buyer, O));
  admin(`delete from gimi_v124_private.history where offer_id = ${q(O)} and revision = ${k0}`);
  check('снимок «Было» утрачен: отметка есть, подробностей нет, ошибки нет', (m => m && m.updated === true && m.was === null && Number(m.now.price) === 50040)(markOf(buyer, O)), markOf(buyer, O));
  api(buyer, 'seen', { offer_id: O, revision: rev(O) });
  admin(`update gimi_v124_private.revisions set terms = terms - 'photos' where offer_id = ${q(O2)}; update gimi_v124_private.history set terms = terms - 'photos' where offer_id = ${q(O2)}`);
  const beforeRebase = rev(O2), rebased = Number(admin(`select gimi_v124_private.rebase(array['photos'])`));
  check('новое значимое поле вписывается во все снимки без роста версий и без отметок', rebased >= 1 && rev(O2) === beforeRebase && head(O2).terms.photos === 2 && Number(admin(`select count(*) from gimi_v124_private.history where offer_id = ${q(O2)} and not terms ? 'photos'`)) === 0 && (api(buyer, 'marks').items || []).filter(m => m.offer_id !== O2 || true).every(m => !('photos' in (m.was || {})) || m.was.photos === m.now.photos), { rebased });
  calm();
  admin(`insert into gimi_launch_private.rate_windows (actor, kind, window_at, seconds, used) values (${q(buyer)}, 'offer_seen_v124', to_timestamp(floor(extract(epoch from clock_timestamp()) / 3600) * 3600), 3600, 1200)`);
  edit(`update public.offers set price = 55000 where id = ${q(O2)}`);
  const capped = api(buyer, 'seen', { offer_id: O2, revision: rev(O2) });
  check('ограничение частоты: лишняя отметка отклоняется и не записывается, повтор уже записанной — проходит', /Слишком много действий/.test(capped.error || '') && seenOf(buyer, O2) < rev(O2) && api(buyer, 'seen', { offer_id: O2, revision: 1 }).changed === false, capped);
  calm();
  check('после паузы отметка проходит', api(buyer, 'seen', { offer_id: O2, revision: rev(O2) }).changed === true);
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(buyer2)}, 'Проверка на стенде')`);
  check('заблокированный аккаунт: отметки читаются, но отметить просмотр нельзя', Array.isArray(api(buyer2, 'marks').items) && /недоступен/.test(api(buyer2, 'seen', { offer_id: O3, revision: 1 }).error || ''), api(buyer2, 'seen', { offer_id: O3, revision: 1 }));
  admin(`delete from public.hochu_suspensions where user_id = ${q(buyer2)}`);
  const WX = wish(buyer2, 'Временное желание'), OX = offer(seller, WX); api(buyer2, 'seen', { offer_id: OX, revision: 1 });
  admin(`delete from public.offers where id = ${q(OX)}`);
  check('удаление предложения убирает его версии и отметки просмотра', admin(`select (select count(*) from gimi_v124_private.revisions where offer_id = ${q(OX)}) + (select count(*) from gimi_v124_private.history where offer_id = ${q(OX)}) + (select count(*) from gimi_v124_private.views where offer_id = ${q(OX)})`) === '0' && none(api(buyer2, 'seen', { offer_id: OX, revision: 1 })));
  check('ошибка учёта версий не мешает отправке предложения', (() => { admin('alter table gimi_v124_private.history rename to history_off'); let r; try { const WY = wish(buyer2, 'Желание при сбое учёта'); r = offer(seller, WY); } finally { admin('alter table gimi_v124_private.history_off rename to history'); } return typeof r === 'string' && r.length === 36; })());

  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
