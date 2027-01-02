/* ГИММИ 158 (AUDIT-106) → новый аудит, п. 496: «Что ты продаёшь и где» — первый экран продавца, без входа.
   На плитке — число открытых желаний в выбранном городе, внизу — сколько желаний и на какую сумму ждут цены.
   «Показать желания» открывает список. Вошедшему разделы сразу становятся подписками; гостю — после входа:
   выбор лежит на его устройстве сутки и сохраняется, только если он нажал «Предложить» или «Получать такие желания».
   Подписка на раздел получает и желания его подкатегорий (сервер: gimmi_category_keys_v158). */
(() => {
  'use strict';
  const { html, actions, hooks, money, pluralWord } = gimmiCore, MAX = 3, KEY = 'gimi-seller-pick-v164', DAY = 864e5;
  gimmiCore.style('seller-start-v164', `
    .seller-start-v158{display:grid;gap:12px}
    .seller-start-cats-v158{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px;border:0;margin:0;padding:0;min-width:0}
    .seller-start-cats-v158 legend{margin-bottom:6px}
    .seller-tile-v164{position:relative;display:grid;grid-template-columns:24px minmax(0,1fr);align-items:center;gap:2px 8px;min-height:64px;padding:10px;border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface);cursor:pointer}
    .seller-tile-v164 input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
    .seller-tile-v164 svg{grid-row:span 2;width:24px;height:24px;fill:none;stroke:var(--g-green);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
    .seller-tile-v164 b{font-size:14px;font-weight:600;line-height:1.2;hyphens:auto;overflow-wrap:break-word}
    .seller-tile-v164 small{font-size:13px;color:var(--g-muted)}
    .seller-tile-v164:has(input:checked){background:var(--g-moss);border-color:var(--g-green)}
    .seller-tile-v164:has(input:focus-visible){outline:2px solid var(--g-green);outline-offset:2px}
    .seller-tile-v164:has(input:disabled){opacity:.55}
    .seller-bar-v164{position:sticky;bottom:calc(-24px - env(safe-area-inset-bottom));z-index:3;display:grid;gap:8px;margin:0 -4px calc(-24px - env(safe-area-inset-bottom));padding:12px 4px calc(12px + env(safe-area-inset-bottom));background:var(--milk-2);border-top:1px solid var(--g-line)}
    .seller-bar-v164 p{margin:0}
    .seller-start-list-v158{list-style:none;margin:0;padding:0;display:grid;gap:8px}
    .seller-start-list-v158 li{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:10px 12px;border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface)}
    .seller-start-wish-v158{display:grid;gap:2px;flex:1;min-width:0;min-height:44px;text-align:left;background:none;border:0;padding:0;color:inherit;cursor:pointer;overflow-wrap:anywhere}
    .seller-start-list-v158 .btn{flex:none}`, 'screens');

  /* ---------- Выбор на этом устройстве ---------- */
  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!saved || !Array.isArray(saved.cats) || !(Date.now() - saved.at < DAY)) return null;
      return { cats: saved.cats.filter(isKnownCategory).slice(0, MAX), city: String(saved.city || '').slice(0, 100), go: saved.go === true };
    } catch { return null; /* хранилище недоступно или запись испорчена — начинаем с пустого выбора */ }
  }
  function keep() { if (!user) try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), ...pick })); } catch (e) { gimmiCore.report('seller-pick-save', 'seller-start-v158', e); } }
  function drop() { try { localStorage.removeItem(KEY); } catch (e) { gimmiCore.report('seller-pick-drop', 'seller-start-v158', e); } }
  let pick = null, shown = null;
  const places = p => p.cats.join(', ') + ' · ' + (p.city || 'вся Россия');
  const waits = (n, sum) => n + ' ' + pluralWord(n, 'желание', 'желания', 'желаний') + (sum ? ' на ' + money(sum) : '') + ' ' + pluralWord(n, 'ждёт', 'ждут', 'ждут') + ' цены';

  /* ---------- Числа: тем же запросом, что и каталог ---------- */
  const memo = new Map();
  function load(cats, city, offset = 0) {
    const key = JSON.stringify([user?.id, cats, city, offset]), old = memo.get(key);
    if (old && Date.now() - old.at < 60000) return old.run;
    const filter = filterPayloadV138('sellers', { category: '', city, query: '', sort: 'new' });
    filter.categories = cats.flatMap(category => filterPayloadV138('sellers', { category, query: '' }).categories);
    filter.seller = true;
    const run = Promise.resolve(db.rpc('gimi_catalog_v138', { p_filter: filter, p_offset: offset })).then(({ data, error }) => {
      if (error) throw error;
      mergeRowsV138(data.items || []);
      return data;
    });
    memo.set(key, { at: Date.now(), run });
    run.catch(() => memo.delete(key));
    return run;
  }

  /* ---------- Шаг 1: разделы и город ---------- */
  function open() {
    enterViewV50('seller-start', open);
    const city = pick?.city ?? read()?.city ?? (String(profile?.city || '').trim() || catalogFilterV2321.city || '');
    pick = { cats: pick?.cats || read()?.cats || [], city, go: false };
    modal({
      title: 'Что ты продаёшь и где',
      body: html`<form class="seller-start-v158" data-seller-start-v158 novalidate>
        <div class="fieldset"><label class="fieldlabel" for="sellerStartCityV158">Город</label>
          <input class="field" id="sellerStartCityV158" name="city" maxlength="100" autocomplete="address-level2" placeholder="Вся Россия" value="${city}">
          <p class="small muted">Оставь пустым, если отправляешь или работаешь по всей России.</p></div>
        <fieldset class="seller-start-cats-v158"><legend class="fieldlabel">До трёх разделов</legend></fieldset>
        <div class="seller-bar-v164"><p class="small seller-error-v101" role="alert" data-seller-start-error hidden></p>
          <p role="status" data-seller-start-sum></p>
          <button class="btn block" type="submit" data-main-action-v51>Показать желания</button>
          ${user ? '' : html`<button class="mini-link" type="button" data-action="seller-start-login">У меня уже есть аккаунт</button>`}</div>
      </form>`.toString()
    });
    const form = document.querySelector('[data-seller-start-v158]');
    form.addEventListener('change', event => {
      if (event.target.name === 'cat') pick.cats = [...form.querySelectorAll('[name=cat]:checked')].map(x => x.value);
      if (event.target.name === 'city') { pick.city = event.target.value.trim(); void tiles(form); return; }
      keep(); sync(form);
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      pick.city = form.elements.city.value.trim();
      const error = form.querySelector('[data-seller-start-error]');
      error.hidden = !!pick.cats.length;
      error.textContent = 'Отметь хотя бы один раздел.';
      if (pick.cats.length) void show(form);
    });
    void tiles(form);
  }
  async function tiles(form) {
    const host = form.querySelector('fieldset'), counts = new Map(), city = pick.city;
    keep();
    const draw = ready => {
      const list = categoryTree.map(([, name], i) => ({ name, i, n: counts.get(name) || 0 })).sort((a, b) => b.n - a.n || a.i - b.i);
      host.querySelectorAll('.seller-tile-v164').forEach(x => x.remove());
      host.insertAdjacentHTML('beforeend', html`${list.map(({ name, n }) => html`<label class="seller-tile-v164"><input type="checkbox" name="cat" value="${name}" ${pick.cats.includes(name) ? 'checked' : ''}>
        ${html.raw(gimmiWishArtV159(name, ''))}<b>${name}</b><small>${!ready ? '…' : n ? n + ' ' + pluralWord(n, 'желание', 'желания', 'желаний') : 'пока нет'}</small></label>`)}`.toString());
      sync(form);
    };
    if (!host.querySelector('.seller-tile-v164')) draw(false);
    try {
      const data = await load([], city);
      if (!form.isConnected || pick.city !== city) return;
      for (const [category, n] of Object.entries(data.summary?.categories || {})) { const name = categoryGroup(category)?.[1] || 'Другое'; counts.set(name, (counts.get(name) || 0) + n); }
      draw(true);
    } catch (e) {
      gimmiCore.report('seller-start-counts', 'seller-start-v158', e);
      if (form.isConnected) form.querySelector('[data-seller-start-sum]').textContent = 'Не удалось посчитать желания — выбрать разделы можно и так.';
    }
  }
  function sync(form) {
    for (const box of form.querySelectorAll('[name=cat]')) box.disabled = !box.checked && pick.cats.length >= MAX;
    if (pick.cats.length) form.querySelector('[data-seller-start-error]').hidden = true;
    const line = form.querySelector('[data-seller-start-sum]'), now = JSON.stringify([pick.cats, pick.city]);
    load(pick.cats, pick.city).then(({ total, summary }) => {
      if (!form.isConnected || now !== JSON.stringify([pick.cats, pick.city])) return;
      line.innerHTML = total ? html`<b>${waits(total, summary?.budget)}</b>`.toString() : 'Сейчас здесь тихо — напишем, когда появится желание.';
    }).catch(e => gimmiCore.report('seller-start-sum', 'seller-start-v158', e));
  }

  /* ---------- Шаг 2: желания ---------- */
  async function show(form) {
    const button = form.querySelector('[type=submit]'), error = form.querySelector('[data-seller-start-error]'), actor = user?.id;
    if (button.disabled) return;
    button.disabled = true; keep();
    try {
      if (actor) await subscribe(pick);
      const data = await load(pick.cats, pick.city);
      if (user?.id !== actor || !form.isConnected) return;
      shown = { total: data.total, budget: data.summary?.budget, items: [...data.items], cats: pick.cats, city: pick.city };
      list();
    } catch (e) {
      gimmiCore.report('seller-start', 'seller-start-v158', e);
      if (form.isConnected) { error.textContent = 'Не получилось: ' + gimmiCore.humanError(e); error.hidden = false; }
    } finally { button.disabled = false; }
  }
  function list() {
    const s = shown;
    enterViewV50('seller-start:list', list);
    modal({
      title: s.total ? 'Ждут твоей цены' : 'Пока тихо',
      body: html`<section class="seller-start-v158" data-seller-start-done-v158>
      ${user ? html`<p class="seller-start-ok-v158"><b>Готово — подписка на ${s.cats.join(', ')}.</b> Новые желания придут в уведомления.</p>` : ''}
      <p class="small muted">${places(s)}${s.total ? ' · ' + waits(s.total, s.budget) : ''} <button type="button" class="mini-link" data-action="seller-start-back">Изменить</button></p>
      ${s.total ? html`<ul class="seller-start-list-v158">${s.items.map(r => html`<li>
          <button type="button" class="seller-start-wish-v158" data-action="seller-start-open-v158" data-id="${r.id}"><b>${r.title}</b><span class="small muted">${r.city || 'Вся Россия'} · бюджет ${money(r.budget)}</span></button>
          <button type="button" class="btn" data-action="seller-start-offer-v158" data-id="${r.id}" aria-label="Предложить: ${r.title}">Предложить</button></li>`)}</ul>`
        : html`<p>Сейчас открытых желаний в этих разделах нет — как только покупатель напишет, ты узнаешь первым.</p>`}
      ${s.items.length < s.total ? html`<button class="btn ghost block" type="button" data-action="seller-start-more">Показать ещё</button>` : ''}
      ${user ? html`<button class="btn ghost block" type="button" data-action="seller-start-skip-v158">Все подходящие желания</button>`
        : html`<button class="btn ghost block" type="button" data-action="seller-start-join">Получать такие желания</button><p class="small muted">Нужен аккаунт: разделы и город сохраним подписками.</p>`}
    </section>`.toString()
    });
  }

  /* ---------- Подписки ---------- */
  async function subscribe({ cats, city }) {
    const actor = user.id;
    const { error } = await db.from('seller_subscriptions').upsert(cats.map(category => ({ seller_id: actor, category, city })), { onConflict: 'seller_id,category,city', ignoreDuplicates: true });
    if (error) throw error;
    /* Город спрашиваем один раз: пустой город профиля заполняем этим же ответом. */
    if (city && profile?.id === actor && !String(profile.city || '').trim()) {
      const { error: e } = await db.from('profiles').update({ city }).eq('id', actor);
      if (e) gimmiCore.report('seller-start-city', 'seller-start-v158', e); else if (profile?.id === actor) profile.city = city;
    }
    if (user?.id !== actor) return;
    await loadSellerSubscriptions(); await loadMatchingRequests();
    if (user?.id === actor) renderMatches();
  }
  /* После входа (sellers-v100.js, resume): выбор гостя становится подписками. */
  async function adopt() {
    const saved = read(); drop();
    if (!saved?.go || !saved.cats.length || !user) return false;
    try { await subscribe(saved); toast('Подписки сохранены: ' + places(saved)); return true; } catch (e) {
      gimmiCore.report('seller-start-adopt', 'seller-start-v158', e);
      toast('Не удалось сохранить подписки: ' + gimmiCore.humanError(e)); return false;
    }
  }
  const go = () => { if (!pick?.cats.length || user) return false; pick.go = true; keep(); return true; };
  hooks.on('offer:open', () => { go(); }, { order: 100, module: 'seller-start-v158' });
  /* Вход просят при отправке предложения: пояснение ставит offer-return-v115 сразу после открытия окна, здесь — дополняем его. */
  hooks.on('auth:opened', () => queueMicrotask(() => {
    const note = !user && pick?.go && document.querySelector('#modal .auth-draft-v113');
    if (note) note.textContent += ' Разделы и город сохраним подписками: ' + places(pick) + '.';
  }), { order: 120, module: 'seller-start-v158' });

  actions.on('seller-start-login', () => { closeModal(); openSellerAuthV101(); });
  actions.on('seller-start-join', () => { go(); closeModal(); openSellerAuthV101(); });
  actions.on('seller-start-back', open);
  actions.on('seller-start-skip-v158', () => { closeModal(); if (mode !== 'matches') openSellerMatches(); });
  actions.on('seller-start-open-v158', el => showRequest(el.dataset.id));
  actions.on('seller-start-offer-v158', el => openOffer(el.dataset.id));
  actions.on('seller-start-more', async el => {
    el.disabled = true;
    const s = shown;
    try { s.items.push(...(await load(s.cats, s.city, s.items.length)).items); if (el.isConnected && s === shown) list(); } catch (e) { el.disabled = false; toast(gimmiCore.humanError(e)); }
  });

  window.gimmiSellerStartV158 = { open, adopt };
})();
