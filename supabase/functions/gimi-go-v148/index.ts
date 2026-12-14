// ГИМИ v148: переход по карточке «Похожее в магазинах».  GET /functions/v1/gimi-go-v148?i=<номер товара>&w=<номер желания>
// Записывает переход (товар, желание, время — без личных данных: ни IP, ни пользователя) и ведёт на адрес товара из фида
// с номером желания в subid. Чужой адрес в ссылке не принимается. Ошибка — переход на главную сайта.
import { goTarget } from "./go-core.mjs";

const SITE = "https://xn--c1akap.xn--p1ai/";
const URL_ = Deno.env.get("SUPABASE_URL") ?? "", KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" } });

Deno.serve(async (request) => {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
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
