/* Гимми 78 — кнопка «Тёмный экран» в шапке. Выбор хранится на устройстве; если хранилище недоступно, действует до перезагрузки. */
(() => {
  const KEY = 'gimi-theme-v78', root = document.documentElement, host = document.querySelector('.app > header > .row');
  if (!host) return;
  /* ГИММИ 158 (AUDIT-091): пока человек сам не выбрал экран, он следует настройке системы. */
  const system = window.matchMedia?.('(prefers-color-scheme: dark)');
  const stored = (key=KEY) => { try { return localStorage.getItem(key); } catch { return null; } };
  const read = () => { const choice = stored(); return choice ? choice === 'dark' : !!system?.matches; };
  const meta = document.querySelector('meta[name="theme-color"]'), light = meta?.content || '#f4f1e8';
  const button = document.createElement('button');
  button.type = 'button'; button.id = 'themeToggleV78'; button.className = 'btn ghost';
  function apply(dark) {
    if (dark) root.dataset.themeV78 = 'dark'; else delete root.dataset.themeV78;
    // 164.3.57 (п. 002): файл тёмной темы включается сразу, без ожидания настройки системы.
    const sheet = document.querySelector('link[data-dark-v164]');
    if (sheet && dark) sheet.media = 'all';
    button.setAttribute('aria-pressed', String(dark));
    button.setAttribute('aria-label', dark ? 'Светлый экран' : 'Тёмный экран');
    button.title = dark ? 'Светлый экран' : 'Тёмный экран';
    button.innerHTML = document.getElementById(dark?'visionSun':'visionMoon').innerHTML;
    if (meta) meta.content = dark ? '#0f1512' : light;
  }
  button.addEventListener('click', () => { const dark = root.dataset.themeV78 !== 'dark'; apply(dark); try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch { /* без хранилища выбор живёт до перезагрузки */ } });
  const icon=document.getElementById('visionToggle');
  if(icon){
    icon.before(button);
    const load=()=>gimmiCore.lazy('vision-v164.js');
    const failed=()=>toast('Не удалось загрузить настройки');
    icon.addEventListener('click',()=>load().then(()=>document.getElementById('visionPanel').showModal()).catch(failed));
    if(stored('gimmi.vision.v1')?.startsWith('1'))load().catch(failed);
  }else host.append(button);
  apply(read());
  system?.addEventListener?.('change', () => { if (!stored()) apply(read()); });
})();
