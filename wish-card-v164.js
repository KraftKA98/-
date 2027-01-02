/* ГИММИ 164.3.87 (аудит, п. 041): карточка желания — один модуль.
   Здесь разметка карточки и единственный проход, который меняет её после показа. Другие модули карточку не трогают,
   а отдают данные:  gimmiCard.from('status', r => …)  — и просят пройтись ещё раз:  gimmiCard.paint().
   Виды карточки:
     feed  — плитка в лентах главной и каталога;   tile — та же плитка в окнах (поиск, скрытые);
     full  — избранное в «Моих делах»;             early — первая страница ленты до загрузки основного кода;
     row   — строка каталога: шаблон вида лежит в файле каталога (gimmiCard.view), на главной его не скачивают.
   Источники данных: status (этап и чей шаг), art (рисунок категории), unit (за что бюджет), offers (число предложений — метка словами),
   activity (строка о предложениях), updates («Было → Стало»), hold (проверка модератором), corp (корпоративный заказ), group (группа «Вместе»). */
(W => {
  'use strict';
  const { esc, money } = W.gimmiCore;
  const sources = new Map(), views = new Map(), shown = new Map();
  /* Сбой одного источника не должен оставить человека без ленты: часть карточки пропускаем, ошибку записываем. */
  const ask = (name, ...args) => {
    const fn = sources.get(name);
    if (!fn) return null;
    try { return fn(...args) ?? null; } catch (e) { W.gimmiCore.report('card_' + name, 'wish-card-v164', e); return null; }
  };
  const call = (name, ...args) => (typeof W[name] === 'function' ? W[name](...args) : '');
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const lone = html => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstElementChild; };
  const hash = text => { let x = 5381; for (let i = 0; i < text.length; i++) x = (x * 33 + text.charCodeAt(i)) | 0; return String(x >>> 0); };

  /* ---------- Части карточки ---------- */
  const dealOf = r => W.gimmiCore.dealOf(r.id);
  function baseStatus(r) {
    const deal = dealOf(r);
    if (r.is_hidden) return 'Скрыта модератором';
    if (deal) return deal.status === 'completed' ? 'Сделка завершена' : deal.status === 'cancelled' ? 'Сделка отменена' : 'Продавец выбран';
    return call('requestLifetimeExpired', r) ? 'Срок актуальности истёк' : r.status === 'closed' ? 'Закрыта' : '';
  }
  /* Метка состояния: значок этапа, подпись и тон. Ею же пользуются карточки предложений и сделок (clarity-v121). */
  const stage = s => W.gimmiCore.stageOf(s.key);
  const inside = (s, shorten) => (stage(s) ? W.gimmiCore.statusMark(stage(s), s.who === 'you') : '') + (shorten && compact(s) ? `<span class="full-v54">${esc(s.label)}</span>` : esc(s.label));
  const compact = s => { const count = s?.action?.label?.match(/ · (\d+)$/)?.[1]; return s?.key === 'wish_choose' ? (count ? 'Есть ' + count : 'Выбор') : /^(wish_wait_offers|wish_open)$/.test(s?.key || '') ? 'Ждёт цен' : ''; };
  function setChip(chip, s) {
    if (chip.closest('.wish-top')) chip.dataset.shortV54 = compact(s);
    if (chip.dataset.stateV121 === s.key && chip.textContent === s.label && chip.dataset.tone === s.tone) return;
    chip.innerHTML = inside(s, !!chip.closest('.wish-top'));
    chip.dataset.stateV121 = s.key; chip.dataset.tone = s.tone;
    chip.classList.add('state-chip-v121'); chip.setAttribute('aria-label', s.aria);
  }
  const statusChip = (s, text, cls = '') => (s
    ? `<span class="chip ${cls} state-chip-v121" data-state-v121="${esc(s.key)}" data-tone="${esc(s.tone)}" data-short-v54="${esc(compact(s))}" aria-label="${esc(s.aria)}">${inside(s, true)}</span>`
    : `<span class="chip ${cls}">${esc(text)}</span>`);

  const shade = id => { let h = 0; for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % 6; };
  /* Обложка без фото: рисунок по категории. Так же оформлены группы «Вместе». */
  function emptyCover(id, category, title) {
    const art = ask('art', category || 'Другое', title);
    return `<div class="empty-cover-v56"${art ? ` data-cover-v77="${shade(id)}"` : ''} role="img" aria-label="Объявление без фотографии">${art || 'Без фото'}</div>`;
  }
  function cover(r) {
    const paths = call('requestPhotoPaths', r) || [];
    if (!paths.length) return emptyCover(r.id, r.category, r.title);
    return `<div class="request-cover"><img data-request-photo="${esc(paths[0])}" loading="lazy" alt="Фото к желанию" hidden><span class="chip">📷 ${paths.length}</span>` +
      '<button type="button" class="photo-retry-v51 btn ghost" aria-label="Повторить загрузку фото" data-on-click="retryRequestPhotoV51(this)" hidden>Повторить фото</button></div>';
  }
  /* Новый аудит, п. 402: число предложений — одна метка словами слева сверху; предложений нет — «Будь первым»
     (на своём или закрытом желании без предложений метки нет). Аудит 117, п. 5: торги важнее числа — «Торги завершены»
     или «Идут торги»; пока о торгах не ответили — «Пока без предложений», первым никого не зовём. */
  const tradeMark = r => ({ ended: 'Торги завершены', active: 'Идут торги' })[r.status === 'open' && !dealOf(r) && !r.is_hidden && !call('requestLifetimeExpired', r) ? W.gimmiTradePhase?.(r) : ''];
  const offersMark = (n, first, trade, wait) => (trade ? `<span class="wmark-v164">${trade}</span>` : n || first
    ? `<span class="wmark-v164${n ? '' : ' is-first'}">${n ? (n > 99 ? '99+ предложений' : W.gimmiCore.plural(n, 'предложение', 'предложения', 'предложений')) : wait ? 'Пока без предложений' : 'Будь первым'}</span>` : '');

  /* Всё, что может измениться после показа. Шаблон вставляет эти части сразу; проход сверяет их отпечаток (key). */
  function parts(r, view) {
    const mine = r.buyer_id === me(), s = ask('status', r), hold = ask('hold', r.id), unit = ask('unit', r);
    const n = view === 'feed' ? ask('offers', r.id) : null, news = view === 'full' ? ask('updates', r.id) : null;
    const p = {
      mine, s, hold, open: r.status !== 'closed' && !dealOf(r),
      holdChip: hold ? `<span class="chip safety-chip-v151" data-tone="${esc(hold.tone)}" aria-label="Статус проверки: ${esc(hold.label)}">${esc(hold.label)}</span>` : '',
      unit: unit ? `<span class="unit-near-v122" data-unit-near-v122="wish" data-unit-v122="${esc(unit.kind)}">${esc(unit.label)}</span>` : '',
      activity: view === 'row' && !mine ? '' : `<div class="wish-activity-v32" data-wish-activity="${esc(r.id)}" aria-live="polite">${ask('activity', r.id) ?? 'Загружаем сведения о предложениях…'}</div>`,
      updates: news ? `<div class="upd-v124 upd-activity-v124" data-upd-wish-v124="${esc(r.id)}">${news}</div>` : '',
      corp: ask('corp', r) || '', group: ask('group', r) || '', keep: ask('standing', r.id) || ''
    };
    const trade = W.gimmiTradePhase?.(r); // место метки занято сразу: ответ о торгах меняет слова, а не высоту карточки
    p.offers = n == null ? '' : offersMark(n, !mine && p.open && ['none', 'wait'].includes(trade), tradeMark(r), trade === 'wait');
    p.key = hash([s ? s.key + s.label + s.tone + compact(s) : '', p.holdChip, p.unit, p.activity, p.updates, p.offers, p.corp, p.group, p.keep, sources.has('art'), trade === 'wait'].join('|'));
    return p;
  }
  /* Этап и «чей шаг» — на самой карточке, для уголков рамки (ГИММИ 160): так стили не пересчитываются через :has(). */
  const attrs = (r, p, view, state = true) => `data-wish-id="${esc(r.id)}" data-category="${esc(r.category || '')}" data-card="${p.key}"` +
    (state && p.s ? ` data-stage-v160="${stage(p.s)}" data-who-v160="${esc(p.s.who || '')}"` : '') +
    (p.hold ? ` data-safety-v151="${esc(p.hold.status)}"` : '') + (view === 'feed' || view === 'row' ? ' tabindex="0"' : '');

  /* ---------- Плитка и полная карточка ---------- */
  const day = r => (r.created_at ? new Date(r.created_at).toLocaleDateString('ru-RU') : '');
  const face = (r, icon, mine, presence) => `<div class="wish-avatar" aria-hidden="true"${icon.startsWith('<svg class="cat-') ? ' data-icon-v77="1"' : ''}>${icon}</div><div><div class="wish-author">${mine ? 'Моё желание' : 'Покупатель ищет'}</div><div class="wish-date">${esc(day(r))} ${presence}</div></div>`;
  /* Значок и рисунок категории ставим сразу: иначе их добавлял бы на готовую карточку проход оформления (design-v56, polish-v77). */
  const icon = text => { const name = call('actionNameV56', text); return name && `<span class="action-icon" aria-hidden="true" data-line-v56="${name}">${lineIconV56(name)}</span>`; };
  const place = r => `<div class="wish-meta"><span><i class="ic-pin-v65" aria-hidden="true"></i>${esc(r.city || 'Город не указан')}</span><span>${esc(r.category || 'Другое')}</span></div>`;
  /* Аудит 116, п. 683: подпись бюджета одна на все виды карточки — «до 4 000 ₽»: это готовность покупателя, а не цена товара. */
  const budget = (r, tag = 'strong') => (Number(r.budget) > 0 ? `<${tag}><span>до</span> ${esc(money(r.budget))}</${tag}>` : `<${tag} class="calm-v164">Бюджет не указан</${tag}>`);
  const price = (many, r, unit) => `<div class="wish-budget"><small>${many ? 'Общий бюджет' : 'Бюджет покупателя'}</small>${budget(r)}${unit}</div>`;
  const go = p => (p.s?.key === 'wish_choose' ? p.s.action.label : p.mine ? 'Открыть желание' : 'Подробнее →');
  function tile(r, view) {
    const p = parts(r, view), id = esc(r.id), many = typeof quantityForV55 === 'function' && quantityForV55(r) > 1;
    const label = go(p);
    return `<article class="card wish-card g-wish g-wish--${view === 'full' ? 'full' : 'tile'}" ${attrs(r, p, view)}>` +
      `<div class="wish-top">${face(r, call('requestBrandBadge', r) || call('gimmiWishArtV159', r.category, r.title) || call('categoryIcon', r.category), p.mine, call('presenceMarkupV41', r.buyer_id, true))}${statusChip(p.s, baseStatus(r) || 'Ищет предложения', p.open ? 'green' : '')}${p.holdChip}</div>` +
      `<h3>${esc(r.title)}</h3>${p.corp}${p.keep}${call('quantityMarkupV55', r)}${call('timingMarkupV41', r)}${call('requestLifetimeBadge', r)}${call('auctionFeedBadgeMarkup', r, p.s?.key === 'wish_auction_over')}${cover(r)}${place(r)}${p.group}${p.activity}${p.updates}` +
      `<div class="wish-footer"><div class="wish-price-row-v49">${price(many, r, p.unit)}${call('wishMenuV34', r)}</div>` +
      `<button class="btn block primary-v56" data-on-click="showRequest('${id}')">${icon(label)}${esc(label)}</button></div>${call('sellerButtonsV149', r)}${p.offers}</article>`;
  }
  /* Первая страница ленты рисуется до загрузки основного кода (feed-early-v157): только то, что пришло стартовым запросом. */
  function early(r, uid) {
    const mine = !!uid && r.buyer_id === uid, id = esc(r.id);
    return `<article class="card wish-card g-wish g-wish--tile" data-early-wish-v157="${id}" data-category="${esc(r.category || '')}">` +
      `<div class="wish-top">${face(r, esc(call('categoryIcon', r.category) || '✨'), mine, '')}${statusChip(null, 'Ищет предложения', 'green')}</div><h3>${esc(r.title)}</h3>${place(r)}` +
      `<div class="wish-footer"><div class="wish-price-row-v49">${price(Number(r.quantity) > 1, r, '')}</div>` +
      `<button class="btn block" type="button" data-early-open-v157="${id}">${mine ? 'Открыть желание' : 'Подробнее →'}</button></div></article>`;
  }
  function html(r, view = 'tile') {
    shown.set(r.id, r);
    const own = views.get(view);
    if (!own) return tile(r, view);
    const p = parts(r, view);
    return own.html(r, p, attrs(r, p, view, own.state ? own.state(r, p) : true));
  }

  /* ---------- Один проход: карточки, показанные раньше, чем пришли данные ---------- */
  const viewOf = card => (card.classList.contains('g-wish--row') ? 'row' : card.classList.contains('g-wish--full') ? 'full' : card.hasAttribute('tabindex') ? 'feed' : 'tile');
  /* Часть на своём месте: та же — не трогаем, лишнюю убираем, недостающую ставим. */
  function put(box, selector, text, add) {
    const old = box.querySelector(selector), node = text ? lone(text) : null;
    if (!node) old?.remove(); else if (!old) add(node); else if (!old.isEqualNode(node)) old.replaceWith(node);
  }
  /* Живая область и раскрытый «Было → Стало»: узел остаётся, меняется содержимое; фокус не теряется. */
  function refill(old, text) {
    const node = lone(text);
    if (old.isEqualNode(node)) return;
    const held = old.contains(document.activeElement) && document.activeElement.dataset.updToggleV124;
    old.replaceChildren(...node.childNodes);
    if (held) old.querySelector('[data-upd-toggle-v124]')?.focus({ preventScroll: true });
  }
  function fill(card, r, view) {
    const p = parts(r, view);
    if (card.dataset.card === p.key) return;
    card.dataset.card = p.key;
    const top = card.querySelector('.wish-top'), chip = top?.querySelector('.chip:not(.safety-chip-v151)');
    if (p.s && chip) {
      setChip(chip, p.s);
      card.dataset.stageV160 = String(stage(p.s)); card.dataset.whoV160 = p.s.who || '';
      const button = p.mine && card.querySelector('.wish-footer > button.btn.block'); // все отклонены — число с кнопки уходит (п. 653)
      if (button && button.textContent !== go(p)) button.innerHTML = icon(go(p)) + esc(go(p));
    }
    if (top) put(top, '.safety-chip-v151', p.holdChip, node => top.append(node));
    if (p.hold) card.dataset.safetyV151 = p.hold.status; else delete card.dataset.safetyV151;
    const budget = card.querySelector('.wish-budget'), line = card.querySelector('[data-wish-activity]'), news = card.querySelector('[data-upd-wish-v124]');
    if (budget) put(budget, '[data-unit-near-v122]', p.unit, node => budget.append(node));
    if (line && p.activity) refill(line, p.activity);
    if (news && p.updates) refill(news, p.updates); else put(card, '[data-upd-wish-v124]', p.updates, node => line?.after(node));
    const blank = card.querySelector('.empty-cover-v56:not([data-cover-v77])');
    if (blank) blank.replaceWith(lone(emptyCover(r.id, r.category, r.title)));
    put(card, '[data-corp-card-v145]', p.corp, node => card.querySelector('h3')?.after(node));
    put(card, '[data-standing]', p.keep, node => (card.querySelector('[data-corp-card-v145]') || card.querySelector('h3'))?.after(node)); // п. 520
    put(card, '[data-sv151-plaque]', p.group, node => card.querySelector('.wish-meta')?.after(node));
    if (view !== 'row') put(card, '.respond149', call('sellerButtonsV149', r), node => card.querySelector('.wish-footer')?.after(node)); // «Предложить» — когда о торгах уже ответили
    put(card, '.wmark-v164', p.offers, node => card.append(node));
    /* п. 523: узел приведён к новым данным на месте — запоминаем разметку, которую дала бы лента сейчас, чтобы следующая
       перерисовка ленты (into) узнала его и не создавала заново. Метку торгов рисует сама лента, такую карточку не запоминаем.
       PERF-006: изменилось само желание (цена, название) — тоже не запоминаем: на узле прежнее, лента нарисует его заново. */
    if (card.cardSrc && card.cardRow === rowKey(r) && !card.querySelector('.feed-auction-badge') && !call('auctionFeedBadgeMarkup', r)) card.cardSrc = html(r, view);
  }
  /* Всё на карточке, чего fill не обновляет: само желание, избранное, меню, срок, время, срочность и состояние. */
  const rowKey = r => JSON.stringify(r) + me() + baseStatus(r) + (typeof favorites !== 'undefined' && favorites.has(r.id)) + ['urgentV149', 'wishMenuV34', 'timingMarkupV41', 'requestLifetimeBadge', 'quantityMarkupV55', 'requestBrandBadge'].map(n => call(n, r)).join('|');
  let queued = false, all = false;
  const deep = new Set(), fresh = new Set(), CARD = '.wish-card[data-wish-id]';
  function pass() {
    queued = false;
    const seen = '.page.active .wish-card[data-wish-id],.overlay.show .wish-card[data-wish-id]', again = new Set(deep),
      cards = all ? document.querySelectorAll(seen) : [...fresh].filter(card => card.isConnected && card.matches(seen));
    if (all) W.gimmiOfferRows?.again(); // строки «Моих дел»
    deep.clear(); fresh.clear(); all = false;
    if (!cards.length) return;
    const rows = new Map((typeof requests !== 'undefined' ? requests : []).map(r => [r.id, r]));
    for (const card of cards) {
      const r = rows.get(card.dataset.wishId) || shown.get(card.dataset.wishId), view = viewOf(card);
      if (!r) continue;
      try { fill(card, r, view); if (again.has(view)) views.get(view)?.fill?.(card, r); } catch (e) { W.gimmiCore.report('card_fill', 'wish-card-v164', e); }
    }
  }
  /* view — если изменились данные самого вида (например, «чем занято» в строке каталога). */
  function paint(view) {
    if (typeof view === 'string') deep.add(view);
    all = true;
    if (!queued) { queued = true; requestAnimationFrame(pass); }
  }
  /* Новый аудит, п. 523: лента после обновления данных. list — разметка карточек по одной, head и tail — то, что до и после них.
     Карточка с прежней разметкой остаётся тем же узлом (фото и метки не мигают, узел не трогаем вовсе), новая или изменившаяся
     рисуется заново. Карточка, которая была первой на экране, остаётся на своём месте — лента не «прыгает» под пальцем. */
  function into(host, list, tail = '', head = '') {
    const old = new Map(), near = [], top = () => host.getBoundingClientRect().top;
    for (const el of host.children) if (el.cardSrc) old.set(el.cardSrc, el);
    if (old.size && top() < 0)
      for (const el of host.children) { const y = el.getBoundingClientRect().top; if (el.cardSrc && y + el.offsetHeight > 0) { near.push([el, y]); if (near.length > 7) break; } }
    /* PERF-006: на карточке изменились только метки (предложения, статус) — узел остаётся, метки ставит fill. Изменилось остальное
       (rowKey) или вид (плитка, строка) — карточка рисуется заново. Кнопка «Показать ещё» без изменений тоже остаётся. */
    const byId = new Map([...old.values()].map(el => [el.dataset.wishId, el])), extras = [...host.children].filter(el => el.extraSrc);
    const card = src => {
      const id = src.match(/ data-wish-id="([^"]+)"/)?.[1], r = shown.get(id), key = r ? rowKey(r) : '', was = byId.get(id);
      let el = old.get(src);
      if (!el && key && was?.cardRow === key && /^(feed|row)$/.test(viewOf(was)) && was.classList.contains(src.match(/g-wish--\w+/)[0]) && !was.querySelector('.feed-auction-badge') && !src.includes('feed-auction-badge')) { el = was; fill(el, r, viewOf(el)); views.get(viewOf(el))?.fill?.(el, r); }
      if (el) { old.delete(el.cardSrc); byId.delete(el.dataset.wishId); } else el = lone(src);
      el.cardSrc = src; el.cardRow = key;
      return el;
    };
    const extra = text => {
      const same = extras.filter(el => el.extraSrc === text && !el.disabled && !el.ariaBusy);
      if (same.length) return same;
      const t = document.createElement('template'); t.innerHTML = text;
      for (const el of t.content.children) el.extraSrc = text;
      return [...t.content.childNodes];
    };
    const want = [...extra(head), ...list.map(card), ...extra(tail)], stay = new Set(want);
    for (const node of [...host.childNodes]) if (!stay.has(node)) node.remove(); // лишнее — сразу: иначе оставшиеся карточки переставлялись бы все
    let at = host.firstChild;
    for (const node of want) if (node === at) at = at.nextSibling; else host.insertBefore(node, at);
    for (const [el, y] of near) {
      const now = el.isConnected ? el : el.dataset.wishId && host.querySelector(`[data-wish-id="${el.dataset.wishId}"]`);
      if (now) { const shift = now.getBoundingClientRect().top - y; if (shift) W.scrollBy({ top: shift, behavior: 'instant' }); break; }
    }
  }
  /* PERF-001: на страницу добавили карточки — заполняем только их; пришли данные (paint) — все видимые. */
  W.gimmiCore.dom.on((records, seek) => {
    if (!records.length) return paint();
    for (const card of seek(CARD)) fresh.add(card);
    if (!queued) { queued = true; requestAnimationFrame(pass); }
  }, { match: CARD });
  W.gimmiCore.hooks.on('navigate:after', () => paint(), { order: 200, module: 'wish-card-v164' });

  W.gimmiCard = Object.freeze({
    ask, // строки «Моих дел» (offer-rows-v164.js) спрашивают те же источники
    from(name, fn) { sources.set(name, fn); paint(); },
    view(name, def) { views.set(name, def); },
    html, early, paint, into, setChip, statusChip, baseStatus, emptyCover, cover, budget, icon, hash
  });
  /* Прежнее имя: карточка в окнах и в «Моих делах». */
  W.requestCard = r => html(r, typeof mode !== 'undefined' && mode === 'activity' ? 'full' : 'tile');
})(window);
