// Новый аудит, п. 408: CONTROL → «Без предложений» — отбор по городу и категории, отметка «позвал» сразу нескольким желаниям
// и отмена своей свежей отметки. На каждый новый отказ базы — запрещённое действие, точный текст отказа, сверка, что
// в журнале ничего не изменилось, и то же действие без нарушения.
//   STAND_DB=<стенд> node supabase/tests/control_calls_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
const force = sql => admin(`set session_replication_role = replica; ${sql}`);

const M = mkUser('moderator'), M2 = mkUser('moderator2'), A = mkUser('buyer'), B = mkUser('seller'), C = mkUser('outsider');
admin(`insert into public.hochu_admins (user_id) values (${q(M)}), (${q(M2)})`);
const wish = (title, city, category, age) => force(`insert into public.requests (buyer_id,title,description,category,city,budget,created_at,expires_at)
  values (${q(A)},${q(title)},'Нужна доставка',${q(category)},${q(city)},5000, now() - interval '${age} hours', now() + interval '20 days') returning id`).split('\n')[0];
const W1 = wish('Ищу диван серый', 'Екатеринбург', 'Диваны и кресла', 50), W2 = wish('Ищу кресло для чтения', 'Екатеринбург', 'Диваны и кресла', 40),
  W3 = wish('Ищу телефон', 'Пермь', 'Электроника', 30), W4 = wish('Ищу стол', 'Пермь', 'Столы', 20);
// У четвёртого желания уже есть предложение — в списке его быть не должно.
force(`insert into public.offers (request_id,seller_id,price,description) values (${q(W4)},${q(B)},4000,'Есть в наличии')`);
// Сайт сам позвал одного продавца к первому желанию (волна приглашений).
force(`insert into gimmi_outbox.wish_calls (request_id, seller_id, wave) values (${q(W1)}, ${q(B)}, 1)`);
const control = (uid, action, data = {}) => run(uid, `select public.gimmi_control(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`);
const json = r => { try { return JSON.parse(r.out); } catch { return null; } };
const log = () => admin(`select coalesce(string_agg(request_id || ':' || kind || ':' || sellers || ':' || channel || ':' || actor, ',' order by id), '') from gimmi_ctl157_private.concierge_log`);
const count = () => Number(admin('select count(*) from gimmi_ctl157_private.concierge_log'));

console.log('1. Список и отбор (concierge)');
{
  const all = json(control(M, 'concierge'));
  check('без условий — как раньше: три желания без предложений, от самых старых', all?.items?.map(x => x.id).join() === [W1, W2, W3].join() && all.total === 3, all);
  check('в строке видно, скольких продавцов сайт уже позвал сам', all?.items?.[0]?.called === 1 && all.items[1].called === 0, all?.items?.[0]);
  check('списки для отбора со счётом: города и категории', JSON.stringify(all?.cities) === JSON.stringify([{ n: 2, name: 'Екатеринбург' }, { n: 1, name: 'Пермь' }])
    && all.categories[0].name === 'Диваны и кресла' && all.categories[0].n === 2 && all.categories.length === 2, [all?.cities, all?.categories]);
  const city = json(control(M, 'concierge', { city: 'Екатеринбург' }));
  check('отбор по городу', city?.items?.length === 2 && city.total === 2 && city.cities.length === 2, city);
  const both = json(control(M, 'concierge', { city: 'Пермь', category: 'Электроника' }));
  check('отбор по городу и категории', both?.items?.length === 1 && both.items[0].id === W3, both);
}

