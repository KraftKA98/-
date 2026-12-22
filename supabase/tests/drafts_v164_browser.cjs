// ГИММИ 164.3.53 (аудит, п. 301) · Общее хранилище черновиков gimmiCore.drafts на закрытом стенде (Chromium):
//  · read/write/remove/keys работают с прежними ключами; повреждённая запись читается как «черновика нет»;
//  · forgetAccount(id) стирает тексты (localStorage) и фото (IndexedDB «hochu-device-drafts-v54») только этого аккаунта;
//    черновики другого аккаунта и гостевой черновик остаются;
//  · черновик желания (ease-v52) читается через общее хранилище.
// Запуск: STAND_DB=gimi_ci node supabase/tests/drafts_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8731), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 400))); };

(async () => {
  const server = await S.serve(PORT);
  const browser = await pw.chromium.launch();
  try {
    const st = await S.openBrowser(browser, { origin: ORIGIN });
    const page = await st.ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
    await page.goto(ORIGIN, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.gimmiCore?.drafts && typeof readLocalDraftV52 === 'function', null, { timeout: 30000 });
    await S.settle(page, 1500);

    const r = await page.evaluate(async () => {
      const d = gimmiCore.drafts, A = '11111111-2222-4333-8444-555555555555', B = '99999999-8888-4777-8666-555555555555';
      const out = {};
      out.writeOk = d.write('gimi_test_v164', { a: 1 });
      out.readBack = d.read('gimi_test_v164');
      localStorage.setItem('gimi_test_broken_v164', '{oops');
      out.broken = d.read('gimi_test_broken_v164');
      out.missing = d.read('gimi_test_none_v164');
      d.remove('gimi_test_v164'); d.remove('gimi_test_broken_v164');
      out.afterRemove = d.read('gimi_test_v164');
      // Черновики двух аккаунтов и гостя: тексты и фото
      const wish = actor => ({ actor, kind: 'wish', id: crypto.randomUUID(), fields: { title: 'Велосипед' } });
      d.write(draftKeyV52('wish', A), wish(A)); d.write(draftKeyV52('crowd', A), { actor: A, kind: 'crowd', fields: {} });
      d.write('gimi_draft_archive_v59_' + A + '_wish_' + crypto.randomUUID(), wish(A));
      d.write(draftKeyV52('wish', B), wish(B)); d.write('gimi_guest_wish_v121', { v: 1 });
      out.easeRead = readLocalDraftV52('wish', A)?.fields?.title || null;
      const file = new File([new Uint8Array([1, 2, 3])], 'p.jpg', { type: 'image/jpeg' });
      await putDraftMedia153(draftKeyV52('wish', A), 'x', [file]);
      await putDraftMedia153(draftKeyV52('wish', B), 'y', [file]);
      const mediaKeys = () => draftMediaTransactionV54('readonly', s => s.getAllKeys());
      out.mediaBefore = (await mediaKeys()).length;
      out.removed = await d.forgetAccount(A);
      out.keysA = d.keys(A).length; out.keysB = d.keys(B).length;
      out.guest = !!d.read('gimi_guest_wish_v121');
      const left = await mediaKeys();
      out.mediaA = left.filter(k => String(k).includes(A)).length; out.mediaB = left.filter(k => String(k).includes(B)).length;
      out.badId = await d.forgetAccount('не-id');
      // уборка стенда
      for (const k of d.keys(B)) d.remove(k); d.remove('gimi_guest_wish_v121');
      await draftMediaTransactionV54('readwrite', s => s.delete(draftKeyV52('wish', B)));
      return out;
    });
    check('запись и чтение по ключу', r.writeOk === true && r.readBack?.a === 1, r);
    check('повреждённая и отсутствующая запись — «черновика нет», без исключения', r.broken === null && r.missing === null, r);
    check('remove удаляет запись', r.afterRemove === null, r);
    check('черновик желания читается через общее хранилище (ease-v52)', r.easeRead === 'Велосипед', r);
    check('до удаления в IndexedDB два набора фото', r.mediaBefore >= 2, r);
    check('forgetAccount: тексты аккаунта стёрты (3 записи + 1 набор фото)', r.keysA === 0 && r.removed === 4, r);
    check('forgetAccount: фото аккаунта в IndexedDB стёрты', r.mediaA === 0, r);
    check('forgetAccount: другой аккаунт и гостевой черновик не тронуты', r.keysB === 1 && r.mediaB === 1 && r.guest, r);
    check('forgetAccount с неверным id ничего не делает', r.badId === 0, r);
    check('без ошибок на странице', errors.length === 0, errors);
    await st.ctx.close();
  } catch (e) { check('сценарий без исключений', false, e.stack || e.message); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
