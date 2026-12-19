// ГИММИ 157.6 (CL2-DEV-09): общий CORS для Edge-функций — список доменов в одном месте.
// Новые функции подключают его (import { cors, preflight } from '../_shared/cors.ts'); старые переводятся по одной
// при следующем изменении. Проверка: supabase/tests/edge_v157_test.mjs.
// ГИММИ 158 (AUDIT-028): основной домен гими.рф, www и текущий адрес на GitHub Pages.
export const ALLOWED_ORIGINS = ['https://xn--c1akap.xn--p1ai', 'https://www.xn--c1akap.xn--p1ai', 'https://kraftka98.github.io'];

export function cors(req: Request, extra: Record<string, string> = {}): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[2],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    ...extra,
  };
}

/** Ответ на предварительный запрос браузера или null, если это не OPTIONS. */
export function preflight(req: Request): Response | null {
  return req.method === 'OPTIONS' ? new Response('ok', { headers: cors(req) }) : null;
}

/** JSON-ответ с CORS. */
export function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: cors(req, { 'Content-Type': 'application/json' }) });
}
