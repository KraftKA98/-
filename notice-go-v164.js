/* ГИММИ 164 (новый аудит, пп. 475, 473): куда ведёт уведомление.
   Запись помнит вид (kind) и номер объекта (ref). Здесь одна таблица «вид → подпись кнопки → экран»: по ней рисуется
   кнопка в колокольчике и по ней же открывается экран после нажатия на уведомление в телефоне (ux-v138.js).
   Вид без строки не проходит сборку: сторож notice_kinds_v164_test.mjs сверяет таблицу с видами в миграциях.
   Прежние записи без вида открываются как раньше (auction-notifications.js). Файл загружается по требованию. */
(() => {
  'use strict';
  const H = gimmiCore.html, UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  /* Инструменты панели — файл по требованию: из уведомления их зовут раньше, чем панель открывали (аудит 119, п. 846). */
  const admin = async section => {
    await lazyScriptV138('admin-tools-v138.js');
    navigate('admin');
    adminSwitchSection(section);
  };
  /* Встреча могла быть удалена или закрыта: сначала проверяем, потом открываем. */
  const meet = async n => { await gimmiCore.rpc('gimi_meet_get_v101', { p_id: n.ref }); return gimiMeetV101.open(n.ref); };
  const KINDS = {
    meet: ['Открыть встречу', meet, 1],
    seat: ['Занять место', meet, 1],
    /* п. 479: бесплатную встречу перенесли — ответ одним нажатием */
    moved: ['Открыть встречу', meet, 1, ['Иду', 'Не смогу'], (n, yes) => [yes ? 'stay' : 'decline', { id: n.ref }], 'gimi_meet_v101'],
    crowd: ['Открыть группу', n => (n.ref ? openCrowdV43(n.ref) : navigate('crowd'))],
    pro: ['Открыть тарифы', () => openProPlansV19()],
    repeat: ['Повторить покупку', () => openRecurringPurchases()],
    oldwish: ['Открыть мои желания', () => navigate('activity')],
    oldchat: ['Открыть переписку', () => navigate('inbox')],
    name: ['Открыть профиль', () => openEditProfile()],
    repute: ['Открыть профиль', () => showSeller(user.id)],
    biz: ['Открыть обмен', () => gimmiBizV151.openIntegrations()],
    network: ['Открыть приглашение', () => openNetworkHub()],
    tickets: ['Открыть обращения', () => openSupportV30(true)],
    cases: ['Открыть споры', () => openCaseQueue()],
    appeals: ['Открыть обжалования', async () => {
      await admin('reports');
      (await gimmiCore.lazy('safety-admin-v151.js', () => window.gimmiSafetyAdminV151)).show('appeals');
    }], // аудит 119, п. 846
    report: ['Разобрать жалобу', () => admin('reports')],
    verify: ['Открыть заявки на проверку', () => admin('verification')],
    consent: ['Открыть панель', () => navigate('admin')],
    owner: ['Открыть панель владельца', () => navigate('owner')],
    ops: ['Открыть панель владельца', () => navigate('owner')],
    verified: ['Открыть проверку', () => openBusinessVerification()],
    plan: ['Открыть тарифы', () => openBusinessPlans()],
    invite: ['Открыть приглашения', () => openBusinessHub(), 0, ['Принять', 'Отказаться'], (n, yes) => ['team_accept', { shop_id: n.ref, accept: yes }]],
    team: ['Открыть команду', n => (n.ref ? openShopTeam(n.ref) : openBusinessHub())],
    contact: ['Открыть запросы магазинов', () => openContactInbox(), 0, ['Показать', 'Не показывать'], (n, yes) => ['contact_review', { shop_id: n.ref, request_id: n.request_id, approve: yes }]],
    lead: ['Открыть заявки', n => openQualifiedLeads(n.ref)],
    task: ['Открыть задачи', n => openShopTasks(n.ref)],
    comment: ['Открыть комментарии', n => openSocialDiscussion('wish', n.request_id)],
    post: ['Открыть комментарии', n => openSocialDiscussion('post', n.ref)],
    unlisted: ['Открыть предложение', n => openOwnOffer(n.ref)],
    reported: ['Посмотреть жалобу', n => complaint(n.ref)],
    replied: ['Открыть отзыв', n => myReview(n.ref)]
  };
  /* Виды, которым нужен номер объекта: без него вести некуда. */
  const NEEDS = { meet: 'ref', seat: 'ref', moved: 'ref', lead: 'ref', task: 'ref', post: 'ref', reported: 'ref', replied: 'ref', comment: 'request_id' };
  const gone = new Set();
  const find = id => notifications.find(x => x.id === id);

  /* п. 473: состояние своей жалобы словами — в уведомлении и в окне жалобы вместо отказа «уже отправлена». */
  const STATES = { new: 'ждёт проверки модератором', resolved: 'рассмотрена, меры приняты', dismissed: 'рассмотрена, нарушения не нашли' };
  const reportState = r => `Жалоба отправлена ${gimmiCore.ago(r.created_at, { clock: true })} — ${STATES[r.status] || 'ждёт проверки модератором'}${r.reviewed_at ? ' (' + gimmiCore.ago(r.reviewed_at, { clock: true }) + ')' : ''}.`;
  const complaint = id =>
    growthView(
      'Твоя жалоба',
      async () => {
        const { data, error } = await db.from('hochu_reports').select('status,created_at,reviewed_at').eq('id', id).eq('reporter_id', user.id).maybeSingle();
        if (error) throw error;
        return data;
      },
      r => (r ? H`<p>${reportState(r)}</p><p class="small muted">Имя того, на кого ты жаловался, и принятые меры мы не раскрываем.</p>` : '<p class="empty">Жалоба уже удалена.</p>')
    );

  /* Аудит 119, п. 832: желание скрыл или вернул модератор — своё предложение в «Архиве» или «В работе». */
  const openOwnOffer = async id => {
    await window.gimiStatesV121.refresh();
    const o = offers.find(x => x.id === id);
    navigate('activity');
    setActivityV34('offers');
    if (o && archiveOfferV34(o)) setArchiveV34(true);
  };

  /* Аудит 119, п. 827: свой отзыв вместе с ответом продавца. */
  const myReview = id =>
    growthView(
      'Твой отзыв',
      async () => {
        const { data, error } = await db.from('seller_reviews').select('seller_id,rating,comment,created_at').eq('id', id).eq('buyer_id', user.id).maybeSingle();
        if (error) throw error;
        if (!data) return null;
        const [more, view] = await Promise.all([db.rpc('gimmi_review_extras', { p_seller: data.seller_id }), gimmiCore.lazy('review-reply-v164.js', () => window.gimmiReviewReplyV164)]);
        if (more.error) throw more.error;
        const reply = more.data?.replies?.find(a => a.review_id === id);
        return { ...data, reply: reply ? view.block(reply) : '' };
      },
      r => (r ? H`<div class="trust-review"><b>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</b> <span class="small muted">${gimmiCore.day(r.created_at)}</span><p>${r.comment || 'Без комментария'}</p>${r.reply}</div>
        <button type="button" class="btn ghost block" data-on-click="showSeller('${r.seller_id}')">Страница продавца</button>` : '<p class="empty">Отзыв уже удалён.</p>')
    );

  function markup(n) {
    const row = KINDS[n.kind];
    if (!row || gone.has(n.id) || (NEEDS[n.kind] && !UUID.test(n[NEEDS[n.kind]] || '')))
      return gone.has(n.id) ? '<span class="small muted">Уже неактуально</span>' : n.request_id ? H`<button class="btn ghost" data-action="notice-go" data-id="${n.id}">Открыть желание</button>` + '' : '';
    return (
      (row[3] && !n.read_at && UUID.test(n.ref || '')
        ? H`<button class="btn" data-action="notice-answer" data-id="${n.id}" data-yes="1">${row[3][0]}</button><button class="btn ghost" data-action="notice-answer" data-id="${n.id}">${row[3][1]}</button>`
        : H`<button class="btn ghost" data-action="notice-go" data-id="${n.id}">${row[0]}</button>`) + ''
    );
  }
  /* Кнопки, нарисованные до загрузки этого файла. */
  function paint() {
    for (const el of document.querySelectorAll('[data-notice-go]')) {
      const n = find(el.dataset.noticeGo);
      if (n) el.outerHTML = markup(n);
    }
  }
  /* Запись погашена — список в открытом окне уведомлений рисуем заново: кнопка меняется сразу. */
  const redraw = () => document.getElementById('noticePanelV36') && renderNotificationsV36();
  const read = n => markAuctionNoticeRead(n.id, user.id).then(redraw, e => gimmiCore.report('notice-read', 'notice-go-v164', e));
  async function open(n) {
    const row = KINDS[n.kind];
    if (!row || !user || (NEEDS[n.kind] && !UUID.test(n[NEEDS[n.kind]] || ''))) return n.request_id && user ? goToMatchedRequest(n.request_id, n.id) : openNotificationsV36();
    try {
      if (row[2]) await row[1](n);
      else {
        closeModal();
        await row[1](n);
      }
      if (!n.read_at) await read(n);
    } catch (e) {
      /* Объекта больше нет (встречу удалили): говорим прямо и гасим запись. */
      /* Сбой сети — не повод гасить запись: «неактуально» говорим только на отказ самого сервера. */
      if (!row[2] || !/^P0/.test(e?.code || '')) return (gimmiCore.report('notice-go', 'notice-go-v164', e), toast('Не получилось открыть. Попробуй ещё раз'));
      gone.add(n.id);
      toast('Уже неактуально');
      if (n.read_at) redraw();
      else await read(n);
    }
  }
  gimmiCore.actions.on('notice-go', el => {
    const n = find(el.dataset.id);
    if (n) return open(n);
  });
  gimmiCore.actions.on('notice-answer', async el => {
    const n = find(el.dataset.id), yes = !!el.dataset.yes;
    if (!n || !user) return;
    for (const b of el.parentElement.querySelectorAll('[data-action="notice-answer"]')) b.disabled = true;
    try {
      const { error } = await db.rpc(KINDS[n.kind][5] || 'hochu_social_v27', (([p_action, p_data]) => ({ p_action, p_data }))(KINDS[n.kind][4](n, yes)));
      if (error) throw error;
      toast(n.kind === 'moved' ? (yes ? 'Ты идёшь — место за тобой' : 'Место освобождено') : n.kind === 'invite' ? (yes ? 'Ты в команде магазина' : 'Приглашение отклонено') : yes ? 'Магазин увидит твой контакт' : 'Магазин не увидит твои контакты');
      await read(n);
    } catch (e) {
      gimmiCore.report('notice-answer', 'notice-go-v164', e);
      toast(gimmiCore.humanError(e));
      for (const b of el.parentElement.querySelectorAll('[data-action="notice-answer"]')) b.disabled = false;
    }
  });
  window.gimmiNoticeGo = { KINDS, markup, paint, open, reportState };
  paint();
})();
