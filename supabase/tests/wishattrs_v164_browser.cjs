// ГИММИ 164.3.71 (аудит, п. 091): марка, модель и срок покупки желания — поле attributes. Проверяется: строки сайта несут поле,
// фильтры, значки, срок и подсказки читают его, правка описания через форму его не ломает, запись без поля (прежний кэш) работает.
// Только закрытый стенд (stand.cjs).
const pw = require('playwright'), S = require('./stand.cjs');
const port = Number(process.env.STAND_PORT || 8965), origin = 'http://localhost:' + port + '/';
let passed = 0, failed = 0;
const check = (name, ok, extra) => { ok ? passed++ : failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(extra ?? null))); };
const ID = '00000000-0000-4000-8000-0000000091a1';

(async () => {
  const server = await S.serve(port), browser = await pw.chromium.launch(), owner = S.addUser('wa-owner');
  S.admin(`set session_replication_role = replica; insert into public.requests (id, buyer_id, title, description, category, city, budget, created_at, expires_at, status) values
    ('${ID}', '${owner.id}', 'Нужен телефон', E'Срок покупки: На этой неделе\\nДата выбора срока: ' || (now() at time zone 'Asia/Yekaterinburg')::date || E'\\nБренд / марка: Apple\\nМодель: iPhone 15\\n\\nЖелательно чёрный', 'Телефоны и аксессуары', 'Екатеринбург', 50000, now(), now() + interval '30 days', 'open'); set session_replication_role = origin`);
  const saved = () => JSON.parse(S.admin(`select attributes from public.requests where id = '${ID}'`));
  const start = async who => {
    const st = await S.openBrowser(browser, { origin, startAs: who }), p = await st.ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
    await p.goto(origin, { waitUntil: 'load' });
    await p.waitForFunction(([id, w]) => typeof requests !== 'undefined' && requests.some(r => r.id === id) && (!w || !!user), [ID, !!who], { timeout: 30000 });
    return { st, p, errors };
  };
  const read = (p, patch) => p.evaluate(([id, patch]) => {
    const r = { ...requests.find(x => x.id === id), ...patch }, a = gimmiCore.wishAttrs(r);
    return { own: !!requests.find(x => x.id === id).attributes, a, apple: brandMatchesRequest(r, 'Apple'), samsung: brandMatchesRequest(r, 'Samsung'), m15: modelMatchesRequest(r, 'iPhone 15', 'Apple'), m14: modelMatchesRequest(r, 'iPhone 14', 'Apple'),
      badge: /Apple/.test(requestBrandBadge(r)), due: purchaseEndV149(r), urgent: urgentV149(r), timing: timingMarkupV41(r) };
  }, [ID, patch || {}]);
  const good = x => x.a.brand === 'Apple' && x.a.model === 'iPhone 15' && x.apple && !x.samsung && x.m15 && !x.m14 && x.badge && /^\d{4}-\d\d-\d\d$/.test(x.due) && x.urgent && /Покупка до/.test(x.timing);
  try {
    { // 1. Гость: главная и каталог.
      const { st, p, errors } = await start(null);
      const row = await read(p); check('гость: строка желания несёт поле, фильтры и срок по нему верны', row.own && good(row), row);
      const bare = await read(p, { description: 'Текст без строк формы' }); check('читается поле, а не текст описания', good(bare), bare);
      const old = await read(p, { attributes: undefined }); check('запись без поля (данные прежней версии) распознаётся', good(old), old);
      const none = await read(p, { attributes: undefined, description: '' }); check('без данных — пусто, без ошибок', !none.a.brand && !none.badge && none.due === '' && none.timing === '', none);
      const rows = await p.evaluate(async id => { const { data, error } = await db.rpc('gimi_catalog_v138', { p_filter: { product: { brands: ['apple'], model: '', details: {} } } }); return error ? error.message : JSON.stringify(data).includes(id); }, ID);
      check('каталог находит желание по марке', rows === true, rows);
      check('гость: без ошибок', errors.length === 0, errors); await st.ctx.close();
    }
    { // 2. Автор меняет свободный текст через форму.
      const { st, p, errors } = await start(owner);
      await p.evaluate(id => openRequestEditor(id), ID);
      await p.waitForSelector('#modal form [name=description]', { state: 'attached' });
      const form = await p.evaluate(() => { const e = document.querySelector('#modal form').elements; return { brand: e.detail_brand?.value, model: e.detail_model?.value, timing: e.purchase_timing?.value, text: e.description.value }; });
      check('форма правки: марка, модель и срок — в своих полях, в описании только свой текст', form.brand === 'Apple' && form.model === 'iPhone 15' && form.timing === 'На этой неделе' && form.text === 'Желательно чёрный', form);
      await p.evaluate(() => { const e = document.querySelector('#modal form').elements; e.description.value = 'Цвет любой, коробка не нужна'; e.description.dispatchEvent(new Event('input', { bubbles: true })); });
      await p.evaluate(() => document.querySelector('#modal form').requestSubmit());
      await p.waitForFunction(id => /Цвет любой/.test(requests.find(r => r.id === id)?.description || ''), ID, { timeout: 15000 });
      // После сохранения сайт сам открывает карточку желания — следующую правку начинаем из неё.
      await p.waitForFunction(() => { const m = document.getElementById('modal'); return !m.querySelector('[name=detail_brand]') && /Цвет любой/.test(m.textContent); }, null, { timeout: 15000 });
      const db = saved(); check('после правки описания поле в базе цело', db.brand === 'Apple' && db.model === 'iPhone 15' && db.timing === 'На этой неделе', db);
      const row = await read(p); check('и на странице фильтры находят желание', row.own && good(row), row);
      await p.evaluate(id => openRequestEditor(id), ID);
      await p.waitForFunction(() => document.querySelector('#modal form')?.elements.description?.value === 'Цвет любой, коробка не нужна');
      await p.evaluate(() => { const e = document.querySelector('#modal form').elements; e.detail_model.value = 'iPhone 14'; e.detail_model.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#modal form').requestSubmit(); });
      await p.waitForFunction(id => gimmiCore.wishAttrs(requests.find(r => r.id === id)).model === 'iPhone 14', ID, { timeout: 15000 });
      check('смена модели в форме меняет поле', saved().model === 'iPhone 14', saved());
      check('автор: без ошибок', errors.length === 0, errors); await st.ctx.close();
    }
  } catch (e) { failed++; console.log('FAIL', e.message.slice(0, 400)); }
  await browser.close(); server.close?.();
  console.log(failed ? `wishattrs_v164: не пройдено ${failed}` : `wishattrs_v164: все проверки пройдены (${passed})`);
  process.exit(failed ? 1 : 0);
})();
