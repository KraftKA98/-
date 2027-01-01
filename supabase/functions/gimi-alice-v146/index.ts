// ГИМИ v146: вебхук навыка Алисы. Проверка JWT выключена: Яндекс её не присылает.
// Защита: секретный токен в адресе (без него — 404) и сверка session.skill_id с секретом ALICE_SKILL_ID.
// Секреты функции: ALICE_WEBHOOK_TOKEN (необязателен, если отпечаток токена записан в базе), ALICE_SKILL_ID, ALICE_IMAGE_ID, ALICE_SITE_URL.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { handleAlice } from "./alice-core.mjs";

const URL_BASE = Deno.env.get("SUPABASE_URL") ?? "", KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const notFound = () => new Response("Not Found", { status: 404, headers: { "Content-Type": "text/plain" } });
const known = new Map<string, boolean>();

// Один запрос к базе. Яндекс ждёт ответа 4,5 секунды, поэтому у каждого запроса свой предел времени.
async function call(name: string, args: Record<string, unknown>, ms: number) {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/${name}`, {
    method: "POST", signal: AbortSignal.timeout(Math.max(200, ms)),
    headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${KEY}` }, body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return await res.json();
}
// Запросы, которые ничего не создают, при заминке повторяются один раз; публикация и выдача кода — никогда.
const REPEATABLE = new Set(["gimi_alice_gate_v146", "gimi_alice_wishes_v146"]);
function dbFor(started: number) {
  const left = () => 3900 - (Date.now() - started);
  return { async rpc(name: string, args: Record<string, unknown>) {
    if (!REPEATABLE.has(name)) return await call(name, args, Math.min(left(), name === "gimi_alice_touch_v146" ? 1800 : 3000));
    try { return await call(name, args, Math.min(left(), 1300)); } catch (_) { return await call(name, args, Math.min(left(), 1500)); }
  } };
}
async function sha256(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function same(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
async function tokenOk(token: string) {
  if (token.length < 32 || token.length > 200 || !/^[A-Za-z0-9_-]+$/.test(token)) return false;
  const hash = await sha256(token), secret = Deno.env.get("ALICE_WEBHOOK_TOKEN") ?? "";
  if (secret) return same(hash, await sha256(secret));
  if (known.has(hash)) return known.get(hash)!;
  const ok = (await dbFor(Date.now()).rpc("gimi_alice_gate_v146", { p_hash: hash })) === true;
  if (known.size > 200) known.clear();
  known.set(hash, ok);
  return ok;
}

Deno.serve(async (req: Request) => {
  const started = Date.now();
  try {
    const token = new URL(req.url).pathname.split("/").filter(Boolean).pop() ?? "";
    if (!(await tokenOk(token))) return notFound();
    if (req.method !== "POST") return notFound();
    const raw = await req.text();
    if (raw.length > 20000) return notFound();
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return new Response("Bad Request", { status: 400 }); }
    const env = { ALICE_SKILL_ID: Deno.env.get("ALICE_SKILL_ID") ?? "", ALICE_IMAGE_ID: Deno.env.get("ALICE_IMAGE_ID") ?? "", ALICE_SITE_URL: Deno.env.get("ALICE_SITE_URL") || Deno.env.get("HOCHU_SITE_URL") || "" };
    const result = await handleAlice({ body, db: dbFor(started), env, log: (text: string) => console.warn(text) });
    return new Response(JSON.stringify(result.json), { status: result.status, headers: { "Content-Type": "application/json; charset=utf-8" } });
  } catch (error) {
    console.error("gimi-alice-v146:", (error as Error)?.message ?? error);
    return notFound();
  }
});
