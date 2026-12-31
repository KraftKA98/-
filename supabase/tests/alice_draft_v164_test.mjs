// Новый аудит, п. 535: номер черновика навыка Алисы на настоящей базе — повторное «да» не создаёт копию желания.
// Навык — настоящий (alice-core.mjs), база — стенд, вызовы идут от имени службы, как у вебхука.
//   STAND_DB=<стенд> node supabase/tests/alice_draft_v164_test.mjs
import { spawn } from 'node:child_process';
import { q, admin, mkUser } from './roles_v116_lib.mjs';
import { handleAlice, TEXTS } from '../functions/gimi-alice-v146/alice-core.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 500)); } };
const SERVICE = `select set_config('request.jwt.claims', '{"role":"service_role"}', false);`;
const sqlOf = (name, a) => `select public.${name}(${Object.entries(a).map(([k, v]) => `${k} => ${typeof v === 'number' ? v : q(v)}`).join(', ')})`;
const service = sql => JSON.parse(admin(SERVICE + ' ' + sql).split('\n').pop());
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const YA = 'ALICE-DRAFT-TEST-' + Date.now(), user = mkUser('alice');
admin(`insert into gimi_v146_private.links (user_id, yandex_id, id_kind) values (${q(user)}, ${q(YA)}, 'user')`);
const wishes = () => Number(admin(`select count(*) from public.requests where buyer_id = ${q(user)}`));
// База вебхука: slow — запись проходит, но ответ приходит позже предела ожидания (как при задержке 3,3 с).
const state = { slow: false, calls: [] };
const db = { async rpc(name, a) {
  state.calls.push(name + ('p_draft' in a ? ':' + a.p_draft : ''));
  const r = service(sqlOf(name, a));
  if (state.slow && name === 'gimi_alice_publish_v146') throw new Error(name + ': The operation was aborted due to timeout');
  return r;
} };
let n = 0;
const say = async (command, session = {}) => (await handleAlice({ db, env: { ALICE_SKILL_ID: 'skill-1' }, body: {
  request: { command, original_utterance: command, type: 'SimpleUtterance', nlu: { tokens: command.split(' '), entities: [], intents: {} } },
  session: { message_id: n++, session_id: 's1', skill_id: 'skill-1', user: { user_id: YA }, application: { application_id: 'APP-' + YA }, new: false },
  state: { session }, version: '1.0' } })).json;

console.log('1. Задержка ответа базы и два «да»');
calm();
let r = await say('ищу диван до 30 тысяч в москве');
const draft = r.session_state.d?.i;
check('черновик дошёл до подтверждения и получил номер', r.session_state.step === 'confirm' && /^[a-z0-9]{16}$/.test(draft || ''), r.session_state);
state.slow = true; r = await say('да', r.session_state);
check('ответ базы задержан: навык просит попробовать ещё раз, желание уже в базе', r.response.text === TEXTS.fail && wishes() === 1 && r.session_state.d?.i === draft, [r.response.text, wishes()]);
state.slow = false; r = await say('да', r.session_state);
const id1 = admin(`select id from public.requests where buyer_id = ${q(user)}`);
check('второе «да»: «Готово», желание одно, ссылка ведёт на него', r.response.text === TEXTS.done && wishes() === 1 && r.response.buttons.some(b => b.url.endsWith('?wish=' + id1)), [r.response.text, wishes()]);
check('номер записан у желания, вызов шёл с номером', admin(`select count(*) from gimi_v146_private.drafts d join gimi_v146_private.links l on l.id = d.link_id where l.yandex_id = ${q(YA)} and d.draft = ${q(draft)} and d.request_id = ${q(id1)}`) === '1'
  && state.calls.filter(c => c === 'gimi_alice_publish_v146:' + draft).length === 2, state.calls);

console.log('2. Функция базы: повтор, новый номер, без номера');
const pub = (extra = {}) => service(sqlOf('gimi_alice_publish_v146', { p_user_id: YA, p_app_id: '', p_title: 'Велосипед детский', p_description: 'Тест', p_category: 'Велосипеды', p_city: 'Казань', p_budget: 9000, ...extra }));
calm(); let a = pub({ p_draft: 'draft-0000-0001' }), b = pub({ p_draft: 'draft-0000-0001' });
check('тот же номер: то же желание и пометка повтора', a.ok && b.ok && a.id === b.id && b.repeat === true && !a.repeat && wishes() === 2, [a, b]);
calm(); a = pub({ p_draft: 'draft-0000-0002' });
check('другой номер: новое желание', a.ok && a.id !== b.id && wishes() === 3, a);
calm(); a = pub(); const a2 = pub();
check('без номера (выложенная раньше функция): работает как прежде, каждое «да» — желание', a.ok && a2.ok && a.id !== a2.id && wishes() === 5, [a, a2]);
calm(); a = pub({ p_draft: 'x' }); const a3 = pub({ p_draft: 'x' });
check('негодный номер не принимается за номер', a.ok && a3.ok && a.id !== a3.id && admin(`select count(*) from gimi_v146_private.drafts where draft = 'x'`) === '0', [a, a3]);
const other = mkUser('alice2'), YA2 = YA + '-2';
admin(`insert into gimi_v146_private.links (user_id, yandex_id, id_kind) values (${q(other)}, ${q(YA2)}, 'user')`);
calm(); a = pub({ p_user_id: YA2, p_draft: 'draft-0000-0001' });
check('чужой номер не отдаёт чужое желание', a.ok && !a.repeat && a.id !== b.id && admin(`select buyer_id from public.requests where id = ${q(a.id)}`) === other, a);

