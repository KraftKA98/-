// Новый сервер и площадка: примеры заголовков для nginx и Caddy (SEC-005), проверка файлов (MIG-018), остановка расписаний GitHub (MIG-016).
// nginx и Caddy запускаются на этой машине, если установлены; сертификатов и настоящего домена здесь нет.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const read = f => readFileSync(f, 'utf8'), API = 'api.example.ru', LIVE = 'vpgzqrwjttyasympoxjm.supabase.co';
const wanted = read('deploy/regru/csp.txt').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => l.replace(/;$/, '').replaceAll(LIVE, API)).filter(l => !/^(default-src|script-src)/.test(l));
const NAMES = ['Content-Security-Policy', 'X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy', 'Strict-Transport-Security'];
for (const f of ['deploy/nginx/gimmi-headers.conf', 'deploy/caddy/Caddyfile']) {
  const text = read(f), csp = text.match(/Content-Security-Policy "([^"]+)"/)[1].split('; ');
  assert.deepEqual(csp, [...wanted, 'report-uri /csp-report'], f + ': политика разошлась с deploy/regru/csp.txt');
  for (const n of NAMES) assert(text.includes(n + ' "'), f + ': нет ' + n);
  assert(!text.includes(LIVE) && /includeSubDomains/.test(text) && /frame-ancestors 'none'/.test(text), f);
}
console.log('ok: политика в примерах nginx и Caddy совпадает с deploy/regru/csp.txt, все заголовки на месте');

