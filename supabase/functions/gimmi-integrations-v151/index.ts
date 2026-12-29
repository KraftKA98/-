// ГИММИ 151 (CL-069): интеграции кабинета продавца (МойСклад, amoCRM, Битрикс24, 1С). Логика — integrations-core.mjs.
// Развёртывать с verify_jwt = false: 1С входит по логину/паролю обмена (Basic), фоновый вызов — по токену из базы;
// сессию продавца функция проверяет сама через /auth/v1/user.
// Секреты функции: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (есть всегда); GIMMI_INTEGRATIONS_KEY — только если в проекте
// нет Supabase Vault (ключ pgcrypto, не короче 32 символов). Внешние ключи продавцов хранятся в Vault, не здесь.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createService } from "./integrations-core.mjs";
import { ALLOWED_ORIGINS } from "../_shared/cors.ts";
import { secondStep } from "../_shared/second-step.mjs";

const URL_BASE = Deno.env.get("SUPABASE_URL") ?? "", KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

async function svc(action: string, data: Record<string, unknown>) {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/gimmi_biz_svc_v151`, {
    method: "POST", signal: AbortSignal.timeout(20000),
    headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ p_action: action, p_data: data }),
  });
  const text = await res.text();
  if (!res.ok) { let m = ""; try { m = JSON.parse(text).message; } catch { /* */ } throw new Error(m || `${action}: ${res.status}`); }
  return text ? JSON.parse(text) : null;
}
async function userFromToken(token: string) {
  const r = await fetch(`${URL_BASE}/auth/v1/user`, { signal: AbortSignal.timeout(6000), headers: { apikey: KEY, Authorization: `Bearer ${token}` } });
  return r.ok ? await r.json() : null;
}

// п. 858: включён код второго шага — обмен с CRM без него не открывается.
const step = (token: string) => secondStep({ base: URL_BASE, apikey: Deno.env.get("SUPABASE_ANON_KEY") || KEY, token });

const service = createService({ fetch, svc, userFromToken, secondStep: step, origins: ALLOWED_ORIGINS, key: Deno.env.get("GIMMI_INTEGRATIONS_KEY") ?? "" });
Deno.serve((request) => URL_BASE && KEY ? service.handle(request) : new Response("not configured", { status: 503 }));
