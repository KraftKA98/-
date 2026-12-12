// Общая логика отправки SMS с кодом входа. Без зависимостей: работает и в Deno (серверная функция), и в Node (тесты).
// Полный номер и код в журнал не пишутся.
export function normalizePhone(value) {
  const d = String(value ?? '').replace(/\D/g, '');
  return /^79\d{9}$/.test(d) ? '+' + d : null; // только мобильные номера России
}
export const maskPhone = phone => String(phone || '').replace(/^(\+?7)\d+(\d{2})$/, '$1•••••••$2');
export const smsText = otp => `Гимми: код входа ${otp}. Никому его не сообщайте.`;

const b64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
function safeEqual(a, b) { if (a.length !== b.length) return false; let diff = 0; for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i); return diff === 0; }

// Подпись запроса от Supabase Auth (Standard Webhooks): секрет вида "v1,whsec_<base64>".
export async function verifySignature(secret, headers, body, nowSeconds = Math.floor(Date.now() / 1000)) {
  const id = headers.get('webhook-id'), stamp = headers.get('webhook-timestamp'), given = headers.get('webhook-signature');
  const key = String(secret || '').replace(/^v1,/, '').replace(/^whsec_/, '');
  if (!id || !stamp || !given || key.length < 16 || !/^\d{9,11}$/.test(stamp) || Math.abs(nowSeconds - Number(stamp)) > 300) return false;
  let bytes; try { bytes = b64(key); } catch { return false; }
  const hmacKey = await crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode(`${id}.${stamp}.${body}`)));
  const expected = btoa(String.fromCharCode(...mac));
  return given.split(' ').some(item => item.startsWith('v1,') && safeEqual(item.slice(3), expected));
}

// Агрегаторы. Ключи приходят только из переменных окружения серверной функции.
export async function sendSms({ provider, phone, text, env, fetcher = fetch }) {
  const to = phone.replace(/^\+/, '');
  if (provider === 'smsru') {
    if (!env.GIMI_SMSRU_API_ID) return { ok: false, reason: 'not_configured' };
    const query = new URLSearchParams({ api_id: env.GIMI_SMSRU_API_ID, to, msg: text, json: '1' });
    if (env.GIMI_SMS_SENDER) query.set('from', env.GIMI_SMS_SENDER);
    const response = await fetcher('https://sms.ru/sms/send', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: query, signal: AbortSignal.timeout(10000) });
    const data = await response.json().catch(() => null);
    const item = data?.sms?.[to];
    return response.ok && data?.status === 'OK' && item?.status === 'OK' ? { ok: true } : { ok: false, reason: 'provider_rejected', code: String(item?.status_code ?? data?.status_code ?? response.status) };
  }
  if (provider === 'smsc') {
    if (!env.GIMI_SMSC_LOGIN || !env.GIMI_SMSC_PASSWORD) return { ok: false, reason: 'not_configured' };
    const query = new URLSearchParams({ login: env.GIMI_SMSC_LOGIN, psw: env.GIMI_SMSC_PASSWORD, phones: to, mes: text, fmt: '3', charset: 'utf-8' });
    if (env.GIMI_SMS_SENDER) query.set('sender', env.GIMI_SMS_SENDER);
    const response = await fetcher('https://smsc.ru/sys/send.php', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: query, signal: AbortSignal.timeout(10000) });
    const data = await response.json().catch(() => null);
    return response.ok && data && !data.error && data.id ? { ok: true } : { ok: false, reason: 'provider_rejected', code: String(data?.error_code ?? response.status) };
  }
  return { ok: false, reason: 'not_configured' };
}

// Обработка одного запроса «отправь SMS». Возвращает { status, body } и строку для журнала без личных данных.
export async function handleHook({ headers, body, env, fetcher = fetch, now }) {
  const reply = (status, message) => ({ status, body: status === 200 ? {} : { error: { http_code: status, message } } });
  if (!await verifySignature(env.GIMI_SMS_HOOK_SECRET, headers, body, now)) return { ...reply(401, 'Подпись запроса не подтверждена'), log: 'sms-hook: bad signature' };
  let payload; try { payload = JSON.parse(body); } catch { return { ...reply(400, 'Некорректный запрос'), log: 'sms-hook: bad json' }; }
  const phone = normalizePhone(payload?.user?.phone), otp = String(payload?.sms?.otp ?? '');
  if (!phone) return { ...reply(400, 'Нужен мобильный номер России: +7 и 10 цифр'), log: 'sms-hook: phone format rejected' };
  if (!/^\d{4,8}$/.test(otp)) return { ...reply(400, 'Некорректный запрос'), log: 'sms-hook: otp missing' };
  const provider = String(env.GIMI_SMS_PROVIDER || '');
  let result;
  try { result = await sendSms({ provider, phone, text: smsText(otp), env, fetcher }); } catch { result = { ok: false, reason: 'provider_unreachable' }; }
  if (result.ok) return { ...reply(200), log: `sms-hook: sent to ${maskPhone(phone)} via ${provider}` };
  if (result.reason === 'not_configured') return { ...reply(503, 'Отправка SMS пока не подключена'), log: 'sms-hook: provider not configured' };
  return { ...reply(502, 'Не удалось отправить SMS. Попробуйте позже'), log: `sms-hook: ${result.reason} ${result.code || ''} for ${maskPhone(phone)}` };
}
