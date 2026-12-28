/* Гимми 64 — интерактив премиального интерфейса. Данные, права и обработчики остаются в прежних файлах. */
(() => {
  const root = document.documentElement;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* хранилище недоступно */ } }
  };

  /* ---------- Режим движения: системная настройка, слабое устройство или выбор человека ---------- */
  const weakDevice = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) || navigator.connection?.saveData;
  const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
  function motionOn() {
    const saved = store.get('gimi-motion-v64');
    if (saved === 'on' || saved === 'off') return saved === 'on';
    return !reducedQuery.matches && !weakDevice;
  }
  function applyMotion() {
    const on = motionOn();
    root.dataset.motionV64 = on ? 'on' : 'off';
    const button = document.getElementById('motionToggleV64');
    if (button) {
      button.textContent = on ? 'Отключить анимации' : 'Включить анимации';
      button.setAttribute('aria-pressed', String(!on));
    }
  }
  window.toggleMotionV64 = () => { store.set('gimi-motion-v64', motionOn() ? 'off' : 'on'); applyMotion(); };
  reducedQuery.addEventListener?.('change', applyMotion);

  /* ---------- Строка желания ---------- */
  window.submitWishBarV64 = event => {
    event.preventDefault();
    const input = document.getElementById('wishInputV64');
    const text = input.value.trim().slice(0, 120);
    if (text && text.length < 4) {
      const bar = document.getElementById('wishBarV64');
      bar.classList.remove('shake-v64');
      void bar.offsetWidth;
      bar.classList.add('shake-v64');
      toast('Опиши желание чуть подробнее — от 4 символов');
      input.focus();
      return false;
    }
    openRequest(text ? { title: text } : {});
    return false;
  };
  window.wishHintV64 = button => {
    const input = document.getElementById('wishInputV64');
    input.value = button.textContent.trim();
    input.focus();
  };
  window.wantV64 = () => {
    if (typeof mode !== 'undefined' && mode === 'home') {
      const input = document.getElementById('wishInputV64');
      const text = input?.value.trim() || '';
      if (text) return window.submitWishBarV64({ preventDefault() {} });
      /* 164.3.10 (аудит, п. 033): на главной один вход в создание желания — поле; кнопка «Хочу» ведёт к нему. */
      if (!text && input && input.offsetParent) {
        const away = input.getBoundingClientRect().bottom < 0 || input.getBoundingClientRect().top > innerHeight;
        if (away) input.scrollIntoView({ behavior: motionOn() ? 'smooth' : 'auto', block: 'center' });
        setTimeout(() => input.focus({ preventScroll: true }), away && motionOn() ? 500 : 0);
        return;
      }
    }
    openRequest({});
  };

  /* CL2-PERF-05: бесконечные анимации первого экрана и бегущей строки замирают, когда их не видно. */
  function pauseOffscreen() {
    if (!('IntersectionObserver' in window)) return;
    const watch = new IntersectionObserver(entries => {
      for (const e of entries) { if (e.isIntersecting) delete e.target.dataset.offscreenV157; else e.target.dataset.offscreenV157 = ''; }
    });
    for (const el of document.querySelectorAll('#heroV64, .ticker-v64')) watch.observe(el);
  }

  /* ---------- 3D-сцена первого экрана ---------- */
  function initStage() {
    const hero = document.getElementById('heroV64');
    const inner = hero?.querySelector('.stage-inner-v64');
    if (!hero || !inner) return;
    if (finePointer) {
      hero.addEventListener('pointermove', event => {
        if (!motionOn()) return;
        const rect = hero.getBoundingClientRect();
        inner.style.setProperty('--rx', (((event.clientX - rect.left) / rect.width - .5) * 14).toFixed(2));
        inner.style.setProperty('--ry', (((event.clientY - rect.top) / rect.height - .5) * -10).toFixed(2));
      });
      hero.addEventListener('pointerleave', () => { inner.style.setProperty('--rx', 0); inner.style.setProperty('--ry', 0); });
    }
  }

  addEventListener('resize', () => requestAnimationFrame(placeIndicator));

  /* ---------- Появление карточек при прокрутке ---------- */
  const revealSelector = '.social-feed>.card,#catalogRequests>.card,.home-path-v32,.cat,.seller-entry-v35,#activityContent>.card,#directChatListV237>.card,#chatList>.card';
  let firstPaint = true;
  setTimeout(() => { firstPaint = false; }, 2500);
  const revealObserver = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('in-v64');
      revealObserver.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -6% 0px' }) : null;
  function prepareReveal(scope) {
    if (!revealObserver || !motionOn()) return;
    let order = 0;
    // 164.3.65 (аудит, п. 064): сначала читаем места всех карточек, потом меняем классы. Вперемежку каждое чтение
    // заставляло браузер пересчитывать раскладку заново — столько раз, сколько карточек.
    const fresh = [];
    for (const node of scope.querySelectorAll(revealSelector)) if (!node.dataset.revealV64) fresh.push([node, node.getBoundingClientRect()]);
    for (const [node, rect] of fresh) {
      node.dataset.revealV64 = '1';
      const visible = rect.top < innerHeight && rect.bottom > 0;
      /* Уже видимые блоки не прячем при обновлении списка, чтобы лента не мигала. */
      if (visible && !firstPaint) continue;
      node.classList.add('reveal-v64');
      node.style.setProperty('--d', (visible ? Math.min(order++, 8) * 55 : 0) + 'ms');
      revealObserver.observe(node);
    }
  }

  /* ---------- Наклон и подсветка интерактивных плиток ---------- */
  function initTilt() {
    if (!finePointer) return;
    const selector = '.wish-card,.crowd-card-v44,.home-path-v32,.cat';
    let current = null;
    const reset = node => { node.style.removeProperty('--tx'); node.style.removeProperty('--ty'); };
    document.addEventListener('pointermove', event => {
      if (!motionOn()) return;
      const node = event.target.closest?.(selector);
      if (current && current !== node) { reset(current); current = null; }
      if (!node) return;
      current = node;
      const rect = node.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width, y = (event.clientY - rect.top) / rect.height;
      const power = node.matches('.wish-card,.crowd-card-v44') ? 3 : 8;
      node.style.setProperty('--tx', ((x - .5) * power).toFixed(2));
      node.style.setProperty('--ty', ((.5 - y) * power).toFixed(2));
      node.style.setProperty('--gx', (x * 100).toFixed(0) + '%');
      node.style.setProperty('--gy', (y * 100).toFixed(0) + '%');
    }, { passive: true });
    document.addEventListener('pointerleave', () => { if (current) reset(current); current = null; });
  }

  /* ---------- Магнитные кнопки (только мышь) ---------- */
  function initMagnet() {
    if (!finePointer) return;
    document.addEventListener('pointermove', event => {
      if (!motionOn()) return;
      for (const button of document.querySelectorAll('.want-v64,.header-want-v64')) {
        const rect = button.getBoundingClientRect();
        if (!rect.width) continue;
        const dx = event.clientX - (rect.left + rect.width / 2), dy = event.clientY - (rect.top + rect.height / 2);
        const near = Math.abs(dx) < rect.width / 2 + 46 && Math.abs(dy) < rect.height / 2 + 46;
        button.style.translate = near ? `${(dx * .22).toFixed(1)}px ${(dy * .28).toFixed(1)}px` : '';
        button.style.setProperty('--mx', near ? (dx * .08).toFixed(1) + 'px' : '0px');
        button.style.setProperty('--my', near ? (dy * .1).toFixed(1) + 'px' : '0px');
      }
    }, { passive: true });
  }

  /* ---------- Нижний док: скользящий индикатор ---------- */
  function placeIndicator() {
    const dock = document.querySelector('.bottom');
    if (!dock) return;
    const active = dock.querySelector('.nav.active');
    if (!active) { dock.style.setProperty('--io', 0); return; }
    dock.style.setProperty('--io', 1);
    dock.style.setProperty('--ix', active.offsetLeft + 'px');
    dock.style.setProperty('--iw', active.offsetWidth + 'px');
    /* первый раз подложка встаёт на место без движения: до этого её рисовал сам пункт */
    if (!dock.style.getPropertyValue('--it')) requestAnimationFrame(() => requestAnimationFrame(() => dock.style.setProperty('--it', 'var(--motion-slow)')));
  }

  /* Аудит 164.3.117, п. 769: на компьютере меню нарисовано вверху — с клавиатуры оно тоже сразу после логотипа, а не после
     всей страницы. На телефоне меню внизу и в порядке обхода последнее, как было. */
  function initDockOrder() {
    const dock = document.querySelector('nav.bottom'), head = document.querySelector('.app>header'), wide = matchMedia('(min-width:1024px)');
    if (!dock || !head) return;
    const home = document.createComment('nav.bottom');
    dock.before(home);
    const place = () => { if (wide.matches) head.querySelector('.brand').after(dock); else home.after(dock); };
    wide.addEventListener('change', place);
    place();
  }

  /* Повторное нажатие на активный раздел возвращает к началу страницы. */
  function initDockTop() {
    const dock = document.querySelector('.bottom');
    if (!dock) return;
    dock.addEventListener('click', event => {
      const tab = event.target.closest('.nav');
      if (!tab || !tab.classList.contains('active')) return;
      setTimeout(() => {
        if (!tab.classList.contains('active')) return;
        scrollTo({ top: 0, behavior: motionOn() ? 'smooth' : 'auto' });
      }, 40);
    }, true);
  }

  /* Логотип: на главную и к началу страницы. */
  window.goHomeV68 = () => {
    const smooth = motionOn() ? 'smooth' : 'auto';
    if (typeof mode !== 'undefined' && mode !== 'home') { try { navigate('home'); } catch (error) { console.warn('ГИММИ: переход на главную', error); } }
    setTimeout(() => scrollTo({ top: 0, behavior: smooth }), 60);
  };

  /* ---------- Шапка: знак бренда и кнопка «Хочу» ---------- */
  function initHeader() {
    const row = document.querySelector('header>.row');
    if (row && !document.getElementById('headerWantV64')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'headerWantV64';
      button.className = 'header-want-v64';
      button.textContent = 'Хочу';
      button.setAttribute('aria-label', 'Создать желание');
      button.onclick = () => window.wantV64();
      row.prepend(button);
    }
    syncHeaderWant();
  }
  function syncHeaderWant() {
    const button = document.getElementById('headerWantV64');
    const bar = document.getElementById('wishBarV64');
    if (!button || !bar) return;
    const home = document.getElementById('home').classList.contains('active');
    button.hidden = home && bar.getBoundingClientRect().bottom > 70;
  }
  addEventListener('scroll', syncHeaderWant, { passive: true });

  /* ---------- Бегущая строка: только настоящие открытые желания из ленты ---------- */
  function updateTicker() {
    const ticker = document.getElementById('tickerV64');
    if (!ticker) return;
    const titles = [...new Set([...document.querySelectorAll('#homeRequests .wish-card h3')].map(node => node.textContent.trim()).filter(Boolean))].slice(0, 14);
    const key = titles.join('|');
    if (ticker.dataset.key === key) return;
    ticker.dataset.key = key;
    if (titles.length < 3) { ticker.hidden = true; return; }
    const track = ticker.querySelector('.ticker-track-v64');
    track.textContent = '';
    for (const pass of [0, 1]) for (const title of titles) {
      const item = document.createElement('span');
      item.textContent = title;
      if (pass) item.setAttribute('aria-hidden', 'true');
      track.append(item);
    }
    track.style.setProperty('--dur', Math.max(24, titles.length * 6) + 's');
    ticker.hidden = false;
  }

  /* ---------- Жест закрытия окна и его обратный путь — sheet-v164.js, вместе с первым открытым окном ---------- */
  const initSwipe = () => gimmiCore.hooks.once('modal:opened', () => gimmiCore.lazy('motion-v164.js', () => window.gimmiMotion)
    .then(() => gimmiCore.lazy('sheet-v164.js', () => window.gimmiSheet)).catch(error => gimmiCore.report('sheet', 'premium-v64', error)));

  /* ---------- Запуск ---------- */
  let syncTimer = 0;
  function syncUi() {
    syncTimer = 0;
    placeIndicator();
    syncHeaderWant();
    prepareReveal(document);
    updateTicker();
  }
  function init() {
    applyMotion();
    initHeader();
    initStage();
    pauseOffscreen();
    initTilt();
    initMagnet();
    initSwipe();
    initDockOrder();
    initDockTop();
    /* CL2-DES-02: подсказка в поле желания статичная («Например, кофемашина»), без печатающейся анимации. */
    syncUi();
    new MutationObserver(() => { if (!syncTimer) syncTimer = setTimeout(syncUi, 120); }).observe(document.querySelector('.app'), { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    document.fonts?.ready.then(placeIndicator);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
