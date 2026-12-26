// ГИММИ 164 (новый аудит, группа «Форма и страница желания») · форма нового желания на закрытом стенде (Chromium, телефон):
//  п. 449 · фраза из поля «Хочу» разбирается тем же разбором, что и голос: название без обрывков, раздел, бюджет, город,
//           состояние и срок — в своих полях, под названием метки «Из фразы», которые ведут к полю; пока полный разбор
//           не загрузился, работает запасной, и он тоже не портит название; в поле бюджета понятно «15к»;
//  п. 403 · новая фраза гостя открывает новое желание, прежний черновик предлагается одной строкой и не теряется;
//  п. 465 · выбрал шесть фото — добавлено пять, лишнее и неподходящее названы;
//  п. 466 · «Назад» на втором и третьем шаге (стрелка в шапке и системная кнопка) — на шаг назад, а не прочь;
//           шаг запоминается в черновике.
// Запуск: STAND_DB=<база> PORT=<порт> node supabase/tests/wish_form_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8764), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 600))); };
const FORM = '#overlay.show #modal form';
const fields = page => page.evaluate(() => {
  const f = document.querySelector('#overlay.show #modal form'), v = n => f?.elements[n]?.value ?? null;
  return f && { title: v('title'), category: v('category'), budget: v('budget'), city: v('city'), condition: v('detail_condition'), deadline: v('detail_deadline'), days: v('valid_for_days'), description: v('description'), step: f.wizardV59?.step,
    chips: [...f.querySelectorAll('.phrase-v164 [data-action="phrase-edit"]')].map(b => b.textContent), id: requestEditorState?.id, photos: requestEditorState?.files.length };
});
const want = async (page, text) => {
  await page.fill('#wishInputV64', text);
  await page.evaluate(() => submitWishBarV64({ preventDefault() {} }));
  await page.waitForSelector(FORM + ' [name=title]');
};
const closeForm = page => page.evaluate(() => closeModal()).then(() => page.waitForSelector('#overlay.show', { state: 'detached', timeout: 5000 }).catch(() => {}));

