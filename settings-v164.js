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
  const pushPrefs = (quiet, weekly, trades) => call('gimmi_push_prefs', { p_tz: tz(), p_quiet: quiet ?? null, ...(weekly == null ? {} : { p_weekly: weekly }), ...(trades == null ? {} : { p_night_trades: trades }) });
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
    presence: () => toolsRpcV41('presence_settings'),
    device
  };
  /* Строки. Переключатель: on(данные) → да/нет, save(да/нет, данные), none(данные) → почему переключать нечего.
     Ссылка: value(данные) → подпись справа; attrs — как открыть прежнее окно. */
  const own = () => !!user?.email && !/@login\.xn--c1akap\.xn--p1ai$/i.test(user.email);
  /* Состояние сайта нужно только в настройках модератора; не задерживаем им гостевую загрузку. */
  async function openLaunchStatusV62() {
    if (!requireAuth()) return;
    const stamp = accountStampV29();
    enterViewV50('launch-status-v62', () => openLaunchStatusV62());
    modal({ title: 'Состояние сайта', body: '<section id="launchStatusV62">Получаем технические события…</section>' });
    const host = $('launchStatusV62');
    try {
      const s = await launchRpcV62('summary');
      if (!accountCurrentV29(stamp) || !host.isConnected) return;
      host.innerHTML =
        '<p class="small muted">Обезличенные технические события за 24 часа. Сбор выборочный: до 5 событий на открытие сайта, до 30 в минуту и 1000 в сутки на сервере. Отсутствие событий не означает отсутствие ошибок.</p>' +
        ((s.errors || [])
          .map(
            x =>
              `<article class="card"><b>${esc(x.code)} · ${gimmiCore.plural(x.hits, 'событие', 'события', 'событий')}</b><p class="small muted">${esc(x.phase)} · ${esc(x.agent)} · ${esc(x.version)}</p></article>`
          )
          .join('') || '<p>За последние сутки событий не зарегистрировано.</p>');
    } catch {
      if (host.isConnected && accountCurrentV29(stamp)) {
        host.textContent =
          launchServerReadyV62 === false
            ? 'Серверная диагностика ещё не подключена. Локальный технический отчёт доступен в проверке подключения. '
            : 'Не удалось получить диагностику. ';
        const b = document.createElement('button');
        b.className = 'btn ghost';
        b.textContent = 'Повторить';
        b.onclick = async () => {
          await launchServerAvailableV62(true);
          openLaunchStatusV62();
        };
        host.append(b);
      }
    }
  }
  /* Прежние окна настроек открываются теми же функциями своих модулей. */
  const OPEN = {
    profile: () => openEditProfile(), contact: () => openCommunicationV40(), social: () => openSocialSettings(), blocked: () => openBlockedUsers(),
    notices: () => { // окно колокольчика с раскрытым блоком настроек (блок появляется, когда окно готово)
      const until = Date.now() + 8000;
      gimmiCore.hooks.once('notices:settings', ({ row }) => { const box = row?.closest('details'); if (box && Date.now() < until) box.open = true; });
      void openNotificationsV36();
    }, 'phone-check': () => openPhoneVerification(), unsent: button => cleanUnsentFilesV30(button),
    cookies: () => window.gimmiCookies?.open(),
    check: () => openConnectionCheckV62(), status: () => openLaunchStatusV62(), exit: () => signOut('ask')
  };
  const presence = async visible => { await toolsRpcV41('presence_save', { visible }); presenceAtV41 = 0; refreshPresenceV41(); };
  const GO = name => `data-action="set-go" data-go="${name}"`;
  const GROUPS = [
    ['Что видят другие', [
      { id: 'profile', label: 'Имя, город и фото профиля', attrs: GO('profile'), value: () => profile?.display_name || '' },
      { id: 'phone-show', label: 'Показывать номер собеседникам', from: 'phone', none: p => (p?.phone ? '' : 'номер не указан'), on: p => p.hidden === false, hint: 'Увидят участники твоих переписок. Показанный номер обратно не забрать.',
        save: (on, p) => phoneRpcV39('save', { phone: p.phone, hidden: !on }).then(next => Object.assign(p, next)) },
      { id: 'phone', label: 'Контактный номер', from: 'phone', attrs: GO('contact'), value: p => p?.phone || 'не указан' },
      { id: 'presence', label: 'Показывать «В сети»', from: 'presence', on: p => p?.visible === true, save: presence, hint: 'Время последнего визита увидят все, кто вошёл в ГИММИ, кроме чёрного списка. Меняется с задержкой до минуты.' },
      { id: 'photo-guests', label: 'Фото профиля видят гости', from: 'publicity', attrs: 'data-publicity-open-v157', value: p => yes(p?.photo_guests) },
      { id: 'seo', label: 'Мои желания видны поисковикам', from: 'publicity', attrs: 'data-publicity-open-v157', value: p => yes(p?.seo) },
      { id: 'corp', label: 'Работа с юрлицами', attrs: 'data-corp-seller-v145' },
      { id: 'blocked', label: 'Чёрный список', attrs: GO('blocked') }
    ]],
    ['Уведомления и связь', [
      { id: 'calls', label: 'Принимать звонки через сайт', from: 'calls', on: p => p?.incoming !== false, save: on => gimmiCallsEntry.rpc('preferences', { incoming: on }),
        hint: 'Сайт закрыт — придёт уведомление, если оно включено и сейчас не тихие часы. Чёрный список позвонить не сможет.' },
      { id: 'calls-known', label: 'Звонки только от тех, кому я отвечал, и по предложениям', from: 'calls', on: p => p?.known !== false, save: on => gimmiCallsEntry.rpc('preferences', { known: on }) }, // новый аудит, п. 571
      { id: 'device', label: 'Уведомления на этом устройстве', from: 'device', attrs: GO('notices'), value: v => v },
      { id: 'quiet', label: 'Тихие часы с 22:00 до 08:00', from: 'push', on: p => p?.quiet !== false, save: on => pushPrefs(on) },
      { id: 'night-trades', label: 'Торги, которые кончаются ночью, — сразу', from: 'push', none: p => (p?.night_trades == null ? 'ждут утра' : ''), on: p => p.night_trades === true, save: on => pushPrefs(null, null, on),
        hint: 'В тихие часы сообщим, что твою цену перебили, если торги кончатся до 08:00.' }, // аудит 119, п. 829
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
  /* Аудит 116, п. 690: окно «Связь и приватность» — эти же строки, под названием одна строка пояснения. */
  const CONTACTS = [['Телефон', ['phone', 'phone-show', 'phone-check']], ['Звонки и присутствие', ['calls', 'calls-known', 'presence']]];
  const rows = () => GROUPS.flatMap(g => g[1]).filter(r => !r.hide?.());
  const WAIT = '<span class="g-skel g-set-wait"></span>';
  const SWITCH = 'type="checkbox" role="switch" class="g-set-switch" data-action-change="set-toggle"';

  /* Строка списка, переключатель и ошибка под строкой (.g-set-…) — общий вид в late-v164.css: по нему же собраны «Мой магазин» и «Связь и приватность». */
  gimmiCore.style('settings-v164',
    '.g-set h3{margin:var(--g-space-5,20px) 0 var(--g-space-2,8px);font-size:var(--fs-14);font-weight:600;color:var(--g-muted)}' +
    '.g-set-late{flex:0 0 38%;max-width:38%}.g-set-wait{display:block;width:48px;height:28px}' +
    '.g-set-edit{display:grid;gap:8px;padding:4px var(--g-space-4,16px) 14px}.g-set-edit[hidden]{display:none}.g-set-edit>.small{margin:0}[data-contacts-v165] .g-set-late{flex:0 1 auto;max-width:50%}' +
    '.g-set-foot{margin-top:var(--g-space-4,16px);color:var(--g-muted);font-size:var(--fs-13)}', 'screens');

  function rowMarkup(r, full) {
    /* Состояние, которое придёт позже, занимает правый столбец постоянной ширины: название слева не переносится заново. */
    const late = r.from ? ' g-set-late' : '';
    if (r.save) /* да/нет: переключатель на месте */
      return H`<label class="g-set-row" data-set="${r.id}"><span class="g-set-name">${r.label}${(full || r.id === 'presence') && r.hint ? H`<small>${r.hint}</small>` : ''}</span><span class="g-set-state${late}">${r.from
        ? H.raw(WAIT + '<input ' + SWITCH + ' hidden disabled>') : H.raw('<input ' + SWITCH + (r.on() ? ' checked>' : '>'))}</span></label>`;
    return H`<button type="button" class="g-set-row${r.danger ? ' is-danger' : ''}" data-set="${r.id}" ${H.raw(r.attrs)}><span class="g-set-name">${r.label}</span>
      <span class="g-set-state${late}">${r.from ? H.raw(WAIT) : r.value?.() || ''}</span></button>`;
  }
  function markup() {
    const login = user.last_sign_in_at ? 'Последний вход: ' + new Date(user.last_sign_in_at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + '. ' : '';
    const version = appVersionV156();
    return String(H`<section class="g-set" data-workspace-private>${GROUPS.map(([title, list]) => {
      const shown = list.filter(r => !r.hide?.());
      return shown.length ? H`<section class="g-set-group" aria-label="${title}"><h3>${title}</h3><div class="g-set-list">${shown.map(r => rowMarkup(r))}</div></section>` : '';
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
  function load(all = rows()) {
    const mine = ++token, actor = user.id;
    data = {};
    for (const name of new Set(all.map(r => r.from).filter(Boolean))) {
      const list = all.filter(r => r.from === name);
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
  /* «Связь и приватность»: номер меняется здесь же, под своей строкой. Видимость номера при этом остаётся прежней. */
  function contacts(host) {
    const list = CONTACTS.map(([title, ids]) => [title, ids.map(id => rows().find(r => r.id === id))]);
    host.innerHTML = String(H`${list.map(([title, items]) => H`<section class="g-set-group" aria-label="${title}"><h3>${title}</h3><div class="g-set-list">${items.map(r => rowMarkup(r, true))}</div></section>`)}
      <p class="g-set-foot" data-crm-note-v157>Продавец может сохранить твоё имя и номер в своей учётной системе (CRM). <a class="mini-link" href="./terms.html" target="_blank" rel="noopener">Подробнее — Соглашение, п. 9.8.1</a></p>${gimmiCore.pdNote()}`);
    const row = host.querySelector('[data-set="phone"]');
    row.dataset.action = 'set-phone';
    row.setAttribute('aria-expanded', 'false');
    row.insertAdjacentHTML('afterend', String(H`<form class="g-set-edit" data-action-submit="set-phone-save" hidden><label class="fieldlabel" for="setPhoneV165">Телефон для обычных звонков</label>
      <input class="field" id="setPhoneV165" type="tel" name="phone" maxlength="40" autocomplete="tel" placeholder="+79991234567"><p class="small muted">Номер для входа не меняется. Пустое поле уберёт номер.</p>
      <p class="g-set-error" role="alert" hidden></p><button class="btn block" type="submit">Сохранить номер</button></form>`));
    load(list.flatMap(x => x[1]));
  }
  gimmiCore.actions.on('set-phone', row => {
    const form = row.nextElementSibling;
    if (!data.phone) return;
    form.hidden = !form.hidden;
    row.setAttribute('aria-expanded', String(!form.hidden));
    if (form.hidden) return;
    form.elements.phone.value = data.phone.phone || '';
    form.elements.phone.focus();
  });
  gimmiCore.actions.on('set-phone-save', async (form, event) => {
    event.preventDefault();
    const button = form.querySelector('[type=submit]'), alert = form.querySelector('[role=alert]'), host = form.closest('[data-contacts-v165]'), actor = user?.id;
    if (button.disabled || !data.phone) return;
    button.disabled = true; alert.hidden = true;
    try {
      await phoneRpcV39('save', { phone: form.elements.phone.value, hidden: data.phone.hidden !== false });
      if (user?.id !== actor) return;
      toast('Номер сохранён');
      if (host.isConnected) contacts(host);
    } catch (e) {
      alert.textContent = 'Не сохранилось: ' + gimmiCore.humanError(e); alert.hidden = false;
    } finally { button.disabled = false; }
  });
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-export-v144]');
    if (button) gimmiCore.lazy('export-v144.js', () => window.gimmiExport).then(m => m.download(button)).catch(e => { gimmiCore.report('export', 'settings-v164', e); toast('Не загрузилось. Проверь интернет и нажми ещё раз.'); });
  });
  window.gimmiSettings = { draw, contacts, rows: () => rows().map(r => r.id) };
})();
