// ГИММИ 164.3.68 (аудит, пп. 139 и 084): вызов функций базы из задачи GitHub без служебного ключа.
// GitHub выдаёт задаче (permissions: id-token: write) подписанный токен на несколько минут; его проверяет серверная
// функция gimmi-jobs и пускает только к функциям, разрешённым этой задаче (supabase/functions/gimmi-jobs/jobs-core.mjs).
import { readFileSync } from 'node:fs';
// MIG-014: адрес сервера — из config.js, как у самого сайта.
const URL_ = readFileSync(new URL('../../config.js', import.meta.url), 'utf8').match(/supabaseUrl:\s*'(https:\/\/[^'/]+)/)[1] + '/functions/v1/gimmi-jobs', AUDIENCE = 'gimmi-jobs';

export const jobsAvailable = (env = process.env) => !!(env.ACTIONS_ID_TOKEN_REQUEST_URL && env.ACTIONS_ID_TOKEN_REQUEST_TOKEN);

export function jobsRpc({ env = process.env, fetchFn = fetch, wait = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  let token = '', until = 0;
  const pass = async () => {
    if (token && Date.now() < until) return token;
    const r = await fetchFn(`${env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=${AUDIENCE}`, { headers: { Authorization: 'bearer ' + env.ACTIONS_ID_TOKEN_REQUEST_TOKEN } });
    if (!r.ok) throw new Error('GitHub не выдал пропуск: HTTP ' + r.status);
    token = (await r.json()).value;
    const { exp } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    until = (exp - 60) * 1000; // берём новый за минуту до конца срока
    return token;
  };
  return async (fn, args = {}) => {
    for (let attempt = 1; ; attempt++) {
      const r = await fetchFn(URL_, { method: 'POST', headers: { Authorization: 'Bearer ' + await pass(), 'Content-Type': 'application/json' }, body: JSON.stringify({ fn, args }) });
      if (r.ok) return r.json();
      if (attempt >= 3 || r.status < 500) throw new Error(`${fn}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
      await wait(2000 * attempt);
    }
  };
}
