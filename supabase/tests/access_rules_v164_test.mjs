// Новый аудит, пп. 567, 574, 587, 593: сторож на отказы схемы gimmi_access. На каждый отказ (raise exception) —
// запрещённое действие, точный текст отказа, сверка, что в базе ничего не изменилось, и то же действие без нарушения
// (чтобы отказ давало именно правило, а не сломанный сценарий). Образец — deal_rules_v164_test.mjs.
// Запросы идут так же, как у PostgREST: роль и ключ входа, адрес запроса, проверка gimmi_access.pre_request(), действие.
//   STAND_DB=<стенд> node supabase/tests/access_rules_v164_test.mjs
import { execFileSync } from 'node:child_process';
import { q, admin, mkUser } from './roles_v116_lib.mjs';
import { together } from './deal_lib.mjs';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_full' };
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
// Отказ засчитывается только с ожидаемым текстом (и подсказкой, если она есть).
const refused = (r, reason, hint = null) => !r.ok && reason.test(r.err || '') && (hint === null || r.hint === hint);
/* claims — что лежит в ключе входа (null — гость); path — адрес запроса, как его видит проверка. */
function call(claims, path, sql) {
  const role = claims ? 'authenticated' : 'anon', jwt = JSON.stringify(claims ? { role, ...claims } : { role });
  const head = `set role ${role}; select set_config('request.jwt.claims', ${q(jwt)}, false), set_config('request.path', ${q(path)}, false), set_config('request.method', 'POST', false); select gimmi_access.pre_request();`;
  try {
    const out = execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', `${head} ${sql};`], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim().split('\n').slice(2).join('\n');
    return { ok: true, out };
  } catch (e) {
    const text = String(e.stderr || e);
    return { ok: false, err: text.replace(/^.*?ERROR:\s*/s, '').split('\n')[0], hint: (text.match(/^HINT:\s*(.*)$/m) || [])[1] || '' };
  }
}
const one = sql => admin(sql).split('\n').pop();
const session = (uid, aal = 'aal1') => one(`insert into auth.sessions (id, user_id, aal, created_at) values (gen_random_uuid(), ${q(uid)}, '${aal}', now()) returning id`);
const key = (uid, sid, aal = 'aal1') => ({ sub: uid, session_id: sid, aal });
const factor = uid => one(`insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at, secret) values (gen_random_uuid(), ${q(uid)}, 'totp', 'verified', now(), now(), 's') returning id`);
const about = uid => one(`select coalesce(about, '') from public.profiles where id = ${q(uid)}`);
const edit = (uid, text) => `update public.profiles set about = ${q(text)} where id = ${q(uid)}`;

check('проверка перед запросом на стенде включена', one(`select (gimmi_access.selfcheck()->>'flag') || ',' || (gimmi_access.selfcheck()->>'pre_request')`) === 'true,gimmi_access.pre_request');

console.log('1. Вход без кода при включённой защите (gimmi_access.pre_request, п. 567)');
{
  const U = mkUser('mfa'), sid = session(U); factor(U);
  const r = call(key(U, sid), '/profiles', edit(U, 'без кода'));
  check('правило 1: без кода запрос не выполняется — «Подтверди вход кодом из приложения», подсказка mfa_required', refused(r, /^Подтверди вход кодом из приложения$/, 'mfa_required') && about(U) === '', [r, about(U)]);
  const open = call(key(U, sid), '/rpc/gimi_mfa_status_v144', 'select public.gimi_mfa_status_v144()');
  check('узнать состояние защиты без кода можно — иначе окно кода не открыть', open.ok && /"enabled"\s*:\s*true/.test(open.out), open);
  const ok = call(key(U, sid, 'aal2'), '/profiles', edit(U, 'с кодом'));
  check('тот же запрос с кодом выполняется', ok.ok && about(U) === 'с кодом', ok);
  const P = mkUser('plain'), ps = session(P), plain = call(key(P, ps), '/profiles', edit(P, 'без защиты'));
  check('у человека без защиты тот же запрос выполняется без кода', plain.ok && about(P) === 'без защиты', plain);
}

console.log('2. Закрытый сеанс (gimmi_access.pre_request, п. 587)');
{
  const U = mkUser('gone'), sid = session(U), other = session(U);
  admin(`delete from auth.sessions where id = ${q(sid)}`);
  const r = call(key(U, sid), '/profiles', edit(U, 'после выхода'));
  check('правило 2: закрытый сеанс не работает — «Сеанс завершён. Войди заново.», подсказка session_ended', refused(r, /^Сеанс завершён\. Войди заново\.$/, 'session_ended') && about(U) === '', [r, about(U)]);
  const status = call(key(U, sid), '/rpc/gimi_mfa_status_v144', 'select public.gimi_mfa_status_v144()');
  check('для закрытого сеанса исключений нет', refused(status, /^Сеанс завершён\. Войди заново\.$/, 'session_ended'), status);
  const ok = call(key(U, other), '/profiles', edit(U, 'другое устройство'));
  check('тот же запрос с живого сеанса выполняется', ok.ok && about(U) === 'другое устройство', ok);
  admin(`update auth.sessions set not_after = now() - interval '1 minute' where id = ${q(other)}`);
  const late = call(key(U, other), '/profiles', edit(U, 'срок вышел'));
  check('сеанс с истёкшим сроком — тот же отказ, запись не изменилась', refused(late, /^Сеанс завершён\. Войди заново\.$/, 'session_ended') && about(U) === 'другое устройство', late);
  const guest = call(null, '/requests', 'select count(*) from public.requests');
  check('гостя проверка не касается', guest.ok, guest);
}

