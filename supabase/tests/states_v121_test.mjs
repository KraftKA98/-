// Серверные проверки v121 (состояния для статусов ожидания) на закрытом стенде: локальная копия структуры рабочей базы без данных пользователей.
// Запуск: STAND_DB=gimi_v121 node supabase/tests/states_v121_test.mjs
// Роли: гость, покупатель, продавец, второй продавец, посторонний, приостановленный аккаунт.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const { dealState, dealBlocked } = createRequire(import.meta.url)('../../clarity-v121.js');
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_v121' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const args = sql => ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql];
const admin = sql => execFileSync('psql', args(sql), { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const as = uid => uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);` : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
const fail = e => ({ error: String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] });
const parse = out => { const last = out.split('\n').filter(Boolean).pop(); try { return JSON.parse(last); } catch { return last; } };
const run = (uid, sql) => { try { return parse(admin(`${as(uid)} ${sql};`)); } catch (e) { return fail(e); } };
const J = value => q(JSON.stringify(value)) + '::jsonb';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const section = name => console.log('\n— ' + name);

const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} };
const user = name => { const id = admin(`insert into auth.users (email) values (${q('v121-' + name + '-' + stamp + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do nothing`); return id; };
const wish = (uid, title) => { calm(); return admin(`${as(uid)} insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(uid)}, ${q(title)}, 'Нужен новый, с гарантией и чеком', 'Электроника', 'Екатеринбург', 70000) returning id;`).split('\n').pop(); };
const TERMS = 'Новый, гарантия год, самовывоз из магазина';
const offer = (uid, request, price = 65000) => admin(`${as(uid)} insert into public.offers (request_id, seller_id, price, description) values (${q(request)}, ${q(uid)}, ${price}, ${q(TERMS)}) returning id;`).split('\n').pop();
const say = (uid, offerId, text) => admin(`${as(uid)} insert into public.messages (offer_id, sender_id, body) values (${q(offerId)}, ${q(uid)}, ${q(text)}) returning id;`).split('\n').pop();
const choose = (uid, offerId) => run(uid, `select public.stand_select_offer(${q(offerId)}, 65000, ${q(TERMS)})`);
const dealOf = request => admin(`select id from public.deals where request_id = ${q(request)}`);
const step = (uid, deal, name) => run(uid, `select public.hochu_workspace_v25('deal_step', ${J({ deal_id: deal, step: name, revision: Number(admin(`select revision from hochu_workspace_private.flow where deal_id = ${q(deal)}`)) })})`);
const states = uid => run(uid, 'select public.gimi_states_v121()');
const dealRow = (uid, deal) => (states(uid).deals || []).find(d => d.deal_id === deal) || null;
const offerRow = (uid, id) => (states(uid).offers || []).find(o => o.offer_id === id) || null;
const day = shift => admin(`select (gimi_v119_private.today() + ${shift})::text`);
const counts = () => admin(`select (select count(*) from public.deals) || '|' || (select count(*) from public.offers) || '|' || (select count(*) from public.messages) || '|' || (select count(*) from public.notifications) || '|' || (select count(*) from hochu_workspace_private.flow) || '|' || (select coalesce(sum(revision), 0) from hochu_workspace_private.flow)`);

const [buyer, seller, seller2, stranger, paused] = ['buyer', 'seller', 'seller2', 'stranger', 'paused'].map(user);

// ───────────────────────── 1. Права ─────────────────────────
section('1. Права на чтение состояний');
check('гость не может вызвать функцию', /permission denied/.test(states(null).error || ''), states(null));
const decl = admin(`select provolatile::text || '|' || prosecdef::text || '|' || array_to_string(proconfig, ',') from pg_proc where proname = 'gimi_states_v121'`);
check('функция только читает: объявлена stable, security definer, с пустым search_path', decl === 's|true|search_path=""', decl);
check('права: anon — нет, authenticated — есть, public — нет', admin(`select has_function_privilege('anon', 'public.gimi_states_v121()', 'execute')::text || '|' || has_function_privilege('authenticated', 'public.gimi_states_v121()', 'execute')::text || '|' || (select count(*) from pg_proc p, aclexplode(p.proacl) a where p.proname = 'gimi_states_v121' and a.grantee = 0)`) === 'false|true|0');
const empty = states(stranger);
check('новый пользователь получает пустые списки и дату стенда', Array.isArray(empty.deals) && empty.deals.length === 0 && Array.isArray(empty.offers) && empty.offers.length === 0 && /^\d{4}-\d\d-\d\d$/.test(empty.today), empty);
admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(paused)}, 'Проверка на стенде')`);
check('приостановленный аккаунт получает отказ', /Нужен вход|42501/.test(states(paused).error || ''), states(paused));

// ───────────────────────── 2. Предложения открытого желания ─────────────────────────
section('2. Переписка и наличие по предложениям открытого желания');
const W = wish(buyer, 'Смартфон для статусов ' + stamp), O1 = offer(seller, W), O2 = offer(seller2, W, 63000);
let b = states(buyer);
check('покупатель видит оба предложения своего желания, роль — покупатель, сообщений ещё нет', b.offers.filter(o => o.request_id === W).length === 2 && b.offers.every(o => o.request_id !== W || (o.role === 'buyer' && o.last_from === null && o.last_at === null)), b.offers);
check('продавец видит только своё предложение, роль — продавец', states(seller).offers.filter(o => o.request_id === W).map(o => o.offer_id + o.role).join() === O1 + 'seller', states(seller).offers);
check('второй продавец не видит чужое предложение', !offerRow(seller2, O1) && !!offerRow(seller2, O2));
check('посторонний не видит ничего по этому желанию', !states(stranger).offers.some(o => o.request_id === W));
say(buyer, O1, 'Есть ли чек и гарантия? Секретное слово: ' + stamp);
check('после вопроса покупателя: последним написал покупатель (у обоих участников)', offerRow(buyer, O1).last_from === 'buyer' && offerRow(seller, O1).last_from === 'buyer' && !!offerRow(seller, O1).last_at, offerRow(seller, O1));
check('второе предложение не затронуто', offerRow(buyer, O2).last_from === null);
check('текст сообщения в ответе не передаётся', !JSON.stringify(states(buyer)).includes(stamp) && !JSON.stringify(states(seller)).includes('Секретное'));
say(seller, O1, 'Да, чек и гарантия год');
check('после ответа продавца: последним написал продавец', offerRow(buyer, O1).last_from === 'seller' && offerRow(seller, O1).last_from === 'seller');
check('в ответе нет цен, контактов и идентификаторов участников', (() => { const keys = new Set(); for (const row of [...states(buyer).offers, ...states(buyer).deals]) for (const k of Object.keys(row)) keys.add(k); return ![...keys].some(k => /price|phone|email|buyer_id|seller_id|sender|body|name/.test(k)); })());
// наличие v119
const WA = wish(buyer, 'Самокат для статусов ' + stamp), D5 = day(5), D9 = day(9);
const sent = run(seller, `select public.gimi_offer_send_v119(${J({ request_id: WA, price: 65000, valid_until: null, description: 'Условия предложения:\nНаличие: Ожидается поставка\n\nНовый, гарантия год' })}, ${J({ status: 'expected', expected_from: D5, expected_to: D9 })})`);
const OA = sent.offer_id || sent.id || admin(`select id from public.offers where request_id = ${q(WA)} and seller_id = ${q(seller)}`);
let a = offerRow(buyer, OA);
check('ожидаемое поступление: статус и период видны покупателю и продавцу, срок не просрочен', a && a.availability === 'expected' && a.expected_from === D5 && a.expected_to === D9 && a.overdue === false && offerRow(seller, OA).availability === 'expected', a || sent);
check('ответа покупателя об ожидании ещё нет', a && a.wait_answer === null, a);
const waited = run(buyer, `select public.gimi_offer_availability_v119('answer', ${J({ offer_id: OA, answer: 'wait', term_revision: Number(admin(`select term_revision from gimi_v119_private.availability where offer_id = ${q(OA)}`)) })})`);
check('ответ «готов подождать» виден в состоянии', offerRow(seller, OA).wait_answer === 'wait', { waited, row: offerRow(seller, OA) });
admin(`update gimi_v119_private.availability set expected_from = gimi_v119_private.today() - 6, expected_to = gimi_v119_private.today() - 2 where offer_id = ${q(OA)}`);
check('прошедший срок поступления помечается как требующий уточнения', offerRow(buyer, OA).overdue === true && offerRow(seller, OA).overdue === true);
admin(`update gimi_v119_private.availability set expected_from = ${q(D5)}, expected_to = ${q(D9)} where offer_id = ${q(OA)}`);
// закрытые, скрытые, заблокированные
const WC = wish(buyer, 'Закрытое желание ' + stamp), OC = offer(seller, WC);
admin(`update public.requests set status = 'closed' where id = ${q(WC)}`);
check('предложения закрытого желания в список ожидания не попадают', !offerRow(buyer, OC) && !offerRow(seller, OC));
admin(`update public.requests set status = 'open', is_hidden = true where id = ${q(WC)}`);
check('предложения скрытого модератором желания не попадают', !offerRow(buyer, OC) && !offerRow(seller, OC));
admin(`update public.requests set is_hidden = false where id = ${q(WC)}`);
check('после возврата желания предложение снова видно', !!offerRow(buyer, OC));
admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(buyer)}, ${q(seller)})`);
check('при блокировке между участниками их записи не показываются', !offerRow(buyer, OC) && !offerRow(seller, OC) && !offerRow(buyer, O1) && !!offerRow(buyer, O2));
admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(buyer)} and other_id = ${q(seller)}`);

