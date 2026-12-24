// Разбор сообщений боту и ответы. Без сети и окружения — проверяет supabase/tests/assistants_v164_test.mjs.
const button = (text, url) => ({ inline_keyboard: [[{ text, url }]] });

/** Что сделать с сообщением боту. Группы, каналы, правки и чужие боты — null. */
export function command(update) {
  const m = update?.message, chat = m?.chat;
  if (!chat || chat.type !== 'private' || m.from?.is_bot || !/^\d{1,20}$/.test(String(chat.id))) return null;
  const text = typeof m.text === 'string' ? m.text.trim() : '', start = text.match(/^\/start(?:@\w+)?(?:\s+([0-9a-f]{32}))?$/);
  if (start?.[1]) return { action: 'link', chat: String(chat.id), code: start[1] };
  if (/^\/stop(?:@\w+)?$/.test(text)) return { action: 'stop', chat: String(chat.id) };
  return { action: 'help', chat: String(chat.id) };
}

/** Ответ бота. result — ответ базы на привязку или отключение. */
export function answer(action, result, site) {
  if (action === 'link') {
    if (result?.ok) return { text: 'Готово: сообщу о новых предложениях, сообщениях и сделках. Имён, цен и переписки здесь не будет — только вид события.\n\nОтключить — команда /stop.', reply_markup: button('Открыть ГИММИ', site) };
    return { text: result?.reason === 'code' ? 'Код устарел или уже использован. Открой в ГИММИ «Уведомления» и нажми «Подключить Telegram» ещё раз.' : 'Уведомления пока не подключены. Попробуй позже.', reply_markup: button('Открыть ГИММИ', site) };
  }
  if (action === 'stop') return { text: result?.was ? 'Уведомления отключены. Включить снова можно в ГИММИ: «Уведомления» → «Подключить Telegram».' : 'Этот чат и так не привязан к аккаунту ГИММИ.' };
  return {
    text: 'Это бот уведомлений ГИММИ. Подключить: открой на сайте «Уведомления» и нажми «Подключить Telegram». Отключить — /stop.\n\nПисать сюда о покупках не нужно: сообщения боту никто не читает.',
    reply_markup: { inline_keyboard: [[{ text: 'Написать желание', url: site + '?go=wish' }], [{ text: 'Открыть ГИММИ', url: site }]] }
  };
}
export const notice = (item, site) => ({ chat_id: item.chat, text: `${item.text}. Подробности — на сайте.`, link_preview_options: { is_disabled: true }, reply_markup: button('Открыть ГИММИ', site) });

/** Итог отправки: sent — убрать из очереди, gone — бот заблокирован или чата нет, retry — попробовать позже. */
export function outcome(status, body) {
  if (status === 200 && body?.ok) return 'sent';
  if (status === 403 || (status === 400 && /chat not found|user is deactivated/i.test(body?.description || ''))) return 'gone';
  return status === 400 ? 'sent' : 'retry'; // неверный запрос не исправится сам
}
