// ГИММИ 151 (CL-069): общий HTTP-слой интеграций. Чистая логика без Deno-специфики — проверяется тестами в Node.
// Ограничение частоты (по сервису), повтор с экспоненциальной задержкой, учёт Retry-After / X-Lognex-Retry-After,
// распознавание «слишком много запросов» у каждого сервиса. Токены в журнал и в тексты ошибок не попадают.

// Безопасные интервалы между запросами (меньше официальных пределов, с запасом):
//  МойСклад — пределы на пользователя снижаются в 2026 г.; держим ≤ 3 запросов/с и не больше 2 параллельных;
//  amoCRM — 7 запросов/с на интеграцию → 1 запрос в 160 мс;  Битрикс24 — «дырявое ведро» 2 запроса/с → 1 в 550 мс.
export const LIMITS = { moysklad: 350, amocrm: 160, bitrix24: 550, yandex_market: 220, default: 300 };

export function createLimiter(minIntervalMs, { now = () => Date.now(), sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  let next = 0, chain = Promise.resolve();
  // Последовательная очередь: каждый следующий запрос ждёт свой слот (параллельно сервис получает не больше одного).
  return function slot() {
    const turn = chain.then(async () => {
      const wait = next - now();
      if (wait > 0) await sleep(wait);
      next = Math.max(now(), next) + minIntervalMs;
    });
    chain = turn.catch(() => {});
    return turn;
  };
}

// Сколько ждать перед повтором: заголовок сервиса или экспонента 1 с, 2 с, 4 с … (+ небольшой разброс), не больше 30 с.
export function retryDelay(attempt, headers, { random = Math.random } = {}) {
  const get = k => (headers && typeof headers.get === 'function' ? headers.get(k) : headers?.[k.toLowerCase()]) ?? null;
  const lognex = Number(get('x-lognex-retry-after'));
  if (Number.isFinite(lognex) && lognex > 0) return Math.min(lognex, 60000);
  const ra = get('retry-after');
  if (ra != null && ra !== '') {
    const s = Number(ra);
    if (Number.isFinite(s) && s >= 0) return Math.min(s * 1000, 60000);
    const at = Date.parse(ra); if (Number.isFinite(at)) return Math.max(0, Math.min(at - Date.now(), 60000));
  }
  return Math.min(1000 * 2 ** Math.max(0, attempt - 1), 30000) + Math.floor(random() * 250);
}

// Временная ли ошибка (стоит повторить): сеть, 429, 5xx, Битрикс24 QUERY_LIMIT_EXCEEDED, МойСклад 1073 (параллельные запросы).
export function transient(status, body) {
  if (status === 0 || status === 429 || status === 502 || status === 503 || status === 504 || status === 500) return true;
  const code = body && typeof body === 'object' ? (body.error || body.errors?.[0]?.code) : null;
  return code === 'QUERY_LIMIT_EXCEEDED' || code === 1049 || code === 1073;
}

// Сервис отказал, не начав работу (ограничение частоты): запись точно не создана — такой запрос можно повторить сразу.
export function refused(status, body) {
  const code = body && typeof body === 'object' ? (body.error || body.errors?.[0]?.code) : null;
  return status === 429 || code === 'QUERY_LIMIT_EXCEEDED' || code === 1049 || code === 1073;
}

/**
 * Запрос к внешнему API с ограничением частоты и повторами.
 * spec: { url, method, headers, json, body, timeoutMs, once }
 * Возвращает { ok, status, data, headers, retryAfterMs, attempts, error, temporary, lost } — без исключений.
 *
 * once (новый аудит, п. 540) — запрос создаёт запись в чужой системе. Если ответ на него потерян (сеть, тайм-аут, 5xx),
 * сервис мог успеть создать запись, поэтому сразу такой запрос НЕ повторяется: возвращается lost = true, а вызывающий
 * перед новой попыткой ищет запись по номеру ГИММИ. Повтор остаётся только там, где сервис сам отказал до начала работы
 * (ограничение частоты: 429, QUERY_LIMIT_EXCEEDED, 1049, 1073).
 * temporary — сбой временный (сеть, 429, 5xx): это не ошибка токена или настроек.
 */
export async function call(spec, { fetch, slot = async () => {}, sleep = ms => new Promise(r => setTimeout(r, ms)), maxAttempts = 3, random } = {}) {
  let last = { ok: false, status: 0, data: null, headers: null, error: 'нет ответа' };
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await slot();
    let res;
    try {
      const init = { method: spec.method || 'GET', headers: { Accept: 'application/json', ...(spec.headers || {}) } };
      if (spec.json !== undefined) { init.body = JSON.stringify(spec.json); init.headers['Content-Type'] = 'application/json'; }
      else if (spec.body !== undefined) init.body = spec.body;
      if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) init.signal = AbortSignal.timeout(spec.timeoutMs || 15000);
      res = await fetch(spec.url, init);
    } catch (e) {
      last = { ok: false, status: 0, data: null, headers: null, error: e?.name === 'TimeoutError' ? 'нет ответа (таймаут)' : 'сеть недоступна', attempts: attempt, temporary: true };
      if (spec.once) { last.lost = true; return last; }
      if (attempt < maxAttempts) { await sleep(retryDelay(attempt, null, { random })); continue; }
      return last;
    }
    const text = await res.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 300) }; }
    last = { ok: res.ok, status: res.status, data, headers: res.headers, attempts: attempt };
    if (res.ok) return last;
    last.error = describeError(res.status, data);
    if (transient(res.status, data)) {
      last.temporary = true;
      last.retryAfterMs = retryDelay(attempt, res.headers, { random });
      if (spec.once && !refused(res.status, data)) { last.lost = true; return last; }
      if (attempt < maxAttempts && last.retryAfterMs <= 15000) { await sleep(last.retryAfterMs); continue; }
    }
    return last;
  }
  return last;
}

