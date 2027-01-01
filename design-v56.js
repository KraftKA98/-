// Visual enhancements use existing actions, data and access checks.
const linePathsV56 = uiIconPaths; // ГИММИ 156: один словарь значков — ui-icons.js
function lineIconV56(name) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${linePathsV56[name] || linePathsV56.grid}"/></svg>`;
}
/* ГИММИ 158 (AUDIT-093): «Скачать» и «задать» больше не получают значки чата и часов — совпадение только с начала слова. */
function actionNameV56(text) {
  return /скачать|выгрузк/i.test(text)
    ? 'down'
    : /^\s*войти/i.test(text)
      ? 'key'
      : /^\s*(＋|\+)|созда|добав/i.test(text)
        ? 'plus'
        : /жалоб|пожалов/i.test(text)
          ? 'flag'
          : /настрой|параметр/i.test(text)
            ? 'settings'
            : /обнов/i.test(text)
              ? 'refresh'
              : /уведом/i.test(text)
                ? 'bell'
                : /(?:^|[^а-яё])чат|напис|сообщ|вопрос/i.test(text)
                  ? 'chat'
                  : /избран|сохранить продав/i.test(text)
                    ? 'heart'
                    : /подел/i.test(text)
                      ? 'share'
                      : /архив/i.test(text)
                        ? 'archive'
                        : /истори|срок|(?:^|[^а-яё])дат/i.test(text)
                          ? 'clock'
                          : /статист|аналитик/i.test(text)
                            ? 'chart'
                            : /сообществ|толп|команд/i.test(text)
                              ? 'people'
                              : /добро|бесплат|помо/i.test(text)
                                ? 'gift'
                                : /редакт/i.test(text)
                                  ? 'edit'
                                  : /профил|покупател/i.test(text)
                                    ? 'user'
                                    : /поиск|найти/i.test(text)
                                      ? 'search'
                                      : /покуп|магазин|продавец/i.test(text)
                                        ? 'bag'
                                        : /сохран|подтверд|готов|принять|выбрать/i.test(text)
                                          ? 'check'
                                          : 'grid';
}
// Replace the earlier decorative emoji renderer, preserving labels and inline actions.
decorateActionIcons = function (root = document) {
  for (const b of [
    ...(root.matches?.('button.btn,a.btn') ? [root] : []),
    ...root.querySelectorAll('button.btn,a.btn')
  ]) {
    if (
      b.classList.contains('nav') ||
      b.querySelector('input,select,img,video') ||
      b.querySelector('svg:not(.action-icon svg)')
    )
      continue;
    const nodes = [...b.childNodes].filter(n => !(n.nodeType === 1 && n.classList.contains('action-icon'))),
      text = nodes
        .map(n => n.textContent)
        .join('')
        .trim();
    if (!/[А-Яа-яA-Za-z]/.test(text)) continue;
    for (const n of nodes) {
      if (n.nodeType === 3 && n.textContent.trim()) {
        const cleaned = n.textContent.replace(/^(\s*)(?:[\p{Extended_Pictographic}\uFE0F\u200D✓✕✦✧⚑▣◎＋]+\s*)+/u, '$1');
        if (cleaned !== n.textContent) n.textContent = cleaned;
        break;
      }
    }
    const first = nodes.find(n => n.textContent.trim());
    if (
      first?.nodeType === 1 &&
      first.matches('span[aria-hidden="true"]') &&
      !first.querySelector('svg,img') &&
      /^[^\p{L}\p{N}]+$/u.test(first.textContent)
    )
      first.remove();
    let icon = b.querySelector(':scope > .action-icon');
    /* Новый аудит, п. 736: «без значка» решаем до вставки. Вставить и тут же убрать — это изменение страницы, оно снова звало этот проход, и страница зависала. */
    if (b.dataset.icon === 'none') {
      icon?.remove();
      continue;
    }
    if (!icon) {
      icon = document.createElement('span');
      icon.className = 'action-icon';
      icon.setAttribute('aria-hidden', 'true');
      b.prepend(icon);
    }
    const name = b.dataset.icon && linePathsV56[b.dataset.icon] ? b.dataset.icon : actionNameV56(text);
    if (icon.dataset.lineV56 !== name) {
      icon.dataset.lineV56 = name;
      icon.innerHTML = lineIconV56(name);
    }
  }
};
function enhanceDesignV56(root = document) {
  enhanceDesignV56.place(root);
  enhanceDesignV56.page();
}
enhanceDesignV56.place = (root, iconsDone = false) => {
  if (typeof user === 'undefined') return;
  // 164.3.46 (п. 064): при проходе по изменениям значки уже поставил ui-icons.
  if (!iconsDone) decorateActionIcons(root);
  for (const b of root.querySelectorAll('.home-path-v32')) {
    if (b.dataset.lineV56) continue;
    const name = b.textContent.includes('Совместные') ? 'crowd' : b.textContent.includes('Вместе') ? 'route' : 'bag';
    for (const n of [...b.childNodes]) if (n.nodeType === 3) n.remove();
    const span = document.createElement('span');
    span.className = 'home-line-v56 line-icon-v56';
    span.innerHTML = lineIconV56(name);
    b.prepend(span);
    b.dataset.lineV56 = name;
  }
  for (const el of root.querySelectorAll('.seller-entry-icon-v35'))
    if (!el.dataset.lineV56) {
      el.dataset.lineV56 = 'true';
      el.innerHTML = lineIconV56('store');
    }
  for (const b of root.querySelectorAll(
    '.card-icon-v45[data-favorite-kind-v45],.card-icon-v45[data-on-click^="toggleFavorite("],.card-icon-v45[data-saved-seller-icon]'
  ))
    if (!b.querySelector('.favorite-symbol-v56')) {
      const span = document.createElement('span');
      span.className = 'favorite-symbol-v56 line-icon-v56';
      span.setAttribute('aria-hidden', 'true');
      span.innerHTML = lineIconV56('heart');
      b.append(span);
    }

  // Гимми 94: класс главной кнопки меняется только там, где он действительно должен измениться — без снятия и возврата на каждом проходе.
  const primaryV94 = new Set();
  for (const group of root.querySelectorAll('.wish-footer,.card-primary-v34,.crowd-card-v44,.profile-shortcuts')) {
    const candidate = group.matches('.profile-shortcuts')
      ? null
      : group.querySelector(':scope > .btn:not(.ghost):not(.warn),:scope > .card-primary-v34 > .btn');
    if (candidate) primaryV94.add(candidate);
  }
  for (const form of root.querySelectorAll('form')) {
    const button = form.querySelector('button[type=submit],button:not([type])');
    if (button && !button.classList.contains('ghost') && !button.classList.contains('warn')) primaryV94.add(button);
  }
  for (const b of root.querySelectorAll('.wish-next-v51,[data-main-action-v51],#wishPublishConfirmV42'))
    if (!b.classList.contains('ghost')) primaryV94.add(b);
  for (const b of root.querySelectorAll('.primary-v56'))
    if (!primaryV94.has(b) && !b.matches('[type=submit],[data-main-action-v51]')) b.classList.remove('primary-v56');
  for (const b of primaryV94) if (!b.classList.contains('primary-v56')) b.classList.add('primary-v56');
  for (const cover of root.querySelectorAll('.request-cover')) {
    const image = cover.querySelector('img');
    if (!image) continue;
    if (!cover.hasAttribute('tabindex')) {
      cover.tabIndex = 0;
      cover.setAttribute('role', 'button');
      cover.setAttribute('aria-label', 'Открыть фотографии объявления');
      cover.addEventListener('keydown', e => {
        if (e.target === cover && ['Enter', ' '].includes(e.key)) {
          e.preventDefault();
          showPhotoGroupV56(cover);
        }
      });
    }
  }
};
/* Шапка, нижнее меню и числа на вкладках «Моих дел». */
enhanceDesignV56.page = () => {
  if (typeof user === 'undefined') return;
  for (const [handler, name] of [
    ['openNotifications()', 'bell'],
    ['refreshAll()', 'refresh']
  ]) {
    const b = document.querySelector('header button[data-on-click="' + handler + '"]');
    if (b && !b.dataset.headerLineV56) {
      for (const n of [...b.childNodes]) if (n.nodeType === 3) n.remove();
      const span = document.createElement('span');
      span.className = 'line-icon-v56';
      span.innerHTML = lineIconV56(name);
      b.prepend(span);
      b.dataset.headerLineV56 = 'true';
    }
  }
  for (const button of document.querySelectorAll('.bottom .nav')) {
    const icon = button.querySelector('i'),
      name =
        { home: 'home', catalog: 'grid', activity: 'heart', inbox: 'chat', social: 'people' }[button.dataset.page] ||
        'grid';
    if (icon && icon.dataset.lineV56 !== name) {
      icon.dataset.lineV56 = name;
      icon.innerHTML = lineIconV56(name);
    }
  }
  const own = user && refreshV164.own(); // новый аудит, п. 528: пока свои данные не загрузились, числа нет (а не «0»)
  const counts = {
    Requests: own ? requests.filter(r => r.buyer_id === user.id && archiveWishV34(r) === activityArchiveV34).length : null,
    Offers: own ? offers.filter(o => o.seller_id === user.id && archiveOfferV34(o) === activityArchiveV34).length : null, // п. 751: число на вкладке — сколько строк под ней
    Deals: own ? deals.filter(dealOpenV164).length || null : null, // аудит 119, п. 822: сколько не завершено
    Favorites: favorites.size + crowdSavedV45.size
  };
  for (const [key, count] of Object.entries(counts)) {
    const tab = $('tab' + key);
    if (!tab) continue;
    let badge = tab.querySelector('.tab-count-v56');
    if (count == null) {
      badge?.remove();
      continue;
    }
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'tab-count-v56';
      badge.title = 'Количество в загруженных данных';
      badge.setAttribute('aria-label', 'В загруженных данных');
      tab.append(badge);
    }
    if (badge.textContent !== String(count)) badge.textContent = String(count);
  }
  workspace.counts(counts);
  if (mode === 'activity') activityTitleV164();
};
let photoStateV56 = null;
function showPhotoGroupV56(source) {
  const group = source.closest('.request-photo-gallery,.crowd-photos-v43,.photo-grid,.g-room-media,.request-cover') || source,
    images = [...group.querySelectorAll('img')].filter(
      img => !img.hidden && img.getAttribute('src') && !img.closest('[hidden]')
    );
  if (!images.length) return;
  const urls = images
    .map(img => ({
      src: img.dataset.originalSrcV58 || img.closest('a')?.href || img.src,
      alt: img.alt || 'Фото объявления'
    }))
    .filter(item => /^(https?:|blob:|data:image\/)/i.test(item.src));
  if (!urls.length) return;
  const selected = Math.max(0, images.indexOf(source.matches('img') ? source : source.querySelector('img')));
  closePhotoViewerV56();
  const host = document.createElement('section');
  host.className = 'photo-viewer-v56';
  host.id = 'photoViewerV56';
  host.setAttribute('role', 'dialog');
  host.setAttribute('aria-modal', 'true');
  host.setAttribute('aria-label', 'Фотографии объявления');
  host.innerHTML = `<div class="photo-toolbar-v56"><span>Фотографии</span><button type="button" aria-label="Закрыть просмотр">${lineIconV56('close')}</button></div><figure><img alt=""><p class="photo-status-v56" role="status" hidden>Фото не загрузилось. Закрой просмотр и повтори загрузку.</p></figure><div class="photo-navigation-v56"><button type="button" aria-label="Предыдущее фото">${lineIconV56('left')}</button><p role="status"></p><button type="button" aria-label="Следующее фото">${lineIconV56('right')}</button></div>`;
  const priorOverflow = document.body.style.overflow,
    previousFocus = document.activeElement,
    inert = [...document.body.children].filter(el => el instanceof HTMLElement && !el.inert).map(el => [el, el.inert]);
  for (const [el] of inert) el.inert = true;
  document.body.append(host);
  document.body.style.overflow = 'hidden';
  photoStateV56 = { host, urls, index: selected, stamp: accountStampV29(), previousFocus, priorOverflow, inert };
  const buttons = host.querySelectorAll('button');
  buttons[0].onclick = () => closePhotoViewerV56();
  buttons[1].onclick = () => movePhotoV56(-1);
  buttons[2].onclick = () => movePhotoV56(1);
  host.querySelector('img').onerror = () => {
    host.querySelector('.photo-status-v56').hidden = false;
  };
  buttons[0].focus();
  paintPhotoV56();
}
function paintPhotoV56() {
  const s = photoStateV56;
  if (!s) return;
  if (!accountCurrentV29(s.stamp)) return closePhotoViewerV56();
  const item = s.urls[s.index],
    img = s.host.querySelector('img');
  img.alt = item.alt;
  img.src = item.src;
  s.host.querySelector('.photo-status-v56').hidden = true;
  s.host.querySelector('.photo-navigation-v56 p').textContent = s.index + 1 + ' из ' + s.urls.length;
  const b = s.host.querySelectorAll('button');
  b[1].disabled = s.index === 0;
  b[2].disabled = s.index === s.urls.length - 1;
}
function movePhotoV56(delta) {
  if (!photoStateV56) return;
  photoStateV56.index = Math.max(0, Math.min(photoStateV56.urls.length - 1, photoStateV56.index + delta));
  paintPhotoV56();
}
function closePhotoViewerV56() {
  const s = photoStateV56;
  if (!s) return;
  photoStateV56 = null;
  s.host.remove();
  document.body.style.overflow = s.priorOverflow;
  for (const [el, inert] of s.inert) el.inert = inert;
  if (s.previousFocus?.isConnected) s.previousFocus.focus();
}
document.addEventListener(
  'click',
  e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const target = e.target.closest?.('.request-cover,.request-photo-gallery a,.crowd-photos-v43 a,.photo-grid a,.g-room-media a');
    if (!target || e.target.closest('button')) return;
    e.preventDefault();
    showPhotoGroupV56(target);
  },
  true
);
document.addEventListener('keydown', e => {
  const s = photoStateV56;
  if (!s) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    closePhotoViewerV56();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    movePhotoV56(-1);
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    movePhotoV56(1);
  } else if (e.key === 'Tab') {
    const focusable = [...s.host.querySelectorAll('button:not(:disabled)')],
      first = focusable[0],
      last = focusable.at(-1);
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});
const resetDesignBaseV56 = resetViewNavigationV50;
resetViewNavigationV50 = function () {
  closePhotoViewerV56();
  return resetDesignBaseV56();
};
// ГИММИ 156 (AUD-034): номер версии больше не показывается в шапке. Он хранится в <meta name="gimmi-version"> и виден в настройках («О приложении») и в CONTROL.
function appVersionV156() {
  return (
    ((document.querySelector('meta[name="gimmi-version"]')?.content || '').match(/v?(\d+(?:\.\d+)+)/) || [])[1] || ''
  );
}
let designRootsV164 = null;
/* PERF-001: разбираем только места, где что-то менялось; главную кнопку выбирают в блоке или форме целиком. */
const designBlocksV164 = '.wish-footer,.card-primary-v34,.crowd-card-v44,.profile-shortcuts,form,.request-cover,.home-path-v32,.card-icon-v45';
gimmiCore.dom.on(records => {
  if (records.every(r => r.target.closest?.('.action-icon,.tab-count-v56'))) return;
  const queued = designRootsV164;
  designRootsV164 = uiIconRootsV164.places(records, designBlocksV164, queued);
  if (queued) return;
  queueMicrotask(() => {
    const roots = designRootsV164;
    designRootsV164 = null;
    if (!roots.size) return;
    uiIconRootsV164.each(roots, root => enhanceDesignV56.place(root, true));
    enhanceDesignV56.page();
  });
});
if (document.readyState === 'loading')
  document.addEventListener('DOMContentLoaded', () => enhanceDesignV56(), { once: true });
else enhanceDesignV56();
