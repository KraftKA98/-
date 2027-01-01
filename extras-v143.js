/* Гимми 143 — пять небольших возможностей.
   1) Просмотры: автор видит в карточке своего желания, сколько разных людей его открыли. Кто смотрел — не хранится.
   2) Продление из уведомления: «Желание скоро закроется» → одна кнопка продлевает на прежний срок.
   3) Памятка о безопасной сделке вверху переписки. При каждом открытии чата видна только ссылка.
   4) Город: выбранный в фильтре ленты город запоминается на устройстве и подставляется при следующем заходе;
      рядом с лентой видно, что фильтр включён, и его можно снять одним нажатием.
   5) Подсказка бюджета в форме желания: обычный разброс бюджетов в выбранной подкатегории (если желаний там хватает). */
(() => {
  'use strict';
  gimmiCore.style('small-chat-v164', `.inbox-last-row-v164{display:flex;align-items:baseline;gap:6px;min-width:0}
.inbox-last-row-v164>.inbox-last-v158{flex:1;min-width:0}
.inbox-last-row-v164>time{flex:none;font-size:var(--fs-13);color:var(--muted)}
@media(max-width:360px){
#modal:has(#noticePanelV36) .modalhead h2{font-size:var(--fs-18);white-space:nowrap;min-width:0}
#modal.chat-modal :is(.dm-chat-person,.chat-thread-heading-v36){gap:4px}
#modal.chat-modal .safe-v143{flex:1 0 86px;min-width:86px}
#modal.chat-modal .safe-v143>.mini-link{font-size:var(--fs-13)}
}`, 'screens');
  const safe = gimmiCore.esc;
  const form = (n, one, few, many) => {
    const a = n % 10,
      b = n % 100;
    return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  };
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const ready = () => typeof db !== 'undefined' && !!db;
  const store = {
    get(key) {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value);
      } catch {
        /* хранилище недоступно */
      }
    }
  };
  const rows = () => (typeof requests !== 'undefined' ? requests : []);
  const viewKey = () => {
    try {
      return String(viewCurrentV50?.key || '');
    } catch {
      return '';
    }
  };
  const modalNode = () => document.querySelector('.overlay.show .modal');

  /* ---------- 1. Просмотры ---------- */
  const sent = new Set(),
    counts = new Map(),
    asking = new Set();
  function device() {
    let id = store.get('gimi_device_v143');
    if (!/^[0-9a-f-]{36}$/.test(id || '')) {
      id = crypto.randomUUID ? crypto.randomUUID() : '';
      if (id) store.set('gimi_device_v143', id);
    }
    return id || null;
  }
  // 164.3.79 (аудит, п. 256): позвать знакомого продавца и увидеть, открыл ли он ссылку и ответил ли.
  const paintInvites = (box, row, sent) => {
    const old = box.querySelector('[data-invites-v164]'),
      open = row.status === 'open' && !row.is_hidden && requestIsCurrent(row) && !auctionOverV164(row), // аудит 119, п. 821: зовём, только пока ответ примут
      state = sent
        ? `Приглашений отправлено: ${sent.sent} · открыто: ${sent.opened} · с ответом: ${sent.answered}`
        : '';
    /* Предложения уже есть — первый экран за ними: строка встаёт под списком. */
    const list = (typeof offers !== 'undefined' ? offers : []).some(o => o.request_id === row.id)
      ? box.querySelector('#requestOffers')?.closest('.wish-offers-v132')
      : null;
    const key = [row.id, open, state, !!list].join('|');
    if (old?.dataset.invitesV164 === key) return;
    old?.remove();
    const anchor =
      list || box.querySelector('.request-lifetime-panel, .fold-v121') || box.querySelector('[data-share-bottom-v141]');
    if (!anchor || (!open && !state)) return;
    const line = document.createElement('p');
    line.className = 'small muted';
    line.dataset.invitesV164 = key;
    line.innerHTML = gimmiCore.html`${open ? gimmiCore.html`Знаешь, кто может это продать? <button type="button" class="mini-link" data-action="invite-seller-v158" data-id="${row.id}">Отправить ему ссылку</button>` : ''}${open && state ? gimmiCore.html`<br>` : ''}${state}`;
    if (list) list.append(line);
    else (anchor.closest('.fold-v121') || anchor).before(line);
  };
  window.addEventListener('gimmi:invited', () => {
    counts.clear();
    paintViews();
  });
  function paintViews() {
    const key = viewKey(),
      box = modalNode();
    if (!box || !key.startsWith('request:') || !ready()) return;
    const id = key.slice(8),
      row = rows().find(r => r.id === id);
    if (!row) return;
    const mine = row.buyer_id === me();
    if (!mine) {
      if (row.status === 'open' && !row.is_hidden && !sent.has(id) && (me() || window.gimmiCookies?.analytics() === true)) {
        sent.add(id);
        db.rpc('gimi_wish_view_v143', { p_request_id: id, p_device: me() ? null : device() }).then(
          () => {},
          () => {
            sent.delete(id);
          }
        );
      }
      return;
    }
    const stamp = me() + ':' + id;
    if (!counts.has(stamp)) {
      if (asking.has(stamp)) return;
      asking.add(stamp);
      db.rpc('gimi_wish_views_v143', { p_ids: [id] }).then(
        ({ data, error }) => {
          asking.delete(stamp);
          counts.set(stamp, error ? null : { n: Number(data?.[id]) || 0, sent: data?.invites?.[id] || null });
          setTimeout(() => counts.delete(stamp), 120000);
          paintViews();
        },
        () => {
          asking.delete(stamp);
          counts.set(stamp, null);
        }
      );
      return;
    }
    const got = counts.get(stamp),
      old = box.querySelector('[data-views-v143]');
    if (got === null) {
      old?.remove();
      return;
    }
    const { n, sent: invites } = got;
    const text = n
      ? `Желание ${form(n, 'открыл', 'открыли', 'открыли')} ${n} ${form(n, 'человек', 'человека', 'человек')}`
      : 'Желание пока никто не открывал';
    paintInvites(box, row, invites);
    if (old) {
      if (old.dataset.viewsV143 !== id || old.textContent !== text) {
        old.dataset.viewsV143 = id;
        old.textContent = text;
      }
      return;
    }
    const anchor =
      box.querySelector('.request-lifetime-panel, .fold-v121') || box.querySelector('[data-share-bottom-v141]');
    if (!anchor) return;
    const line = document.createElement('p');
    line.className = 'views-v143 small';
    line.dataset.viewsV143 = id;
    line.textContent = text;
    (anchor.closest('.fold-v121') || anchor).before(line);
  }

  /* ---------- 2. Продление из уведомления ---------- */
  window.renewFromNoticeV143 = async function (noticeId, button) {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    if (button) {
      if (button.disabled) return;
      button.disabled = true;
    }
    const owner = me(),
      say = text => {
        if (typeof toast === 'function') toast(text);
      };
    try {
      const n = await db
        .from('notifications')
        .select('id,recipient_id,request_id,request_event')
        .eq('id', noticeId)
        .maybeSingle();
      if (n.error) throw n.error;
      if (me() !== owner) return;
      if (!n.data || n.data.recipient_id !== owner || n.data.request_event !== 'request_expiring' || !n.data.request_id)
        throw Error('Уведомление недоступно');
      const r = await db.from('requests').select(requestFieldsV138).eq('id', n.data.request_id).maybeSingle();
      if (r.error) throw r.error;
      const row = r.data;
      if (!row || row.buyer_id !== owner || row.is_hidden) throw Error('Желание уже недоступно');
      const days = [7, 14, 30, 90].includes(Number(row.valid_for_days)) ? Number(row.valid_for_days) : 30;
      const done = await db.rpc('hochu_request_renew_v248', {
        p_request_id: row.id,
        p_days: days,
        p_expected_revision: row.revision
      });
      if (done.error) throw done.error;
      if (me() !== owner) return;
      if (!done.data?.id) throw Error('Сервер не подтвердил продление');
      const item = rows().find(x => x.id === done.data.id);
      if (item) Object.assign(item, done.data);
      else rows().push(done.data);
      if (typeof markAuctionNoticeRead === 'function') {
        try {
          await markAuctionNoticeRead(noticeId, owner);
        } catch {
          /* продление уже выполнено */
        }
      }
      const until = done.data.expires_at
        ? new Date(done.data.expires_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
        : '';
      say(until ? 'Желание продлено до ' + until : 'Желание продлено');
      if (button) {
        button.textContent = 'Продлено';
      }
      if (typeof loadNotifications === 'function') void loadNotifications();
      if (typeof renderAll === 'function') renderAll();
    } catch (error) {
      if (button) button.disabled = false;
      if (me() === owner) say(error?.message || 'Не удалось продлить желание');
    }
  };

  /* ---------- 3. Памятка о безопасной сделке ---------- */
  const SAFE_HTML = folded => `<button type="button" class="mini-link" aria-controls="safeBodyV143" aria-expanded="${!folded}" data-safe-${folded ? 'open' : 'fold'}-v143>${folded ? 'Безопасность' : 'Понятно, свернуть'}</button>`;
  function paintSafety() {
    const box = modalNode();
    if (!box) return;
    const head = box.querySelector('.chat-thread-heading-v36, .dm-chat-person');
    if (!head || head.querySelector(':scope > [data-safe-v143]')) return;
    const note = document.createElement('div'), body = document.createElement('aside');
    note.className = 'safe-v143';
    note.dataset.safeV143 = '';
    note.dataset.folded = '1';
    note.innerHTML = SAFE_HTML(true);
    body.className = 'safe-body-v143';
    body.id = 'safeBodyV143';
    body.hidden = true;
    body.setAttribute('aria-label', 'Памятка о безопасной сделке');
    body.innerHTML = '<ul><li>Без предоплаты незнакомым. Плати после проверки или при получении.</li><li>Не сообщай коды SMS и данные карты.</li><li>Договаривайся в чате ГИММИ — здесь история сделки.</li><li>Подозрительно? Пожалуйся через меню чата.</li></ul>';
    head.prepend(note);
    head.append(body);
  }
  document.addEventListener('click', event => {
    const fold = event.target.closest?.('[data-safe-fold-v143]'),
      open = event.target.closest?.('[data-safe-open-v143]');
    if (!fold && !open) return;
    const note = (fold || open).closest('[data-safe-v143]'),
      folded = !!fold;
    note.dataset.folded = folded ? '1' : '0';
    note.innerHTML = SAFE_HTML(folded);
    note.parentElement.querySelector('.safe-body-v143').hidden = folded;
    note.querySelector('button').focus({ preventScroll: true });
  });

  /* ---------- 4. Город ---------- */
  const CITY_KEY = 'gimi_city_v143';
  let cityRestored = false;
  function paintCity() {
    const input = document.getElementById('homeCityV231');
    if (!input) return;
    if (!input.dataset.cityV143) {
      input.dataset.cityV143 = '1';
      input.addEventListener('change', () => {
        const value = input.value.trim().slice(0, 80);
        store.set(CITY_KEY, value || null);
        paintCity();
      });
    }
    if (!cityRestored && typeof requestsReadyV138 !== 'undefined' && requestsReadyV138) {
      cityRestored = true;
      const saved = store.get(CITY_KEY);
      if (saved && !input.value) {
        input.value = saved;
        if (typeof renderHomeFeed === 'function') renderHomeFeed();
      }
    }
    const host = document.getElementById('homeRequests');
    if (!host) return;
    const value = input.value.trim(),
      chip = document.querySelector('[data-city-chip-v143]'),
      typing = document.activeElement === input;
    /* Поле могли очистить кнопкой «Сбросить» (без события change) — запомненный город должен совпадать с тем, что в поле. */
    if (cityRestored && !typing && (store.get(CITY_KEY) || '') !== value)
      store.set(CITY_KEY, value.slice(0, 80) || null);
    if (!value || typing || store.get(CITY_KEY) !== value) {
      chip?.remove();
      return;
    }
    const html = `<span>Показаны желания в городе <b>${safe(value)}</b></span><button type="button" class="mini-link" data-city-clear-v143>Показать все города</button>`;
    if (chip) {
      if (chip.dataset.sign !== value) {
        chip.dataset.sign = value;
        chip.innerHTML = html;
      }
      return;
    }
    const node = document.createElement('p');
    node.className = 'city-chip-v143 small';
    node.dataset.cityChipV143 = '';
    node.dataset.sign = value;
    node.innerHTML = html;
    host.before(node);
  }
  document.addEventListener('click', event => {
    if (!event.target.closest?.('[data-city-clear-v143]')) return;
    const input = document.getElementById('homeCityV231');
    store.set(CITY_KEY, null);
    if (input) {
      input.value = '';
      if (typeof renderHomeFeed === 'function') renderHomeFeed();
    }
    if (typeof updateHomeFilterCountV45 === 'function') updateHomeFilterCountV45();
    paintCity();
  });

  /* ---------- 5. Подсказка бюджета ---------- */
  const hints = new Map();
  function paintBudget() {
    const box = modalNode();
    if (!box || !ready()) return;
    const input = box.querySelector('form input[name="budget"]'),
      cat = input?.form?.querySelector('.category-value');
    if (!input || !cat) return;
    const label = input.closest('label') || input,
      category = cat.value || '',
      old = input.form.querySelector('[data-budget-hint-v143]');
    if (!category) {
      old?.remove();
      return;
    }
    if (!hints.has(category)) {
      hints.set(category, undefined);
      db.rpc('gimi_budget_hint_v143', { p_category: category }).then(
        ({ data, error }) => {
          hints.set(category, error ? null : data);
          paintBudget();
        },
        () => {
          hints.delete(category);
        }
      );
      return;
    }
    const hint = hints.get(category);
    if (!hint || !(Number(hint.low) > 0) || !(Number(hint.high) >= Number(hint.low))) {
      old?.remove();
      return;
    }
    const text =
      Number(hint.low) === Number(hint.high)
        ? `В разделе «${category}» обычно указывают бюджет около ${gimmiCore.rub(hint.low)}.`
        : `В разделе «${category}» обычно указывают бюджет от ${gimmiCore.rub(hint.low)} до ${gimmiCore.rub(hint.high)}.`;
    if (old) {
      if (old.textContent !== text) old.textContent = text;
      return;
    }
    const line = document.createElement('p');
    line.className = 'budget-hint-v143 small';
    line.dataset.budgetHintV143 = '';
    line.textContent = text;
    label.after(line);
  }

  let timer = 0;
  const paint = () => {
    for (const step of [paintViews, paintSafety, paintCity, paintBudget]) {
      try {
        step();
      } catch (error) {
        gimmiCore.report('extras-paint', 'extras-v143', error);
      }
    }
  };
  const schedule = () => {
    if (!timer)
      timer = setTimeout(() => {
        timer = 0;
        paint();
      }, 200);
  };
  const start = () => {
    gimmiCore.dom.on(schedule, { match: '.request-price-v49,.chat-thread-heading-v36,.dm-chat-person,form,#homeRequests>*,[data-views-v143]', inside: '#homeRequests' });
    document.addEventListener('change', schedule, true);
    schedule();
  };
  if (document.body) start();
  else addEventListener('DOMContentLoaded', start);
})();
