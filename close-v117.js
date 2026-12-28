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
  const picks = (name, list, title, current) => `<p class="fieldlabel">${title}</p><div class="close-presets-v117" role="group" aria-label="${title}">${list.map(([key, label]) => `<button type="button" class="chip" data-close-pick-v117="${name}" value="${key}" aria-pressed="${current === key}">${label}</button>`).join('')}</div>`;
  const FOUND = current => `<div data-close-found-v117 hidden>${picks('where', WHERE, 'Где нашёл?', current?.found_where)}${picks('why', WHY, 'Что решило?', current?.found_why)}<p class="small muted">Оба вопроса можно пропустить. Ответы видят только ты и администрация.</p></div>`;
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
    const deal = gimmiCore.dealOf(id);
    const offerCount = typeof offers !== 'undefined' ? offers.filter(item => item.request_id === id).length : 0;
    if (typeof enterViewV50 === 'function')
      enterViewV50('close-reason:' + id, () => openDialog(id, onlyReason, current));
    modal({
      title: onlyReason ? 'Причина закрытия' : 'Закрыть желание',
      body: `<section class="close-v117" data-close-v117="${safe(id)}"><p class="muted">${safe(request.title)}</p>
        <form data-close-form-v117 novalidate>
          <fieldset class="close-reasons-v117"><legend>${onlyReason ? 'Почему желание закрыто?' : 'Почему закрываешь?'} <span class="small muted">— можно не отвечать</span></legend>
            ${REASONS.map(([key, label]) => `<label class="close-reason-v117"><input type="radio" name="reason" value="${key}"${current?.reason === key ? ' checked' : ''}><span>${label}</span></label>${key === 'found_elsewhere' ? FOUND(current) : ''}`).join('')}
          </fieldset>
          <label class="close-comment-v117" data-close-comment-v117 hidden><span class="fieldlabel">Комментарий — необязательно</span><textarea class="field" name="comment" maxlength="300" placeholder="Что произошло? Комментарий увидишь только ты и администрация ГИММИ.">${safe(current?.comment || '')}</textarea></label>
          <div class="close-hint-v117" data-close-hint-v117 hidden></div>
          <p class="small muted">Ответ помогает улучшать ГИММИ. Он не меняет сделки, отзывы и рейтинг. Желание можно открыть снова — история закрытий сохранится.${offerCount && !deal && !onlyReason ? ' Продавцам, которые ответили, придёт уведомление, что желание закрыто, с причиной из списка — без комментария.' : ''}</p>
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
      form.querySelector('[data-close-found-v117]').hidden = reason !== 'found_elsewhere';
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
      if (target.dataset.closePickV117) {
        /* один ответ в строке; повторное нажатие снимает выбор */
        for (const chip of target.parentElement.children) chip.setAttribute('aria-pressed', chip === target && target.getAttribute('aria-pressed') !== 'true');
      } else if (target.matches('[data-close-cancel-v117]')) {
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
    const pick = name => (reason === 'found_elsewhere' && form.querySelector(`[data-close-pick-v117="${name}"][aria-pressed="true"]`)?.value) || null;
    const where = pick('where'), why = pick('why');
    busy.add(id);
    errorBox.hidden = true;
    buttons.forEach(button => {
      button.disabled = true;
    });
    try {
      /* Ответы на два вопроса уходят, только если выбраны: без них вызов тот же, что и раньше. */
      const { data, error } = await db.rpc('gimi_request_close_v117', {
        p_request_id: id,
        p_reason: reason,
        p_comment: comment || null,
        ...(where || why ? { p_where: where, p_why: why } : {})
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
      const fresh = refreshAll(), same = gimmiCore.same(); // п. 715: сообщение сразу, обновление — в фоне
      if (onlyReason) {
        say(data?.reason_saved ? 'Причина сохранена' : 'Причина не сохранена: желание закрыто не тобой');
        showRequest(id);
        return;
      }
      say(
        reason && data?.reason_saved === false
          ? 'Желание закрыто'
          : reason
            ? 'Желание закрыто, причина сохранена'
            : 'Желание закрыто'
      );
      if (!data?.deal_id) return;
      await fresh; // сделку сервер завёл только что: её нужно прочитать
      if (same()) showDeal(data.deal_id);
      else if (alive()) offerUndoV57('Сделка с продавцом записана', () => showDeal(data.deal_id), 'Открыть');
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

  /* Новый аудит, пп. 474 и 514: редкие части модуля — удаление желания и сводка владельца — в файле по требованию
     close-rare-v164.js: в код кабинета, который скачивает каждый вошедший, они не входят. */
  const rare = () => gimmiCore.lazy('close-rare-v164.js', () => window.gimmiCloseRare);
  const quiet = error => gimmiCore.report('close_rare', 'close-v117', error);
  gimmiCore.actions.on('wish-delete', el => { rare().then(m => m.remove(el.dataset.id)).catch(error => { quiet(error); say(error.message); }); });
  /* п. 474: уведомление продавцу «Желание закрыто» ведёт к похожим открытым желаниям. */
  gimmiCore.actions.on('notice-similar', el => openDiscovery(el.dataset.id));
  /* 164.3.79: сводку причин закрытия вызывает сам кабинет владельца (admin-tools-v138.js). */
  window.gimiCloseV117 = { openDialog, loadOutcomes, renew, addStats: () => rare().then(m => m.stats()).catch(quiet), REASONS, WHERE, WHY, day, missing };
})();
