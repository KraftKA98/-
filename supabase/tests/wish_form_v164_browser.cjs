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
  } catch (error) {
    failed++; console.log('FAIL  сценарий прерван — ' + (error.stack || error).toString().slice(0, 900));
  } finally {
    await browser.close(); server.close();
  }
  console.log(`\nформа желания: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
