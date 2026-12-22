// «Позовите на следующую» от начала до конца: участник и организатор, локальная тестовая база, штатные уведомления (public.notifications).
// Запуск: bash supabase/tests/reset_local_db.sh && node supabase/tests/meet_next_v107_e2e.mjs
import { execFileSync } from 'node:child_process';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || process.env.PGDATABASE || 'gimi_test' };
const q = t => "'" + String(t).replace(/'/g, "''") + "'";
const psql = sql => execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const as = uid => uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid }))}, false);` : 'set role anon;';
const run = (uid, sql) => { try { return JSON.parse(psql(`${as(uid)} ${sql};`).split('\n').filter(Boolean).pop()); } catch (e) { return { error: String(e.stderr || e.message).replace(/^.*ERROR:\s*/s, '').split('\n')[0] }; } };
const act = (uid, action, data = {}) => run(uid, `select public.gimi_meet_v101(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`);
const get = (uid, id) => run(uid, `select public.gimi_meet_get_v101(${q(id)}::uuid)`);
const nx = (uid, action, id) => run(uid, `select public.gimi_meet_next_v107(${q(action)}, ${q(id)}::uuid)`);
const count = (table, where) => Number(psql(`select count(*) from ${table} where ${where}`));
let passed = 0, failed = 0;
const step = (name, ok, seen) => { ok ? passed++ : failed++; console.log(`${ok ? 'ПРОШЁЛ   ' : 'НЕ ПРОШЁЛ'} ${name}\n          увидел: ${typeof seen === 'string' ? seen : JSON.stringify(seen)}`); };
const user = name => psql(`with u as (insert into auth.users (email) values (${q(name + '-' + Date.now() + '@test.local')}) returning id) insert into public.profiles (id, display_name) select id, ${q(name)} from u returning id`).split('\n')[0];

psql(`truncate gimi_meet_private.next_subs; update gimi_meet_private.meets set status = 'cancelled' where status in ('gathering','terms_set','group_ready','booked')`);
const org = user('Организатор'), fan = user('Участник'), other = user('Второй участник');
const notes = uid => JSON.parse(psql(`select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'body', body, 'at', created_at) order by created_at), '[]') from public.notifications where recipient_id = ${q(uid)}`));
const in3 = new Date(Date.now() + 3 * 86400000), in3txt = in3.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

console.log('Шаг 1. Участник нажимает «Позовите на следующую» в карточке футбола в Екатеринбурге');
const src = act(org, 'create', { title: 'Футбол во дворе на Малышева', format: 'football', city: 'Екатеринбург', needed: 10, budget: 500 });
const before = get(fan, src.id), sub = nx(fan, 'on', src.id), after = get(fan, src.id);
step('1. подписка появилась; место не занято, счётчик интереса прежний, оплата не запускалась',
  sub.me?.next === true && after.me.next === true && after.interested === before.interested && after.confirmed === before.confirmed && after.me.interested === before.me.interested && !after.me.confirmed
  && count('gimi_meet_private.next_subs', `user_id = ${q(fan)} and status = 'active'`) === 1 && count('gimi_meet_private.payments', `user_id = ${q(fan)}`) === 0 && count('gimi_meet_private.confirmations', `user_id = ${q(fan)}`) === 0 && count('gimi_meet_private.interests', `user_id = ${q(fan)}`) === 0,
  { подписка: after.me.next, интерес_до: before.interested, интерес_после: after.interested, мест_занято: after.confirmed, платежей: count('gimi_meet_private.payments', `user_id = ${q(fan)}`), броней: count('gimi_meet_private.confirmations', `user_id = ${q(fan)}`), ошибка: sub.error });

console.log('Шаг 2. Организатор правит исходную встречу, публикует футбол в другом городе и книжный клуб в Екатеринбурге');
const edit = act(org, 'rename', { id: src.id, title: 'Футбол во дворе на Малышева, 19:00' });
const perm = act(org, 'create', { title: 'Футбол в Перми', format: 'football', city: 'Пермь', needed: 10 });
const book = act(org, 'create', { title: 'Книжный клуб: обсуждаем роман', format: 'book', city: 'Екатеринбург', needed: 5 });
step('2. правка, другой город и другой формат не дали уведомлений', !edit.error && !!perm.id && !!book.id && notes(fan).length === 0 && get(fan, src.id).me.next === true,
  { правка: edit.error || edit.title, пермь: perm.error || perm.city, клуб: book.error || book.format, уведомлений_у_участника: notes(fan).length, подписка_активна: get(fan, src.id).me.next });

console.log('Шаг 3. Организатор публикует новый сбор на футбол в Екатеринбурге, игра через три дня');
const t0 = Date.now();
const fresh = act(org, 'create', { title: 'Футбол на новом поле', format: 'football', city: 'Екатеринбург', needed: 10, budget: 500, time_hint: in3txt + ', 19:00' });
const got = notes(fan), subRow = psql(`select status || '|' || coalesce(notification_id::text, '') from gimi_meet_private.next_subs where user_id = ${q(fan)}`).split('|');
const target = got[0] ? nx(fan, 'target', got[0].id) : {};
const delay = got[0] ? new Date(got[0].at).getTime() - t0 : null;
step('3а. ровно одно уведомление сразу после публикации (а не в день матча)', got.length === 1 && got[0].title === 'Идём вместе: новый сбор' && delay !== null && Math.abs(delay) < 15000 && notes(org).length === 0 && notes(other).length === 0,
  { уведомлений: got.length, текст: got[0] && got[0].title + ' — ' + got[0].body, секунд_после_публикации: delay === null ? null : Math.round(delay / 100) / 10, дата_игры: in3txt, у_организатора: notes(org).length, у_постороннего: notes(other).length, ошибка: fresh.error });
step('3б. ссылка из уведомления ведёт в новую карточку, а не в исходный матч', target.meet_id === fresh.id && target.meet_id !== src.id && subRow[0] === 'sent' && subRow[1] === got[0]?.id && get(fan, target.meet_id).title === 'Футбол на новом поле',
  { ведёт_в: target.meet_id && get(fan, target.meet_id).title, новая: fresh.id, исходная: src.id, подписка: subRow[0] });
step('3в. постороннему чужое уведомление не раскрывает адрес карточки', got[0] && nx(other, 'target', got[0].id).meet_id == null, nx(other, 'target', got[0]?.id || src.id));
step('3г. отложенной отправки нет: в расписании нет задач про подписки, уведомление создаёт только публикация', count('pg_trigger', `tgname = 'meets_next_notify_v107' and not tgisinternal and tgtype & 4 = 4 and tgtype & 16 = 0`) === 1,
  { триггер: psql(`select pg_get_triggerdef(oid) from pg_trigger where tgname = 'meets_next_notify_v107'`) });

console.log('Шаг 4. Повторная обработка того же события и ещё один подходящий матч');
const again1 = act(org, 'rename', { id: fresh.id, title: 'Футбол на новом поле, 19:00' });
psql(`update gimi_meet_private.meets set updated_at = now() where id = ${q(fresh.id)}`); // повторное «касание» записи, как при обычной обработке
const again2 = act(org, 'create', { title: 'Футбол в субботу', format: 'football', city: 'Екатеринбург', needed: 10 });
step('4а. повторная обработка и ещё один подходящий матч не дали новых уведомлений: подписка разовая', !again1.error && !!again2.id && notes(fan).length === 1 && get(fan, src.id).me.next === false,
  { уведомлений_всего: notes(fan).length, подписка_после_отправки: get(fan, src.id).me.next, правка: again1.error || 'ок', матч: again2.error || again2.title });
const on2 = nx(other, 'on', src.id), off2 = nx(other, 'off', src.id);
const org2 = user('Второй организатор'); // у первого уже 5 активных встреч — это серверный лимит
const match3 = act(org2, 'create', { title: 'Футбол в воскресенье', format: 'football', city: 'Екатеринбург', needed: 10 });
step('4б. отмена подписки до публикации предотвращает уведомление', on2.me?.next === true && off2.me?.next === false && !!match3.id && notes(other).length === 0 && count('gimi_meet_private.next_subs', `user_id = ${q(other)} and status = 'cancelled'`) === 1,
  { подписался: on2.me?.next, отменил: off2.me?.next === false, матч: match3.error || match3.title, уведомлений: notes(other).length });
console.log(`\nИтого: прошло ${passed}, не прошло ${failed}`);
process.exit(failed ? 1 : 0);
