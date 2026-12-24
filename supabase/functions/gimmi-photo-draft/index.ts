// ГИММИ 164.3.90 (аудит, п. 292): «Заполнить по фото» — название и приметы вещи со снимка как подсказка для формы желания.
// Снимок приходит из формы уменьшенным, служебные блоки (Exif, координаты) убираются ещё раз здесь; нигде не сохраняется.
// Секреты: YANDEX_AI_API_KEY, YANDEX_FOLDER_ID, YANDEX_VISION_MODEL (имя мультимодальной модели из каталога Яндекса).
// Предел — 10 обращений в сутки (gimmi_photo_draft_claim). Выложить после абзаца в Политике и Согласии (п. 201).
import { serveWithCors } from '../_shared/cors.ts';
import { look } from '../_shared/yandex.mjs';
import { base64, plainJpeg, PROMPT, suggestion } from './photo-draft-core.mjs';

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

serveWithCors(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (req.method !== 'POST') return reply({ error: 'method' }, 405);
  const authorization = req.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(authorization)) return reply({ error: 'Войди в аккаунт' }, 401);
  const key = Deno.env.get('YANDEX_AI_API_KEY'), folder = Deno.env.get('YANDEX_FOLDER_ID'), model = Deno.env.get('YANDEX_VISION_MODEL');
  if (!key || !folder || !model) return reply({ error: 'Заполнение по фото пока не подключено' }, 503);
  let image: Uint8Array | null = null;
  try {
    const raw = await req.text();
    if (raw.length > 900000) return reply({ error: 'Снимок слишком большой' }, 413);
    image = plainJpeg(Uint8Array.from(atob(String(JSON.parse(raw).image || '')), c => c.charCodeAt(0)));
  } catch { /* ignore: испорченный запрос — ниже ответ «не удалось прочитать» */ }
  if (!image) return reply({ error: 'Не удалось прочитать снимок' }, 400);
  try {
    // Предел и право обращаться проверяет база от имени самого пользователя — до отправки снимка.
    const claim = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/gimmi_photo_draft_claim`, { method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'Content-Type': 'application/json', apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '', Authorization: authorization }, body: '{}' });
    const left = await claim.json();
    if (!claim.ok) return reply({ error: claim.status === 401 ? 'Войди в аккаунт' : String(left?.message || 'Не получилось').slice(0, 200) }, claim.status === 401 ? 401 : 429);
    return reply({ ...suggestion(await look({ key, folder, model, image: base64(image), prompt: PROMPT })), left });
  } catch (e) {
    console.error('gimmi-photo-draft:', (e as Error).message);
    return reply({ error: 'Не получилось разобрать снимок. Опиши вещь словами' }, 503);
  }
});
