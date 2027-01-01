/* ГИММИ 164 (новый аудит, п. 463): чужое желание на телефоне — что ищут, видно на первом экране.
   Файл загружается по требованию, когда желание открывает не автор (гость или продавец): wish-desktop-v157.js → paint().
   • Порядок блоков: фото (или рисунок раздела) → цена и срок → раздел и город → требования → слова покупателя →
     покупатель одной строкой → сколько предложений. Шкала этапов и блок «Ищет предложения» уходят ниже; особое
     состояние (закрыто, срок вышел, твоё предложение, сделка) остаётся наверху. Порядок задаёт только CSS (order):
     сами блоки и их кнопки остаются на месте в разметке, поэтому остальные модули страницы работают как раньше.
   • Внизу закреплена полоса: главное действие (то же, что в блоке состояния), «В избранное», «Поделиться».
     Чтобы кнопка, к которой перешли с клавиатуры, не пряталась под полосой, у окна есть отступ прокрутки.
   • Строки требований «Не имеет значения» и «Любой вариант» не показываются (requestDetailsMarkupV51, usability-v51.js).
   • «1 предложение · видит только покупатель» и такая же подпись в пустом списке — вместо «Предложений пока нет».
   • «Хочу такое же», «Не будешь предлагать?», «Паспорт желания», «Ещё действия» — короткими строками.
   • Аудит 116, п. 688: на компьютере (от 1024) слева вещь — фото, рядом бюджет, срок и требования; справа одна панель действий:
     «Предложить вариант», «Ответь позже», «Знаю, где купить», «Не моё» и «Уже предложили: 3». Блоки приносят свои модули, здесь
     они только раскладываются по местам (lay) и возвращаются, если окно сузили. Пустой раздел чужих предложений не показывается.
   • Аудит 116, п. 734: блок состояния, показанный внизу («Ищет предложения»), внизу и остаётся, даже если торги оказались завершены.
   • Тем же файлом раскладывается быстрое окно по ссылке (wish-early-v164.js, п. 735): оно и настоящее стоят на одних местах. */
