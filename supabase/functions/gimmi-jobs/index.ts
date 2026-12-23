// ГИММИ 164.3.68 (аудит, пп. 139 и 084): вход для автоматических задач GitHub без служебного ключа базы в GitHub.
// Задача присылает Authorization: Bearer <токен OIDC от GitHub> и { fn, args }. Проверка и список разрешённого — jobs-core.mjs.
// Сайт этой функцией не пользуется, поэтому заголовков CORS нет.
import { Denied, ISSUER, request as parse, verify } from "./jobs-core.mjs";

const URL_ = Deno.env.get("SUPABASE_URL") ?? "", KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

// Открытые ключи GitHub: помним 10 минут; из-за незнакомого ключа перечитываем не чаще раза в минуту.
let keys: Record<string, JsonWebKey> = {}, readAt = 0;
async function keyById(kid: string): Promise<JsonWebKey | null> {
  const age = Date.now() - readAt;
  if ((!keys[kid] && age > 60_000) || age > 600_000) {
    const r = await fetch(`${ISSUER}/.well-known/jwks`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error("ключи GitHub недоступны: HTTP " + r.status);
    const list = (await r.json()).keys as (JsonWebKey & { kid?: string })[];
    keys = Object.fromEntries(list.filter((k) => k.kid).map((k) => [k.kid, k]));
    readAt = Date.now();
  }
  return keys[kid] ?? null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply(405, { error: "только POST" });
  try {
    const flow = await verify((req.headers.get("Authorization") ?? "").replace(/^Bearer /, ""), keyById);
    const { fn, args } = parse(flow, await req.text());
    const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, {
      method: "POST", signal: AbortSignal.timeout(55_000),
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    const text = await r.text();
    if (r.ok) return new Response(text, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    return reply(r.status, { error: text.slice(0, 300) });
  } catch (e) {
    if (e instanceof Denied) return reply(403, { error: "доступ закрыт: " + e.message });
    console.error("gimmi-jobs", (e as Error).message);
    return reply(502, { error: "внутренняя ошибка" });
  }
});
