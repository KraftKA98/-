// ГИММИ 164.3.90 (аудит, п. 290): бот уведомлений в Telegram.
//  • база → функция (заголовок x-gimmi-token): «setup» — узнать имя бота и подписаться на его сообщения, «send» — отправить очередь;
//  • Telegram → функция (заголовок X-Telegram-Bot-Api-Secret-Token): /start с кодом, /stop, подсказка.
// В Telegram уходят номер чата и вид события. Секрет TELEGRAM_BOT_TOKEN. Выложить после абзаца в Политике и Согласии (п. 201).
import { SITE_URL } from '../_shared/cors.ts';
import { answer, command, notice, outcome } from './telegram-core.mjs';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const BASE = Deno.env.get('SUPABASE_URL') ?? '';
async function hook(secret: string, action: string, data: Record<string, unknown> = {}) {
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const res = await fetch(`${BASE}/rest/v1/rpc/gimmi_messenger_hook`, { method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }, body: JSON.stringify({ p_secret: secret, p_action: action, p_data: data }) });
  if (!res.ok) throw new Error('gimmi_messenger_hook: ' + res.status);
  return res.json();
}
// Ключ бота — часть адреса, поэтому адрес и текст сетевой ошибки в журнал не попадают.
async function telegram(token: string, method: string, body: unknown): Promise<{ status: number; body: any }> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch { return { status: 0, body: null }; /* ignore: сеть недоступна — отправим при следующем запуске */ }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ ok: false }, 405);
  const bot = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const own = req.headers.get('x-gimmi-token') ?? '', theirs = req.headers.get('x-telegram-bot-api-secret-token') ?? '';
  if (own.length < 20 && theirs.length < 20) return json({ ok: false }, 404);
  if (!bot) return json({ ok: false, code: 'no_key' }, 503);
  let data: any;
  try { data = JSON.parse((await req.text()).slice(0, 100000)); } catch { return json({ ok: false }, 400); }
  try {
    if (own) {
      if (data?.action === 'setup') {
        const set = await hook(own, 'setup');
        if (!set.ok) return json({ ok: false }, 403);
        const me = await telegram(bot, 'getMe', {});
        const wired = await telegram(bot, 'setWebhook', { url: `${BASE}/functions/v1/gimmi-telegram`, secret_token: set.hook_secret, allowed_updates: ['message'], drop_pending_updates: true });
        await telegram(bot, 'setMyCommands', { commands: [{ command: 'stop', description: 'Отключить уведомления' }] });
        if (!me.body?.ok || !wired.body?.ok) return json({ ok: false, code: 'telegram', status: [me.status, wired.status] }, 502);
        return json(await hook(own, 'bot', { bot: me.body.result.username }));
      }
      const queue = await hook(own, 'take');
      if (!queue.ok) return json({ ok: false }, 403);
      const sent: number[] = [], gone: string[] = [];
      for (const item of queue.items as { id: number; chat: string; text: string }[]) {
        if (gone.includes(item.chat)) continue;
        const r = await telegram(bot, 'sendMessage', notice(item, SITE_URL)), what = outcome(r.status, r.body);
        if (what === 'sent') sent.push(item.id);
        else if (what === 'gone') gone.push(item.chat);
        else if (r.status === 429 || r.status === 0) break; // остальное уйдёт при следующем запуске
      }
      await hook(own, 'done', { sent, gone });
      return json({ ok: true, sent: sent.length, gone: gone.length });
    }
    const ask = command(data);
    if (!ask) return json({ ok: true });
    // Секрет сверяет база; у подсказки обращения к базе нет, поэтому сверяем пустым отключением несуществующего чата.
    const result = await hook(theirs, ask.action === 'help' ? 'stop' : ask.action, ask.action === 'help' ? { chat: '0' } : { chat: ask.chat, code: (ask as { code?: string }).code });
    if (result?.reason === 'secret') return json({ ok: false }, 403);
    await telegram(bot, 'sendMessage', { chat_id: ask.chat, ...answer(ask.action, result, SITE_URL) });
    return json({ ok: true });
  } catch (e) {
    console.error('gimmi-telegram:', (e as Error).message);
    return json({ ok: false }, 503);
  }
});
