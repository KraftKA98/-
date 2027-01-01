/* ГИММИ 151 (CL-024) — аналитика активности желания.
   Автору: воронка «увидели → открыли → проявили интерес → предложили», вопросы, обезличенные причины отказа продавцов
   и рекомендации на основе реальных данных (gimmi_wish_insight_v151). Пусто — честное «Пока нет данных».
   Продавцу: одна кнопка «Не буду предлагать — почему?» с выбором причины (gimmi_wish_decline_v151); автор никогда не видит, кто отказался.
   Учёт событий (gimmi_wish_track_v151 / _many_v151): только вошедшие, не автор; каждое событие засчитывается один раз — это гарантирует база.
   Гости здесь не учитываются (их обезличенные открытия по-прежнему считает модуль v143 и показываются отдельной строкой). */
(() => {
  'use strict';
  if (window.gimmiInsightV151) return;
  const E = v =>
    typeof esc === 'function'
      ? esc(v)
      : String(v ?? '').replace(
          /[&<>"']/g,
          c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
        );
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const ready = () => typeof db !== 'undefined' && !!db;
  const rows = () => (typeof requests !== 'undefined' && Array.isArray(requests) ? requests : []);
  const findReq = id => rows().find(r => r.id === id);
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const form = (n, one, few, many) => {
    const a = n % 10,
      b = n % 100;
    return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  };
  const REASONS = [
    ['budget', 'Бюджет ниже рыночного'],
    ['absent', 'Товар отсутствует'],
    ['info', 'Недостаточно информации'],
    ['location', 'Не подходит местоположение'],
    ['terms', 'Не подходят условия покупки'],
    ['other', 'Другая причина']
  ];
  const reasonLabel = k => (REASONS.find(x => x[0] === k) || [k, 'Причина'])[1];
  function viewKey() {
    try {
      return String(viewCurrentV50?.key || '');
    } catch {
      return '';
    }
  }
  const say = t => {
    if (typeof toast === 'function') toast(t);
  };

  /* ---------- Учёт событий ---------- */
  const sent = new Set();
  function eligible(id) {
    const r = findReq(id);
    return !!me() && UUID.test(id) && (!r || (r.buyer_id !== me() && r.status === 'open' && !r.is_hidden));
  }
  function track(id, kind) {
    if (!ready() || !eligible(id)) return;
    const key = me() + ':' + kind + ':' + id;
    if (sent.has(key)) return;
    sent.add(key);
    db.rpc('gimmi_wish_track_v151', { p_request: id, p_kind: kind }).then(
      ({ error }) => {
        if (error) sent.delete(key);
      },
      () => sent.delete(key)
    );
  }
  const queue = new Set();
  let flushTimer = 0;
  function flush() {
    flushTimer = 0;
    if (!ready() || !me() || !queue.size) return;
    const ids = [...queue].slice(0, 50);
    ids.forEach(id => queue.delete(id));
    const actor = me();
    db.rpc('gimmi_wish_track_many_v151', { p_ids: ids, p_kind: 'impression' }).then(
      ({ error }) => {
        if (error) ids.forEach(id => sent.delete(actor + ':impression:' + id));
      },
      () => ids.forEach(id => sent.delete(actor + ':impression:' + id))
    );
    if (queue.size) flushTimer = setTimeout(flush, 1500);
  }
  function impression(id) {
    if (!eligible(id)) return;
    const key = me() + ':impression:' + id;
    if (sent.has(key)) return;
    sent.add(key);
    queue.add(id);
    if (!flushTimer) flushTimer = setTimeout(flush, 1500);
  }
  const seenCards = new WeakSet();
  const io =
    'IntersectionObserver' in window
      ? new IntersectionObserver(
          entries => {
            for (const e of entries)
              if (e.isIntersecting && e.intersectionRatio >= 0.5) {
                const id = e.target.dataset.wishId;
                io.unobserve(e.target);
                if (id) impression(id);
              }
          },
          { threshold: [0.5] }
        )
      : null;
  function observeCards() {
    if (!io || !me()) return;
    for (const card of document.querySelectorAll('.wish-card[data-wish-id]')) {
      if (seenCards.has(card)) continue;
      seenCards.add(card);
      io.observe(card);
    }
  }

  /* ---------- Воронка для автора ---------- */
  const cache = new Map();
  async function loadInsight(id, force) {
    const c = cache.get(id);
    if (!force && c && Date.now() - c.at < 60000 && c.who === me()) return c.data;
    const { data, error } = await db.rpc('gimmi_wish_insight_v151', { p_request: id });
    if (error) throw error;
    cache.set(id, { at: Date.now(), data, who: me() });
    document.dispatchEvent(new Event('gimmi:states')); // рамка своего желания показывает те же числа (п. 778)
    return data;
  }
  window.gimmiInsight = { get: id => (cache.get(id)?.who === me() ? cache.get(id).data : null) };
  const pctOf = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
  function funnelMarkup(d) {
    const s = d.stages || {},
      seen = Number(s.seen) || 0,
      opened = Number(s.opened) || 0,
      interested = Number(s.interested) || 0,
      offered = Number(s.offered) || 0,
      asked = Number(s.asked) || 0;
    const visitors = Number(d.visitors) || 0,
      dec = d.declines || {},
      total = Number(dec.total) || 0,
      recs = Array.isArray(d.recommendations) ? d.recommendations : [];
    if (!seen && !total) {
      const extra = visitors
        ? `<div class="insight-side-v151"><span><b>${visitors}</b> ${form(visitors, 'уникальный посетитель', 'уникальных посетителя', 'уникальных посетителей')} всего, с гостями</span></div>`
        : '';
      return `<div class="insight-empty-v151"><span class="insight-empty-ic-v151" aria-hidden="true">◔</span><div><b>Пока нет данных</b><p>Как только продавцы увидят карточку желания в ленте или откроют его, здесь появится воронка: сколько увидели, открыли, заинтересовались и предложили.</p></div></div>${extra}${recsMarkup(recs)}`;
    }
    const steps = [
      { key: 'seen', label: 'Увидели', n: seen, note: 'карточку в ленте или само желание' },
      { key: 'opened', label: 'Открыли', n: opened, prev: seen, of: 'от увидевших' },
      {
        key: 'interested',
        label: 'Проявили интерес',
        n: interested,
        prev: opened,
        of: 'от открывших',
        note: 'сохранили, нажали «Предложить» или задали вопрос'
      },
      { key: 'offered', label: 'Отправили предложение', n: offered, prev: interested, of: 'от заинтересованных' }
    ];
    const max = Math.max(seen, 1);
    const list = steps
      .map((st, i) => {
        const w = st.n ? Math.max(6, Math.round((st.n / max) * 100)) : 0;
        const conv =
          st.prev !== undefined
            ? st.prev
              ? `<span class="fn-conv-v151">${pctOf(st.n, st.prev)}% ${E(st.of)}</span>`
              : ''
            : '';
        return `<li class="fn-step-v151" style="--i:${i}"><div class="fn-row-v151"><span class="fn-label-v151">${E(st.label)}</span><b class="fn-num-v151">${st.n}</b></div><span class="fn-track-v151" aria-hidden="true"><i style="width:${w}%"></i></span>${conv || st.note ? `<div class="fn-sub-v151">${conv}${st.note ? `<span>${E(st.note)}</span>` : ''}</div>` : ''}</li>`;
      })
      .join('');
    const side = `<div class="insight-side-v151"><span>Вопросы от продавцов: <b>${asked}</b></span>${visitors ? `<span><b>${visitors}</b> ${form(visitors, 'уникальный посетитель', 'уникальных посетителя', 'уникальных посетителей')} всего, с гостями</span>` : ''}</div>`;
    return `<ol class="funnel-v151" aria-label="Воронка: ${seen} увидели, ${opened} открыли, ${interested} проявили интерес, ${offered} отправили предложение">${list}</ol>${side}${declinesMarkup(dec)}${recsMarkup(recs)}`;
  }
  function declinesMarkup(dec) {
    const total = Number(dec.total) || 0;
    if (!total) return '';
    const head = `<h4 class="insight-h-v151">Почему продавцы не предлагают</h4>`;
    if (!dec.by)
      return `${head}<p class="insight-muted-v151">${total} ${form(total, 'продавец указал', 'продавца указали', 'продавцов указали')} причину. Разбивка появится, когда причин станет хотя бы две — так никого нельзя вычислить.</p>`;
    const items = REASONS.map(([k, label]) => [label, Number(dec.by[k]) || 0])
      .filter(x => x[1] > 0)
      .sort((a, b) => b[1] - a[1]);
    return `${head}<ul class="reasons-v151">${items.map(([label, n]) => `<li><span>${E(label)}</span><span class="rs-track-v151" aria-hidden="true"><i style="width:${Math.round((n / total) * 100)}%"></i></span><b>${n}</b></li>`).join('')}</ul><p class="insight-muted-v151">Всего причин: ${total}. Кто именно ответил, не показывается никому.</p>`;
  }
  function recsMarkup(recs) {
    if (!recs.length) return '';
    return `<h4 class="insight-h-v151">Что можно улучшить</h4><ul class="recs-v151">${recs.map(r => `<li><b>${E(r.title)}</b><span>${E(r.text)}</span></li>`).join('')}</ul>`;
  }
  async function mountFunnel(id) {
    const tools = document.getElementById('wishToolsV33');
    if (!tools || tools.dataset.requestId !== id) return;
    let host = document.querySelector('[data-insight-v151]');
    if (host && host.dataset.insightV151 === id && host.isConnected) return;
    host?.remove();
    host = document.createElement('section');
    host.className = 'insight-v151';
    host.dataset.insightV151 = id;
    host.dataset.foldV164 = '';
    host.setAttribute('aria-labelledby', 'insightTitleV151');
    host.innerHTML = `<button type="button" class="fold-v164" data-action="fold164" aria-expanded="false"><b>Активность желания</b><span>просмотры</span></button><div class="insight-head-v151"><h3 id="insightTitleV151">Активность желания</h3><button type="button" class="insight-refresh-v151" data-insight-refresh-v151 aria-label="Обновить статистику" title="Обновить">${uiIcon('refresh', 'only')}</button></div><div class="insight-body-v151" aria-busy="true"><div class="trust-skel-v151" aria-hidden="true"><i></i><i></i><i></i></div></div><p class="insight-foot-v151">Каждый продавец учитывается один раз на каждом шаге. Мы не показываем, кто смотрел или отказался. О новых предложениях сообщим в колокольчике и на телефоне. <gimmi-push-hint></gimmi-push-hint></p>`;
    tools.after(host);
    await paintFunnel(host, id, false);
  }
  async function paintFunnel(host, id, force) {
    const body = host.querySelector('.insight-body-v151'),
      actor = me();
    body.setAttribute('aria-busy', 'true');
    try {
      const d = await loadInsight(id, force);
      if (!host.isConnected || me() !== actor) return;
      body.innerHTML = funnelMarkup(d);
      host.dataset.ready = '1';
    } catch {
      if (host.isConnected)
        body.innerHTML = '<p class="insight-muted-v151">Статистика временно недоступна. Попробуй обновить позже.</p>';
    } finally {
      body.removeAttribute('aria-busy');
    }
  }

  /* ---------- Кнопка причины для продавца ---------- */
  const declineState = new Map(),
    declineOff = new Set();
  function declineMarkup(id, reason, expanded) {
    const chips = REASONS.map(
      ([k, label]) =>
        `<button type="button" role="radio" aria-checked="${reason === k}" class="dr-chip-v151" data-decline-pick-v151="${k}">${E(label)}</button>`
    ).join('');
    const status = reason
      ? `<p class="decline-status-v151"><span aria-hidden="true">✓</span> Причина отмечена: <b>${E(reasonLabel(reason))}</b></p>`
      : '';
    return `<div class="decline-row-v151"><div><b>${reason ? 'Спасибо, автор увидит общую статистику' : 'Не будешь предлагать?'}</b><span>${reason ? 'Без твоего имени — только число причин.' : 'Подскажи автору причину одним нажатием — анонимно.'}</span></div><button type="button" class="btn ghost decline-toggle-v151" data-decline-toggle-v151 aria-expanded="${expanded}" aria-controls="declinePickV151">${reason ? 'Изменить' : 'Указать причину'}</button></div>${status}<div id="declinePickV151" class="decline-pick-v151" role="radiogroup" aria-label="Причина, по которой нет предложения" ${expanded ? '' : 'hidden'}>${chips}${reason ? '<button type="button" class="mini-link" data-decline-pick-v151="none">Убрать причину</button>' : ''}</div>`;
  }
  async function mountDecline(id) {
    const r = findReq(id);
    if (!r || !me() || r.buyer_id === me() || r.status !== 'open' || r.is_hidden) return;
    if (typeof myOfferForRequest === 'function' && myOfferForRequest(id)) return;
    if (declineOff.has(me() + ':' + id)) return;
    const anchor = document.querySelector('#modal .wish-offers-v132');
    if (!anchor) return;
    let host = document.querySelector('[data-decline-v151]');
    if (host && host.dataset.declineV151 === id) return;
    host?.remove();
    host = document.createElement('section');
    host.className = 'decline-v151';
    host.dataset.declineV151 = id;
    host.hidden = true;
    host.setAttribute('aria-label', 'Причина отсутствия предложения');
    anchor.before(host);
    const actor = me();
    try {
      const { data, error } = await db.rpc('gimmi_wish_decline_v151', { p_request: id, p_reason: null });
      if (error) throw error;
      if (!host.isConnected || me() !== actor) return;
      if (!data?.available) {
        declineOff.add(actor + ':' + id);
        host.remove();
        return;
      }
      declineState.set(id, data.reason || null);
      host.innerHTML = declineMarkup(id, data.reason || null, false);
      host.hidden = false;
    } catch {
      declineOff.add(actor + ':' + id);
      host.remove();
    }
  }
  async function pickDecline(button) {
    const host = button.closest('[data-decline-v151]');
    if (!host || button.disabled) return;
    const id = host.dataset.declineV151,
      reason = button.dataset.declinePickV151,
      actor = me();
    host.querySelectorAll('button').forEach(b => {
      b.disabled = true;
    });
    try {
      const { data, error } = await db.rpc('gimmi_wish_decline_v151', { p_request: id, p_reason: reason });
      if (error) throw error;
      if (me() !== actor || !host.isConnected) return;
      declineState.set(id, data?.reason || null);
      host.innerHTML = declineMarkup(id, data?.reason || null, false);
      host.querySelector('[data-decline-toggle-v151]')?.focus();
      say(reason === 'none' ? 'Причина убрана' : 'Спасибо! Автор увидит только общее число причин');
    } catch (e) {
      say(e?.message || 'Не удалось сохранить причину');
      host.querySelectorAll('button').forEach(b => {
        b.disabled = false;
      });
    }
  }

  /* ---------- Подключение ---------- */
  document.addEventListener('click', event => {
    const t = event.target instanceof Element ? event.target : null;
    if (!t) return;
    const tog = t.closest('[data-decline-toggle-v151]');
    if (tog) {
      const pick = tog.closest('[data-decline-v151]')?.querySelector('.decline-pick-v151');
      const open = tog.getAttribute('aria-expanded') !== 'true';
      tog.setAttribute('aria-expanded', String(open));
      if (pick) {
        pick.hidden = !open;
        if (open) pick.querySelector('[aria-checked="true"], button')?.focus();
      }
      return;
    }
    const pick = t.closest('[data-decline-pick-v151]');
    if (pick) {
      void pickDecline(pick);
      return;
    }
    const ref = t.closest('[data-insight-refresh-v151]');
    if (ref) {
      const host = ref.closest('[data-insight-v151]');
      if (host) {
        ref.disabled = true;
        paintFunnel(host, host.dataset.insightV151, true).finally(() => {
          ref.disabled = false;
        });
      }
    }
  });
  // Стрелки внутри группы причин (как у радиокнопок).
  document.addEventListener('keydown', event => {
    const t = event.target instanceof Element ? event.target.closest('.dr-chip-v151') : null;
    if (!t || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
    const all = [...t.parentElement.querySelectorAll('.dr-chip-v151')],
      i = all.indexOf(t),
      d = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1;
    all[(i + d + all.length) % all.length].focus();
    event.preventDefault();
  });

  let viewTimer = 0;
  function onView() {
    if (viewTimer) return;
    viewTimer = setTimeout(() => {
      viewTimer = 0;
      observeCards();
      const key = viewKey();
      if (!key.startsWith('request:') || !ready()) return;
      const id = key.slice(8),
        r = findReq(id);
      if (!r || !me()) return;
      if (r.buyer_id === me()) void mountFunnel(id);
      else void mountDecline(id);
    }, 120);
  }
  /* ГИММИ 159 (AUDIT-023): подписчик хука вместо обёртки showRequest. */
  gimmiCore.hooks.on(
    'request:shown',
    ({ id }) => {
      try {
        if (typeof id === 'string') track(id, 'open');
      } catch {
        /* учёт необязателен */
      }
      onView();
    },
    { order: 180, module: 'insight-v151' }
  );
  /* ГИММИ 159 (AUDIT-023): подписчик offer:open вместо обёртки openOffer. */
  gimmiCore.hooks.on(
    'offer:open',
    ({ id }) => {
      if (typeof id === 'string') track(id, 'interest');
    },
    { order: 180, module: 'insight-v151' }
  );
  if (typeof socialToggleFavorite === 'function' && !socialToggleFavorite.insightV151) {
    const base = socialToggleFavorite;
    socialToggleFavorite = function (id) {
      try {
        if (typeof id === 'string' && typeof favorites !== 'undefined' && !favorites.has(id)) track(id, 'interest');
      } catch {
        /* учёт необязателен */
      }
      return base.apply(this, arguments);
    };
    socialToggleFavorite.insightV151 = true;
  }
  window.gimmiInsightV151 = { track, refresh: onView };
  const start = () => {
    gimmiCore.dom.on(onView, { match: '.wish-card[data-wish-id],#wishToolsV33,.wish-offers-v132' });
    onView();
  };
  if (document.body) start();
  else addEventListener('DOMContentLoaded', start);
})();
