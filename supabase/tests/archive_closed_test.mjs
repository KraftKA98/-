// Аудит 116, п. 655: архив сделок по дате закрытия — месяц в списке не повторяется, у отменённой есть дата отмены.
//   STAND_DB=<стенд> node supabase/tests/archive_closed_test.mjs
import { q, admin, mkUser, tally, json, drain, elder, wish, offer, pick, dealOf, growth, step } from './deal_lib.mjs';
const { check, done } = tally('archive_closed');
const A = mkUser('buyer'), S = mkUser('seller'), X = mkUser('outsider');
elder(A, S, X);
const list = (id, role, more = {}) => json(growth(id, 'archive', { role, status: 'archive', offset: 0, search: '', ...more }));
const make = title => { const o = offer(S, wish(A, title), 9000); pick(A, o); drain(); return dealOf(o); };
const at = days => `now() - interval '${days} days'`;
const shift = (d, picked, closed, status) => admin(`set session_replication_role = replica;
  update public.deals set status = ${q(status)}, selected_at = ${at(picked)}, completed_at = ${status === 'completed' ? at(closed) : 'null'} where id = ${q(d)};
  update hochu_workspace_private.flow set stage = ${q(status)}, updated_at = ${at(closed)} where deal_id = ${q(d)}; set session_replication_role = origin`);
const event = (d, days) => admin(`set session_replication_role = replica; insert into hochu_workspace_private.events (deal_id, actor_id, stage, note, created_at) values (${q(d)}, ${q(A)}, 'cancelled', '', ${at(days)}); set session_replication_role = origin`);
const age = iso => iso && Math.round((Date.now() - Date.parse(iso)) / 864e5);

console.log('1. Дата закрытия и порядок');
const D1 = make('Велосипед'), D2 = make('Палатка'), D3 = make('Рюкзак'), D4 = make('Лодка'), D5 = make('Насос');
shift(D1, 70, 35, 'completed'); shift(D2, 100, 2, 'cancelled'); event(D2, 5); shift(D3, 40, 39, 'completed'); shift(D5, 90, 50, 'cancelled');
for (const [who, role] of [[A, 'buyer'], [S, 'seller']]) {
  const v = list(who, role).items || [], by = Object.fromEntries(v.map(x => [x.id, x]));
  check(role + ': порядок — по закрытию, последняя закрытая сверху', v.map(x => x.id).join() === [D2, D1, D3, D5].join(), v.map(x => [x.title, x.closed_at]));
  check(role + ': завершённая — дата завершения', age(by[D1]?.closed_at) === 35 && by[D1].closed_at === by[D1].completed_at, by[D1]);
  check(role + ': отменённая — дата события отмены', age(by[D2]?.closed_at) === 5, by[D2]);
  check(role + ': отменённая без события — дата последнего этапа', age(by[D5]?.closed_at) === 50, by[D5]);
  const all = list(who, role, { status: 'all' }).items || [], open = all.find(x => x.id === D4);
  check(role + ': действующая — без даты закрытия, стоит по дате выбора', open && open.closed_at === null && all[0].id === D4 && all.length === 5, all.map(x => x.title));
  check(role + ': прежние поля на месте', ['id', 'request_id', 'offer_id', 'status', 'selected_at', 'completed_at', 'title', 'city', 'price', 'category', 'peer', 'photo'].every(k => k in v[0]), v[0]);
}
check('посторонний не видит ничего', !list(X, 'buyer', { status: 'all' }).items.length && !list(X, 'seller', { status: 'all' }).items.length);

console.log('2. Страницы');
for (let i = 0; i < 31; i++) admin(`set session_replication_role = replica;
  with r as (insert into public.requests (buyer_id, title, description, category, city, budget, status) values (${q(A)}, 'Старая ${i}', '', 'Спорт', 'Пермь', 1000, 'closed') returning id),
    o as (insert into public.offers (request_id, seller_id, price, description) select id, ${q(S)}, 900, 'Есть в наличии' from r returning id, request_id),
    d as (insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at) select request_id, id, ${q(A)}, ${q(S)}, 'completed', ${at(400 - i)}, ${at(100 + i)} from o returning id, request_id)
  insert into hochu_growth_private.receipts (deal_id, title, city, price, category, request_description, offer_description) select id, 'Старая ${i}', 'Пермь', 900, 'Спорт', '', '' from d; set session_replication_role = origin`);
const one = list(A, 'buyer'), two = list(A, 'buyer', { offset: 30 }), both = [...one.items, ...two.items];
check('35 сделок на двух страницах без повторов', one.total === 35 && one.items.length === 30 && two.items.length === 5 && new Set(both.map(x => x.id)).size === 35, [one.total, one.items.length, two.items.length]);
check('порядок сквозной: дата закрытия не растёт, месяц не повторяется', both.every((x, i) => !i || both[i - 1].closed_at >= x.closed_at) && (() => { const m = both.map(x => x.closed_at.slice(0, 7)); return m.filter((x, i) => x !== m[i - 1]).length === new Set(m).size; })());

console.log('3. Настоящая отмена');
const R = D4, r = step(S, R, 'cancel', { reason: 'Продали' }); drain();
const now = list(A, 'buyer').items[0];
check('отменённая сегодня — первая, с сегодняшней датой', r.ok && now.id === R && age(now.closed_at) === 0, now);

console.log('4. Название раздела в уведомлениях');
check('«Мой спрос» в текстах базы нет', admin(`select count(*) from pg_proc where prosrc like '%Мой спрос%'`) === '0');
done();
