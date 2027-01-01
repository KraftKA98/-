/* ГИММИ 164 (новый аудит, пп. 469, 476, 503, 406): список «Нужно сделать» на экране «Мои дела».
   Какие дела есть и сколько их — считает tasks-v164.js (код кабинета, нужен сразу после входа). Здесь — только вид списка,
   поэтому файл загружается при первом входе на «Мои дела»:
   • п. 469 — строка дела: фото вещи (нет фото — рисунок раздела), короткий вопрос, название вещи, справа ответ.
     Простой ответ («Подходит» на дату) выполняется на месте, пять секунд его можно вернуть; «Да» о получении открывает
     подтверждение; нажатие на строку открывает прежний экран. Необратимое одним нажатием из списка не выполняется;
   • п. 476 — «Продавец просит 41 000 ₽ вместо 38 000 ₽ — согласиться?» и «Покупатель открыл спор — ответь»;
   • п. 503 — задача сотрудника магазина: что сделать, какой товар, какой магазин;
   • пп. 406, 689 — над списком дела свёрнуты в одну строку «Нужно сделать · 24»; раскрываются нажатием, из уведомлений — сразу. */
(() => {
  'use strict';
  const SHOWN = 2, WAIT = 5000, { esc } = gimmiCore;
  let view = null, unfolded = false, pending = null;

  gimmiCore.style('tasks-list-v164', `
.attention-v53 .task-v164{display:flex;align-items:center;gap:var(--g-space-2);padding:var(--g-space-2) 0;border-top:1px solid var(--g-line)}
.attention-v53 .task-v164:first-of-type{margin-top:var(--g-space-2)}
.task-main-v164{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:var(--g-space-3);min-height:48px;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.task-pic-v164{position:relative;flex:none;width:44px;height:44px;display:grid;place-items:center;border-radius:var(--g-radius-sm);background:var(--g-surface);color:var(--g-green);overflow:hidden}
.task-pic-v164>svg,.task-pic-v164>.ui-icon{width:26px;height:26px;margin:0}
.task-pic-v164>.ui-icon svg{width:100%;height:100%}
.task-pic-v164>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.task-text-v164{min-width:0;display:grid;gap:2px}
.task-text-v164>strong{font-size:var(--fs-14);font-weight:600;line-height:1.3;overflow-wrap:anywhere}
.task-text-v164>.muted{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.task-act-v164{flex:none;display:flex;align-items:center;gap:var(--g-space-1);max-width:46%}
.task-act-v164 .btn{min-height:44px;padding:var(--g-space-2) var(--g-space-3);font-size:var(--fs-14);white-space:normal}
.task-fold-v164{display:flex;align-items:center;gap:var(--g-space-3);width:100%;min-height:44px;padding:0;border:0;background:none;color:inherit;font:inherit;font-weight:600;text-align:left;cursor:pointer}
.task-fold-v164::after{content:"";flex:none;width:9px;height:9px;margin:0 var(--g-space-1) 4px auto;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg)}
.task-fold-v164[aria-expanded=true]::after{margin-bottom:-4px;transform:rotate(225deg)}
.attention-v53:has(>.task-fold-v164[aria-expanded=false]){padding-block:0}`, 'screens');

  /* ---------- Что написать в строке ---------- */
  const day = at => {
    const d = new Date(at), now = new Date(), near = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const date = d.toDateString() === now.toDateString() ? 'сегодня' : d.toDateString() === near.toDateString() ? 'завтра'
      : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    return date + ', ' + time;
  };
  const STAFF = { ready: 'Подготовить заказ', started: 'Начать работу', shipped: 'Выдать заказ', work_done: 'Отметить, что работа выполнена' };
  /* вид дела → [вопрос, ответ] */
  const ACTION = {
    chat: () => ['Новое сообщение в личном чате', 'Ответить'],
    date: x => ['Дата: ' + day(x.at), 'Подходит'],
    agree: () => ['Условия сделки: всё верно?', 'Проверить'],
    handover: () => ['Заказ передан или работа начата?', 'Отметить'],
    work_done: () => ['Работа выполнена?', 'Отметить'],
    receive: () => ['Заказ получен?', 'Да'],
    complete: () => ['Завершить сделку?', 'Завершить'],
    case: x => [x.info?.mine ? 'Твой спор открыт' : (x.info?.by === 'seller' ? 'Продавец' : 'Покупатель') + ' открыл спор — ответь', x.info?.mine ? 'Открыть' : 'Ответить'],
    due: () => ['Согласованный срок наступил', 'Проверить'],
    terms: x => [Number(x.info?.new) !== Number(x.info?.old)
      ? `Продавец просит ${money(Number(x.info.new))} вместо ${money(Number(x.info.old))} — согласиться?` : 'Продавец просит изменить условия — согласиться?', 'Проверить'],
    staff: x => [STAFF[x.info?.step] || 'Задача по сделке магазина', 'Открыть'],
    /* пп. 479, 480: встречу перенесли; место из резерва ждёт до срока */
    moved: x => ['Встречу перенесли на ' + day(x.at) + ' — ты идёшь?', 'Иду'],
    seat: x => ['Место за тобой до ' + day(x.info?.until), 'Занять'],
    /* аудит 116, пп. 671, 674: совместная покупка ждёт ответа участника или нажатия продавца */
    crowd: x => [`Берёшь за ${money(x.info?.price)}? Ответь до ${day(x.at)}`, 'Подтверждаю'],
    crowdopen: x => [`Набралось ${x.info?.have} из ${x.info?.min} — открой подтверждение`, 'Открыть']
  };
  const wishOf = x => {
    const n = x.notice, offer = x.source === 'msg' ? x.id : n?.offer_id;
    const id = x.request_id || x.wish || n?.request_id || (offer && offers.find(o => o.id === offer)?.request_id);
    return id ? requests.find(r => r.id === id) : null;
  };
  function face(x) {
    const r = wishOf(x), n = x.notice;
    if (x.source === 'action') {
      const [q, a] = ACTION[x.kind](x);
      return { q, a, sub: x.kind === 'staff' && x.info?.shop ? x.title + ' · ' + x.info.shop : x.kind === 'chat' ? '' : x.title };
    }
    if (x.source === 'call') return { q: 'Пропущенный звонок', sub: x.title, a: 'Перезвонить' };
    if (x.source === 'msg') return { q: 'Новое сообщение', sub: r?.title || 'Переписка по предложению', a: 'Ответить' };
    if (x.source === 'fix') return { q: 'Желание скрыто — исправь или возрази', sub: r?.title, a: 'Открыть' };
    if (x.wish) return { q: x.label, sub: x.title, a: 'Сравнить' };
    /* «Новое сообщение по сделке» (сотруднику магазина) открывает своя кнопка уведомления */
    if (/^Новое сообщение/.test(n.title)) return { q: n.title, sub: r?.title || n.subject || n.body, a: n.offer_id && n.title === 'Новое сообщение' ? 'Ответить' : '' };
    if (n.qa_event === 'question_asked') return { q: 'Продавец задал вопрос', sub: r?.title || n.body, a: 'Ответить' };
    if (/^Новое предложение/.test(n.title) && r) return { q: 'Новое предложение', sub: r.title, a: 'Сравнить' };
    return { q: gimmiCore.noticeText(n.title, n.created_at), sub: gimmiCore.noticeText(n.body, n.created_at) || r?.title || '' };
  }
  function pic(x) {
    const r = wishOf(x), photo = x.photo || r?.image_paths?.[0], category = x.category || r?.category;
    const art = x.source === 'call' ? uiIcon('phone') : category ? gimmiWishArtV159(category, x.title || r?.title)
      : uiIcon(['moved', 'seat'].includes(x.kind) ? 'calendar' : x.source === 'notice' && !/сообщени/i.test(x.notice.title) ? 'bell' : 'chat');
    return `<span class="task-pic-v164" aria-hidden="true">${art}${photo ? `<img data-request-photo="${esc(photo)}" alt="" loading="lazy" hidden>` : ''}</span>`;
  }
  function row(x, i) {
    const f = face(x);
    const act = f.a
      ? `<button type="button" class="btn ghost" data-action="task-answer" data-task="${i}">${esc(f.a)}</button>${x.source === 'call' ? `<button type="button" class="g-icon-btn" data-action="task-seen" data-task="${i}" aria-label="Отметить звонок просмотренным" title="Просмотрено">${uiIcon('check')}</button>` : ''}`
      : notificationActionMarkup(x.notice);
    return `<article class="task-v164" data-kind="${esc(x.kind || x.source)}"><button type="button" class="task-main-v164" data-action="task-open" data-task="${i}">${pic(x)}<span class="task-text-v164"><strong>${esc(f.q)}</strong>${f.sub ? `<span class="small muted">${esc(f.sub)}</span>` : ''}</span></button><span class="task-act-v164">${act}</span></article>`;
  }

  /* ---------- Вывод ---------- */
  function paint(v) {
    view = v || view;
    const activity = $('activity');
    if (!view || !activity) return;
    const { st } = view, rows = view.rows(), text = view.text();
    let host = $('attentionV53');
    if (!host) {
      host = document.createElement('section');
      host.id = 'attentionV53';
      host.className = 'attention-v53';
      host.setAttribute('data-workspace-private', '');
      host.setAttribute('aria-label', 'Нужно сделать');
      /* CL2-UX-08: один блок сверху, над вкладками «Моих дел». */
      (activity.querySelector('.v156-nps') || activity.querySelector('.activity-tabs-v34') || $('activityToolsV34')).before(host);
    }
    /* новый аудит, п. 420: ограниченному аккаунту сервер отказывает в части чтений — это не сбой, «Повторить» не поможет */
    const partial = st.ready && (!st.actions || !st.calls || !st.notices) && !window.gimmiLimited?.on;
    host.hidden = !user || !st.ready || (!rows.length && !partial);
    if (host.hidden) { host.replaceChildren(); return; }
    if (st.show) unfolded = true; // «Нужно сделать» из уведомлений
    st.show = false;
    const title = `<button type="button" class="task-fold-v164" data-action="tasks-unfold" aria-expanded="${unfolded}">Нужно сделать <span class="attention-count-v97">${text}</span></button>`;
    if (!unfolded && !partial) { host.innerHTML = title; return; }
    /* п. 628: сверху два самых срочных дела, остальные — «Ещё N»: вкладки видны сразу. Третье одно не прячем. */
    const extra = rows.length > SHOWN + 1 || st.more ? rows.length - SHOWN : 0, list = st.open || !extra ? rows : rows.slice(0, SHOWN);
    const head = !partial ? title : `<div class="row between"><b>${rows.length ? `Нужно сделать <span class="attention-count-v97">${text}</span>` : 'Не всё загрузилось'}</b><button type="button" class="mini-link" data-action="tasks-retry">Повторить</button></div>
      <p class="small" role="alert">Часть событий не загрузилась. Нажми «Повторить».</p>`;
    const fold = extra > 0 || st.more
      ? `<button type="button" class="mini-link" data-action="tasks-more" aria-expanded="${st.open}">${st.open ? 'Свернуть' : `Показать ещё ${extra}${st.more ? '+' : ''}`}</button>`
      : '';
    const missed = st.calls?.length ? '<button type="button" class="mini-link" data-action="calls-open">Пропущенные звонки</button>' : '';
    host.innerHTML = head + list.map(row).join('') + (fold || missed ? `<div class="attention-links-v53">${fold}${missed}</div>` : '');
    queueRequestPhotos();
  }

  /* ---------- Действия ---------- */
  const pick = el => (view?.current() ? view.rows()[Number(el.dataset.task)] : null);
  const reload = () => { attentionCacheV138 = null; return view.load(); };
  function open(x, el) {
    if (x.source === 'call') return void openAttentionCallV53(x.call.kind, x.call.context_id);
    if (x.source === 'msg') return void openChat(x.id);
    if (x.wish || x.source === 'fix') return void showRequest(x.wish || x.id);
    if (x.source === 'notice') {
      const n = x.notice;
      /* Аудит 119, п. 814: предмета уже нет — говорим об этом и гасим дело. */
      if (!n.kind && !n.offer_id && !n.request_id && !n.question_id) {
        toast(requests.some(r => r.buyer_id === user.id && r.title === n.subject) ? 'Предложение удалено' : 'Желание удалено');
        return void markAuctionNoticeRead(n.id, user.id).then(() => view.recount(), e => gimmiCore.report('task-gone', 'tasks-list-v164', e));
      }
      if (n.title === 'Новое сообщение' && n.offer_id && face(x).a) return void goFromNotification(n.offer_id, n.id);
      if (n.qa_event === 'question_asked') return void openQuestionNotification(n.id);
      if (face(x).a === 'Сравнить') return void showRequest(n.request_id);
      return void el.closest('article').querySelector('.task-act-v164 button')?.click();
    }
    if (x.kind === 'chat') return void openDirectChatV237(x.id);
    if (['moved', 'seat'].includes(x.kind)) return void gimiMeetV101.open(x.id);
    if (x.info?.campaign) return void openCrowdV43(x.info.campaign);
    if (['date', 'due'].includes(x.kind)) return void openDealScheduleV32(x.id);
    if (x.kind === 'terms') return void gimiSummaryV122.review(x.id);
    if (x.kind === 'case') return void openDealProtection(x.id);
    if (x.kind === 'staff') return void gimiTeamV120.openDeal(x.id);
    void openDealFlow(x.id);
  }
  /* Ответ на месте: строка уходит сразу, число у «Моих дел» уменьшается, пять секунд действие можно вернуть — и только
     потом оно уходит на сервер. Отказ сервера возвращает строку. */
  function send() {
    const p = pending;
    if (!p) return;
    pending = null;
    clearTimeout(p.timer);
    if (undoV57 === p.bar) clearUndoV57(); // чужую полосу «Вернуть» (другое действие за эти секунды) не трогаем
    if (!accountCurrentV29(p.stamp)) return;
    p.work().then(reload, e => { toast(gimmiCore.humanError(e)); return reload(); }).finally(() => { view.gone.delete(p.key); view.recount(); });
  }
  function quick(x, message, work) {
    send();
    const key = x.kind + ':' + x.id, p = (pending = { key, work, stamp: accountStampV29(), timer: setTimeout(send, WAIT) });
    view.gone.add(key);
    view.recount();
    offerUndoV57(message, async () => {
      if (pending !== p) return;
      pending = null;
      clearTimeout(p.timer);
      view.gone.delete(key);
      view.recount();
    });
    p.bar = undoV57;
  }
  addEventListener('pagehide', send);

  gimmiCore.actions.on('task-open', el => { const x = pick(el); if (x) open(x, el); });
  gimmiCore.actions.on('task-answer', el => {
    const x = pick(el);
    if (!x) return;
    if (x.kind === 'date' && x.info?.rev != null)
      return quick(x, 'Дата подтверждена', async () => {
        await guidanceReadV32('accept', { deal_id: x.id, revision: x.info.rev });
        /* уведомление о предложенной дате больше не ждёт ответа */
        const ids = notifications.filter(n => !n.read_at && n.offer_id === x.offer_id && n.title === 'Срок сделки · предложена дата').map(n => n.id);
        if (!ids.length) return;
        const { error } = await db.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids).eq('recipient_id', user.id);
        if (error) throw error;
        await loadNotifications();
      });
    if (x.kind === 'moved')
      return quick(x, 'Ты идёшь', async () => {
        const { error } = await db.rpc('gimi_meet_v101', { p_action: 'stay', p_data: { id: x.id } });
        if (error) throw error;
        await loadNotifications();
      });
    if (x.kind === 'crowd')
      return quick(x, 'Участие подтверждено', async () => {
        const { error } = await db.rpc('hochu_crowd_respond_deal_v211', { p_deal_id: x.id, p_decision: 'confirmed' });
        if (error) throw error;
        await loadNotifications();
      });
    if (x.kind === 'crowdopen')
      return void gimmiCore.lazy('crowd-deal-v164.js', () => window.gimmiCrowdDeal).then(m => m.start({ id: x.id, campaign: x.info.campaign, price: x.info.price }));
    /* получение необратимо: спрашиваем подтверждение (то же, что в сделке), из списка одним нажатием не выполняем */
    if (x.kind === 'receive' && x.info?.rev != null)
      return void Promise.resolve(updateDealFlow(x.id, 'received', x.info.rev, document.createElement('button'))).then(reload);
    if (x.source === 'call') return void gimmiCallsEntry.start(x.call.kind, x.call.context_id);
    open(x, el);
  });
  gimmiCore.actions.on('task-seen', el => {
    const x = pick(el);
    if (!x || el.disabled) return;
    el.disabled = true;
    attentionCallsRpcV53('seen', { id: x.call.id }).then(reload).catch(e => { el.disabled = false; toast(gimmiCore.humanError(e)); });
  });
  gimmiCore.actions.on('tasks-unfold', () => { unfolded = !unfolded; paint(); $('attentionV53')?.querySelector('button')?.focus(); });
  gimmiCore.actions.on('tasks-retry', () => { attentionCacheV138 = null; void view.load(true); });
  gimmiCore.actions.on('calls-open', () => void openAttentionCallsV53());
  gimmiCore.actions.on('tasks-more', async el => {
    const { st } = view;
    st.open = !st.open;
    if (st.open && st.more) {
      el.disabled = true;
      try { await view.loadRest(); return; } catch (e) { gimmiCore.report('tasks-more', 'tasks-list-v164', e); toast('Не все дела загрузились. Повтори попытку.'); }
    }
    paint();
  });
  gimmiCore.hooks.on('navigate:after', ({ page, from }) => { if (page === 'activity' && from !== 'activity') unfolded = false; }, { module: 'tasks-list-v164' });

  window.gimmiTaskList = { paint };
})();
