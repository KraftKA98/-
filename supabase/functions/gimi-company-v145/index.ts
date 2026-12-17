// Гимми 145 — название компании по ИНН (DaData, «Организация по ИНН»).
// Ключ лежит только в секрете функции DADATA_API_KEY. Пока секрета нет или владелец не включил
// автозаполнение в настройках, функция отвечает {found:false} и наружу не ходит.
// Вызывать может только вошедший пользователь; не больше 40 запросов в сутки на человека (считает база).
import { createClient } from "npm:@supabase/supabase-js@2.120.1"; // CL2-SEC-11: одна закреплённая версия во всех функциях

// Доступ защищён токеном пользователя (cookie не используются), поэтому источник не ограничиваем — как в остальных функциях.
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
};
function innValid(x: string) {
  if (!/^(\d{10}|\d{12})$/.test(x)) return false;
  const d = [...x].map(Number), sum = (k: number[]) => k.reduce((s, w, i) => s + w * d[i], 0) % 11 % 10;
  if (x.length === 10) return sum([2, 4, 10, 3, 5, 9, 4, 6, 8]) === d[9];
  return sum([7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === d[10] && sum([3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === d[11];
}

Deno.serve(async (req) => {
  const headers = { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply({ error: "method" }, 405);
  try {
    const auth = req.headers.get("authorization") ?? "";
    if (!/^Bearer\s+\S+/.test(auth)) return reply({ error: "auth" }, 401);
    const body = await req.json().catch(() => null);
    const inn = String(body?.inn ?? "").trim();
    if (!innValid(inn)) return reply({ error: "inn" }, 400);
    const key = Deno.env.get("DADATA_API_KEY") ?? "";
    if (!key) return reply({ found: false, reason: "off" });
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { authorization: auth } }, auth: { persistSession: false } });
    const { data: user } = await db.auth.getUser();
    if (!user?.user) return reply({ error: "auth" }, 401);
    const { data: allowed, error } = await db.rpc("gimi_corp_lookup_hit_v145");
    if (error || allowed !== true) return reply({ found: false, reason: "off" });
    const r = await fetch("https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/party", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", authorization: "Token " + key },
      body: JSON.stringify({ query: inn, count: 1, branch_type: "MAIN" }),
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) { console.error("dadata status", r.status); return reply({ found: false, reason: "service" }); }
    const hit = (await r.json())?.suggestions?.[0];
    const name = String(hit?.data?.name?.short_with_opf || hit?.value || "").slice(0, 200);
    if (!name) return reply({ found: false });
    return reply({ found: true, name, address: String(hit?.data?.address?.value || "").slice(0, 200), active: hit?.data?.state?.status === "ACTIVE" });
  } catch (e) {
    console.error("gimi-company-v145", e instanceof Error ? e.message : e);
    return reply({ found: false, reason: "service" });
  }
});