console.log('3. Проверка текущего пароля (gimmi_password_check, п. 574)');
{
  const U = mkUser('pass'), sid = session(U), tries = () => one(`select count(*) from gimmi_access.password_checks where user_id = ${q(U)}`);
  admin(`update auth.users set encrypted_password = extensions.crypt('верный-пароль-10', extensions.gen_salt('bf', 4)) where id = ${q(U)}`);
  const ask = (password, claims = key(U, sid)) => call(claims, '/rpc/gimmi_password_check', `select public.gimmi_password_check(${q(password)})`);
  const nobody = call({}, '/rpc/gimmi_password_check', `select public.gimmi_password_check('x')`);
  check('правило 3: без входа — «Войди в аккаунт», попытка не записана', refused(nobody, /^Войди в аккаунт$/) && one('select count(*) from gimmi_access.password_checks') === '0', nobody);
  check('верный пароль подтверждается, попытка не записывается', ask('верный-пароль-10').out === 't' && tries() === '0');
  admin(`update auth.users set encrypted_password = 'не-хеш' where id = ${q(U)}`);
  const broken = ask('верный-пароль-10');
  check('правило 4: пароль хранится в непонятном виде — «Не удалось проверить пароль. Выйди и нажми «Не помню пароль».», попытка не записана',
    refused(broken, /^Не удалось проверить пароль\. Выйди и нажми «Не помню пароль»\.$/) && tries() === '0', [broken, tries()]);
  admin(`update auth.users set encrypted_password = '$2a$04$abc' where id = ${q(U)}`);
  const cut = ask('верный-пароль-10');
  check('то же — когда запись похожа на обычную, но испорчена', refused(cut, /^Не удалось проверить пароль\. Выйди и нажми «Не помню пароль»\.$/) && tries() === '0', [cut, tries()]);
  admin(`update auth.users set encrypted_password = extensions.crypt('верный-пароль-10', extensions.gen_salt('bf', 4)) where id = ${q(U)}`);
  for (let i = 0; i < 5; i++) ask('неверный-' + i);
  const sixth = ask('верный-пароль-10');
  check('правило 5: после пяти неверных вводов — «Слишком много попыток. Подожди 15 минут и попробуй снова.», даже с верным паролем; шестая попытка не записана',
    tries() === '5' && refused(sixth, /^Слишком много попыток\. Подожди 15 минут и попробуй снова\.$/), [sixth, tries()]);
  admin(`update gimmi_access.password_checks set at = now() - interval '16 minutes' where user_id = ${q(U)}`);
  check('через 15 минут тот же верный пароль снова подтверждается', ask('верный-пароль-10').out === 't');
  // Аудит 118, п. 857: предел не обойти, отправив всё в один миг. Пароль хранится с настоящей (медленной) солью — запросы встречаются.
  admin(`delete from gimmi_access.password_checks where user_id = ${q(U)}; update auth.users set encrypted_password = extensions.crypt('верный-пароль-10', extensions.gen_salt('bf', 10)) where id = ${q(U)}`);
  const rush = await together(...Array.from({ length: 30 }, (_, i) => [U, `select public.gimmi_password_check('перебор-${i}')`]));
  const no = rush.filter(r => !r.ok);
  check('п. 857: 30 неверных паролей разом — засчитано ровно 5, остальные 25 получили отказ с тем же текстом',
    tries() === '5' && no.length === 25 && no.every(r => /^Слишком много попыток\. Подожди 15 минут и попробуй снова\.$/.test(r.err)), [tries(), no.length, no[0]]);
  admin(`delete from gimmi_access.password_checks where user_id = ${q(U)}`);
  check('п. 857: после паузы верный пароль снова подтверждается', ask('верный-пароль-10').out === 't' && tries() === '0');
  factor(U);
  const weak = call(key(U, sid), '/rpc/gimmi_password_check', `select public.gimmi_password_check('верный-пароль-10')`);
  check('при включённой защите без кода пароль не проверяется (общая проверка входа)', refused(weak, /^Подтверди вход кодом из приложения$/, 'mfa_required'), weak);
  check('с кодом — проверяется', ask('верный-пароль-10', key(U, sid, 'aal2')).out === 't');
}

