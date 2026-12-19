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
  if (!boot || typeof boot.peek !== 'function' || !core) return;
  const run = boot.peek();
  if (!run || !run.promise) return;
  const esc = core.esc, money = core.money;
  let pending = null, painted = false;
  const mainReady = () => typeof W.showRequest === 'function' && typeof W.renderHomeFeed === 'function';
  function card(r, uid) {
    const date = r.created_at ? new Date(r.created_at).toLocaleDateString('ru-RU') : '';
    const mine = !!uid && r.buyer_id === uid;
    const icon = typeof W.categoryIcon === 'function' ? W.categoryIcon(r.category) : '✨';
    const many = Number(r.quantity) > 1;
    return '<article class="card wish-card g-wish g-wish--tile" data-early-wish-v157="' + esc(r.id) + '" data-category="' + esc(r.category || '') + '"><div class="wish-top"><div class="wish-avatar" aria-hidden="true">' + esc(icon) +
      '</div><div><div class="wish-author">' + (mine ? 'Моё желание' : 'Покупатель ищет') + '</div><div class="wish-date">' + esc(date) +
      '</div></div><span class="chip green">Ищет предложения</span></div><h3>' + esc(r.title) +
      '</h3><div class="wish-meta"><span><i class="ic-pin-v65" aria-hidden="true"></i>' + esc(r.city || 'Город не указан') + '</span><span>' + esc(r.category || 'Другое') +
      '</span></div><div class="wish-footer"><div class="wish-price-row-v49"><div class="wish-budget"><small>' + (many ? 'Общий бюджет' : 'Бюджет покупателя') +
      '</small><strong>' + (r.budget == null ? '—' : esc(money(r.budget))) + '</strong></div></div><button class="btn block" type="button" data-early-open-v157="' + esc(r.id) + '">' +
      (mine ? 'Открыть желание' : 'Подробнее →') + '</button></div></article>';
  }
  function paint(data) {
    if (painted || mainReady() || !data || !data.feed || !Array.isArray(data.feed.rows) || !data.feed.rows.length) return;
    const host = document.getElementById('homeRequests');
    if (!host || host.children.length !== 1 || !host.firstElementChild.classList.contains('loader')) return;
    painted = true;
    host.innerHTML = data.feed.rows.slice(0, 20).map(r => card(r, run.uid)).join('');
    host.setAttribute('aria-busy', 'true');
    try { W.measure153?.('EarlyFeed', 1); } catch { /* замер не обязателен */ }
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
