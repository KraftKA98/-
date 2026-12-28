/* ГИММИ: выбор необязательной аналитики. Не зависит от входа и не является согласием на договор. */
(() => {
  'use strict';
  const KEY = 'gimmi_cookie_choice', REV = '2026-12-27', TTL = 180 * 86400000;
  let choice = null, panel, win;
  const read = () => {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (value?.revision === REV && typeof value.analytics === 'boolean' &&
          Number.isFinite(value.at) && value.at <= Date.now() && Date.now() - value.at < TTL) return value;
    } catch { return null; }
    return null;
  };
  const cleanup = () => {
    try {
      for (const key of Object.keys(localStorage))
        if (['gimmi_first_visit_v156', 'gimmi_session_day_v164', 'gimi_device_v143'].includes(key) ||
            key.startsWith('gimmi_utm_sent_v156:')) localStorage.removeItem(key);
    } catch { return; }
  };
  choice = read();
  if (!choice?.analytics) cleanup();
  const analytics = () => !!choice?.analytics && Date.now() - choice.at < TTL;
  // chosen — человек нажал кнопку сам, а не просто открыл сайт на новом устройстве (аудит 116, п. 729).
  const notify = chosen => window.dispatchEvent(new CustomEvent('gimmi:cookie-choice', { detail: { analytics: analytics(), chosen: chosen === true } }));
  function render() {
    const hide = !!choice;
    document.documentElement.toggleAttribute('data-gimmi-cookie-hide', hide);
    if (panel) panel.hidden = hide;
  }
  // До разбора body: выбранная ранее плашка скрыта сразу, а новый посетитель видит её без сдвига страницы.
  render();
  function select(allowed) {
    choice = { revision: REV, analytics: allowed === true, at: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(choice)); } catch { choice = { ...choice, tabOnly: true }; }
    if (!choice.analytics) cleanup();
    render();
    win?.close();
    notify(true);
  }
  const pick = root => {
    root.querySelector('[data-cookie-necessary]').addEventListener('click', () => select(false));
    root.querySelector('[data-cookie-accept]').addEventListener('click', () => select(true));
  };
  function mount() {
    panel = document.getElementById('gimmiCookieChoice');
    if (!panel) return;
    pick(panel);
    render();
  }
  /* Аудит 116, п. 694: «Настройки cookie» — окно поверх экрана с тем же текстом и теми же кнопками, страница не едет к плашке. */
  function open() {
    if (!panel || win) return;
    win = document.createElement('dialog');
    win.className = 'g-ask g-cookie-win';
    win.setAttribute('aria-label', panel.getAttribute('aria-label'));
    win.innerHTML = '<button type="button" class="close" aria-label="Закрыть">×</button>' + panel.innerHTML;
    pick(win);
    win.addEventListener('click', e => { if (e.target === win || e.target.matches('.close')) win.close(); });
    win.addEventListener('close', () => { win.remove(); win = null; }, { once: true });
    document.body.append(win);
    win.showModal();
  }
  window.gimmiCookies = Object.freeze({ analytics, open, selected: () => !!choice, choice: () => choice });
  window.addEventListener('storage', e => {
    if (e.key !== KEY && e.key !== null) return;
    choice = read();
    if (!choice?.analytics) cleanup();
    render();
    notify();
  });
  window.addEventListener('popstate', () => win?.close());
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
  document.addEventListener('click', e => {
    if (e.target.closest?.('[data-cookie-settings]')) { e.preventDefault(); open(); }
  });
})();
