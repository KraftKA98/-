// Новый аудит, п. 520: желание «Беру постоянно» — после выбора продавца такое же желание публикуется снова.
// Каждый отказ: запрещённое действие, точный текст, в базе ничего не изменилось, то же действие без нарушения проходит.
//   STAND_DB=<стенд> node supabase/tests/standing_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const refused = (r, text) => !r.ok && (r.err || '').includes(text);
const id = r => r.out?.split('\n')[0];
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
const st = (uid, act, data = {}) => { calm(); return run(uid, `select public.gimmi_standing(${q(act)}, ${q(JSON.stringify(data))}::jsonb)`); };
const json = r => { try { return JSON.parse(r.out); } catch { return null; } };
const snap = () => admin(`select (select count(*) || ':' || coalesce(md5(string_agg(w::text, ',' order by request_id)), '') from gimmi_standing.wishes w) || '|' || (select count(*) from public.requests) || '|' || (select count(*) from public.notifications)`);
const wish = (owner, title, category = 'Фотоаппараты и объективы', budget = 3000) => { calm(); return id(run(owner, `insert into public.requests (buyer_id,title,description,category,city,budget,quantity) values (${q(owner)},${q(title)},'Плёночные, можно нерабочие',${q(category)},'Екатеринбург',${budget},2) returning id`)); };
const offer = (seller, rid, price) => { calm(); return id(run(seller, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(seller)},${price},'Есть в наличии, привезу') returning id`)); };
const pick = (uid, oid) => { calm(); return run(uid, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(oid)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(oid)}))->'version'))`); };
const phone = (uid, n) => force(`update auth.users set phone = '7912${n}', phone_confirmed_at = now() where id = ${q(uid)}`);
const marks = () => JSON.parse(admin('select public.gimmi_standing_marks()'));

const A = mkUser('collector'), B = mkUser('seller'), C = mkUser('nophone'), D = mkUser('outsider'), S = mkUser('shop');
phone(A, '0000001');
force(`insert into public.hochu_business_verifications_v181 (seller_id, kind, legal_name, inn, ogrn, status, reviewed_at) values (${q(S)}, 'company', 'ООО Старая книга', '7707083893', '1027700132195', 'verified', now())`);

console.log('0. Предпосылка: после выбора продавца желание закрыто и второй сделки по нему быть не может');
{
  const W = wish(A, 'Куплю старый объектив'), O1 = offer(B, W, 2500), O2 = offer(D, W, 2400);
  const first = pick(A, O1), second = pick(A, O2);
  check('первый выбор закрывает желание, второй продавец уже не выбирается', first.ok && !second.ok && admin(`select status || ':' || (select count(*) from public.deals where request_id = r.id) from public.requests r where id = ${q(W)}`) === 'closed:1', [first, second]);
}

