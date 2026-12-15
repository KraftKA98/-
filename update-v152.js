/* ГИММИ 152.6 — открытая вкладка узнаёт о новой версии сайта.
   Вкладка, открытая давно (телефон держит её в памяти сутками), продолжает работать на старом коде, и исправления
   «не видны». При возвращении на вкладку (и раз в 15 минут, пока она открыта) сверяем имена собранных файлов в
   свежем index.html с теми, что загружены сейчас. Если они другие — показываем плашку «Обновить».
   Сами страницу не перезагружаем: в открытом окне может быть недописанный текст. Личные данные никуда не уходят. */
(() => {
  const NAME = /bundle-\d+-[0-9a-f]{10}\.(?:js|css)/g;
  const names = list => [...new Set(list)].sort().join(',');
  const loaded = names([...document.querySelectorAll('script[src],link[href]')].flatMap(el => (el.getAttribute('src') || el.getAttribute('href') || '').match(NAME) || []));
  if (!loaded) return; // исходники без сборки — сравнивать нечего
  let checkedAt = Date.now(), busy = false, offered = '';
  try { offered = sessionStorage.getItem('gimmi-update-v152') || ''; } catch {}

  async function check(force = false) {
    if (busy || document.visibilityState !== 'visible' || navigator.onLine === false) return;
    if (!force && Date.now() - checkedAt < 2 * 60 * 1000) return;
    busy = true; checkedAt = Date.now();
    try {
      const res = await fetch('./index.html?update-v152=' + Date.now(), { cache: 'no-store', credentials: 'same-origin' });
      if (!res.ok) return;
      const fresh = names((await res.text()).match(NAME) || []);
      if (fresh && fresh !== loaded && fresh !== offered) show(fresh);
    } catch { /* нет сети — проверим при следующем возвращении */ } finally { busy = false; }
  }

  function show(fresh) {
    if (document.getElementById('updateV152')) return;
    const bar = document.createElement('div');
    bar.id = 'updateV152'; bar.className = 'update-v152'; bar.setAttribute('role', 'status');
    bar.innerHTML = '<p><b>Вышло обновление ГИММИ.</b> Обнови страницу, чтобы увидеть изменения.</p>'
      + '<button type="button" class="update-go-v152">Обновить</button>'
      + '<button type="button" class="update-later-v152" aria-label="Позже">×</button>';
    bar.querySelector('.update-go-v152').addEventListener('click', () => location.reload());
    bar.querySelector('.update-later-v152').addEventListener('click', () => {
      offered = fresh; try { sessionStorage.setItem('gimmi-update-v152', fresh); } catch {}
      bar.remove();
    });
    document.body.append(bar);
  }

  document.addEventListener('visibilitychange', () => check());
  addEventListener('pageshow', event => { if (event.persisted) check(true); });
  addEventListener('online', () => check());
  setInterval(() => check(), 15 * 60 * 1000);
  window.updateV152 = { check: () => check(true) };
})();
