// ГИММИ 145: корпоративные желания — сквозной путь в браузере на настоящем проекте.
// Компания публикует заказ → продавец «для юрлиц» получает уведомление → два отклика → сравнение и CSV.
// Нужны адрес сайта и три отдельных тестовых аккаунта (покупатель, продавец 1, продавец 2), без двухфакторной защиты:
//   GIMI_BASE=https://kraftka98.github.io/-/ GIMI_CORP_USERS='почта1:пароль1,почта2:пароль2,почта3:пароль3' node supabase/tests/corp_v145_browser.cjs
// Тест создаёт одно желание «Тест v145 …» и два отклика. В конце желание закрывает сам автор; строки удаляются вместе с аккаунтами.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const base = process.env.GIMI_BASE, users = (process.env.GIMI_CORP_USERS || '').split(',').map(x => { const i = x.indexOf(':'); return { email: x.slice(0, i), password: x.slice(i + 1) }; });
if (!base || users.length !== 3 || !users[2].password) { console.log('skip: задайте GIMI_BASE и GIMI_CORP_USERS (три аккаунта)'); process.exit(0); }
let passed = 0; const ok = (name, cond) => { assert(cond, name); passed++; console.log('ok ' + name); };
const TITLE = 'Тест v145: 50 подарочных наборов до 25 декабря', CITY = 'Екатеринбург', INN = '7707083893';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'corp145-'));
const svgGood = path.join(tmp, 'logo.svg'), svgBad = path.join(tmp, 'bad.svg'), pdf = path.join(tmp, 'tz.pdf'), kp = path.join(tmp, 'kp.pdf');
fs.writeFileSync(svgGood, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#2f4a3a"/></svg>');
fs.writeFileSync(svgBad, '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>');
for (const f of [pdf, kp]) fs.writeFileSync(f, '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const needBy = (() => { const d = new Date(Date.now() + 12 * 86400000 + 5 * 3600000); return d.toISOString().slice(0, 10); })();

(async () => {
  const browser = await chromium.launch(), errors = [];
  const shot = (page, name) => process.env.GIMI_SHOTS ? page.screenshot({ path: process.env.GIMI_SHOTS + '/' + name + '.png', fullPage: true }) : null;
  async function session(who, viewport = { width: 420, height: 900 }) {
    const context = await browser.newContext({ viewport, acceptDownloads: true }), page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof db !== 'undefined' && !!db && typeof openCorpWishV145 === 'function', null, { timeout: 30000 });
    if (who) {
      await page.evaluate(() => openAuth());
      await page.locator('#modal [data-auth-tab-v77="login"]').click({ timeout: 2000 }).catch(() => {});
      await page.locator('#modal input[type=email]:visible').first().fill(who.email);
      await page.locator('#modal input[type=password]:visible').first().fill(who.password);
      await page.locator('#modal input[type=password]:visible').first().press('Enter');
      await page.waitForFunction(() => typeof user !== 'undefined' && !!user && typeof profile !== 'undefined' && !!profile, null, { timeout: 20000 });
      await page.waitForTimeout(1500);
    }
    return page;
  }
  const rpc = (page, fn, args) => page.evaluate(async ([fn, args]) => { const r = await db.rpc(fn, args); return { data: r.data, error: r.error?.message || null }; }, [fn, args]);
  // Ожидание на стороне теста: условие проверяется раз в секунду, пока не выполнится.
  const until = async (what, fn, ms = 45000, page = null) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 1000)); } throw Error('не дождались: ' + what + (page ? ' — на экране: ' + await page.evaluate(() => (document.getElementById('toast')?.textContent || '') + ' | ' + (document.querySelector('#modal [role=alert]')?.textContent || '')) : '')); };
  const corpOf = async (page, id) => (await rpc(page, 'gimi_corp_list_v145', { p_ids: [id] })).data?.[0] || null;

  /* ── Продавец 1 заранее отмечает «Работаю с юрлицами» и подписывается на категорию ── */
  const s1 = await session(users[1]);
  await s1.evaluate(() => { navigate('profile'); openProfileSettingsV36(); });
  await s1.locator('#modal [data-corp-seller-v145]').click();
  await s1.waitForSelector('#corpSellerV145[aria-busy=false]');
  await s1.locator('[data-corp-seller-form-v145] [name=enabled]').check();
  await s1.locator('[data-corp-seller-form-v145] [name=vat]').selectOption('with');
  await s1.locator('[data-corp-seller-form-v145] [type=submit]').click();
  await until('настройка продавца сохранена', async () => (await rpc(s1, 'gimi_corp_profile_v145', { p_action: 'get', p_data: {} })).data?.seller?.enabled === true);
  ok('продавец отметил «Работаю с юрлицами» и НДС в настройках профиля', (await rpc(s1, 'gimi_corp_profile_v145', { p_action: 'get', p_data: {} })).data.seller.vat === 'with');
  await shot(s1, 'seller-b2b');

  /* ── Покупатель: форма по ссылке ?business=1 ── */
  const buyer = await session(users[0]);
  await buyer.goto(base + '?business=1', { waitUntil: 'domcontentloaded' });
  await buyer.waitForSelector('#modal [name=corp_on]', { timeout: 30000 });
  ok('ссылка ?business=1 открывает форму с включённым «Покупаю для компании»', await buyer.locator('#modal [name=corp_on]').isChecked() && !buyer.url().includes('business='));
  const form = buyer.locator('#modal form');
  await form.locator('[name=title]').fill(TITLE);
  const category = await buyer.evaluate(() => { const s = document.querySelector('#modal [name=categoryParent]'), o = [...s.options].find(o => /подар/i.test(o.value)) || [...s.options].find(o => o.value === 'Другое') || s.options[1]; s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return o.value; });
  await buyer.waitForTimeout(300);
  await buyer.evaluate(() => { const s = document.querySelector('#modal [name=categoryChild]'); if (s && !s.disabled && s.options.length > 1 && !s.value) { s.value = s.options[1].value; s.dispatchEvent(new Event('change', { bubbles: true })); } });
  await form.locator('[name=description]').fill('Нужны новогодние подарочные наборы для сотрудников: чай, сладости, открытка. Тестовая запись, будет удалена.');
  const wishCategory = await buyer.evaluate(() => document.querySelector('#modal [name=category]').value);
  // Продавец 1 подписан на эту категорию (любой город) — как обычный продавец, настроивший подбор.
  await s1.evaluate(async cat => { await db.from('seller_subscriptions').delete().eq('seller_id', user.id); const r = await db.from('seller_subscriptions').insert({ seller_id: user.id, category: cat, city: '' }); if (r.error) throw Error(r.error.message); }, wishCategory);
  await shot(buyer, 'form-step1');
  await form.locator('.publication-step-v59').nth(0).locator('.wizard-actions-v59 button').last().click();
  await form.locator('[name=corp_qty]').waitFor({ state: 'visible', timeout: 10000 });
  ok('в режиме компании обычные поля бюджета и количества скрыты', !(await form.locator('[name=budget]').isVisible()));
  await form.locator('[name=city]').fill(CITY);
  await form.locator('[name=corp_qty]').fill('50');
  await form.locator('[name=corp_amount]').fill('1500');
  ok('бюджет за штуку: итог посчитан подсказкой', (await form.locator('[data-corp-sum-v145]').innerText()).replace(/\s/g, '').includes('Итогоза50шт.:75000'));
  await form.locator('[name=corp_mode][value=total]').check(); await form.locator('[name=corp_amount]').fill('75000');
  ok('бюджет на весь заказ: цена за штуку посчитана подсказкой', (await form.locator('[data-corp-sum-v145]').innerText()).replace(/\s/g, '').includes('1500'));
  await form.locator('[name=corp_by]').fill(needBy);
  await form.locator('[name=corp_invoice]').check(); await form.locator('[name=corp_vat][value=with]').check(); await form.locator('[name=corp_upd]').check();
  await form.locator('[name=corp_logo]').check(); await form.locator('[name=corp_pack]').check();
  await form.locator('[name=corp_inn]').fill('7707083894');
  ok('ИНН с неверной контрольной цифрой подсвечивается', (await form.locator('[data-corp-inn-note-v145]').innerText()).includes('Проверь ИНН'));
  await form.locator('[name=corp_inn]').fill(INN);
  await form.locator('[name=corp_company]').fill('ООО «Тест-ГИММИ»'); await form.locator('[name=corp_hide]').check();
  await form.locator('[name=corp_contact]').fill('Анна Тестова'); await form.locator('[name=corp_role]').fill('Офис-менеджер');
  await form.locator('[data-corp-files-v145]').setInputFiles([svgBad]);
  await buyer.waitForTimeout(400);
  ok('SVG со скриптом не принимается', await form.locator('[data-corp-file-list-v145] li').count() === 0);
  await form.locator('[data-corp-files-v145]').setInputFiles([pdf, svgGood]);
  await buyer.waitForFunction(() => document.querySelectorAll('#modal [data-corp-file-list-v145] li').length === 2);
  ok('PDF и безопасный SVG приложены', true);
  await shot(buyer, 'form-step2');
  await form.locator('.publication-step-v59').nth(1).locator('.wizard-actions-v59 [type=submit]').click();
  await buyer.waitForSelector('#wishPreviewV42', { timeout: 20000 });
  ok('в предпросмотре есть строка корпоративного заказа', (await buyer.locator('#wishPreviewV42 .corp-preview-v145').innerText()).includes('50 шт.'));
  await shot(buyer, 'preview');
  await buyer.locator('#wishPreviewV42 button', { hasText: /Опубликовать|Всё верно|Подтвер/ }).first().click();
  const id = await until('желание опубликовано', () => buyer.evaluate(async title => (await db.from('requests').select('id').eq('buyer_id', user.id).eq('title', title).gte('created_at', new Date(Date.now() - 120000).toISOString()).order('created_at', { ascending: false }).limit(1)).data?.[0]?.id || null, TITLE), 45000, buyer);
  const own = await until('сведения компании сохранены', () => corpOf(buyer, id));
  ok('корпоративное желание создано: количество, срок, документы', own.quantity === 50 && own.need_by === needBy && own.need_invoice && own.vat === 'with' && own.need_upd && own.need_logo && own.need_pack);
  ok('автор видит ИНН, контакт и оба вложения', own.full === true && own.inn === INN && own.contact_name === 'Анна Тестова' && own.contact_role === 'Офис-менеджер' && own.files.length === 2 && own.company === 'ООО «Тест-ГИММИ»');
  const row = (await buyer.evaluate(async id => (await db.from('requests').select('budget,quantity,status').eq('id', id).single()).data, id));
  // Количество в самом желании ведётся только для товарных категорий (до 10 000); для остальных оно хранится в сведениях заказа.
  ok('в самом желании: общий бюджет 75 000 ₽, количество ' + row.quantity, Number(row.budget) === 75000 && [1, 50].includes(Number(row.quantity)) && row.status === 'open');
  ok('в описание не попала приписка «Бюджет указан за штуку»', !(await buyer.evaluate(async id => (await db.from('requests').select('description').eq('id', id).single()).data.description, id)).includes('Бюджет указан'));
  ok('данные компании сохранились в профиле', (await rpc(buyer, 'gimi_corp_profile_v145', { p_action: 'get', p_data: {} })).data.company.inn === INN);

  /* ── Посторонние: гость и продавец без отклика ── */
  const guest = await session(null, { width: 1280, height: 900 });
  const seen = await corpOf(guest, id);
  ok('гость видит пометку, количество и срок, но не ИНН, контакт, вложения и скрытое название', seen && seen.quantity === 50 && seen.company === null && seen.company_hidden === true && !seen.full && !('inn' in seen && seen.inn) && !seen.contact_name && !(seen.files || []).length);
  ok('гость не может прочитать таблицы напрямую', await guest.evaluate(async () => { const r = await db.schema('gimi_v145_private').from('corp_requests').select('*'); return !!r.error || !(r.data || []).length; }));
  await guest.evaluate(() => navigate('catalog')); await guest.waitForSelector('#corpFilterV145');
  await guest.waitForSelector(`#catalog [data-wish-id="${id}"] [data-corp-card-v145]`, { timeout: 20000 });
  ok('в ленте — «Корпоративный заказ · 50 шт.», срок, цена за штуку и значки документов', await guest.evaluate(id => { const t = document.querySelector(`#catalog [data-wish-id="${id}"] [data-corp-card-v145]`).textContent; return t.includes('Корпоративный заказ · 50 шт.') && t.includes('Счёт') && t.includes('С НДС') && t.includes('УПД') && t.includes('за шт.'); }, id));
  await shot(guest, 'catalog-desktop');
  /* 157.11 · CL2-UX-05: «Кто покупает» — в окне «Фильтры» */
  await guest.evaluate(() => openCatalogFiltersV2321());
  await guest.locator('[data-corp-filter-v145="private"]').click(); await guest.waitForTimeout(300);
  ok('фильтр «Только частные» убирает корпоративные', await guest.locator(`#catalog [data-wish-id="${id}"]`).count() === 0);
  await guest.locator('[data-corp-filter-v145="corp"]').click(); await guest.waitForTimeout(600);
  ok('фильтр «Только корпоративные» оставляет только их', await guest.locator(`#catalog [data-wish-id="${id}"]`).count() === 1 && await guest.evaluate(() => [...document.querySelectorAll('#catalogRequests [data-wish-id]')].every(c => c.querySelector('[data-corp-card-v145]'))));
  await guest.locator('[data-corp-filter-v145=""]').click();
  await guest.evaluate(() => closeCatalogFiltersV2321());
  const s2 = await session(users[2]);
  const before = await corpOf(s2, id);
  ok('продавец без отклика не видит ИНН, контакт и вложения', !before.full && !before.inn && !before.contact_name && !(before.files || []).length && before.company === null);
  ok('чужие вложения нельзя скачать до отклика', await s2.evaluate(async p => !!(await db.storage.from('gimi-corp-files-v145').createSignedUrl(p, 60)).error, own.files[0].path));

  /* ── Продавец 1: уведомление, вкладка «Корпоративные заказы», расширенный отклик ── */
  const note = await s1.evaluate(async id => (await db.from('notifications').select('title,body').eq('request_id', id).eq('recipient_id', user.id)).data, id);
  ok('продавец «для юрлиц» получил отдельное уведомление о корпоративном заказе', note.some(n => n.title.includes('Корпоративный заказ') && n.body.includes('50')));
  ok('продавец без отметки «Работаю с юрлицами» такого уведомления не получил', (await s2.evaluate(async id => (await db.from('notifications').select('title').eq('request_id', id).eq('recipient_id', user.id)).data, id)).every(n => !n.title.includes('Корпоративный заказ')));
  await s1.evaluate(async () => { await db.from('seller_subscriptions').delete().eq('seller_id', user.id); });
  await s1.evaluate(() => openCorpOrdersV145()); await s1.waitForSelector('#corpOrdersV145[aria-busy=false]');
  ok('вкладка «Корпоративные заказы» показывает открытый заказ', (await s1.locator('#corpOrdersV145').innerText()).includes(TITLE));
  await shot(s1, 'seller-orders');
  async function respond(page, who, { unit, vat, make, delivery, sample, logo, logoPrice, pack, comment, file }) {
    await page.evaluate(id => { showRequest(id); }, id); await page.waitForSelector('#requestOffers');
    await page.evaluate(id => openOffer(id), id);
    await page.waitForSelector('#modal [data-corp-offer-form-v145]', { timeout: 15000 });
    const f = page.locator('#modal form');
    assert.equal(await f.locator('[name=offer_unit]').inputValue(), 'piece', who + ': цена указывается за штуку');
    await f.locator('[name=price]').fill(String(unit));
    assert.ok((await f.locator('[data-unit-total-v122]').innerText()).replace(/\s/g, '').includes('Итогоза50шт.:' + unit * 50), who + ': итог за 50 шт. считается сам');
    await f.locator(`[name=corp_ovat][value=${vat}]`).check();
    await f.locator('[name=corp_make]').fill(String(make)); await f.locator('[name=corp_delivery]').fill(String(delivery));
    if (sample) await f.locator('[name=corp_sample]').check();
    if (logo) { await f.locator('[name=corp_ologo]').check(); await f.locator('[name=corp_logo_price]').fill(String(logoPrice)); }
    if (pack) await f.locator('[name=corp_opack]').check();
    await f.locator('[name=corp_comment]').fill(comment);
    if (file) await f.locator('[name=corp_kp]').setInputFiles(file);
    // Остальные обязательные поля обычной формы отклика
    await page.evaluate(() => { const f = document.querySelector('#modal form'); for (const el of f.elements) { if (!el.required || el.value || el.type === 'radio' || el.type === 'checkbox' || el.type === 'file' || el.disabled) continue; if (el.tagName === 'SELECT') el.value = [...el.options].find(o => o.value)?.value || ''; else el.value = el.type === 'number' ? '1' : 'Тестовый отклик v145: подарочные наборы в наличии'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } for (const box of f.querySelectorAll('input[type=checkbox][required]')) if (!box.checked) box.click(); });
    await shot(page, 'offer-form-' + who);
    if (process.env.GIMI_DEBUG) page.on('response', async r => { if (/offers|gimi_corp_offer|gimi_offer_send|storage\/v1\/object\/gimi/.test(r.url())) console.log('RES', r.request().method(), r.status(), r.url().slice(44, 110), (await r.text().catch(() => '')).slice(0, 80)); });
    await f.locator('[type=submit]').last().click();
    await until(who + ': условия для компании сохранены', () => page.evaluate(async id => (async r => (r.data || []).some(x => (offers.find(o => o.id === x.offer_id) || {}).seller_id === user.id) || (r.data || []).length > 0)(await db.rpc('gimi_corp_offers_v145', { p_request: id })), id), 60000, page);
  }
  await respond(s1, 's1', { unit: 1600, vat: 'with', make: 5, delivery: 2, sample: true, logo: true, logoPrice: 3000, pack: true, comment: 'Оплата по счёту, 100% предоплата', file: kp });
  ok('продавец 1 отправил отклик с условиями для компании и коммерческим предложением', true);
  const after = await corpOf(s1, id);
  ok('после отклика продавец видит ИНН, контакт, название и вложения', after.full === true && after.inn === INN && after.contact_name === 'Анна Тестова' && after.company === 'ООО «Тест-ГИММИ»' && after.files.length === 2);
  const signed = await s1.evaluate(async p => (await db.storage.from('gimi-corp-files-v145').createSignedUrl(p, 60, { download: 'logo.svg' })).data?.signedUrl || null, after.files.find(f => f.name.endsWith('.svg')).path);
  const got = signed ? await fetch(signed) : null;
  ok('после отклика вложение отдаётся по временной ссылке и только как файл для скачивания', !!got && got.ok && /attachment/i.test(got.headers.get('content-disposition') || ''));
  ok('продавец 2 по-прежнему не видит закрытые сведения', !(await corpOf(s2, id)).full);
  await respond(s2, 's2', { unit: 1400, vat: 'without', make: 10, delivery: 4, sample: false, logo: false, pack: true, comment: 'Работаем без НДС (УСН)' });
  ok('продавец 2 отправил отклик', true);
  ok('продавец видит только свои условия, чужие — нет', (await rpc(s2, 'gimi_corp_offers_v145', { p_request: id })).data.length === 1);

  /* ── Покупатель: сравнение для компании и CSV ── */
  await buyer.evaluate(() => refreshAll()); await buyer.waitForTimeout(1500);
  await buyer.evaluate(id => showRequest(id), id);
  await buyer.waitForSelector('#modal [data-corp-page-v145] [data-corp-compare-v145]', { timeout: 20000 });
  await buyer.waitForSelector('#requestOffers [data-corp-offer-v145]', { timeout: 20000 });
  ok('на странице желания у откликов видны цена за штуку и условия', (await buyer.locator('#requestOffers [data-corp-offer-v145]').first().innerText()).includes('за шт.'));
  await shot(buyer, 'wish-page-buyer');
  await buyer.locator('#modal [data-corp-page-v145] [data-corp-compare-v145]').click();
  await buyer.waitForSelector('#corpCompareV145 table', { timeout: 20000 });
  const table = () => buyer.evaluate(() => [...document.querySelectorAll('#corpCompareV145 tbody tr')].map(tr => [...tr.children].map(td => td.textContent.replace(/\s+/g, ' ').trim())));
  const head = await buyer.evaluate(() => [...document.querySelectorAll('#corpCompareV145 thead th')].map(th => th.textContent));
  ok('таблица сравнения: все колонки', ['Цена за шт.', 'Итог', 'НДС', 'Срок', 'Логотип', 'Упаковка', 'Образец', 'Рейтинг', 'Проверенный'].every(h => head.includes(h)));
  let rows = await table();
  ok('по итогу первым идёт более дешёвый отклик (70 000 ₽, без НДС, 14 дн.)', rows.length === 2 && rows[0][2].replace(/\D/g, '') === '70000' && rows[0][3] === 'Без НДС' && rows[0][4] === '14 дн.' && rows[1][3] === 'С НДС' && rows[1][5].startsWith('да') && rows[1][7] === 'да');
  await buyer.locator('[data-corp-sort-v145=days]').click(); rows = await table();
  ok('по сроку первым идёт более быстрый отклик (7 дн.)', rows[0][4] === '7 дн.' && rows[0][2].replace(/\D/g, '') === '80000');
  await shot(buyer, 'compare');
  const [download] = await Promise.all([buyer.waitForEvent('download', { timeout: 20000 }), buyer.locator('[data-corp-csv-v145]').click()]);
  const csv = fs.readFileSync(await download.path(), 'utf8');
  ok('сравнение скачивается в CSV: ' + download.suggestedFilename(), /^gimmi-sravnenie-\d{4}-\d\d-\d\d\.csv$/.test(download.suggestedFilename()) && csv.includes('"Цена за шт., ₽"') && csv.includes('"1400";"70000";"без НДС"') && csv.includes('"1600";"80000";"с НДС"'));

  /* ── Продавец 1: статус отклика во вкладке ── */
  await s1.evaluate(() => openCorpOrdersV145()); await s1.waitForSelector('#corpOrdersV145[aria-busy=false]');
  ok('во вкладке продавца отклик со статусом', /Мой отклик/.test(await s1.locator('#corpOrdersV145').innerText()));

  ok('ошибок выполнения на страницах нет', errors.length === 0 || (console.log(errors), false));
  console.log(JSON.stringify({ request: id, category: wishCategory, notifications: note.map(n => n.title + ' — ' + n.body) }));
  console.log(`\nпройдено: ${passed}`);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
