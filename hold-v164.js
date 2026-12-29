/* ГИММИ 164 · Решение модератора у автора: «На проверке», «Отклонено», обжалование (CL-048, прежде — в safety-v151.js).
   Новый аудит, п. 673: у отклонённого желания — «Исправить и отправить снова» (обычная правка с прежними текстом и фото; после
   сохранения желание скрыто и ждёт модератора), «Не согласен с решением» и пункт правил ссылкой.
   Загружается, когда у вошедшего есть такая публикация (safety-v151.js → paintHold). */
(() => {
  'use strict';
  if (window.gimmiHold) return;
  const C = gimmiCore,
    H = C.html,
    safety = window.gimmiSafetyV151,
    STATUS = {
      pending: ['На проверке', 'wait'],
      appealed: ['Обжалование на рассмотрении', 'wait'],
      rejected: ['Отклонено модератором', 'stop']
    };

  function reasons(item) {
    const list = item.reasons || [];
    return list.length
      ? H`<ul class="safety-reasons-v151">${list.map(r => H`<li><b>${r.title}</b>${r.section_title ? H` — <a href="./prohibited.html#${r.section}" target="_blank" rel="noopener">раздел ${r.section_title}</a>` : ''}</li>`)}</ul>`
      : '';
  }
  function appeal(item) {
    if (!item.can_appeal) return '';
    const id = item.target_id;
    return H`<details class="safety-appeal-box-v151"><summary>${item.status === 'rejected' ? 'Не согласен с решением' : 'Объяснить модератору'}</summary>
<form class="safety-appeal-v151" data-target="${id}"><label class="fieldlabel" for="sa-${id}">Почему публикацию стоит разрешить</label><textarea id="sa-${id}" class="field" name="text" rows="3" minlength="10" maxlength="500" required placeholder="Например: это детская игрушка, а не настоящий предмет"></textarea><div class="safety-row-v151"><span class="small muted" data-count-v151>0/500</span><button type="submit" class="btn">Отправить на пересмотр</button></div><p class="small" role="alert"></p></form></details>`;
  }
  function lead(item) {
    const req = item.kind === 'request';
    if (item.status === 'rejected')
      return req
        ? 'Желание скрыто: модератор решил, что оно нарушает правила.'
        : 'Покупатель не видит это предложение: модератор решил, что оно нарушает правила.';
    if (item.status === 'appealed') return 'Модератор пересмотрит решение. Ответ придёт в уведомлениях.';
    if (item.resent)
      return 'Исправленное желание ушло на проверку. До решения модератора его видишь только ты; ответ придёт в уведомлениях.';
    return req
      ? 'Желание пока видишь только ты. Его проверит модератор — обычно в течение суток; результат придёт в уведомлениях.'
      : 'Покупатель увидит предложение после проверки модератором. Результат придёт в уведомлениях.';
  }
  /* Аудит 119, п. 812: желание ждёт проверки — автор исправляет его сразу, решение остаётся за модератором. */
  const fixable = item => item.can_fix || (item.kind === 'request' && item.status !== 'rejected' && editableWish(requests.find(r => r.id === item.target_id), true));
  function markup(item) {
    const [label, tone] = STATUS[item.status] || STATUS.pending,
      no = item.status === 'rejected',
      file = /^[\w-]+\.html$/.test(item.rule?.url || '') ? item.rule.url : '';
    return H`<section class="safety-hold-v151 tone-${tone}" data-safety-hold-v151="${item.target_id}" aria-label="${label}">
<div class="safety-hold-head-v151"><span class="chip safety-chip-v151" data-tone="${tone}">${label}</span></div>
<p>${lead(item)}</p>${no && item.reason ? H`<p class="safety-reason-v151"><b>Причина:</b> ${item.reason}</p>` : ''}${file ? H`<p>Правило: <a href="./${file}" target="_blank" rel="noopener">${item.rule.title}</a></p>` : ''}
${!no && !item.resent && (item.reasons || []).length ? H`<p class="small muted">Что насторожило проверку:</p>` : ''}${item.resent ? '' : reasons(item)}
${item.status === 'appealed' && item.appeal_text ? H`<p class="small muted">Твоё обращение: «${item.appeal_text}»</p>` : ''}${fixable(item) ? H`<button type="button" class="btn block" data-main-action-v51 data-action="wish-fix" data-id="${item.target_id}">${no ? 'Исправить и отправить снова' : 'Исправить'}</button>` : ''}${appeal(item)}</section>`;
  }
  const sigOf = item =>
    item.status + '|' + (item.reason || '') + '|' + (item.can_appeal ? 1 : 0) + (fixable(item) ? 'f' : '') + '|' + (item.updated_at || '');
  function paintDetail(mine) {
    const modalNode = document.querySelector('.overlay.show .modal');
    if (!modalNode) return;
    let view = '';
    try {
      view = String((typeof viewCurrentV50 !== 'undefined' && viewCurrentV50 && viewCurrentV50.key) || '');
    } catch {
      /* ignore: необязательный модуль не загружен — шаг пропускаем */
    }
    const id = view.startsWith('request:') ? view.slice(8) : '',
      item = id ? mine.get(id) : null,
      old = modalNode.querySelector('.safety-hold-v151[data-safety-hold-v151]:not(.in-offer-v151)');
    if (!item) {
      if (old) old.remove();
      delete modalNode.dataset.safetyV151;
      return;
    }
    modalNode.dataset.safetyV151 = item.status;
    if (old && old.dataset.safetyHoldV151 === id && old.dataset.sigV151 === sigOf(item)) return;
    if (old) {
      if (old.querySelector('textarea:focus')) return;
      old.remove();
    }
    const tpl = document.createElement('template');
    tpl.innerHTML = String(markup(item)).trim();
    const el = tpl.content.firstElementChild;
    el.dataset.sigV151 = sigOf(item);
    const anchor = modalNode.querySelector('aside.next-step-v58');
    if (anchor) anchor.before(el);
    else {
      const head = modalNode.querySelector('h2,h3');
      if (head) head.after(el);
      else modalNode.prepend(el);
    }
  }
  function paintOffers(mine) {
    for (const card of document.querySelectorAll('[data-offer-id]')) {
      const item = mine.get(card.dataset.offerId),
        old = card.querySelector(':scope > .safety-hold-v151.in-offer-v151');
      if (!item || item.kind !== 'offer') {
        if (old) old.remove();
        continue;
      }
      if (old && old.dataset.sigV151 === sigOf(item)) continue;
      if (old) {
        if (old.querySelector('textarea:focus')) continue;
        old.remove();
      }
      const tpl = document.createElement('template');
      tpl.innerHTML = String(markup(item)).trim();
      const el = tpl.content.firstElementChild;
      el.classList.add('in-offer-v151');
      el.dataset.sigV151 = sigOf(item);
      card.append(el);
    }
  }

  C.actions.on('wish-fix', el => openRequestEditor(el.dataset.id));
  document.addEventListener('input', event => {
    const count = event.target.closest?.('.safety-appeal-v151')?.querySelector('[data-count-v151]');
    if (count) count.textContent = event.target.value.length + '/500';
  });
  document.addEventListener('submit', async event => {
    const form = event.target;
    if (!form.matches?.('.safety-appeal-v151')) return;
    event.preventDefault();
    const text = form.elements.text.value.trim(),
      alert = form.querySelector('[role=alert]'),
      button = form.querySelector('[type=submit]');
    if (text.length < 10) {
      alert.textContent = 'Опиши подробнее (от 10 символов)';
      return;
    }
    button.disabled = true;
    try {
      await safety.call('appeal', { target_id: form.dataset.target, text });
      toast('Обжалование отправлено. Решение придёт в уведомлениях');
      await safety.loadMine(true);
    } catch (e) {
      alert.textContent = e?.message || 'Не удалось выполнить действие';
      button.disabled = false;
    }
  });
  window.gimmiHold = {
    paint(mine) {
      paintDetail(mine);
      paintOffers(mine);
    }
  };
})();
