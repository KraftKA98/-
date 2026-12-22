let noticeStampV36 = null,
  noticeTabV36 = 'reply',
  scrollSequenceV36 = 0;
const pageMemoryV36 = new Map();
let tariffUndoV36 = null;
let pageRestoreObserverV36 = null;
function resetClarityV36() {
  pageRestoreObserverV36?.disconnect();
  pageRestoreObserverV36 = null;
  pageMemoryV36.clear();
  scrollSequenceV36++;
  noticeStampV36 = null;
  noticeTabV36 = 'reply';
  tariffUndoV36 = null;
}
function profilePartsV36(btn) {
  const t = document.createElement('template');
  t.innerHTML = fullProfileMenuV36(btn);
  return t;
}
function compactProfileV30(btn) {
  const t = profilePartsV36(btn);
  const rest = [...t.content.querySelectorAll('.profile-group')].filter(g =>
    ['🛍️ Покупки', '👥 Сообщества и интересы', '🛡️ Управление'].includes(
      g.querySelector('summary').dataset.profileGroup
    )
  );
  return `<div class="profile-shortcuts">${btn('✅ Мои действия', 'openMyActionsV33()')}${btn('Поддержка', 'openSupportV30()')}${btn('🏪 Кабинет продавца', 'openSellerCabinetV36()')}${btn('⚙️ Настройки', 'openProfileSettingsV36()')}</div><details class="profile-more-v36"><summary>Покупки, общение и другие возможности</summary>${rest.map(g => g.outerHTML).join('')}</details>`;
}
function openSellerCabinetV36() {
  if (!requireAuth()) return;
  const t = profilePartsV36((label, action) => `<button class="btn ghost block" onclick="${action}">${label}</button>`),
    groups = [...t.content.querySelectorAll('.profile-group')].filter(g =>
      ['🎯 Продажи', '🏪 Магазин', '📊 Аналитика', '📣 Продвижение', '⭐ Тарифы'].includes(
        g.querySelector('summary').dataset.profileGroup
      )
    );
  modal({
    title: '🏪 Кабинет продавца',
    body: `<section data-workspace-private><nav class="seller-tabs-v157" aria-label="Разделы кабинета продавца"><button type="button" data-action="seller-tab-v157" data-tab="demand" aria-label="Спрос для меня">Спрос</button><button type="button" data-action="seller-tab-v157" data-tab="offers" aria-label="Мои предложения">Предложения</button><button type="button" data-action="seller-tab-v157" data-tab="settings" aria-current="page">Настройки</button></nav><p class="small muted">Продажи, магазин, аналитика и продвижение — все твои инструменты в одном месте.</p>${groups.map(g => g.outerHTML).join('')}</section>`
  });
}
function openProfileSettingsV36() {
  if (!requireAuth()) return;
  const t = profilePartsV36((label, action) => `<button class="btn ghost block" onclick="${action}">${label}</button>`);
  const group = [...t.content.querySelectorAll('.profile-group')].find(
    g => g.querySelector('summary').dataset.profileGroup === '⚙️ Настройки и безопасность'
  );
  modal({
    title: '⚙️ Настройки',
    body: `<section data-workspace-private>${(() => {
      const grid = group?.querySelector('.profile-menu-grid');
      grid?.querySelector('[onclick="openPhoneVerification()"]')?.remove();
      return grid?.outerHTML || '';
    })()}<button class="btn ghost block" onclick="openCommunicationV40()">${uiIcon('phone')}Связь и приватность</button>${(() => {
      /* CL2-UX-08: «Удалить аккаунт» — отдельным разделом «Аккаунт» в конце настроек. */ const acc = [
        ...t.content.querySelectorAll('.profile-group')
      ]
        .find(g => g.querySelector('summary').dataset.profileGroup === 'Аккаунт')
        ?.querySelector('.profile-menu-grid');
      return acc
        ? `<section class="settings-account-v157" aria-label="Аккаунт"><h3>Аккаунт</h3>${acc.outerHTML}</section>`
        : '';
    })()}${t.content.querySelector('.profile-footer')?.outerHTML || ''}${t.content.querySelector('[data-last-login-v164]')?.outerHTML || ''}</section>`
  });
}
function simplifyWishFormV36(form) {
  if (form.querySelector('#wishAdvancedV36')) return;
  const basic = ['title', 'city', 'budget'].map(name => form.elements[name]?.closest('label')),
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
function dealActionsV36(s) {
  const a = [];
  if (['completed', 'cancelled'].includes(s.stage)) return a;
  if (s.stage === 'selected' && !(s.is_buyer ? s.buyer_agreed : s.seller_agreed))
    a.push(['agree', 'Подтвердить согласованные условия']);
  if (!s.is_buyer && s.stage === 'agreed')
    a.push(
      ...(s.service
        ? [['started', 'Работа начата']]
        : [
            ['ready', 'Готов к передаче'],
            ['shipped', 'Товар отправлен']
          ])
    );
  if (!s.is_buyer && !s.service && s.stage === 'ready') a.push(['shipped', 'Товар отправлен']);
  if (!s.is_buyer && s.service && s.stage === 'started') a.push(['work_done', 'Работа выполнена']);
  if (s.is_buyer && ((!s.service && ['ready', 'shipped'].includes(s.stage)) || (s.service && s.stage === 'work_done')))
    a.push(['received', s.service ? 'Работа принята — завершить сделку' : 'Получил — завершить сделку']);
  if (s.is_buyer && s.stage === 'received') a.push(['complete', 'Завершить сделку']);
  return a;
}
function dealMarkupV36(s) {
  const review = reviews.find(r => r.deal_id === s.deal_id),
    actions = dealActionsV36(s);
  let primary = actions[0];
  let main = primary
    ? `<button class="btn block" onclick="updateDealFlow('${s.deal_id}','${primary[0]}',${Number(s.revision)},this)">${primary[1]}</button>`
    : s.is_buyer && s.stage === 'completed' && !review
      ? `<button class="btn block" onclick="openReview('${s.deal_id}')">${uiIcon('star')}Оставить отзыв продавцу</button>`
      : !['completed', 'cancelled'].includes(s.stage)
        ? `<p class="small muted">Ожидаем действие второго участника. При необходимости уточни детали в чате.</p><button class="btn block" onclick="openChat('${s.offer_id}')">Написать участнику сделки</button>`
        : '<p class="small muted">История и подробности сделки сохранены ниже.</p>';
  return `<h3>${esc(s.title || 'Сделка')}</h3><div data-growth-deal-extras></div><span class="chip ${s.stage === 'cancelled' ? '' : 'green'}">${esc(dealStageLabels[s.stage] || s.stage)}</span>${s.stage === 'selected' ? `<p class="small">Покупатель ${s.buyer_agreed ? '✓ согласовал' : 'ещё не подтвердил'} условия · продавец ${s.seller_agreed ? '✓ согласовал' : 'ещё не подтвердил'}.</p>` : ''}${s.cancel_reason ? `<p class="notice qa-text">Причина отмены: ${esc(s.cancel_reason)}</p>` : ''}<section class="deal-next-v36"><b>Следующий шаг</b>${main}</section><details class="deal-more-v36"><summary>Все действия и подробности</summary><div class="workspace-actions">${actions.map(([step, label], i) => `<button class="btn ghost block" data-secondary-step-v36 ${i === 0 ? 'hidden' : ''} onclick="updateDealFlow('${s.deal_id}','${step}',${Number(s.revision)},this)">${label}</button>`).join('')}<button class="btn ghost" onclick="openDealScheduleV32('${s.deal_id}')">${uiIcon('calendar')}Дата передачи или выполнения</button><button class="btn ghost" onclick="openDealProtection('${s.deal_id}')">Спор по сделке · доказательства и претензия</button>${!s.is_buyer && s.stage === 'completed' ? `<button class="btn ghost" onclick="openBuyerReview('${s.deal_id}')">Оставить отзыв покупателю</button>` : ''}<button class="btn ghost block" onclick="openChat('${s.offer_id}')">Переписка по сделке</button><button class="btn ghost block" onclick="openDealFlow('${s.deal_id}')">Обновить этап</button>${!['completed', 'cancelled'].includes(s.stage) ? `<button class="btn warn block" onclick="openDealCancellation('${s.deal_id}',${Number(s.revision)})">Отменить сделку с причиной</button>` : ''}</div></details>${review ? `<p>Твой отзыв: ${'★'.repeat(Math.max(1, Math.min(5, Number(review.rating) || 1)))}</p>` : ''}<details class="deal-history-v36"><summary>История сделки</summary><ol class="deal-timeline">${(s.events || []).map(e => `<li><b>${esc(dealStageLabels[e.stage] || e.stage)}</b><p class="small muted">${e.actor === 'buyer' ? 'Покупатель' : 'Продавец'} · ${esc(new Date(e.created_at).toLocaleString('ru-RU'))}</p>${e.note ? `<p class="qa-text">${esc(e.note)}</p>` : ''}</li>`).join('') || '<li>Сделка создана до включения истории этапов.</li>'}</ol></details>`;
}
async function refreshDealNextV36(s, host) {
  host.dataset.flowRevision = String(s.revision);
  /* ГИММИ 158 (AUDIT-031): этап на экране — для сверки со сводкой статусов */ host.dataset.flowStage = String(
    s.stage || ''
  );
  host.dataset.flowAgreed = Boolean(s.buyer_agreed) + '|' + Boolean(s.seller_agreed);
  if (['received', 'completed', 'cancelled'].includes(s.stage)) return;
  const stamp = accountStampV29();
  try {
    const d = await guidanceRpcV32('get', { deal_id: s.deal_id });
    if (
      !accountCurrentV29(stamp) ||
      !host.isConnected ||
      host.dataset.flowRevision !== String(s.revision) ||
      !d.active ||
      !d.proposal_at ||
      d.own_proposal === true ||
      Date.parse(d.proposal_at) <= Date.now()
    )
      return;
    host.querySelector('.deal-next-v36').innerHTML =
      `<b>Следующий шаг</b><p class="small">Вторая сторона предложила дату. Проверь её перед подтверждением.</p><button class="btn block" onclick="openDealScheduleV32('${s.deal_id}')">Подтвердить дату или предложить другую</button>`;
    host.querySelectorAll('[data-secondary-step-v36]').forEach(n => (n.hidden = false));
  } catch {
    /* The known workflow remains available if date information cannot be refreshed. */
  }
}
function noticeNeedsReplyV36(n) {
  return (
    !n.read_at &&
    (n.qa_event === 'question_asked' ||
      n.request_event === 'request_expired' ||
      n.request_event === 'request_expiring' ||
      ['auction_ended_buyer', 'auction_choice_reminder'].includes(n.auction_event) ||
      /^Новое сообщение/.test(n.title || '') ||
      [
        'Новое сообщение',
        'Новое предложение',
        'Новое предложение по твоему желанию',
        'Срок сделки · предложена дата'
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
async function openNotificationsV36() {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  if (stamp !== noticeStampV36) {
    noticeStampV36 = stamp;
    noticeTabV36 = 'reply';
  }
  modal({
    title: '🔔 Уведомления',
    body: '<section id="noticePanelV36" data-workspace-private>Загружаем события…</section>'
  });
  const host = $('noticePanelV36');
  try {
    await loadNotifications();
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    {
      const groups = noticeGroupsV36(notifications);
      if (noticeTabV36 === 'reply' && !groups.some(g => g.needs)) noticeTabV36 = 'other';
      else if (noticeTabV36 === 'other' && groups.length && groups.every(g => g.needs)) noticeTabV36 = 'reply';
    }
    renderNotificationsV36();
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p><button class="btn ghost block" onclick="openNotifications()">Повторить</button>`;
  }
}
function setNoticeTabV36(tab) {
  if (!['reply', 'other'].includes(tab)) return;
  noticeTabV36 = tab;
  renderNotificationsV36();
}
function renderNotificationsV36() {
  const host = $('noticePanelV36');
  if (!host) return;
  const groups = noticeGroupsV36(notifications),
    reply = groups.filter(g => g.needs),
    other = groups.filter(g => !g.needs);
  const shown = noticeTabV36 === 'reply' ? reply : other;
  host.innerHTML = `<div class="notice-tabs-v36" role="group" aria-label="Тип уведомлений"><button class="btn ${noticeTabV36 === 'reply' ? '' : 'ghost'}" onclick="setNoticeTabV36('reply')" aria-pressed="${noticeTabV36 === 'reply'}">Нужен ответ (${reply.length})</button><button class="btn ${noticeTabV36 === 'other' ? '' : 'ghost'}" onclick="setNoticeTabV36('other')" aria-pressed="${noticeTabV36 === 'other'}">Остальные (${other.length})</button></div><p class="small muted">В первой вкладке — непрочитанные вопросы, сообщения, предложения и события, требующие проверки. События одного желания собраны вместе. Показаны последние 50 событий.</p><button class="btn ghost block" onclick="markAllRead()">Отметить всё прочитанным</button><div id="notificationsList">${
    shown
      .map(g => {
        const r = requests.find(r => r.id === g.rid),
          title = r?.title || g.rows[0].title;
        return `<details class="notice-group-v36" ${g.rows.length === 1 ? 'open' : ''}><summary>${esc(title)} <span class="chip">${gimmiCore.plural(g.rows.length, 'событие', 'события', 'событий')}</span></summary>${g.rows.map(n => `<article class="card notif ${n.read_at ? 'read' : ''}"><b>${esc(n.title)}</b><p class="small muted">${esc(n.body)} · ${esc(new Date(n.created_at).toLocaleString('ru-RU'))}</p>${notificationActionMarkup(n)}</article>`).join('')}</details>`;
      })
      .join('') || '<p class="empty">В этом разделе событий нет.</p>'
  }</div><button class="btn ghost block" onclick="openSavedSearches()">${uiIcon('bookmark')}Сохранённые поиски</button><p class="small muted">Уведомления обновляются внутри сайта. Это не push-уведомления.</p>`;
}
const tariffPresetsV36 = {
  start: { title: 'Начинаю продавать', codes: ['demand', 'monitor'] },
  shop: { title: 'У меня магазин', codes: ['integration', 'store', 'monitor'] },
  team: { title: 'Работаем командой', codes: ['integration', 'store', 'team', 'api'] }
};
function tariffPresetsMarkupV36(catalog) {
  return `<section class="tariff-presets-v36"><h3>Начни с готового набора</h3><p class="small muted">Кнопка заменит текущий выбор инструментов. Состав можно изменить; заявка и оплата не отправляются автоматически.</p><div class="preset-grid-v36">${Object.entries(
    tariffPresetsV36
  )
    .map(([key, p]) => {
      const q = tariffSummaryV35(catalog, Object.fromEntries(p.codes.map(c => [c, 1])));
      return `<button type="button" class="preset-card-v36" onclick="applyTariffPresetV36('${key}')"><b>${esc(p.title)}</b><small>${p.codes.map(code => esc(catalog.find(c => c.code === code)?.title || code)).join(' · ')}</small><span>${q.ready ? money(q.exact / 100) : tariffRangeV35(q.monthlyMin, q.monthlyMax, q.monthlyOpen)} / 30 дней${q.ready ? '' : ' · ориентир'}</span></button>`;
    })
    .join('')}</div><div id="tariffPresetUndoV36"></div></section>`;
}
function applyTariffPresetV36(key) {
  const p = tariffPresetsV36[key],
    form = $('tariffFormV35');
  if (!p || !form || !tariffStateV35 || !accountCurrentV29(tariffStateV35.stamp)) return;
  readTariffFormV35();
  tariffUndoV36 = { stamp: tariffStateV35.stamp, items: { ...tariffStateV35.items } };
  for (const pick of form.querySelectorAll('[name=pick]')) pick.checked = p.codes.includes(pick.value);
  readTariffFormV35();
  $('tariffPresetUndoV36').innerHTML =
    '<button type="button" class="mini-link" onclick="undoTariffPresetV36()">Вернуть предыдущий выбор</button>';
}
function undoTariffPresetV36() {
  if (!tariffUndoV36 || !tariffStateV35 || tariffUndoV36.stamp !== tariffStateV35.stamp) return;
  const form = $('tariffFormV35');
  if (!form) return;
  for (const pick of form.querySelectorAll('[name=pick]')) {
    pick.checked = !!tariffUndoV36.items[pick.value];
    const qty = form.querySelector('[data-qty="' + pick.value + '"]');
    if (qty && pick.checked) qty.value = tariffUndoV36.items[pick.value];
  }
  readTariffFormV35();
  tariffUndoV36 = null;
  $('tariffPresetUndoV36').innerHTML = '';
}
function tariffSelectionV36(state) {
  return `<ul class="small">${state.catalog
    .filter(c => state.items[c.code])
    .map(c => `<li>${esc(c.title)}${Number(state.items[c.code]) > 1 ? ' × ' + Number(state.items[c.code]) : ''}</li>`)
    .join('')}</ul>`;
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
  return `<button type="button" class="chat-refresh-compact-v36" aria-label="Обновить сообщения" title="Обновить сообщения" onclick="refreshChatCompactV36('${kind}','${id}',this)"><span aria-hidden="true">↻</span></button>`;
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