// ───────────────────────── 3. Сделка по этапам ─────────────────────────
section('3. Сделка: этапы, подтверждения, чей шаг');
const before = counts();
const picked = choose(buyer, O1), D = dealOf(W);
check('сделка создана выбором продавца', !!D, picked);
let db_ = dealRow(buyer, D), ds = dealRow(seller, D);
check('сразу после выбора: этап «selected», никто не подтвердил, роли различаются', db_ && ds && db_.stage === 'selected' && db_.role === 'buyer' && ds.role === 'seller' && db_.buyer_agreed === false && db_.seller_agreed === false, { db_, ds });
check('предложения желания со сделкой уходят из списка ожидания', !offerRow(buyer, O1) && !offerRow(buyer, O2) && !offerRow(seller2, O2));
check('второй продавец и посторонний сделку не видят', !dealRow(seller2, D) && !dealRow(stranger, D));
check('подпись: покупателю и продавцу — «Требуется подтверждение условий», шаг свой', dealState(db_, {}).label === 'Требуется подтверждение условий' && dealState(db_, {}).who === 'you' && dealState(ds, {}).label === 'Требуется подтверждение условий');
check('подпись при неизвестной доставке — «Нужно согласовать доставку»', dealState(db_, { deliveryUnknown: true }).label === 'Нужно согласовать доставку' && dealState(db_, { deliveryUnknown: true }).action.kind === 'deal' && dealState({ ...db_, way: { way: 'pickup', own: false } }, { deliveryUnknown: true }).label === 'Продавец ответил, как передать товар');
step(buyer, D, 'agree'); db_ = dealRow(buyer, D); ds = dealRow(seller, D);
check('покупатель подтвердил: у него «Продавец подтверждает условия», у продавца — «Требуется подтверждение условий»', db_.buyer_agreed === true && db_.seller_agreed === false && dealState(db_, {}).label === 'Продавец подтверждает условия' && dealState(db_, {}).who === 'seller' && dealState(ds, {}).label === 'Требуется подтверждение условий' && dealState(ds, {}).who === 'you', { db_, ds });
check('недоступное действие покупателя объясняется настоящей причиной: условия не подтвердил продавец', (() => { const w = dealBlocked(db_, {}); return w && /подтверждение условий продавцом/.test(w.reason) && w.next.kind === 'terms'; })(), dealBlocked(db_, {}));
check('у продавца на этом шаге недоступных действий нет (его шаг — подтвердить)', dealBlocked(ds, {}) === null);
step(seller, D, 'agree'); db_ = dealRow(buyer, D); ds = dealRow(seller, D);
check('обе стороны подтвердили: этап «agreed»; покупателю «Продавец готовит заказ», продавцу «Подготовь заказ к передаче»', db_.stage === 'agreed' && dealState(db_, {}).label === 'Продавец готовит заказ' && dealState(ds, {}).label === 'Подготовь заказ к передаче' && dealState(ds, {}).who === 'you', { db_, ds });
check('товар покупатель отмечает полученным сам, услугу — после начала работы (новый аудит, п. 451)', dealBlocked(db_, {}) === null && dealBlocked(db_, { service: true })?.reason === 'Продавец ещё не начал работу');
admin(`insert into gimi_v119_private.deal_terms (deal_id, status, expected_from, expected_to, term_revision) values (${q(D)}, 'expected', ${q(D5)}, ${q(D9)}, 1) on conflict (deal_id) do update set status = 'expected', expected_from = excluded.expected_from, expected_to = excluded.expected_to`);
db_ = dealRow(buyer, D);
check('условия сделки с ожидаемым поступлением: «Ожидаем поступление товара» с периодом', db_.availability === 'expected' && db_.expected_from === D5 && db_.overdue === false && dealState(db_, { period: '1–5 января' }).label === 'Ожидаем поступление товара' && /1–5 января/.test(dealState(db_, { period: '1–5 января' }).hint), db_);
admin(`update gimi_v119_private.deal_terms set expected_from = gimi_v119_private.today() - 5, expected_to = gimi_v119_private.today() - 1 where deal_id = ${q(D)}`);
db_ = dealRow(buyer, D); ds = dealRow(seller, D);
check('прошедший срок по сделке: «Срок поступления требует уточнения», шаг продавца', db_.overdue === true && dealState(db_, {}).label === 'Срок поступления требует уточнения' && dealState(db_, {}).who === 'seller' && dealState(ds, {}).who === 'you');
admin(`delete from gimi_v119_private.deal_terms where deal_id = ${q(D)}`);
step(seller, D, 'ready'); db_ = dealRow(buyer, D); ds = dealRow(seller, D);
check('продавец отметил готовность: покупателю «Заказ готов к передаче» (его шаг), продавцу «Ждём подтверждения получения»', db_.stage === 'ready' && dealState(db_, {}).label === 'Заказ готов к передаче' && dealState(db_, {}).who === 'you' && dealState(ds, {}).label === 'Ждём подтверждения получения' && dealState(ds, {}).who === 'buyer', { db_, ds });
step(seller, D, 'shipped'); db_ = dealRow(buyer, D);
check('отправлено: покупателю «Заказ отправлен», продавцу «Ждём подтверждения получения»', db_.stage === 'shipped' && dealState(db_, {}).label === 'Заказ отправлен' && dealState(dealRow(seller, D), {}).label === 'Ждём подтверждения получения');
// Этап «получено» без завершения остался только у прежних сделок: сейчас получение и завершение — одно действие.
admin(`update hochu_workspace_private.flow set stage = 'received', revision = revision + 1 where deal_id = ${q(D)}; insert into hochu_workspace_private.events (deal_id, actor_id, stage) values (${q(D)}, ${q(buyer)}, 'received')`); db_ = dealRow(buyer, D); ds = dealRow(seller, D);
check('получение подтверждено: покупателю «Заверши сделку», продавцу «Покупатель завершает сделку»', db_.stage === 'received' && dealState(db_, {}).label === 'Заверши сделку' && dealState(ds, {}).label === 'Покупатель завершает сделку', { db_, ds });
step(buyer, D, 'complete'); db_ = dealRow(buyer, D);
check('сделка завершена: «Сделка завершена» у обоих, недоступных действий нет', db_.status === 'completed' && dealState(db_, {}).label === 'Сделка завершена' && dealState(dealRow(seller, D), {}).label === 'Сделка завершена' && dealBlocked(db_, {}) === null, db_);
check('660: отзыв оставлен — «Спасибо за отзыв», пока нет — приглашение', dealState(db_, { reviewed: true }).hint === 'Спасибо за отзыв.' && dealState(db_, {}).hint === 'Можно оставить отзыв продавцу.', dealState(db_, { reviewed: true }));

