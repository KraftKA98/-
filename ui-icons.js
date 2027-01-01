// Decorative icons keep the accessible label and existing button text intact.
// ГИММИ 156 (AUD-035): одна система значков — линейные SVG 24×24 с обводкой currentColor (как в design-v56).
// uiIconPaths — общий словарь (design-v56 берёт значки отсюда), uiIcon(имя) — разметка значка для шаблонов,
// uiEmojiIcons — какой значок ставится вместо эмодзи в подписях интерфейса. Эмодзи в данных и сообщениях не трогаем.
const uiIconPaths = {
  crowd:
    'M8 6.5a2 2 0 1 0 0 .01M16 6.5a2 2 0 1 0 0 .01M4.5 12.5c.7-1.7 1.9-2.5 3.5-2.5s2.8.8 3.5 2.5M12.5 12.5c.7-1.7 1.9-2.5 3.5-2.5s2.8.8 3.5 2.5M3.5 14.5h17l-1.8 5.5H5.3z',
  route:
    'M5.5 18.5a2 2 0 1 0 0 .01M18.5 5.5a2 2 0 1 0 0 .01M7.5 18.5H16a3.25 3.25 0 0 0 0-6.5H8a3.25 3.25 0 0 1 0-6.5h8.5',
  send: 'M4 12 20 4l-6 16-3-7-7-1z',
  store: 'M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0ZM5 13v7h14v-7m-9 7v-4h4v4',
  home: 'M3 10 12 3l9 7M5 9v12h5v-7h4v7h5V9',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8',
  chat: 'M21 11a8 8 0 0 1-8 8H7l-5 3 2-6a8 8 0 1 1 17-5ZM7 10h10M7 14h6',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2',
  gift: 'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8H8a3 3 0 1 1 3-3l1 3ZM12 8h4a3 3 0 1 0-3-3l-1 3Z',
  people: 'M10 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM2 21v-4a5 5 0 0 1 10 0v4M18 10a3 3 0 1 0-3-3M15 13a5 5 0 0 1 7 4v4',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM15 15l6 6',
  check: 'm4 12 5 5L20 6',
  refresh: 'M20 7V3l-4 1M20 7a8 8 0 1 0 1 7',
  bell: 'M5 17h14l-2-4V8a5 5 0 0 0-10 0v5l-2 4ZM10 21h4',
  bag: 'M4 7h16v14H4zM8 7V5a4 4 0 0 1 8 0v2',
  archive: 'M3 3h18v5H3zM5 8v13h14V8M9 12h6',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 6v6l4 2',
  settings: 'M9 3h6l1 4 4 1v7l-4 1-1 5H9l-1-5-4-1V8l4-1 1-4ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  image: 'M3 3h18v18H3zM3 17l6-6 5 5 3-3 4 4M17 7h.01',
  flag: 'M5 22V3h14l-3 5 3 5H5',
  share: 'M12 15V3m-4 4 4-4 4 4M6 10H4v11h16V10h-2',
  close: 'm6 6 12 12M6 18 18 6',
  left: 'm15 5-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  chart: 'M4 21V11h4v10M10 21V3h4v18M16 21V7h4v14',
  edit: 'm4 16 12-12 4 4L8 20H4v-4ZM14 6l4 4',
  plus: 'M12 5v14M5 12h14',
  star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z',
  pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21ZM14.5 9.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
  shield: 'M12 3 4 6v6c0 4.5 3.4 8.2 8 9 4.6-.8 8-4.5 8-9V6l-8-3Z',
  lock: 'M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3',
  key: 'M12 15a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM11 12l9-9M17 6l3 3M15 8l2 2',
  phone: 'M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2Z',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v3',
  headset: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v6H4zM17 15h3v6h-3z',
  tag: 'M3 3h8l10 10-8 8L3 11V3ZM8 8h.01',
  box: 'M3 7l9-4 9 4v10l-9 4-9-4V7ZM3 7l9 4 9-4M12 11v10',
  doc: 'M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h6',
  list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
  receipt: 'M6 2h12v20l-3-2-3 2-3-2-3 2ZM9 7h6M9 11h6M9 15h4',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v6M12 7h.01',
  alert: 'M12 3 2 21h20L12 3ZM12 10v5M12 18h.01',
  hourglass: 'M6 2h12M6 22h12M7 2v3a5 5 0 0 0 10 0V2M7 22v-3a5 5 0 0 1 10 0v3',
  calendar: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
  spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6Z',
  target:
    'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  crown: 'M3 20h18M4 17 3 7l5 4 4-6 4 6 5-4-1 10H4Z',
  building: 'M4 21V3h11v18M15 9h5v12M8 7h3M8 11h3M8 15h3M3 21h18',
  handshake: 'M3 11 7 7l5 2 5-2 4 4M7 13l4 4 2-1M10 11l4 4 2-1M13 10l4 4 2-1 2-2',
  money: 'M3 6h18v12H3zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  down: 'M12 4v15M6 13l6 6 6-6',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  eyeOff: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M3 3l18 18',
  bellOff: 'M5 17h14l-2-4V8a5 5 0 0 0-10 0v5l-2 4ZM10 21h4M3 3l18 18',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  clip: 'm20 11-8 8a5 5 0 0 1-7-7l9-9a3 3 0 0 1 4 4l-9 9a1 1 0 0 1-2-2l8-8',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  bookmark: 'M6 3h12v18l-6-4-6 4Z',
  ban: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM6 6l12 12',
  logout: 'M10 4H4v16h6M14 8l4 4-4 4M18 12H9',
  support:
    'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3',
  megaphone: 'M3 10v4h4l8 5V5l-8 5H3ZM19 9a4 4 0 0 1 0 6',
  tool: 'M15 4a5 5 0 0 0 5 6l-9 9-3-3 9-9a5 5 0 0 1-2-3Z',
  truck: 'M2 6h12v10H2zM14 10h4l3 3v3h-7M8 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM19 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10c1 1 1 2 1 3h6c0-1 0-2 1-3a6 6 0 0 0-4-10Z',
  play: 'M7 4v16l13-8Z',
  pause: 'M8 4v16M16 4v16',
  stop: 'M5 5h14v14H5z',
  more: 'M5 12h.01M12 12h.01M19 12h.01'
};
function uiIcon(name, extra = '') {
  return `<span class="ui-icon${extra ? ' ' + extra : ''}" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="${uiIconPaths[name] || uiIconPaths.grid}"/></svg></span>`;
}
const uiEmojiIcons = {
  '🔔': 'bell',
  '🔕': 'bellOff',
  '💬': 'chat',
  '📦': 'box',
  '📊': 'chart',
  '📈': 'trend',
  '⭐': 'star',
  '📍': 'pin',
  '📌': 'pin',
  '🛡': 'shield',
  '🔒': 'lock',
  '🔐': 'lock',
  '🔑': 'key',
  '📷': 'camera',
  '📞': 'phone',
  '☎': 'phone',
  '📱': 'phone',
  '🎁': 'gift',
  '👥': 'people',
  '👤': 'user',
  '🏪': 'store',
  '🏢': 'building',
  '🔎': 'search',
  '🔍': 'search',
  '🕘': 'clock',
  '🕓': 'clock',
  '⏰': 'clock',
  '⏱': 'clock',
  '⏳': 'hourglass',
  '⚙': 'settings',
  '✏': 'edit',
  '📝': 'edit',
  '🔗': 'link',
  '♥': 'heart',
  '❤': 'heart',
  '✨': 'spark',
  '⚡': 'spark',
  '🚫': 'ban',
  '🗑': 'trash',
  '👁': 'eye',
  '👀': 'eye',
  '🙈': 'eyeOff',
  '📅': 'calendar',
  '🏷': 'tag',
  '🎯': 'target',
  '👑': 'crown',
  '🤝': 'handshake',
  '💼': 'bag',
  '🛍': 'bag',
  '🧾': 'receipt',
  '📜': 'doc',
  '📄': 'doc',
  '📰': 'doc',
  '📋': 'list',
  '🚩': 'flag',
  '⚑': 'flag',
  '🏁': 'flag',
  '💰': 'money',
  '🛟': 'support',
  '📣': 'megaphone',
  '🎙': 'mic',
  '🎤': 'mic',
  '🎧': 'headset',
  '✅': 'check',
  '❌': 'close',
  '⚠': 'alert',
  ℹ: 'info',
  '🔻': 'down',
  '🧩': 'grid',
  '📎': 'clip',
  '🌐': 'globe',
  '🚪': 'logout',
  '🔁': 'refresh',
  '➕': 'plus',
  '🗃': 'archive',
  '🗂': 'archive',
  '🧰': 'tool',
  '🛠': 'tool',
  '🔧': 'tool',
  '🚚': 'truck',
  '📨': 'mail',
  '🖼': 'image',
  '💡': 'bulb',
  '🔖': 'bookmark',
  '▶': 'play',
  '⏸': 'pause',
  '⏹': 'stop',
  '↻': 'refresh',
  '🔄': 'refresh',
  '♡': 'heart',
  '★': 'star',
  '☆': 'star',
  '⇄': 'share',
  '➤': 'send',
  '📤': 'send',
  '🛡️': 'shield',
  '📉': 'chart',
  '🔥': 'spark',
  '🎉': 'spark',
  '🙌': 'handshake',
  '👋': 'user',
  '📢': 'megaphone',
  '🗓': 'calendar',
  '🏠': 'home',
  '🔙': 'left'
};
const uiEmojiLeadV156 = /^(\s*)([\p{Extended_Pictographic}\u2139\u2611\u260E\u2691][\uFE0F\u200D]*)\s*/u;
/* Подпись интерфейса с эмодзи в начале → значок + текст без эмодзи. Неизвестный эмодзи просто убирается. */
function uiIconLabel(text) {
  const m = String(text).match(uiEmojiLeadV156);
  if (!m) return text;
  const name = uiEmojiIcons[m[2].replace(/[\uFE0F\u200D]/g, '')];
  return (name ? uiIcon(name) : '') + String(text).slice(m[0].length);
}
/* ГИММИ 158 (AUDIT-093): первые правила — по смыслу действия, а не по случайной части слова («Скачать» ≠ «чат»). Явный data-icon у кнопки важнее подбора. */
const actionIcons = [
  [/скачать|выгрузк/i, 'down'],
  [/^войти/i, 'key'],
  [/настройк/i, 'settings'],
  [/поддерж|обращени/i, 'support'],
  [/вложен|файл/i, 'clip'],
  [/создать желан|мои заявки/i, 'spark'],
  [/я помогаю/i, 'handshake'],
  [/мои желания/i, 'spark'],
  [/избран|сохранить продавца/i, 'heart'],
  [/архив покуп/i, 'bag'],
  [/архив продаж/i, 'box'],
  [/архив/i, 'archive'],
  [/подходящ|подборк/i, 'target'],
  [/статист|аналитик|индекс|отчёт|отчет/i, 'chart'],
  [/шаблон/i, 'edit'],
  [/network|партнёр|партнер/i, 'globe'],
  [/магазин|каталог|импорт/i, 'store'],
  [/карт|рядом|город/i, 'pin'],
  [/скидк|автоторг|тариф|pro|business/i, 'tag'],
  [/рекоменд/i, 'handshake'],
  [/сообществ|команд/i, 'people'],
  [/черновик/i, 'edit'],
  [/истори/i, 'clock'],
  [/телефон/i, 'phone'],
  [/чёрн|черн|заблок|разблок/i, 'ban'],
  [/социальн|лент|публикац|stories/i, 'doc'],
  [/контакт|пользовател|профил/i, 'user'],
  [/постоян|регуляр/i, 'refresh'],
  [/новые возможности|бизнес-кабинет/i, 'tool'],
  [/выйти|выход/i, 'logout'],
  [/исполнен|бесплат|добро|помощ/i, 'gift'],
  [/жалоб|модерац|провер/i, 'shield'],
  [/поиск|найти/i, 'search'],
  [/(?:^|[^а-яё])чат|написать|сообщени|обсудить|вопрос/i, 'chat'],
  [/сохран|подтверд|готов|выбрать|принять|соглас/i, 'check'],
  [/отмен|удал|отозвать|отказ/i, 'close'],
  [/обнов/i, 'refresh'],
  [/поделит|ссылк/i, 'link'],
  [/уведом/i, 'bell'],
  [/подпис/i, 'plus'],
  [/назад|вернут/i, 'left'],
  [/дальше|продолж/i, 'right']
];
// Гимми 94: изменение внутри открытого окна проверяется только в этом окне, а не по всей странице.
// Возвращает null (проверять нечего: тикнул таймер записи или полоса загрузки), #modal или document.
function mutationScopeV94(records, previous) {
  if (previous === document) return document;
  const modal = document.getElementById('modal');
  let scope = previous || null;
  for (const r of records) {
    const t = r.target.nodeType === 1 ? r.target : r.target.parentElement;
    if (!t) return document;
    if (r.type !== 'attributes') {
      if (t.closest('[data-upload-progress-v54]')) continue;
      if (
        t.matches('[data-voice-panel-v55] [role=status]') &&
        [...r.addedNodes, ...r.removedNodes].every(n => n.nodeType === 3)
      )
        continue;
    }
    if (modal && modal.contains(t)) {
      scope = modal;
      continue;
    }
    return document;
  }
  return scope;
}
/* ГИММИ 157.5 (CL2-PERF-06): имя значка по тексту кнопки вычисляется один раз — повторные проходы наблюдателя не перебирают все шаблоны. */
const actionIconNamesV157 = new Map();
function decorateActionIcons(root = document) {
  const buttons = [...(root.matches?.('button.btn,a.btn') ? [root] : []), ...root.querySelectorAll('button.btn,a.btn')];
  for (const b of buttons) {
    const text = [...b.childNodes]
      .filter(n => !(n.nodeType === 1 && n.classList.contains('action-icon')))
      .map(n => n.textContent)
      .join('')
      .trim();
    if (!/[А-Яа-яA-Za-z]/.test(text) || b.querySelector('input,select,img,svg,video') || b.classList.contains('nav'))
      continue;
    const existing = b.querySelector(':scope > .action-icon');
    if (!/^[А-Яа-яA-Za-z0-9]/.test(text)) {
      existing?.remove();
      continue;
    }
    const explicit = b.dataset.icon;
    if (explicit === 'none') {
      existing?.remove();
      continue;
    }
    let name = explicit && uiIconPaths[explicit] ? explicit : actionIconNamesV157.get(text);
    if (name === undefined) {
      name = actionIcons.find(([pattern]) => pattern.test(text))?.[1] || 'grid';
      if (actionIconNamesV157.size > 2000) actionIconNamesV157.clear();
      actionIconNamesV157.set(text, name);
    }
    if (existing) {
      if (existing.dataset.icon !== name) {
        existing.dataset.icon = name;
        existing.innerHTML = uiIcon(name);
      }
      continue;
    }
    const icon = document.createElement('span');
    icon.className = 'action-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.dataset.icon = name;
    icon.innerHTML = uiIcon(name);
    b.prepend(icon);
  }
}
/* ГИММИ 156: подписи разделов, которые рисует CONTROL (admin-tools-v138), получают линейный значок вместо эмодзи. */
const uiIconScopeV156 = '#ownerContent h2,#ownerContent .owner-grid .muted,#ownerContent>.notice';
function iconizeChromeV156(root = document) {
  if (!root.querySelectorAll) return;
  for (const el of [...(root.matches?.(uiIconScopeV156) ? [root] : []), ...root.querySelectorAll(uiIconScopeV156)]) {
    const first = [...el.childNodes].find(n => n.nodeType === 3 && n.data.trim());
    if (!first || first !== [...el.childNodes].find(n => n.textContent.trim())) continue;
    const m = first.data.match(uiEmojiLeadV156);
    if (!m) continue;
    const name = uiEmojiIcons[m[2].replace(/[\uFE0F\u200D]/g, '')];
    first.data = m[1] + first.data.slice(m[0].length);
    if (name && !el.querySelector(':scope>.ui-icon')) el.insertAdjacentHTML('afterbegin', uiIcon(name, el.textContent.trim() ? '' : 'only'));
  }
}
/* ГИММИ 157.7 · CL2-DES-05: эмодзи и символы в любом месте подписей интерфейса (кнопки, заголовки, вкладки, метки, меню)
   заменяются линейными значками. Пользовательское содержимое (сообщения, названия желаний, предложения) не трогаем. */
