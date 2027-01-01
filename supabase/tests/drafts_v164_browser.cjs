// ГИММИ 164.3.73 (аудит, п. 301) · Один модуль черновиков drafts-v164.js на закрытом стенде (Chromium):
//  · хранилище gimmiCore.drafts: чтение, запись, повреждённая запись — «черновика нет»;
//  · черновики всех прежних форматов (свой, архив, фото файлами и фото байтами для WebKit) открываются с текстом и фото;
//    короткие заметки двух старых модулей убраны; черновик совместной покупки работает так же;
//  · новый текст не стирает прежний черновик: в «Моих делах» оба; форма, которую только открыли, черновика не создаёт;
//  · «черновик до входа сохраняется после входа»: гость заполнил форму с фото, вошёл — форма открыта с теми же полями и фото,
//    ничего не опубликовано, гостевой копии больше нет, прежний черновик аккаунта остался в списке;
//  · удаление аккаунта стирает его тексты, фото, зашифрованные черновики сообщений и ключ; чужие и гостевой не тронуты.
// Полный сценарий гостя (три экрана, почта, другое устройство, недоступное хранилище) — draft_v121_browser.cjs, вручную.
// Запуск: STAND_DB=gimi_ci node supabase/tests/drafts_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8731), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 500))); };
const FORM = '#overlay.show #modal form';
const own = (id, kind = 'wish') => `hochu_draft_v52_${id}_${kind}`, arch = (id, draft, kind = 'wish') => `gimi_draft_archive_v59_${id}_${kind}_${draft}`;
const GUEST = 'gimi_guest_wish_v121';
const read = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), key);
const form = page => page.evaluate(() => { const f = document.querySelector('#overlay.show #modal form'); return f?.elements.title ? { title: f.elements.title.value, city: f.elements.city.value, budget: f.elements.budget?.value, description: f.elements.description.value, category: f.elements.category.value, photos: requestEditorState?.files.length, id: requestEditorState?.id } : null; });
const ready = page => page.waitForFunction(() => !!window.gimmiDrafts && typeof db !== 'undefined' && !!db, null, { timeout: 30000 });
const signedIn = page => page.waitForFunction(() => !!user && !!profile, null, { timeout: 30000 });
// Записи прежних версий кладём прямо в хранилище браузера, без функций сайта.
const seedMedia = (page, rows) => page.evaluate(list => new Promise((done, fail) => {
  const r = indexedDB.open('hochu-device-drafts-v54', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('media', { keyPath: 'key' });
  r.onerror = () => fail(r.error);
  r.onsuccess = () => {
    const tx = r.result.transaction('media', 'readwrite'), bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    for (const { key, id, binary } of list) tx.objectStore('media').put(binary
      ? { key, id, updated: Date.now(), files: [{ name: 'old.png', type: 'image/png', modified: 1, bytes: bytes.buffer.slice(0) }], docs: [], binary153: true }
      : { key, id, updated: Date.now(), files: [new File([bytes], 'old.png', { type: 'image/png' })], docs: [] });
    tx.oncomplete = () => { r.result.close(); done(); };
    tx.onabort = () => fail(tx.error);
  };
}), rows);
const mediaKeys = page => page.evaluate(() => new Promise(done => {
  const r = indexedDB.open('hochu-device-drafts-v54', 1);
  r.onsuccess = () => { const q = r.result.transaction('media').objectStore('media').getAllKeys(); q.onsuccess = () => { r.result.close(); done(q.result); }; };
}));
const addPhoto = page => page.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 320; c.height = 240; c.getContext('2d').fillRect(0, 0, 320, 240);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)), dt = new DataTransfer();
  dt.items.add(new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
  const input = document.querySelector('#modal form input[data-request-photos]');
  input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
}).then(() => page.waitForFunction(() => requestEditorState?.files.length === 1)).then(() => page.evaluate(() => gimmiDrafts.settled()));
const fill = (page, values) => page.evaluate(v => {
  const f = document.querySelector('#modal form');
  for (const [name, value] of Object.entries(v)) { f.elements[name].value = value; f.elements[name].dispatchEvent(new Event('input', { bubbles: true })); }
}, values);
const cards = page => page.evaluate(() => [...document.querySelectorAll('.draft-card-v59')].map(c => c.querySelector('h3').textContent));
const openList = async page => {
  await page.evaluate(() => { if (document.querySelector('#overlay.show')) closeModal(); navigate('activity'); setActivityV34('requests'); });
  await page.click('#activityShowV164');
  await page.click('#draftViewToggleV59 [data-on="1"]');
  await page.waitForFunction(() => !/Загружаем/.test(document.getElementById('accountDraftListV59')?.textContent || 'Загружаем'));
};
const draft = (actor, id, title, extra = {}) => ({ kind: 'wish', actor, id, fields: { title, city: 'Пермь', budget: '12000', description: 'Описание: ' + title, category: 'Мебель', categoryParent: 'Мебель' }, updated: Date.now() - 3600000, ...extra });

