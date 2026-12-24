// ГИММИ 164.3.90 (аудит, пп. 279, 290, 292) на закрытом стенде, Chromium:
//  · переключатели выключены — на экранах ничего не меняется и файлы функций не скачиваются;
//  · «Подходит тебе»: специализация, причины, отключение; Telegram: привязка и отключение (бот — вызовом функции базы);
//  · «Заполнить по фото»: согласие, снимок уменьшен и без геометки, подсказка вставляется только по кнопке. Модель — заглушка.
// Запуск: STAND_DB=gimi_ci node supabase/tests/assistants_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 8767), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows');
const until = (page, fn, arg, timeout = 12000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shot = async (page, name) => { if (process.env.SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const flags = on => admin(`update gimmi_v156_private.flags set enabled = ${on}, needs_edition = ${!on} where key in ('match_feed','messenger_notify','photo_draft')`);
const FILES = /(match-feed|messenger|photo-draft)-v164/;
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const JPEG = page => page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d'); g.fillStyle = '#446'; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#ddd'; g.fillRect(400, 300, 800, 600); return c.toDataURL('image/jpeg', 0.9).split(',')[1]; });
const withGps = b64 => { const b = Buffer.from(b64, 'base64'), note = Buffer.from('Exif\0\0GPS 56.8389 60.6057'); return Buffer.concat([b.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, note.length + 2]), note, b.subarray(2)]); };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('as_b' + n), seller = S.addUser('as_s' + n);
    admin(`update public.profiles set city = 'Екатеринбург' where id = ${q(seller.id)}; delete from public.requests where title like 'Проба %'`);
    for (const [t, c, g] of [['Проба: ремонт iPhone 13, разбит экран', 'Электроника', 'Екатеринбург'], ['Проба: диван угловой', 'Мебель', 'Казань'], ['Проба: замена экрана ноутбука', 'Электроника', 'Казань']]) { calm(); S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q(t)}, '', ${q(c)}, ${q(g)}, 5000)`); }

    flags(false);
    { // ── выключено ──
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller }), page = await st.open(''), got = [];
      page.on('request', r => { if (FILES.test(r.url()) || /gimmi_(match|messenger|seller_about)/.test(r.url())) got.push(r.url()); });
      await page.waitForFunction(() => !!user && !!profile);
      await page.evaluate(() => openSellerMatches()); await S.settle(page, 2000, 300);
      check('выключено: в кабинете продавца — прежний вид', await page.evaluate(() => !document.getElementById('matchFeedV164') && getComputedStyle(document.querySelector('.seller-ai-v159')).display !== 'none'));
      await page.evaluate(() => openNotifications()); await S.settle(page, 2000, 300);
      check('выключено: в уведомлениях нет строки Telegram', await page.evaluate(() => !!document.getElementById('pushRowV67') && !document.getElementById('messengerRowV164')));
      await page.evaluate(() => { closeModal(); openRequestEditor(); });
      await page.setInputFiles('.overlay.show input[data-request-photos]', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await JPEG(page), 'base64') });
      await S.settle(page, 1500, 300);
      check('выключено: в форме желания нет «Заполнить по фото»', await page.evaluate(() => requestEditorState.files.length === 1 && !document.getElementById('photoDraftV164')));
      check('выключено: файлы функций и их запросы не уходят', !got.length, got);
      check('выключено: ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
      await st.close?.();
    }

    flags(true);
    admin(`update gimmi_messenger.settings set bot = 'gimmi_test_bot'`);
    for (const desktop of [false, true]) {
      const tag = desktop ? 'компьютер' : 'телефон', st = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller, desktop }), page = await st.open('');
      page.setDefaultTimeout(10000);
      admin(`delete from gimmi_match.sellers; delete from gimmi_messenger.links; delete from gimmi_messenger.codes`);
      await page.waitForFunction(() => !!user && !!profile);

      // ── 279 ──
      await page.evaluate(() => { localStorage.setItem(specStorageKey(), 'Ремонт айфонов и ноутбуков, замена экранов'); return openSellerMatches(); });
      check(`${tag}: без специализации — поле, прежний текст с устройства подставлен`, await until(page, () => document.getElementById('matchAboutV164')?.value === 'Ремонт айфонов и ноутбуков, замена экранов'));
      check(`${tag}: ручная проверка с ИИ скрыта`, await page.evaluate(() => getComputedStyle(document.querySelector('.seller-ai-v159')).display === 'none'));
      await page.fill('#matchAboutV164', 'мало'); await page.click('#matchFeedV164 [type=submit]');
      check(`${tag}: слишком коротко — подсказка, поле на месте`, await until(page, () => /Опиши подробнее/.test($('toast').textContent) && !!document.getElementById('matchAboutV164')));
      await page.fill('#matchAboutV164', 'Ремонт айфонов и ноутбуков, замена экранов'); await page.click('#matchFeedV164 [type=submit]');
      await until(page, () => document.querySelectorAll('.match-feed-item-v164').length);
      const list = await page.evaluate(() => [...document.querySelectorAll('.match-feed-item-v164')].map(x => x.innerText.replace(/\s+/g, ' ')));
      check(`${tag}: показаны два подходящих, диван — нет`, list.length === 2 && list[0].includes('ремонт iPhone 13') && list[1].includes('замена экрана ноутбука'), list);
      check(`${tag}: после сохранения список виден целиком`, await until(page, () => { const b = document.getElementById('matchFeedV164').getBoundingClientRect(); return b.top >= document.querySelector('header').getBoundingClientRect().bottom - 1 && b.bottom <= innerHeight; }, null, 4000), await page.evaluate(() => [document.getElementById('matchFeedV164').getBoundingClientRect(), document.querySelector('header').getBoundingClientRect().bottom, innerHeight]));
      check(`${tag}: причина — слова целиком и свой город`, /Совпало: .*ремонт/.test(list[0]) && /iphone/.test(list[0]) && list[0].includes('Твой город') && !list[1].includes('Твой город'), list);
      check(`${tag}: специализация хранится в аккаунте, не на устройстве`, await page.evaluate(() => !localStorage.getItem(specStorageKey())) && admin('select count(*) from gimmi_match.sellers') === '1');
      check(`${tag}: по ширине помещается`, await fits(page));
      await shot(page, 'match-' + (desktop ? 'desktop' : 'phone'));
      await page.click('.match-feed-item-v164 .match-title-v159');
      check(`${tag}: желание открывается`, await until(page, () => /ремонт iPhone 13/.test(document.querySelector('.overlay.show #modal')?.innerText || '')));
      // Сразу после желания — уведомления: отложенная кнопка «Хочу такое же» не должна попасть в чужое окно.
      await page.evaluate(id => { closeModal(); showRequest(id); closeModal(); openNotifications(); }, admin(`select id from public.requests where title like 'Проба: диван%'`));
      await S.settle(page, 4000, 900);
      check(`${tag}: кнопка из закрытого желания в окно уведомлений не попадает`, await page.evaluate(() => !document.querySelector('#modal [data-same-box-v108]') && !!document.getElementById('pushRowV67')));
      await page.evaluate(() => closeModal());
      await page.click('[data-action="match-about-edit"]'); await page.fill('#matchAboutV164', ''); await page.click('#matchFeedV164 [type=submit]');
      check(`${tag}: пустое поле отключает подбор и стирает описание`, await until(page, () => /Подбор отключён/.test(document.getElementById('matchFeedV164').innerText)) && admin('select count(*) from gimmi_match.sellers') === '0');

      // ── 290 ──
      await page.evaluate(() => openNotifications());
      await page.waitForSelector('#pushRowV67', { state: 'attached' });
      await page.evaluate(() => { document.querySelector('.notice-settings-v158').open = true; });
      await page.click('[data-action="messenger-link"]');
      await page.waitForSelector('#messengerRowV164 a');
      const link = await page.getAttribute('#messengerRowV164 a', 'href');
      check(`${tag}: ссылка на бота с одноразовым кодом, без сведений о человеке`, /^https:\/\/t\.me\/gimmi_test_bot\?start=[0-9a-f]{32}$/.test(link), link);
      await page.click('[data-action="messenger-check"]');
      check(`${tag}: пока «Старт» не нажат — так и сказано`, await until(page, () => /Пока не подключено/.test($('toast').textContent)) && await page.locator('#messengerRowV164 a').count() === 1);
      admin(`select public.gimmi_messenger_hook((select hook_secret from gimmi_messenger.settings), 'link', ${q(JSON.stringify({ chat: '777', code: link.split('=')[1] }))}::jsonb)`);
      await page.click('[data-action="messenger-check"]');
      check(`${tag}: после «Старт» — подключено`, await until(page, () => /Подключён/.test(document.getElementById('messengerRowV164')?.innerText || '')));
      check(`${tag}: окно уведомлений помещается`, await fits(page));
      await page.locator('#messengerRowV164').scrollIntoViewIfNeeded(); await shot(page, 'telegram-' + (desktop ? 'desktop' : 'phone'));
      await page.click('[data-action="messenger-off"]');
      check(`${tag}: отключается с сайта`, await until(page, () => !!document.querySelector('[data-action="messenger-link"]')) && admin('select count(*) from gimmi_messenger.links') === '0');

      // ── 292 ──
      const sent = []; let answer = { code: 'ok', title: 'Кресло офисное с сеткой', facts: [['Цвет', 'чёрный'], ['Материал', 'сетка']], sure: true, left: 9 }, status = 200;
      await st.ctx.route('**/functions/v1/gimmi-photo-draft', async r => {
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
        if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
        sent.push(JSON.parse(r.request().postData())); return r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(answer) });
      });
      await page.evaluate(() => { closeModal(); openRequestEditor(); });
      await S.settle(page, 1200, 300);
      check(`${tag}: без фото кнопки нет`, await page.evaluate(() => !document.getElementById('photoDraftV164')));
      await page.setInputFiles('.overlay.show input[data-request-photos]', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: withGps(await JPEG(page)) });
      await page.click('[data-action="photo-draft-ask"]');
      check(`${tag}: сначала согласие, снимок ещё не ушёл`, await page.evaluate(() => /уйдёт модели Яндекса/.test(document.getElementById('photoDraftV164').innerText)) && !sent.length);
      await page.locator('#photoDraftV164').scrollIntoViewIfNeeded(); await shot(page, 'photo-ask-' + (desktop ? 'desktop' : 'phone'));
      await page.click('[data-action="photo-draft-send"]');
      await page.waitForSelector('[data-action="photo-draft-use"]');
      const bytes = Buffer.from(sent[0].image, 'base64'), size = await page.evaluate(async b => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + b; await i.decode(); return [i.naturalWidth, i.naturalHeight]; }, sent[0].image);
      check(`${tag}: ушёл только уменьшенный снимок без геометки`, Object.keys(sent[0]).join() === 'image' && size.join() === '1024,768' && !bytes.includes('GPS'), size);
      check(`${tag}: до «Вставить» форма не меняется`, await page.evaluate(() => { const f = document.querySelector('.overlay.show form'); return !f.elements.title.value && !f.elements.description.value; }));
      await page.click('[data-action="photo-draft-use"]');
      const filled = await page.evaluate(() => { const f = document.querySelector('.overlay.show form'); return [f.elements.title.value, f.elements.description.value]; });
      check(`${tag}: название и приметы вставлены`, filled[0] === 'Кресло офисное с сеткой' && filled[1] === 'Цвет: чёрный. Материал: сетка', filled);
      check(`${tag}: форма помещается`, await fits(page));
      const again = async () => { await page.setInputFiles('.overlay.show input[data-request-photos]', []); await page.evaluate(() => { document.getElementById('photoDraftV164').remove(); renderRequestPhotoDraft(); }); await page.click('[data-action="photo-draft-ask"]'); await page.click('[data-action="photo-draft-send"]'); };
      await page.fill('.overlay.show form [name=title]', 'Моё название');
      await again(); await page.click('[data-action="photo-draft-use"]');
      check(`${tag}: своё название не заменяется, приметы не повторяются`, await page.evaluate(() => { const f = document.querySelector('.overlay.show form'); return f.elements.title.value === 'Моё название' && f.elements.description.value.split('чёрный').length === 2; }));
      answer = { code: 'people', left: 8 }; await again();
      check(`${tag}: человек на снимке — понятный отказ`, await until(page, () => /На снимке человек/.test(document.getElementById('photoDraftV164').innerText)));
      status = 429; answer = { error: 'На сегодня хватит: по фото можно заполнить 10 желаний в сутки' }; await again();
      check(`${tag}: предел за сутки — понятный отказ`, await until(page, () => /На сегодня хватит/.test(document.getElementById('photoDraftV164').innerText)), await page.evaluate(() => document.getElementById('photoDraftV164').innerText));
      check(`${tag}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors);
      await st.close?.();
    }
  } catch (e) { failed++; console.log('FAIL  сценарий прервался — ' + (e.stack || e)); }
  finally { flags(false); await browser.close(); server.close(); }
  console.log(`Итого: ${passed} пройдено, ${failed} не пройдено`);
  if (failed) process.exitCode = 1;
})();
