// Вход через VK ID: проверка OAuth-кода, PKCE и выпуск одноразовой сессии.
// Ключи сервера: GIMI_VK_CLIENT_ID и GIMI_VK_CLIENT_SECRET.
import { createClient } from "npm:@supabase/supabase-js@2.120.1"; // CL2-SEC-11: одна закреплённая версия во всех функциях

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const EMAIL_DOMAIN = "login.xn--c1akap.xn--p1ai"; // служебные адреса VK ID, без отправки писем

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "body" }, 400); }
  if (body?.provider !== "vk") return json({ error: "provider" }, 400);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const stored = (await admin.rpc("gimi_social_config_v73")).data || {};
  const config = {
    vkId: Deno.env.get("GIMI_VK_CLIENT_ID") || stored.vk_client_id,
    vkSecret: Deno.env.get("GIMI_VK_CLIENT_SECRET") || stored.vk_client_secret,
  };
  let identity: { key: string; provider: string; name: string };
  try {
    if (!config.vkId) return json({ error: "not_configured" }, 503);
    identity = await verifyVk(body.data || {}, config.vkId, config.vkSecret);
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
  // ГИММИ 158 (AUDIT-119): служебный адрес мог зарегистрировать кто-то другой — входим только в аккаунт с тем же ключом VK.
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
