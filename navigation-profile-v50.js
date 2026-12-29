// Ephemeral navigation history: callbacks reload screens through their normal access checks.
let viewCurrentV50 = null,
  viewFramesV50 = [],
  viewOpeningV50 = false,
  viewRestoringV50 = false,
  viewRestoreCleanupV50 = null;
/* Окно поверх записанного окна, которое само в историю не записалось («Табличка для магазина» из «Кабинета», подтверждения,
   настройки): раньше «Назад» пропускал то окно, откуда человек пришёл. viewTapV50 — снимок записанного окна в миг нажатия в нём,
   viewLooseV50 — тот же снимок, пока поверх стоит незаписанное: «Назад» вернёт к нему. Перерисовка без нажатия — то же окно. */
let viewTapV50 = null,
  viewLooseV50 = null,
  viewTitleV50 = '';
const modalTitleV50 = () => $('modal').querySelector('.modalhead h2')?.textContent || '';
for (const type of ['click', 'submit'])
  document.addEventListener(
    type,
    e => {
      if (viewLooseV50 || !viewCurrentV50?.modal || !$('modal').contains(e.target)) return;
      viewTapV50 = { ...captureViewV50(viewCurrentV50), titles: [viewTitleV50, modalTitleV50()] };
    },
    true
  );
