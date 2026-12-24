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
  catch (e) { const m = String(e.stderr || e).match(/ERROR:\s+([0-9A-Z]{5}):\s*([^\n]*)/); throw Object.assign(Error(m ? m[2] : String(e.stderr || e).slice(0, 300)), { code: m ? m[1] : 'XX000' }); }
}
const admin = psql;
const as = who => who
  ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: who.id, role: 'authenticated', email: who.email }))}, false);`
  : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
const runAs = (who, sql) => psql(`${as(who)} ${sql};`).split('\n').filter(Boolean).pop() || 'null';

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
  if (fn.ret === 'void') { runAs(who, `select ${call}`); return null; }
  const table = fn.set || fn.ret === 'record';
  return JSON.parse(runAs(who, fn.set ? `select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from ${call} t` : `select to_jsonb(${call})`) || 'null') ?? (table ? [] : null);
}
function rest(who, method, table, params, body, prefer) {
  const t = 'public.' + ident(table), w = where(params);
  if (method === 'GET' || method === 'HEAD') {
    const rows = method === 'HEAD' ? [] : JSON.parse(runAs(who, `select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from (select ${columns(params.get('select'))} from ${t}${w}${tail(params)}) r`));
    const count = /count=(exact|estimated|planned)/.test(prefer) ? Number(runAs(who, `select count(*) from ${t}${w}`)) : null;
    return { rows, count };
  }
  const returning = `returning *`, wrap = dml => `with done as (${dml} ${returning}) select coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb) from (select ${columns(params.get('select'))} from done) d`;
  if (method === 'POST') {
    const list = Array.isArray(body) ? body : [body || {}], keys = [...new Set(list.flatMap(item => Object.keys(item)))];
    if (!keys.length) return { rows: JSON.parse(runAs(who, wrap(`insert into ${t} default values`))) };
    const cols = keys.map(ident).join(', '), conflict = params.get('on_conflict');
    let tailSql = '';
    if (/resolution=ignore-duplicates/.test(prefer)) tailSql = ` on conflict${conflict ? ' (' + conflict.split(',').map(ident).join(', ') + ')' : ''} do nothing`;
    else if (/resolution=merge-duplicates/.test(prefer) && conflict) tailSql = ` on conflict (${conflict.split(',').map(ident).join(', ')}) do update set ${keys.map(k => `${ident(k)} = excluded.${ident(k)}`).join(', ')}`;
    return { rows: JSON.parse(runAs(who, wrap(`insert into ${t} (${cols}) select ${cols} from jsonb_populate_recordset(null::${t}, ${q(JSON.stringify(list))}::jsonb)${tailSql}`))) };
  }
  if (method === 'PATCH') {
    const keys = Object.keys(body || {}); if (!keys.length) return { rows: [] };
    return { rows: JSON.parse(runAs(who, wrap(`update ${t} set ${keys.map(k => `${ident(k)} = (select ${ident(k)} from jsonb_populate_record(null::${t}, ${q(JSON.stringify(body))}::jsonb))`).join(', ')}${w}`))) };
  }
  if (method === 'DELETE') return { rows: JSON.parse(runAs(who, wrap(`delete from ${t}${w}`))) };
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
/* options.gzip (ГИММИ 157.5, замер скорости): текстовые файлы сжимаются, как на GitHub Pages. */
function serve(port, base = '/', options = {}) {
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
function addUser(name, { moderator = false, city = 'Екатеринбург' } = {}) {
  const email = name + '@test.local';
  const id = admin(`insert into auth.users (email) values (${q(name + '-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '@test.local')}) returning id`);
  admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, ${q(city)}) on conflict (id) do nothing`);
  if (moderator) admin(`insert into public.hochu_admins (user_id) values (${q(id)}) on conflict do nothing`);
  return people[name] = { id, email, name };
}
function session(who) {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  const user = { id: who.id, aud: 'authenticated', role: 'authenticated', email: who.email, email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: who.meta || {}, created_at: '2026-01-01T00:00:00Z' };
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: who.id, role: 'authenticated', exp, email: who.email })}.stand`, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'stand-' + who.name, user };
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

/* Один «браузер»: телефон или компьютер. origin — адрес, с которого открыт сайт (для проверки базового пути). */
async function openBrowser(browser, { desktop = false, origin, startAs = null, confirmEmail = false, context = {} } = {}) {
  const ctx = await browser.newContext({ ...(desktop ? { viewport: { width: 1440, height: 900 } } : devices['iPhone 13']), serviceWorkers: 'block', locale: 'ru-RU', timezoneId: 'Asia/Yekaterinburg', permissions: ['clipboard-read', 'clipboard-write'], ...context });
  const st = { ctx, who: startAs, confirmEmail, log: [], errors: [], unhandled: [], pageErrors: [], writes: [], http: 0, origin };
  /* 164.3.84 (п. 135): запрещённый политикой скрипт (встроенный обработчик, чужой адрес) — ошибка страницы в любом сценарии. */
  await ctx.addInitScript(idleProbe);
  await ctx.addInitScript(() => document.addEventListener('securitypolicyviolation', e => { if (e.disposition === 'enforce' && /^script-src/.test(e.effectiveDirective)) setTimeout(() => { throw Error('Политика содержимого: ' + e.effectiveDirective + ' ' + e.blockedURI + ' ' + (e.sourceFile || '') + ':' + e.lineNumber + ' ' + e.sample); }); }));
  /* Нарушения политики безопасности содержимого складываем в общий журнал (STAND_CSP_LOG), если он задан. */
  if (process.env.STAND_CSP) { await ctx.addInitScript(() => document.addEventListener('securitypolicyviolation', e => console.log('CSPV ' + JSON.stringify({ d: e.effectiveDirective, u: String(e.blockedURI).slice(0, 120), s: String(e.sourceFile || '').split('/').pop().slice(0, 60), l: e.lineNumber, m: e.disposition, x: String(e.sample || '').slice(0, 60) }))));
    ctx.on('console', m => { const t = m.text(); if (t.startsWith('CSPV ') && process.env.STAND_CSP_LOG) fs.appendFileSync(process.env.STAND_CSP_LOG, t.slice(5) + '\n'); }); }
  if (startAs) await ctx.addInitScript(v => { try { if (!sessionStorage.getItem('stand-init')) { sessionStorage.setItem('stand-init', '1'); localStorage.setItem('sb-vpgzqrwjttyasympoxjm-auth-token', v); } } catch {} }, JSON.stringify(session(startAs)));
  if(process.env.STAND_SUPABASE_JS) await ctx.route(/^https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@\d+\.\d+\.\d+$/,route=>route.fulfill({path:process.env.STAND_SUPABASE_JS,contentType:"application/javascript",headers:{"access-control-allow-origin":"*"}}));
  await ctx.routeWebSocket(/supabase\.co/, () => { /* realtime на стенде не подключается */ });
  await ctx.route(HOST + '/**', async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method(), cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
    const json = (status, body, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers: { ...cors, ...headers }, body: body === undefined ? '' : JSON.stringify(body) });
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const p = url.pathname;
    try {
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
        const data = rpc(st.who, name, args);
        return data === null ? json(200, null) : json(200, data);
      }
      if (p.startsWith('/rest/v1/')) {
        const table = p.split('/')[3], headers = request.headers(), prefer = headers.prefer || '', single = /vnd\.pgrst\.object/.test(headers.accept || '');
        const body = ['POST', 'PATCH'].includes(method) ? JSON.parse(request.postData() || 'null') : null;
        st.http += 1; st.log.push(`${method} ${table}`); if (method !== 'GET' && method !== 'HEAD') st.writes.push(`${method} ${table}`);
        const { rows, count } = rest(st.who, method, table, url.searchParams, body, prefer);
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
          if (path.startsWith('hochu-avatars/') && runAs(st.who, `select count(*) from storage.objects where bucket_id = 'hochu-avatars' and name = ${q(decodeURIComponent(path.slice(14)))}`).trim() !== '1')
            return json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
          /* Ссылки пачкой (createSignedUrls): POST /object/sign/<bucket> с перечнем путей — выдаём только те, что разрешает право чтения. */
          if (!path.includes('/')) {
            const list = JSON.parse(request.postData() || '{}').paths || [];
            const open = new Set(!list.length || !st.who ? [] : runAs(st.who, `select name from storage.objects where bucket_id = ${q(path)} and name in (${list.map(q).join(',')})`).trim().split('\n'));
            return json(200, list.map(x => st.who && !open.has(x) ? { path: x, signedURL: null, error: 'Either the object does not exist or you do not have access to it' } : { path: x, signedURL: '/object/sign/' + path + '/' + x + '?token=stand', error: null }));
          }
          return json(200, { signedURL: '/object/sign/' + path + '?token=stand' });
        }
        st.log.push('STORAGE ' + method);
        /* Загрузка: записываем объект в storage.objects стенда от имени вошедшего, чтобы серверные проверки пути и наличия файла работали как на рабочем проекте. */
        const up = p.match(/^\/storage\/v1\/object\/([^/]+)\/(.+)$/);
        if (up && method === 'POST' && st.who && !['sign', 'public', 'list', 'move', 'copy'].includes(up[1])) admin(`insert into storage.objects (bucket_id, name, owner) values (${q(up[1])}, ${q(decodeURIComponent(up[2]))}, ${q(st.who.id)}) on conflict do nothing`);
        return json(200, { Key: 'stand', Id: 'stand' });
      }
      /* ГИММИ 156: серверная проверка фото (gimi-image-check-v116) на стенде считается пройденной — как у настоящей функции для
         корректного файла. Без этого фото не прикреплялось к желанию, и проверка «фото в карточке» не могла пройти. */
      if (p === '/functions/v1/gimi-image-check-v116' && method === 'POST') {
        const body = JSON.parse(request.postData() || '{}'), bucket = String(body.bucket || ''), path = String(body.path || '');
        if (!st.who) return json(401, { ok: false, code: 'auth', message: 'Войди, чтобы загрузить фото' });
        if (!path.startsWith(st.who.id + '/')) return json(403, { ok: false, code: 'forbidden', message: 'Это не твой файл' });
        markPhoto(bucket, path);
        return json(200, { ok: true, width: 48, height: 36, type: 'image/png' });
      }
      if (p.startsWith('/functions/v1/')) return json(200, /payments/.test(p) ? { enabled: false, test: false, message: 'Оплата пока не подключена.' } : {});
      st.unhandled.push(method + ' ' + p); return json(404, { message: 'stand: not handled' });
    } catch (error) {
      const code = error.code || 'XX000';
      const status = code === '42501' ? (st.who ? 403 : 401) : code === '23505' ? 409 : /^PGRST2/.test(code) || code === '42P01' || code === '42883' ? 404 : 400;
      st.errors.push(`${method} ${p}${url.search.slice(0, 80)} → ${code} ${error.message.slice(0, 140)}`);
      return json(status, { code, message: error.message, details: null, hint: null });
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
  await row.click({ timeout: 8000 }); await page.waitForTimeout(wait);
};
module.exports = { markPhoto, showOffer, hideOffer, noBatch, settle, reload, serve, openBrowser, addUser, people, admin, runAs, rpc, rest, session, q, ROOT };
