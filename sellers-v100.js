/* Гимми 100 — отдельный вход для продавцов.
   Страница внутри сайта (адрес …/#prodavcam и …/prodavcam/), которая говорит с продавцом: настоящие желания
   по категориям, три шага, условия и одна кнопка — выбрать категории и получать желания.
   Аккаунт общий, данные только читаются; подписки создаются прежним окном сайта. */
(() => {
  const home = document.getElementById('home');
  if (!home) return;

  const HASH = '#prodavcam', INTENT = 'gimi-seller-intent-v100', DAY = 86400000, SHOW = 6, STATS_FROM = 20;
  const state = { open: false, category: '', asked: new Set(), loading: false };

  const page = document.createElement('section');
  /* Обычная страница сайта: её открывает тот же navigate(), поэтому «Назад» и нижнее меню работают как везде. */
  page.id = 'sellers'; page.className = 'page sellers-v100';
  page.setAttribute('aria-labelledby', 'sellersTitleV100');
  page.innerHTML = `
<div class="s-hero-v100">
  <div role="heading" aria-level="2" class="s-title-v100" id="sellersTitleV100">Покупатели уже написали, что хотят купить. <em>Предложи</em> свою цену.</div>
  <p class="s-lead-v100">Здесь не нужно выкладывать товары и ждать. Покупатель сам называет товар, бюджет и город — ты отвечаешь только на то, что можешь продать.</p>
  <div class="s-cta-v100">
    <button type="button" class="want-v64" data-s-start-v100><span>Выбрать категории и получать желания</span></button>
    <button type="button" class="s-ghost-v100" data-s-catalog-v100>Смотреть все желания</button>
  </div>
  <p class="s-stats-v100" data-s-stats-v100 hidden></p>
</div>
<section class="s-live-v100" aria-labelledby="sellersLiveV100">
  <h2 id="sellersLiveV100">Что ищут прямо сейчас</h2>
  <div class="s-chips-v100" data-s-chips-v100 role="group" aria-label="Категории"></div>
  <div class="s-list-v100" data-s-list-v100 aria-live="polite"></div>
  <p class="rec-note-v157"><a href="./recommendations.html">На информационном ресурсе применяются рекомендательные технологии</a></p>
  <button type="button" class="s-more-v100" data-s-catalog-v100 data-s-more-v100 hidden></button>
</section>
<section class="s-how-v100" aria-labelledby="sellersHowV100">
  <h2 id="sellersHowV100">Как это работает</h2>
  <ol class="s-steps-v100">
    <li><b>Выбери, что продаёшь</b><span>Отметь категории и города. Подходящие желания соберутся в одном месте.</span></li>
    <li><b>Получай новые желания</b><span>Как только покупатель напишет, что ищет, ты увидишь это в своём списке и в уведомлениях.</span></li>
    <li><b>Ответь ценой</b><span>Цена, срок и условия — в одной форме. Покупатель сравнивает предложения и выбирает, дальше ты договариваешься в чате.</span></li>
  </ol>
</section>
<section class="s-terms-v100" aria-labelledby="sellersTermsV100">
  <h2 id="sellersTermsV100">Условия</h2>
  <ul>
    <li><b>Отвечать на желания бесплатно.</b> Регистрация и предложения сейчас ничего не стоят.</li>
    <li><b>Комиссии с продажи нет.</b> Оплату ты получаешь напрямую от покупателя.</li>
    <li><b>До 10 подписок</b> на категории и города на один аккаунт.</li>
    <li><b>Платные возможности</b>, если появятся, будут показаны заранее — с ценой и сроком.</li>
  </ul>
  <p class="s-note-v100">Подробно — в <a href="./terms.html">соглашении</a> и <a href="./rules.html">правилах площадки</a>.</p>
</section>
<div class="s-final-v100">
  <h2>Покупатель уже <em>ждёт</em> твою цену</h2>
  <button type="button" class="want-v64" data-s-start-v100><span>Выбрать категории и получать желания</span></button>
</div>`;
  home.before(page);

  const $q = selector => page.querySelector(selector);
  const plural = gimmiCore.pluralWord; // аудит, п. 099: общий помощник ядра
  const now = () => typeof requestLifetimeNow === 'function' ? requestLifetimeNow() : Date.now();
  const me = () => typeof user !== 'undefined' && user ? user.id : null;
  const parent = row => { try { return (typeof categoryGroup === 'function' && categoryGroup(row.category)?.[1]) || String(row.category || '').trim(); } catch { return String(row.category || '').trim(); } };
  const count = row => {
    if (typeof wishActivityV32 === 'undefined') return null;
    const s = wishActivityV32.get(row.id);
    return s && !s.unavailable ? Math.max(0, Number(s.offer_count) || 0) : null;
  };
  function open() {
    const t = now(), id = me();
    return (typeof requests !== 'undefined' && Array.isArray(requests) ? requests : []).filter(row => row && row.status === 'open' && !row.is_hidden && !row.expired_at
      && String(row.title || '').trim() && (!row.expires_at || Date.parse(row.expires_at) > t) && (!id || row.buyer_id !== id));
  }

  const el = (name, text, className) => { const node = document.createElement(name); if (className) node.className = className; if (text != null) node.textContent = text; return node; };

  // On large feeds, category totals and the six examples are independent of
  // which pages the visitor has already scrolled through in the catalog.
  let summarySource=null;
  const sections=new Map();
  function sellerSection(category) {
    if(!remoteV138())return null;
    const source=initialV138;
    const stamp=accountStampV29();
    const key=JSON.stringify([category,...workspaceHidden,...workspaceBlocks]);
    if(source!==summarySource){sections.clear();summarySource=source}
    if(sections.has(key))return sections.get(key);
    const entry={busy:true};
    sections.set(key,entry);
    const filter=filterPayloadV138('sellers',{category,query:'',sort:'new'});
    filter.seller=true;
    const current=()=>source===initialV138 && accountCurrentV29(stamp) && sections.get(key)===entry;
    pageQueryV138(db.rpc('gimi_catalog_v138',{p_filter:filter,p_offset:0})).then(({data})=>{
      if(!current())return;
      if(!data?.summary || !Array.isArray(data.items))throw Error();
      entry.data=data;
      mergeRowsV138(data.items);
    }).catch(()=>{if(current())entry.failed=true}).finally(()=>{
      entry.busy=false;
      if(current()&&isOpen())render();
    });
    return entry;
  }

  function render() {
    if (!isOpen()) return;
    const all=sellerSection('');
    const host=$q('[data-s-list-v100]');
    const more=$q('[data-s-more-v100]');
    const stats=$q('[data-s-stats-v100]');
    const chips=$q('[data-s-chips-v100]');
    const loading=entry=>{
      if(!entry?.busy && !entry?.failed)return false;
      more.hidden=true;
      if(entry.busy)host.textContent='Загружаем желания…';
      else{
        const retry=el('button','Повторить','btn ghost');
        retry.type='button';
        retry.onclick=()=>{sections.clear();render()};
        host.replaceChildren(el('span','Не удалось загрузить желания. '),retry);
      }
      return true;
    };
    if(loading(all)){stats.hidden=chips.hidden=true;return}
    const summary=all?.data?.summary;
    const list=all?.data?.items||open().sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    const countAll=all?.data?.total??list.length;

    /* Сводка показывается, только когда желаний достаточно, чтобы цифры убеждали, а не отпугивали. */
    if (countAll >= STATS_FROM) {
      const cities = summary?.cities ?? new Set(list.map(row => String(row.city || '').trim()).filter(Boolean)).size;
      const total = summary?.budget ?? list.reduce((sum, row) => sum + (Number(row.budget) || 0), 0);
      stats.textContent = countAll + ' ' + plural(countAll, 'открытое желание', 'открытых желания', 'открытых желаний')
        + (cities > 1 ? ' · ' + cities + ' ' + plural(cities, 'город', 'города', 'городов') : '')
        + (total > 0 ? ' · общий бюджет ' + total.toLocaleString('ru-RU') + ' ₽' : '');
      stats.hidden = false;
    } else stats.hidden = true;

    /* Категории — только те, где есть желания, по убыванию числа. */
    const groups = new Map();
    if(summary)for(const [category,n] of Object.entries(summary.categories||{})){
      const key=parent({category})||'Другое';
      groups.set(key,(groups.get(key)||0)+n);
    }
    else for (const row of list) { const key = parent(row) || 'Другое'; groups.set(key, (groups.get(key) || 0) + 1); }
    if (state.category && !groups.has(state.category)) state.category = '';
    const chip = (key, label, n) => { const b = el('button', null, 's-chip-v100'); b.type = 'button'; b.dataset.sCatV100 = key; b.setAttribute('aria-pressed', String(state.category === key)); b.append(el('span', label), el('i', String(n))); return b; };
    chips.replaceChildren(...(groups.size > 1 ? [chip('', 'Все', countAll), ...[...groups].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([key, n]) => chip(key, key, n))] : []));
    chips.hidden = groups.size <= 1;

    const selected=state.category?sellerSection(state.category):all;
    if(loading(selected))return;
    const shown = selected?.data?.items || (state.category ? list.filter(row => (parent(row) || 'Другое') === state.category) : list);
    if (!shown.length) {
      const empty = el('div', null, 's-empty-v100');
      empty.append(el('b', 'Открытых желаний пока нет'), el('span', 'Выбери категории — мы покажем желание, как только покупатель его опубликует.'));
      host.replaceChildren(empty);
    } else host.replaceChildren(...shown.slice(0, SHOW).map(card));

    const available=selected?.data?.total??shown.length;
    more.hidden = available <= SHOW;
    more.textContent = 'Все ' + available + ' ' + plural(available, 'желание', 'желания', 'желаний') + ' в каталоге';
    void loadCounts(shown.slice(0, SHOW));
  }

  function card(row) {
    const node = el('button', null, 's-card-v100'); node.type = 'button'; node.dataset.sWishV100 = row.id;
    const budget = Number(row.budget) > 0 ? 'до ' + Number(row.budget).toLocaleString('ru-RU') + ' ₽' : 'Бюджет обсуждается';
    const meta = [String(row.city || '').trim() || 'Любой город', parent(row)].filter(Boolean).join(' · ');
    const n = count(row);
    const left = row.expires_at ? Date.parse(row.expires_at) - now() : null;
    const term = left == null ? '' : left < DAY ? 'Меньше суток' : 'Ещё ' + remainingV149(row.expires_at) + ' ' + plural(remainingV149(row.expires_at), 'день', 'дня', 'дней');
    const head = el('span', null, 's-card-head-v100'); head.append(el('b', String(row.title).trim()), el('strong', budget));
    const foot = el('span', null, 's-card-foot-v100');
    foot.append(el('span', meta));
    if (n != null) foot.append(el('span', n > 0 ? n + ' ' + plural(n, 'предложение', 'предложения', 'предложений') : 'Будь первым', n > 0 ? '' : 's-first-v100'));
    if (term) foot.append(el('span', term));
    node.append(head, foot);
    return node;
  }

  /* Число предложений — тем же запросом, что и в каталоге; один раз на желание. */
  async function loadCounts(rows) {
    if (state.loading || typeof db === 'undefined' || !db || typeof guidanceRpcV32 !== 'function' || typeof wishActivityV32 === 'undefined') return;
    const ids = rows.map(row => row.id).filter(id => !wishActivityV32.has(id) && !state.asked.has(id));
    if (!ids.length) return;
    state.loading = true; ids.forEach(id => state.asked.add(id));
    try {
      const found = new Map((await guidanceRpcV32('activity', { ids }) || []).map(row => [row.request_id, row]));
      for (const id of ids) wishActivityV32.set(id, { ...(found.get(id) || { unavailable: true }), fetched: Date.now() });
    } catch { /* без числа предложений карточка показывает остальное */ }
    state.loading = false;
    render();
  }

  /* ---------- Открытие и закрытие страницы ---------- */
  const isOpen = () => typeof mode !== 'undefined' && mode === 'sellers';
  function sync() {
    if (isOpen()) {
      if (location.hash !== HASH) history.replaceState(history.state, '', location.pathname + location.search + HASH);
      if (!state.open) { state.open = true; window.scrollTo(0, 0); }
      render();
    } else {
      state.open = false;
      if (location.hash === HASH) history.replaceState(history.state, '', location.pathname + location.search);
    }
  }
  /* ГИММИ 159 (AUDIT-023): подписчик navigate:after вместо обёртки navigate. */
  gimmiCore.hooks.on('navigate:after', () => sync(), { order: 110, module: 'sellers-v100' });
  window.openSellersV100 = () => { if (!isOpen()) navigate('sellers'); };
  window.addEventListener('hashchange', () => {
    if (location.hash === HASH && !isOpen()) navigate('sellers');
    else if (location.hash !== HASH && isOpen()) navigate('home');
  });

  /* ---------- Регистрация продавца (Гимми 101) ----------
     Аккаунт тот же, что у покупателя; отличается разговор: окно открывается сразу на регистрации и говорит с продавцом,
     а после первого входа продавец называет себя, город и тип — и только потом выбирает категории. */
  const clearIntent = () => { try { localStorage.removeItem(INTENT); } catch { /* хранилище недоступно */ } };
  const hasIntent = () => {
    try {
      const stamp = Number(localStorage.getItem(INTENT)) || 0;
      if (stamp && Date.now() - stamp > DAY) { localStorage.removeItem(INTENT); return false; }
      return !!stamp;
    } catch { return false; }
  };

  function openSellerAuth() {
    if (typeof openAuth !== 'function') return;
    openAuth();
    /* Вкладки «Вход / Регистрация» дорисовываются чуть позже окна — дожидаемся их и переключаем на регистрацию. */
    let tries = 0;
    const dress = () => {
      const form = document.querySelector('#modal form.auth-form-v65');
      if (!form) return;
      const tab = form.querySelector('[data-auth-tab-v77="signup"]');
      if (!tab) { if (++tries < 40) requestAnimationFrame(dress); return; }
      if (form.dataset.sellerV101) return;
      form.dataset.sellerV101 = '1';
      tab.click();
      const heading = document.querySelector('#modal .modalhead h2');
      const title = () => { if (heading) heading.textContent = form.dataset.authV77 === 'signup' ? 'Регистрация продавца' : 'Вход для продавца'; };
      form.querySelector('.auth-tabs-v77')?.addEventListener('click', () => setTimeout(title, 0));
      title();
      const lead = document.querySelector('#modal .auth-lead-v65');
      if (lead) lead.textContent = 'Создай аккаунт — и получай желания покупателей в своих категориях. Отвечать на них бесплатно, комиссии с продажи нет.';
      const signup = form.querySelector('button[type=submit][value=signup]');
      if (signup) signup.textContent = 'Создать аккаунт продавца';
      const hint = form.querySelector('.auth-new-v65 > p');
      if (hint) hint.textContent = 'Придумай пароль — мы пришлём письмо для подтверждения почты. После входа выберешь, что продаёшь.';
    };
    requestAnimationFrame(dress);
  }
  window.openSellerAuthV101 = () => { try { localStorage.setItem(INTENT, String(Date.now())); } catch { /* */ } openSellerAuth(); };

  /* Профиль ещё «по умолчанию», если имя поставил сайт (п. 570: «Покупатель 4821», раньше — начало почты) или не указан город. */
  const nameGiven = name => /^Покупатель \d{4}$/.test(name) || name === String(user?.email || '').split('@')[0];
  const profileIsBlank = () => {
    if (typeof profile === 'undefined' || !profile || typeof user === 'undefined' || !user) return false;
    const name = String(profile.display_name || '').trim();
    return !name || nameGiven(name) || !String(profile.city || '').trim();
  };

  function openSellerProfile() {
    const esc101 = value => String(value || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const guess = nameGiven(String(profile?.display_name || '').trim()) ? '' : String(profile?.display_name || '').trim();
    const business = profile?.seller_type === 'business';
    modal({
      title: 'Аккаунт продавца',
      body: `<form class="seller-form-v101" novalidate>
<p class="auth-lead-v65">Так тебя увидят покупатели в предложениях и чате. Всё это можно изменить в профиле.</p>
<div class="fieldset" role="radiogroup" aria-label="Кто продаёт"><span class="fieldlabel">Кто продаёт</span><div class="seller-type-v101">
<label><input type="radio" name="seller_type" value="individual" ${business ? '' : 'checked'}><span><b>Частное лицо</b><small>Продаю сам или под заказ</small></span></label>
<label><input type="radio" name="seller_type" value="business" ${business ? 'checked' : ''}><span><b>Магазин или компания</b><small>Продаю от имени бизнеса</small></span></label>
</div></div>
<div class="fieldset"><label class="fieldlabel" for="sellerNameV101">Имя или название</label><input class="field" id="sellerNameV101" name="name" maxlength="60" required autocomplete="organization" placeholder="Например, Мебель на заказ" value="${esc101(guess)}"></div>
<div class="fieldset"><label class="fieldlabel" for="sellerCityV101">Город</label><input class="field" id="sellerCityV101" name="city" maxlength="100" autocomplete="address-level2" placeholder="Например, Екатеринбург" value="${esc101(profile?.city)}"><p class="small muted">Можно оставить пустым, если работаешь по всей России.</p></div>
<p class="small seller-error-v101" role="alert" hidden></p>
<button class="btn block" type="submit" data-main-action-v51>Сохранить и выбрать категории</button>
<button class="btn ghost block" type="button" data-seller-skip-v101>Пропустить</button>
</form>`
    });
  }

  async function saveSellerProfile(form) {
    const button = form.querySelector('button[type=submit]'), alert = form.querySelector('.seller-error-v101');
    const data = new FormData(form), name = String(data.get('name') || '').trim(), city = String(data.get('city') || '').trim();
    const fail = text => { alert.textContent = text; alert.hidden = false; };
    alert.hidden = true;
    if (name.length < 2) { fail('Укажи имя или название — не короче двух символов.'); form.elements.name.focus(); return; }
    if (typeof db === 'undefined' || !db || !me()) return fail('Не удалось сохранить: войди в аккаунт и попробуй ещё раз.');
    const stamp = me();
    button.disabled = true;
    try {
      if (!(await sellerStatus164.nameOk(name))) return;
      /* То же обновление своей строки профиля, что делает окно «Настройки профиля». */
      const { error } = await db.from('profiles').update({ display_name: name, city, seller_type: data.get('seller_type') === 'business' ? 'business' : 'individual' }).eq('id', stamp);
      if (error) throw error;
      if (me() !== stamp) return;
      if (typeof refreshAll === 'function') await refreshAll();
      await continueSeller();
    } catch (error) {
      if (form.isConnected) fail('Не удалось сохранить: ' + (error?.message || 'ошибка связи') + '. Попробуй ещё раз.');
    } finally { button.disabled = false; }
  }
  document.addEventListener('submit', event => {
    const form = event.target.closest?.('form.seller-form-v101');
    if (form) { event.preventDefault(); void saveSellerProfile(form); }
  });
  document.addEventListener('click', event => {
    if (event.target.closest?.('[data-seller-skip-v101]')) void continueSeller();
  });

  /* Подходящие желания и, если подписок ещё нет, сразу окно выбора категории. */
  async function continueSeller() {
    if (typeof openSellerMatches !== 'function') return;
    await openSellerMatches();
    if (typeof subscriptions === 'undefined' || !Array.isArray(subscriptions) || subscriptions.length) return;
    /* ГИММИ 158 (AUDIT-106): первый экран продавца — «Что ты продаёшь и где» (разделы и город одним шагом). */
    try { await lazyScriptV138('seller-start-v158.js'); window.gimmiSellerStartV158.open(); }
    catch (e) { gimmiCore.report('seller-start-load', 'sellers-v100', e); if (typeof openSubscriptionEditor === 'function') openSubscriptionEditor(); }
  }
  async function startSeller(fresh) {
    clearIntent();
    if (fresh && profileIsBlank()) return openSellerProfile();
    return continueSeller();
  }
  function start() {
    if (me()) return void startSeller(false);
    window.openSellerAuthV101();
  }
  /* Гость нажал кнопку, зарегистрировался (возможно, вернулся из письма в новой вкладке) — продолжаем с того же места. */
  function resume() {
    if (!hasIntent() || !me()) return;
    if (typeof profile === 'undefined' || !profile || profile.id !== me()) return;            /* профиль ещё загружается */
    if (document.getElementById('overlay')?.classList.contains('show') && document.querySelector('#modal form[data-on-submit*="authSubmit"]')) return;
    void startSeller(true);
  }
  document.addEventListener('gimmi:refreshed',resume);
  window.addEventListener('pageshow',resume);
  window.addEventListener('storage',resume);
  const overlay=document.getElementById('overlay');
  if(overlay)new MutationObserver(()=>{if(!overlay.classList.contains('show'))resume()}).observe(overlay,{attributeFilter:['class']});

  page.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.matches('[data-s-start-v100]')) return start();
    if (target.matches('[data-s-catalog-v100]')) {
      catalogKindV60 = 'wishes';
      try { sessionStorage.setItem(catalogKindKeyV60(), 'wishes'); } catch { /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */ }
      clearCatalogSearchV57(target.hasAttribute('data-s-more-v100') ? state.category : '');
      return navigate('catalog');
    }
    if (target.dataset.sCatV100 != null) { state.category = target.dataset.sCatV100; return render(); }
    if (target.dataset.sWishV100 && typeof showRequest === 'function') return showRequest(target.dataset.sWishV100);
  });

  /* ---------- Входы: кнопка «Я продавец» на главной и ссылка внизу ---------- */
  const entry = document.querySelector('#home .seller-entry-v35 .action-seller');
  if (entry) entry.setAttribute('data-on-click', 'openSellersV100()');
  const links = document.querySelector('.foot-links-v75');
  /* 164.3.3 (п. 274): ссылка уже есть в статическом HTML (ведёт на страницу «Продавцам» для поиска) — в приложении открывает раздел. */
  let link = links?.querySelector('[data-s-link-v100]');
  if (links && !link) { link = el('a', 'Продавцам'); link.href = HASH; link.dataset.sLinkV100 = ''; links.prepend(link); }
  if (link && !link.dataset.boundV164) { link.dataset.boundV164 = '1'; link.addEventListener('click', event => { event.preventDefault(); window.openSellersV100(); }); }

  /* Данные обновились — обновляем и страницу. */
  let queued = 0;
  const feed = document.getElementById('homeRequests');
  /* №249: гостю лента приходит без id автора и может прийти позже первого показа страницы. */
  const later = () => { if (isOpen() && !queued) queued = setTimeout(() => { queued = 0; render(); }, 400); };
  document.addEventListener('gimmi:refreshed', later);
  if (feed) new MutationObserver(later).observe(feed, { childList: true });

  if (location.hash === HASH || new URLSearchParams(location.search).has('prodavcam')) navigate('sellers');
  const entryUrl=new URL(location.href);
  if(entryUrl.searchParams.get('joinSeller')==='1'){
    entryUrl.searchParams.delete('joinSeller');history.replaceState(history.state,'',entryUrl);
    start();
  }
})();
