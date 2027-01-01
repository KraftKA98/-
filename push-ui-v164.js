/* ГИММИ (новый аудит, п. 522): уведомления на устройство — окно настроек, «Включить», «Проверить», предложение
   после публикации желания. Файл по требованию: его грузит push-v67.js, когда раскрыт блок «Настройки уведомлений»,
   нажато «Включить» или опубликовано желание. */
(() => {
  'use strict';
  const P = {};
  gimmiCore.hooks.run('push:api', P);
  const { call, current, subscribe, bind, mark, keep, me, owner, repaint, ios, standalone, supported } = P;
  const report = e => gimmiCore.report('push-ui', 'push-ui-v164', e);
  const H = gimmiCore.html;
  gimmiCore.style(
    'push-ui-v164',
    `.push-topics-v164{margin-top:14px;padding-top:12px;border-top:1px solid var(--line)}
    .push-topics-v164 .growth-check{margin:6px 0}
    .push-mute-v164{display:flex;flex-wrap:wrap;gap:8px;padding:4px 2px 10px}
    .push-mute-v164 p{flex:1 0 100%;margin:0}
    .push-offer-v72.is-guide{flex-wrap:wrap;max-height:calc(100dvh - var(--dock-h) - 60px);overflow:auto}
    .push-offer-v72.is-guide>div:last-child{flex-basis:100%}`,
    'components'
  );

  /* ГИММИ 164 (аудит, п. 265): тихие часы считаются по часовому поясу устройства. */
  const prefs = async (quiet, weekly, topics, names, trades) => {
    /* пояс недоступен — сервер возьмёт московское время */
    const tz = window.Intl?.DateTimeFormat?.().resolvedOptions?.().timeZone || null;
    const { data, error } = await db.rpc('gimmi_push_prefs', { p_tz: tz, p_quiet: quiet ?? null, ...(weekly == null ? {} : { p_weekly: weekly }), ...(topics ? { p_topics: topics } : {}), ...(names == null ? {} : { p_names: names }), ...(trades == null ? {} : { p_night_trades: trades }) });
    if (error) throw error;
    return data;
  };

  async function state() {
    if (!supported) return ios && !standalone ? 'ios-install' : 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    const sub = await current().catch(() => null);
    if (!sub) return 'off';
    try {
      return (await call('status', { endpoint: sub.endpoint })).this_device ? 'on' : 'off';
    } catch {
      /* сервер не ответил — судим по отметке на устройстве */
      return owner() === me() ? 'on' : 'off';
    }
  }
  async function enable() {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted')
      throw new Error(permission === 'denied' ? 'Уведомления запрещены в настройках устройства' : 'Разрешение не выдано');
    const sub = (await current()) || (await subscribe());
    try {
      await bind(sub);
    } catch (e) {
      /* Адрес устройства числится за другим аккаунтом, а сервер не признал в нас тот же браузер:
         прежнюю подписку браузера убираем и создаём новую — у неё свой адрес (п. 522). */
      if (e?.code !== '42501') throw e;
      await sub.unsubscribe();
      await bind(await subscribe());
    }
    prefs().catch(report);
  }
  async function disable() {
    const sub = await current();
    mark('');
    keep(null).catch(report);
    if (!sub) return;
    await call('unsubscribe', { endpoint: sub.endpoint }).catch(report);
    await sub.unsubscribe();
  }
  /* п. 530: «Проверить» отвечает по факту. Сервер шлёт уведомление только на это устройство и через несколько секунд
     знает, что ответила служба доставки: приняла, или адрес устарел (тогда подписку браузера убираем — её надо включить заново). */
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const STALE = 'Уведомления устарели, включи заново';
  async function test() {
    const sub = await current();
    const lost = async () => {
      mark('');
      keep(null).catch(report);
      if (sub) await sub.unsubscribe().catch(report);
      return STALE;
    };
    if (!sub) return lost();
    const sent = await call('test', { endpoint: sub.endpoint });
    if (sent.state === 'gone') return lost();
    let result = { state: 'wait', this_device: true };
    for (const ms of sent.key ? [3000, 4000] : []) {
      await wait(ms);
      result = await call('result', { key: sent.key, endpoint: sub.endpoint });
      if (result.state !== 'wait') break;
    }
    if (result.state === 'gone' || result.this_device === false) return lost();
    return result.state === 'lost' ? 'Служба доставки сейчас не отвечает. Попробуй позже' : 'Отправили. Пришло? Если нет — включи заново';
  }

  const TEXT = {
    /* п. 439: шаги со значками — общая подсказка ios-install-v164.js, здесь только заголовок. */
    'ios-install': ['Уведомления на iPhone', 'На iPhone уведомления приходят в ГИММИ, добавленный на экран «Домой».'],
    unsupported: ['Уведомления на устройство', 'Этот браузер не поддерживает уведомления сайта. Новые события видны в колокольчике.'],
    denied: ['Уведомления запрещены', 'Разреши уведомления для ГИММИ в настройках устройства, затем открой это окно снова.'],
    off: ['Уведомления на этом устройстве', 'Сообщим о новом предложении продавца и о сообщении, даже когда ГИММИ закрыт.'],
    on: ['Уведомления включены', 'Это устройство получает уведомления ГИММИ.']
  };
  const check = (name, on, label) =>
    `<label class="growth-check"><input type="checkbox" data-action-change="push-pref" ${name} ${on === false ? '' : 'checked'}> ${label}</label>`;
  /* п. 439: как добавить ГИММИ на экран «Домой» на iPhone — общая подсказка, грузится, когда её показывают. */
  const guide = host =>
    gimmiCore
      .lazy('ios-install-v164.js', () => gimmiCore.hooks.count('ios:guide'))
      .then(() => gimmiCore.hooks.run('ios:guide', { host }))
      .catch(report);
  /* п. 485: о чём присылать на телефон. Колокольчик на сайте получает всё; деньги, спор и безопасность — всегда. */
  const TOPICS = [
    ['deals', 'Мои желания и сделки'],
    ['chat', 'Сообщения'],
    ['meet', 'Встречи и совместные покупки'],
    ['news', 'Новости разделов и сводки']
  ];
  /* Новый аудит, п. 609: название товара на экране блокировки можно закрыть (names нет в ответе — база ещё прежняя). */
  const namesView = names =>
    names == null ? '' : H`<label class="growth-check"><input type="checkbox" data-action-change="push-names" ${H.raw(names ? 'checked' : '')}> Называть товар и показывать текст вопроса на экране телефона</label>`;
  const topicsView = on =>
    on
      ? H`<div class="push-topics-v164" role="group" aria-label="О чём присылать на телефон"><strong>О чём присылать на телефон</strong>${TOPICS.map(
          ([key, label]) =>
            H`<label class="growth-check"><input type="checkbox" data-action-change="push-topic" data-topic="${key}" ${H.raw(on[key] === false ? '' : 'checked')}> ${label}</label>`
        )}<p class="small muted">Деньги, спор и безопасность присылаем всегда. В колокольчике на сайте остаётся всё.</p></div>`
      : '';
  async function renderRow() {
    const row = document.getElementById('pushRowV67');
    if (!row || !user) return;
    const kind = await state();
    if (!row.isConnected) return;
    const [title, text] = TEXT[kind];
    const buttons =
      kind === 'off'
        ? '<button type="button" class="btn" data-main-action-v51 data-action="push-act" data-kind="enable">Включить уведомления</button>'
        : kind === 'on'
          ? '<button type="button" class="btn ghost" data-action="push-act" data-kind="test">Проверить</button><button type="button" class="mini-link" data-action="push-act" data-kind="disable">Отключить</button>'
          : '';
    row.innerHTML = `<strong>${title}</strong><p class="small muted">${text}</p>${buttons ? `<div class="push-actions-v67">${buttons}</div>` : ''}`;
    if (kind === 'ios-install') guide(row.appendChild(document.createElement('div')));
    try {
      const p = await prefs();
      if (!row.isConnected || row.querySelector('.growth-check')) return;
      row.insertAdjacentHTML(
        'beforeend',
        (kind === 'on'
          ? check('data-push-quiet-v164', p?.quiet, 'Тихие часы: с 22:00 до 08:00 присылаем только сообщения по активной сделке, остальное — утром одним уведомлением') +
            (p?.night_trades == null ? '' : check('data-push-trades-v164', p.night_trades, 'Торги, которые кончаются ночью, — сразу')) // аудит 119, п. 829
          : '') +
          /* п. 264: сводка — только тем, кто выбрал разделы продавца. */
          (p?.sections ? check('data-push-weekly-v164', p.weekly, 'Сводка раз в неделю: сколько новых желаний в моих разделах, если я не захожу 7 дней') : '') +
          /* п. 485: виды — там, где уведомления включены: выбор общий для всех устройств человека. */
          (kind === 'on' ? topicsView(p?.topics) + namesView(p?.names) : '')
      );
    } catch (e) {
      report(e);
    }
  }

  gimmiCore.actions.on('push-act', async button => {
    const action = button.dataset.kind;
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
        button.textContent = 'Проверяем…';
        toast(await test());
      }
    } catch (error) {
      const message = String(error?.message || error);
      toast(/Too many/.test(message) ? 'Подожди 20 секунд и повтори' : /No devices/.test(message) ? 'Сначала включи уведомления' : 'Не получилось: ' + message);
    } finally {
      button.disabled = false;
      renderRow();
      repaint();
    }
  });
  gimmiCore.actions.on('push-pref', box => {
    const weekly = box.hasAttribute('data-push-weekly-v164'), trades = box.hasAttribute('data-push-trades-v164');
    (trades ? prefs(null, null, null, null, box.checked) : weekly ? prefs(null, box.checked) : prefs(box.checked))
      .then(() =>
        toast(trades ? (box.checked ? 'Если цену перебьют в торгах до утра, сообщим сразу' : 'Торги будут ждать утра вместе с остальным')
          : weekly ? (box.checked ? 'Сводка раз в неделю включена' : 'Сводка раз в неделю отключена') : box.checked ? 'Тихие часы включены' : 'Тихие часы выключены')
      )
      .catch(e => {
        box.checked = !box.checked;
        toast('Не получилось сохранить');
        report(e);
      });
  });

  gimmiCore.actions.on('push-names', box => {
    box.disabled = true;
    prefs(null, null, null, box.checked)
      .then(() => toast(box.checked ? 'В уведомлении на телефоне будет название товара' : 'На телефоне покажем событие без названия товара. На сайте — всё как раньше'))
      .catch(e => {
        box.checked = !box.checked;
        toast('Не получилось сохранить');
        report(e);
      })
      .finally(() => {
        box.disabled = false;
      });
  });

  gimmiCore.actions.on('push-topic', box => {
    box.disabled = true;
    prefs(null, null, { [box.dataset.topic]: box.checked })
      .then(() => toast(box.checked ? 'Будем присылать на телефон' : 'На телефон присылать не будем. В колокольчике останется'))
      .catch(e => {
        box.checked = !box.checked;
        toast('Не получилось сохранить');
        report(e);
      })
      .finally(() => {
        box.disabled = false;
      });
  });

  /* п. 485: «Не присылать на телефон» из одной переписки — на 8 часов, неделю или навсегда. Кнопка — в меню «⋯»
     переписки (chat-head-v157.js), здесь — выбор срока. */
  const MUTE = [
    ['8h', 'На 8 часов'],
    ['week', 'На неделю'],
    ['forever', 'Навсегда']
  ];
  const muteCall = async (offer, mode) => {
    const { data, error } = await db.rpc('gimmi_push_mute', { p_offer: offer, p_mode: mode ?? null });
    if (error) throw error;
    return data;
  };
  const day = at => new Date(at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const muteView = (offer, s) =>
    H`<div class="push-mute-v164" data-offer="${offer}" role="group" aria-label="Сообщения этой переписки на телефон"><p class="small muted">${
      s.muted
        ? s.forever
          ? 'Сообщения этой переписки на телефон не присылаем.'
          : 'Сообщения этой переписки не присылаем на телефон до ' + day(s.until) + '.'
        : 'Не присылать сообщения этой переписки на телефон:'
    } В колокольчике на сайте они остаются.</p>${MUTE.map(
      ([mode, label]) => H`<button type="button" class="chip" data-action="push-mute-set" data-mode="${mode}">${label}</button>`
    )}${s.muted ? H`<button type="button" class="chip" data-action="push-mute-set" data-mode="off">Снова присылать</button>` : ''}</div>`;
  async function mute(el) {
    if (el.nextElementSibling?.matches('.push-mute-v164')) return void el.nextElementSibling.remove();
    try {
      el.insertAdjacentHTML('afterend', String(muteView(el.dataset.id, await muteCall(el.dataset.id))));
    } catch (e) {
      toast(gimmiCore.humanError(e));
      report(e);
    }
  }
  gimmiCore.actions.on('push-mute-set', async button => {
    const host = button.closest('.push-mute-v164');
    try {
      const s = await muteCall(host.dataset.offer, button.dataset.mode);
      host.outerHTML = String(muteView(host.dataset.offer, s));
      toast(s.muted ? 'Сообщения этой переписки на телефон не присылаем' : 'Сообщения этой переписки снова приходят на телефон');
    } catch (e) {
      toast(gimmiCore.humanError(e));
      report(e);
    }
  });

  /* После публикации желания один раз предлагаем включить уведомления: в этот момент понятно, зачем они. */
  const ASK_KEY = 'gimi-push-asked-v72';
  const MOVED_KEY = 'gimi-push-moved-v164'; // MIG-003: после переезда спрашиваем один раз, даже если недавно уже спрашивали
  const asked = moved => {
    try {
      return moved ? !!localStorage.getItem(MOVED_KEY) : Date.now() - Number(localStorage.getItem(ASK_KEY) || 0) < 14 * 86400000;
    } catch {
      return false;
    }
  };
  let offerTimer;
  async function offer(moved) {
    if (!user || document.getElementById('pushOfferV72') || asked(moved)) return;
    const kind = await state().catch(() => 'unsupported');
    /* CL2-BIZ-02: «Как тебе сообщить о предложениях?» — письмо на почту включено по умолчанию, уведомление — по выбору. */
    if (kind !== 'off' && kind !== 'ios-install') return;
    const bar = document.createElement('aside');
    bar.id = 'pushOfferV72';
    bar.className = 'push-offer-v72';
    bar.setAttribute('role', 'status');
    bar.toggleAttribute('data-moved', !!moved);
    const mail = moved ? '' : '<button type="button" class="btn ghost" data-action="push-offer" data-kind="mail">Письма</button>';
    bar.innerHTML =
      kind === 'off'
        ? (moved ? '<div><strong>ГИММИ переехал</strong><span>Включи уведомления заново: прежние остались на старом адресе.</span></div>'
          : '<div><strong>Как сообщить о предложениях?</strong><span>Письмо на почту придёт само. Ещё можем присылать уведомление на это устройство.</span></div>') +
          '<button type="button" class="btn" data-action="push-offer" data-kind="yes">Уведомлять</button>' +
          mail +
          '<button type="button" class="push-offer-close-v72" data-action="push-offer" data-kind="no" aria-label="Не сейчас">×</button>'
        : `<div><strong>${moved ? 'ГИММИ переехал' : 'Как сообщить о предложениях?'}</strong><span>${
            moved ? 'Добавь ГИММИ на экран «Домой» с нового адреса и включи уведомления заново.' : 'Письмо на почту придёт само. Уведомления на iPhone — после установки ГИММИ на экран «Домой».'}</span></div>` +
          '<button type="button" class="btn" data-action="push-offer" data-kind="guide">Как установить</button>' +
          mail +
          '<button type="button" class="push-offer-close-v72" data-action="push-offer" data-kind="no" aria-label="Понятно">×</button>';
    document.body.append(bar);
    if (!moved) offerTimer = setTimeout(() => bar.remove(), 20000);
  }
  gimmiCore.actions.on('push-offer', async button => {
    if (button.dataset.kind === 'guide') {
      /* п. 439: шаги раскрываются прямо в полосе; пока человек их читает, полоса сама не уходит. */
      const bar = button.closest('.push-offer-v72');
      clearTimeout(offerTimer);
      bar.classList.add('is-guide');
      button.remove();
      return void guide(bar.appendChild(document.createElement('div')));
    }
    try {
      localStorage.setItem(ASK_KEY, String(Date.now()));
      if (document.querySelector('#pushOfferV72[data-moved]')) localStorage.setItem(MOVED_KEY, '1');
    } catch (e) {
      report(e);
    }
    const bar = document.getElementById('pushOfferV72');
    if (button.dataset.kind === 'mail' && typeof openNotificationsV36 === 'function') {
      bar?.remove();
      return void openNotificationsV36();
    }
    if (button.dataset.kind === 'yes') {
      button.disabled = true;
      try {
        await enable();
        toast('Уведомления включены');
      } catch (error) {
        toast('Не получилось: ' + String(error?.message || error));
      }
      repaint();
    }
    bar?.remove();
  });
  /* п. 610: кнопка «Включить уведомления» рядом с текстом о напоминаниях. */
  async function quick() {
    try {
      await enable();
      toast('Уведомления включены');
    } catch (error) {
      toast('Не получилось: ' + String(error?.message || error));
    }
    repaint();
    if (document.getElementById('pushRowV67')?.closest('details')?.open) renderRow();
  }

  gimmiCore.hooks.on('push:ui', ({ name, el, moved }) =>
    name === 'row' ? renderRow() : name === 'offer' ? offer(moved) : name === 'enable' ? quick() : name === 'mute' ? mute(el) : null
  );
})();
