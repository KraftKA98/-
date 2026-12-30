// ГИММИ 156: функции маркетплейса для пользователей. Загружается лениво из gimmi-v156.js (lazyScriptV138).
//   AUD-056 «Обычно отвечает за ~N ч» в карточке предложения и профиле продавца (только при 5+ ответах за 30 дней);
//   AUD-060 «Пока нет предложений»: три действия — поднять бюджет, расширить город/доставку, позвать продавцов;
//   AUD-063 вопрос «Порекомендуете ГИММИ другу?» после завершённой сделки (не чаще раза в 30 дней, решает сервер) — строкой, п. 686;
//   AUD-064 отпечаток фото предложения (dHash 64 бита) считается здесь, в браузере, и уходит на сервер;
//   AUD-066 причина выбора предложения (покупатель, одним нажатием) и обезличенный итог для остальных продавцов;
//   AUD-067 положительные признаки покупателя в карточке желания.
// Всё необязательно: любая ошибка — блок просто не показывается, основные сценарии работают как раньше.
(() => {
  'use strict';
  if (window.gimmiMarketV156) return;
  const E = s =>
    typeof esc === 'function'
      ? esc(s)
      : String(s ?? '').replace(
          /[&<>"']/g,
          c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
        );
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const say = t => {
    try {
      if (typeof toast === 'function') toast(t);
    } catch {
      /* без уведомления */
    }
  };
  const on = key => !window.gimmiV156 || window.gimmiV156.on(key);
  const list = name => {
    try {
      const v = { requests, offers, deals }[name];
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  };
  const viewKey = () => {
    try {
      return String(viewCurrentV50?.key || '');
    } catch {
      return '';
    }
  };
  async function rpc(name, args) {
    const { data, error } = await db.rpc(name, args);
    if (error) throw error;
    return data;
  }
  const plural = gimmiCore.pluralWord; // аудит, п. 099: общий помощник ядра

  const css = `
.v156-chip{display:inline-flex;align-items:center;gap:5px;margin:4px 6px 0 0;padding:3px 10px;border-radius:999px;font-size:13px;line-height:1.35;background:var(--moss,#e3ead7);color:var(--forest,#2f4a3a)}
.v156-chip.soft{background:var(--milk-2,#ece8dc);color:var(--ink,#2b2b2b)}
.v156-badges{display:flex;flex-wrap:wrap;align-items:center;margin:6px 0 2px}
.v156-box{margin:12px 0;padding:14px;border-radius:var(--g-radius-md,14px);border:1px solid var(--line,#e2ddcf);background:var(--g-paper);display:grid;gap:8px;min-width:0}
.v156-box b{font-size:16px}
.v156-box p{margin:0}
.v156-acts{display:flex;flex-wrap:wrap;gap:8px}
.v156-acts .btn{min-height:40px;padding:8px 14px}
.v156-pick{display:flex;flex-wrap:wrap;gap:8px}
.v156-pick button{min-height:40px;padding:8px 14px;border-radius:999px;border:1px solid var(--line,#d9d3c4);background:var(--g-paper);color:inherit;font:inherit;cursor:pointer}
.v156-pick button[aria-pressed=true]{background:var(--forest,#2f4a3a);border-color:var(--forest,#2f4a3a);color:var(--g-surface,#fff)}
.v156-nps{display:grid;gap:8px;margin:12px 0;padding:4px 4px 4px 14px;border-radius:var(--g-radius-md,14px);background:var(--g-surface);border:1px solid var(--g-line)}
.v156-nps:has(.v156-scale){padding:4px 14px 14px}
.v156-nps:has(.v156-scale) .v156-nps-line{margin-right:-10px}
.v156-nps p{margin:0}
.v156-nps-line{display:flex;align-items:center;gap:8px}
.v156-nps-line>b{flex:1 1 0;min-width:0;font-size:14px;font-weight:600;line-height:1.3}
.v156-nps-line>.btn{min-height:44px;padding:8px 12px;font-size:14px}
.v156-nps-line>.g-icon-btn{flex:none;font-size:22px;line-height:1}
.v156-scale{display:grid;grid-template-columns:repeat(11,minmax(0,1fr));gap:3px}
.v156-scale button{min-height:44px;padding:0;border-radius:var(--g-radius-sm,10px);border:1px solid var(--line,#d9d3c4);background:var(--g-paper);color:inherit;font:inherit;font-weight:750;cursor:pointer}
.v156-scale button[aria-checked=true]{background:var(--forest,#2f4a3a);border-color:var(--forest,#2f4a3a);color:var(--g-surface,#fff)}
.v156-ends{display:flex;justify-content:space-between;font-size:13px;color:var(--muted,#6f6a5f)}
.v156-nps textarea{width:100%;box-sizing:border-box;min-height:64px}
@media (max-width:420px){.v156-scale{gap:2px}.v156-scale button{font-size:14px}}
`;
  gimmiCore.style('v156css', css); // AUDIT-039: в слой legacy
  gimmiCore.style(
    'nudge-v156',
    `.v156-box[data-nudge-box-v156]{padding:4px 14px}
.v156-nudge-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0 8px}
.v156-nudge-top .g-btn{min-height:44px;padding-inline:0}
.v156-nudge-terms{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:8px 0 10px}
.v156-nudge-terms .btn{min-height:44px;padding:4px 6px}`,
    'screens'
  );

  /* ======================= AUD-064: отпечаток фото (dHash) ======================= */
  /* dhash-start */
  // Яркость 9×8 точек (построчно) → 64 бита: 1, если точка ярче соседней справа. Результат — 16 шестнадцатеричных знаков.
  function dhashOfGray(gray) {
    if (!gray || gray.length < 72) return null;
    let hex = '',
      nib = 0;
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        nib = (nib << 1) | (gray[y * 9 + x] > gray[y * 9 + x + 1] ? 1 : 0);
        if (x % 4 === 3) {
          hex += nib.toString(16);
          nib = 0;
        }
      }
    return hex;
  }
  // RGBA (ширина w, высота h) → яркость сетки 9×8 усреднением блоков; прозрачное — как белый фон.
  function grayGrid9x8(rgba, w, h) {
    const out = new Float64Array(72);
    for (let gy = 0; gy < 8; gy++) {
      const y0 = Math.floor((gy * h) / 8),
        y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * h) / 8));
      for (let gx = 0; gx < 9; gx++) {
        const x0 = Math.floor((gx * w) / 9),
          x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * w) / 9));
        let sum = 0,
          n = 0;
        for (let y = y0; y < y1 && y < h; y++)
          for (let x = x0; x < x1 && x < w; x++) {
            const i = (y * w + x) * 4,
              a = rgba[i + 3] / 255;
            sum += (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) * a + 255 * (1 - a);
            n++;
          }
        out[gy * 9 + gx] = n ? sum / n : 255;
      }
    }
    return out;
  }
  function hamming(a, b) {
    let d = 0;
    for (let i = 0; i < 16; i++) {
      let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
      while (x) {
        d += x & 1;
        x >>= 1;
      }
    }
    return d;
  }
  /* dhash-end */
  async function dhashOfFile(file) {
    if (typeof createImageBitmap !== 'function' || !/^image\//.test(file?.type || '')) return null;
    const bmp = await createImageBitmap(file);
    try {
      const c = document.createElement('canvas');
      c.width = 72;
      c.height = 64;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = 'high';
      x.drawImage(bmp, 0, 0, 72, 64);
      return dhashOfGray(grayGrid9x8(x.getImageData(0, 0, 72, 64).data, 72, 64));
    } finally {
      bmp.close?.();
    }
  }
  async function hashPhoto(path, file) {
    try {
      const actor = me();
      if (!actor || !on('photo_dhash') || !String(path).startsWith(actor + '/')) return;
      const hash = await dhashOfFile(file);
      if (!hash || me() !== actor) return;
      await rpc('gimmi_photo_hash_v156', { p_path: path, p_hash: hash });
    } catch {
      /* проверка необязательна и не мешает загрузке */
    }
  }

  /* ======================= AUD-056: время ответа продавца ======================= */
  const replies = new Map(); // продавец → { at, minutes|null }
  const waiting = new Set();
  let asking = false;
  function replyText(minutes) {
    const m = minutes == null || minutes === '' ? NaN : Number(minutes);
    if (!Number.isFinite(m) || m < 0) return '';
    if (m < 60) return 'Обычно отвечает в течение часа';
    const h = Math.round(m / 60);
    if (h >= 48) {
      const d = Math.round(h / 24);
      return `Обычно отвечает за ~${d} ${plural(d, 'день', 'дня', 'дней')}`;
    }
    return `Обычно отвечает за ~${h} ч`;
  }
  function replyChip(id) {
    const v = replies.get(id);
    if (!v || v.minutes == null) return null;
    const el = document.createElement('span');
    el.className = 'v156-chip soft';
    el.dataset.rt156 = id;
    el.title = 'Медиана времени ответа за 30 дней';
    el.textContent = '⏱ ' + replyText(v.minutes);
    return el;
  }
  function paintResponse() {
    if (!me() || !on('seller_response_time')) return;
    const nodes = [...document.querySelectorAll('[data-offer-rating]')];
    const key = viewKey(),
      hero = key.startsWith('seller:') ? document.querySelector('#modal .seller-hero-v46') : null;
    const fresh = id => {
      const v = replies.get(id);
      return v && Date.now() - v.at < 600000;
    };
    for (const node of nodes) {
      const id = String(node.dataset.offerRating || '').toLowerCase();
      node.dataset.rt156 = '1';
      if (!UUID.test(id)) continue;
      if (!fresh(id)) {
        waiting.add(id);
        continue;
      }
      if (node.parentElement?.querySelector(`[data-rt156="${id}"]`)) continue;
      const chip = replyChip(id);
      if (!chip) continue;
      const after = node.nextElementSibling?.dataset?.trustChipV151 ? node.nextElementSibling : node;
      after.after(chip);
    }
    if (hero) {
      const id = key.slice(7).toLowerCase();
      hero.dataset.rt156 = '1';
      if (UUID.test(id)) {
        if (!fresh(id)) waiting.add(id);
        else if (!document.querySelector(`#modal [data-rt156="${id}"]`)) {
          const chip = replyChip(id);
          if (chip) {
            const box = document.createElement('div');
            box.className = 'v156-badges';
            box.append(chip);
            (document.querySelector('#modal [data-trust-v151]') || hero).after(box);
          }
        }
      }
    }
    if (waiting.size && !asking) void askReplies();
  }
  async function askReplies() {
    asking = true;
    const ids = [...waiting].slice(0, 50);
    ids.forEach(id => waiting.delete(id));
    try {
      const rows = await rpc('gimmi_response_time_v156', { p_sellers: ids });
      const found = new Map((rows || []).map(r => [String(r.seller_id).toLowerCase(), r.median_minutes]));
      for (const id of ids) replies.set(id, { at: Date.now(), minutes: found.has(id) ? found.get(id) : null });
    } catch {
      for (const id of ids) replies.set(id, { at: Date.now(), minutes: null });
    }
    /* 159.4: пока шёл запрос, перерисовка могла снова поставить тех же продавцов в очередь — ответ уже есть, второй запрос не нужен */
    for (const id of ids) waiting.delete(id);
    asking = false;
    paintResponse();
  }

  /* ======================= AUD-067: признаки покупателя ======================= */
  const badgeCache = new Map();
  function badgesMarkup(list) {
    const text = b =>
      b.key === 'phone'
        ? '✓ Телефон подтверждён'
        : b.key === 'deals'
          ? `✓ ${Number(b.n)} ${plural(Number(b.n), 'завершённая сделка', 'завершённые сделки', 'завершённых сделок')}`
          : b.key === 'responsive'
            ? '✓ Отвечает на сообщения'
            : '';
    const items = (list || []).map(text).filter(Boolean);
    return items.length
      ? `<div class="v156-badges" data-buyer-badges-v156 role="list" aria-label="Что известно о покупателе">${items.map(t => `<span class="v156-chip" role="listitem">${E(t)}</span>`).join('')}</div>`
      : '';
  }
  async function buyerBadges(r, host) {
    if (!on('buyer_badges') || r.buyer_id === me() || host.querySelector('[data-buyer-badges-v156]')) return;
    let v = badgeCache.get(r.id);
    if (!v || Date.now() - v.at > 300000) {
      v = { at: Date.now(), badges: (await rpc('gimmi_buyer_badges_v156', { p_request: r.id }))?.badges || [] };
      badgeCache.set(r.id, v);
    }
    if (!current(r.id) || host.querySelector('[data-buyer-badges-v156]')) return;
    const html = badgesMarkup(v.badges);
    if (!html) return;
    const anchor = host.querySelector('.buyer-identity-v50');
    if (anchor) anchor.insertAdjacentHTML('afterend', html);
    else host.querySelector('.request-price-v49')?.insertAdjacentHTML('afterend', html);
  }

  /* ======================= AUD-066: причина выбора ======================= */
  const REASONS = [
    ['cheaper', 'Дешевле'],
    ['faster', 'Быстрее'],
    ['closer', 'Ближе'],
    ['terms', 'Лучше условия'],
    ['other', 'Другое']
  ];
  const OUTCOME = {
    cheaper: 'предложение дешевле',
    faster: 'предложение быстрее',
    closer: 'продавца ближе',
    terms: 'предложение с условиями лучше',
    other: 'другое предложение по своим причинам'
  };
  const skipKey = id => 'gimmi_choice_skip_v156:' + me() + ':' + id;
  function anchorIn(host) {
    return (
      host.querySelector('[data-close-view-v117]') ||
      host.querySelector('.request-actions-v49') ||
      host.querySelector('#requestOffers')?.previousElementSibling ||
      null
    );
  }
  function place(host, box) {
    const a = anchorIn(host);
    if (a) a.before(box);
    else host.append(box);
  }
  async function choiceBuyer(r, host) {
    if (!on('choice_reason') || host.querySelector('[data-choice-v156]')) return;
    let skipped = false;
    try {
      skipped = localStorage.getItem(skipKey(r.id)) === '1';
    } catch {
      /* без памяти устройства */
    }
    const s = await rpc('gimmi_choice_reason_v156', { p_action: 'get', p_data: { request_id: r.id } });
    if (!current(r.id) || host.querySelector('[data-choice-v156]')) return;
    if (!s?.can_set && !s?.reason) return;
    if (!s.reason && skipped) return;
    const box = document.createElement('section');
    box.className = 'v156-box';
    box.dataset.choiceV156 = r.id;
    const draw = reason => {
      box.innerHTML = reason
        ? `<p class="small">Причина выбора: <b>${E(REASONS.find(x => x[0] === reason)?.[1] || '')}</b>. Остальные продавцы видят только её — без имён и цен.</p>${s.can_set ? '<div class="v156-acts"><button type="button" class="mini-link" data-choice-edit>Изменить</button></div>' : ''}`
        : `<b>Почему выбрали это предложение?</b><p class="small muted">Необязательно. Остальные продавцы увидят только причину — без имён, цен и условий.</p>
           <div class="v156-pick" role="group" aria-label="Причина выбора">${REASONS.map(([k, t]) => `<button type="button" data-choice-reason="${k}" aria-pressed="false">${t}</button>`).join('')}</div>
           <div class="v156-acts"><button type="button" class="mini-link" data-choice-skip>Пропустить</button></div>`;
    };
    draw(s.reason);
    box.addEventListener('click', async e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.matches('[data-choice-skip]')) {
        try {
          localStorage.setItem(skipKey(r.id), '1');
        } catch {
          /* без памяти */
        }
        box.remove();
        return;
      }
      if (b.matches('[data-choice-edit]')) {
        draw(null);
        return;
      }
      const reason = b.dataset.choiceReason;
      if (!reason) return;
      box.querySelectorAll('button').forEach(x => {
        x.disabled = true;
      });
      b.setAttribute('aria-pressed', 'true');
      try {
        await rpc('gimmi_choice_reason_v156', { p_action: 'set', p_data: { request_id: r.id, reason } });
        s.reason = reason;
        draw(reason);
        say('Спасибо! Причина сохранена');
      } catch (err) {
        box.querySelectorAll('button').forEach(x => {
          x.disabled = false;
        });
        b.setAttribute('aria-pressed', 'false');
        say('Не удалось сохранить: ' + (err?.message || 'нет связи'));
      }
    });
    place(host, box);
  }
  async function choiceSeller(r, host) {
    if (host.querySelector('[data-choice-v156]')) return;
    const rows = await rpc('gimmi_choice_reason_v156', { p_action: 'seller', p_data: { request_ids: [r.id] } });
    const row = (rows || []).find(x => x.request_id === r.id);
    if (!row || !current(r.id) || host.querySelector('[data-choice-v156]')) return;
    const box = document.createElement('section');
    box.className = 'v156-box';
    box.dataset.choiceV156 = r.id;
    box.innerHTML = `<b>Покупатель выбрал другое предложение</b><p class="small">${row.reason ? 'Покупатель отметил: выбрал ' + E(OUTCOME[row.reason] || 'другое предложение') + '.' : 'Причину покупатель не указал.'}</p><p class="small muted">Это обезличенный итог: данные другого продавца не раскрываются.</p>`;
    place(host, box);
  }

  /* ======================= AUD-060: нет предложений ======================= */
  const DAY = 86400000;
  /* Компактно: заголовок и «Позвать продавцов» в одной строке, под ними две кнопки пополам. После начала торгов
     условия желания менять нельзя (так решает база) — кнопок бюджета и города в этом случае нет. */
  const auctioned = id => typeof cachedAuction === 'function' && !['none', undefined].includes(cachedAuction(id)?.status);
  function noOfferActions(id, called, title = '') {
    const terms = auctioned(id)
      ? ''
      : `<div class="v156-nudge-terms" data-nudge-terms><button type="button" class="btn g-btn--s" data-nudge-act="budget">Поднять бюджет</button><button type="button" class="btn g-btn--s" data-nudge-act="city" aria-label="Расширить город или доставку">Расширить город</button></div>`;
    return `<div class="v156-nudge" data-nudge-v156="${E(id)}"><div class="v156-nudge-top">${title && `<b>${title}</b>`}<button type="button" class="g-btn g-btn--ghost g-btn--s" data-nudge-act="call"${called ? ' disabled' : ''}>${called ? 'Продавцов уже позвали' : 'Позвать продавцов'}</button></div>${terms}</div>`;
  }
  gimmiCore.hooks.on(
    'auction:shown',
    c => {
      if (c.state.status !== 'none')
        document.querySelectorAll(`[data-nudge-v156="${c.request.id}"] [data-nudge-terms]`).forEach(x => x.remove());
    },
    { module: 'market-v156' }
  );
  async function nudgeBox(r, host) {
    if (!on('no_offer_nudge') || host.querySelector('[data-nudge-box-v156]')) return;
    if (r.status !== 'open' || r.is_hidden || Date.now() - Date.parse(r.created_at) < DAY) return;
    if (list('offers').some(o => o.request_id === r.id) || gimmiCore.dealOf(r.id)) return;
    const s = await rpc('gimmi_no_offer_v156', { p_action: 'state', p_data: { request_id: r.id } });
    if (!current(r.id) || host.querySelector('[data-nudge-box-v156]') || Number(s?.offers) > 0 || !s?.enabled) return;
    const box = document.createElement('section');
    box.className = 'v156-box';
    box.dataset.nudgeBoxV156 = r.id;
    box.innerHTML = noOfferActions(r.id, s.called, 'Нет предложений');
    place(host, box);
  }
  async function nudge(act, id, button) {
    const r = list('requests').find(x => x.id === id);
    if (!UUID.test(String(id)) || !me()) return;
    if (act === 'budget' || act === 'city') {
      if (!r || typeof editableWish !== 'function' || !editableWish(r))
        return say('Изменить можно своё активное желание');
      openRequestEditor(id);
      setTimeout(() => {
        const form = document.querySelector('#modal form');
        if (!form) return;
        const field = act === 'budget' ? 'budget' : 'city';
        try {
          if (typeof focusWishFieldV53 === 'function') focusWishFieldV53(form, field);
          else form.elements[field]?.focus();
        } catch {
          /* поле найдёт пользователь */
        }
        if (act === 'city') say('Можно указать соседний город или написать в описании, что подойдёт доставка');
      }, 250);
      return;
    }
    if (act !== 'call') return;
    if (button) button.disabled = true;
    try {
      const res = await rpc('gimmi_no_offer_v156', { p_action: 'call', p_data: { request_id: id } });
      const n = Number(res?.sent) || 0;
      say(
        n
          ? `Позвали ${n} ${plural(n, 'продавца', 'продавцов', 'продавцов')}, подписанных на эту категорию`
          : 'Пока нет продавцов, подписанных на эту категорию и город. Попробуй расширить условия'
      );
      document.querySelectorAll(`[data-nudge-v156="${id}"] [data-nudge-act="call"]`).forEach(b => {
        b.disabled = true;
        b.textContent = 'Продавцов уже позвали';
      });
    } catch (err) {
      if (button) button.disabled = false;
      say(err?.message || 'Не удалось позвать продавцов. Проверь связь');
    }
  }
  document.addEventListener('click', e => {
    const b = e.target instanceof Element ? e.target.closest('[data-nudge-act]') : null;
    if (!b || b.disabled) return;
    const id = b.closest('[data-nudge-v156]')?.dataset.nudgeV156;
    if (!id) return;
    e.preventDefault();
    void nudge(b.dataset.nudgeAct, id, b);
  });
  // Развитие подсказок v32: в окне «Как получить больше подходящих вариантов» — те же три действия.
  if (typeof openWishTipsV32 === 'function' && !openWishTipsV32.v156) {
    const base = openWishTipsV32;
    openWishTipsV32 = function (id) {
      const out = base.apply(this, arguments);
      try {
        const r = list('requests').find(x => x.id === id),
          body = document.querySelector('#modal');
        if (
          r &&
          r.buyer_id === me() &&
          body &&
          on('no_offer_nudge') &&
          !body.querySelector('[data-nudge-v156]') &&
          r.status === 'open' &&
          !list('offers').some(o => o.request_id === id)
        ) {
          const p = body.querySelector('ul');
          if (p) p.insertAdjacentHTML('afterend', noOfferActions(id, false));
        }
      } catch {
        /* подсказки работают и без действий */
      }
      return out;
    };
    openWishTipsV32.v156 = true;
  }

  /* ======================= Карточка желания ======================= */
  const current = id => viewKey() === 'request:' + id;
  async function decorate(id) {
    const host = document.getElementById('modal'),
      r = list('requests').find(x => x.id === id);
    if (!host || !r || !me() || !current(id)) return;
    const tasks = [];
    const deal = gimmiCore.dealOf(id);
    if (r.buyer_id === me()) {
      if (deal) tasks.push(choiceBuyer(r, host));
      else tasks.push(nudgeBox(r, host));
    } else {
      tasks.push(buyerBadges(r, host));
      if (on('choice_reason') && list('offers').some(o => o.request_id === id && o.seller_id === me()))
        tasks.push(choiceSeller(r, host));
    }
    if (window.gimmiV156?.flags?.has('other_recipient'))
      tasks.push(gimmiCore.lazy('other-recipient-v164.js', () => window.gimmiRecipient)
        .then(m => m.show(id, host), e => gimmiCore.report('recipient_load', 'market-v156', e)));
    paintResponse();
    await Promise.allSettled(tasks);
  }

  /* ======================= AUD-063: оценка ГИММИ ======================= */
  /* Аудит 116, п. 686: опрос — строка в «Моих делах» под «Нужно сделать» и на экране завершённой сделки, а не окно поверх
     страницы. Шкала раскрывается по «Оценить», «×» откладывает до следующего срока. На главной, в чатах и на других экранах
     опроса нет. true — вопрос ждёт ответа (gimmi-v156.js спросит снова после перезагрузки). */
  let npsRow = null;
  const npsPlace = () => {
    const page = document.getElementById('activity'), box = npsRow?.box;
    const deal = document.querySelector('#overlay.show #dealFlowPanel[data-flow-stage="completed"] > .deal-next-v36');
    if (!npsRow) return;
    if (me() !== npsRow.actor) return npsRow.close();
    const tabs = page?.classList.contains('active') && page.querySelector('.activity-tabs-v34');
    if (deal) { if (deal.nextElementSibling !== box) deal.after(box); }
    else if (!tabs) box.remove();
    else if (tabs.previousElementSibling !== box) tabs.before(box); // «Нужно сделать» встаёт выше: tasks-list-v164.js
  };
  const NPS_ASK = '<div class="v156-nps-line"><b id="npsTitleV156">Порекомендуешь ГИММИ другу?</b><button type="button" class="btn ghost" data-nps-open>Оценить</button><button type="button" class="g-icon-btn" data-nps-later aria-label="Не сейчас" title="Не сейчас">×</button></div>';
  const NPS_FORM = `<div class="v156-nps-line"><b id="npsTitleV156">Порекомендуешь ГИММИ другу?</b><button type="button" class="g-icon-btn" data-nps-later aria-label="Не сейчас" title="Не сейчас">×</button></div>
      <p class="small muted">Оцени от 0 до 10. Ответ увидит только команда ГИММИ.</p>
      <div class="v156-scale" role="radiogroup" aria-label="Оценка от 0 до 10">${Array.from({ length: 11 }, (_, i) => `<button type="button" role="radio" aria-checked="false" data-nps-score="${i}">${i}</button>`).join('')}</div>
      <div class="v156-ends"><span>Точно нет</span><span>Обязательно</span></div>
      <label class="small">Что нам улучшить? <span class="muted">(необязательно)</span><textarea class="field" maxlength="1000" data-nps-text placeholder="Например, чего не хватило"></textarea></label>
      <button type="button" class="btn" data-nps-send disabled>Отправить</button>`;
  async function nps() {
    const actor = me();
    if (!actor || !on('nps_after_deal')) return false;
    if (npsRow?.actor === actor) return true;
    const s = await rpc('gimmi_nps_v156', { p_action: 'state', p_data: {} });
    if (!s?.ask || me() !== actor || npsRow) return !!npsRow;
    const box = document.createElement('section');
    box.className = 'v156-nps';
    box.setAttribute('aria-labelledby', 'npsTitleV156');
    box.dataset.npsV156 = '';
    box.innerHTML = NPS_ASK;
    let score = null,
      busy = false;
    const off = gimmiCore.dom.on(npsPlace, { attributes: ['class'] });
    const close = () => {
      off();
      box.remove();
      npsRow = null;
    };
    const finish = async (action, data) => {
      if (busy) return;
      busy = true;
      try {
        await rpc('gimmi_nps_v156', { p_action: action, p_data: { deal_id: s.deal_id, ...data } });
        if (action === 'answer') say('Спасибо за оценку!');
        close();
      } catch (err) {
        busy = false;
        if (action === 'dismiss') close();
        else say('Не удалось отправить: ' + (err?.message || 'нет связи'));
      }
    };
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.matches('[data-nps-open]')) {
        box.innerHTML = NPS_FORM;
        box.querySelector('[data-nps-score]').focus({ preventScroll: true });
      } else if (b.dataset.npsScore !== undefined) {
        score = Number(b.dataset.npsScore);
        box.querySelectorAll('[data-nps-score]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
        box.querySelector('[data-nps-send]').disabled = false;
      } else if (b.matches('[data-nps-send]') && score !== null)
        void finish('answer', { score, comment: box.querySelector('[data-nps-text]').value.trim().slice(0, 1000) });
      else if (b.matches('[data-nps-later]')) void finish('dismiss', {});
    });
    npsRow = { actor, box, close };
    npsPlace();
    return true;
  }

  window.gimmiMarketV156 = {
    decorate,
    paintResponse,
    hashPhoto,
    nps,
    nudge,
    replyText,
    dhashOfGray,
    grayGrid9x8,
    hamming
  };
})();
