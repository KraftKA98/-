// ГИММИ 164.3.90 (аудит, п. 279): векторы желаний и специализаций для раздела «Подходит тебе».
// Вызывает только база (gimmi_match.sweep, раз в 5 минут) со своим пропуском. Тексты база отдаёт уже без контактов, имён и номеров;
// модель получает текст и ничего больше. Выложить, когда в Политике и Правилах рекомендаций появится этот подбор (п. 201).
import { embed } from '../_shared/yandex.mjs';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
async function rpc(name: string, args: Record<string, unknown>) {
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${name}`, { method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }, body: JSON.stringify(args) });
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return res.json();
}

Deno.serve(async (req: Request) => {
  const token = req.headers.get('x-gimmi-token') ?? '';
  if (req.method !== 'POST' || token.length < 20) return json({ ok: false }, 404);
  const key = Deno.env.get('YANDEX_AI_API_KEY'), folder = Deno.env.get('YANDEX_FOLDER_ID');
  if (!key || !folder) return json({ ok: false, code: 'no_key' }, 503);
  try {
    const pending = await rpc('gimmi_match_pending', { p_token: token, p_limit: 20 });
    if (!pending?.ok) return json({ ok: false }, 404);
    const ready: { k: string; id: string; vec: number[] }[] = [];
    for (const item of pending.items as { k: string; id: string; text: string }[]) {
      try { ready.push({ k: item.k, id: item.id, vec: await embed({ key, folder, text: item.text, kind: item.k === 'seller' ? 'query' : 'doc' }) }); }
      catch (e) {
        console.warn('gimmi-match:', (e as Error).message);
        if ((e as { stop?: boolean }).stop) break;
      }
    }
    return json({ ok: true, saved: ready.length ? await rpc('gimmi_match_save', { p_token: token, p_items: ready }) : 0, of: pending.items.length });
  } catch (e) {
    console.error('gimmi-match:', (e as Error).message);
    return json({ ok: false }, 503);
  }
});
