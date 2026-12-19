/* Гимми 66 — режим фокуса: на виду остаётся ядро (желания, предложения, чат, сделки).
   Соцлента, звонки и тарифы не удалены: код и данные на месте, скрыты только входы в них.
   Чтобы вернуть раздел, поставь false у нужного ключа. */
(() => {
  const HIDE = { social: true, calls: true, tariffs: true };
  const root = document.documentElement;
  for (const [key, on] of Object.entries(HIDE)) if (on) root.setAttribute('data-hide-' + key + '-v66', '');

  if (HIDE.social) {
    /* Старые ссылки и уведомления, ведущие в ленту, открывают каталог. */
    /* ГИММИ 159 (AUDIT-023): подписчик navigate:before вместо обёртки navigate. */
    gimmiCore.hooks.on('navigate:before', ctx => { if (ctx.page === 'social') ctx.page = 'catalog'; }, { order: 200, module: 'focus-v66' });
  }

  /* Текст желания, введённый до входа, переживает регистрацию и подтверждение почты. */
  const KEY = 'gimi-pending-wish-v66';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
  const clear = () => { try { localStorage.removeItem(KEY); } catch { /* хранилище недоступно */ } };
  const openRequestBase = openRequest;
  openRequest = function (prefill = {}) {
    const title = String(prefill?.title || '').trim();
    if (!user && title) { try { localStorage.setItem(KEY, JSON.stringify({ title: title.slice(0, 120), at: Date.now() })); } catch { /* хранилище недоступно */ } }
    if (user) clear();
    return openRequestBase.apply(this, arguments);
  };
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    const pending = read();
    if (!pending || tries > 1800) { if (!pending || tries > 1800) clearInterval(timer); return; }
    if (Date.now() - pending.at > 3 * 24 * 3600 * 1000) { clear(); clearInterval(timer); return; }
    if (typeof user === 'undefined' || !user) return;
    if (document.getElementById('overlay').classList.contains('show')) return;
    clearInterval(timer);
    clear();
    toast('Продолжим с твоим желанием');
    openRequestBase({ title: pending.title });
  }, 1000);
})();
