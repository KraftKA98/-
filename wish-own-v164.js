/* ГИММИ 164.3.118: своё желание (аудит 164.3.117, пп. 750, 778, 779). Код кабинета: гость его не скачивает.
   • п. 750 — «Сдать старый в зачёт» и «Торги», пока ими не пользовались, лежат в «Ещё действия»; включённые возвращаются на место;
   • п. 778 — в рамке состояния, пока ждёшь: сколько продавцов открыли желание и сколько готовят ответ. Число открытий — то же,
     что в «Активность желания» (gimmi_wish_insight_v151). Сутки тишины — один совет одной кнопкой;
   • п. 779, UX-006 — телефон: полоса внизу «Спросить всех» (если условия не указаны ни у кого); «К предложениям» — пока список не виден. */
(() => {
  'use strict';
  const C = gimmiCore,
    H = C.html,
    box = document.getElementById('modal'),
    phone = matchMedia('(max-width:1023.98px)');
  if (!box) return;
  const shown = () => {
    const key = (typeof viewCurrentV50 !== 'undefined' && viewCurrentV50?.key) || '',
      r = key.startsWith('request:') ? requests.find(x => x.id === key.slice(8)) : null;
    return r && user && r.buyer_id === user.id ? r : null;
  };
  const q = sel => box.querySelector(sel),
    open = r => r.status === 'open' && !r.is_hidden && !C.dealOf(r.id),
    list = r => offers.filter(o => o.request_id === r.id && !window.gimmiDeclined?.(o) && !tradeOfferMetaV55.removed(o.id));

  /* ---------- п. 750 ---------- */
  function tuck(r) {
    const trade = q('.tradein-v157'),
      auction = q('.auction-panel'),
      spare = [],
      back = [];
    if (trade) (trade.querySelector('h3,form') ? back : spare).push(trade);
    if (auction) (auction.querySelector('[data-on-click^="openAuctionSetup"]') ? spare : back).push(auction);
    let more = q('details.more-v72');
    if (spare.length && open(r)) {
      if (!more) {
        more = document.createElement('details');
        more.className = 'more-v72';
        more.innerHTML = '<summary>Ещё действия</summary><div class="more-body-v72"></div>';
        q('.wish-side-v157')?.append(more);
      }
      const body = more.querySelector('.more-body-v72');
      for (const el of spare) if (el.parentElement !== body) body.prepend(el);
    }
    /* Форму обмена открыли прямо в «Ещё действия» — не выдёргиваем её из-под руки. */
    for (const el of back) if (el.closest('.more-v72') && !el.contains(document.activeElement)) (q('.request-price-v49') || q('.wish-side-v157'))?.after(el);
  }

  /* Телефон, предложения есть: они важнее бюджета и стоят раньше него, поэтому «Редактировать» — в строке категории, под названием. */
  function edit(r) {
    const btn = q('.wedit-v164'),
      place = q('.wish-side-v157>p.muted.small:not(.views-v143)'),
      icons = q('.request-price-v49 .quick-card-actions-v45');
    if (!btn || !place || !icons) return;
    const up = phone.matches && open(r) && list(r).length > 0 && gimmiTradePhase(r) !== 'active'; // торги идут — правка закрыта, на видное место её не выносим
    if (up !== (btn.parentElement === place)) up ? place.prepend(btn) : icons.append(btn);
  }

  /* ---------- п. 778 ---------- */
  const TIPS = { budget: 'Поднять бюджет', details: 'Добавить подробности', absent: 'Разрешить аналоги', location: 'Указать другие города', terms: 'Смягчить условия', clarify: 'Уточнить описание', reach: 'Поделиться желанием' };
  const promised = new Map();
  /* Строка для рамки; нет данных — пусто, рамка остаётся с прежним текстом. */
  function line(r) {
    const d = window.gimmiInsight?.get(r.id);
    if (!d || !open(r)) return '';
    const n = Number(d.stages?.opened) || 0,
      own = list(r),
      busy = (promised.get(r.id) || 0) + own.filter(o => window.gimiStatesV121?.row(o.id)?.last_from === 'buyer').length,
      quiet = !own.length && !busy && Date.now() - Date.parse(r.created_at) > 864e5 && auctionState(r) === 'none',
      rec = (d.recommendations || []).find(x => TIPS[x.key]),
      key = rec?.key || ((r.image_paths || []).length ? 'reach' : 'photo'),
      live = !own.length && [n && `Открыли: ${C.plural(n, 'продавец', 'продавца', 'продавцов')}`, busy && `готовят ответ: ${busy}`].filter(Boolean).join(' · ');
    return String(H`${live ? H`<p class="small wlive-v164">${live}</p>` : ''}${quiet ? H`<button type="button" class="btn ghost" data-action="own-tip" data-id="${r.id}" data-tip="${key}">${TIPS[key] || 'Добавить фото-пример'}</button>` : ''}`);
  }
  const auctionState = r => (cachedAuction(r.id)?.status === 'none' ? 'none' : gimmiTradePhase(r));
  C.actions.on('own-tip', el => (el.dataset.tip === 'reach' ? shareWish(el.dataset.id) : openRequestEditor(el.dataset.id)));

  /* ---------- п. 779 ---------- */
  let seen = true, // список предложений на экране
    eye = null,
    target = null;
  function look(next) {
    if (next === target) return;
    eye?.disconnect();
    target = next;
    seen = true;
    if (!next) return;
    eye = new IntersectionObserver(all => {
      seen = all.at(-1).isIntersecting;
      const r = shown();
      if (r) bar(r);
    }, { rootMargin: '0px 0px -72px' }); // снизу — сама полоса
    eye.observe(next);
  }
  function bar(r) {
    let node = q('.wown-v164');
    const own = open(r) ? list(r) : [];
    if (!phone.matches || !own.length) return look(null), void node?.remove();
    look(q('.wish-offers-v132'));
    if (!node) {
      node = document.createElement('div');
      node.className = 'wown-v164';
      node.setAttribute('role', 'group');
      node.setAttribute('aria-label', 'Выбор продавца');
      (q('.wish-main-v157') || box).append(node);
    }
    const ask = own.length > 1 ? window.gimmiCompareUnknown(r, own) : '',
      html = String(H`${seen ? '' : H`<button type="button" class="btn ghost" data-state-action-v121="offers:${r.id}">К предложениям · ${own.length}</button>`}${ask ? H`<button type="button" class="btn ghost" data-action="cmp-ask-all" data-request="${r.id}" data-ask="${ask}" data-all>Спросить всех</button>` : ''}`);
    if (node.dataset.sig !== html) {
      node.innerHTML = html;
      node.dataset.sig = html;
      node.hidden = !html;
    }
  }

  function paint() {
    const r = shown();
    if (!r) return;
    q('.request-price-v49')?.classList.add('wown-price-v164');
    tuck(r);
    edit(r);
    bar(r);
  }
  window.gimmiOwnWish = {
    line,
    promised: (id, n) => {
      promised.set(id, n);
      document.dispatchEvent(new Event('gimmi:states'));
    }
  };
  for (const point of ['request:shown', 'auction:shown', 'refresh:done']) C.hooks.on(point, paint, { order: 200, module: 'wish-own-v164' });
  for (const name of ['gimmi:states', 'gimmi:own']) document.addEventListener(name, paint);
  phone.addEventListener('change', paint);

  /* DES-002: всё, что ниже описания, — один список строк: значок и название слева, короткое значение и стрелка справа.
     Шапка строки у разделов своя (summary, кнопка раздела или сама кнопка), вид — общий. */
  const S = '#modal.wish-owner-v158 .wish-side-v157>',
    ROWS = { 'details.passport154': 'doc', 'details.fold-v121': 'clock', '.insight-v151': 'eye', '.match-v117': 'people', '.purchase-settings-v50': 'calendar', 'details.more-v72': 'more' },
    row = `${S}:is(${Object.keys(ROWS)})`,
    head = `:is(${S}.purchase-settings-v50,${S}details>summary,${S}[data-fold-v164]>.fold-v164)`,
    icon = name => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='${uiIconPaths[name]}'/></svg>`)}")`;
  C.style(
    'wish-own-v164',
    /* Своё желание, строка бюджета: «100 000 ₽ за штуку», справа колокольчик (outcomes-v33.js) и «Поделиться»; ниже — «Редактировать» и, если правка закрыта, причина рядом. */
    `#modal .wown-price-v164{flex-wrap:wrap;gap:8px}
#modal .wown-price-v164>.price{flex:0 1 auto}
#modal .wown-price-v164>.price:not(:has(+.unit-near-v122:not([data-unit-v122=unknown]))){margin-right:auto}
#modal .wown-price-v164>.unit-near-v122{flex:1 1 56px;align-self:flex-end;margin:0 0 5px}
#modal .wown-price-v164>.unit-near-v122[data-unit-v122=unknown]{order:1;flex-basis:100%;margin:0}
#modal .wown-price-v164>.quick-card-actions-v45{display:contents}
#modal .wown-price-v164 .wedit-v164{order:1;padding-inline:14px}
#modal .wown-price-v164 .disabled-note-v54{order:2;flex:1 1 130px;margin:0}
${row}{order:6;margin:0;padding:0;border:0;border-bottom:1px solid var(--g-line);border-radius:0;background:none;box-shadow:none;overflow:visible}
${S}:nth-child(1 of ${Object.keys(ROWS)}){border-top:1px solid var(--g-line)}
${head}{display:flex;flex-flow:row;align-items:center;gap:12px;width:100%;min-height:56px;margin:0;padding:8px 4px;background:none;color:var(--g-ink);font:inherit;font-size:var(--fs-16);font-weight:600;line-height:1.3;text-align:left;overflow-wrap:break-word;justify-content:flex-start;list-style:none;cursor:pointer}
${S}details>summary{border:0}
:is(${S}details>summary>span,${S}*>.fold-v164>b){flex:1 1 auto}
${head}::-webkit-details-marker{display:none}
${head}::before{content:"";flex:none;width:20px;height:20px;background:var(--g-green);mask:var(--row-ic) center/contain no-repeat}
${Object.entries(ROWS).map(([sel, name]) => `${S}${sel}{--row-ic:${icon(name)}}`).join('\n')}
${head}::after{content:"";flex:none;width:8px;height:8px;margin:0 4px 0 auto;border:solid var(--g-muted);border-width:0 2px 2px 0;transform:rotate(-45deg)}
:is(${S}details[open]>summary,${S}[data-fold-v164]>.fold-v164[aria-expanded=true])::after{margin:-4px 4px 0 auto;transform:rotate(45deg)}

:is(${S}details>summary>small,${S}.purchase-settings-v50 small,${S}*>.fold-v164>span){flex:0 1 auto;margin:0 0 0 auto;font-size:var(--fs-14);font-weight:400;color:var(--g-muted);text-align:right;white-space:normal}
${S}*>.fold-v164>b,${S}.purchase-settings-v50 strong{font-size:inherit;font-weight:inherit;margin:0}
${S}.purchase-settings-v50>span:nth-child(2){display:flex;align-items:center;gap:12px}
${S}.purchase-settings-v50>:is(.purchase-settings-icon-v50,span:last-child){display:none}
${S}details[open]:is(${Object.keys(ROWS)}),${S}[data-open-v164]{padding-bottom:16px}
${S}:is(.share-bottom-v141,.wown-v164){order:7}
${S}.request-details-v51 .additional-copy-v5101{padding-inline:0}
${S}:is(.request-trade-tools-v55,.request-actions-v49,#sponsoredRequestOffer):empty{display:none}
@media (min-width:1180px){${row}:not(:nth-child(1 of ${Object.keys(ROWS)})){margin-top:-12px}}
.wown-v164{display:none}
@media (max-width:1023.98px){
#modal p:has(>.wedit-v164){position:relative;min-height:44px;margin-block:0;padding:10px 156px 10px 0}
p>.wedit-v164{position:absolute;right:0;top:0;margin:0;padding:0 14px;font-size:var(--fs-14)}
.modal .wown-v164{order:99;position:sticky;bottom:calc(-24px - env(safe-area-inset-bottom));z-index:3;display:flex;gap:6px;margin:12px -18px 0;padding:10px 18px calc(10px + env(safe-area-inset-bottom));background:var(--milk-2,var(--g-milk));border-top:1px solid var(--g-line)}
.wown-v164[hidden]{display:none}
.wown-v164>.btn{flex:1 1 0;min-height:48px;margin:0;padding:4px 6px;font-size:var(--fs-14);line-height:1.2;white-space:normal}
.modal:has(.wown-v164){scroll-padding-bottom:110px}
.modal:has(:is(textarea,input:not([type=checkbox],[type=radio],[type=file])):focus) .wown-v164{display:none}
}`,
    'screens'
  );
  /* п. 777: быстрые ответы под ценой — файл по требованию, после единицы цены (price-unit-v122, 140) */
  C.hooks.on('offer:opened', ({ id }) => {
    if (user) C.lazy('offer-quick-v164.js', () => window.gimmiOfferQuick).then(run => run(id)).catch(e => C.report('offer-quick', 'wish-own-v164', e));
  }, { order: 150, module: 'wish-own-v164' });
})();