console.log('4. Снятие входа с кодом через поддержку (gimmi_mfa_reset, п. 593)');
{
  const owner = mkUser('owner'), moder = mkUser('moder'), U = mkUser('lost'), plain = mkUser('nomfa'), other = mkUser('other');
  admin(`insert into public.hochu_owners (user_id) values (${q(owner)}); insert into public.hochu_admins (user_id) values (${q(moder)})`);
  factor(U);
  const so = session(owner), sm = session(moder), su = session(U), sx = session(other);
  const reset = (claims, action, data = null) => call(claims, '/rpc/gimmi_mfa_reset', `select public.gimmi_mfa_reset(${q(action)}${data ? ', ' + q(JSON.stringify(data)) + '::jsonb' : ''})`);
  const rows = () => one('select count(*) from gimmi_access.mfa_resets'), jobs = () => one(`select count(*) from gimmi_ops_v151.jobs where kind = 'access:mfa_reset'`);
  const nobody = call({}, '/rpc/gimmi_mfa_reset', `select public.gimmi_mfa_reset('state')`);
  check('правило 6: без входа — «Войди в аккаунт»', refused(nobody, /^Войди в аккаунт$/), nobody);
  const stranger = reset(key(other, sx), 'request', { user: U, note: 'посторонний' });
  check('правило 7: обычный человек чужую защиту не трогает — «Раздел доступен только администраторам», просьбы нет', refused(stranger, /^Раздел доступен только администраторам$/) && rows() === '0' && jobs() === '0', stranger);
  const byModer = reset(key(moder, sm), 'request', { user: U, note: 'модератор' });
  check('правило 8: модератор — «Снять вход с кодом может только владелец площадки», просьбы нет', refused(byModer, /^Снять вход с кодом может только владелец площадки$/) && rows() === '0' && jobs() === '0', byModer);
  const bad = reset(key(owner, so), 'request', { user: 'не-номер' });
  check('правило 9: вместо номера пользователя что-то другое — «Некорректный пользователь», просьбы нет', refused(bad, /^Некорректный пользователь$/) && rows() === '0', bad);
  const self = reset(key(owner, so), 'request', { user: owner });
  check('правило 10: себе — «Свою защиту отключи в настройках: «Безопасность»», просьбы нет', refused(self, /^Свою защиту отключи в настройках: «Безопасность»$/) && rows() === '0', self);
  const off = reset(key(owner, so), 'request', { user: plain });
  check('правило 11: у аккаунта нет защиты — «У этого аккаунта вход с кодом не включён», просьбы нет', refused(off, /^У этого аккаунта вход с кодом не включён$/) && rows() === '0', off);
  const what = reset(key(owner, so), 'drop', { user: U });
  check('правило 12: незнакомое действие — «Неизвестное действие», просьбы нет', refused(what, /^Неизвестное действие$/) && rows() === '0', what);
  const ok = reset(key(owner, so), 'request', { user: U, note: 'письмо с почты аккаунта, три вопроса' });
  check('та же просьба от владельца площадки принята: одна запись, одно задание через 72 часа, защита на месте',
    ok.ok && /"changed"\s*:\s*true/.test(ok.out) && rows() === '1' && jobs() === '1'
    && one(`select round(extract(epoch from due_at - asked_at) / 3600) from gimmi_access.mfa_resets where user_id = ${q(U)}`) === '72'
    && one(`select count(*) from auth.mfa_factors where user_id = ${q(U)}`) === '1', ok);
  const noCode = reset(key(U, su), 'cancel');
  check('правило 13: хозяин без кода отменить не может (общая проверка входа), просьба на месте',
    refused(noCode, /^Подтверди вход кодом из приложения$/, 'mfa_required') && one(`select count(*) from gimmi_access.mfa_resets where user_id = ${q(U)} and cancelled_at is null`) === '1', noCode);
  const cancel = reset(key(U, su, 'aal2'), 'cancel');
  check('та же отмена с кодом проходит', cancel.ok && /"changed"\s*:\s*true/.test(cancel.out) && one(`select count(*) from gimmi_access.mfa_resets where user_id = ${q(U)} and cancelled_at is not null`) === '1', cancel);
}

console.log('5. Уведомление о событии безопасности (gimmi_access.notify, п. 575)');
{
  const U = mkUser('notice'), count = () => one(`select count(*) from public.notifications where recipient_id = ${q(U)}`);
  let err = '';
  try { admin(`select gimmi_access.notify(${q(JSON.stringify({ user: U, event: 'нет-такого' }))}::jsonb)`); } catch (e) { err = String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0]; }
  check('правило 14: незнакомое событие — «Неизвестное событие безопасности: …», уведомления нет', /^Неизвестное событие безопасности: нет-такого$/.test(err) && count() === '0', err);
  admin(`select gimmi_access.notify(${q(JSON.stringify({ user: U, event: 'password' }))}::jsonb)`);
  check('известное событие — одно уведомление «Безопасность: пароль изменён»', count() === '1' && one(`select title from public.notifications where recipient_id = ${q(U)}`) === 'Безопасность: пароль изменён');
  const guest = call(null, '/rpc/gimmi_mfa_reset', `select public.gimmi_mfa_reset('state')`);
  check('гостю функции защиты аккаунта не выданы', !guest.ok && /permission denied for function gimmi_mfa_reset/.test(guest.err), guest);
}

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
if (failed) { console.log('Не пройдено:\n - ' + fails.join('\n - ')); process.exit(1); }
