/* ГИММИ 151 · «Созвездия» — экраны (загружаются по требованию из stars-v151.js).
   Страница созвездия: точки-участники, статус, лестница цен, таймер, присоединение и выход, подтверждение сделки.
   Для продавца: обезличенный коллективный спрос, групповое предложение со ступенями, управление предложениями.
   Все данные и проверки — на сервере (public.gimmi_stars_v151); подтверждение сделки — прежний hochu_crowd_respond_deal_v211. */
(() => {
  'use strict';
  if (window.starsScreensV151) return;
  const S = window.starsV151;
  const safe = gimmiCore.esc;
  const plural = gimmiCore.pluralWord; // аудит, п. 099: общий помощник ядра
  const rub = gimmiCore.rub;
  const num = n => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 0 });
  const people = n => `${n} ${plural(n, 'участник', 'участника', 'участников')}`;
  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const COND = { new: 'Новое', used: 'Б/у', any: 'Состояние не важно' };
  const STATUS = {
    collecting: ['Сбор', 'Собираем участников. Продавцы видят спрос и могут сделать групповое предложение.'],
    offer: ['Есть предложение', 'Продавец назвал цены по ступеням. Чем больше участников — тем ниже цена.'],
    threshold: ['Порог достигнут', 'Участников хватает для ступени цены. Продавец может открыть подтверждение.'],
    confirming: ['Подтверждение', 'У каждого участника 48 часов, чтобы подтвердить покупку или отказаться.'],
    completed: ['Завершено', 'Все участники подтвердили. Оплата и передача — напрямую с продавцом.'],
    expired: ['Истекло', 'Срок сбора закончился. Желания участников остаются активными.']
  };
  const ORDER = ['collecting', 'offer', 'threshold', 'confirming', 'completed'];
  let current = null,
    clock = 0,
    busy = false;

  const toastSafe = m => typeof toast === 'function' && toast(m);
  const errText = e => String(e?.message || e || 'Ошибка').replace(/^.*?ERROR:\s*/, '');
  function view(key, reopen) {
    if (typeof enterViewV50 === 'function')
      try {
        enterViewV50(key, reopen);
      } catch (e) {
        reportError('caught_error', 'stars-screens-v151', 'view', e);
      }
  }
  function show(title, body) {
    modal({ title, body });
  }

  /* ---------- Созвездие из точек-участников (SVG) ---------- */
  function seed(text) {
    let h = 2166136261;
    for (const ch of String(text)) {
      h ^= ch.charCodeAt(0);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function rng(s) {
    return () => {
      s |= 0;
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function sky(id, { active = 0, pending = 0, interested = 0, ghost = 0, w = 320, h = 168, label = '' } = {}) {
    const kinds = [
      ...Array(Math.min(active, 40)).fill('a'),
      ...Array(Math.min(pending, 20)).fill('p'),
      ...Array(Math.min(Math.max(interested, 0), 24)).fill('i'),
      ...Array(Math.min(ghost, 20)).fill('g')
    ];
    const rand = rng(seed(id)),
      pts = [],
      pad = 18;
    for (let i = 0; i < kinds.length; i += 1) {
      let best = null,
        bestD = -1;
      for (let k = 0; k < 14; k += 1) {
        const x = pad + rand() * (w - 2 * pad),
          y = pad + rand() * (h - 2 * pad);
        const d = pts.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, (p.y - y) * 1.3)), 1e9);
        if (d > bestD) {
          bestD = d;
          best = { x, y };
        }
      }
      pts.push({ ...best, kind: kinds[i] });
    }
    // Линии связывают участников (активных и ожидающих) по ближайшему соседу — как созвездие.
    const members = pts.filter(p => p.kind === 'a' || p.kind === 'p');
    let lines = '';
    for (let i = 1; i < members.length; i += 1) {
      let near = members[0],
        nd = 1e9;
      for (let j = 0; j < i; j += 1) {
        const d = Math.hypot(members[j].x - members[i].x, members[j].y - members[i].y);
        if (d < nd) {
          nd = d;
          near = members[j];
        }
      }
      lines += `<line class="sv151-line" style="--i:${i}" x1="${near.x.toFixed(1)}" y1="${near.y.toFixed(1)}" x2="${members[i].x.toFixed(1)}" y2="${members[i].y.toFixed(1)}"/>`;
    }
    const dots = pts
      .map((p, i) => {
        const at = `cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" style="--i:${i}"`;
        if (p.kind === 'a')
          return `<circle class="sv151-halo" ${at} r="9"/><circle class="sv151-star is-active" ${at} r="4.4"/>`;
        if (p.kind === 'p') return `<circle class="sv151-star is-pending" ${at} r="4"/>`;
        if (p.kind === 'i') return `<circle class="sv151-star is-interest" ${at} r="2.3"/>`;
        return `<circle class="sv151-star is-ghost" ${at} r="3.6"/>`;
      })
      .join('');
    return `<svg class="sv151-sky${reduced() ? ' is-still' : ''}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${safe(label)}"><rect class="sv151-sky-bg" x="0" y="0" width="${w}" height="${h}" rx="18"/>${lines}${dots}</svg>`;
  }
  function legend(st, ghost) {
    const item = (cls, text) => `<span class="sv151-leg"><i class="${cls}" aria-hidden="true"></i>${text}</span>`;
    const interestOnly = Math.max(0, (st.interested || 0) - (st.participants || 0));
    return `<div class="sv151-legend">${item('is-active', `${st.active || 0} в группе`)}${st.pending ? item('is-pending', `${st.pending} ждут подтверждения`) : ''}${interestOnly ? item('is-interest', `${interestOnly} ${plural(interestOnly, 'хочет', 'хотят', 'хотят')} то же`) : ''}${ghost ? item('is-ghost', `${ghost} до следующей ступени`) : ''}</div>`;
  }

  /* ---------- Таймер ---------- */
  function left(iso) {
    const ms = Date.parse(iso) - Date.now();
    if (!(ms > 0)) return 'время вышло';
    const d = Math.floor(ms / 86400000),
      h = Math.floor((ms % 86400000) / 3600000),
      m = Math.floor((ms % 3600000) / 60000),
      s = Math.floor((ms % 60000) / 1000);
    return d
      ? `${d} д ${h} ч ${String(m).padStart(2, '0')} мин`
      : `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  function tick() {
    const nodes = document.querySelectorAll('[data-sv151-timer]');
    if (!nodes.length) {
      clearInterval(clock);
      clock = 0;
      return;
    }
    nodes.forEach(n => {
      const t = left(n.dataset.sv151Timer);
      if (n.textContent !== t) n.textContent = t;
    });
  }
  function startClock() {
    tick();
    if (!clock) clock = setInterval(tick, 1000);
  }
  const timer = iso => `<span class="sv151-timer" data-sv151-timer="${safe(iso)}">${safe(left(iso))}</span>`;
  const dateRu = iso =>
    new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

  /* ---------- Части страницы ---------- */
  function steps(status) {
    if (status === 'expired')
      return `<ol class="sv151-steps is-expired" aria-label="Статус групповой покупки"><li aria-current="step"><span>${STATUS.expired[0]}</span></li></ol>`;
    const at = ORDER.indexOf(status);
    return `<ol class="sv151-steps" aria-label="Статус групповой покупки">${ORDER.map((k, i) => `<li class="${i < at ? 'is-done' : i === at ? 'is-now' : ''}"${i === at ? ' aria-current="step"' : ''}><span>${STATUS[k][0]}</span></li>`).join('')}</ol>`;
  }
  function facts(d) {
    const st = d.stats || {},
      fact = (label, value, hint = '') =>
        `<div class="sv151-fact"><span>${label}</span><b>${value}</b>${hint ? `<small>${hint}</small>` : ''}</div>`;
    const budget =
      st.budget_min != null && st.budget_max != null
        ? Number(st.budget_min) === Number(st.budget_max)
          ? '≈ ' + rub(st.budget_min)
          : `${num(st.budget_min)}–${rub(st.budget_max)}`
        : '—';
    return `<div class="sv151-facts">${fact('Участники', num(st.participants || 0), st.pending ? `из них ${st.pending} ${plural(st.pending, 'ждёт', 'ждут', 'ждут')} подтверждения` : `ещё ${Math.max(0, (st.interested || 0) - (st.participants || 0))} с похожим желанием`)}${fact('Объём спроса', `${num(st.units_interested || 0)} шт.`, st.demand_sum ? `бюджеты ≈ ${rub(st.demand_sum)}` : '')}${fact('Бюджет за штуку', budget, 'округлённый диапазон')}${fact('До конца сбора', timer(d.ends_at), dateRu(d.ends_at))}</div>`;
  }
  function ladder(o, opts = {}) {
    const tiers = [{ min: 1, price: o.base_price, reached: true, base: true }, ...(o.tiers || [])];
    const members = Number(o.members) || 0,
      next = o.next;
    const top = Math.max(...tiers.map(t => t.min), members, 2);
    const pct = Math.min(100, (members / (next ? next.min : top)) * 100);
    const rows = tiers
      .map(t => {
        const now = !t.base && o.current_price != null && Number(t.price) === Number(o.current_price) && t.reached;
        return `<li class="sv151-tier${t.reached ? ' is-reached' : ''}${now ? ' is-now' : ''}"><span class="sv151-tier-n">${t.base ? '1 покупатель' : `от ${people(t.min)}`}</span><span class="sv151-tier-p">${rub(t.price)}</span><span class="sv151-tier-s">${t.base ? 'без группы' : `−${rub(t.saving)}`}</span></li>`;
      })
      .join('');
    const nextLine = next
      ? `<p class="sv151-next">Ещё <b>${people(next.need)}</b> — и цена станет <b>${rub(next.price)}</b> (экономия ${rub(next.saving)} за штуку).</p>`
      : '';
    const curLine =
      o.current_price != null
        ? `<p class="sv151-now">Сейчас для группы: <b>${rub(o.current_price)}</b> за штуку · экономия <b>${rub(o.current_saving)}</b> по сравнению с ценой для одного покупателя.</p>`
        : `<p class="sv151-now">Первая ступень ещё не набрана: для одного покупателя цена ${rub(o.base_price)}.</p>`;
    const fill = `<div class="sv151-fill" role="img" aria-label="Заполнение: ${members} из ${o.max_buyers}"><span style="width:${Math.min(100, (members / o.max_buyers) * 100).toFixed(1)}%"></span></div><p class="small muted">Группа: ${members} из ${o.max_buyers} мест · товара: ${num(o.stock)} шт. · предложение действует ${timer(o.valid_until)}</p>`;
    return `<div class="sv151-progress" role="img" aria-label="До следующей ступени: ${members} из ${next ? next.min : top}"><span style="width:${pct.toFixed(1)}%"></span></div>${curLine}${nextLine}<ol class="sv151-ladder" aria-label="Лестница цен">${rows}</ol>${opts.fill === false ? '' : fill}`;
  }
  function offerCard(o, d) {
    const mine = o.mine;
    return `<article class="sv151-offer${mine ? ' is-mine' : ''}" data-offer="${safe(o.id)}"><header><div><span class="sv151-kicker">${mine ? 'Твоё групповое предложение' : 'Групповое предложение'}</span>${mine ? '' : `<button type="button" class="mini-link" data-on-click="showSeller('${safe(o.seller_id)}')">${safe(o.seller_name)} →</button>`}</div>${o.auto_open ? '<span class="chip">автоподтверждение по порогу</span>' : ''}</header>${ladder(o)}${o.details ? `<p class="sv151-details">${safe(o.details)}</p>` : ''}<details class="sv151-rules"><summary>Правила участия и отмены</summary><p>${safe(o.rules || d.rules)}</p></details>${mine ? sellerActions(o, d) : ''}</article>`;
  }
  function sellerActions(o, d) {
    const canOpen = d.status === 'threshold' && !d.deal;
    return `<div class="sv151-actions">${canOpen ? `<button type="button" class="btn block" data-sv151-act="open_deal" data-offer-id="${safe(o.id)}">Открыть подтверждение для группы</button>` : ''}${d.status !== 'confirming' ? `<button type="button" class="btn ghost" data-sv151-act="edit" data-offer-id="${safe(o.id)}">Изменить</button><button type="button" class="btn ghost" data-sv151-act="withdraw" data-offer-id="${safe(o.id)}">Отозвать</button>` : ''}<label class="sv151-switch"><input type="checkbox" data-sv151-auto="${safe(o.id)}" ${o.auto_open ? 'checked' : ''}> Открывать подтверждение автоматически, когда набран порог</label></div>`;
  }
  function dealPanel(d) {
    const deal = d.deal;
    if (!deal) return '';
    const mine = deal.my_decision,
      open = deal.status === 'confirming';
    const head =
      {
        confirming: 'Подтверждение покупки',
        completed: 'Покупка подтверждена',
        cancelled: 'Сделка отменена',
        expired: 'Подтверждение истекло'
      }[deal.status] || 'Сделка';
    const buttons =
      open && deal.is_member && !mine
        ? `<div class="row"><button type="button" class="btn" data-sv151-respond="confirmed" data-deal="${safe(deal.deal_id)}">Подтвердить</button><button type="button" class="btn ghost" data-sv151-respond="declined" data-deal="${safe(deal.deal_id)}">Отказаться</button></div><p class="small muted">Отказ — это и есть выход из группы на этапе подтверждения. Он отменяет сделку для всех.</p>`
        : '';
    return `<section class="sv151-deal is-${safe(deal.status)}"><h3>${head}</h3><p>Цена для группы: <b>${rub(deal.locked_price)}</b> за штуку · ${people(deal.min_buyers)} минимум.</p><p class="small">Подтвердили: <b>${Number(deal.confirmed_count) || 0}</b> · отказались: <b>${Number(deal.declined_count) || 0}</b>${open ? ` · осталось ${timer(deal.confirmation_deadline)}` : ''}</p>${mine ? `<p class="small">Твоё решение: <b>${mine === 'confirmed' ? 'подтверждено' : 'отказ'}</b></p>` : ''}${buttons}${deal.status === 'completed' ? '<p class="small muted">Свяжись с продавцом через его профиль. ГИММИ деньги не списывает и не хранит.</p>' : ''}</section>`;
  }
  function buyerBlock(d) {
    const me = d.me || {},
      active = ['collecting', 'offer', 'threshold'].includes(d.status);
    if (me.role === 'member' || me.role === 'pending') {
      const wait =
        me.role === 'pending'
          ? `<p class="notice small">Твоё участие учитывается в счётчике, но начнёт двигать ступень цены через ${me.new_account_hours} ч после регистрации аккаунта — так мы защищаем группу от фиктивных участников. Подтвердим автоматически.</p>`
          : '';
      return `<section class="sv151-me is-member"><h3>Ты в группе</h3>${wait}<p class="small muted">Участвует твоё желание — продавцы его не видят, только общее число.</p>${active ? '<button type="button" class="btn ghost block" data-sv151-act="leave">Выйти из группы</button><p class="small muted">До подтверждения выход без последствий.</p>' : ''}</section>`;
    }
    if (me.role === 'seller' || !me.can_join) return '';
    const fit = me.fit || [];
    if (fit.length) {
      const opts = fit
        .map(
          (w, i) =>
            `<label class="sv151-wish"><input type="radio" name="request_id" value="${safe(w.id)}" ${i === 0 ? 'checked' : ''}><span><b>${safe(w.title)}</b><small>${safe(w.city)} · до ${rub(w.unit_budget)} за шт.${w.quantity > 1 ? ` · ${w.quantity} шт.` : ''}</small></span></label>`
        )
        .join('');
      return `<form class="sv151-me" data-sv151-join><h3>Твоё желание подходит</h3><p class="small muted">Участие добровольное. Присоединяется твоё желание — его увидят только как одну из точек группы.</p>${opts}<button type="submit" class="btn block">Присоединиться</button></form>`;
    }
    const sb = me.suggest_budget || {};
    return `<form class="sv151-me" data-sv151-join data-new><h3>Хочешь так же?</h3><p class="small muted">Присоединиться можно только со своим желанием. Создадим его здесь — с названием и условиями группы и твоим бюджетом.</p><div class="sv151-grid2"><label class="fieldset"><span class="fieldlabel">Бюджет за штуку, ₽</span><input class="field" name="budget" type="number" inputmode="numeric" min="1" step="1" required value="${sb.max ? Math.round(sb.max) : ''}"></label><label class="fieldset"><span class="fieldlabel">Количество, шт.</span><input class="field" name="quantity" type="number" inputmode="numeric" min="1" max="100" step="1" value="1" required></label></div><p class="small muted">Участники рассчитывают примерно на ${sb.min ? num(sb.min) + '–' + rub(sb.max) : 'похожий бюджет'} за штуку.</p><button type="submit" class="btn block">Создать желание и присоединиться</button></form>`;
  }
  function sellerBlock(d) {
    const me = d.me || {};
    if (!me.can_offer || d.offers.some(o => o.mine)) return '';
    return `<section class="sv151-seller"><h3>Для продавцов</h3><p class="small muted">Ты видишь обезличенный спрос: число участников, объём и диапазон бюджетов. Имён и отдельных желаний здесь нет. Цены других продавцов не показываются.</p><button type="button" class="btn block" data-sv151-act="offer">Сделать групповое предложение</button></section>`;
  }
  function render(d) {
    const st = d.stats || {},
      offers = d.offers || [];
    const best = offers
      .filter(o => !o.mine || d.offers_visible)
      .reduce((m, o) => (!m || (o.next && (!m.next || o.next.need < m.next.need)) ? o : m), null);
    const ghost = d.offers_visible && best?.next ? Math.min(best.next.need, 20) : 0;
    const label = `Группа: ${people(st.participants || 0)}, ещё ${Math.max(0, (st.interested || 0) - (st.participants || 0))} с похожим желанием`;
    const chips = [
      d.category,
      d.place,
      COND[d.condition] || '',
      d.memory ? 'Память ' + d.memory : '',
      d.deadline ? 'купить до ' + new Date(d.deadline).toLocaleDateString('ru-RU') : ''
    ].filter(Boolean);
    const hidden =
      !d.offers_visible && !offers.length && d.offers_count
        ? `<p class="notice small">${d.offers_count} ${plural(d.offers_count, 'групповое предложение', 'групповых предложения', 'групповых предложений')}: цены видят только участники с подходящим желанием.</p>`
        : '';
    const offersHtml = offers.length
      ? offers.map(o => offerCard(o, d)).join('')
      : d.offers_visible
        ? '<p class="sv151-empty">Пока ни одного группового предложения. Экономию покажем только по реальным ступеням продавца — без прогнозов.</p>'
        : '';
    return `<section class="sv151-page" data-star="${safe(d.id)}">
      <header class="sv151-hero"><span class="sv151-kicker">${uiIcon('spark')}Вместе дешевле · ${safe(STATUS[d.status]?.[0] || '')}</span><h3 class="sv151-title">${safe(d.title)}</h3><div class="sv151-chips">${chips.map(c => `<span class="chip">${safe(c)}</span>`).join('')}</div>
      <div class="sv151-skywrap">${sky(d.id, { active: st.active || 0, pending: st.pending || 0, interested: Math.max(0, (st.interested || 0) - (st.participants || 0)), ghost, label })}</div>${legend(st, ghost)}</header>
      ${steps(d.status)}<p class="small muted sv151-status-text">${safe(STATUS[d.status]?.[1] || '')}</p>
      ${facts(d)}${dealPanel(d)}${buyerBlock(d)}
      ${offers.length || d.offers_visible ? `<section class="sv151-offers"><h3>Цены для группы</h3>${offersHtml}</section>` : ''}${hidden}${sellerBlock(d)}
      <details class="sv151-rules"><summary>Условия участия</summary><p>${safe(d.rules)}</p><p class="small muted">Группу собирает система по похожим желаниям: категория, товар, бренд и модель, характеристики, состояние, город или регион с доставкой, бюджет и срок. Участвуют только вошедшие активные аккаунты, у каждого — своё открытое желание. Новые аккаунты учитываются, но двигают ступень цены через ${safe(d.me?.new_account_hours || 48)} ч.</p></details>
      <div class="sv151-share"><button type="button" class="btn ghost block" data-sv151-act="share">Поделиться ссылкой</button><p class="small muted">По ссылке видно товар и сколько людей собралось. Цены — после входа и только тем, у кого есть подходящее желание.</p></div>
    </section>`;
  }

  async function load(id, silent = false) {
    const host = document.querySelector(`#modal [data-sv151-host="${id}"]`);
    if (!host) return;
    if (!silent)
      host.innerHTML = '<div class="sv151-skeleton" aria-busy="true"><span></span><span></span><span></span></div>';
    try {
      const d = await S.call('detail', { id });
      if (!host.isConnected) return;
      current = d;
      host.innerHTML = render(d);
      startClock();
      const title = document.querySelector('#modal .modalhead h2');
      if (title) title.textContent = '✨ ' + d.title;
    } catch (e) {
      if (host.isConnected)
        host.innerHTML = `<div class="empty">${safe(errText(e))}</div><button type="button" class="btn ghost block" data-sv151-act="reload">Повторить</button>`;
    }
  }
  function openStar(id) {
    view('star:' + id, () => openStar(id));
    show('✨ Вместе дешевле', `<div data-sv151-host="${safe(id)}"></div>`);
    void load(id);
  }
  async function act(fn, done) {
    if (busy) return;
    busy = true;
    try {
      const d = await fn();
      if (d && d.id) {
        current = d;
        const host = document.querySelector(`#modal [data-sv151-host="${d.id}"]`);
        if (host) {
          host.innerHTML = render(d);
          startClock();
        }
      }
      if (done) toastSafe(done);
      S.refresh();
    } catch (e) {
      toastSafe(errText(e));
    } finally {
      busy = false;
    }
  }

  /* ---------- Форма группового предложения ---------- */
  function offerForm(d, prev) {
    const st = d.stats || {},
      o = prev || {};
    const tiers = (o.tiers || []).filter(t => Number(t.price) < Number(o.base_price) || t.min > (o.min_buyers || 0));
    const rows = (
      tiers.length
        ? tiers
        : [
            { min: Math.max(3, Number(d.min_buyers) || 3), price: '' },
            { min: Math.max(5, (Number(d.min_buyers) || 3) + 2), price: '' }
          ]
    )
      .map(t => tierRow(t.min, t.price))
      .join('');
    const days = o.valid_until
      ? Math.max(1, Math.min(30, Math.round((Date.parse(o.valid_until) - Date.now()) / 86400000)))
      : Math.max(1, Math.min(30, Math.floor((Date.parse(d.ends_at) - Date.now()) / 86400000)) || 7);
    view('star-offer:' + d.id, () => openStar(d.id));
    show(
      'Групповое предложение',
      `<form class="sv151-form" data-sv151-offer="${safe(d.id)}" novalidate>
      <p class="small muted">«${safe(d.title)}» · ${safe(d.place)} · ${people(st.participants || 0)}, ещё ${Math.max(0, (st.interested || 0) - (st.participants || 0))} с похожим желанием. Бюджеты ≈ ${st.budget_min ? num(st.budget_min) + '–' + rub(st.budget_max) : '—'} за штуку.</p>
      <label class="fieldset"><span class="fieldlabel">Цена при одном покупателе, ₽</span><input class="field" name="base_price" type="number" inputmode="numeric" min="1" step="1" required value="${safe(o.base_price ?? '')}"><small class="muted">От неё считается экономия участников. Без неё экономию не показываем.</small></label>
      <fieldset class="sv151-tiers"><legend class="fieldlabel">Ступени цены</legend><div data-sv151-tiers>${rows}</div><button type="button" class="btn ghost" data-sv151-tier-add>Добавить ступень</button></fieldset>
      <div class="sv151-grid2"><label class="fieldset"><span class="fieldlabel">Минимум участников</span><input class="field" name="min_buyers" type="number" inputmode="numeric" min="2" max="100" placeholder="как у первой ступени" value="${safe(o.min_buyers && tiers[0] && o.min_buyers < tiers[0].min ? o.min_buyers : '')}"></label>
      <label class="fieldset"><span class="fieldlabel">Максимум участников</span><input class="field" name="max_buyers" type="number" inputmode="numeric" min="2" max="100" value="${safe(o.max_buyers ?? 20)}" required></label>
      <label class="fieldset"><span class="fieldlabel">Товара в наличии, шт.</span><input class="field" name="stock" type="number" inputmode="numeric" min="1" max="100000" value="${safe(o.stock ?? 20)}" required></label>
      <label class="fieldset"><span class="fieldlabel">Срок предложения, дней</span><input class="field" name="days" type="number" inputmode="numeric" min="1" max="30" value="${days}" required></label></div>
      <label class="fieldset"><span class="fieldlabel">Что входит (гарантия, доставка, комплектация)</span><textarea class="field" name="details" maxlength="500" rows="3">${safe(o.details || '')}</textarea></label>
      <label class="fieldset"><span class="fieldlabel">Правила отмены</span><textarea class="field" name="rules" maxlength="600" rows="4">${safe(o.rules || d.rules)}</textarea></label>
      <label class="sv151-switch"><input type="checkbox" name="auto_open" ${o.auto_open ? 'checked' : ''}> Открыть подтверждение автоматически, когда наберётся порог</label>
      <div class="sv151-preview" data-sv151-preview aria-live="polite"></div>
      <p class="small muted">Предложение увидят только участники и покупатели с подходящими желаниями — не публичная лента. Оплату ГИММИ не принимает и ничего не списывает.</p>
      <button type="submit" class="btn block">${prev ? 'Обновить предложение' : 'Опубликовать для группы'}</button></form>`
    );
    preview();
  }
  function tierRow(min, price) {
    return `<div class="sv151-tier-row"><label><span class="sr-only">Участников от</span><input class="field" name="tier_min" type="number" inputmode="numeric" min="2" max="100" value="${safe(min)}" aria-label="Участников от"></label><span aria-hidden="true">чел. →</span><label><span class="sr-only">Цена за штуку</span><input class="field" name="tier_price" type="number" inputmode="numeric" min="1" step="1" value="${safe(price)}" aria-label="Цена за штуку, ₽"></label><span aria-hidden="true">₽</span><button type="button" class="btn ghost sv151-x" data-sv151-tier-del aria-label="Удалить ступень">×</button></div>`;
  }
  function readOffer(form) {
    const f = new FormData(form),
      mins = f.getAll('tier_min'),
      prices = f.getAll('tier_price');
    const tiers = mins
      .map((m, i) => ({ min: Number(m), price: Number(prices[i]) }))
      .filter(t => t.min && t.price)
      .sort((a, b) => a.min - b.min);
    const opt = name => (String(f.get(name) || '').trim() ? Number(f.get(name)) : null);
    return {
      id: form.dataset.sv151Offer,
      base_price: opt('base_price'),
      tiers,
      min_buyers: opt('min_buyers'),
      max_buyers: opt('max_buyers'),
      stock: opt('stock'),
      days: opt('days'),
      details: String(f.get('details') || ''),
      rules: String(f.get('rules') || ''),
      auto_open: f.get('auto_open') === 'on'
    };
  }
  function preview() {
    const form = document.querySelector('#modal [data-sv151-offer]'),
      box = form?.querySelector('[data-sv151-preview]');
    if (!box) return;
    const o = readOffer(form),
      st = current?.stats || {},
      n = Number(st.active) || 0;
    let error = '';
    if (!o.base_price) error = 'Укажи цену при одном покупателе.';
    else if (!o.tiers.length) error = 'Добавь хотя бы одну ступень.';
    else {
      let prev = o.base_price,
        last = 1;
      for (const t of o.tiers) {
        if (t.min < 2 || t.min > 100 || t.min <= last) {
          error = 'Пороги — от 2 до 100, по возрастанию.';
          break;
        }
        if (t.price >= prev) {
          error = 'Каждая ступень должна быть дешевле предыдущей и цены для одного покупателя.';
          break;
        }
        prev = t.price;
        last = t.min;
      }
    }
    if (error) {
      box.innerHTML = `<p class="sv151-warn">${safe(error)}</p>`;
      return;
    }
    const reached = o.tiers.filter(t => t.min <= n),
      cur = reached.length ? reached[reached.length - 1].price : null,
      next = o.tiers.find(t => t.min > n);
    const fake = {
      base_price: o.base_price,
      members: n,
      max_buyers: o.max_buyers || 100,
      stock: o.stock || 0,
      valid_until: new Date(Date.now() + (o.days || 7) * 86400000).toISOString(),
      tiers: o.tiers.map(t => ({ ...t, reached: t.min <= n, saving: o.base_price - t.price })),
      current_price: cur,
      current_saving: cur == null ? null : o.base_price - cur,
      next: next ? { min: next.min, price: next.price, need: next.min - n, saving: o.base_price - next.price } : null
    };
    box.innerHTML = `<span class="sv151-kicker">Так увидят участники (сейчас в группе ${n})</span>${ladder(fake, { fill: false })}`;
  }

  /* ---------- Мои созвездия, спрос, кабинет продавца ---------- */
  function miniCard(x, extra = '') {
    const st = x.stats || {};
    return `<article class="card sv151-card"><div class="sv151-card-sky">${sky(x.id, { active: st.active || 0, pending: st.pending || 0, interested: Math.max(0, (st.interested || 0) - (st.participants || 0)), w: 240, h: 96, label: `${people(st.participants || 0)}` })}</div><div class="sv151-card-body"><span class="sv151-kicker">${safe(STATUS[x.status]?.[0] || '')} · ${safe(x.place)}</span><h3>${safe(x.title)}</h3><p class="small muted">${people(st.participants || 0)} · ${num(st.units_interested || 0)} шт. в спросе${st.budget_min ? ` · бюджеты ${num(st.budget_min)}–${rub(st.budget_max)}` : ''}</p>${extra}<button type="button" class="btn ghost block" data-sv151-open="${safe(x.id)}">Открыть</button></div></article>`;
  }
  async function openMine() {
    view('stars-mine', () => openMine());
    show(
      '✨ Мои группы «Вместе дешевле»',
      '<div data-sv151-list><div class="sv151-skeleton" aria-busy="true"><span></span><span></span></div></div>'
    );
    try {
      const list = await S.call('mine');
      const host = document.querySelector('#modal [data-sv151-list]');
      if (!host) return;
      host.innerHTML =
        Array.isArray(list) && list.length
          ? `<p class="small muted">Группы «Вместе дешевле», куда подходят твои желания. Участие добровольное: присоединяйся там, где хочешь купить вместе.</p><div class="sv151-cards">${list.map(x => miniCard(x, `<p class="small">${x.role === 'member' ? 'Ты участвуешь' : x.role === 'pending' ? 'Участие ждёт подтверждения' : 'Твоё желание подходит'}${x.best_price != null ? ` · в группе от ${rub(x.best_price)}` : ''}</p>`)).join('')}</div>`
          : `<div class="sv151-emptystate">${S.ICON}<h3>Пока нет групп</h3><p class="small muted">Когда у твоего желания найдутся ещё хотя бы двое покупателей с похожим желанием, мы предложим объединиться — уведомлением и плашкой в карточке желания.</p></div>`;
    } catch (e) {
      const host = document.querySelector('#modal [data-sv151-list]');
      if (host) host.innerHTML = `<div class="empty">${safe(errText(e))}</div>`;
    }
  }
  async function openDemand(filter = {}) {
    view('stars-demand', () => openDemand(filter));
    show(
      '✨ Коллективный спрос',
      `<form class="sv151-filter" data-sv151-demand><label class="fieldset"><span class="fieldlabel">Город или регион</span><input class="field" name="city" value="${safe(filter.city || '')}" placeholder="Все"></label><button type="submit" class="btn ghost">Показать</button></form><div data-sv151-list><div class="sv151-skeleton" aria-busy="true"><span></span><span></span></div></div>`
    );
    try {
      const list = await S.call('demand', filter);
      const host = document.querySelector('#modal [data-sv151-list]');
      if (!host) return;
      host.innerHTML =
        Array.isArray(list) && list.length
          ? `<p class="small muted">Группы покупателей с похожими желаниями. Только числа: участники, объём, округлённый диапазон бюджетов и место — без имён и ссылок на желания.</p><div class="sv151-cards">${list.map(x => miniCard(x, x.my_offer ? `<p class="small"><b>Твоё предложение:</b> ${x.my_offer.current_price != null ? 'сейчас ' + rub(x.my_offer.current_price) : 'ступень не набрана'}</p>` : '')).join('')}</div>`
          : `<div class="sv151-emptystate">${S.ICON}<h3>Сейчас нет групп</h3><p class="small muted">Группа появляется, когда хотя бы три покупателя ищут один и тот же товар в одном городе или регионе с похожим бюджетом.</p></div>`;
    } catch (e) {
      const host = document.querySelector('#modal [data-sv151-list]');
      if (host) host.innerHTML = `<div class="empty">${safe(errText(e))}</div>`;
    }
  }
  function sellerDashboard(box, list) {
    const active = list.filter(x => x.offer?.status === 'active');
    box.innerHTML = `<div class="card sv151-dash"><div class="row between"><b>${S.ICON} Групповые предложения «Вместе дешевле»</b><span class="chip">${active.length}</span></div><p class="small muted">Заполнение группы, текущая ступень и подтверждение. Управление — на странице группы.</p>${list
      .slice(0, 20)
      .map(x => {
        const o = x.offer || {},
          st = x.stats || {},
          members = Number(o.members) || 0;
        return `<div class="sv151-dash-row"><div><b>${safe(x.title)}</b><p class="small muted">${safe(STATUS[x.status]?.[0] || '')} · ${people(members)} из ${o.max_buyers} · ${o.current_price != null ? 'сейчас ' + rub(o.current_price) : 'до первой ступени: ' + (o.next ? people(o.next.need) : '—')}${o.status !== 'active' ? ' · ' + (o.status === 'withdrawn' ? 'отозвано' : 'истекло') : ''}</p><div class="sv151-fill"><span style="width:${Math.min(100, (members / (o.max_buyers || 1)) * 100).toFixed(1)}%"></span></div>${x.deal ? `<p class="small">Подтвердили ${Number(x.deal.confirmed_count) || 0} из ${Number(st.active) || 0}</p>` : ''}</div><button type="button" class="btn ghost" data-sv151-open="${safe(x.id)}">Открыть</button></div>`;
      })
      .join(
        ''
      )}<button type="button" class="btn ghost block" data-on-click="starsV151.openDemand()">Весь коллективный спрос</button></div>`;
  }

  /* ---------- События ---------- */
  document.addEventListener('click', event => {
    const b = event.target.closest('[data-sv151-act],[data-sv151-respond],[data-sv151-tier-add],[data-sv151-tier-del]');
    if (!b || !document.getElementById('modal')?.contains(b)) return;
    if (b.matches('[data-sv151-tier-add]')) {
      const host = b.closest('form').querySelector('[data-sv151-tiers]');
      if (host.children.length >= 6) return toastSafe('Не больше шести ступеней');
      const last = [...host.querySelectorAll('[name=tier_min]')].pop();
      host.insertAdjacentHTML('beforeend', tierRow(last ? Math.min(100, Number(last.value || 2) + 3) : 3, ''));
      preview();
      return;
    }
    if (b.matches('[data-sv151-tier-del]')) {
      const host = b.closest('[data-sv151-tiers]');
      if (host.children.length > 1) b.closest('.sv151-tier-row').remove();
      preview();
      return;
    }
    const d = current,
      id = d?.id;
    if (b.dataset.sv151Respond) {
      const decision = b.dataset.sv151Respond;
      if (decision === 'declined' && !confirm('Отказаться? Сделка отменится для всей группы.')) return;
      return void act(
        async () => {
          const { error } = await db.rpc('hochu_crowd_respond_deal_v211', {
            p_deal_id: b.dataset.deal,
            p_decision: decision
          });
          if (error) throw error;
          return S.call('detail', { id });
        },
        decision === 'confirmed' ? 'Покупка подтверждена' : 'Ты отказался — сделка отменена'
      );
    }
    const a = b.dataset.sv151Act;
    if (a === 'reload') return void load(b.closest('[data-sv151-host]')?.dataset.sv151Host);
    if (!id) return;
    if (a === 'leave') {
      if (!confirm('Выйти из группы? Твоё желание останется активным.')) return;
      return void act(() => S.call('leave', { id }), 'Ты вышел из группы');
    }
    if (a === 'offer') return offerForm(d, null);
    if (a === 'edit')
      return offerForm(
        d,
        d.offers.find(o => o.id === b.dataset.offerId)
      );
    if (a === 'withdraw') {
      if (!confirm('Отозвать групповое предложение? Участники получат уведомление.')) return;
      return void act(() => S.call('withdraw', { offer_id: b.dataset.offerId }), 'Предложение отозвано');
    }
    if (a === 'open_deal')
      return void act(
        () => S.call('open_deal', { offer_id: b.dataset.offerId }),
        'Подтверждение открыто: у участников 48 часов'
      );
    if (a === 'share') {
      const url = new URL('./open/crowd/?star=' + id, location.href).href,
        text = `ГИММИ · Вместе дешевле: «${d.title}» — покупаем вместе`;
      if (navigator.share) return void navigator.share({ title: 'ГИММИ · Вместе дешевле', text, url }).catch(() => {});
      return void navigator.clipboard?.writeText(url).then(
        () => toastSafe('Ссылка скопирована'),
        () => toastSafe(url)
      );
    }
  });
  document.addEventListener('change', event => {
    const box = event.target.closest('[data-sv151-auto]');
    if (!box || !current) return;
    void act(
      () =>
        S.call('auto_open', { offer_id: box.dataset.sv151Auto, enabled: box.checked }).then(() =>
          S.call('detail', { id: current.id })
        ),
      box.checked ? 'Подтверждение откроется само, когда наберётся порог' : 'Автоподтверждение выключено'
    );
  });
  document.addEventListener('input', event => {
    if (event.target.closest('#modal [data-sv151-offer]')) preview();
  });
  document.addEventListener('submit', event => {
    const form = event.target;
    if (form.matches('#modal [data-sv151-join]')) {
      event.preventDefault();
      const id = current?.id;
      if (!id) return;
      const f = new FormData(form);
      const data = form.hasAttribute('data-new')
        ? { id, new_wish: { budget: Number(f.get('budget')), quantity: Number(f.get('quantity') || 1) } }
        : { id, request_id: f.get('request_id') };
      if (form.hasAttribute('data-new') && !(Number(f.get('budget')) > 0)) return toastSafe('Укажи бюджет за штуку');
      return void act(
        () => S.call('join', data),
        form.hasAttribute('data-new') ? 'Желание создано, ты в группе' : 'Ты в группе'
      );
    }
    if (form.matches('#modal [data-sv151-offer]')) {
      event.preventDefault();
      const o = readOffer(form);
      if (form.querySelector('.sv151-warn')) return toastSafe(form.querySelector('.sv151-warn').textContent);
      const button = form.querySelector('[type=submit]');
      button.disabled = true;
      return void act(async () => {
        const d = await S.call('offer', o);
        openStar(o.id);
        return d;
      }, 'Групповое предложение опубликовано').finally(() => {
        button.disabled = false;
      });
    }
    if (form.matches('#modal [data-sv151-demand]')) {
      event.preventDefault();
      const city = String(new FormData(form).get('city') || '').trim();
      return void openDemand(city ? { city } : {});
    }
  });

  window.starsScreensV151 = { openStar, openMine, openDemand, sellerDashboard, sky, ladder };
})();
