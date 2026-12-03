/* Гими 72 — умный разбор желания, порядок на экране желания, «Хочу то же», экономия, страница для продавцов, значки без эмодзи. */
(() => {
  const esc72 = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const money72 = value => new Intl.NumberFormat('ru-RU').format(Math.round(value)) + ' ₽';

  /* ---------- 1. Разбор желания из одной фразы: бюджет, город, категория ---------- */
  const CATEGORY_WORDS = [
    [/айфон|iphone|смартфон|телефон|ноутбук|планшет|наушник|телевизор|приставк|playstation|фотоаппарат/i, 'Электроника'],
    [/диван|шкаф|кроват|кресл|комод|стол(?!ов)|стул|матрас/i, 'Мебель'],
    [/холодильник|стиральн|пылесос|чайник|микроволнов|кофемашин|посудомо/i, 'Бытовая техника'],
    [/велосипед|самокат|лыж|сноуборд|гантел|тренаж[её]р|палатк/i, 'Спорт'],
    [/ремонт|мастер|уборк|репетитор|переезд|грузчик|няня|сантехник|электрик/i, 'Услуги'],
    [/автомобил|машин[ауы]\b|\bавто\b|toyota|kia|hyundai|lada|bmw/i, 'Авто'],
    [/шин[ыа]?\b|диск[иа]?\b|запчаст|аккумулятор|бампер/i, 'Запчасти и аксессуары'],
    [/коляск|детск|игрушк|автокресл|подгузник/i, 'Детские товары'],
    [/куртк|пальто|кроссовк|плать|джинс|обув|сумк/i, 'Одежда'],
    [/квартир|комнат[ау]|дом в|участок|аренд/i, 'Недвижимость'],
    [/дрел|перфоратор|шуруповерт|шуруповёрт|болгарк|инструмент/i, 'Инструменты'],
    [/корм|аквариум|щен|кот[её]н|переноск/i, 'Животные']
  ];
  let cityIndex = null;
  function findCity(candidate) {
    if (typeof russianCities === 'undefined') return '';
    if (!cityIndex) cityIndex = russianCities.map(row => [String(row[0]).toLowerCase().replace(/ё/g, 'е'), row[0]]);
    const words = candidate.toLowerCase().replace(/ё/g, 'е').trim();
    if (words.length < 3) return '';
    const exact = cityIndex.find(([low]) => low === words);
    if (exact) return exact[1];
    /* Падежи: «в Казани», «из Самары», «в Екатеринбурге» — сравниваем по основе без окончания. */
    const stem = text => text.replace(/(ом|ем|ой|ей|ою|ах|ях|а|я|е|и|ы|у|ю|ь|й)$/, '');
    const target = stem(words);
    if (target.length < 3) return '';
    const hit = cityIndex.find(([low]) => stem(low) === target && Math.abs(low.length - words.length) <= 2);
    return hit ? hit[1] : '';
  }
  function parseWish(text) {
    const source = String(text || ''), out = { title: source.trim() };
    const money = source.match(/(?:\b(?:до|за|бюджет|не дороже)\s*)?(\d[\d\s.,]*)\s*(млн|тыс\.?|т\.?\s?р\.?|к(?![а-яё])|₽|руб(?:лей|\.)?|р\.?(?![а-яё]))/i) || source.match(/\b(?:до|бюджет|не дороже)\s*(\d[\d\s]{2,})()/i);
    if (money) {
      let amount = parseFloat(money[1].replace(/\s/g, '').replace(',', '.'));
      const unit = (money[2] || '').toLowerCase();
      if (/^(тыс|т\.?\s?р|к)/.test(unit)) amount *= 1000;
      if (/^млн/.test(unit)) amount *= 1000000;
      if (amount >= 100 && amount <= 1000000000) { out.budget = Math.round(amount); out.title = out.title.replace(money[0], ' '); }
    }
    const place = source.match(/(?:^|\s)(?:в|во|из|г\.|город[еау]?)\s+([А-ЯЁ][а-яё]+(?:[-\s][А-ЯЁа-яё][а-яё]+){0,2})/);
    if (place) {
      const parts = place[1].split(/\s+/);
      for (let count = parts.length; count > 0 && !out.city; count -= 1) {
        const city = findCity(parts.slice(0, count).join(' '));
        if (city) { out.city = city; out.title = out.title.replace(new RegExp('\\s*(?:в|во|из|г\\.|город[еау]?)\\s+' + parts.slice(0, count).join('\\s+')), ' '); }
      }
    }
    const category = CATEGORY_WORDS.find(([pattern]) => pattern.test(source));
    if (category && typeof isKnownCategory === 'function' && isKnownCategory(category[1])) out.category = category[1];
    out.title = out.title.replace(/\s+(?:до|за|бюджет|не дороже)\s*$/i, '').replace(/\s{2,}/g, ' ').replace(/^[\s,.;—-]+|[\s,;—-]+$/g, '');
    if (out.title.length < 4) out.title = source.trim();
    return out;
  }
  window.parseWishV72 = parseWish;

  /* Любое открытие формы только с названием дополняем распознанными полями. */
  const openRequestBase = openRequest;
  openRequest = function (prefill = {}) {
    if (prefill && prefill.title && !prefill.budget && !prefill.city && !prefill.category && !prefill.id) {
      const parsed = parseWish(prefill.title);
      prefill = { ...prefill, ...parsed };
    }
    return openRequestBase.call(this, prefill);
  };

  /* Подсказка под строкой желания: что распознали. */
  function bindHero() {
    const input = document.getElementById('wishInputV64'), bar = document.getElementById('wishBarV64');
    if (!input || !bar || document.getElementById('wishParsedV72')) return;
    const host = document.createElement('div');
    host.id = 'wishParsedV72';
    host.className = 'wish-parsed-v72';
    host.setAttribute('aria-live', 'polite');
    bar.after(host);
    let last = '';
    const show = () => {
      const parsed = parseWish(input.value), chips = [];
      if (parsed.category) chips.push(parsed.category);
      if (parsed.budget) chips.push('до ' + money72(parsed.budget));
      if (parsed.city) chips.push(parsed.city);
      const key = chips.join('|');
      if (key === last) return;
      last = key;
      host.innerHTML = chips.length ? '<span class="small muted">Распознали:</span>' + chips.map(chip => `<span class="chip green">${esc72(chip)}</span>`).join('') : '';
    };
    input.addEventListener('input', show);
    show();
  }

  /* ---------- 2. Сообщения: понятный текст при исчерпании лимита; повод включить уведомления ---------- */
  const toastBase = toast;
  toast = function (message) {
    let text = String(message ?? '');
    if (/Лимит публикаций исчерпан/.test(text)) text = 'Лимит публикаций на этот месяц исчерпан. Новые публикации станут доступны с первого числа.';
    const result = toastBase.call(this, text);
    if (/^Желание опубликовано/.test(text) && typeof window.gimiPushOfferV67 === 'function') setTimeout(() => window.gimiPushOfferV67(), 1800);
    return result;
  };

  /* ---------- 3. Экран желания: главное действие сверху, редкие — под «Ещё действия» ---------- */
  const SECONDARY = /^(?:[^A-Za-zА-Яа-яЁё]*)(Похожие желания|Скрыть: неинтересно|Пожаловаться|Сообщить о проблеме|Уведомить о цене|Статистика желания|Закрыть желание|Обновить)\s*$/;
  const PRIMARY = /Предложить вариант|Смотреть предложения продавцов/;
  let tidyTimer = 0;
  function currentWishId() { const key = typeof viewCurrentV50 !== 'undefined' && viewCurrentV50?.key; return key && key.startsWith('request:') ? key.slice(8) : ''; }
  function tidyWish() {
    const id = currentWishId(), host = document.getElementById('modal');
    if (!id || !host || !document.getElementById('overlay').classList.contains('show')) return;
    const wish = requests.find(item => item.id === id);
    const buttons = [...host.querySelectorAll('button')].filter(button => !button.closest('.detailed-offer,form,.more-v72,.modalhead,details:not(.more-v72),.wish-tools-row-v49') && button.checkVisibility?.() !== false);
    const secondary = buttons.filter(button => SECONDARY.test(button.textContent.trim()));
    for (const button of buttons) if (PRIMARY.test(button.textContent)) button.classList.add('primary-v56', 'block');
    let more = host.querySelector('.more-v72');
    if (secondary.length) {
      if (!more) {
        more = document.createElement('details');
        more.className = 'more-v72';
        more.innerHTML = '<summary>Ещё действия</summary><div class="more-body-v72"></div>';
        (secondary[0].parentElement.closest('#modal > *') || secondary[0]).after(more);
      }
      const body = more.querySelector('.more-body-v72');
      for (const button of secondary) { button.classList.add('btn', 'ghost', 'block'); button.classList.remove('mini-link'); body.append(button); }
    }
    /* «Хочу то же» — на чужом желании. */
    if (wish && user && wish.buyer_id !== user.id && !host.querySelector('[data-same-v72]')) {
      const same = document.createElement('button');
      same.type = 'button';
      same.className = 'btn ghost block same-v72';
      same.dataset.sameV72 = id;
      same.textContent = 'Хочу то же';
      const anchor = host.querySelector('.more-v72') || host.lastElementChild;
      anchor.before(same);
    }
  }
  function scheduleTidy() { clearTimeout(tidyTimer); tidyTimer = setTimeout(tidyWish, 160); }
  document.addEventListener('click', event => {
    const same = event.target.closest?.('[data-same-v72]');
    if (!same) return;
    const wish = requests.find(item => item.id === same.dataset.sameV72);
    if (!wish) return;
    openRequestBase({ title: wish.title, category: wish.category, city: (typeof profile !== 'undefined' && profile?.city) || wish.city, budget: wish.budget });
    toast('Создаём такое же желание — проверь город и бюджет');
  });

  /* ---------- 4. Заголовки и кнопки без эмодзи ---------- */
  const EMOJI = /^(?:[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}️‍]|[◎▦♥♡☰↻＋])+\s*/u;
  const KEEP = /^[←→×⋯✓›‹➤]/;
  function cleanLabels(root) {
    for (const node of root.querySelectorAll('.page > .row > h2, .page > h2, .modalhead h2, .tab, .btn, .mini-link, .extra-sections-v40 button, #modal summary, .home-path-v32, .chip:not(.card h3 .chip)')) {
      if (node.closest('.bubble,.chat,.wish-card h3,[data-user-text],.notif,.view-toggle-v69,.request-cover')) continue;
      const first = [...node.childNodes].find(child => child.nodeType === 3 && child.textContent.trim());
      if (!first) continue;
      const text = first.textContent, lead = text.match(/^\s*/)[0], body = text.slice(lead.length);
      if (KEEP.test(body) || !EMOJI.test(body)) continue;
      const cleaned = body.replace(EMOJI, '');
      if (!cleaned.trim() && node.children.length === 0) continue; /* кнопка из одного значка остаётся как есть */
      first.textContent = lead + cleaned;
    }
  }

  /* ---------- 5. Экономия покупателя в профиле ---------- */
  function renderSavings() {
    const host = document.getElementById('profileContent');
    if (!host || !user || typeof deals === 'undefined') return;
    let saved = 0, count = 0;
    for (const deal of deals) {
      if (deal.buyer_id !== user.id || deal.status === 'cancelled') continue;
      const wish = requests.find(item => item.id === deal.request_id), offer = offers.find(item => item.id === deal.offer_id);
      const budget = Number(wish?.budget), price = Number(offer?.price ?? deal.offer_price);
      if (!budget || !price) continue;
      count += 1;
      if (budget > price) saved += budget - price;
    }
    const prior = document.getElementById('savingsV72');
    if (!count) { prior?.remove(); return; }
    const html = `<strong>${saved > 0 ? 'Сэкономлено ' + money72(saved) : 'Сделки в пределах бюджета'}</strong><span class="small muted">${saved > 0 ? 'Разница между твоим бюджетом и ценой выбранных предложений' : 'Выбранные предложения не дешевле бюджета'} · сделок: ${count}</span>`;
    if (prior) { if (prior.dataset.key !== html) { prior.innerHTML = html; prior.dataset.key = html; } return; }
    const card = document.createElement('section');
    card.id = 'savingsV72';
    card.className = 'savings-v72';
    card.dataset.key = html;
    card.innerHTML = html;
    host.prepend(card);
  }

  /* ---------- 6. Страница для продавцов ---------- */
  function openSellerIntro() {
    const open = requests.filter(item => item.status === 'open' && !item.is_hidden);
    const cities = new Set(open.map(item => item.city).filter(Boolean)).size;
    const total = open.reduce((sum, item) => sum + (Number(item.budget) || 0), 0);
    modal({
      title: 'Продавцам',
      body: `<section class="seller-intro-v72"><p class="lead-v72">Покупатель уже назвал товар, бюджет и город. Тебе остаётся предложить цену.</p>
<div class="seller-stats-v72"><div><strong>${open.length}</strong><span>открытых желаний</span></div><div><strong>${cities}</strong><span>${cities === 1 ? 'город' : 'городов'}</span></div><div><strong>${money72(total)}</strong><span>общий бюджет</span></div></div>
<ol class="seller-steps-v72"><li><b>Выбери желание.</b> В ленте видно, что ищут и сколько готовы заплатить.</li><li><b>Предложи свой вариант.</b> Цена, срок и условия — в одной форме.</li><li><b>Договорись в чате.</b> Покупатель сравнивает предложения и выбирает.</li></ol>
<p class="small muted">Размещение и ответы сейчас бесплатны. Комиссии с продажи нет: оплату ты получаешь напрямую от покупателя.</p>
<button type="button" class="btn block" data-main-action-v51 data-seller-go-v72="matches">Смотреть желания для меня</button><button type="button" class="btn ghost block" data-seller-go-v72="catalog">Вся лента желаний</button></section>`
    });
  }
  window.openSellerIntroV72 = openSellerIntro;
  document.addEventListener('click', event => {
    const go = event.target.closest?.('[data-seller-go-v72]');
    if (go) { closeModal(); if (go.dataset.sellerGoV72 === 'matches') sellerBase(); else navigate('catalog'); return; }
  });
  const sellerBase = openSellerMatches;
  const entry = document.querySelector('#home .seller-entry-v35 .action-seller');
  if (entry) entry.setAttribute('onclick', 'openSellerIntroV72()');

  /* ---------- Запуск ---------- */
  let syncTimer = 0, syncScope = null;
  function sync() {
    const root = syncScope || document;
    syncTimer = 0; syncScope = null;
    bindHero();
    cleanLabels(root);
    if (document.getElementById('profile')?.classList.contains('active')) renderSavings();
    scheduleTidy();
  }
  function init() {
    sync();
    /* Гими 94: изменение внутри открытого окна проверяется только в нём. */
    new MutationObserver(records => {
      syncScope = typeof mutationScopeV94 === 'function' ? mutationScopeV94(records, syncScope) : document;
      if (syncScope && !syncTimer) syncTimer = setTimeout(sync, 140);
    }).observe(document.body, { subtree: true, childList: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
