// ГИММИ v121 в браузере: желание можно начать до входа.
// Кнопками, на изолированном стенде (stand.cjs): телефон 390 и 320 пикселей, компьютер.
// Гость → вход → восстановление → публикация; регистрация с подтверждением почты и возврат по ссылке; другое устройство;
// недоступное хранилище; фото; перезагрузка; конфликт черновиков; смена аккаунта на одном устройстве; повтор после потери ответа.
// Запуск: STAND_DB=gimi_v121 node supabase/tests/draft_v121_browser.cjs [папка для скриншотов]   (MODE=m|s|d, ONLY=1,2,…)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8210), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
const ONLY = (process.env.ONLY || '1,2,3,4,5,6,7').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900))); };
const KEY = 'gimi_guest_wish_v121', form = '.overlay.show .modal form';
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.replace(/ /g, ' ').replace(/\s*\n+\s*/g, ' / ') || '');
const toastText = page => page.evaluate(() => document.getElementById('toast')?.innerText || '');
const shot = async (page, name) => { if (!SHOTS) return; await S.settle(page, 1500, 100); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const stored = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), KEY);
const parked = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), KEY + '_prev'); // прежний черновик гостя, пока в форме новый текст (п. 403)
const ownDraft = (page, id) => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), `hochu_draft_v52_${id}_wish`);
const values = page => page.evaluate(() => { const f = document.querySelector('.overlay.show .modal form'); return f && f.elements.title ? { title: f.elements.title.value, category: f.elements.category?.value || '', city: f.elements.city?.value || '', budget: f.elements.budget?.value || '', description: f.elements.description?.value || '', photos: requestEditorState?.files?.length ?? -1, id: requestEditorState?.id || '' } : null; });
const fits = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return document.documentElement.scrollWidth <= window.innerWidth + 1 && (!m || m.scrollWidth <= m.clientWidth + 1); });
const wide = page => page.evaluate(() => [...document.querySelectorAll('.overlay.show .modal *, #guestDraftBarV121, #guestDraftBarV121 *')].filter(e => e.offsetParent && e.getBoundingClientRect().right > window.innerWidth + 1).map(e => e.tagName + '.' + e.className).slice(0, 5));
const total = who => Number(admin(`select count(*) from public.requests where buyer_id = ${q(who.id)}`));
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд */
const ready = page => page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db && !!window.gimmiDrafts, null, { timeout: 30000 }).then(() => S.settle(page, 1500));
const reload = async page => { await page.reload({ waitUntil: 'load' }); await ready(page); };
const want = async (page, title) => { await page.fill('#wishInputV64', title); await page.click('#wishBarV64 button[type=submit]'); await S.settle(page, 1000); };
const waitForm = page => page.waitForSelector(form + ' [name=title]', { timeout: 15000 }).then(() => S.settle(page, 900)).catch(() => {});
const pickCategory = page => page.evaluate(() => { const f = document.querySelector('.overlay.show form'); for (const name of ['categoryParent', 'categoryChild']) { const s = f.elements[name]; if (s && !s.value) { const o = [...s.options].find(o => o.value); if (o) { s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); } } } });
const addPhoto = async page => { await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const x = c.getContext('2d'); x.fillStyle = '#2f6b4f'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#fff'; x.font = '48px sans-serif'; x.fillText('Фото', 60, 240); const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)); const dt = new DataTransfer(); dt.items.add(new File([blob], 'photo.jpg', { type: 'image/jpeg', lastModified: 1700000000000 })); const i = document.querySelector('.overlay.show form input[data-request-photos]'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); }); await S.settle(page, 2600, 500); };
const next = async page => { const b = page.locator(form + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (await b.count()) { await b.scrollIntoViewIfNeeded(); await b.click(); await S.settle(page, 500); return true; } return false; };
const toStep2 = async page => { if (!await page.locator(form + ' [name=budget]').isVisible()) await next(page); };
const submit = async page => { await toStep2(page); const b = page.locator(form + ' [type=submit]'); await b.scrollIntoViewIfNeeded(); await b.click(); await S.settle(page, 900); };
/* Гость заполняет форму: название уже подставлено с главной. */
const fillWish = async (page, { budget = '40 000 ₽', city = 'Екатеринбург', photo = false, description = '' } = {}) => {
  await pickCategory(page); await S.settle(page, 1500, 100);
  if (description) await page.fill(form + ' [name=description]', description);
  if (photo) await addPhoto(page);
  await toStep2(page);
  await page.fill(form + ' [name=city]', city);
  if (budget !== null) await page.fill(form + ' [name=budget]', budget);
  await S.settle(page, 1400, 500);
};
const login = async (page, who) => { await page.fill('.overlay.show input[name=email]', who.email); await page.fill('.overlay.show input[name=password]', 'secret-password'); await page.click('.overlay.show button[type=submit][value=login]'); };
const signup = async (page, email) => { await page.click('.overlay.show [data-auth-tab-v77="signup"]'); await page.fill('.overlay.show input[name=email]', email); await page.fill('.overlay.show input[name=password]', 'secret-password'); for (const n of ['consent_terms', 'consent']) await page.check(`.overlay.show input[name=${n}]`); await page.click('.overlay.show button[type=submit][value=signup]'); await S.settle(page, 1500, 500); };
const logout = async page => { await page.evaluate(() => signOut()); await S.settle(page, 2500, 500); };
/* Фото черновика — прямо из хранилища браузера, без функций сайта. */
const photosOf = (page, key) => page.evaluate(k => new Promise(done => { const r = indexedDB.open('hochu-device-drafts-v54', 1); r.onsuccess = () => { try { const g = r.result.transaction('media').objectStore('media').get(k); g.onsuccess = () => { r.result.close(); done(g.result?.files?.filter(f => f.size > 0).length || 0); }; } catch { r.result.close(); done(0); } }; r.onerror = () => done(0); }), key);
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
    check(`${tag}: гостю открывается форма желания, а не экран входа`, /Новое желание/.test(text) && !/Вход в ГИММИ/.test(text) && (await values(page))?.title === title, text.slice(0, 200));
    check(`${tag}: в форме сказано, что вход понадобится только перед публикацией`, /Войти или зарегистрироваться понадобится только перед публикацией/.test(text), text.slice(-400));
    check(`${tag}: форма гостя помещается по ширине`, await fits(page), await wide(page));
    await fillWish(page, { photo: true, description: 'Нужен лёгкий, с хорошей батареей' });
    let draft = await stored(page);
    check(`${tag}: поля сохранены на устройстве: название, описание, категория, город, бюджет`, draft?.fields?.title === title && draft.fields.description === 'Нужен лёгкий, с хорошей батареей' && !!draft.fields.category && draft.fields.city === 'Екатеринбург' && draft.fields.budget === '40000', draft);
    check(`${tag}: фото сохранено на устройстве отдельно от текста`, draft?.photos === 1 && await photosOf(page, KEY) === 1);
    check(`${tag}: до входа на сервер ничего не отправлено`, st.writes.length === 0 && total(a) === 0, st.writes);
    await shot(page, `${pre}-01-guest-form`);
    const draftId = draft?.id;

    // Перезагрузка страницы гостем: напоминание на главной и действия.
    await reload(page);
    let note = await bar(page);
    check(`${tag}: после перезагрузки на главной есть напоминание с действиями «Продолжить» и «Удалить черновик»`, note.includes(title) && /с фото/.test(note) && /Продолжить/.test(note) && /Удалить черновик/.test(note), note);
    check(`${tag}: напоминание помещается по ширине`, await fits(page), await wide(page));
    await shot(page, `${pre}-02-home-bar`);
    // Новый аудит, п. 403: новый текст остаётся в форме, а прежний черновик предложен одной строкой и лежит отдельно.
    await want(page, 'Велосипед для города'); await waitForm(page);
    text = await modalText(page);
    check(`${tag}: при новом тексте в форме он, а прежний черновик предложен строкой «Открыть» / «×»`, text.includes('Черновик «' + title + '» с фото') && /Открыть/.test(text) && !/Есть черновик желания/.test(text) && (await values(page))?.title === 'Велосипед для города' && (await parked(page))?.id === draftId, text.slice(0, 500));
    check(`${tag}: строка о черновике помещается по ширине`, await fits(page), await wide(page));
    await shot(page, `${pre}-03-ask`);
    await pickCategory(page); await toStep2(page); await page.fill(form + ' [name=city]', 'Пермь'); await page.fill(form + ' [name=budget]', '15000'); await S.settle(page, 700);
    check(`${tag}: новый текст сохраняется, прежний черновик цел и лежит отдельно вместе с фото`, (await stored(page))?.fields?.title === 'Велосипед для города' && (await parked(page))?.fields?.title === title && await photosOf(page, KEY + '_prev') === 1, { now: (await stored(page))?.fields?.title, parked: (await parked(page))?.fields?.title });
    await page.click(form + ' .guest-bar-v121 [data-guest-resume-v121]'); await S.settle(page, 1500, 500);
    let v = await values(page);
    check(`${tag}: «Открыть» возвращает поля и фото прежнего черновика`, v?.title === title && v.city === 'Екатеринбург' && v.budget === '40000' && v.description === 'Нужен лёгкий, с хорошей батареей' && v.photos === 1 && v.id === draftId, v);
    check(`${tag}: то, что было в форме, не пропало: теперь строкой предложен новый текст`, (await parked(page))?.fields?.title === 'Велосипед для города' && /Черновик «Велосипед для города»/.test(await modalText(page)), await parked(page));
    await page.click(form + ' .guest-bar-v121 [data-guest-discard-v121]'); await page.click('dialog.g-ask button[value=ok]'); await S.settle(page, 700);
    check(`${tag}: «×» после подтверждения удаляет отложенный черновик, текущий на месте`, !(await parked(page)) && (await stored(page))?.id === draftId && await page.locator(form + ' .guest-bar-v121').count() === 0, await parked(page));

    // Публикация гостем → вход.
    await submit(page);
    text = await modalText(page);
    check(`${tag}: при публикации гостю предлагают войти или зарегистрироваться и объясняют, что форма сохранена`, /Вход в ГИММИ/.test(text) && text.includes('опубликовать желание «' + title + '»') && /форма и фото сохранены на этом устройстве/.test(text) && /проверишь и опубликуешь сам/.test(text), text.slice(0, 400));
    check(`${tag}: экран входа помещается по ширине`, await fits(page), await wide(page));
    await shot(page, `${pre}-04-auth`);
    // Назад с экрана входа — форма с теми же данными.
    await page.click('.overlay.show .back-arrow-v50'); await S.settle(page, 1600, 500);
    v = await values(page);
    check(`${tag}: «Назад» с экрана входа возвращает в заполненную форму`, v?.title === title && v.budget === '40000' && v.photos === 1, v || await modalText(page));
    await submit(page);
    await login(page, a);
    await page.waitForFunction(() => !!document.querySelector('.overlay.show .modal form [name=title]') && typeof user !== 'undefined' && !!user, null, { timeout: 15000 }).catch(() => {});
    await S.settle(page, 1800, 500);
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
    await confirm.scrollIntoViewIfNeeded(); await confirm.click(); await S.settle(page, 3500, 500);
    text = await modalText(page);
    check(`${tag}: ответ потерян: желание на сервере создано, человеку показана ошибка и предложен повтор`, lost() && total(a) === 1 && /Повтори|повтор/i.test(text + await toastText(page)), (text + ' | ' + await toastText(page)).slice(0, 400));
    /* Повторяем отправку той же формой. */
    for (let i = 0; i < 2 && total(a) === 1 && await page.locator('.overlay.show .modal form [name=title]').count(); i += 1) {
      const again = page.locator('#wishPublishConfirmV42');
      if (await again.count()) { await again.scrollIntoViewIfNeeded(); await again.click(); } else await submit(page);
      await S.settle(page, 3500, 500);
      /* Между ответом «такое желание уже создано» и началом загрузки фото сеть молчит: страница готовит файл. На занятой
         машине это дольше 0,5 с (замер: от 0,1 до 1,3 с), и settle принимал паузу за конец публикации. Ждём, пока форма
         перестанет быть занятой. */
      await page.waitForFunction(() => typeof requestEditorState === 'undefined' || !requestEditorState || !requestEditorState.busy, null, { timeout: 15000 }).catch(() => { /* ignore: итог скажет проверка ниже */ });
      await S.settle(page, 2500, 500);
      if (!await page.locator(form + ' [name=title]').count()) break;
    }
    await S.settle(page, 1500, 500);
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
    check(`${tag}: в регистрацию ушла только отметка времени о черновике — без текста желания`, !!who?.meta?.wish_draft_v121 && !JSON.stringify(who.meta).includes('Диван') && Object.keys(who.meta).filter(k => k !== 'gimmi_consent').length === 1, who?.meta);
    check(`${tag}: до подтверждения почты ничего не опубликовано`, total(who) === 0);
    await shot(page, `${pre}-07-confirm`);
    /* Новый аудит, п. 557: пояснение о черновике — абзац общего окна «Проверь почту»; окно закрывается крестиком. */
    check(`${tag}: окно «Проверь почту» показывает адрес и кнопку «Отправить ещё раз»`, /Проверь почту/.test(text) && text.includes(name + '@test.local') && /Отправить ещё раз/.test(text), text.slice(0, 300));
    await page.evaluate(() => closeModal()); await S.settle(page, 600);
    // На этом же устройстве входит другой аккаунт: чужой черновик ему не показывается и не теряется.
    await page.evaluate(() => openAuth()); await S.settle(page, 500);
    st.confirmEmail = false; await login(page, b); const authAt = Date.now(); await S.settle(page, 6500, 500);
    check(`${tag}: другому аккаунту на этом устройстве ждущий черновик не открывается и не предлагается`, !(await values(page)) && (await bar(page)) === '' && (await stored(page))?.fields?.title === title, [await modalText(page), await bar(page)]);
    await want(page, 'Стол письменный'); await waitForm(page);
    text = await modalText(page);
    check(`${tag}: в форме другого аккаунта чужого текста нет`, !text.includes('Диван угловой') && (await values(page))?.title === 'Стол письменный' && !/Есть черновик желания/.test(text), text.slice(0, 300));
    await page.evaluate(() => closeModal()); await logout(page);
    // Ссылка из письма открыта в новой вкладке этого же браузера. Вкладка, где экран входа был открыт меньше 8 секунд назад,
    // тоже считает вход своим и сама открывает черновик (drafts-v164.js, onAccount) — на быстрой машине обе вкладки
    // делили черновик и фото. Письмо открывают не через секунду после чужого входа: ждём, пока это окно пройдёт.
    await page.waitForFunction(at => Date.now() - at > 8500, authAt, { timeout: 20000 });
    const tab = await st.ctx.newPage(); tab.on('pageerror', e => st.pageErrors.push(String(e.message)));
    await tab.goto(ORIGIN + linkFor(who), { waitUntil: 'load' }); await ready(tab);
    await tab.waitForFunction(() => !!document.querySelector('.overlay.show .modal form [name=title]'), null, { timeout: 15000 }).catch(() => {});
    await S.settle(tab, 1800, 500);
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
    /* Новый аудит, п. 572: письмо запрашивали не здесь — сайт сначала спрашивает, входить ли в этот аккаунт. */
    await far.waitForSelector('.overlay.show .modal [data-action="sec-link-go"]', { timeout: 15000 }).catch(() => {});
    text = await modalText(far);
    check(`${tag}: на другом устройстве ссылка из письма сначала спрашивает, входить ли; почта скрыта звёздочками, ключа в адресе нет`, /Ссылка открывает аккаунт/.test(text) && text.includes(name[0] + '***@test.local') && !text.includes(name + '@') && !/access_token/.test(far.url()) && await far.evaluate(() => !user), [text.slice(0, 300), far.url()]);
    await far.click('.overlay.show .modal [data-action="sec-link-go"]');
    await far.waitForFunction(() => /другом устройстве/.test(document.querySelector('.overlay.show .modal')?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
    text = await modalText(far);
    check(`${tag}: на другом устройстве объяснено, что черновик остался на исходном, и предложено создать желание заново`, /Черновик остался на другом устройстве/.test(text) && /сохранён только на том устройстве и в том браузере/.test(text) && /Создать желание здесь/.test(text) && !text.includes('Диван угловой'), text.slice(0, 500));
    check(`${tag}: пояснение помещается по ширине`, await fits(far), await wide(far));
    await shot(far, `${pre}-09-other-device`);
    await far.click('.overlay.show .modal button:has-text("Понятно")'); await S.settle(far, 1500, 100);
    await reload(far); await S.settle(far, 3500, 500);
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
    check(`${tag}: экран входа повторяет предупреждение`, /Вход в ГИММИ/.test(text) && /Сохранить черновик на устройстве не получилось/.test(text) && /в этой же вкладке/.test(text), text.slice(0, 500));
    await shot(page, `${pre}-10-storage-auth`);
    await login(page, c);
    await page.waitForFunction(() => !!document.querySelector('.overlay.show .modal form [name=title]') && typeof user !== 'undefined' && !!user, null, { timeout: 15000 }).catch(() => {});
    await S.settle(page, 1800, 500);
    const v = await values(page);
    check(`${tag}: вход в этой же вкладке: форма и фото восстановлены из памяти вкладки`, v?.title === title && v.budget === '12000' && v.city === 'Екатеринбург' && v.photos === 1, v || await modalText(page));
    check(`${tag}: желание не опубликовано само, ошибок страницы нет`, total(c) === 0 && pageErrs(st).length === 0, pageErrs(st));
    await st.ctx.close();
  }

  // ───────────────────────── 4. Прежний черновик аккаунта сохраняется ─────────────────────────
  if (has(4)) {
    console.log(`\n— ${tag}: 4. У аккаунта уже есть черновик на этом устройстве`);
    calm();
    const d = S.addUser('dd' + n + pre), st = await open(), oldId = '11111111-2222-4333-8444-' + String(n).padStart(12, '0');
    await st.ctx.addInitScript(([id, old]) => { try { if (!sessionStorage.getItem('seed-v121')) { sessionStorage.setItem('seed-v121', '1'); localStorage.setItem('hochu_draft_v52_' + id + '_wish', JSON.stringify({ kind: 'wish', actor: id, id: old, fields: { title: 'Старый черновик: холодильник', city: 'Екатеринбург', budget: '30000', category: '', categoryParent: '', description: 'Двухкамерный' }, updated: Date.now() - 3600000 })); } } catch {} }, [d.id, oldId]);
    const page = await st.open(''); await ready(page);
    const title = 'Пылесос моющий'; // п. 449: фразу с главной разбирает общий разбор — «Новое желание: пылесос» стало бы «Пылесос» с состоянием «Новое»
    await want(page, title); await waitForm(page); await fillWish(page, { budget: '9000' });
    const newId = (await stored(page))?.id;
    await submit(page); await login(page, d);
    await page.waitForFunction(() => !!document.querySelector('.overlay.show .modal form [name=title]') && !!user, null, { timeout: 15000 }).catch(() => {});
    await S.settle(page, 1800, 500);
    const v = await values(page), kept = await page.evaluate(([id, old]) => JSON.parse(localStorage.getItem('gimi_draft_archive_v59_' + id + '_wish_' + old) || 'null'), [d.id, oldId]);
    check(`${tag}: открыта форма, начатая до входа; черновик аккаунта теперь она`, v?.title === title && v.budget === '9000' && v.id === newId && (await ownDraft(page, d.id))?.id === newId && (await stored(page)) === null, v || await modalText(page));
    check(`${tag}: прежний черновик не стёрт, и об этом сказано`, kept?.fields?.title === 'Старый черновик: холодильник' && /Прежний черновик — в «Моих делах»/.test(await toastText(page)), [kept, await toastText(page)]);
    await shot(page, `${pre}-11-both`);
    await page.evaluate(() => { closeModal(); navigate('activity'); setActivityV34('requests'); });
    await page.click('#activityShowV164'); await page.click('#draftViewToggleV59 button:nth-child(2)'); await S.settle(page, 900);
    const cards = await page.evaluate(() => [...document.querySelectorAll('.draft-card-v59 h3')].map(h => h.textContent));
    check(`${tag}: в «Моих делах» оба черновика`, cards.length === 2 && cards.includes(title) && cards.includes('Старый черновик: холодильник'), cards);
    await shot(page, `${pre}-12-list`);
    await page.click(`.draft-card-v59 [data-action="draft-continue"][data-id="${oldId}"]`); await S.settle(page, 1800, 500);
    const w = await values(page);
    check(`${tag}: «Продолжить» открывает прежний черновик, новый остаётся в списке`, w?.id === oldId && w.budget === '30000' && w.description === 'Двухкамерный' && await page.evaluate(([id, now]) => !!localStorage.getItem('gimi_draft_archive_v59_' + id + '_wish_' + now), [d.id, newId]), w || await modalText(page));
    check(`${tag}: желание не опубликовано само, ошибок страницы нет`, total(d) === 0 && pageErrs(st).length === 0, pageErrs(st));
    await st.ctx.close();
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
    await S.settle(page, 1800, 500);
    check(`${tag}: (посев) первый аккаунт получил свой черновик`, (await values(page))?.title === title && (await ownDraft(page, f.id))?.fields?.title === title);
    await page.evaluate(() => closeModal()); await S.settle(page, 1500, 100);
    await logout(page);
    check(`${tag}: после выхода гостю черновик первого аккаунта не показывается`, (await bar(page)) === '' && (await stored(page)) === null, await bar(page));
    await page.evaluate(() => openAuth()); await S.settle(page, 500); await login(page, g); await S.settle(page, 6000, 500);
    check(`${tag}: второму аккаунту форма с чужим черновиком не открывается`, !(await values(page)) && (await bar(page)) === '', await modalText(page));
    await want(page, 'Спальный мешок'); await waitForm(page);
    const text = await modalText(page), v = await values(page);
    check(`${tag}: в форме второго аккаунта нет текста и фото первого; «Продолжить черновик» не предлагается`, !text.includes('Палатка') && v?.title === 'Спальный мешок' && v.photos === 0 && !/Есть черновик желания/.test(text), text.slice(0, 300));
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
    await page.evaluate(() => closeModal()); await S.settle(page, 500);
    check(`${tag}: гость закрыл форму: черновик на месте, напоминание на главной`, (await stored(page))?.fields?.title === title && (await bar(page)).includes(title));
    // Вход обычной кнопкой в другой вкладке (сессия появляется без действий в этой вкладке).
    await page.evaluate(v => localStorage.setItem('sb-vpgzqrwjttyasympoxjm-auth-token', v), JSON.stringify(S.session(h))); st.who = h;
    await reload(page); await S.settle(page, 5500, 500);
    check(`${tag}: уже вошедшему форма сама не открывается — черновик предложен кнопкой`, !(await values(page)) && /начат до входа/.test(await bar(page)) && (await stored(page))?.fields?.title === title, [await modalText(page), await bar(page)]);
    await want(page, 'Лампа настольная'); await waitForm(page);
    let text = await modalText(page);
    check(`${tag}: в форме вошедшего черновик предложен: «Продолжить черновик» / «Удалить черновик»`, text.includes(title) && /начатый до входа/.test(text) && /Есть черновик желания/.test(text) && /Удалить черновик/.test(text), text.slice(0, 400));
    await page.click(form + ' [data-guest-discard-v121]'); await S.settle(page, 700);
    check(`${tag}: «Удалить черновик» удаляет текст и фото с устройства`, (await stored(page)) === null && !(await modalText(page)).includes(title) && await photosOf(page, KEY) === 0);
    await page.evaluate(() => closeModal()); await S.settle(page, 600);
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
    check(`${tag}: без бюджета экран входа не открывается — сначала нужно заполнить форму`, /Новое желание/.test(await modalText(page)) && !/Вход в ГИММИ/.test(await modalText(page)));
    await page.fill(form + ' [name=budget]', '40.000'); await S.settle(page, 1500, 100);
    await submit(page);
    let text = await modalText(page);
    check(`${tag}: неоднозначная сумма «40.000» не принимается и объясняется`, /Новое желание/.test(text) && /Непонятно: это 40 000 ₽ или 40,000/.test(text) && (await stored(page))?.fields?.budget === '', text.slice(0, 500));
    await page.fill(form + ' [name=budget]', '40 000 руб.'); await S.settle(page, 600);
    check(`${tag}: «40 000 руб.» с неразрывным пробелом принято как 40 000 ₽`, /Сумма: 40 000 ₽/.test(await modalText(page)) && (await stored(page))?.fields?.budget === '40000');
    await page.evaluate(() => closeModal()); await S.settle(page, 1500, 100);
    await page.click('#guestDraftBarV121 [data-guest-bar-v121="discard"]'); await S.settle(page, 500);
    check(`${tag}: «Удалить черновик» на главной убирает черновик и напоминание`, (await stored(page)) === null && (await bar(page)) === '' && /Черновик удалён/.test(await toastText(page)));
    // Пустая форма без изменений черновик не создаёт.
    await page.evaluate(() => openRequest()); await waitForm(page);
    await page.evaluate(() => closeModal()); await S.settle(page, 500);
    check(`${tag}: открытая и закрытая без правок форма не оставляет черновика`, (await stored(page)) === null && (await bar(page)) === '');
    // Чужое желание гость по-прежнему редактировать не может.
    const any = admin('select id from public.requests order by created_at desc limit 1');
    if (any) { await page.evaluate(id => openRequestEditor(id), any); await S.settle(page, 700); check(`${tag}: правка существующего желания гостю по-прежнему недоступна — открывается вход`, /Вход в ГИММИ/.test(await modalText(page)), await modalText(page)); await page.evaluate(() => closeModal()); }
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
