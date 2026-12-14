// ГИММИ 151 (CL-075): постбэки партнёрских сетей (покупки, отмены, возвраты). Логика — partners-core.mjs.
// Развёртывать с verify_jwt = false (сеть не передаёт JWT). Подлинность — секрет программы (key) в адресе постбэка;
// для сетей с подписью — HMAC-секрет в переменной GIMMI_POSTBACK_HMAC_<СЕТЬ> (например GIMMI_POSTBACK_HMAC_CITYADS).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createPostbackHandler } from "./partners-core.mjs";

const URL_BASE = Deno.env.get("SUPABASE_URL") ?? "", KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const hmacSecrets: Record<string, string> = {};
for (const [k, v] of Object.entries(Deno.env.toObject())) if (k.startsWith("GIMMI_POSTBACK_HMAC_") && v) hmacSecrets[k.slice(20).toLowerCase()] = v;

async function svc(program: string, key: string, data: Record<string, unknown>) {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/gimmi_partners_postback_v151`, {
    method: "POST", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ p_program: program, p_key: key, p_data: data }),
  });
  if (!res.ok) throw new Error(`postback: ${res.status}`);
  return await res.json();
}

const handle = createPostbackHandler({ svc, hmacSecrets });
Deno.serve((request) => URL_BASE && KEY ? handle(request) : new Response("not configured", { status: 503 }));
