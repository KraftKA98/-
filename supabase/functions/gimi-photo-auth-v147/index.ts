// ГИМИ v147: проверка подлинности фото. Вызывается сайтом ПОСЛЕ успешной проверки файла (gimi-image-check-v116), загрузку не задерживает и ничего не блокирует.
// Слой 1: отпечаток фото и поиск повторов у других продавцов. Слой 2: поиск по картинке Яндекса — только при секретах
// YANDEX_SEARCH_API_KEY и YANDEX_FOLDER_ID и включённом выключателе в админке. Любая ошибка = фото без пометки.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import jpeg from "npm:jpeg-js@0.4.4";
import { decode as decodePng } from "npm:fast-png@6.2.0";
import { runCheck } from "./photo-core.mjs";

const URL_BASE = Deno.env.get("SUPABASE_URL") ?? "", KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ORIGINS = new Set(["https://xn--c1akap.xn--p1ai", "https://www.xn--c1akap.xn--p1ai", "https://kraftka98.github.io"]);
const BUCKETS = new Set(["hochu-offer-images", "hochu-request-images"]);
const PATH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9_\-./]{1,200}\.(jpg|jpeg|png|webp)$/;
const HEX = (n: number) => new RegExp(`^[0-9a-f]{${n}}$`);

function cors(request: Request) {
  const origin = request.headers.get("origin") || "";
  return { "Access-Control-Allow-Origin": ORIGINS.has(origin) ? origin : "https://xn--c1akap.xn--p1ai", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-region, x-supabase-api-version", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
}
async function rpc(name: string, args: Record<string, unknown>) {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/${name}`, { method: "POST", signal: AbortSignal.timeout(8000), headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${KEY}` }, body: JSON.stringify(args) });
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return await res.json();
}
async function download(bucket: string, path: string) {
  const res = await fetch(`${URL_BASE}/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`, { signal: AbortSignal.timeout(8000), headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  if (!res.ok) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  return bytes.length > 0 && bytes.length <= 6 * 1024 * 1024 ? bytes : null;
}
// Декодирование в пиксели: JPEG — jpeg-js (BSD-3), PNG — fast-png (MIT). Обе библиотеки — чистый JavaScript.
function decode(bytes: Uint8Array, format: string) {
  if (format === "jpeg") return jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 30, maxMemoryUsageInMB: 160, tolerantDecoding: true });
  const png = decodePng(bytes), ch = png.channels, n = png.width * png.height, out = new Uint8Array(n * 4), depth = png.depth === 16 ? 257 : 1, src = png.data as ArrayLike<number>;
  for (let i = 0; i < n; i++) {
    if (png.palette) { const c = png.palette[src[i]] || [0, 0, 0]; out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = c[3] ?? 255; continue; }
    const g = ch < 3; out[i * 4] = src[i * ch] / depth; out[i * 4 + 1] = (g ? src[i * ch] : src[i * ch + 1]) / depth; out[i * 4 + 2] = (g ? src[i * ch] : src[i * ch + 2]) / depth;
    out[i * 4 + 3] = ch === 2 ? src[i * 2 + 1] / depth : ch === 4 ? src[i * 4 + 3] / depth : 255;
  }
  return { data: out, width: png.width, height: png.height };
}
const env = () => ({ YANDEX_SEARCH_API_KEY: Deno.env.get("YANDEX_SEARCH_API_KEY") ?? "", YANDEX_FOLDER_ID: Deno.env.get("YANDEX_FOLDER_ID") ?? "" });
const check = (bucket: string, path: string, bytes: Uint8Array, clientPrint: unknown, silent: boolean) =>
  runCheck({ bucket, path, bytes, clientPrint, db: { rpc }, env: env(), fetcher: fetch, decode, silent, log: (t: string) => console.warn("gimi-photo-auth-v147:", t) });

Deno.serve(async (request) => {
  const headers = { ...cors(request), "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
  if (request.method !== "POST") return reply({ ok: false, code: "method" }, 405);
  if (!URL_BASE || !KEY) return reply({ ok: false, code: "not_configured" }, 503);
  try {
    // Фоновая досчитка по расписанию: фото без отпечатка, порциями.
    const sweep = request.headers.get("x-gimi-sweep") || "";
    if (sweep) {
      const pending = await rpc("gimi_photo_pending_v147", { p_token: sweep, p_limit: 8 });
      if (!pending?.ok) return reply({ ok: false }, 404);
      let done = 0;
      for (const item of pending.items || []) {
        try { const bytes = await download(item.bucket, item.path); if (bytes) { await check(item.bucket, item.path, bytes, null, Boolean(item.silent)); done++; } } catch (e) { console.warn("gimi-photo-auth-v147 sweep:", (e as Error)?.message); }
      }
      return reply({ ok: true, done, left: (pending.items || []).length - done });
    }
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const who = await fetch(`${URL_BASE}/auth/v1/user`, { signal: AbortSignal.timeout(6000), headers: { apikey: KEY, Authorization: `Bearer ${token}` } });
    const user = who.ok ? await who.json() : null;
    if (!user?.id) return reply({ ok: false, code: "auth" }, 401);
    let body: { bucket?: unknown; path?: unknown; print?: { hash?: unknown; sig?: unknown } };
    try { body = await request.json(); } catch { return reply({ ok: false, code: "bad_request" }, 400); }
    const bucket = String(body.bucket || ""), path = String(body.path || "");
    if (!BUCKETS.has(bucket) || !PATH.test(path) || path.includes("..") || path.includes("//")) return reply({ ok: false, code: "bad_request" }, 400);
    if (!path.startsWith(user.id + "/")) return reply({ ok: false, code: "forbidden" }, 403);
    const bytes = await download(bucket, path);
    if (!bytes) return reply({ ok: true, level: null, reason: "not_found" });
    const p = body.print, clientPrint = p && HEX(16).test(String(p.hash || "")) && HEX(256).test(String(p.sig || "")) ? { hash: String(p.hash), sig: String(p.sig) } : null;
    const result = await check(bucket, path, bytes, clientPrint, false);
    return reply({ ok: true, level: result.level ?? null, kind: result.kind ?? "" });
  } catch (error) {
    // Проверка не сработала — фото остаётся как есть, без пометки.
    console.error("gimi-photo-auth-v147:", (error as Error)?.message ?? error);
    return reply({ ok: true, level: null, reason: "error" });
  }
});
