/* «Путь желания»: автоматическое движение фирменной сцены, три этапа и ручное перелистывание краями.
   Автопоказ всегда можно остановить; в режиме уменьшенного движения остаются статичные кадры. */
(() => {
  const host = document.getElementById('wishFrameV157');
  const button = document.getElementById('wishFrameBtnV157');
  const panel = document.getElementById('wishFramePanelV157');
  if (!host || !button || !panel) return;
  const card = panel.querySelector('.wf-card-v157');
  const hero = document.getElementById('wishFrameHeroV164'); /* место сцены на первом экране компьютера */
  const scene = document.querySelector('.wf-right-v157');
  const stage = scene.querySelector('.wf-stage-v157');
  const viewport = scene.querySelector('.wf-viewport-v157');
  const pauseBtn = scene.querySelector('.wf-pause-v157');
  const centerBtn = scene.querySelector('.wf-center-v157');
  const prevBtn = scene.querySelector('.wf-prev-v157');
  const nextBtn = scene.querySelector('.wf-next-v157');
  /* Стили управления нужны только после запуска сцены; до этого кнопки скрыты. */
  gimmiCore.style('wish-frame-controls-v157', `.wf-nav-v157{position:absolute;inset:0;display:flex;justify-content:space-between;pointer-events:none}
.wf-nav-v157 button{pointer-events:auto;width:27%;padding:0;border:0;background:transparent;opacity:0;cursor:pointer}
.wf-nav-v157 .wf-center-v157{width:46%}
.wf-nav-v157 button:focus-visible{opacity:1;outline-offset:-3px}
.wf-pause-v157.btn{min-height:44px;padding:4px 8px;margin:0}
`, 'screens');
  scene.querySelector('.wf-nav-v157').hidden = false;
  /* Карточки продавцов создаются сценой, поэтому их стили нужны только вместе с ней. */
  gimmiCore.style('wish-frame-tags-v157', `.wf-tag-v157{padding:4px 6px;border-radius:var(--g-radius-md,14px);background:var(--g-paper);border:1px solid var(--g-line-warm);color:var(--g-ink);text-align:center;line-height:1.2;box-shadow:0 10px 22px -16px rgba(0,0,0,.5)}
.wf-tag-v157 small{display:block;font-size:13px;font-weight:600;color:var(--g-muted);white-space:nowrap}
.wf-tag-v157 b{display:block;font-size:16px;font-variant-numeric:tabular-nums;white-space:nowrap}
.wf-tag-v157 em{display:block;font-style:normal;font-size:13px;font-weight:750;color:var(--g-ink);max-height:0;overflow:hidden;transition:max-height var(--motion-slow)}
.wf-tag-v157.why em{max-height:56px}
.wf-tag-v157.why:not(.win){background:var(--g-bg);border-color:var(--g-line-warm)}
.wf-tag-v157.win{border-color:var(--g-green)}
`);
  const steps = [...panel.querySelectorAll('.wf-steps-v157 li')];
  const bars = [...scene.querySelectorAll('.wf-seg-v157 b')];
  const capNum = scene.querySelector('.wf-cn-v157');
  const capText = scene.querySelector('.wf-ct-v157');
  /* CL2-FIX-05: на телефоне блок открывается нижним листом поверх страницы — страница не прокручивается,
     кнопка закрытия всегда на виду, поле «Хочу» не уходит под нижнее меню. */
  const bar = document.createElement('div');
  bar.className = 'wf-sheetbar-v157';
  bar.innerHTML =
    '<span class="wf-grip-v157" aria-hidden="true"></span><button type="button" class="wf-close-v157" aria-label="Закрыть «Как работает ГИММИ?»"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18"/></svg></button>';
  panel.prepend(bar);
  const tryBtn = document.createElement('button');
  tryBtn.type = 'button';
  tryBtn.className = 'btn wf-try-v157';
  tryBtn.textContent = 'Написать желание';
  panel.append(tryBtn);
  const shade = document.createElement('div');
  shade.className = 'wf-shade-v157';
  shade.hidden = true;
  shade.setAttribute('aria-hidden', 'true');
  document.body.append(shade);

  /* Три читаемых кадра для ручного управления и прежняя плавная сцена для автопоказа. */
  const FRAMES = [0.13, 0.45, 1], CUTS = [0, 0.30, 0.64, 1];
  const DURATION = 11000, HOLD = 2500;
  const CAPS = [
    'Покупатель публикует желание',
    'Продавцы присылают предложения',
    'Покупатель сравнивает и выбирает'
  ];
  const PICTURES = [
    'Пример: желание кофемашины для дома в Екатеринбурге, до 45 000 рублей.',
    'Пример: продавцы предложили 43 500, 39 990 и 41 900 рублей.',
    'Пример: выбран продавец 2, цена 39 990 рублей, гарантия 2 года.'
  ];

  const cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const seg = (t, a, b) => cl((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const eo = v => 1 - Math.pow(1 - v, 3);
  const eio = v => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);
  const back = v => {
    if (v <= 0) return 0;
    if (v >= 1) return 1;
    const c1 = 1.5,
      c3 = c1 + 1;
    return 1 + c3 * Math.pow(v - 1, 3) + c1 * Math.pow(v - 1, 2);
  };
  const rub = gimmiCore.rubWith({ space: true });
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (parent, cls, html) => {
    const e = document.createElement('div');
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    parent.appendChild(e);
    return e;
  };
  const sv = (parent, tag, attrs) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    parent.appendChild(e);
    return e;
  };
  const tf = (e, x, y, s = 1, o = 1) => {
    e.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${s.toFixed(4)})`;
    e.style.opacity = cl(o).toFixed(3);
  };
  const txt = (e, v) => {
    if (e && e._v !== v) {
      e._v = v;
      e.textContent = v;
    }
  };
  const flag = (e, c, on) => {
    const k = '_c' + c,
      v = !!on;
    if (e[k] !== v) {
      e[k] = v;
      e.classList.toggle(c, v);
    }
  };

  /* Фирменный знак: тёмная скоба — покупатель, шалфейная — продавец, золотая точка — желание. */
  const DARK = 'M15 105V18Q15 15 18 15H78V33H33V105Z',
    SAGE = 'M105 15V102Q105 105 102 105H42V87H87V15Z';
  const WORD =
    '<svg viewBox="-2 44 302 46" aria-hidden="true" focusable="false"><g fill="currentColor"><path d="M0 88V46h30v12H12v30Z"/><path d="M45 46h12v22.23L77 46h12v42H77V65.77L57 88H45Z"/><path d="M104 88V46h12l18 14.66L152 46h12v42h-12V63.34L134 78l-18-14.66V88Z"/><path d="M179 88V46h12l18 14.66L227 46h12v42h-12V63.34L209 78l-18-14.66V88Z"/><path d="M254 46h12v22.23L286 46h12v42h-12V65.77L266 88h-12Z"/></g></svg>';

  /* Демонстрационный пример (вымышленный). Причины — только то, что видно из самих условий. */
  const WISH = { w: 'Кофемашина для дома', city: 'Екатеринбург', budget: 45000 };
  const OFFERS = [
    { s: 'Продавец 1', p: 43500, why: 'дороже' },
    { s: 'Продавец 2', p: 39990, why: 'гарантия 2 года', best: true },
    { s: 'Продавец 3', p: 41900, why: 'гарантия 6 мес.' }
  ];

  const readable = document.createElement('p');
  readable.className = 'wf-reading';
  readable.hidden = true;
  readable.setAttribute('aria-live','polite');
  viewport.prepend(readable);
  const motionOff = () => {
    if (document.documentElement.hasAttribute('data-vision')) return true;
    const forced = document.documentElement.dataset.motionV64;
    if (forced === 'on' || forced === 'off') return forced === 'off';
    try {
      return matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  };

  let x = null,
    step = 0,
    isOpen = false,
    still = false, T = 0, wanted = true, raf = 0, last = 0, holding = 0, seen = false;
  const beside = matchMedia('(min-width:1024px)');
  const active = () => !!host.offsetParent && (isOpen || beside.matches);
  const canPlay = () => active() && !document.hidden && (isOpen || seen) && !still && wanted;

  function build() {
    stage.textContent = '';
    const W = stage.clientWidth,
      H = stage.clientHeight,
      desk = W >= 560,
      compact = desk && H < 230;
    x = { W, H, desk, compact };
    x.k = desk ? Math.min(2.05, H / 140) : Math.min(1.45, H / 190);
    x.c = desk ? { x: W * (compact ? 0.4 : 0.33), y: H * 0.5 } : { x: W / 2, y: H * 0.41 };
    const svg = sv(stage, 'svg', {
      class: 'wf-svg-v157',
      width: W,
      height: H,
      'aria-hidden': 'true',
      focusable: 'false'
    });
    x.ring = sv(svg, 'circle', { class: 'wf-ring-v157', r: 10 });
    x.gSlot = sv(svg, 'g', {});
    sv(x.gSlot, 'path', { d: SAGE, class: 'wf-slot-v157' });
    x.gDark = sv(svg, 'g', {});
    x.dark = sv(x.gDark, 'path', { d: DARK, class: 'wf-dark-v157' });
    x.dL = x.dark.getTotalLength ? x.dark.getTotalLength() : 400;
    x.dark.style.strokeDasharray = x.dL;
    x.gS = OFFERS.map(() => {
      const g = sv(svg, 'g', {});
      sv(g, 'path', { d: SAGE, class: 'wf-sage-v157' });
      return g;
    });
    x.gDot = sv(svg, 'g', {});
    sv(x.gDot, 'circle', { cx: 60, cy: 60, r: 10, class: 'wf-dot-v157' });
    x.wish = mk(
      stage,
      'wf-x-v157 wf-wish-v157',
      `<small>Желание · пример</small><b>${WISH.w}</b><span>${WISH.city} · до ${rub(WISH.budget)}</span>`
    );
    x.wW = x.wish.offsetWidth;
    x.wH = x.wish.offsetHeight;
    if (!desk) {
      x.k = Math.max(0.35, Math.min(x.k, (H - x.wH - 80) / 90));
      x.c.y = Math.max(H * 0.41, 45 * x.k + x.wH + 14);
    }
    const tagW = desk ? Math.min(168, Math.floor(W / 3) - 6) : Math.min(112, Math.floor(W / 3) - 4);
    x.tags = OFFERS.map(o => {
      const e = mk(
        stage,
        'wf-x-v157 wf-tag-v157' + (o.best ? ' good' : ''),
        `<small>${o.s}</small><b>${rub(o.p)}</b><em>${o.why}</em>`
      );
      e.style.width = tagW + 'px';
      return e;
    });
    x.tW = tagW;
    x.wait = desk
      ? OFFERS.map((_, i) => ({ x: W * 0.64, y: H * (0.2 + i * 0.3), k: x.k * 0.4 }))
      : OFFERS.map((_, i) => ({ x: W * (i + 0.5) / 3, y: Math.min(H * 0.68, H - 65), k: x.k * 0.34 }));
    x.from = desk
      ? OFFERS.map((_, i) => ({ x: W + 90, y: H * (0.1 + i * 0.4) }))
      : OFFERS.map((_, i) => ({ x: W * (0.18 + i * 0.32) + (i - 1) * 40, y: H + 90 }));
    x.order = [0, 2, 1]; /* в каком порядке продавцы «примеряются» к рамке */
    /* В коротком альбомном окне логотип и итог рядом, под ними три цены. */
    const k2 = compact ? Math.min(0.75, H / 190) : desk ? 1.25 : Math.min(1.05, H / 250),
      wordW = compact ? Math.min(160, W * 0.2) : desk ? 270 : Math.min(150, W * 0.45),
      gap = desk ? 22 : 14,
      tot = 90 * k2 + gap + wordW,
      left = ((compact ? W / 2 : W) - tot) / 2;
    x.fin = { x: left + 45 * k2, y: compact ? H * 0.24 : Math.max(45 * k2 + 4, H * (H < 270 ? 0.2 : 0.28)), k: k2 };
    x.word = mk(stage, 'wf-x-v157 wf-word-v157', WORD);
    x.word.style.width = wordW + 'px';
    x.wordPos = { x: left + 90 * k2 + gap, y: x.fin.y - (wordW * 46) / 302 / 2 };
    x.finT = mk(
      stage,
      'wf-x-v157 wf-fin-v157',
      `<b>Сделка заключена — <em>желание исполнено</em></b><span>Продавец 2 · пример · ${rub(39990)}</span>`
    );
    x.finT.style.width = Math.min((compact ? W / 2 : W) - 24, 420) + 'px';
    x.fW = x.finT.offsetWidth;
  }

  function render(t) {
    if (!x) return;
    const G = (g, cx, cy, k, r = 0) =>
      g.setAttribute(
        'transform',
        `translate(${cx.toFixed(1)} ${cy.toFixed(1)}) scale(${k.toFixed(4)}) rotate(${r.toFixed(2)} 0 0) translate(-60 -60)`
      );
    const F = eio(seg(t, 0.8, 0.92)),
      cx = lerp(x.c.x, x.fin.x, F),
      cy = lerp(!x.desk ? lerp(Math.max(x.c.y, x.H * 0.60), x.c.y, eio(seg(t, 0.13, 0.30))) : x.c.y, x.fin.y, F),
      k = lerp(x.k, x.fin.k, F);
    /* 1. Золотая точка — желание появляется. */
    const dq = back(seg(t, 0, 0.08)),
      pulse = 1 + 0.18 * Math.sin(Math.PI * seg(t, 0.92, 1));
    G(x.gDot, cx, cy, k * Math.max(0.01, dq * (t < 0.04 ? 1.3 : 1)) * pulse);
    x.gDot.style.opacity = cl(dq * 3);
    /* 2. Волна: желание видят продавцы. */
    const rq = seg(t, 0.13, 0.3);
    x.ring.setAttribute('cx', cx.toFixed(1));
    x.ring.setAttribute('cy', cy.toFixed(1));
    x.ring.setAttribute('r', (10 * k * lerp(1, 6, eo(rq))).toFixed(1));
    x.ring.style.opacity = rq > 0 && rq < 1 ? (1 - rq).toFixed(3) : 0;
    /* Тёмная скоба покупателя прорисовывается контуром и задаёт рамку. */
    G(x.gDark, cx, cy, k);
    const dr = eio(seg(t, 0.04, 0.13));
    x.dark.style.strokeDashoffset = (x.dL * (1 - dr)).toFixed(1);
    x.dark.style.fillOpacity = seg(t, 0.1, 0.14).toFixed(3);
    x.dark.style.opacity = dr > 0 ? 1 : 0;
    G(x.gSlot, cx, cy, k);
    x.gSlot.style.opacity = (seg(t, 0.3, 0.36) * (1 - seg(t, 0.72, 0.76))).toFixed(3);
    /* 3–5. Предложения прилетают, «примеряются» к рамке, покупатель выбирает подходящее. */
    const E = back(seg(t, 0.64, 0.74)),
      Eo = eio(seg(t, 0.64, 0.72));
    x.gS.forEach((g, i) => {
      const fr = x.from[i],
        wt = x.wait[i],
        fi = eio(seg(t, 0.14 + i * 0.035, 0.3 + i * 0.035));
      let X = lerp(fr.x, wt.x, fi),
        Y = lerp(fr.y, wt.y, fi),
        K = wt.k,
        r = 0,
        o = fi > 0 ? 1 : 0;
      const j = x.order.indexOf(i),
        u = seg(t, 0.46 + j * 0.06, 0.52 + j * 0.06),
        best = !!OFFERS[i].best;
      let amt = best ? (u < 0.5 ? Math.sin(Math.PI * u) * 0.55 : 0.55) : Math.sin(Math.PI * u) * 0.55;
      if (!best && u > 0 && u < 1) r = Math.sin(u * Math.PI * 6) * 5 * Math.sin(Math.PI * u);
      if (best) amt = lerp(amt, 1, E);
      X = lerp(X, cx, amt);
      Y = lerp(Y, cy, amt);
      K = lerp(K, k, amt);
      if (!best) {
        o *= (1 - 0.8 * Eo) * (1 - F);
        K *= 1 - 0.1 * Eo;
      }
      G(g, X, Y, K, r);
      g.style.opacity = o;
      const tg = x.tags[i],
        end = seg(t, 0.92, 1); /* под сделкой на любом экране видно, из чего выбирали */
      flag(tg, 'why', end > 0 || (u > 0.15 && (best ? t < 0.8 : t < 0.64)));
      flag(tg, 'win', end > 0 && best);
      const tx = end ? x.W * (i + 0.5) / 3 - x.tW / 2 : x.desk ? X + 45 * K + 12 : X - x.tW / 2,
        ty = end ? Math.min(x.H * 0.72, x.H - (x.compact ? 65 : 82)) : x.desk ? Y - 26 : Y + 45 * K + 6;
      tf(tg, tx, ty, 1, end ? end : fi * (best ? 1 - Eo : (1 - 0.8 * Eo) * (1 - F)));
    });
    const wq = seg(t, 0.03, 0.1);
    tf(x.wish, x.compact ? 8 : cx - x.wW / 2, x.compact ? (x.H - x.wH) / 2 : cy - 45 * k - x.wH - (x.desk ? 16 : 10), 1, wq * (1 - seg(t, 0.78, 0.84)));
    /* 6. Рамка замкнулась — сделка; знак складывается в логотип ГИММИ. */
    const wd = seg(t, 0.86, 0.96);
    tf(x.word, x.wordPos.x - (1 - eo(wd)) * 14, x.wordPos.y, 1, wd);
    tf(x.finT, (x.W - x.fW) / 2 + (x.compact ? x.W / 4 : 0), x.compact ? Math.max(2, x.fin.y - x.finT.offsetHeight / 2) : x.fin.y + 45 * x.fin.k + (x.H < 270 ? 4 : 12), 1, seg(t, 0.9, 1));
  }

  /* Меняем текст и aria-current только при переходе между этапами, не на каждом кадре. */
  function show(t, i) {
    step = cl(i, 0, FRAMES.length - 1);
    T = cl(t);
    if (!x || !active()) return;
    const reading = document.documentElement.hasAttribute('data-vision');
    readable.hidden = !reading;
    if (reading) {
      readable.textContent = PICTURES[step];
      stage.setAttribute('aria-hidden','true');
    } else {
      stage.removeAttribute('aria-hidden');
      render(T);
    }
    bars.forEach((b, n) => {
      b.style.transform = `scaleX(${seg(T, CUTS[n], CUTS[n + 1])})`;
    });
    if (host.dataset.stepV157 === String(step + 1)) return;
    steps.forEach((li, n) => {
      flag(li, 'on', n === step);
      flag(li, 'done', n < step);
      if (n === step) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    });
    txt(capNum, '0' + (step + 1));
    txt(capText, `Шаг ${step + 1} из 3: ${CAPS[step]}`);
    stage.setAttribute('aria-label', PICTURES[step]);
    const moveFocus = step === 0 && document.activeElement === prevBtn;
    nextBtn.setAttribute('aria-label', step === FRAMES.length - 1 ? 'Сначала: первый этап' : 'Далее: следующий этап');
    prevBtn.disabled = step === 0;
    if (moveFocus) nextBtn.focus({ preventScroll: true });
    host.dataset.stepV157 = String(step + 1);
  }
  function stopFrame() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }
  function syncPlay() {
    centerBtn.hidden = pauseBtn.hidden = still;
    txt(pauseBtn, wanted ? 'Пауза' : 'Пуск');
    txt(centerBtn, wanted ? 'Ⅱ' : '▸');
    const label = wanted ? 'Приостановить демонстрацию' : T === 1 ? 'Повторить демонстрацию' : 'Продолжить демонстрацию';
    [pauseBtn, centerBtn].forEach(b => b.setAttribute('aria-label', b === centerBtn ? label + ' в центре' : label));
    host.dataset.playV157 = still ? 'still' : !active() ? 'stopped' : wanted ? 'playing' : 'manual';
  }
  const automaticStep = t => t < CUTS[1] ? 0 : t < CUTS[2] ? 1 : 2;
  function tick(now) {
    raf = 0;
    if (!canPlay()) return;
    const dt = Math.max(0, Math.min(60, now - last));
    last = now;
    if (T < 1) {
      const t = Math.min(1, T + dt / DURATION);
      show(t, automaticStep(t));
    } else if (!isOpen) {
      wanted = false;
      syncPlay();
      return;
    } else {
      holding += dt;
      if (holding >= HOLD) {
        holding = 0;
        show(0, 0);
        host.dataset.loopV157 = String((+host.dataset.loopV157 || 0) + 1);
      }
    }
    raf = requestAnimationFrame(tick);
  }
  function resumeFrame() {
    if (!canPlay() || raf || !x) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
  function setStep(i) {
    stopFrame();
    holding = 0;
    const n = cl(i, 0, FRAMES.length - 1);
    show(wanted && !still ? CUTS[n] : FRAMES[n], n);
    resumeFrame();
    syncPlay();
  }
  function togglePlay() {
    if (still) return;
    wanted = !wanted;
    if (!wanted) stopFrame();
    else {
      if (T === 1) show(0, 0);
      holding = 0;
      resumeFrame();
    }
    syncPlay();
  }

  /* Где раскрывается карточка: на телефоне — сразу под кнопкой, на компьютере — во всю ширину под первым экраном. */
  const wide = matchMedia('(min-width:900px)');
  const sheet = () => !wide.matches;
  let inerted = null, priorOverflow = '', pull = null, dismissing = false;
  function putPull(y) {
    y = Math.max(0, y);
    panel.style.transform = y ? `translateY(${y}px)` : '';
    shade.style.opacity = y ? String(1 - Math.min(1, y / panel.offsetHeight)) : '';
  }
  function resetPull() {
    pull?.stop();
    pull = null;
    dismissing = false;
    putPull(0);
  }
  function sheetModal(on) {
    if (on && !inerted) {
      inerted = [];
      priorOverflow = document.body.style.overflow;
      /* Лист вложен в главную: блокируем соседей на каждом уровне, но не его предков. */
      for (let node = panel; node && node !== document.body; node = node.parentElement) {
        for (const el of node.parentElement.children) if (el !== node && el !== shade && el instanceof HTMLElement && !el.inert) {
          el.inert = true; inerted.push(el);
        }
      }
      document.body.style.overflow = 'hidden';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.removeAttribute('aria-labelledby');
      panel.setAttribute('aria-label', button.textContent.trim());
    } else if (!on && inerted) {
      for (const el of inerted) el.inert = false;
      inerted = null;
      document.body.style.overflow = priorOverflow;
      panel.removeAttribute('role');
      panel.removeAttribute('aria-modal');
      panel.removeAttribute('aria-label');
      panel.setAttribute('aria-labelledby', 'wishFrameTitleV157');
    }
  }
  function place() {
    if (!sheet()) { resetPull(); sheetModal(false); }
    panel.classList.toggle('wf-sheet-v157', sheet());
    shade.hidden = !(isOpen && sheet());
    const home = beside.matches ? hero : card,
      left = host.closest('#heroV64 > *');
    if (scene.parentElement !== home) home.append(scene);
    if (wide.matches && left && left !== host) {
      if (panel.previousElementSibling !== left) left.after(panel);
    } else if (panel.parentElement !== host) host.append(panel);
    if (isOpen && sheet()) {
      sheetModal(true);
      if (!panel.contains(document.activeElement)) bar.querySelector('button').focus({ preventScroll: true });
    }
  }
  /* Исходная сцена, тот же шаг при смене ширины и настройки движения. */
  function begin(i = 0) {
    still = motionOff();
    card.classList.toggle('still', still);
    hero.classList.toggle('still', still);
    if (!stage.clientWidth || !stage.clientHeight) return;
    build();
    if (still) { wanted = false; stopFrame(); show(FRAMES[i], i); }
    else show(T, step);
    syncPlay();
    resumeFrame();
  }
  function open() {
    place();
    isOpen = true;
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    host.dataset.openV157 = 'true';
    stopFrame(); wanted = true; T = 0; step = 0; holding = 0; host.dataset.loopV157 = '0';
    begin();
    if (!beside.matches) enableSwipe();
    if (sheet()) {
      shade.hidden = false;
      sheetModal(true);
      panel.scrollTop = 0;
      bar.querySelector('button').focus({ preventScroll: true });
    } else reveal();
  }
  function close() {
    resetPull();
    const restoreFocus = panel.contains(document.activeElement);
    isOpen = false;
    sheetModal(false);
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    host.dataset.openV157 = 'false';
    shade.hidden = true;
    if (restoreFocus) button.focus({ preventScroll: true });
    wanted = false; stopFrame(); syncPlay();
    if (beside.matches) return; /* сцена на первом экране остаётся на выбранном кадре */
    step = 0; T = 0;
    host.dataset.playV157 = 'stopped';
    stage.textContent = '';
    x = null;
  }
  /* Раскрытый блок, который не помещается над нижним меню, мягко подтягивается вверх — только вниз по странице, без скачка к началу. */
  function reveal() {
    /* Верх нижнего меню — с учётом выступающей кнопки «Хочу». */
    let dockTop = innerHeight;
    for (const el of document.querySelectorAll('.bottom, .bottom *')) {
      const r = el.getBoundingClientRect();
      if (r.height && r.top < dockTop && r.bottom > innerHeight - 200) dockTop = r.top;
    }
    const head = document.querySelector('header')?.getBoundingClientRect();
    const winTop = (head && head.bottom > 0 ? head.bottom : 0) + 8,
      winBottom = dockTop - 8;
    const box = card.getBoundingClientRect(),
      from = button.getBoundingClientRect().top;
    let delta = 0;
    if (box.bottom > winBottom)
      delta = box.bottom - from <= winBottom - winTop ? box.bottom - winBottom : box.top - winTop;
    if (delta > 1) window.scrollBy({ top: delta, behavior: still ? 'auto' : 'smooth' });
  }

  button.addEventListener('click', () => {
    isOpen ? close() : open();
  });
  bar.querySelector('button').addEventListener('click', () => {
    if (isOpen) close();
  });
  shade.addEventListener('click', () => {
    if (isOpen) close();
  });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && isOpen && sheet()) { e.preventDefault(); close(); }
  });
  tryBtn.addEventListener('click', () => {
    if (isOpen) close();
    openRequest();
  });
  const next = () => setStep((step + 1) % FRAMES.length);
  const prev = () => setStep(step - 1);
  gimmiCore.actions.on('wish-frame-prev', prev);
  gimmiCore.actions.on('wish-frame-next', next);
  gimmiCore.actions.on('wish-frame-play', togglePlay);
  scene.addEventListener('keydown', e => {
    if (!active() || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'ArrowLeft') prev();
    if (e.key === 'ArrowRight' && step < FRAMES.length - 1) next();
    if (e.key === 'Home') setStep(0);
    if (e.key === 'End') setStep(FRAMES.length - 1);
  });
  /* Обычную горизонтальную прокрутку страницы не забираем; жест — через общее ядро движения. */
  let swipe = false;
  function enableSwipe() {
    if (swipe) return;
    swipe = true;
    gimmiCore.lazy('motion-v164.js', () => window.gimmiMotion).then(M => {
      /* Нижний лист повторяет палец; скролл вверх, прокрутка содержимого и горизонтальные шаги свободны. */
      M.drag(panel, {
        axis: 'y', dir: 1, hold: true,
        can: e => isOpen && sheet() && !dismissing &&
          (bar.contains(e.target) || panel.scrollTop <= 0) &&
          !e.target.closest('.wf-close-v157,.wf-pause-v157,.wf-try-v157'),
        start() {
          resetPull();
          panel.getAnimations().forEach(a => a.cancel());
        },
        move: (dx, dy) => putPull(dy),
        end({ dy, vy, lost }) {
          if (!isOpen || !sheet()) return resetPull();
          dismissing = !lost && dy >= 24 && gimmiCore.flung(dy, vy, panel.offsetHeight);
          pull = M.spring(Math.max(0, dy), dismissing ? panel.offsetHeight : 0, vy, putPull,
            () => dismissing ? close() : resetPull());
        }
      });
      M.drag(viewport, {
        axis: 'x',
        end: ({ dx, vx, lost }) => {
          if (lost || !active() || !gimmiCore.flung(Math.abs(dx), vx * Math.sign(dx), stage.clientWidth)) return false;
          if (dx < 0 && step < FRAMES.length - 1) next();
          else if (dx > 0 && step > 0) prev();
        }
      });
    }).catch(e => { swipe = false; gimmiCore.report('lazy_failed', 'wishframe-v157', e); });
  }
  /* Смена ширины — пересобираем сцену, не сбрасывая выбранный этап. */
  let rt = 0, lastW = innerWidth, lastH = innerHeight;
  addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (innerWidth === lastW && innerHeight === lastH) return;
      lastW = innerWidth; lastH = innerHeight;
      place();
      if (!isOpen && !beside.matches) {
        stopFrame(); x = null;
        stage.textContent = '';
        host.dataset.playV157 = 'stopped';
      }
      if (!active()) { stopFrame(); return; }
      begin(step);
      if (!beside.matches) enableSwipe();
    }, 160);
  });
  /* Настройка меньше движения: ручные шаги всегда доступны. */
  const motionChanged = () => {
    if (x && active() && (motionOff() !== still || readable.hidden === document.documentElement.hasAttribute('data-vision'))) { wanted = !motionOff(); begin(step); }
  };
  new MutationObserver(motionChanged).observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion-v64','data-vision'] });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', motionChanged);

  function wake() {
    if (active() && stage.clientWidth && stage.clientHeight && (!x || x.W !== stage.clientWidth || x.H !== stage.clientHeight)) begin(step);
    if (!canPlay()) stopFrame(); else resumeFrame();
    syncPlay();
  }
  place();
  gimmiCore.hooks.on('navigate:before', ({ page }) => {
    if (page !== 'home') { if (isOpen) close(); stopFrame(); }
  }, { module: 'wishframe-v157' });
  gimmiCore.hooks.on('navigate:after', wake, { module: 'wishframe-v157' });
  new IntersectionObserver(entries => { seen = entries.at(-1).isIntersecting; wake(); }, { threshold: 0.3 }).observe(hero);
  document.addEventListener('visibilitychange', wake);
  if ('ResizeObserver' in window) new ResizeObserver(wake).observe(stage);
  /* Живые карточки коллажа (stage-v95.js) нужны только там, где он виден, — на экранах уже 1024 px. */
  const collage = () => {
    if (!beside.matches) gimmiCore.lazy('stage-v95.js').catch(e => gimmiCore.report('lazy_failed', 'wishframe-v157', e));
  };
  const ready = () => {
    wake();
    collage();
    beside.addEventListener('change', collage);
  };
  const settle = () => ('requestIdleCallback' in window ? requestIdleCallback(ready, { timeout: 2500 }) : setTimeout(ready, 600));
  if (document.readyState === 'complete') settle();
  else addEventListener('load', settle, { once: true });

  host.dataset.openV157 = 'false';
  host.dataset.playV157 = 'stopped';
  wake();
  window.wishFrameV157 = {
    open: () => isOpen || open(),
    close: () => isOpen && close(),
    state: () => ({ open: isOpen, playing: !!raf, still, rested: T === 1 && !wanted, T, step: step + 1, raf: !!raf })
  };
})();
