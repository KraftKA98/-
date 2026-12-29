// Presentation only: stored descriptions, matching rules and deal actions are unchanged.
function requestDetailsMarkupV51(r) {
  const text = String(r.description || '').trim();
  if (!text) return '<p class="small muted">Без описания</p>';
  const labels = [
      ...new Set([
        'Срок покупки',
        'Дата выбора срока',
        'Бренд / марка',
        'Модель',
        'Память и важные характеристики',
        ...requestFieldDefinitions(r.category).map(x => x[1]),
        /* п. 632: эти строки пишут и мастер, и голосовой ввод в любой категории (размер рамы, цвет дивана) — всегда строками, не сплошным текстом */
        'Размер',
        wishPhotoField[1],
        'Цвет',
        'Состояние',
        'Получение',
        'Желаемый срок'
      ])
    ].sort((a, b) => b.length - a.length),
    notes = ['Зарплата указана за месяц', 'Бюджет указан за месяц', 'Бюджет указан за сутки'];
  const lines = text.split(/\r?\n/),
    rows = [],
    budgetNotes = [];
  let cursor = 0;
  for (; cursor < lines.length; cursor++) {
    const line = lines[cursor];
    if (!line.trim()) {
      if (rows.length || budgetNotes.length) cursor++;
      break;
    }
    if (notes.includes(line)) {
      budgetNotes.push(line);
      continue;
    }
    const label = labels.find(label => line.startsWith(label + ': '));
    if (!label) break;
    rows.push([label, line.slice(label.length + 2)]);
  }
  const savedDate =
    rows.find(([label]) => label === 'Дата выбора срока')?.[1] || String(r.created_at || '').slice(0, 10);
  const rawTiming = rows.find(([label]) => label === 'Срок покупки');
  if (rawTiming && rawTiming[1] !== 'Не спешу') {
    const d = new Date(savedDate + 'T12:00:00'),
      legacy = !rows.some(([label]) => label === 'Дата выбора срока');
    if (rawTiming[1] === 'На этой неделе' && Number.isFinite(d.getTime()))
      d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
    if (Number.isFinite(d.getTime()) && d.toDateString() !== new Date().toDateString()) {
      const end = new Date(d);
      end.setHours(23, 59, 59, 999);
      rawTiming[1] =
        (end < Date.now() ? 'Планировали до ' : 'До ') +
        d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    } else if (legacy && !Number.isFinite(d.getTime()) && /^(Сегодня|На этой неделе)$/.test(rawTiming[1]))
      rawTiming[1] = 'Требует уточнения';
  }
  const dateIndex = rows.findIndex(([label]) => label === 'Дата выбора срока');
  if (dateIndex >= 0) rows.splice(dateIndex, 1);
  let prose = lines.slice(cursor).join('\n').trim();
  const brand = rows.find(([label]) => label === 'Бренд / марка')?.[1],
    model = rows.find(([label]) => label === 'Модель')?.[1];
  if (
    brand &&
    !model &&
    prose.length <= 100 &&
    !prose.includes('\n') &&
    prose.toLocaleLowerCase('ru').startsWith(brand.toLocaleLowerCase('ru') + ' ')
  ) {
    rows.push(['Модель', prose]);
    prose = '';
  }
  /* п. 632: «Не имеет значения» и «Любой вариант» — не требование: в чужом желании таких строк нет. Автор свои видит. */
  if (r.buyer_id && r.buyer_id !== user?.id)
    for (let i = rows.length; i--; ) if (/^(Не имеет значения|Любой вариант)$/i.test(rows[i][1].trim())) rows.splice(i, 1);
  const identity = productIdentityV5102(rows);
  /* Описание, которое слово в слово повторяет название или одну из характеристик («Цвет: Бурунди» и «Бурунди»), второй раз не пишем. */
  const plain = text => String(text || '').trim().replace(/[.!]+$/, '').toLocaleLowerCase('ru');
  if ([identity, ...rows.map(([, value]) => value)].some(value => value && plain(value) === plain(prose))) prose = '';
  for (const row of rows)
    if (row[0] === 'Желаемый срок' && /^\d{4}-\d\d-\d\d$/.test(row[1]) && Number.isFinite(Date.parse(row[1])))
      row[1] = gimmiCore.day(row[1] + 'T12:00:00', true);
  for (const row of rows) if (row[0] === 'Желаемый срок') row[0] = 'Желаемая дата получения';
  const long = prose.length > 240 || prose.split('\n').length > 4;
  return `<section class="request-details-v51" aria-label="Характеристики и описание">${compactSpecsV5101(rows)}${budgetNotes.map(note => `<p class="budget-note-v51">${esc(note)}</p>`).join('')}${long ? `<div class="description-block-v51 additional-copy-v5101"><p class="description-preview-v51">${esc(prose.slice(0, 160))}…</p><details><summary>Подробнее об описании</summary><p class="request-prose-v51">${esc(prose)}</p></details></div>` : prose ? `<div class="additional-copy-v5101"><p class="request-prose-v51">${esc(prose)}</p></div>` : ''}</section>`;
}
function informationV51(title, body) {
  return `<details class="information-v51"><summary>${uiIcon('info')} ${esc(title)}</summary><div>${body}</div></details>`;
}
function scrollToOffersV51() {
  const node = $('requestOffers'),
    host = $('modal');
  if (node && host) host.scrollTop += node.getBoundingClientRect().top - host.getBoundingClientRect().top - 20;
}
function offerQuickActionsV51(o) {
  return `<div class="quick-card-actions-v45 offer-quick-v51">${savedSellerButtonMarkup(o.seller_id, true)}<button type="button" class="card-icon-v45" aria-label="Поделиться желанием" title="Поделиться желанием" data-on-click="shareWish('${o.request_id}')">${shareIconV45()}</button></div>`;
}
function markRequestPhotoV51(image, available) {
  clearTimeout(image.photoWatchV51);
  image.photoWatchV51 = 0;
  image.dataset.photoStateV51 = available ? 'ready' : 'unavailable';
  if (!available) image.hidden = true;
  const link = image.closest('a[data-request-photo-link]');
  if (link) {
    if (!available) link.hidden = true;
    const gallery = link.closest('.request-photo-gallery');
    if (gallery) {
      const failed =
        ![...gallery.querySelectorAll('a[data-request-photo-link]')].some(a => !a.hidden) &&
        !!gallery.querySelector('img[data-photo-state-v51=unavailable]');
      let retry = gallery.querySelector('.photo-retry-gallery-v51');
      if (failed && !retry) {
        retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'photo-retry-gallery-v51 btn ghost';
        retry.textContent = 'Повторить загрузку';
        retry.onclick = () => {
          retry.remove();
          for (const img of gallery.querySelectorAll('img[data-request-photo]')) {
            img.dataset.photoStateV51 = 'loading';
            requestPhotoCache.delete(img.dataset.requestPhoto);
          }
          queueRequestPhotos();
        };
        gallery.append(retry);
      } else if (!failed && retry) retry.remove();
    }
  }
  const cover = image.closest('.request-cover'),
    button = cover?.querySelector('.photo-retry-v51');
  if (button) button.hidden = available;
}
function prepareRequestPhotoV51(image) {
  image.onload = () => markRequestPhotoV51(image, true);
  image.onerror = () => markRequestPhotoV51(image, false);
  /* Фото в карточке желания не должно «загружаться» бесконечно: через 20 секунд показываем заглушку с повтором. */ if (
    image.closest('.request-photo-gallery') &&
    !image.photoWatchV51 &&
    image.dataset.photoStateV51 !== 'ready'
  ) {
    image.photoWatchV51 = setTimeout(() => {
      if (image.isConnected && image.dataset.photoStateV51 !== 'ready' && !(image.complete && image.naturalWidth))
        markRequestPhotoV51(image, false);
    }, 20000);
  }
}
function retryRequestPhotoV51(button) {
  const cover = button.closest('.request-cover'),
    image = cover?.querySelector('[data-request-photo]');
  if (!image) return;
  button.hidden = true;
  image.dataset.photoStateV51 = 'loading';
  requestPhotoCache.delete(image.dataset.requestPhoto);
  queueRequestPhotos();
}
function balanceRequestPrimaryV51(id) {
  if (!$('overlay')?.classList.contains('show')) return;
  const actions = $('modal').querySelector('[data-request-actions-id]');
  if (!actions || actions.dataset.requestActionsId !== id) return;
  const bid = [...$('modal').querySelectorAll('[data-auction-bid]')].some(
    b => b.dataset.auctionBid === id && !b.disabled
  );
  for (const button of actions.querySelectorAll('[data-main-action-v51]')) button.classList.toggle('ghost', bid);
}
function offerDescriptionMarkupV51(o, category) {
  const raw = String(o.description || ''),
    t = offerTerms(o);
  let body = raw;
  if (raw.startsWith('Условия предложения:\n')) {
    const block = raw.split(/\r?\n\r?\n/)[0],
      lines = block.split(/\r?\n/).slice(1),
      parsed =
        lines.length &&
        lines.every(line =>
          Object.entries(offerTermLabels).some(([key, label]) => line === label + ': ' + t[key] && t[key] != null)
        );
    if (parsed)
      body = raw
        .slice(block.length)
        .replace(/^\s*\n/, '')
        .trim();
  }
  const specs = [
    ['Наличие', t.availability],
    ['Состояние', t.condition]
  ].filter(([, value]) => value);
  return (
    (specs.length
      ? `<dl class="spec-list-v51">${specs.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`
      : '') + requestDetailsMarkupV51({ category, description: body })
  );
}

function compactSpecsV5101(rows) {
  const main = rows.filter(([label]) => label === 'Бренд / марка' || label === 'Модель'),
    other = rows.filter(([label]) => label !== 'Бренд / марка' && label !== 'Модель');
  return `${main.length ? `<div class="product-line-v5101 product-name-v5102"><strong>${esc(productIdentityV5102(rows))}</strong></div>` : ''}${other.length ? `<div class="extra-specs-v5101"><span class="extra-specs-title-v5101">Другие характеристики</span><dl class="spec-list-v51">${other.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></div>` : ''}`;
}

function productIdentityV5102(rows) {
  const brands = [...new Set(rows.filter(([label]) => label === 'Бренд / марка').map(([, value]) => value.trim()))],
    models = [...new Set(rows.filter(([label]) => label === 'Модель').map(([, value]) => value.trim()))];
  if (!brands.length) return models.join(' / ');
  if (!models.length) return brands.join(' / ');
  const brand = brands.join(' / '),
    model = models.join(' / '),
    lower = model.toLocaleLowerCase('ru'),
    prefix = brand.toLocaleLowerCase('ru');
  return lower === prefix || lower.startsWith(prefix + ' ') ? model : brand + ' ' + model;
}
