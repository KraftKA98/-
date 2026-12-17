// Гимми 116: серверная проверка фотографии после загрузки в хранилище.
// Клиент загружает файл как раньше и сразу вызывает эту функцию с { bucket, path }.
// Функция скачивает файл служебным ключом, определяет формат по содержимому, проверяет структуру и размеры,
// собирает файл заново без метаданных и «хвостов» (image-core.mjs) и перезаписывает объект. Файл, который не прошёл
// проверку, удаляется. Успешная проверка записывается в базу (gimi_image_checked_v116) — без этой записи
// триггеры не дадут привязать фото к желанию или предложению, когда проверка включена.
// Секреты: только стандартные SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY из окружения функции.
import { createClient } from "npm:@supabase/supabase-js@2.120.1"; // CL2-SEC-11: одна закреплённая версия во всех функциях
import { LIMITS, messageFor, sanitizeImage } from "./image-core.mjs";
import { selfTest } from "./selftest.mjs";

const ORIGINS = new Set(["https://xn--c1akap.xn--p1ai", "https://www.xn--c1akap.xn--p1ai", "https://kraftka98.github.io"]);
const BUCKETS = new Set(["hochu-request-images", "hochu-offer-images", "hochu-avatars", "hochu-crowd-images-v43"]);
const PATH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9_\-./]{1,200}\.(jpg|jpeg|png|webp)$/;

function cors(request: Request) {
  const origin = request.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.has(origin) ? origin : "https://xn--c1akap.xn--p1ai",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-region, x-supabase-api-version",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Vary": "Origin",
  };
}

Deno.serve(async (request) => {
  const headers = { ...cors(request), "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
  // Самопроверка без данных пользователей: разбор трёх встроенных крошечных картинок в среде функции.
  if (request.method === "GET") { const result = await selfTest(); return reply(result, result.ok ? 200 : 500); }
  if (request.method !== "POST") return reply({ ok: false, code: "method" }, 405);

  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return reply({ ok: false, code: "not_configured", message: "Проверка фото не настроена" }, 503);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth?.user) return reply({ ok: false, code: "auth", message: "Войдите, чтобы загрузить фото" }, 401);

  let body: { bucket?: unknown; path?: unknown };
  try { body = await request.json(); } catch { return reply({ ok: false, code: "bad_request" }, 400); }
  const bucket = String(body.bucket || ""), path = String(body.path || "");
  if (!BUCKETS.has(bucket) || !PATH.test(path) || path.includes("..") || path.includes("//")) return reply({ ok: false, code: "bad_request" }, 400);
  if (!path.startsWith(auth.user.id + "/")) return reply({ ok: false, code: "forbidden", message: "Это не ваш файл" }, 403);

  const lockToken = crypto.randomUUID();
  const { data: locked, error: lockError } = await admin.rpc('gimi_image_lock_v133', { p_bucket: bucket, p_name: path, p_token: lockToken });
  if (lockError) return reply({ ok: false, code: 'store', message: 'Проверка фото временно недоступна. Повторите попытку.' }, 503);
  if (!locked) return reply({ ok: false, code: 'busy', message: 'Фотография уже проверяется. Повторите попытку.' }, 409);
  try {

  const { data: file, error: readError } = await admin.storage.from(bucket).download(path);
  if (readError || !file) return reply({ ok: false, code: "not_found", message: "Файл не найден" }, 404);
  const reject = async (code: string) => {
    await admin.storage.from(bucket).remove([path]);
    return reply({ ok: false, code, message: messageFor(code) }, 422);
  };
  if (file.size > LIMITS.maxBytes) return await reject("too_large_file");

  let clean;
  try {
    clean = await sanitizeImage(new Uint8Array(await file.arrayBuffer()), path.split(".").pop() || "");
  } catch (error) {
    return await reject(String((error as { code?: string }).code || "invalid"));
  }
  // Перезаписываем всегда: тип содержимого объекта выставляет сервер, а не клиент.
  const { error: writeError } = await admin.storage.from(bucket).upload(path, clean.bytes, { contentType: clean.type, upsert: true, cacheControl: "31536000" });
  if (writeError) return reply({ ok: false, code: "store", message: "Не удалось сохранить фото. Попробуйте ещё раз" }, 500);
  const { error: markError } = await admin.rpc("gimi_image_mark_v133", { p_bucket: bucket, p_name: path, p_token: lockToken, p_width: clean.width, p_height: clean.height, p_bytes: clean.bytes.length });
  if (markError) return reply({ ok: false, code: "store", message: "Не удалось сохранить фото. Попробуйте ещё раз" }, 500);
  return reply({ ok: true, width: clean.width, height: clean.height, type: clean.type });
  } finally {
    await admin.rpc('gimi_image_lock_v133', { p_bucket: bucket, p_name: path, p_token: lockToken, p_release: true });
  }
});
