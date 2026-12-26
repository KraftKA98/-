/* ГИММИ 161 (AUDIT-156, DES-30): «Комната сделки» — своё желание с предложениями как рабочее место.
   Предложения — строками (продавец, доверие, последняя реплика, цена). Строка открывает продавца: на телефоне —
   нижним листом, на компьютере — в правой панели вместо карточки желания. В листе — полное предложение
   (та же карточка со всеми кнопками), последние сообщения и поле ответа; там же — «Выбрать продавца».
   «Сравнить» превращает строки в таблицу на месте. На компьютере слева — список своих желаний (три панели).
   Карточки предложений рисует прежний код (drawDetailedRequestOffers); здесь они только прячутся в списке
   и переносятся в лист при открытии. Ничего из прежних действий не убрано. */
(() => {
  const box = document.getElementById('modal');
  if (!box || !window.gimmiCore) return;
  const C = gimmiCore,
    h = C.html;
  const VIEW_KEY = 'gimmi-room-view';
  let room = null;

  const list = () => (room?.list?.isConnected ? room.list : null);
  const reqOf = id => (typeof requests !== 'undefined' ? requests : []).find(r => r.id === id);
  const dealOf = id => C.dealOf(id);
  const offersOf = r => {
    const all = (typeof offers !== 'undefined' ? offers : []).filter(o => o.request_id === r.id);
    return typeof sortedRequestOffers === 'function'
      ? sortedRequestOffers(all, (typeof offerSortByRequest !== 'undefined' && offerSortByRequest.get(r.id)) || 'new')
      : all;
  };
  const repOf = o => (typeof offerReputation === 'function' ? offerReputation(o) : null);
  const nameOf = (o, i) => {
    const rep = repOf(o);
    return rep && !rep.error && rep.name ? rep.name : 'Продавец ' + (i + 1);
  };
  const trustOf = o => {
    const rep = repOf(o);
    if (!rep) return 'Загружаем рейтинг…';
    if (rep.error) return 'Рейтинг недоступен';
    return rep.count
      ? '★ ' + rep.average.toFixed(1).replace('.', ',') + ' · ' + C.plural(rep.count, 'оценка', 'оценки', 'оценок')
      : 'Пока без оценок';
  };
  /* Уровень доверия — из значка, который trust-v151.js рисует в карточке предложения («Высокое доверие 81», «Новый продавец»). */
  const trustChip = o => {
    const c =
      list()?.querySelector('[data-offer-id="' + CSS.escape(o.id) + '"] [data-trust-chip-v151]') ||
      room?.pane?.querySelector('.g-room-card [data-trust-chip-v151]');
    if (!c || (room?.open !== o.id && !list()?.contains(c))) return '';
    return [c.querySelector(':scope > span')?.textContent, c.querySelector(':scope > b')?.textContent]
      .filter(Boolean)
      .join(' ')
      .trim();
  };
  /* 164.3.89 (аудит, п. 159): кто продаёт — компания, ИП или частное лицо — видно уже в списке, до открытия карточки. */
  const statusOf = o => (typeof sellerStatus164 === 'object' ? sellerStatus164.text(o.seller_id) : '');
  const trustLine = o => [statusOf(o), trustChip(o), trustOf(o)].filter(Boolean).join(' · ');
  /* Новый аудит, п. 518: проверенные отзывы с другой площадки — своей строкой: в строке доверия её обрезало бы многоточием. */
  const reputeLine = o => { const x = window.gimmiRepute?.line(o.seller_id); return x ? h`<span class="g-room-repute">${x}</span>` : ''; };
  const initial = s =>
    (
      String(s)
        .replace(/^[«"\s]+/, '')
        .charAt(0) || '·'
    ).toUpperCase();
  const daysOf = o => {
    try {
      return typeof offerDaysV33 === 'function' ? offerDaysV33(o) : null;
    } catch (e) {
      C.report('room-days', 'room-v161', e);
      return null;
    }
  };
  const totalOf = o => {
    try {
      return typeof offerTotalV33 === 'function' ? offerTotalV33(o) : Number(o.price);
    } catch (e) {
      C.report('room-total', 'room-v161', e);
      return null;
    }
  };
  const unavailable = o => (typeof offerUnavailableV55 === 'function' ? offerUnavailableV55(o) : '');
  const clock = iso => {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '';
    return d.toDateString() === new Date().toDateString()
      ? d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  };
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);

  /* Отметки «Дешевле всех» и «Быстрее всех» — только когда есть с чем сравнить и победитель один. */
  function marks(all) {
    if (all.length < 2) return {};
    const one = vals => {
      const ok = vals.filter(([, v]) => v != null && Number.isFinite(v));
      if (ok.length < 2) return null;
      const min = Math.min(...ok.map(([, v]) => v));
      const w = ok.filter(([, v]) => v === min);
      return w.length === 1 ? w[0][0] : null;
    };
    return {
      cheap: one(all.map(o => [o.id, totalOf(o) ?? Number(o.price)])),
      fast: one(all.map(o => [o.id, daysOf(o)]))
    };
  }

  function lastLine(id) {
    const rows = room.msgs.get(id);
    const m = rows && rows[rows.length - 1];
    if (!m) return room.msgsReady ? 'Переписки пока нет' : '';
    return (m.sender_id === me() ? 'Ты: ' : '') + (m.body || 'Вложение');
  }

  function rowsMarkup(r, all) {
    const mk = marks(all);
    return h`<ul class="g-room-rows" aria-label="Предложения продавцов">${all.map((o, i) => {
      const off = unavailable(o);
      const tag = off ? 'Недоступно' : window.gimiOfferUpdatesV124?.mark(o.id) ? 'Обновлено' : mk.cheap === o.id ? 'Дешевле всех' : mk.fast === o.id ? 'Быстрее всех' : '';
      return h`<li><button type="button" class="g-room-row${off ? ' is-off' : ''}" data-action="room-open" data-offer="${o.id}" aria-expanded="${room.open === o.id}" aria-controls="gRoomSheet"><span class="g-room-ava" aria-hidden="true">${initial(nameOf(o, i))}</span><span class="g-room-who"><b>${nameOf(o, i)}</b><span class="g-room-trust">${trustLine(o)}</span>${reputeLine(o)}<span class="g-room-last">${lastLine(o.id)}</span></span><span class="g-room-price"><b>${C.money(o.price)}</b>${tag ? h`<span class="g-room-tag">${tag}</span>` : ''}</span></button></li>`;
    })}</ul>`.toString();
  }

  function barMarkup(r, all) {
    const seg = (v, label, dis) =>
      h`<button type="button" class="g-room-seg-b" data-action="room-view" data-view="${v}" aria-pressed="${room.view === v}" ${dis ? h.raw('disabled') : ''}>${label}</button>`;
    return h`<div class="g-room-seg" role="group" aria-label="Вид предложений">${seg('feed', 'Лента')}${seg('cmp', 'Сравнить', all.length < 2)}</div><p class="g-room-hint">${C.plural(all.length, 'предложение', 'предложения', 'предложений')} · открой продавца, чтобы поговорить и выбрать</p>`.toString();
  }

  function cmpMarkup(r, all) {
    const best = (vals, dir = 1) => {
      const ok = vals.filter(v => v != null && Number.isFinite(v));
      if (ok.length < 2) return null;
      const b = dir > 0 ? Math.min(...ok) : Math.max(...ok);
      return ok.filter(v => v === b).length === ok.length ? null : b;
    };
    const goods = typeof offerGoodsCategory === 'function' && offerGoodsCategory(r.category);
    const warranty = typeof offerWarrantyCategory === 'function' && offerWarrantyCategory(r.category);
    const terms = o => (typeof offerTerms === 'function' ? offerTerms(o) : {});
    const rows = [
      ['Цена', o => C.money(o.price), o => Number(o.price), 1],
      [
        'Итого',
        o => (typeof offerTotalText === 'function' ? offerTotalText(o, r.category) : C.money(o.price)),
        o => totalOf(o),
        1
      ],
      [
        'Срок',
        o => (typeof offerDaysTextV33 === 'function' ? offerDaysTextV33(o) : terms(o).handover || 'Уточнить'),
        o => daysOf(o),
        1
      ],
      ...(goods
        ? [
            ['Состояние', o => terms(o).condition || 'Уточнить', null, 0],
            ['Получение', o => (typeof offerDeliveryText === 'function' ? offerDeliveryText(o) : 'Уточнить'), null, 0]
          ]
        : []),
      ...(warranty
        ? [
            [
              'Гарантия',
              o => (typeof offerWarrantyText === 'function' ? offerWarrantyText(o) : 'Уточнить'),
              o => {
                const m = Number(terms(o).warranty_months);
                return Number.isFinite(m) && m > 0 ? m : null;
              },
              -1
            ]
          ]
        : []),
      ['Кто продаёт', o => statusOf(o) || 'Не указано', null, 0],
      [
        'Доверие',
        o => trustOf(o),
        o => {
          const rep = repOf(o);
          return rep && !rep.error && rep.count ? rep.average : null;
        },
        -1
      ],
      [
        'С желанием',
        o => {
          if (typeof offerFit !== 'function') return '—';
          const f = offerFit(r, o);
          return f.mismatch ? 'Есть отличия' : f.unknown ? 'Нужно уточнить' : 'Совпадает';
        },
        null,
        0
      ]
    ];
    const body = rows.map(([label, text, num, dir]) => {
      const b = num ? best(all.map(num), dir) : null;
      return h`<tr><th scope="row">${label}</th>${all.map(o => {
        const win = b != null && num(o) === b;
        return h`<td class="${win ? 'is-best' : ''}">${text(o)}</td>`;
      })}</tr>`;
    });
    return h`<div class="g-room-scroll" role="region" tabindex="0" aria-label="Сравнение предложений"><table class="g-room-table"><thead><tr><th scope="col"><span class="sr-only">Условие</span></th>${all.map((o, i) => h`<th scope="col"><button type="button" class="g-room-colb" data-action="room-open" data-offer="${o.id}">${nameOf(o, i)}</button></th>`)}</tr></thead><tbody>${body}</tbody></table></div><p class="g-room-note">Выделено лучшее значение в строке. Нажми на продавца, чтобы открыть его предложение и переписку.</p><button type="button" class="g-btn g-btn--ghost g-btn--block" data-action="room-detail-cmp">Подробное сравнение с фото и описаниями</button>`.toString();
  }

  function navMarkup(r) {
    const mine = (typeof requests !== 'undefined' ? requests : []).filter(
      x => x.buyer_id === me() && x.status === 'open' && !x.is_hidden
    );
    if (!mine.some(x => x.id === r.id)) mine.unshift(r);
    const all = typeof offers !== 'undefined' ? offers : [];
    return h`<h3 class="g-room-navh">Мои желания</h3><ul>${mine.slice(0, 30).map(x => {
      const n = all.filter(o => o.request_id === x.id).length;
      return h`<li><button type="button" class="g-room-wish" data-action="room-wish" data-id="${x.id}" ${x.id === r.id ? h.raw('aria-current="page"') : ''}><span class="g-room-wt">${x.title}</span><span class="g-room-wn">${n ? C.plural(n, 'предложение', 'предложения', 'предложений') : 'Пока без предложений'}</span></button></li>`;
    })}</ul>`.toString();
  }

  /* Выбранный вид («Лента» или «Сравнить») помнится до конца сеанса; если хранилище закрыто — только до перезагрузки. */
  function remember(value) {
    try {
      if (value === undefined) return sessionStorage.getItem(VIEW_KEY);
      sessionStorage.setItem(VIEW_KEY, value);
    } catch (e) {
      C.report('room-view', 'room-v161', e);
    }
    return null;
  }
  /* 164.3.61 (аудит, п. 071): «Ответ пришёл». Какие предложения человек уже видел в своём желании, помним на этом
     устройстве (только номера предложений, по желаниям). Новое со времени прошлого просмотра выезжает с золотой
     подсветкой, рядом со счётчиком — «+N новых», на телефоне — короткая вибрация, если браузер её разрешает.
     При выключенных анимациях — только подсветка без движения (screens-v159.css). */
  const SEEN_KEY = 'gimmi-room-seen-v164';
  const FRESH_MS = 3 * 864e5; // первый просмотр желания: новыми считаем предложения за последние трое суток
  function seenStore(value) {
    try {
      if (value === undefined) return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {};
      localStorage.setItem(SEEN_KEY, JSON.stringify(value));
    } catch (e) {
      C.report('room-seen', 'room-v161', e);
    }
    return {};
  }
  function arrivals(r, all) {
    const store = seenStore(), key = me() + ':' + r.id, known = store[key];
    const ids = all.map(o => o.id);
    const fresh = all.filter(o =>
      known ? !known.includes(o.id) : Date.now() - new Date(o.created_at).getTime() < FRESH_MS
    ).map(o => o.id);
    if (!known || fresh.length) {
      store[key] = ids.slice(-200);
      const keys = Object.keys(store);
      for (const k of keys.slice(0, Math.max(0, keys.length - 100))) delete store[k]; // не копим старые желания
      seenStore(store);
    }
    return fresh;
  }
  const still = () =>
    document.documentElement.dataset.motionV64 === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  function celebrate(r, all) {
    // Новые считаем один раз на открытие желания; строки потом перерисовываются (догрузились сообщения) —
    // подсветку возвращаем, а анимацию продолжаем с того же места (отрицательная задержка), а не запускаем заново.
    if (room.freshFor !== r.id) Object.assign(room, { freshFor: r.id, fresh: arrivals(r, all), freshAt: performance.now(), freshPlayed: false });
    const fresh = room.fresh;
    if (!fresh.length || !room.rows) return;
    const spent = performance.now() - room.freshAt;
    for (const id of fresh.slice(0, 3)) {
      const row = room.rows.querySelector('[data-offer="' + CSS.escape(id) + '"]');
      if (!row || row.classList.contains('is-new')) continue;
      row.classList.add('is-new');
      if (spent < 520) row.style.animationDelay = -Math.max(1, Math.round(spent)) + 'ms';
      else row.classList.add('is-seen');
    }
    const hint = room.bar?.querySelector('.g-room-hint');
    if (hint && !hint.querySelector('.g-room-new')) {
      const badge = document.createElement('span');
      badge.className = 'g-room-new' + (room.freshPlayed ? ' is-seen' : '');
      badge.textContent = '+' + fresh.length + ' ' + C.pluralWord(fresh.length, 'новое', 'новых', 'новых');
      hint.append(' ', badge);
    }
    if (room.freshPlayed) return;
    room.freshPlayed = true;
    if (!still() && document.visibilityState === 'visible' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(30); } catch { return; } // без разрешения браузер просто молчит
    }
  }

  const put = (el, markup) => {
    if (el && el.dataset.sig !== markup) {
      el.dataset.sig = markup;
      el.innerHTML = markup;
    }
  };

  function sync() {
    room && (room.raf = 0);
    const host = list();
    if (!host) return;
    const r = reqOf(room.rid);
    if (!r) return;
    const all = offersOf(r);
    // Во время обновления (refreshAll) список предложений на миг пуст — «комнату» не разбираем, ждём новых данных.
    if (!all.length) return;
    // Продавец выбран — дальше прежний вид «Ты выбрал продавца» (chosen-v157.js).
    if (dealOf(r.id)) {
      teardown();
      return;
    }
    if (room.open) {
      if (!all.some(o => o.id === room.open)) close(false);
      else {
        // Прежний код перерисовал список — свежую карточку открытого предложения переносим в лист.
        const fresh = host.querySelector(':scope > [data-offer-id="' + CSS.escape(room.open) + '"]');
        const slot = room.pane.querySelector('.g-room-card');
        if (fresh && slot) slot.replaceChildren(fresh);
        // п. 588: продавец стал недоступен или вернулся — кнопка «Выбрать» в открытом листе меняется сразу.
        put(room.pane.querySelector('.g-room-foot'), footMarkup(r, all.find(o => o.id === room.open)));
      }
    }
    if (room.view === 'cmp' && all.length < 2) room.view = 'feed';
    room.wrap.dataset.view = room.view;
    put(room.bar, barMarkup(r, all));
    put(room.rows, rowsMarkup(r, all));
    celebrate(r, all);
    if (room.view === 'cmp') put(room.cmp, cmpMarkup(r, all));
    if (room.nav) put(room.nav, navMarkup(r));
  }
  const later = () => {
    if (room && !room.raf) room.raf = requestAnimationFrame(sync);
  };

  async function loadMsgs(ids) {
    if (!ids.length || typeof db === 'undefined' || !db) return;
    const stamp = typeof accountStampV29 === 'function' ? accountStampV29() : null,
      rid = room.rid;
    const { data, error } = await db
      .from('messages')
      .select('id,offer_id,sender_id,body,created_at')
      .in('offer_id', ids)
      .order('created_at', { ascending: false })
      .limit(200);
    if (!room || room.rid !== rid || (stamp && typeof accountCurrentV29 === 'function' && !accountCurrentV29(stamp)))
      return;
    if (error) throw error;
    const by = new Map(ids.map(id => [id, []]));
    for (const m of data || []) {
      const a = by.get(m.offer_id);
      if (a && a.length < 20) a.push(m);
    }
    for (const [id, a] of by) room.msgs.set(id, a.reverse());
    room.msgsReady = true;
    later();
    paintChat();
  }

  function paintChat() {
    const host = room?.pane?.querySelector('.g-room-msgs');
    if (!host || !room.open) return;
    const rows = (room.msgs.get(room.open) || []).slice(-6);
    host.innerHTML = rows.length
      ? h`${rows.map(m => h`<p class="g-room-msg${m.sender_id === me() ? ' is-me' : ''}"><span>${m.body || 'Вложение'}</span><time datetime="${m.created_at}">${clock(m.created_at)}</time></p>`)}`.toString()
      : room.msgsReady
        ? '<p class="g-room-empty">Переписки пока нет. Задай вопрос продавцу — ответ придёт сюда и в уведомления.</p>'
        : '<p class="g-room-empty">Загружаем переписку…</p>';
  }

  function footMarkup(r, o) {
    if (r.status !== 'open' || r.is_hidden) return '';
    // Новый аудит, п. 588: продавец пока недоступен — «Выбрать» не показываем.
    if (window.gimiStatesV121?.row(o.id)?.seller_off)
      return '<p class="g-room-note">Продавец сейчас недоступен — выбрать его пока нельзя.</p>';
    return h`<button type="button" class="g-btn g-btn--primary g-btn--l g-btn--block" data-action="room-select" data-offer="${o.id}" data-auction-select="${r.id}">Выбрать продавца</button>`.toString();
  }

  function open(id, from) {
    const host = list();
    if (!host) return;
    const r = reqOf(room.rid),
      all = r ? offersOf(r) : [],
      o = all.find(x => x.id === id);
    if (!o) return;
    if (room.open && room.open !== id) close(false);
    room.open = id;
    room.from = from || null;
    const i = all.indexOf(o);
    room.pane.innerHTML =
      h`<div class="g-room-veil" data-action="room-close" aria-hidden="true"></div><section class="g-room-sheet" id="gRoomSheet" role="region" aria-labelledby="gRoomSheetTitle"><header class="g-room-ph"><span class="g-room-ava" aria-hidden="true">${initial(nameOf(o, i))}</span><span class="g-room-pt"><b id="gRoomSheetTitle" tabindex="-1">${nameOf(o, i)}</b><span>${[statusOf(o), trustOf(o), C.money(o.price)].filter(Boolean).join(' · ')}</span></span><button type="button" class="g-room-x" data-action="room-close" aria-label="Закрыть продавца">×</button></header><div class="g-room-body"><div class="g-room-card"></div><section class="g-room-chat" aria-label="Переписка с продавцом"><h4 class="g-room-ch">Переписка</h4><div class="g-room-msgs" aria-live="polite"></div><form class="g-room-send" data-offer="${o.id}"><label class="sr-only" for="gRoomText">Сообщение продавцу</label><textarea id="gRoomText" name="body" rows="2" maxlength="2000" placeholder="Сообщение продавцу"></textarea><button type="submit" class="g-btn g-btn--secondary">Отправить</button></form><button type="button" class="mini-link g-room-all" data-action="room-chat" data-offer="${o.id}">Вся переписка, файлы и звонок →</button></section></div><footer class="g-room-foot">${h.raw(footMarkup(r, o))}</footer></section>`.toString();
    const card = host.querySelector(':scope > [data-offer-id="' + CSS.escape(id) + '"]');
    if (card) room.pane.querySelector('.g-room-card').append(card);
    box.classList.add('g-room-open');
    if (typeof updateAuctionControls === 'function') updateAuctionControls(r.id);
    paintChat();
    sync();
    // Фокус — на имя продавца вверху листа: фокус на всём листе заставлял окно прокручиваться (viewportComfortV54).
    room.pane.querySelector('#gRoomSheetTitle').focus({ preventScroll: true });
    if (!room.msgs.has(id)) loadMsgs([id]).catch(e => C.report('room-msgs', 'room-v161', e));
  }

  function close(focusBack = true) {
    if (!room || !room.open) return;
    const id = room.open,
      host = list(),
      card = room.pane.querySelector('.g-room-card > [data-offer-id]');
    if (card && host) host.append(card);
    room.open = null;
    room.pane.replaceChildren();
    box.classList.remove('g-room-open');
    sync();
    if (focusBack && room)
      (room.rows.querySelector('[data-offer="' + CSS.escape(id) + '"]') || room.from)?.focus?.({ preventScroll: true });
  }

  function teardown() {
    if (!room) return;
    room.observer?.disconnect();
    if (room.raf) cancelAnimationFrame(room.raf);
    if (room.open) close(false);
    room.wrap?.remove();
    room.nav?.remove();
    room.pane?.remove();
    box.classList.remove('g-room', 'g-room-open');
    room = null;
  }

  function setup(request) {
    const host = box.querySelector('#requestOffers'),
      side = box.querySelector('.wish-side-v157'),
      main = box.querySelector('.wish-main-v157');
    if (!host || !side || !main) {
      teardown();
      return;
    }
    const same = room && room.rid === request.id;
    const keep = same
      ? {
          msgs: room.msgs,
          msgsReady: room.msgsReady,
          view: room.view,
          open: room.open,
          draft: room.pane?.querySelector('textarea')?.value || '',
          at: room.at
        }
      : null;
    if (room) {
      room.observer?.disconnect();
      room.wrap?.remove();
      room.nav?.remove();
      room.pane?.remove();
    }
    const view = remember() === 'cmp' ? 'cmp' : 'feed';
    room = {
      rid: request.id,
      list: host,
      open: null,
      raf: 0,
      view: keep?.view || view,
      msgs: keep?.msgs || new Map(),
      msgsReady: !!keep?.msgsReady,
      at: keep?.at || 0
    };
    room.wrap = document.createElement('div');
    room.wrap.className = 'g-room-wrap';
    room.bar = document.createElement('div');
    room.bar.className = 'g-room-bar';
    room.rows = document.createElement('div');
    room.rows.className = 'g-room-list';
    room.cmp = document.createElement('div');
    room.cmp.className = 'g-room-cmp';
    room.wrap.append(room.bar, room.rows, room.cmp);
    host.after(room.wrap);
    room.pane = document.createElement('div');
    room.pane.className = 'g-room-pane';
    side.append(room.pane);
    room.pane.addEventListener('submit', send);
    room.nav = document.createElement('nav');
    room.nav.className = 'g-room-nav';
    room.nav.setAttribute('aria-label', 'Мои желания');
    main.prepend(room.nav);
    box.classList.add('g-room');
    // Прежний код перерисовывает список предложений (сортировка, рейтинги, обновление) и дорисовывает значки доверия —
    // следим только за этим узлом.
    room.observer = new MutationObserver(later);
    room.observer.observe(host, { childList: true, subtree: true });
    sync();
    // Окно перерисовали (обновление данных) — открытый продавец и недописанное сообщение остаются.
    if (keep?.open && offersOf(request).some(o => o.id === keep.open)) {
      open(keep.open);
      const t = room.pane.querySelector('textarea');
      if (t && keep.draft) t.value = keep.draft;
    }
    fresh();
  }
  /* Последние сообщения — одним запросом на все предложения желания, не чаще раза в 15 секунд. */
  function fresh(force) {
    if (!room || (!force && Date.now() - room.at < 15000)) return;
    room.at = Date.now();
    const r = reqOf(room.rid);
    loadMsgs(r ? offersOf(r).map(o => o.id) : []).catch(e => C.report('room-msgs', 'room-v161', e));
  }

  async function send(e) {
    const form = e.target.closest?.('.g-room-send');
    if (!form) return;
    e.preventDefault();
    const input = form.elements.body,
      body = input.value.trim(),
      id = form.dataset.offer,
      btn = form.querySelector('[type=submit]');
    if (!body) {
      input.focus();
      return;
    }
    if (typeof approveMessageText === 'function' && !approveMessageText(body)) return;
    if (typeof comfortRpcV54 !== 'function') {
      if (typeof openChat === 'function') openChat(id);
      return;
    }
    btn.disabled = true;
    try {
      await comfortRpcV54('send', { kind: 'offer', context_id: id, body, reply_id: null, token: crypto.randomUUID() });
      if (!room || room.open !== id) return;
      input.value = '';
      await loadMsgs([id]);
    } catch (err) {
      C.report('room-send', 'room-v161', err);
      if (typeof toast === 'function') toast('Сообщение не отправлено: ' + C.humanError(err));
    } finally {
      btn.disabled = false;
    }
  }

  C.actions.on('room-open', el => {
    if (room) {
      if (room.open === el.dataset.offer && el.classList.contains('g-room-row')) close();
      else open(el.dataset.offer, el);
    }
  });
  C.actions.on('room-close', () => close());
  C.actions.on('room-view', el => {
    if (!room || el.disabled) return;
    room.view = el.dataset.view === 'cmp' ? 'cmp' : 'feed';
    remember(room.view);
    sync();
  });
  C.actions.on('room-detail-cmp', () => {
    if (!room || typeof comparisonOfferIds === 'undefined' || typeof openOfferComparison !== 'function') return;
    const r = reqOf(room.rid),
      all = r ? offersOf(r) : [];
    const picked = [...comparisonOfferIds].filter(id => all.some(o => o.id === id));
    if (picked.length < 2) {
      comparisonOfferIds.clear();
      all.slice(0, 3).forEach(o => comparisonOfferIds.add(o.id));
    }
    openOfferComparison();
  });
  C.actions.on('room-select', el => {
    if (typeof selectOffer === 'function') selectOffer(el.dataset.offer);
  });
  C.actions.on('room-chat', el => {
    if (typeof openChat === 'function') openChat(el.dataset.offer);
  });
  C.actions.on('room-wish', el => {
    if (room && el.dataset.id !== room.rid && typeof showRequest === 'function') showRequest(el.dataset.id);
  });

  // Escape закрывает сначала лист продавца, потом — окно.
  document.addEventListener(
    'keydown',
    e => {
      if (e.key !== 'Escape' || !room?.open || !box.contains(room.pane)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    },
    true
  );

  /* Своё желание без предложений в момент показа (например, окно перерисовали посреди обновления, когда список
     предложений ещё пуст) — запоминаем его и собираем «комнату», когда после обновления предложения появятся. */
  let waiting = null;
  C.hooks.on('request:shown', ({ request } = {}) => {
    try {
      const mine = !!request && !!me() && request.buyer_id === me();
      waiting = mine ? request.id : null;
      if (mine && offersOf(request).length && !dealOf(request.id)) setup(request);
      else teardown();
    } catch (e) {
      C.report('room-setup', 'room-v161', e);
    }
  });
  C.hooks.on('refresh:done', () => {
    try {
      if (room && list()) {
        later();
        fresh();
        return;
      }
      const r = waiting && reqOf(waiting);
      if (r && box.querySelector('#requestOffers')?.dataset.requestId === r.id && offersOf(r).length && !dealOf(r.id))
        setup(r);
    } catch (e) {
      C.report('room-refresh', 'room-v161', e);
    }
  });
  // Новый аудит, п. 588: продавец стал недоступен или вернулся — список и лист продавца перерисовываются.
  document.addEventListener('gimmi:states', later);
  C.hooks.on('modal:closed', () => {
    waiting = null;
    teardown();
  });
  C.hooks.on('navigate:before', () => {
    waiting = null;
    teardown();
  });
})();
