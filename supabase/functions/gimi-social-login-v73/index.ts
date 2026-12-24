// Вход через VK ID и Яндекс ID: проверка OAuth-кода, PKCE и выпуск одноразовой сессии.
// Ключи сервера: GIMI_VK_CLIENT_ID и GIMI_VK_CLIENT_SECRET; GIMI_YA_CLIENT_ID и GIMI_YA_CLIENT_SECRET (164.3.88, аудит, п. 251).
// Без ключей оба способа отвечают not_configured. Включать — после абзаца в Политике и Согласии (docs-src/feature-flags.json).
import { createClient } from "npm:@supabase/supabase-js@2.120.1"; // CL2-SEC-11: одна закреплённая версия во всех функциях

import { serveWithCors } from "../_shared/cors.ts"; // 164.3.88 (аудит, п. 095): заголовки CORS ставит обёртка, «*» убран

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const EMAIL_DOMAIN = "login.xn--c1akap.xn--p1ai"; // служебные адреса входа через сервисы, без отправки писем

// VK ID (OAuth 2.1 + PKCE): обмениваем код на токен и запрашиваем профиль.
async function verifyVk(data: Record<string, string>, clientId: string, clientSecret: string | undefined) {
  for (const field of ["code", "code_verifier", "device_id", "redirect_uri"]) if (typeof data[field] !== "string" || !data[field]) throw new Error("bad_request");
  const form = new URLSearchParams({ grant_type: "authorization_code", code: data.code, code_verifier: data.code_verifier, client_id: clientId, device_id: data.device_id, redirect_uri: data.redirect_uri, state: data.state || "" });
  if (clientSecret) form.set("client_secret", clientSecret);
  const tokenResponse = await fetch("https://id.vk.com/oauth2/auth", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form, signal: AbortSignal.timeout(10000) });
  const token = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || !token.access_token || !token.user_id) throw new Error("vk_exchange_failed");
  const infoResponse = await fetch("https://id.vk.com/oauth2/user_info", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ access_token: token.access_token, client_id: clientId }), signal: AbortSignal.timeout(10000) });
  const info = await infoResponse.json().catch(() => ({}));
  const user = info?.user || {};
  if (!/^\d{1,20}$/.test(String(token.user_id))) throw new Error("bad_id");
  return { key: "vk" + token.user_id, provider: "vk", name: [user.first_name, user.last_name].filter(Boolean).join(" ").slice(0, 80) || "Пользователь VK" };
}

// Яндекс ID (OAuth 2.0 + PKCE): из профиля берём только номер и имя, почту не читаем.
// https://yandex.ru/dev/id/doc/ru/codes/code-url и …/user-information (прочитано 23.12.2026).
async function verifyYandex(data: Record<string, string>, clientId: string, clientSecret: string) {
  for (const field of ["code", "code_verifier"]) if (typeof data[field] !== "string" || !data[field]) throw new Error("bad_request");
  const form = new URLSearchParams({ grant_type: "authorization_code", code: data.code, code_verifier: data.code_verifier, client_id: clientId, client_secret: clientSecret });
  const tokenResponse = await fetch("https://oauth.yandex.ru/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form, signal: AbortSignal.timeout(10000) });
  const token = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || !token.access_token) throw new Error("ya_exchange_failed");
  const infoResponse = await fetch("https://login.yandex.ru/info?format=json", { headers: { Authorization: "OAuth " + token.access_token }, signal: AbortSignal.timeout(10000) });
  const info = await infoResponse.json().catch(() => ({}));
  if (!infoResponse.ok || info.client_id !== clientId || !/^\d{1,20}$/.test(String(info.id))) throw new Error("bad_id");
  return { key: "ya" + info.id, provider: "yandex", name: ([info.first_name, info.last_name].filter(Boolean).join(" ") || String(info.display_name || "")).slice(0, 80) || "Пользователь Яндекса" };
}

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "body" }, 400); }
  if (body?.provider !== "vk" && body?.provider !== "yandex") return json({ error: "provider" }, 400);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const stored = (await admin.rpc("gimi_social_config_v73")).data || {};
  const config = {
    vkId: Deno.env.get("GIMI_VK_CLIENT_ID") || stored.vk_client_id,
    vkSecret: Deno.env.get("GIMI_VK_CLIENT_SECRET") || stored.vk_client_secret,
    yaId: Deno.env.get("GIMI_YA_CLIENT_ID"),
    yaSecret: Deno.env.get("GIMI_YA_CLIENT_SECRET"),
  };
  let identity: { key: string; provider: string; name: string };
  try {
    if (body.provider === "yandex") {
      if (!config.yaId || !config.yaSecret) return json({ error: "not_configured" }, 503);
      identity = await verifyYandex(body.data || {}, config.yaId, config.yaSecret);
    } else {
      if (!config.vkId) return json({ error: "not_configured" }, 503);
      identity = await verifyVk(body.data || {}, config.vkId, config.vkSecret);
    }
  } catch (error) {
    return json({ error: String((error as Error).message || "verify_failed") }, 401);
  }
  const email = `${identity.key}@${EMAIL_DOMAIN}`;
  const created = await admin.auth.admin.createUser({
    email, email_confirm: true,
    user_metadata: { name: identity.name, provider: identity.provider },
    app_metadata: { provider: identity.provider, providers: [identity.provider], social_key: identity.key },
  });
  const isNew = !created.error;
  if (created.error && !/already|registered|exists/i.test(created.error.message)) {
    console.error("createUser", created.error.message);
    return json({ error: "create_failed" }, 500);
  }
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = link.data?.properties?.hashed_token, userId = link.data?.user?.id;
  if (link.error || !tokenHash || !userId) {
    console.error("generateLink", link.error?.message);
    return json({ error: "session_failed" }, 500);
  }
  // ГИММИ 158 (AUDIT-119): служебный адрес мог зарегистрировать кто-то другой — входим только в аккаунт с тем же ключом сервиса.
  if (link.data?.user?.app_metadata?.social_key !== identity.key) {
    console.error("social_key mismatch");
    return json({ error: "account_conflict" }, 409);
  }
  if (isNew) {
    const profile = await admin.from("profiles").upsert({ id: userId, display_name: identity.name }, { onConflict: "id", ignoreDuplicates: true });
    if (profile.error) console.error("profile", profile.error.message);
  }
  return json({ token_hash: tokenHash, is_new: isNew, provider: identity.provider });
});