(() => {
  'use strict';
  if (window.gimmiWishReader) return;
  const core = window.gimmiCore,
    box = document.getElementById('modal'),
    phone = matchMedia('(max-width:1023.98px)'),
    R = '.modal.wish-reader-v158',
    S = R + ' .wish-side-v157>',
    ONLY = 'Чужие предложения видит только покупатель';
  let watch = null,
    current = null;

  core.style(
    'wish-reader-v164',
    `@media (max-width:1023.98px){
${R}{display:flex;flex-direction:column}
${R}>*,${R} .wish-side-v157>*,${R} .wish-main-v157>*{flex-shrink:0;order:9}
${R}>.modalhead{order:0}
${S}.next-step-v58:not([data-state-v121=wish_open],[data-low-v164]){order:1}
${S}.g-steps:has(+.next-step-v58:not([data-state-v121=wish_open],[data-low-v164])){order:1}
${S}.request-photo-gallery,${S}.wart-v164{order:2}
${S}.request-price-v49{order:3}
${S}.request-lifetime-panel{order:4}
${S}p.muted.small:not(.views-v143){order:5}
${S}.request-details-v51{order:6}
${S}.buyer-identity-v50{order:7}
${S}.wish-activity-v32{order:8}
/* Место снимка не зависит от ответа хранилища: заглушка и готовая галерея одной высоты. */
${S}.request-photo-gallery{gap:8px;margin:0 0 12px;padding:0;scroll-snap-type:x mandatory;min-height:min(56vw,24vh)}
${S}.request-photo-gallery a{flex:0 0 100%;height:min(56vw,24vh);scroll-snap-align:start}
${S}.request-photo-gallery a:not(:only-of-type){flex-basis:88%}
${S}.request-photo-gallery img{width:100%;height:100%;object-fit:cover;border-radius:var(--g-radius-lg,20px)}
${S}.wart-v164{display:grid;place-items:center;height:min(96px,14vh);margin:0 0 12px;border-radius:var(--g-radius-lg,20px);background:var(--g-soft);color:var(--g-green)}
${S}.wart-v164 svg{width:48px;height:48px}
${S}.request-price-v49{margin:0}
${S}.request-price-v49>.price{flex:0 1 auto}
${S}.request-price-v49>.unit-near-v122{flex:1 1 auto;align-self:flex-end;margin:0 0 4px}
${S}.request-lifetime-panel{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 10px;margin:0 0 6px;padding:0;border:0;background:none}
${S}.request-lifetime-panel b{font-size:14px;font-weight:600}
${S}.request-lifetime-panel p{display:none}
${S}.wish-activity-v32 .wsee-v164{font-weight:400}
${S}p.muted.small:not(.views-v143){margin:0 0 4px}
${S}.request-details-v51{margin:0 0 8px}
${S}.request-details-v51 .extra-specs-v5101{margin:0;padding:6px 0 0}
${S}.request-details-v51 .extra-specs-title-v5101{display:none}
${S}.buyer-identity-v50{min-height:44px;margin:4px 0;padding:6px 0;border:0;border-top:1px solid var(--g-line);border-radius:0;background:none;box-shadow:none}
${S}.buyer-identity-v50 .buyer-avatar-v50{width:32px;height:32px;font-size:14px}
${S}.buyer-identity-v50 .buyer-identity-text-v50{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px}
${S}.same-box-v108>p.muted,${R} .decline-row-v151>div>span{display:none}
${R} .decline-v151{padding:8px 14px}
${S}.wbar-v164{order:99;position:sticky;bottom:calc(-24px - env(safe-area-inset-bottom));z-index:3;display:flex;align-items:center;gap:8px;margin:12px -18px 0;padding:10px 18px calc(10px + env(safe-area-inset-bottom));background:var(--milk-2,var(--g-milk));border-top:1px solid var(--g-line)}
${S}.wbar-v164[hidden]{display:none}
/* Главное действие не дублируется, пока его зеркальная кнопка в нижней полосе видна. */
${R}:has(.wbar-v164:not([hidden])) .next-step-v58 .state-action-v121 [data-wbar-source-v164]{display:none}
${R}:has(.wbar-v164:not([hidden])){scroll-padding-bottom:calc(76px + env(safe-area-inset-bottom))}
${S}.wbar-v164>.btn{flex:1;min-width:0;margin:0;padding-inline:8px;white-space:normal}
${S}.wbar-v164 .quick-card-actions-v45{flex:none;margin:0}
}
@media (min-width:1024px){
.wart-v164,.wbar-v164,${S}.wish-activity-v32,${R} .wish-offers-v132[data-none-v164]{display:none}
${R}{width:min(1180px,96vw);max-width:none;display:grid;grid-template:"head head" auto "side main" 1fr / minmax(0,1fr) minmax(300px,380px);column-gap:28px;align-items:start}
${R}>.modalhead{grid-area:head}
${R}>.modalhead h2{font-size:var(--fs-28)}
${R}>.wish-side-v157{grid-area:side;display:grid;gap:12px;align-content:start;min-width:0;padding:4px 4px 16px}
${S}*{margin-block:0}
${R}>.wish-main-v157{grid-area:main;display:block;min-width:0;position:sticky;top:0}
.wtop-v164{display:grid;gap:24px;align-items:start}
.wtop-v164:has(>.request-photo-gallery){grid-template-columns:minmax(200px,300px) minmax(240px,1fr)}
.wtop-v164>.request-photo-gallery{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));min-width:0;gap:8px;padding:0;overflow:visible}
.wtop-v164>.request-photo-gallery a{width:auto;height:auto;aspect-ratio:1}
.wtop-v164>.request-photo-gallery a:first-of-type{grid-column:1/-1}
/* До выдачи ссылок все фото скрыты. Сохраняем место большого квадрата и ряда миниатюр (до пяти фото). */
.wtop-v164>.request-photo-gallery:has(>a[hidden]){aspect-ratio:1;align-content:start}
.wtop-v164>.request-photo-gallery:has(>a[hidden]):has(>a:nth-of-type(2)){aspect-ratio:4/5}
.wtop-v164>.request-photo-gallery img{width:100%;height:100%;object-fit:cover;border-radius:var(--g-radius-md,14px)}
${R} .winfo-v164{display:grid;gap:10px;min-width:0}
${R} .winfo-v164>*{margin:0}
${R} .winfo-v164>.request-price-v49{justify-content:flex-start;gap:4px 8px}
${R} .winfo-v164>.request-price-v49>.price{flex:0 1 auto}
${R} .winfo-v164>.request-price-v49>.unit-near-v122{flex:1 1 64px;min-width:0;align-self:flex-end;margin:0 0 4px}
${R} .winfo-v164>.request-price-v49>.unit-near-v122[data-unit-v122=unknown]{order:1;flex:1 0 100%;margin:0}
${R} .winfo-v164>.request-lifetime-panel{padding:0;border:0;background:none}
${R} .winfo-v164>.request-lifetime-panel b{font-size:14px;font-weight:600}
${R} .winfo-v164>.request-lifetime-panel p,${R} .winfo-v164 .extra-specs-title-v5101{display:none}
${R} .winfo-v164 .request-details-v51{display:grid;gap:10px}
${R} .winfo-v164 .request-details-v51>*{margin:0;padding:0;border:0;background:none}
${R} .wact-v164{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px 8px;margin:4px 0 20px;padding:16px;border:1px solid var(--g-line);border-radius:var(--g-radius-lg,20px);background:var(--g-surface)}
/* кнопки приносят другие модули чуть позже: первые секунды держим под них место, чтобы вопросы ниже не прыгали */
@keyframes g-wact-v164{from,99%{min-height:350px}}
${R} .wact-v164{align-content:start;animation:g-wact-v164 calc(var(--motion-slow)*12)}
${R} .wact-v164>*{grid-column:1/-1;min-width:0;margin:0}
${R} .wact-v164>.g-tips:has(>[data-action=tip-open]){grid-column:1}
${R} .wact-v164>.g-tips:has(>[data-action=tip-open]):last-child,${R} .wact-v164>.g-tips:has(>[data-action=tip-open]):not(:has(~.decline-v151:not([hidden]))),${R} .wact-v164>.g-tips:has(~.decline-v151 [aria-expanded=true]),${R} .wact-v164>.g-tips:has(~.decline-v151 .decline-status-v151){grid-column:1/-1}
${R} .wact-v164>.g-tips>[data-action=tip-open]~p{display:none}
${R} .wact-v164 .decline-toggle-v151{min-height:48px}
${R} .wact-v164>.decline-v151{padding:0;border:0;background:none}
${R} .wact-v164>.decline-v151:not(:has([aria-expanded=true],.decline-status-v151)){grid-column:2}
${R} .wact-v164>.decline-v151:not(:has(.decline-status-v151)) .decline-row-v151>div{display:none}
${R} .wact-v164>.wcount-v164{text-align:center}
}`,
    'screens'
  );

  const q = sel => box.querySelector(sel);
  const mainAction = () => q('aside.next-step-v58 .state-action-v121 button:not([hidden])');
  const seen = id => (typeof offers !== 'undefined' ? offers : []).filter(o => o.request_id === id).length;
  const count = id => {
    const row = typeof wishActivityV32 !== 'undefined' ? wishActivityV32.get(id) : null;
    return Math.max(0, Number(row && row.offer_count) || 0);
  };

  /* Компьютер: вещь — слева, действия — одной панелью справа. Вызывается повторно: блоки, которые пришли позже, встают на место. */
  const TOP = ['.request-photo-gallery'],
    INFO = ['p.muted.small:not(.views-v143)', '.request-price-v49', '.request-lifetime-panel', '.request-details-v51'],
    ACT = ['ol.g-steps', 'aside.next-step-v58', '.pact-v164'],
    MORE = ['.g-tips', '.decline-v151'];
  const kids = (host, list) => list.flatMap(sel => [...host.querySelectorAll(':scope>' + sel)]);
  const part = (tag, name) => Object.assign(document.createElement(tag), { className: name });
  function lay() {
    const side = q('.wish-side-v157'),
      main = q('.wish-main-v157');
    if (!side || !main || !box.classList.contains('wish-reader-v158')) return;
    let top = q('.wtop-v164'),
      act = q('.wact-v164');
    if (phone.matches) {
      if (!top) return;
      side.prepend(...kids(act, ACT), ...kids(top, TOP), ...top.querySelector('.winfo-v164').children);
      main.prepend(...kids(act, MORE));
      top.remove();
      act.remove();
      return;
    }
    if (!top) {
      top = part('div', 'wtop-v164');
      top.append(part('div', 'winfo-v164'));
      side.prepend(top);
      act = part('section', 'wact-v164');
      act.setAttribute('aria-label', 'Что можно сделать');
      main.prepend(act);
    }
    const info = top.querySelector('.winfo-v164'),
      late = kids(main, MORE);
    top.prepend(...kids(side, TOP));
    info.append(...kids(side, INFO));
    const state = kids(side, ACT);
    if (state.length) {
      const pact = act.querySelector(':scope>.pact-v164');
      act.prepend(...state, ...(pact ? [pact] : []));
    }
    if (late.length) {
      act.append(...late);
      act.append(...kids(act, [...MORE, '.wcount-v164']));
    }
    const no = act.querySelector('.decline-toggle-v151');
    if (no && !act.querySelector('.decline-status-v151') && no.textContent !== 'Не моё') no.textContent = 'Не моё';
  }

  /* Полоса внизу: главное действие повторяет кнопку блока состояния (её подпись меняется вместе с этапом), значки
     «В избранное» и «Поделиться» переезжают из строки цены и возвращаются туда на широком экране. */
  function syncBar() {
    const side = q('.wish-side-v157'),
      price = q('.request-price-v49');
    if (!side || !price) return;
    let bar = q('.wbar-v164');
    const source = phone.matches ? mainAction() : null,
      icons = q('.wbar-v164 .quick-card-actions-v45') || price.querySelector('.quick-card-actions-v45');
    for (const b of q('aside.next-step-v58')?.querySelectorAll('[data-wbar-source-v164]') || []) if (b !== source) delete b.dataset.wbarSourceV164;
    if (!source) {
      if (bar) {
        if (icons && icons.parentElement === bar) price.append(icons);
        bar.hidden = true;
      }
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'wbar-v164';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'Главные действия');
      bar.innerHTML = '<button type="button" class="btn" data-action="wish-bar-go"></button>';
      side.append(bar);
    }
    const go = bar.firstElementChild,
      label = source.textContent.trim();
    if (go.textContent !== label) go.textContent = label;
    if (icons && icons.parentElement !== bar) bar.append(icons);
    go.disabled = source.disabled;
    source.dataset.wbarSourceV164 = '1';
    bar.hidden = false;
  }
  core.actions.on('wish-bar-go', () => mainAction()?.click());

  /* Сколько предложений видит читатель и сколько их на самом деле: разницу объясняем словами. */
  function syncOffers() {
    if (!current) return;
    const hidden = count(current.id) > seen(current.id),
      total = q('.wish-activity-v32 b'),
      empty = q('#requestOffers>.empty');
    if (hidden && total && !total.querySelector('.wsee-v164')) total.insertAdjacentHTML('beforeend', '<span class="wsee-v164"> · видит только покупатель</span>');
    if (hidden && empty && empty.textContent !== ONLY) empty.textContent = ONLY;
    /* Компьютер: число предложений — строкой в панели действий; раздел без своих предложений и без кнопки «Повторить» убираем. */
    const act = q('.wact-v164'),
      host = q('#requestOffers'),
      own = seen(current.id);
    host?.closest('.wish-offers-v132')?.toggleAttribute('data-none-v164', !!act && !own && !host.querySelector('button,article'));
    if (!act) return;
    const n = count(current.id),
      last = n ? q('.wish-activity-v32 span.small.muted')?.textContent : '',
      text = n ? `Уже предложили: ${n}. ${own ? 'Чужие условия' : 'Условия'} видит только покупатель.${last ? ' ' + last + '.' : ''}` : '';
    let line = act.querySelector('.wcount-v164');
    if (!line && text) act.append((line = part('p', 'wcount-v164 small muted')));
    if (line && line.textContent !== text) line.textContent = text;
    if (line) line.hidden = !text;
  }

  function paint(request) {
    if (!request || !box.classList.contains('wish-reader-v158')) return;
    if (typeof viewCurrentV50 !== 'undefined' && viewCurrentV50?.key !== 'request:' + request.id) return; // пока файл грузился, открыли другое
    current = request;
    const side = q('.wish-side-v157');
    if (!side) return;
    /* Без фото — рисунок раздела на месте снимка. */
    if (!q('.request-photo-gallery') && !q('.wart-v164') && typeof gimmiWishArtV159 === 'function') {
      const art = document.createElement('div');
      art.className = 'wart-v164';
      art.setAttribute('aria-hidden', 'true');
      art.innerHTML = gimmiWishArtV159(request.category, request.title);
      side.prepend(art);
    }
    /* Быстрое окно показали без блока «Торги завершены» (ответ о торгах опоздал) — наверх его уже не ставим. */
    const early = window.gimmiWishEarly;
    if (early?.flat) {
      early.flat = false;
      const block = q('aside.next-step-v58');
      if (block) block.dataset.lowV164 = '';
    }
    const sync = () => {
      const block = q('aside.next-step-v58'),
        key = block?.dataset.stateV121;
      if (key === 'wish_open') block.dataset.lowV164 = '';
      else if (key && key !== 'wish_auction_over') delete block.dataset.lowV164;
      lay();
      syncBar();
      syncOffers();
    };
    sync();
    /* Блок состояния, строка о предложениях и список перерисовываются своими модулями после загрузки данных. */
    if (watch) watch.disconnect();
    watch = new MutationObserver(() => {
      if (!box.classList.contains('wish-reader-v158') || !q('.wish-side-v157')) return watch.disconnect();
      sync();
    });
    for (const node of [q('aside.next-step-v58'), q('.wish-activity-v32'), q('#requestOffers'), q('.wact-v164')]) if (node) watch.observe(node, { childList: true, subtree: true, characterData: true, ...(node.matches('aside.next-step-v58') ? { attributes: true, attributeFilter: ['disabled','hidden'] } : {}) });
    for (const node of [side, q('.wish-main-v157')]) if (node) watch.observe(node, { childList: true });
  }
  phone.addEventListener('change', () => {
    if (!box.classList.contains('wish-reader-v158')) return;
    if (current && q('.wbar-v164,.wact-v164')) paint(current);
    else lay();
  });
  window.gimmiWishReader = { paint, lay };
})();
