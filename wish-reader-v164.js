/* ГИММИ 164 (новый аудит, п. 463): чужое желание на телефоне — что ищут, видно на первом экране.
   Файл загружается по требованию, когда желание открывает не автор (гость или продавец): wish-desktop-v157.js → paint().
   • Порядок блоков: фото (или рисунок раздела) → цена и срок → раздел и город → требования → слова покупателя →
     покупатель одной строкой → сколько предложений. Шкала этапов и блок «Ищет предложения» уходят ниже; особое
     состояние (закрыто, срок вышел, твоё предложение, сделка) остаётся наверху. Порядок задаёт только CSS (order):
     сами блоки и их кнопки остаются на месте в разметке, поэтому остальные модули страницы работают как раньше.
   • Внизу закреплена полоса: главное действие (то же, что в блоке состояния), «В избранное», «Поделиться».
     Чтобы кнопка, к которой перешли с клавиатуры, не пряталась под полосой, у окна есть отступ прокрутки.
   • Строки требований «Не имеет значения» и «Любой вариант» не показываются: это не требование.
   • «1 предложение · видит только покупатель» и такая же подпись в пустом списке — вместо «Предложений пока нет».
   • «Хочу такое же», «Не будешь предлагать?», «Паспорт желания», «Ещё действия» — короткими строками.
   На широком экране (от 1180) две колонки остаются как были: полосы и рисунка там нет. */
(() => {
  'use strict';
  if (window.gimmiWishReader) return;
  const core = window.gimmiCore,
    box = document.getElementById('modal'),
    phone = matchMedia('(max-width:1179.98px)'),
    R = '.modal.wish-reader-v158',
    S = R + ' .wish-side-v157>',
    EMPTY = /^(Не имеет значения|Любой вариант)$/,
    ONLY = 'Чужие предложения видит только покупатель';
  let watch = null,
    current = null;

  core.style(
    'wish-reader-v164',
    `@media (max-width:1179.98px){
${R}{display:flex;flex-direction:column}
${R}>*,${R} .wish-side-v157>*,${R} .wish-main-v157>*{flex-shrink:0;order:9}
${R}>.modalhead{order:0}
${S}.next-step-v58:not([data-state-v121=wish_open]){order:1}
${S}.g-steps:has(+.next-step-v58:not([data-state-v121=wish_open])){order:1}
${S}.request-photo-gallery,${S}.wart-v164{order:2}
${S}.request-price-v49{order:3}
${S}.request-lifetime-panel{order:4}
${S}p.muted.small:not(.views-v143){order:5}
${S}.request-details-v51{order:6}
${S}.buyer-identity-v50{order:7}
${S}.wish-activity-v32{order:8}
${S}.request-photo-gallery{gap:8px;margin:0 0 12px;padding:0;scroll-snap-type:x mandatory}
${S}.request-photo-gallery a{flex:0 0 100%;height:min(56vw,24vh);scroll-snap-align:start}
${S}.request-photo-gallery a:not(:only-of-type){flex-basis:88%}
${S}.request-photo-gallery img{width:100%;height:100%;object-fit:cover;border-radius:var(--g-radius-lg,20px)}
${S}.wart-v164{display:grid;place-items:center;height:min(96px,14vh);margin:0 0 12px;border-radius:var(--g-radius-lg,20px);background:var(--g-soft);color:var(--g-green)}
${S}.wart-v164 svg{width:48px;height:48px}
${S}.request-price-v49{margin:0}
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
${R}:has(.wbar-v164:not([hidden])){scroll-padding-bottom:calc(76px + env(safe-area-inset-bottom))}
${S}.wbar-v164>.btn{flex:1;min-width:0;margin:0;padding-inline:8px;white-space:nowrap}
${S}.wbar-v164 .quick-card-actions-v45{flex:none;margin:0}
}
@media (min-width:1180px){.wart-v164,.wbar-v164{display:none}}`,
    'screens'
  );

  const q = sel => box.querySelector(sel);
  const mainAction = () => q('aside.next-step-v58 .state-action-v121 button:not([hidden])');
  const seen = id => (typeof offers !== 'undefined' ? offers : []).filter(o => o.request_id === id).length;
  const count = id => {
    const row = typeof wishActivityV32 !== 'undefined' ? wishActivityV32.get(id) : null;
    return Math.max(0, Number(row && row.offer_count) || 0);
  };

  /* Полоса внизу: главное действие повторяет кнопку блока состояния (её подпись меняется вместе с этапом), значки
     «В избранное» и «Поделиться» переезжают из строки цены и возвращаются туда на широком экране. */
  function syncBar() {
    const side = q('.wish-side-v157'),
      price = q('.request-price-v49');
    if (!side || !price) return;
    let bar = q('.wbar-v164');
    const source = phone.matches ? mainAction() : null,
      icons = q('.wbar-v164 .quick-card-actions-v45') || price.querySelector('.quick-card-actions-v45');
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
    /* «Состояние: не имеет значения» — не требование: строка не показывается. */
    for (const value of box.querySelectorAll('.request-details-v51 .spec-list-v51 dd')) if (EMPTY.test(value.textContent.trim())) value.parentElement.remove();
    const specs = q('.request-details-v51 .extra-specs-v5101');
    if (specs && !specs.querySelector('dd')) specs.remove();
    syncBar();
    syncOffers();
    /* Блок состояния, строка о предложениях и список перерисовываются своими модулями после загрузки данных. */
    if (watch) watch.disconnect();
    watch = new MutationObserver(() => {
      if (!box.classList.contains('wish-reader-v158') || !q('.wish-side-v157')) return watch.disconnect();
      syncBar();
      syncOffers();
    });
    for (const node of [q('aside.next-step-v58'), q('.wish-activity-v32'), q('#requestOffers')]) if (node) watch.observe(node, { childList: true, subtree: true, characterData: true });
  }
  phone.addEventListener('change', () => {
    if (box.classList.contains('wish-reader-v158')) syncBar();
  });
  window.gimmiWishReader = { paint };
})();
