let scrollSequenceV36 = 0;
const pageMemoryV36 = new Map();
let pageRestoreObserverV36 = null;
function resetClarityV36() {
  pageRestoreObserverV36?.disconnect();
  pageRestoreObserverV36 = null;
  pageMemoryV36.clear();
  scrollSequenceV36++;
}
function profilePartsV36(btn) {
  const t = document.createElement('template');
  t.innerHTML = fullProfileMenuV36(btn);
  return t;
}
function compactProfileV30(btn) {
  const t = profilePartsV36(btn);
  const rest = [...t.content.querySelectorAll('.profile-group')].filter(g =>
    ['🛍️ Покупки', '👥 Сообщества и интересы', 'Мои заказы', '🛡️ Управление'].includes(
      g.querySelector('summary').dataset.profileGroup
    )
  );
  return `<div class="profile-shortcuts">${btn('Поддержка', 'openSupportV30()')}${btn('🏪 Кабинет продавца', 'openSellerCabinetV36()')}${btn('⚙️ Настройки', 'openProfileSettingsV36()')}</div><details class="profile-more-v36"><summary>Покупки, общение и другие возможности</summary>${rest.map(g => g.outerHTML).join('')}</details>`;
}
/* Новый аудит, п. 504: карточка магазина, девять плиток и «Все инструменты» — seller-desk-v164.js, при первом открытии. */
function openSellerCabinetV36(what = 'open', ...args) {
  if (!requireAuth()) return;
  const actor = user.id;
  return gimmiCore
    .lazy('seller-desk-v164.js', () => window.gimmiDeskV164)
    .then(m => user?.id === actor && m[what](...args))
    .catch(e => {
      gimmiCore.report('desk-load', 'clarity-v36', e);
      toast('Проверь соединение и открой раздел ещё раз.');
    });
}
/* Новый аудит, п. 421: настройки — один список с состояниями и переключателями (settings-v164.js, по требованию).
   Пока список загружается, окно уже открыто и держит место заглушкой. Прежние пять обёрток этой функции (защита входа,
   «Что видно без входа», юрлица, проверка подключения, «О приложении») убраны: их строки стоят в самом списке. */
function openProfileSettingsV36() {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  enterViewV50('settings', () => openProfileSettingsV36());
  modal({ title: 'Настройки', body: '<section data-workspace-private data-settings-wait-v164><p class="loader is-tall" role="status">Загружаем настройки…</p></section>' });
  gimmiCore.lazy('settings-v164.js', () => window.gimmiSettings).then(
    list => { if (accountCurrentV29(stamp) && viewCurrentV50?.key === 'settings') list.draw(); },
    e => {
      gimmiCore.report('settings', 'clarity-v36', e);
      const host = document.querySelector('#modal [data-settings-wait-v164]');
      if (host) host.innerHTML = '<p role="alert">Настройки не загрузились. Проверь интернет и открой их ещё раз.</p>';
    }
  );
}
/* п. 421: из окна колокольчика — в тот же общий список настроек. */
gimmiCore.actions.on('settings-open', () => openProfileSettingsV36());
const sellerAbsenceV164 = (action, ...args) => gimmiCore.lazy('seller-absence-v164.js', () => window.gimmiAbsence).then(m => m[action](...args)).catch(e => gimmiCore.report('seller-absence', 'clarity-v36', e));
gimmiCore.actions.on('seller-absence-open', () => sellerAbsenceV164('open'));
gimmiCore.hooks.on('notices:settings', ({row}) => {const root=row?.closest('details'); if(root&&!root.querySelector('[data-action="seller-absence-open"]')) root.insertAdjacentHTML('beforeend','<button type="button" class="g-link" data-action="seller-absence-open">Меня не будет до…</button>');});
gimmiCore.hooks.on('modal:opened', () => {if(user&&/^(offer|direct)-chat:/.test(viewCurrentV50?.key||'')) void sellerAbsenceV164('chat');});
gimmiCore.hooks.on('seller:answered', () => {if(user) void sellerAbsenceV164('maybeBack');});
gimmiCore.hooks.on('offer:sent', () => {if(user) void sellerAbsenceV164('maybeBack');});

