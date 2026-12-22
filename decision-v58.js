// Search and decision helpers use the same listings, selection RPC and permission checks.
function queryCanonicalV58(value) {
  return String(value || '')
    .replace(/айфон(?:ы|а|ов)?/gi, 'iPhone ')
    .replace(/самсун[гк]/gi, 'Samsung')
    .replace(/сяоми|ксяоми/gi, 'Xiaomi')
    .replace(/эпп?л/gi, 'Apple')
    .replace(/\s+/g, ' ')
    .trim();
}
const searchBaseV58 = requestSearchMatches;
requestSearchMatches = (r, q) => matchesV149(r, q);
function oneTypoV58(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0,
    j = 0,
    errors = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++errors > 1) return false;
    if (a.length >= b.length) i++;
    if (b.length >= a.length) j++;
  }
  return errors + (i < a.length || j < b.length ? 1 : 0) <= 1;
}
function suggestionsV58(query) {
  const key = directoryNormalize(query);
  if (!key) return [];
  const values = [],
    seen = new Set(),
    add = (value, kind) => {
      if (typeof value === 'object') value = value?.label || value?.value;
      if (typeof value !== 'string') return;
      value = value.normalize('NFC').replace(/\s+/g, ' ').trim();
      if (!value || value === '[object Object]') return;
      const id = kind + ':' + directoryNormalize(value);
      if (!seen.has(id)) {
        seen.add(id);
        values.push({ value, kind });
      }
    };
  const canonical = queryCanonicalV58(query);
  if (directoryNormalize(canonical) !== key) add(canonical, 'query');
  for (const [, parent, children] of categoryTree)
    for (const value of [parent, ...children]) if (directoryNormalize(value).includes(key)) add(value, 'category');
  for (const brand of searchBrands(query, '', 4)) add(brand, 'brand');
  const models = [...new Set(requests.map(r => offerField(r.description, 'Модель')).filter(Boolean))];
  for (const model of models)
    if (directoryNormalize(model).includes(directoryNormalize(canonical))) add(model, 'model');
  if (!values.length && key.length >= 4)
    for (const term of ['iPhone', 'Samsung', 'Xiaomi', 'Canon', 'ноутбук', 'телефон', ...models])
      if (oneTypoV58(key, directoryNormalize(term))) add(term, 'query');
  return values.slice(0, 6);
}
function bindSearchV58(input, source) {
  if (!input || input.dataset.smartV58) return;
  input.dataset.smartV58 = 'true';
  const wrapper = document.createElement('div');
  wrapper.className = 'smart-search-v58';
  input.before(wrapper);
  wrapper.append(input);
  const list = document.createElement('div');
  list.className = 'search-suggestions-v58';
  list.id = input.id + 'SuggestionsV58';
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  wrapper.append(list);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'false');
  input.autocomplete = 'off';
  let rows = [],
    selected = -1;
  const close = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    selected = -1;
  };
  const apply = row => {
    if (row.kind === 'category') {
      if (source === 'home') homeCategorySelectedV232 = row.value;
      else catalogFilterV2321.category = row.value;
      input.value = '';
    } else input.value = row.value;
    close();
    source === 'home' ? renderHomeFeed() : renderCatalog();
    input.focus();
    close();
  };
  const draw = () => {
    rows = suggestionsV58(input.value);
    selected = -1;
    list.replaceChildren();
    for (const [rowIndex, row] of rows.entries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = list.id + '-' + rowIndex;
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', 'false');
      const strong = document.createElement('span');
      strong.textContent = row.value;
      const small = document.createElement('small');
      small.textContent = { category: 'Категория', brand: 'Бренд', model: 'Модель', query: 'Вариант поиска' }[row.kind];
      button.append(strong, small);
      button.onmousedown = e => e.preventDefault();
      button.onclick = () => apply(row);
      list.append(button);
    }
    list.hidden = !rows.length;
    input.setAttribute('aria-expanded', String(!!rows.length));
  };
  input.addEventListener('input', draw);
  input.addEventListener('focus', draw);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') return close();
    if (list.hidden) return;
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      selected =
        selected < 0
          ? e.key === 'ArrowDown'
            ? 0
            : rows.length - 1
          : (selected + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
      for (const [b, index] of [...list.children].map((b, index) => [b, index]))
        b.setAttribute('aria-selected', String(index === selected));
      input.setAttribute('aria-activedescendant', list.children[selected].id);
    } else if (e.key === 'Enter' && selected >= 0) {
      e.preventDefault();
      apply(rows[selected]);
    }
  });
}
function nextWishV58(r) {
  const d = deals.find(d => d.request_id === r.id);
  if (d)
    return d.status === 'completed'
      ? 'Сделка завершена. Можно оставить отзыв.'
      : d.status === 'cancelled'
        ? 'Сделка отменена. Подробности сохранены.'
        : 'Продавец выбран. Согласуй дату и условия в этапах сделки.';
  if (r.status !== 'open') return 'Желание закрыто. Его история сохранена.';
  if (requestLifetimeExpired(r)) return 'Срок актуальности истёк. Подтверди желание, если покупка ещё нужна.';
  const list = offers.filter(o => o.request_id === r.id);
  return r.buyer_id === user?.id
    ? list.length
      ? 'Сравни предложения и уточни доставку перед выбором продавца.'
      : 'Ждём предложений продавцов. Новые отклики появятся в уведомлениях.'
    : myOfferForRequest(r.id)
      ? 'Предложение отправлено. Уточнения покупателя появятся в переписке.'
      : 'Проверь характеристики и предложи свой вариант.';
}
function nextMarkupV58(r) {
  return `<aside class="next-step-v58"><b>Следующий шаг</b><p>${esc(nextWishV58(r))}</p></aside>`;
}
function comparisonPickV58(o) {
  const r = requests.find(r => r.id === o.request_id);
  if (!r || r.buyer_id !== user?.id || offers.filter(x => x.request_id === r.id).length < 2) return '';
  return `<label class="comparison-choice-v58"><input type="checkbox" value="${esc(o.id)}" ${comparisonOfferIds.has(o.id) ? 'checked' : ''} onchange="toggleComparisonForV58(this,'${r.id}')"> В сравнение</label>`;
}
function comparisonPriceV58(o) {
  const r = requests.find(r => r.id === o.request_id);
  if (!r || r.buyer_id !== user?.id || offers.filter(x => x.request_id === r.id).length < 2) return '';
  return `<button class="mini-link" type="button" data-compare-count-v58 data-compare-request-v58="${r.id}" onclick="comparisonRequestId='${r.id}';openOfferComparison()" ${comparisonRequestId !== r.id || comparisonOfferIds.size < 2 ? 'disabled' : ''}>Сравнить (${comparisonRequestId === r.id ? comparisonOfferIds.size : 0}/3)</button>`;
}
const compactOfferBaseV58 = compactOfferCardV34;
compactOfferCardV34 = function (o, r, d, mine) {
  let html = compactOfferBaseV58(o, r, d, mine);
  return html
    .replace('<div class="offer-summary-total-v50">', '<div class="offer-summary-total-v50">' + comparisonPickV58(o))
    .replace('<dl>', comparisonPriceV58(o) + '<dl>');
};
const toggleComparisonBaseV58 = toggleOfferComparison;
toggleOfferComparison = function (input) {
  toggleComparisonBaseV58(input);
  for (const b of document.querySelectorAll('[data-compare-count-v58]')) {
    const count = b.dataset.compareRequestV58 === comparisonRequestId ? comparisonOfferIds.size : 0;
    b.textContent = 'Сравнить (' + count + '/3)';
    b.disabled = count < 2;
  }
  for (const box of document.querySelectorAll('.comparison-choice-v58 input'))
    box.checked = comparisonOfferIds.has(box.value);
};
function selectionSummaryV58(o, r) {
  const goods = offerGoodsCategory(r.category),
    cost = goods ? offerShippingCost(o) : 0,
    n = quantityForV55(r);
  return `<section class="selection-summary-v58"><h3>${esc(r.title)}</h3><dl><div><dt>Количество</dt><dd>${n} ${goods ? 'шт.' : 'заказ'}</dd></div><div><dt>Цена продавца</dt><dd>${money(o.price)}</dd></div>${goods ? `<div><dt>Доставка</dt><dd>${cost === null ? 'Нужно согласовать' : money(cost)}</dd></div>` : ''}<div><dt>Итого</dt><dd><b>${cost === null ? 'Пока неизвестно' : money(Number(o.price) + cost)}</b></dd></div></dl>${cost === null ? '<p class="notice small">Доставка не указана. Итоговая сумма может быть выше цены товара — уточни её в чате.</p>' : ''}${offerStatusMarkupV55(o)}<p class="small muted">Выбор закрывает желание для новых предложений. Оплата и получение не подтверждаются автоматически.</p></section>`;
}
let selectionSnapshotV58 = null;
function selectionExpectedV58(id) {
  if (selectionSnapshotV58?.id !== id || !accountCurrentV29(selectionSnapshotV58.stamp))
    throw Error('Открой сводку стоимости заново');
  return selectionSnapshotV58;
}
const selectBaseV58 = selectOffer,
  selectChatBaseV58 = selectOfferFromChat;
