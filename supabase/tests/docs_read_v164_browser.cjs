// ГИММИ 164 (новый аудит, п. 615): длинные документы на телефоне — разделы и поиск всегда под рукой.
// Проверяет на 320 и 390 px: кнопки документов свёрнуты в одну строку; ссылка на раздел — полоса показывает его номер
// и название, заголовок не закрыт полосой; «Разделы» открывает список снизу с отмеченным текущим; поиск «возврат»
// находит все места и переходит между ними, текст документа после поиска тот же; полоса уходит при прокрутке вниз
// и возвращается. Без JavaScript и в печати страница прежняя; на 1280 px полосы и кнопки нет.
// Запуск: node supabase/tests/docs_read_v164_browser.cjs (база не нужна — страницы статические). SHOTS=<папка> — снимки.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8767), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.env.SHOTS;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 600))); };
const docs = JSON.parse(fs.readFileSync(path.join(S.ROOT, 'docs-src/docs.json'), 'utf8')).docs;
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };

/* Состояние полосы и заголовка, на который пришли по ссылке. */
const state = page => page.evaluate(() => {
  const bar = document.getElementById('docBar'), r = bar?.getBoundingClientRect(), id = decodeURIComponent(location.hash.slice(1)), h = id && document.getElementById(id);
  const shownBar = !!bar && getComputedStyle(bar).display !== 'none' && getComputedStyle(bar).visibility !== 'hidden' && !bar.classList.contains('off');
  return { bar: shownBar, top: r ? Math.round(r.top) : null, bottom: r ? Math.round(r.bottom) : null, small: bar?.querySelector('small')?.textContent, name: bar?.querySelector('b')?.textContent,
    head: h ? Math.round(h.getBoundingClientRect().top) : null, headText: h?.textContent.trim(), overflow: document.documentElement.scrollWidth > innerWidth + 1,
    cut: bar ? [...bar.children].filter(e => e.offsetParent).some(e => e.getBoundingClientRect().right > innerWidth + 1) : false };
});
const barShown = (page, on = true) => page.waitForFunction(want => { const b = document.getElementById('docBar'); return !!b && (!b.classList.contains('off') && getComputedStyle(b).visibility === 'visible' && Math.round(b.getBoundingClientRect().top) === 0) === want; }, on, { timeout: 8000 }).then(() => true, () => false);
const settled = page => page.evaluate(async () => { await Promise.all(['400 16px Manrope', '600 14px Manrope', '750 16px Manrope'].map(f => document.fonts.load(f, 'Раздел'))); await document.fonts.ready; await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))); });

