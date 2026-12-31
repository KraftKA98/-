/* ГИММИ 157.5 (CL2-PERF-01): первая страница ленты — сразу по ответу стартового запроса.
   Раньше карточки появлялись только после загрузки всего кода сайта (данные готовы к ~2,5 с, карточки — к 7–8 с).
   Этот маленький модуль стоит в первом файле рядом с boot-v156.js. Как только приходит ответ gimmi_home_bootstrap_v156,
   он рисует в #homeRequests простые карточки теми же классами (название, город, категория, бюджет). Основной код
   потом перерисовывает ленту как обычно — с фото, отметками и кнопками.
   • Ничего не запрашивает сам и не расходует ответ стартового запроса (claim/feed остаются основному коду).
   • Рисует, только пока в ленте стоит «Загрузка желаний…» и основной код ещё не загрузился.
   • Нажатие на такую карточку запоминается и открывает желание, когда код загрузится (как startup.js для кнопок). */
(function () {
  'use strict';
  const W = window, boot = W.homeBootV156, core = W.gimmiCore;
  /* Новый аудит, п. 600: желание по ссылке ?wish= — быстрым окном (wish-early-v164.js), не дожидаясь остального кода. */
  if (core && /[?&]wish=[0-9a-f-]{36}(&|$)/i.test(location.search)) {
    core.preload('wish-reader-v164.js'); // раскладка окна — рядом, а не следом (аудит 116, п. 735)
    core.lazy('wish-early-v164.js').catch(e => core.report('wish-early', 'feed-early-v157', e));
  }
  /* Аудит 116, п. 739: личный адрес — просим поисковики не показывать; закроют окно — route-v164.js вернёт как было. */
  const main = document.getElementById('canonV164');
  if (main && /[?&](wish|user|deal|chat|dm)=/.test(location.search)) { main.rel = ''; main.insertAdjacentHTML('afterend', '<meta name="robots" content="noindex">'); }
  /* Аудит 116, п. 733: адрес каталога (ссылка, обновление страницы) — сразу экран каталога, главной не видно ни в одном кадре.
     Временный узел стоит на месте #catalog: заголовок, места под вкладки, поиск и метки, первые карточки из того же стартового
     ответа. С фильтрами в адресе — только каркас: чужих карточек не показываем. Настоящий каталог рисуется скрыто и один раз
     заменяет временный. Новых запросов нет; нажатие на карточку запоминает обработчик ниже. */
  const root = document.documentElement;
  let early = null, rows = [];
  const fill = () => {
    if (early && rows.length && !/[?&](cat|city|brand|model|min|max|sort)=/.test(location.search))
      early.lastElementChild.innerHTML = rows.slice(0, 10).map(r => gimmiCard.early(r, boot.peek()?.uid)).join('');
  };
  if (core && /[?&]go=catalog(&|$)/.test(location.search)) {
    const skel = (h, gap) => `<i class="g-skel" style="height:${h}px;margin-bottom:${gap}px"></i>`, E = '#earlyCatalog', C = E + ' article';
    const done = () => { root.removeAttribute('data-early-catalog'); early?.remove(); };
    root.setAttribute('data-early-catalog', '');
    /* вид — как у строки каталога: рисунок, название, место, «до N ₽», кнопка; слева на компьютере — место под фильтры.
       Поля и ширина экрана — общие с #catalog (look-v164.css, screens-v159.css). */
    core.style('early-catalog', `html[data-early-catalog] :is(#home,#catalog),${C}>.wish-top,${C} small{display:none}${E}{display:block;position:relative}${E} h1{margin:20px 0 16px;line-height:1}` +
      `${C}{display:grid;grid-template-columns:minmax(0,1fr) 64px;gap:2px 10px;margin:0 0 12px;padding:10px 12px}${C}::before{content:"";grid-area:1/2/3/3;height:64px;border-radius:var(--g-radius-md);background:var(--g-mist)}${C} h3{margin:0;font-size:16px}${C} .wish-footer{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;margin:0;padding:0;border:0}${C} .btn{width:auto}` +
      `@media(min-width:1024px){${E}::before{content:"";position:absolute;inset:28px auto auto 24px;width:var(--side-v164);height:800px;border-radius:var(--g-radius-lg);background:var(--g-paper)}${C}{grid-template-columns:64px minmax(0,1fr) auto;height:92px;margin-bottom:8px}${C}::before{grid-area:1/1/3/2}${C} .wish-footer{grid-area:1/3/3/4;gap:40px}}`, 'screens');
    (function put() {
      const page = document.getElementById('catalog');
      if (!page) return void requestAnimationFrame(put);
      if (typeof W.renderCatalog === 'function' && page.classList.contains('active')) return done();
      early = document.createElement('div');
      early.id = 'earlyCatalog'; early.className = 'page';
      early.innerHTML = '<h1 class="title-v76">Каталог <em>желаний</em></h1>' + skel(54, 24) + skel(54, 12) + skel(48, 10) + skel(73, 43) + `<div aria-busy="true">${skel(150, 12).repeat(4)}</div>`;
      page.before(early); fill(); // ответ мог прийти раньше разметки
      if (innerWidth >= 1024) core.lazy('catalog-wide-v164.js').catch(() => { /* ignore: повторит catalog-feed-v152.js */ });
    })();
    (function mark() { // нижнее меню в разметке ниже экранов — ждём его отдельно
      const tab = document.querySelector('.bottom .nav[data-page="catalog"]');
      if (!tab) return void requestAnimationFrame(mark);
      tab.parentNode.querySelector('.nav.active')?.classList.remove('active');
      tab.classList.add('active');
    })();
    const last = { order: 950, module: 'feed-early-v157' };
    /* вошедшему каталог рисуется дважды: до и после его данных — показываем второй, без пустого кадра между ними.
       Ответа всё нет — показываем настоящий экран: там знак ГИММИ, а потом «Загружаем дольше обычного» и «Повторить». */
    let fresh = !boot?.peek?.()?.uid, wait = 0;
    const real = () => document.querySelector('#catalog.active #offlineFeedV156:not([hidden]), #catalogRequests>:is([data-feed-state-v116],[data-load-failure-v601])') || (fresh && document.querySelector('#catalogRequests>:is([data-wish-id],.empty)'));
    const ready = () => { clearTimeout(wait); if (real()) wait = setTimeout(() => real() && done(), document.readyState === 'complete' ? 400 : 1500); };
    core.hooks.on('catalog:after', ready, last);
    core.hooks.on('refresh:done', () => { fresh = true; ready(); }, last);
    core.hooks.on('navigate:after', ({ page }) => { if (page !== 'catalog') done(); }, last);
    W.addEventListener('load', () => setTimeout(done, 9000), { once: true }); // каталог не открылся — показываем то, что есть
  }
  if (!boot || typeof boot.peek !== 'function' || !core) return;
  const run = boot.peek();
  if (!run || !run.promise) return;
  let pending = null, painted = false;
  const mainReady = () => typeof W.showRequest === 'function' && typeof W.renderHomeFeed === 'function';
  function paint(data) {
    if (painted || mainReady() || !data || !data.feed || !Array.isArray(data.feed.rows) || !data.feed.rows.length) return;
    const host = document.getElementById('homeRequests');
    if (!host || host.children.length !== 1 || !host.firstElementChild.classList.contains('loader')) return;
    painted = true;
    host.innerHTML = data.feed.rows.slice(0, 20).map(r => gimmiCard.early(r, run.uid)).join('');
    host.setAttribute('aria-busy', 'true');
    try { performance.mark('gimmi-early-feed'); } catch { /* нет performance.mark */ }
  }
  run.promise.then(data => {
    rows = data?.feed?.rows || []; fill();
    if (document.getElementById('homeRequests')) paint(data);
    else document.addEventListener('DOMContentLoaded', () => paint(data), { once: true });
  }, () => {});
  /* Нажатие до загрузки основного кода: запоминаем желание и открываем его после загрузки. */
  document.addEventListener('click', event => {
    const target = event.target.closest?.('[data-early-wish-v157]');
    if (!target) return;
    event.preventDefault();
    const id = target.getAttribute('data-early-wish-v157');
    if (mainReady()) { W.showRequest(id); return; }
    pending = id;
    target.setAttribute('aria-busy', 'true');
  });
  W.addEventListener('load', () => {
    document.getElementById('homeRequests')?.removeAttribute('aria-busy');
    if (!pending) return;
    const id = pending; pending = null;
    let tries = 0;
    (function open() { if (mainReady()) W.showRequest(id); else if (++tries < 40) setTimeout(open, 250); })();
  });
})();
