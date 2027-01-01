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

  /* Отпечаток версии на сайте, если она другая; пусто — та же версия, меньшая без отметки отката или ответ непонятен. */
  async function other(wait) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), wait);
      try {
      const res = await fetch('./version.json?update-v152=' + Date.now(), { signal: controller.signal, cache: 'no-store', credentials: 'same-origin' });
      if (!res.ok) return '';
      const {assets,build,version,rollback} = await res.json();
      if(!/^[0-9a-f]{16}$/.test(build))return '';
      // ГИММИ 157 (CL2-FIX-01): меньший номер версии не принимаем. Аудит 119, п. 861: кроме намеренного отката — его отмечает
      // публикация (deploy-pages-v151.yml), и открытые вкладки уходят с неудачной версии так же, как на новую.
      if(rollback!==true&&older(version,document.querySelector('meta[name=gimmi-version]')?.content))return '';
      if (!Array.isArray(assets) || !assets.length || !assets.every(a=>typeof a==='string' && a.match(NAME)?.[0]===a)) return '';
      const fresh=build+':'+names(assets);
      const local=document.querySelector('meta[name=gimmi-build]')?.content+':'+loaded;
      return fresh===local?'':fresh;
      } finally {clearTimeout(timer)}
  }
  async function check(force = false) {
    if (busy || document.visibilityState !== 'visible' || navigator.onLine === false) return;
    if (!force && Date.now() - checkedAt < 2 * 60 * 1000) return;
    busy = true; checkedAt = Date.now();
    try {
      const fresh = await other(8000);
      if(fresh&&fresh!==offered)show(fresh);
    } catch { /* нет сети — проверим при следующем возвращении */ } finally { busy = false; }
  }

  /* Не перезагружаем видимую страницу без подтверждения: ответ манифеста может прийти
     непосредственно перед первым нажатием, ещё до события pointerdown. Текст не копируем
     в новое хранилище (в том числе пароли и сообщения), оставляем поля на месте. */
  let interaction = 0;
  const edited = new WeakSet();
  const fields = 'textarea,input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),[contenteditable=true]';
  for (const type of ['pointerdown', 'keydown', 'input', 'change', 'touchstart']) {
    addEventListener(type, event => {
      interaction++;
      if ((type === 'input' || type === 'change') &&
          event.target instanceof Element &&
          event.target.matches(fields) && event.target.id !== 'search') {
        edited.add(event.target);
      }
    }, { capture: true, passive: true });
  }
  function unfinished() {
    if (document.querySelector('#overlay.show')) return { text: 'Закрой окно, затем обнови страницу.' };
    const home = document.getElementById('wishInputV64');
    if (home?.value) return { text: 'Сначала допиши или сотри текст на Главной.', home };
    for (const el of document.querySelectorAll(fields)) {
      if (edited.has(el) && el.getClientRects().length && (('value' in el ? el.value : el.textContent) || (el.type === 'file' && el.files?.length)))
        return { text: 'Сначала заверши ввод или сотри введённый текст.' };
    }
    return null;
  }
  function remind(bar, reason = unfinished()) {
    bar.querySelector('.update-reason-v152').textContent = reason?.text || 'Ты начал другое действие. Повтори обновление, когда закончишь.';
    const link=bar.querySelector('.update-show-v152');
    if (!(reason?.home && !reason.home.getClientRects().length)) link?.remove();
    else if (!link) {
      const button=document.createElement('button');
      button.type='button';button.className='update-show-v152';button.textContent='Показать';
      button.addEventListener('click',()=>{navigate('home');document.getElementById('wishInputV64')?.focus();remind(bar);});
      bar.querySelector('p').append(button);
    }
  }

  function show(fresh) {
    gimmiCore.style('update-reason-v152', `.update-reason-v152:not(:empty){display:block;margin-top:6px;font-weight:650}.update-v152 .update-show-v152:not([hidden]){display:block;color:inherit;background:transparent;text-decoration:underline;font-size:14px;padding:0;min-width:44px;min-height:44px}.update-v152 button:focus-visible{outline:2px solid var(--g-surface);outline-offset:2px}`, 'screens');
    if (document.getElementById('updateV152')) return;
    const bar = document.createElement('div');
    bar.id = 'updateV152'; bar.className = 'update-v152'; bar.setAttribute('role', 'status');
    bar.innerHTML = '<p><b>Вышло обновление ГИММИ.</b> <span class="update-reason-v152">Обнови страницу, чтобы увидеть изменения.</span></p>'
      + '<button type="button" class="update-go-v152">Обновить</button>'
      + '<button type="button" class="update-later-v152" aria-label="Позже">×</button>';
    bar.querySelector('.update-go-v152').addEventListener('click', async event => {
      const button=event.currentTarget;
      if (unfinished()) { remind(bar); return; }
      const started = interaction, address = location.href;
      button.disabled=true;
      try {
        if (!await gimmiDrafts.flush()) { remind(bar, { text: 'Не удалось сохранить черновик. Повтори после восстановления связи.' }); return; }
        if (typeof socialFlushDraft==='function') await Promise.race([socialFlushDraft(),new Promise(r=>setTimeout(r,2000))]);
        try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) await Promise.race([reg.update(), new Promise(r=>setTimeout(r,4000))]); } catch { /* без служебного скрипта — проверим возможность обновления и дальше */ }
        // После ожидания сохранения и служебного скрипта пользователь уже мог начать другое действие.
        if (unfinished() || interaction !== started || location.href !== address || document.visibilityState !== 'visible') { remind(bar); return; }
        if (document.getElementById('search')?.value && !saveContextV57()) { remind(bar, { text: 'Не удалось сохранить поиск. Повтори обновление позже.' }); return; }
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
  /* FIX-012: раздел не загрузился. На сайте другая версия — плашка с кнопкой, даже если раньше её закрыли: без обновления раздел не открыть. */
  async function changed() {
    const fresh = await other(4000);
    if (fresh) { show(fresh); document.querySelector('#updateV152 .update-reason-v152').textContent = 'Обнови страницу, чтобы открыть раздел.'; }
    return !!fresh;
  }
  window.updateV152 = { check: () => check(true), changed };
  // ГИММИ 156.2: первая проверка — сразу после открытия, а не через несколько минут.
  setTimeout(() => check(true), 2500);
})();
