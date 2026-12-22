// ГИММИ 157.6 (CL2-DEV-09): опись Edge-функций без сети. Новые функции и правки не должны ухудшать:
//  • CORS «*» (любой сайт) — только у функций из списка STAR_LEGACY (переводятся на _shared/cors.ts по одной);
//  • у функции с verify_jwt=false — своя проверка входа или явная пометка, почему она открыта (PUBLIC);
//  • каждая функция из репозитория записана в deployed.lock.json или помечена как не развёрнутая (NOT_DEPLOYED).
// Запуск: node supabase/tests/edge_v157_test.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = path.join(ROOT, 'supabase/functions');
const lock = JSON.parse(readFileSync(path.join(DIR, 'deployed.lock.json'), 'utf8')).functions;
// 164.3.36 (аудит, п. 095): «*» остался у платежей (не трогаем, пока оплата не включена) и у черновика ответа продавца.
const STAR_LEGACY = new Set(['hochu-payments-v35', 'hochu-sales-ai-v27', 'gimi-social-login-v73', 'hochu-delete-account-v31']); // удаление аккаунта — при следующей правке функции // VK ID не подключён (п. 201) — переводится при подключении // sales-ai передаёт текст в OpenAI (п. 187) — не перевыкладываем до абзаца в Политике
const PUBLIC = {
  'gimi-password-range-v138': 'проверка пароля по префиксу хеша (k-анонимность), данных пользователя нет',
  'hochu-share-v27': 'публичная страница-превью желания для соцсетей',
  'gimmi-backup-v151': 'заглушка: всегда отвечает 410 и ничего не делает',
  'gimi-sms-hook-v114': 'хук отправки SMS: вызывает Supabase Auth с подписью',
};
const NOT_DEPLOYED = new Set(['gimi-sms-hook-v114', 'gimi-voice-text-v123']);
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok || !detail ? '' : ' — ' + detail)); };

const fns = readdirSync(DIR).filter(n => !n.startsWith('_') && existsSync(path.join(DIR, n, 'index.ts')));
check('общий CORS есть', existsSync(path.join(DIR, '_shared/cors.ts')));
for (const n of fns) {
  const src = readFileSync(path.join(DIR, n, 'index.ts'), 'utf8');
  const star = /Access-Control-Allow-Origin['"]?\s*:\s*['"]\*['"]/.test(src);
  check(`${n}: CORS «*» только у прежних функций`, !star || STAR_LEGACY.has(n), 'используйте ../_shared/cors.ts');
  // 164.3.36 (п. 095): адреса сайта для CORS — только из ../_shared/cors.ts, без своих списков в функции.
  const ownList = /new Set\(\s*\[\s*['"]https:\/\//.test(src) || /Access-Control-Allow-Origin['"]?\s*:\s*[^,}]*['"]https:\/\//.test(src);
  // Свой список (тот же, что в общем) пока у двух функций с большими зависимостями — переводятся при следующей выкладке.
  const OWN_LIST_LEGACY = new Set(['gimi-image-check-v116', 'gimi-photo-auth-v147']);
  check(`${n}: CORS без своего списка адресов сайта`, !ownList || OWN_LIST_LEGACY.has(n), 'берите ALLOWED_ORIGINS или cors() из ../_shared/cors.ts');
  const deployed = Object.prototype.hasOwnProperty.call(lock, n);
  check(`${n}: записана в deployed.lock.json или помечена как не развёрнутая`, deployed || NOT_DEPLOYED.has(n));
  const open = deployed ? lock[n].verify_jwt === false : true;
  const ownAuth = /auth\.getUser|getUser\(|[Aa]uthorization/.test(src);
  check(`${n}: без verify_jwt — своя проверка входа или причина`, !open || ownAuth || !!PUBLIC[n], 'добавьте проверку входа или причину в PUBLIC');
}
console.log(`edge_v157_test: пройдено ${passed}, не пройдено ${failed}`);
if (failed) process.exitCode = 1;
