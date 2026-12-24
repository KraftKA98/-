// ГИММИ 164.3.89 (аудит, п. 190 и 197): со своим сервером звонков и своим хостингом модели зарубежных адресов не остаётся.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeIceConfig, ownStun } from '../functions/hochu-call-ice-v38/ice-core.mjs';
import { sitePolicy } from '../../scripts/csp-v164.mjs';
import { FILES, ROOT } from '../../scripts/speech-model-v164.mjs';
const root = new URL('../../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');

// 1. Звонки: свой сервер — только он; без него — прежние общие серверы; половина настройки — ошибка, а не тихий откат.
const urls = ['turn:turn.example.ru:3478?transport=udp', 'turn:turn.example.ru:3478?transport=tcp', 'turns:turn.example.ru:5349?transport=tcp'];
const own = await makeIceConfig('user-1', JSON.stringify(urls), 'секрет', 1_800_000_000_000), text = JSON.stringify(own);
assert(!/google|cloudflare/i.test(text), 'в ответе остались чужие адреса: ' + text);
assert.deepEqual(own.iceServers[0], { urls: ['stun:turn.example.ru:3478', 'stuns:turn.example.ru:5349'] });
assert.deepEqual(own.iceServers[1].urls, urls);
assert.match(own.iceServers[1].username, /^1800007500:user-1$/);
assert(own.relay && own.iceServers[1].credential.length > 20 && !text.includes('секрет'));
assert.deepEqual(ownStun(['turn:a.ru', 'turn:a.ru?transport=tcp']), ['stun:a.ru']);
assert.match(JSON.stringify(await makeIceConfig('user-1', undefined, undefined)), /stun\.cloudflare\.com/);
await assert.rejects(makeIceConfig('user-1', JSON.stringify(urls), ''));
await assert.rejects(makeIceConfig('user-1', JSON.stringify(['turn:user@a.ru']), 'секрет'));

// 2. Политика содержимого: своя папка модели убирает адреса Hugging Face, остальное не меняется.
const policy = read('deploy/regru/csp.txt'), config = read('config.js');
const now = sitePolicy(policy, config), set = base => sitePolicy(policy, config.replace(/speechModelBase: '[^']*'/, `speechModelBase: '${base}'`));
assert.match(now, /connect-src https:\/\/huggingface\.co /);
assert(read('index.html').includes(now.split('%INLINE%')[0]), 'index.html собран с другой политикой');
assert(!/hugging|hf\.co/.test(set('./models/')) && /connect-src 'self' https:\/\/vpgz/.test(set('./models/')));
assert.match(set('https://files.example.ru/models/'), /connect-src https:\/\/files\.example\.ru 'self'/);
assert.equal(set('./models/').length, now.length - 'https://huggingface.co https://*.hf.co https://*.xethub.hf.co '.length);
assert.throws(() => sitePolicy(policy, 'window.X = {}'));

// 3. Скачивание модели: все файлы закреплённой версии и отпечатки; подмена файла находится.
const asked = [], server = createServer((q, r) => { asked.push(q.url); r.end('файл ' + q.url); });
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const dir = mkdtempSync(join(tmpdir(), 'gimmi-model-'));
const run = (...args) => new Promise(ok => execFile(process.execPath, [new URL('scripts/speech-model-v164.mjs', root).pathname, dir, ...args],
  { env: { ...process.env, MODEL_FROM: `http://127.0.0.1:${server.address().port}/`, NO_PROXY: '127.0.0.1' } }, (e, out, err) => ok({ code: e ? e.code : 0, out, err })));
try {
  assert.equal((await run()).code, 0);
  assert.deepEqual(asked.sort(), FILES.map(f => '/' + ROOT + f).sort());
  assert.equal((await run('--check')).code, 0);
  writeFileSync(join(dir, ROOT, 'config.json'), 'подмена');
  const bad = await run('--check');
  assert(bad.code === 1 && /config\.json/.test(bad.out), JSON.stringify(bad));
} finally { server.close(); rmSync(dir, { recursive: true, force: true }); }
console.log('own_hosting_v164: все проверки пройдены');
