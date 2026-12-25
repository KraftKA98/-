// ГИММИ 164.3.68 (аудит, п. 022): каталог компонентов design.html в светлой и тёмной теме.
// Прежние классы (btn, field, chip) в каждом состоянии выглядят точно так же, как классы библиотеки; все состояния
// отличимы друг от друга; текст кнопок и граница полей достаточно контрастны; у списка всегда видна стрелка.
const http = require('http'), fs = require('fs'), path = require('path'), pw = require('playwright');
const ROOT = path.join(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
(async () => {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    fs.readFile(file, (e, data) => { res.writeHead(e ? 404 : 200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(e ? '' : data); });
  });
  await new Promise(r => server.listen(Number(process.env.STAND_PORT || 0), '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}/`, browser = await pw.chromium.launch();
  let ok = 0, failed = 0;
  const check = (name, pass, extra) => { console.log((pass ? 'ok  ' : 'FAIL') + ' ' + name + (pass ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); pass ? ok++ : failed++; };
  try {
    for (const theme of ['light', 'dark']) {
      const page = await (await browser.newContext({ viewport: { width: 1240, height: 900 }, reducedMotion: 'reduce' })).newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(origin + 'design.html' + (theme === 'dark' ? '?theme=dark' : ''));
      await page.waitForSelector('html[data-states=ready]');
      const r = await page.evaluate(() => {
        document.querySelectorAll('.st-row > *').forEach(e => { e.style.transition = 'none'; });
        document.getAnimations().forEach(x => { try { x.finish(); } catch { /* ignore: бесконечная анимация цвета не меняет */ } });   // под нагрузкой плавная смена цвета темы ещё шла
        const PROPS = ['color', 'backgroundColor', 'backgroundImage', 'borderTopColor', 'borderTopWidth', 'borderTopLeftRadius', 'boxShadow', 'outlineStyle', 'outlineColor', 'outlineWidth', 'outlineOffset', 'opacity', 'cursor', 'transform',
          'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'minHeight', 'paddingTop', 'paddingLeft', 'paddingRight'];
        const look = (el, pseudo) => { const c = getComputedStyle(el, pseudo); return Object.fromEntries(PROPS.map(p => [p, c[p]])); };
        const cells = row => [...row.querySelectorAll(':scope > :is(button,input,select,textarea)')];
        const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        // Цвет поверх фона страницы: рисуем на холсте — браузер сам переводит color-mix и прозрачность.
        const paint = (...colors) => { canvas.clearRect(0, 0, 1, 1); for (const c of colors) { canvas.fillStyle = c; canvas.fillRect(0, 0, 1, 1); } return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3); };
        const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
        const bodyBg = getComputedStyle(document.documentElement).getPropertyValue('--g-bg').trim();
        const grounds = el => { const c = getComputedStyle(el); const stops = c.backgroundImage.startsWith('linear') ? c.backgroundImage.match(/rgba?\([^)]*\)/g) : ['transparent']; return stops.map(s => paint(bodyBg, c.backgroundColor, s)); };
        const contrast = el => Math.min(...grounds(el).map(g => ratio(paint(bodyBg, getComputedStyle(el).color), g)));
        const out = { alias: [], same: [], text: [], border: [], arrow: [], rows: 0 };
        const rows = [...document.querySelectorAll('.st-row[data-row]')];
        for (const row of rows) {
          out.rows++; const list = cells(row), looks = list.map(e => JSON.stringify(look(e)) + (e.matches('[aria-busy]') ? getComputedStyle(e, '::after').content : ''));
          if (list.length !== 6) out.same.push(row.dataset.row + ': состояний ' + list.length);
          if (new Set(looks).size !== 6) out.same.push(row.dataset.row);
          if (row.dataset.alias) {
            const base = cells(rows.find(x => x.dataset.row === row.dataset.alias));
            list.forEach((e, i) => { const a = look(e), b = look(base[i]); for (const p of PROPS) if (a[p] !== b[p]) out.alias.push(`${row.dataset.row} №${i + 1} ${p}: ${a[p]} ≠ ${b[p]}`); });
          }
          list.forEach((e, i) => {
            if (!e.disabled) { const k = contrast(e); if (k < 4.5) out.text.push(`${row.dataset.row} №${i + 1}: ${k.toFixed(2)}`); }
            if (e.matches('input,select,textarea') && !e.disabled) { const k = ratio(paint(bodyBg, getComputedStyle(e).borderTopColor), paint(bodyBg)); if (k < 3) out.border.push(`${row.dataset.row} №${i + 1}: ${k.toFixed(2)}`); }
            if (e.matches('select')) {
              const stroke = getComputedStyle(e).backgroundImage.match(/stroke='%23([0-9a-f]{6})'/)?.[1];
              const k = stroke ? ratio(paint('#' + stroke), paint(bodyBg, getComputedStyle(e).backgroundColor)) : 0; if (k < 3) out.arrow.push(`${row.dataset.row} №${i + 1}: ${k.toFixed(2)}`);
            }
          });
        }
        const chips = [...document.querySelectorAll('[data-alias-chip]')].map(e => { const a = look(e), b = look(e.previousElementSibling); return PROPS.filter(p => a[p] !== b[p]); }).flat();
        // Чипы-фильтры: шесть прежних классов совпадают с g-chip, выключенный и включённый
        const fresh = p => document.querySelector(`[data-kit=chips] .g-chip:not(.st-hover,.st-focus)[aria-pressed=${p}]`);
        const old = [...document.querySelectorAll('[data-kit=old-chips] button')];
        const filters = old.flatMap(e => { const a = look(e), b = look(fresh(e.ariaPressed)); return PROPS.filter(p => a[p] !== b[p]).map(p => `${e.className} ${e.ariaPressed} ${p}: ${a[p]} ≠ ${b[p]}`); });
        const links = [...document.querySelectorAll('[data-kit=links] button')], la = look(links[0]), lb = look(links.at(-1));
        if (new Set(links.slice(0, 4).map(e => JSON.stringify(look(e)) + getComputedStyle(e).textDecorationColor)).size !== 4) filters.push('состояния кнопки-ссылки не отличаются');
        for (const p of PROPS) if (la[p] !== lb[p]) filters.push('mini-link ' + p);
        for (const e of [fresh('false'), fresh('true'), links[0]]) if (contrast(e) < 4.5) filters.push(e.className + ' контраст ' + contrast(e).toFixed(2));
        const spin = getComputedStyle(document.querySelector('[data-row="btn ghost"] [aria-busy]'), '::after');
        // Новый аудит, п. 414: опасная кнопка остаётся красной и как кнопка отправки формы; обычная кнопка отправки — зелёная.
        const [warn, cancel] = document.querySelectorAll('[data-kit=danger-form] button'), tone = e => { const c = getComputedStyle(e); return [c.backgroundImage, c.backgroundColor, c.color].join(); };
        const plain = document.createElement('form'); plain.innerHTML = '<button type="submit" class="btn">Сохранить</button><button type="submit" class="btn warn st-hover">Удалить</button>'; document.querySelector('main').append(plain);
        const first = name => document.querySelector(`.st-row[data-row="${name}"] button`);
        const danger = { warn: tone(warn) === tone(first('g-btn g-btn--danger')) && getComputedStyle(warn).backgroundImage === 'none', save: tone(plain.firstChild) === tone(first('g-btn g-btn--primary')),
          hover: tone(plain.lastChild) === tone(document.querySelector('.st-row[data-row="g-btn g-btn--danger"] .st-hover:not(.st-active)')), gap: cancel.getBoundingClientRect().top - warn.getBoundingClientRect().bottom };
        plain.remove();
        return { ...out, chips, filters, old: old.length, spin: [spin.width, spin.height, spin.animationName], danger };
      });
      const t = theme === 'dark' ? 'тёмная: ' : 'светлая: ';
      check(t + 'в каталоге 14 строк с состояниями', r.rows === 14, r.rows);
      check(t + 'прежние классы btn и field выглядят как g-btn и g-input во всех состояниях', r.alias.length === 0, r.alias.slice(0, 8));
      check(t + 'прежний chip выглядит как g-chip--status', r.chips.length === 0, r.chips);
      check(t + 'шесть прежних чипов-фильтров и кнопка-ссылка — одного вида с библиотекой', r.old === 12 && r.filters.length === 0, r.filters);
      check(t + 'шесть состояний отличаются друг от друга', r.same.length === 0, r.same);
      check(t + 'текст читается: контраст не ниже 4,5', r.text.length === 0, r.text);
      check(t + 'граница поля заметна: контраст не ниже 3', r.border.length === 0, r.border);
      check(t + 'у списка видна стрелка в каждом состоянии', r.arrow.length === 0, r.arrow);
      check(t + 'кружок ожидания 18×18; при «меньше движения» стоит', r.spin.join() === '18px,18px,none', r.spin);
      check(t + 'опасная кнопка отправки формы — красная (и при наведении), обычная — зелёная, «Отмена» через 8 px', r.danger.warn && r.danger.save && r.danger.hover && r.danger.gap === 8, r.danger);
      check(t + 'без ошибок на странице', errors.length === 0, errors);
      await page.context().close();
    }
    /* Новый аудит, п. 446: наведение — только там, где есть мышь. На телефоне (касания, «наведения» нет) кнопка после
       касания выглядит как до него: не остаётся подсвеченной и приподнятой. С мышью наведение работает по-прежнему.
       Это Chromium с касаниями: на настоящем телефоне не проверялось. */
    const SAMPLES = ['button.g-btn:not([class*="st-"]):not(:disabled):not([aria-busy])', 'button.btn.ghost:not([class*="st-"]):not(:disabled):not([aria-busy])', 'button.g-btn--danger:not([class*="st-"]):not(:disabled):not([aria-busy])', '.g-icon-btn:not([class*="st-"])', '.g-link:not([class*="st-"])', 'button.g-chip:not([class*="st-"]):not(:disabled), button.chip:not([class*="st-"]):not(:disabled)'];
    const face = (page, sel) => page.evaluate(q => { const e = document.querySelector(q); if (!e) return null; e.style.transition = 'none'; const c = getComputedStyle(e); return { hover: e.matches(':hover'), look: [c.transform, c.backgroundColor, c.backgroundImage, c.borderTopColor, c.boxShadow, c.color, c.textDecorationColor].join(' | ') }; }, sel);
    {
      const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })).newPage();
      await page.goto(origin + 'design.html');
      await page.waitForSelector('html[data-states=ready]');
      const stuck = []; let held = 0;
      for (const sel of SAMPLES) {
        const el = page.locator(sel).first(); await el.scrollIntoViewIfNeeded();
        const before = await face(page, sel), box = await el.boundingBox();
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForFunction(q => document.querySelector(q).matches(':hover'), sel, { timeout: 1500 }).catch(() => {});
        // «Нажатие» (:active) браузер снимает через долю секунды после касания — ждём, сравниваем уже спокойный вид.
        await page.waitForFunction(q => !document.querySelector(q).matches(':active'), sel, { timeout: 5000 }).catch(() => {});
        const after = await face(page, sel);
        if (after.hover) held++;   // браузер после касания считает элемент «под указателем» — раньше он оставался подсвеченным
        if (!before || after.look !== before.look) stuck.push({ sel, before, after });
      }
      const media = await page.evaluate(() => ({ hover: matchMedia('(hover:hover)').matches, sample: getComputedStyle(document.querySelector('.g-btn.st-hover')).transform }));
      check('телефон: после касания кнопка, ссылка и чип выглядят как до касания', !media.hover && held > 0 && stuck.length === 0, { media, held, stuck });
      check('телефон: образец «наведение» в каталоге виден и без мыши', media.sample !== 'none', media);
      await page.context().close();
    }
    {
      const page = await (await browser.newContext({ viewport: { width: 1240, height: 900 }, reducedMotion: 'reduce' })).newPage();
      await page.goto(origin + 'design.html');
      await page.waitForSelector('html[data-states=ready]');
      const flat = [];
      for (const sel of SAMPLES) {
        const el = page.locator(sel).first(); await el.scrollIntoViewIfNeeded();
        const before = await face(page, sel);
        await el.hover();
        const after = await face(page, sel);
        if (!after.hover || after.look === before.look) flat.push({ sel, before, after });
        await page.mouse.move(0, 0);
      }
      check('компьютер: под мышью кнопка, ссылка и чип меняют вид, как раньше', await page.evaluate(() => matchMedia('(hover:hover)').matches) && flat.length === 0, flat);
      await page.context().close();
    }
  } catch (error) { failed++; console.log('FAIL исключение', error.stack || error); }
  await browser.close(); server.close();
  console.log(`Итого: ${ok} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
