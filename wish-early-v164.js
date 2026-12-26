/* ГИММИ 164 (новый аудит, п. 600): желание по ссылке ?wish= видно сразу, а не после загрузки всего кода сайта.
   Файл по требованию: feed-early-v157.js запрашивает его из <head>, только когда в адресе есть номер желания.
   • Сам запрашивает одно это желание (гость — с публичным ключом, вошедший — со своим действующим входом) и рисует простое
     окно в том же месте и теми же классами, что настоящее: название, раздел, город, бюджет, первое фото; на месте кнопок — заглушка.
   • Основной код загрузился — route-v164.js открывает настоящее окно поверх (showRequest заменяет разметку).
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
    else document.getElementById('overlay').classList.remove('show');
  }
  function paint(r) {
    const overlay = document.getElementById('overlay'), modal = document.getElementById('modal');
    if (!overlay || !modal || late()) return false;
    modal.classList.remove('chat-modal');
    core.style('wish-early-v164', '.wish-early-v164{display:grid;gap:12px;margin-top:16px}.wish-early-v164 .g-skel{height:44px}.wish-early-v164 .g-skel:first-child{height:72px}' +
      '[data-wish-early-photo]{width:140px;aspect-ratio:1}[data-wish-early-photo] img{width:100%;height:100%;object-fit:cover}', 'screens');
    const cover = Array.isArray(r.image_paths) && r.image_paths.length ? core.html`<div class="request-cover" data-wish-early-photo><img alt="Фото к желанию" hidden></div>` : '';
    modal.innerHTML = core.html`<div class="modalhead" data-wish-early="${r.id}"><h2 id="dialogTitleV138">${r.title}</h2>
      <button type="button" class="close" aria-label="Закрыть" data-wish-early-close>×</button></div>
      <p class="muted small">${r.category} · ${r.city}</p><div class="request-price-v49"><div class="price">${core.money(r.budget)}</div></div>${cover}
      <div class="wish-early-v164" role="status" aria-label="Загружаем кнопки и предложения"><span class="g-skel"></span><span class="g-skel"></span><span class="g-skel"></span></div>`;
    overlay.classList.add('show');
    state.shown = true;
    W.performance?.mark?.('gimmi-early-wish');
    return true;
  }
  async function photo(r) {
    const path = Array.isArray(r.image_paths) ? r.image_paths[0] : '';
    if (!path) return;
    const list = await ask('/storage/v1/object/sign/hochu-request-images', { method: 'POST', body: JSON.stringify({ expiresIn: 3600, paths: [path] }) });
    const signed = list && list[0] && !list[0].error && (list[0].signedURL || list[0].signedUrl);
    const img = document.querySelector('#modal [data-wish-early-photo] img');
    if (!signed || !img) return;
    img.onload = () => { img.hidden = false; };
    img.src = base + '/storage/v1' + signed;
  }
  /* Нажатия до загрузки основного кода: крестик, поле вокруг окна и Escape закрывают быстрое окно. */
  document.addEventListener('click', event => {
    if (!state.shown || state.closed || !document.querySelector('#modal [data-wish-early]')) return;
    if (event.target.closest?.('[data-wish-early-close]') || event.target.id === 'overlay') { event.stopPropagation(); close(); }
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && state.shown && document.querySelector('#modal [data-wish-early]')) close();
  });

  const fields = 'id,title,category,city,budget,status,is_hidden,image_paths,expires_at,expired_at';
  ask('/rest/v1/requests?select=' + fields + '&id=eq.' + id, {}).then(rows => {
    const r = Array.isArray(rows) ? rows[0] : null;
    /* только открытое, видимое и не истёкшее желание; остальное покажет основной код со своим объяснением */
    if (!r || r.id !== id || r.status !== 'open' || r.is_hidden || r.expired_at || (r.expires_at && Date.parse(r.expires_at) <= Date.now())) return;
    const draw = () => { if (paint(r)) photo(r).catch(e => core.report('wish-early-photo', 'wish-early-v164', e)); };
    /* ответ пришёл раньше, чем разобрана разметка окна, — ждём её, а не конца загрузки всех скриптов */
    const wait = () => (document.getElementById('overlay') || document.readyState !== 'loading' ? draw() : setTimeout(wait, 50));
    wait();
  }).catch(e => core.report('wish-early', 'wish-early-v164', e));
})();
