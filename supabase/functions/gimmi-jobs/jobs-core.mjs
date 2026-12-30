// ГИММИ 164.3.68 (аудит, пп. 139 и 084): пропуск для автоматических задач GitHub вместо служебного ключа базы.
// GitHub выдаёт каждой своей задаче подписанный токен OIDC на несколько минут. Здесь проверяется подпись и то, что токен
// выдан именно нашему репозиторию (по неизменяемому номеру), ветке main и конкретной задаче. Каждой задаче разрешён
// только короткий список функций базы. Чистый код без Deno — проверяется supabase/tests/jobs_v164_test.mjs.
export const ISSUER = 'https://token.actions.githubusercontent.com';
export const AUDIENCE = 'gimmi-jobs';
export const REPOSITORY_ID = '1453930239';
export const MAX_BODY = 6 * 1024 * 1024;
const EVENTS = new Set(['schedule', 'workflow_dispatch', 'push']); // не pull_request*: там может выполняться чужой код
export const ALLOW = {
  'gimmi-shops-import-v148.yml': ['gimi_shops_feeds_v148', 'gimi_shops_begin_v148', 'gimi_shops_cats_v148', 'gimi_shops_upsert_v148', 'gimi_shops_finish_v148'],
  'ci-v151.yml': ['gimmi_applied_migrations'],
  'deploy-pages-v151.yml': ['gimmi_seo_page_ready'],
  'gimmi-seo-pages-v140.yml': ['gimmi_seo_page_ready'],
};
const SKEW = 60; // секунд: небольшое расхождение часов

export class Denied extends Error { constructor(reason) { super(reason); this.name = 'Denied'; } }

const bytes = part => {
  if (!/^[A-Za-z0-9_-]+$/.test(part)) throw new Denied('токен повреждён');
  const bin = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
};
const jsonPart = part => {
  try { return JSON.parse(new TextDecoder().decode(bytes(part))); } catch { throw new Denied('токен повреждён'); }
};

/** Проверка токена. keyById(kid) возвращает открытый ключ GitHub (JWK) или null. Возвращает имя файла задачи. */
export async function verify(token, keyById, now = Date.now() / 1000) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || token.length > 8000) throw new Denied('нет токена');
  const head = jsonPart(parts[0]);
  if (head.alg !== 'RS256' || typeof head.kid !== 'string') throw new Denied('подпись другого вида');
  const claims = jsonPart(parts[1]);
  // Дешёвые проверки — до обращения за ключом: чужой токен не заставит функцию ходить в сеть.
  if (claims.iss !== ISSUER || claims.aud !== AUDIENCE) throw new Denied('токен не для этой функции');
  if (!(claims.exp > now - SKEW) || !(claims.nbf < now + SKEW) || !(claims.iat < now + SKEW)) throw new Denied('токен просрочен');
  if (String(claims.repository_id) !== REPOSITORY_ID) throw new Denied('другой репозиторий');
  const flow = /^[^@]+\/\.github\/workflows\/([\w.-]+\.yml)@refs\/heads\/main$/.exec(String(claims.workflow_ref || ''))?.[1];
  if (claims.ref !== 'refs/heads/main' || !(EVENTS.has(claims.event_name) || flow === 'deploy-pages-v151.yml' && claims.event_name === 'workflow_run')) throw new Denied('не ветка main');
  if (!flow || !Object.hasOwn(ALLOW, flow)) throw new Denied('этой задаче доступ не выдан');
  const jwk = await keyById(head.kid);
  if (!jwk || jwk.kty !== 'RSA') throw new Denied('неизвестный ключ подписи');
  const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) throw new Denied('подпись не сходится');
  return flow;
}

/** Запрос задачи: { fn, args }. Имя функции — только из списка этой задачи. */
export function request(flow, text) {
  if (text.length > MAX_BODY) throw new Denied('слишком большой запрос');
  let body; try { body = JSON.parse(text); } catch { throw new Denied('не JSON'); }
  if (!ALLOW[flow]?.includes(body?.fn)) throw new Denied('функция не разрешена');
  const args = body.args ?? {};
  if (typeof args !== 'object' || Array.isArray(args)) throw new Denied('неверные параметры');
  return { fn: body.fn, args };
}
