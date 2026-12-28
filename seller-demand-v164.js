/* Новый аудит, пп. 498, 499: экран «Спрос» кабинета продавца. Сначала — желания, где ещё нет твоей цены, строкой;
   отвеченные — под «Уже предложил»; причина подбора — внутри желания. Сдвиг строки: влево — скрыть, вправо — цена.
   Совпадений нет — до трёх подписок, по которым желания есть прямо сейчас. Файл по требованию: renderMatches в index.src.html. */
(() => {
  'use strict';
  const { html, actions, hooks, pluralWord } = gimmiCore, SEARCH_FROM = 10, KEY = 'gimmi-demand-swipe';
  gimmiCore.style('seller-demand-v164', `
    #matches .match-controls[hidden]{display:none}
    .demand-v164{list-style:none;margin:0;padding:0;overflow:hidden;border-radius:var(--g-radius-md,14px)}
    .demand-v164>li:last-child{border-bottom:0}
    .demand-v164>li{position:relative;border-bottom:1px solid var(--g-line);overflow:hidden}
    .demand-v164>li>.g-wish{position:relative;z-index:1;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px;margin:0;padding:12px;border:0;border-radius:0;background:var(--g-paper);box-shadow:none;touch-action:pan-y pinch-zoom}
    .demand-v164>li>.g-wish::before,.demand-v164>li>.g-wish::after{content:none}
    .demand-art-v164{display:grid;place-items:center;width:44px;height:44px;border-radius:var(--g-radius-md,14px);background:var(--g-mist);color:var(--g-green)}
    .demand-art-v164 svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
    .demand-text-v164{display:grid;gap:3px;min-width:0}
    .demand-text-v164 .match-title-v159{font-weight:600;line-height:1.25;overflow-wrap:anywhere}
    .demand-text-v164 .match-title-v159::after{content:"";position:absolute;inset:0}
    .demand-text-v164 small{color:var(--g-muted);font-size:13px;line-height:1.35}
    .demand-text-v164 em{display:block;font-style:normal;font-weight:600;color:var(--g-green)}
    .demand-side-v164{position:relative;z-index:2;display:grid;justify-items:end;gap:6px;white-space:nowrap}
    .demand-side-v164>span{display:flex;gap:6px}
    .demand-side-v164 .g-btn{min-height:44px}
    .demand-hide-v164{display:none}
    .subrow-side-v164{display:grid;gap:6px}
    @media (pointer:fine){.demand-hide-v164{display:inline-grid}}
    .demand-under-v164{position:absolute;inset:0;display:flex;align-items:center;justify-content:space-between;padding:0 18px;font-size:14px;font-weight:600;color:var(--g-green);background:var(--g-moss)}
    .demand-done-v164{margin:0 0 8px;border-bottom:1px solid var(--g-line)}
    #matches .demand-done-v164>summary{min-height:52px;font-weight:600}
    #matches .demand-done-v164>summary::after{margin-right:14px}
    .demand-done-v164 .g-wish{grid-template-columns:auto minmax(0,1fr) auto}
    .demand-hint-v164{margin:8px 0 0}
    .demand-quiet-v164 h3{margin:0 0 4px;font-size:22px}
    .demand-wider-v164{display:grid;gap:8px;margin:12px 0;padding:0;list-style:none}
    .demand-wider-v164 li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface)}
    .demand-wider-v164 .match-title-v159 small{display:block;color:var(--g-muted);font-weight:400;font-size:13px}
    .demand-why-v164{margin:14px 0;padding:12px 14px;border-radius:var(--g-radius-md,14px);background:var(--g-mist)}
    .demand-why-v164 p{margin:4px 0 8px}
    @media (max-width:374px){.demand-v164>li>.g-wish{gap:8px}.demand-art-v164{width:36px;height:36px}}
    @media (prefers-reduced-motion:no-preference){.demand-v164>li>.g-wish{transition:translate .22s ease-out}.demand-v164 .is-dragged{transition:none}}`, 'screens');

  /* ---------- Данные ---------- */
  let drag = null, late = false;
  const rows = () => matchingRequests.filter(r => r.status === 'open' && !r.is_hidden && requestIsCurrent(r) && r.buyer_id !== user.id && workspaceRequestVisible(r) && (gimmiTradePhase(r) !== 'ended' || myOfferForRequest(r.id))).map(rankedMatch); // торги кончились — предложить нельзя (аудит 117, п. 5)
  const parent = name => categoryGroup(name)?.[1] || name;
  const key = text => normalizeMatchText(text);
  const place = s => s.category + ' · ' + (s.city || 'вся Россия');
  /* Число предложений — тем же запросом, что в каталоге. Своё предложение входит в число сразу, даже если сервер ещё не пересчитал. */
  const count = id => { const s = wishActivityV32.get(id); return s && !s.unavailable ? Math.max(Number(s.offer_count) || 0, myOfferForRequest(id) ? 1 : 0) : null; };
  const asked = new Set();
  async function loadCounts(list) {
    const ids = list.map(x => x.r.id).filter(id => !wishActivityV32.has(id) && !asked.has(id)).slice(0, 100);
    if (!ids.length) return;
    ids.forEach(id => asked.add(id));
    try {
      const found = new Map((await guidanceRpcV32('activity', { ids }) || []).map(row => [row.request_id, row]));
      for (const id of ids) wishActivityV32.set(id, { ...(found.get(id) || { unavailable: true }), fetched: Date.now() });
      render();
    } catch (e) { gimmiCore.report('demand-counts', 'seller-demand-v164', e); }
  }

  /* ---------- Строки ---------- */
  const art = r => html`<span class="demand-art-v164" aria-hidden="true">${html.raw(gimmiWishArtV159(r.category, r.title))}</span>`;
  const title = r => html`<button type="button" class="match-title-v159" data-action="match-open-v159" data-id="${r.id}">${r.title}</button>`;
  const where = r => [r.city || 'Вся Россия', quantityForV55(r) > 1 ? quantityForV55(r) + ' шт.' : ''].filter(Boolean).join(' · ');
  const chance = (n, r) => n == null || (!n && gimmiTradePhase(r) === 'wait') ? '' : n ? html`<em>Уже ${n} ${pluralWord(n, 'предложение', 'предложения', 'предложений')}</em>` : html`<em>Ты будешь первым</em>`;
  const fresh = ({ r }) => html`<li><span class="demand-under-v164" aria-hidden="true"><span>Предложить</span><span>Скрыть</span></span>
    <article class="g-wish g-wish--row" data-category="${r.category || ''}" data-id="${r.id}">${art(r)}
    <span class="demand-text-v164">${title(r)}<small>${where(r)}${chance(count(r.id), r)}</small></span>
    <span class="demand-side-v164"><strong>${money(r.budget)}</strong><span>
      <button type="button" class="g-icon-btn demand-hide-v164" data-action="demand-hide" data-id="${r.id}" aria-label="Скрыть «${r.title}»" title="Скрыть">${html.raw(uiIcon('close', 'only'))}</button>
      <button type="button" class="g-btn g-btn--s g-btn--primary" data-action="demand-offer" data-id="${r.id}" aria-label="Предложить: ${r.title}">Предложить</button></span></span></article></li>`;
  function answer(r, offer) {
    const deal = gimmiCore.dealOf(r.id, offer.id);
    if (!deal) return 'Ожидает решения покупателя';
    if (deal.offer_id !== offer.id) return 'Покупатель выбрал другое предложение';
    return { completed: 'Сделка завершена', cancelled: 'Сделка отменена' }[deal.status] || 'Тебя выбрали продавцом';
  }
  const done = ({ r }) => {
    const offer = myOfferForRequest(r.id);
    return html`<li><article class="g-wish g-wish--row" data-category="${r.category || ''}">${art(r)}
    <span class="demand-text-v164">${title(r)}<small>${answer(r, offer)}</small></span>
    <span class="demand-side-v164"><strong>${money(offer.price)}</strong><button type="button" class="g-btn g-btn--s" data-action="demand-chat" data-id="${offer.id}">Открыть чат</button></span></article></li>`;
  };

  /* ---------- Экран ---------- */
  function render() {
    const info = $('matchingInfo'), list = $('matchingRequests'), subs = $('subscriptionsList'), demand = $('matchDemand'), head = $('matchHeadV164');
    if (!info || !list || !subs) return;
    if (drag) { late = true; return; } // палец на строке: перерисуем, когда отпустит
    const tools = document.querySelector('#matches .match-controls'), about = $('matchDemandBoxV164');
    if (!user) {
      info.textContent = 'Войди в аккаунт продавца, чтобы настроить подписки.';
      list.innerHTML = html`<button type="button" class="btn block" data-action="demand-login">Регистрация / Вход</button>`;
      subs.textContent = ''; tools.hidden = head.hidden = about.hidden = true;
      return;
    }
    const active = subscriptions.filter(s => s.enabled), matches = rows();
    const query = tools.hidden ? '' : key($('matchSearch').value), sort = $('matchSort').value;
    const order = { new: (a, b) => new Date(b.r.created_at) - new Date(a.r.created_at), budget_desc: (a, b) => b.r.budget - a.r.budget, budget_asc: (a, b) => a.r.budget - b.r.budget };
    const shown = matches.filter(x => !query || key(x.r.title + ' ' + x.r.city + ' ' + x.r.category).includes(query))
      .sort(order[sort] || ((a, b) => b.score - a.score || order.new(a, b)));
    const wait = shown.filter(x => !myOfferForRequest(x.r.id)), sent = shown.filter(x => myOfferForRequest(x.r.id));
    const opened = $('demandDoneV164')?.open;
    tools.hidden = matches.length <= SEARCH_FROM;
    about.hidden = !matches.length;
    head.hidden = !wait.length;
    head.textContent = 'Ждут твоей цены · ' + wait.length;
    info.textContent = active.length ? 'Подобрано по подпискам: ' + [...new Set(active.map(place))].slice(0, 3).join('; ') + (active.length > 3 ? ` и ещё ${active.length - 3}` : '') + '.' : '';
    info.hidden = !active.length || !matches.length;
    list.innerHTML = html`${wait.length ? html`<ul class="demand-v164">${wait.map(fresh)}</ul>${hint()}` : ''}${
      !matches.length ? quiet(active) : !shown.length ? html`<p class="empty">По запросу ничего не нашлось. Измени поиск.</p>` : !wait.length ? html`<p class="empty">На все подходящие желания ты уже ответил. О новых напишем в уведомлениях.</p>` : ''}${
      sent.length ? html`<details class="demand-done-v164 seller-fold-v164" id="demandDoneV164" ${opened ? 'open' : ''}><summary>Уже предложил · ${sent.length}</summary><ul class="demand-v164">${sent.map(done)}</ul></details>` : ''}`.toString();
    if (demand) demand.innerHTML = summary(matches);
    subs.innerHTML = subscriptions.length ? html`${subscriptions.map(sub)}`.toString() : '<div class="empty">Подписок ещё нет</div>';
    void loadCounts(shown);
    scheduleAuctionFeedLoad();
    if (!matches.length && active.length) void widen(active);
    paintWhy();
  }
  const range = s => [s.min_budget != null ? 'от ' + money(s.min_budget) : '', s.max_budget != null ? 'до ' + money(s.max_budget) : ''].filter(Boolean).join(' ') || 'любой бюджет';
  const sub = s => html`<div class="card subrow"><div><b>${s.category}</b><p class="muted small">${s.city || 'Все города'} · ${range(s)}</p><span class="chip ${s.enabled ? 'green' : ''}">${s.enabled ? 'Активна' : 'Приостановлена'}</span></div>
    <div class="subrow-side-v164"><button type="button" class="btn ghost" data-action="sub-toggle" data-id="${s.id}" data-on="${s.enabled ? '' : '1'}">${s.enabled ? 'Пауза' : 'Включить'}</button><button type="button" class="btn gray" data-action="sub-delete" data-id="${s.id}">Удалить</button></div></div>`;
  function summary(items) {
    if (!items.length) return '';
    const values = items.map(x => Number(x.r.budget)).filter(Number.isFinite).sort((a, b) => a - b), mid = values.length >> 1;
    const med = values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2 || 0;
    const top = field => { const m = new Map(); for (const x of items) { const k = x.r[field] || 'Не указан'; m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, n]) => html`<div class="row between"><span class="small">${name}</span><b>${n}</b></div>`); };
    const day = items.filter(x => Date.now() - new Date(x.r.created_at) < 864e5).length;
    return html`<div class="match-kpis"><div class="card"><span class="muted small">Медианный бюджет</span><strong>${money(med)}</strong></div>
      <div class="card"><span class="muted small">За последние 24 часа</span><strong>${day}</strong></div></div><div class="card"><b>Спрос по категориям</b>${top('category')}</div>
      <div class="card"><b>Спрос по городам</b>${top('city')}</div><p class="small muted">Только по ${items.length} доступным совпадениям (не больше 100), а не по всему рынку.</p>`.toString();
  }

  /* ---------- 499: совпадений нет — где желания есть прямо сейчас ---------- */
  let wide = { key: '', at: 0, list: null };
  function quiet(active) {
    if (!active.length) return html`<section class="demand-quiet-v164"><h3>Что ты продаёшь?</h3><p>Выбери разделы и город — покажем, какие желания там ждут цены.</p><button type="button" class="g-btn g-btn--primary" data-action="demand-start">Выбрать разделы</button></section>`;
    const cities = [...new Set(active.map(s => s.city))], name = cities.length === 1 && cities[0] ? cities[0] : active.length === 1 ? active[0].category : '';
    const head = html`<h3>${name ? name + ': пока тихо' : 'Пока тихо'}</h3><p class="small muted">По подписке «${place(active[0])}»${active.length > 1 ? ` и ещё ${active.length - 1}` : ''} открытых желаний сейчас нет. Появится — напишем.</p>`;
    if (!wide.list) return html`<section class="demand-quiet-v164">${head}<p class="small" role="status">Смотрим, где желания есть сейчас…</p></section>`;
    const near = [...new Map(wide.list.flatMap(w => w.items).map(r => [r.id, r])).values()].filter(r => !myOfferForRequest(r.id)).slice(0, 2);
    return html`<section class="demand-quiet-v164">${head}${wide.list.length ? html`<h4>Желания есть здесь</h4><ul class="demand-wider-v164">${wide.list.map((w, i) => html`<li>
      <button type="button" class="match-title-v159" data-action="demand-look" data-i="${i}">${place(w)}<small>${w.total} ${pluralWord(w.total, 'желание ждёт', 'желания ждут', 'желаний ждут')} цены</small></button>
      <button type="button" class="g-btn g-btn--s" data-action="demand-add" data-i="${i}" aria-label="Добавить подписку: ${place(w)}">Добавить</button></li>`)}</ul>
      ${near.length ? html`<h4>Свежие оттуда</h4><ul class="demand-v164">${near.map(r => fresh({ r }))}</ul>` : ''}`
      : html`<p>Рядом тоже пусто. Включи уведомления на телефон — узнаешь о новом желании сразу.</p><button type="button" class="g-btn g-btn--primary" data-action="demand-notify">Включить уведомления</button>`}</section>`;
  }
  /* Считает тот же запрос, что и каталог: число на экране и в каталоге одно. */
  async function look(category, city) {
    const { data, error } = await db.rpc('gimi_catalog_v138', { p_filter: { ...filterPayloadV138('demand', { category, city, query: '', sort: 'new' }), seller: true }, p_offset: 0 });
    if (error) throw error;
    return { category, city, total: Number(data?.total) || 0, items: data?.items || [] };
  }
  async function widen(active) {
    const id = JSON.stringify([user.id, subscriptions.map(s => [s.category, s.city, s.enabled])]);
    if (wide.key === id && (wide.busy || Date.now() - wide.at < 60000)) return;
    const own = wide = { key: id, at: Date.now(), list: null, busy: true }, stamp = accountStampV29(), found = [];
    const has = (category, city) => subscriptions.some(s => s.category === category && key(s.city) === key(city)) || found.some(w => w.category === category && key(w.city) === key(city));
    const tryOut = async (category, city) => { if (found.length >= 3 || has(category, city)) return; const w = await look(category, city); if (w.total) found.push(w); };
    try {
      for (const s of active.slice(0, 3)) {
        /* Ближайший город — первым: не всё отправляют по стране. Расстояние считает сервер по центрам городов. */
        if (s.city) {
          const { data: near } = await db.rpc('hochu_social_v27', { p_action: 'nearby', p_data: { city: s.city, radius: 1500, category: s.category } });
          const next = (Array.isArray(near) ? near : []).find(r => r.buyer_id !== user?.id && key(r.city) !== key(s.city));
          if (next) await tryOut(s.category, next.city);
          await tryOut(s.category, '');
        }
        const up = parent(s.category);
        if (up !== s.category) { await tryOut(up, s.city); await tryOut(up, ''); }
      }
      if (!accountCurrentV29(stamp) || wide !== own) return;
      mergeRowsV138(found.flatMap(w => w.items));
    } catch (e) { gimmiCore.report('demand-wider', 'seller-demand-v164', e); }
    if (wide !== own) return;
    own.busy = false; own.list = found;
    render();
  }
  async function add(w, button) {
    if (subscriptions.length >= 10) return toast('Можно до 10 подписок. Удали ненужную внизу страницы.');
    button.disabled = true;
    const stamp = accountStampV29();
    try {
      const { error } = await db.from('seller_subscriptions').insert({ seller_id: user.id, category: w.category, city: w.city });
      if (error && error.code !== '23505') throw error;
      if (!accountCurrentV29(stamp)) return;
      await loadSellerSubscriptions(); await loadMatchingRequests();
      render(); toast('Подписка добавлена: ' + place(w));
    } catch (e) { button.disabled = false; toast('Не удалось добавить: ' + gimmiCore.humanError(e)); }
  }

  /* ---------- Почему желание в подборке — внутри самого желания ---------- */
  let openId = '';
  function paintWhy() {
    const r = user && openId && matchingRequests.find(x => x.id === openId), old = document.getElementById('demandWhyV164');
    if (!r || r.buyer_id === user.id) return void old?.remove();
    const rules = matchingRulesFor(r), busy = aiMatchPending.has(r.id), manual = !$('matches').classList.contains('has-feed-v164');
    const box = old || document.createElement('section');
    box.id = 'demandWhyV164'; box.className = 'demand-why-v164'; box.setAttribute('aria-label', 'Почему в подборке');
    box.innerHTML = html`<b>Почему в подборке</b><p class="small">${rules.length ? 'Подписка: ' + rules.map(s => place(s) + (s.min_budget != null || s.max_budget != null ? ', ' + range(s) : '')).join('; ') : 'Подходит под твою подписку'}</p><div class="row">
      ${myOfferForRequest(r.id) ? '' : html`<button type="button" class="g-btn g-btn--ghost g-btn--s" data-action="demand-hide" data-id="${r.id}">Скрыть желание</button>`}
      ${manual ? html`<button type="button" class="g-btn g-btn--ghost g-btn--s" data-action="demand-ai" data-id="${r.id}" ${busy ? 'disabled' : ''}>${busy ? 'ИИ анализирует…' : 'Проверить с ИИ'}</button>` : ''}</div>`.toString() + (manual ? aiResultMarkup(r.id) : '');
    if (!old) $('modal').querySelector('.request-price-v49')?.after(box);
  }
  hooks.on('request:shown', ({ id, request }) => { openId = request ? id : ''; paintWhy(); }, { order: 180, module: 'seller-demand-v164' });
  hooks.on('modal:closed', () => { openId = ''; }, { order: 180, module: 'seller-demand-v164' });
  document.addEventListener('gimmi:auctions', () => { if (mode === 'matches') render(); });

  /* ---------- Сдвиг строки: влево — скрыть (с «Вернуть»), вправо — открыть цену ---------- */
  const host = $('matchingRequests');
  const learned = () => { try { return told || !!localStorage.getItem(KEY); } catch { return true; /* хранилище недоступно — без подсказки */ } };
  const hint = () => matchMedia('(pointer:coarse)').matches && !learned() ? html`<p class="small muted demand-hint-v164">Сдвинь строку влево — скрыть, вправо — предложить цену.</p>` : '';
  let endAt = 0, told = false;
  host.addEventListener('pointerdown', event => {
    const card = event.target.closest('.demand-v164 .g-wish[data-id]');
    /* Край экрана не занимаем: там «назад» и «вперёд» телефона. */
    if (!card || event.pointerType !== 'touch' || !event.isPrimary || event.clientX < 24 || event.clientX > innerWidth - 24) return;
    drag = { card, id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, on: false };
  });
  host.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) return drop({ type: 'pointercancel', pointerId: drag.id }); // это прокрутка
      if (Math.abs(dx) < 12) return;
      drag.on = true; drag.card.classList.add('is-dragged');
    }
    drag.v = (dx - drag.dx) / Math.max(1, event.timeStamp - (drag.at || 0)); drag.at = event.timeStamp; // скорость — для общего решения (п. 435)
    drag.dx = dx; drag.card.style.translate = dx + 'px 0';
  });
  const drop = event => {
    if (!drag || event.pointerId !== drag.id) return;
    const { card, dx, on, v, at } = drag, side = Math.sign(dx); drag = null;
    if (late) { late = false; setTimeout(render); }
    if (!on) return;
    endAt = event.timeStamp;
    card.classList.remove('is-dragged'); card.style.translate = '';
    if (event.type !== 'pointerup' || !gimmiCore.flung(dx * side, event.timeStamp - at > 90 ? 0 : v * side, card.offsetWidth)) return;
    try { localStorage.setItem(KEY, '1'); } catch { told = true; }
    if (dx > 0) openOffer(card.dataset.id); else hideDiscoveryRequest(card.dataset.id, card);
  };
  host.addEventListener('pointerup', drop);
  host.addEventListener('pointercancel', drop);
  host.addEventListener('click', event => { if (endAt && event.timeStamp - endAt < 350) { event.stopPropagation(); event.preventDefault(); } }, true);

  actions.on('demand-offer', el => openOffer(el.dataset.id));
  actions.on('demand-chat', el => openChat(el.dataset.id));
  actions.on('demand-hide', el => { const id = el.dataset.id; if (el.closest('#modal')) closeModal(); return hideDiscoveryRequest(id, el); });
  actions.on('demand-login', () => openAuth());
  actions.on('demand-start', () => gimmiCore.lazy('seller-start-v158.js', () => window.gimmiSellerStartV158).then(m => m.open(), () => openSubscriptionEditor()));
  actions.on('demand-notify', () => openNotifications());
  actions.on('demand-add', el => add(wide.list[el.dataset.i], el));
  actions.on('demand-look', el => { const w = wide.list[el.dataset.i]; clearCatalogSearchV57(w.category); catalogFilterV2321.city = w.city; navigate('catalog'); });
  actions.on('demand-ai', el => {
    if (String($('sellerSpecialization')?.value || '').trim().length >= 8) return checkAiFit(el.dataset.id);
    closeModal(); const box = document.querySelector('#matches .seller-ai-v159'); if (box) box.open = true;
    return checkAiFit(el.dataset.id); // сам скажет, что нужна специализация, и поставит курсор в поле
  });
  actions.on('sub-toggle', el => toggleSubscription(el.dataset.id, !!el.dataset.on));
  actions.on('sub-delete', el => deleteSubscription(el.dataset.id));
  document.addEventListener('gimmi:account', () => { asked.clear(); wide = { key: '', at: 0, list: null }; });
  window.gimmiDemandV164 = { render, look, parent };
})();
