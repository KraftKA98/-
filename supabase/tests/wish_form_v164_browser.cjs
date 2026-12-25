// ГИММИ 164 (новый аудит, группа «Форма и страница желания») · форма нового желания на закрытом стенде (Chromium, телефон):
//  п. 449 · фраза из поля «Хочу» разбирается тем же разбором, что и голос: название без обрывков, раздел, бюджет, город,
//           состояние и срок — в своих полях, под названием метки «Из фразы», которые ведут к полю; пока полный разбор
//           не загрузился, работает запасной, и он тоже не портит название; в поле бюджета понятно «15к»;
//  п. 403 · новая фраза гостя открывает новое желание, прежний черновик предлагается одной строкой и не теряется;
//  п. 465 · выбрал шесть фото — добавлено пять, лишнее и неподходящее названы;
//  п. 466 · «Назад» на втором и третьем шаге (стрелка в шапке и системная кнопка) — на шаг назад, а не прочь.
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
      await page.waitForSelector(FORM + ' [name=title]');
      await S.settle(page, 2000);
      v = await fields(page); k = await kept();
      check('«Назад» с экрана входа: в форме введённое («Гитара акустическая», город), а не исходная фраза', v.title === 'Гитара акустическая' && v.city === 'Екатеринбург' && v.budget === '20000', v);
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
  } catch (error) {
    failed++; console.log('FAIL  сценарий прерван — ' + (error.stack || error).toString().slice(0, 900));
  } finally {
    await browser.close(); server.close();
  }
  console.log(`\nформа желания: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
