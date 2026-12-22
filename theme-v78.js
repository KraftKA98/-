/* Гимми 78 — кнопка «Тёмный экран» в шапке. Выбор хранится на устройстве; если хранилище недоступно, действует до перезагрузки. */
(() => {
  const KEY = 'gimi-theme-v78', root = document.documentElement, host = document.querySelector('.app > header > .row');
  if (!host) return;
  /* ГИММИ 158 (AUDIT-091): пока человек сам не выбрал экран, он следует настройке системы. */
  const system = window.matchMedia?.('(prefers-color-scheme: dark)');
  const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const read = () => { const choice = stored(); return choice ? choice === 'dark' : !!system?.matches; };
  const meta = document.querySelector('meta[name="theme-color"]'), light = meta?.content || '#f4f1e8';
  const button = document.createElement('button');
  button.type = 'button'; button.id = 'themeToggleV78'; button.className = 'btn ghost'; button.style.padding = '8px 10px';
  const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.400 1.400M17 17l1.400 1.400M5.600 18.400l1.400-1.400M17 7l1.400-1.400"/></svg>';
  function apply(dark) {
    if (dark) root.dataset.themeV78 = 'dark'; else delete root.dataset.themeV78;
    // 164.3.57 (п. 002): файл тёмной темы включается сразу, без ожидания настройки системы.
    const sheet = document.querySelector('link[data-dark-v164]');
    if (sheet && dark) sheet.media = 'all';
    button.setAttribute('aria-pressed', String(dark));
    button.setAttribute('aria-label', dark ? 'Светлый экран' : 'Тёмный экран');
    button.title = dark ? 'Светлый экран' : 'Тёмный экран';
    button.innerHTML = dark ? SUN : MOON;
    if (meta) meta.content = dark ? '#0f1512' : light;
  }
  button.addEventListener('click', () => { const dark = root.dataset.themeV78 !== 'dark'; apply(dark); try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch { /* без хранилища выбор живёт до перезагрузки */ } });
  const profile = document.getElementById('headerProfileV43');
  if (profile && profile.parentElement === host) profile.before(button); else host.append(button);
  apply(read());
  system?.addEventListener?.('change', () => { if (!stored()) apply(read()); });
})();