function resetViewNavigationV50() {
  viewTapV50 = viewLooseV50 = null;
  viewRestoreCleanupV50?.();
  viewRestoreCleanupV50 = null;
  viewCurrentV50 = null;
  viewFramesV50 = [];
  viewOpeningV50 = false;
  viewRestoringV50 = false;
  buyerIdentityCacheV50.clear();
  updateViewBackV50();
}
function captureViewV50(view) {
  const el = $('modal');
  return {
    ...(view.modal ? view : pageViewV50(view.page)),
    stamp: accountStampV29(),
    y: scrollY,
    modalY: view.modal ? el.scrollTop : 0,
    disclosures: view.modal ? [...el.querySelectorAll('details')].map(d => d.open) : [],
    scrolls: view.modal
      ? [...el.querySelectorAll('.chat,.chat-scroll')].map(n => ({ id: n.id, cls: n.className, top: n.scrollTop }))
      : [],
    draft: view.modal ? el.querySelector('.chat-composer [name=body]')?.value : null
  };
}
function pageViewV50(page) {
  const tab = typeof activityMode !== 'undefined' ? activityMode : 'requests',
    archive = activityArchiveV34,
    offset = activityPageV34,
    role = activityRoleV34,
    drafts = gimmiDrafts.view.open;
  return {
    key: 'page:' + page,
    modal: false,
    page,
    open() {
      if (page === 'activity') {
        activityMode = tab;
        activityArchiveV34 = archive;
        activityPageV34 = offset;
        activityRoleV34 = role;
        gimmiDrafts.view.open = drafts;
      }
      navigate(page);
    }
  };
}
function enterViewV50(key, open, modalView = true) {
  if (requestEditorState?.busy || crowdDraftV43?.busy) return;
  viewRestoreCleanupV50?.();
  viewRestoreCleanupV50 = null;
  const next = { key, open, modal: modalView, page: modalView ? mode : key.slice(5), stamp: accountStampV29() };
  if (!viewRestoringV50) {
    const previous = viewCurrentV50 || pageViewV50(mode);
    if (previous.key !== key) {
      const frame = viewLooseV50 || captureViewV50(previous);
      const prior = modalView ? viewFramesV50.findLastIndex(v => v.modal && v.key === key && v.page === next.page && v.stamp === next.stamp) : -1;
      if (prior >= 0) viewFramesV50.length = prior;
      else if (viewFramesV50.at(-1)?.key === frame.key) viewFramesV50[viewFramesV50.length - 1] = frame;
      else viewFramesV50.push(frame);
      if (viewFramesV50.length > 30) viewFramesV50.shift();
    }
  }
  viewCurrentV50 = next;
  viewTapV50 = viewLooseV50 = null;
  viewOpeningV50 = modalView;
  updateViewBackV50();
  gimmiCore.hooks.run('view:entered', { key, modal: modalView });
}
function enterPageV50(page) {
  if (viewRestoringV50) {
    viewCurrentV50 = pageViewV50(page);
    updateViewBackV50();
    return;
  }
  if (page === mode && !viewCurrentV50?.modal) return;
  const v = pageViewV50(page);
  enterViewV50(v.key, v.open, false);
}
function viewModalOpenedV50() {
  const title = modalTitleV50();
  if (viewOpeningV50 || !viewCurrentV50?.modal) viewLooseV50 = null;
  else if (viewLooseV50) viewLooseV50 = viewLooseV50.titles.includes(title) ? null : viewLooseV50;
  else if (viewTapV50 && !viewTapV50.titles.includes(title)) viewLooseV50 = viewTapV50;
  if (!viewLooseV50) viewTitleV50 = title;
  viewTapV50 = null;
  viewOpeningV50 = false;
  updateViewBackV50();
  gimmiCore.hooks.run('modal:opened', {});
}
function viewModalClosedV50() {
  if (viewRestoringV50) return;
  viewFramesV50 = viewFramesV50.filter(v => !v.modal);
  if (viewFramesV50.at(-1)?.key === 'page:' + mode) viewFramesV50.pop();
  viewCurrentV50 = pageViewV50(mode);
  viewTapV50 = viewLooseV50 = null;
  viewOpeningV50 = false;
  updateViewBackV50();
}
/* CL2-UX-05: на разделах нижнего меню стрелку «назад» не показываем — раздел открыт из меню, а не вложен. */
function updateViewBackV50() {
  const b = $('pageBackV50');
  if (b)
    b.hidden =
      !viewFramesV50.length ||
      !!viewCurrentV50?.modal ||
      ['home', 'catalog', 'meet', 'inbox', 'activity'].includes(viewCurrentV50?.page ?? mode);
}
async function arrowBackV50() {
  if (requestEditorState?.busy || crowdDraftV43?.busy) return toast('Дождись сохранения');
  /* Новый аудит, п. 466: на втором и третьем шаге формы стрелка, системный «Назад» и жест делают то же, что кнопка
     «Назад» внизу, — шаг назад. Форма закрывается только с первого шага или крестиком. */
  const form = $('overlay').classList.contains('show') && $('modal').querySelector('form'),
    step = form?.wizardV59?.step;
  if (form && wishPreviewV42?.form === form) return backWishPreviewV42();
  if (step > 1) return showWizardStepV59(form, step - 1, true);
  const stamp = accountStampV29();
  viewRestoreCleanupV50?.();
  if ($('overlay').classList.contains('show') && !viewCurrentV50?.modal) {
    closeModal();
    return;
  }
  let frame = viewLooseV50?.stamp === stamp ? viewLooseV50 : null;
  viewTapV50 = viewLooseV50 = null;
  while (!frame && viewFramesV50.length) {
    const v = viewFramesV50.pop();
    if (v.stamp === stamp) {
      frame = v;
      break;
    }
  }
  if (!frame) {
    if ($('overlay').classList.contains('show')) closeModal();
    updateViewBackV50();
    return;
  }
  viewRestoringV50 = true;
  try {
    if (!frame.modal) closeModal();
    else if (mode !== frame.page) navigate(frame.page);
    const result = frame.open();
    await result;
    if (!accountCurrentV29(stamp) || viewCurrentV50?.key !== frame.key) return;
    if (frame.modal) restoreModalV50(frame);
    else restorePageV36(frame.page, true);
  } finally {
    viewRestoringV50 = false;
    updateViewBackV50();
  }
}
function restoreModalV50(frame) {
  const host = $('modal'),
    stamp = accountStampV29();
  let observer,
    timer,
    stopped = false,
    appliedDraft = false;
  const stop = () => {
    stopped = true;
    observer?.disconnect();
    clearTimeout(timer);
    for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) host.removeEventListener(event, stop);
  };
  const apply = () => {
    if (
      stopped ||
      !accountCurrentV29(stamp) ||
      viewCurrentV50?.key !== frame.key ||
      !$('overlay').classList.contains('show')
    )
      return stop();
    [...host.querySelectorAll('details')].forEach((d, i) => {
      if (i < frame.disclosures.length && d.open !== frame.disclosures[i]) d.open = frame.disclosures[i];
    });
    if (!appliedDraft && frame.draft != null) {
      const field = host.querySelector('.chat-composer [name=body]');
      if (field) {
        field.value = frame.draft;
        appliedDraft = true;
      }
    }
    host.scrollTop = frame.modalY;
    const panes = [...host.querySelectorAll('.chat,.chat-scroll')];
    frame.scrolls.forEach((s, i) => {
      const node = s.id ? $(s.id) : panes[i];
      if (node) node.scrollTop = s.top;
    });
  };
  requestAnimationFrame(() => {
    if (stopped) return;
    apply();
    if (stopped) return;
    observer = new MutationObserver(() => requestAnimationFrame(apply));
    observer.observe(host, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'hidden'] });
    timer = setTimeout(stop, 2500);
  });
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
    host.addEventListener(event, stop, { once: true, passive: true });
  viewRestoreCleanupV50 = stop;
}
const buyerIdentityCacheV50 = new Map();
function buyerIdentityMarkupV50(r) {
  const avatar = `<span class="buyer-avatar-v50" aria-hidden="true">👤</span>`;
  /* 164.3.50 (п. 114): гостю id покупателя не передаётся — без запроса профиля с пустым id и без пустой ссылки */ if (
    !r.buyer_id
  )
    return `<div class="buyer-identity-v50">${avatar}<span class="buyer-identity-text-v50"><strong>Покупатель</strong><small>Профиль виден после входа</small></span></div>`;
  return `<button class="buyer-identity-v50" data-buyer-identity-v50="${r.buyer_id}" data-request="${r.id}" data-on-click="openUserPage('${r.buyer_id}')" aria-label="Открыть профиль покупателя">${avatar}<span class="buyer-identity-text-v50"><strong>Покупатель</strong><small>Загружаем профиль…</small></span><span aria-hidden="true">›</span></button>`;
}
async function loadBuyerIdentityV50(id, host) {
  if (!id || !host || host.dataset.buyerIdentityV50 !== id) return;
  const stamp = accountStampV29(),
    request = host.dataset.request,
    key = stamp + ':' + request;
  /* Новый аудит, п. 644: имя, фото и оценка автора желания — одной функцией по номеру желания (перебирать людей ею нельзя).
     На базе без неё — двумя прежними: страница человека и «История покупателя». */
  const read = async () => {
    const { data, error } = await db.rpc('gimmi_buyer_card', { p_request: request });
    if (!error) return data;
    if (error.code !== 'PGRST202') throw error;
    const [p, b] = await Promise.allSettled([publicUserV149(id), growthRpc('buyer_reputation', { buyer_id: id })]);
    return { ...b.value, name: p.value?.name };
  };
  try {
    let entry = buyerIdentityCacheV50.get(key);
    if (!entry || Date.now() - entry.at > 60000) {
      entry = {
        at: Date.now(),
        promise: read()
      };
      buyerIdentityCacheV50.set(key, entry);
    }
    const card = await entry.promise;
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    const name = card?.name || 'Покупатель';
    host.querySelector('strong').textContent = name;
    const count = card?.review_count,
      known = typeof count === 'number';
    host.querySelector('small').textContent = known
      ? count > 0
        ? '⭐ ' + Number(card.rating).toFixed(1).replace('.', ',') + ' · ' + count + ' ' + reviewWordV47(count) + ' о покупателе'
        : 'Пока нет отзывов о покупателе'
      : 'Оценки покупателя недоступны';
    host.setAttribute(
      'aria-label',
      'Открыть профиль покупателя: ' + name + ', ' + host.querySelector('small').textContent
    );
    if (card?.avatar_path) {
      const img = document.createElement('img');
      img.alt = '';
      img.onload = () => {
        if (host.isConnected && accountCurrentV29(stamp)) host.querySelector('.buyer-avatar-v50').replaceChildren(img);
      };
      avatarURL(card.avatar_path).then(
        url => (img.src = url),
        e => gimmiCore.report('avatar', 'navigation-profile-v50', e)
      );
    }
  } catch {
    buyerIdentityCacheV50.delete(key);
    if (accountCurrentV29(stamp) && host.isConnected) host.querySelector('small').textContent = 'Открыть профиль';
  }
}
function offerSummaryV50(offer, category, actions = false) {
  const goods = offerGoodsCategory(category),
    service = category === 'Услуги' || categoryGroup(category)?.[1] === 'Услуги',
    cost = goods ? offerShippingCost(offer) : 0,
    total = Number(offer.price) + (cost || 0),
    t = offerTerms(offer);
  const label = !goods
    ? service
      ? 'Стоимость работы'
      : 'Цена предложения'
    : cost === null
      ? 'Цена продавца'
      : t.delivery === 'Самовывоз'
        ? 'Итого при самовывозе'
        : 'Итого с доставкой';
  return `<section class="offer-summary-v50" aria-label="Итог и условия предложения"><div class="offer-summary-total-v50"><div><span>${label}</span><strong>${money(total)}</strong></div>${actions ? offerQuickActionsV51(offer) : ''}</div><dl>${goods ? `<div><dt>Цена продавца</dt><dd>${money(offer.price)}</dd></div><div><dt>Доставка</dt><dd>${cost === null ? 'Стоимость доставки уточняется' : esc(offerDeliveryText(offer))}</dd></div>` : ''}<div><dt>${goods ? 'Срок передачи' : service ? 'Срок выполнения' : 'Срок'}</dt><dd>${esc(offerDaysTextV33(offer))}</dd></div>${offerWarrantyCategory(category) ? `<div><dt>Гарантия</dt><dd>${esc(offerWarrantyText(offer))}</dd></div>` : ''}</dl>${goods && cost === null ? '<p class="small muted">Итоговая сумма будет известна после согласования доставки.</p>' : ''}</section>`;
}

function navigationFailedOpenV50(key) {
  if (viewCurrentV50?.key !== key) return;
  viewOpeningV50 = false;
  if (!$('overlay').classList.contains('show')) viewModalClosedV50();
}
/* 164.3.85 (аудит, п. 135): кнопки разметки профиля и панели владельца, раньше — встроенный код с условием */
gimmiCore.actions.on('my-seller-page', () => showSeller(user.id));
gimmiCore.actions.on('owner-health', () => (typeof showControlV156 === 'function' ? showControlV156('health') : healthV149()));