(async () => {
  const server = await S.serve(PORT);
  const browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, uuid = k => `${String(k).repeat(8)}-2222-4333-8444-${String(n).padStart(12, '0')}`;

    console.log('1. Хранилище и черновики прежних версий');
    const a = S.addUser('dra' + n), st = await S.openBrowser(browser, { origin: ORIGIN, startAs: a });
    const seed = { [own(a.id)]: draft(a.id, uuid(1), 'Стол'), [arch(a.id, uuid(2))]: draft(a.id, uuid(2), 'Шкаф', { archived: true, photo_count: 1, updated: Date.now() - 7200000 }), gimi_first_wish_v113: { title: 'x', at: Date.now() }, 'gimi-pending-wish-v66': { title: 'x', at: Date.now() } };
    await st.ctx.addInitScript(rows => { if (sessionStorage.getItem('seed')) return; sessionStorage.setItem('seed', '1'); for (const [k, v] of Object.entries(rows)) localStorage.setItem(k, JSON.stringify(v)); }, seed);
    const page = await st.open(''); await ready(page); await signedIn(page);
    await seedMedia(page, [{ key: own(a.id), id: uuid(1) }, { key: arch(a.id, uuid(2)), id: uuid(2), binary: true }]);
    const r = await page.evaluate(() => { const d = gimmiCore.drafts, out = {}; out.write = d.write('gimi_test_v164', { a: 1 }); out.back = d.read('gimi_test_v164')?.a; localStorage.setItem('gimi_test_broken_v164', '{oops'); out.broken = d.read('gimi_test_broken_v164'); d.remove('gimi_test_v164'); d.remove('gimi_test_broken_v164'); out.gone = d.read('gimi_test_v164'); return out; });
    check('хранилище: запись, чтение, повреждённая запись и удаление', r.write === true && r.back === 1 && r.broken === null && r.gone === null, r);
    check('короткие заметки старых модулей убраны', await read(page, 'gimi_first_wish_v113') === null && await read(page, 'gimi-pending-wish-v66') === null);
    await openList(page);
    check('в списке оба прежних черновика, свежий первым', JSON.stringify(await cards(page)) === '["Стол","Шкаф"]', await cards(page));
    await page.evaluate(() => openRequest());
    await page.waitForSelector(FORM + ' [data-guest-resume-v121]');
    check('форма предлагает черновик наверху и называет его', await page.evaluate(() => /черновик «Стол»/.test(document.querySelector('.guest-ask-v121').textContent) && document.querySelector('.guest-ask-v121').previousElementSibling?.className === 'wizard-progress-v59'));
    await page.click(FORM + ' [data-guest-resume-v121]');
    await page.waitForFunction(() => /восстановлен/.test(document.querySelector('.draft-recovery-v52 [role=status]')?.textContent || '') || requestEditorState?.files.length);
    let v = await form(page);
    check('свой черновик: поля и фото на месте', v?.id === uuid(1) && v.title === 'Стол' && v.city === 'Пермь' && v.budget === '12000' && v.category === 'Мебель' && v.photos === 1, v);
    check('после ответа вопрос убран', await page.locator('.guest-ask-v121').count() === 0);
    await openList(page);
    await page.click(`.draft-card-v59 [data-action="draft-continue"][data-id="${uuid(2)}"]`);
    await page.waitForFunction(id => requestEditorState?.id === id && requestEditorState.files.length === 1, uuid(2), { timeout: 15000 }).catch(() => {});
    v = await form(page);
    check('черновик из списка: поля и фото (байты) на месте', v?.title === 'Шкаф' && v.photos === 1 && /Описание: Шкаф/.test(v.description), v);
    await page.evaluate(() => gimmiDrafts.settled());
    check('прежний при этом не потерян: ушёл в список вместе с фото', (await read(page, arch(a.id, uuid(1))))?.photo_count === 1 && (await mediaKeys(page)).includes(arch(a.id, uuid(1))), await read(page, arch(a.id, uuid(1))));

    console.log('2. Новый текст не стирает черновик');
    await page.evaluate(() => { closeModal(); openRequest(); });
    await page.waitForSelector(FORM + ' .guest-ask-v121');
    await page.evaluate(() => closeModal());
    check('форму открыли и закрыли без правок — новых черновиков нет', (await read(page, own(a.id)))?.id === uuid(2) && await page.evaluate(() => gimmiDrafts.list(user.id).length) === 2);
    await page.evaluate(() => openRequest({ title: 'Лампа' }));
    await page.waitForSelector(FORM + ' [name=title]');
    await fill(page, { description: 'Настольная' });
    await page.evaluate(() => gimmiDrafts.settled());
    await openList(page);
    check('в списке все три черновика', JSON.stringify((await cards(page)).sort()) === '["Лампа","Стол","Шкаф"]', await cards(page));
    await page.click(`.draft-card-v59 [data-action="draft-delete"][data-id="${uuid(1)}"]`);
    const local = () => page.evaluate(() => [...document.querySelectorAll('[data-action="draft-continue"][data-kind="wish"]')].map(b => b.dataset.id));
    await page.waitForFunction(() => document.querySelectorAll('[data-action="draft-continue"][data-kind="wish"]').length === 2).catch(() => {});
    await page.evaluate(() => gimmiDrafts.settled());
    check('«Удалить с устройства» стирает только выбранный — и текст, и фото', (await local()).length === 2 && !(await local()).includes(uuid(1)) && !(await mediaKeys(page)).includes(arch(a.id, uuid(1))) && !!(await read(page, arch(a.id, uuid(2)))), await local());

    await page.evaluate(() => newCrowdV200());
    await page.waitForSelector('#crowdFormV43');
    await fill(page, { title: 'Кофе в зёрнах', target: '4' });
    await page.evaluate(() => { closeModal(); newCrowdV200(); });
    await page.click('#crowdFormV43 [data-guest-resume-v121]');
    await page.waitForFunction(() => document.querySelector('#crowdFormV43').elements.title.value === 'Кофе в зёрнах').catch(() => {});
    check('черновик совместной покупки: поля вернулись', await page.evaluate(() => { const f = document.querySelector('#crowdFormV43'); return f.elements.title.value === 'Кофе в зёрнах' && f.elements.target.value === '4'; }) && (await read(page, own(a.id, 'crowd')))?.id === await page.evaluate(() => crowdDraftV43.token));

    console.log('3. Удаление аккаунта');
    const B = uuid(9);
    await seedMedia(page, [{ key: own(B), id: B }]);
    await page.evaluate(([key, value, guest]) => { localStorage.setItem(key, JSON.stringify(value)); localStorage.setItem(guest, JSON.stringify({ v: 1 })); }, [own(B), draft(B, B, 'Чужой'), GUEST]);
    const gone = await page.evaluate(async id => {
      const box = document.createElement('div'); box.innerHTML = '<form data-recover="chat/x"><textarea name="body"></textarea></form>'; document.body.append(box);
      gimmiDrafts.bind(box); const area = box.querySelector('textarea'); area.value = 'тайна'; area.dispatchEvent(new Event('input', { bubbles: true }));
      await gimmiDrafts.flush();
      const cells = () => new Promise(done => { const r = indexedDB.open('gimmi-composers', 1); r.onsuccess = () => { const q = r.result.transaction('drafts').objectStore('drafts').getAllKeys(); q.onsuccess = () => { r.result.close(); done(q.result.filter(k => k.includes(id))); }; }; });
      const before = (await cells()).length; box.remove();
      const none = await gimmiCore.drafts.forgetAccount('не-id'), count = await gimmiCore.drafts.forgetAccount(id);
      return { before, none, count, texts: gimmiCore.drafts.keys(id).length, cells: (await cells()).length };
    }, a.id);
    const left = await mediaKeys(page);
    check('черновик сообщения сохранён в зашифрованном хранилище (запись и ключ)', gone.before === 2, gone);
    check('тексты, фото, черновики сообщений и ключ аккаунта стёрты', gone.none === 0 && gone.count >= 4 && gone.texts === 0 && gone.cells === 0 && !left.some(k => String(k).includes(a.id)), [gone, left]);
    check('чужой и гостевой черновики не тронуты', left.includes(own(B)) && !!(await read(page, own(B))) && !!(await read(page, GUEST)), left);
    check('ошибок страницы нет', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close();

    console.log('4. Черновик до входа сохраняется после входа');
    const g = S.addUser('drg' + n), s2 = await S.openBrowser(browser, { origin: ORIGIN });
    await s2.ctx.addInitScript(([k, v]) => { if (sessionStorage.getItem('seed')) return; sessionStorage.setItem('seed', '1'); localStorage.setItem(k, JSON.stringify(v)); }, [own(g.id), draft(g.id, uuid(3), 'Старый диван')]);
    const p = await s2.open(''); await ready(p);
    await p.fill('#wishInputV64', 'Ноутбук для учёбы'); await p.click('#wishBarV64 button[type=submit]');
    await p.waitForSelector(FORM + ' [name=title]');
    await fill(p, { description: 'Лёгкий', city: 'Пермь', budget: '40000' });
    await addPhoto(p);
    const guest = await read(p, GUEST);
    check('гость: поля и фото сохранены на устройстве, на сервер ничего не ушло', guest?.fields.title === 'Ноутбук для учёбы' && guest.photos === 1 && (await mediaKeys(p)).includes(GUEST) && s2.writes.length === 0, [guest, s2.writes]);
    await p.evaluate(() => closeModal());
    check('на главной — напоминание о черновике', await p.evaluate(() => /Ноутбук для учёбы.*с фото/.test(document.getElementById('guestDraftBarV121')?.textContent || '')));
    await p.click('#guestDraftBarV121 [data-guest-bar-v121=resume]');
    await p.waitForFunction(() => requestEditorState?.files.length === 1);
    check('«Продолжить» возвращает форму; напоминания поверх неё нет', (await form(p))?.budget === '40000' && await p.locator('#guestDraftBarV121').count() === 0, await form(p));
    await p.evaluate(() => { const f = document.querySelector('#modal form'), parent = f.elements.categoryParent; if (!f.elements.category.value) { parent.value = 'Электроника'; parent.dispatchEvent(new Event('change', { bubbles: true })); } f.requestSubmit(); });
    const invalid = await p.evaluate(() => { const f = document.querySelector('#modal form'); return f?.elements.title ? [...f.elements].filter(e => e.willValidate && !e.checkValidity()).map(e => e.name) : []; });
    await p.waitForSelector('#modal .auth-form-v65', { timeout: 10000 }).catch(() => {});
    check('публикация гостем ведёт на вход и объясняет, что форма сохранена', await p.evaluate(() => /Ноутбук для учёбы/.test(document.querySelector('.auth-lead-v65')?.textContent || '') && /форма и фото сохранены/.test(document.querySelector('.auth-draft-v121')?.textContent || '')), invalid);
    await p.fill('#modal input[name=email]', g.email); await p.fill('#modal input[name=password]', 'secret-password'); await p.click('#modal button[value=login]');
    await p.waitForFunction(() => !!user && requestEditorState?.files.length === 1 && !localStorage.getItem('gimi_guest_wish_v121'), null, { timeout: 20000 }).catch(() => {});
    v = await form(p);
    check('после входа открыта та же форма: поля, фото и номер черновика', v?.title === 'Ноутбук для учёбы' && v.description === 'Лёгкий' && v.city === 'Пермь' && v.budget === '40000' && v.photos === 1 && v.id === guest?.id, v);
    await p.evaluate(() => gimmiDrafts.settled());
    check('черновик перешёл в аккаунт, гостевой копии нет', (await read(p, own(g.id)))?.id === guest?.id && await read(p, GUEST) === null && !(await mediaKeys(p)).includes(GUEST), await mediaKeys(p));
    check('прежний черновик аккаунта остался в списке', (await read(p, arch(g.id, uuid(3))))?.fields.title === 'Старый диван');
    check('само ничего не опубликовано', !s2.writes.some(w => /POST requests/.test(w)), s2.writes);
    check('ошибок страницы нет', s2.pageErrors.length === 0, s2.pageErrors);
    await s2.ctx.close();

    console.log('Черновик на втором устройстве (MIG-013): текст лежит в аккаунте, стирается вместе с ним');
    const m = S.addUser('drm' + n), one = await S.openBrowser(browser, { origin: ORIGIN, startAs: m }), p1 = await one.open(''); await ready(p1); await signedIn(p1);
    await p1.evaluate(() => openRequest()); await p1.waitForSelector('#modal form [name=title]'); await fill(p1, { title: 'Велосипед дочке', budget: '9000' });
    await p1.waitForFunction(() => /сохранён в аккаунте/.test(document.querySelector('#socialDraftStatus')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
    await one.ctx.close();
    const two = await S.openBrowser(browser, { origin: ORIGIN, startAs: m }), p2 = await two.open(''); await ready(p2); await signedIn(p2);
    await openList(p2);
    check('черновик виден на другом устройстве', (await cards(p2)).join() === 'Велосипед дочке', await cards(p2));
    await p2.click('.draft-card-v59 [data-action=draft-open], .draft-card-v59 .btn'); await p2.waitForFunction(() => document.querySelector('#modal form')?.elements.title?.value === 'Велосипед дочке', null, { timeout: 15000 }).catch(() => {});
    check('и продолжается там же, с бюджетом', (await form(p2))?.title === 'Велосипед дочке' && (await form(p2))?.budget === '9000', await form(p2));
    await two.ctx.close();
    const stored = () => S.admin(`select count(*) from hochu_social_private.drafts where user_id = ${S.q(m.id)}`).trim(), had = stored();
    S.admin(`delete from auth.users where id = ${S.q(m.id)}`);
    check('удалили аккаунт — черновика в базе нет', had === '1' && stored() === '0', [had, stored()]);
  } catch (e) { check('сценарий без исключений', false, e.stack || e.message); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
