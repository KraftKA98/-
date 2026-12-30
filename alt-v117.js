/* Гимми v117 — «Готов рассмотреть альтернативу».
   Покупатель по желанию отмечает, какие отличия готов рассмотреть; продавец может честно пометить
   предложение как альтернативу и описать отличия. Выбор хранится на сервере (requests.alt_options/alt_note,
   offers.is_alternative/alternative_diff). Разрешение рассмотреть альтернативу — не согласие на другие условия:
   покупатель видит отличия в списке, в сравнении и перед выбором продавца и решает сам.
   Старые желания и предложения без этих полей работают как раньше. */
(() => {
  'use strict';
  const OPTIONS = [
    ['color', 'Другой цвет'],
    ['model', 'Другая модель'],
    ['brand', 'Другой бренд'],
    ['used', 'Б/у вместо нового'],
    ['time', 'Другое время'],
    ['provider', 'Другой мастер'],
    ['custom', 'Свой вариант']
  ];
  // Единая таблица вопросов по разделам. Сохранённые старые ключи остаются читаемыми.
  const GOODS={keys:['color','model','brand','used','custom'],unit:'piece',timing:'Когда планируешь покупку?',trade:true};
  const SERVICE={keys:['time','provider','custom'],unit:'job',timing:'Когда нужно?',trade:false};
  const PLAIN={keys:['custom'],unit:'',timing:'Когда нужно?',trade:false};
  const QUESTIONS={
    'Электроника':GOODS,'Авто':GOODS,'Запчасти и аксессуары':GOODS,'Недвижимость':PLAIN,
    'Работа':{...SERVICE,unit:''},'Услуги':SERVICE,'Одежда':GOODS,'Детские товары':GOODS,'Красота':GOODS,
    'Мебель':GOODS,'Бытовая техника':GOODS,'Для дома и дачи':GOODS,'Стройматериалы':GOODS,
    'Инструменты':GOODS,'Сад':GOODS,'Компьютеры':GOODS,'Спорт':GOODS,'Хобби и отдых':GOODS,
    'Животные':PLAIN,'Бизнес и оборудование':GOODS,'Путешествия':PLAIN,
    'Продукты питания':{...GOODS,keys:['brand','custom'],trade:false},'Цветы и подарки':{...GOODS,keys:['color','model','custom'],trade:false},'Другое':PLAIN
  };
  window.gimmiWishQuestions=category=>QUESTIONS[categoryGroup(category)?.[1]||category]||PLAIN;
  const syncQuestions=form=>{
    const policy=window.gimmiWishQuestions(form.elements.category?.value);
    for(const input of form.querySelectorAll('input[name="alt_v117"]')) input.closest('label').hidden=!policy.keys.includes(input.value);
    const timing=form.elements.purchase_timing?.closest('label')?.querySelector('.fieldlabel');
    if(timing)timing.textContent=policy.timing;
    const trade=form.querySelector('[data-trade-new]'); if(trade)trade.hidden=!policy.trade;
  };
  const LABEL = Object.fromEntries(OPTIONS);
  const ORDER = OPTIONS.map(([key]) => key);
  const safe = gimmiCore.esc;
  const say = text => {
    if (typeof toast === 'function') toast(text);
  };
  const wishAlt = new Map(); // id желания → { options, note, at }
  const wishKnown = new Map(); // id желания → то, что точно сохранено на сервере (строкой)
  const offerAlt = new Map(); // id предложения → { alt, diff }
  const offerLoaded = new Map(); // id желания → когда читали отметки предложений
  const keyOf = value => JSON.stringify([value.options, value.note]);
  const normal = (options, note) => {
    const picked = ORDER.filter(key => (options || []).includes(key));
    return {
      options: picked,
      note: picked.includes('custom')
        ? String(note || '')
            .trim()
            .replace(/\s+/g, ' ')
        : ''
    };
  };
  const listText = value =>
    value.options
      .map(key => (key === 'custom' ? (value.note ? '«' + value.note + '»' : LABEL.custom) : LABEL[key].toLowerCase()))
      .join(', ');

  /* ---------- Желание: блок в форме ---------- */
  function formValue(form) {
    const original=requestEditorState?.editing&&requestEditorState.original?.category===form.elements.category?.value;
    const options = [...form.querySelectorAll('input[name="alt_v117"]:checked')].filter(input=>original||!input.closest('label').hidden).map(input => input.value);
    return normal(options, form.elements.alt_note_v117?.value);
  }
  function syncNote(form) {
    const custom = form.querySelector('input[name="alt_v117"][value="custom"]')?.checked,
      wrap = form.querySelector('[data-alt-note-v117]'),
      field = form.elements.alt_note_v117;
    if (!wrap || !field) return;
    wrap.hidden = !custom;
    if (wrap.nextElementSibling?.classList.contains('actions153')) wrap.nextElementSibling.hidden = !custom;
    field.required = !!custom;
    field.disabled = !custom;
    if (custom) field.minLength = 3;
  }
  function fillForm(form, value) {
    for (const input of form.querySelectorAll('input[name="alt_v117"]'))
      input.checked = value.options.includes(input.value);
    if (form.elements.alt_note_v117) form.elements.alt_note_v117.value = value.note || '';
    syncNote(form);
  }
  function addWishFields(form) {
    if (!form || form.querySelector('[data-alt-v117]')) return;
    const box = document.createElement('fieldset');
    box.className = 'alt-v117';
    box.dataset.altV117 = '';
    box.innerHTML = `<legend>Готов рассмотреть альтернативу <span class="small muted">— необязательно</span></legend>
      <div class="alt-chips-v117">${OPTIONS.map(([key, label]) => `<label class="alt-chip-v117"><input type="checkbox" name="alt_v117" value="${key}"><span>${label}</span></label>`).join('')}</div>
      <label class="alt-note-v117" data-alt-note-v117 hidden><span class="fieldlabel">Гибкие условия · модель, бюджет, срок, город и получение</span><input class="field" name="alt_note_v117" maxlength="200" disabled placeholder="Например, подойдёт модель прошлого года"></label>
      <p class="small muted">Отметь только то, что можно менять. Укажи предел цены, допустимые модели или сроки в «Свой вариант». Остальные требования обязательны. Это не согласие на другие условия — по каждому предложению решаешь ты.</p>`;
    const tools = document.createElement('div');
    tools.className = 'actions153';
    for (const key of ['Модели', 'Бюджет до', 'Срок до', 'Город', 'Получение']) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'mini-link';
      chip.textContent = '+ ' + key;
      chip.addEventListener('click', () => {
        const input = form.elements.alt_note_v117;
        const next = (input.value.trim() ? input.value.trim() + '. ' : '') + key + ' — ';
        if (next.length >= input.maxLength) return say('Сократи описание, чтобы добавить условие');
        input.value = next;
        input.focus();
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      tools.append(chip);
    }
    tools.hidden = true;
    box.querySelector('[data-alt-note-v117]').after(tools);
    box.addEventListener('change', () => syncNote(form));
    const step = form.querySelector('[data-wizard-step-v59="2"]');
    if (step) (step.querySelector('.wizard-actions-v59') || step.lastElementChild)?.before(box);
    else {
      /* Форма редактирования: блок должен быть виден сразу, а не внутри свёрнутого раздела. */
      let anchor =
        form.querySelector('.sharing-options-v49') ||
        form.querySelector('button[type=submit]') ||
        form.lastElementChild;
      while (anchor?.parentElement && anchor.parentElement !== form) anchor = anchor.parentElement;
      anchor?.before(box);
    }
    if (!box.isConnected) form.append(box);
    syncQuestions(form);
    form.addEventListener('change',()=>syncQuestions(form));
  }
  window.gimmiWishQuestionsSync=form=>{if(form?.elements?.category)syncQuestions(form);};
  const wishPending = new Map();
  function loadWish(id, fresh = false) {
    const cached = wishAlt.get(id);
    if (cached && !fresh && Date.now() - cached.at < 60000) return Promise.resolve(cached);
    if (wishPending.has(id)) return wishPending.get(id);
    const task = (async () => {
      const { data, error } = await db.from('requests').select('id,alt_options,alt_note').eq('id', id).maybeSingle();
      if (error) throw error;
      const value = { ...normal(data?.alt_options, data?.alt_note), at: Date.now() };
      wishAlt.set(id, value);
      return value;
    })().finally(() => wishPending.delete(id));
    wishPending.set(id, task);
    return task;
  }
  if (typeof openRequestEditor === 'function') {
    const base = openRequestEditor;
    openRequestEditor = function (id) {
      const result = base.apply(this, arguments);
      try {
        const form = document.querySelector('#modal form'),
          state = typeof requestEditorState !== 'undefined' ? requestEditorState : null;
        if (form?.elements.title && form.elements.budget && state) {
          addWishFields(form);
          if (state.editing && state.id) {
            const editing = state.id,
              actor = user?.id;
            loadWish(editing, true)
              .then(value => {
                if (requestEditorState !== state || user?.id !== actor || !form.isConnected) return;
                wishKnown.set(editing, keyOf(value));
                fillForm(form, value);
              })
              .catch(() => {
                wishKnown.delete(editing);
              });
          }
        }
      } catch (error) {
        console.warn('alt-v117: форма', error);
      }
      return result;
    };
  }
  /* Новое желание: поля уходят в ту же вставку, что и остальные. Если ничего не выбрано — запрос прежний. */
  window.wishAltInsertV117 = function (form) {
    try {
      const state = typeof requestEditorState !== 'undefined' ? requestEditorState : null;
      if (!form?.querySelector('[data-alt-v117]') || !state) return {};
      const value = formValue(form);
      if (value.options.includes('custom') && value.note.length < 3)
        throw Error('Опиши свой вариант альтернативы: от 3 до 200 символов');
      wishKnown.set(state.id, keyOf(value));
      wishAlt.set(state.id, { ...value, at: Date.now() }); // карточка сразу после публикации не перечитывает то, что только что записано
      return value.options.length ? { alt_options: value.options, alt_note: value.note } : {};
    } catch (error) {
      if (/Опиши свой вариант/.test(error.message)) throw error;
      return {};
    }
  };
  /* Редактирование: после основного сохранения отдельным серверным вызовом, только если выбор изменился. */
  if (typeof saveCreationSharingV49 === 'function') {
    const base = saveCreationSharingV49;
    saveCreationSharingV49 = async function (id, values, actor) {
      const warning = await base.apply(this, arguments);
      try {
        if (user?.id !== actor || !document.querySelector('#modal form [data-alt-v117]')) return warning;
        const value = normal(values.getAll('alt_v117'), values.get('alt_note_v117'));
        if (wishKnown.get(id) === keyOf(value)) return warning;
        const { data, error } = await db.rpc('gimi_request_alternatives_v117', {
          p_request_id: id,
          p_options: value.options,
          p_note: value.note
        });
        if (error) throw error;
        const stored = normal(data?.alt_options, data?.alt_note);
        wishKnown.set(id, keyOf(stored));
        wishAlt.set(id, { ...stored, at: Date.now() });
        return warning;
      } catch (error) {
        const text =
          'Желание сохранено, но выбор альтернатив не записан: ' +
          (error?.message || 'нет связи') +
          '. Открой редактирование и сохрани ещё раз.';
        return warning ? warning + ' ' + text : text;
      }
    };
  }
  /* Предпросмотр перед публикацией: показать выбранное. */
  if (typeof submitRequestEditor === 'function') {
    const base = submitRequestEditor;
    submitRequestEditor = async function (event) {
      const result = await base.apply(this, arguments);
      try {
        const preview = typeof wishPreviewV42 !== 'undefined' ? wishPreviewV42 : null,
          form = event?.target;
        if (preview?.form === form && preview.box && !preview.box.querySelector('[data-alt-preview-v117]')) {
          const value = formValue(form);
          if (value.options.length) {
            const line = document.createElement('p');
            line.className = 'small';
            line.dataset.altPreviewV117 = '';
            line.textContent =
              'Готов рассмотреть альтернативу: ' + listText(value) + '. Это не согласие на другие условия.';
            (preview.box.querySelector('article.card') || preview.box).append(line);
          }
        }
      } catch (e) {
        reportError('caught_error', 'alt-v117', 'previewAlt', e);
      }
      return result;
    };
  }

  /* ---------- Желание: блок в подробной карточке ---------- */
  function wishBlock(id, value) {
    const request = typeof requests !== 'undefined' ? requests.find(item => item.id === id) : null,
      mine = !!user && request?.buyer_id === user.id;
    const box = document.createElement('section');
    box.className = 'alt-view-v117';
    box.dataset.altViewV117 = id;
    box.innerHTML = `<b>Готов рассмотреть альтернативу</b><div class="alt-chips-v117">${value.options
      .filter(key => key !== 'custom')
      .map(key => `<span class="chip">${LABEL[key]}</span>`)
      .join(
        ''
      )}${value.options.includes('custom') ? '<span class="chip">Свой вариант</span>' : ''}</div>${value.note ? `<p class="small alt-note-text-v117">Свой вариант: ${safe(value.note)}</p>` : ''}<p class="small muted">${mine ? 'Продавцы могут предложить такой вариант и обязаны описать отличия. Это не согласие на другие условия — ты решаешь по каждому предложению.' : 'Покупатель готов посмотреть такой вариант. Это не согласие на другие условия: опиши отличия, решение останется за покупателем.'}</p>`;
    return box;
  }
  async function decorateWish(id) {
    const host = document.getElementById('modal');
    if (!host || !id || typeof viewCurrentV50 === 'undefined' || viewCurrentV50?.key !== 'request:' + id) return;
    let value;
    try {
      value = await loadWish(id);
    } catch {
      return;
    }
    if (typeof viewCurrentV50 === 'undefined' || viewCurrentV50?.key !== 'request:' + id) return;
    const old = host.querySelector('[data-alt-view-v117]');
    if (!value.options.length) {
      old?.remove();
      return;
    }
    if (old && old.dataset.altState === keyOf(value)) return;
    const box = wishBlock(id, value);
    box.dataset.altState = keyOf(value);
    if (old) {
      old.replaceWith(box);
      return;
    }
    const anchor =
      host.querySelector('.request-actions-v49') || host.querySelector('#requestOffers')?.previousElementSibling;
    if (anchor) anchor.before(box);
    else host.append(box);
  }

  /* ---------- Предложение продавца: отметка альтернативы ---------- */
  function syncOffer(form) {
    const on = !!form.elements.alt_offer_v117?.checked,
      wrap = form.querySelector('[data-alt-diff-v117]'),
      field = form.elements.alt_diff_v117;
    if (!wrap || !field) return;
    wrap.hidden = !on;
    field.required = on;
    field.disabled = !on;
  }
  function addOfferFields(id) {
    const form = document.querySelector('#modal form');
    if (!form?.elements.price || !form.elements.description || form.querySelector('[data-alt-offer-v117]')) return;
    if (!/sendOffer/.test(form.getAttribute('data-on-submit') || '')) return;
    const box = document.createElement('fieldset');
    box.className = 'alt-v117 alt-offer-v117';
    box.dataset.altOfferV117 = id;
    box.innerHTML = `<label class="growth-check alt-offer-check-v117"><input type="checkbox" name="alt_offer_v117"> Это альтернатива — предложение отличается от желания</label>
      <p class="small muted" data-alt-hint-v117>Отметь, если предлагаете другой цвет, модель, бренд, состояние или иной вариант. Покупатель увидит отличия и решит сам.</p>
      <label class="alt-diff-v117" data-alt-diff-v117 hidden><span class="fieldlabel">Чем отличается от желания · что совпадает, плюсы и минусы</span><textarea class="field" name="alt_diff_v117" minlength="5" maxlength="500" disabled placeholder="Например: модель 2023 года вместо 2024, цвет чёрный вместо белого"></textarea><span class="small muted">Конкретно и по пунктам: что именно не так, как просил покупатель.</span></label>`;
    box.addEventListener('change', () => syncOffer(form));
    form.querySelector('.terms-fold-v87').append(box);
    loadWish(id)
      .then(value => {
        const hint = box.querySelector('[data-alt-hint-v117]');
        if (!hint || !box.isConnected) return;
        hint.textContent = value.options.length
          ? 'Покупатель готов рассмотреть: ' +
            listText(value) +
            '. Это не согласие заранее: опиши отличия, решение останется за покупателем.'
          : 'Покупатель не отмечал готовность к альтернативам. Если твой вариант отличается — отметь это и опиши отличия: покупатель решит сам.';
      })
      .catch(() => {});
  }
  /* ГИММИ 159 (AUDIT-023): подписчик offer:opened вместо обёртки openOffer. */
  gimmiCore.hooks.on(
    'offer:opened',
    ({ id }) => {
      addOfferFields(id);
      setTimeout(() => {
        try {
          addOfferFields(id);
        } catch (e) {
          reportError('caught_error', 'alt-v117', 'addOfferFields', e);
        }
      }, 300);
    },
    { order: 120, module: 'alt-v117' }
  );
  /* Поля уходят в ту же вставку, что и остальное предложение. Без отметки запрос прежний. */
  window.offerAltInsertV117 = function (form) {
    if (!form?.elements?.alt_offer_v117?.checked) return {};
    const diff = String(form.elements.alt_diff_v117?.value || '')
      .trim()
      .replace(/[ \t]+/g, ' ');
    if (diff.length < 5 || diff.length > 500)
      throw Error('Опиши, чем предложение отличается от желания: от 5 до 500 символов');
    return { is_alternative: true, alternative_diff: diff };
  };

  /* ---------- Покупатель: отличия в списке, сравнении и перед выбором ---------- */
  async function loadOffers(requestId, fresh = false) {
    if (!user || !requestId) return false;
    if (!offers.some(o => o.request_id === requestId)) return false; // предложений нет — отмечать нечего (164.3.82, п. 114)
    if (!fresh && Date.now() - (offerLoaded.get(requestId) || 0) < 30000) return false;
    offerLoaded.set(requestId, Date.now());
    const { data, error } = await db
      .from('offers')
      .select('id,is_alternative,alternative_diff')
      .eq('request_id', requestId);
    if (error) {
      offerLoaded.delete(requestId);
      return false;
    }
    let changed = false;
    for (const row of data || []) {
      const next = { alt: !!row.is_alternative, diff: row.alternative_diff || '' },
        prev = offerAlt.get(row.id);
      if (!prev || prev.alt !== next.alt || prev.diff !== next.diff) {
        changed = changed || next.alt || !!prev?.alt;
        offerAlt.set(row.id, next);
      }
    }
    return changed;
  }
  const altOf = offer => {
    const item = offer && offerAlt.get(offer.id);
    return item?.alt ? item : null;
  };
  const gap = (offer, request) => {
    const budget = Number(request?.budget),
      price = Number(offer?.price);
    if (!(price > 0 && budget > 0) || request.quantity > 1) return '';
    const diff = Math.round(budget - price);
    return (
      '<p class="small">' +
      (diff === 0
        ? 'Цена равна бюджету'
        : (diff > 0 ? 'Ниже бюджета на ' : 'Выше бюджета на ') + safe(money(Math.abs(diff)))) +
      ' · без дополнительных расходов на доставку</p>'
    );
  };
  const flag = item =>
    `<div class="alt-offer-flag-v117" data-alt-flag-v117><span class="chip">Альтернатива</span><p><b>Отличия от желания:</b> ${safe(item.diff)}</p></div>`;
  if (typeof compactOfferCardV34 === 'function') {
    const base = compactOfferCardV34;
    compactOfferCardV34 = function (offer) {
      const html = base.apply(this, arguments),
        item = altOf(offer);
      if (!item || typeof html !== 'string') return html;
      try {
        const template = document.createElement('template');
        template.innerHTML = html;
        const card = template.content.firstElementChild;
        if (!card) return html;
        const mark = document.createElement('template');
        mark.innerHTML = flag(item).replace(
          '</div>',
          gap(
            offer,
            requests.find(r => r.id === offer.request_id)
          ) + '</div>'
        );
        const brief = card.querySelector('.offer-brief-v59');
        if (brief) brief.after(mark.content.firstElementChild);
        else card.prepend(mark.content.firstElementChild);
        return card.outerHTML;
      } catch {
        return html;
      }
    };
  }
  if (typeof drawDetailedRequestOffers === 'function') {
    const base = drawDetailedRequestOffers;
    drawDetailedRequestOffers = function (id, target) {
      const result = base.apply(this, arguments);
      loadOffers(id)
        .then(changed => {
          const host = target || document.getElementById('requestOffers');
          if (changed && host?.isConnected && host.dataset.requestId === id) base.call(this, id, host);
        })
        .catch(() => {});
      return result;
    };
  }
  if (typeof detailedOfferComparisonMarkup === 'function') {
    const base = detailedOfferComparisonMarkup;
    detailedOfferComparisonMarkup = function (request, selected) {
      let html = base.apply(this, arguments);
      try {
        if (!Array.isArray(selected) || !selected.some(altOf) || typeof html !== 'string') return html;
        const name = (offer, index) =>
          (typeof offerReputation === 'function' && offerReputation(offer)?.name) || 'Продавец ' + (index + 1);
        const summary = `<section class="alt-compare-v117" data-alt-compare-v117><b>Отличия от желания</b><ul>${selected
          .map((offer, index) => {
            const item = altOf(offer);
            return `<li><span>${safe(name(offer, index))}</span> — ${item ? '<span class="chip">Альтернатива</span> ' + safe(item.diff) + gap(offer, request) : 'продавец не отмечал отличий'}</li>`;
          })
          .join(
            ''
          )}</ul><p class="small muted">Готовность рассмотреть альтернативу не означает согласия на неё: сравни отличия и реши.</p></section>`;
        const row = `<tr class="alt-compare-row-v117"><th scope="row">Отличия от желания</th>${selected
          .map(offer => {
            const item = altOf(offer);
            return `<td>${item ? '<span class="chip">Альтернатива</span><br>' + safe(item.diff) : 'Не отмечены'}</td>`;
          })
          .join('')}</tr>`;
        html = html.includes('<details class="comparison-expanded-v53">')
          ? html.replace(
              '<details class="comparison-expanded-v53">',
              summary + '<details class="comparison-expanded-v53">'
            )
          : summary + html;
        return html.replace('<tbody>', '<tbody>' + row);
      } catch {
        return html;
      }
    };
  }
  if (typeof openDetailedOfferComparison === 'function') {
    const base = openDetailedOfferComparison;
    openDetailedOfferComparison = async function () {
      try {
        if (typeof comparisonRequestId !== 'undefined' && comparisonRequestId) await loadOffers(comparisonRequestId);
      } catch (e) {
        reportError('caught_error', 'alt-v117', 'openOfferComparison', e);
      }
      return base.apply(this, arguments);
    };
  }
  const selectionNotice = item =>
    `<p class="notice small alt-select-v117" data-alt-select-v117><b>Это альтернатива.</b> Отличия от твоего желания: ${safe(item.diff)}<br>Выбирая продавца, ты соглашаешься именно на такой вариант. Если условия не подходят, уточни их в чате до выбора.</p>`;
  /* Перед выбором продавца: отличия показаны явно, выбор — осознанное согласие именно на этот вариант. */
  gimmiCore.hooks.on(
    'selection:summary',
    extra => {
      const { offer, request } = extra,
        item = altOf(offer);
      if (item) {
        extra.attention = true;
        extra.before.push(selectionNotice(item));
      } else if (!offerAlt.has(offer.id))
        loadOffers(request.id, true)
          .then(() => {
            const found = altOf(offer),
              host = document.querySelector('#modal .selection-summary-v58');
            if (
              found &&
              host &&
              !document.querySelector('#modal [data-alt-select-v117]') &&
              viewCurrentV50?.key === 'selection:' + offer.id
            )
              host.insertAdjacentHTML('beforebegin', selectionNotice(found));
          })
          .catch(error => gimmiCore.report('alt_selection', 'alt-v117', error));
    },
    { order: 10, module: 'alt-v117' }
  );

  /* ГИММИ 159 (AUDIT-023): подписчик хука вместо обёртки showRequest. */
  gimmiCore.hooks.on(
    'request:shown',
    ({ id }) => {
      for (const delay of [0, 320, 900])
        setTimeout(() => {
          decorateWish(id).catch(() => {});
        }, delay);
    },
    { order: 120, module: 'alt-v117' }
  );
  /* Смена аккаунта: чужие отметки предложений не должны остаться в памяти. */
  let lastUser = null;
  /* Аудит, п. 090: смена аккаунта — по событию gimmi:account вместо опроса раз в 1,5 с. */
  document.addEventListener('gimmi:account', () => {
    const now = typeof user !== 'undefined' && user ? user.id : null;
    if (now !== lastUser) {
      lastUser = now;
      offerAlt.clear();
      offerLoaded.clear();
      wishKnown.clear();
    }
  });
  window.gimiAltV117 = { loadWish, loadOffers, altOf };
})();