console.log('3. «Слишком часто»: причина названа, номер не сгорает');
admin(`delete from public.requests where buyer_id = ${q(user)} and id <> ${q(id1)}`);   // суточный предел (10) здесь не проверяем
calm();
const fast = [1, 2, 3].map(i => pub({ p_draft: 'draft-fast-000' + i }));
check('три публикации разрешены, три записи счётчика', fast.every(x => x.ok) &&
  admin(`select coalesce(sum(used),0) from gimi_launch_private.rate_windows where actor = ${q(user)} and kind = 'publication' and seconds = 60`) === '3', fast);
// Фиксированные минутные окна сменяются по часам сервера. В стенде заполнить текущее и следующее
// окно теми же тремя действиями, чтобы две независимые проверки отказа не зависели от секунды запуска CI.
// До заполнения выше проверено, что первые три настоящих RPC успешно израсходовали ровно три попытки.
admin(`insert into gimi_launch_private.rate_windows(actor,kind,window_at,seconds,used)
  select ${q(user)}, 'publication', date_trunc('minute',clock_timestamp()) + n * interval '1 minute', 60, 3
  from generate_series(0,1) n
  on conflict(actor,kind,seconds,window_at) do update set used=excluded.used`);
const before = wishes(); a = pub({ p_draft: 'draft-fast-0004' });
check('четвёртая публикация за минуту: отказ too_fast, желания нет, номер свободен', a.ok === false && a.reason === 'too_fast' && wishes() === before && admin(`select count(*) from gimi_v146_private.drafts where draft = 'draft-fast-0004'`) === '0', a);
r = await say('да', { step: 'confirm', d: { t: 'Самокат', k: 'Самокаты и гироскутеры', b: 5000, c: 'Казань', n: '', i: 'draft-fast-0005' } });
check('навык: черновик сохранён, просит подождать минуту', r.response.text === TEXTS.tooFast && r.session_state.step === 'confirm' && r.session_state.d.t === 'Самокат' && wishes() === before, r);
calm(); r = await say('да', r.session_state);
check('через минуту то же «да» публикует сохранённое желание', r.response.text === TEXTS.done && wishes() === before + 1 && admin(`select title from public.requests where buyer_id = ${q(user)} order by created_at desc limit 1`) === 'Самокат', r.response.text);

console.log('4. Два одновременных «да»');
calm();
const psql = sql => new Promise(done => { const p = spawn('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql], { env: { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_full' } }); let out = ''; p.stdout.on('data', d => out += d); p.on('close', () => done(out.trim().split('\n'))); });
const call = sqlOf('gimi_alice_publish_v146', { p_user_id: YA, p_app_id: '', p_title: 'Коляска прогулочная', p_description: '', p_category: 'Коляски и автокресла', p_city: 'Казань', p_budget: 7000, p_draft: 'draft-same-0001' });
const first = psql(`begin; ${SERVICE} ${call}; select pg_sleep(1.5); commit;`);
await new Promise(ok => setTimeout(ok, 400));
const t0 = Date.now(), second = await psql(`${SERVICE} ${call};`), waited = Date.now() - t0, f = await first;
const ja = JSON.parse(f.find(l => l.includes('"ok"'))), jb = JSON.parse(second.find(l => l.includes('"ok"')));
check('второе «да» ждёт первое и получает то же желание', ja.ok && jb.ok && ja.id === jb.id && jb.repeat === true && waited > 700
  && admin(`select count(*) from public.requests where buyer_id = ${q(user)} and title = 'Коляска прогулочная'`) === '1', [ja, jb, waited]);

console.log('5. Очистка и права');
admin(`update gimi_v146_private.drafts set created_at = now() - interval '3 days' where draft = 'draft-fast-0002'`);
const task = admin(`select every || '|' || enabled || '|' || (gimmi_ops_v151.resolve(fn, false) is not null) from gimmi_ops_v151.tasks where name = 'gimmi-alice-drafts-clean'`);
check('задача диспетчера раз в сутки убирает номера старше двух суток, свежие остаются', task === '1 day|true|true' && admin(`select gimmi_ops_v151.run_task('gimmi-alice-drafts-clean', now())`) === 'ok'
  && admin(`select count(*) filter (where draft = 'draft-fast-0002') || '|' || count(*) filter (where draft = 'draft-fast-0001') from gimi_v146_private.drafts`) === '0|1', task);
admin(`delete from public.requests where id = ${q(id1)}`);
check('желание удалено — номер уходит вместе с ним', admin(`select count(*) from gimi_v146_private.drafts where draft = ${q(draft)}`) === '0');
check('номера закрыты от посетителей, функция — только службе, правило удаления данных цело',
  admin(`select has_table_privilege('authenticated', 'gimi_v146_private.drafts', 'select')::text || has_function_privilege('authenticated', 'public.gimi_alice_publish_v146(text,text,text,text,text,text,numeric,text)', 'execute')
    || has_function_privilege('anon', 'public.gimi_alice_publish_v146(text,text,text,text,text,text,numeric,text)', 'execute') || has_function_privilege('service_role', 'public.gimi_alice_publish_v146(text,text,text,text,text,text,numeric,text)', 'execute')
    || (select count(*) from gimmi_core.deletion_gaps()) || (select count(*) from pg_proc where proname = 'gimi_alice_publish_v146')`) === 'falsefalsefalsetrue01');
admin(`delete from auth.users where id in (${q(user)}, ${q(other)})`);
check('аккаунт удалён — привязка и номера удалены', admin(`select count(*) from gimi_v146_private.drafts d join gimi_v146_private.links l on l.id = d.link_id where l.yandex_id like ${q(YA + '%')}`) === '0');
console.log(`\nНомер черновика Алисы: пройдено ${passed}, не пройдено ${failed}${failed ? ' — ' + fails.join(' | ') : ''}`);
process.exit(failed ? 1 : 0);
