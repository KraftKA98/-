/* Гими 101 — раздел «Кто со мной?»: люди сами собирают компанию на занятие.
   Интерес («Я бы сыграл») и подтверждение участия — разные шаги; места, резерв, права и сроки считает сервер. */
(() => {
  const home = document.getElementById('home');
  if (!home || typeof navigate !== 'function') return;

  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const ICON = {
    football: '<circle cx="12" cy="12" r="9"/><path d="m12 7.5 4 2.9-1.5 4.7h-5L8 10.4z"/><path d="M12 3v4.5M3.6 9.5 8 10.4M5.8 18.5l3.7-3.4M18.2 18.5l-3.7-3.4M20.4 9.5 16 10.4"/>',
    sport: '<path d="M4 9v6M7 6.5v11M17 6.5v11M20 9v6M7 12h10"/>',
    karting: '<circle cx="6.5" cy="16.5" r="2.5"/><circle cx="17.5" cy="16.5" r="2.5"/><path d="M9 16.5h6M4 14l2-5h5l3 5M14 14h6l-1-4h-3"/>',
    cinema: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M7.5 5v14M16.5 5v14M3 9.5h4.5M3 14.5h4.5M16.5 9.5H21M16.5 14.5H21"/>',
    boardgames: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="8.6" cy="8.6" r=".9"/><circle cx="15.4" cy="8.6" r=".9"/><circle cx="12" cy="12" r=".9"/><circle cx="8.6" cy="15.4" r=".9"/><circle cx="15.4" cy="15.4" r=".9"/>',
    hike: '<path d="m3 19 6-11 4 6 2.5-3.5L21 19z"/><circle cx="17" cy="6" r="1.6"/>',
    other: '<circle cx="8" cy="9" r="3"/><circle cx="16.5" cy="10" r="2.4"/><path d="M2.8 19c.6-3 2.6-4.6 5.2-4.6s4.6 1.6 5.2 4.6M14.6 14.6c2.8-.5 5.4.9 6.4 4.4"/>'
  };
  const FORMATS = [
    ['football', 'Футбол', 'Я бы сыграл', 'Футбол в субботу вечером'],
    ['sport', 'Спорт', 'Хочу участвовать', 'Волейбол в зале в среду'],
    ['karting', 'Картинг', 'Хочу участвовать', 'Картинг в воскресенье днём'],
    ['cinema', 'Кино', 'Хочу участвовать', 'Закрытый показ в пятницу'],
    ['boardgames', 'Настолки', 'Хочу участвовать', 'Вечер настольных игр'],
    ['hike', 'Поход', 'Хочу участвовать', 'Прогулка на гору в выходные'],
    ['other', 'Другое', 'Хочу участвовать', 'Мастер-класс по керамике']
  ];
  const STATUS = {
    gathering: 'Собираем желающих', terms_set: 'Идёт подтверждение', group_ready: 'Группа собрана',
    booked: 'Забронировано', done: 'Встреча состоялась', cancelled: 'Отменено', expired: 'Срок истёк'
  };
  const CLOSED = ['done', 'cancelled', 'expired'];
  const format = key => FORMATS.find(item => item[0] === key) || FORMATS[FORMATS.length - 1];
  const icon = key => `<svg class="meet-icon-v101" viewBox="0 0 24 24" aria-hidden="true">${ICON[key] || ICON.other}</svg>`;
  const rub = value => Number(value) === 0 ? 'бесплатно' : Number(value).toLocaleString('ru-RU') + ' ₽';
  const when = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); };
  const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many; };
  const people = n => n + ' ' + plural(n, 'человек', 'человека', 'человек');
  const localInput = date => { const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };

  const state = { rows: [], cities: [], city: '', format: '', scope: 'active', loading: false, error: '', loaded: false, seq: 0, detail: null, busy: false, timer: 0 };

  /* ---------- Страница: обычный раздел сайта, его открывает тот же navigate() ---------- */
  const page = document.createElement('section');
  page.id = 'meet'; page.className = 'page meet-v101';
  page.setAttribute('aria-labelledby', 'meetTitleV101');
  page.innerHTML = `
<div class="meet-head-v101">
  <div><h2 id="meetTitleV101">Кто со мной?</h2>
  <p class="meet-lead-v101">Позови людей на футбол, картинг или кино. Наберётся компания — <em>встреча состоится</em>.</p></div>
  <button type="button" class="btn" data-main-action-v51 data-meet-new-v101>Позвать людей</button>
</div>
<div class="meet-filters-v101">
  <div class="tabs meet-scope-v101" role="group" aria-label="Какие желания показывать">
    <button type="button" class="tab" data-meet-scope-v101="active" aria-pressed="true">Все</button>
    <button type="button" class="tab" data-meet-scope-v101="mine" aria-pressed="false">Мои</button>
  </div>
  <label class="meet-city-v101"><span class="sr-only">Город</span><select class="field" id="meetCityV101" aria-label="Город"><option value="">Все города</option></select></label>
</div>
<div class="meet-formats-v101" id="meetFormatsV101" role="group" aria-label="Формат встречи"></div>
<div id="meetListV101" class="meet-list-v101" aria-live="polite"></div>
<p class="meet-foot-v101">«Я бы сыграл» — это интерес, а не бронь. Участие подтверждается отдельно, когда известны время, адрес и цена. Оплата и бронь площадки проходят вне Гими. <a href="./rules.html#meet">Правила раздела</a></p>`;
  home.after(page);
  const list = page.querySelector('#meetListV101'), citySelect = page.querySelector('#meetCityV101'), formatBar = page.querySelector('#meetFormatsV101');

  function client() { return typeof db !== 'undefined' && db ? db : null; }
  async function rpc(name, args) {
    const api = client();
    if (!api) throw Error('Нет соединения с сервером');
    const { data, error } = await api.rpc(name, args);
    if (error) throw Error(/[а-яё]/i.test(error.message || '') ? error.message : 'Не удалось выполнить действие. Попробуй ещё раз');
    return data;
  }
  const isOpen = () => typeof mode !== 'undefined' && mode === 'meet';
  const signedIn = () => typeof user !== 'undefined' && !!user;

  /* ---------- Лента ---------- */
  function paintFilters() {
    formatBar.innerHTML = `<button type="button" class="chip" data-meet-format-v101="" aria-pressed="${state.format === ''}">Все</button>` +
      FORMATS.map(([key, label]) => `<button type="button" class="chip" data-meet-format-v101="${key}" aria-pressed="${state.format === key}">${icon(key)}${label}</button>`).join('');
    const cities = [...new Set([...state.cities, state.city].filter(Boolean))];
    citySelect.innerHTML = '<option value="">Все города</option>' + cities.map(city => `<option value="${esc(city)}">${esc(city)}</option>`).join('');
    citySelect.value = state.city;
    for (const tab of page.querySelectorAll('[data-meet-scope-v101]')) {
      const on = tab.dataset.meetScopeV101 === state.scope;
      tab.setAttribute('aria-pressed', on); tab.classList.toggle('active', on);
    }
  }
  function counter(row) {
    const hasTerms = !!row.terms;
    const main = hasTerms ? row.confirmed : row.interested;
    const share = Math.max(0, Math.min(100, Math.round(main / row.needed * 100)));
    return `<div class="meet-count-v101"><div class="meet-count-line-v101"><strong>${main} из ${row.needed}</strong><span>${hasTerms ? 'подтвердили участие' : 'хотят участвовать'}</span></div>
<div class="meet-bar-v101" role="img" aria-label="${main} из ${row.needed}"><i style="width:${share}%"></i></div>
${hasTerms ? `<small>Интересуются: ${people(row.interested)}${row.reserve ? ' · в резерве: ' + row.reserve : ''}</small>` : ''}</div>`;
  }
  function myBadge(row) {
    const me = row.me;
    if (row.is_author) return '<span class="meet-me-v101">Ваше желание</span>';
    if (!me) return '';
    if (me.state === 'confirmed') return '<span class="meet-me-v101">Вы подтвердили участие</span>';
    if (me.state === 'reserve') return `<span class="meet-me-v101">${me.spot_open ? 'Место освободилось — подтвердите' : 'Вы в резерве'}</span>`;
    if (me.state === 'stale') return '<span class="meet-me-v101 is-alert">Условия изменились — подтвердите заново</span>';
    if (me.interested) return '<span class="meet-me-v101">Вы отметили интерес</span>';
    return '';
  }
  function card(row) {
    const f = format(row.format), closed = CLOSED.includes(row.status);
    const price = row.terms ? rub(row.terms.price) + ' с человека' : row.budget != null ? 'до ' + rub(row.budget).replace('бесплатно', '0 ₽') + ' с человека' : 'бюджет обсуждается';
    const time = row.terms ? when(row.terms.starts_at) : row.time_hint || 'время обсуждается';
    return `<article class="card meet-card-v101${closed ? ' is-closed' : ''}" data-meet-card-v101="${row.id}" tabindex="0" role="button" aria-label="${esc(row.title)}">
<div class="meet-card-top-v101"><span class="meet-format-v101">${icon(row.format)}${f[1]}</span><span class="meet-status-v101" data-status="${row.status}">${STATUS[row.status] || ''}</span></div>
<h3>${esc(row.title)}</h3>
<ul class="meet-meta-v101"><li>${esc(row.city)}</li><li>${esc(time)}</li><li>${esc(price)}</li></ul>
${counter(row)}${myBadge(row)}</article>`;
  }
  function paintList() {
    if (state.loading && !state.loaded) { list.innerHTML = '<p class="loader">Загружаем желания…</p>'; return; }
    if (state.error) { list.innerHTML = `<div class="empty"><p>${esc(state.error)}</p><button type="button" class="btn ghost" data-meet-reload-v101>Повторить</button></div>`; return; }
    if (!state.rows.length) {
      const filtered = state.city || state.format;
      list.innerHTML = state.scope === 'mine'
        ? '<div class="empty"><h3>Здесь появятся ваши встречи</h3><p>Желания, которые вы создали или где отметили интерес.</p><button type="button" class="btn" data-meet-new-v101>Позвать людей</button></div>'
        : `<div class="empty"><h3>${filtered ? 'По этому фильтру пока пусто' : 'Пока никто никого не позвал'}</h3><p>${filtered ? 'Попробуй другой город или формат — или позови людей сам.' : 'Стань первым: опиши, чем хочется заняться, и сколько людей нужно.'}</p><button type="button" class="btn" data-meet-new-v101>Позвать людей</button></div>`;
      return;
    }
    list.innerHTML = state.rows.map(card).join('');
  }
  async function load(quiet = false) {
    const seq = ++state.seq;
    if (state.scope === 'mine' && !signedIn()) state.scope = 'active';
    if (!quiet) { state.loading = true; state.error = ''; paintFilters(); paintList(); }
    try {
      const [rows, cities] = await Promise.all([
        rpc('gimi_meet_feed_v101', { p_city: state.city || null, p_format: state.format || null, p_scope: state.scope, p_limit: 60 }),
        rpc('gimi_meet_cities_v101', {})
      ]);
      if (seq !== state.seq) return;
      state.rows = Array.isArray(rows) ? rows : []; state.cities = Array.isArray(cities) ? cities : []; state.error = ''; state.loaded = true;
    } catch (error) {
      if (seq !== state.seq) return;
      if (quiet && state.loaded) return;
      state.error = error.message || 'Не удалось загрузить раздел';
    }
    state.loading = false;
    paintFilters(); paintList();
  }

  /* ---------- Карточка желания ---------- */
  function termsBlock(d) {
    const t = d.terms;
    if (!t) return '';
    return `<section class="meet-terms-v101" aria-label="Условия встречи"><h3>Условия встречи</h3>
<dl><div><dt>Когда</dt><dd>${esc(when(t.starts_at))}</dd></div><div><dt>Где</dt><dd>${esc(t.address)}</dd></div><div><dt>Цена</dt><dd>${esc(rub(t.price))}${Number(t.price) ? ' с человека' : ''}</dd></div><div><dt>Подтвердить до</dt><dd>${esc(when(t.confirm_deadline))}</dd></div></dl>
${t.note ? `<p class="meet-note-v101">${esc(t.note)}</p>` : ''}
<p class="small muted">Организует: ${esc(t.by_author ? 'автор желания' : t.organizer_name)}</p></section>`;
  }
  function numbers(d) {
    return `<div class="meet-numbers-v101"><div><strong>${d.interested}</strong><span>хотят участвовать</span></div>
<div><strong>${d.terms ? d.confirmed : '—'}</strong><span>подтвердили${d.terms ? '' : ' — после выбора условий'}</span></div>
<div><strong>${d.needed}</strong><span>нужно</span></div>${d.reserve ? `<div><strong>${d.reserve}</strong><span>в резерве</span></div>` : ''}</div>`;
  }
  function statusNote(d) {
    if (d.status === 'cancelled') return `<p class="notice meet-alert-v101">Встреча отменена. ${esc(d.closed_reason)}</p>`;
    if (d.status === 'expired') return `<p class="notice meet-alert-v101">${esc(d.closed_reason || 'Срок истёк')}. Автор может создать желание заново.</p>`;
    if (d.status === 'done') return '<p class="notice">Встреча состоялась.</p>';
    if (d.status === 'booked') return '<p class="notice meet-ok-v101">Организатор подтвердил бронь. До встречи!</p>';
    if (d.status === 'group_ready') return '<p class="notice meet-ok-v101">Группа собрана. Бронь площадки организатор отметит отдельно — статус «Забронировано» появится только после этого.</p>';
    if (d.status === 'terms_set') return `<p class="notice">Условия выбраны. Нужно ${people(d.needed)} с подтверждением — сейчас ${d.confirmed}.</p>`;
    return '<p class="notice">Идёт сбор желающих. Отметка интереса ни к чему не обязывает: условия появятся позже, и участие нужно будет подтвердить отдельно.</p>';
  }
  function myActions(d) {
    const id = d.id, me = d.me || {}, f = format(d.format);
    if (CLOSED.includes(d.status)) return '';
    const out = [];
    const canConfirm = d.terms && ['terms_set', 'group_ready', 'booked'].includes(d.status);
    if (canConfirm) {
      if (me.state === 'confirmed') {
        out.push('<p class="meet-mine-v101">Вы подтвердили участие на этих условиях.</p>', `<button type="button" class="btn ghost block" data-meet-act-v101="decline" data-id="${id}" data-ask="Отказаться от участия? Место освободится для других.">Не смогу прийти</button>`);
      } else if (me.state === 'reserve') {
        if (me.spot_open) out.push('<p class="meet-mine-v101 is-alert">Место освободилось — вы первый в резерве.</p>', `<button type="button" class="btn block" data-main-action-v51 data-meet-act-v101="confirm" data-id="${id}">Подтверждаю участие</button>`);
        else out.push(`<p class="meet-mine-v101">Вы в резерве, ваша очередь — ${me.reserve_rank}. Если место освободится, мы пришлём уведомление.</p>`);
        out.push(`<button type="button" class="btn ghost block" data-meet-act-v101="decline" data-id="${id}">Выйти из резерва</button>`);
      } else {
        if (me.state === 'stale') out.push('<p class="meet-mine-v101 is-alert">Время, адрес или цена изменились. Прежнее подтверждение не действует — подтвердите заново, если условия подходят.</p>');
        if (d.free - d.reserve > 0) out.push(`<button type="button" class="btn block" data-main-action-v51 data-meet-act-v101="confirm" data-id="${id}">Подтверждаю участие</button>`, '<p class="small muted meet-hint-v101">Подтверждение — обещание прийти на этих условиях. Оплата проходит вне Гими.</p>');
        else out.push('<p class="meet-mine-v101">Все места заняты. Можно встать в резерв: если кто-то откажется, первый из резерва сможет подтвердить участие.</p>', `<button type="button" class="btn block" data-main-action-v51 data-meet-act-v101="reserve" data-id="${id}">Встать в резерв</button>`);
        if (me.state === 'stale') out.push(`<button type="button" class="btn ghost block" data-meet-act-v101="decline" data-id="${id}">Не смогу прийти</button>`);
      }
    }
    if (!me.interested && !me.state) out.push(`<button type="button" class="btn ${canConfirm ? 'ghost' : ''} block" ${canConfirm ? '' : 'data-main-action-v51'} data-meet-act-v101="interest" data-id="${id}">${f[2]}</button>`);
    else if (me.interested && !me.state && !d.is_author) out.push(`${canConfirm ? '' : '<p class="meet-mine-v101">Вы отметили интерес. Когда появятся условия, мы пришлём уведомление.</p>'}<button type="button" class="mini-link meet-undo-v101" data-meet-act-v101="uninterest" data-id="${id}">Мне уже не интересно</button>`);
    return out.join('');
  }
  function proposalsBlock(d) {
    if (CLOSED.includes(d.status) || d.status === 'booked') return '';
    /* После выбора условий остальные варианты нужны только автору и тем, кто их предложил. */
    const rows = (d.proposals || []).filter(item => item.status === 'offered' && (!d.terms || d.is_author || item.is_mine));
    const mine = (d.proposals || []).find(item => item.is_mine);
    const out = [];
    if (rows.length) {
      out.push(`<section class="meet-offers-v101"><h3>${d.terms ? 'Другие предложения' : 'Предложения условий'}</h3>${rows.map(item => `<article class="meet-offer-v101">
<p><strong>${esc(when(item.starts_at))}</strong> · ${esc(rub(item.price))}${Number(item.price) ? ' с человека' : ''}</p><p>${esc(item.address)}</p>${item.note ? `<p class="small muted">${esc(item.note)}</p>` : ''}
<p class="small muted">Предлагает: ${esc(item.by_author ? 'автор' : item.by_name)} · подтвердить до ${esc(when(item.confirm_deadline))}</p>
<div class="meet-offer-actions-v101">${d.is_author ? `<button type="button" class="btn" data-meet-act-v101="accept" data-id="${d.id}" data-proposal="${item.id}"${d.terms ? ' data-ask="Выбрать другие условия? Уже полученные подтверждения сбросятся."' : ''}>Выбрать эти условия</button>` : ''}${item.chat_user ? `<button type="button" class="btn ghost" data-meet-chat-v101="${item.chat_user}">Написать</button>` : ''}${item.is_mine ? `<button type="button" class="btn ghost" data-meet-act-v101="withdraw" data-id="${d.id}" data-proposal="${item.id}" data-ask="Отозвать предложение?">Отозвать</button>` : ''}</div></article>`).join('')}</section>`);
    }
    if (!mine && ['gathering', 'terms_set'].includes(d.status) && !(d.is_author && d.terms)) {
      out.push(d.is_author
        ? `<button type="button" class="btn ${rows.length ? 'ghost' : ''} block" data-meet-form-v101="propose" data-id="${d.id}">Организую сам — назначить время и место</button>`
        : `<div class="meet-venue-v101"><p class="small muted">Есть площадка или готовы организовать? Предложите точное время, адрес и цену — автор выберет вариант.</p><button type="button" class="btn ghost block" data-meet-form-v101="propose" data-id="${d.id}">Предложить условия</button></div>`);
    }
    return out.join('');
  }
  function manageBlock(d) {
    const id = d.id, out = [], t = d.terms, started = t && new Date(t.starts_at) <= new Date();
    if (d.is_organizer && ['terms_set', 'group_ready', 'booked'].includes(d.status)) out.push(`<button type="button" class="btn ghost" data-meet-form-v101="change" data-id="${id}">Изменить условия</button>`);
    if ((d.is_author || d.is_organizer) && d.status === 'group_ready') out.push(`<button type="button" class="btn" data-meet-act-v101="mark_booked" data-id="${id}" data-ask="Отметить, что площадка действительно забронирована? Участники увидят статус «Забронировано».">Отметить: забронировано</button>`);
    if (d.is_organizer && !d.is_author && t && !CLOSED.includes(d.status)) out.push(`<button type="button" class="btn ghost" data-meet-act-v101="withdraw" data-id="${id}" data-proposal="${t.proposal_id}" data-ask="Отозвать условия? Все подтверждения сбросятся.">Отозвать условия</button>`);
    if (d.author_chat_user) out.push(`<button type="button" class="btn ghost" data-meet-chat-v101="${d.author_chat_user}">Написать автору</button>`);
    if (d.is_author && ['group_ready', 'booked'].includes(d.status) && started) out.push(`<button type="button" class="btn" data-meet-act-v101="mark_done" data-id="${id}">Встреча состоялась</button>`);
    if (d.is_author && d.status === 'done') out.push(`<button type="button" class="btn" data-main-action-v51 data-meet-act-v101="repeat" data-id="${id}">Собраться снова</button>`);
    if (d.is_author && !CLOSED.includes(d.status)) out.push(`<button type="button" class="btn ghost meet-danger-v101" data-meet-form-v101="cancel" data-id="${id}">Отменить встречу</button>`);
    const peopleList = Array.isArray(d.people) && d.people.length
      ? `<details class="meet-people-v101"><summary>Кто подтвердил (${d.people.filter(p => p.state === 'confirmed').length})${d.reserve ? ' и резерв (' + d.reserve + ')' : ''}</summary><ol>${d.people.map(p => `<li>${esc(p.name)}${p.state === 'reserve' ? ' — резерв' : ''}</li>`).join('')}</ol></details>` : '';
    if (!out.length && !peopleList) return '';
    return `<section class="meet-manage-v101"><h3>${d.is_author ? 'Управление' : 'Вы организатор'}</h3>${peopleList}<div class="meet-manage-actions-v101">${out.join('')}</div></section>`;
  }
  function detailBody(d) {
    const f = format(d.format);
    const price = d.budget != null ? 'до ' + rub(d.budget).replace('бесплатно', '0 ₽') + ' с человека' : 'бюджет обсуждается';
    return `<div class="meet-detail-v101" data-meet-detail-v101="${d.id}">
<div class="meet-card-top-v101"><span class="meet-format-v101">${icon(d.format)}${f[1]}</span><span class="meet-status-v101" data-status="${d.status}">${STATUS[d.status] || ''}</span></div>
<ul class="meet-meta-v101"><li>${esc(d.city)}</li><li>${esc(d.time_hint || 'время обсуждается')}</li><li>${esc(price)}</li></ul>
${d.description ? `<p class="meet-desc-v101">${esc(d.description)}</p>` : ''}
<p class="small muted">Зовёт: ${esc(d.author_name)}${d.is_author ? ' (это вы)' : ''}</p>
${numbers(d)}${statusNote(d)}${termsBlock(d)}
<div class="meet-actions-v101">${myActions(d)}</div>
${proposalsBlock(d)}${manageBlock(d)}
<button type="button" class="mini-link meet-share-v101" data-meet-share-v101="${d.id}">Поделиться ссылкой</button></div>`;
  }
  const detailKey = id => 'meet:' + id;
  const detailShown = id => typeof viewCurrentV50 !== 'undefined' && viewCurrentV50?.key === detailKey(id) && $('overlay')?.classList.contains('show') && !!$('modal')?.querySelector(`[data-meet-detail-v101="${id}"]`);
  function showDetail(d) {
    state.detail = d;
    modal({ title: esc(d.title), body: detailBody(d) });
  }
  function patchRow(d) {
    const index = state.rows.findIndex(row => row.id === d.id);
    if (index >= 0) { state.rows[index] = { ...state.rows[index], ...d }; if (isOpen()) paintList(); }
  }
  async function open(id) {
    if (!UUID.test(String(id))) return;
    enterViewV50(detailKey(id), () => open(id));
    const known = state.detail?.id === id ? state.detail : null;
    if (!known) { modal({ title: 'Кто со мной?', body: '<p class="loader">Загружаем…</p>' }); }
    try {
      const d = await rpc('gimi_meet_get_v101', { p_id: id });
      if (viewCurrentV50?.key !== detailKey(id)) return;
      showDetail(d); patchRow(d);
    } catch (error) {
      if (viewCurrentV50?.key !== detailKey(id)) return;
      modal({ title: 'Кто со мной?', body: `<div class="empty"><p>${esc(error.message || 'Не удалось открыть желание')}</p><button type="button" class="btn ghost" onclick="closeModal()">Закрыть</button></div>` });
    }
  }
  async function refreshDetail() {
    const id = state.detail?.id;
    if (!id || !detailShown(id) || state.busy || document.hidden) return;
    try {
      const d = await rpc('gimi_meet_get_v101', { p_id: id });
      if (!detailShown(id) || state.busy || JSON.stringify(d) === JSON.stringify(state.detail)) return;
      const box = $('modal'), top = box.scrollTop;
      state.detail = d;
      box.querySelector('[data-meet-detail-v101]').outerHTML = detailBody(d);
      box.scrollTop = top; patchRow(d);
    } catch { /* тихое обновление: следующая попытка через несколько секунд */ }
  }

  /* ---------- Действия ---------- */
  const DONE = {
    interest: 'Интерес отмечен', uninterest: 'Интерес снят', accept: 'Условия выбраны — участники получат уведомление', withdraw: 'Предложение отозвано',
    decline: 'Место освобождено', mark_booked: 'Статус «Забронировано» установлен', mark_done: 'Отмечено: встреча состоялась', cancel: 'Встреча отменена'
  };
  async function act(action, id, extra = {}, button = null) {
    if (!UUID.test(String(id)) || !requireAuth() || state.busy) return null;
    state.busy = true;
    if (button) button.disabled = true;
    try {
      const real = action === 'uninterest' ? 'interest' : action === 'reserve' ? 'confirm' : action;
      const payload = { id, ...extra, ...(action === 'uninterest' ? { on: false } : {}), ...(action === 'reserve' ? { reserve: true } : {}) };
      const d = await rpc('gimi_meet_v101', { p_action: real, p_data: payload });
      state.busy = false;
      if (action === 'repeat') {
        toast('Создано новое желание — подтверждения не переносятся');
        state.detail = null; closeModal(); await load(true); open(d.id);
        return d;
      }
      if (real === 'confirm') toast(d.result === 'confirmed' ? (d.status === 'group_ready' ? 'Группа собрана!' : 'Участие подтверждено') : d.result === 'reserve' ? 'Вы в резерве' : 'Последнее место только что заняли. Можно встать в резерв');
      else if (DONE[action]) toast(DONE[action]);
      if (viewCurrentV50?.key === detailKey(id) || viewCurrentV50?.key?.startsWith('meet-form:')) showDetailFromForm(d);
      patchRow(d);
      return d;
    } catch (error) {
      state.busy = false;
      toast(error.message || 'Не удалось выполнить действие');
      if (button) button.disabled = false;
      return null;
    }
  }
  function showDetailFromForm(d) {
    /* После формы возвращаемся в карточку желания: текущим видом снова становится она. */
    if (viewCurrentV50?.key !== detailKey(d.id)) enterViewV50(detailKey(d.id), () => open(d.id));
    showDetail(d);
  }

  /* ---------- Формы ---------- */
  function openCreate() {
    if (!requireAuth()) return;
    enterViewV50('meet-form:new', openCreate);
    const city = (typeof profile !== 'undefined' && profile?.city) || state.city || '';
    modal({
      title: 'Позвать людей',
      body: `<form class="meet-form-v101" data-meet-submit-v101="create" novalidate>
<p class="notice small">Опиши, чем хочется заняться и сколько людей нужно. Точные время и место появятся позже — когда наберутся желающие.</p>
<div class="fieldset"><span class="fieldlabel" id="meetFormatLabelV101">Формат</span><div class="meet-formats-v101 in-form" role="radiogroup" aria-labelledby="meetFormatLabelV101">${FORMATS.map(([key, label], index) => `<label class="chip meet-radio-v101"><input type="radio" name="format" value="${key}"${index === 0 ? ' checked' : ''}>${icon(key)}${label}</label>`).join('')}</div></div>
<div class="fieldset"><label class="fieldlabel" for="meetTitleInV101">Что делаем</label><input class="field" id="meetTitleInV101" name="title" required minlength="4" maxlength="120" placeholder="${FORMATS[0][3]}"></div>
<div class="fieldset"><label class="fieldlabel" for="meetCityInV101">Город</label><input class="field" id="meetCityInV101" name="city" required minlength="2" maxlength="100" value="${esc(city)}" placeholder="Екатеринбург" autocomplete="address-level2"></div>
<div class="fieldset"><label class="fieldlabel" for="meetTimeInV101">Когда примерно</label><input class="field" id="meetTimeInV101" name="time_hint" maxlength="120" placeholder="Суббота, вечер"></div>
<div class="meet-pair-v101"><div class="fieldset"><label class="fieldlabel" for="meetNeedInV101">Сколько людей нужно</label><input class="field" id="meetNeedInV101" name="needed" type="number" inputmode="numeric" min="2" max="200" required placeholder="20"></div>
<div class="fieldset"><label class="fieldlabel" for="meetBudgetInV101">Бюджет с человека, ₽</label><input class="field" id="meetBudgetInV101" name="budget" type="number" inputmode="numeric" min="0" max="1000000" placeholder="600"></div></div>
<div class="fieldset"><label class="fieldlabel" for="meetDescInV101">Подробности <span class="muted">(необязательно)</span></label><textarea class="field" id="meetDescInV101" name="description" rows="3" maxlength="1500" placeholder="Уровень, что взять с собой, пожелания к площадке"></textarea></div>
<button class="btn block" type="submit" data-main-action-v51>Опубликовать</button>
<p class="small muted meet-hint-v101">Желание увидят все. Контакты участников в карточке не показываются.</p></form>`
    });
  }
  function termsForm(kind, d) {
    const t = kind === 'change' ? d.terms : null, now = new Date();
    const start = t ? new Date(t.starts_at) : new Date(now.getTime() + 3 * 86400000), dead = t ? new Date(t.confirm_deadline) : new Date(now.getTime() + 2 * 86400000);
    if (!t) { start.setMinutes(0, 0, 0); dead.setMinutes(0, 0, 0); }
    return `<form class="meet-form-v101" data-meet-submit-v101="${kind}" data-id="${d.id}" novalidate>
<p class="notice small">${kind === 'change' ? 'Если изменить время, адрес или цену, все подтверждения сбросятся — участников попросят подтвердить заново.' : d.is_author ? 'Вы назначаете условия сами — они сразу станут условиями встречи, и участники смогут подтвердить участие.' : 'Автор увидит ваше предложение и сможет его выбрать. Контакты в карточке не показываются — связь через чат Гими.'}</p>
<div class="fieldset"><label class="fieldlabel" for="meetStartInV101">Дата и время встречи</label><input class="field" id="meetStartInV101" name="starts_at" type="datetime-local" required value="${localInput(start)}" min="${localInput(now)}"></div>
<div class="fieldset"><label class="fieldlabel" for="meetAddrInV101">Адрес</label><input class="field" id="meetAddrInV101" name="address" required minlength="4" maxlength="300" value="${esc(t?.address || '')}" placeholder="Улица, дом, название площадки"></div>
<div class="fieldset"><label class="fieldlabel" for="meetPriceInV101">Цена с человека, ₽</label><input class="field" id="meetPriceInV101" name="price" type="number" inputmode="numeric" min="0" max="1000000" required value="${t ? Number(t.price) : d.budget != null ? Number(d.budget) : ''}" placeholder="600"></div>
<div class="fieldset"><label class="fieldlabel" for="meetDeadInV101">Подтвердить участие до</label><input class="field" id="meetDeadInV101" name="confirm_deadline" type="datetime-local" required value="${localInput(dead)}" min="${localInput(now)}"></div>
<div class="fieldset"><label class="fieldlabel" for="meetNoteInV101">Примечание <span class="muted">(необязательно)</span></label><textarea class="field" id="meetNoteInV101" name="note" rows="2" maxlength="500" placeholder="Что входит в цену, как пройти">${esc(t?.note || '')}</textarea></div>
<button class="btn block" type="submit" data-main-action-v51>${kind === 'change' ? 'Сохранить условия' : d.is_author ? 'Назначить условия' : 'Отправить предложение'}</button></form>`;
  }
  function openForm(kind, id) {
    const d = state.detail;
    if (!d || d.id !== id || !requireAuth()) return;
    enterViewV50('meet-form:' + kind + ':' + id, () => open(id));
    if (kind === 'cancel') {
      modal({ title: 'Отменить встречу', body: `<form class="meet-form-v101" data-meet-submit-v101="cancel" data-id="${id}" novalidate><p class="notice small">Все, кто отметил интерес или подтвердил участие, получат уведомление об отмене. Вернуть желание будет нельзя.</p><div class="fieldset"><label class="fieldlabel" for="meetReasonInV101">Причина <span class="muted">(необязательно)</span></label><textarea class="field" id="meetReasonInV101" name="reason" rows="2" maxlength="300" placeholder="Например: поле закрыто на ремонт"></textarea></div><button class="btn block meet-danger-v101" type="submit">Отменить встречу</button><button class="btn ghost block" type="button" data-meet-back-v101="${id}">Не отменять</button></form>` });
      return;
    }
    modal({ title: kind === 'change' ? 'Изменить условия' : d.is_author ? 'Организую сам' : 'Предложить условия', body: termsForm(kind, d) });
  }
  async function submit(form) {
    const kind = form.dataset.meetSubmitV101, id = form.dataset.id, f = new FormData(form), button = form.querySelector('[type=submit]');
    const value = name => String(f.get(name) || '').trim();
    const fail = (name, text) => { toast(text); form.elements[name]?.focus(); };
    if (kind === 'create') {
      const needed = Number(value('needed'));
      if (value('title').length < 4) return fail('title', 'Напиши, что делаем — хотя бы 4 символа');
      if (value('city').length < 2) return fail('city', 'Укажи город');
      if (!Number.isInteger(needed) || needed < 2 || needed > 200) return fail('needed', 'Сколько людей нужно: от 2 до 200');
      if (value('budget') && !(Number(value('budget')) >= 0)) return fail('budget', 'Проверь бюджет');
      if (state.busy || !requireAuth()) return;
      state.busy = true; button.disabled = true;
      try {
        const d = await rpc('gimi_meet_v101', { p_action: 'create', p_data: { title: value('title'), format: value('format'), city: value('city'), time_hint: value('time_hint'), needed, budget: value('budget'), description: value('description') } });
        state.busy = false;
        toast('Желание опубликовано');
        if (!isOpen()) navigate('meet');
        state.scope = 'active'; state.format = ''; state.city = '';
        showDetailFromForm(d); load(true);
      } catch (error) { state.busy = false; button.disabled = false; toast(error.message); }
      return;
    }
    if (kind === 'cancel') { await act('cancel', id, { reason: value('reason') }, button); return; }
    const starts = new Date(value('starts_at')), dead = new Date(value('confirm_deadline'));
    if (isNaN(starts) || starts <= new Date()) return fail('starts_at', 'Дата и время встречи должны быть в будущем');
    if (value('address').length < 4) return fail('address', 'Укажи адрес');
    if (value('price') === '' || !(Number(value('price')) >= 0)) return fail('price', 'Укажи цену с человека (0 — бесплатно)');
    if (isNaN(dead) || dead <= new Date() || dead > starts) return fail('confirm_deadline', 'Срок подтверждения — в будущем и не позже начала встречи');
    const before = state.detail;
    const d = await act(kind === 'change' ? 'change_terms' : 'propose', id, { starts_at: starts.toISOString(), confirm_deadline: dead.toISOString(), address: value('address'), price: Number(value('price')), note: value('note') }, button);
    if (!d) return;
    if (kind === 'change') toast(before?.terms && d.terms.version !== before.terms.version ? 'Условия изменены — участников попросили подтвердить заново' : 'Условия сохранены');
    else toast(d.is_author ? 'Условия назначены — участники получат уведомление' : 'Предложение отправлено автору');
  }

  /* ---------- Ссылка на желание ---------- */
  function link(id) { const url = new URL(location.href); url.search = ''; url.hash = ''; url.searchParams.set('meet', id); return url.href; }
  async function share(id) {
    const url = link(id), title = 'Кто со мной? — Гими: ' + (state.detail?.title || '');
    try {
      if (navigator.share) await navigator.share({ title, url });
      else if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(url); toast('Ссылка скопирована'); }
      else prompt('Ссылка на желание', url);
    } catch (error) { if (error.name !== 'AbortError') toast('Не удалось поделиться ссылкой'); }
  }
  async function openLinked() {
    const id = new URLSearchParams(location.search).get('meet');
    if (!id || !UUID.test(id)) return;
    const clean = new URL(location.href); clean.searchParams.delete('meet');
    history.replaceState(history.state, '', clean.pathname + clean.search + clean.hash);
    for (let tries = 0; tries < 40 && !client(); tries += 1) await new Promise(resolve => setTimeout(resolve, 250));
    if (!client()) return;
    navigate('meet'); open(id);
  }

  /* ---------- События ---------- */
  page.addEventListener('click', event => {
    const target = event.target.closest('[data-meet-new-v101],[data-meet-scope-v101],[data-meet-format-v101],[data-meet-reload-v101],[data-meet-card-v101]');
    if (!target) return;
    if (target.matches('[data-meet-new-v101]')) return openCreate();
    if (target.matches('[data-meet-reload-v101]')) return load();
    if (target.matches('[data-meet-scope-v101]')) {
      const scope = target.dataset.meetScopeV101;
      if (scope === 'mine' && !requireAuth()) return;
      state.scope = scope; return load();
    }
    if (target.matches('[data-meet-format-v101]')) { state.format = target.dataset.meetFormatV101; return load(); }
    open(target.dataset.meetCardV101);
  });
  page.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-meet-card-v101]')) { event.preventDefault(); open(event.target.dataset.meetCardV101); }
  });
  citySelect.addEventListener('change', () => { state.city = citySelect.value; load(); });
  const box = document.getElementById('modal');
  box?.addEventListener('click', event => {
    const target = event.target.closest('[data-meet-act-v101],[data-meet-form-v101],[data-meet-chat-v101],[data-meet-share-v101],[data-meet-back-v101]');
    if (!target) return;
    if (target.dataset.meetBackV101) return open(target.dataset.meetBackV101);
    if (target.dataset.meetShareV101) return share(target.dataset.meetShareV101);
    if (target.dataset.meetChatV101) { if (typeof startDirectSellerV237 === 'function') startDirectSellerV237(target.dataset.meetChatV101); return; }
    if (target.dataset.meetFormV101) return openForm(target.dataset.meetFormV101, target.dataset.id);
    if (target.dataset.ask && !confirm(target.dataset.ask)) return;
    act(target.dataset.meetActV101, target.dataset.id, target.dataset.proposal ? { proposal_id: target.dataset.proposal } : {}, target);
  });
  box?.addEventListener('submit', event => {
    const form = event.target.closest('[data-meet-submit-v101]');
    if (!form) return;
    event.preventDefault(); submit(form);
  });
  box?.addEventListener('change', event => {
    if (!event.target.matches('.meet-form-v101 input[name=format]')) return;
    const title = event.target.form.elements.title;
    if (title) title.placeholder = format(event.target.value)[3];
  });

  /* ---------- Открытие раздела, обновление счётчиков ---------- */
  function sync() { if (isOpen()) { paintFilters(); load(state.loaded); } }
  const navigateBase = navigate;
  navigate = function () { const was = isOpen(); const result = navigateBase.apply(this, arguments); if (isOpen() && !was) { window.scrollTo(0, 0); sync(); } return result; };
  if (typeof refreshAll === 'function') {
    const refreshBase = refreshAll;
    refreshAll = async function () { const result = await refreshBase.apply(this, arguments); if (isOpen()) load(true); return result; };
  }
  state.timer = setInterval(() => {
    if (document.hidden || state.busy) return;
    if (state.detail && detailShown(state.detail.id)) refreshDetail();
    else if (isOpen() && !$('overlay')?.classList.contains('show')) load(true);
  }, 20000);

  /* ---------- Входы в раздел: плитка на главной, «Все разделы», переключатель каталога ---------- */
  const paths = document.querySelector('.home-paths-v32');
  if (paths && !paths.querySelector('[data-meet-entry-v101]')) {
    const tile = document.createElement('button');
    tile.type = 'button'; tile.className = 'home-path-v32 meet-entry-v101'; tile.dataset.meetEntryV101 = ''; tile.dataset.lineV56 = 'meet';
    tile.innerHTML = `<span class="home-line-v56 line-icon-v56">${icon('other')}</span><strong>Кто со мной?</strong><small>Позвать людей на футбол, картинг, кино</small>`;
    tile.onclick = () => navigate('meet');
    paths.append(tile);
  }
  if (typeof sectionsV40 !== 'undefined' && Array.isArray(sectionsV40) && !sectionsV40.some(item => item[0] === 'meet')) {
    const at = sectionsV40.findIndex(item => item[0] === 'crowd');
    sectionsV40.splice(at < 0 ? sectionsV40.length : at + 1, 0, ['meet', '', 'Кто со мной?']);
  }
  for (const bar of document.querySelectorAll('.extra-sections-v40')) {
    if (bar.querySelector('[data-meet-entry-v101]')) continue;
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'btn ghost'; button.dataset.meetEntryV101 = ''; button.textContent = 'Кто со мной?';
    button.onclick = () => navigate('meet');
    (bar.querySelector('.mini-link') || bar.lastChild).before(button);
  }

  window.gimiMeetV101 = { open, openCreate, reload: () => load() };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openLinked); else openLinked();
})();
