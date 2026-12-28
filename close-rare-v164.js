/* ГИММИ, новый аудит (пп. 474, 514) — редкие части модуля закрытия желания (close-v117.js), файл по требованию:
   0) окно «Закрыть желание» с причиной;
   1) «Удалить желание»: сначала сервер отвечает, можно ли и что сотрётся (gimmi_wish_delete без подтверждения),
      потом общий вопрос с честным перечнем, и только после «Удалить навсегда» — удаление. Где удалить нельзя
      (сделка, идущие торги, неразобранная жалоба, реклама магазина) — объяснение и «Закрыть желание»;
   2) сводка причин закрытия для владельца площадки, с ответами «где нашёл» и «что решило». */
(() => {
  'use strict';
  const { REASONS, WHERE, WHY, day, missing, say } = window.gimiCloseV117;
  const safe = gimmiCore.esc;

  const picks = (name, list, title, current) => `<p class="fieldlabel">${title}</p><div class="close-presets-v117" role="group" aria-label="${title}">${list.map(([key, label]) => `<button type="button" class="chip" data-close-pick-v117="${name}" value="${key}" aria-pressed="${current === key}">${label}</button>`).join('')}</div>`;
  const FOUND = current => `<div data-close-found-v117 hidden>${picks('where', WHERE, 'Где нашёл?', current?.found_where)}${picks('why', WHY, 'Что решило?', current?.found_why)}<p class="small muted">Оба вопроса можно пропустить. Ответы видят только ты и администрация.</p></div>`;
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
        const base = window.gimiCloseV117.base(id);
        if (missing(error) && !onlyReason && base) return base();
        throw error;
      }
      if (!alive()) return;
      window.gimiCloseV117.forget(id);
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

  /* ---------- Удаление желания ---------- */
  let deleting = false;
  async function remove(id) {
    const request = requests.find(item => item.id === id);
    if (deleting || !request || request.buyer_id !== user?.id) return;
    const stamp = accountStampV29(), alive = () => accountCurrentV29(stamp);
    const call = async confirm => {
      const { data, error } = await db.rpc('gimmi_wish_delete', { p_request_id: id, ...(confirm ? { p_confirm: true } : {}) });
      if (error) throw error;
      return data || {};
    };
    /* Удалить нельзя: объясняем словами сервера и предлагаем то, что можно, — закрыть. */
    const refuse = async why => {
      const open = request.status === 'open';
      const go = await gimmiCore.ask({ title: 'Удалить нельзя', text: why, input: false, ok: open ? 'Закрыть желание' : 'Понятно', cancel: open ? 'Не сейчас' : null });
      if (go && open && alive()) toggleStatus(id, 'closed');
    };
    deleting = true;
    try {
      const info = await call(false);
      if (!alive()) return;
      if (!info.can) return void (await refuse(info.why || 'Это желание можно только закрыть.'));
      const gone = ['текст и фото желания'];
      if (info.offers) gone.push(gimmiCore.plural(info.offers, 'предложение продавца', 'предложения продавцов', 'предложений продавцов') + (info.messages ? ' и переписка по ' + (info.offers > 1 ? 'ним' : 'нему') : ''));
      gone.push('вопросы и ответы под желанием');
      const ok = await gimmiCore.ask({
        title: 'Удалить желание?',
        text: `«${request.title}» исчезнет вместе с предложениями и перепиской, вернуть нельзя. Сотрётся: ${gone.join('; ')}.` + (info.offers ? ' Продавцам, которые ответили, придёт уведомление.' : ''),
        input: false, ok: 'Удалить навсегда', cancel: 'Не удалять', danger: true
      });
      if (!ok || !alive()) return;
      try { await call(true); } catch (error) {
        /* 55000 — отказ правила (сделка, торги, жалоба, реклама): его текст и есть объяснение */
        if (error?.code === '55000') return void (await refuse(error.message));
        throw error;
      }
      if (!alive()) return;
      requests = requests.filter(item => item.id !== id);
      offers = offers.filter(item => item.request_id !== id);
      closeModal();
      toast('Желание удалено');
      await refreshAll();
    } catch (error) {
      if (!alive()) return;
      gimmiCore.report('wish_delete', 'close-rare', error);
      toast(missing(error) ? 'Удаление пока недоступно — желание можно закрыть' : 'Не удалось удалить: ' + (error?.message && !/fetch|network|load failed/i.test(error.message) ? error.message : 'нет связи с сервером'));
    } finally {
      deleting = false;
    }
  }

  /* ---------- Владелец площадки: сводка причин за период (перенесено из close-v117.js без изменений) ---------- */
  const iso = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  /* Новый аудит, п. 514: где нашли и что решило — у тех, кто ответил «Нашёл вне ГИММИ». Только счётчики. */
  function foundMarkup(f, number) {
    if (!f) return ''; /* сервер без новых счётчиков: таблицу не показываем */
    const table = (title, list, values) => `<table class="close-table-v117"><caption>${title}</caption><tbody>${list.map(([key, label]) => `<tr><th scope="row">${label}</th><td>${number(values?.[key])}</td></tr>`).join('')}</tbody></table>`;
    return `<p class="small" data-close-found-stats-v164>«Нашёл вне ГИММИ»: ${number(f.asked)}, из них ответили хотя бы на один вопрос — ${number(f.answered)}${f.asked ? ' (' + Math.round((f.answered * 100) / f.asked) + '%)' : ''}.${f.answered < 10 ? ' Ответов пока мало — с выводами лучше не спешить.' : ''}</p>${table('Где нашли', WHERE, f.where)}${table('Что решило', WHY, f.why)}`;
  }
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
      ${foundMarkup(data.found, number)}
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
  window.gimmiCloseRare = { dialog: openDialog, remove, stats: addStats };
})();
