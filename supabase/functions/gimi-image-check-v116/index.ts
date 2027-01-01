// Гимми 116: серверная проверка фотографии после загрузки в хранилище.
// Клиент загружает файл как раньше и сразу вызывает эту функцию с { bucket, path }.
// Функция скачивает файл служебным ключом, определяет формат по содержимому, проверяет структуру и размеры,
// собирает файл заново без метаданных и «хвостов» (image-core.mjs) и перезаписывает объект. Файл, который не прошёл
// проверку, удаляется. Успешная проверка записывается в базу (gimi_image_checked_v116) — без этой записи
// триггеры не дадут привязать фото к желанию или предложению, когда проверка включена.
// Секреты: только стандартные SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY из окружения функции.
import { createClient } from "npm:@supabase/supabase-js@2.120.1"; // CL2-SEC-11: одна закреплённая версия во всех функциях
import { LIMITS, messageFor, sanitizeImage } from "./image-core.mjs";
import { checkFile, fileMessage, fileRule } from "./file-core.mjs";
import { selfTest } from "./selftest.mjs";
import { cors, preflight } from "../_shared/cors.ts";
import { NEED_CODE, secondStep } from "../_shared/second-step.mjs";

const BUCKETS = new Set(["hochu-request-images", "hochu-offer-images", "hochu-avatars", "hochu-crowd-images-v43"]);
const PATH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9_\-./]{1,200}\.(jpg|jpeg|png|webp)$/;

// 164.3.81 (аудит, п. 095): адреса сайта — общий список ../_shared/cors.ts (секрет SITE_ORIGINS).
const CORS = { "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-region, x-supabase-api-version", "Access-Control-Allow-Methods": "POST, GET, OPTIONS" };

// Новый аудит, п. 538: чтение и запись файла ждём не дольше 10 секунд, а сбой хранилища не выдаём за «файла нет».
// Ответ 404 сайт понимает как отказ и забывает снимок; сбой и молчание хранилища — это 503 «повтори», файл остаётся.
const STORE_WAIT = 10000;
const SLOW = { error: { slow: true } };
function within<T>(work: PromiseLike<T>, ms = STORE_WAIT): Promise<T | typeof SLOW> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([Promise.resolve(work), new Promise<typeof SLOW>((done) => { timer = setTimeout(() => done(SLOW), ms); })]).finally(() => clearTimeout(timer));
}
// Файла действительно нет: хранилище ответило 404 (или 400 «Object not found» в прежних версиях).
function missing(error: unknown): boolean {
  const e = error as { status?: number; statusCode?: string | number; message?: string; originalError?: { status?: number } } | null;
  const status = Number(e?.status || e?.statusCode || e?.originalError?.status) || 0;
  return status === 404 || (status === 400 && /not.?found/i.test(String(e?.message || "")));
}
const BUSY = { ok: false, code: "store_busy", message: "Хранилище не ответило. Повтори попытку — файл передавать заново не нужно." };

