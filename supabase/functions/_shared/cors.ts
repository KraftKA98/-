// ГИММИ 157.6 (CL2-DEV-09): общий CORS для Edge-функций — список адресов сайта в одном месте.
// Подключение: import { cors, preflight } from '../_shared/cors.ts'. Проверка: supabase/tests/edge_v157_test.mjs.
// ГИММИ 158 (AUDIT-028): основной домен гими.рф, www и текущий адрес на GitHub Pages.
// ГИММИ 164.3.36 (аудит, п. 095): список можно задать секретом функций SITE_ORIGINS (адреса https:// через запятую или
// пробел) — при переезде сайта функции не надо менять и выкладывать заново. Без секрета — список ниже.
const DEFAULT_ORIGINS = ['https://kraftka98.github.io', 'https://xn--c1akap.xn--p1ai', 'https://www.xn--c1akap.xn--p1ai'];

function originsFromEnv(): string[] {
  let raw = '';
  try { raw = Deno.env.get('SITE_ORIGINS') || ''; } catch { /* ignore: нет права читать окружение — берём список по умолчанию */ }
  const list = raw.split(/[\s,]+/).filter(origin => /^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(origin));
  return list.length ? list : DEFAULT_ORIGINS;
}

export const ALLOWED_ORIGINS: string[] = originsFromEnv();

/** Адрес сайта со слешем на конце — единственное место в функциях (164.3.88, аудит, п. 095). Секрет HOCHU_SITE_URL важнее. */
export const SITE_URL: string = (() => {
  let raw = '';
  try { raw = Deno.env.get('HOCHU_SITE_URL') || ''; } catch { /* ignore: нет права читать окружение — берём адрес по умолчанию */ }
  return /^https:\/\/[a-z0-9.-]+(:\d+)?\/([\w./-]*\/)?$/i.test(raw) ? raw : DEFAULT_ORIGINS[0] + '/-/';
})();

const BASE_HEADERS = 'authorization, apikey, content-type, x-client-info';

/** Заголовки CORS: разрешённый адрес сайта отражается, чужой получает первый адрес списка (браузер его не пропустит).
 *  extra дополняет или заменяет заголовки, например методы, разрешённые заголовки, Cache-Control. */
export function cors(req: Request, extra: Record<string, string> = {}): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': BASE_HEADERS,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    ...extra,
  };
}

/** Ответ на предварительный запрос браузера или null, если это не OPTIONS. */
export function preflight(req: Request, extra: Record<string, string> = {}): Response | null {
  return req.method === 'OPTIONS' ? new Response(null, { status: 204, headers: cors(req, extra) }) : null;
}

/** JSON-ответ с CORS. */
export function json(req: Request, body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: cors(req, { 'Content-Type': 'application/json', ...extra }) });
}

/** Deno.serve, где у каждого ответа заголовки CORS выставлены по адресу именно этого запроса.
 *  Для прежних функций: их ответы собираются без Access-Control-Allow-Origin, его ставит обёртка. */
export function serveWithCors(handler: (req: Request) => Response | Promise<Response>, extra: Record<string, string> = {}): void {
  Deno.serve(async (req: Request) => {
    const res = await handler(req);
    const headers = cors(req, extra);
    try {
      for (const [key, value] of Object.entries(headers)) res.headers.set(key, value);
      return res;
    } catch {
      // ignore: у ответа неизменяемые заголовки (например, ответ fetch) — копируем его с нужными заголовками
      const copy = new Headers(res.headers);
      for (const [key, value] of Object.entries(headers)) copy.set(key, value);
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers: copy });
    }
  });
}
