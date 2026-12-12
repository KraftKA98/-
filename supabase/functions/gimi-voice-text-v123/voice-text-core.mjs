// Гимми 123: текст голосового сообщения — логика серверной функции без привязки к среде выполнения.
// Здесь нет ни одного обращения к внешнему сервису: сервис распознавания речи владельцем не выбран,
// реестр переходников ADAPTERS пуст, поэтому функция всегда отвечает «не настроено».
// Вызов сервиса распознавания — в одном месте: adapter.transcribe(...) внутри processClaim().
// Всё, что зависит от окружения (база, хранилище, сеть, журнал), передаётся снаружи через deps —
// так модуль проверяется в Node с подставным переходником (supabase/tests/voice_text_v123_test.mjs).
//
// В журнал пишутся только коды исхода. Текст расшифровки, содержимое записи, пути к файлам, ссылки,
// идентификаторы сообщений и пользователей в журнал не попадают.

export const SECRET_PROVIDER = 'GIMI_STT_PROVIDER';   // код сервиса из реестра ADAPTERS
export const SECRET_KEY = 'GIMI_STT_API_KEY';         // ключ сервиса
export const MIMES = Object.freeze(['audio/webm', 'audio/ogg', 'audio/mp4']);   // форматы, в которых сайт записывает голосовые
export const TEXT_LIMIT = 8000;

/**
 * Переходник к сервису распознавания речи. Добавляется сюда только после решения владельца
 * (какой сервис, какие расходы, где обрабатываются данные). Ключ — код сервиса для секрета GIMI_STT_PROVIDER.
 *
 * @typedef {Object} SpeechAdapter
 * @property {string} title         Название сервиса так, как его увидит пользователь.
 * @property {boolean} external     true — запись уходит за пределы серверов Гимми.
 * @property {string} where         Кто и где обрабатывает запись (одна фраза для пользователя).
 * @property {string[]} formats     Какие из MIMES сервис принимает.
 * @property {number} maxBytes      Наибольший размер файла, байт.
 * @property {number} maxDurationMs Наибольшая длительность, мс.
 * @property {string[]} [requiredEnv] Дополнительные секреты (имена начинаются с GIMI_STT_).
 * @property {(job: {bytes: Uint8Array, mime: string, durationMs: number, language: string, apiKey: string,
 *   env: Record<string, string>, fetcher: typeof fetch, signal: AbortSignal}) => Promise<{text: string, language?: string}>} transcribe
 *   Отправляет запись и возвращает текст. Ничего не пишет в журнал. При ошибке бросает исключение;
 *   свойство code (латиница, цифры, подчёркивание) попадёт в журнал и в запись о неудаче.
 */

/** @type {Readonly<Record<string, SpeechAdapter>>} */
export const ADAPTERS = Object.freeze({});

const CODE = /^[a-z0-9_-]{2,40}$/, UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, REASON = /^[a-z0-9_]{1,40}$/;

export function validAdapter(adapter) {
  return !!adapter && typeof adapter === 'object'
    && typeof adapter.title === 'string' && adapter.title.trim().length >= 2 && adapter.title.length <= 80
    && typeof adapter.external === 'boolean'
    && typeof adapter.where === 'string' && adapter.where.trim().length >= 2 && adapter.where.length <= 200
    && Array.isArray(adapter.formats) && adapter.formats.length > 0 && adapter.formats.every(type => MIMES.includes(type))
    && Number.isFinite(adapter.maxBytes) && adapter.maxBytes > 0
    && Number.isFinite(adapter.maxDurationMs) && adapter.maxDurationMs > 0
    && (adapter.requiredEnv === undefined || (Array.isArray(adapter.requiredEnv) && adapter.requiredEnv.every(name => /^GIMI_STT_[A-Z0-9_]{1,40}$/.test(name))))
    && typeof adapter.transcribe === 'function';
}

/** Настроено ли распознавание: нужны оба секрета и переходник из реестра. Значения секретов наружу не отдаются. */
export function configuration(env = {}, adapters = ADAPTERS) {
  const code = String(env[SECRET_PROVIDER] ?? '').trim().toLowerCase(), key = String(env[SECRET_KEY] ?? '').trim();
  if (!code || !key) return { ok: false, reason: 'not_configured' };
  if (!CODE.test(code) || !Object.prototype.hasOwnProperty.call(adapters, code) || !validAdapter(adapters[code])) return { ok: false, reason: 'unknown_provider' };
  const adapter = adapters[code];
  for (const name of adapter.requiredEnv || []) if (!String(env[name] ?? '').trim()) return { ok: false, reason: 'not_configured' };
  return { ok: true, code, key, adapter };
}

/** Формат по первым байтам файла, а не по названию или заявленному типу. */
export function sniff(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) return '';
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'audio/webm';
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return 'audio/ogg';
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) return 'audio/mp4';
  return '';
}

/** Текст от сервиса: без управляющих символов, с обычными пробелами, не длиннее TEXT_LIMIT. */
export function cleanText(text) {
  return String(text ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/[ \t ]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, TEXT_LIMIT);
}

