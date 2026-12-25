// ГИММИ 151 (поток biz, CL-069): раздел «Интеграции» в кабинете продавца — МойСклад, 1С, amoCRM, Битрикс24.
// Загружается по требованию из biz-v151.js. Токены уходят только в функцию gimmi-integrations-v151 и хранятся на сервере
// (Vault); сюда возвращается лишь маска. Видит и меняет раздел только сам продавец (проверка — в базе по auth.uid()).
(function () {
  'use strict';
  if (window.gimmiIntegrationsV151) return;
  const E = v =>
    typeof esc === 'function'
      ? esc(v)
      : String(v ?? '').replace(
          /[&<>"']/g,
          c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
        );
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const say = t => {
    if (typeof toast === 'function') toast(t);
  };
  const when = v =>
    v
      ? new Date(v).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      : '';
  const num = v => (Number(v) || 0).toLocaleString('ru-RU');
  const FN = 'gimmi-integrations-v151';

  const INFO = {
    moysklad: {
      lead: 'Остатки и цены — в подсказки к твоим откликам. Выбранные сделки — заказами покупателей.',
      docs: 'Токен: МойСклад → Настройки → Безопасность → Токены.'
    },
    onec: {
      lead: 'Обмен по CommerceML: 1С сама выгружает товары и остатки и забирает заказы по выбранным предложениям.',
      docs: 'В 1С: «Обмен с сайтом» — адрес, логин и пароль ниже.'
    },
    amocrm: {
      lead: 'Отклики и сделки — сделками в воронку, с примечанием и ссылкой на желание.',
      docs: 'Долгосрочный токен — в настройках своей (внешней) интеграции amoCRM.'
    },
    bitrix24: {
      lead: 'Отклики и сделки — лидами или сделками CRM; по желанию — задача ответственному.',
      docs: 'Вебхук: Битрикс24 → Разработчикам → Другое → Входящий вебхук, права «CRM» (и «Задачи»).'
    }
  };
  const LOGO = { moysklad: 'МС', onec: '1С', amocrm: 'amo', bitrix24: 'Б24' };
  const S = { data: null, error: '', busy: new Set(), open: new Set(), logs: {}, pipes: {}, pass: null, actor: null };

  async function rpc(action, data) {
    const r = await db.rpc('gimmi_biz_integration_v151', { p_action: action, p_data: data || {} });
    if (r.error) throw Error(r.error.message || 'Не удалось выполнить');
    return r.data;
  }
  async function edge(body) {
    const { data, error } = await db.functions.invoke(FN, { body });
    if (error) {
      let text = 'Сервис интеграций недоступен. Попробуй позже.';
      try {
        const d = await error.context?.json();
        if (d?.error) text = d.error;
      } catch {
        /* ignore: в ответе нет текста ошибки — показываем общий текст */
      }
      throw Error(text);
    }
    if (data?.error && !('ok' in data)) throw Error(data.error);
    return data;
  }
  async function load() {
    const actor = me();
    const r = await db.rpc('gimmi_biz_integrations_v151');
    if (me() !== actor) return;
    if (r.error) {
      S.error = r.error.message || 'Не удалось загрузить';
      S.data = S.data || null;
    } else {
      S.error = '';
      S.data = r.data;
    }
    render();
  }
  const itemOf = p => (S.data?.items || []).find(i => i.provider === p);
  const fnUrl = () => (window.HOCHU_CONFIG?.supabaseUrl || '').replace(/\/$/, '') + '/functions/v1/' + FN;

  function status(p, it) {
    if (!it) return p.enabled ? ['Не подключено', 'none'] : ['Скоро', 'soon'];
    if (!p.enabled) return ['Выключено на площадке', 'soon'];
    const hasKey = p.provider === 'onec' ? !!it.onec_login : it.has_secret;
    if (it.status === 'off' || !hasKey) return ['Нужен доступ', 'off'];
    if (!it.active) return ['Пауза', 'pause'];
    if (it.status === 'error') return ['Ошибка', 'err'];
    if (it.status === 'ok') return ['Подключено', 'ok'];
    return ['Не проверено', 'none'];
  }
  const check = (name, label, on) =>
    `<label class="biz-check-v151"><input type="checkbox" name="${name}"${on ? ' checked' : ''}><span>${label}</span></label>`;
  const field = (label, html, hint) =>
    `<label class="biz-field-v151"><span class="fieldlabel">${label}</span>${html}${hint ? `<small class="muted">${hint}</small>` : ''}</label>`;
  const secretInput = (name, it, placeholder, type = 'password') =>
    `<input class="field" type="${type}" name="${name}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${E(it?.secret_mask ? 'Сохранён ' + it.secret_mask + ' — вставь новый, чтобы заменить' : placeholder)}">`;

  function form(p, it) {
    const c = it?.config || {},
      k = p.provider,
      on = (key, def) => (key in c ? !!c[key] : def);
    let body = '';
    if (k === 'moysklad') {
      body =
        field('Токен МойСклад', secretInput('token', it, 'Вставь токен доступа'), INFO.moysklad.docs) +
        check('import', 'Подтягивать остатки и цены (раз в 6 часов) — для подсказок в откликах', on('import', true)) +
        check('orders', 'Создавать заказ покупателя, когда выбрали моё предложение', on('orders', true));
    } else if (k === 'amocrm') {
      const mode = c.auth_mode === 'oauth' ? 'oauth' : 'long_token',
        pipes = S.pipes.amocrm;
      body =
        field(
          'Поддомен',
          `<span class="biz-suffix-v151"><input class="field" name="subdomain" required maxlength="63" autocapitalize="off" spellcheck="false" value="${E(c.subdomain || '')}" placeholder="moya-kompaniya"><span>.amocrm.ru</span></span>`
        ) +
        field(
          'Как подключаемся',
          `<select class="field" name="auth_mode" data-biz-mode-v151><option value="long_token"${mode === 'long_token' ? ' selected' : ''}>Долгосрочный токен (проще)</option><option value="oauth"${mode === 'oauth' ? ' selected' : ''}>OAuth: ID интеграции, ключ и код</option></select>`
        ) +
        `<div data-biz-auth-v151="long_token"${mode === 'long_token' ? '' : ' hidden'}>${field('Долгосрочный токен', secretInput('token', it, 'Вставь токен'), INFO.amocrm.docs)}</div>
        <div data-biz-auth-v151="oauth"${mode === 'oauth' ? '' : ' hidden'}>${field('ID интеграции', '<input class="field" name="client_id" autocomplete="off" spellcheck="false">')}${field('Секретный ключ', secretInput('client_secret', it, 'Секретный ключ интеграции'))}${field('Код авторизации', '<input class="field" name="code" type="password" autocomplete="off" spellcheck="false">', 'Код действует 20 минут.')}${field('Адрес перенаправления (как в настройках интеграции)', `<input class="field" name="redirect_uri" type="url" value="${E(c.redirect_uri || '')}" placeholder="https://">`)}</div>` +
        check('export', 'Отправлять отклики и сделки в amoCRM', on('export', true)) +
        check('send_phone', 'Передавать телефон покупателя, если он открыл его мне', on('send_phone', false)) +
        (pipes?.length
          ? field(
              'Воронка и этап для новых откликов',
              `<select class="field" name="pipe_status">${pipes
                .map(
                  pl =>
                    `<optgroup label="${E(pl.name)}">${pl.statuses
                      .filter(s => s.editable !== false && s.type !== 1)
                      .map(
                        s =>
                          `<option value="${pl.id}:${s.id}"${Number(c.status_id) === s.id ? ' selected' : ''}>${E(pl.name)} → ${E(s.name)}</option>`
                      )
                      .join('')}</optgroup>`
                )
                .join('')}</select>`
            ) +
            field(
              'Этап, когда выбрали моё предложение',
              `<select class="field" name="won_status_id"><option value="">Не менять этап</option>${pipes.flatMap(pl => pl.statuses.map(s => `<option value="${s.id}"${Number(c.won_status_id) === s.id ? ' selected' : ''}>${E(pl.name)} → ${E(s.name)}</option>`)).join('')}</select>`
            )
          : it?.status === 'ok'
            ? `<button type="button" class="btn ghost biz-btn-v151" data-biz-act-v151="pipelines" data-p="amocrm">Выбрать воронку и этап</button>`
            : '');
    } else if (k === 'bitrix24') {
      body =
        field(
          'Адрес входящего вебхука',
          secretInput('webhook', it, 'https://портал.bitrix24.ru/rest/1/код/'),
          INFO.bitrix24.docs
        ) +
        field(
          'Что создавать',
          `<select class="field" name="entity"><option value="lead"${c.entity !== 'deal' ? ' selected' : ''}>Лид</option><option value="deal"${c.entity === 'deal' ? ' selected' : ''}>Сделку</option></select>`
        ) +
        check('export', 'Отправлять отклики и сделки в Битрикс24', on('export', true)) +
        check('tasks', 'Ставить задачу ответственному, когда выбрали моё предложение', on('tasks', false)) +
        field(
          'ID ответственного в Битрикс24',
          `<input class="field" name="responsible_id" inputmode="numeric" pattern="[0-9]*" maxlength="12" value="${E(c.responsible_id || '')}">`,
          'Нужен для задач. Его видно в адресе профиля сотрудника.'
        ) +
        check('send_phone', 'Передавать телефон покупателя, если он открыл его мне', on('send_phone', false));
    } else if (k === 'onec') {
      body =
        check('import', 'Принимать товары и остатки из 1С — для подсказок в откликах', on('import', true)) +
        check('orders', 'Отдавать в 1С заказы по выбранным предложениям', on('orders', true));
    }
    const label = !it ? (k === 'onec' ? 'Подключить' : 'Сохранить и проверить') : 'Сохранить';
    return `<form class="biz-form-v151" data-biz-form-v151="${k}" autocomplete="off" novalidate>${body}
      <p class="small muted biz-safe-v151">Токены хранятся на сервере ГИММИ в зашифрованном виде и не возвращаются в браузер. Покупателю ничего не видно.</p>
      <button type="submit" class="btn biz-btn-v151">${label}</button></form>`;
  }

  function onecBox(it) {
    if (!it) return '';
    const pass = S.pass;
    return `<div class="biz-onec-v151"><b>Данные для 1С</b>
      <dl><dt>Адрес обмена</dt><dd><code>${E(fnUrl())}</code><button type="button" class="mini-link" data-biz-copy-v151="${E(fnUrl())}">Скопировать</button></dd>
      <dt>Логин</dt><dd>${it.onec_login ? `<code>${E(it.onec_login)}</code>` : '<span class="muted">ещё не выдан</span>'}</dd>
      <dt>Пароль</dt><dd>${pass ? `<code>${E(pass)}</code><button type="button" class="mini-link" data-biz-copy-v151="${E(pass)}">Скопировать</button>` : it.onec_login ? `<span class="muted">${E(it.secret_mask || '••••')} — показывается один раз</span>` : '<span class="muted">—</span>'}</dd></dl>
      ${pass ? '<p class="small biz-once-v151">Сохрани пароль в 1С сейчас: после закрытия раздела он больше не покажется.</p>' : ''}
      <button type="button" class="btn ghost biz-btn-v151" data-biz-act-v151="onec_pass" data-p="onec">${it.onec_login ? 'Сменить пароль' : 'Выдать логин и пароль'}</button></div>`;
  }

  function facts(p, it) {
    if (!it) return '';
    const rows = [];
    if (p.provider !== 'onec' && it.secret_mask)
      rows.push([
        'Токен',
        `<code>${E(it.secret_mask)}</code>${it.secret_set_at ? ' · сохранён ' + E(when(it.secret_set_at)) : ''}`
      ]);
    if (it.token_expires_at) rows.push(['Доступ до', E(when(it.token_expires_at)) + ' · продлевается сам']);
    rows.push(['Проверка', it.last_check_at ? E(when(it.last_check_at)) : 'ещё не было']);
    if (['moysklad', 'onec'].includes(p.provider))
      rows.push([
        'Остатки',
        it.last_sync_at ? `${E(when(it.last_sync_at))} · товаров: ${num(it.stock)}` : 'ещё не загружались'
      ]);
    if (Number(it.pending) || Number(it.sent) || Number(it.failed))
      rows.push([
        'Отправка',
        `отправлено ${num(it.sent)} · в очереди ${num(it.pending)}${Number(it.failed) ? ` · <b class="biz-bad-v151">не ушло ${num(it.failed)}</b>` : ''}`
      ]);
    return `<dl class="biz-facts-v151">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>${it.last_error ? `<p class="biz-error-v151" role="status">${E(it.last_error)}</p>` : ''}`;
  }

  function actions(p, it) {
    if (!it) return '';
    const k = p.provider,
      b = (act, text, cls = 'ghost') =>
        `<button type="button" class="btn ${cls} biz-btn-v151" data-biz-act-v151="${act}" data-p="${k}"${S.busy.has(k + act) ? ' disabled aria-busy="true"' : ''}>${text}</button>`;
    const live = p.enabled && (k === 'onec' ? !!it.onec_login : it.has_secret) && it.status !== 'off';
    return `<div class="biz-actions-v151">${live && k !== 'onec' ? b('check', 'Проверить') : ''}${live && k === 'moysklad' && it.status === 'ok' ? b('sync', 'Обновить остатки') : ''}
      ${live ? (it.active ? b('pause', 'Пауза') : b('resume', 'Возобновить')) : ''}${Number(it.failed) ? b('retry', 'Отправить заново') : ''}
      ${(k === 'onec' ? it.onec_login : it.has_secret) ? b('forget', k === 'onec' ? 'Отозвать пароль' : 'Удалить токен', 'gray') : ''}${b('delete', 'Отключить и удалить', 'warn')}</div>`;
  }

  function logBox(k) {
    const l = S.logs[k];
    if (!l) return '<p class="small muted">Загружаем…</p>';
    if (l.error) return `<p class="small biz-bad-v151">${E(l.error)}</p>`;
    if (!l.items.length) return '<p class="small muted">Событий пока нет.</p>';
    return `<ol class="biz-log-v151">${l.items.map(e => `<li class="biz-log-${E(e.level)}-v151"><time datetime="${E(e.at)}">${E(when(e.at))}</time><span>${E(e.message)}</span></li>`).join('')}</ol>
      ${l.more ? `<button type="button" class="mini-link" data-biz-act-v151="more" data-p="${k}">Показать ещё</button>` : ''}`;
  }

  function card(p) {
    const it = itemOf(p.provider),
      [label, tone] = status(p, it),
      k = p.provider,
      open = S.open.has(k) || (!it && p.enabled);
    const head = `<div class="biz-card-head-v151"><span class="biz-logo-v151 biz-logo-${k}-v151" aria-hidden="true">${E(LOGO[k] || p.title.slice(0, 2))}</span>
      <div class="biz-card-title-v151"><h3>${E(p.title)}</h3><span class="biz-chip-v151 biz-chip-${tone}-v151">${E(label)}</span></div></div>
      <p class="small muted biz-card-lead-v151">${E(INFO[k]?.lead || '')}</p>`;
    if (!p.enabled && !it)
      return `<article class="biz-card-v151 biz-soon-v151" aria-label="${E(p.title)}: скоро">${head}
      <p class="small muted biz-soon-text-v151">Подключение откроется, когда ГИММИ получит доступ к API сервиса. Сейчас ничего не отправляется и не загружается.</p></article>`;
    return `<article class="biz-card-v151" data-biz-card-v151="${k}" aria-label="${E(p.title)}: ${E(label)}">${head}
      ${!p.enabled ? '<p class="small notice">Сервис временно выключен на площадке: обмен остановлен. Можно удалить токен или подключение.</p>' : ''}
      ${facts(p, it)}${k === 'onec' && p.enabled ? onecBox(it) : ''}${actions(p, it)}
      ${p.enabled ? `<details class="biz-details-v151" data-biz-settings-v151="${k}"${open ? ' open' : ''}><summary>${it ? 'Настройки подключения' : 'Подключить'}</summary>${form(p, it)}</details>` : ''}
      ${it ? `<details class="biz-details-v151" data-biz-journal-v151="${k}"${S.logs[k]?.open ? ' open' : ''}><summary>Журнал событий</summary><div data-biz-log-host-v151="${k}">${S.logs[k]?.open ? logBox(k) : ''}</div></details>` : ''}</article>`;
  }

  function render() {
    const root = document.querySelector('#modal [data-biz-root-v151]');
    if (!root) return;
    if (!S.data) {
      root.innerHTML = S.error
        ? `<div class="empty">${E(S.error)}<br><button type="button" class="btn ghost biz-btn-v151" data-biz-act-v151="reload">Повторить</button></div>`
        : skeleton();
      return;
    }
    const any = (S.data.providers || []).some(p => p.enabled);
    // Перерисовываем карточки по одной, чтобы не сбрасывать введённое в другие формы.
    const html = (S.data.providers || []).map(card);
    if (!root.querySelector('.biz-cards-v151:not(.biz-loading-v151)')) {
      root.innerHTML = `${any ? '' : '<p class="notice biz-note-v151">Интеграции пока в подготовке: подключения откроются по мере получения доступа к сервисам. Мы ничего не отправляем без твоего подключения.</p>'}
        <div class="biz-cards-v151">${html.join('')}</div>
        <p class="small muted biz-foot-v151">В CRM уходят: название желания, бюджет, цена и текст твоего отклика, имя покупателя в ГИММИ и ссылка на желание. Телефон — только если покупатель сам открыл его тебе и ты включил передачу.</p>`;
      return;
    }
    const cards = root.querySelector('.biz-cards-v151');
    (S.data.providers || []).forEach((p, i) => {
      const old = cards.children[i],
        tmp = document.createElement('div');
      tmp.innerHTML = html[i];
      const next = tmp.firstElementChild;
      if (!old) {
        cards.append(next);
        return;
      }
      if (old.outerHTML === next.outerHTML) return;
      if (
        old.contains(document.activeElement) &&
        document.activeElement.matches('input,textarea,select') &&
        !S.force?.has(p.provider)
      ) {
        // Не трогаем форму, в которой человек печатает: обновляем только сведения и кнопки.
        for (const sel of ['.biz-facts-v151', '.biz-actions-v151', '.biz-chip-v151', '.biz-error-v151']) {
          const a = old.querySelector(sel),
            b = next.querySelector(sel);
          if (a && b) a.replaceWith(b);
        }
        return;
      }
      old.replaceWith(next);
    });
    S.force = null;
  }
  const skeleton = () =>
    '<div class="biz-cards-v151 biz-loading-v151" aria-busy="true">' +
    '<div class="biz-skel-v151"></div>'.repeat(4) +
    '</div>';

  async function loadLog(k, more) {
    const l = S.logs[k] || (S.logs[k] = { items: [], open: true });
    try {
      const before = more && l.items.length ? l.items[l.items.length - 1].id : null;
      const r = await rpc('events', { provider: k, before });
      const items = r.events || [];
      l.items = more ? l.items.concat(items) : items;
      l.more = items.length === 30;
      l.error = '';
    } catch (e) {
      l.error = e.message;
    }
    const host = document.querySelector(`#modal [data-biz-log-host-v151="${k}"]`);
    if (host) host.innerHTML = logBox(k);
  }

  function collect(form) {
    const k = form.dataset.bizFormV151,
      f = new FormData(form),
      config = {},
      secret = {};
    for (const box of form.querySelectorAll('input[type=checkbox]')) config[box.name] = box.checked;
    const val = n => String(f.get(n) || '').trim();
    if (k === 'moysklad') {
      if (val('token')) secret.token = val('token');
    }
    if (k === 'amocrm') {
      config.subdomain = val('subdomain')
        .toLowerCase()
        .replace(/\.amocrm\.(ru|com)$/, '')
        .replace(/^https?:\/\//, '');
      config.auth_mode = val('auth_mode') === 'oauth' ? 'oauth' : 'long_token';
      if (config.auth_mode === 'oauth') {
        if (val('redirect_uri')) config.redirect_uri = val('redirect_uri');
        if (val('client_secret') || val('code'))
          Object.assign(secret, {
            client_id: val('client_id'),
            client_secret: val('client_secret'),
            code: val('code')
          });
      } else if (val('token')) secret.token = val('token');
      if (f.has('pipe_status')) {
        const [pl, st] = val('pipe_status').split(':');
        config.pipeline_id = pl || '';
        config.status_id = st || '';
      }
      if (f.has('won_status_id')) config.won_status_id = val('won_status_id');
    }
    if (k === 'bitrix24') {
      if (val('webhook')) secret.webhook = val('webhook');
      config.entity = val('entity');
      config.responsible_id = val('responsible_id');
    }
    return { k, config, secret };
  }

  async function submit(form) {
    const { k, config, secret } = collect(form),
      it = itemOf(k),
      btn = form.querySelector('[type=submit]');
    if (k === 'bitrix24' && config.tasks && !config.responsible_id) return say('Для задач укажи ID ответственного');
    if (!it && k !== 'onec' && !Object.keys(secret).length) return say('Вставь токен, чтобы подключить');
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    const actor = me();
    try {
      if (k === 'onec' && !it) {
        await edge({ action: 'save', provider: k, config });
        const r = await rpc('onec_credentials', { provider: 'onec' });
        if (me() !== actor) return;
        S.pass = r.password;
        say('1С подключена: укажи в 1С адрес, логин и пароль');
      } else if (Object.keys(secret).length || !it) {
        const r = await edge({ action: 'save', provider: k, config, secret });
        if (me() !== actor) return;
        // Новый аудит, п. 540: сервис временно не отвечает — это не ошибка подключения.
        if (r?.temporary) say('Токен сохранён. Сервис сейчас не отвечает — нажми «Проверить» позже');
        else say(r?.ok ? 'Подключено и проверено' : 'Сохранили, но проверка не прошла: ' + (r?.error || 'ошибка'));
        if (r?.pipelines?.length) S.pipes[k] = r.pipelines;
      } else {
        await rpc('config', { provider: k, config });
        say('Настройки сохранены');
      }
      S.force = new Set([k]);
      S.open.delete(k);
      await load();
    } catch (e) {
      if (me() === actor) say(e.message);
    } finally {
      if (btn.isConnected) {
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
      }
    }
  }

  async function act(b) {
    const k = b.dataset.p,
      a = b.dataset.bizActV151,
      actor = me();
    if (a === 'reload') {
      S.error = '';
      render();
      return load();
    }
    if (a === 'more') return loadLog(k, true);
    const title = (S.data?.providers || []).find(p => p.provider === k)?.title || k;
    if (
      a === 'forget' &&
      !confirm(
        `Удалить ${k === 'onec' ? 'пароль обмена' : 'токен'} ${title}? Обмен остановится, настройки и журнал останутся.`
      )
    )
      return;
    if (a === 'delete' && !confirm(`Отключить ${title} и удалить токен, настройки, загруженные остатки и журнал?`))
      return;
    if (
      a === 'onec_pass' &&
      itemOf(k)?.onec_login &&
      !confirm('Выдать новый пароль? Старый перестанет работать — его нужно будет заменить в 1С.')
    )
      return;
    S.busy.add(k + a);
    b.disabled = true;
    try {
      if (a === 'check' || a === 'sync' || a === 'pipelines') {
        const r = await edge({ action: a, provider: k });
        if (me() !== actor) return;
        if (a === 'pipelines') {
          S.pipes[k] = r.items || [];
          S.open.add(k);
          S.force = new Set([k]);
          say(S.pipes[k].length ? 'Выбери воронку и этап' : 'Воронок не нашлось');
        } else if (a === 'check' && r.temporary) say('Сервис сейчас не отвечает. Подключение не изменено — попробуй позже');
        else if (a === 'check') say(r.ok ? 'Подключение работает' : 'Проверка не прошла: ' + (r.error || 'ошибка'));
        else say(r.ok ? `Остатки обновлены: ${num(r.stored ?? 0)}` : 'Не удалось обновить: ' + (r.error || 'ошибка'));
      } else if (a === 'onec_pass') {
        const r = await rpc('onec_credentials', { provider: k });
        if (me() !== actor) return;
        S.pass = r.password;
        S.force = new Set([k]);
        say('Новый пароль выдан — сохрани его в 1С');
      } else {
        await rpc(a, { provider: k });
        if (me() !== actor) return;
        if (a === 'delete') {
          delete S.logs[k];
          delete S.pipes[k];
          if (k === 'onec') S.pass = null;
        }
        if (a === 'forget' && k === 'onec') S.pass = null;
        say(
          {
            pause: 'Поставили на паузу',
            resume: 'Возобновили',
            retry: 'Отправим заново',
            forget: 'Токен удалён',
            delete: 'Подключение удалено'
          }[a] || 'Готово'
        );
        S.force = new Set([k]);
      }
      await load();
      if (S.logs[k]?.open) loadLog(k);
    } catch (e) {
      if (me() === actor) say(e.message);
    } finally {
      S.busy.delete(k + a);
      if (b.isConnected) b.disabled = false;
      // Карточку успели перерисовать с «занятой» кнопкой — рисуем ещё раз, иначе «Проверить» останется выключенной
      // и нажать её «позже» не получится (новый аудит, п. 540).
      else if (me() === actor) render();
    }
  }

  function open() {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    if (S.actor !== me())
      Object.assign(S, { data: null, error: '', logs: {}, pipes: {}, pass: null, open: new Set(), actor: me() });
    S.pass = null;
    if (typeof enterViewV50 === 'function') enterViewV50('integrations-v151', open);
    modal({
      title: 'Интеграции',
      body: `<section class="biz-v151" data-workspace-private aria-label="Интеграции с учётом и CRM">
      <p class="muted biz-lead-v151">Подключи учёт или CRM: остатки подскажут цену в отклике, а отклики и сделки сами попадут в твою систему.</p>
      <div data-biz-root-v151>${skeleton()}</div></section>`
    });
    render();
    load();
  }

  document.addEventListener('submit', e => {
    const f = e.target.closest?.('[data-biz-form-v151]');
    if (!f) return;
    e.preventDefault();
    submit(f);
  });
  document.addEventListener('click', e => {
    const c = e.target.closest?.('[data-biz-copy-v151]');
    if (c) {
      navigator.clipboard?.writeText(c.dataset.bizCopyV151).then(
        () => say('Скопировано'),
        () => say('Не удалось скопировать')
      );
      return;
    }
    const b = e.target.closest?.('#modal [data-biz-act-v151]');
    if (b) act(b);
  });
  document.addEventListener('change', e => {
    const m = e.target.closest?.('[data-biz-mode-v151]');
    if (!m) return;
    m.closest('form')
      .querySelectorAll('[data-biz-auth-v151]')
      .forEach(d => {
        d.hidden = d.dataset.bizAuthV151 !== m.value;
      });
  });
  document.addEventListener(
    'toggle',
    e => {
      const d = e.target;
      if (d.matches?.('[data-biz-settings-v151]')) {
        if (d.open) S.open.add(d.dataset.bizSettingsV151);
        else S.open.delete(d.dataset.bizSettingsV151);
      }
      if (d.matches?.('[data-biz-journal-v151]')) {
        const k = d.dataset.bizJournalV151,
          l = S.logs[k] || (S.logs[k] = { items: [], open: false });
        l.open = d.open;
        if (d.open) loadLog(k);
      }
    },
    true
  );

  window.gimmiIntegrationsV151 = { open, reload: load };
})();