// ───────────────────────── 4. Дата, отмена, старые записи ─────────────────────────
section('4. Предложенная дата, отмена, старые записи');
const W2 = wish(buyer, 'Приставка для статусов ' + stamp), O3 = offer(seller, W2); choose(buyer, O3); const D2 = dealOf(W2);
admin(`insert into hochu_guidance_private.schedule (deal_id, proposal_at, proposed_by) values (${q(D2)}, now() + interval '3 days', ${q(seller)}) on conflict (deal_id) do update set proposal_at = excluded.proposal_at, proposed_by = excluded.proposed_by`);
check('дата, предложенная продавцом: у покупателя «Нужно подтвердить дату», у предложившего — нет', dealRow(buyer, D2).date_proposed === true && dealRow(seller, D2).date_proposed === false && dealState(dealRow(buyer, D2), {}).label === 'Нужно подтвердить дату' && dealState(dealRow(seller, D2), {}).label === 'Требуется подтверждение условий');
admin(`update hochu_guidance_private.schedule set proposal_at = now() - interval '1 day' where deal_id = ${q(D2)}`);
check('прошедшая предложенная дата не считается ожидающей ответа', dealRow(buyer, D2).date_proposed === false);
admin(`delete from hochu_guidance_private.schedule where deal_id = ${q(D2)}`);
admin(`delete from hochu_workspace_private.flow where deal_id = ${q(D2)}`);
check('старая сделка без записи об этапах: этап по умолчанию «selected», подтверждений нет', (() => { const r = dealRow(buyer, D2); return r && r.stage === 'selected' && r.buyer_agreed === false && r.seller_agreed === false; })(), dealRow(buyer, D2));
admin(`set session_replication_role = replica; update public.deals set status = 'cancelled' where id = ${q(D2)}; set session_replication_role = origin`); /* только стенд: имитация старой записи в обход проверок переходов */
check('старая отменённая сделка без этапов: «Сделка отменена»', dealRow(buyer, D2).stage === 'cancelled' && dealState(dealRow(buyer, D2), {}).label === 'Сделка отменена');
check('неизвестный этап даёт нейтральное «Условия требуют уточнения»', dealState({ role: 'buyer', status: 'selected', stage: 'что-то новое', deal_id: 'd', offer_id: 'o' }, {}).label === 'Условия требуют уточнения' && dealState({ role: 'seller', status: 'selected', stage: null, deal_id: 'd', offer_id: 'o' }, {}).tone === 'unclear');
check('услуга: «Ждём начала работы» / «Отметь начало работы», затем «Продавец выполняет работу» и «Проверь результат работы»', dealState({ role: 'buyer', status: 'selected', stage: 'agreed' }, { service: true }).label === 'Ждём начала работы' && dealState({ role: 'seller', status: 'selected', stage: 'agreed' }, { service: true }).label === 'Отметь начало работы' && dealState({ role: 'buyer', status: 'selected', stage: 'started' }, {}).label === 'Продавец выполняет работу' && dealState({ role: 'buyer', status: 'selected', stage: 'work_done' }, {}).label === 'Проверь результат работы' && dealState({ role: 'seller', status: 'selected', stage: 'work_done' }, {}).label === 'Ждём подтверждения получения');
admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(seller)}, ${q(buyer)})`);
check('при блокировке сделка пары не показывается ни одной стороне', !dealRow(buyer, D) && !dealRow(seller, D));
admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(seller)} and other_id = ${q(buyer)}`);

// ───────────────────────── 5. Только чтение ─────────────────────────
section('5. Чтение ничего не меняет');
const c1 = counts(); for (const uid of [buyer, seller, seller2, stranger]) states(uid); const c2 = counts();
check('после серии чтений количество сделок, предложений, сообщений, уведомлений и версии этапов прежние', c1 === c2, { c1, c2, before });
check('уведомления чтением не создаются', Number(admin(`select count(*) from public.notifications where created_at > now() - interval '2 seconds' and title like '%статус%'`)) === 0);

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
process.exit(failed ? 1 : 0);
