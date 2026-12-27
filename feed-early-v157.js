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
