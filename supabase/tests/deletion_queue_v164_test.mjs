// Новый аудит, п. 537: одна сбойная заявка не задерживает удаление остальных аккаунтов.
// Проход очереди — настоящий (runDeletion из delete-core.mjs), база — стенд (вызовы от имени службы, как у функции),
// хранилище и служба входа — подставные. Время между проходами (5 минут) сдвигается в базе.
//   STAND_DB=<стенд> node supabase/tests/deletion_queue_v164_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
import { runDeletion, codeOf, failCode } from '../functions/hochu-delete-account-v31/delete-core.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
// Вызов базы так же, как его делает функция: роль службы, одна функция hochu_delete_worker_v31.
const worker = (action, data = {}) => {
  try { return JSON.parse(admin(`set role service_role; select coalesce(public.hochu_delete_worker_v31(${q(action)}, ${q(JSON.stringify(data))}::jsonb), 'null'::jsonb)`)); }
  catch (e) { const err = new Error('db_' + action + '_400'); err.detail = String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0]; throw err; }
};
const broken = { storage: new Set(), auth: new Set() }, logs = [], removed = [];
const removeFiles = async (bucket, paths) => { if (paths.some(p => broken.storage.has(p.split('/')[0]))) throw Error(failCode('storage', { status: 503 })); removed.push(...paths); force(`delete from storage.objects where bucket_id = ${q(bucket)} and name in (${paths.map(q).join(',')})`); };
const removeUser = async id => { if (broken.auth.has(id)) return { ok: false, status: 500 }; admin(`delete from auth.users where id = ${q(id)}`); return { ok: true, status: 200 }; };
// Один проход «раз в 5 минут»: сдвигаем время ожидания заявок и снимаем защиту от частых запусков.
const pass = async () => { admin(`update hochu_deletion_private.jobs set lease_until = lease_until - interval '5 minutes' where stage <> 'done' and lease_until > '-infinity'; update hochu_deletion_private.tick set last_at = clock_timestamp() - interval '1 minute'`);
  return await runDeletion({ rpc: async (a, d) => worker(a, d), removeFiles, removeUser, log: t => logs.push(t) }); };
const token = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
const begin = (user, age) => { const t = token(), id = worker('begin', { user_id: user, token: t }).id; admin(`update hochu_deletion_private.jobs set created_at = now() - interval ${q(age)} where id = ${q(id)}`); return { id, token: t, user }; };
const job = id => JSON.parse(admin(`select to_jsonb(j) from hochu_deletion_private.jobs j where id = ${q(id)}`));
const notes = () => admin(`select coalesce(string_agg(title || ' | ' || body, E'\\n' order by created_at), '') from public.notifications where recipient_id = ${q(boss)}`);

admin(`delete from hochu_deletion_private.jobs; delete from gimmi_ops_v151.alerts where key = 'account-deletion'; delete from gimmi_ops_v151.log where name = 'hochu-account-deletion-v31'`);
const boss = mkUser('boss'); admin(`insert into public.hochu_admins (user_id) values (${q(boss)})`);
const stuck1 = mkUser('stuck1'), stuck2 = mkUser('stuck2'), fine = [mkUser('fine1'), mkUser('fine2'), mkUser('fine3')];
// У первой застрявшей — файл, который хранилище не отдаёт удалить; у второй — служба входа отвечает ошибкой.
force(`insert into storage.objects (bucket_id, name) values ('hochu-request-images', ${q(stuck1 + '/ivanov-pasport.jpg')}), ('hochu-request-images', ${q(fine[0] + '/divan.jpg')})`);
admin(`update auth.users set email = 'ivanov.secret@example.test' where id = ${q(stuck1)}`);
broken.storage.add(stuck1); broken.auth.add(stuck2);
const J1 = begin(stuck1, '50 minutes'), J2 = begin(stuck2, '40 minutes'), JF = fine.map((u, i) => begin(u, `${30 - i * 5} minutes`));

console.log('1. Две застрявшие заявки и три обычные');
const order = [];
for (let i = 0; i < 5; i++) { const r = await pass(); order.push(r ? (r.id === J1.id ? 'S1' : r.id === J2.id ? 'S2' : 'F' + (JF.findIndex(x => x.id === r.id) + 1)) + ':' + r.state + (r.code ? ':' + r.code : '') : 'пусто'); }
check('за первые 5 проходов обе застрявшие получили по одной попытке, три обычные удалены', order.join(' ') === 'S1:failed:storage_503 S2:failed:auth_500 F1:done F2:done F3:done', order);
check('обычные аккаунты удалены полностью, файл удалён', admin(`select count(*) from auth.users where id in (${fine.map(q).join(',')})`) === '0' && JF.every(x => job(x.id).stage === 'done' && job(x.id).user_id === null) && removed.join() === fine[0] + '/divan.jpg', removed);
let a = job(J1.id), b = job(J2.id);
check('у застрявших записаны причина и число неудач; аккаунты на месте', a.fails === 1 && a.last_error === 'storage_503' && a.stage === 'files' && b.fails === 1 && b.last_error === 'auth_500' && admin(`select count(*) from auth.users where id in (${q(stuck1)}, ${q(stuck2)})`) === '2', [a, b]);

