/* Гимми 67 — уведомления на устройство. Подписка хранится на сервере и привязана к аккаунту. */
(() => {
  const VAPID_PUBLIC = 'BFiF8Krb3vtmPlPanpvZRKiMfxV4LklDEI_34SohbNyPR2hiZy-CegNY8ZxJJuzwh_qopVCbEm6wpQmAS9lW44o';
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const supported =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
  const keyBytes = () => {
    const pad = '='.repeat((4 - (VAPID_PUBLIC.length % 4)) % 4),
      raw = atob((VAPID_PUBLIC + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, ch => ch.charCodeAt(0));
  };
  const call = async (action, data = {}) => {
    const { data: result, error } = await db.rpc('gimi_push_v67', { p_action: action, p_data: data });
    if (error) throw error;
    return result;
  };
  const payload = sub => {
    const json = sub.toJSON();
    return {
      endpoint: json.endpoint,
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth,
      user_agent: navigator.userAgent.slice(0, 300)
    };
  };
  const ready = () =>
    Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Служебный скрипт сайта ещё не готов. Обнови страницу.')), 4000)
      )
    ]);
  /* ГИММИ 164 (аудит, п. 265): тихие часы считаются по часовому поясу устройства. */
  const quietPrefs = async (quiet, weekly) => {
    /* пояс недоступен — сервер возьмёт московское время */ const tz =
      window.Intl?.DateTimeFormat?.().resolvedOptions?.().timeZone || null;
    const { data, error } = await db.rpc('gimmi_push_prefs', { p_tz: tz, p_quiet: quiet ?? null, ...(weekly == null ? {} : { p_weekly: weekly }) });
    if (error) throw error;
    return data;
  };
  async function current() {
    const reg = await ready();
    return reg.pushManager.getSubscription();
  }

  async function state() {
    if (!supported) return ios && !standalone ? 'ios-install' : 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    const sub = await current().catch(() => null);
    if (!sub) return 'off';
    try {
      const status = await call('status', { endpoint: sub.endpoint });
      return status.this_device ? 'on' : 'stale';
    } catch {
      return 'on';
    }
  }
  async function enable() {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted')
      throw new Error(
        permission === 'denied' ? 'Уведомления запрещены в настройках устройства' : 'Разрешение не выдано'
      );
    const reg = await ready();
    const sub =
      (await reg.pushManager.getSubscription()) ||
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes() }));
    await call('subscribe', payload(sub));
    quietPrefs().catch(e => gimmiCore.report('push-quiet', 'push-v67', e));
  }
  async function disable() {
    const sub = await current();
    if (!sub) return;
    await call('unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }

  const TEXT = {
    'ios-install': [
      'Уведомления на iPhone',
      'Сначала добавь ГИММИ на экран «Домой»: в Safari нажми «Поделиться», затем «На экран „Домой“». Открой ГИММИ с иконки и вернись сюда.'
    ],
    unsupported: [
      'Уведомления на устройство',
      'Этот браузер не поддерживает уведомления сайта. Новые события видны в колокольчике.'
    ],
    denied: [
      'Уведомления запрещены',
      'Разреши уведомления для ГИММИ в настройках устройства, затем открой это окно снова.'
    ],
    off: [
      'Уведомления на этом устройстве',
      'Сообщим о новом предложении продавца и о сообщении, даже когда ГИММИ закрыт.'
    ],
    stale: ['Уведомления на этом устройстве', 'Устройство привязано к другому аккаунту. Включи уведомления заново.'],
    on: ['Уведомления включены', 'Это устройство получает уведомления ГИММИ.']
  };
  async function renderRow() {
    const row = document.getElementById('pushRowV67');
    if (!row || !user) return;
    const kind = await state();
    if (!row.isConnected) return;
    const [title, text] = TEXT[kind];
    const buttons =
      kind === 'off' || kind === 'stale'
        ? '<button type="button" class="btn" data-main-action-v51 data-push-v67="enable">Включить уведомления</button>'
        : kind === 'on'
          ? '<button type="button" class="btn ghost" data-push-v67="test">Проверить</button><button type="button" class="mini-link" data-push-v67="disable">Отключить</button>'
          : '';
    row.innerHTML = `<strong>${title}</strong><p class="small muted">${text}</p>${buttons ? `<div class="push-actions-v67">${buttons}</div>` : ''}`;
    /* Настройки спрашиваем у сервера, только когда блок открыли: само окно «Уведомления» их не ждёт. */
    const settings = row.closest('details');
    const load = () =>
      quietPrefs()
        .then(p => {
          if (!row.isConnected || row.querySelector('.growth-check')) return;
          const check = (name, on, label) =>
            `<label class="growth-check"><input type="checkbox" ${name} ${on === false ? '' : 'checked'}> ${label}</label>`;
          row.insertAdjacentHTML(
            'beforeend',
            (kind === 'on'
              ? check(
                  'data-push-quiet-v164',
                  p?.quiet,
                  'Тихие часы: с 22:00 до 08:00 присылаем только сообщения по активной сделке, остальное — утром одним уведомлением'
                )
              : '') +
              /* п. 264: сводка — только тем, кто выбрал разделы продавца. */
              (p?.sections
                ? check(
                    'data-push-weekly-v164',
                    p.weekly,
                    'Сводка раз в неделю: сколько новых желаний в моих разделах, если я не захожу 7 дней'
                  )
                : '')
          );
        })
        .catch(e => gimmiCore.report('push-quiet', 'push-v67', e));
    if (!settings || settings.open) load();
    else settings.addEventListener('toggle', load, { once: true });
  }
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-push-v67]');
    if (!button) return;
    const action = button.dataset.pushV67;
    button.disabled = true;
    try {
      if (action === 'enable') {
        await enable();
        toast('Уведомления включены');
      }
      if (action === 'disable') {
        await disable();
        toast('Уведомления отключены');
      }
      if (action === 'test') {
        await call('test');
        toast('Отправили проверочное уведомление');
      }
    } catch (error) {
      const message = String(error?.message || error);
      toast(
        /Too many/.test(message)
          ? 'Подожди 20 секунд и повтори'
          : /No devices/.test(message)
            ? 'Сначала включи уведомления'
            : 'Не получилось: ' + message
      );
    } finally {
      button.disabled = false;
      renderRow();
    }
  });

  document.addEventListener('change', event => {
    const box = event.target?.matches?.('[data-push-quiet-v164],[data-push-weekly-v164]') ? event.target : null;
    if (!box) return;
    const weekly = box.hasAttribute('data-push-weekly-v164');
    (weekly ? quietPrefs(null, box.checked) : quietPrefs(box.checked))
      .then(() =>
        toast(
          weekly
            ? box.checked
              ? 'Сводка раз в неделю включена'
              : 'Сводка раз в неделю отключена'
            : box.checked
              ? 'Тихие часы включены'
              : 'Тихие часы выключены'
        )
      )
      .catch(e => {
        box.checked = !box.checked;
        toast('Не получилось сохранить');
        gimmiCore.report('push-quiet', 'push-v67', e);
      });
  });

  /* После публикации желания один раз предлагаем включить уведомления: в этот момент понятно, зачем они. */
  const ASK_KEY = 'gimi-push-asked-v72';
  window.gimiPushOfferV67 = async () => {
    if (typeof user === 'undefined' || !user || document.getElementById('pushOfferV72')) return;
    try {
      if (Date.now() - Number(localStorage.getItem(ASK_KEY) || 0) < 14 * 86400000) return;
    } catch {
      /* хранилище недоступно */
    }
    const kind = await state().catch(() => 'unsupported');
    /* CL2-BIZ-02: «Как тебе сообщить о предложениях?» — письмо на почту включено по умолчанию, уведомление — по выбору. */
    if (kind !== 'off' && kind !== 'ios-install') return;
    const bar = document.createElement('aside');
    bar.id = 'pushOfferV72';
    bar.className = 'push-offer-v72';
    bar.setAttribute('role', 'status');
    const mail = '<button type="button" class="btn ghost" data-push-offer-v72="mail">Письма</button>';
    bar.innerHTML =
      kind === 'off'
        ? '<div><strong>Как сообщить о предложениях?</strong><span>Письмо на почту придёт само. Ещё можем присылать уведомление на это устройство.</span></div><button type="button" class="btn" data-push-offer-v72="yes">Уведомлять</button>' +
          mail +
          '<button type="button" class="push-offer-close-v72" data-push-offer-v72="no" aria-label="Не сейчас">×</button>'
        : '<div><strong>Как сообщить о предложениях?</strong><span>Письмо на почту придёт само. Для уведомлений на iPhone нажми «Поделиться» → «На экран Домой» и открой ГИММИ с экрана «Домой».</span></div>' +
          mail +
          '<button type="button" class="push-offer-close-v72" data-push-offer-v72="no" aria-label="Понятно">×</button>';
    document.body.append(bar);
    setTimeout(() => bar.remove(), 20000);
  };
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-push-offer-v72]');
    if (!button) return;
    try {
      localStorage.setItem(ASK_KEY, String(Date.now()));
    } catch {
      /* хранилище недоступно */
    }
    const bar = document.getElementById('pushOfferV72');
    if (button.dataset.pushOfferV72 === 'mail' && typeof openNotificationsV36 === 'function') {
      bar?.remove();
      return void openNotificationsV36();
    }
    if (button.dataset.pushOfferV72 === 'yes') {
      button.disabled = true;
      try {
        await enable();
        toast('Уведомления включены');
      } catch (error) {
        toast('Не получилось: ' + String(error?.message || error));
      }
    }
    bar?.remove();
  });

  /* Строка управления появляется вверху окна «Уведомления». */
  const modalBase = modal;
  modal = function (html) {
    const result = modalBase.apply(this, arguments);
    if (user && /Уведомления/.test(String(html?.title || ''))) {
      const head = document.querySelector('#modal .modalhead'),
        box = document.getElementById('modal');
      if (head && box && !document.getElementById('pushRowV67')) {
        /* ГИММИ 158 (AUDIT-084): сначала события, настройки — внизу, в свёрнутом блоке. */
        box.insertAdjacentHTML(
          'beforeend',
          '<details class="notice-settings-v158"><summary>Настройки уведомлений</summary><section id="pushRowV67" class="push-row-v67" aria-live="polite"><p class="small muted">Проверяем уведомления на устройстве…</p></section></details>'
        );
        renderRow();
        /* CL2-BIZ-02: под строкой уведомлений на устройстве — настройки писем на почту. */
        document
          .getElementById('pushRowV67')
          ?.insertAdjacentHTML(
            'afterend',
            '<section id="mailPrefsV157" class="push-row-v67" aria-live="polite"></section>'
          );
        window.gimmiMailV157?.mount(document.getElementById('mailPrefsV157'));
        gimmiCore.hooks.run('notices:settings', { row: document.getElementById('pushRowV67') });
      }
    }
    return result;
  };

  /* Если разрешение уже есть, тихо обновляем привязку устройства после входа. */
  let synced = false;
  setInterval(async () => {
    if (synced || typeof user === 'undefined' || !user || !supported || Notification.permission !== 'granted') return;
    synced = true;
    try {
      const sub = await current();
      if (sub) await call('subscribe', payload(sub));
    } catch {
      synced = false;
    }
  }, 5000);
})();
