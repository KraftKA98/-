// ГИММИ 164 (новый аудит, группа «Кабинет продавца»): пп. 496–499, 504, 506, 592, 612, 614. Только локальный стенд, Chromium.
// Запуск: STAND_DB=gimi_ci STAND_PORT=8793 node supabase/tests/seller_desk_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.STAND_PORT || process.env.PORT || 8793), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shot = async (page, name) => { if (process.env.SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const one = sql => admin(sql).trim().split('\n').filter(Boolean).pop() || '';
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const ready = page => page.waitForFunction(() => !!user && typeof profile !== 'undefined' && !!profile);
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null, part = n => !only || only.has(n);

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch(), n = Date.now() % 1e6;
  try {
    const buyer = S.addUser('sd_b' + n), seller = S.addUser('sd_s' + n);

    /* ── 497: «Сохранить» срабатывает с первого раза после ввода города ── */
    if (part('497')) for (const touch of [true, false]) {
      const tag = touch ? 'касание' : 'мышь';
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller, desktop: !touch, context: touch ? phone : { viewport: { width: 1280, height: 800 } } }), page = await st.open('');
      await ready(page);
      await page.evaluate(() => loadCitiesV157());
      const press = async box => { const x = box.x + box.width / 2, y = box.y + box.height / 2; if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y, { delay: 80 }); };
      const place = () => page.locator('#modal form button:not([type=button]):visible').first().boundingBox();
      for (const [name, open] of [
        ['подписка', () => openSubscriptionEditor()],
        ['профиль', () => openEditProfile()],
        ['желание', () => openRequestEditor()]
      ]) {
        await page.evaluate(open);
        if (name === 'желание') { // город — на втором шаге формы
          await page.fill('#modal [name=title]', 'Велосипед горный');
          await page.selectOption('#modal [name=categoryParent]', { label: 'Телефоны и аксессуары' }).catch(() => page.selectOption('#modal [name=categoryParent]', { index: 1 }));
          await page.locator('#modal button', { hasText: 'Далее: условия' }).click();
        }
        const city = page.locator('#modal form [name=city]').first();
        await city.waitFor();
        await city.click(); await city.fill('');
        // Начало названия: список раскрыт — форма под ним не двигается.
        await city.pressSequentially('Екатер', { delay: 15 });
        await until(page, () => !!document.querySelector('#modal .directory-options:not([hidden]) .directory-option'));
        const open1 = await page.evaluate(() => { const l = document.querySelector('#modal .directory-options:not([hidden])'), m = document.getElementById('modal'), b = l.getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + 20); return { pos: getComputedStyle(l).position, inside: b.left >= 0 && b.right <= innerWidth, hit: l.contains(hit), scroll: m.scrollTop }; });
        check(`497, ${tag}, ${name}: список лежит поверх формы и не обрезан`, open1.pos === 'absolute' && open1.inside && open1.hit, open1);
        check(`497, ${tag}, ${name}: раскрытый список не сдвигает кнопку в форме`, await page.evaluate(() => { const l = document.querySelector('#modal .directory-options:not([hidden])'), h = document.querySelector('#modal form').offsetHeight; l.hidden = true; const h2 = document.querySelector('#modal form').offsetHeight; l.hidden = false; return h === h2; }));
        // Точное название: список закрыт, в поле галочка.
        await city.pressSequentially('инбург', { delay: 15 });
        check(`497, ${tag}, ${name}: точное название закрывает список и ставит галочку`, await until(page, () => { const w = document.querySelector('#modal form [name=city]').closest('.directory-picker'); return w.querySelector('.directory-options').hidden && 'settled' in w.dataset; }, null, 3000));
        await page.evaluate(() => { window.__sent = 0; document.querySelector('#modal form').noValidate = true; document.querySelector('#modal form').addEventListener('submit', e => { e.preventDefault(); e.stopImmediatePropagation(); window.__sent++; }, { capture: true }); });
        await page.locator('#modal form button:not([type=button]):visible').first().scrollIntoViewIfNeeded();
        await press(await place());
        check(`497, ${tag}, ${name}: одно нажатие отправляет форму`, await until(page, () => window.__sent === 1, null, 1500), await page.evaluate(() => window.__sent));
        // И с раскрытым списком (город не из справочника целиком): нажатие на кнопку тоже не теряется.
        await city.click(); await city.fill('Екатер');
        await until(page, () => !!document.querySelector('#modal .directory-options:not([hidden]) .directory-option'));
        const free = await page.evaluate(() => { const b = [...document.querySelectorAll('#modal form button:not([type=button])')].find(b => b.offsetParent), r = b.getBoundingClientRect(); for (let y = r.top + 4; y < r.bottom - 2; y += 4) { const e = document.elementFromPoint(r.left + r.width / 2, y); if (e === b || b.contains(e)) return { x: r.left + r.width / 2, y, width: 0, height: 0 }; } return null; });
        if (free) { await press(free); check(`497, ${tag}, ${name}: нажатие при открытом списке не теряется`, await until(page, () => window.__sent === 2, null, 1500), await page.evaluate(() => window.__sent)); }
        await page.evaluate(() => closeModal());
      }
      // Марка: код у полей общий. Точное название закрывает список, а пока есть варианты длиннее — список остаётся, но форму не двигает.
      await page.evaluate(() => { openRequestEditor(); const f = document.querySelector('#modal form'), box = document.createElement('div'); box.innerHTML = '<input class="field" id="brandProbe" data-directory="brand" data-category="Телефоны и аксессуары">'; f.prepend(box); });
      await until(page, () => !!document.querySelector('#brandProbe')?.dataset.directoryReady);
      const brand = page.locator('#brandProbe'); await brand.click();
      check(`497, ${tag}: марка — полный список поверх формы`, await until(page, () => { const l = document.querySelector('#brandProbe').closest('.directory-picker').querySelector('.directory-options'); return !l.hidden && getComputedStyle(l).position === 'absolute' && l.querySelectorAll('.directory-option').length > 5; }));
      await brand.fill('Samsung');
      check(`497, ${tag}: точная марка закрывает список и ставит галочку`, await until(page, () => { const w = document.querySelector('#brandProbe').closest('.directory-picker'); return w.querySelector('.directory-options').hidden && 'settled' in w.dataset; }, null, 3000));
      await brand.fill('Sams');
      check(`497, ${tag}: поправил название — галочка ушла, список снова открыт`, await until(page, () => { const w = document.querySelector('#brandProbe').closest('.directory-picker'); return !w.querySelector('.directory-options').hidden && !('settled' in w.dataset); }, null, 3000));
      await shot(page, `497-${touch ? 390 : 1280}`);
      await page.evaluate(() => closeModal());
      check(`497, ${tag}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors);
      await st.close?.();
    }
  } catch (error) { failed++; console.error(error); }
  finally { await browser.close(); server.close(); }
  console.log(`Кабинет продавца: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