console.log('2. Пауза между повторами растёт до часа, сигнал — после шестой неудачи');
const waits = [];
const failOnce = id => { admin(`update hochu_deletion_private.jobs set lease_until = '-infinity' where id = ${q(id)}; update hochu_deletion_private.tick set last_at = clock_timestamp() - interval '1 minute'`); return runDeletion({ rpc: async (x, d) => worker(x, d), removeFiles, removeUser, log: t => logs.push(t) }); };
admin(`update hochu_deletion_private.jobs set lease_until = 'infinity' where id = ${q(J2.id)}`);   // вторая застрявшая пока ждёт
for (let i = 2; i <= 5; i++) { await failOnce(J1.id); waits.push(Math.round(Number(admin(`select extract(epoch from lease_until - clock_timestamp()) from hochu_deletion_private.jobs where id = ${q(J1.id)}`)) / 60)); }
check('после пяти неудач уведомлений нет; паузы после 2–5-й неудачи: 2, 4, 8, 16 минут', notes() === '' && waits.join() === '2,4,8,16' && job(J1.id).fails === 5, [waits, notes()]);
await failOnce(J1.id); waits.push(Math.round(Number(admin(`select extract(epoch from lease_until - clock_timestamp()) from hochu_deletion_private.jobs where id = ${q(J1.id)}`)) / 60));
let text = notes();
check('после шестой неудачи — одно уведомление с причиной и шагом', text.split('\n').length === 1 && /^Удаление аккаунта задерживается \| Заявка на удаление аккаунта не проходит: неудач подряд 6, причина storage_503 \(шаг files\)\. Заявка от \d\d\.\d\d\.\d{4}\. Заявок с ошибкой: 2\./.test(text), text);
check('в уведомлении, причине и журнале нет имени файла, почты и идентификатора человека', ![text, JSON.stringify(job(J1.id)).replace(stuck1, ''), logs.join('\n'), admin(`select coalesce(string_agg(error, ';'), '') from gimmi_ops_v151.log where name = 'hochu-account-deletion-v31'`)].some(t => /pasport|ivanov|example\.test/.test(t) || t.includes(stuck1)), text);
await failOnce(J1.id); waits.push(Math.round(Number(admin(`select extract(epoch from lease_until - clock_timestamp()) from hochu_deletion_private.jobs where id = ${q(J1.id)}`)) / 60));
await failOnce(J1.id); waits.push(Math.round(Number(admin(`select extract(epoch from lease_until - clock_timestamp()) from hochu_deletion_private.jobs where id = ${q(J1.id)}`)) / 60));
check('пауза не больше часа; седьмая и восьмая неудача уведомление не повторяют', waits.slice(4).join() === '32,60,60' && notes().split('\n').length === 1, [waits, notes()]);
admin(`update hochu_deletion_private.jobs set lease_until = '-infinity' where id = ${q(J2.id)}`);
for (let i = 2; i <= 6; i++) await failOnce(J2.id);
check('шестая неудача второй заявки в тот же час: уведомление по-прежнему одно', job(J2.id).fails === 6 && notes().split('\n').length === 1, notes());
const journal = admin(`select count(*) || '|' || count(*) filter (where status = 'error' and kind = 'task') || '|' || (array_agg(error order by id))[1] from gimmi_ops_v151.log where name = 'hochu-account-deletion-v31'`);
check('каждая неудача записана в журнал диспетчера с шагом и причиной', journal === '14|14|заявка на удаление: шаг files, причина storage_503, неудач подряд 1', journal);

console.log('3. «Здоровье» и состояние для человека');
admin(`insert into public.hochu_owners (user_id) values (${q(boss)}) on conflict do nothing`);
const usage = JSON.parse(admin('select gimmi_own157_private.usage()'));
check('CONTROL: в очереди 2, с ошибкой 2, последняя причина', usage.deletion.queue === 2 && usage.deletion.failed === 2 && usage.deletion.last_error === 'storage_503' && Boolean(usage.deletion.oldest_at), usage.deletion);
const status = (j, t = j.token) => JSON.parse(run(null, `select public.hochu_delete_status_v31(${q(j.id)}, ${q(t)})`).out || 'null');
admin(`update hochu_deletion_private.jobs set created_at = now() - interval '59 minutes' where id = ${q(J1.id)}; update hochu_deletion_private.jobs set created_at = now() - interval '61 minutes' where id = ${q(J2.id)}`);
check('человеку: до часа — обычное состояние, после часа — признак задержки; причина ему не отдаётся', status(J1).delayed === false && status(J1).stage === 'files' && status(J2).delayed === true && Object.keys(status(J2)).sort().join() === 'delayed,finished,stage', [status(J1), status(J2)]);
check('готовая заявка задержанной не считается; чужой токен состояние не открывает', status(JF[0]).finished === true && status(JF[0]).delayed === false && status(J2, token()) === null);