const uiIconAnyScopeV157 =
  'button,a.btn,a.mini-link,.tab,.chip,summary,h1,h2,h3,h4,legend,.fieldlabel,.modalhead,.nav,label,' +
  '[data-offer-rating],.trust-kpis strong,.saved-seller-card>p,.buyer-identity-text-v50 small'; // последние — звезда оценки (аудит 116, п. 693)
const uiIconSkipV157 =
  '.msg,.bubble,.dm-msg,.chat-msg,.message,.wish-card h3,.detailed-offer h3,[data-user-text],input,textarea,[contenteditable]';
const uiIconCharsV157 = new RegExp(
  '(?:' +
    Object.keys(uiEmojiIcons)
      .sort((a, b) => b.length - a.length)
      .map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|') +
    ')[\uFE0F\u200D]*\\s?',
  'gu'
);
function iconizeAnyV157(root = document) {
  if (!root.querySelectorAll) return;
  const els = [...(root.matches?.(uiIconAnyScopeV157) ? [root] : []), ...root.querySelectorAll(uiIconAnyScopeV157)];
  for (const el of els) {
    if (el.closest(uiIconSkipV157)) continue;
    // Новый аудит, п. 424: у кнопки уже есть свой значок (.action-icon) — второй не ставим, символ просто убираем:
    // у «↻ Обновить» стояли две одинаковые стрелки подряд.
    const has = !!el.querySelector(':scope>.action-icon:not([data-line-v56=grid])');
    for (const node of [...el.childNodes]) {
      if (node.nodeType !== 3 || !uiIconCharsV157.test(node.data)) {
        uiIconCharsV157.lastIndex = 0;
        continue;
      }
      uiIconCharsV157.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let last = 0;
      node.data.replace(uiIconCharsV157, (m, i) => {
        frag.append(node.data.slice(last, i));
        const key = m.replace(/[\uFE0F\u200D\s]/g, '');
        const name = uiEmojiIcons[key] || uiEmojiIcons[key.replace(/\uFE0F/g, '')];
        if (name && !has) {
          const s = document.createElement('span');
          // Отступ до слова задаёт сам значок (.ui-icon); без подписи рядом он не нужен — пометка only.
          s.innerHTML = uiIcon(name, el.textContent.replace(uiIconCharsV157, '').trim() ? '' : 'only');
          frag.append(s.firstChild);
        }
        last = i + m.length;
        return m;
      });
      frag.append(node.data.slice(last));
      node.replaceWith(frag);
    }
  }
}
/* ГИММИ 164.3.46 (п. 064): значки — только на изменившихся узлах, а не по всему документу; PERF-001: и в окне тоже. */
const uiIconRootsV164 = (() => {
  const sel = uiIconAnyScopeV157 + ',' + uiIconScopeV156;
  return {
    collect(records, prev) {
      if (prev === document) return document;
      const roots = prev || new Set();
      for (const r of records) {
        const t = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        if (!t) return document;
        if (t.closest('[data-upload-progress-v54]')) continue;
        if (
          t.matches('[data-voice-panel-v55] [role=status]') &&
          [...r.addedNodes, ...r.removedNodes].every(n => n.nodeType === 3)
        )
          continue;
        const near = t.closest(sel) || t;
        if (r.type === 'characterData') {
          roots.add(near);
          continue;
        }
        let text = false;
        for (const n of r.addedNodes) {
          if (n.nodeType === 1) roots.add(n.closest(sel) || n);
          else if (n.nodeType === 3) text = true;
        }
        if (text || (r.removedNodes.length && t.closest('button.btn,a.btn'))) roots.add(near);
        if (roots.size > 300) return document;
      }
      return roots.size ? roots : null;
    },
    /* Места, где что-то менялось: сам узел, а если он внутри blocks (их разбирают только целиком) — то, в чём блок лежит. */
    places(records, blocks, prev) {
      const roots = prev || new Set();
      for (const r of records) {
        let t = r.target;
        if (t.closest('[data-upload-progress-v54],[data-voice-panel-v55] [role=status]')) continue;
        for (let p; (p = t.closest(blocks)) && p.parentElement; ) t = p.parentElement;
        roots.add(t);
      }
      return roots;
    },
    each(roots, fn) {
      if (roots === document) return fn(document);
      for (const n of roots) {
        if (!n.isConnected) continue;
        let p = n.parentElement;
        while (p && !roots.has(p)) p = p.parentElement;
        if (!p) fn(n);
      }
    }
  };
})();
function startActionIcons() {
  decorateActionIcons();
  iconizeChromeV156();
  iconizeAnyV157();
  let queued = false,
    scope = null;
  gimmiCore.dom.on(
    records => {
      if (records.every(r => r.target.nodeType === 1 && r.target.classList?.contains('action-icon'))) return;
      scope = uiIconRootsV164.collect(records, scope);
      if (!scope || queued) return;
      queued = true;
      queueMicrotask(() => {
        const roots = scope || document;
        queued = false;
        scope = null;
        uiIconRootsV164.each(roots, root => {
          decorateActionIcons(root);
          iconizeChromeV156(root);
          iconizeAnyV157(root);
        });
      });
    },
    { text: true }
  );
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startActionIcons, { once: true });
else startActionIcons();
