/* ГИММИ 164.3.118: своё желание (аудит 164.3.117, пп. 750, 778, 779). Код кабинета: гость его не скачивает.
   • п. 750 — «Сдать старый в зачёт» и «Торги», пока ими не пользовались, лежат в «Ещё действия»; включённые возвращаются на место;
   • п. 778 — в рамке состояния, пока ждёшь: сколько продавцов открыли желание и сколько готовят ответ. Число открытий — то же,
     что в «Активность желания» (gimmi_wish_insight_v151). Сутки тишины — один совет одной кнопкой;
   • п. 779 — телефон: полоса внизу «Предложения · 2», «Сравнить», «Спросить всех» (если условия не указаны ни у кого). */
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
  function bar(r) {
    let node = q('.wown-v164');
    const own = open(r) ? list(r) : [];
    if (!phone.matches || !own.length) return void node?.remove();
    if (!node) {
      node = document.createElement('div');
      node.className = 'wown-v164';
      node.setAttribute('role', 'group');
      node.setAttribute('aria-label', 'Выбор продавца');
      (q('.wish-main-v157') || box).append(node);
    }
    const fresh = window.gimmiFreshOffers?.(r.id) || 0,
      ask = own.length > 1 ? window.gimmiCompareUnknown(r, own) : '',
      html = String(H`<button type="button" class="btn" data-state-action-v121="offers:${r.id}">Предложения ${own.length}${fresh ? H`<small>Новых · ${fresh}</small>` : ''}</button>
        ${own.length > 1 ? H`<button type="button" class="btn ghost" data-action="own-compare" data-id="${r.id}">Сравнить</button>` : ''}
        ${ask ? H`<button type="button" class="btn ghost" data-action="cmp-ask-all" data-request="${r.id}" data-ask="${ask}" data-all>Спросить всех</button>` : ''}`);
    if (node.dataset.sig !== html) {
      node.innerHTML = html;
      node.dataset.sig = html;
    }
  }
  C.actions.on('own-compare', () => {
    q('[data-action=room-view][data-view=cmp]')?.click();
    q('.wown-v164 [data-state-action-v121]')?.click();
  });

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
.wown-v164{display:none}
@media (max-width:1023.98px){
#modal p:has(>.wedit-v164){position:relative;min-height:44px;margin-block:0;padding:10px 156px 10px 0}
p>.wedit-v164{position:absolute;right:0;top:0;margin:0;padding:0 14px;font-size:var(--fs-14)}
.modal .wown-v164{order:99;position:sticky;bottom:calc(-24px - env(safe-area-inset-bottom));z-index:3;display:flex;gap:6px;margin:12px -18px 0;padding:10px 18px calc(10px + env(safe-area-inset-bottom));background:var(--milk-2,var(--g-milk));border-top:1px solid var(--g-line)}
.wown-v164>.btn{flex:1 1 0;min-height:48px;margin:0;padding:4px 6px;font-size:var(--fs-13);line-height:1.2;white-space:normal}
.wown-v164>.btn small{display:block}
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
