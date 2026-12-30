/* ГИММИ 164 (новый аудит, п. 483): архив сделок и пропущенные звонки — строками, как список покупок в банке.
   • Строка сделки: фото вещи (нет фото — рисунок раздела), название, «продавец, состояние», справа цена и дата;
     нажатие открывает сделку. Строки собраны по месяцам. Длинное название — в две строки, полное — в сделке (п. 634).
   • Поиск во всю ширину ищет при вводе (по вещи, городу, разделу и имени второй стороны), состояние — рядом кнопок.
   • Пропущенные звонки — такими же строками: «Перезвонить» начинает звонок, «Отметить все» снимает непросмотренные.
   Окна открываются редко, поэтому файл загружается по требованию (openDealArchive, openAttentionCallsV53). */
(() => {
  'use strict';
  const { esc } = gimmiCore, PAGE = 30, CALLS = 20;
  const STATUS = [['archive', 'Закрытые'], ['completed', 'Завершённые'], ['cancelled', 'Отменённые'], ['selected', 'В работе'], ['all', 'Все']];
  const STATE = { completed: 'завершена', cancelled: 'отменена' };

  gimmiCore.style('archive-v164', `
.deal-row-v164{display:flex;align-items:center;gap:var(--g-space-3);width:100%;min-height:60px;padding:var(--g-space-2) 0;border:0;border-top:1px solid var(--g-line);background:none;color:inherit;font:inherit;text-align:left}
button.deal-row-v164{cursor:pointer}
.deal-pic-v164{position:relative;flex:none;width:44px;height:44px;display:grid;place-items:center;border-radius:var(--g-radius-sm);background:var(--g-soft);color:var(--g-green);overflow:hidden}
.deal-pic-v164>svg,.deal-pic-v164>.ui-icon{width:26px;height:26px;margin:0}
.deal-pic-v164>.ui-icon svg{width:100%;height:100%}
.deal-pic-v164>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.deal-open-v164{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:var(--g-space-3);min-height:44px;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.deal-text-v164{flex:1 1 0;min-width:0;display:grid;gap:2px}
.deal-text-v164>*,.deal-sum-v164>*{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
button.deal-row-v164 .deal-text-v164>b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal;overflow-wrap:anywhere;line-height:1.3}
.deal-sum-v164>b{white-space:normal;overflow-wrap:anywhere}
.deal-sum-v164{flex:none;max-width:40%;display:grid;gap:2px;justify-items:end;text-align:right}
.deal-month-v164{margin:var(--g-space-4) 0 var(--g-space-1);font-size:var(--fs-14);font-weight:600;color:var(--g-muted)}
.archive-filter-v164{display:flex;gap:var(--g-space-2);margin:var(--g-space-2) 0;overflow-x:auto;scrollbar-width:none}
.archive-filter-v164>.chip{flex:none}
.archive-v164>.field{width:100%}
.deal-row-v164[data-call]{touch-action:pan-y}
.deal-row-v164>.btn{flex:none;min-height:44px;padding:var(--g-space-2) var(--g-space-3);font-size:var(--fs-14)}`, 'screens');

  const pic = (photo, art) => `<span class="deal-pic-v164" aria-hidden="true">${art}${photo ? `<img data-request-photo="${esc(photo)}" alt="" loading="lazy" hidden>` : ''}</span>`;
  const month = gimmiCore.month;
  const date = at => new Date(at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '');

  /* ---------- Строки сделок ---------- */
  function rows(items, role) {
    const snapshots = new Map(deals.map(d=>[d.id,d]));
    let last = '';
    return items.map(d => {
      /* п. 655: месяц и число — по одной дате: закрытия, а у действующей — выбора. Пока сервер даты закрытия не присылает
         (closed_at), он и сортирует по дате выбора — её и показываем. */
      const at = d.closed_at || d.selected_at, head = month(at), who = d.peer || (role === 'seller' ? 'Покупатель' : 'Продавец');
      const line = `<button type="button" class="deal-row-v164" data-action="archive-open" data-id="${esc(d.id)}">${pic(d.photo, gimmiWishArtV159(d.category, d.title))}<span class="deal-text-v164"><b>${
        esc(d.title)}</b><span class="small muted">${esc(who)}, ${STATE[d.status] || 'в работе'}</span></span><span class="deal-sum-v164"><b>${esc(gimiPriceUnitV122.dealPriceText(d.offer_price != null ? d : snapshots.get(d.id) || d, true))}</b><span class="small muted">${
        esc(date(at))}</span></span></button>`;
      if (head === last) return line;
      last = head;
      return `<h3 class="deal-month-v164">${esc(head)}</h3>` + line;
    }).join('');
  }
  /* Новый аудит, п. 458: сделки, закрытые удалением аккаунта второй стороны: что, сумма, дата — без имени и контактов. */
  const departed = data => (data.departed || []).map(d => {
    const day = at => new Date(at).toLocaleDateString('ru-RU');
    return String(gimmiCore.html`<article class="card" data-departed><b>${d.title}</b><p class="small muted">Выбор ${day(d.selected_at)}</p>
      ${d.price == null ? '' : gimmiCore.html`<p class="price">${money(d.price)}</p>`}<span class="chip">Закрыта ${day(d.closed_at)}</span>
      <p class="small">Вторая сторона удалила аккаунт. ${d.ticket ? `Спор передан в поддержку: обращение №${d.ticket}.` : 'Если остались вопросы по деньгам или товару — напиши в поддержку.'}</p>
      <button type="button" class="btn ghost block" data-action="departed-help">${d.ticket ? 'Открыть обращения' : 'Написать в поддержку'}</button></article>`);
  }).join('');
  const pager = (offset, total) => (total > PAGE
    ? `<div class="row between growth-pager"><button type="button" class="btn ghost" ${offset ? '' : 'disabled'} data-action="archive-page" data-offset="${Math.max(0, offset - PAGE)}">Назад</button><span class="small">Всего: ${
      Number(total) || 0}</span><button type="button" class="btn ghost" ${offset + PAGE >= total ? 'disabled' : ''} data-action="archive-page" data-offset="${offset + PAGE}">Дальше</button></div>`
    : '');
  const listMarkup = (data, f) => departed(data) + (rows(data.items, f.role) || (data.departed?.length ? '' : '<p class="empty">Сделок по этим условиям нет</p>')) + pager(f.offset, data.total);

  /* ---------- Окно архива ---------- */
  let seq = 0, timer = 0;
  async function loadArchive(f) {
    const data = await growthRpc('archive', f);
    const ids = (data.items || []).map(d=>d.id);
    if (!ids.length) return data;
    const { data: snapshots, error } = await db.from('deals').select('id,offer_price,offer_description').in('id',ids);
    if (error) throw error;
    const byId = new Map((snapshots || []).map(d=>[d.id,d]));
    return {...data, items:data.items.map(d=>({...d,...byId.get(d.id)}))};
  }
  function open(role = 'buyer', offset = 0) {
    growthArchive = { ...growthArchive, role, offset };
    /* условия поиска берутся в момент загрузки: «Назад» из сделки возвращает архив с тем же поиском и фильтром */
    return growthView(role === 'buyer' ? 'Мои покупки' : 'Мои продажи', () => loadArchive((growthArchive = { ...growthArchive, role })), data => {
      const f = growthArchive;
      return `<div class="archive-v164"><input class="field" type="search" id="archiveSearchV164" maxlength="100" value="${esc(f.search)}" placeholder="Вещь, ${role === 'buyer' ? 'продавец' : 'покупатель'} или город" aria-label="Поиск по архиву" data-action-input="archive-search">` +
        `<div class="archive-filter-v164" role="group" aria-label="Какие сделки показать">${STATUS.map(([value, label]) => `<button type="button" class="chip" data-action="archive-status" data-status="${value}" aria-pressed="${value === f.status}">${label}</button>`).join('')}</div>` +
        `<div id="archiveListV164">${listMarkup(data, f)}</div></div>`;
    }).then(v => { queueRequestPhotos(); return v; });
  }
  /* Список под поиском обновляется на месте: поле не теряет курсор, опоздавший ответ не затирает свежий. */
  async function refill() {
    const host = $('archiveListV164'), f = { ...growthArchive }, mine = ++seq, actor = user?.id;
    if (!host || !actor) return;
    try {
      const data = await loadArchive(f);
      if (mine !== seq || user?.id !== actor || !host.isConnected) return;
      host.innerHTML = listMarkup(data, f);
      queueRequestPhotos();
    } catch (e) {
      if (mine === seq && host.isConnected) host.innerHTML = `<p class="notice" role="alert">${esc(workspaceError(e))}</p>`;
    }
  }
  gimmiCore.actions.on('archive-search', el => {
    clearTimeout(timer);
    timer = setTimeout(() => { Object.assign(growthArchive, { search: el.value.trim(), offset: 0 }); void refill(); }, 300);
  });
  gimmiCore.actions.on('archive-status', el => {
    clearTimeout(timer); // поиск, который ещё не ушёл, уходит вместе с фильтром
    Object.assign(growthArchive, { status: el.dataset.status, offset: 0, search: $('archiveSearchV164').value.trim() });
    for (const b of el.parentElement.children) b.setAttribute('aria-pressed', String(b === el));
    void refill();
  });
  gimmiCore.actions.on('archive-page', el => { growthArchive.offset = Number(el.dataset.offset) || 0; void refill().then(() => $('archiveListV164')?.scrollIntoView({ block: 'start' })); });
  gimmiCore.actions.on('archive-open', el => void openArchivedDeal(el.dataset.id));

  /* ---------- Пропущенные звонки ---------- */
  async function calls(offset = 0) {
    if (!requireAuth()) return;
    const stamp = accountStampV29();
    enterViewV50('attention-calls:' + offset, () => calls(offset));
    modal({ title: 'Пропущенные звонки', body: '<section id="attentionCallsV53" data-workspace-private role="status"><p class="loader">Загружаем звонки…</p></section>' });
    const host = $('attentionCallsV53');
    try {
      const data = await attentionCallsRpcV53('list', { offset });
      if (!accountCurrentV29(stamp) || !host.isConnected) return;
      if (!Array.isArray(data?.rows)) throw Error('Список звонков недоступен');
      const time = at => new Date(at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace('.', '');
      if (!host.dataset.swipe) { host.dataset.swipe = '1'; swipe(host); }
      host.innerHTML = `<div class="row between"><p class="small muted">Звонки за 30 дней, на которые ты не ответил.${data.rows.length ? ' Смахни строку, чтобы отметить её просмотренной.' : ''}</p>${data.rows.length ? '<button type="button" class="mini-link" data-action="calls-seen-all">Отметить все</button>' : ''}</div>${data.rows.map(c =>
        `<div class="deal-row-v164" data-call="${esc(c.id)}"><button type="button" class="deal-open-v164" data-action="call-chat" data-kind="${esc(c.kind)}" data-id="${esc(c.context_id)}" aria-label="${esc(c.peer_name)}: открыть чат">${
          pic('', uiIcon('phone'))}<span class="deal-text-v164"><b>${esc(c.peer_name)}</b><span class="small muted">${esc(time(c.created_at))}</span></span></button><button type="button" class="btn" data-action="call-back" data-kind="${
          esc(c.kind)}" data-id="${esc(c.context_id)}">Перезвонить</button></div>`).join('') || EMPTY}<div class="attention-links-v53">${
          offset ? `<button type="button" class="btn ghost" data-action="calls-page" data-offset="${Math.max(0, offset - CALLS)}">Назад</button>` : ''}${
          data.more ? `<button type="button" class="btn ghost" data-action="calls-page" data-offset="${offset + CALLS}">Далее</button>` : ''}</div>`;
    } catch (e) {
      if (accountCurrentV29(stamp) && host.isConnected)
        host.innerHTML = `<p role="alert">${esc(gimmiCore.humanError(e))}</p><button type="button" class="btn ghost" data-action="calls-page" data-offset="${offset}">Повторить</button>`;
    }
  }
  gimmiCore.actions.on('calls-page', el => void calls(Number(el.dataset.offset) || 0));
  gimmiCore.actions.on('call-back', el => void gimmiCallsEntry.start(el.dataset.kind, el.dataset.id));
  gimmiCore.actions.on('call-chat', el => openAttentionCallV53(el.dataset.kind, el.dataset.id));
  const EMPTY = '<p class="empty">Пропущенных звонков нет.</p>';
  gimmiCore.actions.on('calls-seen-all', async el => {
    const host = $('attentionCallsV53'), stamp = accountStampV29();
    if (!host || el.disabled) return;
    el.disabled = true;
    try {
      /* сервер отдаёт звонки по 20: отмечаем страницу за страницей, пока непросмотренные не кончатся */
      let ids = [...host.querySelectorAll('[data-call]')].map(row => row.dataset.call);
      for (let page = 0; ids.length && page < 10; page++) {
        for (const id of ids) await attentionCallsRpcV53('seen', { id });
        ids = ((await attentionCallsRpcV53('list', { offset: 0 })).rows || []).map(c => c.id);
      }
    } catch (e) {
      if (accountCurrentV29(stamp)) toast(gimmiCore.humanError(e));
    }
    if (!accountCurrentV29(stamp)) return;
    void window.gimmiTasks?.load();
    if (host.isConnected) void calls(0);
  });
  /* Смахнул строку в сторону — звонок просмотрен. Слушатель стоит на списке окна, а не на документе. */
  function swipe(host) {
    let from = null;
    let swiped = 0;
    host.addEventListener('pointerdown', e => { const row = e.target.closest('[data-call]'); from = row ? { row, x: e.clientX, y: e.clientY, at: e.timeStamp } : null; });
    /* после смахивания нажатие на кнопку под пальцем не выполняется */
    host.addEventListener('click', e => { if (Date.now() - swiped < 500) { e.stopPropagation(); e.preventDefault(); } }, true);
    host.addEventListener('pointercancel', () => { from = null; });
    host.addEventListener('pointerup', e => {
      const s = from, stamp = accountStampV29();
      from = null;
      const way = s ? Math.abs(e.clientX - s.x) : 0;
      if (!s || !gimmiCore.flung(way, way / Math.max(1, e.timeStamp - s.at), s.row.offsetWidth) || Math.abs(e.clientY - s.y) > 40) return;
      swiped = Date.now();
      attentionCallsRpcV53('seen', { id: s.row.dataset.call }).then(() => {
        if (!accountCurrentV29(stamp)) return;
        s.row.remove();
        if (host.isConnected && !host.querySelector('[data-call]')) void calls(0);
        void window.gimmiTasks?.load();
      }).catch(e => { if (accountCurrentV29(stamp)) toast(gimmiCore.humanError(e)); });
    });
  }

  // П. 916: разовый доступ владельца; сервер всегда проверяет основание.
  async function ownerDealRead(action, data, actor) {
    if (!actor || user?.id !== actor) throw Error('Аккаунт изменился');
    let result;
    const done = await gimmiCore.ask({
      title: 'Причина просмотра сделки', text: 'Укажи основание просмотра. Дата будет записана в журнале.',
      min: 5, max: 500, ok: 'Открыть сделку',
      send: async reason => {
        if (user?.id !== actor) throw Error('Аккаунт изменился');
        const reply = await db.rpc('hochu_growth_v26', { p_action: action, p_data: { ...data, reason } });
        if (reply.error) throw reply.error;
        result = reply.data;
      }
    });
    if (!done || !result) throw Error('Просмотр отменён');
    return result;
  }
  window.gimmiArchive = { open, calls, ownerDealRead };
})();