gimmiCore.hooks.on('notices:settings', ({ row }) => row?.closest('details')?.insertAdjacentHTML('beforeend', '<button type="button" class="g-link" data-action="settings-open">Все настройки</button>'), { module: 'clarity-v36' });
function simplifyWishFormV36(form) {
  if (form.querySelector('#wishAdvancedV36')) return;
  const basic = ['title', 'city', 'quantity', 'budget'].map(name => form.elements[name]?.closest('label')),
    submit = form.querySelector('[type=submit]');
  if (basic.some(n => !n) || !submit) return;
  const advanced = document.createElement('details');
  advanced.id = 'wishAdvancedV36';
  advanced.className = 'wish-advanced-v36';
  advanced.innerHTML =
    '<summary>Уточнить пожелания: категория, фото и характеристики</summary><p class="small muted">Категория обязательна перед публикацией. Остальные уточнения можно пропустить.</p>';
  const nodes = [...form.children].filter(n => !basic.includes(n) && n !== submit);
  for (const n of nodes) advanced.append(n);
  for (const n of basic) form.insertBefore(n, submit);
  form.insertBefore(advanced, submit);
  form.addEventListener(
    'invalid',
    e => {
      if (advanced.contains(e.target)) advanced.open = true;
    },
    true
  );
  form.addEventListener('submit', () => {
    if (!form.checkValidity()) advanced.open = true;
  });
}
function noticeNeedsReplyV36(n) {
  return (
    !n.read_at &&
    (n.qa_event === 'question_asked' ||
      /^Подтверди совместную/.test(n.title) ||
      n.request_event === 'request_expired' ||
      n.request_event === 'request_expiring' ||
      ['auction_ended_buyer', 'auction_choice_reminder'].includes(n.auction_event) ||
      /^Новое сообщение/.test(n.title || '') ||
      [
        'Новое сообщение',
        'Новое предложение',
        'Новое предложение по твоему желанию',
        'Срок сделки · предложена дата',
        'Покупатель снова выбирает'
      ].includes(n.title))
  );
}
function noticeGroupsV36(rows) {
  const groups = new Map();
  for (const n of rows) {
    const o = offers.find(o => o.id === n.offer_id),
      rid = n.request_id || o?.request_id,
      key = rid ? 'wish:' + rid : n.offer_id ? 'offer:' + n.offer_id : 'notice:' + n.id;
    let group = groups.get(key);
    if (!group) {
      group = { key, rid, rows: [], needs: false };
      groups.set(key, group);
    }
    group.rows.push(n);
    group.needs ||= noticeNeedsReplyV36(n);
  }
  return [...groups.values()]
    .map(g => ({ ...g, rows: g.rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)) }))
    .sort((a, b) => Date.parse(b.rows[0].created_at) - Date.parse(a.rows[0].created_at));
}
// Прежняя кнопка повтора для обеих ошибок загрузки.
const noticeRetryV36 = '<button class="btn ghost block" data-on-click="openNotifications()">Повторить</button>';
async function openNotificationsV36() {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  modal({
    title: '🔔 Уведомления',
    body: '<section id="noticePanelV36" data-workspace-private><p class="loader">Загружаем события…</p></section>'
  });
  gimmiCore.hooks.run('notices:opened'); // блок «Настройки уведомлений» дописывает push-v67.js
  const host = $('noticePanelV36');
  try {
    await loadNotifications();
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    renderNotificationsV36();
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p>${noticeRetryV36}`;
  }
}
function rememberPageV36(page) {
  if (!$(page)?.classList.contains('active') || $('overlay')?.classList.contains('show')) return;
  const anchor = [...$(page).querySelectorAll('[data-wish-id],[data-offer-id],[data-crowd-card-v43]')].find(n => {
    const r = n.getBoundingClientRect();
    return r.bottom > 80 && r.top < innerHeight;
  });
  pageMemoryV36.set(accountStampV29() + ':' + page, {
    y: scrollY,
    anchor: anchor
      ? {
          wish: anchor.dataset.wishId,
          offer: anchor.dataset.offerId,
          crowd: anchor.dataset.crowdCardV43,
          top: anchor.getBoundingClientRect().top
        }
      : null
  });
}
function restorePageV36(page, preserve = false) {
  pageRestoreObserverV36?.disconnect();
  const seq = ++scrollSequenceV36,
    stamp = accountStampV29(),
    state = pageMemoryV36.get(stamp + ':' + page);
  if (preserve && !state) return;
  let observer = null;
  const restore = () => {
    if (
      seq !== scrollSequenceV36 ||
      !accountCurrentV29(stamp) ||
      mode !== page ||
      $('overlay')?.classList.contains('show')
    )
      return true;
    const pageEl = $(page),
      anchor =
        state?.anchor &&
        pageEl &&
        [...pageEl.querySelectorAll('[data-wish-id],[data-offer-id],[data-crowd-card-v43]')].find(n =>
          state.anchor.wish
            ? n.dataset.wishId === state.anchor.wish
            : state.anchor.offer
              ? n.dataset.offerId === state.anchor.offer
              : n.dataset.crowdCardV43 === state.anchor.crowd
        );
    window.scrollTo(0, anchor ? scrollY + anchor.getBoundingClientRect().top - state.anchor.top : state?.y || 0);
    return !!anchor || !state || document.documentElement.scrollHeight - innerHeight >= state.y;
  };
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (restore()) return;
      observer = new MutationObserver(() => {
        if (restore()) observer.disconnect();
      });
      pageRestoreObserverV36 = observer;
      if ($(page)) observer.observe($(page), { childList: true, subtree: true });
      setTimeout(() => observer.disconnect(), 5000);
    })
  );
}
function stopRestoreV36() {
  scrollSequenceV36++;
  pageRestoreObserverV36?.disconnect();
}
for (const type of ['wheel', 'touchstart']) document.addEventListener(type, stopRestoreV36, { passive: true });
document.addEventListener('keydown', e => {
  if (
    ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key) &&
    !e.target.closest('input,textarea,select,[contenteditable=true]')
  )
    stopRestoreV36();
});

function compactChatRefreshV36(kind, id) {
  return `<button type="button" class="chat-refresh-compact-v36" aria-label="Обновить сообщения" title="Обновить сообщения" data-on-click="refreshChatCompactV36('${kind}','${id}',this)">${uiIcon('refresh', 'only')}</button>`;
}
async function refreshChatCompactV36(kind, id, button) {
  if (button.disabled) return;
  const stamp = accountStampV29();
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    if (typeof getChatStateV37 === 'function') {
      const state = getChatStateV37(kind, id);
      if (state) state.forceMetaNextV54 = true;
    }
    if (kind === 'direct') await loadDirectMessagesV237(id);
    else await loadMessages(id);
  } catch (e) {
    if (accountCurrentV29(stamp) && button.isConnected) toast(workspaceError(e));
  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  }
}
