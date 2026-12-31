// ГИММИ 156: стартовая связка новых функций. Здесь только лёгкие обёртки и учёт источника визита;
// экраны и расчёты загружаются лениво: market-v156.js (пользователям), control-v156.js (CONTROL).
//   AUD-079 переключатели: один запрос gimmi_flags_v156 — только ключи включённых функций;
//   AUD-080 источник: при первом визите метки utm_source/medium/campaign и домен сайта-источника (без пути и параметров)
//           сохраняются на устройстве; после входа один раз передаются на сервер. В адрес ничего не добавляется;
//   AUD-056/060/063/064/066/067 — подключение market-v156.js к карточкам, уведомлениям, загрузке фото и обновлению данных.
(() => {
  'use strict';
  if (window.gimmiV156) return;
  const S = (window.gimmiV156 = { flags: null });
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const ready = () => {
    try {
      return !!db && (typeof configured === 'undefined' || !!configured);
    } catch {
      return false;
    }
  };
  const read = k => {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch {
      return null;
    }
  };
  const write = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* без памяти устройства */
    }
  };
  const lazy = file =>
    typeof lazyScriptV138 === 'function' ? lazyScriptV138(file) : Promise.reject(Error('Раздел недоступен'));
  S.market = () => lazy('market-v156.js').then(() => window.gimmiMarketV156);

  /* ---------- AUD-079: переключатели ---------- */
  let flagsWork = null,
    flagsFailed = 0;
  S.loadFlags = () => {
    if (flagsWork || !ready() || Date.now() - flagsFailed < 300000) return flagsWork || Promise.resolve(S.flags);
    return (flagsWork = (async () => {
      try {
        const { data, error } = await db.rpc('gimmi_flags_v156');
        if (error) throw error;
        S.flags = new Set(Array.isArray(data) ? data : []);
        document.querySelector('[data-paid-tools-v164]')?.toggleAttribute('hidden', !paidSaleV164());
      } catch {
        flagsFailed = Date.now();
        flagsWork = null;
      }
      return S.flags;
    })());
  };
  // Пока список не получен, функция считается включённой: окончательно решает сервер (он проверяет тот же переключатель).
  S.on = key => !S.flags || S.flags.has(key);

  /* ---------- AUD-080: источник первого визита ---------- */
  /* source-start */
  function firstVisit(search, referrer, host) {
    const q = new URLSearchParams(search || ''),
      pick = k =>
        String(q.get(k) || '')
          .trim()
          .slice(0, 100) || null;
    let ref = null;
    try {
      if (referrer) {
        const h = new URL(referrer).hostname.toLowerCase();
        if (h && h !== String(host || '').toLowerCase()) ref = h.slice(0, 120);
      }
    } catch {
      /* неверный адрес — без источника */
    }
    // Пришёл по приглашению покупателя (п. 256) — «invite», с таблички магазина (п. 258) — «point».
    return { s: pick('utm_source') || (q.has('invite') ? 'invite' : q.has('point') ? 'point' : q.has('share') ? 'share' : null), m: pick('utm_medium'), c: pick('utm_campaign'), r: ref };
  }
  /* source-end */
  S.firstVisit = firstVisit;
  const FIRST = 'gimmi_first_visit_v156';
  // Маркер приглашения/поделиться может быть удалён из адресной строки до выбора. Не сохраняем его в хранилище и не передаём до разрешения.
  const initialSearch = location.search;
  const allowed = () => window.gimmiCookies?.analytics() === true;
  function captureSource() {
    if (allowed() && !read(FIRST))
      write(FIRST, {
        ...firstVisit(initialSearch, document.referrer, location.hostname),
        at: new Date().toISOString(),
        sent: 0
      });
  }
  captureSource();
  let visitInFlight = false;
  async function countVisit() {
    const v = read(FIRST);
    if (visitInFlight || !allowed() || !v || v.sent === true || v.sent >= 3 || !ready() || !S.on('utm_sources')) return;
    visitInFlight = true;
    write(FIRST, { ...v, sent: (Number(v.sent) || 0) + 1 });
    try {
      const { error } = await db.rpc('gimmi_visit_v156', { p_source: v.s, p_medium: v.m, p_campaign: v.c, p_ref: v.r });
      if (!error && allowed()) write(FIRST, { ...read(FIRST), sent: true });
    } catch {
      /* повторим при следующем открытии, не больше трёх раз */
    } finally { visitInFlight = false; }
  }
  /* ГИММИ 164 (аудит, п. 276): раз в день сообщаем «новое» или «повторное» посещение — без идентификатора. */
  const DAY = 'gimmi_session_day_v164';
  async function countSession() {
    const today = new Date().toISOString().slice(0, 10),
      first = read(FIRST);
    if (!allowed() || read(DAY) === today || !ready() || !S.on('utm_sources')) return;
    write(DAY, today);
    const { error } = await db.rpc('gimmi_session', {
      p_returning: !!first?.at && String(first.at).slice(0, 10) < today
    });
    if (error) gimmiCore.report('session-count', 'gimmi-v156', error);
  }
  async function attachSource() {
    const id = me(),
      v = read(FIRST),
      key = 'gimmi_utm_sent_v156:' + id,
      choice = window.gimmiCookies?.choice?.();
    if (!allowed() || !choice || !id || !v || read(key) || !S.on('utm_sources')) return;
    if (!user.created_at || Date.parse(v.at) > Date.parse(user.created_at)) return;
    try {
      const { error } = await db.rpc('gimmi_utm_attach_v156', {
        p_source: v.s,
        p_medium: v.m,
        p_campaign: v.c,
        p_ref: v.r,
        p_first_at: v.at,
        // п. 729: сервер хранит источник только вместе с редакцией и временем выбора
        p_choice_revision: choice.revision,
        p_choice_at: new Date(choice.at).toISOString()
      });
      if (!error && allowed() && me() === id) write(key, 1);
    } catch {
      /* повторим при следующем обновлении */
    }
  }
  /* Аудит 116, п. 729: вошедший сам отказался от аналитики — источник удаляется и на сервере. Отметка «удалить» живёт на
     устройстве, пока сервер не подтвердит: без связи повторим при следующем открытии. Новое разрешение её снимает. */
  const OFF = 'gimmi_analytics_off';
  let offTried = false;
  async function detachSource() {
    const id = me();
    if (offTried || !id || read(OFF) !== id || !ready()) return;
    offTried = true;
    try {
      const { error } = await db.rpc('gimmi_analytics_revoke');
      if (!error && read(OFF) === id) write(OFF, null);
    } catch {
      /* без связи — повторим при следующем открытии сайта */
    }
  }
  /* п. 509: метку share=1 читаем сразу и убираем из адреса — повторное открытие и пересылка адреса её не несут. */
  const here = new URL(location.href),
    byShare = here.searchParams.has('share');
  if (byShare) {
    here.searchParams.delete('share');
    history.replaceState(history.state, '', here);
  }
  const later = fn =>
    setTimeout(() => {
      (window.requestIdleCallback || (f => f()))(() => {
        void fn();
      });
    }, 3500);
  later(async () => {
    await S.loadFlags();
    await countVisit();
    await countSession().catch(e => gimmiCore.report('session-count', 'gimmi-v156', e));
    step('open');
    if (byShare) step('shared'); // новый аудит, п. 509: пришёл по ссылке из «Поделиться»
  });

  /* ---------- 164.3.76 (аудит, п. 272, вариант Б): шаги на сайте — только суммы за день ---------- */
  // Каждый шаг — один раз за открытие сайта. Отметки живут в памяти страницы: на устройство ничего не пишется, пользователь
  // не передаётся. Владелец и модераторы не считаются. На сервере остаётся «день, шаг, устройство, источник — сколько раз».
  const done = new Set(),
    waiting = new Set();
  let sending = 0;
  const device = () =>
    matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
      ? 'app'
      : matchMedia('(max-width: 767px)').matches
        ? 'phone'
        : 'desktop';
  const staff = () => {
    try {
      return isAdmin || isOwner;
    } catch {
      return false;
    }
  };
  async function sendSteps() {
    clearTimeout(sending);
    sending = 0;
    if (!allowed()) { waiting.clear(); return; }
    if (!waiting.size || !ready()) return;
    const steps = [...waiting],
      v = read(FIRST) || {};
    waiting.clear();
    if (staff() || !S.on('utm_sources')) return;
    const { error } = await db.rpc('gimmi_step', {
      p_steps: steps,
      p_device: device(),
      p_source: v.s,
      p_medium: v.m,
      p_campaign: v.c,
      p_ref: v.r
    });
    if (error) gimmiCore.report('step-count', 'gimmi-v156', error);
  }
  const flush = () => sendSteps().catch(e => gimmiCore.report('step-count', 'gimmi-v156', e));
  function step(name) {
    if (!allowed() || done.has(name)) return;
    done.add(name);
    waiting.add(name);
    if (!sending) sending = setTimeout(flush, 5000); // соседние шаги уходят одним запросом
  }
  window.addEventListener('gimmi:cookie-choice', e => {
    if (e.detail?.chosen && me()) {
      write(OFF, allowed() ? null : me());
      offTried = false;
    }
    if (!allowed()) {
      waiting.clear(); done.clear(); clearTimeout(sending); sending = 0;
      void detachSource();
      return;
    }
    captureSource();
    void S.loadFlags().then(async () => {
      await countVisit();
      await countSession();
      await attachSource();
      step('open');
      if (byShare) step('shared');
    }).catch(e => gimmiCore.report('cookie-choice', 'gimmi-v156', e));
  });
  const count = (point, name) => gimmiCore.hooks.on(point, () => step(name), { order: 900, module: 'gimmi-v156' });
  count('auth:opened', 'login'); // аудит 119, п. 862: показано окно входа
  count('auth:created', 'signup'); // и создан новый аккаунт
  count('request:published', 'publish');
  count('wish:ask', 'ask'); // п. 278: показали уточняющие вопросы
  count('wish:asked', 'asked'); // и человек ответил хотя бы на один
  count('offer:sent', 'offer');
  count('seller:chosen', 'choose');
  count('wish:shared', 'share'); // п. 509: отправил или скопировал текст желания
  gimmiCore.hooks.on(
    'view:entered',
    ({ key }) => {
      if (key === 'page:home') return;
      step('look');
      if (key === 'editor:new') step('form');
      else if (/^(offer|direct)-chat:/.test(key)) step('chat');
    },
    { order: 900, module: 'gimmi-v156' }
  );
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && waiting.size) flush();
  });

  /* ---------- После обновления данных: источник, оценка ГИММИ ---------- */
  const NPS_CHECK = 'gimmi_nps_check_v156:';
  function afterRefresh() {
    const id = me();
    if (!id) return;
    void S.loadFlags().then(() => {
      if (me() !== id) return;
      void attachSource();
      void detachSource();
      let list = [];
      try {
        list = Array.isArray(deals) ? deals : [];
      } catch {
        /* без сделок */
      }
      const recent = list.some(
        d =>
          d &&
          d.status === 'completed' &&
          (d.buyer_id === id || d.seller_id === id) &&
          Date.parse(d.completed_at) > Date.now() - 14 * 864e5
      );
      if (!recent || !S.on('nps_after_deal') || Date.now() - (Number(read(NPS_CHECK + id)) || 0) < 12 * 36e5) return;
      write(NPS_CHECK + id, Date.now());
      setTimeout(() => {
        if (me() !== id) return;
        /* п. 686: вопрос без ответа остаётся строкой и после перезагрузки — срок проверки не считаем */
        S.market().then(m => m.nps()).then(waits => waits && write(NPS_CHECK + id, 0)).catch(e => gimmiCore.report('nps', 'gimmi-v156', e));
      }, 2500);
    });
  }
  /* ГИММИ 159 (AUDIT-023): подписчик refresh:done вместо обёртки refreshAll. */
  gimmiCore.hooks.on('refresh:done', () => afterRefresh(), { order: 170, module: 'gimmi-v156' });
  // Первая загрузка данных начинается раньше этого файла: проверяем один раз после старта (и ещё раз, если данные пришли позже).
  for (const d of [4500, 15000])
    setTimeout(() => {
      try {
        afterRefresh();
      } catch {
        /* необязательно */
      }
    }, d);

  /* ---------- Карточка желания и профиль продавца ---------- */
  /* ГИММИ 159 (AUDIT-023): подписчик хука вместо обёртки showRequest. */
  gimmiCore.hooks.on(
    'request:shown',
    ({ id }) => {
      if (me() && typeof id === 'string')
        for (const d of [0, 400, 1100])
          setTimeout(() => {
            S.market()
              .then(m => m.decorate(id))
              .catch(() => {});
          }, d);
    },
    { order: 200, module: 'gimmi-v156' }
  );
  // Время ответа продавца: значок рядом с рейтингом в карточках предложений и в профиле продавца.
  let paintTimer = 0;
  function scan() {
    paintTimer = 0;
    if (!me() || !S.on('seller_response_time')) return;
    if (document.querySelector('[data-offer-rating]:not([data-rt156]), #modal .seller-hero-v46:not([data-rt156])'))
      S.market()
        .then(m => m.paintResponse())
        .catch(() => {});
  }
  const startObserver = () =>
    gimmiCore.dom.on(() => {
      if (!paintTimer && me()) paintTimer = setTimeout(scan, 400);
    });
  if (document.body) startObserver();
  else addEventListener('DOMContentLoaded', startObserver);

  /* ---------- AUD-064: отпечаток фото предложения после загрузки ---------- */
  if (typeof uploadFileV54 === 'function') {
    const base = uploadFileV54;
    uploadFileV54 = async function (bucket, path, file) {
      const out = await base.apply(this, arguments);
      if (bucket === 'hochu-offer-images' && out && !out.error && file && S.on('photo_dhash'))
        S.market()
          .then(m => m.hashPhoto(path, file))
          .catch(() => {});
      return out;
    };
  }

  /* ---------- AUD-060: уведомление «Пока нет предложений» — три действия ---------- */
  if (typeof notificationActionMarkup === 'function') {
    const base = notificationActionMarkup;
    notificationActionMarkup = function (n) {
      if (n && n.title === 'Пока нет предложений' && /^[0-9a-f-]{36}$/i.test(String(n.request_id || '')) && !n.offer_id)
        return `<span data-nudge-v156="${n.request_id}"><button type="button" class="btn" data-nudge-act="budget">Поднять бюджет</button><button type="button" class="btn ghost" data-nudge-act="city">Расширить город или доставку</button><button type="button" class="btn ghost" data-nudge-act="call">Позвать продавцов</button></span><button class="btn ghost" data-on-click="goToMatchedRequest('${n.request_id}','${n.id}')">Открыть желание</button>`;
      return base.apply(this, arguments);
    };
  }
  // Кнопки уведомления работают до загрузки market-v156.js: первый щелчок загружает раздел.
  document.addEventListener('click', e => {
    const b = e.target instanceof Element ? e.target.closest('[data-nudge-act]') : null;
    if (!b || b.disabled || window.gimmiMarketV156) return;
    const id = b.closest('[data-nudge-v156]')?.dataset.nudgeV156;
    if (!id) return;
    e.preventDefault();
    S.market()
      .then(m => m.nudge(b.dataset.nudgeAct, id, b))
      .catch(() => {});
  });
})();