console.log('2. Отметка «позвал» (concierge_log)');
{
  const one = control(M, 'concierge_log', { request_id: W1, kind: 'invited', sellers: 3, channel: 'phone' });
  check('одно желание (так вызывает выложенный сайт): запись в журнале, в ответе её номер', one.ok && json(one)?.ids?.length === 1 && log() === `${W1}:invited:3:phone:${M}`, [one, log()]);
  const before = log();
  const many = control(M, 'concierge_log', { request_ids: [W2, W3, W2], kind: 'invited', sellers: 1, channel: 'messenger' });
  check('одно сообщение на несколько желаний: по записи на желание, повтор в списке не удваивает', many.ok && json(many)?.ids?.length === 2 && count() === 3, [many, log()]);
  const eleven = control(M, 'concierge_log', { request_ids: Array(11).fill(W1), kind: 'invited', sellers: 1 });
  check('отказ: больше 10 желаний за раз — «За один раз можно отметить от 1 до 10 желаний», журнал не изменился',
    refused(eleven, /^За один раз можно отметить от 1 до 10 желаний$/) && count() === 3, eleven);
  const none = control(M, 'concierge_log', { request_ids: [], kind: 'invited', sellers: 1 });
  check('отказ: пустой список — тот же текст, журнал не изменился', refused(none, /^За один раз можно отметить от 1 до 10 желаний$/) && count() === 3, none);
  const ghost = control(M, 'concierge_log', { request_ids: [W2, '00000000-0000-4000-8000-000000000408'], kind: 'invited', sellers: 1 });
  check('отказ: одного из желаний нет — «Желание не найдено», не записано ни одно', refused(ghost, /^Желание не найдено$/) && count() === 3, ghost);
  const kind = control(M, 'concierge_log', { request_id: W1, kind: 'spam', sellers: 1 });
  check('отказ: неизвестная отметка — «Неверная отметка»', refused(kind, /^Неверная отметка$/) && count() === 3, kind);
  const stranger = control(C, 'concierge_log', { request_id: W1, kind: 'invited', sellers: 1 });
  check('отказ: не администратор — «Раздел доступен только администраторам», журнал не изменился',
    refused(stranger, /^Раздел доступен только администраторам$/) && count() === 3 && before !== '', stranger);
  const list = json(control(M, 'concierge'));
  check('список показывает отметки: «позвали вручную» 3, 1 и 1', list?.items?.map(x => x.invited).join() === '3,1,1', list?.items);
}

console.log('3. Отмена отметки (concierge_undo)');
{
  const made = json(control(M, 'concierge_log', { request_ids: [W1, W2], kind: 'invited', sellers: 1, channel: 'messenger' }));
  check('(посев) две свежие отметки', made?.ids?.length === 2 && count() === 5, made);
  const other = control(M2, 'concierge_undo', { ids: made.ids });
  check('отказ: чужую отметку отменить нельзя — точный текст, журнал не изменился',
    refused(other, /^Отметку уже нельзя отменить: прошло больше минуты или её поставил другой человек$/) && count() === 5, other);
  const stranger = control(C, 'concierge_undo', { ids: made.ids });
  check('отказ: не администратор — «Раздел доступен только администраторам», журнал не изменился', refused(stranger, /^Раздел доступен только администраторам$/) && count() === 5, stranger);
  const mine = control(M, 'concierge_undo', { ids: made.ids });
  check('свою свежую отметку отменить можно: обе записи убраны', mine.ok && json(mine)?.removed === 2 && count() === 3, [mine, log()]);
  const twice = control(M, 'concierge_undo', { ids: made.ids });
  check('отказ: повторная отмена — тот же текст', refused(twice, /^Отметку уже нельзя отменить/) && count() === 3, twice);
  const old = json(control(M, 'concierge_log', { request_id: W3, kind: 'invited', sellers: 1 }));
  force(`update gimmi_ctl157_private.concierge_log set at = now() - interval '2 minutes' where id = ${Number(old.ids[0])}`);
  const late = control(M, 'concierge_undo', { ids: old.ids });
  check('отказ: отметке больше минуты — точный текст, запись осталась', refused(late, /^Отметку уже нельзя отменить: прошло больше минуты или её поставил другой человек$/) && count() === 4, late);
  force(`update gimmi_ctl157_private.concierge_log set at = now() where id = ${Number(old.ids[0])}`);
  const fresh = control(M, 'concierge_undo', { ids: old.ids });
  check('та же отметка, пока она свежая, отменяется', fresh.ok && count() === 3, fresh);
  check('к таблицам журнала и волн у сайта доступа нет', admin(`select has_table_privilege('authenticated', 'gimmi_ctl157_private.concierge_log', 'select') or has_table_privilege('authenticated', 'gimmi_outbox.wish_calls', 'select')`) === 'f');
}

console.log(`\ncontrol_calls: пройдено ${passed}, не пройдено ${failed}`);
if (fails.length) { console.log('Не прошли: ' + fails.join(' | ')); process.exitCode = 1; }