const describe = adapter => ({ title: adapter.title, external: adapter.external, where: adapter.where });
const unavailable = reason => ({ status: 'unavailable', reason });
const reasonOf = error => error?.name === 'AbortError' ? 'timeout' : REASON.test(String(error?.code ?? '')) ? String(error.code) : 'provider_error';
const fault = code => Object.assign(new Error(code), { code });

/**
 * Обработка одной записи, уже занятой в базе (claim). Единственное место, где вызывается сервис распознавания.
 * Возвращает код исхода; он же уходит в журнал.
 */
export async function processClaim(claim, config, input, deps) {
  const base = { kind: input.kind, message_id: input.messageId, token: claim.token };
  let outcome;
  try {
    const bytes = await deps.download(claim.bucket, claim.path);
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) throw fault('empty_file');
    if (bytes.length > Math.min(Number(claim.max_bytes) || 0, config.adapter.maxBytes)) throw fault('too_large');
    if (sniff(bytes) !== claim.mime) throw fault('bad_format');   // содержимое не соответствует типу, записанному при отправке
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), Math.max(1000, Number(claim.timeout_ms) || 60000));
    let answer;
    try {
      answer = await config.adapter.transcribe({ bytes, mime: claim.mime, durationMs: claim.duration_ms, language: 'ru', apiKey: config.key, env: deps.env || {}, fetcher: deps.fetcher, signal: controller.signal });
    } finally { clearTimeout(timer); }
    if (controller.signal.aborted) throw fault('timeout');
    if (!answer || typeof answer.text !== 'string') throw fault('bad_answer');
    const saved = await deps.rpc('finish', { ...base, ok: true, text: cleanText(answer.text), language: typeof answer.language === 'string' ? answer.language.slice(0, 12) : '' });
    outcome = saved?.result === 'saved' ? 'ready' : String(saved?.result || 'unknown');   // gone — сообщение удалили, пока шла обработка
  } catch (error) {
    const reason = reasonOf(error);
    try { await deps.rpc('finish', { ...base, ok: false, error: reason }); } catch { /* запись о неудаче не сохранилась: срок ожидания истечёт сам */ }
    outcome = 'failed_' + reason;
  }
  deps.log?.({ fn: 'gimi-voice-text-v123', event: 'finish', outcome });
  return outcome;
}

/**
 * Один запрос страницы. input: { action: 'info' | 'start', kind, messageId, userId } — userId уже проверен по входу.
 * deps: { env, adapters?, rpc(action, data), download(bucket, path), fetcher, log(entry) }.
 * Возвращает { status, body, work }: work — обещание фоновой обработки (или null), его нужно дождаться или отдать среде.
 */
export async function handle(input, deps) {
  const out = (status, body, work = null) => ({ status, body, work });
  if (!input?.userId) return out(401, { status: 'auth' });
  const config = configuration(deps.env, deps.adapters ?? ADAPTERS);

  if (input.action === 'info') {
    if (!config.ok) return out(200, unavailable(config.reason));
    let settings;
    try { settings = await deps.rpc('settings', {}); } catch { return out(200, unavailable('not_ready')); }
    if (!settings?.enabled) return out(200, unavailable('disabled'));
    return out(200, { status: 'available', provider: describe(config.adapter), limit_seconds: Math.floor(Math.min(config.adapter.maxDurationMs, Number(settings.max_duration_ms) || 0) / 1000) });
  }
  if (input.action !== 'start' || !['direct', 'offer'].includes(input.kind) || !UUID.test(String(input.messageId ?? ''))) return out(400, { status: 'bad_request' });
  // Без секретов и без согласованного переходника ничего не скачиваем и никуда не отправляем.
  if (!config.ok) return out(200, unavailable(config.reason));

  let claim;
  try {
    claim = await deps.rpc('claim', { user_id: input.userId, kind: input.kind, message_id: input.messageId, provider: config.code, provider_title: config.adapter.title,
      formats: config.adapter.formats, max_bytes: config.adapter.maxBytes, max_duration_ms: config.adapter.maxDurationMs });
  } catch { deps.log?.({ fn: 'gimi-voice-text-v123', event: 'claim', outcome: 'error' }); return out(200, unavailable('not_ready')); }

  switch (claim?.result) {
    case 'forbidden': return out(403, { status: 'forbidden' });
    case 'disabled': return out(200, unavailable('disabled'));
    case 'ready': return out(200, { status: 'ready' });
    case 'pending': return out(200, { status: 'pending' });
    case 'failed': return out(200, { status: 'failed', can_retry: false });
    case 'unsupported': return out(200, { status: 'unsupported', reason: String(claim.reason || ''), limit_seconds: Number(claim.limit_seconds) || null });
    case 'limited': return out(200, { status: 'limited', reason: 'user' });
    case 'budget': return out(200, { status: 'limited', reason: 'budget' });
    case 'process': return out(202, { status: 'pending', provider: describe(config.adapter) }, processClaim(claim, config, input, deps));
    default: return out(200, unavailable('not_ready'));
  }
}
