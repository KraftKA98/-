// ГИММИ 164.3.86 (аудит, п. 258 и 278): табличка магазина с кодом и вопросы перед публикацией. Только закрытый стенд.
// 1) Продавец делает табличку: на картинке читаемый код со ссылкой, файл скачивается. 2) Гость открывает ссылку: видит магазин,
// код из адреса убран. 3) Покупатель отвечает на вопросы (не больше трёх), публикует — магазин получает уведомление.
// 4) «Не сообщать магазину» — отметки нет. Снимки: SHOTS=папка.
const S = require('./stand.cjs'), pw = require('playwright'), path = require('path'), fs = require('fs');
const SHOTS = process.env.SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
(async () => {
  const port = Number(process.env.STAND_PORT || 8997), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const q = S.q, n = Date.now() % 100000, buyer = S.addUser('pt-buyer' + n), seller = S.addUser('pt-seller' + n), browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
  const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  S.admin(`insert into hochu_growth_private.shops (owner_id, name, url) values (${q(seller.id)}, 'Лавка «Тест»', 'https://example.invalid/')`);
  const open = async (who, tail = '', options = {}) => {
    const st = await S.openBrowser(browser, { origin, startAs: who, cookieChoice: 'analytics', ...options }), p = await st.ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
    await p.goto(origin + tail, { waitUntil: 'load' });
    await p.waitForFunction(w => typeof openPointSigns === 'function' && !!db && (!w || !!user), !!who, { timeout: 30000 });
    await S.settle(p, 4000, 400);
    return { st, p, errors };
  };
  const phone = { context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } };
  let link = '';
  try {
    { // 1. Продавец
      const { st, p, errors } = await open(seller, '', phone);
      check('код раздела не загружен при запуске', await p.evaluate(() => typeof gimmiPoint === 'undefined'));
      await p.evaluate(() => openSellerCabinetV36());
      check('вход — в кабинете продавца', await p.evaluate(() => [...document.querySelectorAll('#modal [data-on-click="openPointSigns()"]')].length === 1));
      await p.evaluate(() => openPointSigns());
      await p.locator('[data-action="point-create-v164"]').click();
      const canvas = p.locator('canvas.point-sign-v164');
      await canvas.waitFor({ timeout: 15000 });
      await p.waitForFunction(() => { const c = document.querySelector('canvas.point-sign-v164'); return c?.width === 1748 && c.getContext('2d').getImageData(874, 2230, 300, 40).data.some((v, i) => i % 4 === 0 && v < 100); }, null, { timeout: 15000 });
      const code = S.admin(`select g.code from gimmi_points.signs g join hochu_growth_private.shops s on s.id = g.shop_id where s.owner_id = ${q(seller.id)}`).trim();
      link = origin + '?point=' + code;
      // Код на картинке сверяем по клеткам с кодом, построенным заново из ожидаемой ссылки.
      const same = await p.evaluate(url => {
        const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
        const c = document.querySelector('canvas.point-sign-v164').getContext('2d'), k = qr.getModuleCount(), cell = Math.floor(1060 / k), x0 = Math.round((1748 - cell * k) / 2);
        let bad = 0;
        for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) if ((c.getImageData(x0 + x * cell + (cell >> 1), 830 + y * cell + (cell >> 1), 1, 1).data[0] < 128) !== qr.isDark(y, x)) bad++;
        return { bad, k, quiet: c.getImageData(x0 - cell * 2, 900, 1, 1).data[0] };
      }, link);
      check('на картинке — код со ссылкой этой таблички, вокруг него белое поле', same.bad === 0 && same.k > 20 && same.quiet === 255, same);
      const [file] = await Promise.all([p.waitForEvent('download'), p.locator('[data-action="point-save-v164"]').click()]);
      const png = fs.readFileSync(await file.path());
      check('скачивается картинка A5', file.suggestedFilename() === 'gimmi-tablichka.png' && png.readUInt32BE(16) === 1748 && png.readUInt32BE(20) === 2480);
      if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'tablichka.png'), png);
      check('нет горизонтальной прокрутки', await p.evaluate(() => { const m = document.getElementById('modal'); return m.scrollWidth <= m.clientWidth + 1; }));
      await shot(p, 'seller'); check('продавец: без ошибок', errors.length === 0, errors); await st.ctx.close();
    }
    for (const [tag, options] of [['телефон', phone], ['компьютер', { desktop: true }]]) { // 2. Гость
      const { st, p, errors } = await open(null, new URL(link).search, options), box = p.locator('[data-point-v164]');
      await box.waitFor({ timeout: 15000 });
      check(tag + ': гость видит магазин и что будет дальше', /Лавка «Тест»/.test(await box.innerText()) && /Магазин сразу узнает/.test(await box.innerText()));
      check(tag + ': код убран из адреса', !/point=/.test(p.url()), p.url());
      check(tag + ': страница не шире экрана', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      check(tag + ': источник визита — point', await p.evaluate(() => JSON.parse(localStorage.getItem('gimmi_first_visit_v156')).s) === 'point');
      await shot(p, 'guest-' + tag); check(tag + ': без ошибок', errors.length === 0, errors); await st.ctx.close();
    }
    for (const quiet of [false, true]) { // 3–4. Покупатель
      const tag = quiet ? 'не сообщать' : 'по табличке', { st, p, errors } = await open(buyer, new URL(link).search, phone), title = 'Смартфон ' + (quiet ? 'тихий' : 'с таблички') + n;
      await p.locator('[data-point-v164]').waitFor({ timeout: 15000 });
      if (quiet) { await p.locator('[data-action="point-quiet-v164"]').click(); check(tag + ': подсказка убрана', await p.locator('[data-point-v164]').count() === 0); }
      await p.evaluate(() => openRequestEditor());
      await p.waitForSelector('#modal form [name=title]');
      await p.evaluate(t => {
        const f = document.querySelector('#modal form'), set = (name, v) => { const el = f.elements[name]; if (el) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } };
        set('title', t); set('city', 'Екатеринбург'); set('budget', '45000');
        const parent = f.elements.categoryParent; if (parent) { parent.value = [...parent.options].find(o => o.text.includes('Электроника')).value; parent.dispatchEvent(new Event('change', { bubbles: true })); }
        const cat = f.elements.category; if (cat?.options) { cat.value = [...cat.options].find(o => o.value).value; cat.dispatchEvent(new Event('change', { bubbles: true })); }
      }, title);
      await p.evaluate(() => submitRequestEditor({ preventDefault() {}, target: document.querySelector('#modal form') }));
      await p.locator('#wishPreviewV42').waitFor();
      const asks = p.locator('.wish-ask-v164'), names = () => p.evaluate(() => [...document.querySelectorAll('.wish-ask-v164>p')].map(x => x.textContent));
      const first = await names();
      check(tag + ': вопросов от одного до трёх, у каждого готовые ответы', first.length >= 1 && first.length <= 3 && await p.evaluate(() => [...document.querySelectorAll('.wish-ask-v164')].every(x => x.querySelectorAll('button').length >= 3)), first);
      check(tag + ': опубликовать можно и без ответов', await p.locator('#wishPreviewV42 [data-on-click^="confirmWishV42"]').isEnabled());
      check(tag + ': кнопки ответов не ниже 44 px', await p.evaluate(() => [...document.querySelectorAll('.wish-ask-v164 button')].every(b => b.getBoundingClientRect().height >= 43.5)));
      if (!quiet) {
        await shot(p, 'questions');
        await asks.locator('button', { hasText: 'Б/у' }).click();
        check(tag + ': отвеченный вопрос исчез, новый не появился', JSON.stringify(await names()) === JSON.stringify(first.filter(x => x !== 'Состояние?')), await names());
        check(tag + ': фокус — на следующем вопросе', await p.evaluate(() => document.activeElement?.dataset.action === 'wish-answer-v164'));
        await asks.locator('button', { hasText: 'Неделя' }).click();
        check(tag + ': ответы записаны в поля желания', await p.evaluate(() => { const f = document.querySelector('#modal form'), d = Math.round((Date.parse(f.elements.detail_deadline.value) - Date.now()) / 864e5); return f.elements.detail_condition.value === 'Б/у' && d >= 5 && d <= 7; }));
      }
      await p.locator('#wishPreviewV42 [data-on-click^="confirmWishV42"]').click();
      await p.waitForFunction(t => requests.some(r => r.title === t), title, { timeout: 20000 });
      await S.settle(p, 5000, 500);
      const id = S.admin(`select id from public.requests where title = ${q(title)}`).trim();
      const row = S.admin(`select (select count(*) from gimmi_points.wishes where request_id = ${q(id)}) || ':' || (select count(*) from public.notifications where recipient_id = ${q(seller.id)} and request_id = ${q(id)} and title = 'Желание по твоей табличке')`).trim();
      check(tag + (quiet ? ': магазину ничего не ушло' : ': желание отмечено, магазин получил уведомление'), row === (quiet ? '0:0' : '1:1'), row);
      if (!quiet) check(tag + ': в описании желания есть ответы', /Б\/у/.test(S.admin(`select description from public.requests where id = ${q(id)}`)));
      check(tag + ': код больше не хранится', await p.evaluate(() => localStorage.getItem('gimmi_point_v164')) === null);
      check(tag + ': без ошибок', errors.length === 0, errors); await st.ctx.close();
    }
    { // Счёт у продавца
      const { st, p } = await open(seller);
      await p.evaluate(() => openPointSigns()); await p.locator('canvas.point-sign-v164').waitFor({ timeout: 15000 });
      check('продавец видит число желаний', /Желаний по табличке: 1/.test(await p.locator('#pointSignsV164').innerText())); await st.ctx.close();
    }
  } catch (e) { failed++; console.log('FAIL сценарий прерван: ' + (e.stack || e)); }
  finally { await browser.close(); server.close(); }
  console.log(failed ? `points_v164: не пройдено ${failed}` : 'points_v164: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