function openSelectionV58(id, chat = false) {
  if (!requireAuth()) return;
  const o = offers.find(o => o.id === id),
    r = requests.find(r => r.id === o?.request_id);
  if (!o || r?.buyer_id !== user.id) return toast('Выбор доступен покупателю');
  if (deals.some(d => d.request_id === r.id)) return toast('Продавец уже выбран');
  const reason = offerUnavailableV55(o);
  if (reason) return toast(reason);
  selectionSnapshotV58 = { id, price: o.price, description: o.description || '', stamp: accountStampV29() };
  enterViewV50('selection:' + id, () => openSelectionV58(id, chat));
  modal({
    title: 'Проверь общую стоимость',
    body:
      selectionSummaryV58(o, r) +
      `<button class="btn block" type="button" data-main-action-v51 onclick="confirmSelectionV58('${id}',${chat},this)">Выбрать этого продавца</button><button class="btn ghost block" type="button" onclick="openChat('${id}')">Уточнить в чате</button>`
  });
}
selectOffer = function (id) {
  return openSelectionV58(id, false);
};
selectOfferFromChat = function (id) {
  return openSelectionV58(id, true);
};
async function confirmSelectionV58(id, chat, button) {
  if (button.disabled) return;
  button.disabled = true;
  try {
    return await (chat ? selectChatBaseV58 : selectBaseV58)(id);
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}
const matchBaseV58 = matchCard;
matchCard = function (item) {
  const html = matchBaseV58(item);
  return html
    .replace(/<span class="match-score">[\s\S]*?<\/span>/, '<span class="chip">По твоим условиям</span>')
    .replace('<span class="chip">Рейтинг правил</span>', '<span class="small muted">Бюджет покупателя</span>')
    .replace('<div class="match-tags">', '<p class="small muted">Почему в подборке:</p><div class="match-tags">');
};
// Small cover images; original signed links are preserved for full-screen viewing.
// CL2-ADM-07: уменьшение картинок на сервере (/render) есть только на платном тарифе Supabase — на бесплатном каждый запрос
// давал ошибку 403 и лишний вызов. Пока в config.js нет imageTransform: true, обложка сразу берёт оригинал (он уже сжат до 1280 px при загрузке).
const thumbnailCacheV58 = new Map();
let thumbnailStampV58 = null;
async function coverUrlV58(bucket, path) {
  if (!window.HOCHU_CONFIG?.imageTransform) return null;
  const stamp = accountStampV29();
  if (thumbnailStampV58 !== stamp) {
    thumbnailCacheV58.clear();
    thumbnailStampV58 = stamp;
  }
  const key = bucket + ':' + path,
    prior = thumbnailCacheV58.get(key);
  if (prior && prior.at > Date.now() - 180000) return prior.failed ? null : prior.promise;
  const promise = db.storage
    .from(bucket)
    .createSignedUrl(path, 300, { transform: { width: 640, height: 400, resize: 'cover', quality: 65 } })
    .then(r => (r.error ? null : r.data?.signedUrl))
    .catch(() => null);
  thumbnailCacheV58.set(key, { at: Date.now(), promise });
  return promise;
}
function setRequestPhotoSourceV58(image, record) {
  image.dataset.originalSrcV58 = record.url;
  const cover = image.closest('.request-cover');
  if (!cover) {
    image.src = record.url;
    return;
  }
  const stamp = accountStampV29();
  const load = async () => {
    const thumbnail = await coverUrlV58('hochu-request-images', image.dataset.requestPhoto);
    if (!image.isConnected || !accountCurrentV29(stamp)) return;
    const originalError = image.onerror;
    image.onerror = () => {
      const cached = thumbnailCacheV58.get('hochu-request-images:' + image.dataset.requestPhoto);
      if (cached) cached.failed = true;
      image.onerror = originalError;
      image.src = record.url;
    };
    image.src = thumbnail || record.url;
    image.hidden = false;
  };
  if (typeof IntersectionObserver === 'undefined') return void load();
  if (image.dataset.coverObservedV58 === record.url) return;
  image.dataset.coverObservedV58 = record.url;
  const observer = new IntersectionObserver(
    entries => {
      if (entries.some(e => e.isIntersecting)) {
        observer.disconnect();
        void load();
      }
    },
    { rootMargin: '250px' }
  );
  observer.observe(cover);
}
function startDecisionV58() {
  bindSearchV58($('homeFeedSearch'), 'home');
  bindSearchV58($('search'), 'catalog');
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startDecisionV58, { once: true });
else startDecisionV58();

const drawOffersBaseV58 = drawDetailedRequestOffers;
drawDetailedRequestOffers = function (id, host) {
  const result = drawOffersBaseV58(id, host),
    r = requests.find(r => r.id === id),
    note = $('modal')?.querySelector('.next-step-v58 p');
  if (r && note) note.textContent = nextWishV58(r);
  return result;
};
async function setCrowdCoverV58(image, path, original) {
  image.dataset.originalSrcV58 = original;
  if (!image.closest('.crowd-cover-v44')) {
    image.src = original;
    return;
  }
  const stamp = accountStampV29(),
    thumbnail = await coverUrlV58(crowdBucketV43, path);
  if (!image.isConnected || !accountCurrentV29(stamp)) return;
  image.onerror = () => {
    const cached = thumbnailCacheV58.get(crowdBucketV43 + ':' + path);
    if (cached) cached.failed = true;
    image.onerror = null;
    image.src = original;
  };
  image.src = thumbnail || original;
}

function toggleComparisonForV58(input, id) {
  if (comparisonRequestId !== id) {
    comparisonOfferIds.clear();
    comparisonRequestId = id;
  }
  toggleOfferComparison(input);
}

function fallbackPreviewV58(image) {
  const cached = thumbnailCacheV58.get('hochu-offer-images:' + image.dataset.previewPathV58);
  if (cached) cached.failed = true;
  image.onerror = null;
  if (image.dataset.originalSrcV58) image.src = image.dataset.originalSrcV58;
}
