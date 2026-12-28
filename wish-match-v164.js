/* Аудит 164.3.109, п. 5: название желания говорит об одной модели, а в характеристиках выбрана другая («Айфон 13» и iPhone 15 Pro).
   На предпросмотре — спокойная подсказка с двумя кнопками. Публикацию она не держит и текст сама не меняет.
   Предупреждаем только о явном: в названии прямо стоит другая модель той же марки или другая марка, а выбранной нет вовсе.
   Файл по требованию: его зовёт предпросмотр (publication-v42.js), когда в форме выбрана марка. */
(() => {
  'use strict';
  const { html } = gimmiCore;
  gimmiCore.style('wish-match-v164', '[data-wish-match-v164]{margin:12px 0;padding:12px 16px}[data-wish-match-v164] p{margin:0}[data-wish-match-v164] div{display:flex;flex-wrap:wrap;gap:0 20px}', 'screens');
  const WORDS = { про: 'pro', макс: 'max', плюс: 'plus', ультра: 'ultra', мини: 'mini', лайт: 'lite', нот: 'note' };
  const SERIES = { Apple: ['iphone', 'айфон'], Samsung: ['galaxy', 'галакси'], Xiaomi: ['redmi', 'poco', 'редми', 'поко'] };
  /* у этих марок общие модели или одна компания: расхождение явным не считаем */
  const KIN = [['Xiaomi', 'Redmi', 'POCO'], ['Huawei', 'Honor'], ['Realme', 'OPPO', 'OnePlus'], ['LADA', 'ВАЗ', 'LADA (ВАЗ)'], ['Chevrolet', 'Daewoo', 'Ravon'], ['Hyundai', 'Kia', 'Genesis'], ['Chery', 'Exeed', 'Omoda', 'Jaecoo', 'Jetour']];
  /* «iPhone15Pro», «iPhone 15 Pro» и «айфон 15 про» → iphone · 15 · pro */
  const cut = text => directoryNormalize(text).replace(/\+/g, ' plus ').split(/[^a-zа-я0-9]+/).flatMap(w => w.match(/\d+|[a-zа-я]+/g) || []).map(w => WORDS[w] || (/^[а-я]/.test(w) ? modelSearchKey(w) : w));
  const at = (words, form, i) => form.length > 0 && form.every((w, n) => words[i + n] === w);
  const find = (words, form) => words.findIndex((_, i) => at(words, form, i));
  const same = (a, b) => directoryNormalize(a) === directoryNormalize(b) || KIN.some(k => k.includes(canonicalBrand(a)) && k.includes(canonicalBrand(b)));
  const names = brand => [brand, ...(brandAliases[brand] || []), ...(SERIES[brand] || [])].map(cut).filter(f => f.length && f.join('').length > 1);

  /* Все модели марки в виде слов; weak — без имени серии («15 Pro», «S23»): так пишут второй раз подряд или сразу после марки */
  function forms(category, brand) {
    const out = [], heads = names(brand);
    for (const name of Object.keys(modelsForBrand(category, brand)))
      for (const part of name.replace(/\([^)]*\)/g, '').split(' / ')) {
        const words = cut(part), key = words.join(' ');
        if (!key) continue;
        const head = heads.find(h => at(words, h, 0) && words.length > h.length);
        out.push({ name: part.trim(), key, words, weak: words.every(w => /^\d+$/.test(w)) || key.length < 2 });
        if (head) out.push({ name: part.trim(), key, words: words.slice(head.length), weak: true });
      }
    return out.sort((a, b) => b.words.length - a.words.length);
  }
  function check({ title, category, brand, model }) {
    if (!title || !brand || !modelCategoryKind(category)) return null;
    const words = cut(title), own = canonicalBrand(brand), ownNames = names(own), hasOwn = ownNames.some(n => find(words, n) >= 0);
    if (!hasOwn) {
      const other = brandsForCategory(category).find(b => !same(b, own) && names(canonicalBrand(b)).some(n => find(words, n) >= 0));
      if (other) return { kind: 'brand', title: other, chosen: brand };
    }
    if (!model) return null;
    const list = forms(category, own), mine = cut(modelRecord(category, own, model)?.name.replace(/\([^)]*\)/g, '') || model).join(' '), seen = [];
    const mineKeys = new Set([mine, ...list.filter(f => modelRecord(category, own, model)?.name.split(' / ').some(p => cut(p).join(' ') === f.key)).map(f => f.key)]);
    for (let i = 0; i < words.length; i++) {
      const hit = list.find(f => at(words, f.words, i));
      if (!hit) continue;
      const after = ownNames.some(n => i >= n.length && at(words, n, i - n.length)), next = words[i + hit.words.length] || '';
      if (mineKeys.has(hit.key)) return null; // выбранная модель в названии есть
      if (!hit.weak || (after && !/^(шт|штук|год|года|г|гб|gb|тыс|руб|р)/.test(next))) seen.push(hit);
      i += hit.words.length - 1;
    }
    /* «iPhone 15» при выбранной iPhone 15 Pro — просто короче, это не расхождение */
    const other = seen.find(f => ![...mineKeys].some(k => k.startsWith(f.key + ' ')));
    return other && seen.every(f => ![...mineKeys].some(k => k.startsWith(f.key + ' '))) ? { kind: 'model', title: other.name, chosen: model } : null;
  }
  /* Списки моделей нужны для сравнения — без них о модели судить нельзя */
  async function compare(data) {
    const kind = modelCategoryKind(data.category);
    if (kind && !modelsReadyV138(kind)) await lazyScriptV138(kind + '-model-data.js');
    return check(data);
  }
  const about = found => `В названии — ${found.title}, а в характеристиках ${found.kind === 'brand' ? 'выбрана марка' : 'выбрано'} ${found.chosen}.`;
  function aside(text) {
    const note = document.createElement('aside');
    note.className = 'notice';
    note.dataset.wishMatchV164 = '';
    note.setAttribute('role', 'status');
    note.innerHTML = text.toString();
    return note;
  }
  async function show(preview) {
    const { form, box } = preview, f = form.elements;
    const found = await compare({ title: f.title?.value.trim(), category: f.category?.value || '', brand: f.detail_brand?.value.trim(), model: f.detail_model?.value.trim() });
    if (!box.isConnected) return;
    box.dataset.matchV164 = found ? found.kind : 'ok';
    if (!found) return;
    const note = aside(html`<p>${about(found)} Если это не ошибка, публикуй как есть.</p><div><button type="button" class="mini-link" data-action="wish-match-fix" data-field="title">Исправить название</button><button type="button" class="mini-link" data-action="wish-match-fix" data-field="${found.kind === 'brand' ? 'detail_brand' : 'detail_model'}">Исправить ${found.kind === 'brand' ? 'марку' : 'модель'}</button></div>`);
    (box.querySelector('.publication-check-v53') || box.lastElementChild).before(note);
  }
  /* Аудит 117, п. 8: уже опубликованное желание — подсказка его автору на странице желания; данные не трогаем */
  async function own(id) {
    const r = requests.find(x => x.id === id), line = name => r.description.match(RegExp('^' + name + ': (.+)$', 'm'))?.[1].trim();
    const found = r && await compare({ title: r.title, category: r.category, brand: line('Бренд / марка'), model: line('Модель') });
    const frame = document.querySelector('#modal aside.next-step-v58');
    if (!found || !frame || viewCurrentV50.key !== 'request:' + id || document.querySelector('#modal [data-wish-match-v164]')) return;
    frame.after(aside(html`<p>${about(found)} Продавцы могут понять по-разному.</p><div><button type="button" class="mini-link" data-action="wish-match-edit" data-id="${id}">Изменить желание</button></div>`));
  }
  gimmiCore.actions.on('wish-match-edit', el => openRequestEditor(el.dataset.id));
  gimmiCore.actions.on('wish-match-fix', el => {
    const form = el.closest('form'), name = el.dataset.field;
    backWishPreviewV42();
    const step = Number(form.elements[name]?.closest('[data-wizard-step-v59]')?.dataset.wizardStepV59);
    if (step) showWizardStepV59(form, step);
    focusWishFieldV53(form, name);
  });
  window.gimmiWishMatch = { show, own, check };
})();
