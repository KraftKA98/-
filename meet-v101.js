/* Гимми 101–102 — раздел «Идём вместе»: люди сами собирают компанию на занятие.
   «Мне интересно» — бесплатная отметка. Место занимает только аванс, который подтвердил провайдер оплаты.
   Суммы, места, резерв, удержания, возвраты, права и сроки считает сервер; здесь только показ. */
(() => {
  const home = document.getElementById('home');
  if (!home || typeof navigate !== 'function') return;


  /* Окно-билет (п. 423): файл загружается по требованию, поэтому и вид окна — здесь. */
  gimmiCore.style('meet-ticket-v164', `
.meet-ticket-v164{display:grid;gap:var(--g-space-2);padding:var(--g-space-4);border:1px solid var(--g-line);border-radius:var(--g-radius-lg);background:var(--g-surface)}
.meet-ticket-v164>*{margin:0}
.meet-when-v164{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:0 var(--g-space-3);color:var(--g-ink)}
.meet-when-v164 span{font-size:var(--fs-18);font-weight:600}
.meet-when-v164 strong{font-size:var(--fs-40);font-weight:750;line-height:1.05}
.meet-when-v164 strong.is-text{font-size:var(--fs-22);line-height:1.25}
.meet-when-v164 strong.is-text+span{font-size:var(--fs-14);font-weight:400;color:var(--g-muted)}
.meet-place-v164{display:flex;gap:var(--g-space-2);font-size:var(--fs-16);line-height:1.4;overflow-wrap:anywhere}
.meet-place-v164 .ui-icon{flex:none;width:20px;height:20px;margin:1px 0 0;color:var(--g-green)}
.meet-cut-v164{height:0;margin:var(--g-space-1) calc(-1*var(--g-space-4));border-top:2px dashed var(--g-line)}
.meet-dots-v164{display:flex;flex-wrap:wrap;gap:6px}
.meet-dots-v164 i{width:20px;height:20px;border:2px solid var(--g-sage);border-radius:50%}
.meet-dots-v164 i.is-on{background:var(--g-green);border-color:var(--g-green)}
.meet-left-v164{font-size:var(--fs-18);font-weight:600;color:var(--g-ink)}
.meet-ask-v164{padding:var(--g-space-3) var(--g-space-4);border-radius:var(--g-radius-md);background:var(--g-warn-bg);color:var(--g-warn-ink)}
.meet-detail-v101 .meet-ask-v164>*{margin:0;color:inherit}
.meet-rows-v164{padding:0;list-style:none;border-bottom:1px solid var(--g-line)}
.meet-rows-v164 li{border-top:1px solid var(--g-line)}
.meet-rows-v164 button,.meet-rows-v164 .is-text{display:flex;align-items:center;justify-content:space-between;gap:var(--g-space-3);width:100%;min-height:48px;padding:var(--g-space-2) 0;border-inline:0;border-bottom:0;font:inherit;color:inherit;text-align:left}
.meet-rows-v164 button{border:0;background:none;cursor:pointer}
.meet-rows-v164 b{display:block;font-weight:600}
.meet-rows-v164 small{display:block;font-size:var(--fs-13);color:var(--g-muted)}
.meet-rows-v164 .ui-icon{flex:none;width:18px;height:18px;margin:0;color:var(--g-muted)}
.meet-foot-v164{position:sticky;bottom:calc(-24px - env(safe-area-inset-bottom));z-index:3;display:flex;gap:var(--g-space-2);margin:0 -18px;padding:10px 18px calc(10px + env(safe-area-inset-bottom));background:var(--milk-2,var(--g-milk));border-top:1px solid var(--g-line)}
.meet-detail-v101>.meet-foot-v164{margin:0 -18px}
.meet-foot-v164 .btn{flex:1 1 auto;min-width:0;margin:0;padding-inline:10px}
.modal:has(.meet-foot-v164){scroll-padding-bottom:calc(76px + env(safe-area-inset-bottom))}
/* Аудит 116, п. 695: на компьютере условия встреч — левой панелью, как фильтры у желаний; на телефоне обёртки не видно. */
.meet-side-v164,.meet-side-v164>div{display:contents}
@media (min-width:1024px){
.meet-side-v164{display:block;position:absolute;top:28px;bottom:28px;left:24px;width:var(--side-v164)}
.meet-side-v164>div{position:sticky;top:calc(var(--header-h-v77,58px) + 16px);display:grid;grid-template-columns:minmax(0,1fr);gap:14px;padding:16px;border:1px solid var(--g-line);border-radius:var(--g-radius-lg);background:var(--g-paper)}
.meet-side-v164>div>*{margin:0;padding:0}
.meet-side-v164 .meet-how-v164{order:1}
.meet-side-v164 .meet-filters-v101{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
.meet-side-v164 .meet-scope-v101{display:grid;grid-template-columns:3fr 1.6fr 2.2fr;gap:0;margin:0;padding:4px}
.meet-side-v164 .meet-scope-v101 .tab{min-width:0;padding-inline:2px;font-size:13px}
.meet-side-v164 .meet-city-v101{max-width:none}
.meet-side-v164 .meet-formats-v101{flex-wrap:wrap;overflow:visible}
#meet .meet-head-v101{margin-top:16px}
#meet .meet-list-v101{grid-template-columns:repeat(auto-fill,minmax(max(320px,(100% - 24px)/3),1fr));margin-top:20px}
}
@media (min-width:1024px) and (max-width:1100px){#meet .meet-list-v101{grid-template-columns:minmax(0,1fr)}}`, 'screens');

  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const ICON = {
    football:
      '<circle cx="12" cy="12" r="9"/><path d="m12 7.5 4 2.9-1.5 4.7h-5L8 10.4z"/><path d="M12 3v4.5M3.6 9.5 8 10.4M5.8 18.5l3.7-3.4M18.2 18.5l-3.7-3.4M20.4 9.5 16 10.4"/>',
    sport: '<path d="M4 9v6M7 6.5v11M17 6.5v11M20 9v6M7 12h10"/>',
    karting:
      '<circle cx="6.5" cy="16.5" r="2.5"/><circle cx="17.5" cy="16.5" r="2.5"/><path d="M9 16.5h6M4 14l2-5h5l3 5M14 14h6l-1-4h-3"/>',
    cinema:
      '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M7.5 5v14M16.5 5v14M3 9.5h4.5M3 14.5h4.5M16.5 9.5H21M16.5 14.5H21"/>',
    boardgames:
      '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="8.6" cy="8.6" r=".9"/><circle cx="15.4" cy="8.6" r=".9"/><circle cx="12" cy="12" r=".9"/><circle cx="8.6" cy="15.4" r=".9"/><circle cx="15.4" cy="15.4" r=".9"/>',
    hike: '<path d="m3 19 6-11 4 6 2.5-3.5L21 19z"/><circle cx="17" cy="6" r="1.6"/>',
    book: '<path d="M12 6.5C10 5 7.5 4.5 4 4.8v13.4c3.5-.3 6 .2 8 1.7 2-1.5 4.5-2 8-1.7V4.8c-3.5-.3-6 .2-8 1.7zM12 6.5v13.4"/>',
    other:
      '<circle cx="8" cy="9" r="3"/><circle cx="16.5" cy="10" r="2.4"/><path d="M2.8 19c.6-3 2.6-4.6 5.2-4.6s4.6 1.6 5.2 4.6M14.6 14.6c2.8-.5 5.4.9 6.4 4.4"/>'
  };
  const FORMATS = [
    ['football', 'Футбол', 'Футбол в субботу вечером'],
    ['sport', 'Спорт', 'Волейбол в зале в среду'],
    ['book', 'Книжный клуб', 'Обсуждаем книгу месяца в четверг'],
    ['cinema', 'Кино', 'Закрытый показ в пятницу'],
    ['boardgames', 'Настолки', 'Вечер настольных игр'],
    ['hike', 'Поход', 'Прогулка на гору в выходные'],
    ['other', 'Другое', 'Мастер-класс по керамике']
  ];
  const STATUS = {
    gathering: 'Собираем группу',
    terms_set: 'Собираем группу',
    group_ready: 'Группа собрана, ждём бронь',
    booked: 'Площадка подтверждена',
    done: 'Встреча состоялась',
    cancelled: 'Отменено',
    expired: 'Срок истёк'
  };
  const CLOSED = ['done', 'cancelled', 'expired'];
  /* Аудит 119, пп. 837 и 840: finish — «не состоялась» или «отменена в день встречи»; paused — модератор скрыл встречу или организатор ограничен. */
  const missed = d => d.missed || d.finish === 'not_held';
  const statusText = d =>
    missed(d) ? 'Не состоялась' : d.paused && !CLOSED.includes(d.status) ? 'Приостановлена' : d.finish === 'day_cancel' ? 'Отменена в день встречи' : STATUS[d.status] || '';
  const statusKey = d => (missed(d) || (d.paused && !CLOSED.includes(d.status)) ? 'cancelled' : d.status);
  /* Форматы, которые больше не предлагаются: старые встречи с ними открываются и подписываются как раньше. */
  const LEGACY = { karting: ['karting', 'Картинг', ''] };
  const format = key => FORMATS.find(item => item[0] === key) || LEGACY[key] || FORMATS[FORMATS.length - 1];
  const icon = key =>
    `<svg class="meet-icon-v101" viewBox="0 0 24 24" aria-hidden="true">${ICON[key] || ICON.other}</svg>`;
  const priceText = value => (Number(value) === 0 ? 'бесплатно' : gimmiCore.money(value));
  const when = iso => {
    const d = new Date(iso);
    return isNaN(d)
      ? ''
      : d.toLocaleString('ru-RU', {
          weekday: 'short',
          day: 'numeric',
          month: 'long',
          hour: '2-digit',
          minute: '2-digit'
        });
  };
  const plural = gimmiCore.pluralWord; // аудит, п. 099: общий помощник ядра
  const people = n => n + ' ' + plural(n, 'человек', 'человека', 'человек');
  const localInput = date => {
    const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return d.toISOString().slice(0, 16);
  };

  const state = {
    rows: [],
    cities: [],
    city: '',
    format: '',
    scope: 'active',
    loading: false,
    error: '',
    loaded: false,
    seq: 0,
    detail: null,
    draft: null,
    html: '',
    late: false,
    busy: false,
    timer: 0
  };

  /* ---------- Страница: обычный раздел сайта, его открывает тот же navigate() ---------- */
  const page = document.getElementById('meet');
  page.setAttribute('aria-labelledby', 'meetTitleV101');
  page.innerHTML = `
<!-- 164.3.19 (аудит, п. 042): шапка как у «Желаний» и «Совместных покупок» — заголовок и кнопка, ниже вкладки, описание свёрнуто -->
<div class="meet-head-v101"><h2 id="meetTitleV101" class="title-v76" aria-level="1">Идём <em>вместе</em></h2>
  <button type="button" class="btn ghost" data-meet-new-v101 data-icon="plus" aria-label="Позвать людей"><span class="cc-long-v163">Позвать людей</span><span class="cc-short-v163">Позвать</span></button></div>
<div class="catalog-kinds-v60 meet-kinds-v152" id="meetKindsV163"></div>
<div class="meet-side-v164"><div><details class="meet-how-v164"><summary>Как это работает</summary><p class="meet-lead-v101">Позови людей на футбол, в книжный клуб или в кино. Сначала собираем группу, потом организатор подтверждает площадку.</p></details>
<div class="meet-filters-v101">
  <div class="tabs meet-scope-v101" role="group" aria-label="Какие встречи показывать">
    <button type="button" class="tab" data-meet-scope-v101="active" aria-pressed="true">Актуальные</button>
    <button type="button" class="tab" data-meet-scope-v101="mine" aria-pressed="false">Мои</button>
    <button type="button" class="tab" data-meet-scope-v101="history" aria-pressed="false">История</button>
  </div>
  <label class="meet-city-v101"><span class="sr-only">Город</span><select class="field" id="meetCityV101" aria-label="Город"><option value="">Все города</option></select></label>
</div>
<div class="meet-formats-v101" id="meetFormatsV101" role="group" aria-label="Формат встречи"></div></div></div>
<div id="meetListV101" class="meet-list-v101" aria-live="polite"></div>
<p class="meet-foot-v101">«Мне интересно» — бесплатная отметка, не бронь. ГИММИ не принимает деньги за встречи: если скидываетесь, отдай свою часть организатору на месте. Не переводи ничего заранее. Участвовать могут только пользователи 18+. <a href="./rules.html#meet">Правила раздела</a></p>`;

  /* 163: та же панель разделов, что в каталоге (catalog-v60); нажатия обрабатывает действие «catalog-section». */
  if (typeof catalogSectionsV163 !== 'undefined') catalogSectionsV163.bar(page.querySelector('#meetKindsV163'), 'meet');
  const box = document.getElementById('modal'),
    list = page.querySelector('#meetListV101'),
    citySelect = page.querySelector('#meetCityV101'),
    formatBar = page.querySelector('#meetFormatsV101');

  function client() {
    return typeof db !== 'undefined' && db ? db : null;
  }
  async function rpc(name, args) {
    const api = client();
    if (!api) throw Error('Нет соединения с сервером');
    const { data, error } = await Promise.resolve(api.rpc(name, args)).catch(error => ({ error }));
    if (!error) return data;
    /* Аудит 119, п. 843: русский отказ сервера — как есть, остальное — общим переводом («Нет связи с сервером…»). lost — ответа
       не было: запись могла и пройти. П. 525: запрос с номером отправки — повтор безопасен. */
    const lost = gimmiCore.once.lost(error);
    throw Object.assign(Error((args?.p_data?.client_key && lost) || (/[а-яё]/i.test(error.message || '') ? error.message : gimmiCore.humanError(error))), { lost: !!lost });
  }
  /* П. 843: ответ на запись потерялся — спрашиваем встречу заново. Действие прошло — возвращаем её так, будто ответ дошёл. */
  const same = (a, b) => new Date(a).getTime() === new Date(b).getTime();
  const LANDED = {
    pay_start: d => ({ confirmed: 'confirmed', paying: 'hold' })[d.me?.state],
    reserve: d => ({ confirmed: 'confirmed', reserve: 'reserve' })[d.me?.state],
    reconfirm: d => d.me?.state === 'confirmed',
    stay: d => d.me?.state === 'confirmed' && !d.me.asked_from,
    decline: d => !['confirmed', 'reserve', 'paying', 'stale_paid'].includes(d.me?.state),
    interest: d => d.me?.interested,
    uninterest: d => !d.me?.interested,
    cancel: d => d.status === 'cancelled',
    no_booking: d => d.status === 'cancelled',
    mark_booked: d => d.status === 'booked',
    mark_done: d => d.status === 'done',
    mark_missed: d => d.status === 'done',
    rename: (d, sent) => d.title === sent.title,
    propose: (d, sent) => (d.terms && d.is_author ? [d.terms] : d.proposals || []).some(x => (x.is_mine || d.is_author) && same(x.starts_at, sent.starts_at) && x.address === sent.address),
    change_terms: (d, sent) => d.terms && same(d.terms.starts_at, sent.starts_at) && d.terms.address === sent.address && (d.terms.note || '') === (sent.note || '')
  };
  async function landed(action, id, sent) {
    if (!LANDED[action]) return null;
    try {
      const d = await rpc('gimi_meet_get_v101', { p_id: id }), ok = LANDED[action](d, sent);
      return ok ? { ...d, ...(ok !== true && { result: ok }) } : null;
    } catch {
      return null; // связи всё ещё нет — спросим, когда она вернётся (online)
    }
  }
  const isOpen = () => typeof mode !== 'undefined' && mode === 'meet';
  const signedIn = () => typeof user !== 'undefined' && !!user;

  /* ---------- Лента ---------- */
  const filterKey = () => JSON.stringify([state.format, state.city, state.scope, state.cities]);
  function paintFilters() {
    state.filters = filterKey();
    formatBar.innerHTML =
      `<button type="button" class="chip" data-meet-format-v101="" aria-pressed="${state.format === ''}">Все</button>` +
      FORMATS.map(
        ([key, label]) =>
          `<button type="button" class="chip" data-meet-format-v101="${key}" aria-pressed="${state.format === key}">${icon(key)}${label}</button>`
      ).join('');
    const cities = [...new Set([...state.cities, state.city].filter(Boolean))];
    citySelect.innerHTML =
      '<option value="">Все города</option>' +
      cities.map(city => `<option value="${esc(city)}">${esc(city)}</option>`).join('');
    citySelect.value = state.city;
    for (const tab of page.querySelectorAll('[data-meet-scope-v101]')) {
      const on = tab.dataset.meetScopeV101 === state.scope;
      tab.setAttribute('aria-pressed', on);
      tab.classList.toggle('active', on);
    }
  }
  function counter(row) {
    if (row.status === 'cancelled' || row.status === 'expired')
      return `<div class="meet-count-v101 is-closed"><small>${row.status === 'cancelled' ? 'Встреча отменена' + (row.finish ? ' в день встречи' : '') : 'Встреча не состоялась'}${row.closed_reason ? ': ' + esc(row.closed_reason).toLowerCase() : ''}. Мест и брони нет.</small></div>`;
    if (row.status === 'done')
      return `<div class="meet-count-v101 is-closed"><small>Встреча ${missed(row) ? 'не состоялась · собирались' : 'состоялась · участвовали'}: ${people(row.confirmed)}</small></div>`;
    const hasTerms = !!row.terms;
    const main = hasTerms ? row.confirmed : row.interested;
    const share = Math.max(0, Math.min(100, Math.round((main / row.needed) * 100)));
    return `<div class="meet-count-v101"><div class="meet-count-line-v101"><strong>${main} из ${row.needed}</strong><span>${hasTerms ? 'заняли место' : 'интересуются'}</span></div>
<div class="meet-bar-v101" role="img" aria-label="${main} из ${row.needed}"><i style="width:${share}%"></i></div>
${hasTerms ? `<small>Интересуются: ${people(row.interested)}${row.holding ? ' · оплачивают: ' + row.holding : ''}${row.reserve ? ' · в резерве: ' + row.reserve : ''}</small>` : ''}</div>`;
  }
  /* Дата в ленте и карточке: после выбора условий — только из условий; до этого — пожелание автора с пометкой. */
  const mainTime = row =>
    row.terms ? when(row.terms.starts_at) : row.time_hint ? 'предварительно: ' + row.time_hint : 'дата обсуждается';
  const DAYS = [
    ['воскресень', 'воскресенье'],
    ['понедельник', 'понедельник'],
    ['вторник', 'вторник'],
    ['сред', 'среда'],
    ['четверг', 'четверг'],
    ['пятниц', 'пятница'],
    ['суббот', 'суббота']
  ];
  /* В названии назван другой день недели, чем в выбранных условиях? Название сервер сам не меняет. */
  function titleDayClash(d) {
    if (!d.terms || CLOSED.includes(d.status)) return null;
    const start = new Date(d.terms.starts_at);
    if (isNaN(start)) return null;
    const title = String(d.title || '').toLowerCase(),
      named = DAYS.map(([stem], index) => (new RegExp('(^|[^а-яё])' + stem).test(title) ? index : -1)).filter(
        index => index >= 0
      );
    if (!named.length || named.includes(start.getDay())) return null;
    /* «назначена на среду»: день — в винительном падеже */
    return {
      said: DAYS[named[0]][1],
      real: DAYS[start.getDay()][1].replace(/а$/, 'у') + ', ' + start.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
    };
  }
  function myBadge(row) {
    const me = row.me;
    if (row.is_author) return '<span class="meet-me-v101">Твоя встреча</span>';
    if (!me) return '';
    const pay = me.payment;
    if (me.state === 'confirmed' && me.asked_from) return '<span class="meet-me-v101 is-alert">Встречу перенесли — нужен ответ</span>';
    if (me.state === 'confirmed')
      return `<span class="meet-me-v101">${pay && pay.status === 'paid' ? 'Место оплачено' : 'Ты участвуешь'}</span>`;
    if (me.state === 'paying') return '<span class="meet-me-v101 is-alert">Заверши оплату аванса</span>';
    if (me.state === 'stale_paid')
      return '<span class="meet-me-v101 is-alert">Условия изменились — нужно твоё решение</span>';
    if (me.state === 'reserve')
      return `<span class="meet-me-v101">${me.spot_open ? 'Место освободилось — займи его' : 'Ты в резерве'}</span>`;
    if (me.state === 'stale') return '<span class="meet-me-v101 is-alert">Условия изменились — займи место снова</span>';
    if (pay && pay.status === 'refund_pending')
      return '<span class="meet-me-v101 is-alert">Возврат аванса оформляется</span>';
    if (pay && pay.status === 'refunded') return '<span class="meet-me-v101">Аванс возвращён</span>';
    if (me.interested) return '<span class="meet-me-v101">Тебе интересно</span>';
    return '';
  }
  function card(row) {
    const f = format(row.format),
      closed = CLOSED.includes(row.status);
    const price = row.terms
      ? priceText(row.terms.price) + (Number(row.terms.price) ? ' с человека' : '')
      : row.budget != null
        ? (Number(row.budget) ? 'до ' + priceText(row.budget) + ' с человека' : 'бесплатно')
        : 'бюджет обсуждается';
    const time = mainTime(row);
    return `<article class="card meet-card-v101${closed ? ' is-closed' : ''}" data-meet-card-v101="${row.id}"${state.scope === 'active' && signedIn() && !row.is_author && !closed ? ' data-hide-v164' : ''} tabindex="0" role="button" aria-label="${esc(row.title)}">
<div class="meet-card-top-v101"><span class="meet-format-v101">${icon(row.format)}${f[1]}</span><span class="meet-status-v101" data-status="${statusKey(row)}">${statusText(row)}</span></div>
<h3>${esc(row.title)}</h3>
<ul class="meet-meta-v101"><li>${esc(row.city)}</li><li>${esc(time)}</li><li>${esc(price)}</li></ul>
${counter(row)}${myBadge(row)}</article>`;
  }
  /* Аудит 116, п. 679: список переписываем, только когда он изменился; пока карточка сдвинута или под пальцем — ждём. */
  let pressed = null;
  const held = () => !!pressed?.isConnected || !!window.gimmiSwipe?.held(list);
  function put(html) {
    if (html === state.html) return;
    state.html = html;
    list.innerHTML = html;
  }
  const settle = () => state.late && !held() && paintList();
  list.addEventListener('pointerdown', event => (pressed = event.target.closest('[data-meet-card-v101]')));
  const release = () => {
    if (!pressed) return;
    pressed = null;
    setTimeout(settle, 400); // после нажатия, которое придёт следом: карточка под ним ещё прежняя
  };
  for (const name of ['pointerup', 'pointercancel']) addEventListener(name, release);
  document.addEventListener('gimmi:swiped', settle);
  function paintList(quiet = false) {
    state.late = quiet && held();
    if (state.late) return;
    if (state.loading && !state.loaded) {
      put('<p class="loader">Загружаем встречи…</p>');
      return;
    }
    if (state.error) {
      put(`<div class="empty"><p>${esc(state.error)}</p><button type="button" class="btn ghost" data-meet-reload-v101>Повторить</button></div>`);
      return;
    }
    /* 164.3.115: скрытые встречи не показываем только в «Актуальных»; в «Моих» и «Истории» они остаются */
    const rows = state.scope === 'active' ? state.rows.filter(row => !workspaceHiddenCards.has(row.id)) : state.rows,
      hidden = state.scope === 'active' ? hiddenLinkV164('meet') : '';
    if (!rows.length) {
      const filtered = state.city || state.format;
      put(
        state.scope === 'history'
          ? '<div class="empty"><h3>В истории пока пусто</h3><p>Здесь остаются состоявшиеся, отменённые и не собравшиеся встречи.</p></div>'
          : state.scope === 'mine'
            ? '<div class="empty"><h3>Здесь появятся твои встречи</h3><p>Желания, которые ты создаёшь или где отмечаешь интерес.</p><button type="button" class="btn" data-meet-new-v101>Позвать людей</button></div>'
            : `<div class="empty"><h3>${filtered ? 'По этому фильтру пока пусто' : hidden ? 'Новых встреч пока нет' : 'Пока никто никого не позвал'}</h3><p>${filtered ? 'Попробуй другой город или формат — или позови людей сам.' : hidden ? 'Остальные ты скрыл — их можно вернуть.' : 'Стань первым: опиши, чем хочется заняться, и сколько людей нужно.'}</p><button type="button" class="btn" data-meet-new-v101>Позвать людей</button></div>${hidden}`
      );
      return;
    }
    put(rows.map(card).join('') + hidden);
  }
  async function load(quiet = false) {
    const seq = ++state.seq;
    if (state.scope === 'mine' && !signedIn()) state.scope = 'active';
    if (!quiet) {
      state.loading = true;
      state.error = '';
      paintFilters();
      paintList();
    }
    try {
      const [rows, cities] = await Promise.all([
        rpc('gimi_meet_feed_v101', {
          p_city: state.city || null,
          p_format: state.format || null,
          p_scope: state.scope,
          p_limit: 60
        }),
        rpc('gimi_meet_cities_v101', {})
      ]);
      if (seq !== state.seq) return;
      state.rows = Array.isArray(rows) ? rows : [];
      state.cities = Array.isArray(cities) ? cities : [];
      state.error = '';
      state.loaded = true;
    } catch (error) {
      if (seq !== state.seq) return;
      if (quiet && state.loaded) return;
      state.error = error.message || 'Не удалось загрузить раздел';
    }
    state.loading = false;
    if (state.filters !== filterKey()) paintFilters();
    paintList(quiet);
  }

  /* ---------- Карточка желания ---------- */
  /* Дата встречи при создании: выбирается в календаре, в карточке показывается словами. */
  const today = (plus = 0) => {
    const d = new Date(Date.now() + plus * 86400000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const dateText = iso => {
    const d = new Date(iso + 'T12:00:00');
    return isNaN(d)
      ? ''
      : d.toLocaleDateString('ru-RU', {
          weekday: 'short',
          day: 'numeric',
          month: 'long',
          ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {})
        });
  };
  const cash = gimmiCore.money;
  /* Аудит 116, п. 669: пока приём авансов выключен, записаться можно только на встречу с ценой 0 ₽ — о сумме люди
     договариваются в примечании и отдают её организатору на месте. Цену больше нуля форма в это время не отправляет. */
  const noPay = d => !d.pay_mode || d.pay_mode === 'off';
  const priced = d => Number(d.terms?.deposit) > 0;
  function shareNote(d, t) {
    const note = String(t?.note || '').trim(),
      sum = Number(t ? t.price : d.budget);
    if (!(sum > 0) || /скидыва/i.test(note)) return note;
    return `Скидываемся по ${cash(sum)} на месте${note ? '. ' + note : ''}`.slice(0, 500);
  }
  /* «пт, 9 января», «9 января 2027 г.» из желания → 2027-01-09. Свободный текст («в выходные») дня не называет. */
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  function wishDay(d) {
    const [, day, month, year] = String(d.time_hint || '').match(/(\d{1,2}) ([а-я]+)(?: (\d{4}))?/i) || [],
      at = MONTHS.indexOf(String(month).toLowerCase());
    if (at < 0) return '';
    const iso = [year || new Date(d.created_at || Date.now()).getFullYear(), String(at + 1).padStart(2, '0'), day.padStart(2, '0')].join('-');
    return dateText(iso) ? iso : '';
  }
  const dayText = iso => dateText(iso).replace(/ г\.$/, '');
  const dayOf = iso => localInput(new Date(iso)).slice(0, 10);
  const clock = iso => {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  };
  const split = t => (Number(t.deposit) > 0 ? `${cash(t.deposit)} сейчас, ${cash(t.rest)} на месте` : '');
  function termsRows(t, off) {
    return `<dl><div><dt>Когда</dt><dd>${esc(when(t.starts_at))}</dd></div><div><dt>Где</dt><dd>${esc(t.address)}</dd></div><div><dt>Цена</dt><dd>${esc(priceText(t.price))}${Number(t.price) ? ' с человека' : ''}</dd></div>${Number(t.deposit) > 0 && !off ? `<div><dt>Аванс 30%</dt><dd>${split(t)}</dd></div>` : ''}<div><dt>Сбор до</dt><dd>${t.deadline_invalid ? 'нужно исправить' : esc(when(t.confirm_deadline))}</dd></div></dl>
${t.note ? `<p class="meet-note-v101">${esc(t.note)}</p>` : ''}
<p class="small muted">Организует: ${esc(t.by_author ? 'автор встречи' : t.organizer_name)}${organizerRecord(t.organizer)}</p>`;
  }
  /* 164.3.81 (п. 286): сколько встреч человек провёл и на сколько не пришёл — по ответам участников. */
  const organizerRecord = record =>
    record
      ? `${record.held ? ` · провёл встреч: ${Number(record.held)}` : ''}${record.missed ? ` · <b>не пришёл: ${Number(record.missed)}</b>` : ''}`
      : '';
  function outcomeBlock(d) {
    if (!d.outcome?.open) return '';
    const answer = d.outcome.answer;
    const button = (happened, label) =>
      `<button type="button" class="btn ghost" data-action="meet-outcome" data-id="${d.id}" data-happened="${happened}" aria-pressed="${answer === happened}">${label}</button>`;
    return `<section class="meet-outcome-v164" aria-label="Как прошла встреча"><h3>Как прошла встреча?</h3>
<div class="meet-manage-actions-v101">${button(true, 'Встреча состоялась')}${button(false, 'Организатор не пришёл')}</div>
<p class="small muted">${answer == null ? 'Ответь одним нажатием.' : 'Ответ записан, его можно изменить в течение 14 дней.'} Организатор не видит, кто как ответил.</p></section>`;
  }
  /* Новый аудит, п. 423: окно встречи — билет. Каждый факт один раз: день и время крупно, место, ряд кружков и «Ещё 4 человека
     до четверга»; ниже описание и строки; «Интересно» и «Участвую» закреплены внизу. Слова об авансе — только у платной встречи. */
  const paidMeet = d => (priced(d) && !noPay(d)) || !!d.me?.payment;
  const back = (d, text) => (paidMeet(d) ? ' ' + text : '');
  const CIRCLES = 24;
  /* «до четверга, 18:00» — в ближайшие шесть дней, дальше — датой. */
  const DAY_BY = ['воскресенья', 'понедельника', 'вторника', 'среды', 'четверга', 'пятницы', 'субботы'];
  function byDay(iso) {
    const at = new Date(iso), now = new Date();
    if (isNaN(at)) return '';
    const days = Math.round((new Date(at.getFullYear(), at.getMonth(), at.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
    const day = days <= 0 ? 'сегодня' : days === 1 ? 'завтра' : days < 7 ? DAY_BY[at.getDay()] : at.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    return day + ', ' + clock(iso);
  }
  const until = iso => (byDay(iso).startsWith('сегодня') ? 'сегодня до ' + clock(iso) : 'до ' + byDay(iso));
  function seats(d) {
    const terms = !!d.terms, taken = Math.min(terms ? d.confirmed : d.interested, d.needed), left = d.needed - (terms ? d.confirmed : d.interested);
    const label = `${terms ? 'Занято' : 'Интересуются'} ${terms ? d.confirmed : d.interested} из ${d.needed}`;
    const row = d.needed <= CIRCLES
      ? `<div class="meet-dots-v164" role="img" aria-label="${label}">${Array.from({ length: d.needed }, (_, i) => `<i${i < taken ? ' class="is-on"' : ''}></i>`).join('')}</div>`
      : `<div class="meet-bar-v101" role="img" aria-label="${label}"><i style="width:${Math.round((taken / d.needed) * 100)}%"></i></div>`;
    const closed = CLOSED.includes(d.status);
    const line = closed
      ? d.status === 'done' ? (missed(d) ? 'Собирались: ' : 'Участвовали: ') + people(d.confirmed) : ''
      : ['group_ready', 'booked'].includes(d.status) || left <= 0
        ? terms ? 'Группа собрана' + (left < 0 || d.confirmed > d.needed ? ': ' + people(d.confirmed) : '') : 'Желающих хватает — осталось выбрать время и место'
        : terms && d.terms.deadline_invalid
          ? 'Срок сбора нужно исправить'
          : `Ещё ${people(left)}${terms ? ' ' + esc(until(d.terms.confirm_deadline)) : ' — и можно собираться'}`;
    const extra = closed ? '' : [terms && d.interested ? 'интересуются: ' + d.interested : '', d.holding ? 'оплачивают: ' + d.holding : '', d.reserve ? 'в резерве: ' + d.reserve : ''].filter(Boolean).join(' · ');
    return `${row}${line ? `<p class="meet-left-v164">${line}</p>` : ''}${extra ? `<p class="small muted">${extra}</p>` : ''}`;
  }
  /* Аудит 119, п. 836: точный адрес — после записи. place_open нет — база ещё прежняя и отдаёт адрес всем. */
  const place = t => (t.place_open === false ? t.area : t.address);
  const placeNote = d =>
    CLOSED.includes(d.status) ? 'Точный адрес видят только участники'
      : d.me?.state === 'confirmed' ? 'Точный адрес скрыт: у вас с организатором чёрный список'
        : d.me?.state === 'reserve' ? 'Точный адрес откроется, когда получишь место' : 'Точный адрес откроется, когда займёшь место';
  function ticket(d) {
    const t = d.terms, start = t ? new Date(t.starts_at) : null;
    const day = start && !isNaN(start) ? start.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' }) : '';
    const price = t || d.budget == null ? '' : Number(d.budget) ? 'до ' + cash(d.budget) + ' с человека' : 'бесплатно';
    const was = d.me?.asked_from, wished = t ? wishDay(d) : '';
    return `<section class="meet-ticket-v164" aria-label="Когда и где">
<div class="meet-when-v164">${day ? `<span>${esc(day)}</span><strong>${esc(clock(t.starts_at))}</strong>` : `<strong class="is-text">${esc(d.time_hint || 'Дата обсуждается')}</strong>${d.time_hint ? '<span>предварительно</span>' : ''}`}</div>
${was ? `<p class="small muted">Раньше: <s>${esc(when(was))}</s></p>` : ''}
${wished && start && !isNaN(start) && wished !== dayOf(t.starts_at) ? `<p class="small muted">Автор хотел другой день: ${esc(dayText(wished))}</p>` : ''}
<p class="meet-place-v164">${uiIcon('pin')}<span>${t && place(t) ? esc(place(t)) + ', ' : ''}${esc(d.city)}</span></p>
${t && t.place_open === false ? `<p class="small muted" data-meet-place>${placeNote(d)}</p>` : t && d.is_organizer && t.place_open ? `<p class="small muted">Без записи видно только: ${esc([t.area, d.city].filter(Boolean).join(', '))}</p>` : ''}
${price ? `<p class="small muted">Бюджет: ${esc(price)}</p>` : ''}
<div class="meet-cut-v164" aria-hidden="true"></div>
${seats(d)}
${priced(d) && noPay(d) ? `<p class="small muted">Цена: ${esc(priceText(t.price))} с человека</p>` : ''}
${priced(d) && !noPay(d) ? `<p class="small meet-deposit-v164">Аванс 30%: ${esc(split(t))}. Группа не соберётся — аванс вернётся полностью.</p>` : ''}</section>`;
  }
  /* Аудит 116, п. 681: «Приходи…» — только тому, у кого есть место, и самому организатору. */
  function bookedText(d) {
    if (d.me?.state === 'confirmed' || d.is_organizer) return 'Площадка подтверждена. Приходи к назначенному времени.' + back(d, 'Остаток оплачивается на месте.');
    if (d.me?.state === 'stale_paid') return 'Площадка подтверждена.';
    if (d.open > 0) return new Date(d.terms?.confirm_deadline) > new Date() ? 'Площадка подтверждена, места ещё есть.' : 'Площадка подтверждена, запись закрыта.';
    return 'Площадка подтверждена, мест нет.';
  }
  function statusNote(d) {
    const note = (text, tone = '') => `<p class="notice${tone ? ' ' + tone : ''}">${text}</p>`;
    if (d.status === 'cancelled') return note(`Встреча отменена${d.finish ? ' в день встречи' : ''}. ${esc(d.closed_reason)}.${back(d, 'Внесённые авансы возвращаются полностью.')}`, 'meet-alert-v101');
    if (d.status === 'expired') return note(`${esc(d.closed_reason || 'Срок истёк')}. Встреча не состоится.${back(d, 'Внесённые авансы возвращаются полностью.')}`, 'meet-alert-v101');
    if (d.status === 'done')
      return d.missed
        ? note('По ответам участников встреча не состоялась: организатор не пришёл.', 'meet-alert-v101') + outcomeBlock(d)
        : missed(d)
        ? note(`Организатор отметил: встреча не состоялась.${d.closed_reason ? ' ' + esc(d.closed_reason) : ''}`, 'meet-alert-v101') + outcomeBlock(d)
        : note(d.outcome?.open && d.outcome.answer == null ? 'Встреча завершена.' : 'Встреча состоялась.') + outcomeBlock(d);
    if (d.paused) return pausedNote(d);
    if (d.can_finish) return note('Встреча уже началась. Отметь ниже, как она прошла.');
    if (d.status === 'booked') return note(bookedText(d), 'meet-ok-v101');
    if (d.status === 'group_ready') return note('Ждём, когда организатор подтвердит площадку.' + back(d, 'Если площадка откажет, авансы вернутся полностью.'), 'meet-ok-v101');
    if (d.status === 'terms_set') return d.terms.deadline_invalid ? note('Срок сбора совпадает с началом встречи — так собрать группу заранее нельзя. Организатор должен исправить условия; до этого занять место нельзя.', 'meet-alert-v101') : '';
    return note('Организатор площадки предложит место, дату и цену. Автор встречи выберет — и откроется запись.');
  }
  /* Аудит 119, п. 837: встреча стоит. Участнику — что делать с деньгами, автору скрытой — причина, пункт правил и возражение. */
  const APPEAL = 'gimmi_meet_appeal_';
  function pausedNote(d) {
    const note = text => `<section class="notice meet-alert-v101" data-meet-paused>${text}</section>`;
    if (d.hold) {
      const sent = gimmiCore.drafts.read(APPEAL + user.id + d.id);
      return note(`<p>Модератор скрыл встречу: в списке её нет, записаться нельзя. Записавшиеся предупреждены.</p>${d.hold.rule ? `<p>Нарушен пункт: ${esc(d.hold.rule)}.</p>` : ''}${d.hold.reason ? `<p><b>Причина:</b> ${esc(d.hold.reason)}</p>` : ''}
${sent?.at === d.hold.at ? '<p>Возражение отправлено — ответ придёт в «Поддержку».</p>' : `<button type="button" class="btn ghost" data-action="meet-appeal" data-id="${d.id}">Не согласен с решением</button>`}`);
    }
    if (d.is_author || d.is_organizer)
      return note((d.paused === 'hidden' ? 'Модератор скрыл встречу.' : 'Встреча приостановлена: аккаунт автора или организатора ограничен.')
        + ' Новые люди записаться не могут, записавшиеся предупреждены.');
    return note((d.paused === 'hidden' ? 'Модератор скрыл встречу, она приостановлена.' : 'Организатор недоступен, встреча приостановлена.') + ' Не переводи деньги. Если уже перевёл или договорился — напиши в «Поддержку».');
  }
  gimmiCore.actions.on('meet-appeal', async button => {
    const d = state.detail;
    if (!d?.hold || d.id !== button.dataset.id) return;
    const sent = await gimmiCore.ask({
      title: 'Не согласен с решением', text: 'Объясни, почему встречу стоит вернуть. Ответ придёт в «Поддержку».', multiline: true, min: 10, ok: 'Отправить',
      send: async text => {
        const { error } = await db.rpc('hochu_service_v30', { p_action: 'ticket_create', p_data: {
          id: crypto.randomUUID(), subject: 'Возражение: модератор скрыл встречу', category: 'other',
          body: `Встреча «${d.title}», ${link(d.id)}\n\n${text}` } });
        if (error) throw error;
      }
    });
    if (!sent) return;
    gimmiCore.drafts.write(APPEAL + user.id + d.id, { at: d.hold.at });
    toast('Возражение отправлено');
    if (detailShown(d.id)) showDetail(d);
  });
  function dayNote(d) {
    const clash = titleDayClash(d);
    if (!clash) return '';
    return `<div class="meet-dayclash-v101"><p>В названии — ${esc(clash.said)}, а встреча назначена на <strong>${esc(clash.real)}</strong>. Верь дате в билете.</p>${d.is_author ? `<button type="button" class="btn ghost" data-meet-form-v101="rename" data-id="${d.id}">Обновить название</button>` : ''}</div>`;
  }
  function paymentNote(pay) {
    if (!pay) return '';
    if (pay.status === 'refund_pending')
      return `<div class="meet-refund-v101"><p><strong>Возврат ${cash(pay.amount)} оформляется.</strong> ${esc(pay.reason)} Статус «Возвращено» появится, когда платёжная система подтвердит возврат.</p>${pay.test ? `<button type="button" class="btn ghost meet-testbtn-v101" data-meet-test-v101="refund_done" data-payment="${pay.id}">Тест: платёжная система подтвердила возврат</button>` : ''}</div>`;
    if (pay.status === 'refunded')
      return `<p class="meet-mine-v101">Возвращено ${cash(pay.amount)}. ${esc(pay.reason)}</p>`;
    if (pay.status === 'failed')
      return '<p class="meet-mine-v101 is-alert">Оплата не прошла — место освобождено. Можно попробовать ещё раз.</p>';
    if (pay.status === 'expired')
      return '<p class="meet-mine-v101 is-alert">Время на оплату истекло — место освобождено. Можно попробовать ещё раз.</p>';
    return '';
  }
  /* «Позови на следующую»: разовое бесплатное уведомление о новом сборе того же формата в том же городе.
     Место не бронирует, интерес не отмечает, с оплатой не связано. */
  const NEXT_WHAT = {
    football: 'на футбол',
    sport: 'на спорт',
    karting: 'на картинг',
    book: 'в книжный клуб',
    cinema: 'в кино',
    boardgames: 'на настолки',
    hike: 'в поход'
  };
  function cityWhere(city) {
    const name = String(city || '').trim();
    if (/^[А-ЯЁ][а-яё]+(-[А-ЯЁ][а-яё]+)*$/.test(name)) {
      if (/[бвгджзклмнпрстфхцчшщ]$/.test(name)) return 'в ' + name + 'е';
      if (/[^аеёиоуыэюяй]а$/.test(name)) return 'в ' + name.slice(0, -1) + 'е';
    }
    return 'в городе ' + name;
  }
  const nextText = d => `новый сбор ${NEXT_WHAT[d.format] || 'на такую встречу'} ${cityWhere(d.city)}`;
  async function nextAct(action, id, button) {
    if (!UUID.test(String(id)) || !['on', 'off'].includes(action)) return;
    if (!signedIn()) rememberReturn(id);
    if (!requireAuth() || state.busy) return;
    state.busy = true;
    if (button) button.disabled = true;
    try {
      const d = await rpc('gimi_meet_next_v107', { p_action: action, p_id: id });
      state.busy = false;
      toast(action === 'on' ? 'Сообщим, когда появится ' + nextText(d) : 'Уведомление отменено');
      if (detailShown(id)) showDetail(d);
    } catch (error) {
      state.busy = false;
      if (button) button.disabled = false;
      toast(error.message || 'Не удалось выполнить действие');
    }
  }
  /* Уведомление о новом сборе: кнопка ведёт прямо в карточку новой встречи. */
  async function openNotice(noticeId) {
    if (!UUID.test(String(noticeId)) || !requireAuth()) return;
    try {
      const target = await rpc('gimi_meet_next_v107', { p_action: 'target', p_id: noticeId });
      if (!target?.meet_id) return toast('Эта встреча уже недоступна');
      const api = client();
      api
        ?.from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', noticeId)
        .then(
          () => {
            const n = typeof notifications !== 'undefined' && notifications.find(x => x.id === noticeId);
            if (n && !n.read_at) {
              n.read_at = new Date().toISOString();
              if (typeof updateBadge === 'function') updateBadge();
            }
          },
          () => {}
        );
      closeModal();
      navigate('meet');
      open(target.meet_id);
    } catch (error) {
      toast(error.message || 'Не удалось открыть встречу');
    }
  }
  /* Моё место: пояснения — под билетом, кнопки — в полосе внизу окна. */
  function myPlace(d) {
    const id = d.id, me = d.me || {}, t = d.terms, pay = me.payment, note = [], bar = [];
    const say = (text, alert) => note.push(`<p class="meet-mine-v101${alert ? ' is-alert' : ''}">${text}</p>`);
    const act = (action, text, ghost, ask) => `<button type="button" class="btn${ghost ? ' ghost' : ''}"${ghost ? '' : ' data-main-action-v51'} data-meet-act-v101="${action}" data-id="${id}"${ask ? ` data-ask="${esc(ask)}"` : ''}>${text}</button>`;
    const form = (kind, text) => `<button type="button" class="btn" data-main-action-v51 data-meet-form-v101="${kind}" data-id="${id}">${text}</button>`;
    const off = text => `<button type="button" class="btn" data-main-action-v51 disabled>${text}</button>`;
    if (CLOSED.includes(d.status))
      return { note: paymentNote(pay), bar: '<button type="button" class="btn ghost" data-meet-active-v101>Смотреть актуальные встречи</button>' };
    if (d.paused) {
      if (me.state === 'confirmed' || me.state === 'reserve') bar.push(act('decline', me.state === 'reserve' ? 'Выйти из резерва' : 'Отказаться от участия', true));
      return { note: paymentNote(pay), bar: bar.join('') };
    }
    const live = t && ['terms_set', 'group_ready', 'booked'].includes(d.status);
    const open = live && !t.deadline_invalid && new Date(t.confirm_deadline) > new Date();
    const paid = pay && pay.status === 'paid', dep = t ? Number(t.deposit) : 0;
    const price = t ? priceText(t.price) : '';
    const shut = dep > 0 && noPay(d);
    const join = text => shut ? (d.is_organizer ? `<button type="button" class="btn" data-main-action-v51 data-action="meet-free" data-id="${id}">Сделать запись без аванса</button>` : off('Запись пока закрыта')) : form(dep > 0 ? 'pay' : 'join', text);
    const joinNote = () => {
      if (shut) note.push(`<p class="small muted">${d.is_organizer ? 'Пока у встречи есть цена, записаться нельзя: ГИММИ не принимает деньги за встречи. Поставь цену 0 ₽ — сумма останется в примечании, её отдадут тебе лично на месте.' : 'Организатор ещё не открыл запись. Отметь «Интересно» — напишем, когда можно будет занять место.'}</p>`);
      else if (dep > 0) note.push(`<p class="small muted">${d.pay_mode === 'test' ? 'Тестовый режим: деньги не списываются. ' : ''}Место твоё только после подтверждения оплаты аванса.</p>`);
    };
    const interest = !d.is_author && !me.state && !paid && ['gathering', 'terms_set', 'group_ready'].includes(d.status);
    if (interest)
      bar.push(`<button type="button" class="btn${t ? ' ghost' : me.interested ? ' ghost' : ''}" aria-pressed="${!!me.interested}" data-meet-act-v101="${me.interested ? 'uninterest' : 'interest'}" data-id="${id}">${me.interested ? 'Тебе интересно' : t ? 'Интересно' : 'Мне интересно'}</button>`);
    if (me.minor && !me.state) say('Участие во встречах доступно только с 18 лет. Смотреть встречи и отмечать интерес можно.', true);
    else if (!t) {
      if (d.is_author) bar.push(form('propose', 'Назначить время и место'));
      else note.push('<p class="small muted">Отметка бесплатная и ни к чему не обязывает.</p>');
    } else if (t.deadline_invalid && live && !me.state) bar.push(off('Участвую · ' + price));
    else if (me.state === 'confirmed' && me.asked_from) {
      /* п. 479: встречу перенесли, место пока за человеком */
      note.push(`<section class="meet-ask-v164" aria-label="Встречу перенесли"><h3>Встречу перенесли. Ты идёшь?</h3><p class="small">Место пока за тобой. Ответь, чтобы организатор знал, сколько будет людей.</p></section>`);
      bar.push(act('decline', 'Не смогу', true), act('stay', 'Иду'));
    } else if (me.state === 'confirmed') {
      say(paid ? `Место за тобой. Аванс ${cash(pay.amount)} внесён, на месте — ${cash(pay.rest)}.` : 'Ты участвуешь — место за тобой.');
      if (open || (!paid && new Date(t.starts_at) > new Date())) bar.push(act('decline', 'Отказаться от участия', true, `Отказаться от участия?${paid ? ' Аванс ' + cash(pay.amount) + ' вернётся полностью.' : ''} Место освободится для других.`));
      else if (paid) note.push('<p class="small muted">Срок сбора прошёл: отказ с возвратом аванса уже недоступен.</p>');
    } else if (me.state === 'paying') {
      say(`Место держим за тобой до ${clock(pay.hold_until)}. Заверши оплату аванса ${cash(pay.amount)}.`, true);
      bar.push(act('pay_cancel', 'Отменить оплату', true), `<button type="button" class="btn" data-main-action-v51 data-meet-provider-v101="${id}">Продолжить оплату</button>`);
    } else if (me.state === 'stale_paid') {
      say(`Условия изменились после твоей оплаты. Место пока держим за тобой, но участие само не переносится. Согласишься — аванс ${cash(pay.amount)} засчитается, на месте — ${cash(Math.max(Number(t.price) - Number(pay.amount), 0))}.`, true);
      bar.push(act('decline', 'Отказаться и вернуть ' + cash(pay.amount), true, `Отказаться от участия? Аванс ${cash(pay.amount)} вернётся полностью.`), act('reconfirm', 'Согласен с новыми'));
    } else if (me.state === 'reserve') {
      /* п. 480: место ждёт приглашённого до срока, потом его предлагают следующему */
      if (me.spot_open && open) {
        say(me.seat_until ? `Место за тобой ${esc(until(me.seat_until))}, потом предложим следующему.` : 'Место свободно, его может занять любой. Успей первым.', true);
        joinNote();
        bar.push(act('decline', 'Выйти из резерва', true), join('Занять место'));
      } else {
        say(me.seat_missed ? 'Срок вышел — место предложили следующему. Ты остаёшься в резерве: освободится ещё одно — напишем.' : `Ты в резерве, твоя очередь — ${me.reserve_rank}. Освободится место — пришлём уведомление. Платить не нужно.`);
        bar.push(act('decline', 'Выйти из резерва', true));
      }
    } else if (open) {
      note.push(paymentNote(pay));
      if (me.state === 'stale') say('Условия изменились, прежнее место снято. Займи его снова, если новые условия подходят.', true);
      if (d.open > 0) {
        joinNote();
        bar.push(join('Участвую · ' + price));
      } else {
        note.push('<p class="small muted">Все места заняты или ждут людей из резерва. Освободится место — резерв получит его первым.</p>');
        bar.push(form('reserve', 'Встать в резерв'));
      }
    } else note.push(paymentNote(pay), '<p class="small muted">Срок сбора прошёл — занять место уже нельзя.</p>');
    return { note: note.join(''), bar: bar.join('') };
  }
  /* Редкие действия — строками. */
  function rowsBlock(d) {
    const out = [], t = d.terms, row = (attrs, text, sub = '') => `<li><button type="button" ${attrs}><span><b>${text}</b>${sub ? `<small>${sub}</small>` : ''}</span>${uiIcon('right')}</button></li>`;
    const host = t && !t.by_author ? t.organizer_name : d.author_name;
    if (d.names_open === false) out.push(`<li class="is-text"><span><b>${t ? 'Кто организует' : 'Кто зовёт'} — увидишь, когда займёшь место</b>${t && organizerRecord(t.organizer) ? `<small>${organizerRecord(t.organizer).replace(/^ · /, '')}</small>` : ''}</span></li>`);
    else out.push(`<li class="is-text"><span><b>${t ? (t.by_author ? 'Зовёт и организует' : 'Организует') : 'Зовёт'}: ${esc(host)}${(t ? t.by_author && d.is_author : d.is_author) || (t && !t.by_author && d.is_organizer) ? ' (это ты)' : ''}</b>${t && !t.by_author ? `<small>Зовёт: ${esc(d.author_name)}</small>` : ''}${t && organizerRecord(t.organizer) ? `<small>${organizerRecord(t.organizer).replace(/^ · /, '')}</small>` : ''}</span></li>`);
    const mine = (d.proposals || []).some(item => item.is_mine);
    if (d.offers && !d.is_author && !mine && !CLOSED.includes(d.status)) out.push(`<li class="is-text"><span><b>Предложили вариантов: ${Number(d.offers)}</b><small>Их видит автор — выберет один</small></span></li>`);
    if (!mine && !d.is_author && !d.paused && ['gathering', 'terms_set'].includes(d.status))
      out.push(row(`data-meet-form-v101="propose" data-id="${d.id}"`, t ? 'Предложить другую дату' : 'Предложить время и место', 'Автор выберет вариант'));
    out.push(d.me?.next
      ? row(`data-meet-next-v101="off" data-id="${d.id}"`, 'Не звать на следующую', 'Сейчас: сообщим, когда появится ' + esc(nextText(d)))
      : row(`data-meet-next-v101="on" data-id="${d.id}"`, 'Позвать на следующую', 'Один раз сообщим, когда появится ' + esc(nextText(d))));
    out.push(row(`data-meet-share-v101="${d.id}"`, 'Поделиться'));
    if (signedIn() && !d.is_author) out.push(row(`data-action="report-v164" data-type="meet" data-id="${d.id}"`, 'Пожаловаться на встречу'));
    if (signedIn() && !d.is_author && !CLOSED.includes(d.status))
      out.push(row(`data-action="card-hide" data-kind="meet" data-id="${d.id}" data-title="${esc(d.title)}"`, hideButtonV164(d.id), workspaceHiddenCards.has(d.id) ? '' : 'Не показывать в «Актуальных»'));
    return `<ul class="meet-rows-v164">${out.join('')}</ul>`;
  }
  function proposalsBlock(d) {
    if (CLOSED.includes(d.status) || d.status === 'booked') return '';
    /* После выбора условий остальные варианты нужны только автору и тем, кто их предложил. */
    const rows = (d.proposals || []).filter(
      item => item.status === 'offered' && (!d.terms || d.is_author || item.is_mine)
    );
    const other = 'Выбрать другие условия? ' + (paidMeet(d) ? 'Оплатившим придётся принять их заново или вернуть аванс.' : 'Занятые места снимутся — людям придётся занять их снова.');
    const out = [];
    if (rows.length) {
      out.push(
        `<section class="meet-offers-v101"><h3>${d.terms ? 'Другие условия' : 'Условия от организаторов'}</h3>${rows
          .map(
            item => `<article class="meet-offer-v101">
<p><strong>${esc(when(item.starts_at))}</strong> · ${esc(priceText(item.price))}${Number(item.price) ? ' с человека' : ''}</p><p>${esc(item.address)}</p>${item.note ? `<p class="small muted">${esc(item.note)}</p>` : ''}
${d.is_author && Number(item.price) && noPay(d) ? '<p class="small muted">Пока стоит цена, записаться нельзя: попроси указать 0 ₽, а сумму написать в примечании.</p>' : ''}
<p class="small muted">Предлагает: ${esc(item.by_author ? 'автор' : item.by_name)} · сбор до ${esc(when(item.confirm_deadline))}</p>
<div class="meet-offer-actions-v101">${d.is_author ? `<button type="button" class="btn" data-meet-act-v101="accept" data-id="${d.id}" data-proposal="${item.id}"${d.terms ? ` data-ask="${other}"` : ''}>Выбрать эти условия</button>` : ''}${item.chat_user ? `<button type="button" class="btn ghost" data-meet-chat-v101="${item.chat_user}">Написать</button>` : ''}${item.is_mine ? `<button type="button" class="btn ghost" data-meet-act-v101="withdraw" data-id="${d.id}" data-proposal="${item.id}" data-ask="Отозвать предложение?">Отозвать</button>` : ''}</div></article>`
          )
          .join('')}</section>`
      );
    }
    return out.join('');
  }
  function manageBlock(d) {
    const id = d.id,
      out = [],
      t = d.terms,
      started = t && new Date(t.starts_at) <= new Date() && !t.deadline_invalid; // п. 840: дальше — только «как прошла»
    if (!d.paused && d.is_organizer && !started && ['terms_set', 'group_ready', 'booked'].includes(d.status))
      out.push(
        `<button type="button" class="btn ${t.deadline_invalid ? '' : 'ghost'}" data-meet-form-v101="change" data-id="${id}">${t.deadline_invalid ? 'Исправить срок сбора' : 'Изменить условия'}</button>`
      );
    if (d.is_author && !CLOSED.includes(d.status))
      out.push(
        `<button type="button" class="btn ghost" data-meet-form-v101="rename" data-id="${id}">Изменить название</button>`
      );
    if (!d.paused && (d.is_author || d.is_organizer) && !started && d.status === 'group_ready')
      out.push(
        `<button type="button" class="btn" data-meet-act-v101="mark_booked" data-id="${id}" data-ask="Отметить, что площадка действительно забронирована? Участники увидят статус «Площадка подтверждена».">Отметить: площадка подтверждена</button>`
      );
    if (!d.paused && d.is_organizer && !d.is_author && t && !started && !CLOSED.includes(d.status))
      out.push(
        `<button type="button" class="btn ghost" data-meet-act-v101="withdraw" data-id="${id}" data-proposal="${t.proposal_id}" data-ask="Отозвать условия?${back(d, 'Все внесённые авансы вернутся участникам полностью.')}">Отозвать условия</button>`
      );
    if (!d.paused && (d.is_author || d.is_organizer) && !started && ['terms_set', 'group_ready'].includes(d.status))
      out.push(
        `<button type="button" class="btn ghost meet-danger-v101" data-meet-act-v101="no_booking" data-id="${id}" data-ask="Площадка не подтвердила бронь? Встреча закроется.${back(d, 'Все авансы вернутся участникам полностью.')}">Площадка не подтвердила бронь</button>`
      );
    if (!d.paused && d.author_chat_user)
      out.push(
        `<button type="button" class="btn ghost" data-meet-chat-v101="${d.author_chat_user}">Написать автору</button>`
      );
    if (!d.paused && (d.can_finish ?? d.is_author) && ['group_ready', 'booked'].includes(d.status) && started)
      out.push(
        `<button type="button" class="btn" data-meet-act-v101="mark_done" data-id="${id}">Встреча состоялась</button>${d.can_finish ? `<button type="button" class="btn ghost" data-meet-form-v101="missed" data-id="${id}">Не состоялась</button>` : ''}`
      );
    if (!d.paused && d.is_author && d.status === 'done')
      out.push(
        `<button type="button" class="btn" data-main-action-v51 data-meet-act-v101="repeat" data-id="${id}">Собраться снова</button>`
      );
    if (d.is_author && !started && !CLOSED.includes(d.status))
      out.push(
        `<button type="button" class="btn ghost meet-danger-v101" data-meet-form-v101="cancel" data-id="${id}">Отменить встречу</button>`
      );
    const peopleList =
      Array.isArray(d.people) && d.people.length
        ? `<details class="meet-people-v101"><summary>Кто занял место (${d.people.filter(p => p.state === 'confirmed').length})${d.reserve ? ' и резерв (' + d.reserve + ')' : ''}</summary><ol>${d.people.map(p => `<li>${esc(p.name)}${p.state === 'reserve' ? ' — резерв' : p.asked ? ' — ещё не ответил, идёт ли' : ''}</li>`).join('')}</ol></details>`
        : '';
    if (!out.length && !peopleList) return '';
    return `<section class="meet-manage-v101"><h3>${d.is_author ? 'Управление' : 'Ты организатор'}</h3>${peopleList}<div class="meet-manage-actions-v101">${out.join('')}</div></section>`;
  }
  function detailBody(d) {
    const f = format(d.format), place = myPlace(d);
    return `<div class="meet-detail-v101" data-meet-detail-v101="${d.id}">
<div class="meet-card-top-v101"><span class="meet-format-v101">${icon(d.format)}${f[1]}</span><span class="meet-status-v101" data-status="${statusKey(d)}">${missed(d) || d.paused ? statusText(d) : d.outcome?.open && d.outcome.answer == null ? 'Завершена' : statusText(d)}</span></div>
${ticket(d)}${dayNote(d)}${statusNote(d)}${place.note}
${d.description ? `<p class="meet-desc-v101">${esc(d.description)}</p>` : ''}${d.terms?.note ? `<p class="meet-note-v101">${esc(d.terms.note)}</p>` : ''}
${rowsBlock(d)}${proposalsBlock(d)}${manageBlock(d)}
${place.bar ? `<div class="meet-foot-v164">${place.bar}</div>` : ''}</div>`;
  }
  const detailKey = id => 'meet:' + id;
  const detailShown = id =>
    typeof viewCurrentV50 !== 'undefined' &&
    viewCurrentV50?.key === detailKey(id) &&
    $('overlay')?.classList.contains('show') &&
    !!$('modal')?.querySelector(`[data-meet-detail-v101="${id}"]`);
  function showDetail(d) {
    state.detail = d;
    modal({ title: esc(d.title), body: detailBody(d) });
  }
  function patchRow(d) {
    const index = state.rows.findIndex(row => row.id === d.id);
    if (index >= 0) {
      state.rows[index] = { ...state.rows[index], ...d };
      if (isOpen()) paintList(true);
    }
  }
  async function open(id) {
    if (!UUID.test(String(id))) return;
    enterViewV50(detailKey(id), () => open(id));
    const known = state.detail?.id === id ? state.detail : null;
    if (!known) {
      modal({ title: 'Идём вместе', body: '<p class="loader">Загружаем…</p>' });
    }
    try {
      const d = await rpc('gimi_meet_get_v101', { p_id: id });
      if (viewCurrentV50?.key !== detailKey(id)) return;
      showDetail(d);
      patchRow(d);
    } catch (error) {
      if (viewCurrentV50?.key !== detailKey(id)) return;
      modal({
        title: 'Идём вместе',
        body: `<div class="empty"><p>${esc(error.message || 'Не удалось открыть встречу')}</p><button type="button" class="btn ghost" data-on-click="closeModal()">Закрыть</button></div>`
      });
    }
  }
  async function refreshDetail() {
    const id = state.detail?.id;
    if (!id || !detailShown(id) || state.busy || document.hidden) return;
    try {
      const d = await rpc('gimi_meet_get_v101', { p_id: id });
      if (!detailShown(id) || state.busy || JSON.stringify(d) === JSON.stringify(state.detail)) return;
      const box = $('modal'),
        top = box.scrollTop;
      state.detail = d;
      box.querySelector('[data-meet-detail-v101]').outerHTML = detailBody(d);
      box.scrollTop = top;
      patchRow(d);
    } catch {
      /* тихое обновление: следующая попытка через несколько секунд */
    }
  }

  /* ---------- Действия ---------- */
  const DONE = {
    interest: 'Отметка «Мне интересно» поставлена',
    uninterest: 'Отметка снята',
    accept: 'Условия выбраны — участники получат уведомление',
    withdraw: 'Предложение отозвано',
    mark_booked: 'Отмечено: площадка подтверждена',
    rename: 'Название обновлено',
    mark_done: 'Отмечено: встреча состоялась',
    mark_missed: 'Отмечено: встреча не состоялась',
    cancel: 'Встреча отменена',
    no_booking: 'Встреча закрыта',
    stay: 'Ты идёшь — место за тобой',
    pay_cancel: 'Оплата отменена, место освобождено',
    reconfirm: 'Новые условия приняты — место за тобой'
  };
  async function act(action, id, extra = {}, button = null) {
    if (!UUID.test(String(id))) return null;
    if (!signedIn()) rememberReturn(id);
    if (!requireAuth() || state.busy) return null;
    state.busy = true;
    if (button) button.disabled = true;
    try {
      const real = action === 'uninterest' ? 'interest' : action;
      /* пояс организатора: «было — стало» в уведомлениях пишется по его часам */
      if (['propose', 'change_terms'].includes(action)) extra.tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      let payload = { id, ...extra, ...(action === 'uninterest' ? { on: false } : {}) };
      if (action === 'repeat') payload = gimmiCore.once(button || state, payload); // п. 525: на прошлую встречу — одна новая
      const before = state.detail?.id === id ? state.detail : null;
      state.unsure = null;
      const d = await rpc('gimi_meet_v101', { p_action: real, p_data: payload }).catch(async error => {
        const now = error.lost && (await landed(action, id, payload));
        if (now) return now;
        if (error.lost) state.unsure = { action, id, sent: payload }; // связь вернётся — проверим ещё раз
        throw error;
      });
      state.busy = false;
      if (action === 'repeat') {
        toast('Создана новая встреча — места и авансы не переносятся');
        state.detail = null;
        closeModal();
        await load(true);
        open(d.id);
        return d;
      }
      patchRow(d);
      if (action === 'pay_start' && d.result === 'hold') {
        state.detail = d;
        openProvider(d);
        return d;
      }
      if (action === 'pay_start' || action === 'reserve')
        toast(
          d.result === 'confirmed'
            ? d.status === 'group_ready'
              ? 'Группа собрана!'
              : 'Ты участвуешь'
            : d.result === 'reserve'
              ? 'Ты в резерве — платить не нужно'
              : 'Последнее место только что заняли. Можно встать в резерв без оплаты'
        );
      else if (action === 'decline')
        toast(
          before?.me?.payment?.status === 'paid'
            ? 'Место освобождено — возврат аванса оформляется'
            : 'Место освобождено'
        );
      else if (DONE[action]) toast(DONE[action] + (['cancel', 'no_booking'].includes(action) && before && paidMeet(before) ? ' — авансы возвращаются' : ''));
      if (action === 'accept' && d.is_author && titleDayClash(d))
        toast('Встреча назначена на другой день, чем в названии — обнови название');
      if (viewCurrentV50?.key === detailKey(id) || viewCurrentV50?.key?.startsWith('meet-form:')) showDetailFromForm(d);
      return d;
    } catch (error) {
      state.busy = false;
      toast(error.message || 'Не удалось выполнить действие');
      if (button) button.disabled = false;
      if (/обновились/.test(error.message || ''))
        open(id); /* новая редакция правил: карточка перечитывается, галочки снова пустые */
      return null;
    }
  }

  /* П. 843: связь вернулась, а чем закончилось нажатие, неизвестно: действие прошло — показываем встречу как есть. */
  addEventListener('online', async () => {
    const was = state.unsure;
    if (!was || state.busy) return;
    const d = await landed(was.action, was.id, was.sent);
    if (!d || state.unsure !== was) return;
    state.unsure = null;
    patchRow(d);
    if (viewCurrentV50?.key !== detailKey(was.id) && !(viewCurrentV50?.key || '').startsWith('meet-form:')) return;
    if (d.result === 'confirmed') toast('Ты участвуешь');
    showDetailFromForm(d);
  });

  gimmiCore.actions.on('meet-outcome', async button => {
    const id = button.dataset.id;
    if (state.busy || !requireAuth()) return;
    state.busy = true;
    button.disabled = true;
    try {
      const d = await rpc('gimmi_meet_outcome', { p_id: id, p_happened: button.dataset.happened === 'true' });
      toast('Ответ записан. Спасибо!');
      if (detailShown(id)) showDetail(d);
      patchRow(d);
    } catch (error) {
      button.disabled = false;
      toast(error.message || 'Не удалось записать ответ');
    } finally {
      state.busy = false;
    }
  });

  gimmiCore.actions.on('meet-free', async button => {
    const d = state.detail, t = d?.terms;
    if (!t || d.id !== button.dataset.id || state.busy) return;
    const note = shareNote(d, t);
    const sure = await gimmiCore.ask({
      title: 'Открыть запись?',
      text: `Цена станет 0 ₽, в примечании будет: «${note}». Деньги отдают тебе лично на месте — ГИММИ их не принимает.`,
      input: false, ok: 'Открыть запись', cancel: 'Отмена'
    });
    if (!sure || !button.isConnected) return;
    if (await act('change_terms', d.id, { starts_at: t.starts_at, confirm_deadline: t.confirm_deadline, address: t.address, price: 0, note }, button)) toast('Запись открыта — люди могут занимать места');
  });

  /* ---------- Аванс: условия перед оплатой и страница оплаты ---------- */
  const rulesDate = version => {
    const d = new Date(version + 'T12:00:00');
    return isNaN(d)
      ? version
      : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.$/, '');
  };
  /* Перед записью, резервом или оплатой: условия и два отдельных подтверждения. Галочки всегда пустые — их ставит сам человек. */
  function openPay(d, kind = 'pay') {
    const t = d.terms,
      id = d.id,
      paid = kind === 'pay',
      reserve = kind === 'reserve';
    enterViewV50('meet-form:' + kind + ':' + id, () => open(id));
    modal({
      title: paid ? 'Участие и аванс' : reserve ? 'Резерв без оплаты' : 'Участие во встрече',
      body: `<div class="meet-pay-v101" data-meet-pay-v101="${id}">
<p class="meet-pay-title-v101">${esc(d.title)}</p>
<section class="meet-terms-v101" aria-label="Условия встречи"><h3>На что ты соглашаешься</h3>${termsRows(t, noPay(d))}</section>
${
  paid
    ? `<div class="meet-sum-v101"><div><span>Сейчас — аванс 30%</span><strong>${cash(t.deposit)}</strong></div><div><span>На месте — остаток</span><strong>${cash(t.rest)}</strong></div><div class="is-total"><span>Всего с человека</span><strong>${cash(t.price)}</strong></div></div>
<section class="meet-rules-v101"><h3>Когда аванс вернётся полностью</h3><ul><li>группа не набралась к сроку сбора;</li><li>площадка не подтвердила бронь;</li><li>автор отменил встречу или организатор отозвал условия;</li><li>изменились время, адрес или цена, а нет твоего согласия;</li><li>твой отказ получен до срока сбора — ${esc(when(t.confirm_deadline))}.</li></ul>
<p>После срока сбора при твоём отказе аванс не возвращается: место уже учтено в брони. Место держим за тобой 10 минут, пока идёт оплата. Статус «Площадка подтверждена» появится только после отметки организатора.</p></section>`
    : reserve
      ? '<p class="notice small">Резерв бесплатный и место не занимает. Если место освободится, зовём по очереди: у первого 12 часов, потом место предложим следующему.</p>'
      : '<p class="notice small">Место займётся сразу. Если планы изменятся, откажись заранее.</p>'
}
<fieldset class="meet-consent-v101"><legend>Подтверди перед ${reserve ? 'вступлением в резерв' : 'записью'}</legend>
${agreeMarkup(d)}</fieldset>
<p class="notice small" data-meet-safety-v164><b>Перед встречей.</b> Встречайся в людном месте, скажи близким, куда идёшь, и ${noPay(d) ? 'не переводи деньги заранее: если скидываетесь, отдай их организатору на месте' : 'не переводи деньги организатору лично'}. Что-то не так — нажми «Пожаловаться на встречу».</p>
${paid && d.pay_mode === 'test' ? '<p class="meet-test-v101"><strong>Тестовый режим.</strong> Настоящая оплата не подключена: на следующем шаге откроется имитация платёжной страницы, деньги не списываются.</p>' : ''}
<button type="button" class="btn block" data-main-action-v51 data-meet-act-v101="${reserve ? 'reserve' : 'pay_start'}" data-id="${id}">${paid ? `Перейти к оплате · ${cash(t.deposit)}` : reserve ? 'Встать в резерв' : 'Участвую · бесплатно'}</button>
<button type="button" class="btn ghost block" data-meet-back-v101="${id}">Вернуться</button></div>`
    });
  }
  /* Имитация страницы провайдера. Данные карты не запрашиваются; место станет оплаченным только после ответа «провайдера». */
  function openProvider(d) {
    const pay = d.me?.payment,
      id = d.id;
    if (!pay || d.me.state !== 'paying') return showDetailFromForm(d);
    enterViewV50('meet-form:provider:' + id, () => open(id));
    modal({
      title: 'Оплата аванса',
      body: `<div class="meet-provider-v101" data-meet-provider-box-v101="${id}" data-until="${esc(pay.hold_until)}">
<p class="meet-test-v101"><strong>Тестовая оплата — деньги не списываются.</strong> Это имитация страницы платёжной системы. Данные карты не нужны и не запрашиваются.</p>
<p class="meet-pay-title-v101">${esc(d.title)}</p>
<div class="meet-sum-v101"><div class="is-total"><span>К оплате сейчас</span><strong>${cash(pay.amount)}</strong></div><div><span>Останется на месте</span><strong>${cash(pay.rest)}</strong></div></div>
<p class="meet-timer-v101">Место держим за тобой ещё <strong data-meet-left-v101>…</strong></p>
<button type="button" class="btn block" data-main-action-v51 data-meet-test-v101="succeed" data-payment="${pay.id}">Оплатить ${cash(pay.amount)} (тест)</button>
<button type="button" class="btn ghost block" data-meet-test-v101="fail" data-payment="${pay.id}">Оплата не прошла (тест)</button>
<button type="button" class="btn ghost block" data-meet-act-v101="pay_cancel" data-id="${id}">Отменить и освободить место</button>
<p class="small muted meet-hint-v101">Место считается оплаченным только после подтверждения платёжной системы, а не после возврата на сайт.</p></div>`
    });
    tick();
  }
  function tick() {
    const box = $('modal')?.querySelector('[data-meet-provider-box-v101]');
    if (!box || !$('overlay')?.classList.contains('show')) return;
    const left = Math.max(0, Math.round((new Date(box.dataset.until) - Date.now()) / 1000));
    box.querySelector('[data-meet-left-v101]').textContent =
      Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    if (left <= 0) {
      toast('Время на оплату истекло — место освобождено');
      return open(box.dataset.meetProviderBoxV101);
    }
    setTimeout(tick, 1000);
  }
  const TESTED = {
    paid: 'Оплата подтверждена — место за тобой',
    failed: 'Оплата не прошла — место освобождено',
    refund_started: 'Место уже занято — аванс вернётся полностью',
    refunded: 'Возврат подтверждён'
  };
  async function testProvider(kind, payment, button) {
    const id = state.detail?.id;
    if (!id || !UUID.test(String(payment)) || state.busy || !requireAuth()) return;
    state.busy = true;
    button.disabled = true;
    try {
      const result = await rpc('gimi_meet_test_pay_v102', { p_action: kind, p_payment: payment });
      const d = await rpc('gimi_meet_get_v101', { p_id: id });
      state.busy = false;
      toast(TESTED[result] || 'Ответ платёжной системы получен');
      patchRow(d);
      showDetailFromForm(d);
    } catch (error) {
      state.busy = false;
      button.disabled = false;
      toast(error.message || 'Не удалось выполнить действие');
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
<div class="fieldset"><span class="fieldlabel" id="meetFormatLabelV101">Формат</span><div class="meet-formats-v101 in-form" role="radiogroup" aria-labelledby="meetFormatLabelV101">${FORMATS.map(([key, label]) => `<label class="chip meet-radio-v101"><input type="radio" name="format" value="${key}">${icon(key)}${label}</label>`).join('')}</div></div>
<div class="fieldset"><label class="fieldlabel" for="meetTitleInV101">Что делаем</label><input class="field" id="meetTitleInV101" name="title" required minlength="4" maxlength="120" placeholder="Например: каток в субботу вечером"></div>
<div class="fieldset"><label class="fieldlabel" for="meetCityInV101">Город</label><input class="field" id="meetCityInV101" name="city" required minlength="2" maxlength="100" value="${esc(city)}" placeholder="Екатеринбург" autocomplete="address-level2"></div>
<div class="fieldset"><label class="fieldlabel" for="meetTimeInV101">Дата встречи</label><input class="field" id="meetTimeInV101" name="date" type="date" required min="${today()}" max="${today(365)}"></div>
<div class="meet-pair-v101"><div class="fieldset"><label class="fieldlabel" for="meetNeedInV101">Сколько людей нужно</label><input class="field" id="meetNeedInV101" name="needed" type="number" inputmode="numeric" min="2" max="200" required placeholder="20"></div>
<div class="fieldset"><label class="fieldlabel" for="meetBudgetInV101">Бюджет с человека, ₽</label><input class="field" id="meetBudgetInV101" name="budget" type="number" inputmode="numeric" min="0" max="1000000" placeholder="600"></div></div>
<div class="fieldset"><label class="fieldlabel" for="meetDescInV101">Подробности <span class="muted">(необязательно)</span></label><textarea class="field" id="meetDescInV101" name="description" rows="3" maxlength="1500" placeholder="Уровень, что взять с собой, пожелания к площадке"></textarea>
<p class="small muted">Точный адрес и телефон здесь не пиши — подробности увидят все.</p></div>
${gimmiCore.pdNote()}
<button class="btn block" type="submit" data-main-action-v51>Опубликовать</button>
<p class="small muted meet-hint-v101">Желание увидят все. Контакты участников в карточке не показываются. Участвовать могут только пользователи 18+.</p></form>`
    });
    /* Аудит 116, п. 677: введённое сохраняет общий модуль черновиков, как у желания и совместной покупки */
    state.draft = gimmiDrafts.attach($('modal').querySelector('[data-meet-submit-v101="create"]'), 'meet');
  }
  /* Срок сбора подставляем сами, пока человек его не менял: за сутки до встречи, а если она скоро — за два часа. */
  function deadlineFor(start) {
    for (const hours of [24, 2]) {
      const at = new Date(start.getTime() - hours * 3600000);
      if (at.getTime() > Date.now() + 1800000) return localInput(at);
    }
    return '';
  }
  /* Возраст и правила: одни слова при записи и там, где автор занимает место сам (аудит 164.3.117, п. 765). */
  const agreeMarkup = d => `<label><input type="checkbox" name="adult"><span>Подтверждаю, что мне исполнилось 18 лет</span></label>
<label><input type="checkbox" name="rules"><span>Я прочитал(а) и принимаю правила участия</span></label>
<p class="small"><a href="./rules.html#meet" target="_blank" rel="noopener">Правила участия</a> — редакция от ${esc(rulesDate(d.rules_version || ''))}.</p><p class="small">Отметка о возрасте — твоё заявление: ГИММИ не проверяет документы.</p>`;
  function termsForm(kind, d) {
    const t = kind === 'change' ? d.terms : null,
      now = new Date(),
      off = noPay(d),
      badDead = !!t?.deadline_invalid,
      wished = wishDay(d),
      lead = off
        ? '<b>Записаться можно только на встречу без аванса.</b> Цена будет 0 ₽: ГИММИ не принимает деньги за встречи. Если скидываетесь, напиши сумму в примечании — её отдают организатору лично на месте.'
        : '',
      about = kind === 'change'
        ? paidMeet(d)
          ? 'Если изменить время, адрес или цену, занятые места не перенесутся автоматически: каждый оплативший сам примет новые условия или вернёт аванс полностью.'
          : 'Занятые места сохранятся. Перенесёшь время — каждый получит вопрос «Ты идёшь?». Об адресе просто сообщим.' + (off ? '' : ' Если сделать встречу платной, места придётся занимать заново.')
        : d.is_author
          ? 'Ты назначаешь условия — они сразу станут условиями встречи, и участники смогут занять место.' + (off ? '' : ' У бесплатной встречи — сразу, у платной — авансом 30% от цены.')
          : 'Автор увидит твоё предложение и сможет его выбрать. Контакты в карточке не показываются — связь через чат ГИММИ.';
    const starts = t
      ? `<div class="fieldset"><label class="fieldlabel" for="meetStartInV101">Дата и время встречи</label><input class="field" id="meetStartInV101" name="starts_at" type="datetime-local" required value="${localInput(new Date(t.starts_at))}" min="${localInput(now)}"></div>`
      : `<div class="meet-pair-v101"><div class="fieldset"><label class="fieldlabel" for="meetDayInV101">День встречи</label><input class="field" id="meetDayInV101" name="day" type="date" required value="${wished >= today() ? wished : ''}" min="${today()}" max="${today(365)}" data-wished="${wished}"></div>
<div class="fieldset"><label class="fieldlabel" for="meetClockInV101">Время начала</label><input class="field" id="meetClockInV101" name="time" type="time" required></div></div><p class="small muted meet-wished-v164" aria-live="polite">${wishedText(wished, wished)}</p>`;
    const price = off
      ? '<input type="hidden" name="price" value="0">'
      : `<div class="fieldset"><label class="fieldlabel" for="meetPriceInV101">Цена с человека, ₽</label><input class="field" id="meetPriceInV101" name="price" type="number" inputmode="numeric" min="0" max="1000000" required value="${t ? Number(t.price) : d.budget != null ? Number(d.budget) : ''}" placeholder="600"></div>`;
    return `<form class="meet-form-v101" data-meet-submit-v101="${kind}" data-id="${d.id}" novalidate>
<p class="notice small">${lead || about}</p>${lead ? `<p class="small muted">${about}</p>` : ''}
${starts}
<div class="fieldset"><label class="fieldlabel" for="meetAddrInV101">Адрес</label><input class="field" id="meetAddrInV101" name="address" required minlength="4" maxlength="300" value="${esc(t?.address || '')}" placeholder="Улица, дом, название площадки">
${d.names_open == null ? '' : '<p class="small muted">Увидят организатор и те, кто занял место.</p>'}</div>
${d.names_open == null ? '' : `<div class="fieldset"><label class="fieldlabel" for="meetAreaInV101">Район или площадка — видно всем <span class="muted">(необязательно)</span></label><input class="field" id="meetAreaInV101" name="area" maxlength="120" value="${esc(t?.area || '')}" placeholder="Например: Парк Маяковского"></div>`}
${price}
<div class="fieldset"><label class="fieldlabel" for="meetDeadInV101">Срок сбора группы</label><input class="field" id="meetDeadInV101" name="confirm_deadline" type="datetime-local" required value="${!t || badDead ? '' : localInput(new Date(t.confirm_deadline))}" min="${localInput(now)}"><p class="small muted">Раньше начала встречи: к этому времени группа должна собраться, чтобы успеть подтвердить площадку.${badDead ? ' Сейчас срок совпадает с началом — выбери время.' : t ? '' : ' Выберешь день и время — подставим сами.'}</p></div>
<div class="fieldset"><label class="fieldlabel" for="meetNoteInV101">Примечание <span class="muted">(необязательно)</span></label><textarea class="field" id="meetNoteInV101" name="note" rows="2" maxlength="500" placeholder="${off ? 'Скидываемся по 400 ₽ на месте, как пройти' : 'Что входит в цену, как пройти'}">${esc(off ? shareNote(d, t) : t?.note || '')}</textarea></div>
${kind === 'propose' && d.is_author ? `<fieldset class="meet-consent-v101" data-meet-self><legend>Ты тоже участвуешь?</legend><label><input type="checkbox" name="join" checked><span>Я тоже иду — занять мне место</span></label><div>${agreeMarkup(d)}</div></fieldset>` : ''}
<button class="btn block" type="submit" data-main-action-v51>${kind === 'change' ? 'Сохранить условия' : d.is_author ? 'Назначить условия' : 'Отправить предложение'}</button></form>`;
  }
  /* День из желания и выбранный: совпадают — одной строкой, разошлись — оба. */
  function wishedText(wished, day) {
    if (!wished) return 'Автор не назвал точный день — выбери его.';
    if (wished < today() && day === wished) return `День, который назвал автор (${esc(dayText(wished))}) уже прошёл — выбери новый.`;
    return day && day !== wished ? `Автор хотел — ${esc(dayText(wished))}, ты выбираешь — ${esc(dayText(day))}.` : `День, который назвал автор: ${esc(dayText(wished))}. Выбери время.`;
  }
  box?.addEventListener('input', event => {
    const form = event.target.closest('[data-meet-submit-v101="propose"]');
    if (!form) return;
    const { day, time, confirm_deadline: dead, join, price } = form.elements;
    if (join) { // место сразу — только на бесплатной встрече: с авансом его занимает сам аванс
      const box = join.closest('fieldset');
      box.hidden = Number(price.value) > 0;
      box.lastElementChild.hidden = !join.checked;
    }
    if (event.target === dead) return void (dead.dataset.own = '1');
    if (event.target !== day && event.target !== time) return;
    form.querySelector('.meet-wished-v164').textContent = wishedText(day.dataset.wished, day.value);
    if (!dead.dataset.own && day.value && time.value) dead.value = deadlineFor(new Date(day.value + 'T' + time.value));
  });
  function openForm(kind, id) {
    const d = state.detail;
    if (!d || d.id !== id) return;
    if (!signedIn()) rememberReturn(id);
    if (!requireAuth()) return;
    if (['pay', 'join', 'reserve'].includes(kind)) return d.terms ? openPay(d, kind) : null;
    enterViewV50('meet-form:' + kind + ':' + id, () => open(id));
    if (kind === 'cancel') {
      modal({
        title: 'Отменить встречу',
        body: `<form class="meet-form-v101" data-meet-submit-v101="cancel" data-id="${id}" novalidate><p class="notice small">Все, кто отметил интерес или занял место, получат уведомление об отмене.${back(d, 'Внесённые авансы вернутся участникам полностью.')} Вернуть желание будет нельзя.</p><div class="fieldset"><label class="fieldlabel" for="meetReasonInV101">Причина <span class="muted">(необязательно)</span></label><textarea class="field" id="meetReasonInV101" name="reason" rows="2" maxlength="300" placeholder="Например: поле закрыто на ремонт"></textarea></div><button class="btn block meet-danger-v101" type="submit">Отменить встречу</button><button class="btn ghost block" type="button" data-meet-back-v101="${id}">Не отменять</button></form>`
      });
      return;
    }
    if (kind === 'missed') {
      modal({
        title: 'Встреча не состоялась',
        body: `<form class="meet-form-v101" data-meet-submit-v101="missed" data-id="${id}" novalidate>
<p class="notice small">Участники получат вопрос «Как прошла встреча?».</p>
<div class="fieldset"><label class="fieldlabel" for="meetReasonInV101">Что случилось <span class="muted">(необязательно, увидят участники)</span></label>
<textarea class="field" id="meetReasonInV101" name="reason" rows="2" maxlength="300" placeholder="Например: заболел, не смог предупредить"></textarea></div>
<button class="btn block" type="submit" data-main-action-v51>Отметить</button><button class="btn ghost block" type="button" data-meet-back-v101="${id}">Вернуться</button></form>`
      });
      return;
    }
    if (kind === 'rename') {
      const clash = titleDayClash(d);
      modal({
        title: 'Название встречи',
        body: `<form class="meet-form-v101" data-meet-submit-v101="rename" data-id="${id}" novalidate>${clash ? `<p class="notice small">Встреча назначена на ${esc(clash.real)}, а в названии — другой день. Поправь название, чтобы участники не путались.</p>` : ''}<div class="fieldset"><label class="fieldlabel" for="meetRenameInV101">Название</label><input class="field" id="meetRenameInV101" name="title" required minlength="4" maxlength="120" value="${esc(d.title)}"></div><button class="btn block" type="submit" data-main-action-v51>Сохранить название</button></form>`
      });
      return;
    }
    modal({
      title: kind === 'change' ? 'Изменить условия' : d.is_author ? 'Организую сам' : 'Предложить условия',
      body: termsForm(kind, d)
    });
  }
  async function submit(form) {
    const kind = form.dataset.meetSubmitV101,
      id = form.dataset.id,
      f = new FormData(form),
      button = form.querySelector('[type=submit]');
    const value = name => String(f.get(name) || '').trim();
    const fail = (name, text) => {
      const field = form.elements[name];
      toast(text);
      (field?.focus ? field : field?.[0])?.focus();
    };
    if (kind === 'create') {
      const needed = Number(value('needed'));
      if (!value('format')) return fail('format', 'Выбери формат встречи');
      if (value('title').length < 4) return fail('title', 'Напиши, что делаем — хотя бы 4 символа');
      if (value('city').length < 2) return fail('city', 'Укажи город');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value('date')) || value('date') < today() || value('date') > today(365))
        return fail('date', 'Выбери дату встречи — не раньше сегодняшнего дня');
      if (!Number.isInteger(needed) || needed < 2 || needed > 200)
        return fail('needed', 'Сколько людей нужно: от 2 до 200');
      if (value('budget') && !(Number(value('budget')) >= 0)) return fail('budget', 'Проверь бюджет');
      if (state.busy || !requireAuth()) return;
      state.busy = true;
      button.disabled = true;
      try {
        const d = await rpc('gimi_meet_v101', {
          p_action: 'create',
          /* п. 525: номер отправки — повтор после оборванного ответа вернёт уже созданную встречу */
          p_data: gimmiCore.once(form, {
            title: value('title'),
            format: value('format'),
            city: value('city'),
            time_hint: dateText(value('date')),
            needed,
            budget: value('budget'),
            description: value('description')
          })
        });
        state.busy = false;
        if (state.draft) gimmiDrafts.remove('meet', user.id, state.draft.token);
        toast('Желание опубликовано');
        if (!isOpen()) navigate('meet');
        state.scope = 'active';
        state.format = '';
        state.city = '';
        showDetailFromForm(d);
        load(true);
      } catch (error) {
        state.busy = false;
        button.disabled = false;
        toast(error.message);
      }
      return;
    }
    if (kind === 'cancel' || kind === 'missed') {
      await act(kind === 'cancel' ? 'cancel' : 'mark_missed', id, { reason: value('reason') }, button);
      return;
    }
    if (kind === 'rename') {
      if (value('title').length < 4) return fail('title', 'Название — хотя бы 4 символа');
      await act('rename', id, { title: value('title') }, button);
      return;
    }
    if (kind === 'propose' && !value('day')) return fail('day', 'Выбери день встречи');
    if (kind === 'propose' && !value('time')) return fail('time', 'Выбери время начала');
    const starts = new Date(kind === 'propose' ? value('day') + 'T' + value('time') : value('starts_at')),
      dead = new Date(value('confirm_deadline'));
    if (isNaN(starts) || starts <= new Date()) return fail(kind === 'propose' ? 'time' : 'starts_at', 'Дата и время встречи должны быть в будущем');
    if (value('address').length < 4) return fail('address', 'Укажи адрес');
    if (value('price') === '' || !(Number(value('price')) >= 0))
      return fail('price', 'Укажи цену с человека (0 — бесплатно)');
    if (isNaN(dead) || dead <= new Date()) return fail('confirm_deadline', 'Укажи срок сбора группы — в будущем');
    if (dead >= starts) return fail('confirm_deadline', 'Срок сбора должен быть раньше начала встречи');
    const { join, adult, rules } = form.elements, self = !!join?.checked && Number(value('price')) === 0;
    if (self && !adult.checked) return fail('adult', 'Отметь, что тебе исполнилось 18 лет, или сними «Я тоже иду»');
    if (self && !rules.checked) return fail('rules', 'Прими правила участия или сними «Я тоже иду»');
    const before = state.detail;
    const d = await act(
      kind === 'change' ? 'change_terms' : 'propose',
      id,
      {
        starts_at: starts.toISOString(),
        confirm_deadline: dead.toISOString(),
        address: value('address'),
        ...(form.elements.area && { area: value('area') }),
        price: Number(value('price')),
        note: value('note'),
        ...(self && { join: true, adult: true, rules: true, rules_version: before?.rules_version || '' })
      },
      button
    );
    if (!d) return;
    if (kind === 'change')
      toast(
        before?.terms && d.terms.version !== before.terms.version
          ? paidMeet(before) ? 'Условия изменены — оплатившие решат, остаться или вернуть аванс' : priced(before) && !priced(d) ? 'Запись открыта — люди могут занимать места' : 'Условия изменены — места нужно занять заново'
          : before?.terms && d.terms.starts_at !== before.terms.starts_at ? 'Время изменено — участники получили вопрос, идут ли они' : 'Условия сохранены'
      );
    else toast(d.is_author ? self ? 'Условия назначены, твоё место занято' : 'Условия назначены — участники получат уведомление' : 'Предложение отправлено автору');
    if (d.is_author && titleDayClash(d)) toast('Встреча назначена на другой день, чем в названии — обнови название');
  }

  /* ---------- Ссылка на желание ---------- */
  function link(id) {
    return new URL('./open/meet/?meet=' + id, location.href).href; // п. 613: страница со своим превью
  }
  async function share(id) {
    const url = link(id),
      title = 'Идём вместе — ГИММИ: ' + (state.detail?.title || '');
    try {
      if (navigator.share) await navigator.share({ title, url });
      else if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
        toast('Ссылка скопирована');
      } else gimmiCore.ask({ title: 'Ссылка на встречу', value: url, readonly: true, ok: 'Закрыть', cancel: null });
    } catch (error) {
      if (error.name !== 'AbortError') toast('Не удалось поделиться ссылкой');
    }
  }
  /* После входа или регистрации возвращаем человека в ту же карточку. Только открываем её: ни отметок, ни записи, ни оплаты. */
  const RETURN_KEY = 'gimi_meet_return_v106';
  function rememberReturn(id) {
    try {
      localStorage.setItem(RETURN_KEY, JSON.stringify({ id, at: Date.now() }));
    } catch {
      /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
    }
  }
  function takeReturn() {
    try {
      const saved = JSON.parse(localStorage.getItem(RETURN_KEY) || 'null');
      localStorage.removeItem(RETURN_KEY);
      return saved && UUID.test(String(saved.id)) && Date.now() - Number(saved.at) < 30 * 60000 ? saved.id : null;
    } catch {
      return null;
    }
  }
  let wasSignedIn = false;
  function accountChanged() {
    const now = signedIn();
    if (now && !wasSignedIn) {
      const id = takeReturn();
      if (id)
        setTimeout(() => {
          if (signedIn() && client()) {
            navigate('meet');
            open(id);
          }
        }, 700);
    }
    wasSignedIn = now;
  }
  document.addEventListener('gimmi:refreshed', accountChanged);
  document.addEventListener('gimmi:hidden', () => state.loaded && paintList());
  accountChanged();
  async function openLinked() {
    const id = new URLSearchParams(location.search).get('meet');
    if (!id || !UUID.test(id)) return;
    const clean = new URL(location.href);
    clean.searchParams.delete('meet');
    history.replaceState(history.state, '', clean.pathname + clean.search + clean.hash);
    for (let tries = 0; tries < 40 && !client(); tries += 1) await new Promise(resolve => setTimeout(resolve, 250));
    if (!client()) return;
    navigate('meet');
    open(id);
  }

  /* ---------- События ---------- */
  page.addEventListener('click', event => {
    const target = event.target.closest(
      '[data-meet-new-v101],[data-meet-scope-v101],[data-meet-format-v101],[data-meet-reload-v101],[data-meet-card-v101]'
    );
    if (!target) return;
    if (target.matches('[data-meet-new-v101]')) return openCreate();
    if (target.matches('[data-meet-reload-v101]')) return load();
    if (target.matches('[data-meet-scope-v101]')) {
      const scope = target.dataset.meetScopeV101;
      if (scope === 'mine' && !requireAuth()) return;
      state.scope = scope;
      return load();
    }
    if (target.matches('[data-meet-format-v101]')) {
      state.format = target.dataset.meetFormatV101;
      return load();
    }
    open(target.dataset.meetCardV101);
  });
  page.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-meet-card-v101]')) {
      event.preventDefault();
      open(event.target.dataset.meetCardV101);
    }
  });
  citySelect.addEventListener('change', () => {
    state.city = citySelect.value;
    load();
  });
  box?.addEventListener('click', async event => {
    const nextButton = event.target.closest('[data-meet-next-v101],[data-meet-notice-v101]');
    if (nextButton && !nextButton.disabled)
      return nextButton.dataset.meetNoticeV101
        ? openNotice(nextButton.dataset.meetNoticeV101)
        : nextAct(nextButton.dataset.meetNextV101, nextButton.dataset.id, nextButton);
    const target = event.target.closest(
      '[data-meet-active-v101],[data-meet-act-v101],[data-meet-form-v101],[data-meet-chat-v101],[data-meet-share-v101],[data-meet-back-v101],[data-meet-test-v101],[data-meet-provider-v101]'
    );
    if (!target || target.disabled) return;
    if (target.matches('[data-meet-active-v101]')) {
      closeModal();
      state.scope = 'active';
      state.format = '';
      state.city = '';
      navigate('meet');
      return load();
    }
    if (target.dataset.meetTestV101) return testProvider(target.dataset.meetTestV101, target.dataset.payment, target);
    if (target.dataset.meetProviderV101)
      return state.detail?.id === target.dataset.meetProviderV101 ? openProvider(state.detail) : null;
    if (target.dataset.meetBackV101) return open(target.dataset.meetBackV101);
    if (target.dataset.meetShareV101) return share(target.dataset.meetShareV101);
    if (target.dataset.meetChatV101) {
      if (typeof startDirectSellerV237 === 'function') startDirectSellerV237(target.dataset.meetChatV101);
      return;
    }
    if (target.dataset.meetFormV101) return openForm(target.dataset.meetFormV101, target.dataset.id);
    if (target.dataset.ask) {
      const [title, ...rest] = target.dataset.ask.split(/(?<=\?)\s+/);
      if (!(await gimmiCore.ask({ title, text: rest.join(' '), input: false, ok: 'Да', cancel: 'Нет' })) || !target.isConnected) return;
    }
    const sheet = target.closest('[data-meet-pay-v101]'),
      extra = target.dataset.proposal ? { proposal_id: target.dataset.proposal } : {};
    if (sheet && ['pay_start', 'reserve'].includes(target.dataset.meetActV101)) {
      /* Оба подтверждения обязательны; сервер проверяет их ещё раз и сохраняет версию правил и время. */
      if (!sheet.querySelector('input[name=adult]')?.checked) return toast('Отметь, что тебе исполнилось 18 лет');
      if (!sheet.querySelector('input[name=rules]')?.checked) return toast('Отметь, что принимаете правила участия');
      Object.assign(extra, { adult: true, rules: true, rules_version: state.detail?.rules_version || '' });
    }
    act(target.dataset.meetActV101, target.dataset.id, extra, target);
  });
  box?.addEventListener('submit', event => {
    const form = event.target.closest('[data-meet-submit-v101]');
    if (!form) return;
    event.preventDefault();
    submit(form);
  });
  box?.addEventListener('change', event => {
    if (!event.target.matches('.meet-form-v101 input[name=format]')) return;
    const title = event.target.form.elements.title;
    if (title) title.placeholder = format(event.target.value)[2];
  });

  /* ---------- Открытие раздела, обновление счётчиков ---------- */
  function sync() {
    if (isOpen()) {
      paintFilters();
      load(state.loaded);
    }
  }
  /* ГИММИ 159 (AUDIT-023): подписчик navigate:after вместо обёртки navigate (from — раздел до перехода). */
  gimmiCore.hooks.on(
    'navigate:after',
    ({ from }) => {
      if (isOpen() && from !== 'meet') {
        window.scrollTo(0, 0);
        sync();
      }
    },
    { order: 140, module: 'meet-v101' }
  );
  /* ГИММИ 159 (AUDIT-023): подписчик refresh:done вместо обёртки refreshAll. */
  gimmiCore.hooks.on(
    'refresh:done',
    () => {
      if (isOpen() && !document.hidden) load(true);
    },
    { order: 200, module: 'meet-v101' }
  );
  state.timer = setInterval(() => {
    if (document.hidden || state.busy) return;
    if (state.detail && detailShown(state.detail.id)) refreshDetail();
    else if (isOpen() && !$('overlay')?.classList.contains('show')) load(true);
  }, 20000);

  window.gimiMeetV101 = { open, openCreate, openNotice, reload: () => load() };
  if (isOpen()) sync();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openLinked);
  else openLinked();
})();
