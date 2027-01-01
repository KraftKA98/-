/* Гимми 77 — шлифовка интерфейса: карточки без фото, понятная карточка желания, вкладки входа,
   линейные значки категорий, инициалы вместо значка профиля, метка «Будь первым», автообновление.
   Слой только дорабатывает уже отрисованную разметку: данные, права и обработчики остаются прежними. */
(() => {
  const W = window;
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
    'Цветы и подарки': '<path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-1.500-3.500-5-3.500-5-1.500S9.500 7 12 7zM12 7c1.500-3.500 5-3.500 5-1.500S14.500 7 12 7z"/>',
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
      const card = node.classList.contains('wish-avatar') ? node.closest('[data-category]') : null;
      node.innerHTML = card ? W.gimmiWishArtV159(card.dataset.category, card.querySelector('h3')?.textContent) : svg(name);
    }
    for (const option of root.querySelectorAll('option:not([data-icon-v77])')) {
      option.dataset.iconV77 = '1';
      const hit = optionPrefix.find(([text]) => option.textContent === text);
      if (hit) option.textContent = hit[1];
    }
  }

  /* ---------- Карточка без фото: картинка по смыслу желания ----------
     Сначала ищем знакомое слово в названии, затем берём рисунок категории. Оттенок фона зависит
     от самого желания, чтобы соседние карточки одной категории не сливались. */
  const ART = {
    phone: '<rect x="7" y="2.500" width="10" height="19" rx="2.500"/><path d="M10.500 5h3"/><circle cx="12" cy="18" r=".6"/>',
    laptop: '<rect x="4.500" y="5" width="15" height="10" rx="1.500"/><path d="M2 18.500h20l-1.500-3.500h-17z"/>',
    tablet: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M11 18h2"/>',
    headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.500"/><rect x="17" y="14" width="4" height="6" rx="1.500"/>',
    tv: '<rect x="3" y="5" width="18" height="12" rx="1.500"/><path d="M8 20h8M12 17v3"/>',
    camera: '<path d="M3 8h4l1.500-2.500h7L17 8h4v11H3z"/><circle cx="12" cy="13.500" r="3.500"/>',
    console: '<path d="M7 8h10a4.500 4.500 0 0 1 4.400 5.400l-.800 3.800a2 2 0 0 1-3.500.900L15 16H9l-2.100 2.100a2 2 0 0 1-3.500-.900l-.800-3.800A4.500 4.500 0 0 1 7 8z"/><path d="M7.500 11v3M6 12.500h3"/><circle cx="16.500" cy="12.500" r=".7"/>',
    watch: '<rect x="7" y="7" width="10" height="10" rx="3"/><path d="M9 7l.800-4h4.400l.800 4M9 17l.800 4h4.400l.800-4M12 10v2.500l1.500 1"/>',
    car: '<path d="M3 16v-3.500l2-5h14l2 5V16zM3 12.500h18"/><circle cx="7" cy="16.500" r="1.800"/><circle cx="17" cy="16.500" r="1.800"/>',
    tire: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>',
    bike: '<circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="M6 16l4-8h5l3 8M10 8l4 8M9 6h3M15 8l-1-3h2.500"/>',
    table: '<path d="M3 8h18M5 8v11M19 8v11M5 12h14"/>',
    bed: '<path d="M3 18v-8M3 13h18v5M21 18v-5a3 3 0 0 0-3-3h-7v3"/><circle cx="7" cy="10.500" r="1.500"/>',
    wardrobe: '<rect x="5" y="3" width="14" height="16" rx="1"/><path d="M12 3v16M10 11v1.500M14 11v1.500M7 19v2M17 19v2"/>',
    fridge: '<rect x="6" y="2.500" width="12" height="19" rx="1.500"/><path d="M6 10h12M9 5.500v2M9 12.500v3"/>',
    vacuum: '<circle cx="12" cy="14" r="7"/><circle cx="12" cy="14" r="2.500"/><path d="M9 5h6"/>',
    coffee: '<path d="M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h2a2 2 0 0 1 0 4h-2M8 3v2M12 3v2"/>',
    shoes: '<path d="M3 17v-6l4 1 2-4 3 5 6 1.500a3 3 0 0 1 3 2.500zM3 19h18"/>',
    bag: '<path d="M5 8h14l1 12H4zM9 8V6a3 3 0 0 1 6 0v2"/>',
    stroller: '<path d="M4 5h2l2 9h9a5 5 0 0 0-5-9v9"/><circle cx="9" cy="18.500" r="1.500"/><circle cx="16" cy="18.500" r="1.500"/>',
    book: '<path d="M12 6c-2-1.500-5-2-8-1.500v13c3-.500 6 0 8 1.500 2-1.500 5-2 8-1.500v-13c-3-.500-6 0-8 1.500zM12 6v13"/>',
    drill: '<path d="M4 9h9v4H4zM13 10h5l2 1.500-2 1.500h-5M7 13v6h3v-6"/>',
    cake: '<path d="M4 14h16v5H4zM6 14v-4h12v4M12 10V6"/><circle cx="12" cy="4.500" r="1"/>',
    /* Новый аудит, п. 410: кубик, принтер, колонка, растение, шторы — в том же стиле (линия, сетка 24). */
    dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="8.500" cy="8.500" r=".7"/><circle cx="15.500" cy="8.500" r=".7"/><circle cx="12" cy="12" r=".7"/><circle cx="8.500" cy="15.500" r=".7"/><circle cx="15.500" cy="15.500" r=".7"/>',
    printer: '<path d="M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7zM16.500 11h.5"/>',
    speaker: '<rect x="6" y="2.500" width="12" height="19" rx="2"/><circle cx="12" cy="14.500" r="3.500"/><circle cx="12" cy="7" r="1.200"/>',
    plant: '<path d="M7.500 15h9l-1.200 6H8.700zM12 15V9M12 11c0-3.500 2-5.500 5.500-5.500 0 3.500-2 5.500-5.500 5.500zM12 12.500c0-2.500-1.800-4.500-5-4.500 0 2.500 1.800 4.500 5 4.500z"/>',
    plug: '<path d="M9 3v5M15 3v5M6.500 8h11v3a5.500 5.500 0 0 1-11 0zM12 16.500V21"/>',
    curtains: '<path d="M3 4h18M5 4v16h3.500c0-3-1-5-3.500-7 4-1 6-4 6-9M19 4v16h-3.500c0-3 1-5 3.500-7-4-1-6-4-6-9"/>'
  };
  /* Новый аудит, п. 410: точное соответствие «подкатегория → рисунок». В строке группы — рисунки её подкатегорий
     по порядку из categories.js; пусто — значок самой группы. Куски слов больше не ищем: раньше «освеЩЕНие» попадало
     на щенка, «маШИНы» — на шины, «наСТОЛьные» — на стол. Таблица с названиями и проверка всех подкатегорий —
     wish_art_v164_test.mjs: сдвинется порядок в categories.js — тест назовёт подкатегорию с чужим рисунком. */
  const SUB = {
    'Электроника': 'phone,tablet,speaker,camera,console,tv,headphones,watch,,camera',
    'Авто': 'car,,,,,car,,bike',
    'Запчасти и аксессуары': ',tire',
    'Одежда': ',,shoes,bag,watch',
    'Детские товары': 'Одежда,,stroller,,,,,,,bike,,book',
    'Мебель': ',bed,wardrobe,table,wardrobe,,wardrobe,,wardrobe,table',
    'Бытовая техника': 'fridge,,,vacuum,,,,,,coffee',
    'Для дома и дачи': 'coffee,,,,bed,curtains',
    'Инструменты': 'drill,,,,drill',
    'Сад': 'plant',
    'Компьютеры': 'laptop,,,tv,,printer',
    'Спорт': 'bike,,,,,,bike',
    'Хобби и отдых': 'book,,,,dice',
    'Бизнес и оборудование': ',,,,,printer',
    'Продукты питания': ',,cake,,,,,,cake,coffee',
    'Цветы и подарки': ',plant'
  };
  /* Слова названия — только в «Другом» и у желания без категории, и только целым словом (с начала слова;
     у коротких основ перечислены окончания: «дом», но не «домкрат»; «стол», но не «столица»). */
  const WORDS = [
    [/^(айфон|iphone|смартфон|телефон)/, 'phone'],
    [/^(ноутбук|macbook|макбук)/, 'laptop'],
    [/^(планшет|ipad|айпад)/, 'tablet'],
    [/^(наушник|airpods|гарнитур[ау]$)/, 'headphones'],
    [/^(телевизор|монитор|проектор)/, 'tv'],
    [/^(фотоаппарат|фотокамер|видеокамер|объектив)/, 'camera'],
    [/^(приставк|playstation|xbox|геймпад)/, 'console'],
    [/^(час(ы|ов|ики)$)/, 'watch'],
    [/^(колонк|саундбар)/, 'speaker'],
    [/^(принтер|сканер|мфу$)/, 'printer'],
    [/^(шин[аыу]?$|резин[аыу]$|диск(и|а|ов)?$|кол[её]с)/, 'tire'],
    [/^(велосипед|самокат)/, 'bike'],
    /* «стиральная машина» — техника, а не автомобиль: проверяется раньше «машины» */
    [/^(стиральн|посудомо|сушильн|мультивар|микроволнов|утюг|кондиционер|увлажнител|обогревател)/, 'Бытовая техника'],
    [/^(кофемашин|кофеварк|чайник)/, 'coffee'],
    [/^(автомобил|машин[аыуе]?$|кроссовер|седан)/, 'car'],
    /* «автокресло» — детское, а не мебель: проверяется раньше «кресла» */
    [/^(коляск|автокресл)/, 'stroller'],
    [/^(диван|кресл)/, 'Мебель'],
    [/^(кроват|матрас)/, 'bed'],
    [/^(шкаф|комод|гарнитур|стеллаж)/, 'wardrobe'],
    [/^(стол(ы|а|у|ик|ики|ов)?$|стул|стуль)/, 'table'],
    [/^(холодильник|морозильн)/, 'fridge'],
    [/^пылесос/, 'vacuum'],
    [/^(кроссовк|ботинк|обув|туфл|сапог)/, 'shoes'],
    [/^(сумк|рюкзак|чемодан)/, 'bag'],
    [/^(пальто|куртк|пуховик|костюм|плать|джинс)/, 'Одежда'],
    [/^(игрушк|lego|лего$|конструктор)/, 'Детские товары'],
    [/^(настолк|кубик)/, 'dice'],
    [/^(гитар|пианино|синтезатор)/, 'Хобби и отдых'],
    [/^(книг|учебник)/, 'book'],
    [/^(дрел|шурупов[её]рт|перфоратор)/, 'drill'],
    [/^(торт|выпечк|пирог)/, 'cake'],
    [/^(ламп|люстр|светильник|торшер|освещени)/, 'Для дома и дачи'],
    [/^(штор|карниз|жалюзи)/, 'curtains'],
    [/^(растени|фикус|монстер|кактус|рассад)/, 'plant'],
    [/^(квартир|комнат[аыу]$|дом(а|у|ик)?$|дач[аиу]$|гараж)/, 'Недвижимость'],
    [/^(собак|кошк|кот[её]н|щен|корм(а|у)?$)/, 'Животные'],
    [/^(тур(ы|а)?$|пут[её]вк|отел|экскурси)/, 'Путешествия'],
    [/^(букет|цвет(ы|ов|ок)$|роз(а|ы|у)?$|подар|сувенир)/, 'Цветы и подарки'],
    [/^(ремонт|уборк|переезд|установк)/, 'Услуги']
  ];
  /* ГИММИ 159.4 (AUDIT-092): одна карта «категория → значок» для всех карточек желания (главная, каталог, «Мои дела»,
     кабинет продавца). Название желания учитывается только без категории или в «Другом» — тогда у одной категории
     везде один и тот же значок. */
  const byWords = title => {
    const words = String(title || '').toLowerCase().match(/[a-zа-яё0-9]+/g) || [];
    return WORDS.find(([pattern]) => words.some(word => pattern.test(word)))?.[1];
  };
  const artKey = (title, category) => {
    const group = groupOf(category);
    /* Аудит 164.3.117, п. 771: «Электроника» без подраздела — это и холодильник, и кофемашина: рисунок по словам названия,
       не узнали — общий знак техники (вилка с проводом), а не телефон. */
    if (category === 'Электроника') return byWords(title) || 'plug';
    if (group && group[1] !== 'Другое') return (SUB[group[1]] || '').split(',')[group[2].indexOf(category)] || group[1];
    return byWords(title) || 'Другое';
  };
  const art = (title, category, cls = '') => {
    const key = artKey(title, category);
    return `<svg class="cat-icon-v77${cls}" data-art="${key}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ART[key] || ICONS[key] || ICONS['Другое']}</svg>`;
  };
  W.gimmiWishArtV159 = (category, title) => art(title, category);
  gimmiCard.from('art', (category, title) => art(title, category, ' art-v81'));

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
  /* Гимми 103: слова после чисел на главной согласуются с числом — «1 активное желание», «24 категории». */
  function paintMe() {
    const signed = typeof user !== 'undefined' && user ? user : null, mine = typeof profile !== 'undefined' && profile ? profile : null;
    const name = signed ? (mine?.display_name || mine?.name || signed.email || '') : '';
    for (const mark of document.querySelectorAll('#profileContent div.avatar')) {
      /* ГИММИ 156: пустой аватар рисуется линейным значком (ui-icons.js), раньше — эмодзи 👤 */
      if (mark.textContent.trim() === '👤' || mark.querySelector(':scope > .ui-icon')) { mark.textContent = initial(name); mark.classList.add('ava-v77'); }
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
      avatarURL(path).then(url => { img.src = url; }, e => gimmiCore.report('avatar', 'polish-v77', e));
    }
  }

  /* ---------- Карточка желания: срок словами, без технических строк ---------- */
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const plural = gimmiCore.plural; // аудит, п. 099: общий помощник ядра
  function paintDetails() {
    const modalNode = document.getElementById('modal');
    if (!modalNode || !modalNode.querySelector('.request-price-v49')) return;
    const line = modalNode.querySelector('.request-lifetime-panel > b:not([data-life-v77])');
    if (line) {
      line.dataset.lifeV77 = '1';
      const m = line.textContent.match(/^Желание актуально до (\d{2})\.(\d{2})\.(\d{4}), (\d{2}):(\d{2})(?::\d{2})?$/);
      if (m) {
        const until = new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]), left = (Date.parse(line.dataset.endV149)||+until) - requestLifetimeNow(), day = +m[1] + ' ' + MONTHS[+m[2] - 1];
        if (Number.isFinite(left) && left > 0) {
          const days = left<864e5?0:remainingV149(line.dataset.endV149);
          line.title = line.textContent;
          line.textContent = days >= 1 ? `Желание актуально ещё ${plural(days, 'день', 'дня', 'дней')} — до ${day}` : `Желание: осталось меньше суток · до ${day}, ${m[4]}:${m[5]}`;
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

  /* ---------- Один проход по изменившейся разметке ---------- */
  const BLOCKS = '.buyer-avatar-v50,.buyer-identity-v50,.user-avatar-v48,.wish-avatar,.cat,option,#inbox b,.dm-profile-link,.request-lifetime-panel,.spec-list-v51,.extra-specs-v5101';
  let roots = null;
  function run(places) {
    try { uiIconRootsV164.each(places, root => { paintIcons(root); paintAvatars(root); }); paintMe(); paintDetails(); } catch (error) { console.warn('polish-v77', error); }
  }
  const schedule = records => {
    /* PERF-001: разбираем только места, где что-то менялось. */
    const queued = roots;
    roots = uiIconRootsV164.places(records, BLOCKS, queued);
    if (!queued) requestAnimationFrame(() => { const places = roots; roots = null; run(places); });
  };
  gimmiCore.dom.on(schedule); // аудит, п. 090
  requestAnimationFrame(() => run(document));

  /* ---------- Кнопка «Обновить» больше не нужна: данные обновляются при возвращении на сайт ---------- */
  let refreshedAt = Date.now();
  const quiet = () => !document.querySelector('.overlay.show') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  function autoRefresh() {
    if (document.visibilityState !== 'visible' || !navigator.onLine || Date.now() - refreshedAt < (window.pollIntervalV151 ? pollIntervalV151(90000, 300000) : 90000) || !quiet() || typeof refreshAll !== 'function') return;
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
    const place = () => { const style = document.documentElement.style; style.setProperty('--header-h-v77', header.offsetHeight + 'px'); style.setProperty('--search-h-v77', tools.offsetHeight + 'px'); };
    if ('ResizeObserver' in window) { const observer = new ResizeObserver(place); observer.observe(header); observer.observe(tools); }
    place(); addEventListener('resize', place);
    new IntersectionObserver(([entry]) => tools.classList.toggle('stuck-v77', !entry.isIntersecting && entry.boundingClientRect.top < header.offsetHeight + 4), { rootMargin: '-64px 0px 0px 0px' }).observe(sentinel);
  }
})();
