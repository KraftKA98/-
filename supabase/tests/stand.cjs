// Изолированный стенд Гимми для браузерных тестов: сайт из рабочей папки + локальная тестовая база (полная копия схемы с политиками доступа).
// Все обращения к Supabase перехватываются и выполняются в локальной базе от имени роли гостя или вошедшего пользователя —
// как это делает PostgREST. До рабочего проекта не доходит ни один запрос. Вход имитируется (сессии выдаёт стенд), файлы и SMS не отправляются.
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const { devices } = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const HOST = 'https://vpgzqrwjttyasympoxjm.supabase.co';
const env = { ...process.env, PGHOST: process.env.PGHOST || '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_full' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const ident = name => { if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw Object.assign(Error('bad identifier ' + name), { code: 'PGRST100' }); return '"' + name + '"'; };
function psql(sql) {
  try { return execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-c', sql], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim(); }
  catch (e) {
    const text = String(e.stderr || e), m = text.match(/ERROR:\s+([0-9A-Z]{5}):\s*([^\n]*)/), part = name => (text.match(new RegExp('\\n' + name + ':\\s+([^\\n]*)')) || [])[1] || null;
    throw Object.assign(Error(m ? m[2] : text.slice(0, 300)), { code: m ? m[1] : 'XX000', hint: part('HINT'), details: part('DETAIL') });
  }
}
const admin = psql;
/* Новый аудит, пп. 567, 587: PostgREST перед каждым запросом выполняет функцию из настройки pgrst.db_pre_request роли
   authenticator (общую или для этой базы — вторая важнее). Стенд читает ту же настройку и вызывает ту же функцию после
   роли и ключа входа и до самого запроса: отказ функции — отказ запроса. Настройки нет — ничего не вызывается.
   preRequest.reload() — перечитать настройку (тест включил или выключил проверку). */
let preFn;
function preRequest() {
  if (preFn === undefined) {
    const name = admin(`select coalesce((select split_part(c, '=', 2) from pg_db_role_setting s, unnest(s.setconfig) c
      where s.setrole = (select oid from pg_roles where rolname = 'authenticator') and c like 'pgrst.db_pre_request=%'
        and s.setdatabase in (0, (select oid from pg_database where datname = current_database())) order by s.setdatabase desc limit 1), '')`);
    preFn = /^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/.test(name) && admin(`select to_regprocedure(${q(name + '()')}) is not null`) === 't' ? name : '';
  }
  return preFn;
}
preRequest.reload = () => { preFn = undefined; };
/* who.claims — что ещё лежит в ключе входа: номер сеанса и уровень входа (session_id, aal), см. «Настоящий вход» ниже.
   call: { path, method } — адрес запроса, как его видит функция проверки (request.path); pre: false — запрос идёт не через
   PostgREST (Storage, Realtime), проверка перед запросом не вызывается, действуют только права строк. */
const as = (who, call = {}) => {
  const claims = who ? { sub: who.id, role: 'authenticated', email: who.email, ...(who.claims || {}) } : { role: 'anon' };
  const fn = call.pre === false ? '' : preRequest();
  return `set role ${who ? 'authenticated' : 'anon'}; select set_config('request.jwt.claims', ${q(JSON.stringify(claims))}, false);`
    + ` select set_config('request.path', ${q(call.path || '')}, false), set_config('request.method', ${q(call.method || 'POST')}, false);`
    + (fn ? ` select ${fn}();` : '');
};
/* Строки настройки (роль, ключ входа, адрес запроса) psql тоже печатает. Ответ самого запроса — то, что после метки:
   пустой ответ (функция вернула NULL) — это 'null', как у PostgREST, а не последняя строка настройки
   («/rpc/имя|POST» разбиралась как JSON и давала ошибку XX000 там, где настоящий сервер отвечает null). */
const ANSWER = '--stand:answer--';
const runAs = (who, sql, call) => { const out = psql(`${as(who, call)} select ${q(ANSWER)}; ${sql};`); return out.slice(out.lastIndexOf(ANSWER) + ANSWER.length).split('\n').filter(Boolean).pop() || 'null'; };

/* ---------- Разбор запросов в стиле PostgREST ---------- */
function splitTop(text) { const out = []; let depth = 0, quote = false, cur = ''; for (const ch of text) { if (ch === '"') quote = !quote; if (!quote && ch === '(') depth += 1; if (!quote && ch === ')') depth -= 1; if (!quote && depth === 0 && ch === ',') { out.push(cur); cur = ''; } else cur += ch; } if (cur) out.push(cur); return out; }
const unq = v => /^".*"$/.test(v) ? v.slice(1, -1).replace(/\\"/g, '"') : v;
function condition(col, expr) {
  let not = false; if (expr.startsWith('not.')) { not = true; expr = expr.slice(4); }
  const dot = expr.indexOf('.'), op = dot < 0 ? expr : expr.slice(0, dot), val = dot < 0 ? '' : expr.slice(dot + 1), c = ident(col); let sql;
  const simple = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };
  if (simple[op]) sql = `${c} ${simple[op]} ${q(unq(val))}`;
  else if (op === 'like' || op === 'ilike') sql = `${c} ${op} ${q(unq(val).replace(/\*/g, '%'))}`;
  else if (op === 'is') sql = `${c} is ${/^(null|true|false|unknown)$/.test(val) ? val : 'null'}`;
  else if (op === 'in') { const items = splitTop(val.replace(/^\(|\)$/g, '')).map(unq); sql = items.length ? `${c} in (${items.map(q).join(',')})` : 'false'; }
  else if (op === 'cs') sql = `${c} @> ${q(val)}`;
  else if (op === 'cd') sql = `${c} <@ ${q(val)}`;
  else if (op === 'ov') sql = `${c} && ${q(val)}`;
  else throw Object.assign(Error('unsupported filter ' + op), { code: 'PGRST100' });
  return not ? `not (${sql})` : sql;
}
function logic(kind, body) {
  const parts = splitTop(body.replace(/^\(|\)$/g, '')).map(item => {
    const m = item.match(/^(not\.)?(or|and)(\(.*\))$/s); if (m) return (m[1] ? 'not ' : '') + logic(m[2], m[3]);
    const dot = item.indexOf('.'); return condition(item.slice(0, dot), item.slice(dot + 1));
  });
  return '(' + (parts.length ? parts.join(kind === 'or' ? ' or ' : ' and ') : 'true') + ')';
}
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);
function where(params) {
  const out = [];
  for (const [key, value] of params) { if (RESERVED.has(key)) continue; if (key === 'or' || key === 'and') out.push(logic(key, value)); else if (key === 'not.or' || key === 'not.and') out.push('not ' + logic(key.slice(4), value)); else out.push(condition(key, value)); }
  return out.length ? ' where ' + out.join(' and ') : '';
}
function columns(select) {
  if (!select || select === '*') return '*';
  const cols = [];
  for (const raw of splitTop(select)) {
    const item = raw.trim(); if (!item) continue;
    if (item.includes('(')) continue; /* вложенные таблицы стенд не разворачивает */
    if (item === '*') return '*';
    const m = item.match(/^(?:([a-z_][a-z0-9_]*):)?([a-z_][a-z0-9_]*)(?:::[a-z0-9_]+)?$/i); if (!m) return '*';
    cols.push(m[1] ? `${ident(m[2])} as ${ident(m[1])}` : ident(m[2]));
  }
  return cols.length ? cols.join(', ') : '*';
}
function tail(params) {
  let sql = '';
  const order = params.get('order');
  if (order) sql += ' order by ' + splitTop(order).map(item => { const [col, ...mods] = item.split('.'); return ident(col) + (mods.includes('desc') ? ' desc' : ' asc') + (mods.includes('nullsfirst') ? ' nulls first' : mods.includes('nullslast') ? ' nulls last' : ''); }).join(', ');
  if (/^\d+$/.test(params.get('limit') || '')) sql += ' limit ' + params.get('limit');
  if (/^\d+$/.test(params.get('offset') || '')) sql += ' offset ' + params.get('offset');
  return sql;
}

let fnCache = null;
function functions() {
  if (!fnCache) { fnCache = new Map(); for (const row of JSON.parse(admin(`select coalesce(jsonb_agg(jsonb_build_object('name', p.proname, 'args', coalesce(p.proargnames[1:p.pronargs], '{}'), 'types', (select coalesce(array_agg(format_type(t, null) order by o), '{}') from unnest(p.proargtypes) with ordinality as a(t, o)), 'set', p.proretset, 'ret', format_type(p.prorettype, null))), '[]') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'`))) { if (!fnCache.has(row.name)) fnCache.set(row.name, []); fnCache.get(row.name).push(row); } }
  return fnCache;
}
function literal(value, type) {
  if (value === null || value === undefined) return 'null::' + type;
  if (type === 'json' || type === 'jsonb') return q(JSON.stringify(value)) + '::' + type;
  if (type.endsWith('[]')) { const items = Array.isArray(value) ? value : [value]; return q('{' + items.map(v => v === null ? 'NULL' : '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"').join(',') + '}') + '::' + type; }
  return q(typeof value === 'object' ? JSON.stringify(value) : String(value)) + '::' + type;
}
function rpc(who, name, args) {
  const keys = Object.keys(args || {}), list = functions().get(name) || [];
  const fn = list.find(f => keys.every(k => f.args.includes(k)) && f.args.length >= keys.length) || list[0];
  if (!fn) throw Object.assign(Error(`function public.${name} not found`), { code: 'PGRST202' });
  const call = `public.${ident(name)}(${keys.map(k => `${ident(k)} => ${literal(args[k], fn.types[fn.args.indexOf(k)] || 'text')}`).join(', ')})`;
  const at = { path: '/rpc/' + name, method: 'POST' };
  if (fn.ret === 'void') { runAs(who, `select ${call}`, at); return null; }
  const table = fn.set || fn.ret === 'record';
  return JSON.parse(runAs(who, fn.set ? `select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from ${call} t` : `select coalesce(to_jsonb(${call}), 'null'::jsonb)`, at) || 'null') ?? (table ? [] : null);
}
function rest(who, method, table, params, body, prefer) {
  const t = 'public.' + ident(table), w = where(params), go = (actor, sql) => runAs(actor, sql, { path: '/' + table, method });
  if (method === 'GET' || method === 'HEAD') {
    const rows = method === 'HEAD' ? [] : JSON.parse(go(who, `select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from (select ${columns(params.get('select'))} from ${t}${w}${tail(params)}) r`));
    const count = /count=(exact|estimated|planned)/.test(prefer) ? Number(go(who, `select count(*) from ${t}${w}`)) : null;
    return { rows, count };
  }
  const returning = `returning *`, wrap = dml => `with done as (${dml} ${returning}) select coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb) from (select ${columns(params.get('select'))} from done) d`;
  if (method === 'POST') {
    const list = Array.isArray(body) ? body : [body || {}], keys = [...new Set(list.flatMap(item => Object.keys(item)))];
    if (!keys.length) return { rows: JSON.parse(go(who, wrap(`insert into ${t} default values`))) };
    const cols = keys.map(ident).join(', '), conflict = params.get('on_conflict');
    let tailSql = '';
    if (/resolution=ignore-duplicates/.test(prefer)) tailSql = ` on conflict${conflict ? ' (' + conflict.split(',').map(ident).join(', ') + ')' : ''} do nothing`;
    else if (/resolution=merge-duplicates/.test(prefer) && conflict) tailSql = ` on conflict (${conflict.split(',').map(ident).join(', ')}) do update set ${keys.map(k => `${ident(k)} = excluded.${ident(k)}`).join(', ')}`;
    return { rows: JSON.parse(go(who, wrap(`insert into ${t} (${cols}) select ${cols} from jsonb_populate_recordset(null::${t}, ${q(JSON.stringify(list))}::jsonb)${tailSql}`))) };
  }
  if (method === 'PATCH') {
    const keys = Object.keys(body || {}); if (!keys.length) return { rows: [] };
    return { rows: JSON.parse(go(who, wrap(`update ${t} set ${keys.map(k => `${ident(k)} = (select ${ident(k)} from jsonb_populate_record(null::${t}, ${q(JSON.stringify(body))}::jsonb))`).join(', ')}${w}`))) };
  }
  if (method === 'DELETE') return { rows: JSON.parse(go(who, wrap(`delete from ${t}${w}`))) };
  throw Object.assign(Error('method'), { code: 'PGRST100' });
}

/* ---------- Сервер сайта ---------- */
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
/* Заголовки безопасности для проверки на стенде: STAND_CSP=report|enforce берёт политику из deploy/regru/csp.txt. */
function extraHeaders() {
  const mode = process.env.STAND_CSP; if (!mode) return {};
  const policy = fs.readFileSync(path.join(ROOT, 'deploy/regru/csp.txt'), 'utf8').split('\n').filter(line => line.trim() && !line.startsWith('#')).join(' ').replace(/\s+/g, ' ').replace('upgrade-insecure-requests;', '')
    .replace('%INLINE%', () => (fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/'sha256-[\w+/=]+'/g) || []).join(' ')).trim();
  return { [mode === 'enforce' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only']: policy, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY' };
}
/* options.gzip (ГИММИ 157.5, замер скорости): текстовые файлы сжимаются, как на GitHub Pages.
   options.root — отдать сайт из другой папки (уже выложенная сборка против новой базы). */
function serve(port, base = '/', options = {}) {
  const ROOT = options.root || module.exports.ROOT;
  const server = http.createServer((req, res) => {
    let url = decodeURIComponent(req.url.split('?')[0]);
    if (base !== '/' && !url.startsWith(base)) { res.writeHead(404); return res.end('not found'); }
    url = '/' + url.slice(base.length);
    const file = path.join(ROOT, url.replace(/\/$/, '/index.html'));
    fs.readFile(file, (error, data) => { if (error) { res.writeHead(404, { 'Content-Type': types['.html'] }); return res.end(fs.readFileSync(path.join(ROOT, '404.html'), 'utf8').replace("'/' + parts[1] + '/' : '/'", "'/' + parts[1] + '/' : '" + base + "'")); } /* как GitHub Pages */ const headers = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', ...(path.extname(file) === '.html' ? extraHeaders() : { 'X-Content-Type-Options': 'nosniff' }) };
      if (options.gzip && /\.(html|js|css|json|svg|webmanifest)$/.test(file) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { headers['Content-Encoding'] = 'gzip'; data = require('zlib').gzipSync(data, { level: 6 }); }
      res.writeHead(200, headers); res.end(data); });
  });
  return new Promise(resolve => server.listen(port, () => resolve(server)));
}

/* ---------- Люди и сессии ---------- */
const people = {};
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
/* email, password, confirmed — для «настоящего входа» (ниже): адрес в базе совпадает с адресом человека, пароль хранится
   как в Supabase Auth (bcrypt), confirmed: false — почта ещё не подтверждена. Без них — прежний условный аккаунт. */
function addUser(name, { moderator = false, city = 'Екатеринбург', email: exact, password, confirmed = true, signupMeta } = {}) {
  const real = exact !== undefined || password !== undefined, email = exact || name + '@test.local';
  const id = real
    ? admin(`insert into auth.users (email, encrypted_password, email_confirmed_at${signupMeta === undefined ? '' : ', raw_user_meta_data'}) values (${q(email)}, ${password === undefined ? 'null' : `extensions.crypt(${q(password)}, extensions.gen_salt('bf', 4))`}, ${confirmed ? 'now()' : 'null'}${signupMeta === undefined ? '' : ', ' + q(JSON.stringify(signupMeta)) + '::jsonb'}) returning id`)
    : admin(`insert into auth.users (email) values (${q(name + '-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '@test.local')}) returning id`);
  admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, ${q(city)}) on conflict (id) do nothing`);
  if (moderator) admin(`insert into public.hochu_admins (user_id) values (${q(id)}) on conflict do nothing`);
  return people[name] = { id, email, name };
}
function session(who) {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  const user = { id: who.id, aud: 'authenticated', role: 'authenticated', email: who.email, email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: who.meta || {}, created_at: who.created_at || '2026-01-01T00:00:00Z' };
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: who.id, role: 'authenticated', exp, email: who.email })}.c3RhbmQ`, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'stand-' + who.name, user };
}

