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

  /* ---------- Диалог причины ---------- */
  function openDialog(id, onlyReason = false, current = null) {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    const request = typeof requests !== 'undefined' ? requests.find(item => item.id === id) : null;
    if (!request || request.buyer_id !== user?.id) return say('Закрыть можно только своё желание');
    const deal = typeof deals !== 'undefined' ? deals.find(item => item.request_id === id) : null;
    const offerCount = typeof offers !== 'undefined' ? offers.filter(item => item.request_id === id).length : 0;
    if (typeof enterViewV50 === 'function')
      enterViewV50('close-reason:' + id, () => openDialog(id, onlyReason, current));
    modal({
      title: onlyReason ? 'Причина закрытия' : 'Закрыть желание',
      body: `<section class="close-v117" data-close-v117="${safe(id)}"><p class="muted">${safe(request.title)}</p>
        <form data-close-form-v117 novalidate>
          <fieldset class="close-reasons-v117"><legend>${onlyReason ? 'Почему желание закрыто?' : 'Почему закрываете?'} <span class="small muted">— можно не отвечать</span></legend>
            ${REASONS.map(([key, label]) => `<label class="close-reason-v117"><input type="radio" name="reason" value="${key}"${current?.reason === key ? ' checked' : ''}><span>${label}</span></label>`).join('')}
          </fieldset>
          <label class="close-comment-v117" data-close-comment-v117 hidden><span class="fieldlabel">Комментарий — необязательно</span><textarea class="field" name="comment" maxlength="300" placeholder="Что произошло? Комментарий увидишь только ты и администрация ГИММИ.">${safe(current?.comment || '')}</textarea></label>
          <div class="close-hint-v117" data-close-hint-v117 hidden></div>
          <p class="small muted">Ответ помогает улучшать ГИММИ. Он не меняет сделки, отзывы и рейтинг. Желание можно открыть снова — история закрытий сохранится.</p>
          <p class="notice" role="alert" data-close-error-v117 hidden></p>
          <button class="btn block" type="submit" data-main-action-v51 data-close-send-v117 disabled>${onlyReason ? 'Сохранить причину' : 'Закрыть с этой причиной'}</button>
          ${onlyReason ? '' : '<button class="btn ghost block" type="button" data-close-skip-v117>Закрыть без ответа</button>'}
          <button class="btn ghost block" type="button" data-close-cancel-v117>${onlyReason ? 'Назад' : 'Не закрывать'}</button>
        </form></section>`
    });
    const form = document.querySelector('#modal [data-close-form-v117]');
    if (!form) return;
    const send = form.querySelector('[data-close-send-v117]'),
      hint = form.querySelector('[data-close-hint-v117]'),
      comment = form.querySelector('[data-close-comment-v117]');
    const sync = () => {
      const reason = form.elements.reason.value;
      send.disabled = !reason;
      comment.hidden = reason !== 'other';
      if (reason === 'bought_here') {
        hint.hidden = false;
        hint.innerHTML = deal
          ? `<p class="notice small">У этого желания уже есть сделка. Ответ её не завершает — этапы сделки проходят в её карточке.</p><button class="btn ghost block" type="button" data-close-deal-v117>Перейти к сделке</button>`
          : offerCount
            ? `<p class="notice small">Ответ «Купил здесь» — только для статистики: он не оформляет и не завершает сделку и не создаёт отзыв. Чтобы покупка прошла через ГИММИ, выбери предложение продавца — желание закроется само, а этапы сделки появятся в карточке.</p><button class="btn ghost block" type="button" data-close-offers-v117>К предложениям продавцов (${offerCount})</button>`
            : '<p class="notice small">Ответ «Купил здесь» — только для статистики: сделку он не оформляет и не завершает, отзыв не создаёт.</p>';
      } else {
        hint.hidden = true;
        hint.innerHTML = '';
      }
    };
    form.addEventListener('change', sync);
    sync();
    form.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target) return;
      if (target.matches('[data-close-cancel-v117]')) {
        if (typeof arrowBackV50 === 'function') arrowBackV50();
        else closeModal();
      } else if (target.matches('[data-close-skip-v117]')) void submit(id, form, null, onlyReason);
      else if (target.matches('[data-close-deal-v117]') && deal && typeof showDeal === 'function') showDeal(deal.id);
      else if (target.matches('[data-close-offers-v117]') && typeof showRequest === 'function') {
        showRequest(id);
        setTimeout(() => {
          try {
            if (typeof scrollToOffersV51 === 'function') scrollToOffersV51();
          } catch {
            /* ignore: необязательный модуль не загружен — шаг пропускаем */
          }
        }, 400);
      }
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const reason = form.elements.reason.value;
      if (reason) void submit(id, form, reason, onlyReason);
    });
  }

  /* Новый аудит, пп. 521, 534: замок «идёт закрытие» — свой у каждого желания и только на время самого запроса:
     обновление данных после ответа его уже не держит, а нажатие во время запроса получает ответ. */
  const busy = new Set();
  async function submit(id, form, reason, onlyReason) {
    if (busy.has(id)) return say('Ещё сохраняем…');
    const stamp = typeof accountStampV29 === 'function' ? accountStampV29() : null,
      alive = () => typeof accountCurrentV29 !== 'function' || accountCurrentV29(stamp);
    const errorBox = form.querySelector('[data-close-error-v117]'),
      buttons = [...form.querySelectorAll('button')],
      states = buttons.map(button => button.disabled);
    const comment = reason === 'other' ? String(form.elements.comment.value || '').trim() : '';
    busy.add(id);
    errorBox.hidden = true;
    buttons.forEach(button => {
      button.disabled = true;
    });
    try {
      const { data, error } = await db.rpc('gimi_request_close_v117', {
        p_request_id: id,
        p_reason: reason,
        p_comment: comment || null
      });
      busy.delete(id);
      if (error) {
        /* Сервер без новой функции (откат): закрываем прежним способом, без причины. */
        if (missing(error) && !onlyReason && baseToggle) return baseToggle(id, 'closed');
        throw error;
      }
      if (!alive()) return;
      outcomes.delete(id);
      closeModal();
      if (typeof refreshAll === 'function') await refreshAll();
      if (!alive()) return;
      if (onlyReason) {
        say(data?.reason_saved ? 'Причина сохранена' : 'Причина не сохранена: желание закрыто не тобой');
        if (typeof showRequest === 'function') showRequest(id);
        return;
      }
      say(
        reason && data?.reason_saved === false
          ? 'Желание закрыто'
          : reason
            ? 'Желание закрыто, причина сохранена'
            : 'Желание закрыто'
      );
      if (data?.deal_id && typeof showDeal === 'function') showDeal(data.deal_id);
    } catch (error) {
      if (!alive() || !form.isConnected) return;
      errorBox.hidden = false;
      /* п. 534: сервер не ответил за 20 секунд (код 408 ставит data-v151.js) */
      errorBox.textContent =
        (error?.code === '408'
          ? 'Ответ не пришёл'
          : 'Не удалось сохранить: ' +
            (error?.message && !/fetch|network|load failed/i.test(error.message) ? error.message : 'нет связи с сервером')) +
        '. Повтори — второго закрытия не будет.';
      buttons.forEach((button, index) => {
        button.disabled = states[index];
      });
    } finally {
      busy.delete(id);
    }
  }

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
          ? 'причина: ' + LABEL[item.reason].toLowerCase() + (item.comment ? ' («' + item.comment + '»)' : '')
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
    const hasDeal = typeof deals !== 'undefined' && deals.some(item => item.request_id === id);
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
    const deal = typeof deals !== 'undefined' ? deals.find(item => item.request_id === id) : null;
    const box = document.createElement('section');
    box.className = 'close-view-v117';
    box.dataset.closeViewV117 = id;
    box.dataset.closeState = state;
    let html = '';
    if (active) {
      html += `<b>Итог желания</b><p class="small">${safe(active.kind === 'self' ? 'Желание закрыто ' + day(active.closed_at) + '. ' + (active.reason ? 'Причина: ' + LABEL[active.reason].toLowerCase() + (active.comment ? ' — «' + active.comment + '»' : '') + '.' : 'Причина не указана.') : active.kind === 'expired' ? 'Желание закрылось по истечении срока ' + day(active.closed_at) + '.' : active.kind === 'deal' ? 'Желание закрыто выбором продавца ' + day(active.closed_at) + '.' : 'Желание закрыто ' + day(active.closed_at) + '.')}</p>`;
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

  /* ---------- Владелец площадки: сводка причин за период ---------- */
  const iso = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  function statsMarkup(data, comments) {
    const number = value => Number(value || 0).toLocaleString('ru-RU'),
      self = Number(data.self_total || 0);
    const share = value => (self ? ' · ' + Math.round((Number(value || 0) * 100) / self) + '%' : '');
    const rows = [...REASONS.map(([key, label]) => [label, data.reasons?.[key]]), ['Без ответа', data.reasons?.none]];
    return `<p class="small muted">Период: ${safe(day(data.from))} — ${safe(day(data.to))}. Всего закрытий: ${number(data.total)}.</p>
      <table class="close-table-v117"><caption>Автор закрыл сам · ${number(self)}</caption><tbody>${rows.map(([label, value]) => `<tr><th scope="row">${label}</th><td>${number(value)}${share(value)}</td></tr>`).join('')}</tbody></table>
      <table class="close-table-v117"><caption>Другие закрытия — причина автора к ним не относится</caption><tbody>
        <tr><th scope="row">Истёк срок</th><td>${number(data.kinds?.expired)}</td></tr>
        <tr><th scope="row">Выбран продавец</th><td>${number(data.kinds?.deal)}</td></tr>
        <tr><th scope="row">Удалено открытым</th><td>${number(data.kinds?.deleted)}</td></tr>
        <tr><th scope="row">Закрыто площадкой</th><td>${number(data.kinds?.system)}</td></tr>
        <tr><th scope="row">Открыто снова</th><td>${number(data.reopened)}</td></tr></tbody></table>
      ${Array.isArray(comments) && comments.length ? `<details class="close-comments-v117"><summary>Комментарии к «Другое» · ${comments.length}</summary><ul>${comments.map(item => `<li><span class="small muted">${safe(day(item.closed_at))}</span> ${safe(item.comment)}</li>`).join('')}</ul></details>` : ''}
      <p class="small muted">Сводка без имён и ссылок на желания. Даты — по времени Екатеринбурга.</p>`;
  }
  async function loadStats(box) {
    const body = box.querySelector('[data-close-stats-body-v117]'),
      from = box.querySelector('[name=close_from_v117]').value,
      to = box.querySelector('[name=close_to_v117]').value;
    const stamp = typeof accountStampV29 === 'function' ? accountStampV29() : null;
    body.innerHTML = '<div class="loader">Загружаем сводку…</div>';
    try {
      const [stats, comments] = await Promise.all([
        db.rpc('gimi_owner_close_stats_v117', { p_from: from || null, p_to: to || null }),
        db.rpc('gimi_close_comments_v117', { p_from: from || null, p_to: to || null })
      ]);
      if ((typeof accountCurrentV29 === 'function' && !accountCurrentV29(stamp)) || !body.isConnected) return;
      if (stats.error) throw stats.error;
      body.innerHTML = statsMarkup(stats.data || {}, comments.error ? [] : comments.data);
    } catch (error) {
      if (!body.isConnected) return;
      if (missing(error)) {
        box.remove();
        return;
      } /* сервер без функции сводки (откат): блок не показываем */
      body.innerHTML = `<p class="notice small" role="alert">Сводка не загрузилась: ${safe(error?.message || 'нет связи')}</p><button class="btn ghost" type="button" data-close-stats-retry-v117>Повторить</button>`;
    }
  }
  function addStats() {
    const host = document.getElementById('ownerAnalytics');
    if (!host || host.querySelector('[data-close-stats-v117]') || (typeof isOwner !== 'undefined' && !isOwner)) return;
    const today = new Date(),
      start = new Date(today.getTime() - 29 * 86400000);
    const box = document.createElement('section');
    box.className = 'card close-stats-v117';
    box.dataset.closeStatsV117 = '';
    box.innerHTML = `<h3>Причины закрытия желаний</h3>
      <form class="close-period-v117" data-close-period-v117><label>С<input class="field" type="date" name="close_from_v117" value="${iso(start)}" max="${iso(today)}"></label><label>По<input class="field" type="date" name="close_to_v117" value="${iso(today)}" max="${iso(today)}"></label><button class="btn ghost" type="submit">Показать</button></form>
      <div class="close-presets-v117" role="group" aria-label="Быстрый выбор периода"><button class="mini-link" type="button" data-close-days-v117="7">7 дней</button><button class="mini-link" type="button" data-close-days-v117="30">30 дней</button><button class="mini-link" type="button" data-close-days-v117="90">90 дней</button></div>
      <div data-close-stats-body-v117></div>`;
    box.addEventListener('submit', event => {
      event.preventDefault();
      void loadStats(box);
    });
    box.addEventListener('click', event => {
      const preset = event.target.closest('[data-close-days-v117]');
      if (preset) {
        const now = new Date();
        box.querySelector('[name=close_to_v117]').value = iso(now);
        box.querySelector('[name=close_from_v117]').value = iso(
          new Date(now.getTime() - (Number(preset.dataset.closeDaysV117) - 1) * 86400000)
        );
        void loadStats(box);
      } else if (event.target.closest('[data-close-stats-retry-v117]')) void loadStats(box);
    });
    host.append(box);
    void loadStats(box);
  }
  /* 164.3.79: сводку вызывает сам кабинет владельца (admin-tools-v138.js). Раньше модуль дополнял его функцию при
     запуске, но кабинет загружается по требованию — дополнять было нечего, и сводка не показывалась. */
  window.gimiCloseV117 = { openDialog, loadOutcomes, addStats };
})();
