/* ГИММИ 151 (CL-018): вход в «Мой спрос» — личное пространство покупателя.
   Здесь только лёгкая часть: страница #demand, пункт меню профиля, раздел документов в окне сделки и ленивая загрузка.
   Сам раздел (покупки, расходы, экономия, документы, гарантии) — demand-page-v151.js, грузится при первом открытии. */
(() => {
  'use strict';
  if (window.demandV151) return;
  const HASH = '#demand', FILE = 'demand-page-v151.js';
  let loading = null;
  function load() {
    if (window.demandPageV151) return Promise.resolve(window.demandPageV151);
    if (!loading) loading = gimmiCore.lazy(FILE, () => window.demandPageV151).catch(error => { loading = null; throw error; });
    return loading;
  }

  /* CL2-UX-12: «Повторить желание» / «Купить снова» на странице завершённой сделки — раздел грузится по нажатию. */
  for (const [name, seller] of [['deal-repeat-v157', false], ['deal-rebuy-v157', true]])
    gimmiCore.actions.on(name, el => load().then(m => m.repeatFromDeal(el, seller)).catch(e => { gimmiCore.report(name, 'demand-v151', e); toast('Не удалось открыть повтор желания'); }));

  /* ---------- Страница ---------- */
  const home = document.getElementById('home');
  const page = document.createElement('section');
  page.id = 'demand'; page.className = 'page demand-v151'; page.setAttribute('aria-labelledby', 'demandTitleV151');
  page.innerHTML = '<div class="dm-head-v151"><p class="dm-kicker-v151">Личный кабинет покупателя</p><div role="heading" aria-level="2" class="dm-title-v151" id="demandTitleV151">Мой спрос</div></div><div id="demandRootV151" class="dm-root-v151" aria-busy="true"></div>';
  if (home) home.after(page);
  const isOpen = () => typeof mode !== 'undefined' && mode === 'demand';
  function skeleton() {
    const root = document.getElementById('demandRootV151');
    if (root && !root.childElementCount) root.innerHTML = '<div class="dm-skel-v151" aria-hidden="true"><i></i><i></i><i></i></div><div class="dm-skel-card-v151" aria-hidden="true"></div><div class="dm-skel-card-v151" aria-hidden="true"></div><p class="sr-only">Загрузка…</p>';
  }
  async function render() {
    skeleton();
    try { const m = await load(); if (isOpen()) m.render(document.getElementById('demandRootV151')); }
    catch (e) { const root = document.getElementById('demandRootV151'); if (root && isOpen()) root.innerHTML = `<div class="empty"><p>${esc(e.message || 'Раздел не загрузился')}</p><button class="btn ghost" type="button" onclick="openDemandV151()">Повторить</button></div>`; }
  }
  function sync() {
    if (isOpen()) {
      if (location.hash !== HASH) history.replaceState(history.state, '', location.pathname + location.search + HASH);
      window.scrollTo(0, 0); render();
    } else if (location.hash === HASH) history.replaceState(history.state, '', location.pathname + location.search);
  }
  if (typeof navigate === 'function' && !navigate.demandV151) {
    const base = navigate;
    navigate = function () { const r = base.apply(this, arguments); sync(); return r; };
    navigate.demandV151 = true;
  }
  /* ГИММИ 158 (AUDIT-087): «Мой спрос» (покупки, повтор желания, гарантии) открывается и из «Моих дел». */
  gimmiCore.actions.on('open-demand-v158', () => window.openDemandV151());
  window.openDemandV151 = () => {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    if (document.getElementById('overlay')?.classList.contains('show') && typeof closeModal === 'function') closeModal();
    if (!isOpen()) navigate('demand'); else render();
  };
  window.addEventListener('hashchange', () => {
    if (location.hash === HASH && !isOpen()) window.openDemandV151();
    else if (location.hash !== HASH && isOpen()) navigate('home');
  });
  // Прямая ссылка …/#demand: открываем после загрузки данных и входа.
  if (location.hash === HASH) {
    let tries = 0;
    const t = setInterval(() => {
      tries++;
      if (typeof user !== 'undefined' && user && typeof db !== 'undefined' && db) { clearInterval(t); if (!isOpen()) navigate('demand'); }
      else if (tries > 40) { clearInterval(t); if (typeof user === 'undefined' || !user) window.openDemandV151(); }
    }, 300);
  }

  /* ---------- Меню профиля: группа «Покупки» и быстрая кнопка ---------- */
  if (typeof fullProfileMenuV36 === 'function' && !fullProfileMenuV36.demandV151) {
    const base = fullProfileMenuV36;
    fullProfileMenuV36 = function (btn) {
      let html = base.apply(this, arguments);
      const marker = 'data-profile-group="🛍️ Покупки">';
      const at = html.indexOf(marker);
      if (at >= 0) {
        const grid = html.indexOf('<div class="profile-menu-grid">', at);
        const count = html.slice(at).match(/<span class="profile-group-count">(\d+)<\/span>/);
        if (grid > 0) {
          const insertAt = grid + '<div class="profile-menu-grid">'.length;
          html = html.slice(0, insertAt) + btn('🧾 Мой спрос: покупки, чеки и гарантии', 'openDemandV151()') + html.slice(insertAt);
          if (count) html = html.slice(0, at) + html.slice(at).replace(count[0], `<span class="profile-group-count">${Number(count[1]) + 1}</span>`);
        }
      }
      return html;
    };
    fullProfileMenuV36.demandV151 = true;
  }
  /* Короткий профиль: кнопка сразу в разметке ярлыков (без ожидания перерисовки). */
  if (typeof compactProfileV30 === 'function' && !compactProfileV30.demandV151) {
    const base = compactProfileV30;
    compactProfileV30 = function (btn) {
      const html = base.apply(this, arguments);
      try {
        if (typeof html !== 'string' || html.includes('data-demand-open-v151') || !html.startsWith('<div class="profile-shortcuts">')) return html;
        const mine = btn('🧾 Мой спрос', 'openDemandV151()').replace('<button ', '<button data-demand-open-v151 ');
        const at = '<div class="profile-shortcuts">'.length;
        return html.slice(0, at) + mine + html.slice(at);
      } catch { return html; }
    };
    compactProfileV30.demandV151 = true;
  }
  let timer = 0;
  function paint() {
    timer = 0;
    const shortcuts = document.querySelector('#profile .profile-shortcuts');
    if (shortcuts && !shortcuts.querySelector('[data-demand-open-v151]')) {
      const b = document.createElement('button'); b.type = 'button'; b.className = shortcuts.querySelector('button')?.className || 'btn ghost';
      b.dataset.demandOpenV151 = ''; b.textContent = '🧾 Мой спрос'; b.addEventListener('click', () => window.openDemandV151());
      shortcuts.prepend(b);
    }
    // ГИММИ 156: дубль в сетке прячем и явным классом — WebKit не всегда пересчитывает правило :has()
    // (profile-help-v154.css) после смены режима «Покупатель»/«Продавец».
    if (shortcuts) {
      const tile = !!document.querySelector('#profileContent .actions153 [data-work="demand"]');
      shortcuts.querySelectorAll('[data-demand-open-v151]').forEach(x => x.classList.toggle('dm-dup-v156', tile));
    }
  }
  // ГИММИ 158 (AUDIT-026): кнопка «Мой спрос» — только в профиле, наблюдаем страницу профиля, а не весь документ.
  const profilePage = document.getElementById('profile');
  if (profilePage) new MutationObserver(() => { if (!timer) timer = setTimeout(paint, 150); }).observe(profilePage, { childList: true, subtree: true });

  /* ---------- Окно сделки: чеки и документы для обоих участников ---------- */
  if (typeof openDealFlow === 'function' && !openDealFlow.demandV151) {
    const base = openDealFlow;
    openDealFlow = async function (id) {
      const r = await base.apply(this, arguments);
      const host = document.getElementById('dealFlowPanel');
      if (host && host.isConnected && !host.querySelector('[data-deal-docs-v151]')) {
        const box = document.createElement('section'); box.className = 'dm-dealdocs-v151'; box.dataset.dealDocsV151 = id;
        box.innerHTML = '<h3>Чеки и документы</h3><p class="small muted">Загрузка…</p>';
        host.append(box);
        try { const m = await load(); if (box.isConnected) m.dealDocs(box, id); }
        catch { if (box.isConnected) box.innerHTML = '<h3>Чеки и документы</h3><p class="small muted">Раздел документов не загрузился. Закрой окно и открой сделку снова.</p>'; }
      }
      return r;
    };
    openDealFlow.demandV151 = true;
  }
  window.demandV151 = { load };
})();
