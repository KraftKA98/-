/* ГИММИ 164 (новый аудит, п. 426; 164.3.113 — и на главной): сдвиг карточки влево открывает «Слежу» и «Скрыть».
   Только касание, только вошедшему (гостю «Скрыть» недоступно), только вид списком: желания и группы на главной и в каталоге,
   встречи «Идём вместе» в «Актуальных» (164.3.115; у встречи одна кнопка — «Скрыть»). Свою группу скрыть нельзя — только «Слежу». Вертикальную прокрутку ведёт сам браузер (touch-action: pan-y)
   и забирает жест себе — тогда карточка не трогается. Вправо жест не занят, касание у края экрана не берём: там системные
   «назад» и «вперёд». Кнопки — одна общая панель под сдвинутой карточкой, в разметку карточки ничего не добавляется.
   Те же действия есть кнопками: сердечко на карточке, «⋯» в каталоге, «Скрыть: неинтересно» в окне желания, группы и встречи. При «меньше движения» карточка
   встаёт на место без пружины, а подсказка — текстом. Файл по требованию: view-v69.js, вошедшему на устройстве с касаниями. */
(() => {
  if (window.gimmiSwipe) return;
  const HOME = '#homeRequests:not([data-view-v69="grid"]) > ';
  const ROWS = `#catalogRequests > .g-wish--row,#catalogRequests:not([data-view-v69="grid"]) > .crowd-card-v44,${HOME}.g-wish--tile,${HOME}.crowd-card-v44,#meet [data-hide-v164]`;
  const signedIn = () => typeof user !== 'undefined' && !!user;
  const onCatalog = () => typeof mode === 'undefined' || mode === 'catalog';
  const followed = (id, kind) => (kind === 'crowd' ? typeof crowdSavedV45 !== 'undefined' && crowdSavedV45.has(id) : typeof favorites !== 'undefined' && !!favorites.has?.(id));
  const HEART = '<path d="M12 20s-7-4.4-7-9.6A4 4 0 0 1 12 8a4 4 0 0 1 7 2.4C19 15.6 12 20 12 20z"/>';
  const EYEOFF = '<path d="M3 3l18 18"/><path d="M10.6 5.1A9.6 9.6 0 0 1 12 5c5 0 9 5 9 7a10.8 10.8 0 0 1-2.6 3.4M6.3 6.3C4.2 7.7 3 9.8 3 12c0 2 4 7 9 7a9.5 9.5 0 0 0 4.4-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>';
  const ic = path => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${path}</svg>`;
  const SW = { wide: 164, card: null, id: '', kind: 'wish', x: 0, open: false, drag: null, panel: null, endAt: 0, hinted: false, timer: 0 };
  const stillV164 = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motionV64 === 'off';
  const springV164 = () => (stillV164() ? 'none' : '.38s cubic-bezier(.2,1.4,.4,1)');
  gimmiCore.style(
    'catalog-swipe-v164',
    ROWS.replaceAll(' > ', '>') + '{touch-action:pan-y pinch-zoom}' +
      '.wswipe-v164{position:fixed;z-index:1;display:flex;justify-content:flex-end;gap:8px;overflow:hidden;box-sizing:border-box}' +
      '.wswipe-v164>button{flex:0 0 74px;display:grid;place-content:center;justify-items:center;gap:6px;padding:0;border:0;border-radius:var(--g-radius-md,14px);background:var(--g-mist);color:var(--g-green);font:inherit;font-size:14px;font-weight:600;cursor:pointer}' +
      '.wswipe-v164>button[hidden]{display:none}' +
      '.wswipe-v164>button:first-child{background:var(--g-pine);color:var(--g-surface)}' +
      '.wswipe-v164>button[aria-pressed=true] svg{fill:currentColor}' +
      '.wswipe-v164>button:focus-visible{outline:3px solid var(--g-green);outline-offset:-3px}' +
      '.wswipe-v164 svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}' +
      '@media (pointer:coarse){#catalog.swipe-v164 #catalogRequests>.g-wish--row .wfav-v152:not(.is-saved){display:none}}',
    'screens'
  );
  const swipeRow = t => t.closest?.(ROWS);
  function swipePanel() {
    if (SW.panel) return SW.panel;
    const el = document.createElement('div');
    el.className = 'wswipe-v164';
    el.hidden = true;
    el.innerHTML = `<button type="button" data-action="swipe-follow">${ic(HEART)}<span>Слежу</span></button><button type="button" data-action="swipe-hide">${ic(EYEOFF)}<span>Скрыть</span></button>`;
    document.body.append(el);
    return (SW.panel = el);
  }
  function swipeSet(x, smooth) {
    const card = SW.card,
      panel = swipePanel();
    if (!card) return;
    SW.x = x;
    card.style.transition = smooth ? 'translate ' + springV164() : 'none';
    card.style.translate = x ? x + 'px 0' : '';
    panel.style.transition = smooth ? 'width ' + springV164() : 'none';
    panel.style.width = Math.max(0, -x) + 'px';
  }
  /* Кнопки — ровно по карточке. Размер — без сжатия под пальцем (:active у карточки встречи). */
  function swipePlace() {
    const { card } = SW,
      panel = swipePanel(),
      box = card.getBoundingClientRect();
    panel.style.top = box.top - (card.offsetHeight - box.height) / 2 + 'px';
    panel.style.height = card.offsetHeight + 'px';
    panel.style.right = Math.max(0, document.documentElement.clientWidth - box.right + SW.x - (card.offsetWidth - box.width) / 2) + 'px';
  }
  function swipeTake(card) {
    if (SW.card === card) return; // панель уже стоит под этой строкой
    swipeClose(true);
    const panel = swipePanel();
    SW.card = card;
    const { wishId, crowdCardV43: crowd, meetCardV101: meet } = card.dataset;
    SW.kind = crowd ? 'crowd' : meet ? 'meet' : 'wish';
    SW.id = wishId || crowd || meet || '';
    const [follow, hide] = panel.children;
    follow.hidden = !!meet; // за встречей не следят: там «Мне интересно», и об этой отметке узнаёт автор
    hide.hidden = !!crowd && ('own' in card.dataset || (!!card.closest('#catalogRequests') && crowdStateV164 !== 'open')); // своё, «Мои» и «Завершённые» не скрываем
    SW.wide = follow.hidden || hide.hidden ? 82 : 164;
    swipePlace();
    panel.firstElementChild.setAttribute('aria-pressed', String(followed(SW.id, SW.kind)));
    panel.hidden = false;
  }
  function swipeClose(now) {
    const card = SW.card;
    if (!card) return;
    SW.open = false;
    swipeSet(0, !now);
    const done = () => {
      if (SW.card !== card || SW.x || SW.drag?.on) return; // палец ещё может лежать на экране (долгое касание мимо) — это не новый сдвиг
      card.style.transition = '';
      swipePanel().hidden = true;
      SW.card = null;
      SW.id = '';
      document.dispatchEvent(new Event('gimmi:swiped')); // карточка на месте: список встреч может обновиться (аудит 116, п. 679)
    };
    if (now || stillV164()) done();
    else setTimeout(done, 420);
  }
  const down = event => {
    if (event.pointerType !== 'touch' || !event.isPrimary || !signedIn()) return;
    const card = swipeRow(event.target);
    if (!card || event.clientX < 24 || event.clientX > innerWidth - 24) return;
    SW.drag = { card, id: event.pointerId, x: event.clientX, y: event.clientY, from: SW.open && SW.card === card ? -SW.wide : 0, on: false, shut: SW.endAt === event.timeStamp };
  };
  const move = event => {
    const d = SW.drag;
    if (!d || event.pointerId !== d.id) return;
    const dx = event.clientX - d.x,
      dy = event.clientY - d.y;
    if (!d.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) return void (SW.drag = null); // это прокрутка
      if (Math.abs(dx) < 10) return;
      if (dx > 0 && !d.from) return void (SW.drag = null); // вправо жест не занят
      d.on = true; // касание и так ведёт тот узел, с которого началось, — отдельно захватывать указатель не нужно
      swipeTake(d.card);
    }
    d.v = (event.clientX - (d.last ?? d.x)) / Math.max(1, event.timeStamp - (d.at || 0)); // скорость пальца — для общего решения gimmiCore.flung (п. 435)
    d.last = event.clientX;
    d.at = event.timeStamp;
    const x = Math.min(0, d.from + dx);
    swipeSet(x < -SW.wide ? -SW.wide - (-SW.wide - x) * 0.3 : x, false); // дальше кнопок — с сопротивлением
  };
  const swipeEnd = event => {
    const d = SW.drag;
    if (!d || event.pointerId !== d.id) return;
    SW.drag = null;
    SW.endAt = d.on || d.from || d.shut ? event.timeStamp : SW.endAt; // shut: это касание закрыло кнопки другой строки — и долгое тоже ничего не нажмёт
    if (!d.on) return void (d.from && swipeClose()); // касание открытой строки просто закрывает кнопки
    const v = event.timeStamp - d.at > 90 ? 0 : d.v; // палец остановился — скорости нет
    const open = event.type === 'pointerup' && (d.from ? !gimmiCore.flung(SW.x + SW.wide, v, SW.wide) : gimmiCore.flung(-SW.x, -v, SW.wide));
    if (!open) return void swipeClose();
    SW.open = true;
    swipePlace(); // страница могла сдвинуться под пальцем: сверху что-то догрузилось или спряталось
    swipeSet(-SW.wide, true); // упругий доезд до кнопок
  };
  /* палец отпущен после сдвига или кнопки закрыты касанием мимо — это не нажатие на то, что оказалось под пальцем */
  const guard = event => !!SW.endAt && event.timeStamp - SW.endAt <= 350;
  const mute = event => {
    if (!guard(event)) return;
    event.stopPropagation();
    event.preventDefault();
  };
  /* ленту перерисовали, пока кнопки открыты: прежней карточки на странице уже нет — убираем и кнопки */
  const redrawn = new MutationObserver(() => {
    if (SW.card && !SW.card.isConnected) {
      SW.drag = null;
      swipeClose(true);
    }
  });
  for (const id of ['catalogRequests', 'homeRequests', 'meet']) {
    const list = document.getElementById(id);
    if (!list) continue;
    list.addEventListener('pointerdown', down);
    list.addEventListener('pointermove', move);
    list.addEventListener('pointerup', swipeEnd);
    list.addEventListener('pointercancel', swipeEnd);
    list.addEventListener('click', mute, true);
    redrawn.observe(list, { childList: true, subtree: id === 'meet' }); // раздел встреч рисует свой список внутри
  }
  document.addEventListener('pointerdown', event => {
    if (event.isPrimary) SW.drag = null; // прежнее касание могло оборваться без pointerup (строку перерисовали под пальцем)
    if (!SW.card || event.target.closest?.('.wswipe-v164') || swipeRow(event.target) === SW.card) return;
    if (SW.open) SW.endAt = event.timeStamp;
    swipeClose();
  }, true);
  addEventListener(
    'scroll',
    () => {
      if (SW.card && !SW.drag) swipeClose(true);
      if (!SW.hinted && !SW.timer && onCatalog()) SW.timer = setTimeout(swipeHint, 700);
    },
    { passive: true }
  );
  gimmiCore.hooks.on('navigate:before', () => swipeClose(true), { module: 'swipe-row-v164' });
  gimmiCore.actions.on('swipe-follow', () => {
    const { id, kind } = SW,
      toggle = () => (kind === 'crowd' ? toggleCrowdFavoriteV45(id) : toggleFavoriteFromFeed(id)),
      was = followed(id, kind);
    swipeClose(true);
    if (!id) return;
    Promise.resolve(toggle())
      .then(() => {
        if (!was && followed(id, kind) && typeof offerUndoV57 === 'function') offerUndoV57(kind === 'crowd' ? 'Слежу за группой' : 'Слежу за желанием', toggle);
      })
      .catch(error => gimmiCore.report('swipe_follow', 'swipe-row-v164', error));
  });
  gimmiCore.actions.on('swipe-hide', el => {
    const { id, kind, card } = SW,
      title = card?.querySelector('h3')?.textContent.trim() || '';
    swipeClose(true);
    if (!id) return;
    if (kind === 'wish') Promise.resolve(hideDiscoveryRequest(id, el)).catch(error => gimmiCore.report('swipe_hide', 'swipe-row-v164', error));
    else void workspaceBusy(el, () => hideCardV164(kind, id, true, title)); // ошибку покажет workspaceBusy
  });
  /* первый раз — показать жест: верхняя строка на миг сдвигается и возвращается (при «меньше движения» — одна строка текста) */
  function swipeHint() {
    SW.timer = 0;
    const list = document.getElementById('catalogRequests');
    if (SW.hinted) return;
    if (!matchMedia('(pointer:coarse)').matches) return void (SW.hinted = true); // без касаний жеста нет — и подсказывать нечего
    if (SW.card || !signedIn() || !onCatalog()) return;
    /* строка, которая сейчас на виду (шапка каталога на телефоне высокая — первая строка может начинаться у нижнего края) */
    const card = [...list.querySelectorAll(':scope > .g-wish--row')].slice(0, 12).find(c => {
      const box = c.getBoundingClientRect();
      return box.top >= 60 && box.top <= innerHeight - 200;
    });
    if (!card) return; // ни одной строки на виду — попробуем после прокрутки
    SW.hinted = true;
    try {
      if (localStorage.getItem('gimmi-swipe-hint-v164')) return;
      localStorage.setItem('gimmi-swipe-hint-v164', '1');
    } catch {
      return; /* хранилище недоступно — подсказку не показываем, чтобы не повторять её каждый раз */
    }
    if (stillV164()) return void toast('Сдвинь строку влево — «Слежу» или «Скрыть»');
    swipeTake(card);
    swipeSet(-74, true);
    setTimeout(() => void (SW.card === card && !SW.open && !SW.drag && swipeClose()), 900);
  }
  const ready = () => {
    document.getElementById('catalog')?.classList.toggle('swipe-v164', signedIn());
    swipeClose(true);
    if (!SW.hinted && !SW.timer && onCatalog()) SW.timer = setTimeout(swipeHint, 1200);
  };
  gimmiCore.hooks.on('catalog:after', ready, { order: 330, module: 'swipe-row-v164' });
  ready();
  /* карточка этого списка сдвинута или её ведёт палец: перерисовывать список сейчас нельзя */
  const held = list => [SW.card, SW.drag?.card].some(card => !!card && list.contains(card));
  window.gimmiSwipe = { guard, held };
})();
