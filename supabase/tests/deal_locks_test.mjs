// Новый аудит, п. 487: согласие покупателя и смена наличия продавцом в один миг проходят оба; не записанное уведомление ждёт в очереди.
//   STAND_DB=<стенд> node supabase/tests/deal_locks_test.mjs
import { q, admin, run, mkUser, tally, json, elder, space, view, stage, deal, calm, together } from './deal_lib.mjs';
const { check, done } = tally('deal_locks');
const A = mkUser('buyer'), B = mkUser('seller');
elder(A, B);
const step = (uid, d, s) => [uid, `select public.hochu_workspace_v25('deal_step', ${q(JSON.stringify({ deal_id: d, step: s, revision: view(uid, d).revision, note: '' }))}::jsonb)`];
const avail = (o, status) => [B, `select public.gimi_offer_availability_v119('set', ${q(JSON.stringify({ offer_id: o, status }))}::jsonb)`];
// Третий сеанс придерживает строку предложения — оба действия успевают встретиться (опыт из карточки аудита).
const hold = o => [null, `begin; select 1 from public.offers where id = ${q(o)} for update; select pg_sleep(1.2); commit`];
const later = (job, ms) => new Promise(r => setTimeout(r, ms)).then(() => together(job)).then(x => x[0]);

console.log('1. Два нажатия в один миг');
const TRIES = 4;
for (let i = 0; i < TRIES; i++) {
  const x = deal(A, B, 'Ищу кресло ' + i); calm();
  const agree = step(A, x.d, 'agree'), set = avail(x.o, i % 2 ? 'to_order' : 'in_stock');
  const [, first, second] = await Promise.all([together(hold(x.o)), later(i < 2 ? agree : set, 250), later(i < 2 ? set : agree, 600)]);
  const events = admin(`select count(*) from hochu_workspace_private.events where deal_id = ${q(x.d)} and stage = 'agreement'`);
  check(`попытка ${i + 1}: согласие и наличие прошли оба`, first.ok && second.ok && stage(x.d) === 'selected:selected' && events === '1', [first, second, stage(x.d), events]);
}

console.log('2. Порядок ссылок');
const order = admin(`select string_agg(conname, ',' order by tg) from (select c.conname, min(t.tgname::text collate "C") tg from pg_trigger t join pg_constraint c on c.oid = t.tgconstraint
  where t.tgrelid = 'public.notifications'::regclass and c.conname in ('notifications_offer_id_fkey', 'notifications_request_id_fkey') group by 1) x`);
check('уведомление проверяет сначала желание, потом предложение', order === 'notifications_request_id_fkey,notifications_offer_id_fkey', order);
check('ссылки те же и проверены на всех строках', admin(`select string_agg(convalidated || ':' || pg_get_constraintdef(oid), ' | ' order by conname) from pg_constraint where conrelid = 'public.notifications'::regclass and conname in ('notifications_offer_id_fkey', 'notifications_request_id_fkey')`)
  === 'true:FOREIGN KEY (offer_id) REFERENCES offers(id) ON DELETE SET NULL | true:FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE SET NULL');

console.log('3. Уведомление не записалось — ждёт в очереди');
const y = deal(A, B, 'Ищу стол'), body = 'Проверка очереди';
const jobs = () => admin(`select count(*) from gimmi_ops_v151.jobs where kind = 'outbox:notice' and status in ('pending', 'failed')`);
const seen = t => admin(`select count(*) from public.notifications where recipient_id = ${q(A)} and title = ${q(t)}`);
admin(`create function public.locks_test_fail() returns trigger language plpgsql as $$ begin raise exception 'deadlock detected' using errcode = '40P01'; end $$;
  create trigger locks_test_fail before insert on public.notifications for each row execute function public.locks_test_fail()`);
admin(`select gimi_v122_private.note(${q(A)}, ${q(y.d)}, 'Условия', ${q(body)}); select gimi_v120_private.note(${q(A)}, ${q(y.d)}, 'Команда', ${q(body)});
  select gimi_v117_private.notify(${q(A)}, 'Желание', ${q(body)}, ${q(y.w)}); select gimi_meet_private.say(${q(A)}, 'Встреча', ${q(body)});
  select gimi_v119_private.notify_once(${q(y.o)}, ${q(y.w)}, ${q(A)}, ${q(B)}, 'term', 1, 'in_stock', 'Наличие', ${q(body)})`);
check('действия прошли, пять уведомлений в очереди, ни одно не записано', jobs() === '5' && ['Условия', 'Команда', 'Желание', 'Встреча', 'Наличие'].every(t => seen(t) === '0'), jobs());
admin(`select gimmi_outbox.drain()`);
check('сбой продолжается — задания остаются', jobs() === '5', jobs());
admin(`drop trigger locks_test_fail on public.notifications; drop function public.locks_test_fail(); update gimmi_ops_v151.jobs set run_at = now() where kind = 'outbox:notice'`);
admin(`select gimmi_outbox.drain()`);
check('сбой прошёл — каждое записано ровно один раз', jobs() === '0' && ['Условия', 'Команда', 'Желание', 'Встреча', 'Наличие'].every(t => seen(t) === '1'), jobs());
check('уведомление ведёт к своей сделке', admin(`select offer_id || ':' || request_id from public.notifications where recipient_id = ${q(A)} and title = 'Условия'`) === `${y.o}:${y.w}`);
check('отметка «уже сообщали» получила номер уведомления', admin(`select count(*) from gimi_v119_private.notices n join public.notifications x on x.id = n.notification_id where n.offer_id = ${q(y.o)} and x.title = 'Наличие'`) === '1');
check('получателя уже нет — задание закрывается без ошибки', admin(`select gimmi_outbox.notice(jsonb_build_object('user', gen_random_uuid(), 'title', 'a', 'body', 'b'))`) === 'аккаунта уже нет');
check('функции очереди закрыты всем', ['anon', 'authenticated'].every(r => admin(`select has_function_privilege('${r}', 'gimmi_outbox.notice(jsonb)', 'execute') or has_function_privilege('${r}', 'gimmi_outbox.notice_later(uuid, text, text, uuid, uuid, text, jsonb)', 'execute')`) === 'f'));
done();
