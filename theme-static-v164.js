// 164.3.57 (аудит, п. 002): поисковые страницы (категории, желания, «Продавцам», «Бизнесу») следуют тому же выбору
// экрана, что приложение и документы (ключ gimi-theme-v78). Без выбора действует настройка системы (seo.css, @media).
// 164.3.58 (п. 005): в шапке — та же кнопка «Тёмный экран», что в приложении и документах.
(() => {
  const KEY = 'gimi-theme-v78', root = document.documentElement;
  const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } }; // без хранилища — по системе
  const save = v => { try { localStorage.setItem(KEY, v); return true; } catch { return false; } };
  const choice = stored();
  if (choice === 'dark' || choice === 'light') root.dataset.theme = choice;
  const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4l1.4-1.4M17 7l1.4-1.4"/></svg>';
  const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const paint = button => {
    const dark = isDark();
    button.setAttribute('aria-pressed', String(dark));
    button.setAttribute('aria-label', dark ? 'Светлый экран' : 'Тёмный экран');
    button.title = dark ? 'Светлый экран' : 'Тёмный экран';
    button.innerHTML = dark ? SUN : MOON;
  };
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('[data-theme-toggle]');
    if (!button) return;
    button.hidden = false;
    paint(button);
    button.addEventListener('click', () => {
      const next = isDark() ? 'light' : 'dark';
      root.dataset.theme = next;
      save(next); // без хранилища выбор действует до перезагрузки
      paint(button);
    });
  });
})();
