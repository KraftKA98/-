// ГИММИ (новый аудит, п. 436): «Бирка» — при встрече у покупателя и продавца две половины одного знака.
//  · за два часа до встречи в сделке появляется «Мы на месте»; нажали оба — у каждого половина знака из линий;
//  · приложили телефоны краями — линии идут через стык: это тот, с кем у тебя сделка. Линии различаются толщиной и рисунком,
//    поэтому знак читается и без цвета; рядом слово — его можно назвать вслух;
//  · рисунок и слово меняются каждые полминуты у обоих сразу: их считает база (gimmi_deal_sign), пересланный снимок не сойдётся;
//  · нет связи — постоянное слово сделки. Знак подтверждает аккаунт, а не вещь; ничего не списывает и не завершает.
// Загружает deal-screen-v164.js, когда встреча близко. База спрашивается, только пока знак открыт.
(() => {
  'use strict';
  const M = window.gimmiMotion, H = gimmiCore.html, TALL = 300, WIDE = 400;
  gimmiCore.style('tag-v164',
    '.g-tag-ask{display:grid;gap:4px;margin-top:12px;padding-top:12px;border-top:1px solid var(--g-line)}.g-tag-ask:empty{display:none}.g-tag-ask p{margin:0}' +
      '.g-tag{box-sizing:border-box;width:100%;max-width:none;height:100%;max-height:none;margin:0;padding:max(16px,env(safe-area-inset-top)) 0 max(16px,env(safe-area-inset-bottom));border:0;background:var(--g-surface);color:var(--g-ink);overflow:hidden auto}' +
      '.g-tag[open]{display:flex;flex-direction:column;gap:12px}.g-tag>:not(.g-tag-sign){margin:0 16px}.g-tag h2{font-size:var(--fs-22);line-height:1.25}' +
      `.g-tag-sign{position:relative;flex:none;height:${TALL}px;margin:auto 0;overflow:hidden;background:rgb(226 234 215)}.g-tag-sign[hidden]{display:none}` +
      `.g-tag-sign svg{position:absolute;top:0;width:${WIDE}px;height:${TALL}px;fill:none}.g-tag-sign.is-a svg{right:0}.g-tag-sign.is-b svg{left:0}` +
      /* цвета знака не зависят от темы: у одного телефон светлый, у другого тёмный, а рисунок один */
      '.g-tag-l0,.g-tag-l1{stroke:rgb(32 51 41)}.g-tag-l2,.g-tag-l3{stroke:rgb(226 163 0)}.g-tag-l0{stroke-width:24}.g-tag-l1{stroke-width:6}.g-tag-l2{stroke-width:22}.g-tag-in{stroke:rgb(226 234 215);stroke-width:10}' +
      '.g-tag-l3{stroke-width:14;stroke-linecap:round;stroke-dasharray:.1 24}' +
      '.g-tag-word b{font-size:var(--fs-28)}.g-tag-acts{display:flex;gap:8px}.g-tag-acts .btn{flex:1 1 0}', 'screens');

  const say = async (id, here) => {
    const { data, error } = await db.rpc('gimmi_deal_sign', { p_deal: id, p_here: here ?? null });
    if (error) throw error;
    return { ...data, at: performance.now() };
  };
  const spare = new Map(); // слово сделки на случай, если связь пропадёт
  const keep = (id, x) => { if (x.spare) spare.set(id, x.spare); return x; };

  /* Половина знака: у стыка обе половины строятся из одних чисел, дальше каждая линия уходит своей дорогой. */
  function half(seed, left) {
    const n = seed.match(/../g).map(x => parseInt(x, 16)), order = [0, 1, 2, 3];
    for (let i = 3; i; i--) { const k = n[7 + i] % (i + 1); [order[i], order[k]] = [order[k], order[i]]; }
    return order.map((kind, i) => {
      const y = 42 + i * 72 + (n[i] % 33) - 16, far = 30 + ((left ? n[4 + i] : n[4 + ((i + 1) % 4)] ^ 85) / 255) * (TALL - 60), s = left ? WIDE : 0, e = left ? 0 : WIDE, d = left ? -1 : 1;
      const path = `M${s} ${y}h${d * 30}C${s + d * 130} ${y} ${s + d * 150} ${far.toFixed(1)} ${s + d * 260} ${far.toFixed(1)}H${e}`;
      return `<path class="g-tag-l${kind}" data-y="${y}" d="${path}"/>${kind === 2 ? `<path class="g-tag-in" d="${path}"/>` : ''}`;
    }).join('');
  }

  let pane = null, timer = 0, now = null; // now: { id, buyer, x — ответ базы, shown — рисунок на экране, lost — нет связи }
  const part = name => pane.querySelector(`[data-tag="${name}"]`);
  const other = () => (now.buyer ? 'продавца' : 'покупателя');
  function build() {
    pane = document.createElement('dialog');
    pane.className = 'g-tag';
    pane.setAttribute('aria-labelledby', 'gTagTitle');
    pane.innerHTML = String(H`<h2 id="gTagTitle">Приложи телефон к телефону</h2><p data-tag="text" role="status"></p>
      <div class="g-tag-sign" data-tag="sign" role="img" hidden></div>
      <p class="g-tag-word" data-tag="word" hidden></p>
      <p class="small muted">Знак подтверждает аккаунт, а не вещь: осмотри её до оплаты. Он ничего не списывает и не завершает сделку. Показывать его не обязательно.</p>
      <div class="g-tag-acts"><button type="button" class="btn ghost" data-action="tag-off">Я не на месте</button><button type="button" class="btn" data-action="tag-close">Закрыть</button></div>`);
    pane.addEventListener('close', () => { clearTimeout(timer); const id = now?.id; now = null; document.querySelectorAll('[data-deal-tag]').forEach(el => { if (el.dataset.dealTag === id) void mount(el); }); });
    document.body.append(pane);
  }
  const put = (name, text) => { const el = part(name); if (el.textContent !== text) el.textContent = text; };
  function draw() {
    const x = now.x, rest = x ? x.left_ms - (performance.now() - x.at) : 0;
    const sign = !x?.signs ? null : rest > 0 ? x.signs[0] : rest > -30000 ? x.signs[1] : null, box = part('sign'), word = part('word');
    if (sign) {
      put('text', `Твой ${now.buyer ? 'правый' : 'левый'} край — к ${now.buyer ? 'левому' : 'правому'} краю телефона ${other()}. Линии продолжились — это тот, с кем у тебя сделка.`);
      if (now.shown !== sign.seed) {
        const first = !now.shown;
        now.shown = sign.seed;
        box.className = 'g-tag-sign is-' + (now.buyer ? 'a' : 'b');
        box.setAttribute('aria-label', 'Половина знака. Слово: ' + sign.word);
        box.innerHTML = `<svg viewBox="0 0 ${WIDE} ${TALL}" aria-hidden="true">${half(sign.seed, now.buyer)}</svg>`;
        if (first) void M.come(box, now.buyer ? 'left' : 'right');
        else void M.play(box.firstChild, [{ opacity: 0 }, { opacity: 1 }], M.time('base'));
      }
      word.innerHTML = String(H`<span class="small muted">Слово вслух — у вас двоих одно</span><br><b>${sign.word}</b> <span class="small muted" aria-hidden="true">сменится через ${Math.max(1, Math.ceil((rest > 0 ? rest : rest + 30000) / 1000))} с</span>`);
    } else if (now.lost && spare.has(now.id)) {
      put('text', `Нет связи — рисунок недоступен. Спроси у ${other()} слово сделки: у вас двоих оно одно.`);
      word.innerHTML = String(H`<b>${spare.get(now.id)}</b>`);
      now.shown = '';
    } else {
      put('text', now.lost ? 'Нет связи. Проверь интернет — знак появится сам.' : x && !x.open ? 'Знак работает от двух часов до встречи и пока сделка идёт.' : `Ты на месте. Ждём ${other()}: попроси нажать «Мы на месте» в этой же сделке.`);
      now.shown = '';
    }
    box.hidden = !sign;
    word.hidden = !sign && !(now.lost && spare.has(now.id));
    return rest;
  }
  /* Раз в секунду — счёт; к базе — когда рисунок сменился, раз в 4 секунды, пока ждём вторую сторону или связь. */
  async function tick(here) {
    clearTimeout(timer);
    const me = now;
    if (!me) return;
    if (here !== undefined || !me.x || performance.now() >= me.next) {
      try {
        const x = keep(me.id, await say(me.id, here));
        if (now !== me) return;
        me.x = x;
        me.lost = false;
      } catch (error) {
        if (now !== me) return;
        if (error.code === '42501' || error.code === 'P0001') { pane.close(); return void toast(error.message); }
        me.lost = true;
      }
      me.next = performance.now() + (me.x?.signs && !me.lost ? Math.max(1000, me.x.left_ms - (performance.now() - me.x.at) + 300) : 4000);
    }
    draw();
    timer = setTimeout(() => void tick(me.lost && !me.x?.here ? true : undefined), 1000);
  }
  function open(id, buyer) {
    if (!pane) build();
    now = { id, buyer, x: null, shown: '', lost: false, next: 0 };
    draw();
    pane.showModal();
    void tick(true);
  }

  /* ---------- Место в сделке ---------- */
  async function mount(host) {
    const id = host.dataset.dealTag, buyer = host.dataset.buyer === '1';
    try {
      const x = keep(id, await say(id));
      if (!host.isConnected) return;
      host.innerHTML = !x.open ? '' : String(H`<button type="button" class="btn ghost block" data-action="tag-open" data-deal="${id}" data-buyer="${host.dataset.buyer}">${x.here ? 'Показать знак встречи' : 'Мы на месте'}</button>
        <p class="small muted">${x.other_here ? (buyer ? 'Продавец уже на месте. ' : 'Покупатель уже на месте. ') : ''}У вас двоих появится общий знак — так вы узнаете друг друга.</p>`);
    } catch (error) {
      gimmiCore.report('deal_tag', 'tag-v164', error); // знак необязателен: сделка работает и без него
    }
  }
  gimmiCore.actions.on('tag-open', el => open(el.dataset.deal, el.dataset.buyer === '1'));
  gimmiCore.actions.on('tag-close', () => pane.close());
  gimmiCore.actions.on('tag-off', el => {
    const id = now?.id;
    if (id) void workspaceBusy(el, async () => { await say(id, false); if (now?.id === id) pane.close(); });
  });
  addEventListener('popstate', () => { if (pane?.open) pane.close(); });
  document.addEventListener('gimmi:account', () => { spare.clear(); if (pane?.open) pane.close(); });

  window.gimmiTag = Object.freeze({ mount, half });
})();
