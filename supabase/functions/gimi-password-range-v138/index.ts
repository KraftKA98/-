// Public signup/recovery. Accept a five-character range only. Never log request contents.
// The frontend uses a publishable key, which isn't a JWT. Validate it here before proxying.
const headers = {
  'Access-Control-Allow-Origin': 'https://kraftka98.github.io',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'apikey, content-type',
  'Cache-Control': 'no-store',
  'Content-Type': 'text/plain; charset=utf-8',
};
const respond = (status: number, text = '') => new Response(text, {status,headers});
const knownKey = '68e3c1693929a4aa0564d7e669d9b37a7e97fe85d8ef4b43c9eb0ce9f3908408';
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return respond(200);
  if (req.method !== 'POST') return respond(405);
  const key = req.headers.get('apikey') || '';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const keyHash = Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,'0')).join('');
  if (keyHash !== knownKey) return respond(403);
  if (Number(req.headers.get('content-length')) > 5) return respond(400);
  const prefix = await req.text();
  if (!/^[0-9A-F]{5}$/.test(prefix)) return respond(400);
  try {
    const r = await fetch('https://api.pwnedpasswords.com/range/' + prefix, {
      headers:{'Add-Padding':'true','User-Agent':'Gimmi-Password-Check/138'},
      signal:AbortSignal.timeout(6000),redirect:'error'
    });
    if(!r.ok) return respond(503);
    const data = await r.text();
    return /^[0-9A-F]{35}:\d+/m.test(data) ? respond(200,data) : respond(503);
  }catch {return respond(503)}
});
