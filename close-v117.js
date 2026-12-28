/* Гимми v117 — итоги закрытого желания.
   При самостоятельном закрытии автор может (не обязан) назвать причину. Причина хранится на сервере отдельно
   от статуса и ничего не делает со сделкой, отзывами и рейтингом. Истечение срока, выбор продавца и удаление
   учитываются сервером отдельно — причину автора им не приписываем. История закрытий сохраняется при повторном
   открытии. Владельцу площадки — компактная сводка причин за период. */
(() => {
  'use strict';
  const REASONS = [
    ['bought_here', 'Купил здесь'],
    ['found_elsewhere', 'Нашёл вне ГИММИ'],
    ['changed_mind', 'Передумал'],
    ['offers_unfit', 'Не подошли предложения'],
    ['other', 'Другое']
  ];
  const LABEL = Object.fromEntries(REASONS);
  const low = text => text[0].toLowerCase() + text.slice(1); // «Нашёл вне ГИММИ» → «нашёл вне ГИММИ»: название не трогаем
  /* Новый аудит, п. 514: два вопроса после «Нашёл вне ГИММИ». Хранятся только эти варианты — без текста и цены. */
  const WHERE = [['marketplace', 'На маркетплейсе'], ['shop', 'В магазине рядом'], ['ads', 'В объявлениях'], ['friends', 'У знакомых']];
  const WHY = [['price', 'Цена'], ['see', 'Можно посмотреть'], ['faster', 'Быстрее'], ['no_answer', 'Здесь никто не ответил']];
  const found = item => [[WHERE, item.found_where], [WHY, item.found_why]].map(([list, key]) => (list.find(x => x[0] === key) || [])[1]).filter(Boolean).join(', ').toLowerCase();
  const KIND = {
    self: 'закрыто тобой',
    expired: 'закрыто по истечении срока',
    deal: 'закрыто выбором продавца',
    deleted: 'удалено',
    system: 'закрыто площадкой'
  };
  const safe = gimmiCore.esc;
  const say = text => {
    if (typeof toast === 'function') toast(text);
  };
  const day = value => {
    const date = new Date(value);
    return Number.isFinite(date.getTime())
      ? date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.?$/, '')
      : '';
  };
  const missing = error =>
    error?.code === 'PGRST202' || /Could not find the function|function .* does not exist/i.test(error?.message || '');
  const outcomes = new Map(); // id желания → { items, deal_id, at }
  let baseToggle = null;

  const pending = new Map();
  /* mark — состояние желания на момент чтения (статус и наличие сделки): изменилось — читаем заново. */
  function loadOutcomes(id, fresh = false, mark = '') {
    const cached = outcomes.get(id);
    if (cached && !fresh && cached.mark === mark && Date.now() - cached.at < 20000) return Promise.resolve(cached);
    if (pending.has(id)) return pending.get(id);
    const task = (async () => {
      const { data, error } = await db.rpc('gimi_request_outcomes_v117', { p_request_id: id });
      if (error) throw error;
      const value = {
        items: Array.isArray(data?.items) ? data.items : [],
        deal_id: data?.deal_id || null,
        at: Date.now(),
        mark
      };
      outcomes.set(id, value);
      return value;
    })().finally(() => pending.delete(id));
    pending.set(id, task);
    return task;
  }

  /* Окно причины — в файле по требованию: код кабинета скачивает каждый вошедший, а желание закрывают редко. */
  const openDialog = (...args) => rare().then(m => m.dialog(...args)).catch(error => { quiet(error); say(error.message); });
  if (typeof toggleStatus === 'function') {
    baseToggle = toggleStatus;
    toggleStatus = function (id, status) {
      if (status !== 'closed') return baseToggle.apply(this, arguments);
      return openDialog(id, false);
    };
  }

  /* ---------- Карточка желания: итог и история (только автору) ---------- */
  function line(item) {
    const parts = [day(item.closed_at) + ' — ' + (KIND[item.kind] || 'закрыто')];
    if (item.kind === 'self')
      parts.push(
        item.reason
          ? 'причина: ' + low(LABEL[item.reason]) + (item.comment ? ' («' + item.comment + '»)' : '') + (found(item) ? ' — ' + found(item) : '')
          : 'без ответа о причине'
      );
    if (item.reopened_at) parts.push('открыто снова ' + day(item.reopened_at));
    return parts.join(' · ');
  }
  async function decorateWish(id) {
    const host = document.getElementById('modal');
    const current = () => typeof viewCurrentV50 !== 'undefined' && viewCurrentV50?.key === 'request:' + id;
    const request = typeof requests !== 'undefined' ? requests.find(item => item.id === id) : null;
    if (!host || !request || !user || request.buyer_id !== user.id || !current()) return;
    let value;
    const hasDeal = !!gimmiCore.dealOf(id);
    try {
      value = await loadOutcomes(id, false, request.status + (hasDeal ? ':deal' : ''));
    } catch {
      return;
    }
    if (!current()) return;
    const old = host.querySelector('[data-close-view-v117]');
    if (!value.items.length) {
      old?.remove();
      return;
    }
    const state = JSON.stringify([value.items, request.status]);
    if (old?.dataset.closeState === state) return;
    const last = value.items[0],
      open = request.status === 'open',
      active = !open && !last.reopened_at ? last : null;
    const deal = gimmiCore.dealOf(id);
    const box = document.createElement('section');
    box.className = 'close-view-v117';
    box.dataset.closeViewV117 = id;
    box.dataset.closeState = state;
    let html = '';
    if (active) {
      html += `<b>Итог желания</b><p class="small">${safe(active.kind === 'self' ? 'Желание закрыто ' + day(active.closed_at) + '. ' + (active.reason ? 'Причина: ' + low(LABEL[active.reason]) + (active.comment ? ' — «' + active.comment + '»' : '') + (found(active) ? ' — ' + found(active) : '') + '.' : 'Причина не указана.') : active.kind === 'expired' ? 'Желание закрылось по истечении срока ' + day(active.closed_at) + '.' : active.kind === 'deal' ? 'Желание закрыто выбором продавца ' + day(active.closed_at) + '.' : 'Желание закрыто ' + day(active.closed_at) + '.')}</p>`;
      if (active.kind === 'self')
        html += `<button class="btn ghost" type="button" data-close-edit-v117>${active.reason ? 'Изменить причину' : 'Указать причину'}</button>`;
      if (active.kind === 'deal' && deal)
        html += '<button class="btn ghost" type="button" data-close-deal-v117>Перейти к сделке</button>';
    }
    const past = active ? value.items.slice(1) : value.items;
    if (past.length)
      html += `<details class="close-history-v117"><summary>История закрытий · ${past.length}</summary><ul>${past.map(item => `<li>${safe(line(item))}</li>`).join('')}</ul></details>`;
    if (!html) {
      old?.remove();
      return;
    }
    box.innerHTML = html;
    box.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target) return;
      if (target.matches('[data-close-edit-v117]')) openDialog(id, true, active);
      else if (target.matches('[data-close-deal-v117]') && deal && typeof showDeal === 'function') showDeal(deal.id);
    });
    if (old) {
      old.replaceWith(box);
      return;
    }
    const anchor =
      host.querySelector('.request-actions-v49') || host.querySelector('#requestOffers')?.previousElementSibling;
    if (anchor) anchor.before(box);
    else host.append(box);
  }
  /* ГИММИ 159 (AUDIT-023): подписчик хука вместо обёртки showRequest. */
  gimmiCore.hooks.on(
    'request:shown',
    ({ id }) => {
      for (const delay of [0, 360, 950])
        setTimeout(() => {
          decorateWish(id).catch(() => {});
        }, delay);
    },
    { order: 130, module: 'close-v117' }
  );

  /* Новый аудит, п. 464: «Да, ищу» у истёкшего желания — продление в одно нажатие, на прежний срок (существующая функция
     сервера; месячный лимит публикаций она не расходует — лимит считается только при создании желания). */
  async function renew(r, button) {
    if (!r || button.disabled) return;
    const stamp = accountStampV29();
    button.disabled = true;
    const { data, error } = await db.rpc('hochu_request_renew_v248', { p_request_id: r.id, p_days: [7, 14, 90].includes(r.valid_for_days) ? r.valid_for_days : 30, p_expected_revision: r.revision });
    if (!accountCurrentV29(stamp)) return;
    if (error || !data?.id) {
      button.disabled = false;
      return say((error?.message || 'Не удалось продлить') + '. Обнови страницу и повтори.');
    }
    Object.assign(r, data);
    say('Желание снова в каталоге — до ' + day(data.expires_at).replace(/ \d{4}$/, ''));
    renderAll();
    showRequest(r.id);
  }

  /* Новый аудит, пп. 474 и 514: редкие части модуля — окно причины, удаление желания и сводка владельца — в файле по требованию
     close-rare-v164.js: в код кабинета, который скачивает каждый вошедший, они не входят. */
  const rare = () => gimmiCore.lazy('close-rare-v164.js', () => window.gimmiCloseRare);
  const quiet = error => gimmiCore.report('close_rare', 'close-v117', error);
  gimmiCore.actions.on('wish-delete', el => { rare().then(m => m.remove(el.dataset.id)).catch(error => { quiet(error); say(error.message); }); });
  /* п. 474: уведомление продавцу «Желание закрыто» ведёт к похожим открытым желаниям. */
  gimmiCore.actions.on('notice-similar', el => openDiscovery(el.dataset.id));
  /* 164.3.79: сводку причин закрытия вызывает сам кабинет владельца (admin-tools-v138.js). */
  window.gimiCloseV117 = { openDialog, loadOutcomes, renew, addStats: () => rare().then(m => m.stats()).catch(quiet), REASONS, WHERE, WHY, day, missing, say, forget: id => outcomes.delete(id), base: id => baseToggle && (() => baseToggle(id, 'closed')) };
})();
