// Loaded once on first use. Synchronous subroutines stay synchronous once installed.
function openLegacyBusinessPlansV35Impl153() {
  const products = [
    ['Индекс спроса PRO', '990–2 990 ₽/мес.'],
    ['Интеграция магазина', '1 990–7 990 ₽/мес.'],
    ['Автопродавец AI', '1 490–4 990 ₽/мес. + лимиты'],
    ['Квалифицированные заявки', '30–300 ₽ за заявку'],
    ['Регулярные клиенты PRO', '990–2 490 ₽/мес.'],
    ['Спонсируемые предложения', 'от 99 ₽ за кампанию'],
    ['Магазин PRO', '790–2 990 ₽/мес.'],
    ['Расширенный мониторинг', '390–990 ₽/мес.'],
    ['Отчёты для производителей', 'от 4 990 ₽ за отчёт'],
    ['ГИММИ API для бизнеса', 'от 2 990 ₽/мес.'],
    ['Командный кабинет', 'от 1 490 ₽/мес.']
  ];
  return growthView(
    'Тарифы и платные продукты',
    () => socialRpc('plans'),
    s =>
      `<p class="notice">Цены ниже — стартовые гипотезы со скриншотов, а не действующее списание. Оплата и автопродление не подключены. Бесплатные желания, чаты, сделки и ранее доступные инструменты сохраняются.</p><div class="plan-grid">${[
        ['Free', 0, 'Базовый поиск, социальные функции, сделки'],
        ['PRO', 990, 'Расширенная аналитика, ИИ-попытки, витрина, мониторинг'],
        ['Business', 3990, 'Команда, квалифицированные заявки, бизнес-аналитика API']
      ]
        .map(
          ([name, price, body], i) =>
            `<article class="card"><h3>${name}</h3><b>${money(price)}${price ? '/мес.' : ''}</b><p>${esc(body)}</p>${s.level === i ? '<span class="chip green">Твой доступ</span>' : ''}</article>`
        )
        .join(
          ''
        )}</div><form onsubmit="socialMutate(event,'plan_request',f=>({plan:f.get('plan'),note:f.get('note')}),()=>{toast('Запрос отправлен владельцу площадки, деньги не списывались');openBusinessHub()})"><select class="field" name="plan"><option value="pro">Запросить PRO</option><option value="business">Запросить Business</option></select>${growthField('Пожелания к подключению', 'note', 'textarea', 'maxlength="500"')}${growthAlert()}<button class="btn block" type="submit">Запросить доступ без оплаты</button></form><h3>Продукты и ориентиры цен</h3>${products.map(([title, price]) => `<article class="card"><b>${title}</b><p class="small muted">${price} · предложение к согласованию</p></article>`).join('')}`
  );
}
function openPlanRequestsImpl153() {
  return growthView(
    'Запросы тарифов · владелец площадки',
    () => socialRpc('plan_queue'),
    rows =>
      rows
        .map(
          r =>
            `<article class="card"><b>${esc(r.name)} · ${esc(r.plan)}</b><p>${esc(r.note)}</p><form onsubmit="socialMutate(event,'license_grant',f=>({user_id:'${r.user_id}',plan:f.get('plan'),days:Number(f.get('days')),reason:f.get('reason')}),()=>openPlanRequests())"><select class="field" name="plan"><option value="pro">PRO</option><option value="business" ${r.plan === 'business' ? 'selected' : ''}>Business</option><option value="free">Free</option></select>${growthField('Срок доступа, дней', 'days', 'number', 'min="1" max="365" value="7" required')}${growthField('Основание выдачи (не утверждение об оплате)', 'reason', 'textarea', 'minlength="10" maxlength="500" required')}${growthAlert()}<button class="btn block" type="submit">Выдать доступ на срок</button></form></article>`
        )
        .join('') || '<p class="empty">Запросов нет</p>'
  );
}
function openShopTeamImpl153(shop) {
  return growthView(
    'Команда и показатели магазина',
    () => socialRpc('team_get', { shop_id: shop }),
    rows =>
      `<p class="small muted">Наблюдатель читает доступные данные; менеджер ведёт только назначенные заявки. Владелец приглашает и назначает. Конверсия считается по реальному выбору предложения магазина, а не ручной отметке.</p>${rows.map(r => `<article class="card"><b>${esc(r.name)}</b><p>${esc(r.role)} · ${esc(r.status)}</p><p>Назначено ${Number(r.assigned)} · выбрано покупателем ${Number(r.won)} · ${Number(r.assigned) ? Math.round((Number(r.won) / Number(r.assigned)) * 100) + '%' : '—'}</p><button class="btn gray" onclick="socialDo(this,'team_remove',{shop_id:'${shop}',user_id:'${r.user_id}'},()=>openShopTeam('${shop}'))">Удалить из команды</button></article>`).join('')}<form onsubmit="inviteShopMember(event,'${shop}')">${growthField('Ссылка на профиль сотрудника или его ID', 'user', 'text', 'required maxlength="400"')}<select class="field" name="role"><option value="manager">Менеджер</option><option value="viewer">Наблюдатель</option></select>${growthAlert()}<button class="btn block" type="submit">Отправить приглашение</button></form>`
  );
}
function inviteShopMemberImpl153(e, shop) {
  return socialMutate(
    e,
    'team_invite',
    f => {
      const id = String(f.get('user')).match(/[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}/i)?.[0];
      if (!id) throw Error('Нужна ссылка на профиль с ID пользователя');
      return { shop_id: shop, user_id: id, role: f.get('role') };
    },
    () => openShopTeam(shop)
  );
}
function openShopTasksImpl153(shop) {
  return growthView(
    'Заявки и сроки команды',
    () =>
      Promise.all([
        socialRpc('tasks', { shop_id: shop }),
        socialRpc('team_get', { shop_id: shop }),
        socialRpc('shop_requests', { shop_id: shop })
      ]),
    ([tasks, team, requests]) =>
      `${
        tasks
          .map(
            t =>
              `<article class="card"><b>${esc(t.title)}</b><p class="small muted">Срок: ${t.due_at ? esc(new Date(t.due_at).toLocaleString('ru-RU')) : 'не задан'} · первый реальный отклик: ${t.first_response_at ? esc(new Date(t.first_response_at).toLocaleString('ru-RU')) : 'нет'}</p><form onsubmit="socialMutate(event,'task_update',f=>({shop_id:'${shop}',id:'${t.id}',status:f.get('status'),note:f.get('note')}),()=>openShopTasks('${shop}'))"><select class="field" name="status">${[
                ['open', 'В работе'],
                ['draft', 'Черновик готов'],
                ['sent', 'Менеджер отметил отправку'],
                ['closed', 'Закрыто']
              ]
                .map(([v, l]) => `<option value="${v}" ${t.status === v ? 'selected' : ''}>${l}</option>`)
                .join(
                  ''
                )}</select>${growthField('Заметка / подготовленный ответ', 'note', 'textarea', `maxlength="1500"`)}${growthAlert()}<button class="btn ghost block" type="submit">Сохранить задачу</button></form></article>`
          )
          .join('') || '<p class="empty">Назначенных задач нет</p>'
      }<h3>Назначить заявку (владелец)</h3><form onsubmit="socialMutate(event,'task_save',f=>({shop_id:'${shop}',request_id:f.get('request_id'),assignee_id:f.get('assignee_id'),due_at:f.get('due_at')}),()=>openShopTasks('${shop}'))"><select class="field" name="request_id" required>${requests.map(r => `<option value="${r.id}">${esc(r.title)}</option>`).join('')}</select><select class="field" name="assignee_id"><option value="">Не назначена</option>${team
        .filter(t => t.status === 'active' && t.role === 'manager')
        .map(t => `<option value="${t.user_id}">${esc(t.name)}</option>`)
        .join(
          ''
        )}</select>${growthField('Ответить до', 'due_at', 'datetime-local')}${growthAlert()}<button class="btn block" type="submit">Назначить</button></form><p class="small muted">Клиентские сообщения от имени владельца не отправляются автоматически. Заметки — только внутри команды.</p>`
  ).then(view => {
    if (view)
      for (const t of view.data[0]) {
        const form = [...view.host.querySelectorAll('form')].find(f => f.getAttribute('onsubmit')?.includes(t.id));
        if (form) form.elements.note.value = t.note;
      }
  });
}
function openStorefrontSettingsImpl153(shop) {
  return growthView(
    'Магазин PRO · витрина',
    () => socialRpc('storefront_get', { shop_id: shop }),
    s =>
      `<form onsubmit="socialMutate(event,'storefront_save',f=>({shop_id:'${shop}',slug:f.get('slug'),about:f.get('about'),color:f.get('color'),enabled:f.get('enabled')==='on'}),()=>openStorefrontSettings('${shop}'))">${growthField('Адрес витрины (латиница, цифры, дефис)', 'slug', 'text', `pattern="[a-z0-9-]{3,60}" required value="${esc(s.slug || '')}"`)}${growthField('Описание магазина', 'about', 'textarea', 'maxlength="1000"')}${growthField('Фирменный цвет', 'color', 'color', `value="${esc(s.color || '#526f5b')}"`)}<label class="growth-check"><input type="checkbox" name="enabled" ${s.enabled ? 'checked' : ''}> Открыть витрину</label>${growthAlert()}<button class="btn block" type="submit">Сохранить витрину</button></form>${s.slug ? `<button class="btn ghost block" onclick="openPublicStore('${s.slug}')">Посмотреть витрину</button>` : ''}<p class="small muted">Показываются только активные товары с остатками не старше суток. Остаток числом и клиентские данные не раскрываются.</p>`
  ).then(view => {
    if (view) view.host.querySelector('[name=about]').value = view.data.about || '';
  });
}
function openPublicStoreImpl153(slug) {
  return growthView(
    'Витрина магазина',
    () => socialRpc('public_store', { slug }),
    s =>
      s
        ? `<section style="border-top:5px solid ${esc(s.color)}"><h3>${esc(s.name)}</h3><p>${esc(s.city)}</p><p class="qa-text">${esc(s.about)}</p>${growthExternal(s.url, 'Сайт магазина')}${s.items.map(p => `<article class="card"><b>${esc(p.title)}</b><p>${money(p.price)} · ${p.in_stock ? 'В наличии' : 'Нет в наличии'}</p>${growthExternal(p.url, 'Товар в магазине')}</article>`).join('')}</section>`
        : '<p class="empty">Витрина закрыта или доступ закончился</p>'
  );
}
function openBusinessRulesImpl153(shop) {
  return growthView(
    'Правила подбора и мониторинга',
    () => socialRpc('rules_get', { shop_id: shop }),
    s =>
      `<p class="notice small">Мониторинг новых желаний работает на сервере. В приложении уведомление видно при обновлении колокольчика. Системный push не подключён. Автоподбор раз в 5–15 минут готовит только черновики по разрешённым желаниям и актуальному каталогу; сообщений покупателю сам не отправляет.</p><form onsubmit="socialMutate(event,'rules_save',f=>({shop_id:'${shop}',auto_drafts:f.get('auto_drafts')==='on',monitor:f.get('monitor')==='on',min_budget:f.get('min_budget'),max_budget:f.get('max_budget'),deadline_days:Number(f.get('deadline_days'))}),()=>openBusinessRules('${shop}'))"><label class="growth-check"><input type="checkbox" name="auto_drafts" ${s.auto_drafts ? 'checked' : ''}> Автоматически готовить черновики</label><label class="growth-check"><input type="checkbox" name="monitor" ${s.monitor ? 'checked' : ''}> Расширенный мониторинг</label>${growthField('Бюджет от', 'min_budget', 'number', `min="0" value="${esc(s.min_budget ?? '')}"`)}${growthField('Бюджет до', 'max_budget', 'number', `min="0" value="${esc(s.max_budget ?? '')}"`)}${growthField('Срок покупки до, дней', 'deadline_days', 'number', `min="1" max="90" value="${Number(s.deadline_days) || 30}" required`)}${growthAlert()}<button class="btn block" type="submit">Сохранить правила</button></form><button class="btn ghost block" onclick="openCatalogQuotes('${shop}')">Проверить подготовленные предложения</button>`
  );
}
function openAiSellerImpl153(shop) {
  return growthView(
    'Автопродавец AI · подготовка ответа',
    () => socialRpc('shop_requests', { shop_id: shop }),
    rows =>
      `<p class="notice small">ИИ сопоставляет актуальные товары и готовит текст. Нужны PRO/Business и отдельное согласие покупателя на ИИ-подбор. Данные передаются внешней модели без контактов. Любой текст требует проверки человеком; сообщения автоматически не отправляются. До 20 попыток в день на PRO-магазин и 100 на Business.</p><form onsubmit="prepareAiReply(event,'${shop}')"><select class="field" name="request_id" required>${rows.map(r => `<option value="${r.id}">${esc(r.title)}</option>`).join('')}</select><label class="growth-check"><input type="checkbox" required> Запускаю внешнюю ИИ-обработку и проверю ответ перед отправкой</label>${growthAlert()}<button class="btn block" type="submit">Подготовить ответ</button></form><div id="aiReplyResult"></div>`
  );
}
function prepareAiReplyImpl153(e, shop) {
  return workspaceAction(e, async (actor, form) => {
    const { data, error } = await db.functions.invoke('hochu-sales-ai-v27', {
      body: { shop_id: shop, request_id: new FormData(form).get('request_id') }
    });
    if (error) throw error;
    if (user?.id !== actor || !form.isConnected) return;
    const host = $('aiReplyResult');
    host.innerHTML = `<h3>${data.mode === 'ai' ? 'ИИ-черновик' : 'Черновик по каталогу, без ИИ'}</h3><p class="small muted">${esc(data.notice || 'Проверь наличие, условия и формулировки.')}</p><textarea class="field" id="aiReplyText" maxlength="1500"></textarea><p class="small muted">Этот текст ещё никому не отправлен. Его можно использовать в задаче менеджера или предложении.</p>`;
    $('aiReplyText').value = data.text;
  });
}
function openQualifiedLeadsImpl153(shop) {
  return growthView(
    'Квалифицированные заявки',
    () => socialRpc('leads', { shop_id: shop }),
    rows =>
      `<p class="notice small">Заявки соответствуют городу и бюджету правил и имеют срок покупки, указанный покупателем. Запрос доступа расходует квоту, не списывает деньги: биллинг не подключён. Контакт откроется только после отдельного согласия покупателя именно этому магазину.</p>${rows.map(r => `<article class="card"><b>${esc(r.title)}</b><p>${esc(r.city)} · ${money(r.budget)} · до ${esc(r.deadline)}</p>${r.contact ? `<p class="qa-text">Контакт, указанный покупателем: ${esc(r.contact)}</p><p class="small muted">Не означает подтверждение телефона.</p>` : `<p class="small muted">${r.contact_status === 'pending' ? 'Ожидает согласия покупателя' : r.contact_status === 'declined' ? 'Покупатель отказал в контакте' : 'Контакт закрыт'}</p>`}${!r.contact_status ? `<button class="btn ghost" onclick="socialDo(this,'lead_unlock',{shop_id:'${shop}',request_id:'${r.id}'},()=>openQualifiedLeads('${shop}'))">Запросить доступ и согласие</button>` : ''}<button class="btn ghost" onclick="growthOpenRequest('${r.id}')">Посмотреть публичное желание</button></article>`).join('') || '<p class="empty">Квалифицированных заявок по правилам нет</p>'}`
  );
}
function openBuyerQualificationImpl153(id) {
  if (user) enterViewV50('qualification:' + id, () => openBuyerQualification(id));
  return growthView(
    'Срок покупки и согласия',
    () => socialRpc('qualification_get', { request_id: id }),
    q =>
      `<form onsubmit="socialMutate(event,'qualification_set',f=>({request_id:'${id}',deadline:f.get('deadline'),leads_enabled:f.get('leads_enabled')==='on',ai_enabled:f.get('ai_enabled')==='on',contact:f.get('contact')}),()=>{toast('Согласия сохранены');openBuyerQualification('${id}')} )">${growthField('Когда планирую купить', 'deadline', 'date', `value="${esc(q.deadline || '')}"`)}<label class="growth-check"><input type="checkbox" name="leads_enabled" ${q.leads_enabled ? 'checked' : ''}> Разрешить квалифицированный подбор магазинам</label><label class="growth-check"><input type="checkbox" name="ai_enabled" ${q.ai_enabled ? 'checked' : ''}> Разрешить ИИ-подбор по публичному описанию без контактных данных</label>${growthField('Контакт для отдельных одобренных магазинов (необязательно)', 'contact', 'text', `maxlength="150" value="${esc(q.contact || '')}"`)}<p class="small muted">Контакт не публикуется. Входящие запросы нужно подтверждать отдельно. Для API-подбора также включи согласие на магазины в настройках желания.</p>${growthAlert()}<button class="btn block" type="submit">Сохранить</button></form><details class="sharing-options-v49"><summary>Дополнительный доступ магазинов</summary><p class="small muted">Здесь можно изменить или отозвать доступ к публичному желанию независимо от торгов.</p><button type="button" class="btn ghost block" onclick="openRequestSharing('${id}')">Настроить доступ и район</button></details>`
  );
}
function openContactInboxImpl153() {
  return growthView(
    'Запросы магазинов на контакт',
    () => socialRpc('contact_inbox'),
    rows =>
      rows
        .map(
          r =>
            `<article class="card"><b>${esc(r.shop_name)}</b><p>${esc(r.title)}</p><p class="small muted">${esc(r.contact_status)}</p><button class="btn" onclick="socialDo(this,'contact_review',{shop_id:'${r.shop_id}',request_id:'${r.request_id}',approve:true},()=>openContactInbox())">Разрешить мой указанный контакт</button><button class="btn gray" onclick="socialDo(this,'contact_review',{shop_id:'${r.shop_id}',request_id:'${r.request_id}',approve:false},()=>openContactInbox())">Отказать / отозвать</button></article>`
        )
        .join('') || '<p class="empty">Запросов нет</p>'
  );
}
function openRecurringPurchasesImpl153() {
  return growthView(
    'ГИММИ постоянно · регулярные покупки',
    () => Promise.all([socialRpc('recurring_list'), socialRpc('repeat_shops'), socialRpc('recurring_offers')]),
    ([rows, shops, offers]) =>
      `<p class="small muted">Напоминания приходят внутри сайта. Новое желание и заказ не создаются автоматически. При выборе магазина ты добровольно делишься с ним этим графиком, без контактов.</p>${rows.map(r => `<article class="card"><b>${esc(r.title)}</b><p>${money(r.budget)} · каждые ${Number(r.interval_days)} дн. · ${esc(new Date(r.next_at).toLocaleString('ru-RU'))}</p><button class="btn gray" onclick="socialDo(this,'recurring_delete',{id:'${r.id}'},()=>openRecurringPurchases())">Удалить график</button><button class="btn ghost" data-repeat-new="${r.id}">Создать желание сейчас</button></article>`).join('')}<h3>Предложения к повторной покупке</h3>${offers.map(o => `<article class="card"><b>${esc(o.title)}</b><p>${esc(o.shop_name)} · ${money(o.price)}</p><p class="qa-text">${esc(o.body)}</p><button class="btn ghost" data-repeat-offer="${o.id}">Подготовить новое желание</button></article>`).join('') || '<p class="empty">Предложений пока нет</p>'}<h3>Новый график</h3><form onsubmit="socialMutate(event,'recurring_save',f=>({title:f.get('title'),category:f.get('category'),city:f.get('city'),budget:f.get('budget'),interval_days:Number(f.get('interval_days')),next_at:f.get('next_at'),shop_id:f.get('shop_id')}),()=>openRecurringPurchases())">${growthField('Что покупаю регулярно', 'title', 'text', 'minlength="4" maxlength="120" required')}<select class="field" name="category">${categoryTree.map(([, name]) => `<option>${esc(name)}</option>`).join('')}</select>${growthField('Город', 'city', 'text', 'maxlength="100" required')}${growthField('Бюджет', 'budget', 'number', 'min="1" max="1000000000" required')}${growthField('Период, дней', 'interval_days', 'number', 'min="1" max="365" value="30" required')}${growthField('Следующая покупка', 'next_at', 'datetime-local', 'required')}<select class="field" name="shop_id"><option value="">Только личные напоминания, магазину не передавать</option>${shops.map(s => `<option value="${s.id}">${esc(s.name)} · поделиться графиком</option>`).join('')}</select>${growthAlert()}<button class="btn block" type="submit">Сохранить график</button></form>`
  ).then(view => {
    if (!view) return;
    for (const b of view.host.querySelectorAll('[data-repeat-new]'))
      b.onclick = () => {
        const r = view.data[0].find(x => x.id === b.dataset.repeatNew);
        openRequest({ title: r.title, category: r.category, city: r.city, budget: r.budget });
      };
    for (const b of view.host.querySelectorAll('[data-repeat-offer]'))
      b.onclick = () => {
        const o = view.data[2].find(x => x.id === b.dataset.repeatOffer),
          r = view.data[0].find(x => x.id === o.recurring_id);
        openRequest({
          title: r?.title || o.title,
          category: r?.category || 'Другое',
          city: r?.city || profile?.city || '',
          budget: o.price
        });
      };
  });
}
function openRecurringCustomersImpl153(shop) {
  return growthView(
    'Постоянные клиенты PRO',
    () =>
      Promise.all([socialRpc('recurring_customers', { shop_id: shop }), socialRpc('catalog_items', { shop_id: shop })]),
    ([rows, products]) =>
      `<p class="small muted">Здесь только графики, которыми покупатель поделился именно с твоим магазином. Повторное предложение придёт внутри ГИММИ, без автоматического списания и заказа.</p>${
        rows
          .map(
            r =>
              `<article class="card"><b>${esc(r.title)}</b><p>${esc(r.buyer_name)} · ${esc(r.city)} · ${money(r.budget)} · ${esc(new Date(r.next_at).toLocaleString('ru-RU'))}</p><form onsubmit="socialMutate(event,'recurring_offer',f=>({shop_id:'${shop}',recurring_id:'${r.id}',product_id:f.get('product_id'),price:f.get('price'),body:f.get('body')}),()=>{toast('Повторное предложение подготовлено');openRecurringCustomers('${shop}')} )"><select class="field" name="product_id">${products
                .filter(p => p.active && p.stock > 0)
                .map(p => `<option value="${p.id}">${esc(p.title)}</option>`)
                .join(
                  ''
                )}</select>${growthField('Цена предложения', 'price', 'number', `min="1" max="${Number(r.budget)}" step="0.01" required`)}${growthField('Что предлагаете к повторной покупке', 'body', 'textarea', 'minlength="4" maxlength="1000" required')}${growthAlert()}<button class="btn ghost block" type="submit">Предложить покупателю</button></form></article>`
          )
          .join('') || '<p class="empty">Покупатели ещё не поделились графиками с магазином</p>'
      }`
  );
}
function openManufacturerReportImpl153(filters = {}) {
  return growthView(
    'Отчёт для производителей · PRO',
    () => socialRpc('manufacturer_report', filters),
    s => {
      manufacturerReportData = s.items;
      return `<p class="notice small">До 500 обезличенных групп за 365 дней, минимум три покупателя на месяц/город/категорию. Пропуски не означают нулевой спрос. Это данные ГИММИ, а не всего рынка.</p><form onsubmit="event.preventDefault();openManufacturerReport({city:this.elements.city.value.trim(),category:this.elements.category.value})">${growthField('Город', 'city', 'text', `maxlength="100" value="${esc(filters.city || '')}"`)}<select class="field" name="category"><option value="">Все категории</option>${categoryTree.map(([, name]) => `<option ${filters.category === name ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select><button class="btn ghost block" type="submit">Сформировать</button></form><button class="btn block" onclick="downloadManufacturerCSV()">Скачать CSV-отчёт</button>${s.items.map(r => `<article class="card"><b>${esc(r.city)} · ${esc(r.category)}</b><p>${esc(r.month)} · желаний ${Number(r.wishes)} · медианный бюджет ${money(r.median_budget)}</p><p>Без предложения ${Number(r.unanswered)} (${Number(r.unanswered_percent)}%)</p>${r.niche_signal ? '<span class="chip">Сигнал неудовлетворённого спроса внутри площадки</span>' : ''}</article>`).join('') || '<p class="empty">Недостаточно реальных данных для отчёта. Фиктивная сезонность не добавляется.</p>'}`;
    }
  );
}
function downloadManufacturerCSVImpl153() {
  const cells = [
      'month',
      'city',
      'category',
      'wishes',
      'buyers',
      'median_budget',
      'unanswered',
      'unanswered_percent',
      'niche_signal'
    ],
    safe = v =>
      '"' +
      String(v ?? '')
        .replace(/^[=+\-@\t\r]/, "'$&")
        .replaceAll('"', '""') +
      '"';
  const text =
    '\uFEFF' +
    [cells, ...manufacturerReportData.map(r => cells.map(c => r[c]))].map(row => row.map(safe).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'hochu-demand-report.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function openCampaignsImpl153(shop) {
  return growthView(
    'Спонсируемые предложения',
    () => Promise.all([socialRpc('campaigns', { shop_id: shop }), socialRpc('owned_offers', { shop_id: shop })]),
    ([rows, offers]) =>
      `<p class="notice small">Оплата не подключена. Кампания сначала проходит независимую проверку реквизитов и ERID. В приложении она отмечается «Реклама» отдельным блоком; сортировка предложений по цене и качеству не меняется. Получение и регистрация ERID выполняются вне приложения через оператора.</p>${rows.map(c => `<article class="card"><b>${esc(c.title)}</b><p>${esc(c.status)} · до ${esc(new Date(c.ends_at).toLocaleDateString('ru-RU'))}</p><p>Уникальных просмотров по дням: ${Number(c.viewer_days)} · дней с переходом: ${Number(c.clicks)}</p></article>`).join('')}<form onsubmit="socialMutate(event,'campaign_create',f=>({shop_id:'${shop}',offer_id:f.get('offer_id'),title:f.get('title'),body:f.get('body'),advertiser:f.get('advertiser'),inn:f.get('inn'),erid:f.get('erid'),days:Number(f.get('days'))}),()=>openCampaigns('${shop}'))"><select class="field" name="offer_id" required>${offers.map(o => `<option value="${o.id}">${esc(o.title)}</option>`).join('')}</select>${growthField('Заголовок', 'title', 'text', 'minlength="4" maxlength="120" required')}${growthField('Рекламный текст', 'body', 'textarea', 'minlength="4" maxlength="500" required')}${growthField('Рекламодатель', 'advertiser', 'text', 'minlength="4" maxlength="150" required')}${growthField('ИНН рекламодателя', 'inn', 'text', 'pattern="[0-9]{10}([0-9]{2})?" required')}${growthField('ERID, полученный у оператора', 'erid', 'text', 'pattern="[a-zA-Z0-9_-]{5,100}" required')}${growthField('Срок, дней', 'days', 'number', 'min="1" max="14" value="7" required')}${growthAlert()}<button class="btn block" type="submit">Передать кампанию на проверку</button></form>`
  );
}
function openCampaignReviewImpl153() {
  return growthView(
    'Рекламные кампании · проверка',
    () => socialRpc('campaign_queue'),
    rows =>
      rows
        .map(
          c =>
            `<article class="card"><b>${esc(c.title)}</b><p>${esc(c.advertiser)} · ИНН ${esc(c.inn)} · ERID ${esc(c.erid)}</p><p class="qa-text">${esc(c.body)}</p><form onsubmit="socialMutate(event,'campaign_review',f=>({id:'${c.id}',approve:f.get('approve')==='on',note:f.get('note')}),()=>openCampaignReview())"><label class="growth-check"><input type="checkbox" name="approve"> Я проверил рекламодателя, ERID и содержание; одобряю размещение</label>${growthField('Источник и результат проверки', 'note', 'textarea', 'minlength="10" maxlength="500" required')}${growthAlert()}<button class="btn block" type="submit">Сохранить решение</button></form></article>`
        )
        .join('') || '<p class="empty">Кампаний на проверке нет</p>'
  );
}
async function openLicenseHistoryImpl153() {
  try {
    const [plan, events] = await Promise.all([socialRpc('plans'), socialRpc('license_history')]);
    if (!events.length) return openLegacyProHistoryV193();
    return growthView(
      'История PRO / Business',
      () => Promise.resolve({ plan, events }),
      s =>
        `<p class="notice small">Текущий доступ: ${['Free', 'PRO', 'Business'][s.plan.level]}. Это выдача доступа владельцем площадки, а не подтверждение банковской оплаты.</p>${s.events.map(e => `<article class="card"><b>${esc(e.plan)}</b><p>До ${esc(new Date(e.valid_until).toLocaleString('ru-RU'))}</p><p class="qa-text">${esc(e.reason)}</p><p class="small muted">${esc(new Date(e.created_at).toLocaleString('ru-RU'))}</p></article>`).join('')}`
    );
  } catch (e) {
    toast(workspaceError(e));
  }
}
function parseCatalogCSVImpl153(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/)[0],
    sep = first.includes(';') ? ';' : ',',
    rows = [];
  let row = [],
    cell = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === sep && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((c === '\n' || c === '\r') && !quoted) {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some(x => x.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (quoted) throw Error('Незакрытые кавычки CSV');
  row.push(cell);
  if (row.some(x => x.trim())) rows.push(row);
  const aliases = {
    артикул: 'sku',
    название: 'title',
    категория: 'category',
    бренд: 'brand',
    цена: 'price',
    остаток: 'stock',
    ссылка: 'url'
  };
  const headers = (rows.shift() || []).map(x => aliases[x.trim().toLowerCase()] || x.trim().toLowerCase());
  return rows.map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])));
}
function parseCatalogXMLImpl153(text) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error('DTD и сущности XML не поддерживаются');
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw Error('Некорректный XML/YML');
  const categories = new Map(
    [...doc.querySelectorAll('categories category')].map(c => [c.getAttribute('id'), c.textContent.trim()])
  );
  return [...doc.querySelectorAll('offer')].map(o => {
    const get = tag => o.querySelector(tag)?.textContent.trim() || '';
    if (get('currencyId') && !['RUB', 'RUR'].includes(get('currencyId')))
      throw Error('Поддерживаются цены только в рублях');
    return {
      sku: o.getAttribute('id') || get('sku'),
      title: get('name'),
      category: get('category') || categories.get(get('categoryId')) || '',
      brand: get('vendor'),
      price: get('price'),
      stock: get('quantity') || get('stock') || get('count') || (o.getAttribute('available') === 'false' ? '0' : ''),
      url: get('url'),
      active: o.getAttribute('available') !== 'false'
    };
  });
}
function normalizeCatalogRowsImpl153(rows, fallback = '') {
  if (rows.length > 2000) throw Error('До 2000 товаров');
  return rows.map((r, index) => {
    const item = {
      sku: String(r.sku || '').trim(),
      title: String(r.title || '').trim(),
      category: isKnownCategory(r.category) ? r.category : fallback,
      brand: String(r.brand || '').trim(),
      price: Number(
        String(r.price ?? '')
          .replace(/\s/g, '')
          .replace(',', '.')
      ),
      stock: Number(r.stock),
      url: String(r.url || '').trim(),
      active: ![false, 'false', '0'].includes(r.active)
    };
    let url;
    try {
      url = new URL(item.url);
    } catch {
      /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
    }
    if (
      !item.sku ||
      item.sku.length > 80 ||
      item.title.length < 2 ||
      item.title.length > 150 ||
      !isKnownCategory(item.category) ||
      !Number.isFinite(item.price) ||
      item.price < 1 ||
      item.price > 1e9 ||
      item.price !== Math.round(item.price * 100) / 100 ||
      String(r.stock ?? '').trim() === '' ||
      !Number.isInteger(item.stock) ||
      item.stock < 0 ||
      item.stock > 1e6 ||
      url?.protocol !== 'https:' ||
      url.username ||
      url.password
    )
      throw Error(
        'Строка ' + (index + 2) + ': проверь артикул, название, категорию, цену, обязательный остаток и HTTPS-ссылку'
      );
    return item;
  });
}
function openCatalogImportImpl153(shop) {
  window.businessImportPreview = null;
  return growthView(
    'Импорт каталога CSV / XML / YML',
    () => Promise.resolve(null),
    () =>
      `<p class="small muted">Файл обрабатывается в браузере. До 2 МБ и 2000 товаров. Остаток обязателен: выдуманное наличие не подставляется.</p><select id="importFallback" class="field"><option value="">Категории из файла</option>${categoryTree.map(([, name, children]) => [name, ...children].map(c => `<option>${esc(c)}</option>`).join('')).join('')}</select><label class="g-file"><span>Выбрать файл каталога</span><input id="catalogImportFile" type="file" accept=".csv,.xml,.yml,text/csv,application/xml" aria-label="Файл каталога CSV, XML или YML" onchange="previewCatalogImport(this,'${shop}')"><span class="g-file-name" data-g-file-name></span></label><p id="catalogImportStatus" class="small muted"></p><div id="catalogImportPreview"></div><button id="catalogImportSave" class="btn block" disabled onclick="saveCatalogImport('${shop}',this)">Загрузить после просмотра</button>`
  );
}
async function previewCatalogImportImpl153(input, shop) {
  const actor = user?.id,
    file = input.files[0];
  if (!file) return;
  const host = $('catalogImportPreview');
  try {
    if (file.size > 2097152) throw Error('Файл больше 2 МБ');
    const text = await file.text();
    if (user?.id !== actor || !host.isConnected) return;
    const raw = /\.csv$/i.test(file.name) ? parseCatalogCSV(text) : parseCatalogXML(text),
      items = normalizeCatalogRows(raw, $('importFallback').value);
    window.businessImportPreview = { actor, shop, items };
    host.innerHTML = items
      .slice(0, 5)
      .map(
        x =>
          `<article class="card"><b>${esc(x.title)}</b><p>${esc(x.sku)} · ${esc(x.category)} · ${money(x.price)} · остаток ${x.stock}</p></article>`
      )
      .join('');
    $('catalogImportStatus').textContent = 'Готово к загрузке: ' + items.length + '. Показаны первые 5.';
    $('catalogImportSave').disabled = !items.length;
  } catch (e) {
    window.businessImportPreview = null;
    if (host.isConnected) {
      host.textContent = e.message;
      $('catalogImportSave').disabled = true;
    }
  }
}
function saveCatalogImportImpl153(shop, button) {
  return workspaceBusy(button, async actor => {
    const p = window.businessImportPreview;
    if (!p || p.actor !== actor || p.shop !== shop) throw Error('Сначала просмотри файл');
    let count = 0;
    for (let i = 0; i < p.items.length; i += 100) {
      await socialRpc('catalog_import', { shop_id: shop, items: p.items.slice(i, i + 100) });
      count += Math.min(100, p.items.length - i);
      if (user?.id !== actor || !button.isConnected) return;
      $('catalogImportStatus').textContent = 'Загружено ' + count + ' из ' + p.items.length;
    }
    toast('Каталог импортирован');
    window.businessImportPreview = null;
  });
}
function openPrivateQuotesImpl153() {
  return growthView(
    'Закрытые скидки и автоторг',
    () => growthRpc('quotes_list'),
    rows =>
      `<p class="small muted">Условия видят только покупатель и продавец. Они не меняют ставку аукциона. Выбор варианта создаёт обычную сделку с зафиксированной согласованной суммой.</p>${
        rows
          .map(q => {
            const expired = q.status === 'expired' || new Date(q.expires_at) <= new Date(),
              live = ['offered', 'approved'].includes(q.status) && !expired;
            return `<article class="card"><b>${esc(q.title)}</b><p class="small muted">${q.origin === 'discount' ? 'Персональная скидка' : 'Вариант автоторга'} · ${esc(q.seller_name || 'Продавец')}</p><p class="price">${money(q.price)} <small class="muted">вместо ${money(q.base_price)}</small></p><p class="small muted">До ${esc(new Date(q.expires_at).toLocaleString('ru-RU'))} · ${expired ? 'Срок истёк' : { offered: 'Ожидает согласия', approved: 'Обе стороны согласились', selected: 'Выбран', declined: 'Отклонён' }[q.status] || q.status}</p><div class="workspace-actions">${live && !(q.is_buyer ? q.buyer_ok : q.seller_ok) ? `<button class="btn" onclick="growthDo(this,'quote_accept',{quote_id:'${q.id}'},()=>openPrivateQuotes())">Согласен с этой ценой</button>` : ''}${live && q.is_buyer && q.buyer_ok && q.seller_ok ? `<button class="btn" onclick="selectPrivateQuote('${q.id}',this)">Выбрать продавца за ${money(q.price)}</button>` : ''}${live ? `<button class="btn gray" onclick="growthDo(this,'quote_decline',{quote_id:'${q.id}'},()=>openPrivateQuotes())">Отклонить вариант</button>` : ''}${q.deal_id ? `<button class="btn ghost" onclick="openArchivedDeal('${q.deal_id}')">Открыть сделку</button>` : `<button class="btn ghost" onclick="growthOpenRequest('${q.request_id}')">Открыть желание</button>`}</div></article>`;
          })
          .join('') ||
        '<p class="empty">Закрытых предложений пока нет. Настроить автоторг или предложить скидку можно в переписке по предложению.</p>'
      }`
  );
}
function selectPrivateQuoteImpl153(id, button) {
  if (!confirm('Выбрать продавца по согласованной цене? Желание закроется для новых предложений.')) return;
  return growthDo(button, 'quote_select', { quote_id: id }, result => openArchivedDeal(result.deal_id));
}
async function openAutoTradeImpl153(id) {
  const view = await growthView(
    'Автоторг: скрытый предел',
    () => growthRpc('auto_get', { offer_id: id }),
    s =>
      `<p class="small muted">${s.is_buyer ? 'Покупатель задаёт максимальный бюджет' : 'Продавец задаёт минимальную цену'}. Число видишь только ты. Варианты подбираются с шагом 5% исходной цены; точные пределы другой стороны не передаются. Автоторг не делает ставок и не выбирает продавца автоматически.</p><form id="autoTradeForm" onsubmit="growthSubmit(event,'auto_set',f=>({offer_id:'${id}',amount:f.get('amount'),enabled:f.get('enabled')==='on'}),()=>openAutoTrade('${id}'))">${growthField(s.is_buyer ? 'Мой максимум, ₽' : 'Мой минимум, ₽', 'amount', 'number', `min="1" max="1000000000" step="0.01" required value="${esc(s.own_limit ?? '')}"`)}<label class="growth-check"><input type="checkbox" name="enabled" ${s.enabled ? 'checked' : ''}> Включить подбор для меня</label>${growthAlert()}<button class="btn block" type="submit">Сохранить скрытый предел</button></form><div class="workspace-actions"><button class="btn ghost" onclick="computeAutoTrade('${id}',this)">Подобрать взаимовыгодный вариант</button><button class="btn ghost" onclick="openPrivateQuotes()">Мои закрытые предложения</button></div><p class="small muted">Для подбора обе стороны должны включить автоторг. Он работает вне аукционов. Минимум продавца также защищает его ручные ставки от снижения ниже предела.</p>`
  );
  return view;
}
function computeAutoTradeImpl153(id, button) {
  return growthDo(button, 'auto_compute', { offer_id: id }, r => (r.matched ? openPrivateQuotes() : toast(r.message)));
}
function openClosedDiscountImpl153(id) {
  return growthView(
    'Персональная закрытая скидка',
    () => growthRpc('auto_get', { offer_id: id }),
    s =>
      `<p class="small muted">Только покупатель этого желания получит скидку. Она действует вне аукционов. После согласия покупатель отдельно выбирает предложение.</p><form onsubmit="growthSubmit(event,'discount_create',f=>({offer_id:'${id}',price:f.get('price'),hours:Number(f.get('hours'))}),()=>openPrivateQuotes())">${growthField('Персональная цена, ₽', 'price', 'number', `min="1" max="${Number(s.own_price) - 0.01}" step="0.01" required`)}<label class="fieldset"><span class="fieldlabel">Срок</span><select name="hours" class="field"><option value="24">24 часа</option><option value="48">48 часов</option><option value="72">3 дня</option><option value="168">7 дней</option></select></label>${growthAlert()}<button class="btn block" type="submit">Предложить закрытую скидку</button></form>`
  );
}
function openReferralHubImpl153() {
  return growthView(
    'Рекомендации за результат',
    () => Promise.all([growthRpc('referral_get'), growthRpc('program_directory')]),
    ([s, directory]) =>
      `<p class="notice small">Вознаграждение обещает и выплачивает продавец напрямую. ГИММИ ведёт учёт, но не переводит деньги. Право возникает после подтверждённой сделки, доступно через 14 дней при отсутствии открытой претензии. Получение денег отдельно подтверждает рекомендатель.</p><details class="card"><summary>Моя программа как продавца</summary><form onsubmit="growthSubmit(event,'referral_program',f=>({amount:f.get('amount'),enabled:f.get('enabled')==='on'}),()=>openReferralHub())">${growthField('Вознаграждение за одну успешную рекомендацию, ₽', 'amount', 'number', `min="1" max="1000000" step="0.01" required value="${esc(s.program.reward_rub)}"`)}<label class="growth-check"><input type="checkbox" name="enabled" ${s.program.enabled ? 'checked' : ''}> Включить программу; согласен выплачивать принятые вознаграждения</label>${growthAlert()}<button type="submit" class="btn block">Сохранить программу</button></form></details><h3>Продавцы с программой</h3>${directory.map(x => `<article class="card"><b>${esc(x.name)}</b><p>За результат: ${money(x.reward_rub)}</p><button class="btn ghost" onclick="openRecommendSeller('${x.seller_id}')">Рекомендовать на желание</button></article>`).join('') || '<p class="empty">Программы ещё не включены</p>'}<h3>Мои рекомендации и приглашения</h3>${s.recommendations.map(x => `<article class="card"><b>${esc(x.title)}</b><p>${money(x.reward_rub)} · ${esc({ pending: 'Ожидает продавца', approved: 'Принята', declined: 'Отклонена' }[x.status])}</p>${x.is_seller && x.status === 'pending' ? `<div class="workspace-actions"><button class="btn" onclick="acceptRecommendation('${x.id}',this)">Принять обязательство по вознаграждению</button><button class="btn gray" onclick="growthDo(this,'recommend_review',{id:'${x.id}',approved:false},()=>openReferralHub())">Отклонить</button></div>` : ''}<button class="btn ghost" onclick="growthOpenRequest('${x.request_id}')">Открыть желание</button></article>`).join('') || '<p class="empty">Рекомендаций пока нет</p>'}<h3>Учёт вознаграждений</h3>${s.rewards.map(x => `<article class="card"><b>${money(x.amount)} · ${x.is_payer ? 'Ты платишь' : 'Тебе причитается'}</b><p class="small muted">${x.status === 'paid' ? 'Получение подтверждено' : x.status === 'reported' ? 'Продавец отметил оплату' : x.payable ? 'Доступно к расчёту' : 'Ожидает окончания срока или рассмотрения претензии'} · доступно с ${esc(new Date(x.available_at).toLocaleDateString('ru-RU'))}</p>${x.payment_note ? `<p class="qa-text">${esc(x.payment_note)}</p>` : ''}${x.payable && x.status === 'pending' && x.is_payer ? `<button class="btn ghost" onclick="openRewardReport('${x.id}')">Отметить оплату напрямую</button>` : ''}${x.payable && x.status === 'reported' && !x.is_payer ? `<button class="btn" onclick="confirmRewardReceived('${x.id}',this)">Подтвердить получение денег</button>` : ''}</article>`).join('') || '<p class="empty">Начислений после сделок пока нет</p>'}`
  );
}
function acceptRecommendationImpl153(id, button) {
  if (
    !confirm(
      'Подтверждаете выплату указанного вознаграждения при успешной сделке? Это обязательство продавца, без автоматического списания средств.'
    )
  )
    return;
  growthDo(button, 'recommend_review', { id, approved: true }, () => openReferralHub());
}
function openRecommendSellerImpl153(id) {
  if (!requireAuth()) return;
  const available = publicRequests().filter(r => r.buyer_id !== user.id && r.buyer_id !== id);
  modal({
    title: 'Рекомендовать продавца',
    body: `<form data-workspace-private onsubmit="growthSubmit(event,'recommend',f=>({seller_id:'${id}',request_id:f.get('request_id')}),()=>openReferralHub())"><p class="small muted">Выбери подходящее желание. Продавец должен принять рекомендацию до отправки своего предложения. Себя и продавца на собственную покупку рекомендовать нельзя.</p><select class="field" name="request_id" required><option value="">Выбери желание</option>${available
      .slice(0, 100)
      .map(r => `<option value="${r.id}">${esc(r.title)} · ${esc(r.city)}</option>`)
      .join('')}</select>${growthAlert()}<button class="btn block" type="submit">Передать рекомендацию</button></form>`
  });
}
function openRewardReportImpl153(id) {
  modal({
    title: 'Подтверждение оплаты продавцом',
    body: `<form data-workspace-private onsubmit="growthSubmit(event,'reward_report',f=>({id:'${id}',note:f.get('note')}),()=>openReferralHub())"><p class="small muted">Отмечай только уже выполненный перевод напрямую получателю. Это действие не отправляет деньги.</p>${growthField('Дата и пояснение, без данных карты', 'note', 'textarea', 'minlength="5" maxlength="200" required')}${growthAlert()}<button class="btn block" type="submit">Я оплатил напрямую</button></form>`
  });
}
function confirmRewardReceivedImpl153(id, button) {
  if (!confirm('Вознаграждение от продавца действительно получено?')) return;
  growthDo(button, 'reward_confirm', { id }, () => openReferralHub());
}
function demandProjectionImpl153(lat, lon) {
  const east = Number(lon) < 0 ? Number(lon) + 360 : Number(lon);
  return { x: 38 + ((east - 15) / 185) * 774, y: 315 - ((Number(lat) - 40) / 42) * 270 };
}
function demandMapMarkupImpl153(rows) {
  const cities = new Map();
  for (const r of rows) {
    if (r.lat == null || r.lon == null || !Number.isFinite(Number(r.lat)) || !Number.isFinite(Number(r.lon))) continue;
    const city = cities.get(r.city) || { city: r.city, lat: r.lat, lon: r.lon, new7: 0, groups: 0 };
    city.new7 += Number(r.n7) || 0;
    city.groups++;
    cities.set(r.city, city);
  }
  if (!cities.size) return '<p class="empty">Нет достаточных агрегатов с однозначными координатами города.</p>';
  const longitudes = [30, 60, 90, 120, 150, 180],
    latitudes = [45, 55, 65, 75];
  return `<div class="growth-map-wrap"><svg viewBox="0 0 850 350" class="growth-map" role="group" aria-label="Схема спроса по центрам городов"><rect width="850" height="350" rx="15" fill="#f2f6ef"/>${longitudes
    .map(lon => {
      const { x } = demandProjection(40, lon);
      return `<path d="M${x},35 V315" stroke="#dce6d8"/><text x="${x}" y="335" text-anchor="middle">${lon}°</text>`;
    })
    .join('')}${latitudes
    .map(lat => {
      const { y } = demandProjection(lat, 15);
      return `<path d="M38,${y} H812" stroke="#dce6d8"/><text x="5" y="${y + 4}">${lat}°</text>`;
    })
    .join('')}${[...cities.values()]
    .map(c => {
      const { x, y } = demandProjection(c.lat, c.lon);
      return `<circle data-demand-city="${esc(c.city)}" role="button" tabindex="0" aria-label="${esc(c.city)}: ${c.new7} новых желаний в показанных группах" cx="${Math.max(38, Math.min(812, x))}" cy="${Math.max(35, Math.min(315, y))}" r="${Math.min(18, 7 + Math.sqrt(c.new7))}" fill="#526f5b" fill-opacity=".75" stroke="#fff" stroke-width="2"><title>${esc(c.city)} · ${c.new7} новых желаний · агрегатов: ${c.groups}</title></circle>`;
    })
    .join(
      ''
    )}</svg></div><p class="small muted">Координатная схема по центрам городов. Размер точки отражает число новых желаний в показанных группах. Это не местоположение покупателей. Схему можно прокрутить в сторону. Нажми точку, чтобы выбрать город.</p>`;
}
async function openDemandMapImpl153() {
  if (typeof loadCitiesV157 === 'function') await loadCitiesV157().catch(() => false);
  const f = { ...growthDemandFilter };
  const view = await growthView(
    'Локальный спрос · индекс и прогноз',
    () => growthRpc('demand_get', f),
    s =>
      `<form id="demandFilterV26" onsubmit="filterDemandMap(event)"><div class="workspace-grid"><label class="fieldset"><span class="fieldlabel">Город</span><input class="field" name="city" maxlength="100" list="demandCitiesV26" value="${esc(f.city)}" placeholder="Все города"><datalist id="demandCitiesV26">${[...new Set((typeof russianCities !== 'undefined' ? russianCities : []).map(r => r[0]))].map(city => `<option value="${esc(city)}"></option>`).join('')}</datalist></label><label class="fieldset"><span class="fieldlabel">Категория</span><select class="field" name="category"><option value="">Все категории</option>${categoryTree.map(([, name]) => `<option ${f.category === name ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></label></div><button class="btn ghost block" type="submit">Показать спрос</button></form><p class="notice small">Показаны обезличенные группы минимум трёх покупателей за 28 дней. До 200 групп. Малые выборки скрываются. Район задаётся покупателем добровольно, без точного адреса.</p>${demandMapMarkup(s.items)}<details class="card"><summary>Как считается индекс и прогноз</summary><p class="small">Индекс 0–100 = ${esc(s.formula)}. Это внутренняя мера объёма желаний, а не рыночная цена. Прогноз — оценка нехватки предложений на ГИММИ, не прогноз остатков магазинов. Для него нужно от 20 желаний за 14 дней, от 5 покупателей и не менее 14 дней истории.</p><p class="small muted">Риск исчерпания товаров конкретного магазина рассчитывается отдельно по его каталогу и истории продаж.</p></details>${s.items.map(r => `<article class="card"><div class="row between"><b>${esc(r.city)}</b><span class="chip green">Индекс ${Number(r.demand_index)}/100</span></div><p class="small muted">${esc(r.category)} · ${esc(r.district)}</p><div class="workspace-grid"><p>Новых за 7 дней: <b>${Number(r.n7)}</b></p><p>Изменение: <b>${r.growth_percent == null ? 'Нет базы сравнения' : (Number(r.growth_percent) > 0 ? '+' : '') + Number(r.growth_percent) + '%'}</b></p><p>Активных желаний: <b>${Number(r.active)}</b></p><p>Без предложений: <b>${Number(r.unanswered)}</b></p></div>${r.enough_history ? `<p>Оценка на 7 дней: около <b>${Number(r.expected_requests7)}</b> новых желаний; из них примерно <b>${Number(r.expected_unanswered7)}</b> могут остаться без предложений при сохранении текущих условий.</p>` : '<p class="small muted">Прогноз дефицита предложений: недостаточно истории.</p>'}</article>`).join('') || '<p class="empty">Достаточных данных по выбранным условиям пока нет. Измени фильтр или накопи реальные желания — фиктивные показатели не добавляются.</p>'}<p class="small muted">Обновлено: ${esc(new Date(s.as_of).toLocaleString('ru-RU'))}. Координаты: hflabs/city, CC BY-SA 4.0.</p>`
  );
  if (view)
    for (const point of view.host.querySelectorAll('[data-demand-city]')) {
      const choose = () => {
        growthDemandFilter.city = point.dataset.demandCity;
        openDemandMap();
      };
      point.addEventListener('click', choose);
      point.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          choose();
        }
      });
    }
}
function filterDemandMapImpl153(e) {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  growthDemandFilter = { city: String(f.get('city')).trim(), category: f.get('category') };
  openDemandMap();
}
function openShopsHubImpl153() {
  return growthView(
    'Интернет-магазины · ГИММИ API',
    () => growthRpc('shops_mine'),
    rows => {
      growthShops = rows;
      return `<p class="small muted">Создай магазин, получи ключ и настрой обмен на его сервере. API принимает каталог и продажи, отдаёт разрешённые покупателем желания и создаёт черновики предложений. Для публикации предложения нужен вход владельца магазина.</p><button class="btn block" onclick="editGrowthShop()">Подключить свой магазин</button>${rows.map(s => `<article class="card"><b>${esc(s.name)}</b><p class="small muted">${esc(s.city || 'Все города')} · ${s.active ? 'Активен' : 'Отключён'} · ${s.network_enabled ? 'Участвует в Network' : 'Network выключен'}</p>${growthExternal(s.url, 'Открыть сайт магазина')}<div class="workspace-actions"><button class="btn ghost" onclick="editGrowthShop('${s.id}')">Настройки</button><button class="btn ghost" onclick="openShopCatalog('${s.id}')">Каталог и прогноз остатков</button><button class="btn ghost" onclick="openCatalogQuotes('${s.id}')">Черновики предложений</button><button class="btn ghost" onclick="issueShopKey('${s.id}',this)">${s.token_prefix ? 'Перевыпустить' : 'Создать'} API-ключ</button>${s.token_prefix ? `<p class="small muted">Ключ: ${esc(s.token_prefix)}…</p><button class="btn gray" onclick="revokeShopKey('${s.id}',this)">Отозвать ключ</button>` : ''}</div></article>`).join('') || '<p class="empty">Магазины ещё не подключены. Учетные данные чужих магазинов не добавляются автоматически.</p>'}<p class="notice small">Ключ храни на сервере магазина. Не вставляй его в публичный HTML, GitHub или браузерный виджет. Примеры подключения и формат API — в файле HOCHU_API_V26.md внутри архива.</p>`;
    }
  );
}
function editGrowthShopImpl153(id = null) {
  if (!requireAuth()) return;
  const s = growthShops.find(x => x.id === id) || {};
  modal({
    title: id ? 'Настройки магазина' : 'Подключить интернет-магазин',
    body: `<form data-workspace-private onsubmit="saveGrowthShop(event,${id ? `'${id}'` : 'null'})">${growthField('Название', 'name', 'text', `minlength="2" maxlength="80" required value="${esc(s.name || '')}"`)}${growthField('Сайт HTTPS', 'url', 'url', `maxlength="500" placeholder="https://example.ru" required value="${esc(s.url || '')}"`)}${growthField('Город (пусто — все)', 'city', 'text', `maxlength="100" value="${esc(s.city || '')}"`)}<label class="growth-check"><input type="checkbox" name="network_enabled" ${s.network_enabled ? 'checked' : ''}> Добровольно участвовать в партнёрской сети Network</label><label class="growth-check"><input type="checkbox" name="active" ${s.active === false ? '' : 'checked'}> Магазин активен</label>${growthAlert()}<button class="btn block" type="submit">Сохранить магазин</button></form>`
  });
}
function saveGrowthShopImpl153(event, id) {
  return growthSubmit(
    event,
    'shop_save',
    f => {
      const u = new URL(f.get('url'));
      if (u.protocol !== 'https:' || u.username || u.password) throw Error('Укажи HTTPS-адрес без логина и пароля');
      return {
        id,
        name: f.get('name'),
        url: u.href,
        city: f.get('city'),
        network_enabled: f.get('network_enabled') === 'on',
        active: f.get('active') === 'on'
      };
    },
    () => openShopsHub()
  );
}
function issueShopKeyImpl153(id, button) {
  if (
    !confirm(
      'Создать новый ключ? Прежний ключ магазина сразу перестанет работать. Сохрани новый ключ на сервере магазина.'
    )
  )
    return;
  return growthDo(button, 'shop_key', { id }, r =>
    modal({
      title: 'API-ключ магазина',
      body: `<section data-workspace-private><p class="notice small">Ключ показан один раз. Скопируй его в защищённую настройку сервера магазина. Не публикуй ключ.</p><textarea class="field growth-secret" readonly aria-label="Новый ключ магазина">${esc(r.token)}</textarea><p class="small muted">Адрес API: ${esc(window.HOCHU_CONFIG.supabaseUrl)}/rest/v1/rpc/hochu_shop_v26</p><button class="btn ghost block" onclick="openShopsHub()">Вернуться к магазинам</button></section>`
    })
  );
}
function revokeShopKeyImpl153(id, button) {
  if (!confirm('Отозвать ключ и остановить API-доступ этого магазина?')) return;
  return growthDo(button, 'shop_key', { id, revoke: true }, () => openShopsHub());
}
function openShopCatalogImpl153(id, offset = 0) {
  return growthView(
    'Каталог и прогноз дефицита магазина',
    () => growthRpc('shop_catalog', { id, offset }),
    s =>
      `<p class="small muted">Каталог обновляется через API. Для прогноза нужно 7 последних завершённых дней продаж (среднее берётся за доступные дни из последних 14) и остатки не старше суток. Дни без продаж передаются с нулём. Это условная оценка по данным магазина, без учёта будущих поставок.</p>${s.items.map(p => `<article class="card"><b>${esc(p.title)}</b><p class="small muted">SKU: ${esc(p.sku)} · ${esc(p.category)} · ${esc(p.brand)}</p><p>${money(p.price)} · остаток: ${Number(p.stock)}</p><p>${p.days_cover != null ? `Запаса примерно на ${Number(p.days_cover)} дн. · ${Number(p.days_cover) < 7 ? 'Риск нехватки в ближайшую неделю' : 'Запаса больше недели'}` : p.fresh ? 'Недостаточно истории продаж для прогноза' : 'Остатки устарели: обнови каталог'}</p><p class="small muted">Дней истории: ${Number(p.sales_days)} · продано: ${Number(p.units_14d)}</p>${growthExternal(p.url, 'Товар в магазине')}</article>`).join('') || '<p class="empty">Каталог пуст. Отправь товары через API catalog_upsert; пример есть в архиве.</p>'}${growthPager(offset, s.total, 'pageGrowthShopCatalog')}<button class="btn ghost block" onclick="openShopsHub()">Мои магазины</button>`
  ).then(view => {
    if (view) window.growthCatalogShop = id;
  });
}
function pageGrowthShopCatalogImpl153(offset) {
  openShopCatalog(window.growthCatalogShop, offset);
}
function openCatalogQuotesImpl153(id) {
  return growthView(
    'Предложения из интеграции магазина',
    () => growthRpc('shop_quotes', { id }),
    rows =>
      `${rows.map(q => `<article class="card"><b>${esc(q.title)}</b><p>${esc(q.sku)} · ${money(q.price)}</p><p class="qa-text">${esc(q.terms)}</p>${q.offer_id ? `<button class="btn ghost" onclick="openChat('${q.offer_id}')">Переписка по опубликованному предложению</button>` : `<button class="btn" onclick="growthDo(this,'catalog_publish',{shop_id:'${id}',quote_id:'${q.id}'},()=>openCatalogQuotes('${id}'))">Опубликовать от своего аккаунта</button>`}</article>`).join('') || '<p class="empty">Черновиков пока нет. Интеграция создаёт их вызовом API quote.</p>'}<button class="btn ghost block" onclick="openShopsHub()">Мои магазины</button>`
  );
}
function openNetworkHubImpl153(offset = 0) {
  return growthView(
    'ГИММИ Network',
    () =>
      Promise.all([
        growthRpc('shops_mine'),
        growthRpc('network_mine'),
        growthRpc('network_directory', { search: growthNetwork.search, offset })
      ]),
    ([shops, mine, directory]) => {
      growthShops = shops;
      const own = shops.filter(s => s.active && s.network_enabled);
      return `<p class="small muted">Добровольная сеть магазинов: взаимное партнёрство и передача подходящих желаний с согласия покупателя. Передача не открывает личную переписку и не создаёт сделку автоматически.</p>${own.length ? `<label class="fieldlabel">Мой магазин</label><select id="networkFromShop" class="field">${own.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>` : '<p class="notice small">Для участия создай свой магазин и включи Network в его настройках.</p>'}<button class="btn ghost block" onclick="openShopsHub()">Настройки моих магазинов</button><h3>Партнёры и приглашения</h3>${mine.partners.map(p => `<article class="card"><b>${esc(p.from_name)} ↔ ${esc(p.to_name)}</b><p class="small muted">${esc({ pending: 'Приглашение', active: 'Активное партнёрство', declined: 'Отклонено', closed: 'Закрыто' }[p.status])}</p><div class="workspace-actions">${p.incoming && p.status === 'pending' ? `<button class="btn" onclick="growthDo(this,'network_review',{partner_id:'${p.id}',accepted:true},()=>openNetworkHub())">Принять партнёрство</button><button class="btn gray" onclick="growthDo(this,'network_review',{partner_id:'${p.id}',accepted:false},()=>openNetworkHub())">Отклонить</button>` : ''}${p.status === 'active' ? `<button class="btn ghost" onclick="openNetworkLead('${p.id}')">Передать подходящее желание</button><button class="btn gray" onclick="closeNetworkPartner('${p.id}',this)">Завершить партнёрство</button>` : ''}</div></article>`).join('') || '<p class="empty">Партнёрств пока нет</p>'}<h3>Переданные желания</h3>${mine.leads.map(l => `<article class="card"><b>${esc(l.title)}</b><p class="small muted">${esc(l.from_name)} → ${esc(l.to_name)} · ${esc({ pending: 'Ожидает партнёра', accepted: 'Принято в работу', declined: 'Отклонено' }[l.status] || l.status)}</p>${l.incoming && l.status === 'pending' ? `<button class="btn ghost" onclick="growthDo(this,'lead_review',{id:'${l.id}',accepted:true},()=>openNetworkHub())">Принять в работу</button><button class="btn gray" onclick="growthDo(this,'lead_review',{id:'${l.id}',accepted:false},()=>openNetworkHub())">Отказаться</button>` : ''}<button class="btn ghost" onclick="growthOpenRequest('${l.request_id}')">Открыть желание и откликнуться</button></article>`).join('') || '<p class="empty">Переданных желаний пока нет</p>'}<h3>Каталог участников</h3><form onsubmit="event.preventDefault();growthNetwork.search=this.elements.search.value.trim();openNetworkHub()"><input class="field" name="search" maxlength="100" placeholder="Магазин или город" value="${esc(growthNetwork.search)}"><button class="btn ghost block" type="submit">Найти партнёров</button></form>${directory.items.map(s => `<article class="card"><b>${esc(s.name)}</b><p class="small muted">${esc(s.city || 'Все города')}</p>${growthExternal(s.url, 'Сайт магазина')}${own.length ? `<button class="btn ghost" onclick="inviteNetworkPartner('${s.id}',this)">Предложить партнёрство</button>` : ''}</article>`).join('') || '<p class="empty">Открытых участников по запросу нет</p>'}${growthPager(offset, directory.total, 'openNetworkHub')}`;
    }
  );
}
function inviteNetworkPartnerImpl153(id, button) {
  const from = $('networkFromShop')?.value;
  if (!from) return toast('Выбери свой магазин');
  growthDo(button, 'network_invite', { from_shop: from, to_shop: id }, () => openNetworkHub());
}
function closeNetworkPartnerImpl153(id, button) {
  if (!confirm('Закрыть партнёрство и остановить новые передачи?')) return;
  growthDo(button, 'network_close', { partner_id: id }, () => openNetworkHub());
}
function openNetworkLeadImpl153(id) {
  return growthView(
    'Передать желание партнёру',
    () => growthRpc('shared_requests'),
    rows =>
      `<p class="small muted">В списке только открытые желания, владельцы которых разрешили передачу магазинам и партнёрам.</p><form onsubmit="growthSubmit(event,'lead_send',f=>({partner_id:'${id}',request_id:f.get('request_id')}),()=>openNetworkHub())"><select class="field" name="request_id" required><option value="">Выбери желание</option>${rows.map(r => `<option value="${r.id}">${esc(r.title)} · ${esc(r.city)}</option>`).join('')}</select>${growthAlert()}<button class="btn block" type="submit">Передать партнёру</button></form>`
  );
}
