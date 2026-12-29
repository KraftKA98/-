// Аудит 164.3.118, п. 858: код второго шага — и в серверных функциях, которые ходят в базу со служебным ключом.
// Запросы сайта к базе без кода не проходят (gimmi_access.pre_request), а служебный ключ эту проверку минует. Поэтому функция
// спрашивает базу от имени самого вошедшего: gimi_mfa_status_v144 — тот же вопрос, что в выгрузке, удалении аккаунта и оплате.
// Подключать в каждой новой функции со служебным ключом сразу после проверки входа, до любых действий и запросов наружу.
// Проверка: supabase/tests/second_step_edge_test.mjs.

/** Текст отказа: показывается человеку. */
export const NEED_CODE = 'Нужен код двухфакторной защиты. Войди заново и введи код из приложения.';
export const STEP_BUSY = 'Не удалось проверить вход. Повтори через минуту.';

/** 'ok' — можно продолжать; 'need' — включён второй шаг, а кода не было (ответ 403); 'busy' — база не ответила (ответ 503).
 *  Молчание базы разрешением не считается. */
export async function secondStep({ base, apikey, token, fetcher = fetch, wait = 6000 }) {
  try {
    const res = await fetcher(`${base}/rest/v1/rpc/gimi_mfa_status_v144`, { method: 'POST', signal: AbortSignal.timeout(wait),
      headers: { apikey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}' });
    const data = await res.json().catch(() => null);
    if (res.ok) return data?.ok === true ? 'ok' : data?.ok === false ? 'need' : 'busy';
    return data?.hint === 'mfa_required' ? 'need' : 'busy';
  } catch { return 'busy'; /* сеть или тайм-аут: ответ «повтори», а не пропуск */ }
}
