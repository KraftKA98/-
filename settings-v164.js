/* ГИММИ 164 (новый аудит, п. 421): настройки — один список, где сразу видно, что включено.
   Файл по требованию: openProfileSettingsV36 (clarity-v36.js) открывает окно с заглушкой и загружает его.
   • Пять групп: «Что видят другие», «Уведомления и связь», «Вход и защита», «Вид», «Данные». В строке слева название, справа состояние.
   • Да/нет переключается на месте и сохраняется сразу; не сохранилось — переключатель возвращается, под строкой причина.
   • Вопросы без «не»: «Показывать номер собеседникам» вместо «Скрыть номер».
   • Ни одна прежняя настройка не удалена: строки ведут в те же окна и несут те же отметки (data-mfa-open-v144, data-export-v144,
     data-publicity-open-v157, data-corp-seller-v145, sec-open), поэтому их обработчики в своих модулях не менялись.
   • Согласия на распространение данных (фото гостям, поисковики) одним касанием не включаются: строка показывает состояние
     и открывает прежнее окно с текстом согласия.
   • Состояния загружаются после показа списка: место под них занято заглушкой, строки не «прыгают». */
(() => {
  'use strict';
  if (window.gimmiSettings) return;
  const H = gimmiCore.html;
  const yes = (on, a = 'да', b = 'нет') => (on ? a : b);
  const tz = () => window.Intl?.DateTimeFormat?.().resolvedOptions?.().timeZone || null;
  const call = async (name, args) => { const { data, error } = await db.rpc(name, args); if (error) throw error; return data; };
  const pushPrefs = (quiet, weekly) => call('gimmi_push_prefs', { p_tz: tz(), p_quiet: quiet ?? null, ...(weekly == null ? {} : { p_weekly: weekly }) });
  /* уведомления на этом устройстве: то же, что показывает окно «Уведомления» (push-v67.js) */
  async function device() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'не поддерживаются';
    if (Notification.permission === 'denied') return 'запрещены в браузере';
    const reg = await Promise.race([navigator.serviceWorker.getRegistration(), new Promise(r => setTimeout(r, 2500))]);
    return (await reg?.pushManager?.getSubscription()) ? 'включены' : 'выключены';
  }

  /* Источники состояний: каждый спрашивается один раз на открытие окна. */
  const SOURCES = {
    phone: () => phoneRpcV39('settings'),
    calls: () => gimmiCallsEntry.rpc('preferences'),
    publicity: () => call('gimmi_publicity_v157'),
    mfa: () => call('gimi_mfa_status_v144'),
    push: () => pushPrefs(),
    mail: () => window.gimmiMailV157.rpc('get'),
    device
  };
  /* Строки. Переключатель: on(данные) → да/нет, save(да/нет, данные), none(данные) → почему переключать нечего.
     Ссылка: value(данные) → подпись справа; attrs — как открыть прежнее окно. */
  const own = () => !!user?.email && !/@login\.xn--c1akap\.xn--p1ai$/i.test(user.email);
  /* Прежние окна настроек открываются теми же функциями своих модулей. */
  const OPEN = {
    profile: () => openEditProfile(), contact: () => openCommunicationV40(), social: () => openSocialSettings(), blocked: () => openBlockedUsers(),
    notices: () => { // окно колокольчика с раскрытым блоком настроек (блок появляется, когда окно готово)
      const until = Date.now() + 8000;
      gimmiCore.hooks.once('notices:settings', ({ row }) => { const box = row?.closest('details'); if (box && Date.now() < until) box.open = true; });
      void openNotificationsV36();
    }, 'phone-check': () => openPhoneVerification(), unsent: button => cleanUnsentFilesV30(button),
    cookies: () => { closeModal(); window.gimmiCookies?.open(); },
    check: () => openConnectionCheckV62(), status: () => openLaunchStatusV62(), exit: () => signOut('ask')
  };
  const GO = name => `data-action="set-go" data-go="${name}"`;
  const GROUPS = [
    ['Что видят другие', [
      { id: 'profile', label: 'Имя, город и фото профиля', attrs: GO('profile'), value: () => profile?.display_name || '' },
      { id: 'phone-show', label: 'Показывать номер собеседникам', from: 'phone', none: p => (p?.phone ? '' : 'номер не указан'), on: p => p.hidden === false,
        save: (on, p) => phoneRpcV39('save', { phone: p.phone, hidden: !on }).then(next => Object.assign(p, next)) },
      { id: 'phone', label: 'Контактный номер', from: 'phone', attrs: GO('contact'), value: p => p?.phone || 'не указан' },
      { id: 'photo-guests', label: 'Фото профиля видят гости', from: 'publicity', attrs: 'data-publicity-open-v157', value: p => yes(p?.photo_guests) },
      { id: 'seo', label: 'Мои желания видны поисковикам', from: 'publicity', attrs: 'data-publicity-open-v157', value: p => yes(p?.seo) },
      { id: 'social', label: 'Социальный профиль и интересы', attrs: GO('social') },
      { id: 'corp', label: 'Работа с юрлицами', attrs: 'data-corp-seller-v145' },
      { id: 'blocked', label: 'Чёрный список', attrs: GO('blocked') }
    ]],
    ['Уведомления и связь', [
      { id: 'calls', label: 'Принимать звонки через сайт', from: 'calls', on: p => p?.incoming !== false, save: on => gimmiCallsEntry.rpc('preferences', { incoming: on }) },
      { id: 'calls-known', label: 'Звонки только от тех, кому я отвечал, и по предложениям', from: 'calls', on: p => p?.known !== false, save: on => gimmiCallsEntry.rpc('preferences', { known: on }) }, // новый аудит, п. 571
      { id: 'device', label: 'Уведомления на этом устройстве', from: 'device', attrs: GO('notices'), value: v => v },
      { id: 'quiet', label: 'Тихие часы с 22:00 до 08:00', from: 'push', on: p => p?.quiet !== false, save: on => pushPrefs(on) },
      { id: 'weekly', label: 'Сводка продавцу раз в неделю', from: 'push', none: p => (p?.sections ? '' : 'для продавцов'), on: p => p.weekly !== false, save: on => pushPrefs(null, on) },
      { id: 'mail', label: 'Письма на почту', from: 'mail', attrs: GO('notices'),
        value: p => (!p?.has_email ? 'почта не указана' : ['offers', 'chosen', 'questions'].some(k => p[k] !== false) || (p.wishes && p.wishes !== 'off') ? 'включены' : 'выключены') },
      { id: 'phone-check', label: 'Подтверждение телефона', attrs: GO('phone-check') }
    ]],
    ['Вход и защита', [
      { id: 'mfa', label: 'Двухфакторная защита', from: 'mfa', attrs: 'data-mfa-open-v144', value: p => yes(p?.enabled, 'включена', 'выключена') },
      { id: 'password', label: 'Сменить пароль', attrs: 'data-action="sec-open" data-name="password"', hide: () => !own() },
      { id: 'email', label: 'Сменить почту', attrs: 'data-action="sec-open" data-name="email"', hide: () => !own(), value: () => (user.new_email ? 'ждём подтверждения' : user.email) },
      { id: 'exit', label: 'Выйти', attrs: GO('exit'), value: () => (own() ? '' : user.email || '') }
    ]],
    ['Вид', [
      { id: 'dark', label: 'Тёмный экран', on: () => document.documentElement.dataset.themeV78 === 'dark', save: async () => { const button = $('themeToggleV78'); if (!button) throw new Error('Переключатель темы недоступен'); button.click(); } },
      { id: 'motion', label: 'Анимации', on: () => document.documentElement.dataset.motionV64 !== 'off', save: async () => { toggleMotionV64(); } },
      { id: 'capsule', label: 'Название вещи в строке сделки над меню', hide: () => !window.gimmiCapsule, on: () => gimmiCapsule.plain(), save: async on => { gimmiCapsule.plain(on); } } // п. 433
    ]],
    ['Данные', [
      { id: 'export', label: 'Скачать мои данные', attrs: 'data-export-v144' },
      { id: 'publicity', label: 'Что видно без входа', attrs: 'data-publicity-open-v157' },
      { id: 'cookie-choice', label: 'Настройки cookie', attrs: GO('cookies'), value: () => window.gimmiCookies?.analytics() ? 'аналитика разрешена' : 'только необходимые' },
      { id: 'unsent', label: 'Очистить неотправленные вложения', attrs: GO('unsent') },
      { id: 'check', label: 'Проверка подключения', attrs: GO('check') },
      { id: 'status', label: 'Состояние сайта', attrs: GO('status'), hide: () => !(isAdmin || isOwner) },
      { id: 'delete', label: 'Удалить аккаунт', attrs: 'data-on-click="openAccountDeletionV31()"', danger: true }
    ]]
  ];
  const rows = () => GROUPS.flatMap(g => g[1]).filter(r => !r.hide?.());
  const WAIT = '<span class="g-skel g-set-wait"></span>';
  const SWITCH = 'type="checkbox" role="switch" class="g-set-switch" data-action-change="set-toggle"';

  gimmiCore.style('settings-v164',
    '.g-set h3{margin:var(--g-space-5,20px) 0 var(--g-space-2,8px);font-size:var(--fs-14);font-weight:600;color:var(--g-muted)}' +
    '.g-set-list{border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface);overflow:hidden}' +
    '.g-set-row{display:flex;align-items:center;justify-content:space-between;gap:var(--g-space-3,12px);box-sizing:border-box;width:100%;min-height:52px;' +
    'padding:10px var(--g-space-4,16px);border:0;border-top:1px solid var(--g-line);background:none;color:var(--g-ink);font-size:var(--fs-16);text-align:left;cursor:pointer}' +
    '.g-set-list>:first-child{border-top:0}.g-set-row.is-danger .g-set-name{color:var(--g-danger)}' +
    '.g-set-name{flex:1 1 0;min-width:0}.g-set-state{flex:0 1 auto;display:flex;justify-content:flex-end;align-items:center;min-height:28px;max-width:55%;' +
    'color:var(--g-muted);font-size:var(--fs-14);text-align:right;overflow-wrap:anywhere}.g-set-late{flex:0 0 38%;max-width:38%}' +
    'button.g-set-row::after{content:"›";flex:none;color:var(--g-muted-2)}.g-set-wait{display:block;width:48px;height:28px}' +
    '.g-set-switch{appearance:none;flex:none;box-sizing:border-box;width:48px;height:28px;min-width:0;min-height:0;margin:0;padding:0;border:0;border-radius:var(--g-radius-pill,999px);background:var(--g-line);position:relative;cursor:pointer;transition:background-color .15s}' +
    '.g-set-switch::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:var(--g-surface);box-shadow:var(--g-shadow-1);transition:transform .15s}' +
    '.g-set-switch:checked{background:var(--g-pine)}.g-set-switch:checked::after{transform:translateX(20px)}.g-set-switch:disabled{opacity:.6}' +
    '.g-set-switch:focus-visible,.g-set-row:focus-visible{outline:3px solid var(--g-sage);outline-offset:2px}' +
    '.g-set-error{margin:0;padding:8px var(--g-space-4,16px);border-top:1px solid var(--g-line);color:var(--g-danger);font-size:var(--fs-14)}' +
    '.g-set-foot{margin-top:var(--g-space-4,16px);color:var(--g-muted);font-size:var(--fs-13)}@media(hover:hover){.g-set-row:not(label):hover{background:var(--g-soft)}}', 'screens');

  function rowMarkup(r) {
    /* Состояние, которое придёт позже, занимает правый столбец постоянной ширины: название слева не переносится заново. */
    const late = r.from ? ' g-set-late' : '';
    if (r.save) /* да/нет: переключатель на месте */
      return H`<label class="g-set-row" data-set="${r.id}"><span class="g-set-name">${r.label}</span><span class="g-set-state${late}">${r.from
        ? H.raw(WAIT + '<input ' + SWITCH + ' hidden disabled>') : H.raw('<input ' + SWITCH + (r.on() ? ' checked>' : '>'))}</span></label>`;
    return H`<button type="button" class="g-set-row${r.danger ? ' is-danger' : ''}" data-set="${r.id}" ${H.raw(r.attrs)}><span class="g-set-name">${r.label}</span>
      <span class="g-set-state${late}">${r.from ? H.raw(WAIT) : r.value?.() || ''}</span></button>`;
  }
  function markup() {
    const login = user.last_sign_in_at ? 'Последний вход: ' + new Date(user.last_sign_in_at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + '. ' : '';
    const version = appVersionV156();
    return String(H`<section class="g-set" data-workspace-private>${GROUPS.map(([title, list]) => {
      const shown = list.filter(r => !r.hide?.());
      return shown.length ? H`<section class="g-set-group" aria-label="${title}"><h3>${title}</h3><div class="g-set-list">${shown.map(rowMarkup)}</div></section>` : '';
    })}<p class="g-set-foot" data-last-login-v164>${login}«Выйти» спросит, где закрыть вход: только здесь или на всех устройствах. Если не заходить 30 дней, сайт попросит войти заново.</p>
      <p class="g-set-foot version-v56" data-about-v156>${version ? 'ГИММИ · версия ' + version : 'ГИММИ'}</p></section>`);
  }

  let data = {}, token = 0;
  const node = id => document.querySelector(`#modal .g-set [data-set="${id}"]`);
  function fill(r, value, failed) {
    const row = node(r.id);
    if (!row) return;
    const state = row.querySelector('.g-set-state'), box = row.querySelector('.g-set-switch');
    const none = failed ? 'не загрузилось' : r.none?.(value); // переключать нечего: строка остаётся на месте и говорит почему
    if (none) { state.textContent = none; return; }
    if (box) { state.querySelector('.g-set-wait')?.remove(); box.checked = !!r.on(value); box.hidden = false; box.disabled = false; }
    else state.textContent = r.value?.(value) || '';
  }
  function load() {
    const mine = ++token, actor = user.id;
    data = {};
    for (const name of new Set(rows().map(r => r.from).filter(Boolean))) {
      const list = rows().filter(r => r.from === name);
      Promise.resolve().then(SOURCES[name]).then(value => {
        if (mine !== token || user?.id !== actor) return;
        data[name] = value;
        list.forEach(r => fill(r, value));
      }, e => { gimmiCore.report('settings-' + name, 'settings-v164', e); if (mine === token) list.forEach(r => fill(r, null, true)); });
    }
  }
  gimmiCore.actions.on('set-go', button => OPEN[button.dataset.go]?.(button));
  /* Переключатель: сохраняем сразу; не сохранилось — возвращаем и объясняем почему. */
  gimmiCore.actions.on('set-toggle', async box => {
    const row = box.closest('[data-set]'), r = rows().find(x => x.id === row?.dataset.set), on = box.checked;
    if (!r?.save) return;
    if (row.nextElementSibling?.matches('.g-set-error')) row.nextElementSibling.remove();
    box.disabled = true;
    try {
      await r.save(on, data[r.from]);
    } catch (e) {
      box.checked = !on;
      const why = navigator.onLine === false || !e?.code && /fetch|network|load failed/i.test(String(e?.message || e)) ? 'нет связи. Проверь интернет и переключи ещё раз' : String(gimmiCore.humanError(e) || 'попробуй ещё раз').replace(/[.!\s]+$/, '');
      row.insertAdjacentHTML('afterend', String(H`<p class="g-set-error" role="alert">Не сохранилось: ${why}.</p>`));
      gimmiCore.report('settings-save-' + r.id, 'settings-v164', e);
    } finally {
      box.disabled = false;
    }
  });

  /* Рисует список в уже открытом окне «Настройки» (его открыл openProfileSettingsV36). */
  function draw() {
    modal({ title: 'Настройки', body: markup() });
    load();
  }
  window.gimmiSettings = { draw, rows: () => rows().map(r => r.id) };
})();
