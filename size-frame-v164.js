// ГИММИ (аудит 116, п. 700): «Рамка по размеру». Рядом с фигурой человека 170 см — рамка из углов логотипа.
//  · покупатель (кнопка «Показать рамкой» в разделе «Мебель») тянет золотую точку — в полях «Ширина» и «Высота» меняются числа;
//    то же самое — кнопками «−» и «+», стрелками на точке и просто набором в поле;
//  · продавец в форме предложения вводит размеры вещи и видит её внутри рамки покупателя: «Входит, запас 7 см» или
//    «Ширина больше на 8 см» и кнопку «Отметить как альтернативу» (alt-v117.js);
//  · данные — обычные поля формы и строки описания («Ширина: не больше 120 см»), их пишет request-tools.js / offer-details.js.
//    Здесь только рисунок и слова. Масштаб подбирается сам: длинный диван — человек меньше.
// Загружается по требованию (offer-details.js). Замер рисунок не заменяет — так и сказано под ним.
(() => {
  'use strict';
  const C = gimmiCore, H = C.html, KEYS = ['width', 'height'], NAMES = ['Ширина', 'Высота'], ASK = ['ширину', 'высоту'], START = [120, 90], MAN = 170, HIGH = 300, FLOOR = 48, MAX = 1000;
  C.style('size-frame-v164',
    '.g-size-box{margin:0 0 16px}.g-size-box p,.g-size-say{margin:0 0 8px}' +
      `.g-size{position:relative;height:${HIGH}px;margin:12px 0 8px;overflow:hidden;border-radius:var(--g-radius-lg,20px);background:linear-gradient(var(--g-soft) 0 ${HIGH - FLOOR}px,var(--g-moss) 0);touch-action:pan-y;user-select:none;-webkit-user-select:none}` +
      `.g-size>*{position:absolute;bottom:${FLOOR}px}.g-size svg{left:16px;fill:var(--g-sage);opacity:.5}` +
      '.g-size-in{border:1.5px dashed var(--g-sage)}.g-size-in>i{position:absolute;width:min(34px,45%);height:min(34px,45%);pointer-events:none}' +
      '.g-size-in>i:first-child{left:-4px;top:-4px;border:solid var(--g-green);border-width:6px 0 0 6px}.g-size-in>i:nth-child(2){right:-4px;bottom:-4px;border:solid var(--g-sage);border-width:0 6px 6px 0}' +
      '.g-size-dot{position:absolute;right:-24px;top:-24px;width:48px;height:48px;padding:0;border:0;background:none;cursor:nesw-resize;touch-action:none}' +
      '.g-size-dot::before{content:"";position:absolute;inset:14px;border-radius:50%;background:var(--gold);box-shadow:0 0 0 3px var(--g-surface)}.g-size-dot:focus-visible{outline:3px solid var(--g-green);outline-offset:-6px;border-radius:50%}' +
      '.g-size-t{padding:2px 8px;border:1px solid var(--g-line);border-radius:var(--g-radius-sm,10px);background:var(--g-surface);font-size:var(--fs-14);font-weight:600;white-space:nowrap;pointer-events:none}' +
      `.g-size>.g-size-t{bottom:${FLOOR - 36}px;transform:translateX(-50%)}.g-size-in>.g-size-t{position:absolute;left:10px;top:10px}.g-size>.is-man{border-color:transparent;background:none;color:var(--g-muted)}` +
      '.g-size-item{position:absolute;left:0;bottom:0;border:2px solid var(--g-green);background:color-mix(in srgb,var(--g-green) 25%,transparent)}.is-no>.g-size-item{border-color:var(--gold);background:color-mix(in srgb,var(--gold) 30%,transparent)}' +
      '.g-size:not(.is-held)>*,.g-size:not(.is-held) .g-size-item{transition:width var(--motion-base),height var(--motion-base),left var(--motion-base)}' +
      '.g-size-num{display:flex;gap:6px}.g-size-num .field{flex:1 1 56px;min-width:0;padding-inline:4px;text-align:center}.g-size-num button{flex:none;width:44px;padding:0}' +
      '@media(prefers-reduced-motion:reduce){.g-size *,.g-size>*{transition:none}}html[data-motion-v64=off] .g-size *{transition:none}',
    'screens');

  const fit = v => Math.max(1, Math.min(MAX, Math.round(v)));
  const fire = (el, name) => el.dispatchEvent(new Event(name, { bubbles: true }));

  /* Сцена: человек, рамка, подписи. paint(рамка, вещь, что подписать) — размеры в сантиметрах. */
  function scene(dot) {
    const el = document.createElement('div');
    el.className = 'g-size';
    el.innerHTML = String(H`<svg viewBox="0 0 60 170" aria-hidden="true"><circle cx="30" cy="13" r="12"/><path d="M14 32q16-8 32 0l6 48-7 2-5-30v116h-9l-1-62-1 62h-9V52l-5 30-7-2z"/></svg>
      <div class="g-size-in"><i></i><i></i><b class="g-size-item" hidden></b><span class="g-size-t" aria-hidden="true"></span>${dot ? H`<button type="button" class="g-size-dot" aria-label="Угол рамки: стрелки меняют ширину и высоту"></button>` : ''}</div>
      <span class="g-size-t" aria-hidden="true"></span><span class="g-size-t is-man" aria-hidden="true">рост ${MAN} см</span>`);
    const [man, frame, wide, grow] = el.children, [, , item, tall] = frame.children, tops = HIGH - FLOOR - 28;
    let k = 1, left = 0;
    const paint = (size, own, marks = size) => {
      const room = el.clientWidth;
      if (!room) return;
      const all = [0, 1].map(i => Math.max(size[i], own?.[i] || 0));
      if (!el.classList.contains('is-held')) k = Math.min((room - 72) / (60 + Math.max(all[0] * 1.1, 150)), tops / Math.max(all[1] * 1.05, 185));
      left = 16 + 60 * k + 18;
      man.style.height = MAN * k + 'px';
      frame.style.left = left + 'px';
      frame.style.width = size[0] * k + 'px';
      frame.style.height = size[1] * k + 'px';
      item.hidden = !own;
      if (own) {
        item.style.width = own[0] * k + 'px';
        item.style.height = own[1] * k + 'px';
      }
      wide.hidden = !marks[0];
      wide.style.left = left + (size[0] * k) / 2 + 'px';
      wide.textContent = marks[0] + ' см';
      tall.hidden = !marks[1];
      tall.textContent = marks[1] + ' см';
      grow.style.left = Math.max(48, 16 + 30 * k) + 'px';
      grow.hidden = 16 + 60 * k + 40 > left + (size[0] * k) / 2; // мелкий масштаб: подписи не налезают друг на друга
    };
    return { el, paint, dot: frame.querySelector('.g-size-dot'), scale: () => k, limit: () => [(el.clientWidth - left - 26) / k, tops / k] };
  }

  /* ---------- Покупатель ---------- */
  async function wish(button) {
    const form = button.closest('form'), M = await C.lazy('motion-v164.js', () => window.gimmiMotion);
    if (!button.isConnected) return;
    const inputs = KEYS.map(key => form.elements['detail_' + key]), as = KEYS.map(key => form.elements[`detail_${key}_as`]);
    const view = scene(true), note = document.createElement('p');
    note.className = 'small g-size-say';
    note.setAttribute('role', 'status');
    const now = () => inputs.map((x, i) => Number(x.value) || START[i]), set = () => inputs.map(x => Number(x.value) || 0);
    const draw = () => view.paint(now(), null, set());
    const tell = () => {
      const parts = set().map((v, i) => v && `${NAMES[i].toLowerCase()} ${as[i].value} ${v} см`).filter(Boolean);
      note.textContent = (parts.length ? `В желании: ${parts.join(', ')}. ` : 'Потяни золотую точку или впиши числа. ') + 'Рисунок не заменяет замер.';
    };
    const put = (i, v) => {
      if (Number(inputs[i].value) === fit(v)) return;
      inputs[i].value = fit(v);
      fire(inputs[i], 'input');
    };
    button.replaceWith(note, view.el);
    inputs.forEach((input, i) => {
      const row = document.createElement('span');
      row.className = 'g-size-num';
      input.before(row);
      row.append(input);
      for (const [step, sign, word] of [[-1, '−', 'меньше'], [1, '+', 'больше']]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn ghost';
        b.textContent = sign;
        b.setAttribute('aria-label', `${NAMES[i]} ${word}`);
        b.addEventListener('click', e => { e.preventDefault(); put(i, now()[i] + step); fire(inputs[i], 'change'); });
        step < 0 ? input.before(b) : input.after(b);
      }
    });
    form.addEventListener('input', draw);
    form.addEventListener('change', tell);
    let from = null;
    M.drag(view.dot, {
      now: true, mouse: true, hold: true,
      start: () => { from = now(); view.el.classList.add('is-held'); },
      move: (dx, dy) => [dx, -dy].forEach((d, i) => {
        /* пустое поле заполняем, только если его сторону действительно тянули */
        if (inputs[i].value || Math.abs(d) > 12) put(i, Math.max(10, Math.floor(Math.min(view.limit()[i], from[i] + d / view.scale() + 2.5) / 5) * 5));
      }),
      end: () => { view.el.classList.remove('is-held'); draw(); fire(view.dot, 'change'); }
    });
    view.dot.addEventListener('keydown', e => {
      const move = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 1], ArrowDown: [1, -1] }[e.key];
      if (!move) return;
      e.preventDefault();
      put(move[0], now()[move[0]] + move[1] * (e.shiftKey ? 10 : 1));
      fire(view.dot, 'change');
    });
    new ResizeObserver(draw).observe(view.el);
    tell();
    view.dot.focus({ preventScroll: true });
    view.el.scrollIntoView({ block: 'nearest', behavior: M.still() ? 'auto' : 'smooth' });
  }

  /* ---------- Продавец ---------- */
  const wants = r => NAMES.map(name => {
    const m = offerField(r.description, name).match(/^(не больше|ровно) (\d+) см$/);
    return m && { how: m[1], cm: Number(m[2]) };
  });
  /* Слова о каждой стороне: { bad, text, diff } */
  function compare(want, own) {
    const out = want.map((w, i) => {
      if (!w) return null;
      if (!own[i]) return { wait: ASK[i] };
      const d = own[i] - w.cm, side = i ? 'по высоте' : 'по ширине';
      if (d > 0 || (d && w.how === 'ровно')) return { bad: true, text: `${NAMES[i]} ${d > 0 ? 'больше' : 'меньше'} на ${Math.abs(d)} см`, diff: `${NAMES[i]} ${own[i]} см вместо ${w.cm} см` };
      return { text: d ? `запас ${-d} см ${side}` : w.how === 'ровно' ? `${side} точно` : `${side} впритык` };
    }).filter(Boolean);
    const bad = out.filter(x => x.bad), wait = out.filter(x => x.wait), good = out.filter(x => !x.bad && x.text);
    const text = bad.length
      ? bad.map(x => x.text).join('. ') + '.'
      : wait.length === out.length
        ? 'Впиши размеры — покажем, войдёт ли твоя вещь.'
        : wait.length
          ? `${good.map(x => x.text).join(', ').replace(/^./, c => c.toUpperCase())}. Осталось указать ${wait[0].wait}.`
          : `Входит, ${good.map(x => x.text).join(', ')}.`;
    return { bad: bad.length > 0, text, diff: bad.map(x => x.diff).join('. ') };
  }
  function offer(form, r) {
    const want = wants(r), inputs = KEYS.map(key => form.elements['detail_' + key]), fold = form.querySelector('.terms-fold-v87');
    if (!want.some(Boolean) || !fold || form.querySelector('.g-size-box')) return;
    const box = document.createElement('section'), view = scene(false);
    box.className = 'g-size-box';
    box.setAttribute('aria-label', 'Размер вещи');
    box.innerHTML = String(H`<p><b>Размер вещи.</b> Покупателю нужно: ${want.map((w, i) => w && `${NAMES[i].toLowerCase()} ${w.how} ${w.cm} см`).filter(Boolean).join(', ')}.</p><p role="status"></p>
      <button type="button" class="btn ghost" data-action="size-alt" hidden>Отметить как альтернативу</button>`);
    const note = box.children[1], alt = box.children[2];
    note.before(...inputs.map(x => x.closest('.size-v164')));
    box.append(view.el); // слова — над рисунком: на телефоне низ закрывает кнопка отправки
    fold.before(box);
    const draw = () => {
      const own = inputs.map(x => Number(x.value) || 0), any = own.some(Boolean), x = compare(want, own), frame = want.map((w, i) => w?.cm || own[i] || START[i]);
      view.paint(frame, any ? own.map((v, i) => v || frame[i]) : null, want.map(w => w?.cm || 0));
      view.el.children[1].classList.toggle('is-no', x.bad);
      if (note.textContent !== x.text) note.textContent = x.text;
      alt.hidden = !x.bad || form.elements.alt_offer_v117?.checked !== false;
      alt.dataset.diff = x.diff;
    };
    form.addEventListener('input', draw);
    form.addEventListener('change', draw);
    new ResizeObserver(draw).observe(view.el);
    draw();
    setTimeout(draw, 1200); // черновик заполняет поля позже
  }
  /* «Чуть иначе»: готовая отметка альтернативы с отличием словами — покупатель увидит её до выбора. */
  C.actions.on('size-alt', el => {
    const form = el.closest('form'), check = form.elements.alt_offer_v117, diff = form.elements.alt_diff_v117;
    check.checked = true;
    fire(check, 'change');
    if (!diff.value.trim()) diff.value = el.dataset.diff;
    fire(diff, 'input');
    diff.closest('details').open = true;
    diff.focus();
  });
  window.gimmiSizeFrame = Object.freeze({ wish, offer, compare });
})();
