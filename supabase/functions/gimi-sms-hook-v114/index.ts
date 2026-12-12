// Гимми 114 — отправка SMS с кодом входа (Send SMS Hook для Supabase Auth).
// Код создаёт и проверяет сам Supabase Auth; функция только передаёт его агрегатору.
// Секреты: GIMI_SMS_HOOK_SECRET, GIMI_SMS_PROVIDER (smsru | smsc) и ключи агрегатора — только в секретах функции.
// Функция НЕ развёрнута на рабочем проекте, пока агрегатор не подключён.
import { handleHook } from "./sms-core.mjs";

Deno.serve(async (request) => {
  if (request.method !== "POST") return Response.json({ error: { http_code: 405, message: "POST required" } }, { status: 405 });
  const body = await request.text();
  if (body.length > 20000) return Response.json({ error: { http_code: 413, message: "Too large" } }, { status: 413 });
  const result = await handleHook({ headers: request.headers, body, env: Deno.env.toObject() });
  console.log(result.log);
  return Response.json(result.body, { status: result.status });
});
