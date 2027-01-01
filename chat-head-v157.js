/* CL2-DES-07: шапка переписки по предложению — имя собеседника и его роль вместо слова «Переписка».
   Кнопка отправки стоит в одной строке с полем ввода (стили в features-v164.css). */
(() => {
  const box = document.getElementById('modal');
  if (!box) return;
  const names = gimmiChat.peers,
    speed = new Map();
  /* Новый аудит, п. 490: шапка у обоих чатов одна — имя, роль и «был недавно» в заголовке окна. */
  function face(title, name, role) {
    title.dataset.chatHeadV157 = '1';
    title.innerHTML = gimmiCore.html`<span class="chat-head-v157"><b>${name}</b><small><span data-role>${role}</span><span data-speed></span></small></span>`;
    const seen = box.querySelector(':scope > .modal-body > .presence-v41, :scope > .presence-v41, .presence-v41');
    if (seen && !title.contains(seen)) title.querySelector('[data-role]').after(seen);
  }
  function direct() {
    const form = box.querySelector('form.chat-composer[data-recover^="chat-dm-"]'), title = document.getElementById('dialogTitleV138');
    const link = form && box.querySelector('.dm-chat-person > .dm-profile-link');
    if (!title || title.dataset.chatHeadV157 || !link) return;
    const person = directInboxV237.find(c => c.chat_id === form.dataset.recover.slice('chat-dm-'.length));
    if (!person) return;
    face(title, '', '');
    /* имя открывает страницу человека — та же кнопка, что стояла строкой ниже */
    link.textContent = person.other_name || 'Пользователь';
    link.setAttribute('aria-label', link.textContent + ' — открыть профиль');
    title.querySelector('b').append(link);
    if (person.other_team) title.querySelector('[data-role]').textContent = 'команда ГИММИ';
    title.setAttribute('title', 'Личный чат');
  }
  async function paint() {
    direct();
    const form = box.querySelector('form.chat-composer[data-recover^="chat-offer-"]');
    const title = document.getElementById('dialogTitleV138');
    if (!form || !title || title.dataset.chatHeadV157 || typeof user === 'undefined' || !user) return;
    const id = form.dataset.recover.slice('chat-offer-'.length);
    const offer = (typeof offers !== 'undefined' ? offers : []).find(x => x.id === id);
    if (!offer) return;
    const wish = (typeof requests !== 'undefined' ? requests : []).find(x => x.id === offer.request_id);
    const mine = offer.seller_id === user.id,
      other = mine ? wish?.buyer_id : offer.seller_id;
    if (!other) return;
    title.dataset.chatHeadV157 = '1';
    closed(form, id, other, mine).catch(e => gimmiCore.report('chat-closed', 'chat-head-v157', e));
    let name = names.get(other);
    if (name === undefined) {
      try {
        const res = await db.rpc('gimmi_public_profile_v157', { p_user_id: other });
        name = res?.data?.display_name || '';
        /* п. 757: у того, кто сам ничего не продавал, открытой страницы нет — имя берём там же, где список чатов */
        if (!name) name = ((await db.rpc('gimmi_offer_threads_v158')).data || []).find(t => t.offer_id === id)?.other_name || '';
      } catch (e) {
        name = '';
        gimmiCore.report('chat-head', 'chat-head-v157', e);
      }
      names.set(other, name);
    }
    if (!title.isConnected || !box.contains(form)) return;
    for (const el of name ? box.querySelectorAll('[data-who]') : []) if (el.dataset.who === other) el.textContent = name + ': ';
    const role = mine ? 'покупатель' : 'продавец';
    face(title, name || (mine ? 'Покупатель' : 'Продавец'), role);
    title.setAttribute('title', 'Переписка');
    extras(form, offer, wish, mine);
    // 157.11: у продавца — как быстро он обычно отвечает (медиана за 180 дней, если предложений не меньше трёх).
    if (!mine) {
      let min = speed.get(other);
      if (min === undefined) {
        try {
          min =
            (await gimmiCore.rpc('gimmi_person_v157', { p_user_id: other }, { module: 'chat-head-v157' }))
              ?.response_min ?? null;
        } catch (e) {
          min = null;
          gimmiCore.report('chat-speed', 'chat-head-v157', e);
        }
        speed.set(other, min);
      }
      const text = typeof responseTextV157 === 'function' ? responseTextV157(min) : '';
      const small = title.querySelector('.chat-head-v157 [data-speed]');
      if (text && small && title.isConnected) small.textContent = ' · ' + text;
    }
  }
  /* 157.11 · CL2-DES-07: закреплённая мини-карточка предложения над перепиской и быстрые фразы над полем ввода.
     Фраза только подставляется в поле — отправляет человек сам. */
  const CHIPS_BUYER = ['Когда сможешь отправить?', 'Есть гарантия?', 'Пришли, пожалуйста, фото', 'Договорились'];
  const CHIPS_SELLER = ['Да, есть в наличии', 'Могу отправить сегодня', 'Сейчас пришлю фото', 'Договорились'];
  const WORK_BUYER = ['Когда сможешь начать?', 'Сколько займёт работа?', 'Есть гарантия?', 'Договорились']; // услуга: отправлять нечего
  const WORK_SELLER = ['Да, возьмусь', 'Могу начать сегодня', 'Сейчас пришлю фото работ', 'Договорились'];
  /* Новый аудит, п. 477: общение закрыто — вместо поля ввода причина; переписку можно читать. */
  async function closed(form, id, other, mine) {
    const why = await gimmiCore.rpc('gimmi_chat_closed', { p_offer_id: id }, { module: 'chat-head-v157' });
    if (!why || !form.isConnected) return;
    form.hidden = true;
    for (const b of box.querySelectorAll('[data-on-click^="openDealScheduleV32("]')) b.hidden = true;
    gimmiCore.style('chat-closed', '#modal:has([data-chat-closed]) .message-actions-v54{display:none}', 'screens');
    box.querySelector('.chat-chips-v157')?.remove();
    const who = why === 'me' ? 'Общение закрыто тобой' : why === 'gone' ? 'Собеседник удаляет аккаунт' : (mine ? 'Покупатель' : 'Продавец') + ' закрыл общение';
    form.insertAdjacentHTML(
      'afterend',
      String(gimmiCore.html`<p class="notice small" data-chat-closed>${who}. Переписку можно читать, написать нельзя. ${
        why === 'me' ? gimmiCore.html`<button type="button" class="mini-link" data-action="chat-unblock" data-user="${other}" data-id="${id}">Снять блокировку</button>` : ''
      }</p>`)
    );
  }
  gimmiCore.actions.on('chat-unblock', async el => {
    await toggleContactBlock(el.dataset.user, el);
    if (!workspaceBlocks.has(el.dataset.user)) openChat(el.dataset.id);
  });
  function extras(form, offer, wish, mine) {
    /* Новый аудит, п. 485: «Не присылать на телефон» — в меню «⋯» переписки; выбор срока рисует push-ui-v164.js. */
    const menu = box.querySelector('.chat-menu-v37 > div');
    if (menu && !menu.querySelector('[data-action="push-mute"]'))
      menu.insertAdjacentHTML(
        'beforeend',
        String(gimmiCore.html`<button type="button" class="btn ghost block" data-action="push-mute" data-id="${offer.id}">Не присылать на телефон</button>`)
      );
    const scroll = box.querySelector('.chat-scroll');
    if (scroll && !box.querySelector('.chat-pin-v157')) {
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'chat-pin-v157';
      pin.dataset.action = 'chat-pin';
      pin.innerHTML = gimmiCore.html`<span>${wish?.title || 'Предложение'}</span><b>${gimiPriceUnitV122.chatPrice(offer,deals)}</b>`;
      pin.setAttribute('aria-label', 'Показать предложение целиком');
      scroll.before(pin);
    }
    if (!form.hidden && !form.previousElementSibling?.classList.contains('chat-chips-v157')) {
      const row = document.createElement('div');
      row.className = 'chat-chips-v157';
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', 'Быстрые фразы');
      row.innerHTML = (wish && !offerGoodsCategory(wish.category) ? (mine ? WORK_SELLER : WORK_BUYER) : mine ? CHIPS_SELLER : CHIPS_BUYER)
        .map(
          t => gimmiCore.html`<button type="button" class="chip" data-action="chat-chip" data-text="${t}">${t}</button>`
        )
        .join('');
      form.before(row);
    }
  }
  gimmiCore.actions.on('chat-pin', () =>
    box.querySelector('.chat-offer-summary')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  );
  gimmiCore.actions.on('chat-chip', el => {
    const field = box.querySelector('form.chat-composer textarea[name=body]');
    if (!field) return;
    field.value = field.value.trim() ? field.value.trim() + ' ' + el.dataset.text : el.dataset.text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
  });
  new MutationObserver(() => {
    paint().catch(e => gimmiCore.report('chat-head', 'chat-head-v157', e));
  }).observe(box, { childList: true });

  /* Новый аудит, п. 438: пока клавиатура открыта, над перепиской остаются имя собеседника и товар с ценой. Строка с
     кнопками «Связаться», «Обновить», «⋯», совет о мошенниках и «был недавно» уходят (.is-typing в late-v164.css) и
     возвращаются, когда клавиатура закрылась. Клавиатуру узнаём по высоте видимой части экрана: она стала заметно ниже,
     чем была при этой же ширине. Только там, где работают пальцем: на компьютере окно могли просто уменьшить. */
  const view = window.visualViewport,
    finger = matchMedia('(pointer:coarse)');
  let full = 0,
    wide = 0;
  function typing() {
    const h = view?.height || innerHeight;
    if (wide !== innerWidth) full = 0;
    wide = innerWidth;
    full = Math.max(full, h);
    const was = box.classList.contains('is-typing');
    // Включаем, когда курсор в поле; держим, пока клавиатура открыта: нажатие «Отправить» шапку не дёргает.
    const now =
      finger.matches &&
      box.classList.contains('chat-modal') &&
      h < full - 120 &&
      (was || !!document.activeElement?.closest?.('#modal textarea,#modal input'));
    if (now === was) return;
    box.classList.toggle('is-typing', now);
    // Переписке стало больше (или меньше) места — последнее сообщение остаётся перед глазами.
    const state = typeof currentVisibleChatV54 === 'function' && currentVisibleChatV54();
    if (state?.followBottom) positionChatV37(state, null, true);
  }
  view?.addEventListener('resize', typing);
  addEventListener('resize', typing);
  box.addEventListener('focusin', typing);
  typing();

  /* ГИММИ 158 (AUDIT-037): список «По предложениям» — как в мессенджере: собеседник и его роль, время,
     желание и цена мелко, последняя реплика. Сверху — переписки с последними сообщениями. */
  let inboxSeq = 0, threads = null, threadsFor = '';
  /* п. 631: слева — вещь, о которой переписка: фото желания, пока его нет или если его не добавили — рисунок раздела. */
  const pic = (wish, name) => {
    const photo = wish?.image_paths?.[0], art = wish && gimmiWishArtV159(wish.category, wish.title);
    return gimmiCore.html`<span class="inbox-av-v158${wish ? ' is-thing' : ''}" aria-hidden="true">${art ? gimmiCore.html.raw(art) : name.trim().charAt(0).toUpperCase()}${photo ? gimmiCore.html`<img data-request-photo="${photo}" alt="" loading="lazy" hidden>` : ''}</span>`;
  };
  /* Аудит 164.3.118, п. 850: сначала строки по тому, что уже известно (имя и последняя реплика — серой полоской), потом — по ответу
     сервера; не ответил — прежний список и «Повторить». */
  gimmiCore.hooks.on('inbox:rendered', async ({ offers: list }) => {
    const host = document.getElementById('chatList'), seq = ++inboxSeq, me = accountStampV29();
    if (threadsFor !== me) { threadsFor = me; threads = null; }
    drawInbox(host, list);
    try {
      const data = await gimmiCore.rpc('gimmi_offer_threads_v158', {}, { timeout: 8000, retry: 0 });
      if (me !== accountStampV29()) return;
      threads = new Map((data || []).map(t => [t.offer_id, t]));
      if (seq === inboxSeq) drawInbox(host, list);
    } catch (e) {
      gimmiCore.report('inbox-threads', 'chat-head-v157', e);
      if (seq === inboxSeq && me === accountStampV29()) drawInbox(host, list, inboxFailV164);
    }
  });
  function drawInbox(host, list, fail = '') {
    const me = user.id, byId = threads || new Map(), wait = !threads && !fail, bar = gimmiCore.html`<i class="inbox-wait-v164"></i>`;
    const shown = new Set(list.map(o => o.id));
    const order = [...byId.keys()].filter(id => shown.has(id)).concat(list.map(o => o.id).filter(id => !byId.has(id)));
    const rows = order.map(id => {
      const o = list.find(x => x.id === id),
        t = byId.get(id) || {};
      const wish = (typeof requests !== 'undefined' ? requests : []).find(r => r.id === o.request_id);
      const sellerSide = t.my_role ? t.my_role === 'seller' : o.seller_id === me;
      const role = sellerSide ? 'покупатель' : 'продавец',
        name = t.other_name || (sellerSide ? 'Покупатель' : 'Продавец'),
        other = sellerSide ? wish?.buyer_id : o.seller_id;
      if (other && t.other_name) names.set(other, name); // п. 757: шапка чата возьмёт готовое имя
      const price = gimiPriceUnitV122.chatPrice(o,deals);
      const last = wait ? bar : t.last_body ? (t.last_mine ? 'Ты: ' : '') + t.last_body : threads ? 'Сообщений пока нет' : '';
      const fresh = window.gimmiTasks?.chats(id) || 0; // новый аудит, п. 454: непрочитанное — строка выделена и с числом
      return gimmiCore.html`<button type="button" class="inbox-row-v158${fresh ? ' is-unread' : ''}" data-action="open-offer-chat-v158" data-id="${id}">${pic(wish, name)}<span class="inbox-body-v158"><span class="inbox-top-v158"><b>${wait ? bar : name}</b><span class="sr-only">${role}</span></span><span class="small muted inbox-wish-v158">${wish?.title || 'Желание'} · ${price}</span><span class="inbox-last-row-v164"><span class="inbox-last-v158${t.last_body ? '' : ' muted'}">${last}</span>${t.last_at ? gimmiCore.html`<time datetime="${t.last_at}">${gimmiCore.stamp(t.last_at)}</time>` : ''}</span></span>${fresh ? gimmiCore.html`<span class="attention-count-v97" aria-label="непрочитанных: ${fresh}">${fresh > 99 ? '99+' : fresh}</span>` : ''}</button>`;
    });
    const html = fail + gimmiCore.html`<div class="inbox-list-v158"${wait ? gimmiCore.html` aria-busy="true"` : ''}>${rows}</div>`;
    if (host.rowsV164 !== html || !host.querySelector('.inbox-list-v158')) { host.innerHTML = host.rowsV164 = html; queueRequestPhotos(); } // то же самое не перерисовываем: фото не мигают
    gimmiCore.hooks.run('inbox:drawn', {});
  }
  /* п. 490: меню сообщения, удержание и сдвиг — файлом по требованию: он нужен, только когда переписка открыта. */
  gimmiCore.hooks.on('chat:rows', () => {
    if (!window.gimmiMessage) gimmiCore.lazy('chat-message-v164.js', () => window.gimmiMessage).catch(e => gimmiCore.report('chat-message', 'chat-head-v157', e));
  }, { module: 'chat-head-v157' });
  /* пп. 638, 639: на компьютере рядом с перепиской — список чатов и сделка */
  const desk = () => {
    if (innerWidth > 1023 && !window.gimmiDesk && /^(offer|direct)-chat:/.test(viewCurrentV50?.key)) gimmiCore.lazy('chat-desk-v164.js', () => window.gimmiDesk).then(m => m.sync(), e => gimmiCore.report('chat-desk', 'chat-head-v157', e));
  };
  gimmiCore.hooks.on('modal:opened', desk, { module: 'chat-head-v157' });
  matchMedia('(min-width:1024px)').addEventListener('change', desk); // аудит 164.3.109, п. 9: окно расширили при открытой переписке
  gimmiCore.hooks.on('chat:seen', ({ id }) => {
    const row = document.querySelector(`.inbox-row-v158.is-unread[data-id="${id}"]`);
    if (row) { row.classList.remove('is-unread'); row.querySelector('.attention-count-v97')?.remove(); }
  }, { module: 'chat-head-v157' });
  gimmiCore.actions.on('open-offer-chat-v158', el => {
    if (typeof openChat === 'function') openChat(el.dataset.id);
  });
})();
