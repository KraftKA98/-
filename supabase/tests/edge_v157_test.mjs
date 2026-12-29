// ГИММИ 157.6 (CL2-DEV-09): опись Edge-функций без сети. Новые функции и правки не должны ухудшать:
//  • CORS «*» (любой сайт) нет ни у одной функции, адрес сайта — только в _shared/cors.ts (п. 095);
//  • у функции с verify_jwt=false — своя проверка входа или явная пометка, почему она открыта (PUBLIC);
//  • каждая функция из репозитория записана в deployed.lock.json или помечена как не развёрнутая (NOT_DEPLOYED).
// Запуск: node supabase/tests/edge_v157_test.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = path.join(ROOT, 'supabase/functions');
const lock = JSON.parse(readFileSync(path.join(DIR, 'deployed.lock.json'), 'utf8')).functions;
const PUBLIC = {
  'gimi-password-range-v138': 'проверка пароля по префиксу хеша (k-анонимность), данных пользователя нет',
  'hochu-share-v27': 'публичная страница-превью желания для соцсетей',
  'gimmi-backup-v151': 'заглушка: всегда отвечает 410 и ничего не делает',
  'gimmi-match': 'вызывает только база: пропуск в заголовке x-gimmi-token сверяет gimmi_match_pending',
  'gimmi-telegram': 'вызывают база и Telegram: пропуск и секрет сверяет gimmi_messenger_hook',
  'gimi-sms-hook-v114': 'хук отправки SMS: вызывает Supabase Auth с подписью',
};
const NOT_DEPLOYED = new Set(['gimi-sms-hook-v114', 'gimi-voice-text-v123', 'gimmi-match', 'gimmi-telegram', 'gimmi-photo-draft']);
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok || !detail ? '' : ' — ' + detail)); };

const fns = readdirSync(DIR).filter(n => !n.startsWith('_') && existsSync(path.join(DIR, n, 'index.ts')));
check('общий CORS есть', existsSync(path.join(DIR, '_shared/cors.ts')));
for (const n of fns) {
  const src = readFileSync(path.join(DIR, n, 'index.ts'), 'utf8');
  const star = /Access-Control-Allow-Origin['"]?\s*:\s*['"]\*['"]/i.test(src);
  check(`${n}: CORS «*» нет`, !star, 'используйте ../_shared/cors.ts');
  const code = readdirSync(path.join(DIR, n)).filter(f => /\.(ts|mjs)$/.test(f)).map(f => readFileSync(path.join(DIR, n, f), 'utf8')).join('\n');
  check(`${n}: адрес сайта не вписан в функцию`, !/kraftka98\.github\.io/i.test(code), 'берите SITE_URL или ALLOWED_ORIGINS из ../_shared/cors.ts');
  check(`${n}: заголовки CORS — из общего файла`, !/Access-Control-Allow-Origin/i.test(code) || /_shared\/cors\.ts/.test(code), 'берите serveWithCors или ALLOWED_ORIGINS');
  // 164.3.36 (п. 095): адреса сайта для CORS — только из ../_shared/cors.ts, без своих списков в функции.
  const ownList = /new Set\(\s*\[\s*['"]https:\/\//.test(src) || /Access-Control-Allow-Origin['"]?\s*:\s*[^,}]*['"]https:\/\//.test(src);
  check(`${n}: CORS без своего списка адресов сайта`, !ownList, 'берите ALLOWED_ORIGINS или cors() из ../_shared/cors.ts');
  const deployed = Object.prototype.hasOwnProperty.call(lock, n);
  check(`${n}: записана в deployed.lock.json или помечена как не развёрнутая`, deployed || NOT_DEPLOYED.has(n));
  const open = deployed ? lock[n].verify_jwt === false : true;
  const ownAuth = /auth\.getUser|getUser\(|[Aa]uthorization/.test(code); // весь код функции: обработчик может лежать рядом с index.ts (п. 532)
  check(`${n}: без verify_jwt — своя проверка входа или причина`, !open || ownAuth || !!PUBLIC[n], 'добавьте проверку входа или причину в PUBLIC');
  // Аудит 118, п. 858: служебный ключ минует проверку второго шага в базе — функция спрашивает её сама, до любых действий.
  const person = /auth\/v1\/user|auth\.getUser/.test(code) && /SERVICE_ROLE/.test(code);
  check(`${n}: вошедший без кода второго шага дальше не идёт`, !person || /_shared\/second-step\.mjs/.test(code) || /gimi_mfa_status_v144|mfa_required/.test(code), 'подключите secondStep из ../_shared/second-step.mjs сразу после проверки входа');
}
console.log(`edge_v157_test: пройдено ${passed}, не пройдено ${failed}`);
if (failed) process.exitCode = 1;