console.log('1. Кто и для чего может включить');
const W = wish(A, 'Куплю старые фотоаппараты');
{
  let was = snap();
  const flag = admin(`select enabled from gimmi_v156_private.flags where key = 'standing_wishes'`);
  let r0 = st(A, 'set', { request_id: W });
  check('переключатель выключен: отказ, состояние «выключено», меток и повторов нет', flag === 'f' && refused(r0, '«Беру постоянно» пока выключено') && snap() === was
    && json(st(A, 'state', { request_id: W }))?.off === true && admin('select public.gimmi_standing_marks()') === '{}' && json(st(A, 'renew'))?.made.length === 0, [flag, r0]);
  admin(`update gimmi_v156_private.flags set enabled = true where key = 'standing_wishes'`);
  const guest = admin(`select has_function_privilege('anon', 'public.gimmi_standing(text, jsonb)', 'execute') || ':' || has_function_privilege('anon', 'public.gimmi_standing_marks(uuid[])', 'execute') || ':' || has_table_privilege('authenticated', 'gimmi_standing.wishes', 'select')`);
  check('права: настройка — только вошедшим, метки — всем, таблица закрыта', guest === 'false:true:false', guest);
  let r = st(D, 'set', { request_id: W });
  check('отказ: чужое желание', refused(r, '«Беру постоянно» настраивает только автор желания') && snap() === was, r);
  r = st(D, 'state', { request_id: W });
  check('отказ: чужое состояние не узнать', refused(r, '«Беру постоянно» настраивает только автор желания'), r);
  const WC = wish(C, 'Куплю старые радиоприёмники', 'Аудио и видео'); was = snap();
  r = st(C, 'set', { request_id: WC });
  check('отказ: телефон не подтверждён и это не проверенный магазин', refused(r, '«Беру постоянно» — для проверенных магазинов и людей с подтверждённым телефоном. Подтверди телефон в профиле') && snap() === was, r);
  check('причина видна заранее', json(st(C, 'state', { request_id: WC }))?.why?.startsWith('«Беру постоянно» — для проверенных магазинов'), st(C, 'state', { request_id: WC }));
  phone(C, '0000002'); was = snap();
  r = st(C, 'set', { request_id: WC });
  check('тот же человек с подтверждённым телефоном — можно', r.ok && json(r)?.on === true && snap() !== was, r);
  const WS = wish(S, 'Куплю книги по истории Урала', 'Книги');
  r = st(S, 'set', { request_id: WS });
  check('проверенный магазин — можно без телефона', r.ok, r);

  const WP = wish(A, 'Куплю телефоны на запчасти', 'Телефоны и аксессуары'), WG = wish(A, 'Куплю золотые кольца', 'Украшения'); was = snap();
  r = st(A, 'set', { request_id: WP });
  check('отказ: телефоны', refused(r, 'Для телефонов и ювелирных изделий «Беру постоянно» недоступно') && snap() === was, r);
  r = st(A, 'set', { request_id: WG });
  check('отказ: золото по названию', refused(r, 'Для телефонов и ювелирных изделий «Беру постоянно» недоступно') && snap() === was, r);
  calm(); run(A, `select public.gimi_request_close_v117(${q(WG)}::uuid, 'changed_mind', null)`); was = snap();
  const WX = wish(A, 'Куплю старые открытки', 'Коллекционирование');
  calm(); const closed = run(A, `select public.gimi_request_close_v117(${q(WX)}::uuid, 'changed_mind', null)`); was = snap();
  r = st(A, 'set', { request_id: WX });
  check('отказ: закрытое желание', closed.ok && refused(r, '«Беру постоянно» включается у открытого желания') && snap() === was, [closed, r]);
  r = st(A, 'confirm', { request_id: WX });
  check('отказ: «Ещё беру» у желания без отметки', refused(r, 'У этого желания «Беру постоянно» выключено') && snap() === was, r);
  r = st(A, 'nope');
  check('отказ: неизвестное действие', refused(r, 'Неизвестное действие') && snap() === was, r);

  r = st(A, 'set', { request_id: W });
  check('открытое желание автора с телефоном — включено', r.ok && json(st(A, 'state', { request_id: W }))?.on === true, r);
  check('метка видна всем: желание → 0 покупок', marks()[W] === 0 && admin(`set role anon; select public.gimmi_standing_marks(array[${q(W)}]::uuid[])`) === `{"${W}": 0}`, marks());
  const W2 = wish(A, 'Куплю виниловые пластинки', 'Музыка'), W3 = wish(A, 'Куплю значки СССР', 'Коллекционирование'), W4 = wish(A, 'Куплю марки', 'Коллекционирование');
  const two = st(A, 'set', { request_id: W2 }), three = st(A, 'set', { request_id: W3 }); was = snap();
  r = st(A, 'set', { request_id: W4 });
  check('отказ: четвёртое «Беру постоянно»', two.ok && three.ok && refused(r, 'Не больше трёх желаний «Беру постоянно» сразу') && snap() === was, [two, three, r]);
  const off = st(A, 'set', { request_id: W3, on: false });
  r = st(A, 'set', { request_id: W4 });
  check('одно выключил — четвёртое включается', off.ok && r.ok && !(W3 in marks()) && W4 in marks(), [off, r]);
  st(A, 'set', { request_id: W4, on: false }); st(A, 'set', { request_id: W2, on: false });
}

