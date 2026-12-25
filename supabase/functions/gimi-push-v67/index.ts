// Гимми: отправка web-push. Вызывается только базой данных (триггер уведомлений) с общим секретом.
// Функция не хранит ключей: подписки и ключи подписи приходят в теле запроса от базы.
// Развёрнута в проекте Supabase с verify_jwt = false; доступ проверяет gimi_push_hook_v67.
// ГИММИ 156 (AUD-002): проверка секрета идёт служебным ключом — анонимной роли функция gimi_push_hook_v67 больше недоступна.
// ГИММИ 164.3.74 (аудит, п. 089): вызов живёт 45 секунд — опоздавшее уведомление о нём push-служба не доставляет.
// Новый аудит, п. 530: каждую службу доставки ждём не дольше 8 секунд; устаревший адрес убираем сразу; базе уходит отчёт
// по устройствам (кому дошло, кому повторить) — повтор делает база (gimmi_push.retry). Отчёт уходит, только если база
// прислала ключ доставки (key): с прежней базой функция работает как раньше.
import webpush from "npm:web-push@3.6.7";
import { SITE_URL } from "../_shared/cors.ts"; // 164.3.88 (аудит, п. 095): адрес сайта — в одном месте
import { deliver, report, WAIT_MS } from "./push-core.mjs";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function hook(secret: string, gone: string[], attempt?: unknown): Promise<boolean> {
  const base = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !key) return false;
  const r = await fetch(base + "/rest/v1/rpc/gimi_push_hook_v67", {
    method: "POST",
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(attempt ? { p_secret: secret, p_gone: gone, p_report: attempt } : { p_secret: secret, p_gone: gone }),
    signal: AbortSignal.timeout(6000),
  });
  return r.ok && (await r.json()) === true;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let data: any;
  try { data = await req.json(); } catch { return json({ error: "body" }, 400); }
  const secret = typeof data?.secret === "string" ? data.secret : "";
  if (secret.length < 20 || !(await hook(secret, []).catch(() => false))) return json({ error: "forbidden" }, 403);
  const subs = Array.isArray(data.subs) ? data.subs.slice(0, 20) : [];
  if (!subs.length || !data.vapid?.public || !data.vapid?.private) return json({ sent: 0 });
  webpush.setVapidDetails(SITE_URL, data.vapid.public, data.vapid.private);
  const payload = JSON.stringify({
    title: String(data.title || "ГИММИ").slice(0, 120),
    body: String(data.body || "").slice(0, 300),
    tag: data.tag ? String(data.tag).slice(0, 60) : undefined,
  });
  const ttl = data.title === "Входящий звонок" ? 40 : 3600;
  const out = await deliver({
    subs,
    send: (s: any) => webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: ttl, urgency: "high", timeout: WAIT_MS }),
    gone: (s: any) => hook(secret, [String(s.endpoint)]),
  });
  if (out.why.length) console.error("push errors", out.why.join("; "));
  const key = typeof data.key === "string" ? data.key.slice(0, 40) : "";
  if (!key) return json({ sent: out.sent, gone: out.gone, errors: out.errors });
  const attempt = report(key, data.try, out);
  await hook(secret, [], attempt).catch(() => false);
  // Отчёт повторён в ответе: если вызов выше не дошёл, база прочитает его отсюда.
  return json({ sent: out.sent, gone: out.gone, errors: out.errors, report: attempt });
});
