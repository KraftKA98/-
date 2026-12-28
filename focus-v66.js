/* Гимми 66 — режим фокуса: на виду остаётся ядро (желания, предложения, чат, сделки).
   Соцлента и тарифы не удалены: код и данные на месте, скрыты только входы в них.
   Чтобы вернуть раздел, поставь false у нужного ключа. Признак соцленты стоит и прямо на <html>: пункт меню не мелькает,
   пока код загружается (аудит 116, п. 732). */
(() => {
  const HIDE = { social: true, tariffs: true };
  const root = document.documentElement;
  for (const [key, on] of Object.entries(HIDE)) root.toggleAttribute('data-hide-' + key + '-v66', on);

  if (HIDE.social) {
    /* Старые ссылки и уведомления, ведущие в ленту, открывают каталог. */
    /* ГИММИ 159 (AUDIT-023): подписчик navigate:before вместо обёртки navigate. */
    gimmiCore.hooks.on('navigate:before', ctx => { if (ctx.page === 'social') ctx.page = 'catalog'; }, { order: 200, module: 'focus-v66' });
  }
})();