console.log('2. После выбора продавца такое же желание появляется снова');
{
  admin('delete from public.notifications');
  let r = st(A, 'renew');
  check('пока продавец не выбран, повторять нечего', r.ok && json(r).made.length === 0 && json(r).skipped.length === 0, r);
  const O = offer(B, W, 2800), chosen = pick(A, O);
  check('продавец выбран: желание закрыто, метки у закрытого нет', chosen.ok && admin(`select status from public.requests where id = ${q(W)}`) === 'closed' && !(W in marks()), chosen);
  r = st(A, 'renew');
  const made = json(r)?.made || [], N = made[0]?.id;
  const copy = admin(`select title || '|' || description || '|' || category || '|' || city || '|' || budget::int || '|' || quantity || '|' || status || '|' || (buyer_id = ${q(A)}) from public.requests where id = ${q(N || W)}`);
  check('появилось такое же открытое желание автора', r.ok && made.length === 1 && made[0].from === W && copy === 'Куплю старые фотоаппараты|Плёночные, можно нерабочие|Фотоаппараты и объективы|Екатеринбург|3000|2|open|true', [r, copy]);
  check('новое желание — тоже «Беру постоянно», в той же цепочке', admin(`select root_id from gimmi_standing.wishes where request_id = ${q(N)}`) === W && N in marks());
  check('автору — «Желание снова в каталоге»', admin(`select count(*) from public.notifications where recipient_id = ${q(A)} and request_id = ${q(N)} and title = 'Желание снова в каталоге'`) === '1');
  const was = snap();
  r = st(A, 'renew');
  check('повторный вызов второго желания не создаёт', r.ok && json(r).made.length === 0 && snap() === was, r);
  check('у прежнего желания видно продолжение', json(st(A, 'state', { request_id: W }))?.next === N);
  force(`update public.deals set status = 'completed' where request_id = ${q(W)}`);
  check('число покупок на метке: 1', marks()[N] === 1 && json(st(A, 'state', { request_id: N }))?.bought === 1, marks());
  check('чужой вызов чужих желаний не повторяет', json(st(D, 'renew'))?.made.length === 0);

  console.log('3. Раз в 30 дней — «Ещё беру»');
  force(`update gimmi_standing.wishes set confirmed_at = now() - interval '31 days' where root_id = ${q(W)}`);
  force(`update public.requests set created_at = now() - interval '31 days', last_confirmed_at = now() - interval '31 days' where id = ${q(N)}`);
  check('без подтверждения 31 день метка с карточки пропадает', !(N in marks()) && json(st(A, 'state', { request_id: N }))?.stale === true);
  // Открытое желание: спрашивает задача, один раз; продлил желание — это тоже «Ещё беру».
  const asked = () => admin(`select count(*) from public.notifications where recipient_id = ${q(A)} and request_id = ${q(N)} and title = 'Ещё берёшь?'`), remind = () => admin('select gimmi_standing.remind()');
  admin('delete from public.notifications');
  check('задача в диспетчере есть и при выключенном переключателе не работает', admin(`select fn || '|' || every || '|' || guard from gimmi_ops_v151.tasks where name = 'gimmi-standing-remind'`) === "gimmi_standing.remind()|1 day|gimmi_v156_private.flag('standing_wishes')"
    && (admin(`update gimmi_v156_private.flags set enabled = false where key = 'standing_wishes'`), remind()) === '0' && asked() === '0');
  admin(`update gimmi_v156_private.flags set enabled = true where key = 'standing_wishes'`);
  const first = remind(), second = remind();
  check('автора открытого желания спрашивают «Ещё берёшь?» — один раз', first === '1' && second === '0' && asked() === '1', [first, second, asked()]);
  calm(); const longer = run(A, `select (public.hochu_request_renew_v248(${q(N)}::uuid, 90, (select revision from public.requests where id = ${q(N)}))).id`);
  check('продлил желание — метка вернулась, больше не спрашивают', longer.ok && N in marks() && json(st(A, 'state', { request_id: N }))?.stale === false && remind() === '0', [longer, marks()]);
  force(`update public.requests set last_confirmed_at = now() - interval '40 days', created_at = now() - interval '80 days' where id = ${q(N)}; update gimmi_standing.wishes set asked_at = now() - interval '50 days' where request_id = ${q(N)}`);
  check('следующие 30 дней прошли — спрашивают снова', remind() === '1' && asked() === '2' && !(N in marks()), asked());
  force(`update public.requests set created_at = last_confirmed_at where id = ${q(N)}; update gimmi_standing.wishes set asked_at = null where request_id = ${q(N)}`);
  check('дата самой публикации подтверждением не считается', json(st(A, 'state', { request_id: N }))?.stale === true && json(st(A, 'state', { request_id: N }))?.confirmed_at.slice(0, 10) === admin(`select to_char(now() - interval '31 days', 'YYYY-MM-DD')`));
  const O2 = offer(B, N, 2700), chosen2 = pick(A, O2);
  admin('delete from public.notifications');
  const before = admin('select count(*) from public.requests');
  r = st(A, 'renew');
  check('без подтверждения желание не повторяется, автора спрашивают «Ещё берёшь?»', chosen2.ok && r.ok && json(r).made.length === 0 && json(r).skipped[0]?.why === 'Подтверди, что ещё берёшь'
    && admin('select count(*) from public.requests') === before && admin(`select count(*) from public.notifications where recipient_id = ${q(A)} and title = 'Ещё берёшь?'`) === '1', r);
  r = st(A, 'renew');
  check('второй раз не спрашивают', admin(`select count(*) from public.notifications where title = 'Ещё берёшь?'`) === '1', r);
  const yes = st(A, 'confirm', { request_id: N });
  r = st(A, 'renew');
  const N2 = json(r)?.made?.[0]?.id;
  check('«Ещё беру» — и желание опубликовано снова', yes.ok && !!N2 && admin(`select status from public.requests where id = ${q(N2)}`) === 'open' && N2 in marks(), [yes, r]);

  console.log('4. Удаление');
  check('пробелов удаления нет, схема в реестре модулей', admin('select count(*) from gimmi_core.deletion_gaps()') === '0' && admin(`select deletion from gimmi_core.modules where schema_name = 'gimmi_standing'`) === 'cascade');
  admin(`delete from public.requests where id = ${q(N2)}`);
  check('отметка удаляется вместе с желанием', admin(`select count(*) from gimmi_standing.wishes where request_id = ${q(N2)}`) === '0');
}

admin(`update gimmi_v156_private.flags set enabled = false where key = 'standing_wishes'`);
console.log(`\nstanding: пройдено ${passed}, не пройдено ${failed}`);
if (fails.length) { console.log('Не прошли: ' + fails.join(' | ')); process.exitCode = 1; }