console.log('4. Сбой прошёл — заявки доходят до конца');
broken.storage.clear(); broken.auth.clear();
admin(`update hochu_deletion_private.jobs set lease_until = '-infinity' where stage <> 'done'`);
const end = [];
for (let i = 0; i < 2; i++) { admin(`update hochu_deletion_private.tick set last_at = clock_timestamp() - interval '1 minute'`); const r = await runDeletion({ rpc: async (x, d) => worker(x, d), removeFiles, removeUser, log: t => logs.push(t) }); end.push(r?.state); }
a = job(J1.id); b = job(J2.id);
check('хранилище и вход ожили: обе заявки завершены, счётчик неудач сброшен, аккаунтов нет', end.join() === 'done,done' && a.stage === 'done' && a.fails === 0 && b.stage === 'done' && admin(`select count(*) from auth.users where id in (${q(stuck1)}, ${q(stuck2)})`) === '0' && removed.includes(stuck1 + '/ivanov-pasport.jpg'), [end, a, b]);
check('в очереди пусто: «Здоровье» показывает 0', JSON.parse(admin('select gimmi_own157_private.usage()')).deletion.queue === 0);

console.log('5. Причина — только короткий код');
const extra = mkUser('extra'), JX = begin(extra, '1 minute');
admin(`update hochu_deletion_private.tick set last_at = clock_timestamp() - interval '1 minute'`); worker('claim');
worker('release', { id: JX.id, error: 'Файл ivanov-pasport.jpg не удалён, почта ivanov.secret@example.test' });
check('длинный текст с именем файла и почтой заменяется общим кодом', job(JX.id).last_error === 'processing_step_failed' && job(JX.id).fails === 1, job(JX.id));
worker('release', { id: JX.id, error: 'storage_step_failed' });
check('прежний код выложенной функции принимается как есть', job(JX.id).last_error === 'storage_step_failed' && job(JX.id).fails === 2);
worker('release', { id: JX.id });
check('успешный промежуточный шаг сбрасывает счётчик неудач и ожидание', job(JX.id).fails === 0 && job(JX.id).last_error === '' && admin(`select lease_until = '-infinity' from hochu_deletion_private.jobs where id = ${q(JX.id)}`) === 't');
check('коды причин: шаг и код ответа, тайм-аут, нет связи; посторонний текст не проходит', failCode('storage', { status: 503 }) === 'storage_503' && failCode('db_purge', { name: 'TimeoutError' }) === 'db_purge_timeout' && failCode('auth', new TypeError('fetch failed')) === 'auth_network'
  && codeOf(new Error('storage_503')) === 'storage_503' && codeOf(new Error('Не удалось удалить a/b.jpg')) === 'processing_step_failed' && codeOf(null) === 'processing_step_failed');
const guest = run(null, `select public.hochu_delete_worker_v31('release', ${q(JSON.stringify({ id: JX.id, error: 'x' }))}::jsonb)`);
check('очередь удаления закрыта от посетителей', !guest.ok && guest.err === 'permission denied for function hochu_delete_worker_v31' && admin('select count(*) from gimmi_core.deletion_gaps()') === '0', guest);
admin(`delete from hochu_deletion_private.jobs where id = ${q(JX.id)}; delete from hochu_deletion_private.markers where user_id = ${q(extra)}`);
/* Аудит 119, п. 819: состояние своего аккаунта — по нему сайт понимает, началось ли удаление, когда ответ потерялся. */
{
  const [calm, going, limited] = [mkUser('calm819'), mkUser('going819'), mkUser('limited819')];
  const state = who => run(who, 'select public.gimmi_account_state()').out;
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(limited)}, 'Нарушение правил')`);
  const first = begin(going, '1 minute'), second = worker('begin', { user_id: going, token: token() });
  check('состояние: обычный — без отметки, удаляемый — deleting, ограниченный — не deleting', state(calm) === '{"restricted": false}' && JSON.parse(state(going)).deleting === true && JSON.parse(state(limited)).restricted === true && !('deleting' in JSON.parse(state(limited))), [state(calm), state(going), state(limited)]);
  check('повторная заявка возвращает ту же, второй нет', second.id === first.id && admin(`select count(*) from hochu_deletion_private.jobs where user_id = ${q(going)}`) === '1', [first, second]);
  check('гостю состояние не отдаётся', !run(null, 'select public.gimmi_account_state()').ok);
}
console.log(`\nОчередь удаления аккаунтов: пройдено ${passed}, не пройдено ${failed}${failed ? ' — ' + fails.join(' | ') : ''}`);
process.exit(failed ? 1 : 0);
