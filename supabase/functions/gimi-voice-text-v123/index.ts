// Гимми 123: текст голосового сообщения («Показать текст»).
// Страница передаёт только { action, kind, message_id }. Функция сама узнаёт пользователя по входу, база проверяет
// его права и ограничения (gimi_voice_text_worker_v123), файл скачивается служебным ключом — без подписанных ссылок.
// Сервис распознавания НЕ выбран: реестр переходников в voice-text-core.mjs пуст, поэтому на любой запрос
// функция отвечает { status: "unavailable" } и ничего не скачивает и не отправляет.
// Секреты: стандартные SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY; после решения владельца — GIMI_STT_PROVIDER и
// GIMI_STT_API_KEY (и дополнительные GIMI_STT_*, если их потребует выбранный сервис). См. README.md.
// В журнал — только коды исхода.
import { createClient } from "npm:@supabase/supabase-js@2.120.1"; // CL2-SEC-11: одна закреплённая версия во всех функциях
import { handle } from "./voice-text-core.mjs";

// 164.3.36 (аудит, п. 095): адрес сайта в CORS — из общего списка ../_shared/cors.ts (секрет SITE_ORIGINS), не «*».
import { ALLOWED_ORIGINS } from "../_shared/cors.ts";
import { NEED_CODE, secondStep, STEP_BUSY } from "../_shared/second-step.mjs";
const ORIGINS = new Set(ALLOWED_ORIGINS);

function cors(request: Request) {
  const origin = request.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.has(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-region, x-supabase-api-version",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

Deno.serve(async (request) => {
  const headers = { ...cors(request), "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
  if (request.method !== "POST") return reply({ status: "bad_request" }, 405);

  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return reply({ status: "unavailable", reason: "not_configured" });
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth?.user) return reply({ status: "auth" }, 401);
  // п. 858: включён код второго шага — без него голосовые не читаем и наружу ничего не отправляем.
  const step = await secondStep({ base: url, apikey: Deno.env.get("SUPABASE_ANON_KEY") || key, token });
  if (step !== "ok") return step === "need" ? reply({ status: "mfa", error: NEED_CODE, mfa_required: true }, 403) : reply({ status: "unavailable", reason: "second_step", error: STEP_BUSY }, 503);

  let body: { action?: unknown; kind?: unknown; message_id?: unknown };
  try { body = await request.json(); } catch { return reply({ status: "bad_request" }, 400); }

  // Переходнику передаются только секреты распознавания, остальное окружение функции ему не видно.
  const env = Object.fromEntries(Object.entries(Deno.env.toObject()).filter(([name]) => name.startsWith("GIMI_STT_")));
  const result = await handle(
    { action: String(body?.action || ""), kind: String(body?.kind || ""), messageId: String(body?.message_id || ""), userId: auth.user.id },
    {
      env,
      rpc: async (action: string, data: Record<string, unknown>) => {
        const { data: answer, error } = await admin.rpc("gimi_voice_text_worker_v123", { p_action: action, p_data: data });
        if (error) throw new Error("rpc");
        return answer;
      },
      download: async (bucket: string, path: string) => {
        const { data: file, error } = await admin.storage.from(bucket).download(path);
        if (error || !file) throw Object.assign(new Error("download"), { code: "download" });
        return new Uint8Array(await file.arrayBuffer());
      },
      fetcher: fetch,
      log: (entry: Record<string, unknown>) => console.log(JSON.stringify(entry)),
    },
  );
  // Распознавание идёт после ответа странице: она показывает «Готовится» и сама спрашивает результат.
  if (result.work) {
    const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (work: Promise<unknown>) => void } }).EdgeRuntime;
    if (runtime?.waitUntil) runtime.waitUntil(result.work); else await result.work;
  }
  return reply(result.body, result.status);
});
