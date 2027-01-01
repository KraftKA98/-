/* Гимми 108 — «Хочу такое же» для обычных желаний покупателей.
   Кнопка открывает обычную форму нового желания с категорией и нейтральным названием.
   Описание, фото, контакты, адрес, город, бюджет и данные автора не копируются. Публикует человек сам. */
(() => {
  'use strict';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const KEY = 'gimi_same_return_v108';
  const signedIn = () => typeof user !== 'undefined' && !!user;
  const safe = gimmiCore.esc;
  const plural = gimmiCore.pluralWord; // аудит, п. 099: общий помощник ядра
  function cityWhere(city) {
    const name = String(city || '').trim();
    if (/^[А-ЯЁ][а-яё]+(-[А-ЯЁ][а-яё]+)*$/.test(name)) {
      if (/[бвгджзклмнпрстфхцчшщ]$/.test(name)) return 'в ' + name + 'е';
      if (/[^аеёиоуыэюяй]а$/.test(name)) return 'в ' + name.slice(0, -1) + 'е';
    }
    return name ? 'в городе ' + name : '';
  }

  /* Нейтральное название: без «ищу/куплю», города, бюджета и хвостов. Если есть намёк на личные данные — пусто.
     Список PERSONAL — один на сайт: его же берёт сборка страниц для поисковиков (build-seo.mjs, аудит 119, п. 855). */
  const PERSONAL = /@|https?:|www\.|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\/\S*|\d[\d\s()+-]{8,}\d|(^|[^а-яё])(ул\.|ул\s|улиц|просп|пр-т|переул|пер\.|наб\.|набережн|бульвар|б-р|мкр|шоссе|дом[е№\s]*\d|д\.\s*\d|кв(\.|\s*\d)|квартир|подъезд|домофон|этаж|адрес[уа]?(?![а-яё])|жив(у|[её]м)\s|whatsapp|ватсап|вайбер|viber|(по|пере)?звони|(на)?пиши|тел\.|телефон\s*\d|спросит|зовут)/i;
  const LEAD = /^(срочно[\s!,.:—-]*|очень\s+|ищу|ищем|куплю|купим|хочу\s+купить|хочу\s+заказать|хочу\s+найти|хочу|хотим|нужен|нужна|нужно|нужны|требуется|требуются|возьму|приму\s+в\s+дар|приму|закажу|подыскиваю|подбираю|интересует|необходим[аоы]?|найду|найти|купить|заказать)\s+/i;
  function neutralTitle(row) {
    let t = String(row?.title || '').replace(/\s+/g, ' ').trim();
    if (!t || PERSONAL.test(t)) return '';
    for (let i = 0; i < 3; i += 1) t = t.replace(LEAD, '');
    const city = String(row?.city || '').trim().split(/[\s-]/)[0] || '';
    const stem = city.length > 3 ? city.slice(0, Math.min(5, city.length - 1)).replace(/[.*+?^${}()|[\]\\]/g, '') : '';
    const tails = [
      /\s+(до|за|от|около|примерно|не\s+дороже|в\s+пределах|бюджет)\s+\d.*$/i,
      /\s+\d[\d\s.,]*\s*(₽|руб|р\.|р$|тыс|т\.\s*р|к$).*$/i,
      /\s+(в|во)\s+(г\.|городе)(\s.*)?$/i,
      /\s*[,(;:—–|].*$/,
      /\s+(срочно|недорого|дёшево|дешево|б\/у|бу|с\s+доставкой|доставка|самовывоз|сегодня|завтра|на\s+завтра|к\s+\d.*|для\s+(себя|меня|нас|мамы|папы|жены|мужа|сына|дочки|дочери|реб[её]нка|друга|подруги|бабушки|дедушки))(\s.*)?$/i
    ];
    if (stem) tails.unshift(new RegExp('\\s+(в|во|из|по|для)\\s+' + stem + '[а-яё-]*(\\s.*)?$', 'i'), new RegExp('\\s+' + stem + '[а-яё-]*$', 'i'));
    for (let i = 0; i < 3; i += 1) for (const tail of tails) t = t.replace(tail, '');
    t = t.replace(/[.!?…\s]+$/, '').trim();
    if (t.length < 4 || t.length > 60 || t.split(' ').length > 6 || /\d{4,}/.test(t) || PERSONAL.test(t)) return '';
    return /^[а-яё]/.test(t) ? t[0].toUpperCase() + t.slice(1) : t;
  }

  const isOther = row => row && row.buyer_id !== (signedIn() ? user.id : null) && row.status === 'open' && !row.is_hidden && !row.expired_at
    && (typeof requestIsCurrent !== 'function' || requestIsCurrent(row));
  function remember(ctx) { try { localStorage.setItem(KEY, JSON.stringify({ ...ctx, at: Date.now() })); } catch { /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */ } }
  function take() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null'); localStorage.removeItem(KEY);
      return saved && UUID.test(String(saved.source)) && Date.now() - Number(saved.at) < 30 * 60000 ? saved : null;
    } catch { return null; }
  }

  /* Открыть обычную форму нового желания. Ничего не публикуется, пока человек сам не нажмёт «Опубликовать». */
  function openDraft(ctx) {
    if (!signedIn() || typeof openRequestEditor !== 'function') return;
    if (!gimmiLate.ready) return void gimmiLate.wait(() => openDraft(ctx)); // ниже дополняется уже открытая форма
    if (typeof requestEditorState !== 'undefined' && requestEditorState?.busy) return toast('Дождись сохранения');
    const title = String(ctx.title || '').slice(0, 60);
    openRequestEditor(null, { title, category: ctx.category || '' });
    const state = typeof requestEditorState !== 'undefined' ? requestEditorState : null, form = document.getElementById('modal')?.querySelector('form');
    if (!state || !form) return;
    state.sameSourceV108 = ctx.source;
    const note = document.createElement('p');
    note.className = 'notice small same-note-v108'; note.dataset.sameNoteV108 = '';
    note.textContent = 'Это твой отдельный запрос: свои предложения и свой чат. Из чужой карточки взяты только категория' + (title ? ' и название' : '') + ' — описание, фото и контакты не копируются. Город и бюджет укажи сами.';
    form.prepend(note);
    const field = form.elements.title;
    if (field && !title) {
      field.value = '';
      const hint = document.createElement('span');
      hint.className = 'small muted same-hint-v108'; hint.dataset.sameHintV108 = '';
      hint.textContent = 'Название не подставили, чтобы не перенести чужие личные данные. Напиши своими словами, что ты ищешь.';
      field.insertAdjacentElement('afterend', hint);
      setTimeout(() => field.focus(), 60);
    }
  }
  function start(id) {
    const row = (typeof requests !== 'undefined' && Array.isArray(requests) ? requests : []).find(item => item.id === id);
    if (!isOther(row)) return toast('Это желание уже недоступно');
    const ctx = { source: id, title: neutralTitle(row), category: row.category || '' };
    if (!signedIn()) { remember(ctx); if (typeof requireAuth === 'function') requireAuth(); return; }
    openDraft(ctx);
  }

  /* Кнопка в карточке чужого открытого желания. */
  function addButton(id) {
    const box = document.getElementById('modal'), row = (typeof requests !== 'undefined' ? requests : []).find(item => item.id === id);
    if (!box || !isOther(row) || box.querySelector('[data-same-box-v108]')) return;
    const wrap = document.createElement('div');
    wrap.className = 'same-box-v108'; wrap.dataset.sameBoxV108 = id;
    wrap.innerHTML = `<button type="button" class="btn ghost block" data-same-v108="${safe(id)}">Хочу такое же</button><p class="small muted">Откроется форма нового желания — укажи свой город и бюджет.</p><p class="small same-count-v108" data-same-count-v108 hidden></p>`;
    const anchor = box.querySelector('.request-price-v49');
    const body = anchor?.parentElement || box.querySelector('.modal-body') || box;
    const last = [...body.children].reverse().find(node => !node.matches('.support-v61, [data-support-v61]'));
    (last || body.lastElementChild)?.insertAdjacentElement('afterend', wrap);
    if (!wrap.isConnected) body.append(wrap);
    void fillCounts();
  }
  /* ГИММИ 159 (AUDIT-023): подписчик хука вместо обёртки showRequest. */
  gimmiCore.hooks.on('request:shown', ({ id }) => {
    try { addButton(id); } catch (e) { reportError('caught_error', 'same-v108', 'addButton', e); }
    /* Экран желания перестраивается чуть позже: ставим кнопку перед «Ещё действия», где раньше была «Хочу то же». */
    /* Желание за это время могли закрыть и открыть другое окно — туда кнопка не нужна. */
    for (const delay of [260, 700]) setTimeout(() => { if (viewCurrentV50?.key !== 'request:' + id) return; try { addButton(id); const box = document.querySelector('#modal [data-same-box-v108]'), more = document.querySelector('#modal .more-v72'); if (box && more && box.nextElementSibling !== more) more.before(box); } catch (e) { reportError('caught_error', 'same-v108', 'placeBox', e); } }, delay);
  }, { order: 110, module: 'same-v108' });

  /* После публикации — связать новое желание с исходной карточкой. Сама публикация идёт прежним путём. */
  function linkAfter(base) {
    return async function () {
      const state = typeof requestEditorState !== 'undefined' ? requestEditorState : null;
      const source = state?.sameSourceV108, wasNew = !!state && !state.editing;
      const result = await base.apply(this, arguments);
      if (source && wasNew && state.editing && !state.sameLinkedV108 && typeof db !== 'undefined' && db) {
        state.sameLinkedV108 = true;
        try { await db.rpc('gimi_same_link_v108', { p_request: state.id, p_source: source }); } catch (e) { reportError('caught_error', 'same-v108', 'link', e); }
        cache.clear(); void fillCounts();
      }
      return result;
    };
  }
  /* Публикация идёт через предпросмотр («Подтвердить и опубликовать») либо напрямую из формы. */
  if (typeof confirmWishV42 === 'function') confirmWishV42 = linkAfter(confirmWishV42);
  if (typeof createRequest === 'function') createRequest = linkAfter(createRequest);

  /* Если человек восстановил свой старый черновик поверх подставленного — это уже не «такое же», связь не ставим. */
  gimmiCore.hooks.on('draft:restore', ({ kind, form, state }) => {
    if (kind !== 'wish' || !state.sameSourceV108) return;
    delete state.sameSourceV108;
    form.querySelectorAll('[data-same-note-v108],[data-same-hint-v108]').forEach(node => node.remove());
  }, { module: 'same-v108' });

  /* Пометка для продавцов: «3 покупателя ищут похожее в Екатеринбурге». */
  const cache = new Map();
  let timer = 0, loading = false;
  const label = (n, city) => `${n} ${plural(n, 'покупатель ищет', 'покупателя ищут', 'покупателей ищут')} похожее ${cityWhere(city)}`.trim();
  const shows = info => info && (info.derived ? info.n >= 2 : info.n >= 1);
  async function fillCounts() {
    if (loading || typeof db === 'undefined' || !db) return;
    const cards = [...document.querySelectorAll('[data-s-wish-v100]')], box = document.querySelector('#modal [data-same-box-v108]');
    const ids = [...new Set([...cards.map(node => node.dataset.sWishV100), box?.dataset.sameBoxV108].filter(id => UUID.test(String(id))))];
    const need = ids.filter(id => !cache.has(id)).slice(0, 60);
    if (need.length) {
      loading = true;
      try {
        const { data, error } = await db.rpc('gimi_same_counts_v108', { p_ids: need });
        if (!error) { const stamp = Date.now(); for (const id of need) cache.set(id, { info: data?.[id] || null, at: stamp }); }
      } catch (e) { reportError('caught_error', 'same-v108', 'loadCounts', e); } finally { loading = false; }
    }
    const all = typeof requests !== 'undefined' && Array.isArray(requests) ? requests : [];
    for (const node of document.querySelectorAll('[data-s-wish-v100]')) {
      const id = node.dataset.sWishV100, info = cache.get(id)?.info, row = all.find(item => item.id === id), old = node.querySelector('[data-same-badge-v108]');
      if (!shows(info) || !row) { old?.remove(); continue; }
      const text = label(info.n, row.city);
      if (old) { if (old.textContent !== text) old.textContent = text; continue; }
      const badge = document.createElement('span');
      badge.className = 'same-badge-v108'; badge.dataset.sameBadgeV108 = ''; badge.textContent = text;
      badge.title = 'Отдельные активные запросы, созданные кнопкой «Хочу такое же» с одной карточки. Это не оценка спроса по всему городу.';
      (node.querySelector('.s-card-foot-v100') || node).append(badge);
    }
    const line = document.querySelector('#modal [data-same-count-v108]');
    if (line) {
      const id = line.closest('[data-same-box-v108]').dataset.sameBoxV108, info = cache.get(id)?.info, row = all.find(item => item.id === id);
      line.hidden = !(shows(info) && row);
      if (!line.hidden) line.textContent = label(info.n, row.city) + ' — считаем только отдельные запросы, созданные этой кнопкой с одной карточки.';
    }
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => { for (const [id, item] of cache) if (Date.now() - item.at > 60000) cache.delete(id); void fillCounts(); }, 250); };
  const sellersPage = document.querySelector('[data-s-list-v100]');
  if (sellersPage) new MutationObserver(records => { if (records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && n.matches?.('[data-s-wish-v100]')))) schedule(); }).observe(sellersPage, { childList: true });

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-same-v108]');
    if (button && !button.disabled) start(button.dataset.sameV108);
  });

  /* Гость вошёл или зарегистрировался: возвращаем в его черновик. Ничего не публикуем. */
  let was = signedIn();
  /* Аудит, п. 090: вход — по событию gimmi:account вместо опроса раз в 0,6 с. */
  document.addEventListener('gimmi:account', () => setTimeout(() => {
    const now = signedIn();
    if (now && !was) { const ctx = take(); if (ctx) setTimeout(() => { if (signedIn()) openDraft(ctx); }, 400); }
    was = now;
  }, 0));

  window.gimiSameV108 = { start, neutralTitle, refresh: () => { cache.clear(); return fillCounts(); } };
})();
