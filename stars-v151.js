/* ГИММИ 151 · CL-017 «Созвездия» и CL-022 «Групповые предложения» — лёгкая часть, грузится со страницей.
   Здесь только: плашки на карточках своих желаний, ссылка #star/<id>, пункты меню и раздел в кабинете продавца.
   Сами экраны (страница созвездия, спрос для продавцов, форма предложения со ступенями) — в stars-screens-v151.js,
   он загружается при первом открытии. Данные — только через public.gimmi_stars_v151 (права проверяет сервер). */
(() => {
  'use strict';
  if (window.starsV151) return;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const safe = gimmiCore.esc;
  const signedIn = () => typeof user !== 'undefined' && !!user;
  const ready = () => typeof db !== 'undefined' && !!db;
  const plural = gimmiCore.pluralWord; // аудит, п. 099: общий помощник ядра
  const rub = gimmiCore.rub;
  const ICON =
    '<svg class="sv151-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.5 7.5l9-2.2M7 8.4l7.6 7.2M13.2 17.2l-6.4.7"/><circle cx="6" cy="7.4" r="2.1"/><circle cx="17.2" cy="5" r="1.6"/><circle cx="15.6" cy="16.4" r="2.6"/><circle cx="5.6" cy="18" r="1.4"/></svg>';

  /* ---------- Ленивая загрузка экранов ---------- */
  let screensWork = null;
  function screens() {
    if (window.starsScreensV151) return Promise.resolve(window.starsScreensV151);
    if (!screensWork)
      screensWork = gimmiCore
        .lazy('stars-screens-v151.js', () => window.starsScreensV151)
        .catch(error => {
          screensWork = null;
          throw error;
        });
    return screensWork;
  }
  async function call(action, data = {}) {
    const { data: out, error } = await db.rpc('gimmi_stars_v151', { p_action: action, p_data: data });
    if (error) throw error;
    return out;
  }
  function guest(id) {
    if (typeof modal !== 'function') return;
    modal({
      title: '✨ Вместе дешевле',
      body: `<section class="sv151-guest"><div class="sv151-guest-sky" aria-hidden="true">${ICON}</div><h3>Покупатели объединяются, чтобы купить выгоднее</h3><p class="muted">Группа «Вместе дешевле» собирает людей с похожими желаниями. Продавцы видят только число участников и общий объём — и делают групповое предложение со ступенями цены.</p><p class="small muted">Войди, чтобы увидеть, подходит ли тебе эта группа. Присоединиться можно только со своим желанием.</p><button type="button" class="btn block" data-sv151-login="${safe(id)}">Войти</button></section>`
    });
  }
  async function open(id) {
    if (!UUID.test(String(id || ''))) return typeof toast === 'function' && toast('Ссылка на группу повреждена');
    if (!signedIn()) {
      try {
        sessionStorage.setItem('gimmi-star-v151', id);
      } catch {
        /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
      }
      return guest(id);
    }
    try {
      (await screens()).openStar(id);
    } catch (e) {
      if (typeof toast === 'function') toast(e.message || 'Не удалось открыть группу');
    }
  }
  async function openMine() {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    try {
      (await screens()).openMine();
    } catch (e) {
      toast(e.message || 'Ошибка');
    }
  }
  async function openDemand() {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    try {
      (await screens()).openDemand();
    } catch (e) {
      toast(e.message || 'Ошибка');
    }
  }

  /* ---------- Плашки на своих желаниях ---------- */
  const cache = new Map();
  let timer = 0,
    loading = false,
    again = false,
    failures = 0,
    gen = 0;
  const nullChecks = new Map(); // id → сколько раз уже перепроверяли пустой ответ
  const reset = () => {
    gen++;
    cache.clear();
    nullChecks.clear();
  };
  const own = id =>
    signedIn() &&
    Array.isArray(typeof requests !== 'undefined' ? requests : null) &&
    requests.some(r => r.id === id && r.buyer_id === user.id && r.status === 'open');
  function text(info) {
    const st = info.stats || {},
      n = Number(st.participants) || 0,
      more = Math.max(0, (Number(st.interested) || 0) - 1);
    if (info.role === 'member')
      return `В группе «${info.title}» · ${n} ${plural(n, 'участник', 'участника', 'участников')}`;
    if (info.role === 'pending') return `В группе «${info.title}» · участие ждёт подтверждения`;
    return `Ещё ${more} ${plural(more, 'покупатель хочет', 'покупателя хотят', 'покупателей хотят')} то же — объединиться?`;
  }
  function plaque(id, info) {
    const price =
      info.best_price != null
        ? `<span class="sv151-plaque-price">от ${safe(rub(info.best_price))} в группе</span>`
        : Number(info.offers)
          ? '<span class="sv151-plaque-price">есть групповое предложение</span>'
          : '';
    return `<button type="button" class="sv151-plaque" data-sv151-plaque="${safe(id)}" data-sv151-open="${safe(info.star_id)}" data-role="${safe(info.role)}">${ICON}<span class="sv151-plaque-text">${safe(text(info))}</span>${price}</button>`;
  }
  function paint() {
    if (!signedIn()) {
      document.querySelectorAll('[data-sv151-plaque],[data-sv151-box]').forEach(n => n.remove());
      return;
    }
    for (const card of document.querySelectorAll('[data-wish-id]')) {
      const id = card.dataset.wishId,
        info = cache.get(id)?.info,
        old = card.querySelector(':scope [data-sv151-plaque]');
      if (!info) {
        old?.remove();
        continue;
      }
      const html = plaque(id, info);
      // Сравниваем с исходной разметкой, а не с outerHTML: браузер сериализует кавычки иначе, и плашка перерисовывалась бы снова и снова.
      if (old && old.sv151Html === html) continue;
      const tpl = document.createElement('template');
      tpl.innerHTML = html;
      const node = tpl.content.firstElementChild;
      node.sv151Html = html;
      if (old) old.replaceWith(node);
      else
        (card.querySelector('.wish-meta') || card.querySelector('h3') || card.firstElementChild)?.insertAdjacentElement(
          'afterend',
          node
        );
    }
    const box = document.querySelector('#modal [data-sv151-box]');
    if (box) {
      const id = box.dataset.sv151Box,
        info = cache.get(id)?.info;
      if (!info) {
        box.hidden = true;
        return;
      }
      box.hidden = false;
      const st = info.stats || {},
        n = Number(st.participants) || 0,
        interested = Number(st.interested) || 0;
      const lead =
        info.role === 'member'
          ? 'Ты в группе'
          : info.role === 'pending'
            ? 'Участие ждёт подтверждения'
            : 'Можно купить вместе';
      const price =
        info.best_price != null
          ? ` Лучшая цена в группе сейчас — ${safe(rub(info.best_price))} за штуку.`
          : Number(info.offers)
            ? ' Продавец уже сделал групповое предложение — цена снижается по ступеням.'
            : '';
      const body =
        info.role === 'candidate'
          ? `Ещё ${Math.max(0, interested - 1)} ${plural(Math.max(0, interested - 1), 'покупатель ищет', 'покупателя ищут', 'покупателей ищут')} «${safe(info.title)}».${price || ' Объединитесь добровольно — продавцы увидят только число участников и сделают групповое предложение со ступенями цены.'}`
          : `${n} ${plural(n, 'участник', 'участника', 'участников')} · «${safe(info.title)}».` + price;
      box.innerHTML = `<div class="sv151-box-head">${ICON}<b>${safe(lead)}</b></div><p class="small">${body}</p><button type="button" class="btn ${info.role === 'candidate' ? '' : 'ghost'} block" data-sv151-open="${safe(info.star_id)}">${info.role === 'candidate' ? 'Посмотреть и присоединиться' : 'Открыть группу'}</button>`;
    }
  }
  async function fill() {
    if (loading || !ready() || !signedIn()) {
      // Карточки могли появиться, пока шёл прошлый запрос (или до готовности клиента): проверить их чуть позже, а не пропустить.
      if (signedIn()) again = true;
      paint();
      if (!loading && again) {
        again = false;
        schedule(500);
      }
      return;
    }
    const ids = [
      ...new Set(
        [...document.querySelectorAll('[data-wish-id]')]
          .map(n => n.dataset.wishId)
          .concat([document.querySelector('#modal [data-sv151-box]')?.dataset.sv151Box])
      )
    ].filter(id => UUID.test(String(id)) && own(id));
    const need = ids
      .filter(id => {
        const c = cache.get(id);
        return !c || Date.now() - c.at > 60000;
      })
      .slice(0, 100);
    if (need.length) {
      loading = true;
      const my = gen;
      try {
        const data = await call('for_requests', { ids: need });
        // Пока шёл запрос, сменился аккаунт или кэш сбросили: ответ относится к прежнему состоянию — не сохранять его.
        if (my !== gen) {
          again = true;
          return;
        }
        const at = Date.now();
        let recheck = false;
        for (const id of need) {
          const info = data?.[id] || null;
          // Пустой ответ сразу после загрузки мог прийти до того, как сессия и данные устоялись:
          // перепроверить его дважды вскоре, а не держать пустым минуту.
          const n = nullChecks.get(id) || 0;
          if (!info && n < 2) {
            nullChecks.set(id, n + 1);
            cache.set(id, { info, at: at - 60000 + 4000 * (n + 1) });
            recheck = true;
          } else cache.set(id, { info, at });
        }
        failures = 0;
        if (recheck) setTimeout(() => schedule(0), 4000 + 50);
      } catch {
        // Ошибка (например, запрос прервала смена аккаунта при загрузке): повторить скоро и с нарастающей паузой,
        // а не ждать следующего изменения страницы — иначе плашка могла не появиться вовсе.
        if (my !== gen) {
          again = true;
          return;
        }
        failures++;
        const wait = Math.min(60000, 3000 * 2 ** (failures - 1));
        for (const id of need) cache.set(id, { info: null, at: Date.now() - 60000 + wait });
        again = false;
        schedule(wait + 50);
      } finally {
        loading = false;
        if (again) {
          again = false;
          schedule(50);
        }
      }
    }
    paint();
  }
  const schedule = (delay = 300) => {
    clearTimeout(timer);
    timer = setTimeout(() => void fill(), delay);
  };

  /* Блок в открытом своём желании. */
  function addBox(id) {
    const box = document.getElementById('modal');
    if (!box || !own(id) || box.querySelector('[data-sv151-box]')) return;
    const wrap = document.createElement('section');
    wrap.className = 'sv151-box';
    wrap.dataset.sv151Box = id;
    wrap.hidden = true;
    wrap.setAttribute('aria-live', 'polite');
    const anchor = box.querySelector('.request-price-v49');
    if (anchor) anchor.insertAdjacentElement('afterend', wrap);
    else (box.querySelector('.modalhead') || box.firstElementChild)?.insertAdjacentElement('afterend', wrap);
    schedule(50);
  }
  /* ГИММИ 159 (AUDIT-023): подписчик хука вместо обёртки showRequest. */
  gimmiCore.hooks.on(
    'request:shown',
    ({ id }) => {
      addBox(id);
      for (const delay of [280, 750])
        setTimeout(() => {
          try {
            addBox(id);
          } catch (e) {
            reportError('caught_error', 'stars-v151', 'addBox', e);
          }
        }, delay);
    },
    { order: 190, module: 'stars-v151' }
  );
  // Другие модули дорисовывают карточку изнутри и могут стереть плашку, не добавляя новых карточек:
  // тогда достаточно перерисовать плашки из уже полученных данных (без запроса к серверу), раз за кадр.
  let repaint = 0;
  const lost = r =>
    r.target.nodeType === 1 &&
    (r.target.closest?.('[data-wish-id]') ||
      [...r.removedNodes].some(n => n.nodeType === 1 && n.matches?.('[data-sv151-plaque]')));
  gimmiCore.dom.on(records => {
    // Новые карточки: плашку из кэша ставим сразу (до отрисовки кадра), иначе после каждой перерисовки списка
    // карточка 300 мс оставалась без плашки (мигание); свежие данные догружаются отдельно.
    if (
      records.some(r =>
        [...r.addedNodes].some(
          n => n.nodeType === 1 && (n.matches?.('[data-wish-id]') || n.querySelector?.('[data-wish-id]'))
        )
      )
    ) {
      if (cache.size) paint();
      schedule();
    } else if (!repaint && cache.size && records.some(lost))
      repaint = requestAnimationFrame(() => {
        repaint = 0;
        paint();
      });
  });

  /* ---------- Клики ---------- */
  document.addEventListener(
    'click',
    event => {
      const target = event.target.closest('[data-sv151-open],[data-sv151-login]');
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      if (target.dataset.sv151Login) {
        if (typeof closeModal === 'function') closeModal();
        if (typeof openAuth === 'function') openAuth();
        return;
      }
      void open(target.dataset.sv151Open);
    },
    true
  );

  /* ---------- Ссылка #star/<id> ---------- */
  const hashId = () => (location.hash.match(/^#star\/([0-9a-f-]{36})$/i) || [])[1] || null;
  let hashTries = 0;
  function fromHash() {
    const id = hashId();
    if (!id) return;
    if (!ready() || (!signedIn() && hashTries < 12)) {
      hashTries += 1;
      return void setTimeout(fromHash, 400);
    }
    hashTries = 0;
    history.replaceState(history.state, '', location.pathname + location.search);
    void open(id);
  }
  window.addEventListener('hashchange', fromHash);
  setTimeout(fromHash, 300);
  /* Гость вошёл со страницы созвездия — возвращаем его туда. */
  let was = signedIn();
  /* Аудит, п. 090: вход и выход — по событию gimmi:account вместо опроса раз в 0,7 с. */
  document.addEventListener('gimmi:account', () =>
    setTimeout(() => {
      const now = signedIn();
      if (now && !was) {
        reset();
        schedule(600);
        let id = null;
        try {
          id = sessionStorage.getItem('gimmi-star-v151');
          sessionStorage.removeItem('gimmi-star-v151');
        } catch {
          /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
        }
        if (id && UUID.test(id)) setTimeout(() => void open(id), 900);
      }
      if (!now && was) reset();
      was = now;
    }, 0)
  );

  /* ---------- Меню профиля и кабинет продавца ---------- */
  if (typeof fullProfileMenuV36 === 'function' && !fullProfileMenuV36.starsV151) {
    const base = fullProfileMenuV36;
    fullProfileMenuV36 = function (btn) {
      let html = base.apply(this, arguments);
      try {
        const add = (group, label, action) => {
          const at = html.indexOf(`data-profile-group="${group}"`);
          if (at < 0) return;
          const grid = html.indexOf('<div class="profile-menu-grid">', at);
          if (grid < 0) return;
          const pos = grid + '<div class="profile-menu-grid">'.length;
          html = html.slice(0, pos) + btn(label, action) + html.slice(pos);
          html = html.replace(
            new RegExp(
              `(data-profile-group="${group.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}">[^<]*<span class="profile-group-count">)(\\d+)`
            ),
            (m, a, n) => a + (Number(n) + 1)
          );
        };
        add('🛍️ Покупки', '✨ Мои группы «Вместе дешевле»', 'starsV151.openMine()');
        add('🎯 Продажи', '✨ Вместе дешевле · коллективный спрос', 'starsV151.openDemand()');
      } catch (e) {
        reportError('caught_error', 'stars-v151', 'sellerMenu', e);
      }
      return html;
    };
    fullProfileMenuV36.starsV151 = true;
  }
  /* «Толпой»: под сделками продавца — его групповые предложения в созвездиях. */
  if (typeof crowdLoadSellerDashboardV216 === 'function' && !crowdLoadSellerDashboardV216.starsV151) {
    const base = crowdLoadSellerDashboardV216;
    crowdLoadSellerDashboardV216 = async function () {
      const result = await base.apply(this, arguments);
      try {
        const host = document.getElementById('crowdSellerDashboardV216');
        if (!host || !signedIn()) {
          document.getElementById('starsSellerV151')?.remove();
          return result;
        }
        let box = document.getElementById('starsSellerV151');
        if (!box) {
          box = document.createElement('section');
          box.id = 'starsSellerV151';
          box.className = 'sv151-seller-host';
          host.insertAdjacentElement('afterend', box);
        }
        // ГИММИ 158 (AUDIT-131): пока шёл запрос, аккаунт мог смениться — чужие группы не показываем.
        const stamp = typeof accountStampV29 === 'function' ? accountStampV29() : null;
        const list = await call('my_offers');
        if (stamp && !accountCurrentV29(stamp)) return result;
        if (!box.isConnected) return result;
        if (!Array.isArray(list) || !list.length) {
          box.innerHTML = `<div class="card sv151-seller-teaser"><div class="row between"><b>${ICON} Групповые предложения</b></div><p class="small muted">«Вместе дешевле» — группы покупателей с похожими желаниями. Продавцам видно только число участников, объём и диапазон бюджетов.</p>
            <button type="button" class="btn ghost block" data-on-click="starsV151.openDemand()">Коллективный спрос</button></div>`;
          return result;
        }
        (await screens()).sellerDashboard(box, list);
      } catch (e) {
        reportError('caught_error', 'stars-v151', 'sellerDashboard', e);
      }
      return result;
    };
    crowdLoadSellerDashboardV216.starsV151 = true;
  }

  // Смена аккаунта (вход, выход, другой пользователь): ответы прежнего состояния не годятся.
  document.addEventListener('gimmi:account', () => {
    reset();
    failures = 0;
    schedule(300);
  });
  window.starsV151 = {
    open,
    openMine,
    openDemand,
    call,
    screens,
    refresh: () => {
      reset();
      schedule(0);
    },
    state: id => {
      const c = cache.get(id);
      return c ? { info: c.info, age: Date.now() - c.at } : null;
    },
    ICON
  };
})();