Deno.serve(async (request) => {
  const headers = { ...cors(request, CORS), "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  const options = preflight(request, CORS);
  if (options) return options;
  // Самопроверка без данных пользователей: разбор трёх встроенных крошечных картинок в среде функции.
  if (request.method === "GET") { const result = await selfTest(); return reply(result, result.ok ? 200 : 500); }
  if (request.method !== "POST") return reply({ ok: false, code: "method" }, 405);

  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return reply({ ok: false, code: "not_configured", message: "Проверка фото не настроена" }, 503);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth?.user) return reply({ ok: false, code: "auth", message: "Войди, чтобы загрузить фото" }, 401);
  // п. 858: включён код второго шага — без него служебным ключом ничего не читаем и не меняем.
  const step = await secondStep({ base: url, apikey: Deno.env.get("SUPABASE_ANON_KEY") || key, token });
  if (step !== "ok") return step === "need" ? reply({ ok: false, code: "mfa", message: NEED_CODE, mfa_required: true }, 403) : reply(BUSY, 503);

  let body: { bucket?: unknown; path?: unknown };
  try { body = await request.json(); } catch { return reply({ ok: false, code: "bad_request" }, 400); }
  const bucket = String(body.bucket || ""), path = String(body.path || "");
  // Новый аудит, пп. 561, 562: файлы спора, документов сделки, файлов компании и ленты — вторая линия после браузера.
  // Картинка пересобирается без места съёмки, у PDF сверяется начало файла; файл, который не прошёл, удаляется.
  // Отметка в базе — только у вложений чатов и голосовых (rule.mark); у остальных проверка дополняет очистку в браузере.
  const rule = fileRule(bucket, path);
  if (rule) {
    // Чей файл и свежий ли он, отвечает база: давно приложенные файлы функция не трогает.
    const { data: owned, error: ownError } = await admin.rpc("gimmi_file_owned", { p_bucket: bucket, p_name: path, p_user: auth.user.id });
    if (ownError) return reply({ ok: false, code: "store", message: "Проверка файла временно недоступна. Повтори попытку." }, 503);
    if (owned !== true) return reply({ ok: false, code: "forbidden", message: "Это не твой файл" }, 403);
    const { data: blob, error: readError } = await within(admin.storage.from(bucket).download(path)) as { data: Blob | null; error: unknown };
    if (readError && !missing(readError)) return reply(BUSY, 503);
    if (readError || !blob) return reply({ ok: false, code: "not_found", message: "Файл не найден" }, 404);
    let checked;
    try {
      checked = await checkFile(new Uint8Array(await blob.arrayBuffer()), path.split(".").pop() || "", rule.max);
    } catch (error) {
      const code = String((error as { code?: string }).code || "invalid");
      await admin.storage.from(bucket).remove([path]);
      return reply({ ok: false, code, message: fileMessage(code, rule.max) }, 422);
    }
    if (checked.bytes) {
      const { error: writeError } = await within(admin.storage.from(bucket).upload(path, checked.bytes, { contentType: checked.type, upsert: true, cacheControl: rule.cache })) as { error: { slow?: boolean } | null };
      if (writeError?.slow) return reply(BUSY, 503);
      if (writeError) return reply({ ok: false, code: "store", message: "Не удалось сохранить файл. Попробуй ещё раз" }, 500);
    }
    // SEC-003: отметка «проверено» для чата и голосовых. Базы с этой командой ещё нет — файл всё равно проверен.
    if (rule.mark) {
      const { error: markError } = await admin.rpc("gimmi_file_checked", { p_bucket: bucket, p_name: path, p_user: auth.user.id });
      if (markError && markError.code !== "PGRST202") return reply({ ok: false, code: "store", message: "Проверка файла временно недоступна. Повтори попытку." }, 503);
    }
    return reply({ ok: true, kind: checked.kind, type: checked.type });
  }
  if (!BUCKETS.has(bucket) || !PATH.test(path) || path.includes("..") || path.includes("//")) return reply({ ok: false, code: "bad_request" }, 400);
  if (!path.startsWith(auth.user.id + "/")) return reply({ ok: false, code: "forbidden", message: "Это не твой файл" }, 403);

  const lockToken = crypto.randomUUID();
  const { data: locked, error: lockError } = await admin.rpc('gimi_image_lock_v133', { p_bucket: bucket, p_name: path, p_token: lockToken });
  if (lockError) return reply({ ok: false, code: 'store', message: 'Проверка фото временно недоступна. Повтори попытку.' }, 503);
  if (!locked) return reply({ ok: false, code: 'busy', message: 'Фотография уже проверяется. Повтори попытку.' }, 409);
  try {

  const { data: file, error: readError } = await within(admin.storage.from(bucket).download(path)) as { data: Blob | null; error: unknown };
  if (readError && !missing(readError)) return reply(BUSY, 503);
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
  const { error: writeError } = await within(admin.storage.from(bucket).upload(path, clean.bytes, { contentType: clean.type, upsert: true, cacheControl: "31536000" })) as { error: { slow?: boolean } | null };
  if (writeError?.slow) return reply(BUSY, 503);
  if (writeError) return reply({ ok: false, code: "store", message: "Не удалось сохранить фото. Попробуй ещё раз" }, 500);
  const { error: markError } = await admin.rpc("gimi_image_mark_v133", { p_bucket: bucket, p_name: path, p_token: lockToken, p_width: clean.width, p_height: clean.height, p_bytes: clean.bytes.length });
  if (markError) return reply({ ok: false, code: "store", message: "Не удалось сохранить фото. Попробуй ещё раз" }, 500);
  return reply({ ok: true, width: clean.width, height: clean.height, type: clean.type });
  } finally {
    await admin.rpc('gimi_image_lock_v133', { p_bucket: bucket, p_name: path, p_token: lockToken, p_release: true });
  }
});