// Понятное продавцу описание ошибки (без токенов и без сырых ответов).
export function describeError(status, data) {
  const code = data?.error || data?.errors?.[0]?.code || data?.title;
  if (status === 401 || code === 'INVALID_CREDENTIALS' || code === 'expired_token' || code === 'invalid_token' || code === 1056) return 'Токен не принят сервисом (неверный или отозван)';
  if (status === 403 || code === 'ACCESS_DENIED' || code === 'insufficient_scope') return 'Нет прав у токена на это действие';
  if (status === 404) return 'Адрес не найден — проверь домен или адрес вебхука';
  if (status === 402) return 'Сервис требует оплаты тарифа';
  if (status === 429 || code === 'QUERY_LIMIT_EXCEEDED' || code === 1073 || code === 1049) return 'Сервис ограничил частоту запросов';
  if (status >= 500) return 'Сервис временно недоступен (' + status + ')';
  if (status === 400 || status === 422) {
    const detail = data?.error_description || data?.errors?.[0]?.error || data?.detail || data?.['validation-errors']?.[0]?.errors?.[0]?.message || '';
    return 'Сервис отклонил данные' + (detail ? ': ' + String(detail).slice(0, 160) : '');
  }
  return 'Ошибка сервиса (' + status + ')';
}

// Маска для интерфейса: последние 4 символа, остальное скрыто. Вебхук Битрикс24 — домен и номер пользователя.
export function mask(secret) {
  const s = String(secret || '');
  if (!s) return '';
  try {
    const u = new URL(s);
    const m = u.pathname.match(/^\/rest\/(\d+)\/([^/]+)/);
    if (m) return `${u.hostname}/rest/${m[1]}/••••${m[2].slice(-2)}/`;
  } catch { /* не адрес */ }
  return '••••' + s.slice(-4);
}

// Убираем из любого текста то, что похоже на токен (на случай, если сервис вернул его в ошибке).
export function scrub(text, secrets = []) {
  let t = String(text || '');
  for (const s of secrets) if (s && String(s).length >= 6) t = t.split(String(s)).join('••••');
  return t.replace(/[A-Za-z0-9_\-]{32,}/g, '••••').slice(0, 300);
}