(async () => {
  const server = await S.serve(PORT);
  const browser = await pw.chromium.launch();
  try {
    console.log('п. 449. Фраза из поля «Хочу»');
    const PHRASE = 'куплю б/у айфон 15 до 60 тысяч в Екатеринбурге на этой неделе';
    {
      const st = await S.openBrowser(browser, { origin: ORIGIN });
      // Полный разбор задерживаем: сначала форму открывает запасной.
      let release; const held = new Promise(r => { release = r; });
      await st.ctx.route(/\/lazy\/voice-parse-v151-[0-9a-f]+\.js/, async route => { await held; route.continue(); });
      const page = await st.open('');
      await page.evaluate(() => loadCitiesV157()); // справочник городов сайт догружает сам через несколько секунд после открытия
      await page.focus('#wishInputV64');
      await want(page, PHRASE);
      let v = await fields(page);
      check('запасной разбор: название без «яч» и без «куплю», бюджет и город поняты', v.title === 'б/у айфон 15 на этой неделе' && v.budget === '60000' && v.city === 'Екатеринбург', v);
      release();
      await page.waitForFunction(() => !!window.gimmiPhrase && document.querySelector('#modal form .phrase-v164'), null, { timeout: 20000 }).catch(() => {});
      await S.settle(page, 2000);
      v = await fields(page);
      check('полный разбор догрузился и дополнил открытую форму', v.title === 'iPhone 15' && v.category === 'Телефоны и аксессуары' && v.budget === '60000' && v.city === 'Екатеринбург' && v.condition === 'Б/у' && /^\d{4}-\d\d-\d\d$/.test(v.deadline || '') && v.days === '7', v);
      check('под названием метки «Из фразы»: состояние, цена, город, срок', v.chips.length === 4 && v.chips[0] === 'б/у' && /60\s000\s₽/.test(v.chips[1]) && v.chips[2] === 'Екатеринбург' && /^нужно до /.test(v.chips[3]), v.chips);
      await page.click(FORM + ' .phrase-v164 [data-field="detail_condition"]');
      check('метка ведёт к своему полю: шаг «Условия», курсор в «Состоянии»', await page.evaluate(() => document.querySelector('#modal form').wizardV59.step === 2 && document.activeElement?.name === 'detail_condition'));
      await page.selectOption(FORM + ' [name=detail_condition]', 'Новое');
      await page.evaluate(() => showWizardStepV59(document.querySelector('#modal form'), 1));
      check('метка показывает то, что сейчас в поле', (await fields(page)).chips[0] === 'новое', (await fields(page)).chips);
      check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
      await closeForm(page);

      // Полный разбор уже на месте: форма открывается сразу заполненной.
      await page.evaluate(() => gimmiDrafts.guest.drop());
      await page.fill('#wishInputV64', 'Диван до 40 тысяч рублей');
      await page.dispatchEvent('#wishInputV64', 'input');
      check('подсказка под полем на главной: раздел и цена', await page.evaluate(() => /Диваны и кресла/.test(document.getElementById('wishParsedV72').textContent) && /40\s000\s₽/.test(document.getElementById('wishParsedV72').textContent)), await page.evaluate(() => document.getElementById('wishParsedV72').textContent));
      await want(page, 'Диван до 40 тысяч рублей');
      await S.settle(page, 2000);
      v = await fields(page);
      check('«Диван до 40 тысяч рублей» → «Диван», 40 000, раздел стоит', v.title === 'Диван' && v.budget === '40000' && v.category === 'Диваны и кресла', v);
      await closeForm(page);
      await page.evaluate(() => gimmiDrafts.guest.drop());

      // Раздел по названию — сразу, без кнопки; свой выбор человека не трогаем.
      await page.evaluate(() => openRequest());
      await page.waitForSelector(FORM + ' [name=title]');
      await page.fill(FORM + ' [name=title]', 'Гитара акустическая');
      await page.waitForFunction(() => document.querySelector('#modal form').elements.category.value !== '', null, { timeout: 5000 }).catch(() => {});
      v = await fields(page);
      check('название набрано в форме — раздел поставлен сам, с пояснением', !!v.category && await page.evaluate(() => /подобран по названию/.test(document.querySelector('#modal form .phrase-cat-v164')?.textContent || '') && !document.querySelector('#modal form .phrase-cat-v164').hidden), v);
      const guessed = v.category;
      await page.selectOption(FORM + ' [name=categoryParent]', 'Мебель');
      await page.fill(FORM + ' [name=title]', 'Гитара акустическая с чехлом');
      await S.settle(page, 1500);
      v = await fields(page);
      check('раздел, выбранный человеком, название не меняет', v.category === 'Мебель' && guessed !== 'Мебель', v);
      // Бюджет: «15к» и «15 тыс».
      const budget = async text => { await page.evaluate(t => { const el = document.querySelector('#modal form').elements.budget; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, t); el.dispatchEvent(new Event('input', { bubbles: true })); }, text); return page.evaluate(() => { const el = document.querySelector('#modal form').elements.budget; return { value: el.value, valid: el.checkValidity(), hint: document.getElementById(el.dataset.moneyHintV121)?.textContent }; }); };
      let b = await budget('15к');
      check('бюджет «15к» → 15 000 ₽', b.value === '15000' && b.valid && /15\s000\s₽/.test(b.hint), b);
      b = await budget('15 тыс');
      check('бюджет «15 тыс» → 15 000 ₽', b.value === '15000' && b.valid, b);
      b = await budget('пятнадцать');
      check('бюджет словами по-прежнему не принимается', b.value === '' && !b.valid, b);
      check('ошибок страницы нет (форма)', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }

    console.log('п. 403. Новая фраза гостя — новое желание, прежний черновик рядом');
    {
      const st = await S.openBrowser(browser, { origin: ORIGIN });
      const page = await st.open('');
      const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
      const KEY = 'gimi_guest_wish_v121';
      const kept = () => page.evaluate(async key => {
        const read = k => JSON.parse(localStorage.getItem(k) || 'null');
        const photos = k => new Promise(done => { const r = indexedDB.open('hochu-device-drafts-v54', 1); r.onsuccess = () => { const g = r.result.transaction('media').objectStore('media').get(k); g.onsuccess = () => { r.result.close(); done(g.result?.files?.length || 0); }; g.onerror = () => done(-1); }; r.onerror = () => done(-1); });
        const f = document.querySelector('#overlay.show #modal form');
        return { now: read(key)?.fields.title || null, nowId: read(key)?.id, nowPhotos: await photos(key), prev: read(key + '_prev')?.fields.title || null, prevPhotos: await photos(key + '_prev'),
          rows: f ? [...f.querySelectorAll('.guest-bar-v121')].map(x => x.querySelector('p').textContent) : [], asks: f ? f.querySelectorAll('.guest-ask-v121').length : 0, bar: document.getElementById('guestDraftBarV121')?.querySelector('p').textContent || '' };
      }, KEY);
      const row = FORM + ' .guest-bar-v121';
      await page.focus('#wishInputV64');
      await page.waitForFunction(() => !!window.gimmiPhrase, null, { timeout: 20000 });
      await want(page, 'Диван угловой');
      await page.setInputFiles(FORM + ' input[type=file]', [{ name: 'divan.png', mimeType: 'image/png', buffer: PNG }]);
      await S.settle(page, 2000);
      let v = await fields(page), k = await kept();
      const divan = v.id;
      check('первое желание: черновик с фото сохранён', v.title === 'Диван угловой' && v.photos === 1 && k.now === 'Диван угловой' && k.nowPhotos === 1 && !k.prev && !k.rows.length, { v, k });
      await closeForm(page);

      await want(page, 'Кофемашина до 45 000 ₽');
      await S.settle(page, 2000);
      v = await fields(page); k = await kept();
      check('новая фраза: в форме она, а не прежний черновик', v.title === 'Кофемашина' && v.budget === '45000' && v.photos === 0 && v.id !== divan, v);
      check('прежний черновик предложен одной строкой и лежит отдельно вместе с фото', k.rows.length === 1 && k.rows[0] === 'Черновик «Диван угловой» с фото' && k.prev === 'Диван угловой' && k.prevPhotos === 1 && k.now === 'Кофемашина' && k.asks === 0, k);
      check('в строке два действия: «Открыть» и «×» (удалить)', await page.evaluate(sel => { const b = [...document.querySelectorAll(sel + ' button')]; return b.length === 2 && b[0].textContent === 'Открыть' && b[1].textContent === '×' && b[1].getAttribute('aria-label') === 'Удалить черновик' && b.every(x => x.getBoundingClientRect().height >= 44); }, row));
      check('строка помещается по ширине', await page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }, row));

      await page.click(row + ' [data-guest-resume-v121]');
      await page.waitForFunction(() => document.querySelector('#modal form').elements.title.value === 'Диван угловой', null, { timeout: 8000 }).catch(() => {});
      await S.settle(page, 2000);
      v = await fields(page); k = await kept();
      check('«Открыть» возвращает диван вместе с фото', v.title === 'Диван угловой' && v.photos === 1 && v.id === divan && v.budget === '', v);
      check('кофемашина не пропала: теперь строкой предложена она', k.rows.length === 1 && k.rows[0] === 'Черновик «Кофемашина»' && k.prev === 'Кофемашина' && k.now === 'Диван угловой' && k.nowPhotos === 1, k);
      await closeForm(page);

      await page.evaluate(() => openRequest());
      await page.waitForSelector(FORM + ' [name=title]');
      await S.settle(page, 2000);
      v = await fields(page);
      check('пустое поле — как раньше: черновик этой вкладки возвращается без вопросов', v.title === 'Диван угловой' && v.photos === 1 && v.id === divan && (await kept()).asks === 0, v);
      await closeForm(page);
      await want(page, 'Диван угловой');
      await S.settle(page, 2000);
      v = await fields(page); k = await kept();
      check('тот же текст — тот же черновик, второго не появилось', v.title === 'Диван угловой' && v.photos === 1 && v.id === divan && k.prev === 'Кофемашина' && k.rows.length === 1, { v, k });

      await page.click(row + ' [data-guest-discard-v121]');
      await page.waitForSelector('dialog.g-ask');
      check('«×» сначала спрашивает и называет черновик', await page.evaluate(() => /Удалить черновик\?/.test(document.querySelector('dialog.g-ask h3').textContent) && /«Кофемашина» сотрётся с этого устройства/.test(document.querySelector('dialog.g-ask p').textContent)));
      await page.click('dialog.g-ask button[value=cancel]');
      check('«Отмена» — черновик и строка на месте', (await kept()).prev === 'Кофемашина' && (await kept()).rows.length === 1);
      await page.click(row + ' [data-guest-discard-v121]');
      await page.click('dialog.g-ask button[value=ok]');
      await page.waitForSelector(row, { state: 'detached' });
      k = await kept();
      check('после подтверждения отложенный черновик удалён, текущий цел', !k.prev && k.prevPhotos === 0 && k.now === 'Диван угловой' && k.nowPhotos === 1, k);
      await closeForm(page);

      // После перезагрузки: новый текст тоже не теряется и не ждёт выбора, пустое поле — прежний вопрос.
      await S.reload(page, st);
      await page.waitForFunction(() => typeof requests !== 'undefined' && !!window.gimmiDrafts && typeof openRequest === 'function');
      await S.settle(page, 3000);
      await page.evaluate(() => openRequest());
      await page.waitForSelector(FORM + ' .guest-ask-v121');
      check('после перезагрузки пустое поле — прежний вопрос «Есть черновик…»', await page.evaluate(() => /Есть черновик желания «Диван угловой»/.test(document.querySelector('#modal form .guest-ask-v121').textContent)));
      await closeForm(page);
      await page.focus('#wishInputV64');
      await page.waitForFunction(() => !!window.gimmiPhrase, null, { timeout: 20000 });
      await want(page, 'Гитара до 20 000 ₽');
      await S.settle(page, 2000);
      v = await fields(page); k = await kept();
      check('после перезагрузки новая фраза — в форме, диван — строкой, вопроса нет', v.title === 'Гитара' && v.budget === '20000' && k.rows[0] === 'Черновик «Диван угловой» с фото' && k.asks === 0 && k.now === 'Гитара' && k.prev === 'Диван угловой' && k.prevPhotos === 1, { v, k });
      // Публикация гостем не упирается в «Сначала выбери…»: открывается вход.
      await page.selectOption(FORM + ' [name=categoryParent]', { index: 1 }).catch(() => {});
      await page.evaluate(() => { const f = document.querySelector('#modal form'), put = (n, v) => { f.elements[n].value = v; f.elements[n].dispatchEvent(new Event('input', { bubbles: true })); }; put('title', 'Гитара акустическая'); showWizardStepV59(f, 2); put('city', 'Екатеринбург'); });
      await page.evaluate(() => document.querySelector('#modal form').requestSubmit());
      await S.settle(page, 2000);
      check('гость с новым текстом идёт дальше: открыт вход с названием нового желания, а не «Сначала выбери…»', await page.evaluate(() => /опубликовать желание «Гитара акустическая»/.test(document.querySelector('#modal .auth-lead-v65')?.textContent || '') && !/Сначала выбери/.test(document.getElementById('toast')?.textContent || '')), await page.evaluate(() => [document.getElementById('toast')?.textContent, document.querySelector('#modal')?.innerText.slice(0, 200)]));
      // «Назад» с экрана входа открывает ту же форму заново — это не новый текст: возвращается то, что человек уже ввёл.
      await page.click('#overlay.show .back-arrow-v50');
      await page.waitForSelector(FORM + ' [name=title]', { state: 'attached' });
      await S.settle(page, 2000);
      v = await fields(page); k = await kept();
      check('«Назад» с экрана входа: в форме введённое («Гитара акустическая», город), а не исходная фраза', v.title === 'Гитара акустическая' && v.city === 'Екатеринбург' && v.budget === '20000', v);
      check('и форма на том шаге, с которого ушли на вход (п. 466)', v.step === 2, v.step);
      check('при этом ничего не отложено заново: строкой по-прежнему предложен диван с фото', k.now === 'Гитара акустическая' && k.prev === 'Диван угловой' && k.prevPhotos === 1 && k.rows.length === 1 && k.rows[0] === 'Черновик «Диван угловой» с фото' && k.asks === 0, k);
      await page.evaluate(() => closeModal());
      await S.settle(page, 1500);
      // Текущий черновик удалён — отложенный занимает его место, о нём напоминает главная.
      await page.evaluate(() => gimmiDrafts.guest.drop());
      await page.waitForFunction(() => /Диван угловой/.test(document.getElementById('guestDraftBarV121')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
      await S.settle(page, 1500);
      k = await kept();
      check('текущий черновик удалён — отложенный с фото занял его место и виден на главной', k.now === 'Диван угловой' && k.nowPhotos === 1 && !k.prev && k.prevPhotos === 0 && /«Диван угловой» с фото/.test(k.bar), k);
      check('ошибок страницы нет (черновики)', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }

    console.log('п. 465. Выбрал шесть фото — добавлено пять');
    {
      const st = await S.openBrowser(browser, { origin: ORIGIN });
      const page = await st.open('');
      const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
      const pic = name => ({ name, mimeType: 'image/png', buffer: PNG });
      const INPUT = FORM + ' input[data-request-photos]';
      const box = () => page.evaluate(() => {
        const s = document.querySelector('#modal form .photo-ask-v81'), note = s.querySelector('#requestPhotoNote'), label = s.querySelector('label.request-photo-add'), shown = el => !!el && el.getClientRects().length > 0;
        return { photos: requestEditorState.files.map(x => x.file.name), title: s.firstChild.textContent, note: note.hidden ? '' : note.textContent, hints: [...s.querySelectorAll(':scope > p')].filter(shown).length, add: shown(label), inLabel: label.contains(note) || /Не добавлен|не больше/i.test(label.textContent),
          cover: [...s.querySelectorAll('.ordered-photo-v54')].map(x => x.querySelector('.photo-order-v54 span')?.textContent || ''), cross: [...s.querySelectorAll('.request-photo-remove')].map(x => Math.round(x.getBoundingClientRect().width)), toast: document.getElementById('toast')?.textContent || '' };
      });
      const add = async files => { await page.setInputFiles(INPUT, files); await S.settle(page, 1500); return box(); };
      await page.evaluate(() => openRequest({ title: 'Диван угловой' }));
      await page.waitForSelector(INPUT, { state: 'attached' });
      await S.settle(page, 1500);
      let b = await box();
      check('до первого снимка: подсказки на месте, счётчика нет', b.hints === 2 && b.title === 'Фото-пример желания' && b.add && !b.note, b);

      b = await add([1, 2, 3, 4, 5, 6].map(i => pic(`фото-${i}.png`)));
      check('шесть фото: добавлены первые пять', b.photos.length === 5 && b.photos.join() === [1, 2, 3, 4, 5].map(i => `фото-${i}.png`).join(), b.photos);
      check('шестое названо с причиной — под снимками, а не внутри кнопки', b.note === 'Добавили 5. Не добавлены: «фото-6.png» — не вошло: больше 5 фото нельзя' && !b.inLabel && /Добавили 5 из 6/.test(b.toast), b);
      check('счётчик «5 из 5», кнопки «Добавить» больше нет, длинные подсказки убраны', b.title === 'Фото-пример желания · 5 из 5' && !b.add && b.hints === 0, b);
      check('у первого снимка подпись «Обложка», у остальных её нет', b.cover.length === 5 && b.cover[0] === 'Обложка' && b.cover.slice(1).every(x => !x), b.cover);
      check('крестик крупный — 40 пикселей', b.cross.length === 5 && b.cross.every(w => w >= 40), b.cross);
      check('полоса снимков помещается по ширине', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#modal form .photo-ask-v81 *')].every(e => e.getBoundingClientRect().right <= innerWidth + 1)));

      for (let i = 0; i < 5; i++) await page.click(FORM + ' .request-photo-remove >> nth=0');
      await S.settle(page, 1000);
      b = await box();
      check('все снимки убраны: подсказки и кнопка вернулись, счётчика нет', b.photos.length === 0 && b.hints === 2 && b.add && b.title === 'Фото-пример желания', b);

      b = await add([pic('а.png'), { name: 'договор.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') }, pic('б.png'), pic('в.png')]);
      check('три фото и PDF: три добавлены, PDF назван с причиной', b.photos.join() === 'а.png,б.png,в.png' && b.note === 'Добавили 3. Не добавлены: «договор.pdf» — Поддерживаются JPEG, PNG и WebP' && b.title.endsWith('· 3 из 5') && b.add, b);
      b = await add([pic('г.png'), pic('д.png'), pic('е.png'), pic('ж.png')]);
      check('ещё четыре к трём: вошли два, два названы', b.photos.join() === 'а.png,б.png,в.png,г.png,д.png' && b.note === 'Добавили 2. Не добавлены: «е.png» — не вошло: больше 5 фото нельзя; «ж.png» — не вошло: больше 5 фото нельзя' && b.title.endsWith('· 5 из 5') && !b.add, b);
      await page.click(FORM + ' .request-photo-remove >> nth=4');
      b = await add([{ name: 'пустой.png', mimeType: 'image/png', buffer: Buffer.alloc(0) }, pic('з.png')]);
      check('пустой файл пропущен с названием, хороший рядом с ним добавлен', b.photos.join() === 'а.png,б.png,в.png,г.png,з.png' && b.note === 'Добавили 1. Не добавлены: «пустой.png» — пустой файл', b);
      await page.click(FORM + ' .request-photo-remove >> nth=4');
      b = await add([pic('и.png')]);
      check('всё добавлено — замечание убрано', b.photos.length === 5 && !b.note, b);
      await page.click(FORM + ' .ordered-photo-v54 >> nth=2 >> text=На обложку');
      await S.settle(page, 800);
      b = await box();
      check('обложкой можно сделать другой снимок', b.photos[0] === 'в.png' && b.cover[0] === 'Обложка', b.photos);
      check('ошибок страницы нет (фото)', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }

    console.log('п. 466. «Назад» на втором и третьем шаге — на шаг назад');
    {
      const who = S.addUser('g14step');
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who });
      const page = await st.open('');
      const at = () => page.evaluate(() => { const f = document.querySelector('#overlay.show #modal form'); return f ? (document.getElementById('wishPreviewV42') ? 3 : f.wizardV59?.step) + ':' + f.elements.title.value + ':' + f.elements.city.value : 'закрыто'; });
      const arrow = async () => { await page.click('#overlay.show .back-arrow-v50'); await S.settle(page, 1000); return at(); };
      const system = async () => { await page.waitForFunction(() => !!history.state?.gimiBackV63); await page.evaluate(() => history.back()); await S.settle(page, 1200); return at(); };
      const next = async () => { await page.click(FORM + ' [data-wizard-step-v59="1"] .wizard-actions-v59 button'); await S.settle(page, 800); };
      const review = async () => { await page.evaluate(() => document.querySelector('#modal form').requestSubmit()); await page.waitForSelector('#wishPreviewV42'); await S.settle(page, 800); };
      const open = async (prefill = { title: 'Диван угловой', category: 'Диваны и кресла', city: 'Екатеринбург', budget: 40000 }) => { await page.evaluate(p => openRequest(p), prefill); await page.waitForSelector(FORM + ' [name=title]'); await S.settle(page, 1500); };
      await open();
      await next();
      check('форма на шаге «Условия»', await at() === '2:Диван угловой:Екатеринбург', await at());
      check('стрелка в шапке на шаге 2 — шаг 1, форма не закрыта', await arrow() === '1:Диван угловой:Екатеринбург', await at());
      await next();
      check('системный «Назад» на шаге 2 — шаг 1, форма не закрыта', await system() === '1:Диван угловой:Екатеринбург', await at());
      await next();
      await page.click(FORM + ' [data-wizard-step-v59="2"] .wizard-actions-v59 button:has-text("Назад")');
      check('кнопка «Назад» внизу ведёт туда же — на шаг 1', await at() === '1:Диван угловой:Екатеринбург', await at());
      await next(); await review();
      check('шаг 3 — проверка желания', await at() === '3:Диван угловой:Екатеринбург', await at());
      check('с шага 3: стрелка — шаг 2', await arrow() === '2:Диван угловой:Екатеринбург', await at());
      check('с шага 2: стрелка — шаг 1', await arrow() === '1:Диван угловой:Екатеринбург', await at());
      check('с шага 1: стрелка закрывает форму', await arrow() === 'закрыто', await at());
      await open();
      await next(); await review();
      const steps = [await system(), await system(), await system()];
      check('то же системной кнопкой: шаг 2, шаг 1, закрытие', steps.join(' | ') === '2:Диван угловой:Екатеринбург | 1:Диван угловой:Екатеринбург | закрыто', steps);
      check('ничего не опубликовано само', Number(S.admin(`select count(*) from public.requests where buyer_id = ${S.q(who.id)}`)) === 0);

      // Шаг запоминается в черновике: «Продолжить» возвращает на шаг, где человек остановился.
      await open();
      await next();
      await page.fill(FORM + ' [name=city]', 'Пермь');
      await S.settle(page, 800);
      await page.click('#overlay.show #modal button.close');
      await S.settle(page, 1200);
      check('крестик закрывает форму с любого шага', await at() === 'закрыто', await at());
      await open({});
      await page.waitForSelector(FORM + ' [data-guest-resume-v121]');
      check('новая форма открыта на шаге 1 и предлагает черновик', (await at()).startsWith('1:') && await page.evaluate(() => /Есть черновик «Диван угловой»/.test(document.querySelector('#modal form .guest-ask-v121').textContent)), await at());
      await page.click(FORM + ' [data-guest-resume-v121]');
      await page.waitForFunction(() => document.querySelector('#modal form').elements.city.value === 'Пермь', null, { timeout: 8000 }).catch(() => {});
      check('«Продолжить» открывает шаг, на котором остановился', await at() === '2:Диван угловой:Пермь', await at());
      check('ошибок страницы нет (шаги)', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();

      // Гость: форма, открытая повторно в той же вкладке, — на том же шаге.
      const guest = await S.openBrowser(browser, { origin: ORIGIN });
      const g = await guest.open('');
      const gat = () => g.evaluate(() => { const f = document.querySelector('#overlay.show #modal form'); return f ? f.wizardV59?.step + ':' + f.elements.title.value + ':' + f.elements.city.value : 'закрыто'; });
      await g.evaluate(() => openRequest({ title: 'Кресло офисное', category: 'Диваны и кресла' }));
      await g.waitForSelector(FORM + ' [name=title]'); await S.settle(g, 1500);
      await g.click(FORM + ' [data-wizard-step-v59="1"] .wizard-actions-v59 button');
      await g.fill(FORM + ' [name=city]', 'Казань'); await S.settle(g, 800);
      await g.click('#overlay.show .back-arrow-v50'); await S.settle(g, 800);
      check('гость: стрелка на шаге 2 — шаг 1', await gat() === '1:Кресло офисное:Казань', await gat());
      await g.click(FORM + ' [data-wizard-step-v59="1"] .wizard-actions-v59 button'); await S.settle(g, 500);
      await g.evaluate(() => closeModal()); await S.settle(g, 1000);
      /* форма сразу открывается на шаге 2 — поле названия (шаг 1) в ней есть, но скрыто: ждём саму форму, а не видимость поля */
      await g.evaluate(() => openRequest()); await g.waitForSelector(FORM + ' [name=title]', { state: 'attached' });
      await g.waitForFunction(() => document.querySelector('#modal form').elements.city.value === 'Казань', null, { timeout: 8000 }).catch(() => {});
      check('гость: черновик этой вкладки возвращается на шаг 2', await gat() === '2:Кресло офисное:Казань', await gat());
      check('ошибок страницы нет (шаги, гость)', !guest.pageErrors.length, guest.pageErrors);
      await guest.ctx.close();
    }
  } catch (error) {
    failed++; console.log('FAIL  сценарий прерван — ' + (error.stack || error).toString().slice(0, 900));
  } finally {
    await browser.close(); server.close();
  }
  console.log(`\nформа желания: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
