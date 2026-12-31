// ГИММИ 164.3.70 (аудит, п. 238): одна страница «Тарифы» — «Бесплатно», «PRO для продавца», «Для бизнеса» и подписка покупателя.
// Подгружается при открытии (openBusinessPlans в business-tools.js). В списках — только то, что сервер на самом деле открывает
// на этом уровне. 164.3.88 (аудит, п. 241): при включённой продаже PRO (s.pro_sale, флаг seller_pro_sale) вместо заявки —
// покупка на 30 дней, а плашка «ничего не продаёт» (Соглашение, п. 4.4) уходит.
(() => {
  const H = gimmiCore.html;
  gimmiCore.style(
    'tariffs-v164',
    `
    .tariffs-v164,.tariffs-v164 .g-card{display:grid;gap:12px;align-content:start}
    .tariffs-v164 :is(p,ul,h3){margin:0}
    .tariffs-grid-v164{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px}
    .tariffs-grid-v164>.g-card{grid-template-rows:auto auto 1fr}
    .tariffs-head-v164{min-height:24px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}
    .tariffs-price-v164 b{font-size:var(--fs-22);font-weight:var(--fw-bold)}
    .tariffs-list-v164{display:grid;gap:8px;align-content:start;padding:0;list-style:none;font-size:var(--fs-14);line-height:var(--lh-text)}
    .tariffs-list-v164 li{position:relative;padding-left:20px}
    .tariffs-list-v164 li::before{content:"";position:absolute;left:2px;top:.35em;width:5px;height:10px;border:solid var(--g-green);border-width:0 2px 2px 0;transform:rotate(45deg)}
    .tariffs-ask-v164 summary{list-style:none}
    .tariffs-ask-v164 summary::-webkit-details-marker{display:none}
    .tariffs-ask-v164[open]{display:grid;gap:10px}
    .tariffs-ask-v164 textarea{width:100%;min-height:88px}
    .tariffs-tools-v164{display:grid;gap:8px}
    @media(min-width:760px){#modal:has(.tariffs-v164){max-width:880px}}
  `,
    'screens'
  );
  const day = (value, timeZone) => new Date(value).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone }).replace(/\s*г\.$/, '');
  const PLANS = [
    {
      name: 'Бесплатно',
      list: s => [
        'Желания, предложения, чат и сделки',
        s.quota.plan === 'free'
          ? s.quota.limit + ' публикаций в месяц — желания и совместные покупки вместе'
          : 'Публикация желаний и совместных покупок',
        'Подписки на новые желания и уведомления',
        'Каталог магазина и загрузка товаров из файла'
      ]
    },
    {
      key: 'pro',
      name: 'PRO для продавца',
      ask: 'Оставить заявку',
      hint: 'Что продаёшь и что из списка нужно в первую очередь',
      list: () => [
        'Всё, что есть бесплатно',
        'Аналитика спроса за 30 дней',
        'Умные оповещения о самых подходящих желаниях',
        'Витрина магазина: свой адрес, описание и цвет',
        'Слежение за новыми желаниями по городу и бюджету',
        'Черновики ответов по товарам из каталога — до 20 в день',
        'Предложения постоянным покупателям',
        'Отчёт о спросе по категориям и месяцам'
      ]
    },
    {
      key: 'business',
      name: 'Для бизнеса',
      ask: 'Обсудить условия',
      hint: 'Сколько магазинов и сотрудников, какие задачи нужно решить',
      list: () => [
        'Всё, что есть в PRO',
        'Команда магазина — до 20 сотрудников',
        'Ответственные за желания и сделки',
        'Заявки покупателей, которые разрешили с ними связаться',
        'Черновики ответов — до 100 в день'
      ]
    }
  ];
  const button = (action, label, look = 'secondary', data = '') =>
    H`<button type="button" class="g-btn g-btn--${look} g-btn--block" data-action="${action}" data-value="${data}">${label}</button>`;
  const tool = (fn, label) => button('tariffs-open', label, 'secondary', fn);

  function foot(plan, level, s) {
    const buy = plan.key === 'pro' && s.pro_sale;
    if (level && s.level === level)
      return H`${buy ? button('tariffs-pro', 'Продлить на 30 дней', 'primary') : ''}
        <p class="g-card__meta">${s.until ? 'Действует до ' + day(s.until) + '. Автопродления нет.' : ''}</p>
        <div class="tariffs-tools-v164">${tool('openBusinessHub', 'Инструменты магазина')}${tool('openProDemandAnalyticsV191', 'Аналитика спроса')}${tool('openProSmartAlertsV192', 'Умные оповещения')}${tool('openManufacturerReport', 'Отчёт о спросе')}</div>`;
    if (!level || s.level > level) return '';
    if (buy) return H`${button('tariffs-pro', 'Подключить за ' + money(s.pro_price), 'primary')}<p class="g-card__meta">На 30 дней, без автопродления. Включится сразу после оплаты.</p>`;
    if (s.request?.plan === plan.key)
      return H`<div class="g-banner" role="status">Заявка отправлена ${day(s.request.created_at)}. Владелец площадки её рассмотрит, решение появится на этой странице.</div>${button('tariffs-cancel', 'Отозвать заявку', 'ghost')}`;
    if (s.request) return H`<p class="g-card__meta">Сначала дождись ответа на заявку «${PLANS.find(p => p.key === s.request.plan).name}» или отзови её.</p>`;
    return H`<details class="tariffs-ask-v164"><summary class="g-btn g-btn--${level === s.level + 1 ? 'primary' : 'secondary'} g-btn--block">${plan.ask}</summary><label><span class="fieldlabel">Комментарий — по желанию</span><textarea class="field" maxlength="500" placeholder="${plan.hint}"></textarea></label>${button('tariffs-ask', 'Отправить заявку', 'primary', plan.key)}<p class="g-card__meta">Заявка бесплатна и ни к чему не обязывает.</p></details>`;
  }
  function card(plan, level, s) {
    const price = !level
      ? H`<b>0 ₽</b>`
      : plan.key === 'pro'
        ? H`<b>${money(s.pro_price)}</b> за 30 дней`
        : H`<b>По запросу</b>`;
    return H`<article class="g-card" data-plan="${plan.key || 'free'}"><div class="tariffs-head-v164"><h3 class="g-card__title">${plan.name}</h3>${s.level === level ? H`<span class="g-badge">Твой тариф</span>` : ''}</div><p class="tariffs-price-v164">${price}</p><ul class="tariffs-list-v164">${plan.list(s).map(text => H`<li>${text}</li>`)}</ul>${foot(plan, level, s)}</article>`;
  }
  function buyer(s) {
    const left = Number(s.quota.remaining) || 0,
      paid = s.quota.plan === 'paid',
      active = paid && left > 0;
    const advice = active
      ? ''
      : !paid && left > 0
        ? 'Сейчас подписка не нужна: пока она действует, бесплатные публикации не расходуются и не добавляются к ней.'
        : 'Подойдёт, если публикации нужны раньше, чем обновится бесплатный лимит.';
    return H`<section class="g-card" id="tariffsBuyerV164" aria-labelledby="tariffsBuyerTitleV164"><h3 class="g-card__title" id="tariffsBuyerTitleV164">${paidSaleV164() ? 'Подписка покупателя' : 'Лимит публикаций'}</h3><p>${paid ? 'По подписке осталось' : 'Осталось'} <b>${left} из ${s.quota.limit}</b> ${paid ? 'публикаций. Действует до' : 'бесплатных публикаций. Лимит обновится'} ${day(s.quota.period_end, 'Asia/Yekaterinburg')}.</p>${
      paidSaleV164() && s.buyer?.enabled
        ? H`<p class="tariffs-price-v164"><b>${money(s.buyer.price_minor / 100)}</b> · 25 публикаций на 30 дней</p><p class="small muted">${advice} Срок идёт с подключения, автопродления нет, неиспользованные публикации не переносятся.</p>${active ? '' : button('tariffs-buyer', 'Оставить заявку на подписку', left > 0 ? 'secondary' : 'primary')}`
        : ''
    }</section>`;
  }
  const orders = s =>
    s.orders.length
      ? H`<section class="g-card" id="tariffsOrdersV164"><h3 class="g-card__title">Мои заказы</h3>${s.orders.map(
          o =>
            H`<div class="tariffs-head-v164"><div><b>${o.title || 'Заказ'}</b><p class="g-card__meta">${tariffStatusesV35[o.status] || o.status} · ${day(o.created_at)}${o.amount_minor ? ' · ' + money(o.amount_minor / 100) : ''}${o.test ? ' · тестовая оплата' : ''}</p></div><button type="button" class="g-btn g-btn--secondary g-btn--s" data-action="tariffs-order" data-value="${o.id}">Открыть заказ</button></div>`
        )}</section>`
      : '';
  const owner = s =>
    s.owner
      ? H`<section class="g-card"><h3 class="g-card__title">Для владельца площадки</h3><div class="tariffs-tools-v164">${tool('openPlanRequests', 'Заявки на PRO и бизнес')}${tool('openTariffOwnerV35', 'Цены и заказы')}${tool('openTariffBuilderV35', 'Набор для индивидуального договора')}${button('tariffs-test', 'Тестовый PRO на 7 дней — себе', 'ghost')}</div></section>`
      : '';
  const paused = s => H`<div class="tariffs-v164"><div class="g-banner">Сейчас доступные услуги площадки бесплатны. Новые платные услуги не подключаются.</div>${buyer(s)}${s.level ? H`<section class="g-card"><h3>Текущий доступ</h3>${foot(PLANS[s.level], s.level, {...s,pro_sale:false})}</section>` : ''}${s.request ? H`<section class="g-card"><h3>Ранее поданная заявка</h3><p>Заявка отправлена ${day(s.request.created_at)}.</p>${button('tariffs-cancel','Отозвать заявку','ghost')}</section>` : ''}${orders(s)}${s.history ? button('tariffs-open','История доступа','ghost','openLicenseHistory') : ''}${owner(s)}</div>`;
  const page = s => !paidSaleV164() ? String(paused(s)) :
    String(
      H`<div class="tariffs-v164">${s.pro_sale ? '' : H`<div class="g-banner">Сейчас площадка ничего не продаёт: оплата не подключена и деньги не списываются. Цены предварительные.</div>`}
        <div class="tariffs-grid-v164">${PLANS.map((plan, level) => card(plan, level, s))}</div>${buyer(s)}${orders(s)}${s.history ? button('tariffs-open', 'История доступа PRO', 'ghost', 'openLicenseHistory') : ''}${owner(s)}</div>`
    );

  async function load() {
    const { data, error } = await db.rpc('gimmi_tariffs', { p_action: 'page' });
    if (error) throw error;
    if (data.orders.length) await gimmiCore.lazy('tariff-builder-v35.js'); // названия состояний заказа
    return data;
  }
  window.gimmiTariffs = async function (part) {
    const view = await growthView(paidSaleV164() ? 'Тарифы' : 'Мои публикации и услуги', load, page);
    if (part === 'buyer') view?.host.querySelector('#tariffsBuyerV164')?.scrollIntoView({ block: 'start' });
    return view;
  };

  const act = (name, work) => gimmiCore.actions.on(name, el => workspaceBusy(el, actor => work(el, actor)));
  /* Открыть можно только экраны из этого списка: имя приходит из разметки. */
  const SCREENS = ['openBusinessHub', 'openProDemandAnalyticsV191', 'openProSmartAlertsV192', 'openManufacturerReport', 'openLicenseHistory', 'openPlanRequests', 'openTariffOwnerV35', 'openTariffBuilderV35'];
  act('tariffs-open', el => SCREENS.includes(el.dataset.value) && window[el.dataset.value]());
  act('tariffs-order', el => openTariffOrderV35(el.dataset.value));
  act('tariffs-ask', async (el, actor) => {
    if (!paidSaleV164()) throw Error('Подключение услуг площадки приостановлено');
    await socialRpc('plan_request', { plan: el.dataset.value, note: el.closest('details').querySelector('textarea').value.trim() });
    if (user?.id !== actor) return;
    toast('Заявка отправлена, деньги не списывались');
    await window.gimmiTariffs();
  });
  act('tariffs-cancel', async (el, actor) => {
    const { error } = await db.rpc('gimmi_tariffs', { p_action: 'cancel' });
    if (error) throw error;
    if (user?.id !== actor) return;
    toast('Заявка отозвана');
    await window.gimmiTariffs();
  });
  act('tariffs-pro', async (el, actor) => {
    if (!paidSaleV164()) throw Error('Подключение услуг площадки приостановлено');
    const { data, error } = await db.rpc('gimmi_tariffs', { p_action: 'pro_order' });
    if (error) throw error;
    await gimmiCore.lazy('tariff-builder-v35.js');
    if (user?.id === actor) await openTariffOrderV35(data.id);
  });
  act('tariffs-buyer', async (el, actor) => {
    if (!paidSaleV164()) throw Error('Подключение услуг площадки приостановлено');
    const data = await buyerRpcV58('order');
    if (user?.id === actor) await openTariffOrderV35(data.id);
  });
  // Перенесено из index.src.html (v19.0): тестовая выдача PRO владельцу. Это не платёж, право проверяет сервер.
  act('tariffs-test', async (el, actor) => {
    if (!(await gimmiCore.ask({ title: 'Выдать твоему аккаунту тестовый PRO на 7 дней? Это не платёж.', input: false, ok: 'Да' }))) return;
    const { error } = await db.rpc('hochu_pro_grant_test_v19', { p_seller_id: actor, p_days: 7 });
    if (error) throw error;
    if (user?.id !== actor) return;
    toast('Тестовый PRO включён');
    await window.gimmiTariffs();
  });
})();
