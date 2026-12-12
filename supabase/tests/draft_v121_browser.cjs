// Гимми v121 в браузере: желание можно начать до входа.
// Кнопками, на изолированном стенде (stand.cjs): телефон 390 и 320 пикселей, компьютер.
// Гость → вход → восстановление → публикация; регистрация с подтверждением почты и возврат по ссылке; другое устройство;
// недоступное хранилище; фото; перезагрузка; конфликт черновиков; смена аккаунта на одном устройстве; повтор после потери ответа.
// Запуск: STAND_DB=gimi_v121 node supabase/tests/draft_v121_browser.cjs [папка для скриншотов]   (MODE=m|s|d, ONLY=1,2,…)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = 8210, BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
const ONLY = (process.env.ONLY || '1,2,3,4,5,6,7').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900))); };
const KEY = 'gimi_guest_wish_v121', form = '.overlay.show .modal form';
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.replace(/ /g, ' ').replace(/\s*\n+\s*/g, ' / ') || '');
const toastText = page => page.evaluate(() => document.getElementById('toast')?.innerText || '');
const shot = async (page, name) => { if (!SHOTS) return; await page.waitForTimeout(250); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const stored = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), KEY);
const ownDraft = (page, id) => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), `hochu_draft_v52_${id}_wish`);
const values = page => page.evaluate(() => { const f = document.querySelector('.overlay.show .modal form'); return f && f.elements.title ? { title: f.elements.title.value, category: f.elements.category?.value || '', city: f.elements.city?.value || '', budget: f.elements.budget?.value || '', description: f.elements.description?.value || '', photos: requestEditorState?.files?.length ?? -1, id: requestEditorState?.id || '' } : null; });
const fits = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return document.documentElement.scrollWidth <= window.innerWidth + 1 && (!m || m.scrollWidth <= m.clientWidth + 1); });
const wide = page => page.evaluate(() => [...document.querySelectorAll('.overlay.show .modal *, #guestDraftBarV121, #guestDraftBarV121 *')].filter(e => e.offsetParent && e.getBoundingClientRect().right > window.innerWidth + 1).map(e => e.tagName + '.' + e.className).slice(0, 5));
const total = who => Number(admin(`select count(*) from public.requests where buyer_id = ${q(who.id)}`));
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд */
const ready = page => page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db && !!window.gimiGuestWishV121, null, { timeout: 30000 }).then(() => page.waitForTimeout(1500));
const reload = async page => { await page.reload({ waitUntil: 'load' }); await ready(page); };
const want = async (page, title) => { await page.fill('#wishInputV64', title); await page.click('#wishBarV64 button[type=submit]'); await page.waitForTimeout(1000); };
const waitForm = page => page.waitForSelector(form + ' [name=title]', { timeout: 15000 }).then(() => page.waitForTimeout(900)).catch(() => {});
const pickCategory = page => page.evaluate(() => { const f = document.querySelector('.overlay.show form'); for (const name of ['categoryParent', 'categoryChild']) { const s = f.elements[name]; if (s && !s.value) { const o = [...s.options].find(o => o.value); if (o) { s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); } } } });
const addPhoto = async page => { await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const x = c.getContext('2d'); x.fillStyle = '#2f6b4f'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#fff'; x.font = '48px sans-serif'; x.fillText('Фото', 60, 240); const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)); const dt = new DataTransfer(); dt.items.add(new File([blob], 'photo.jpg', { type: 'image/jpeg', lastModified: 1700000000000 })); const i = document.querySelector('.overlay.show form input[data-request-photos]'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(2600); };
const next = async page => { const b = page.locator(form + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (await b.count()) { await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(500); return true; } return false; };
const toStep2 = async page => { if (!await page.locator(form + ' [name=budget]').isVisible()) await next(page); };
const submit = async page => { await toStep2(page); const b = page.locator(form + ' [type=submit]'); await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(900); };
/* Гость заполняет форму: название уже подставлено с главной. */
const fillWish = async (page, { budget = '40 000 ₽', city = 'Екатеринбург', photo = false, description = '' } = {}) => {
  await pickCategory(page); await page.waitForTimeout(200);
  if (description) await page.fill(form + ' [name=description]', description);
  if (photo) await addPhoto(page);
  await toStep2(page);
  await page.fill(form + ' [name=city]', city);
  if (budget !== null) await page.fill(form + ' [name=budget]', budget);
  await page.waitForTimeout(1400);
};
const login = async (page, who) => { await page.fill('.overlay.show input[name=email]', who.email); await page.fill('.overlay.show input[name=password]', 'secret-password'); await page.click('.overlay.show button[type=submit][value=login]'); };
const signup = async (page, email) => { await page.click('.overlay.show [data-auth-tab-v77="signup"]'); await page.fill('.overlay.show input[name=email]', email); await page.fill('.overlay.show input[name=password]', 'secret-password'); for (const n of ['consent_terms', 'consent']) await page.check(`.overlay.show input[name=${n}]`); await page.click('.overlay.show button[type=submit][value=signup]'); await page.waitForTimeout(1500); };
const logout = async page => { await page.evaluate(() => signOut()); await page.waitForTimeout(2500); };
const bar = page => page.evaluate(() => { const b = document.getElementById('guestDraftBarV121'); return b && b.offsetParent ? b.innerText.replace(/ /g, ' ').replace(/\s*\n+\s*/g, ' / ') : ''; });
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const linkFor = who => { const s = S.session(who); return `#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=86400&expires_at=${s.expires_at}&token_type=bearer&type=signup`; };
/* Потеря ответа: запрос дошёл до сервера и выполнен, а ответ не вернулся. */
const loseInsertOnce = async (page, st) => {
  let used = false;
  const handler = async route => {
    const request = route.request();
    if (used || request.method() !== 'POST') return route.fallback();
    used = true;
    try { S.rest(st.who, 'POST', 'requests', new URL(request.url()).searchParams, JSON.parse(request.postData() || 'null'), request.headers().prefer || ''); } catch (e) { console.log('    (стенд) вставка не выполнена: ' + e.message); }
    await route.abort('internetdisconnected');
  };
  await page.route('**/rest/v1/requests*', handler);
  return () => used;
};

async function flow(browser, mode) {
  const { tag, pre, desktop = false, context = {} } = mode;
  const n = Date.now() % 1000000;
  const open = (extra = {}) => S.openBrowser(browser, { desktop, origin: ORIGIN, context, ...extra });
  const has = id => ONLY.includes(String(id));

  // ───────────────────────── 1. Гость → вход → восстановление → публикация ─────────────────────────
  if (has(1)) {
    console.log(`\n— ${tag}: 1. Гость заполняет желание, входит и публикует`);
    calm();
    const a = S.addUser('da' + n + pre), st = await open(), page = await st.open(''); await ready(page);
    const title = 'Ноутбук для учёбы и работы';
    await want(page, title); await waitForm(page);
    let text = await modalText(page);
    check(`${tag}: гостю открывается форма желания, а не экран входа`, /Новое желание/.test(text) && !/Вход в Гимми/.test(text) && (await values(page))?.title === title, text.slice(0, 200));
    check(`${tag}: в форме сказано, что вход понадобится только перед публикацией`, /Войти или зарегистрироваться понадобится только перед публикацией/.test(text), text.slice(-400));
    check(`${tag}: форма гостя помещается по ширине`, await fits(page), await wide(page));
    await fillWish(page, { photo: true, description: 'Нужен лёгкий, с хорошей батареей' });
    let draft = await stored(page);
    check(`${tag}: поля сохранены на устройстве: название, описание, категория, город, бюджет`, draft?.fields?.title === title && draft.fields.description === 'Нужен лёгкий, с хорошей батареей' && !!draft.fields.category && draft.fields.city === 'Екатеринбург' && draft.fields.budget === '40000', draft);
    check(`${tag}: фото сохранено на устройстве отдельно от текста`, draft?.photos === 1 && await page.evaluate(async k => { const r = await draftMediaTransactionV54('readonly', s => s.get(k)); return r?.files?.length === 1 && r.files[0] instanceof Blob && r.files[0].size > 500; }, KEY));
    check(`${tag}: до входа на сервер ничего не отправлено`, st.writes.length === 0 && total(a) === 0, st.writes);
    await shot(page, `${pre}-01-guest-form`);
    const draftId = draft?.id;

    // Перезагрузка страницы гостем: напоминание на главной и действия.
    await reload(page);
    let note = await bar(page);
    check(`${tag}: после перезагрузки на главной есть напоминание с действиями «Продолжить» и «Удалить черновик»`, note.includes(title) && /с фото/.test(note) && /Продолжить/.test(note) && /Удалить черновик/.test(note), note);
    check(`${tag}: напоминание помещается по ширине`, await fits(page), await wide(page));
    await shot(page, `${pre}-02-home-bar`);
    // Открыли форму обычным путём — черновик не подставляется молча, а предлагается.
    await want(page, 'Велосипед для города'); await waitForm(page);
    text = await modalText(page);
    check(`${tag}: при новом тексте прежний черновик не заменяется молча: есть выбор «Продолжить черновик» / «Удалить черновик»`, text.includes(title) && /Продолжить черновик/.test(text) && /Удалить черновик/.test(text) && /Новый текст пока не сохраняется/.test(text) && (await values(page))?.title === 'Велосипед для города' && (await stored(page))?.id === draftId, text.slice(0, 500));
    check(`${tag}: вопрос о черновике помещается по ширине`, await fits(page), await wide(page));
    await shot(page, `${pre}-03-ask`);
    await pickCategory(page); await toStep2(page); await page.fill(form + ' [name=city]', 'Пермь'); await page.fill(form + ' [name=budget]', '15000'); await page.waitForTimeout(700);
    check(`${tag}: пока выбор не сделан, новый текст прежний черновик не перезаписывает`, (await stored(page))?.fields?.title === title);
    await submit(page);
    check(`${tag}: публикация не начинается, пока не решено, что делать с прежним черновиком`, /Сначала выбери/.test(await toastText(page)) && /Новое желание/.test(await modalText(page)), await toastText(page));
    await page.click(form + ' [data-guest-resume-v121]'); await page.waitForTimeout(1500);
    let v = await values(page);
    check(`${tag}: «Продолжить черновик» возвращает поля и фото`, v?.title === title && v.city === 'Екатеринбург' && v.budget === '40000' && v.description === 'Нужен лёгкий, с хорошей батареей' && v.photos === 1 && v.id === draftId, v);

    // Публикация гостем → вход.
    await submit(page);
    text = await modalText(page);
    check(`${tag}: при публикации гостю предлагают войти или зарегистрироваться и объясняют, что форма сохранена`, /Вход в Гимми/.test(text) && text.includes('опубликовать желание «' + title + '»') && /форма и фото сохранены на этом устройстве/.test(text) && /проверишь и опубликуешь сам/.test(text), text.slice(0, 400));
    check(`${tag}: экран входа помещается по ширине`, await fits(page), await wide(page));
    await shot(page, `${pre}-04-auth`);
    // Назад с экрана входа — форма с теми же данными.
    await page.click('.overlay.show .back-arrow-v50'); await page.waitForTimeout(1600);
    v = await values(page);
    check(`${tag}: «Назад» с экрана входа возвращает в заполненную форму`, v?.title === title && v.budget === '40000' && v.photos === 1, v || await modalText(page));
    await submit(page);
    await login(page, a);
    await page.waitForFunction(() => !!document.querySelector('.overlay.show .modal form [name=title]') && typeof user !== 'undefined' && !!user, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1800);
    v = await values(page);
    check(`${tag}: после входа открыта та же форма: название, описание, категория, город, бюджет, фото`, v?.title === title && v.description === 'Нужен лёгкий, с хорошей батареей' && !!v.category && v.city === 'Екатеринбург' && v.budget === '40000' && v.photos === 1 && v.id === draftId, v || await modalText(page));
    check(`${tag}: после входа желание не опубликовано само`, total(a) === 0 && !st.writes.some(w => /POST requests/.test(w)), st.writes);
    check(`${tag}: черновик перешёл в аккаунт: гостевой копии на устройстве больше нет`, (await stored(page)) === null && (await ownDraft(page, a.id))?.id === draftId && (await bar(page)) === '');
    check(`${tag}: человеку сказано проверить черновик`, /Черновик восстановлен/.test(await toastText(page)), await toastText(page));
    await shot(page, `${pre}-05-restored`);

    // Публикация отдельным нажатием; ответ на первую отправку потерян.
    const lost = await loseInsertOnce(page, st);
    await submit(page);
    const confirm = page.locator('#wishPublishConfirmV42');
    check(`${tag}: перед публикацией показана проверка — публикует человек отдельной кнопкой`, await confirm.count() === 1 && total(a) === 0, await modalText(page));
    await shot(page, `${pre}-06-preview`);
    await confirm.scrollIntoViewIfNeeded(); await confirm.click(); await page.waitForTimeout(3500);
    text = await modalText(page);
    check(`${tag}: ответ потерян: желание на сервере создано, человеку показана ошибка и предложен повтор`, lost() && total(a) === 1 && /Повтори|повтор/i.test(text + await toastText(page)), (text + ' | ' + await toastText(page)).slice(0, 400));
    /* Повторяем отправку той же формой. */
    for (let i = 0; i < 2 && total(a) === 1 && await page.locator('.overlay.show .modal form [name=title]').count(); i += 1) {
      const again = page.locator('#wishPublishConfirmV42');
      if (await again.count()) { await again.scrollIntoViewIfNeeded(); await again.click(); } else await submit(page);
      await page.waitForTimeout(3500);
      if (!await page.locator(form + ' [name=title]').count()) break;
    }
    await page.waitForTimeout(1500);
    const row = JSON.parse(admin(`select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.requests r where buyer_id = ${q(a.id)}`));
    check(`${tag}: повтор не создал второе желание: оно одно, с номером черновика, бюджетом 40 000 и фото`, row.length === 1 && row[0].id === draftId && Number(row[0].budget) === 40000 && row[0].title === title && (row[0].image_paths || []).length === 1, row.map(r => ({ id: r.id, budget: r.budget, photos: (r.image_paths || []).length })));
    check(`${tag}: после подтверждённой публикации черновик очищен`, (await ownDraft(page, a.id)) === null && (await stored(page)) === null && (await bar(page)) === '');
    check(`${tag}: ошибок страницы нет`, pageErrs(st).length === 0, pageErrs(st));
    await st.ctx.close();
  }

  // ───────────────────────── 2. Регистрация с подтверждением почты ─────────────────────────
  if (has(2)) {
    console.log(`\n— ${tag}: 2. Регистрация с подтверждением почты и возврат по ссылке на исходном устройстве`);
    calm();
    const name = 'dn' + n + pre, b = S.addUser('db' + n + pre), st = await open({ confirmEmail: true }), page = await st.open(''); await ready(page);
    const title = 'Диван угловой в гостиную';
    await want(page, title); await waitForm(page); await fillWish(page, { budget: '55 000', photo: true });
    await submit(page); await signup(page, name + '@test.local');
    let text = await modalText(page), draft = await stored(page);
    check(`${tag}: после регистрации объяснено: открой письмо на этом же устройстве, на другом черновика не будет`, /Подтверди почту/.test(text) && /на этом же устройстве и в этом же браузере/.test(text) && /на другом устройстве или в другом браузере, черновика там не будет/.test(text) && text.includes(title), text.slice(0, 600));
    check(`${tag}: пояснение о подтверждении помещается по ширине`, await fits(page), await wide(page));
    check(`${tag}: черновик привязан к адресу (без самого адреса) и ждёт`, /^[0-9a-f]{64}$/.test(draft?.wait || '') && !JSON.stringify(draft).includes(name) && draft.fields.title === title && draft.photos === 1, draft);
    const who = S.people[name];
    check(`${tag}: в регистрацию ушла только отметка времени о черновике — без текста желания`, !!who?.meta?.wish_draft_v121 && !JSON.stringify(who.meta).includes('Диван') && Object.keys(who.meta).length === 1, who?.meta);
    check(`${tag}: до подтверждения почты ничего не опубликовано`, total(who) === 0);
    await shot(page, `${pre}-07-confirm`);
    await page.click('.overlay.show .modal button:has-text("Понятно")'); await page.waitForTimeout(600);
    // На этом же устройстве входит другой аккаунт: чужой черновик ему не показывается и не теряется.
    await page.evaluate(() => openAuth()); await page.waitForTimeout(500);
    st.confirmEmail = false; await login(page, b); await page.waitForTimeout(6500);
    check(`${tag}: другому аккаунту на этом устройстве ждущий черновик не открывается и не предлагается`, !(await values(page)) && (await bar(page)) === '' && (await stored(page))?.fields?.title === title, [await modalText(page), await bar(page)]);
    await want(page, 'Стол письменный'); await waitForm(page);
    text = await modalText(page);
    check(`${tag}: в форме другого аккаунта чужого текста нет`, !text.includes('Диван угловой') && (await values(page))?.title === 'Стол письменный' && !/Продолжить черновик/.test(text), text.slice(0, 300));
    await page.evaluate(() => closeModal()); await logout(page);
    // Ссылка из письма открыта в новой вкладке этого же браузера.
    const tab = await st.ctx.newPage(); tab.on('pageerror', e => st.pageErrors.push(String(e.message)));
    await tab.goto(ORIGIN + linkFor(who), { waitUntil: 'load' }); await ready(tab);
    await tab.waitForFunction(() => !!document.querySelector('.overlay.show .modal form [name=title]'), null, { timeout: 15000 }).catch(() => {});
    await tab.waitForTimeout(1800);
    const v = await values(tab);
    check(`${tag}: по ссылке из письма на исходном устройстве форма открыта заполненной, с фото`, v?.title === title && v.budget === '55000' && v.city === 'Екатеринбург' && v.photos === 1 && v.id === draft.id, v || await modalText(tab));
    check(`${tag}: по ссылке из письма желание не опубликовано само`, total(who) === 0);
    check(`${tag}: пояснение про другое устройство здесь не показано`, !/остался на другом устройстве/.test(await modalText(tab)));
    await shot(tab, `${pre}-08-from-email`);
    check(`${tag}: ошибок страницы нет`, pageErrs(st).length === 0, pageErrs(st));
    await st.ctx.close();

    // Письмо открыто на другом устройстве: черновика там нет — объясняем, где он остался.
    const other = await open(), far = await other.ctx.newPage(); far.on('dialog', d => d.accept());
    await far.goto(ORIGIN + linkFor(who), { waitUntil: 'load' }); await ready(far);
    await far.waitForFunction(() => /другом устройстве/.test(document.querySelector('.overlay.show .modal')?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
    text = await modalText(far);
    check(`${tag}: на другом устройстве объяснено, что черновик остался на исходном, и предложено создать желание заново`, /Черновик остался на другом устройстве/.test(text) && /сохранён только на том устройстве и в том браузере/.test(text) && /Создать желание здесь/.test(text) && !text.includes('Диван угловой'), text.slice(0, 500));
    check(`${tag}: пояснение помещается по ширине`, await fits(far), await wide(far));
    await shot(far, `${pre}-09-other-device`);
    await far.click('.overlay.show .modal button:has-text("Понятно")'); await far.waitForTimeout(400);
    await reload(far); await far.waitForTimeout(3500);
    check(`${tag}: пояснение показано один раз`, !/другом устройстве/.test(await modalText(far)), await modalText(far));
    await other.ctx.close();
  }

  // ───────────────────────── 3. Хранилище недоступно ─────────────────────────
  if (has(3)) {
    console.log(`\n— ${tag}: 3. Хранилище устройства недоступно`);
    calm();
    const c = S.addUser('dc' + n + pre), st = await open();
    await st.ctx.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) { if (/gimi_guest_wish_v121|hochu_draft_v52/.test(String(key))) throw new DOMException('quota', 'QuotaExceededError'); return set.call(this, key, value); };
      const idb = indexedDB.open.bind(indexedDB);
      indexedDB.open = function (name, ...rest) { if (/hochu-device-drafts/.test(String(name))) throw new DOMException('blocked', 'SecurityError'); return idb(name, ...rest); };
    });
    const page = await st.open(''); await ready(page);
    const title = 'Коляска детская прогулочная';
    await want(page, title); await waitForm(page); await fillWish(page, { budget: '12000', photo: true });
    let text = await modalText(page);
    check(`${tag}: человек предупреждён, что сохранить на устройстве не получилось и вкладку закрывать нельзя`, /Сохранить черновик на устройстве не получилось/.test(text) && /Не закрывай и не обновляй эту вкладку/.test(text) && (await stored(page)) === null, text.slice(-500));
    await submit(page);
    text = await modalText(page);
    check(`${tag}: экран входа повторяет предупреждение`, /Вход в Гимми/.test(text) && /Сохранить черновик на устройстве не получилось/.test(text) && /в этой же вкладке/.test(text), text.slice(0, 500));
    await shot(page, `${pre}-10-storage-auth`);
    await login(page, c);
    await page.waitForFunction(() => !!document.querySelector('.overlay.show .modal form [name=title]') && typeof user !== 'undefined' && !!user, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1800);
    const v = await values(page);
    check(`${tag}: вход в этой же вкладке: форма и фото восстановлены из памяти вкладки`, v?.title === title && v.budget === '12000' && v.city === 'Екатеринбург' && v.photos === 1, v || await modalText(page));
    check(`${tag}: желание не опубликовано само, ошибок страницы нет`, total(c) === 0 && pageErrs(st).length === 0, pageErrs(st));
    await st.ctx.close();
  }

  // ───────────────────────── 4. Конфликт с черновиком аккаунта ─────────────────────────
  if (has(4)) {
    console.log(`\n— ${tag}: 4. У аккаунта уже есть черновик на этом устройстве`);
    calm();
    const d = S.addUser('dd' + n + pre), st = await open(), oldId = '11111111-2222-4333-8444-' + String(n).padStart(12, '0');
    await st.ctx.addInitScript(([id, old]) => { try { if (!sessionStorage.getItem('seed-v121')) { sessionStorage.setItem('seed-v121', '1'); localStorage.setItem('hochu_draft_v52_' + id + '_wish', JSON.stringify({ kind: 'wish', actor: id, id: old, fields: { title: 'Старый черновик: холодильник', city: 'Екатеринбург', budget: '30000', category: '', categoryParent: '', description: 'Двухкамерный' }, updated: Date.now() - 3600000 })); } } catch {} }, [d.id, oldId]);
    const page = await st.open(''); await ready(page);
    const title = 'Новое желание: пылесос';
    await want(page, title); await waitForm(page); await fillWish(page, { budget: '9000' });
    const newId = (await stored(page))?.id;
    await submit(page); await login(page, d);
    await page.waitForFunction(() => /Два черновика желания/.test(document.querySelector('.overlay.show .modal')?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
    let text = await modalText(page);
    check(`${tag}: при двух черновиках показан выбор, оба названы, ничего не заменено`, /Два черновика желания/.test(text) && text.includes('Старый черновик: холодильник') && text.includes(title) && /Ничего не заменено/.test(text) && (await ownDraft(page, d.id))?.id === oldId && (await stored(page))?.id === newId, text.slice(0, 600));
    check(`${tag}: окно выбора помещается по ширине`, await fits(page), await wide(page));
    await shot(page, `${pre}-11-conflict`);
    await page.click('.overlay.show [data-conflict-v121="later"]'); await page.waitForTimeout(900);
    check(`${tag}: «Решить позже» оставляет оба черновика; новый напоминает о себе на главной`, (await ownDraft(page, d.id))?.id === oldId && (await stored(page))?.id === newId && /начат до входа/.test(await bar(page)), await bar(page));
    await page.click('#guestDraftBarV121 [data-guest-bar-v121="resume"]'); await page.waitForTimeout(900);
    check(`${tag}: «Продолжить» с главной снова спрашивает, а не заменяет`, /Два черновика желания/.test(await modalText(page)) && (await ownDraft(page, d.id))?.id === oldId);
    await page.click('.overlay.show [data-conflict-v121="new"]');
    await page.waitForFunction(() => !!document.querySelector('.overlay.show .modal form [name=title]'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1800);
    let v = await values(page);
    check(`${tag}: «Продолжить новое»: открыта форма нового желания, черновик аккаунта теперь он`, v?.title === title && v.budget === '9000' && v.id === newId && (await ownDraft(page, d.id))?.id === newId && (await stored(page)) === null, v || await modalText(page));
    check(`${tag}: желание не опубликовано само, ошибок страницы нет`, total(d) === 0 && pageErrs(st).length === 0, pageErrs(st));
    await st.ctx.close();

    // Вариант «Оставить прежний».
    const e = S.addUser('de' + n + pre), st2 = await open();
    await st2.ctx.addInitScript(([id, old]) => { try { if (!sessionStorage.getItem('seed-v121')) { sessionStorage.setItem('seed-v121', '1'); localStorage.setItem('hochu_draft_v52_' + id + '_wish', JSON.stringify({ kind: 'wish', actor: id, id: old, fields: { title: 'Старый черновик: холодильник', city: 'Екатеринбург', budget: '30000', category: '', categoryParent: '', description: '' }, updated: Date.now() - 3600000 })); } } catch {} }, [e.id, oldId]);
    const p2 = await st2.open(''); await ready(p2);
    await want(p2, title); await waitForm(p2); await fillWish(p2, { budget: '9000' });
    await submit(p2); await login(p2, e);
    await p2.waitForFunction(() => /Два черновика желания/.test(document.querySelector('.overlay.show .modal')?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
    await p2.click('.overlay.show [data-conflict-v121="old"]'); await p2.waitForTimeout(1500);
    text = await modalText(p2);
    check(`${tag}: «Оставить прежний»: новый удалён, прежний черновик аккаунта на месте и предлагается в форме`, (await stored(p2)) === null && (await ownDraft(p2, e.id))?.id === oldId && /Продолжить черновик/.test(text), text.slice(0, 400));
    await st2.ctx.close();
  }

  // ───────────────────────── 5. Смена аккаунта на одном устройстве ─────────────────────────
  if (has(5)) {
    console.log(`\n— ${tag}: 5. Выход и вход под другим аккаунтом на том же устройстве`);
    calm();
    const f = S.addUser('df' + n + pre), g = S.addUser('dg' + n + pre), st = await open(), page = await st.open(''); await ready(page);
    const title = 'Палатка трёхместная';
    await want(page, title); await waitForm(page); await fillWish(page, { budget: '18000', photo: true });
    await submit(page); await login(page, f);
    await page.waitForFunction(() => !!document.querySelector('.overlay.show .modal form [name=title]') && typeof user !== 'undefined' && !!user, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1800);
    check(`${tag}: (посев) первый аккаунт получил свой черновик`, (await values(page))?.title === title && (await ownDraft(page, f.id))?.fields?.title === title);
    await page.evaluate(() => closeModal()); await page.waitForTimeout(400);
    await logout(page);
    check(`${tag}: после выхода гостю черновик первого аккаунта не показывается`, (await bar(page)) === '' && (await stored(page)) === null, await bar(page));
    await page.evaluate(() => openAuth()); await page.waitForTimeout(500); await login(page, g); await page.waitForTimeout(6000);
    check(`${tag}: второму аккаунту форма с чужим черновиком не открывается`, !(await values(page)) && (await bar(page)) === '', await modalText(page));
    await want(page, 'Спальный мешок'); await waitForm(page);
    const text = await modalText(page), v = await values(page);
    check(`${tag}: в форме второго аккаунта нет текста и фото первого; «Продолжить черновик» не предлагается`, !text.includes('Палатка') && v?.title === 'Спальный мешок' && v.photos === 0 && !/Продолжить черновик/.test(text), text.slice(0, 300));
    check(`${tag}: черновик первого аккаунта остался только под его ключом`, (await ownDraft(page, f.id))?.fields?.title === title && (await ownDraft(page, g.id))?.fields?.title !== title);
    check(`${tag}: ошибок страницы нет`, pageErrs(st).length === 0, pageErrs(st));
    await st.ctx.close();
  }

  // ───────────────────────── 6. Давний черновик устройства и вошедший пользователь; удаление ─────────────────────────
  if (has(6)) {
    console.log(`\n— ${tag}: 6. Черновик, начатый до входа, и уже вошедший пользователь`);
    calm();
    const h = S.addUser('dh' + n + pre), st = await open(), page = await st.open(''); await ready(page);
    const title = 'Кресло офисное';
    await want(page, title); await waitForm(page); await fillWish(page, { budget: '7000' });
    await page.evaluate(() => closeModal()); await page.waitForTimeout(500);
    check(`${tag}: гость закрыл форму: черновик на месте, напоминание на главной`, (await stored(page))?.fields?.title === title && (await bar(page)).includes(title));
    // Вход обычной кнопкой в другой вкладке (сессия появляется без действий в этой вкладке).
    await page.evaluate(v => localStorage.setItem('sb-vpgzqrwjttyasympoxjm-auth-token', v), JSON.stringify(S.session(h))); st.who = h;
    await reload(page); await page.waitForTimeout(5500);
    check(`${tag}: уже вошедшему форма сама не открывается — черновик предложен кнопкой`, !(await values(page)) && /начат до входа/.test(await bar(page)) && (await stored(page))?.fields?.title === title, [await modalText(page), await bar(page)]);
    await want(page, 'Лампа настольная'); await waitForm(page);
    let text = await modalText(page);
    check(`${tag}: в форме вошедшего черновик предложен: «Продолжить черновик» / «Удалить черновик»`, text.includes(title) && /начатый до входа/.test(text) && /Продолжить черновик/.test(text) && /Удалить черновик/.test(text), text.slice(0, 400));
    await page.click(form + ' [data-guest-discard-v121]'); await page.waitForTimeout(700);
    check(`${tag}: «Удалить черновик» удаляет текст и фото с устройства`, (await stored(page)) === null && !(await modalText(page)).includes(title) && await page.evaluate(async k => !(await draftMediaTransactionV54('readonly', s => s.get(k))), KEY));
    await page.evaluate(() => closeModal()); await page.waitForTimeout(600);
    check(`${tag}: напоминание с главной исчезло`, (await bar(page)) === '');
    check(`${tag}: ошибок страницы нет`, pageErrs(st).length === 0, pageErrs(st));
    await st.ctx.close();
  }

  // ───────────────────────── 7. Проверки формы гостя и прежние пути ─────────────────────────
  if (has(7)) {
    console.log(`\n— ${tag}: 7. Проверка полей до входа; чужое и прежнее поведение`);
    calm();
    const st = await open(), page = await st.open(''); await ready(page);
    await want(page, 'Смартфон'); await waitForm(page); await fillWish(page, { budget: null });
    await submit(page);
    check(`${tag}: без бюджета экран входа не открывается — сначала нужно заполнить форму`, /Новое желание/.test(await modalText(page)) && !/Вход в Гимми/.test(await modalText(page)));
    await page.fill(form + ' [name=budget]', '40.000'); await page.waitForTimeout(300);
    await submit(page);
    let text = await modalText(page);
    check(`${tag}: неоднозначная сумма «40.000» не принимается и объясняется`, /Новое желание/.test(text) && /Непонятно: это 40 000 ₽ или 40,000/.test(text) && (await stored(page))?.fields?.budget === '', text.slice(0, 500));
    await page.fill(form + ' [name=budget]', '40 000 руб.'); await page.waitForTimeout(600);
    check(`${tag}: «40 000 руб.» с неразрывным пробелом принято как 40 000 ₽`, /Сумма: 40 000 ₽/.test(await modalText(page)) && (await stored(page))?.fields?.budget === '40000');
    await page.evaluate(() => closeModal()); await page.waitForTimeout(400);
    await page.click('#guestDraftBarV121 [data-guest-bar-v121="discard"]'); await page.waitForTimeout(500);
    check(`${tag}: «Удалить черновик» на главной убирает черновик и напоминание`, (await stored(page)) === null && (await bar(page)) === '' && /Черновик удалён/.test(await toastText(page)));
    // Пустая форма без изменений черновик не создаёт.
    await page.evaluate(() => openRequest()); await waitForm(page);
    await page.evaluate(() => closeModal()); await page.waitForTimeout(500);
    check(`${tag}: открытая и закрытая без правок форма не оставляет черновика`, (await stored(page)) === null && (await bar(page)) === '');
    // Чужое желание гость по-прежнему редактировать не может.
    const any = admin('select id from public.requests order by created_at desc limit 1');
    if (any) { await page.evaluate(id => openRequestEditor(id), any); await page.waitForTimeout(700); check(`${tag}: правка существующего желания гостю по-прежнему недоступна — открывается вход`, /Вход в Гимми/.test(await modalText(page)), await modalText(page)); await page.evaluate(() => closeModal()); }
    check(`${tag}: гость ничего не записал на сервер, ошибок страницы нет`, st.writes.length === 0 && pageErrs(st).length === 0, [st.writes, pageErrs(st)]);
    await st.ctx.close();
  }
}

(async () => {
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    const modes = [{ tag: 'телефон 390', pre: 'm' }, { tag: 'телефон 320', pre: 's', context: { viewport: { width: 320, height: 640 } } }, { tag: 'компьютер', pre: 'd', desktop: true }].filter(m => !process.env.MODE || process.env.MODE.split(',').includes(m.pre));
    for (const mode of modes) { try { await flow(browser, mode); } catch (error) { check(`${mode.tag}: сценарий прерван`, false, String(error.stack || error).split('\n').slice(0, 4).join(' | ')); } }
  } finally { await browser.close(); server.close(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
