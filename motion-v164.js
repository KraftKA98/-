// ГИММИ (новый аудит, п. 435): общие правила движения — одна пружина, одно распознавание касания, пять событий.
// Загружается по требованию, только там, где есть жест: gimmiCore.lazy('motion-v164.js', () => window.gimmiMotion).
//  · still() — «меньше движения» (настройка телефона или сайта): всё встаёт на место сразу;
//  · time('fast' | 'base' | 'return' | 'slow') — длительность из токенов --motion-… (tokens-v156.css), в миллисекундах;
//  · spring(откуда, куда, скорость, шаг(x), конец) — пружина подхватывает скорость пальца; stop() отдаёт { x, v };
//  · rubber(d, m) — сопротивление у края: дальше m пикселей не уводит;
//  · drag(узел, { axis, dir, hold, now, mouse, can, start, move, end }) — касание на Pointer Events. Возвращает функцию «отключить»;
//  · «бросил или передумал» решает gimmiCore.flung(путь, скорость, размер) — одно правило на сайт (core-helpers-v156.js);
//  · пять событий: come — пришло, pick — выбрал, go — отложил, back — вернул, refuse — не вышло. Правила и живой
//    пример — раздел «Движение» каталога design.html.
(() => {
  'use strict';
  const root = document.documentElement, css = getComputedStyle(root);
  const EDGE = 24; // край экрана — жест «назад» самого телефона
  const token = (name, spare) => css.getPropertyValue(name).trim() || spare;
  const still = () => root.dataset.motionV64 === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const time = name => {
    const v = token('--motion-' + name, '200ms');
    return parseFloat(v) * (/\ds$/.test(v) ? 1e3 : 1);
  };
  const ease = name => token('--ease-' + (name || 'out'), 'ease-out');

  /* Затухающее колебание считается по времени, а не по кадрам: на медленном телефоне путь тот же. */
  function spring(from, to, v, step, done, { w = 0.017, z = 0.88, eps = 0.4 } = {}) {
    if (still()) {
      step(to);
      done?.();
      return { stop: () => ({ x: to, v: 0 }) };
    }
    const wd = w * Math.sqrt(1 - z * z), a = from - to, b = (v + z * w * a) / wd, t0 = performance.now();
    let x = from, vel = v, id = 0;
    const frame = now => {
      const t = Math.max(0, now - t0), e = Math.exp(-z * w * t), c = Math.cos(wd * t), s = Math.sin(wd * t);
      x = to + e * (a * c + b * s);
      vel = e * ((b * wd - z * w * a) * c - (a * wd + z * w * b) * s);
      if ((t > 40 && Math.abs(x - to) < eps && Math.abs(vel) < eps * 0.05) || t > 1600) {
        x = to;
        vel = 0;
        step(to);
        return void done?.();
      }
      step(x);
      id = requestAnimationFrame(frame);
    };
    id = requestAnimationFrame(frame);
    return { stop: () => (cancelAnimationFrame(id), { x, v: vel }) };
  }
  const rubber = (d, m = 90) => Math.sign(d) * m * (1 - 1 / ((Math.abs(d) / m) * 0.55 + 1));

  /* Касание. Ось решают первые 6 px, скорость — последние 80 мс. Чужое не трогаем: край экрана, второй палец (увеличение),
     выделенный текст, мышь (если не попросили). Если жест занимает направление прокрутки — o.hold: палец ведёт узел,
     а не страницу (touchmove отменяется, только пока жест возможен; Safari других способов не знает).
     o.now — ведём с первого касания (удержание); end вернул false — это было простое нажатие. */
  function drag(el, o) {
    const axis = o.axis || 'x', off = new AbortController(), opt = { signal: off.signal };
    let p = null;
    const fits = (dx, dy) => (axis === 'x' ? Math.abs(dx) > Math.abs(dy) : Math.abs(dy) >= Math.abs(dx)) && (!o.dir || (axis === 'x' ? dx : dy) * o.dir > 0);
    const begin = e => {
      p.on = true;
      try { el.setPointerCapture(e.pointerId); } catch (error) { if (error.name !== 'NotFoundError') throw error; /* палец уже поднят */ }
      o.start?.(e);
    };
    const finish = (e, lost) => {
      const q = p;
      p = null;
      if (!q?.on) return;
      const a = q.track[0], b = q.track.at(-1), dt = Math.max(8, b[0] - a[0]);
      const rest = lost || e.timeStamp - b[0] > 90; // палец остановился перед тем, как подняться: скорости нет
      /* отпущенный палец — не нажатие на то, что под ним */
      const mute = c => { c.stopPropagation(); c.preventDefault(); };
      el.addEventListener('click', mute, { capture: true, once: true });
      const loud = () => el.removeEventListener('click', mute, true);
      setTimeout(loud, 60);
      if (o.end?.({ dx: b[1] - q.x, dy: b[2] - q.y, vx: rest ? 0 : (b[1] - a[1]) / dt, vy: rest ? 0 : (b[2] - a[2]) / dt, lost: !!lost }) === false) loud(); // жеста не было — нажатие
    };
    el.addEventListener('pointerdown', e => {
      if (!e.isPrimary) return finish(e, true);
      if (p) finish(e, true);
      if (e.button || (e.pointerType === 'mouse' && !o.mouse)) return;
      if (!o.now && axis === 'x' && (e.clientX < EDGE || e.clientX > innerWidth - EDGE)) return;
      if (o.can && !o.can(e)) return;
      p = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, track: [[e.timeStamp, e.clientX, e.clientY]] };
      if (o.now) begin(e);
    }, opt);
    el.addEventListener('pointermove', e => {
      if (!p || e.pointerId !== p.id) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (!p.on) {
        if (Math.hypot(dx, dy) < 6) return;
        if (!fits(dx, dy) || !getSelection()?.isCollapsed) return void (p = null);
        begin(e);
      }
      p.track.push([e.timeStamp, e.clientX, e.clientY]);
      while (p.track.length > 2 && e.timeStamp - p.track[0][0] > 80) p.track.shift();
      o.move?.(dx, dy, e);
    }, opt);
    el.addEventListener('pointerup', e => { if (p && e.pointerId === p.id) finish(e, false); }, opt);
    el.addEventListener('pointercancel', e => { if (p && e.pointerId === p.id) finish(e, true); }, opt);
    if (o.hold)
      el.addEventListener('touchmove', e => {
        const t = p && e.touches.length === 1 && e.touches[0];
        if (t && e.cancelable && (p.on || fits(t.clientX - p.x, t.clientY - p.y))) e.preventDefault();
      }, { passive: false, ...opt });
    return () => off.abort();
  }

  /* ---------- Пять событий. Каждое возвращает обещание «движение кончилось». ---------- */
  const play = (el, frames, ms, curve) => {
    if (still() || !el.animate) return Promise.resolve();
    const run = el.animate(frames, { duration: ms, easing: ease(curve) });
    return new Promise(resolve => { run.onfinish = run.oncancel = resolve; });
  };
  const SIDE = { right: '32px,0', left: '-32px,0', down: '0,32px', up: '0,-32px' };
  /* Путь к месту, где вещь потом искать: та же дорога для «отложил» и «вернул». */
  function road(el, place) {
    const a = el.getBoundingClientRect(), b = place?.getBoundingClientRect();
    if (!b?.width || !a.width) return { transform: 'translateY(40px)', opacity: 0 };
    const x = b.left + b.width / 2 - a.left - a.width / 2, y = b.top + b.height / 2 - a.top - a.height / 2;
    return { transform: `${el.style.transform} translate(${x}px,${y}px) scale(${Math.max(0.12, Math.min(1, b.width / a.width))})`, opacity: 0 };
  }
  const HOME = { transform: 'none', opacity: 1 };
  /* Пришло: приезжает со стороны того, кто сделал (right — от другого человека, left — от тебя). */
  const come = (el, side = 'right') => play(el, [{ transform: `translate(${SIDE[side] || SIDE.right})`, opacity: 0 }, HOME], time('slow'));
  /* Выбрал: встаёт в рамку — рамка сходится к вещи. Сама рамка (обводка, уголки) — в стилях экрана. */
  const pick = el => play(el, [{ outline: '2px solid var(--g-sage)', outlineOffset: '12px' }, { outline: '2px solid var(--g-green)', outlineOffset: '0px' }], time('slow'));
  const go = (el, place) => play(el, [{ transform: el.style.transform || 'none', opacity: 1 }, road(el, place)], time('return')); // с того места, где отпустили
  const back = (el, place) => play(el, [road(el, place), HOME], time('return'));
  /* Не вышло: садится на место с того места, где отпустили, и говорит почему. Без тряски. */
  function refuse(el, from, why, note) {
    if (note) note.textContent = why || '';
    return new Promise(resolve => spring(from || 0, 0, 0, x => { el.style.transform = x ? `translateY(${x}px)` : ''; }, resolve));
  }

  window.gimmiMotion = Object.freeze({ still, time, ease, spring, rubber, drag, play, come, pick, go, back, refuse });
})();
