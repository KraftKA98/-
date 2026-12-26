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
    ['🛍️ Покупки', '👥 Сообщества и интересы', '🛡️ Управление'].includes(
      g.querySelector('summary').dataset.profileGroup
    )
  );
  return `<div class="profile-shortcuts">${btn('Поддержка', 'openSupportV30()')}${btn('🏪 Кабинет продавца', 'openSellerCabinetV36()')}${btn('⚙️ Настройки', 'openProfileSettingsV36()')}</div><details class="profile-more-v36"><summary>Покупки, общение и другие возможности</summary>${rest.map(g => g.outerHTML).join('')}</details>`;
}
function openSellerCabinetV36() {
  if (!requireAuth()) return;
  const t = profilePartsV36((label, action) => `<button class="btn ghost block" data-on-click="${action}">${label}</button>`),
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
/* Новый аудит, п. 421: настройки — один список с состояниями и переключателями (settings-v164.js, по требованию).
   Пока список загружается, окно уже открыто и держит место заглушкой. Прежние пять обёрток этой функции (защита входа,
   «Что видно без входа», юрлица, проверка подключения, «О приложении») убраны: их строки стоят в самом списке. */
function openProfileSettingsV36() {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  enterViewV50('settings', () => openProfileSettingsV36());
  modal({ title: 'Настройки', body: '<section data-workspace-private data-settings-wait-v164><p class="loader"></p><p class="loader"></p><p class="loader"></p></section>' });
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
gimmiCore.hooks.on('notices:settings', ({ row }) => row?.closest('details')?.insertAdjacentHTML('beforeend', '<button type="button" class="g-link" data-action="settings-open">Все настройки</button>'), { module: 'clarity-v36' });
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
  /* Новый аудит, пп. 451 и 452: отметку продавца ждать не нужно; свой открытый спор закрывается вместе со сделкой. */
  if (s.is_buyer && (s.service ? ['started', 'work_done', 'received'] : ['agreed', 'ready', 'shipped', 'received']).includes(s.stage))
    a.push(
      s.case?.mine
        ? ['settle', 'Вопрос решён, завершить']
        : ['received', s.service ? 'Работа принята — завершить сделку' : 'Получил — завершить сделку']
    );
  return a;
}
function dealMarkupV36(s) {
  const review = reviews.find(r => r.deal_id === s.deal_id),
    actions = dealActionsV36(s);
  let primary = actions[0];
  let main = primary
    ? `<button class="btn block" data-on-click="updateDealFlow('${s.deal_id}','${primary[0]}',${Number(s.revision)},this)">${primary[1]}</button>`
    : s.is_buyer && s.stage === 'completed' && !review
      ? `<button class="btn block" data-on-click="openReview('${s.deal_id}')">${uiIcon('star')}Оставить отзыв продавцу</button>`
      : s.is_buyer && s.stage === 'cancelled' && s.can_review && !review
        ? `<p class="small muted">Сделка не состоялась. Расскажи, что произошло: отзыв с пометкой «Сделка не состоялась» увидят другие покупатели, а продавец сможет ответить.</p><button type="button" class="btn block" data-action="review-failed" data-deal="${esc(s.deal_id)}">${uiIcon('star')}Рассказать, что пошло не так</button>`
        : !['completed', 'cancelled'].includes(s.stage)
          ? `<p class="small muted">Ожидаем действие второго участника. При необходимости уточни детали в чате.</p><button class="btn block" data-on-click="openChat('${s.offer_id}')">Написать участнику сделки</button>`
          : '<p class="small muted">История и подробности сделки сохранены ниже.</p>';
  // 164.3.79 (п. 256): «поделись, как купил».
  if (s.is_buyer && s.stage === 'completed')
    main +=
      '<button type="button" class="btn ghost block" data-action="share-bought-v164">Рассказать, как получилось купить</button>';
  main = window.gimmiDealRules?.next(s, main) || main; // новый аудит, пп. 450–477: отмена, спор, закрытое общение
  return `<h3>${esc(s.title || 'Сделка')}</h3><div data-growth-deal-extras></div><span class="chip ${s.stage === 'cancelled' ? '' : 'green'}">${esc(dealStageLabels[s.stage] || s.stage)}</span>${s.stage === 'selected' ? `<p class="small">Покупатель ${s.buyer_agreed ? '✓ согласовал' : 'ещё не подтвердил'} условия · продавец ${s.seller_agreed ? '✓ согласовал' : 'ещё не подтвердил'}.</p>` : ''}${s.cancel_reason ? `<p class="notice qa-text">Причина отмены: ${esc(s.cancel_reason)}</p>` : ''}<section class="deal-next-v36"><b>Следующий шаг</b>${main}</section><details class="deal-more-v36"><summary>Все действия и подробности</summary><div class="workspace-actions">${actions.map(([step, label], i) => `<button class="btn ghost block" data-secondary-step-v36 ${i === 0 ? 'hidden' : ''} data-on-click="updateDealFlow('${s.deal_id}','${step}',${Number(s.revision)},this)">${label}</button>`).join('')}<button class="btn ghost" data-on-click="openDealScheduleV32('${s.deal_id}')">${uiIcon('calendar')}Дата передачи или выполнения</button><button class="btn ghost" data-on-click="openDealProtection('${s.deal_id}')">Спор по сделке · доказательства и претензия</button>${!s.is_buyer && s.stage === 'completed' ? `<button class="btn ghost" data-on-click="openBuyerReview('${s.deal_id}')">Оставить отзыв покупателю</button>` : ''}<button class="btn ghost block" data-on-click="openChat('${s.offer_id}')">Переписка по сделке</button><button class="btn ghost block" data-on-click="openDealFlow('${s.deal_id}')">Обновить этап</button>${!s.case && !['received', 'completed', 'cancelled'].includes(s.stage) ? `<button class="btn warn block" data-on-click="openDealCancellation('${s.deal_id}',${Number(s.revision)})">Отменить сделку с причиной</button>` : ''}</div></details>${review ? `<p>Твой отзыв: ${'★'.repeat(Math.max(1, Math.min(5, Number(review.rating) || 1)))}</p>` : ''}<details class="deal-history-v36"><summary>История сделки</summary><ol class="deal-timeline">${(s.events || []).map(e => `<li><b>${esc(dealStageLabels[e.stage] || e.stage)}</b><p class="small muted">${e.actor === 'buyer' ? 'Покупатель' : 'Продавец'} · ${esc(new Date(e.created_at).toLocaleString('ru-RU'))}</p>${e.note ? `<p class="qa-text">${esc(e.note)}</p>` : ''}</li>`).join('') || '<li>Сделка создана до включения истории этапов.</li>'}</ol></details>`;
}
async function refreshDealNextV36(s, host) {
  host.dataset.flowRevision = String(s.revision);
  /* ГИММИ 158 (AUDIT-031): этап на экране — для сверки со сводкой статусов */ host.dataset.flowStage = String(
    s.stage || ''
  );
  host.dataset.flowAgreed = Boolean(s.buyer_agreed) + '|' + Boolean(s.seller_agreed);
  if (window.gimmiDealRules?.place(s, host) || ['received', 'completed', 'cancelled'].includes(s.stage)) return;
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
      `<b>Следующий шаг</b><p class="small">Вторая сторона предложила дату. Проверь её перед подтверждением.</p><button class="btn block" data-on-click="openDealScheduleV32('${s.deal_id}')">Подтвердить дату или предложить другую</button>`;
    host.querySelectorAll('[data-secondary-step-v36]').forEach(n => (n.hidden = false));
  } catch {
    /* The known workflow remains available if date information cannot be refreshed. */
  }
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
async function openNotificationsV36() {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  modal({
    title: '🔔 Уведомления',
    body: '<section id="noticePanelV36" data-workspace-private>Загружаем события…</section>'
  });
  gimmiCore.hooks.run('notices:opened'); // блок «Настройки уведомлений» дописывает push-v67.js
  const host = $('noticePanelV36');
  try {
    await loadNotifications();
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    renderNotificationsV36();
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p><button class="btn ghost block" data-on-click="openNotifications()">Повторить</button>`;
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
  return `<button type="button" class="chat-refresh-compact-v36" aria-label="Обновить сообщения" title="Обновить сообщения" data-on-click="refreshChatCompactV36('${kind}','${id}',this)"><span aria-hidden="true">↻</span></button>`;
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