/* ---------- Настоящий вход (новый аудит, пп. 557–593) ----------
   Обычный стенд выдаёт ключ входа без сеанса: кто вошёл в этом «браузере», тот и делает запросы. Этого мало, чтобы проверить
   «Выйти на всех устройствах», вход с кодом, смену пароля и почты. С openBrowser({ realAuth: true }) стенд ведёт себя как
   Supabase Auth: сеансы лежат в auth.sessions, в ключе входа есть session_id и aal, запросы к данным идут от имени ключа из
   заголовка Authorization (а не «кто последний вошёл»), пароли и коды приложения проверяются по-настоящему.
   Письма не отправляются: что «ушло» — в auth.mail. Настройки панели Supabase — поля auth:
     minPassword — наименьшая длина пароля; requireCurrentPassword — «Require current password when changing password»;
     resendWait — сколько секунд сервер ещё не разрешает повторное письмо (ответ 429, как у Supabase). */
const nodeCrypto = require('crypto');
const auth = { mail: [], minPassword: 6, requireCurrentPassword: false, resendWait: 0, refresh: new Map() };
const one = sql => JSON.parse(admin(sql) || 'null');
function account(id) { // пользователь, как его отдаёт Supabase Auth
  const u = one(`select to_jsonb(x) from (select u.id, u.email, u.phone, u.email_confirmed_at, nullif(u.email_change, '') as new_email, u.raw_user_meta_data, u.raw_app_meta_data, u.created_at, u.last_sign_in_at,
    (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'friendly_name', f.friendly_name, 'factor_type', f.factor_type, 'status', f.status, 'created_at', f.created_at, 'updated_at', coalesce(f.updated_at, f.created_at)) order by f.created_at), '[]'::jsonb)
       from auth.mfa_factors f where f.user_id = u.id) as factors from auth.users u where u.id = ${q(id)}) x`);
  if (!u) return null;
  return { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, phone: u.phone || '', email_confirmed_at: u.email_confirmed_at, confirmed_at: u.email_confirmed_at, ...(u.new_email ? { new_email: u.new_email } : {}),
    app_metadata: { provider: 'email', providers: ['email'], ...(u.raw_app_meta_data || {}) }, user_metadata: u.raw_user_meta_data || {}, ...(u.factors.length ? { factors: u.factors } : {}),
    created_at: u.created_at, last_sign_in_at: u.last_sign_in_at, is_anonymous: false };
}
function grant(id, sid, aal) { // ключ входа и ключ обновления для сеанса
  const user = account(id), now = Math.floor(Date.now() / 1000), exp = now + 3600, refresh = nodeCrypto.randomBytes(8).toString('hex');
  auth.refresh.set(refresh, { sid, id });
  const claims = { iss: HOST + '/auth/v1', sub: id, aud: 'authenticated', role: 'authenticated', exp, iat: now, email: user.email, session_id: sid, aal, amr: [{ method: aal === 'aal2' ? 'totp' : 'password', timestamp: now }], is_anonymous: false };
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}.c3RhbmQ`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: refresh, user };
}
/* Новый сеанс человека: как после входа с паролем (aal1) или с кодом (aal2). */
function login(who, { aal = 'aal1' } = {}) {
  const sid = admin(`insert into auth.sessions (id, user_id, aal, created_at) values (gen_random_uuid(), ${q(who.id)}, ${q(aal)}, now()) returning id`);
  admin(`update auth.users set last_sign_in_at = now() where id = ${q(who.id)}`);
  return grant(who.id, sid, aal);
}
/* Адрес из письма: Supabase Auth возвращает на сайт с ключом входа в адресе. type: signup, recovery, magiclink, email_change. */
const linkFor = (who, type = 'signup') => { const s = login(who); return `#access_token=${s.access_token}&expires_at=${s.expires_at}&expires_in=${s.expires_in}&refresh_token=${s.refresh_token}&token_type=bearer&type=${type}`; };
/* Код приложения (TOTP, RFC 6238) по ключу фактора. */
function totp(secret, at = Date.now()) {
  let bits = '';
  for (const ch of String(secret).replace(/=+$/, '').toUpperCase()) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from((bits.match(/.{8}/g) || []).map(b => parseInt(b, 2))), counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const mac = nodeCrypto.createHmac('sha1', key).update(counter).digest(), o = mac[19] & 15;
  return String((mac.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const bearer = request => { try { return JSON.parse(Buffer.from((request.headers().authorization || '').split('.')[1] || '', 'base64url').toString()) || {}; } catch { return {}; } };
/* Ответ Supabase Auth на запрос «настоящего входа»: { status, body }. */
function gotrue(st, method, p, query, body, token) {
  const fail = (status, error_code, msg) => ({ status, body: { code: status, error_code, msg } });
  const mine = token.role === 'authenticated' && token.sub && token.session_id ? token : null;
  const need = () => !mine ? fail(401, 'no_authorization', 'This endpoint requires a Bearer token')
    : admin(`select count(*) from auth.sessions where id = ${q(mine.session_id)}`) !== '1' ? fail(403, 'session_not_found', 'Session from session_id claim in JWT does not exist') : null;
  const byMail = email => one(`select to_jsonb(x) from (select id, email, email_confirmed_at from auth.users where lower(email) = lower(${q(String(email || '').trim())}) limit 1) x`);
  const letter = (type, email) => auth.mail.push({ type, email: String(email || '').trim().toLowerCase(), at: Date.now() });
  const passOk = (id, password) => admin(`select coalesce((select encrypted_password = extensions.crypt(${q(password)}, encrypted_password) from auth.users where id = ${q(id)} and coalesce(encrypted_password, '') <> ''), false)`) === 't';
  const verified = id => Number(admin(`select count(*) from auth.mfa_factors where user_id = ${q(id)} and status = 'verified'`));
  const weak = password => String(password || '').length < auth.minPassword ? fail(422, 'weak_password', `Password should be at least ${auth.minPassword} characters.`) : null;
  const ok = (data, status = 200) => ({ status, body: data });

  if (p === '/auth/v1/token') {
    if (query.get('grant_type') === 'password') {
      const u = byMail(body.email);
      if (!u || !passOk(u.id, String(body.password || ''))) return fail(400, 'invalid_credentials', 'Invalid login credentials');
      if (!u.email_confirmed_at) return fail(400, 'email_not_confirmed', 'Email not confirmed');
      return ok(login(u));
    }
    const kept = auth.refresh.get(body.refresh_token), aal = kept && admin(`select aal from auth.sessions where id = ${q(kept.sid)}`);
    if (!aal) return fail(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
    return ok(grant(kept.id, kept.sid, aal));
  }
  if (p === '/auth/v1/signup') {
    const email = String(body.email || '').trim().toLowerCase(), had = byMail(email), stamp = new Date().toISOString();
    const bad = weak(body.password); if (bad) return bad;
    /* Занятый адрес: Supabase отвечает так же, как новому, но письма не шлёт и аккаунт не трогает. */
    if (had?.email_confirmed_at) return ok({ id: nodeCrypto.randomUUID(), aud: 'authenticated', role: '', email, phone: '', confirmation_sent_at: stamp, app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], created_at: stamp, is_anonymous: false });
    const who = had ? Object.values(people).find(x => x.id === had.id) || (people[email.split('@')[0]] = { id: had.id, email, name: email.split('@')[0] })
      : addUser(email.split('@')[0], { email, password: String(body.password), confirmed: !st.confirmEmail,
        // Supabase Auth вставляет пользовательские метаданные вместе с новым аккаунтом: INSERT-триггер согласий должен видеть их сразу.
        signupMeta: body.data && typeof body.data === 'object' ? body.data : undefined });
    if (body.data && typeof body.data === 'object') { who.meta = { ...(who.meta || {}), ...body.data }; admin(`update auth.users set raw_user_meta_data = ${q(JSON.stringify(who.meta))}::jsonb where id = ${q(who.id)}`); }
    if (!st.confirmEmail && !had) return ok(login(who));
    letter('signup', email);
    return ok({ ...account(who.id), confirmation_sent_at: stamp, identities: [{}] });
  }
  if (p === '/auth/v1/resend' || p === '/auth/v1/recover') {
    if (auth.resendWait > 0) return fail(429, 'over_email_send_rate_limit', `For security purposes, you can only request this after ${auth.resendWait} seconds.`);
    const u = byMail(body.email);
    /* Письмо уходит, только если его есть кому слать; ответ в обоих случаях одинаковый. */
    if (p === '/auth/v1/recover' ? u : u && !u.email_confirmed_at) letter(p === '/auth/v1/recover' ? 'recovery' : body.type || 'signup', body.email);
    return ok({});
  }
  if (p === '/auth/v1/logout') {
    const no = need(); if (no) return no;
    const scope = query.get('scope') || 'global';
    admin(`delete from auth.sessions where user_id = ${q(mine.sub)}` + (scope === 'local' ? ` and id = ${q(mine.session_id)}` : scope === 'others' ? ` and id <> ${q(mine.session_id)}` : ''));
    return { status: 204 };
  }
  if (p === '/auth/v1/user') {
    const no = need(); if (no) return no;
    if (method === 'GET') return ok(account(mine.sub));
    if (body.password !== undefined) {
      const bad = weak(body.password); if (bad) return bad;
      /* Точный код ошибки Supabase для неверного текущего пароля в документации не назван — сайт на него не опирается. */
      if (auth.requireCurrentPassword && !passOk(mine.sub, String(body.current_password || ''))) return fail(400, 'validation_failed', 'Current password is invalid');
      if (passOk(mine.sub, String(body.password))) return fail(422, 'same_password', 'New password should be different from the old password.');
      admin(`update auth.users set encrypted_password = extensions.crypt(${q(String(body.password))}, extensions.gen_salt('bf', 4)), updated_at = now() where id = ${q(mine.sub)}`);
      admin(`delete from auth.sessions where user_id = ${q(mine.sub)} and id <> ${q(mine.session_id)}`); // смена пароля закрывает остальные сеансы
    }
    if (body.email !== undefined) {
      const next = String(body.email).trim().toLowerCase();
      if (byMail(next)) return fail(422, 'email_exists', 'A user with this email address has already been registered');
      admin(`update auth.users set email_change = ${q(next)}, email_change_sent_at = now() where id = ${q(mine.sub)}`);
      letter('email_change_current', account(mine.sub).email); letter('email_change_new', next); // «Secure email change»: письма на оба адреса
    }
    if (body.data && typeof body.data === 'object') admin(`update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || ${q(JSON.stringify(body.data))}::jsonb where id = ${q(mine.sub)}`);
    return ok(account(mine.sub));
  }
  const factor = p.match(/^\/auth\/v1\/factors(?:\/([0-9a-f-]{36})(?:\/(challenge|verify))?)?$/);
  if (factor) {
    const no = need(); if (no) return no;
    const [, id, step] = factor, row = id && one(`select to_jsonb(x) from (select id, status, secret, friendly_name from auth.mfa_factors where id = ${q(id)} and user_id = ${q(mine.sub)}) x`);
    if (!id && method === 'POST') { // новое приложение с кодами; второе и следующие — только после входа с кодом
      if (verified(mine.sub) && mine.aal !== 'aal2') return fail(403, 'insufficient_aal', 'AAL2 required to enroll a new factor');
      if (body.friendly_name && admin(`select count(*) from auth.mfa_factors where user_id = ${q(mine.sub)} and friendly_name = ${q(body.friendly_name)}`) !== '0') return fail(422, 'mfa_factor_name_conflict', 'A factor with the friendly name already exists for this user');
      const secret = Array.from(nodeCrypto.randomBytes(32), b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[b % 32]).join('');
      const fid = admin(`insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret) values (gen_random_uuid(), ${q(mine.sub)}, ${q(body.friendly_name || '')}, 'totp', 'unverified', now(), now(), ${q(secret)}) returning id`);
      return ok({ id: fid, type: 'totp', friendly_name: body.friendly_name || '', totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg"/>', secret, uri: `otpauth://totp/GIMMI:stand?secret=${secret}&issuer=GIMMI` } });
    }
    if (!row) return fail(404, 'mfa_factor_not_found', 'Factor not found');
    if (step === 'challenge') return ok({ id: nodeCrypto.randomUUID(), type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
    if (step === 'verify') {
      const code = String(body.code || '');
      if (![0, -30000, 30000].some(shift => totp(row.secret, Date.now() + shift) === code)) return fail(422, 'mfa_verification_failed', 'Invalid TOTP code entered');
      admin(`update auth.mfa_factors set status = 'verified', updated_at = now() where id = ${q(id)} and status <> 'verified'`);
      admin(`update auth.sessions set aal = 'aal2' where id = ${q(mine.session_id)}`);
      admin(`delete from auth.sessions where user_id = ${q(mine.sub)} and aal <> 'aal2'`); // остальные сеансы без кода закрываются
      return ok(grant(mine.sub, mine.session_id, 'aal2'));
    }
    if (method === 'DELETE') {
      if (row.status === 'verified' && mine.aal !== 'aal2') return fail(400, 'insufficient_aal', 'AAL2 required to unenroll verified factor');
      admin(`delete from auth.mfa_factors where id = ${q(id)}`);
      return ok({ id });
    }
  }
  return ok({});
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

/* Один «браузер»: телефон или компьютер. origin — адрес, с которого открыт сайт (для проверки базового пути). */
async function openBrowser(browser, { desktop = false, origin, startAs = null, confirmEmail = false, realAuth = false, context = {}, cookieChoice = 'necessary', currentDocs = !realAuth } = {}) {
  const ctx = await browser.newContext({ ...(desktop ? { viewport: { width: 1440, height: 900 } } : devices['iPhone 13']), serviceWorkers: 'block', locale: 'ru-RU', timezoneId: 'Asia/Yekaterinburg', permissions: ['clipboard-read', 'clipboard-write'], ...context });
  const st = { ctx, who: startAs, confirmEmail, realAuth, log: [], errors: [], unhandled: [], pageErrors: [], writes: [], http: 0, origin };
  /* Кто делает запрос к данным: в «настоящем входе» — владелец ключа из заголовка (с номером сеанса и уровнем входа). */
  const actor = request => {
    if (!realAuth) return st.who;
    const t = bearer(request), person = t.role === 'authenticated' && Object.values(people).find(x => x.id === t.sub);
    return person ? { ...person, claims: { session_id: t.session_id, aal: t.aal || 'aal1' } } : null;
  };
  /* 164.3.84 (п. 135): запрещённый политикой скрипт (встроенный обработчик, чужой адрес) — ошибка страницы в любом сценарии. */
  await ctx.addInitScript(idleProbe);
  /* Обычные сценарии — посетитель уже выбрал только необходимое. Аналитические сценарии указывают analytics,
     сценарий первого визита — null и проверяет настоящий выбор кнопками. Не подменяем производственное поведение. */
  if (cookieChoice !== null) {
    if (!['necessary', 'analytics'].includes(cookieChoice)) throw Error('Unknown cookie choice');
    const revision = fs.readFileSync(path.join(ROOT, 'cookie-choice.js'), 'utf8').match(/REV = '([^']+)'/)?.[1];
    if (!revision) throw Error('Cookie revision missing');
    await ctx.addInitScript(({ site, revision, analytics }) => {
      if (location.origin === site && !localStorage.getItem('gimmi_cookie_choice'))
        localStorage.setItem('gimmi_cookie_choice', JSON.stringify({ revision, analytics, at: Date.now() }));
    }, { site: new URL(origin).origin, revision, analytics: cookieChoice === 'analytics' });
  }
  await ctx.addInitScript(() => document.addEventListener('securitypolicyviolation', e => { if (e.disposition === 'enforce' && /^script-src/.test(e.effectiveDirective)) setTimeout(() => { throw Error('Политика содержимого: ' + e.effectiveDirective + ' ' + e.blockedURI + ' ' + (e.sourceFile || '') + ':' + e.lineNumber + ' ' + e.sample); }); }));
  /* Нарушения политики безопасности содержимого складываем в общий журнал (STAND_CSP_LOG), если он задан. */
  if (process.env.STAND_CSP) { await ctx.addInitScript(() => document.addEventListener('securitypolicyviolation', e => console.log('CSPV ' + JSON.stringify({ d: e.effectiveDirective, u: String(e.blockedURI).slice(0, 120), s: String(e.sourceFile || '').split('/').pop().slice(0, 60), l: e.lineNumber, m: e.disposition, x: String(e.sample || '').slice(0, 60) }))));
    ctx.on('console', m => { const t = m.text(); if (t.startsWith('CSPV ') && process.env.STAND_CSP_LOG) fs.appendFileSync(process.env.STAND_CSP_LOG, t.slice(5) + '\n'); }); }
  /* A startAs fixture skips registration and normally represents an established user who already saw the current documents.
     Record the same editions in the isolated journal; do not overwrite any existing/withdrawn/outdated records. Real auth
     and scenarios explicitly exercising pending documents opt out with currentDocs:false. No production path is involved. */
  if (startAs && currentDocs) admin(`select gimmi_v157_private.record_consents(${q(startAs.id)}, array(select doc from gimmi_v157_private.doc_revisions where required), 'email', null) where not exists (select 1 from gimmi_v157_private.consents where user_id=${q(startAs.id)})`);
  if (startAs) await ctx.addInitScript(v => { try { if (!sessionStorage.getItem('stand-init')) { sessionStorage.setItem('stand-init', '1'); localStorage.setItem('sb-vpgzqrwjttyasympoxjm-auth-token', v); } } catch {} }, JSON.stringify(realAuth ? login(startAs, startAs.aal ? { aal: startAs.aal } : {}) : session(startAs)));
  if(process.env.STAND_SUPABASE_JS) await ctx.route(/^https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@\d+\.\d+\.\d+$/,route=>route.fulfill({path:process.env.STAND_SUPABASE_JS,contentType:"application/javascript",headers:{"access-control-allow-origin":"*"}}));
  await ctx.routeWebSocket(/supabase\.co/, () => { /* realtime на стенде не подключается */ });
  await ctx.route(HOST + '/**', async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method(), cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
    const json = (status, body, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers: { ...cors, ...headers }, body: body === undefined ? '' : JSON.stringify(body) });
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const p = url.pathname;
    try {
      const who = actor(request);
      if (realAuth && p.startsWith('/auth/v1/')) {
        const reply = gotrue(st, method, p, url.searchParams, ['POST', 'PUT'].includes(method) ? JSON.parse(request.postData() || '{}') : {}, bearer(request));
        st.log.push(`AUTH ${method} ${p.slice(9)}${url.searchParams.get('scope') ? '?scope=' + url.searchParams.get('scope') : ''}`);
        return reply.body === undefined ? route.fulfill({ status: reply.status, headers: cors }) : json(reply.status, reply.body);
      }
      if (p.startsWith('/auth/v1/')) {
        const body = method === 'POST' ? JSON.parse(request.postData() || '{}') : {};
        const byEmail = email => Object.values(people).find(x => x.email === String(email || '').trim().toLowerCase());
        if (p === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') { const who = byEmail(body.email); if (!who || body.password === 'wrong-password') return json(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }); st.who = who; return json(200, session(who)); }
        if (p === '/auth/v1/token') return st.who ? json(200, session(st.who)) : json(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
        if (p === '/auth/v1/signup') { const who = byEmail(body.email) || addUser(String(body.email).split('@')[0]); if (body.data && typeof body.data === 'object') who.meta = { ...(who.meta || {}), ...body.data }; /* данные регистрации (user_metadata) */ if (st.confirmEmail) return json(200, { id: who.id, aud: 'authenticated', role: 'authenticated', email: who.email, confirmation_sent_at: new Date().toISOString(), app_metadata: { provider: 'email' }, user_metadata: who.meta || {}, identities: [{}], created_at: new Date().toISOString() }); st.who = who; return json(200, session(who)); }
        if (p === '/auth/v1/logout') { st.who = null; return route.fulfill({ status: 204, headers: cors }); }
        if (p === '/auth/v1/user') { try { const sub = JSON.parse(Buffer.from((request.headers().authorization || '').split('.')[1], 'base64url').toString()).sub, who = Object.values(people).find(x => x.id === sub); if (who) { if (!st.who) st.who = who; return json(200, session(who).user); } } catch {} return json(401, { msg: 'no session' }); }
        return json(200, {});
      }
      if (p.startsWith('/rest/v1/rpc/')) {
        const name = p.split('/').pop(), args = method === 'POST' ? JSON.parse(request.postData() || '{}') : Object.fromEntries(url.searchParams);
        /* 164.3.66 (п. 114): общий запрос gimmi_batch — в журнал идут вызовы внутри него (тесты ищут функции по имени), а http — сколько запросов ушло на самом деле. */
        st.http += 1;
        if (name === 'gimmi_batch') for (const c of args.p_calls || []) st.log.push(`RPC ${c.n}`); else st.log.push(`RPC ${name}`);
        const data = rpc(who, name, args);
        return data === null ? json(200, null) : json(200, data);
      }
      if (p.startsWith('/rest/v1/')) {
        const table = p.split('/')[3], headers = request.headers(), prefer = headers.prefer || '', single = /vnd\.pgrst\.object/.test(headers.accept || '');
        const body = ['POST', 'PATCH'].includes(method) ? JSON.parse(request.postData() || 'null') : null;
        st.http += 1; st.log.push(`${method} ${table}`); if (method !== 'GET' && method !== 'HEAD') st.writes.push(`${method} ${table}`);
        const { rows, count } = rest(who, method, table, url.searchParams, body, prefer);
        const range = count === null || count === undefined ? {} : { 'content-range': `${rows.length ? '0-' + (rows.length - 1) : '*'}/${count}` };
        if (method === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, ...range } });
        if (method !== 'GET' && !/return=representation/.test(prefer)) return route.fulfill({ status: method === 'POST' ? 201 : 204, headers: cors });
        if (single) return rows.length === 1 ? json(method === 'POST' ? 201 : 200, rows[0], range) : json(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows` });
        return json(method === 'POST' ? 201 : 200, rows, range);
      }
      if (p.startsWith('/storage/v1/')) {
        if (method === 'GET') return route.fulfill({ status: 200, contentType: 'image/png', headers: cors, body: PNG });
        if (/\/object\/sign\//.test(p)) {
          const path = p.split('/object/sign/')[1];
          /* 164.3.80 (п. 194): фото профиля — ссылку выдаёт только право чтения, как настоящий Storage. */
          if (path.startsWith('hochu-avatars/') && runAs(who, `select count(*) from storage.objects where bucket_id = 'hochu-avatars' and name = ${q(decodeURIComponent(path.slice(14)))}`, { pre: false }).trim() !== '1')
            return json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
          /* Ссылки пачкой (createSignedUrls): POST /object/sign/<bucket> с перечнем путей — выдаём только те, что разрешает право чтения. */
          if (!path.includes('/')) {
            const list = JSON.parse(request.postData() || '{}').paths || [];
            const open = new Set(!list.length || !who ? [] : JSON.parse(runAs(who, `select coalesce(jsonb_agg(name), '[]') from storage.objects where bucket_id = ${q(path)} and name in (${list.map(q).join(',')})`, { pre: false }))); // одной строкой: runAs отдаёт только последнюю
            return json(200, list.map(x => who && !open.has(x) ? { path: x, signedURL: null, error: 'Either the object does not exist or you do not have access to it' } : { path: x, signedURL: '/object/sign/' + path + '/' + x + '?token=stand', error: null }));
          }
          return json(200, { signedURL: '/object/sign/' + path + '?token=stand' });
        }
        st.log.push('STORAGE ' + method);
        /* Загрузка: записываем объект в storage.objects стенда от имени вошедшего, чтобы серверные проверки пути и наличия файла работали как на рабочем проекте. */
        const up = p.match(/^\/storage\/v1\/object\/([^/]+)\/(.+)$/);
        if (up && method === 'POST' && who && !['sign', 'public', 'list', 'move', 'copy'].includes(up[1])) admin(`insert into storage.objects (bucket_id, name, owner) values (${q(up[1])}, ${q(decodeURIComponent(up[2]))}, ${q(who.id)}) on conflict do nothing`);
        return json(200, { Key: 'stand', Id: 'stand' });
      }
      /* ГИММИ 156: серверная проверка фото (gimi-image-check-v116) на стенде считается пройденной — как у настоящей функции для
         корректного файла. Без этого фото не прикреплялось к желанию, и проверка «фото в карточке» не могла пройти. */
      if (p === '/functions/v1/gimi-image-check-v116' && method === 'POST') {
        const body = JSON.parse(request.postData() || '{}'), bucket = String(body.bucket || ''), path = String(body.path || '');
        if (!who) return json(401, { ok: false, code: 'auth', message: 'Войди, чтобы загрузить фото' });
        if (!path.startsWith(who.id + '/')) return json(403, { ok: false, code: 'forbidden', message: 'Это не твой файл' });
        /* Вложения чата и голосовые (SEC-003) функция отмечает своей записью, а не отметкой фото. */
        if (['hochu-chat-files-v30', 'hochu-voice-v55'].includes(bucket)) { admin(`select public.gimmi_file_checked(${q(bucket)}, ${q(path)}, ${q(who.id)})`); return json(200, { ok: true }); }
        markPhoto(bucket, path);
        return json(200, { ok: true, width: 48, height: 36, type: 'image/png' });
      }
      if (p.startsWith('/functions/v1/')) return json(200, /payments/.test(p) ? { enabled: false, test: false, message: 'Оплата пока не подключена.' } : {});
      st.unhandled.push(method + ' ' + p); return json(404, { message: 'stand: not handled' });
    } catch (error) {
      const code = error.code || 'XX000';
      const status = code === '42501' ? (actor(request) ? 403 : 401) : code === '23505' ? 409 : /^PGRST2/.test(code) || code === '42P01' || code === '42883' ? 404 : 400;
      st.errors.push(`${method} ${p}${url.search.slice(0, 80)} → ${code} ${error.message.slice(0, 140)}`);
      return json(status, { code, message: error.message, details: error.details ?? null, hint: error.hint ?? null });
    }
  });
  st.open = async (suffix = '') => {
    const page = await ctx.newPage(); track(page); page.on('dialog', d => d.accept()); page.on('pageerror', e => st.pageErrors.push((e.stack || e.message).split('\n').slice(0, 5).join(' | ').slice(0, 700) + ' @ ' + page.url().slice(0, 80)));
    await page.goto(origin + suffix, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db, null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1800); return page;
  };
  return st;
}
/* 164.3.51 (аудит, п. 102): «дождаться, пока страница успокоится» вместо фиксированной паузы.
   settle(page, ms) ждёт, пока у страницы нет незавершённых запросов 300 мс подряд, коротких таймеров и анимаций;
   ms — верхний предел, обычно прежняя пауза: тест не становится строже, только быстрее. */
const inflight = new WeakMap();
function track(page) {
  if (inflight.has(page)) return;
  const st = { n: 0, at: Date.now() }; inflight.set(page, st);
  page.on('request', () => { st.n += 1; st.at = Date.now(); });
  const done = () => { st.n = Math.max(0, st.n - 1); st.at = Date.now(); };
  page.on('requestfinished', done); page.on('requestfailed', done);
}
/* Сайт часто отвечает не сразу, а по таймеру (сборка нескольких событий, плавное закрытие). Поэтому «спокойно» — это ещё и
   «нет ожидающих таймеров короче 1,5 с и конечных анимаций». Считает их обёртка, которая ставится до кода страницы. */
function idleProbe() {
  if (window.__idle) return;
  const live = new Set(), start = window.setTimeout, stop = window.clearTimeout, stopEvery = window.clearInterval;
  window.setTimeout = function (fn, ms, ...args) {
    if (typeof fn !== 'function' || ms > 1500) return start.call(window, fn, ms, ...args);
    const id = start.call(window, (...a) => { live.delete(id); return fn.apply(window, a); }, ms, ...args);
    live.add(id); return id;
  };
  window.clearTimeout = id => { live.delete(id); stop.call(window, id); };
  window.clearInterval = id => { live.delete(id); stopEvery.call(window, id); };
  window.__idle = () => live.size === 0 && !(document.getAnimations?.() || []).some(a => a.playState === 'running' && a.effect?.getComputedTiming?.().endTime < 2000);
}
async function settle(page, ms = 3000, quiet = 300) {
  track(page);
  const st = inflight.get(page), end = Date.now() + ms;
  await page.waitForTimeout(Math.min(120, ms));
  while (Date.now() < end) {
    if (st.n === 0 && Date.now() - st.at >= quiet && await page.evaluate(() => !window.__idle || window.__idle()).catch(() => true)) break;
    await page.waitForTimeout(50);
  }
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => r()))).catch(() => {});
}
/* Перезагрузить страницу. WebKit записывает ошибкой страницы каждый запрос, который перезагрузка оборвала («due to access
   control checks»), и прежняя страница успевает сообщить об этом сама (caught_error). Отбрасываем только такие записи и
   только за время самой перезагрузки: та же ошибка до или после неё тест не пройдёт. */
async function reload(page, st, ms = 5000) {
  await settle(page, ms);
  const from = st.pageErrors.length;
  await page.reload();
  const added = st.pageErrors.splice(from), cut = e => /^Fetch API cannot load \S+ due to access control checks/.test(e);
  st.pageErrors.push(...added.filter(e => !(cut(e) || added.some(cut) && /^caught_error/.test(e))));
}
/* Мелкие чтения с 164.3.66 уходят общим запросом gimmi_batch. Тесту, который обрывает связь у одной функции, он мешает:
   здесь его будто нет в базе, и каждый вызов идёт отдельно (сайт это умеет). */
const noBatch = page => page.route('**/rest/v1/rpc/gimmi_batch', route => route.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function public.gimmi_batch' }) }));
/* Отметить фото проверенным, как это делает серверная проверка: без отметки база не прикрепляет его к записи. */
const markPhoto = (bucket, path) => {
  const token = crypto.randomUUID();
  admin(`select gimi_image_lock_v133(${q(bucket)}, ${q(path)}, ${q(token)})`);
  try { admin(`select gimi_image_mark_v133(${q(bucket)}, ${q(path)}, ${q(token)}, 48, 36, ${PNG.length})`); }
  finally { admin(`select gimi_image_lock_v133(${q(bucket)}, ${q(path)}, ${q(token)}, true)`); }
};
/* Закрыть лист предложения «Комнаты сделки»: на телефоне он закрывает строки продавцов. */
const hideOffer = async page => {
  const x = page.locator('.overlay.show .g-room-x').first();
  if (await x.isVisible().catch(() => false)) { await x.click({ timeout: 8000 }); await page.waitForTimeout(250); }
};
/* С версии 161 предложения у покупателя — строки «Комнаты сделки», карточка открывается в листе справа или снизу. */
const showOffer = async (page, id, wait = 500) => {
  const row = page.locator(`.overlay.show .g-room-row[data-offer="${id}"]`).first();
  if (!(await row.count()) || (await row.getAttribute('aria-expanded')) === 'true') return;
  await hideOffer(page);
  if (!(await row.isVisible())) { await page.locator('.overlay.show [data-action="room-view"][data-view="feed"]').first().click({ timeout: 8000 }); await page.waitForTimeout(250); } // был вид «Сравнить»
  await row.click({ timeout: 8000 });
  await page.evaluate(() => { const more = document.querySelector('.overlay.show .g-room-more'); if (more) more.open = true; }); // прежняя карточка — под строкой «Условия, сверка…»
  await page.waitForTimeout(wait);
};
/* Раздел панели модерации: на широком экране — вкладкой, на телефоне — списком в заголовке (аудит 116, п. 672). */
async function adminTab(page, section) {
  const tab = page.locator(`#adminContent>.admin-tabs-v164>button[data-on-click="adminSwitchSection('${section}')"]`).first();
  await tab.waitFor({ state: 'attached', timeout: 20000 });
  await (await tab.isVisible() ? tab.click() : page.selectOption('.admin-pick-v165', section));
}
/* 883: на телефоне действие чужого желания переносится в нижнюю полосу.
   Ищем видимую кнопку по её настоящему источнику (метка ставится только на зеркалируемый узел),
   а не любую кнопку в полосе. На компьютере и у автора подходит прежний источник. */
const wishActionCandidates = (...selectors) => selectors.flatMap(s => [
  `#overlay.show #modal ${s}`,
  `#overlay.show #modal:has(${s}[data-wbar-source-v164]) .wbar-v164:not([hidden]) [data-action="wish-bar-go"]`
]);
const wishAction = (...selectors) => wishActionCandidates(...selectors).map(s => s + ':visible').join(', ');
module.exports = { wishAction, wishActionCandidates, adminTab, markPhoto, showOffer, hideOffer, noBatch, settle, reload, serve, openBrowser, addUser, people, admin, runAs, rpc, rest, session, q, ROOT, auth, login, linkFor, totp, preRequest };
