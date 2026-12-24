/* Гимми — страницы документов: тема как в приложении (тот же ключ на устройстве), оглавление и кнопка «Наверх». */
(() => {
  const KEY = 'gimi-theme-v78', root = document.documentElement;
  /* 164.3.57 (аудит, п. 002): пока человек сам не выбрал, документы следуют настройке системы — как приложение. */
  const read = () => { const choice = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })(); return choice ? choice === 'dark' : !!window.matchMedia?.('(prefers-color-scheme: dark)').matches; };
  const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4l1.4-1.4M17 7l1.4-1.4"/></svg>';
  let button = null;
  function apply(dark) {
    root.dataset.theme = dark ? 'dark' : 'light'; // 164.3.58: явный «light» — иначе общий слой brand-v164.css взял бы тёмную палитру системы
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = dark ? '#0f1512' : '#f4f1e8';
    if (button) { button.setAttribute('aria-pressed', String(dark)); button.setAttribute('aria-label', dark ? 'Светлый экран' : 'Тёмный экран'); button.title = dark ? 'Светлый экран' : 'Тёмный экран'; button.innerHTML = dark ? SUN : MOON; }
  }
  apply(read());                                   /* до отрисовки — без вспышки светлой темы */
  document.addEventListener('DOMContentLoaded', () => {
    button = document.getElementById('docTheme');
    if (button) { button.hidden = false; button.addEventListener('click', () => { const dark = root.dataset.theme !== 'dark'; apply(dark); try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch { /* без хранилища выбор живёт до перезагрузки */ } }); }
    apply(read());
    /* Оглавление: на широком экране всегда раскрыто сбоку, на телефоне — сворачивается и закрывается после перехода. */
    const toc = document.querySelector('details.toc'), wide = window.matchMedia('(min-width:1080px)');
    if (toc) {
      const sync = () => { if (wide.matches) toc.open = true; };
      sync(); wide.addEventListener?.('change', sync);
      toc.addEventListener('click', event => { if (event.target.closest('a') && !wide.matches) toc.open = false; });
      window.addEventListener('beforeprint', () => { toc.open = true; });
    }
    const top = document.getElementById('docTop');
    if (top) {
      const show = () => { top.hidden = window.scrollY < 600; };
      window.addEventListener('scroll', show, { passive: true }); show();
      top.addEventListener('click', () => window.scrollTo({ top: 0 }));
    }
  });
  window.addEventListener('storage', event => { if (event.key === KEY) apply(read()); });
})();
