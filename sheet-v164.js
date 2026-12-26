// ГИММИ (новый аудит, п. 431): окно идёт за пальцем и возвращается в свою карточку.
//  · окно прокручено до верха — его можно потянуть вниз за любое место; окно с формой и окно, где человек уже печатает, —
//    только за верхнюю полосу 72 px, чтобы не закрыть набранное; чат из жеста исключён, как и раньше;
//  · решает gimmiCore.flung: и путь, и скорость. Передумал — пружина возвращает окно;
//  · закрытие любым способом (смах, крестик, «назад», Esc) играет один обратный путь: желание садится в свою карточку,
//    и она на миг подсвечена; карточки на экране нет — окно уходит вниз. «Меньше движения» — закрывается сразу.
// Само закрытие (closeModal) не меняется и не ждёт анимации: слой .is-leaving только показывает уходящее окно и нажатий не ловит.
// Загружается с первым открытым окном (premium-v64.js). Как окно вырастает из карточки — fixes-v158.js (п. 069).
(() => {
  'use strict';
  const M = window.gimmiMotion, box = $('overlay'), sheet = $('modal'), STRIP = 72;
  const FIELD = 'textarea,select,input:not([type=hidden],[type=radio],[type=checkbox],[type=range],[type=button],[type=submit]),[contenteditable]';
  gimmiCore.style('sheet-v164',
    '.overlay.is-leaving:not(.show){display:flex;pointer-events:none}' +
      '.overlay:is(.is-leaving:not(.show),.is-pulled){background:none;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none}' +
      '.overlay.is-leaving:not(.show)::after{display:none}.overlay.is-pulled>.modal{animation:none;will-change:transform}', 'screens');
  const veil = part => `rgb(22 30 24/${(0.42 * Math.max(0, part)).toFixed(3)})`;

  /* ---------- Обратный путь ---------- */
  let skip = false, runs = [], left = null;
  function stop() {
    for (const run of runs) run.cancel();
    runs = [];
    box.classList.remove('is-leaving');
    sheet.inert = false;
  }
  /* Карточка желания, которая сейчас на виду: не под шапкой и не под нижним меню. */
  function cardOf(id) {
    const dock = document.querySelector('nav.bottom')?.getBoundingClientRect(), low = dock && dock.top > innerHeight / 2 ? dock.top : innerHeight;
    return [...document.querySelectorAll(`.page.active .g-wish:is([data-wish-id="${CSS.escape(id)}"],[data-early-wish-v157="${CSS.escape(id)}"],[data-id="${CSS.escape(id)}"])`)].find(card => {
      const b = card.getBoundingClientRect();
      return b.width && b.bottom > 100 && b.top < low - 40;
    });
  }
  function leave(id) {
    if (!box.classList.contains('is-leaving') || box.classList.contains('show')) return stop(); // за это время открылось другое окно
    const card = id ? cardOf(id) : null, a = sheet.getBoundingClientRect(), from = sheet.style.transform || 'none';
    sheet.style.transform = '';
    const home = sheet.getBoundingClientRect(), opt = { duration: M.time('return'), easing: M.ease(), fill: 'forwards' };
    if (!home.width) return stop();
    let end = { transform: `translateY(${Math.round(innerHeight - home.top)}px)` };
    if (matchMedia('(min-width:760px)').matches) end = { transform: 'translateY(48px)', opacity: 0 };
    /* Место в карточке: после системного «назад» страница ещё докручивается, поэтому считаем его заново, если карточка сдвинулась. */
    const seat = b => {
      const k = Math.min(1, b.width / home.width);
      const x = b.left - home.left - (home.width / 2) * (1 - k), y = b.top - home.top - (home.height / 2) * (1 - k);
      /* окно выше карточки — нижнее лишнее прячется, чтобы сесть ровно в её размер */
      return { transform: `translate(${x}px,${y}px) scale(${k})`, opacity: 0.25, clipPath: `inset(0 0 ${Math.max(0, 100 - (b.height / (home.height * k)) * 100)}% 0 round 20px)` };
    };
    let at = card?.getBoundingClientRect();
    if (at) end = seat(at);
    const start = { transform: from, opacity: 1, ...(card ? { clipPath: 'inset(0 0 0% 0 round 20px)' } : {}) };
    const move = sheet.animate([start, end], { ...opt, id: 'sheet-return-v164' });
    runs = [move, box.animate([{ background: veil(1 - (a.top - home.top) / innerHeight) }, { background: veil(0) }], opt)];
    const follow = () => {
      if (runs[0] !== move) return;
      const b = card.getBoundingClientRect();
      if (b.width && Math.abs(b.top - at.top) > 1) move.effect.setKeyframes([start, seat(at = b)]);
      requestAnimationFrame(follow);
    };
    if (card) requestAnimationFrame(follow);
    move.onfinish = () => {
      stop();
      card?.animate([{ boxShadow: '0 0 0 3px var(--g-sage)' }, { boxShadow: '0 0 0 3px transparent' }], { duration: 2 * M.time('slow'), easing: 'ease-in', id: 'sheet-home-v164' });
    };
  }
  gimmiCore.hooks.on('navigate:before', () => { skip = true; }, { order: -100, module: 'sheet-v164' });
  gimmiCore.hooks.on('navigate:after', () => { skip = false; }, { order: -100, module: 'sheet-v164' });
  /* Телефон сам проводит страницу за пальцем (жест «назад» от края) — второй раз не двигаем. */
  addEventListener('popstate', e => { if (e.hasUAVisualTransition) { skip = true; setTimeout(() => { skip = false; }); } }, true);
  gimmiCore.hooks.on('modal:closed', () => {
    const key = String(viewCurrentV50?.modal ? viewCurrentV50.key : '');
    pull?.stop?.();
    pull = null;
    box.classList.remove('is-pulled');
    box.style.background = '';
    if (skip || M.still() || document.hidden || !sheet.childElementCount || /-chat:/.test(key)) return void (sheet.style.transform = '');
    stop();
    box.classList.add('is-leaving');
    sheet.inert = true;
    cancelAnimationFrame(left);
    left = requestAnimationFrame(() => leave(key.startsWith('request:') && key.slice(8)));
  }, { order: -50, module: 'sheet-v164' });
  gimmiCore.hooks.on('modal:opened', () => { stop(); settle(); }, { order: -50, module: 'sheet-v164' });

  /* ---------- Жест ---------- */
  let pull = null; // пружина, которая возвращает окно
  function settle() {
    pull?.stop?.();
    pull = null;
    box.classList.remove('is-pulled');
    box.style.background = sheet.style.transform = '';
  }
  function put(y) {
    const part = Math.min(1, Math.max(0, y) / innerHeight);
    sheet.style.transform = y ? `translateY(${y.toFixed(1)}px) scale(${(1 - part * 0.16).toFixed(4)})` : '';
    box.style.background = veil(1 - part);
  }
  /* Окно-форма: поля занимают больше половины окна, или человек уже что-то ввёл. */
  const typing = () => sheet.contains(document.activeElement) && document.activeElement.matches(FIELD);
  const wrote = f => (f.matches('select') ? false : f.isContentEditable ? !!f.textContent.trim() : f.value !== f.defaultValue);
  const formal = () => typing() || [...sheet.querySelectorAll('form')].some(f => f.offsetHeight > sheet.scrollHeight / 2 && f.querySelector(FIELD)) || [...sheet.querySelectorAll(FIELD)].some(wrote);
  function can(e) {
    if (!box.classList.contains('show') || sheet.classList.contains('chat-modal') || sheet.scrollTop > 0) return false;
    if (e.target.closest(FIELD + ',[type=range],[role=slider],dialog,.g-room-pane')) return false;
    for (let el = e.target; el && el !== sheet; el = el.parentElement)
      if (el.scrollTop > 0 || getComputedStyle(el).touchAction === 'none') return false; // внутри своя прокрутка или свой жест
    return e.clientY - sheet.getBoundingClientRect().top < STRIP || !formal();
  }
  M.drag(sheet, {
    axis: 'y', dir: 1, hold: true, can,
    start() {
      settle();
      for (const a of sheet.getAnimations()) a.cancel();
      box.classList.add('is-pulled');
    },
    move: (dx, dy) => put(dy > 0 ? dy : M.rubber(dy, 12)),
    end({ dy, vy, lost }) {
      if (!lost && gimmiCore.flung(dy, vy, sheet.offsetHeight)) closeModal();
      if (!box.classList.contains('show')) return;
      pull = M.spring(Math.max(0, dy), 0, vy, put, settle); // передумал или закрывать сейчас нельзя
    }
  });

  window.gimmiSheet = true;
})();
