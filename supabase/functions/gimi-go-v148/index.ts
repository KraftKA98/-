// ГИМИ v148: переход по карточке «Похожее в магазинах».  GET /functions/v1/gimi-go-v148?i=<номер товара>&w=<номер желания>
// Только GET без явной предварительной загрузки записывает переход (товар, желание, время).
// Наружу передаётся случайный номер перехода, а не номер желания; адрес берётся только из фида.
import { goTarget } from "./go-core.mjs";

// MIG-014: при переезде адрес меняет секрет функций HOCHU_SITE_URL — тот же, что у остальных функций (_shared/cors.ts).
const SITE_SET = Deno.env.get("HOCHU_SITE_URL") ?? "", SITE = /^https:\/\/[^\s?#]+\/$/.test(SITE_SET) ? SITE_SET : "https://xn--c1akap.xn--p1ai/";
const URL_ = Deno.env.get("SUPABASE_URL") ?? "", KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" } });

Deno.serve(async (request) => {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET", "Cache-Control": "no-store" } });
  // Превью и предварительная загрузка, которые явно обозначены клиентом, не считаются переходом.
  if (["Sec-Purpose", "Purpose", "X-Purpose", "X-Moz"].some(name => /\b(prefetch|prerender|preview)\b/i.test(request.headers.get(name) || ""))) {
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  const q = new URL(request.url).searchParams, item = q.get("i") || "", wish = q.get("w") || "";
  if (!/^[0-9]{1,18}$/.test(item) || !/^[0-9a-f-]{36}$/i.test(wish)) return redirect(SITE);
  try {
    const r = await fetch(`${URL_}/rest/v1/rpc/gimi_shops_click_v148`, {
      method: "POST", signal: AbortSignal.timeout(4000),
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_item: Number(item), p_request: wish }),
    });
    return redirect(goTarget(r.ok ? await r.json() : null, wish, SITE));
  } catch {
    return redirect(SITE);
  }
});
