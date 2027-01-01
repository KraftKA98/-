/* ГИММИ 164 (новый аудит, п. 401): у каждого экрана — свой адрес и название вкладки.
   Загружается сразу после основного кода (history-v63.js), в стартовый размер не входит.
   • Экран = раздел (mode) + окно поверх него (ключ enterViewV50) + слой (фото, фильтры). Сменился экран — в истории браузера
     новая запись с адресом; вернулся на экран, который уже есть ниже, — записи снимаются. «Назад» и «Вперёд» открывают экран записи.
   • Адрес: ./ — главная, ?go=catalog&cat=…&city=…&max=… — каталог с условиями, ?wish=, ?deal=, ?chat=, ?dm=, ?seller=, ?crowd=,
     ?user=, ?store=, ?social= — окна, #prodavcam и #demand — прежние адреса разделов. В адрес идут только номера и условия ленты:
     ни имён, ни телефонов, ни текста поиска и сообщений.
   • Обновил страницу — открывается экран из адреса. Личные экраны (сделка, чат, «Мои дела», профиль) — только тому же аккаунту:
     вышел или вошёл другим — место забыто, записи ниже ведут на главную.
   • Аудит 116, п. 739: чужое желание, личный экран и профиль частного продавца — с запретом показа в поиске и без подсказки
     «главный адрес»; на главной, в каталоге, у магазинов и компаний запрета нет.
   • Аудит 116, п. 717: пока данные грузились, человек сам перешёл в другой раздел или открыл окно — адрес запуска не открываем.
   • ?wish=…&same=1 (кнопка «Хочу такое же» на странице желания для поиска, п. 740) — желание, а поверх него форма своего.
   • Название вкладки: «Комод в спальню — желание · ГИММИ»; число непрочитанных остаётся впереди (badge-v157.js). */