const dir = mkdtempSync(join(tmpdir(), 'gimmi-server-')), kids = [], has = n => spawnSync(n, [n === 'nginx' ? '-v' : 'version']).status === 0;
const wait = async url => { for (let i = 0; i < 60; i++) { try { return await fetch(url); } catch { await new Promise(r => setTimeout(r, 100)); } } throw Error('не запустился: ' + url); };
const root = join(dir, 'www');
for (const [f, t] of [['index.html', '<h1>главная</h1>'], ['404.html', 'нет такой'], ['bundle-1-abcdef0123.js', '1'], ['zabrat/index.html', 'z'], ['guide/index.html', 'g'], ['.git/config', 'secret']]) { mkdirSync(join(root, f, '..'), { recursive: true }); writeFileSync(join(root, f), t); }
async function examine(name, base) {
  const r = await wait(base);
  assert.equal(r.status, 200);
  for (const n of NAMES) assert(r.headers.get(n), `${name}: нет ${n}`);
  assert.equal(r.headers.get('cache-control'), 'no-cache');
  const js = await fetch(base + 'bundle-1-abcdef0123.js'), z = await fetch(base + 'zabrat/'), lost = await fetch(base + 'netu');
  assert.match(js.headers.get('cache-control'), /immutable/); assert.match(js.headers.get('content-type'), /javascript/);
  for (const x of [js, z, lost]) assert(x.headers.get('content-security-policy') && x.headers.get('strict-transport-security'), name + ': заголовки потерялись на ' + x.url);
  assert.equal(z.headers.get('cross-origin-opener-policy'), 'unsafe-none'); assert.equal(r.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
  assert.equal(lost.status, 404); assert.match(await lost.text(), /нет такой/);
  assert.equal((await fetch(base + 'guide/')).status, 200); assert.equal((await fetch(base + '.git/config')).status, 404);
  assert.equal((await fetch(base + 'csp-report', { method: 'POST', body: '{}' })).status, 204);
  console.log(`ok: ${name} запущен — заголовки есть на странице, скрипте, 404 и /zabrat/, скрытые файлы закрыты, отчёт принят`);
}
try {
  if (has('nginx')) {
    writeFileSync(join(dir, 'headers.conf'), read('deploy/nginx/gimmi-headers.conf'));
    const site = read('deploy/nginx/gimmi.conf').split(/\n(?=server \{)/).pop().replace('listen 443 ssl;', 'listen 127.0.0.1:9631;').replace(/^\s*(http2|ssl_\w+) .*$/gm, '')
      .replaceAll('/etc/nginx/gimmi-headers.conf', join(dir, 'headers.conf')).replace('/var/www/gimmi', root).replace('/var/log/nginx/gimmi-csp.log', join(dir, 'csp.log'));
    writeFileSync(join(dir, 'nginx.conf'), `user root;\ndaemon off; pid ${dir}/pid; error_log ${dir}/err.log;\nevents {}\nhttp { access_log off; client_body_temp_path ${dir}/b; proxy_temp_path ${dir}/p; fastcgi_temp_path ${dir}/f; uwsgi_temp_path ${dir}/u; scgi_temp_path ${dir}/s;\n${site}\n}`);
    kids.push(spawn('nginx', ['-c', join(dir, 'nginx.conf'), '-e', join(dir, 'err.log')], { stdio: 'inherit' }));
    await examine('nginx', 'http://127.0.0.1:9631/');
  } else console.log('пропуск: nginx здесь не установлен — сверены только файлы');
  if (has('caddy')) {
    const text = read('deploy/caddy/Caddyfile');
    writeFileSync(join(dir, 'Caddyfile'), '{\n\tadmin off\n\tauto_https off\n}\n' + text.slice(text.indexOf('(gimmi_headers)'), text.indexOf('www.example.ru {')) + text.slice(text.indexOf('\nexample.ru {') + 1).replace('example.ru {', 'http://127.0.0.1:9632 {').replace('/var/www/gimmi', root));
    kids.push(spawn('caddy', ['run', '--config', join(dir, 'Caddyfile')], { stdio: 'ignore', env: { ...process.env, HOME: dir, XDG_DATA_HOME: dir, XDG_CONFIG_HOME: dir } }));
    await examine('Caddy', 'http://127.0.0.1:9632/');
  } else console.log('пропуск: Caddy здесь не установлен — сверены только файлы');
} finally { kids.forEach(k => k.kill()); rmSync(dir, { recursive: true, force: true }); }

/* MIG-018: хранилище изображает маленький сервер; leak — закрытый файл отдаётся всем, keep — удаление не работает. */
const who = crypto.randomUUID(), wish = crypto.randomUUID(), token = 'x.' + Buffer.from(JSON.stringify({ sub: who })).toString('base64url') + '.y';
const check = async (fault, target) => {
  const files = new Map(), server = http.createServer(async (q, s) => {
    const chunks = []; for await (const c of q) chunks.push(c);
    const body = Buffer.concat(chunks), path = q.url.split('?')[0].replace('/storage/v1/', ''), end = (code, data = '{}') => { s.writeHead(code); s.end(data); }, own = q.headers.authorization === 'Bearer ' + token;
    if (path.startsWith('object/public/')) { const f = path.slice(14); return files.has(f) && (fault === 'leak' || f.startsWith('hochu-request-images/')) ? end(200, files.get(f)) : end(400); }
    if (path.startsWith('object/sign/')) { const f = path.slice(12); return q.method === 'POST' ? (own && files.has(f) ? end(200, JSON.stringify({ signedURL: '/object/sign/' + f + '?token=1' })) : end(400)) : files.has(f) && q.url.includes('token=1') ? end(200, files.get(f)) : end(400); }
    if (!own) return end(403);
    if (q.method === 'DELETE') { if (fault !== 'keep') for (const p of JSON.parse(body).prefixes) files.delete(path.slice(7) + '/' + p); return end(200, '[]'); }
    files.set(path.slice(7), body); end(200);
  });
  await new Promise(r => server.listen(9633, '127.0.0.1', r));
  const run = spawn(process.execPath, ['scripts/move-storage-check-v164.mjs'], { env: { ...process.env, TARGET: target || 'http://127.0.0.1:9633', KEY: 'public', TOKEN: token, WISH: wish } });
  let log = ''; run.stdout.on('data', d => { log += d; }); run.stderr.on('data', d => { log += d; });
  const code = await new Promise(r => run.on('close', r)); server.close(); server.closeAllConnections();
  assert(!log.includes(token) && !log.includes(who), 'в выводе нет ключа и номера человека');
  return { code, log, left: files.size };
};
let r = await check();
assert.equal(r.code, 0, r.log); assert.equal(r.left, 0);
r = await check('leak'); assert.equal(r.code, 1); assert.match(r.log, /ОТКАЗ закрытый файл гостю не отдаётся/);
r = await check('keep'); assert.equal(r.code, 1); assert.match(r.log, /ОТКАЗ удалённое фото больше не открывается/);
r = await check('', 'https://' + LIVE); assert.equal(r.code, 2); assert.match(r.log, /действующий сервер/);
console.log('ok: проверка файлов — исправное хранилище проходит и чистится, открытый закрытый файл и неработающее удаление найдены, рабочий сервер отклонён');

/* MIG-016: каждая задача GitHub с расписанием, которая ходит на сайт или в базу, останавливается переменной GIMMI_MOVED. */
for (const f of ['backup-weekly-v156', 'gimmi-health-v149', 'gimmi-seo-pages-v140', 'gimmi-shops-import-v148', 'deploy-pages-v151']) {
  const text = read(`.github/workflows/${f}.yml`);
  assert.match(text, /^ {2}schedule:/m, f); assert.match(text, /^ {4}if: .*vars\.GIMMI_MOVED != '1'/m, f);
  assert.match(text, /^ {2}workflow_dispatch:/m, f);
}
const listed = spawnSync('grep', ['-l', '^  schedule:', '-r', '.github/workflows'], { encoding: 'utf8' }).stdout.trim().split('\n').length;
assert.equal(listed, 6, 'новая задача с расписанием — реши, что с ней при переезде (docs/move.md, «Задачи GitHub»)');
console.log('ok: расписания, которые ходят на сервер, останавливаются переменной GIMMI_MOVED=1');