(async () => {
  const server = await S.serve(PORT);
  const browser = await chromium.launch();
  try {
    for (const width of [320, 390]) {
      const ctx = await browser.newContext({ viewport: { width, height: 700 }, colorScheme: 'light', isMobile: true, hasTouch: true });
      const page = await ctx.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => m.type() === 'error' && errors.push(m.text()));

      /* 1. Верх страницы: одна строка «Соглашение · Другие документы» */
      await page.goto(ORIGIN + 'terms.html', { waitUntil: 'load' }); await settled(page);
      const nav = () => page.evaluate(() => { const n = document.querySelector('nav.docs'), more = document.getElementById('docMore');
        return { links: [...n.querySelectorAll('a')].filter(a => a.offsetParent).map(a => a.textContent), all: n.querySelectorAll('a').length, more: more.offsetParent ? more.textContent : null,
          expanded: more.getAttribute('aria-expanded'), h: Math.round(n.getBoundingClientRect().height), bar: !document.getElementById('docBar').classList.contains('off'), p: Math.round(document.querySelector('article p').getBoundingClientRect().top + scrollY) }; });
      const closed = await nav();
      check(`${width}: кнопки документов — одной строкой «Соглашение · Другие документы»`, closed.links.join() === 'Соглашение' && closed.more === 'Другие документы' && closed.expanded === 'false' && closed.h <= 48 && closed.all === docs.length + 1, closed);
      check(`${width}: в начале страницы полосы нет`, closed.bar === false, closed);
      await shot(page, `top-${width}`);
      await page.click('#docMore');
      const opened = await nav();
      check(`${width}: «Другие документы» раскрывает все ${docs.length + 1} кнопок, кнопка становится «Свернуть»`, opened.links.length === docs.length + 1 && opened.more === 'Свернуть' && opened.expanded === 'true' && opened.p > closed.p + 150, opened);
      await page.click('#docMore');
      check(`${width}: «Свернуть» возвращает одну строку`, (await nav()).h === closed.h);

      /* 2. Ссылка на раздел: полоса показывает его, заголовок не закрыт */
      for (const [hash, small, name] of [['content', 'Раздел 9 из 20', 'Пользовательский контент'], ['terms', 'Соглашение', 'Термины'], ['final', 'Раздел 20 из 20', 'Заключительные положения, редакция и контакты']]) {
        await page.goto(ORIGIN + 'terms.html#' + hash, { waitUntil: 'load' }); await settled(page);
        await page.waitForFunction(text => document.querySelector('#docBar b')?.textContent === text, name, { timeout: 8000 }).catch(() => {});
        await barShown(page);
        const s = await state(page);
        check(`${width}: terms.html#${hash} — полоса сверху: «${small} · ${name}»`, s.bar && s.top === 0 && s.small === small && s.name === name && !s.cut, s);
        check(`${width}: terms.html#${hash} — заголовок раздела виден и не закрыт полосой`, s.head >= s.bottom && s.head < 700 - 40 && !s.overflow, s);
        if (hash === 'content') await shot(page, `section-${width}`);
      }

      /* 3. «Разделы»: список снизу, текущий отмечен, переход закрывает список */
      await page.goto(ORIGIN + 'terms.html#content', { waitUntil: 'load' }); await settled(page); await barShown(page);
      await page.click('#docBar .doc-bar-toc');
      await page.waitForSelector('dialog.doc-sheet[open]', { timeout: 8000 }).catch(() => {});
      const sheet = await page.evaluate(() => { const d = document.querySelector('dialog.doc-sheet'), r = d?.getBoundingClientRect(), cur = d ? [...d.querySelectorAll('[aria-current]')] : [], c = cur[0]?.getBoundingClientRect();
        return d && { open: d.open, n: d.querySelectorAll('ol a').length, bottom: Math.round(r.bottom), top: Math.round(r.top), w: Math.round(r.width), current: cur.map(a => a.textContent), seen: !!c && c.top >= r.top && c.bottom <= r.bottom,
          same: [...d.querySelectorAll('ol a')].map(a => a.getAttribute('href')).join() === [...document.querySelectorAll('.toc ol a')].map(a => a.getAttribute('href')).join() }; });
      check(`${width}: «Разделы» — список снизу на всю ширину, 21 раздел, как в оглавлении`, sheet && sheet.open && sheet.n === 21 && sheet.same && sheet.bottom === 700 && sheet.top > 100 && sheet.w === width, sheet);
      check(`${width}: в списке отмечен текущий раздел и он виден`, sheet && sheet.current.join() === '9. Пользовательский контент' && sheet.seen, sheet);
      await shot(page, `sheet-${width}`);
      await page.click('dialog.doc-sheet a[href="#liability"]');
      await page.waitForFunction(() => document.querySelector('#docBar small')?.textContent === 'Раздел 15 из 20', null, { timeout: 8000 }).catch(() => {});
      const moved = await state(page), stillOpen = await page.evaluate(() => document.querySelector('dialog.doc-sheet').open);
      check(`${width}: переход из списка — список закрыт, полоса показывает раздел 15, заголовок не закрыт`, !stillOpen && moved.bar && moved.small === 'Раздел 15 из 20' && moved.name === 'Ответственность' && moved.head >= moved.bottom, { stillOpen, moved });

      /* 4. Полоса уходит, пока листают вниз, и возвращается после остановки и при прокрутке вверх */
      const hid = await page.waitForFunction(() => { window.scrollBy(0, 30); return document.getElementById('docBar').classList.contains('off'); }, null, { timeout: 8000, polling: 'raf' }).then(() => true, () => false);
      check(`${width}: при прокрутке вниз полоса уходит`, hid);
      check(`${width}: остановились — полоса вернулась`, await barShown(page));
      const hid2 = await page.waitForFunction(() => { window.scrollBy(0, 30); return document.getElementById('docBar').classList.contains('off'); }, null, { timeout: 8000, polling: 'raf' }).then(() => true, () => false);
      await page.evaluate(() => window.scrollBy(0, -40));
      check(`${width}: прокрутка вверх сразу возвращает полосу`, hid2 && await barShown(page));
      await page.evaluate(() => window.scrollTo(0, 0));
      check(`${width}: в начале страницы полоса снова убрана`, await barShown(page, false));

      /* 5. Поиск «возврат»: все места, переход между ними, текст документа не меняется */
      for (const file of ['terms.html#content', 'paid.html#refund']) {
        await page.goto(ORIGIN + file, { waitUntil: 'load' }); await settled(page); await barShown(page);
        const before = await page.evaluate(() => { const a = document.querySelector('article'), t = a.textContent.toLowerCase().replace(/ё/g, 'е'); return { html: a.innerHTML, text: a.textContent, n: t.split('возврат').length - 1 }; });
        await page.click('#docBar button[aria-label="Поиск по документу"]');
        await page.fill('#docQuery', 'Возврат');
        await page.waitForFunction(() => /^\d+ из \d+$/.test(document.querySelector('.doc-find-n').textContent), null, { timeout: 8000 }).catch(() => {});
        const found = () => page.evaluate(() => { const marks = [...document.querySelectorAll('article mark.doc-hit')], on = document.querySelector('article mark.doc-hit.on'), r = on?.getBoundingClientRect(), bar = document.getElementById('docBar').getBoundingClientRect();
          return { count: document.querySelector('.doc-find-n').textContent, marks: marks.length, words: [...new Set(marks.map(m => m.textContent.toLowerCase()))].join(), index: marks.indexOf(on), ons: document.querySelectorAll('mark.doc-hit.on').length,
            seen: !!r && r.top >= bar.bottom && r.bottom <= innerHeight, bar: !document.getElementById('docBar').classList.contains('off') && Math.round(bar.top) === 0, text: document.querySelector('article').textContent,
            cut: [...document.querySelectorAll('#docBar .doc-find > *')].some(e => e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().width < 30), overflow: document.documentElement.scrollWidth > innerWidth + 1 }; });
        const f1 = await found();
        check(`${width}: ${file} — «возврат» найден во всех местах (${before.n}), без учёта регистра`, before.n > 1 && f1.marks === before.n && f1.words === 'возврат' && f1.count === `${f1.index + 1} из ${before.n}`, { n: before.n, ...f1, text: 0 });
        check(`${width}: ${file} — текущее место подсвечено одно, видно под полосой; поле, счётчик и кнопки помещаются`, f1.ons === 1 && f1.seen && f1.bar && !f1.cut && !f1.overflow, { ...f1, text: 0 });
        check(`${width}: ${file} — подсветка не меняет текст документа`, f1.text === before.text);
        if (file.startsWith('terms')) await shot(page, `find-${width}`);
        await page.click('#docBar button[aria-label="Следующее место"]');
        const f2 = await found();
        check(`${width}: ${file} — «Следующее место» переходит дальше`, f2.index === (f1.index + 1) % before.n && f2.count === `${f2.index + 1} из ${before.n}` && f2.seen && f2.bar, { ...f2, text: 0 });
        await page.press('#docQuery', 'Enter');
        const f3 = await found();
        check(`${width}: ${file} — Enter в поле тоже переходит дальше`, f3.index === (f1.index + 2) % before.n && f3.seen, { ...f3, text: 0 });
        await page.click('#docBar button[aria-label="Предыдущее место"]'); await page.click('#docBar button[aria-label="Предыдущее место"]');
        const f4 = await found();
        check(`${width}: ${file} — «Предыдущее место» возвращает назад`, f4.index === f1.index && f4.seen, { ...f4, text: 0 });
        for (let i = f4.index; i >= 0; i--) await page.click('#docBar button[aria-label="Предыдущее место"]');
        const f5 = await found();
        check(`${width}: ${file} — с первого места «назад» ведёт к последнему`, f5.index === before.n - 1 && f5.count === `${before.n} из ${before.n}`, { ...f5, text: 0 });
        await page.fill('#docQuery', 'щщщ');
        await page.waitForFunction(() => document.querySelector('.doc-find-n').textContent === 'Не найдено', null, { timeout: 8000 }).catch(() => {});
        const none = await found();
        check(`${width}: ${file} — чего нет в тексте: «Не найдено», меток нет`, none.count === 'Не найдено' && none.marks === 0 && !none.cut, { ...none, text: 0 });
        await page.fill('#docQuery', 'возврат');
        await page.waitForFunction(() => /^\d+ из \d+$/.test(document.querySelector('.doc-find-n').textContent), null, { timeout: 8000 }).catch(() => {});
        await page.click('#docBar button[aria-label="Закрыть поиск"]');
        const after = await page.evaluate(() => ({ html: document.querySelector('article').innerHTML, marks: document.querySelectorAll('mark.doc-hit').length, find: document.getElementById('docBar').classList.contains('find'), small: document.querySelector('#docBar small').offsetParent !== null }));
        check(`${width}: ${file} — поиск закрыт: меток нет, разметка документа точно прежняя, полоса снова показывает раздел`, after.marks === 0 && after.html === before.html && !after.find && after.small, { ...after, html: after.html === before.html });
      }

      /* 6. Печать: полосы, списка, кнопки и строки документов нет — как раньше */
      await page.goto(ORIGIN + 'terms.html#content', { waitUntil: 'load' }); await settled(page); await barShown(page);
      await page.click('#docBar button[aria-label="Поиск по документу"]'); await page.fill('#docQuery', 'возврат');
      await page.waitForSelector('mark.doc-hit.on', { timeout: 8000 }).catch(() => {});
      await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
      await page.emulateMedia({ media: 'print' });
      const print = await page.evaluate(() => { const d = s => { const e = document.querySelector(s); return e ? getComputedStyle(e).display : 'нет'; };
        return { bar: d('#docBar'), more: d('#docMore'), nav: d('nav.docs'), marks: document.querySelectorAll('mark.doc-hit').length, toc: document.querySelector('details.toc').open, h1: d('h1'), article: d('article') }; });
      check(`${width}: печать — без полосы, кнопки, строки документов и меток поиска; оглавление раскрыто`, print.bar === 'none' && print.more === 'none' && print.nav === 'none' && print.marks === 0 && print.toc && print.h1 === 'block' && print.article === 'block', print);
      await page.emulateMedia({ media: 'screen' });

      /* 7. Остальные документы: ссылка на второй раздел — полоса с его номером, заголовок не закрыт */
      for (const doc of docs) {
        await page.goto(ORIGIN + doc.slug + '.html', { waitUntil: 'load' });
        const second = await page.evaluate(() => { const h = document.querySelectorAll('article h2[id]'), nums = [...h].map(x => Number((x.textContent.trim().match(/^(\d+)\./) || [])[1]) || 0); return { id: h[1].id, text: h[1].textContent.trim(), last: Math.max(...nums), n: h.length }; });
        await page.goto(ORIGIN + doc.slug + '.html#' + second.id, { waitUntil: 'load' }); await settled(page);
        await page.waitForFunction(() => /^Раздел \d+ из \d+$/.test(document.querySelector('#docBar small')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
        await barShown(page);
        const s = await state(page), num = (second.text.match(/^(\d+)\./) || [])[1];
        check(`${width}: ${doc.slug}.html#${second.id} — «Раздел ${num} из ${second.last}», заголовок не закрыт, строка документов одна`, s.bar && s.small === `Раздел ${num} из ${second.last}` && s.name === second.text.replace(/^\d+\.\s*/, '') && s.head >= s.bottom && s.head < 660 && !s.overflow && !s.cut, { s, second });
      }
      /* Оглавление раздела: полосы нет (разделов нет), строка документов свёрнута */
      await page.goto(ORIGIN + 'privacy.html', { waitUntil: 'load' }); await settled(page);
      const long = await page.evaluate(() => { const n = document.querySelector('nav.docs'), more = document.getElementById('docMore').getBoundingClientRect(), a = n.querySelector('a[aria-current]').getBoundingClientRect(); return { h: Math.round(n.getBoundingClientRect().height), right: Math.round(more.right), row: Math.abs(a.top + a.height / 2 - more.top - more.height / 2) < 4, a: Math.round(a.width) }; });
      check(`${width}: самое длинное название документа — строка всё равно одна, кнопка помещается`, long.h <= 48 && long.row && long.right <= width - 14 && long.a >= 60, long);
      await page.goto(ORIGIN + 'docs.html', { waitUntil: 'load' });
      const hub = await page.evaluate(() => ({ bar: !!document.getElementById('docBar'), links: [...document.querySelectorAll('nav.docs a')].filter(a => a.offsetParent).map(a => a.textContent).join(), more: !!document.getElementById('docMore').offsetParent }));
      check(`${width}: docs.html — строка «Все документы · Другие документы», полосы нет`, !hub.bar && hub.links === 'Все документы' && hub.more, hub);
      check(`${width}: нет ошибок страницы`, !errors.length, errors);
      await ctx.close();

      /* 8. Тёмная тема: полоса и список в цветах темы */
      const darkCtx = await browser.newContext({ viewport: { width, height: 700 }, colorScheme: 'dark', isMobile: true, hasTouch: true });
      const dark = await darkCtx.newPage();
      await dark.goto(ORIGIN + 'terms.html#content', { waitUntil: 'load' }); await settled(dark); await barShown(dark);
      const sum = s => (s.match(/[\d.]+/g) || []).slice(0, 3).reduce((a, b) => a + Number(b), 0);
      const colors = await dark.evaluate(() => { const b = document.getElementById('docBar'); return { bg: getComputedStyle(b).backgroundColor, ink: getComputedStyle(b.querySelector('b')).color }; });
      check(`${width} тёмная: полоса тёмная, текст светлый`, sum(colors.bg) < 150 && sum(colors.ink) > 550, colors);
      await shot(dark, `section-dark-${width}`);
      await dark.click('#docBar .doc-bar-toc'); await dark.waitForSelector('dialog.doc-sheet[open]', { timeout: 8000 }).catch(() => {});
      await shot(dark, `sheet-dark-${width}`);
      await dark.click('dialog.doc-sheet .doc-sheet-top button');
      await dark.click('#docBar button[aria-label="Поиск по документу"]'); await dark.fill('#docQuery', 'возврат');
      await dark.waitForSelector('mark.doc-hit.on', { timeout: 8000 }).catch(() => {});
      await shot(dark, `find-dark-${width}`);
      await darkCtx.close();
    }

    /* 9. Без JavaScript: страница читается как раньше */
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 700 }, javaScriptEnabled: false });
      const page = await ctx.newPage();
      await page.goto(ORIGIN + 'terms.html#content', { waitUntil: 'load' });
      const links = await page.locator('nav.docs a').evaluateAll(a => a.filter(x => x.offsetParent).length);
      const more = await page.locator('#docMore').isVisible(), bar = await page.locator('#docBar').count();
      const head = await page.locator('#content').boundingBox(), text = (await page.locator('article').innerText()).length, toc = await page.locator('details.toc summary').isVisible();
      check('без JavaScript: все кнопки документов на месте, кнопки «Другие документы» и полосы нет', links === docs.length + 1 && !more && bar === 0, { links, more, bar });
      check('без JavaScript: ссылка на раздел ведёт к заголовку, текст и оглавление читаются', head && head.y >= 0 && head.y < 100 && text > 40000 && toc, { head, text, toc });
      await shot(page, 'nojs-390');
      await ctx.close();
    }
    /* 10. Компьютер: ничего не изменилось — полосы и кнопки нет, все документы в строке, оглавление сбоку */
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
      const page = await ctx.newPage();
      await page.goto(ORIGIN + 'terms.html#content', { waitUntil: 'load' }); await settled(page);
      const d = await page.evaluate(() => { const css = s => getComputedStyle(document.querySelector(s)); const toc = document.querySelector('details.toc');
        return { bar: css('#docBar').display, more: css('#docMore').display, links: [...document.querySelectorAll('nav.docs a')].filter(a => a.offsetParent).length, margin: css('#content').scrollMarginTop,
          head: Math.round(document.getElementById('content').getBoundingClientRect().top), toc: toc.open && css('details.toc').position === 'sticky', navBottom: css('nav.docs').marginBottom }; });
      check('1280: полосы и кнопки «Другие документы» нет, все кнопки документов видны', d.bar === 'none' && d.more === 'none' && d.links === docs.length + 1, d);
      check('1280: отступ заголовка и оглавление сбоку — как раньше', d.margin === '16px' && d.head === 16 && d.toc && d.navBottom === '26px', d);
      await shot(page, 'desk-1280');
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close?.();
  }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
