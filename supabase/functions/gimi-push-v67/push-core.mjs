// ГИММИ (новый аудит, п. 530): ядро отправки уведомлений на устройство — без сети и без ключей, чтобы проверять тестом.
// index.ts передаёт сюда способ отправки (web-push) и способ сообщить базе об устаревшем адресе.

export const WAIT_MS = 8000;   // сколько ждём одну службу доставки
const AFTER_MAX = 600;         // «повторить через…» — не дольше 10 минут

// Заголовок Retry-After: секунды или дата. Возвращает секунды (0 — служба срок не назвала).
export function retryAfter(headers, now = Date.now()) {
  const raw = headers && (headers['retry-after'] ?? headers['Retry-After']);
  if (raw === undefined || raw === null || raw === '') return 0;
  const text = String(raw).trim();
  if (/^\d{1,9}$/.test(text)) return Math.min(Number(text), AFTER_MAX);
  const at = Date.parse(text);
  return Number.isFinite(at) ? Math.max(0, Math.min(Math.ceil((at - now) / 1000), AFTER_MAX)) : 0;
}

// Что значит отказ службы доставки:
//   gone  — адреса больше нет (404, 410): подписку удаляем;
//   retry — временно (429, 5xx, нет связи, не дождались): повторим позже;
//   fail  — повтор не поможет (400, 401, 403, 413…): подписку не трогаем — причина может быть в наших ключах.
export function verdict(error, now = Date.now()) {
  const code = Number(error?.statusCode) || 0;
  if (code === 404 || code === 410) return { kind: 'gone', why: String(code) };
  if (error?.timeout) return { kind: 'retry', after: 0, why: 'не дождались' };
  if (code === 429 || code >= 500) return { kind: 'retry', after: retryAfter(error?.headers, now), why: String(code) };
  if (!code) return { kind: 'retry', after: 0, why: 'нет связи' };
  return { kind: 'fail', why: String(code) };
}

// Отправка на все устройства сразу. Каждую службу ждём не дольше waitMs: зависшая не задерживает остальные.
// send(sub) — отправить; отказ службы — исключение со statusCode и headers.
// gone(sub) — адрес устарел: зовём сразу, не дожидаясь остальных устройств.
export async function deliver({ subs, send, gone, waitMs = WAIT_MS }) {
  const out = { sent: 0, gone: 0, errors: 0, ok: [], dead: [], retry: [], after: 0, why: [] };
  const cleanups = [];
  await Promise.all(subs.map(async sub => {
    let timer;
    const limit = new Promise((_, reject) => { timer = setTimeout(() => reject({ timeout: true }), waitMs); });
    try {
      await Promise.race([Promise.resolve().then(() => send(sub)), limit]);
      out.sent += 1;
      if (sub.id) out.ok.push(sub.id);
    } catch (e) {
      const v = verdict(e);
      if (v.kind === 'gone') {
        out.gone += 1;
        if (sub.id) out.dead.push(sub.id);
        if (gone) cleanups.push(Promise.resolve().then(() => gone(sub)).catch(() => false));
        return;
      }
      out.errors += 1;
      out.why.push(v.why);
      if (v.kind === 'retry') {
        if (sub.id) out.retry.push(sub.id);
        out.after = Math.max(out.after, v.after);
      }
    } finally {
      clearTimeout(timer);
    }
  }));
  await Promise.all(cleanups);
  return out;
}

// Отчёт базе о попытке (gimmi_push.report): кому дошло, чей адрес устарел, кому повторить и когда.
export function report(key, attempt, out) {
  return {
    key: String(key), try: Number(attempt) || 1, ok: out.ok, gone: out.dead, retry: out.retry, after: out.after,
    why: [...new Set(out.why)].join(', ').slice(0, 60),
  };
}
