// Гимми: отправка web-push. Вызывается только базой данных (триггер уведомлений) с общим секретом.
// Функция не хранит ключей: подписки и ключи подписи приходят в теле запроса от базы.
// Развёрнута в проекте Supabase с verify_jwt = false; доступ проверяет gimi_push_hook_v67.
// ГИММИ 156 (AUD-002): проверка секрета идёт служебным ключом — анонимной роли функция gimi_push_hook_v67 больше недоступна.
// ГИММИ 164.3.74 (аудит, п. 089): вызов живёт 45 секунд — опоздавшее уведомление о нём push-служба не доставляет.
import webpush from "npm:web-push@3.6.7";
import { SITE_URL } from "../_shared/cors.ts"; // 164.3.88 (аудит, п. 095): адрес сайта — в одном месте

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function hook(secret: string, gone: string[]): Promise<boolean> {
  const base = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !key) return false;
  const r = await fetch(base + "/rest/v1/rpc/gimi_push_hook_v67", {
    method: "POST",
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ p_secret: secret, p_gone: gone }),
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
  const gone: string[] = [];
  const errors: string[] = [];
  let sent = 0;
  await Promise.all(subs.map(async (s: any) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: ttl, urgency: "high" });
      sent += 1;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) gone.push(s.endpoint);
      else errors.push(String(e?.statusCode || e?.message || e).slice(0, 80));
    }
  }));
  if (gone.length) await hook(secret, gone).catch(() => false);
  if (errors.length) console.error("push errors", errors.join("; "));
  return json({ sent, gone: gone.length, errors: errors.length });
});
