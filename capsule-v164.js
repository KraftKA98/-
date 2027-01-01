// ГИММИ (новый аудит, п. 433): текущая сделка — живая капсула над нижним меню на всех основных экранах.
//  · одна строка: что сейчас, вещь и время встречи, знак ГИММИ с этапами и одна кнопка («Написать», «Выехал», «Забрал»…);
//  · потянул вверх (или нажал) — этапы и действия; смахнул вниз — свернулась, ещё раз вниз — ушла в «Мои дела» до следующей новости;
//  · сделок несколько — ближайшая по времени и «ещё N»; завершена — капсула уходит в «Мои дела»;
//  · при прокрутке вниз сворачивается в кружок со знаком (п. 630: нажал — снова строка); на низком экране строка показывается
//    один раз на три секунды, дальше — кружок справа; при открытой клавиатуре прячется; название вещи можно скрыть (Настройки → «Вид», на этом устройстве).
// Свои запросы не делает: этап, дата и чей шаг — из общего состояния сделок (gimiStatesV121, точка states:loaded), живые
// обновления — из уведомлений. Действия — те же функции, что на экране сделки. Загружает tasks-v164.js, когда есть идущая сделка.
(() => {
  'use strict';
  const M = window.gimmiMotion, H = gimmiCore.html, ST = window.gimiStatesV121, root = document.documentElement;
  const TITLE = 'gimmi_capsule_title_v164', OFF = 'gimmi_capsule_off_v164', MINI = 64;
  gimmiCore.style('capsule-v164',
    '.g-cap{position:fixed;z-index:12;left:50%;bottom:calc(var(--dock-h) + 32px + env(safe-area-inset-bottom));box-sizing:border-box;width:min(calc(100vw - 24px),460px);margin-left:calc(min(100vw - 24px,460px)/-2);' +
      'color:var(--g-surface);background:var(--g-green-deep);border-radius:var(--g-radius-lg,20px);overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;transition:translate var(--motion-slow) var(--ease-out),visibility 0s}' +
      '.g-cap[hidden]{display:none}.g-cap.is-away{translate:0 calc(100% + var(--dock-h) + 60px);visibility:hidden;transition:translate var(--motion-slow) var(--ease-out),visibility 0s var(--motion-slow)}' +
      /* п. 630: кружок — та же капсула, обрезанная вокруг знака; нажатие мимо кружка попадает на страницу */
      '.g-cap.is-small,.g-cap.is-turning{transition:clip-path var(--motion-slow) var(--ease-out),translate var(--motion-slow) var(--ease-out)}.g-cap-mini>*{transition:opacity var(--motion-base)}.g-cap.is-small .g-cap-mini>button{opacity:0}' +
      /* на телефоне кружок — справа над меню: слева у карточек названия */
      '.g-cap.is-small:not(.is-away){translate:calc(min(100vw - 24px,460px) - 64px) 12px}' +
      /* на низком экране (повёрнутый телефон) — сбоку от меню */
      '@media(max-height:500px) and (orientation:landscape) and (min-width:600px){.g-cap.is-small:not(.is-away){translate:calc(50vw + 154px) 70px}}' +
      '.g-cap.is-small .g-cap-tx::before{content:"";position:absolute;inset:0 auto 0 0;width:64px}' +
      '.g-cap-mini{position:absolute;inset:auto 0 0;height:64px;display:grid;grid-template-columns:36px minmax(0,1fr) auto;gap:10px;align-items:center;padding:0 10px 0 14px}' +
      '.g-cap button{font:inherit;color:inherit}.g-cap :focus-visible{outline:3px solid var(--g-surface);outline-offset:2px}' +
      '.g-cap-tx{display:grid;align-content:center;min-width:0;height:100%;padding:0;border:0;background:none;text-align:start;cursor:pointer}' +
      '.g-cap-tx b{font-weight:600;white-space:normal;overflow-wrap:break-word;line-height:1.3}.g-cap-tx span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.3;font-size:var(--fs-14);opacity:.86}' +
      '.g-cap .g-cap-go{min-height:44px;max-width:132px;padding:0 14px;border:0;border-radius:var(--g-radius-md,14px);background:var(--g-moss);color:var(--g-green-deep);font-weight:600;cursor:pointer}' +
      '.g-cap-mark{width:34px;height:34px;fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}.g-cap-mark path{stroke:currentColor;opacity:.28;transition:opacity var(--motion-base)}' +
      '.g-cap-mark .ok{opacity:1}.g-cap-mark .me{opacity:1;stroke:var(--c-sand-76)}' +
      '.g-cap-full{display:flex;flex-direction:column;padding:12px 16px 14px;visibility:hidden}.g-cap-full::before{content:"";align-self:center;width:40px;height:4px;margin-bottom:10px;border-radius:4px;background:currentColor;opacity:.4}' +
      '.g-cap-full h2{margin:0;color:inherit;font-size:var(--fs-22);line-height:1.25;overflow-wrap:anywhere}.g-cap-full p{margin:4px 0 0}.g-cap-hint{font-size:var(--fs-14);opacity:.86}' +
      '.g-cap-steps{display:flex;gap:6px;margin:14px 0;padding:0;list-style:none;font-size:var(--fs-13);line-height:1.3}.g-cap-steps li{flex:1 1 0;min-width:0;padding-top:8px;border-top:4px solid currentColor;opacity:.65;overflow-wrap:anywhere}' +
      '.g-cap-steps .ok{opacity:.9}.g-cap-steps .me{border-color:var(--c-sand-76);opacity:1;font-weight:600}' +
      '.g-cap-acts{display:grid;grid-template-columns:1fr 1fr;gap:8px}.g-cap-acts button{min-height:48px;padding:0 8px;border:1px solid var(--g-sage);border-radius:var(--g-radius-md,14px);background:none;font-weight:600;cursor:pointer}' +
      '.g-cap-acts .g-cap-go,.g-cap-acts>:last-child:nth-child(even){grid-column:1/-1}.g-cap-acts .g-cap-go{max-width:none}' +
      /* место под капсулу в конце страницы и над сообщениями: ничего не закрывает и ничего не двигает;
         в открытом окне капсулы не видно — сообщение стоит ниже и не ложится на главную кнопку (п. 773) */
      `html[data-deal-capsule]{scroll-padding-bottom:calc(var(--dock-h,68px) + ${MINI + 44}px + env(safe-area-inset-bottom))}html[data-deal-capsule] #main{padding-bottom:92px}html[data-deal-capsule]:not(:has(.overlay.show)) :is(.toast,.push-offer-v72){bottom:calc(var(--dock-h) + 112px + env(safe-area-inset-bottom))}` +
      `@media(min-width:1024px){html[data-deal-capsule]{scroll-padding-bottom:${MINI + 32}px}.g-cap{left:auto;right:24px;bottom:24px;width:460px;margin:0}.g-cap.is-small:not(.is-away){translate:396px 0}html[data-deal-capsule]:not(:has(.overlay.show)) :is(.toast,.push-offer-v72){bottom:104px}}` +
      '@media(max-width:350px){.g-cap-mini{grid-template-columns:28px minmax(0,1fr) auto;gap:8px;padding-left:10px}.g-cap-mark{width:28px;height:28px}.g-cap .g-cap-go{padding:0 10px}}' +
      'html[data-motion-v64=off] .g-cap{transition:none}@media(prefers-reduced-motion:reduce){.g-cap{transition:none}}', 'screens');

  /* ---------- Что показывать ---------- */
  const SOON = 3 * 36e5; // встреча, которая началась недавно, всё ещё ближайшая
  const memory = (store, key, value) => {
    try {
      if (value === undefined) return store.getItem(key) || '';
      if (value) store.setItem(key, value); else store.removeItem(key);
    } catch (error) { if (value !== undefined) gimmiCore.report('capsule-memory', 'capsule-v164', error); }
    return '';
  };
  const service = r => !!r && offerGoodsCategory(r.category) === false;
  function describe(d) {
    const row = ST.row(d.id), r = requests.find(x => x.id === d.request_id);
    if (!row || row.status !== 'selected' || row.stage === 'completed' || row.stage === 'cancelled') return null;
    const buyer = row.role === 'buyer', work = service(r), state = ST.deal(row, { service: work });
    const at = row.agreed_at ? Date.parse(row.agreed_at) : 0, live = at > Date.now() - SOON;
    const order = ['selected', 'agreed', work ? 'started' : 'ready', work ? 'work_done' : 'shipped'];
    const mine = buyer ? row.buyer_agreed : row.seller_agreed;
    /* одна кнопка: шаг, который сейчас за человеком; ничего не ждут — «Написать» */
    let act = ['chat', 'Написать'];
    if (row.dispute) act = ['open', 'Открыть'];
    else if (row.stage === 'selected' && (row.date_proposed || !mine)) act = ['open', 'Ответить'];
    else if (buyer && (work ? row.stage === 'work_done' : ['ready', 'shipped'].includes(row.stage))) act = ['received', work ? 'Принял' : 'Забрал'];
    else if (buyer && row.stage === 'received') act = ['open', 'Завершить'];
    else if (!buyer && row.stage === 'agreed') act = work ? ['started', 'Начал'] : ['ready', 'Собрал'];
    else if (!buyer && row.stage === 'ready') act = ['shipped', at ? 'Выехал' : 'Отправил'];
    else if (!buyer && row.stage === 'started') act = ['work_done', 'Сделал'];
    const names = ['Условия', work ? 'Начало' : 'Сборка', work ? 'Работа' : 'Готово', work ? 'Проверка' : 'В пути', work ? 'Приёмка' : 'Получил'];
    const step = row.stage === 'received' ? 4 : order.indexOf(row.stage), near = live ? gimmiCore.until(at) : '';
    return { d, r, row, act, names, step, at: live ? at : 0, you: state.who === 'you' || act[0] !== 'chat', label: state.label, mini: state.capsuleLabel || state.label, hint: state.hint,
      when: near && (work ? 'договорились на ' : 'встреча ') + near, sig: [d.id, row.stage, row.agreed_at, row.buyer_agreed, row.seller_agreed, row.date_proposed, row.dispute, state.label].join() };
  }
  /* Ближайшая по времени; без времени — сначала там, где ждут тебя, потом новее. */
  const list = () => deals.filter(d => d.status === 'selected').map(describe).filter(Boolean)
    .sort((a, b) => (a.at || Infinity) - (b.at || Infinity) || b.you - a.you || String(b.d.selected_at).localeCompare(String(a.d.selected_at)));

  /* ---------- Вид ---------- */
  const box = document.createElement('section'), say = document.createElement('p');
  box.className = 'g-cap';
  box.id = 'dealCapsule';
  box.hidden = true;
  box.setAttribute('aria-label', 'Текущая сделка');
  say.className = 'sr-only';
  say.setAttribute('role', 'status');
  /* п. 803: в общий блок страницы, а не к меню: на компьютере меню переезжает внутрь шапки (premium-v64.js), и полоса уехала бы с ним. */
  document.querySelector('.app>header').after(box, say);
  let now = null, open = 0, moving = null, more = 0, small = false, shown = 0;
  const node = sel => box.querySelector(sel);
  /* Знак ГИММИ: четыре уголка — четыре первых этапа. */
  const mark = step => H.raw(`<svg class="g-cap-mark" viewBox="0 0 24 24" aria-hidden="true">${['M3 9V4.5A1.5 1.5 0 014.5 3H9', 'M15 3h4.5A1.5 1.5 0 0121 4.5V9', 'M21 15v4.5a1.5 1.5 0 01-1.5 1.5H15', 'M9 21H4.5A1.5 1.5 0 013 19.5V15']
    .map((path, i) => `<path d="${path}" class="${i < step ? 'ok' : i === step ? 'me' : ''}"/>`).join('')}</svg>`);
  const title = x => (memory(localStorage, TITLE) ? 'Сделка' : x.r?.title || 'Сделка');
  function draw(x) {
    const sub = [x.when.replace(/ · ещё .*/, '').replace('сегодня, ', 'в '), more ? 'ещё ' + more : '', title(x)].filter(Boolean).join(' · '); // название — последним: его и обрежет узкий экран
    const first = H`<button type="button" class="g-cap-go" data-action="capsule-act" data-step="${x.act[0]}">${x.act[1]}</button>`;
    box.innerHTML = String(H`<div class="g-cap-full" id="dealCapsuleMore"><h2>${x.label}</h2><p>${title(x)}${x.when ? ' · ' + x.when : ''}</p>${x.hint ? H`<p class="g-cap-hint">${x.hint}</p>` : ''}
        <ol class="g-cap-steps" aria-label="Этапы сделки">${x.names.map((n, i) => H.raw(`<li class="${i < x.step ? 'ok' : i === x.step ? 'me' : ''}"${i === x.step ? ' aria-current="step"' : ''}>${n}</li>`))}</ol>
        <div class="g-cap-acts">${first}<button type="button" data-action="capsule-act" data-step="open">Открыть сделку</button>${
          x.act[0] === 'chat' ? '' : H`<button type="button" data-action="capsule-act" data-step="chat">Написать</button>`}<button type="button" data-action="capsule-list">${more ? 'Все сделки · ' + (more + 1) : 'В «Мои дела»'}</button><button type="button" data-action="capsule-fold">Свернуть</button></div></div>
      <div class="g-cap-mini">${mark(x.step)}<button type="button" class="g-cap-tx" data-action="capsule-open" aria-expanded="false" aria-controls="dealCapsuleMore" aria-label="${x.label}. ${sub}. Показать этапы и действия"><b>${x.mini}</b><span>${sub}</span></button>${first}</div>`);
    put(open);
  }
  /* t: 0 — строка, 1 — лист. Меняются только обрезка и прозрачность: экран под капсулой не двигается. */
  function put(t) {
    open = t;
    const full = node('.g-cap-full'), mini = node('.g-cap-mini'), h = box.offsetHeight, top = Math.max(0, (h - MINI) * (1 - Math.min(1, t)));
    if (!full || !h) return;
    box.style.clipPath = small && t < 0.01 ? `inset(${h - MINI}px calc(100% - ${MINI}px) 0 0 round ${MINI / 2}px)` : `inset(${top}px 0 0 0 round 20px)`;
    box.style.transform = t > 1 ? `translateY(${(1 - t) * 60}px)` : '';
    full.style.transform = top ? `translateY(${top}px)` : '';
    full.style.opacity = Math.max(0, Math.min(1, t * 2.4 - 0.4));
    full.style.visibility = t > 0.16 ? 'visible' : '';
    mini.style.opacity = Math.max(0, 1 - t * 5);
    mini.style.visibility = t > 0.2 ? 'hidden' : '';
    node('.g-cap-tx').setAttribute('aria-expanded', String(t > 0.5));
  }
  /* п. 630: строка ↔ кружок. is-turning — только на время превращения: в остальное время обрезку ведёт палец. */
  let turning = 0, resting = 0;
  /* Низкий экран (маленький телефон, поворот, крупный масштаб): строка закрыла бы кнопку под собой. В первый раз — на три
     секунды, чтобы её заметили, дальше сразу кружок. Совсем низкий — только кружок. */
  const low = () => innerWidth < 1024 && innerHeight < 700;
  function rest() {
    const first = low() && innerHeight >= 500 && !shown;
    clearTimeout(resting);
    shrink(low() && !first);
    if (first) { shown = 1; resting = setTimeout(() => shrink(low()), 3000); }
  }
  function shrink(on) {
    on = !!on && open < 0.5 && !box.querySelector(':focus-visible');
    if (on === small) return;
    small = on;
    clearTimeout(turning);
    clearTimeout(resting);
    box.classList.add('is-turning');
    box.classList.toggle('is-small', small);
    put(open);
    turning = setTimeout(() => box.classList.remove('is-turning'), M.time('slow'));
  }
  function to(t, v = 0, focus) {
    moving?.stop();
    moving = M.spring(open, t, v, put, () => {
      moving = null;
      if (focus) node(t ? '.g-cap-acts .g-cap-go' : '.g-cap-tx')?.focus({ preventScroll: true });
    }, { eps: 0.003 });
  }

  /* ---------- Сверка с состоянием сделок ---------- */
  const nav = () => document.querySelector('nav.bottom .nav[data-page=activity]');
  async function away() {
    const run = M.go(box, nav());
    now = null;
    await run;
    if (now) return; // пока уходила, пришло новое
    box.hidden = true;
    open = 0;
    delete root.dataset.dealCapsule;
  }
  function sync() {
    if (!ST.loaded()) return void (user || (now = null, box.hidden = true, delete root.dataset.dealCapsule));
    const all = list(), next = all[0];
    const page = !['admin', 'owner'].includes(mode);
    if (!next || !page) return void (now && !box.hidden ? (page ? away() : ((box.hidden = true), (now = null))) : 0);
    const key = [next.sig, all.length, next.when.replace(/ · ещё .*/, ''), memory(localStorage, TITLE)].join('|');
    if (memory(sessionStorage, OFF) === next.sig) return void (now && away());
    if (now?.key === key) {
      if (now.when !== next.when && !open) { more = all.length - 1; now = { ...next, key }; draw(now); } // «ещё 40 мин» идёт без объявления
      return;
    }
    const was = now, fresh = !was || was.d.id !== next.d.id || was.sig !== next.sig;
    now = { ...next, key };
    more = all.length - 1;
    const first = box.hidden;
    box.hidden = false;
    root.dataset.dealCapsule = '';
    draw(now);
    if (first) return rest(), void M.come(box, 'down');
    if (!fresh) return;
    say.textContent = now.label + '. ' + title(now) + (now.when ? ', ' + now.when : '');
    /* пришло новое: капсула чуть подрастает, строка приезжает снизу */
    M.play(box, [{ scale: 1 }, { scale: 1.03 }, { scale: 1 }], M.time('slow'));
    M.come(node('.g-cap-tx'), 'down');
  }

  /* ---------- Действия ---------- */
  const chat = x => openChat(x.d.offer_id);
  gimmiCore.actions.on('capsule-open', () => (small ? shrink(false) : to(1, 0, true)));
  gimmiCore.actions.on('capsule-fold', () => to(0, 0, true));
  gimmiCore.actions.on('capsule-list', () => {
    to(0);
    if (!more) memory(sessionStorage, OFF, now?.sig || '');
    activityMode = 'deals';
    navigate('activity');
    renderActivity();
    if (!more) void away();
  });
  gimmiCore.actions.on('capsule-act', el => {
    const x = now, step = el.dataset.step;
    if (!x) return;
    if (step === 'chat') return void chat(x);
    if (step === 'open') return void openDealFlow(x.d.id);
    /* Шаг сделки: сначала свежие данные — вдруг вторая сторона уже изменила этап. Завершение спрашивает «Проведи, чтобы завершить». */
    const stamp = accountStampV29();
    return void workspaceBusy(el, async () => {
      const s = await workspaceRpc('deal_get', { deal_id: x.d.id });
      if (!accountCurrentV29(stamp)) return;
      if (s.stage !== x.row.stage) {
        await ST.refresh();
        return void toast('Сделка уже изменилась — посмотри, что сейчас');
      }
      /* окну завершения нужны вещь и роль — их помнит экран сделки */
      if (step === 'received') return void openDealFlow(x.d.id).then(() => $('dealFlowPanel')?.querySelector('[data-action=deal-step]')?.click());
      const done = await workspaceRpc('deal_step', { deal_id: x.d.id, step, revision: Number(s.revision) });
      if (!accountCurrentV29(stamp)) return;
      toast(done.stage === 'ready' ? 'Покупатель видит, что всё готово' : 'Этап сохранён');
      await ST.refresh();
    });
  });

  /* ---------- Палец ---------- */
  let from = 0;
  M.drag(box, {
    axis: 'y', mouse: true,
    start() { shrink(false); moving?.stop(); moving = null; from = open; },
    move(dx, dy) {
      const h = Math.max(1, box.offsetHeight - MINI), t = from - dy / h;
      if (t < 0) { put(0); box.style.transform = `translateY(${-t * h}px)`; box.style.opacity = Math.max(0.3, 1 + (t * h) / 160); } // ниже строки — уходит в «Мои дела»
      else { box.style.opacity = ''; put(t > 1 ? 1 + M.rubber((t - 1) * h, 20) / h : t); }
    },
    end({ dy, vy, lost }) {
      const h = Math.max(1, box.offsetHeight - MINI);
      box.style.opacity = '';
      box.style.transform = '';
      if (!lost && !from && dy > 0 && gimmiCore.flung(dy, vy, MINI * 2)) {
        memory(sessionStorage, OFF, now?.sig || '');
        toast('Сделка — в «Моих делах». Вернётся, когда будет новость');
        return void away();
      }
      const on = !lost && (from > 0.5 ? !gimmiCore.flung(dy, vy, h) : gimmiCore.flung(-dy, -vy, h));
      to(lost ? Math.round(from) : on ? 1 : 0, -vy / h, false);
    }
  });
  document.addEventListener('pointerdown', e => { if (open > 0.5 && !box.contains(e.target)) to(0); }, { passive: true });
  box.addEventListener('keydown', e => { if (e.key === 'Escape' && open > 0.5) { e.stopPropagation(); to(0, 0, true); } });
  box.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) shrink(false); }); // с клавиатуры в кружке ничего не спрятано
  /* Вниз — читают, капсула сворачивается в кружок; вверх — снова строка. Клавиатура — прячется целиком. */
  let y = scrollY;
  const hide = () => box.classList.toggle('is-away', !!window.visualViewport && innerHeight - visualViewport.height > 150);
  addEventListener('scroll', () => {
    const d = scrollY - y;
    if (Math.abs(d) < 8) return;
    y = scrollY;
    shrink(low() || (d > 0 && y > 80));
  }, { passive: true });
  window.visualViewport?.addEventListener('resize', hide);
  addEventListener('orientationchange', () => setTimeout(rest, 300));

  /* ---------- Когда сверяться ---------- */
  const watch = { module: 'capsule-v164' };
  const newest = () => { const n = notifications.find(x => x.offer_id && deals.some(d => d.offer_id === x.offer_id && d.status === 'selected')); return n ? n.id + n.created_at : ''; };
  let told = newest();
  gimmiCore.hooks.on('states:loaded', sync, watch);
  gimmiCore.hooks.on('navigate:after', () => { rest(); y = scrollY; hide(); sync(); }, watch);
  /* Вторая сторона сделала шаг — приходит уведомление по сделке: перечитываем состояние (один раз на уведомление). */
  gimmiCore.hooks.on('notices:loaded', () => {
    const last = newest();
    if (last && last !== told) void ST.refresh();
    told = last;
  }, watch);
  /* Закрыли экран сделки — там могли сделать шаг. */
  gimmiCore.hooks.on('modal:closed', () => { if (String(viewCurrentV50?.key).startsWith('deal-flow:')) void ST.refresh(); }, watch);
  document.addEventListener('gimmi:account', () => { now = null; open = 0; box.hidden = true; box.innerHTML = say.textContent = ''; delete root.dataset.dealCapsule; });

  window.gimmiCapsule = { sync, plain: on => (on === undefined ? !memory(localStorage, TITLE) : (memory(localStorage, TITLE, on ? '' : '1'), sync())) };
})();
