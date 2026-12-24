// Public signup/recovery. Accept a five-character range only. Never log request contents.
// The frontend uses a publishable key, which isn't a JWT. Validate it here before proxying.
// ГИММИ 158 (AUDIT-028): ответ читают гими.рф, www.гими.рф и GitHub Pages.
// 164.3.36 (аудит, п. 095): адрес сайта в CORS — из общего списка ../_shared/cors.ts (секрет SITE_ORIGINS), не «*».
import { ALLOWED_ORIGINS } from '../_shared/cors.ts';
const ORIGINS = new Set(ALLOWED_ORIGINS);
const headersFor = (req: Request) => ({
  'Access-Control-Allow-Origin': ORIGINS.has(req.headers.get('origin') || '') ? req.headers.get('origin')! : ALLOWED_ORIGINS[0],
  'Vary': 'Origin',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'apikey, content-type',
  'Cache-Control': 'no-store',
  'Content-Type': 'text/plain; charset=utf-8',
});
const respond = (req: Request, status: number, text = '') => new Response(text, {status, headers: headersFor(req)});
const knownKey = '68e3c1693929a4aa0564d7e669d9b37a7e97fe85d8ef4b43c9eb0ce9f3908408';
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return respond(req, 200);
  if (req.method !== 'POST') return respond(req, 405);
  const key = req.headers.get('apikey') || '';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const keyHash = Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,'0')).join('');
  if (keyHash !== knownKey) return respond(req, 403);
  if (Number(req.headers.get('content-length')) > 5) return respond(req, 400);
  const prefix = await req.text();
  if (!/^[0-9A-F]{5}$/.test(prefix)) return respond(req, 400);
  try {
    const r = await fetch('https://api.pwnedpasswords.com/range/' + prefix, {
      headers:{'Add-Padding':'true','User-Agent':'Gimmi-Password-Check/138'},
      signal:AbortSignal.timeout(6000),redirect:'error'
    });
    if(!r.ok) return respond(req, 503);
    const data = await r.text();
    return /^[0-9A-F]{35}:\d+/m.test(data) ? respond(req, 200,data) : respond(req, 503);
  }catch {return respond(req, 503)}
});
