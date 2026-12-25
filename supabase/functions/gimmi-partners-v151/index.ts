// ГИММИ 151 (CL-075): постбэки партнёрских сетей (покупки, отмены, возвраты). Логика — partners-core.mjs.
// Развёртывать с verify_jwt = false (сеть не передаёт JWT). Подлинность — секрет программы (key) в адресе постбэка;
// для сетей с подписью — HMAC-секрет в переменной GIMMI_POSTBACK_HMAC_<СЕТЬ> (например GIMMI_POSTBACK_HMAC_CITYADS).
// Новый аудит, п. 594: если секрет сети задан, сообщение без подписи отклоняется; сеть определяется по программе в базе.
// Сначала применить миграцию 20270121040400 (база называет сеть программы), потом выкладывать функцию.
// Админка спрашивает, у каких сетей включена подпись: POST {action:'signed'} с Authorization вошедшего админа.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createPostbackHandler } from "./partners-core.mjs";
import { ALLOWED_ORIGINS } from "../_shared/cors.ts";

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

// Смотреть партнёрскую админку могут админы и владелец — это решает база: спрашиваем её от имени вошедшего.
async function isAdmin(token: string) {
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!anon || token === anon || token === KEY) return false;
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/gimmi_partners_admin_v151`, {
    method: "POST", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", apikey: anon, Authorization: `Bearer ${token}` },
    body: JSON.stringify({ p_action: "overview", p_data: {} }),
  });
  return res.ok;
}

const handle = createPostbackHandler({ svc, hmacSecrets, isAdmin, origins: ALLOWED_ORIGINS });
Deno.serve((request) => URL_BASE && KEY ? handle(request) : new Response("not configured", { status: 503 }));
