/* Гими 77 — шлифовка интерфейса: карточки без фото, понятная карточка желания, вкладки входа,
   линейные значки категорий, инициалы вместо значка профиля, метка «Будь первым», автообновление.
   Слой только дорабатывает уже отрисованную разметку: данные, права и обработчики остаются прежними. */
(() => {
  if (typeof categoryTree === 'undefined' || !document.body) return;

  /* ---------- Линейные значки категорий в стиле остальных значков сайта ---------- */
  const ICONS = {
    'Электроника': '<path d="M8 3h8v18H8zM11 18h2"/>',
    'Авто': '<path d="M3 13l2-6h14l2 6v5H3zM3 13h18M7 18v2M17 18v2"/>',
    'Запчасти и аксессуары': '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>',
    'Недвижимость': '<path d="M4 11l8-7 8 7v9H4zM10 20v-6h4v6"/>',
    'Работа': '<path d="M3 8h18v12H3zM9 8V5h6v3M3 13h18"/>',
    'Услуги': '<path d="M15 4a5 5 0 0 0-4.600 7L4 17.400V20h2.600l6.400-6.400A5 5 0 0 0 20 9l-3 3-3-1-1-3z"/>',
    'Одежда': '<path d="M8 4l4 3 4-3 5 4-3 3v9H6v-9L3 8z"/>',
    'Детские товары': '<path d="M4 13h7v7H4zM13 13h7v7h-7zM8.500 4h7v7h-7z"/>',
    'Красота': '<path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM18 16v4M16 18h4"/>',
    'Мебель': '<path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3 12a2 2 0 0 1 4 0v3h10v-3a2 2 0 0 1 4 0v6H3zM6 18v2M18 18v2"/>',
    'Бытовая техника': '<path d="M5 3h14v18H5zM8 6h.01M11 6h.01"/><circle cx="12" cy="13" r="4"/>',
    'Для дома и дачи': '<path d="M8 3h8l3 8H5zM12 11v9M8 20h8"/>',
    'Стройматериалы': '<path d="M3 5h18v14H3zM3 12h18M9 5v7M15 12v7"/>',
    'Инструменты': '<path d="M6 4h9l3 3h-3v3H6zM10 10v10h3V10"/>',
    'Сад': '<path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15M5 19l8-8"/>',
    'Компьютеры': '<path d="M5 5h14v11H5zM2 19h20"/>',
    'Спорт': '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.600 5.600c3 3 3 9.800 0 12.800M18.400 5.600c-3 3-3 9.800 0 12.800"/>',
    'Хобби и отдых': '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    'Животные': '<path d="M12 13c-3 0-5 2.500-5 4.500S9 20 12 20s5-.500 5-2.500S15 13 12 13z"/><ellipse cx="7" cy="10" rx="1.500" ry="2"/><ellipse cx="17" cy="10" rx="1.500" ry="2"/><ellipse cx="10" cy="6" rx="1.500" ry="2"/><ellipse cx="14" cy="6" rx="1.500" ry="2"/>',
    'Бизнес и оборудование': '<path d="M3 20V10l6 4v-4l6 4V5h6v15zM7 20v-3M12 20v-3M17 20v-3"/>',
    'Путешествия': '<path d="M5 8h14v12H5zM9 8V4h6v4M9 12v4M15 12v4"/>',
    'Продукты питания': '<path d="M4 10h16l-2 10H6zM8 10l4-6 4 6"/>',
    'Другое': '<path d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8"/>'
  };
  const groupOf = value => { try { return categoryGroup(String(value || '').trim()); } catch { return null; } };
  const svg = name => `<svg class="cat-icon-v77" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name] || ICONS['Другое']}</svg>`;
  const tint = name => Math.max(0, categoryTree.findIndex(group => group[1] === name)) % 6;
  const emojiToName = new Map(categoryTree.map(([icon, name]) => [icon, name]));
  const optionPrefix = categoryTree.map(([icon, name]) => [icon + ' ' + name, name]);

  function paintIcons(root) {
    for (const node of root.querySelectorAll('.wish-avatar:not([data-icon-v77]),.cat>span[aria-hidden]:not([data-icon-v77])')) {
      const name = emojiToName.get(node.textContent.trim());
      if (!name) continue;
      node.dataset.iconV77 = '1';
      node.innerHTML = svg(name);
    }
    for (const option of root.querySelectorAll('option:not([data-icon-v77])')) {
      option.dataset.iconV77 = '1';
      const hit = optionPrefix.find(([text]) => option.textContent === text);
      if (hit) option.textContent = hit[1];
    }
  }

  /* ---------- Карточка без фото: цвет и значок категории вместо серой заглушки ---------- */
  function paintCovers(root) {
    for (const cover of root.querySelectorAll('.wish-card .empty-cover-v56:not([data-cover-v77])')) {
      const card = cover.closest('.wish-card'), label = card.querySelector('.wish-meta span:last-child');
      const group = groupOf(label?.textContent), name = group ? group[1] : 'Другое';
      cover.dataset.coverV77 = String(tint(name));
      cover.innerHTML = svg(name);
    }
  }

  /* ---------- Метка «Будь первым» на чужих желаниях без предложений ---------- */
  function paintFirst(root) {
    for (const card of root.querySelectorAll(':is(#catalogRequests,#homeRequests) > .wish-card')) {
      const zero = !!card.querySelector(':scope > .ring-v76.zero'), mine = /^Мо[ёе]/.test(card.querySelector('.wish-author')?.textContent || '');
      const open = !!card.querySelector('.wish-top .chip.green');
      let badge = card.querySelector(':scope > .first-v77');
      if (zero && !mine && open) { if (!badge) { badge = document.createElement('span'); badge.className = 'first-v77'; badge.textContent = 'Будь первым'; card.append(badge); } }
      else badge?.remove();
    }
  }

  /* ---------- Инициалы вместо значка 👤 ---------- */
  const initial = text => (String(text || '').trim().match(/[A-Za-zА-Яа-яЁё0-9]/) || ['•'])[0].toUpperCase();
  function paintAvatars(root) {
    for (const avatar of root.querySelectorAll('.buyer-avatar-v50')) {
      if (avatar.querySelector('img')) { avatar.classList.remove('ava-v77'); continue; } /* фото покупателя важнее буквы */
      const letter = initial(avatar.parentElement?.querySelector('.buyer-identity-text-v50 strong')?.textContent);
      if (avatar.textContent !== letter) { avatar.textContent = letter; avatar.classList.add('ava-v77'); }
    }
    for (const holder of root.querySelectorAll('.user-avatar-v48')) {
      const mark = holder.querySelector(':scope > span[aria-hidden]');
      if (!mark || holder.querySelector('img')) continue;
      const letter = initial(holder.parentElement?.querySelector('.user-name-v48 h3')?.textContent);
      if (mark.textContent !== letter) { mark.textContent = letter; mark.classList.add('ava-v77'); }
    }
    for (const node of root.querySelectorAll('#inbox b,#modal .dm-profile-link')) {
      const first = node.firstChild;
      if (!first || first.nodeType !== 3 || !first.nodeValue.startsWith('👤 ')) continue;
      const name = first.nodeValue.slice(3), avatar = document.createElement('span');
      avatar.className = 'ava-v77 ava-inline-v77'; avatar.setAttribute('aria-hidden', 'true'); avatar.textContent = initial(name);
      first.nodeValue = name; node.prepend(avatar);
    }
  }

  /* ---------- Свой профиль: буква или фото в кнопке шапки и в личном кабинете ---------- */
  const meButton = document.getElementById('headerProfileV43'), meIcon = meButton ? meButton.innerHTML : '';
  function paintMe() {
    const signed = typeof user !== 'undefined' && user ? user : null, mine = typeof profile !== 'undefined' && profile ? profile : null;
    const name = signed ? (mine?.display_name || mine?.name || signed.email || '') : '';
    for (const mark of document.querySelectorAll('#profileContent div.avatar')) {
      if (mark.textContent.trim() === '👤') { mark.textContent = initial(name); mark.classList.add('ava-v77'); }
    }
    if (!meButton) return;
    const path = signed && mine?.avatar_path && typeof avatarURL === 'function' ? mine.avatar_path : '';
    const key = signed ? (path ? 'photo:' + path : 'letter:' + initial(name)) : 'guest';
    if (meButton.dataset.meV77 === key) return;
    meButton.dataset.meV77 = key;
    if (!signed) { meButton.innerHTML = meIcon; meButton.setAttribute('aria-label', 'Профиль'); return; }
    meButton.setAttribute('aria-label', 'Мой профиль');
    const mark = document.createElement('span');
    mark.className = 'ava-v77 me-v77'; mark.setAttribute('aria-hidden', 'true'); mark.textContent = initial(name);
    meButton.replaceChildren(mark);
    if (path) {
      const img = document.createElement('img');
      img.alt = ''; img.className = 'me-photo-v77';
      img.onload = () => { if (meButton.dataset.meV77 === key) mark.replaceChildren(img); };
      img.src = avatarURL(path);
    }
  }

  /* ---------- Карточка желания: срок словами, без технических строк ---------- */
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const plural = (n, one, few, many) => { const t = Math.abs(n) % 100, u = t % 10; return n + ' ' + (t >= 11 && t <= 14 ? many : u === 1 ? one : u >= 2 && u <= 4 ? few : many); };
  function paintDetails(root) {
    const modalNode = document.getElementById('modal');
    if (!modalNode || !modalNode.querySelector('.request-price-v49')) return;
    const line = modalNode.querySelector('.request-lifetime-panel > b:not([data-life-v77])');
    if (line) {
      line.dataset.lifeV77 = '1';
      const m = line.textContent.match(/^Актуально до (\d{2})\.(\d{2})\.(\d{4}), (\d{2}):(\d{2})(?::\d{2})?$/);
      if (m) {
        const until = new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]), left = until - Date.now(), day = +m[1] + ' ' + MONTHS[+m[2] - 1];
        if (Number.isFinite(left) && left > 0) {
          const days = Math.floor(left / 864e5);
          line.title = line.textContent;
          line.textContent = days >= 1 ? `Актуально ещё ${plural(days, 'день', 'дня', 'дней')} — до ${day}` : `Актуально до конца дня, ${day}`;
        }
      }
    }
    for (const row of modalNode.querySelectorAll('.spec-list-v51 > div')) {
      if (row.querySelector('dt')?.textContent.trim() !== 'Дата выбора срока') continue;
      const list = row.parentElement, box = list.closest('.extra-specs-v5101');
      row.remove();
      if (box && !list.children.length) box.remove();
    }
    for (const caption of modalNode.querySelectorAll('.extra-specs-title-v5101')) if (caption.textContent === 'Другие характеристики') caption.textContent = 'Детали';
  }

  /* ---------- Вход и регистрация — две вкладки вместо одной длинной формы ---------- */
  function paintAuth() {
    const form = document.querySelector('#modal form.auth-form-v65:not([data-auth-v77])');
    if (!form) return;
    const login = form.querySelector('button[type=submit][value=login]'), signup = form.querySelector('button[type=submit][value=signup]');
    const block = form.querySelector('.auth-new-v65'), password = form.querySelector('input[name=password]');
    if (!login || !signup || !block) return;
    const tabs = document.createElement('div');
    tabs.className = 'auth-tabs-v77'; tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Вход или регистрация');
    tabs.innerHTML = '<button type="button" role="tab" data-auth-tab-v77="login">Вход</button><button type="button" role="tab" data-auth-tab-v77="signup">Регистрация</button>';
    form.prepend(tabs);
    const hint = block.querySelector(':scope > p');
    if (hint) hint.textContent = 'Придумай пароль — мы пришлём письмо для подтверждения почты.';
    const marker = document.createComment('auth-v77');
    block.after(marker);
    const set = kind => {
      form.dataset.authV77 = kind;
      for (const tab of tabs.children) tab.setAttribute('aria-selected', String(tab.dataset.authTabV77 === kind));
      /* Enter отправляет первую кнопку формы, поэтому на вкладке регистрации блок с согласиями встаёт перед кнопкой входа. */
      if (kind === 'signup') login.before(block); else marker.before(block);
      signup.classList.toggle('primary-v56', kind === 'signup'); signup.classList.toggle('ghost', kind !== 'signup');
      if (password) password.autocomplete = kind === 'signup' ? 'new-password' : 'current-password';
      const heading = document.querySelector('#modal .modalhead h2');
      if (heading && /Гими$/.test(heading.textContent)) heading.textContent = kind === 'signup' ? 'Регистрация в Гими' : 'Вход в Гими';
    };
    tabs.addEventListener('click', event => { const tab = event.target.closest('[data-auth-tab-v77]'); if (tab) set(tab.dataset.authTabV77); });
    set('login');
  }

  /* ---------- Один проход по изменившейся разметке ---------- */
  let queued = false;
  function run() {
    queued = false;
    const root = document;
    try { paintCovers(root); paintIcons(root); paintFirst(root); paintAvatars(root); paintMe(); paintDetails(root); paintAuth(); } catch (error) { console.warn('polish-v77', error); }
  }
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();

  /* ---------- Кнопка «Обновить» больше не нужна: данные обновляются при возвращении на сайт ---------- */
  let refreshedAt = Date.now();
  const quiet = () => !document.querySelector('.overlay.show') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  function autoRefresh() {
    if (document.visibilityState !== 'visible' || !navigator.onLine || Date.now() - refreshedAt < 90000 || !quiet() || typeof refreshAll !== 'function') return;
    refreshedAt = Date.now();
    try { Promise.resolve(refreshAll()).catch(() => {}); } catch { /* повтор — при следующем возвращении */ }
  }
  document.addEventListener('visibilitychange', autoRefresh);
  addEventListener('online', autoRefresh);

  /* ---------- Каталог на телефоне: строка поиска остаётся под рукой при прокрутке ---------- */
  const tools = document.querySelector('#catalog .catalog-tools-v37'), header = document.querySelector('.app > header');
  if (tools && header && 'IntersectionObserver' in window) {
    const sentinel = document.createElement('div');
    sentinel.className = 'stick-sentinel-v77'; tools.before(sentinel);
    const place = () => document.documentElement.style.setProperty('--header-h-v77', header.offsetHeight + 'px');
    place(); addEventListener('resize', place);
    new IntersectionObserver(([entry]) => tools.classList.toggle('stuck-v77', !entry.isIntersecting && entry.boundingClientRect.top < header.offsetHeight + 4), { rootMargin: '-64px 0px 0px 0px' }).observe(sentinel);
  }
})();
