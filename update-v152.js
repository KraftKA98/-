/* Манифест сборки. При недоступности сети продолжаем работу в текущей вкладке. */
(() => {
  const NAME = /bundle-\d+-[0-9a-f]{10}\.(?:js|css)/g;
  const names = list => [...new Set(list)].sort().join(',');
  const loaded = names([...document.querySelectorAll('script[src],link[href]')].flatMap(el => (el.getAttribute('src') || el.getAttribute('href') || '').match(NAME) || []));
  if (!loaded) return; // исходники без сборки — сравнивать нечего
  let checkedAt = Date.now(), busy = false, offered = '';
  try { offered = sessionStorage.getItem('gimmi-update-v152') || ''; } catch { /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */ }

  function older(next, cur) {
    if (!next || !cur) return false;
    const a = String(next).split('.').map(n => parseInt(n, 10) || 0), b = String(cur).split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(a.length, b.length); i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0); }
    return false;
  }

  async function check(force = false) {
    if (busy || document.visibilityState !== 'visible' || navigator.onLine === false) return;
    if (!force && Date.now() - checkedAt < 2 * 60 * 1000) return;
    busy = true; checkedAt = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
      const res = await fetch('./version.json?update-v152=' + Date.now(), { signal: controller.signal, cache: 'no-store', credentials: 'same-origin' });
      if (!res.ok) return;
      const {assets,build,version,rollback} = await res.json();
      if(!/^[0-9a-f]{16}$/.test(build))return;
      // ГИММИ 157 (CL2-FIX-01): меньший номер версии не принимаем. Аудит 119, п. 861: кроме намеренного отката — его отмечает
      // публикация (deploy-pages-v151.yml), и открытые вкладки уходят с неудачной версии так же, как на новую.
      if(rollback!==true&&older(version,document.querySelector('meta[name=gimmi-version]')?.content))return;
      if (!Array.isArray(assets) || !assets.length || !assets.every(a=>typeof a==='string' && a.match(NAME)?.[0]===a)) return;
      const fresh=build+':'+names(assets);
      const local=document.querySelector('meta[name=gimmi-build]')?.content+':'+loaded;
      if(fresh!==local&&fresh!==offered)show(fresh);
      } finally {clearTimeout(timer)}
    } catch { /* нет сети — проверим при следующем возвращении */ } finally { busy = false; }
  }

  /* Не перезагружаем видимую страницу без подтверждения: ответ манифеста может прийти
     непосредственно перед первым нажатием, ещё до события pointerdown. Текст не копируем
     в новое хранилище (в том числе пароли и сообщения), оставляем поля на месте. */
  let interaction = 0;
  const edited = new Set();
  for (const type of ['pointerdown', 'keydown', 'input', 'change', 'touchstart']) {
    addEventListener(type, event => {
      interaction++;
      if ((type === 'input' || type === 'change') &&
          event.target instanceof Element &&
          event.target.matches('textarea,input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),[contenteditable=true]')) {
        edited.add(event.target);
      }
    }, { capture: true, passive: true });
  }
  function unfinished() {
    if (document.querySelector('#overlay.show') || document.getElementById('wishInputV64')?.value) return true;
    for (const el of edited) {
      if (!el.isConnected) { edited.delete(el); continue; }
      if (el.getClientRects().length && (('value' in el ? el.value : el.textContent) || (el.type === 'file' && el.files?.length))) return true;
    }
    return false;
  }
  function remind() {
    toast('Заверши ввод или закрой окно, затем обнови страницу.');
  }

  function show(fresh) {
    if (document.getElementById('updateV152')) return;
    const bar = document.createElement('div');
    bar.id = 'updateV152'; bar.className = 'update-v152'; bar.setAttribute('role', 'status');
    bar.innerHTML = '<p><b>Вышло обновление ГИММИ.</b> Обнови страницу, чтобы увидеть изменения.</p>'
      + '<button type="button" class="update-go-v152">Обновить</button>'
      + '<button type="button" class="update-later-v152" aria-label="Позже">×</button>';
    bar.querySelector('.update-go-v152').addEventListener('click', async event => {
      const button=event.currentTarget;
      if (unfinished()) { remind(); return; }
      const started = interaction, address = location.href;
      button.disabled=true;
      try {
        if (!await gimmiDrafts.flush()) return;
        if (typeof socialFlushDraft==='function') await Promise.race([socialFlushDraft(),new Promise(r=>setTimeout(r,2000))]);
        try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) await Promise.race([reg.update(), new Promise(r=>setTimeout(r,4000))]); } catch { /* без служебного скрипта — проверим возможность обновления и дальше */ }
        // После ожидания сохранения и служебного скрипта пользователь уже мог начать другое действие.
        if (unfinished() || interaction !== started || location.href !== address || document.visibilityState !== 'visible') { remind(); return; }
        location.reload();
      } finally {button.disabled=false}
    });
    bar.querySelector('.update-later-v152').addEventListener('click', () => {
      offered = fresh; try { sessionStorage.setItem('gimmi-update-v152', fresh); } catch { /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */ }
      bar.remove();
    });
    document.body.append(bar);
  }

  document.addEventListener('visibilitychange', () => check());
  addEventListener('pageshow', event => { if (event.persisted) check(true); });
  addEventListener('online', () => check());
  setInterval(() => check(), 15 * 60 * 1000);
  // ГИММИ 156: служебный скрипт открыл страницу из кэша и в фоне получил новую сборку — проверяем сразу.
  try { navigator.serviceWorker?.addEventListener('message', event => { if (event.data?.type === 'gimmi-update-v156') check(true); }); } catch { /* без служебного скрипта — по расписанию */ }
  window.updateV152 = { check: () => check(true) };
  // ГИММИ 156.2: первая проверка — сразу после открытия, а не через несколько минут.
  setTimeout(() => check(true), 2500);
})();
