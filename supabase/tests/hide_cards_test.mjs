// ГИММИ 164.3.115: «Скрыть» для групп совместной покупки и встреч (gimmi_hide, gimmi_hidden).
// Отметка личная; своё скрыть нельзя; на каждый отказ — точный текст, сверка базы и то же действие без нарушения.
//   STAND_DB=<стенд> node supabase/tests/hide_cards_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 500)); } };
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
const A = mkUser('owner'), B = mkUser('viewer'), C = mkUser('other');
const last = text => text.split('\n').filter(x => /^[0-9a-f-]{36}$/.test(x)).at(-1);
const G = last(admin(`set session_replication_role = replica; insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at) values (${q(A)}, 'Кольцо вскладчину', 'Спорт', 'Екатеринбург', 'Описание', 10, now() + interval '5 days') returning id`));
const M = last(admin(`insert into gimi_meet_private.meets (author_id, title, format, city, needed) values (${q(A)}, 'Футбол в субботу', 'football', 'Екатеринбург', 8) returning id`));
const hide = (who, kind, id, on = true) => run(who, `select public.gimmi_hide(${q(kind)}, ${q(id)}, ${on})`);
const mine = who => JSON.parse(run(who, 'select public.gimmi_hidden()').out);
const rows = () => admin(`select count(*) from hochu_workspace_private.hidden_cards`);

console.log('1. Скрыть и вернуть');
{
  const g = hide(B, 'crowd', G), m = hide(B, 'meet', M), list = mine(B);
  check('группа и встреча скрыты, в списке — вид, номер и название', g.ok && m.ok && JSON.stringify(list) === JSON.stringify([{ id: M, kind: 'meet', title: 'Футбол в субботу' }, { id: G, kind: 'crowd', title: 'Кольцо вскладчину' }]) || list.length === 2 && list[0].id === M && list[1].id === G && list[1].title === 'Кольцо вскладчину' && list[0].kind === 'meet', [g, m, list]);
  const again = hide(B, 'crowd', G);
  check('повторное «Скрыть» не создаёт вторую отметку', again.ok && rows() === '2', [again, rows()]);
  check('отметка личная: другой человек и автор её не видят', mine(C).length === 0 && mine(A).length === 0);
  const other = hide(C, 'crowd', G, false);
  check('чужую отметку вернуть нельзя: она на месте', other.ok && mine(B).length === 2, other);
  const feed = JSON.parse(run(B, `select public.gimi_meet_feed_v101(null, null, 'active', 60)`).out);
  check('сама встреча не меняется: сервер отдаёт её как раньше', feed.some(x => x.id === M));
  const back = hide(B, 'meet', M, false);
  check('«Вернуть» убирает только эту отметку', back.ok && mine(B).length === 1 && mine(B)[0].id === G, mine(B));
}
console.log('2. Отказы');
{
  const before = rows();
  const own = hide(A, 'crowd', G), ownMeet = hide(A, 'meet', M);
  check('свою группу скрыть нельзя', refused(own, /^Свою группу скрыть нельзя$/) && rows() === before, own);
  check('свою встречу скрыть нельзя', refused(ownMeet, /^Свою встречу скрыть нельзя$/) && rows() === before, ownMeet);
  const none = '00000000-0000-4000-8000-000000000000', noG = hide(B, 'crowd', none), noM = hide(B, 'meet', none), mixed = hide(B, 'meet', G);
  check('несуществующая группа — «Группа недоступна»', refused(noG, /^Группа недоступна$/) && rows() === before, noG);
  check('несуществующая встреча и номер группы вместо встречи — «Встреча недоступна»', refused(noM, /^Встреча недоступна$/) && refused(mixed, /^Встреча недоступна$/) && rows() === before, [noM, mixed]);
  const kind = hide(B, 'wish', G);
  check('другой вид — «Скрыть можно группу или встречу»', refused(kind, /^Скрыть можно группу или встречу$/) && rows() === before, kind);
  const okay = hide(B, 'meet', M);
  check('то же действие без нарушения проходит', okay.ok && mine(B).length === 2, okay);
}
console.log('3. Предел и доступ');
{
  admin(`set session_replication_role = replica;
    with c as (insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at) select ${q(A)}, 'Группа предела ' || g, 'Спорт', 'Казань', 'Описание', 10, now() + interval '5 days' from generate_series(1, 500) g returning id)
    insert into hochu_workspace_private.hidden_cards (user_id, campaign_id) select ${q(C)}, id from c`);
  const over = hide(C, 'crowd', G);
  check('больше 500 — «До 500 скрытых групп и встреч»', refused(over, /^До 500 скрытых групп и встреч$/) && mine(C).length === 500, over);
  admin(`delete from hochu_workspace_private.hidden_cards where id = (select min(id) from hochu_workspace_private.hidden_cards where user_id = ${q(C)})`);
  check('освободилось место — скрыть можно', hide(C, 'crowd', G).ok && mine(C).length === 500);
  const guest = admin(`select has_function_privilege('anon', 'public.gimmi_hide(text,uuid,boolean)', 'execute') or has_function_privilege('anon', 'public.gimmi_hidden()', 'execute')`);
  const table = admin(`select bool_or(has_table_privilege(r, 'hochu_workspace_private.hidden_cards', p)) from unnest(array['anon','authenticated']) r, unnest(array['select','insert','update','delete']) p`);
  check('гостю функции недоступны, таблицу напрямую не читает никто', guest === 'f' && table === 'f', [guest, table]);
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(B)}, 'проверка') on conflict do nothing`);
  const stop = hide(B, 'crowd', G, false);
  check('ограниченный аккаунт ничего не меняет — «Нужен вход в аккаунт»', refused(stop, /^Нужен вход в аккаунт$/) && admin(`select count(*) from hochu_workspace_private.hidden_cards where user_id = ${q(B)}`) === '2', stop);
}
console.log('4. Удаление');
{
  admin(`delete from gimi_meet_private.meets where id = ${q(M)}`);
  check('встречу удалили — отметка ушла вместе с ней', admin(`select count(*) from hochu_workspace_private.hidden_cards where user_id = ${q(B)}`) === '1');
  check('данные, которые не удаляются вместе с аккаунтом, не появились', admin('select count(*) from gimmi_core.deletion_gaps()') === '0');
}
console.log(`\nИтог: пройдено ${passed}, не прошло ${failed}`);
if (failed) { console.log(fails.map(f => ' - ' + f).join('\n')); process.exit(1); }
