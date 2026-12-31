/* Новый аудит, пп. 504, 506, 592: «Кабинет продавца → Настройки» — карточка магазина, девять плиток и «Все инструменты»;
   «Мой магазин» — одно окно вместо «Бизнес-инструментов» и «Интернет-магазинов · API».
   Сотруднику показываются только те кнопки, которые ему разрешает сервер (hochu_social_private.business, shop_role).
   Файл по требованию: openSellerCabinetV36 (clarity-v36.js), openBusinessHub (business-tools.js), openShopsHub (merchant-network.js). */
(() => {
  'use strict';
  const { html, actions, pluralWord, report } = gimmiCore, OWNER = 3, MANAGER = 2, VIEWER = 1;
  const ROLES = { 3: 'Владелец', 2: 'Менеджер · в команде', 1: 'Наблюдатель · в команде' }, PLANS = ['Бесплатно', 'PRO', 'Для бизнеса'];
  gimmiCore.style('seller-desk-v164', `
    .desk-v164{display:grid;gap:12px}
    .desk-shop-v164{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px;width:100%;min-height:64px;padding:12px 14px;border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface);color:inherit;font:inherit;text-align:left;cursor:pointer}
    .desk-shop-v164 b,.desk-shop-v164 small{display:block;overflow-wrap:anywhere}
    .desk-shop-v164 small{margin-top:2px;font-size:13px;color:var(--g-muted)}
    .desk-tiles-v164{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
    .desk-tile-v164{display:grid;justify-items:start;align-content:space-between;gap:6px;min-height:88px;padding:10px;border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface);color:inherit;font-family:inherit;font-size:14px;font-weight:600;line-height:1.2;text-align:left;cursor:pointer}
    @media (max-width:360px){.desk-tiles-v164{gap:6px}.desk-tile-v164{padding:10px 7px;font-size:13px}}
    .desk-tile-v164>span{display:flex;justify-content:space-between;align-items:center;width:100%;min-height:24px;color:var(--g-green)}
    .desk-tile-v164 i{font-style:normal;font-size:16px}
    .desk-tile-v164 small{font-size:13px;font-weight:400;color:var(--g-muted)}
    .desk-all-v164>summary{min-height:48px;display:flex;align-items:center;font-weight:600;cursor:pointer}
    .desk-soon-v164{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;min-height:48px;padding:0 2px;border:0;border-top:1px solid var(--g-line);background:none;color:var(--g-muted);font:inherit;text-align:left;cursor:pointer}
    .desk-store-v164>summary{display:block;cursor:pointer}
    .desk-store-v164>summary>span{display:block;margin-top:2px;font-weight:400}
    .desk-group-v164{margin-top:16px}
    .desk-group-v164 h4{margin:0 0 6px;font-size:14px}
    .desk-group-v164 .small{margin:0 0 8px}
    .desk-v164 :is(.desk-shop-v164,.desk-tile-v164,.desk-soon-v164):focus-visible{outline:2px solid var(--g-green);outline-offset:2px}`, 'screens');

  /* ---------- Что можно в магазине: группа, название, функция, с какой роли, с какого тарифа ---------- */
  const TOOLS = [
    ['Товары', [['Товары и прогноз остатков', 'openShopCatalog', OWNER], ['Загрузить товары из файла', 'openCatalogImport', MANAGER], ['Черновики предложений', 'openCatalogQuotes', OWNER]]],
    ['Витрина', [['Адрес и описание', 'openStorefrontSettings', OWNER, 1]]],
    ['Команда', [['Команда и показатели', 'openShopTeam', VIEWER, 2], ['Заявки команды', 'openShopTasks', VIEWER, 2]]],
    ['Работа с покупателями', [['Автопродавец · ИИ и черновики', 'openAiSeller', MANAGER, 1], ['Правила и мониторинг', 'openBusinessRules', OWNER, 1], ['Квалифицированные заявки', 'openQualifiedLeads', MANAGER, 2],
      ['Постоянные клиенты', 'openRecurringCustomers', MANAGER, 1], ['Спонсируемые предложения', 'openCampaigns', OWNER, 1]]],
    ['Подключение сайта', [['Название, город и сайт магазина', 'editGrowthShop', OWNER], ['', 'issueShopKey', OWNER], ['Отозвать ключ', 'revokeShopKey', OWNER]]]
  ];
  /* Аудит 116, п. 665: справа — состояние. Только то, что уже есть в ответе gimmi_seller_desk; чего нет — строка без него. */
  const people = s => [s.team ? s.team + ' ' + pluralWord(s.team, 'человек', 'человека', 'человек') : '', s.invited ? 'ждём ответа: ' + s.invited : ''].filter(Boolean).join(' · ') || 'никого нет';
  const STATE = { openShopCatalog: s => s.products ? goods(s.products) : 'пусто', openStorefrontSettings: s => !s.store ? 'нет' : s.store.enabled ? 'открыта' : 'закрыта', openShopTeam: s => 'team' in s ? people(s) : '', editGrowthShop: s => s.active ? '' : 'отключён' };
  const line = (attrs, name, state = '') => html`<button type="button" class="g-set-row" ${html.raw(attrs)}><span class="g-set-name">${name}</span><span class="g-set-state">${state}</span></button>`;
  const link = (href, name) => html`<a class="g-set-row" href="${href}" target="_blank" rel="noopener noreferrer"><span class="g-set-name">${name}</span><span class="g-set-state">новая вкладка</span></a>`;
  const label = (shop, name, fn) => fn === 'issueShopKey' ? (shop.token_prefix ? 'Выпустить новый ключ' : 'Получить ключ для обмена') : name;
  const can = (shop, [, fn, role]) => shop.role >= role && (shop.active || ['editGrowthShop', 'openShopCatalog', 'issueShopKey', 'revokeShopKey'].includes(fn)) && (fn !== 'revokeShopKey' || shop.token_prefix);

  /* ---------- «Мой магазин» ---------- */
  const goods = n => n ? n + ' ' + pluralWord(n, 'товар', 'товара', 'товаров') : 'товаров пока нет';
  const facts = s => [ROLES[s.role], s.active ? goods(s.products) : 'магазин отключён', s.active && s.role === OWNER ? (s.store?.enabled ? 'витрина открыта' : 'витрина закрыта') : ''].filter(Boolean).join(' · ');
  const invites = list => html`${list.map(i => html`<article class="card"><b>${i.change ? 'Новая роль в команде' : 'Тебя зовут в команду'} «${i.name}»</b><p class="small muted">Роль: ${i.role === 'manager' ? 'менеджер — ведёт назначенные сделки и заявки' : 'наблюдатель — только смотрит'}.${i.change ? ' Пока ты не ответил, действует прежняя.' : ''}</p>
      <div class="workspace-actions"><button type="button" class="btn" data-action="desk-invite" data-shop="${i.shop_id}" data-accept="1">Принять</button><button type="button" class="btn gray" data-action="desk-invite" data-shop="${i.shop_id}">Отказаться</button>${i.change ? '' : html`<button type="button" class="btn gray" data-action="desk-invite" data-shop="${i.shop_id}" data-never="1">Не приглашать меня</button>`}</div></article>`)}`;
  function shopCard(s, open) {
    const groups = TOOLS.map(([title, items]) => [title, items.filter(t => can(s, t) && (paidSaleV164() || (t[1] !== 'openCampaigns' && (t[3] || 0) <= s.level)))]).filter(([, items]) => items.length);
    return html`<details class="card desk-store-v164" ${open ? 'open' : ''}><summary><b>${s.name}</b><span class="small muted">${facts(s)}</span></summary>
      <p class="small muted">${s.city || 'Все города'}${paidSaleV164() ? ' · тариф владельца: ' + (PLANS[s.level] || PLANS[0]) : ''}${s.role === OWNER ? ' · ' + (s.network_enabled ? 'в сети магазинов' : 'не в сети магазинов') : ''}</p>
      ${growthExternal(s.url, '') ? html`<div class="g-set-list">${link(s.url, 'Сайт магазина')}</div>` : ''}
      ${groups.map(([title, items]) => html`<section class="desk-group-v164"><h4>${title}</h4>
        ${title === 'Подключение сайта' ? html`<p class="small muted">${s.token_prefix ? 'Ключ: ' + s.token_prefix + '…' : 'Ключ нужен, чтобы сайт сам передавал товары и остатки.'} Никому его не показывай.</p>` : ''}
        <div class="g-set-list">${title === 'Подключение сайта' ? link('./guide/shop-api/', 'Инструкция') : ''}${items.map(([name, fn, , need]) => line(`data-action="desk-tool" data-fn="${fn}" data-id="${s.id}"`, label(s, name, fn), need > s.level ? (need === 2 ? 'тариф «Для бизнеса»' : 'PRO') : STATE[fn]?.(s)))}</div></section>`)}
      ${s.role < OWNER ? html`<p class="small muted">Личная переписка владельца тебе не видна. Остальные настройки меняет владелец.</p>` : ''}</details>`;
  }
  function stores(focus) {
    return growthView('Мой магазин', () => gimmiCore.rpc('gimmi_seller_desk'), d => {
      growthShops = d.shops.filter(s => s.role === OWNER); // окно «Настройки магазина» берёт данные отсюда
      const list = d.shops, one = list.length === 1;
      return html`${invites(d.invites)}${list.map((s, i) => shopCard(s, one || (focus ? s.id === focus : !i)))}
        ${list.length ? '' : html`<p>Подключи магазин — и сможешь загрузить товары и готовить предложения из каталога.</p>`}
        ${list.length ? '' : html`<button type="button" class="btn block" data-action="desk-tool" data-fn="editGrowthShop">Подключить свой магазин</button>`}
        <div class="g-set-list">${list.length ? line('data-action="desk-tool" data-fn="editGrowthShop"', 'Подключить ещё один магазин') : ''}${paidSaleV164() ? line('data-action="desk-tool" data-fn="openBusinessPlans"', 'Тарифы', 'твой: ' + (PLANS[d.level] || PLANS[0])) : ''}${paidSaleV164() || d.level ? line('data-action="desk-tool" data-fn="openManufacturerReport"', 'Отчёт для производителя', d.level ? '' : 'PRO') : ''}</div>
        <p class="small muted">Оплата не подключена, деньги не списываются.</p>`.toString();
    });
  }

  /* ---------- «Настройки» кабинета ---------- */
  const TILES = [
    ['bell', 'Подписки', 'openSubsV164', () => subscriptions.filter(s => s.enabled).length], ['edit', 'Шаблоны', 'openReplyTemplates', d => d.templates], ['chart', 'Статистика', 'openSellerStatistics'],
    ['people', 'Команда', 'team', d => d.shops.reduce((n, s) => n + (s.team || 0), 0)], ['clock', 'Торги', 'openMyAuctions', d => d.auctions], ['gift', 'Скидки', 'openPrivateQuotes', d => d.quotes],
    ['pin', 'Карта спроса', 'openDemandMap'], ['store', 'Табличка на кассу', 'openPointSigns', d => d.signs], ['shield', 'Проверка', 'openBusinessVerification', d => ({ pending: 'ждёт', verified: 'есть', rejected: 'отказ', revoked: 'снята' })[d.check] || '']
  ];
  const GROUPS = ['🎯 Продажи', '🏪 Магазин', '📊 Аналитика', '📣 Продвижение', '⭐ Тарифы'];
  let desk = null; // последний ответ сервера: плитки рисуются сразу, числа — когда придут
  const tiles = d => html`${TILES.filter(t => t[2] !== 'team' || paidSaleV164() || d?.shops.some(s => s.level >= 2)).map(([icon, name, fn, value]) => { const n = d && value ? value(d) : ''; return html`<button type="button" class="desk-tile-v164" data-action="desk-tile" data-fn="${fn}"><span>${html.raw(uiIcon(icon, 'only'))}${n ? html`<i>${n}</i>` : ''}</span>${name}</button>`; })}`;
  const shopRow = d => !d ? html`<p class="small muted" role="status">Загружаем магазин…</p>` : html`${invites(d.invites)}${d.shops.length
    ? d.shops.map(s => html`<button type="button" class="desk-shop-v164" data-action="desk-shop" data-id="${s.id}">${html.raw(uiIcon('store', 'only'))}<span><b>${s.name}</b><small>${facts(s)}</small></span><span aria-hidden="true">›</span></button>`)
    : html`<button type="button" class="desk-shop-v164" data-action="desk-shop">${html.raw(uiIcon('store', 'only'))}<span><b>Подключить магазин</b><small>Товары и загрузка файлом</small></span><span aria-hidden="true">›</span></button>`}`;
  function open() {
    if (!requireAuth()) return;
    enterViewV50('seller-desk', open);
    const t = profilePartsV36((name, action) => `<button class="btn ghost block" data-on-click="${action}">${name}</button>`);
    const groups = [...t.content.querySelectorAll('.profile-group')].filter(g => GROUPS.includes(g.querySelector('summary').dataset.profileGroup));
    const actor = user.id, mine = desk?.actor === actor ? desk.data : null, total = groups.reduce((n, g) => n + g.querySelectorAll('.profile-menu-grid>*').length, 1);
    modal({
      title: 'Кабинет продавца',
      body: html`<section data-workspace-private class="desk-v164"><nav class="seller-tabs-v157" aria-label="Разделы кабинета продавца"><button type="button" data-action="seller-tab-v157" data-tab="demand" aria-label="Спрос для меня">Спрос</button><button type="button" data-action="seller-tab-v157" data-tab="offers" aria-label="Мои предложения">Предложения</button><button type="button" data-action="seller-tab-v157" data-tab="settings" aria-current="page">Настройки</button></nav>
        <button type="button" class="btn ghost block" data-action="seller-absence-open">Меня не будет до…</button><div class="desk-v164" data-desk-shop>${shopRow(mine)}</div>
        <div class="desk-tiles-v164" data-desk-tiles>${tiles(mine)}</div>
        <details class="desk-all-v164"><summary>Все инструменты · ${total}</summary>${html.raw(groups.map(g => g.outerHTML).join(''))}<button type="button" class="btn ghost block" data-action="desk-who">Как тебя видят покупатели: имя, город, кто продаёт</button></details>
        <button type="button" class="desk-soon-v164" data-biz-open-v151><span>Интеграции: 1С, МойСклад, amoCRM, Битрикс24</span><span class="g-badge">Скоро</span></button></section>`.toString()
    });
    const host = document.querySelector('#modal [data-desk-shop]'), grid = document.querySelector('#modal [data-desk-tiles]');
    gimmiCore.rpc('gimmi_seller_desk').then(data => {
      if (user?.id !== actor || !host?.isConnected) return;
      desk = { actor, data };
      host.innerHTML = shopRow(data).toString(); grid.innerHTML = tiles(data).toString();
    }).catch(e => {
      report('desk', 'seller-desk-v164', e);
      if (host?.isConnected && !mine) host.innerHTML = html`<button type="button" class="desk-shop-v164" data-action="desk-shop">${html.raw(uiIcon('store', 'only'))}<span><b>Мой магазин</b><small>Не удалось загрузить сводку — открой, чтобы попробовать ещё раз</small></span><span aria-hidden="true">›</span></button>`.toString();
    });
  }
  /* «Команда» одним нажатием: один магазин — сразу он, несколько — выбрать, ни одного — объяснить и предложить подключить. */
  function team() {
    const list = (desk?.actor === user?.id && desk.data.shops || []).filter(s => s.active);
    if (list.length === 1) return openShopTeam(list[0].id);
    if (!list.length) return stores();
    modal({ title: 'Команда', body: html`<section data-workspace-private class="desk-v164"><p>В каком магазине?</p>${list.map(s => html`<button type="button" class="desk-shop-v164" data-action="desk-tool" data-fn="openShopTeam" data-id="${s.id}">${html.raw(uiIcon('people', 'only'))}<span><b>${s.name}</b><small>${ROLES[s.role]}</small></span><span aria-hidden="true">›</span></button>`)}</section>`.toString() });
  }
  const run = { team, openSubsV164: async () => { await openSellerMatches(); $('subscriptionsList')?.previousElementSibling?.scrollIntoView({ block: 'start' }); } };
  actions.on('desk-shop', el => stores(el.dataset.id));
  actions.on('desk-tile', el => (run[el.dataset.fn] || window[el.dataset.fn])());
  actions.on('desk-tool', el => el.dataset.id ? window[el.dataset.fn](el.dataset.id, el) : window[el.dataset.fn]());
  actions.on('desk-invite', async el => {
    const actor = user?.id; if (!actor || el.disabled) return; el.disabled = true;
    try {
      await gimmiCore.rpc('gimmi_team', { p_action: 'accept', p_data: { shop_id: el.dataset.shop, accept: !!el.dataset.accept, never: !!el.dataset.never } });
      if (user?.id !== actor) return;
      toast(el.dataset.accept ? 'Готово' : el.dataset.never ? 'Этот магазин больше не сможет тебя пригласить' : 'Ты отказался. Снова позвать смогут не раньше чем через 30 дней'); stores(el.dataset.shop);
    } catch (e) { if (user?.id === actor) toast(workspaceError(e)); } finally { el.disabled = false; }
  });

  /* ---------- Имя, город и тип продавца (sellers-v100.js, Гимми 101): больше не стоит на пути, но доступно здесь ---------- */
  function who() {
    enterViewV50('seller-who', who);
    /* п. 570: имя, которое поставил сайт («Покупатель 4821», раньше — начало почты), не предлагаем: пусть человек напишет своё */
    const business = profile?.seller_type === 'business', now = String(profile?.display_name || '').trim();
    const name = /^Покупатель \d{4}$/.test(now) || now === String(user?.email || '').split('@')[0] ? '' : now;
    modal({
      title: 'Как тебя видят покупатели',
      body: html`<form class="seller-form-v101" data-action-submit="desk-who-save" novalidate>
<div class="fieldset" role="radiogroup" aria-label="Кто продаёт"><span class="fieldlabel">Кто продаёт</span><div class="seller-type-v101">
<label><input type="radio" name="seller_type" value="individual" ${business ? '' : 'checked'}><span><b>Частное лицо</b><small>Продаю сам или под заказ</small></span></label>
<label><input type="radio" name="seller_type" value="business" ${business ? 'checked' : ''}><span><b>Магазин или компания</b><small>Продаю от имени бизнеса</small></span></label></div></div>
<div class="fieldset"><label class="fieldlabel" for="sellerNameV101">Имя или название</label><input class="field" id="sellerNameV101" name="name" maxlength="60" required autocomplete="organization" placeholder="Например, Мебель на заказ" value="${name}"></div>
<div class="fieldset"><label class="fieldlabel" for="sellerCityV101">Город</label><input class="field" id="sellerCityV101" name="city" maxlength="100" autocomplete="address-level2" placeholder="Например, Екатеринбург" value="${profile?.city || ''}"><p class="small muted">Можно оставить пустым, если работаешь по всей России.</p></div>
<p class="small seller-error-v101" role="alert" hidden></p><button class="btn block" type="submit" data-main-action-v51>Сохранить</button></form>`.toString()
    });
  }
  actions.on('desk-who', who);
  actions.on('desk-who-save', async (form, event) => {
    event.preventDefault();
    const button = form.querySelector('[type=submit]'), alert = form.querySelector('.seller-error-v101'), data = new FormData(form), actor = user?.id;
    const name = String(data.get('name') || '').trim(), fail = text => { alert.textContent = text; alert.hidden = false; };
    alert.hidden = true;
    if (name.length < 2) { fail('Укажи имя или название — не короче двух символов.'); return form.elements.name.focus(); }
    if (!actor || button.disabled) return;
    button.disabled = true;
    try {
      if (!(await sellerStatus164.nameOk(name))) return; // п. 573: новое имя скроет значок проверки — сначала вопрос
      const { error } = await db.from('profiles').update({ display_name: name, city: String(data.get('city') || '').trim(), seller_type: data.get('seller_type') === 'business' ? 'business' : 'individual' }).eq('id', actor);
      if (error) throw error;
      if (user?.id !== actor) return;
      const same = gimmiCore.same(); // п. 715
      toast('Сохранено'); await refreshAll(); if (same()) open();
    } catch (e) { if (form.isConnected) fail('Не удалось сохранить: ' + gimmiCore.humanError(e)); } finally { button.disabled = false; }
  });
  document.addEventListener('gimmi:account', () => { desk = null; });
  window.gimmiDeskV164 = { open, stores };
})();
