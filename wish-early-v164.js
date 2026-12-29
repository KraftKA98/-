/* ГИММИ 164 (новый аудит, п. 600): желание по ссылке ?wish= видно сразу, а не после загрузки всего кода сайта.
   Файл по требованию: feed-early-v157.js запрашивает его из <head>, только когда в адресе есть номер желания.
   • Сам запрашивает одно это желание (гость — с публичным ключом, вошедший — со своим действующим входом) и рисует простое
     окно на тех же местах и теми же классами, что настоящее: название, крупное первое фото, бюджет, срок, раздел и город; на месте
     кнопок — заглушка. Рядом спрашивает о торгах (п. 734).
   • Основной код загрузился — route-v164.js открывает настоящее окно поверх (showRequest заменяет разметку,
     окно при этом не закрывается: navigate('catalog', true) меняет раздел позади него).
   • Закрытое, скрытое и истёкшее желание, ошибка сети — ничего не рисуем: откроется прежним путём («желание недоступно» и похожие).
   • Человек закрыл быстрое окно — настоящее не открывается (gimmiWishEarly.closed).
   • В адрес запроса идёт только номер желания из ссылки. */
(() => {
  'use strict';
  const W = window, cfg = W.HOCHU_CONFIG || {}, core = W.gimmiCore;
  const id = ((location.search.match(/[?&]wish=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:&|$)/i) || [])[1] || '').toLowerCase();
  const state = W.gimmiWishEarly = { id, closed: false, shown: false };
  const base = String(cfg.supabaseUrl || '').replace(/\/$/, '');
  if (!id || !core || !/^https:\/\/[^/]+\.supabase\.co$/.test(base) || !cfg.supabaseKey || String(cfg.supabaseKey).startsWith('PASTE')) return;

  /* Действующий вход из хранилища supabase-js (как в boot-v156.js); истёкший — запрос уйдёт как от гостя. */
  function token() {
    try {
      const s = JSON.parse(W.localStorage.getItem('sb-' + new URL(base).hostname.split('.')[0] + '-auth-token') || 'null');
      return s && s.access_token && Number(s.expires_at) * 1000 > Date.now() + 60000 ? s.access_token : '';
    } catch { return ''; }
  }
  const headers = { apikey: cfg.supabaseKey, Authorization: 'Bearer ' + (token() || cfg.supabaseKey), 'Content-Type': 'application/json' };
  const ask = (path, init) => fetch(base + path, { credentials: 'omit', signal: AbortSignal.timeout(8000), headers, ...init }).then(r => (r.ok ? r.json() : null));
  /* настоящее окно уже открыто или открыто другое окно — быстрое не нужно */
  const late = () => state.closed || document.getElementById('overlay')?.classList.contains('show');

  function close() {
    if (!state.shown || state.closed) return;
    state.closed = true;
    if (typeof W.closeModal === 'function') W.closeModal();
    else { const overlay = document.getElementById('overlay'); overlay.classList.remove('show'); overlay.inert = true; overlay.setAttribute('aria-hidden', 'true'); }
  }
  /* Аудит 116, п. 735: та же разметка и те же места, что у настоящего окна (раскладка — wish-reader-v164.js): когда оно придёт,
     название, фото и цена остаются, где были. over — торги кончились: блок состояния сразу наверху (п. 734). */
  function paint(r, over) {
    const overlay = document.getElementById('overlay'), modal = document.getElementById('modal');
    if (!overlay || !modal || late()) return;
    core.style('wish-early-v164', '.overlay.show[data-still] .modal{animation:none}.wish-early-v164{display:grid;gap:12px}.wish-early-v164 .g-skel{height:44px}.modal:has([data-wish-early]){min-height:calc(100dvh - 14px)}.modal:has([data-wish-early])::before{height:0}@media (min-width:1024px){.modal:has([data-wish-early]){min-height:min(88dvh,900px)}}' +
      '[data-wish-early]~* .request-photo-gallery a{border-radius:var(--g-radius-lg,20px);background:var(--g-soft)}[data-wish-early]~* .next-step-v58 .g-skel{display:block;height:48px}', 'screens');
    const paths = (Array.isArray(r.image_paths) ? r.image_paths : []).filter(x => typeof x === 'string').slice(0, 5), H = core.html;
    modal.classList.remove('chat-modal');
    modal.classList.add('wish-2col-v157', 'wish-reader-v158');
    modal.dataset.layout = 'wish';
    modal.innerHTML = H`<div class="modalhead" data-wish-early="${r.id}"><button type="button" class="back-arrow-v50" aria-label="Вернуться назад" data-wish-early-back>←</button><h2 id="dialogTitleV138">${r.title}</h2>
      <button type="button" class="close" aria-label="Закрыть" data-wish-early-close>×</button></div><div class="wish-side-v157">${over ? H`<ol class="g-steps" aria-hidden="true">${['Желание', 'Предложения', 'Продавец', 'Сделка'].map(t => H`<li><span>${t}</span></li>`)}</ol>
      <aside class="next-step-v58 state-block-v121 g-frame" data-state-v121="wish_auction_over"><div class="state-row-v121"><span class="chip state-chip-v121" data-tone="wait">Торги завершены</span></div><p class="state-hint-v121">${over.best_price == null ? 'Ставок не было.' : 'Покупатель выбирает продавца.'} Новые предложения не принимаются.</p>${matchMedia('(max-width:1023.98px)').matches ? '' : H`<div class="state-action-v121"><span class="g-skel" aria-hidden="true"></span></div>`}</aside>` : ''}
      ${paths.length ? H`<div class="request-photo-gallery" data-wish-early-photo>${paths.map((x, i) => (i ? H`<a></a>` : H`<a><img alt="Фото к желанию" hidden></a>`))}</div>` : H`<div class="wart-v164" aria-hidden="true"></div>`}
      <p class="muted small">${r.category} · ${r.city}</p><div class="request-price-v49"><div class="price">${core.money(r.budget)}</div></div>${r.expires_at ? H`<section class="request-lifetime-panel"><b>Желание актуально до ${core.when(r.expires_at, 1)}</b></section>` : ''}</div>
      <div class="wish-main-v157"><div class="wish-early-v164" role="status" aria-label="Загружаем кнопки и предложения"><span class="g-skel"></span><span class="g-skel"></span><span class="g-skel"></span></div></div>`;
    W.gimmiWishReader?.lay();
    if (paths.length) {
      const img = modal.querySelector('[data-wish-early-photo] img');
      img.onload = () => { img.hidden = false; };
      img.fetchPriority = 'high';
      /* постоянный адрес — тот же, что у настоящего окна (photos-v70.js): второй раз фото не скачивается */
      img.src = base + '/storage/v1/object/public/hochu-request-images/' + paths[0].split('/').map(encodeURIComponent).join('/');
    }
    /* по ссылке человек ждёт само желание: окно не выезжает, а сразу стоит на месте; закрыли — дальше окна открываются как обычно */
    overlay.dataset.still = '';
    core.hooks.on('modal:closed', () => { delete overlay.dataset.still; }, { module: 'wish-early-v164' });
    overlay.removeAttribute('aria-hidden'); overlay.inert = false;
    overlay.classList.add('show');
    state.shown = true;
    state.flat = !over;
    W.performance?.mark?.('gimmi-early-wish');
  }
  /* Нажатия до загрузки основного кода: крестик, поле вокруг окна и Escape закрывают быстрое окно. */
  document.addEventListener('click', event => {
    if (!state.shown || state.closed || !document.querySelector('#modal [data-wish-early]')) return;
    if (event.target.closest?.('[data-wish-early-close],[data-wish-early-back]') || event.target.id === 'overlay') { event.stopPropagation(); close(); }
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && state.shown && document.querySelector('#modal [data-wish-early]')) close();
  });

  /* Раскладку чтения feed-early-v157.js уже скачивает; выполнить её можно, когда разобрана разметка окна. */
  const placed = new Promise(resolve => {
    const wait = () => (document.getElementById('modal') || document.readyState !== 'loading' ? resolve() : setTimeout(wait, 50));
    wait();
  });
  const reader = placed.then(() => core.lazy('wish-reader-v164.js', () => W.gimmiWishReader)).catch(e => core.report('wish-early-reader', 'wish-early-v164', e));
  /* п. 734: торги спрашиваем рядом с желанием. Нет ответа через 0,7 с после желания — рисуем без него. */
  const trade = ask('/rest/v1/rpc/hochu_auction_feed_v245', { method: 'POST', body: JSON.stringify({ p_request_ids: [id] }) }).then(rows => {
    if (!Array.isArray(rows)) return null;
    const a = rows.find(x => x.request_id === id) || null;
    return (state.auction = a && { ...a, clockOffset: Date.parse(a.server_now) - Date.now() });
  }).catch(e => { core.report('wish-early-auction', 'wish-early-v164', e); return null; });
  const soon = ms => new Promise(resolve => setTimeout(resolve, ms, null));

  const fields = 'id,title,category,city,budget,status,is_hidden,image_paths,expires_at,expired_at';
  ask('/rest/v1/requests?select=' + fields + '&id=eq.' + id, {}).then(async rows => {
    const r = Array.isArray(rows) ? rows[0] : null;
    /* только открытое, видимое и не истёкшее желание; остальное покажет основной код со своим объяснением */
    if (!r || r.id !== id || r.status !== 'open' || r.is_hidden || r.expired_at || (r.expires_at && Date.parse(r.expires_at) <= Date.now())) return;
    const [, a] = await Promise.all([placed, Promise.race([trade, soon(700)]), Promise.race([reader, soon(3000)])]);
    paint(r, a && (a.status === 'ended' || (a.status === 'active' && Date.parse(a.ends_at) <= Date.parse(a.server_now))) ? a : null);
  }).catch(e => core.report('wish-early', 'wish-early-v164', e));
})();
