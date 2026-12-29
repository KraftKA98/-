/* ГИММИ 164.3.78 (аудит, п. 088): окна корпоративных заказов — по требованию, из corp-v145.js (openCorpScreenV164).
   Сравнение предложений с выгрузкой в CSV, лента заказов продавца, «Работа с юрлицами», настройки владельца. */
const corpTableV164 = (() => {
  'use strict';
  const round2 = n => Math.round(n * 100) / 100;
  const days = o =>
    (o.make_days ?? null) === null && (o.delivery_days ?? null) === null
      ? null
      : Number(o.make_days || 0) + Number(o.delivery_days || 0);
  /* Строки сравнения для компании. sort: 'total' — по итогу, 'days' — по сроку (без срока — в конце). */
  function compareRows(list, quantity, sort = 'total') {
    const rows = list.map(o => ({
      ...o,
      unit: round2(Number(o.price) / quantity),
      total: Number(o.price),
      days: days(o)
    }));
    return rows.sort((x, y) =>
      sort === 'days'
        ? (x.days ?? 1e9) - (y.days ?? 1e9) || x.total - y.total
        : x.total - y.total || (x.days ?? 1e9) - (y.days ?? 1e9)
    );
  }
  const yes = v => (v ? 'да' : 'нет');
  function csv(title, quantity, rows) {
    const cell = v => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const head = [
      'Продавец',
      'Цена за шт., ₽',
      'Итог, ₽',
      'НДС',
      'Срок, дней',
      'Изготовление, дней',
      'Доставка, дней',
      'Логотип',
      'Цена нанесения, ₽',
      'Упаковка',
      'Образец',
      'Рейтинг',
      'Проверенный',
      'Комментарий'
    ];
    const lines = rows.map(r => [
      r.seller,
      r.unit,
      r.total,
      r.vat === 'with' ? 'с НДС' : r.vat === 'without' ? 'без НДС' : 'не указано',
      r.days ?? '',
      r.make_days ?? '',
      r.delivery_days ?? '',
      r.vat ? yes(r.logo) : '',
      r.logo ? (r.logo_price ?? '') : '',
      r.vat ? yes(r.pack) : '',
      r.vat ? yes(r.sample) : '',
      r.rating || '',
      yes(r.verified),
      r.comment || ''
    ]);
    return (
      '﻿' +
      [[`Сравнение предложений: ${title}`], [`Количество: ${quantity} шт.`], [], head, ...lines]
        .map(l => l.map(cell).join(';'))
        .join('\r\n') +
      '\r\n'
    );
  }
  return { compareRows, csv };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = corpTableV164;

if (typeof document !== 'undefined')
  (() => {
    'use strict';
    const C = corpTableV164,
      { info, loadExtras, loadSettings, saved, rub, dateRu, vatText, chips, check } = window.corpShareV164;

    /* ── 4. Сравнение для компании ──────────────────────────────────────── */
    let compareSort = 'total';
    async function openCompare(id) {
      if (!requireAuth()) return;
      const r = requests.find(x => x.id === id),
        v = info(id);
      if (!r || !v || r.buyer_id !== user.id) return;
      const stamp = accountStampV29();
      if (typeof enterViewV50 === 'function') enterViewV50('corp-compare:' + id, () => openCompare(id));
      modal({
        title: 'Сравнение для компании',
        body: '<section id="corpCompareV145" data-workspace-private aria-busy="true">Собираем предложения…</section>'
      });
      const host = $('corpCompareV145'),
        list = offers.filter(o => o.request_id === id);
      const [map, verified] = await Promise.all([
        loadExtras(id),
        list.length
          ? db.rpc('gimi_verified_sellers_v140', { p_ids: [...new Set(list.map(o => o.seller_id))] }).then(
              x => new Set((x.data || []).map(String)),
              () => new Set()
            )
          : new Set()
      ]);
      if (typeof loadOfferReputations === 'function') {
        try {
          await loadOfferReputations(list);
        } catch {
          /* рейтинг необязателен */
        }
      }
      if (!accountCurrentV29(stamp) || !host.isConnected) return;
      host.setAttribute('aria-busy', 'false');
      const rows = () =>
        C.compareRows(
          list.map(o => ({
            ...(map.get(o.id) || {}),
            id: o.id,
            price: o.price,
            seller: (typeof offerReputation === 'function' && offerReputation(o)?.name) || 'Продавец',
            rating: typeof offerRatingText === 'function' ? offerRatingText(o) : '',
            verified: verified.has(o.seller_id)
          })),
          v.quantity,
          compareSort
        );
      const draw = () => {
        const data = rows();
        host.innerHTML = !data.length
          ? '<p class="empty">Предложений пока нет. Как только продавцы ответят, здесь появится таблица.</p>'
          : `<p>${esc(r.title)} · ${v.quantity} шт. · бюджет ${esc(rub(r.budget))}</p>
        <div class="corp-seg-v145" role="group" aria-label="Сортировка"><button type="button" class="corp-filter-btn-v145" data-corp-sort-v145="total" aria-pressed="${compareSort === 'total'}">По итогу</button><button type="button" class="corp-filter-btn-v145" data-corp-sort-v145="days" aria-pressed="${compareSort === 'days'}">По сроку</button></div>
        <div class="corp-table-wrap-v145" role="region" tabindex="0" aria-label="Таблица сравнения"><table class="corp-table-v145"><thead><tr><th>Продавец</th><th>Цена за шт.</th><th>Итог</th><th>НДС</th><th>Срок</th><th>Логотип</th><th>Упаковка</th><th>Образец</th><th>Рейтинг</th><th>Проверенный</th></tr></thead><tbody>
        ${data.map(x => `<tr><th scope="row">${esc(x.seller)}</th><td>${esc(rub(x.unit))}</td><td><b>${esc(rub(x.total))}</b></td><td>${x.vat ? vatText(x.vat) : '—'}</td><td>${x.days == null ? '—' : x.days + ' дн.'}</td><td>${x.vat ? (x.logo ? 'да' + (x.logo_price != null ? ', +' + esc(rub(x.logo_price)) : '') : 'нет') : '—'}</td><td>${x.vat ? (x.pack ? 'да' : 'нет') : '—'}</td><td>${x.vat ? (x.sample ? 'да' : 'нет') : '—'}</td><td>${esc(x.rating || '—')}</td><td>${x.verified ? '✓ да' : 'нет'}</td></tr>`).join('')}</tbody></table></div>
        <p class="small muted">Цены и сроки указали продавцы. Прочерк — продавец не заполнил условия для компании: уточни их в чате.</p>
        <button type="button" class="btn block" data-main-action-v51 data-corp-csv-v145>⬇️ Скачать сравнение (CSV для Excel)</button><button type="button" class="btn ghost block" data-id="${esc(id)}" data-on-click="showRequest(this.dataset.id)">К предложениям</button>`;
      };
      host.onclick = event => {
        const sort = event.target.closest?.('[data-corp-sort-v145]')?.dataset.corpSortV145;
        if (sort) {
          compareSort = sort;
          draw();
          return;
        }
        if (event.target.closest?.('[data-corp-csv-v145]')) {
          const url = URL.createObjectURL(
              new Blob([C.csv(r.title, v.quantity, rows())], { type: 'text/csv;charset=utf-8' })
            ),
            link = document.createElement('a');
          link.href = url;
          link.download = 'gimmi-sravnenie-' + new Date().toISOString().slice(0, 10) + '.csv';
          document.body.append(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
        }
      };
      draw();
    }

    /* ── 3б. Продавец: «Работаю с юрлицами» и вкладка «Корпоративные заказы» ── */
    async function openSellerB2b() {
      if (!requireAuth()) return;
      const stamp = accountStampV29();
      modal({
        title: '🏢 Работа с юрлицами',
        body: '<section id="corpSellerV145" data-workspace-private aria-busy="true">Загрузка…</section>'
      });
      const host = $('corpSellerV145');
      try {
        const { data, error } = await db.rpc('gimi_corp_profile_v145', { p_action: 'get', p_data: {} });
        if (error) throw error;
        if (!accountCurrentV29(stamp) || !host.isConnected) return;
        const s = data.seller || {};
        host.setAttribute('aria-busy', 'false');
        host.innerHTML = `<form data-corp-seller-form-v145><p>Отметь, если продаёшь компаниям: выставляешь счёт и даёшь закрывающие документы. Новые корпоративные заказы в твоих категориях и городе будут приходить отдельным уведомлением.</p>
        <label class="corp-toggle-v145"><input type="checkbox" name="enabled" ${s.enabled ? 'checked' : ''}><span><b>Работаю с юрлицами</b><small>Категории и город берутся из твоих подписок на желания</small></span></label>
        <label class="fieldset"><span class="fieldlabel">НДС</span><select class="field" name="vat"><option value="both" ${s.vat === 'both' ? 'selected' : ''}>Могу и с НДС, и без</option><option value="with" ${s.vat === 'with' ? 'selected' : ''}>Работаю с НДС</option><option value="without" ${s.vat === 'without' ? 'selected' : ''}>Работаю без НДС</option></select></label>
        <p role="alert" class="small"></p><button type="submit" class="btn block">Сохранить</button></form>
        <button type="button" class="btn ghost block" data-corp-orders-v145>Открыть корпоративные заказы</button><button type="button" class="btn ghost block" data-on-click="openSubscriptionEditor()">Добавить подписку: категория и город</button>`;
      } catch (error) {
        if (host.isConnected) host.innerHTML = `<p role="alert">${esc(gimmiCore.humanError(error.message || 'Не удалось загрузить'))}</p>`;
      }
    }
    async function openOrders() {
      if (!requireAuth()) return;
      const stamp = accountStampV29();
      if (typeof enterViewV50 === 'function') enterViewV50('corp-orders', () => openOrders());
      modal({
        title: '🏢 Корпоративные заказы',
        body: '<section id="corpOrdersV145" data-workspace-private aria-busy="true">Загрузка…</section>'
      });
      const host = $('corpOrdersV145');
      try {
        const [{ data, error }, prof] = await Promise.all([
          db.rpc('gimi_corp_feed_v145'),
          db.rpc('gimi_corp_profile_v145', { p_action: 'get', p_data: {} })
        ]);
        if (error) throw error;
        if (!accountCurrentV29(stamp) || !host.isConnected) return;
        const list = Array.isArray(data) ? data : [],
          mine = list.filter(x => x.offer),
          open = list.filter(x => !x.offer && x.status === 'open').sort((a, b) => Number(b.match) - Number(a.match));
        const status = x =>
          x.offer.chosen
            ? '✓ Тебя выбрали'
            : x.offer.lost
              ? 'Выбран другой продавец'
              : x.status === 'open'
                ? 'Ждёт решения покупателя'
                : 'Заказ закрыт';
        const card = x =>
          `<article class="card corp-order-v145"><span class="corp-badge-v145">🏢 ${Number(x.quantity).toLocaleString('ru-RU')} шт. · к ${esc(dateRu(x.need_by))}</span>${x.match && !x.offer ? '<span class="chip green">Твоя категория и город</span>' : ''}<h3>${esc(x.title)}</h3><p class="small muted">${esc(x.category)} · ${esc(x.city)}</p><p>${esc(rub(Math.round((Number(x.budget) / x.quantity) * 100) / 100))} за шт. · итого ${esc(rub(x.budget))}</p><div class="corp-docs-v145">${chips(x)}</div>${x.offer ? `<p><b>Мой отклик: ${esc(rub(x.offer.price))}</b> · ${status(x)}</p>` : ''}<button type="button" class="btn ${x.offer ? 'ghost' : ''} block" data-id="${esc(x.id)}" data-on-click="showRequest(this.dataset.id)">${x.offer ? 'Открыть заказ' : 'Посмотреть и откликнуться'}</button></article>`;
        host.setAttribute('aria-busy', 'false');
        host.innerHTML = `${prof.data?.seller?.enabled ? '' : '<p class="notice small">Чтобы получать уведомления о новых корпоративных заказах, отметь «Работаю с юрлицами».</p><button type="button" class="btn ghost block" data-corp-seller-v145>Работаю с юрлицами</button>'}
        <h3>Открытые заказы</h3>${open.map(card).join('') || '<p class="empty">Сейчас открытых корпоративных заказов нет. Мы пришлём уведомление, когда появятся.</p>'}
        <h3>Мои отклики</h3>${mine.map(card).join('') || '<p class="empty">Откликов на корпоративные заказы пока нет</p>'}`;
      } catch (error) {
        if (host.isConnected) host.innerHTML = `<p role="alert">${esc(gimmiCore.humanError(error.message || 'Не удалось загрузить'))}</p>`;
      }
    }

    /* ── 5. Настройки владельца ─────────────────────────────────────────── */
    async function openAdmin() {
      if (!requireAuth() || !isOwner) return toast('Доступ только владельцу');
      const same = gimmiCore.same('Корпоративные заказы: настройки'), // новый аудит, п. 533
        s = (await loadSettings(true)) || {};
      if (!same()) return;
      modal({
        title: '🏢 Корпоративные заказы: настройки',
        body: `<form data-corp-admin-form-v145 data-workspace-private>
      <fieldset class="fieldset corp-set-v145"><legend class="fieldlabel">Подсветка иконки «Заказ для компании»</legend><label class="fieldset"><span class="fieldlabel">Выделять до даты включительно (время Екатеринбурга)</span><input class="field" type="date" name="banner_until" value="${esc(s.banner_until || '')}" required></label></fieldset>
      <fieldset class="fieldset corp-set-v145"><legend class="fieldlabel">Автозаполнение компании по ИНН (DaData)</legend>${check('inn_lookup', 'Ключ DaData добавлен в секреты функции — включить автозаполнение')}</fieldset>
      <fieldset class="fieldset corp-set-v145"><legend class="fieldlabel">Крупные заказы</legend>${check('min_enabled', 'На заказы от этой суммы откликаются только проверенные продавцы и продавцы с тарифом')}<label class="fieldset"><span class="fieldlabel">Минимальная сумма заказа, ₽</span><input class="field" type="number" name="min_amount" min="1" max="1000000000" step="1" value="${Number(s.min_sum?.amount || 300000)}" required></label><p class="small muted">Выключено — откликаться могут все продавцы.</p></fieldset>
      <p role="alert" class="small"></p><button type="submit" class="btn block">Сохранить</button></form>`
      });
      const form = $('modal').querySelector('form');
      form.elements.inn_lookup.checked = s.inn_lookup === true;
      form.elements.min_enabled.checked = s.min_sum?.enabled === true;
    }

    document.addEventListener('submit', async event => {
      const form = event.target;
      if (form.matches?.('[data-corp-seller-form-v145]')) {
        event.preventDefault();
        const button = form.querySelector('[type=submit]'),
          alert = form.querySelector('[role=alert]');
        if (button.disabled) return;
        button.disabled = true;
        try {
          const { error } = await db.rpc('gimi_corp_profile_v145', {
            p_action: 'seller_save',
            p_data: { enabled: form.elements.enabled.checked, vat: form.elements.vat.value }
          });
          if (error) throw error;
          toast('Сохранено');
          alert.textContent = '';
        } catch (error) {
          alert.textContent = gimmiCore.humanError(error.message || 'Не удалось сохранить');
        } finally {
          if (button.isConnected) button.disabled = false;
        }
      } else if (form.matches?.('[data-corp-admin-form-v145]')) {
        event.preventDefault();
        const button = form.querySelector('[type=submit]'),
          alert = form.querySelector('[role=alert]'),
          el = form.elements;
        if (button.disabled) return;
        button.disabled = true;
        try {
          const { data, error } = await db.rpc('gimi_corp_settings_set_v145', {
            p_data: {
              banner_until: el.banner_until.value,
              inn_lookup: el.inn_lookup.checked,
              min_sum: { enabled: el.min_enabled.checked, amount: Number(el.min_amount.value) }
            }
          });
          if (error) throw error;
          saved(data);
          toast('Настройки сохранены');
          alert.textContent = '';
        } catch (error) {
          alert.textContent = gimmiCore.humanError(error.message || 'Не удалось сохранить');
        } finally {
          if (button.isConnected) button.disabled = false;
        }
      }
    });

    window.corpScreensV164 = { compare: openCompare, seller: openSellerB2b, orders: openOrders, admin: openAdmin };
  })();