(() => {
  'use strict';
  if (!window.history?.pushState || window.gimmiRoute) return;
  const KEY = 'gimmiRouteV164', STORE = 'gimmi_route_v164', UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const HOME = document.title.replace(/^\(\d+\+?\)\s*/, '');
  /* окно → имя в адресе, личное ли оно, как открыть, как назвать вкладку */
  const WINDOWS = {
    request: { name: 'wish', open: id => openWish(id), title: id => wishTitle(id, 'желание', 'Желание') },
    'offer-form': { name: 'wish', title: id => wishTitle(id, 'предложение', 'Предложение') }, // обновил страницу с формой — откроется желание
    'deal-flow': { name: 'deal', own: true, open: id => openDealFlow(id),
      title: id => wishTitle(deals.find(d => d.id === id)?.request_id, 'сделка', 'Сделка') },
    'offer-chat': { name: 'chat', own: true, open: id => openChat(id),
      title: id => wishTitle(offers.find(o => o.id === id)?.request_id, 'чат', 'Чат') },
    'direct-chat': { name: 'dm', own: true, open: id => openDirectChatV237(id), title: () => 'Личный чат' },
    seller: { name: 'seller', open: id => showSeller(id), title: () => 'Продавец' },
    crowd: { name: 'crowd', open: id => openCrowdV43(id), page: 'crowd', title: () => 'Совместная покупка' },
    user: { name: 'user', own: true, open: id => openUserPage(id), title: () => 'Страница пользователя' }
  };
  /* окна без номера в ключе: адрес сообщает само окно точкой view:address */
  const EXTRA = { store: v => openPublicStore(v), social: v => openSocialProfile(v) };
  const PAGES = { catalog: 'Каталог желаний', activity: 'Мои дела', inbox: 'Чаты', profile: 'Профиль', matches: 'Кабинет продавца',
    sellers: 'Продавцам', crowd: 'Совместные покупки', social: 'Лента', meet: 'Идём вместе', demand: 'Мои покупки',
    'my-auctions': 'Мои торги', 'saved-sellers': 'Мои продавцы', admin: 'Модерация', owner: 'Панель владельца' };
  const OPEN_PAGES = ['home', 'catalog', 'sellers', 'crowd', 'social', 'meet'];
  const FILTERS = [['cat', 'category'], ['city', 'city'], ['brand', 'brand'], ['model', 'model'], ['min', 'min'], ['max', 'max'], ['sort', 'sort']];
  const OWNED = ['go', 'same', ...Object.values(WINDOWS).map(w => w.name), ...Object.keys(EXTRA), ...FILTERS.map(f => f[0]), 'prodavcam'];

  let idx = 0, stack = ['page:home'], floor = 0, owner = '', deaf = false;
  let busy = false, silent = false, starting = true, timer = 0, taken = false, moved = false;
  gimmiCore.hooks.on('back:taken', () => { taken = true; setTimeout(() => { taken = false; }); }, { module: 'route-v164' });
  const seen = new Map(), extra = new Map();

  const uid = () => (typeof user !== 'undefined' && user?.id) || '';
  const overlayOpen = () => !!$('overlay')?.classList.contains('show');
  const shown = id => { const node = $(id); return !!node && !node.hidden; };
  const layer = () => ($('photoViewerV56') ? 'photo' : shown('catalogFilterOverlayV2321') ? 'filters' : shown('homeFiltersV231') ? 'home-filters' : '');
  const windowKey = () => (overlayOpen() ? (viewCurrentV50?.modal ? viewCurrentV50.key : 'window') : '');
  const screen = () => windowKey() || 'page:' + mode;
  const here = () => { const l = layer(); return screen() + (l ? '|' + l : ''); };
  const cut = key => { const at = key.indexOf(':'); return at < 0 ? [key, ''] : [key.slice(0, at), key.slice(at + 1)]; };

  /* ---------- Адрес и название ---------- */
  const LAUNCH = ['wish', 'share'];
  const OWN = new Set(['go', 'same', 'tab', 'prodavcam', ...FILTERS.map(f => f[0]), ...Object.values(WINDOWS).map(w => w.name), ...Object.keys(EXTRA)]);
  function address() {
    const q = new URLSearchParams(), [kind, id] = cut(windowKey()), win = WINDOWS[kind];
    let hash = '';
    if (mode === 'sellers') hash = '#prodavcam';
    else if (mode === 'demand') hash = '#demand';
    else if (mode === 'inbox') q.set('go', 'chats');
    else if (mode !== 'home') q.set('go', crowdTabV164() ? 'crowd' : mode); // п. 416: совместные покупки — вкладка каталога со своим адресом
    if (mode === 'activity' && activityFocusV164) q.set('tab', activityMode); // п. 406: раздел «Моих дел», открытый из профиля
    if (mode === 'catalog')
      for (const [name, field] of FILTERS) {
        const value = String(catalogFilterV2321[field] || '');
        if (value && !(field === 'sort' && value === 'new')) q.set(name, value.slice(0, 100));
      }
    if (!uid() && aim?.own && $('modal')?.querySelector('.auth-form-v65')?.isConnected && overlayOpen()) {
      if (aim.page) q.set('go', aim.page);
      if (aim.tab) q.set('tab', aim.tab);
      if (aim.kind && UUID.test(aim.id)) q.set(WINDOWS[aim.kind].name, aim.id);
    }
    if (win && UUID.test(id)) q.set(win.name, id);
    else if (extra.has(windowKey())) q.set(...extra.get(windowKey()));
    /* Чужие разовые метки (ссылка «Отписаться» из письма, приглашение в команду) не трогаем: их читает и убирает свой модуль,
       он может загрузиться позже этого файла */
    const was = new URLSearchParams(location.search);
    for (const [name, value] of was) if (!OWN.has(name) && !q.has(name)) q.set(name, value);
    /* то же с ярлыками установленного сайта: ?go=wish («Новое желание») и ?go=share («Поделиться → ГИММИ») разбирает fixes-v158.js после загрузки */
    if (LAUNCH.includes(was.get('go')) && !q.has('go')) q.set('go', was.get('go'));
    return location.pathname + (q.size ? '?' + q : '') + hash;
  }
  function wishTitle(id, word, plain) {
    const r = id && requests.find(x => x.id === id);
    /* скрытое желание — общее название: в истории общего компьютера его текста не будет */
    return r && !r.is_hidden && r.title ? String(r.title).slice(0, 80) + ' — ' + word : plain;
  }
  let said = '';
  function retitle() {
    const [kind, id] = cut(windowKey()), win = WINDOWS[kind];
    const name = win ? win.title(id) : (mode === 'activity' && activityFocusV164 && $('activity').querySelector('.page-title').textContent) || PAGES[crowdTabV164() ? 'crowd' : mode] || '';
    const count = (document.title.match(/^\(\d+\+?\)\s*/) || [''])[0], next = count + (name ? name + ' · ГИММИ' : HOME);
    if (document.title !== next) document.title = next;
    /* A11Y-007: раздел сменился — программа чтения слышит его название один раз; фокус остаётся там, где был. Окна называют себя сами. */
    if (!windowKey()) { const say = name || 'Главная'; if (said && said !== say) $('routeSay').textContent = say; said = say; }
    unlisted(!!(!uid() && aim?.own && overlayOpen()) || ['request', 'offer-form', 'user', 'deal-flow', 'offer-chat', 'direct-chat'].includes(kind) || (kind === 'seller' && !!$('modal').querySelector('[data-private]')));
  }
  /* Запрет показа в поиске: первым его ставит feed-early-v157.js по адресу, дальше — по открытому экрану */
  function unlisted(on) {
    const main = $('canonV164'), mark = document.querySelector('meta[name=robots]');
    if (!main || on === !!mark) return;
    main.rel = on ? '' : 'canonical';
    if (on) main.insertAdjacentHTML('afterend', '<meta name="robots" content="noindex">');
    else mark.remove();
  }
  function parse(href) {
    let url;
    try { url = new URL(href, location.href); } catch { return null; }
    const q = url.searchParams, want = { page: '', kind: '', id: '', filters: null, own: false };
    const go = q.get('go');
    if (url.hash === '#prodavcam' || q.has('prodavcam')) want.page = 'sellers';
    else if (url.hash === '#demand') want.page = 'demand';
    else if (go === 'chats') want.page = 'inbox';
    else if (go === 'crowd') want.page = go;
    else if (go && go !== 'home' && $(go)?.classList.contains('page')) want.page = go;
    for (const [kind, win] of Object.entries(WINDOWS)) {
      const id = q.get(win.name);
      if (id && UUID.test(id) && !want.kind) { want.kind = kind; want.same = q.get('same') === '1'; want.id = id.toLowerCase(); want.own = !!win.own; if (!want.page && win.page) want.page = win.page; }
    }
    for (const name of Object.keys(EXTRA)) if (!want.kind && q.get(name)) { want.kind = name; want.id = q.get(name).slice(0, 120); }
    if (['catalog', 'crowd'].includes(want.page)) {
      const f = {};
      for (const [name, field] of FILTERS) {
        const value = (q.get(name) || '').slice(0, 100);
        if (!value) continue;
        if (field === 'sort' ? !['cheap', 'expensive', 'chance'].includes(value) : /^(min|max)$/.test(field) && !/^\d{1,12}$/.test(value)) continue;
        f[field] = value;
      }
      if (Object.keys(f).length) want.filters = f;
    }
    if (want.page === 'activity' && ['requests', 'offers', 'deals', 'favorites', 'crowd'].includes(q.get('tab'))) want.tab = q.get('tab');
    if (want.page && !OPEN_PAGES.includes(want.page)) want.own = true;
    return want.page || want.kind ? want : null;
  }

  /* ---------- Записи истории ---------- */
  const mark = () => ({ ...(history.state || {}), [KEY]: { i: idx, k: stack[idx] }, gimiBackV63: idx > 0 ? 1 : undefined });
  function save() {
    try { sessionStorage.setItem(STORE, JSON.stringify({ u: owner, f: floor, k: stack.slice(0, idx + 1) })); }
    catch (error) { if (!deaf) { deaf = true; gimmiCore.report('route-store', 'route-v164', error); } } // без памяти вкладки записи ниже откроются главной
  }
  function load() {
    try { const s = JSON.parse(sessionStorage.getItem(STORE) || 'null'); return s && Array.isArray(s.k) ? s : null; }
    catch { return null; }
  }
  /* В адресе чужая метка после «#» (ключ входа из письма, ссылка другого модуля): её снимает свой модуль, адрес не трогаем */
  const alien = () => !!location.hash && !['#prodavcam', '#demand'].includes(location.hash);
  /* Запись на месте: экран уже другой, а запись осталась прежней (не открылось, закрыто, отказ) */
  function settle() {
    stack[idx] = here();
    const next = alien() ? location.pathname + location.search + location.hash : address();
    if (history.state?.[KEY]?.i !== idx || history.state[KEY].k !== stack[idx] || next !== location.pathname + location.search + location.hash)
      history.replaceState(mark(), '', next);
    save();
    retitle();
  }
  function sync() {
    if (busy || silent || starting) return;
    const now = here();
    if (now === stack[idx]) return settle();
    /* вернулись на экран, который уже есть ниже: шаг назад или закрытое окно — записи снимаются, а не копятся */
    let to = now === stack[idx - 1] ? idx - 1 : -1;
    if (to < 0 && !/^page:[^|]*$/.test(stack[idx])) to = stack.lastIndexOf(now, idx - 1);
    if (to >= floor && to >= 0) { silent = true; history.go(to - idx); return; }
    idx += 1;
    stack.length = idx;
    stack[idx] = now;
    history.pushState(mark(), '', address());
    save();
    retitle();
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(sync, 80); }
  /* Место прежнего аккаунта забыто: записи ниже ведут на главную, текущая — тоже главная, пока экран не определится заново */
  function forget() {
    seen.clear(); extra.clear();
    if (busy || silent) { floor = idx + 1; return; }
    floor = idx;
    stack[idx] = 'page:home';
    history.replaceState(mark(), '', starting ? location.href : location.pathname); // при запуске адрес разберёт start()
    save();
  }

  /* ---------- Открыть экран записи ---------- */
  function closeLayer() {
    if ($('photoViewerV56')) closePhotoViewerV56();
    if (shown('catalogFilterOverlayV2321')) closeCatalogFiltersV2321();
    if (shown('homeFiltersV231')) closeHomeFiltersV232();
  }
  async function show(target, back) {
    const [want, wantLayer = ''] = target.split('|');
    if (layer() && layer() !== wantLayer) closeLayer();
    if (screen() === want) return;
    if (back && (viewLooseV50 || viewFramesV50.at(-1)?.key === want)) return arrowBackV50(); // viewLooseV50: поверх окна открыто незаписанное — назад к окну
    if (want.startsWith('page:')) {
      if (overlayOpen()) closeModal();
      const page = want.slice(5);
      if (!overlayOpen() && mode !== page) navigate(page);
      return;
    }
    const [kind, id] = cut(want), open = seen.get(want) || (WINDOWS[kind]?.open && UUID.test(id) && (!WINDOWS[kind].own || uid()) ? () => WINDOWS[kind].open(id) : null);
    if (open) return open();
    /* окно, которое заново не открыть (форма, подтверждение): назад — как стрелка в окне, вперёд — остаёмся */
    if (!back) return;
    if (overlayOpen() || viewFramesV50.length) return arrowBackV50();
    if (mode !== 'home') navigate('home');
  }
  addEventListener('popstate', async event => {
    const from = idx, to = event.state?.[KEY]?.i || 0;
    idx = to;
    if (!silent && starting) moved = true;
    if (silent) { silent = false; settle(); schedule(); return; }
    /* Аудит 116, п. 649: открыто окно-вопрос (любой <dialog>) — «Назад» отвечает «Отмена», экран под ним и адрес остаются. Пока ответ
       отправляется, окно не закрываем. Лишней записи в истории вопрос не делает: «Вперёд» его снова не откроет. */
    const asked = [...document.querySelectorAll('dialog[open]')].pop();
    if (asked) {
      if (!asked.querySelector('[data-busy],[aria-busy=true],.is-busy')) asked.close('cancel');
      if (to < from || asked.open) { silent = true; history.go(from - to); return; }
    }
    /* «Назад» закрыл лёгкий слой поверх окна (меню «Связаться»): окно остаётся, запись истории возвращаем */
    const layer = { taken: false };
    if (to < from && !taken) gimmiCore.hooks.run('back:layer', layer); // п. 776: лист предложения закрывается сам, желание остаётся
    if (taken || layer.taken) { taken = false; if (to < from) { silent = true; history.go(from - to); return; } }
    if (busy) return;
    busy = true;
    try {
      await show(to < floor ? 'page:home' : stack[to] || event.state?.[KEY]?.k || 'page:home', to < from);
    } catch (error) {
      gimmiCore.report('route-show', 'route-v164', error);
    } finally {
      busy = false;
      /* «Вперёд» на окно, которое не открыть заново: возвращаемся, чтобы не оставлять пустой шаг. То же — «Назад», который
         окно обработало само (новый аудит, п. 466: шаг назад в форме желания; «Дождись сохранения»): окно осталось, запись
         возвращаем — иначе следующий «Назад» уводил бы со страницы, а не закрывал форму */
      if ((to > from || (to >= floor && overlayOpen())) && here() === stack[from] && here() !== stack[to]) { silent = true; history.go(from - to); }
      else { settle(); schedule(); }
    }
  });

  /* Ссылка внутри страницы (#prodavcam) или вставленная в адрес открытой вкладки создаёт запись без нашей отметки:
     считаем её следующим экраном */
  addEventListener('hashchange', () => {
    if (starting || busy || silent || history.state?.[KEY]) return;
    idx += 1; stack.length = idx; stack[idx] = here();
    settle();
  });

  /* ---------- Первое открытие по адресу ---------- */
  async function openWish(id) {
    /* п. 600: человек уже закрыл быстрое окно желания — настоящее не открываем */
    if (window.gimmiWishEarly?.closed) return;
    if (!requests.some(item => item.id === id)) {
      try {
        const stamp = accountStampV29();
        const { data } = await db.from('requests').select(requestSelectV164()).eq('id', id).maybeSingle();
        if (!accountCurrentV29(stamp) || window.gimmiWishEarly?.closed) return;
        if (data && !data.is_hidden) mergeRowsV138([data]);
      } catch (error) {
        gimmiCore.report('route-wish', 'route-v164', error); // ниже — окно «желание недоступно» с похожими
      }
    }
    if (requests.some(item => item.id === id)) {
      /* п. 734: о торгах быстрое окно уже спросило — страница сразу рисуется верно */
      const early = window.gimmiWishEarly;
      if (early?.id === id && early.auction !== undefined) {
        if (early.auction) rememberAuctionSummary(early.auction);
        auctionFeedSeen.set(id, Date.now());
        early.auction = undefined;
      }
      return showRequest(id);
    }
    return openMissingWishV138(id); // закрыто, просрочено или скрыто — окно с похожими желаниями
  }
  const loaded = () => typeof db !== 'undefined' && !!db && requestsReadyV138 && !refreshFlightV601;
  const ready = () => new Promise(resolve => {
    if (loaded()) return resolve();
    const done = () => { clearTimeout(limit); document.removeEventListener('gimmi:refreshed', done); resolve(); };
    const limit = setTimeout(done, 20000);
    document.addEventListener('gimmi:refreshed', done);
  });
  /* Аудит 164.3.109, п. 2: гость шёл в переписку — по ссылке, ярлыку или кнопке. Держим это до входа в этой же вкладке (в хранилище
     не пишем); откроется только своё: чужую переписку сервер не отдаст. Вход, открытый для другого дела, намерение отменяет. */
  const CHATS = ['offer-chat', 'direct-chat'];
  const PRIVATE_LINKS = { 'deal-flow': 'сделку', activity: '«Мои дела»', inbox: '«Чаты»', profile: 'профиль', demand: '«Мои покупки»' };
  let aim = null;
  function later(kind, id) { aim = { kind, id, page: '', at: Date.now() }; }
  gimmiCore.hooks.on('auth:opened', () => { if (aim && mode !== 'inbox' && Date.now() - aim.at > 1000) aim = null; }, { module: 'route-v164' });
  const followAim = () => {
    const want = uid() && aim;
    if (!want || overlayOpen()) return;
    aim = null;
    restore(want).catch(error => gimmiCore.report('route-aim', 'route-v164', error));
  };
  gimmiCore.hooks.on('refresh:done', followAim, { order: 910, module: 'route-v164' });
  gimmiCore.hooks.on('auth:done', followAim, { module: 'route-v164' });
  gimmiCore.hooks.on('navigate:after', () => { if (!uid() && aim?.own && !overlayOpen()) aim = null; }, { module: 'route-v164' });
  async function restore(want) {
    if (!want) return;
    /* входные окна письма (новый пароль, удаление аккаунта) важнее экрана из адреса */
    if (typeof recoveryNoticeV29 !== 'undefined' && recoveryNoticeV29) return;
    if (!uid() && CHATS.includes(want.kind)) {
      later(want.kind, want.id);
      navigate('inbox');
      return switchInboxV237(want.kind === 'offer-chat' ? 'offers' : 'direct');
    }
    if (!uid() && want.own && PRIVATE_LINKS[want.kind || want.page]) {
      aim = { ...want, at: Date.now() };
      openAuth();
      const lead = $('modal').querySelector('.auth-lead-v65');
      if (lead) lead.textContent = 'Войди, чтобы открыть ' + PRIVATE_LINKS[want.kind || want.page] + '.';
      return;
    }
    if (want.own && (!uid() || (owner && owner !== uid()))) return;
    const was = moved; // переходы ниже — наши, не человека
    /* п. 743: у «Совместной покупки» свой адрес; ссылка на желание и на каталог — это вкладка «Желания», что бы ни помнила вкладка браузера */
    if ((want.page || 'catalog') === 'catalog' && (want.page || want.kind === 'request') && !catalogKindChosenV164 && catalogKindV60 === 'crowd') setCatalogKindV60('wishes');
    if (want.page && want.page !== mode && (want.page === 'crowd' || $(want.page)?.classList.contains('page'))) {
      if (want.tab) { activityFocusV164 = true; activityMode = want.tab; }
      if (want.filters) Object.assign(catalogFilterV2321, { category: '', city: '', brand: '', model: '', min: '', max: '', sort: 'new' }, want.filters);
      navigate(want.page);
    } else if (want.kind === 'request' && mode === 'home' && !want.page) navigate('catalog', !!$('modal').querySelector('[data-wish-early]')); // прежние ссылки на желание; быстрое окно остаётся (п. 735)
    moved = was;
    if (!want.kind) return;
    /* продавца, витрину, профиль и совместную покупку по ссылке открывает и прежний код запуска: ждём его шаг */
    await new Promise(resolve => setTimeout(resolve, 60));
    if (starting && moved) return;
    if (EXTRA[want.kind]) {
      if (!overlayOpen()) await EXTRA[want.kind](want.id);
      if (viewCurrentV50?.modal) extra.set(viewCurrentV50.key, [want.kind, want.id]);
      return;
    }
    if (windowKey() !== want.kind + ':' + want.id) await WINDOWS[want.kind].open(want.id);
    if (want.same && $('modal').querySelector('[data-same-box-v108]')) gimiSameV108.start(want.id); // у своего и закрытого желания кнопки нет — останется само желание
  }
  /* Человек сам ушёл с экрана запуска: был настоящий тап или клавиша, а после — переход или окно, но не то, что в адресе.
     Переходы самого запуска (раздел из адреса, ярлыки) за действие человека не считаем. */
  function follow(want) {
    let acted = false;
    const early = () => !!$('modal')?.querySelector('[data-wish-early]');
    const act = event => { if (event.isTrusted) acted = true; };
    const left = () => { moved = true; if (window.gimmiWishEarly) gimmiWishEarly.closed = true; }; // и быстрое окно поверх нового экрана не нужно
    /* п. 743: «Совместная покупка», которую вспомнила вкладка браузера, — не переход человека */
    const now = () => (crowdTabV164() && (catalogKindChosenV164 || want?.page === 'crowd') ? 'crowd' : mode);
    const page = () => { if (starting && acted && now() !== (want?.page || (want?.kind === 'request' ? 'catalog' : 'home'))) left(); };
    const view = () => { if (starting && acted && !early() && windowKey() !== (want?.kind ? want.kind + ':' + want.id : '')) left(); };
    for (const name of ['click', 'keydown']) addEventListener(name, act, true);
    const off = [gimmiCore.hooks.on('navigate:after', page, { module: 'route-v164' }), gimmiCore.hooks.on('modal:opened', view, { module: 'route-v164' })];
    /* нажал раньше, чем загрузился этот файл */
    if (navigator.userActivation?.hasBeenActive) { acted = true; if (mode !== 'home') page(); if (overlayOpen()) view(); }
    return () => { for (const name of ['click', 'keydown']) removeEventListener(name, act, true); for (const stop of off) stop(); };
  }
  /* п. 743: быстрое окно желания не остаётся с серыми полосками навсегда — говорим, что не вышло, и даём повторить */
  function stuck() {
    const head = overlayOpen() && $('modal').querySelector('[data-wish-early]'), box = head && $('modal').querySelector('.wish-early-v164');
    if (box) box.innerHTML = gimmiCore.html`<p>${starting ? 'Загружается дольше обычного.' : 'Не загрузилось.'}</p><button type="button" class="btn block" data-action="wish-early-retry" data-id="${head.dataset.wishEarly}">Повторить</button>`;
  }
  gimmiCore.actions.on('wish-early-retry', el => {
    if (starting) return location.reload();
    if (window.gimmiWishEarly) gimmiWishEarly.closed = false;
    return openWish(el.dataset.id);
  });
  async function start(entry) {
    const state = history.state?.[KEY], saved = load();
    owner = String(saved?.u || ''); // чей путь записан в этой вкладке
    if (state && saved && saved.k.length > state.i) { idx = state.i; stack = saved.k.slice(0, idx + 1); floor = Math.min(Number(saved.f) || 0, idx); }
    else if (state) { idx = state.i; stack = Array.from({ length: idx + 1 }, () => 'page:home'); floor = idx; stack[idx] = state.k || 'page:home'; }
    else history.replaceState({ ...(history.state || {}), [KEY]: { i: 0, k: 'page:home' } }, '');
    const want = parse(entry || location.href), stop = follow(want);
    const slow = setTimeout(stuck, 10000);
    // Офлайн-ссылка на общий каталог не должна ждать сетевой ответ перед показом сохранённой ленты или ошибки.
    if (!(navigator.onLine === false && want?.page === 'catalog' && !want.kind)) await ready();
    try {
      if (owner && owner !== uid()) forget(); // в этой вкладке работал другой аккаунт: его места забыты
      /* п. 717: экран выбрал человек. Экран из адреса остаётся на шаг ниже: «Назад» откроет его */
      if (!moved) await restore(want);
      else if (want && !state && (!want.own || (uid() && (!owner || owner === uid())))) stack[idx] = WINDOWS[want.kind] ? want.kind + ':' + want.id : 'page:' + (want.page || 'home');
    } catch (error) {
      gimmiCore.report('route-restore', 'route-v164', error);
    }
    stop();
    clearTimeout(slow);
    owner = uid();
    starting = false;
    stuck();
    /* запись после обновления страницы остаётся на своём месте; чужие параметры входа (их снимают свои модули) не трогаем */
    const foreign = [...new URLSearchParams(location.search).keys()].some(name => !OWNED.includes(name));
    if ((idx > 0 && !moved) || (here() === stack[idx] && !foreign)) settle();
    sync();
  }

  gimmiCore.hooks.on('view:entered', ({ key, modal }) => {
    if (modal && viewCurrentV50?.key === key) { seen.delete(key); seen.set(key, viewCurrentV50.open); if (seen.size > 60) seen.delete(seen.keys().next().value); }
    schedule();
  }, { module: 'route-v164' });
  /* окно без номера в ключе (витрина, профиль в ленте) сообщает свой адрес: { name: 'store', value } */
  gimmiCore.hooks.on('view:address', ({ name, value }) => {
    if (EXTRA[name] && viewCurrentV50?.modal && value) { extra.set(viewCurrentV50.key, [name, String(value).slice(0, 120)]); schedule(); }
  }, { module: 'route-v164' });
  /* SEO-007: заголовков служебных панелей в исходной странице нет — их получает тот, кто открыл панель. */
  gimmiCore.hooks.on('navigate:after', () => {
    const name = { owner: 'Панель владельца', admin: 'Панель модерации' }[mode], head = name && $(mode).querySelector('h2');
    if (head && !head.textContent) head.textContent = name;
  }, { order: -1, module: 'route-v164' });
  for (const point of ['navigate:after', 'modal:closed', 'catalog:after']) gimmiCore.hooks.on(point, schedule, { order: 900, module: 'route-v164' });
  gimmiCore.dom.on(schedule, { attributes: ['class', 'hidden'] });
  gimmiCore.hooks.on('seller:shown', schedule, { module: 'route-v164' }); // профиль загрузился: частный продавец или магазин
  /* вышел или вошёл другим: открытые раньше окна и записи ниже — не для этого аккаунта */
  document.addEventListener('gimmi:account', () => {
    if (starting || owner === uid()) return;
    if (owner) forget(); // гость вошёл — его путь остаётся
    owner = uid();
    schedule();
  });

  /* Чистая ссылка для «Поделиться»: только адрес сайта и номер */
  const link = (name, id) => new URL('?' + new URLSearchParams({ [name]: id }), location.origin + location.pathname).href;
  window.gimmiRoute = { start, link, later, state: () => ({ idx, stack: [...stack], floor, here: here(), address: address() }) };
})();
