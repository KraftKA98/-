// Move existing nodes: inputs, photo controls, consent fields and submit handlers stay intact.
function setupWizardV59(form, kind) {
  if (!form || form.wizardV59) return;
  if (kind === 'wish' && requestEditorState?.editing) return;
  const submit = form.querySelector('button[type=submit],button:not([type])');
  if (!submit) return;
  submit.type = 'submit';
  const advanced = form.querySelector('#wishAdvancedV36');
  if (advanced) advanced.replaceWith(...[...advanced.children].filter(n => n.tagName !== 'SUMMARY'));
  for (const error of form.querySelectorAll('[role=alert]')) form.prepend(error);
  const persistent = n =>
    n.matches('.buyer-quota-v58,.draft-recovery-v52,#socialDraftStatus,[role=status],[role=alert]');
  const nodes = [...form.children].filter(n => n !== submit && !persistent(n));
  const progress = document.createElement('nav');
  progress.className = 'wizard-progress-v59';
  progress.setAttribute('aria-label', 'Шаги публикации');
  progress.innerHTML = '<ol><li>Что нужно</li><li>Условия</li><li>Проверка</li></ol><p role="status"></p>';
  form.prepend(progress);
  const sections = [1, 2, 3].map(step => {
    const section = document.createElement('section');
    section.className = 'publication-step-v59';
    section.dataset.wizardStepV59 = step;
    form.append(section);
    return section;
  });
  for (const node of nodes) {
    const first = node.matches('#crowdPhotoDraftV43')
      ? true
      : node.matches('[data-generic-brand]')
        ? false
        : !!node.querySelector(
            '[name=title],[name=categoryParent],[name=category],[name=description],[name=body],[data-request-photos],#crowdPhotoDraftV43,[name=photos]'
          ) && !node.matches('.sharing-options-v49');
    if (!first && node.matches('[data-request-details],[data-generic-brand]')) {
      const optional = document.createElement('details');
      optional.className = 'wizard-optional-v59';
      const label = document.createElement('summary');
      label.textContent = node.matches('[data-generic-brand]') ? 'Марка и модель' : 'Марка, модель и характеристики';
      optional.append(label, node);
      sections[1].append(optional);
    } else sections[first ? 0 : 1].append(node);
  }
  const button = (text, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = /^(Далее|Проверить)/.test(text) ? 'btn' : 'btn ghost';
    if (/^(Далее|Проверить)/.test(text)) b.dataset.mainActionV51 = '';
    b.textContent = text;
    b.onclick = fn;
    return b;
  };
  const actions1 = document.createElement('div');
  actions1.className = 'wizard-actions-v59';
  actions1.append(
    button('Далее: условия', () => {
      if (validateWizardStepV59(form, 1)) showWizardStepV59(form, 2, true);
    })
  );
  sections[0].append(actions1);
  const actions2 = document.createElement('div');
  actions2.className = 'wizard-actions-v59';
  actions2.append(button('Назад', () => showWizardStepV59(form, 1, true)));
  sections[1].append(actions2);
  if (kind === 'wish') {
    submit.textContent = 'Проверить желание';
    actions2.append(submit);
  } else {
    actions2.append(
      button('Проверить публикацию', () => {
        if (validateWizardStepV59(form, 2)) {
          buildWizardReviewV59(form);
          showWizardStepV59(form, 3, true);
        }
      })
    );
    const actions3 = document.createElement('div');
    actions3.className = 'wizard-actions-v59';
    actions3.append(button('Изменить условия', () => showWizardStepV59(form, 2, true)));
    submit.textContent = 'Подтвердить и опубликовать';
    actions3.append(submit);
    sections[2].append(actions3);
    /* ГИММИ 164: строка о политике данных — на шаге с кнопкой публикации */ const pd =
      sections[1].querySelector(':scope>.g-pd-note');
    if (pd) actions3.before(pd);
  }
  form.wizardV59 = { kind, step: 1, sections, progress, signature: null };
  let invalidStep = null;
  form.addEventListener(
    'invalid',
    e => {
      const step = e.target.closest('[data-wizard-step-v59]')?.dataset.wizardStepV59;
      if (step && !invalidStep) {
        invalidStep = Number(step);
        showWizardStepV59(form, invalidStep);
        queueMicrotask(() => {
          invalidStep = null;
        });
      }
    },
    true
  );
  form.addEventListener('keydown', e => {
    if (
      e.key === 'Enter' &&
      form.wizardV59.step === 1 &&
      e.target.tagName === 'INPUT' &&
      !['file', 'checkbox', 'radio'].includes(e.target.type)
    ) {
      e.preventDefault();
      if (validateWizardStepV59(form, 1)) showWizardStepV59(form, 2, true);
    }
  });
  form.addEventListener(
    'submit',
    e => {
      const w = form.wizardV59;
      if (w.step === 1) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (validateWizardStepV59(form, 1)) showWizardStepV59(form, 2, true);
      } else if (w.kind !== 'wish' && w.step === 2) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (validateWizardStepV59(form, 2)) {
          buildWizardReviewV59(form);
          showWizardStepV59(form, 3, true);
        }
      } else if (w.kind !== 'wish' && w.step === 3 && w.signature !== wizardFingerprintV59(form)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        showWizardStepV59(form, 2, true);
        toast('Данные изменились. Проверь публикацию ещё раз.');
      }
    },
    true
  );
  showWizardStepV59(form, 1);
}
function showWizardStepV59(form, step, focus = false) {
  const w = form?.wizardV59;
  if (!w) return;
  w.step = step;
  for (const [at, section] of w.sections.entries()) section.hidden = at + 1 !== step;
  w.progress.querySelectorAll('li').forEach((li, i) => {
    if (i + 1 === step) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  });
  w.progress.querySelector('[role=status]').textContent = 'Шаг ' + step + ' из 3';
  if (focus) {
    w.progress.tabIndex = -1;
    w.progress.focus();
    w.progress.scrollIntoView({ block: 'start' });
  }
}
function validateWizardStepV59(form, step) {
  const w = form.wizardV59;
  if (!w) return true;
  /* Аудит 116, п. 678: первым — самое верхнее незаполненное поле; причина один раз, под полем (её пишет forms-comfort-v54) */
  for (const field of w.sections[step - 1].querySelectorAll('input,select,textarea')) {
    const category = field.name === 'categoryParent' && !isKnownCategory(form.elements.category?.value);
    if (!category && !(field.willValidate && !field.checkValidity())) continue;
    if (category) fieldErrorV54(field, 'Выбери категорию');
    field.focus();
    field.scrollIntoView({ block: 'center' });
    return false;
  }
  if (step === 2 && w.kind === 'crowd')
    try {
      descriptionWithBrand(new FormData(form), form.elements.category.value, 1000);
    } catch (e) {
      toast(e.message);
      return false;
    }
  return true;
}
function wizardFingerprintV59(form) {
  const w = form.wizardV59;
  return JSON.stringify({
    fields: gimmiDrafts.fields(form),
    photos:
      w.kind === 'crowd' ? (crowdDraftV43?.photos || []).map(p => [p.file.name, p.file.size, p.file.lastModified]) : []
  });
}
function buildWizardReviewV59(form) {
  const w = form.wizardV59,
    host = w.sections[2];
  host.querySelector('.wizard-review-v59')?.remove();
  const review = document.createElement('article');
  review.className = 'card wizard-review-v59';
  const title = document.createElement('h3');
  title.textContent = form.elements.title.value;
  review.append(title);
  const labels = {
    category: 'Категория',
    city: 'Город',
    target: 'Участников',
    days: 'Дней на сбор',
    wanted_price: 'Желаемая цена за единицу',
    body: 'Описание',
    description: 'Описание'
  };
  for (const [name, label] of Object.entries(labels)) {
    const value = form.elements[name]?.value;
    if (!value) continue;
    const p = document.createElement('p');
    p.className = 'qa-text';
    p.textContent = label + ': ' + value + (name === 'wanted_price' ? ' ₽/шт.' : '');
    review.append(p);
  }
  for (const field of form.elements) {
    if (!field.name?.startsWith('detail_') || !field.value || field.type === 'hidden') continue;
    const p = document.createElement('p');
    p.className = 'qa-text';
    const label =
      field.closest('label')?.querySelector('.fieldlabel')?.textContent ||
      {
        detail_brand: 'Бренд / марка',
        detail_model: 'Модель',
        detail_generation: 'Поколение',
        detail_storage: 'Память'
      }[field.name] ||
      'Характеристика';
    p.textContent = label + ': ' + field.value;
    review.append(p);
  }
  if (w.kind === 'crowd') {
    const photos = crowdDraftV43?.photos || [];
    const p = document.createElement('p');
    p.textContent = 'Фотографий: ' + photos.length;
    review.append(p);
    const grid = document.createElement('div');
    grid.className = 'wizard-photos-v59';
    for (const photo of photos)
      if (photo.url) {
        const image = document.createElement('img');
        image.src = photo.url;
        image.alt = 'Фото перед публикацией';
        grid.append(image);
      }
    review.append(grid);
  }
  const note = document.createElement('p');
  note.className = 'small muted';
  note.textContent = 'Это проверка. Публикация появится только после нажатия «Подтвердить и опубликовать».';
  review.append(note);
  host.prepend(review);
  w.signature = wizardFingerprintV59(form);
}
for (const [name, kind] of [
  ['openRequestEditor', 'wish'],
  ['newCrowdV200', 'crowd']
]) {
  const base = window[name];
  window[name] = function (...args) {
    const result = base(...args),
      form = $('modal')?.querySelector('form');
    if (!form?.elements.title || !form.elements.city) return result;
    setupWizardV59(form, kind);
    return result;
  };
}
const submitBaseV59 = submitRequestEditor;
submitRequestEditor = async function (e) {
  const result = await submitBaseV59(e);
  if (wishPreviewV42?.form === e.target) {
    const box = wishPreviewV42.box;
    if (!box.querySelector('.wizard-preview-step-v59')) {
      const p = document.createElement('p');
      p.className = 'wizard-preview-step-v59';
      p.setAttribute('role', 'status');
      p.textContent = 'Шаг 3 из 3 · Проверка';
      box.prepend(p);
    }
  }
  return result;
};
const backPreviewBaseV59 = backWishPreviewV42;
backWishPreviewV42 = function () {
  const form = wishPreviewV42?.form;
  const result = backPreviewBaseV59();
  if (form?.isConnected) showWizardStepV59(form, 2);
  return result;
};
const focusWishBaseV59 = focusWishFieldV53;
focusWishFieldV53 = function (form, name) {
  const field = name === 'photo' ? form?.querySelector('[data-request-photos]') : form?.elements[name],
    step = field?.closest('[data-wizard-step-v59]')?.dataset.wizardStepV59;
  if (step) showWizardStepV59(form, Number(step));
  return focusWishBaseV59(form, name);
};
function offerBriefV59(o, r) {
  const excerptTemplate = document.createElement('template');
  excerptTemplate.innerHTML = offerDescriptionMarkupV51(o, r?.category || '');
  const excerpt = excerptTemplate.content.querySelector('.request-prose-v51')?.textContent?.trim() || '';
  const itemText = excerpt.length > 120 ? excerpt.slice(0, 120) + '…' : excerpt;
  const quantity = quantityForV55(r),
    terms = offerTerms(o),
    model = productIdentityV5102(
      [
        ['Бренд / марка', offerField(o.description, 'Бренд / марка') || ''],
        ['Модель', offerField(o.description, 'Модель') || '']
      ].filter(([, v]) => v)
    ),
    goods = offerGoodsCategory(r?.category || ''),
    cost = goods ? offerShippingCost(o) : 0,
    needsDelivery = cost === null,
    totalText = offerTotalText(o, r?.category || ''),
    isRate = totalText.startsWith('Ставка ');
  return `<section class="offer-brief-v59" aria-label="Кратко о предложении"><div><span>Предложение продавца</span><strong>${esc(model || itemText || 'Модель или состав не указаны')}</strong>${terms.condition ? `<small>${esc(terms.condition)}</small>` : ''}</div><div><span>${needsDelivery ? 'Цена продавца' : isRate ? 'Оплата по часам' : 'Итого'}</span><strong>${esc(needsDelivery ? money(o.price) : totalText)}</strong>${quantity > 1 ? `<small>За всё количество: ${quantity} шт.</small>` : ''}${cost === null ? `<small>Доставка: цену нужно уточнить</small>` : ''}</div><div><span>Когда можно получить</span><strong>${esc(offerDaysTextV33(o))}</strong></div></section>`;
}
const compactBaseV59 = compactOfferCardV34;
compactOfferCardV34 = function (o, r, d, mine) {
  const html = compactBaseV59(o, r, d, mine);
  if (!r) return html;
  const template = document.createElement('template');
  template.innerHTML = html;
  const card = template.content.firstElementChild,
    briefTemplate = document.createElement('template');
  briefTemplate.innerHTML = offerBriefV59(o, r);
  const brief = briefTemplate.content.firstElementChild,
    price = brief.children[1],
    full = card.querySelector('.offer-summary-v50'),
    context = card.querySelector(':scope > .small.muted'),
    status = card.querySelector(':scope > [data-trade-status-v55]'),
    quantity = card.querySelector(':scope > .quantity-v55');
  if (
    context &&
    directoryNormalize(context.textContent) === directoryNormalize(brief.querySelector('strong').textContent)
  )
    context.remove();
  if (status) price.append(status);
  if (full) {
    if (quantity) full.prepend(quantity);
    for (const node of full.querySelectorAll('.comparison-choice-v58,[data-compare-count-v58],.offer-quick-v51'))
      price.append(node);
    const details = document.createElement('details');
    details.className = 'offer-financial-v59';
    const summary = document.createElement('summary');
    summary.textContent = 'Подробнее об условиях';
    details.append(summary);
    full.before(details);
    details.append(full);
  }
  card.prepend(brief);
  return card.outerHTML;
};
