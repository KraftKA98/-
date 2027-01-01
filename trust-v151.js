/* ГИММИ 151 (CL-004) — единая объяснимая система доверия к продавцам.
   Показатель и все факторы считает сервер (gimmi_trust_v151 / gimmi_trust_many_v151); клиент только показывает.
   1) Профиль продавца: блок «Доверие» под шапкой — уровень, оценка, проверки и раскладка факторов с подсказками.
   2) Карточки предложений: компактный значок уровня рядом с рейтингом; по нажатию — раскладка прямо в карточке.
   Наружу приходят только агрегаты: телефон, почта и ИНН — булевыми признаками. */
(() => {
  'use strict';
  if (window.gimmiTrustV151) return;
  const E = v =>
    typeof esc === 'function'
      ? esc(v)
      : String(v ?? '').replace(
          /[&<>"']/g,
          c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
        );
  const ready = () => typeof db !== 'undefined' && !!db;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const TTL = 300000;
  const LEVELS = {
    high: { short: 'Высокое доверие', tone: 'high' },
    good: { short: 'Хорошее доверие', tone: 'good' },
    basic: { short: 'Базовое доверие', tone: 'basic' },
    insufficient: { short: 'Новый продавец', tone: 'none' },
    warning: { short: 'Есть предупреждения', tone: 'warn' }
  };
  const GROUPS = [
    ['verify', 'Проверки'],
    ['history', 'История на ГИММИ'],
    ['risk', 'Нарушения']
  ];
  const SHIELD =
    '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.8 3.2 4.6v4.6c0 4.3 2.9 7.6 6.8 9 3.9-1.4 6.8-4.7 6.8-9V4.6z" fill="currentColor" opacity=".16"/><path d="M10 1.8 3.2 4.6v4.6c0 4.3 2.9 7.6 6.8 9 3.9-1.4 6.8-4.7 6.8-9V4.6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path class="trust-mark-v151" d="m6.8 10 2.2 2.2 4.3-4.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const full = new Map(),
    light = new Map(),
    pendingFull = new Map();
  const fresh = e => e && Date.now() - e.at < TTL;

  async function loadFull(id, force = false) {
    const c = full.get(id);
    if (!force && fresh(c)) return c.data;
    if (pendingFull.has(id)) return pendingFull.get(id);
    const p = (async () => {
      try {
        const { data, error } = await db.rpc('gimmi_trust_v151', { p_seller: id });
        if (error) throw error;
        if (!data || data.seller_id !== id) throw Error('bad');
        full.set(id, { at: Date.now(), data });
        light.set(id, { at: Date.now(), data: { level: data.level, label: data.label, score: data.score } });
        return data;
      } finally {
        pendingFull.delete(id);
      }
    })();
    pendingFull.set(id, p);
    return p;
  }

  /* ---------- Разметка ---------- */
  const pct = (p, w) => (w > 0 ? Math.max(0, Math.min(100, Math.round((p / w) * 100))) : 0);
  const num = v => String(v).replace('.', ',');
  function stateIcon(f) {
    if (f.ok === true) return '<span class="tf-state-v151 ok" aria-label="Учтено положительно">✓</span>';
    if (f.ok === false) return '<span class="tf-state-v151 no" aria-label="Не выполнено">!</span>';
    return '<span class="tf-state-v151 na" aria-label="Нет данных">–</span>';
  }
  function factorRow(f) {
    const w = Number(f.weight) || 0,
      p = Number(f.points) || 0;
    const contrib =
      f.group === 'risk'
        ? p < 0
          ? `<span class="tf-pts-v151 minus">${num(p)}</span>`
          : '<span class="tf-pts-v151">0</span>'
        : f.counted
          ? `<span class="tf-pts-v151">${num(p)} из ${w}</span>`
          : '<span class="tf-pts-v151 muted">не учтено</span>';
    const bar =
      f.group === 'risk' || !f.counted
        ? ''
        : `<span class="tf-bar-v151" aria-hidden="true"><i style="width:${pct(p, w)}%"></i></span>`;
    return `<li class="tf-row-v151 ${f.ok === false ? 'is-off' : ''}"><div class="tf-head-v151">${stateIcon(f)}<b>${E(f.label)}</b><span class="tf-val-v151">${E(f.value)}</span></div>${bar}<div class="tf-foot-v151"><span class="tf-hint-v151">${E(f.hint)}</span>${contrib}</div></li>`;
  }
  function meter(d) {
    if (d.score === null || d.score === undefined)
      return `<div class="trust-meter-v151 empty" aria-hidden="true">${[0, 1, 2, 3, 4].map(() => '<i></i>').join('')}</div>`;
    const s = Number(d.score);
    return `<div class="trust-meter-v151" role="img" aria-label="Оценка ${s} из 100">${[20, 40, 60, 80, 100].map(t => `<i class="${s >= t - 10 ? 'on' : ''}"></i>`).join('')}</div>`;
  }
  function verifyChips(d) {
    return (d.factors || [])
      .filter(f => f.group === 'verify')
      .map(
        f =>
          `<span class="trust-check-v151 ${f.ok === true ? 'ok' : f.ok === false ? 'no' : 'na'}">${f.ok === true ? '✓' : f.ok === false ? '○' : '–'} ${E(f.label)}</span>`
      )
      .join('');
  }
  function breakdown(d) {
    const groups = GROUPS.map(([g, title]) => {
      const rows = (d.factors || []).filter(f => f.group === g);
      if (!rows.length) return '';
      return `<h4 class="tf-group-v151">${E(title)}</h4><ul class="tf-list-v151">${rows.map(factorRow).join('')}</ul>`;
    }).join('');
    const sig =
      d.level === 'insufficient'
        ? `<p class="small muted">Сигналов истории: ${Number(d.signals) || 0} из ${Number(d.signals_needed) || 3} нужных для оценки. Сигналы — сделки с разными покупателями (до 2), отзывы, скорость ответа, проверка фото и аккаунт старше 3 месяцев.</p>`
        : '';
    const when =
      d.computed_at && !Number.isNaN(Date.parse(d.computed_at))
        ? new Date(d.computed_at).toLocaleString('ru-RU', {
            day: 'numeric',
            month: 'long',
            hour: '2-digit',
            minute: '2-digit'
          })
        : '';
    return `${sig}${groups}<p class="trust-note-v151">Оценка считается на сервере ГИММИ по сделкам, отзывам и проверкам — изменить её со стороны браузера нельзя. Повторные сделки с одним покупателем, слишком быстрые сделки и отзывы без завершённой сделки почти не влияют.${when ? ' Обновлено ' + E(when) + '.' : ''}</p>`;
  }
  function warnings(d) {
    const list = Array.isArray(d.warnings) ? d.warnings : [];
    if (!list.length) return '';
    return `<div class="trust-warn-v151" role="note"><b>Обрати внимание</b><ul>${list.map(w => `<li>${E(w.text)}</li>`).join('')}</ul></div>`;
  }
  function card(d, { own = false, compact = false } = {}) {
    const lv = LEVELS[d.level] || LEVELS.insufficient;
    const score =
      d.score === null || d.score === undefined
        ? ''
        : `<span class="trust-score-v151"><b>${Number(d.score)}</b><small>/100</small></span>`;
    const ownHint = own
      ? '<p class="small muted trust-own-v151">Это видят покупатели. Подсказки в каждом факторе — как поднять доверие.</p>'
      : '';
    return `<div class="trust-top-v151 tone-${lv.tone}"><span class="trust-shield-v151">${SHIELD}</span><div class="trust-title-v151"><span class="small muted">Доверие к продавцу</span><strong>${E(d.label || lv.short)}</strong></div>${score}</div>${meter(d)}<p class="trust-explain-v151">${E(d.explain || '')}</p>${warnings(d)}<div class="trust-checks-v151" aria-label="Проверки">${verifyChips(d)}</div>${ownHint}${compact ? breakdown(d) : `<details class="trust-more-v151"><summary>Из чего складывается доверие</summary>${breakdown(d)}</details>`}`;
  }

  /* ---------- 1. Профиль продавца ---------- */
  function viewKey() {
    try {
      return String(viewCurrentV50?.key || '');
    } catch {
      return '';
    }
  }
  let profileTimer = 0;
  function mountProfile() {
    const key = viewKey();
    if (!key.startsWith('seller:')) return;
    const id = key.slice(7),
      modalBox = document.getElementById('modal');
    if (!modalBox || !UUID.test(id)) return;
    const hero = modalBox.querySelector('.seller-hero-v46');
    if (!hero) return;
    let host = modalBox.querySelector('[data-trust-v151]');
    if (host && host.dataset.trustV151 === id) return;
    host?.remove();
    host = document.createElement('section');
    host.className = 'trust-v151';
    host.dataset.trustV151 = id;
    host.setAttribute('aria-label', 'Доверие к продавцу');
    host.setAttribute('aria-busy', 'true');
    host.innerHTML =
      '<div class="trust-skel-v151" aria-hidden="true"><i></i><i></i><i></i></div><span class="sr-only-v151">Загружаем показатель доверия…</span>';
    hero.after(host);
    const viewer = typeof user !== 'undefined' && user ? user.id : null;
    loadFull(id).then(
      d => {
        if (!host.isConnected) return;
        host.removeAttribute('aria-busy');
        host.dataset.ready = '1';
        host.innerHTML = card(d, { own: viewer === id });
      },
      () => {
        if (host.isConnected) {
          host.removeAttribute('aria-busy');
          host.innerHTML =
            '<p class="small muted">Показатель доверия временно недоступен. Отзывы и проверки ниже актуальны.</p>';
        }
      }
    );
  }
  function scheduleProfile() {
    if (profileTimer) return;
    profileTimer = setTimeout(() => {
      profileTimer = 0;
      try {
        mountProfile();
      } catch {
        /* блок необязателен */
      }
    }, 60);
  }

  /* ---------- 2. Значки в карточках предложений ---------- */
  const waiting = new Set(),
    backoff = new Map();
  let badgeTimer = 0,
    busy = false;
  function chip(id) {
    const e = light.get(id),
      d = e?.data;
    if (!d) return null;
    const lv = LEVELS[d.level] || LEVELS.insufficient;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'trust-chip-v151 tone-' + lv.tone;
    b.dataset.trustChipV151 = id;
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute(
      'aria-label',
      `Доверие к продавцу: ${d.label}${d.score !== null && d.score !== undefined ? ', ' + d.score + ' из 100' : ''}. Показать, из чего складывается`
    );
    // ГИММИ 158 (AUDIT-088): у нового продавца вместо оценки — то, что уже известно хорошего (сервер отдаёт facts).
    // 164.3.80 (п. 283): простые признаки — у каждого продавца, не только у нового.
    const facts = Array.isArray(d.facts) ? d.facts.filter(x => typeof x === 'string').slice(0, 3) : [];
    b.innerHTML = `${SHIELD}<span>${E(lv.short)}</span>${d.score !== null && d.score !== undefined ? `<b>${Number(d.score)}</b>` : ''}${facts.length ? `<small class="trust-facts-v158">${facts.map(x => E(x).replace(/(\d) /g, '$1\u00a0')).join(' · ')}</small>` : ''}`;
    return b;
  }
  function paintBadges() {
    for (const node of document.querySelectorAll('[data-offer-rating]')) {
      const id = String(node.dataset.offerRating || '').toLowerCase();
      if (!UUID.test(id)) continue;
      const next = node.nextElementSibling;
      if (next?.dataset?.trustChipV151 === id) continue;
      if (next?.dataset?.trustChipV151) next.remove();
      if (!fresh(light.get(id))) {
        if (!(backoff.get(id) > Date.now())) waiting.add(id);
        if (!light.has(id)) continue;
      }
      const b = chip(id);
      if (b) node.after(b);
    }
    if (waiting.size && !busy) void askLight();
  }
  async function askLight() {
    if (!ready()) return;
    // 164.3.62: перерисовка во время запроса снова ставила тех же продавцов в очередь, и после ответа
    // уходил второй одинаковый запрос (card_requests_v158). Уже полученных — убираем из очереди.
    for (const id of waiting) if (fresh(light.get(id))) waiting.delete(id);
    if (!waiting.size) return;
    busy = true;
    const ids = [...waiting].slice(0, 50);
    ids.forEach(id => waiting.delete(id));
    try {
      const { data, error } = await db.rpc('gimmi_trust_many_v151', { p_ids: ids });
      if (error) throw error;
      for (const id of ids) {
        const d = data?.[id];
        light.set(id, { at: Date.now(), data: d && d.level ? d : null });
      }
    } catch {
      /* значок необязателен: повторим через минуту */ ids.forEach(id => backoff.set(id, Date.now() + 60000));
    }
    busy = false;
    for (const id of ids)
      document.querySelectorAll(`[data-trust-chip-v151="${id}"]`).forEach(n => {
        const fresh2 = chip(id);
        if (fresh2 && n.innerHTML !== fresh2.innerHTML) {
          n.className = fresh2.className;
          n.innerHTML = fresh2.innerHTML;
          n.setAttribute('aria-label', fresh2.getAttribute('aria-label'));
        }
      });
    scheduleBadges();
  }
  function scheduleBadges() {
    if (badgeTimer) return;
    badgeTimer = setTimeout(() => {
      badgeTimer = 0;
      try {
        paintBadges();
      } catch {
        /* значок необязателен */
      }
    }, 150);
  }

  async function togglePop(button) {
    const id = button.dataset.trustChipV151;
    const open = button.getAttribute('aria-expanded') === 'true';
    let pop = button.nextElementSibling?.matches?.('.trust-pop-v151') ? button.nextElementSibling : null;
    if (open) {
      button.setAttribute('aria-expanded', 'false');
      pop?.remove();
      return;
    }
    button.setAttribute('aria-expanded', 'true');
    if (!pop) {
      pop = document.createElement('div');
      pop.className = 'trust-pop-v151';
      pop.id = 'trustPop' + id.slice(0, 8) + Math.random().toString(36).slice(2, 6);
      button.after(pop);
      button.setAttribute('aria-controls', pop.id);
    }
    pop.setAttribute('aria-busy', 'true');
    pop.innerHTML = '<div class="trust-skel-v151" aria-hidden="true"><i></i><i></i></div>';
    try {
      const d = await loadFull(id);
      if (!pop.isConnected) return;
      pop.removeAttribute('aria-busy');
      pop.innerHTML = `${card(d, { compact: true })}<div class="trust-pop-actions-v151"><button type="button" class="mini-link" data-trust-profile-v151="${E(id)}">Профиль и отзывы продавца →</button><button type="button" class="mini-link" data-trust-close-v151>Свернуть</button></div>`;
    } catch {
      if (pop.isConnected) {
        pop.removeAttribute('aria-busy');
        pop.innerHTML = '<p class="small muted">Не удалось загрузить подробности. Попробуй позже.</p>';
      }
    }
  }
  document.addEventListener('click', event => {
    const t = event.target instanceof Element ? event.target : null;
    if (!t) return;
    const b = t.closest('[data-trust-chip-v151]');
    if (b) {
      event.preventDefault();
      void togglePop(b);
      return;
    }
    const p = t.closest('[data-trust-profile-v151]');
    if (p && typeof showSeller === 'function') {
      showSeller(p.dataset.trustProfileV151);
      return;
    }
    const c = t.closest('[data-trust-close-v151]');
    if (c) {
      const pop = c.closest('.trust-pop-v151'),
        btn = pop?.previousElementSibling;
      pop?.remove();
      if (btn?.dataset?.trustChipV151) {
        btn.setAttribute('aria-expanded', 'false');
        btn.focus();
      }
    }
  });

  /* ---------- Подключение ---------- */
  if (typeof showSeller === 'function' && !showSeller.trustV151) {
    const base = showSeller;
    showSeller = function () {
      const r = base.apply(this, arguments);
      Promise.resolve(r).then(scheduleProfile, () => {});
      return r;
    };
    showSeller.trustV151 = true;
  }
  window.gimmiTrustV151 = {
    loadFull,
    card,
    light,
    refresh: () => {
      scheduleBadges();
      scheduleProfile();
    }
  };
  const start = () => {
    gimmiCore.dom.on(() => {
      scheduleBadges();
      if (viewKey().startsWith('seller:')) scheduleProfile();
    }, { match: '[data-offer-rating],.seller-hero-v46' });
    scheduleBadges();
  };
  if (document.body) start();
  else addEventListener('DOMContentLoaded', start);
})();
