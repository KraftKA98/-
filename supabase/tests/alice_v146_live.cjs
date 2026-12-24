// Навык Алисы (v146): полный путь на живом вебхуке и сайте. Запросы — в формате Яндекс Диалогов.
// Запуск: GIMI_BASE=https://…/ GIMI_ALICE_URL=https://…/functions/v1/gimi-alice-v146/<токен> GIMI_ALICE_USERS='почта:пароль,почта:пароль' node supabase/tests/alice_v146_live.cjs
// Нужны два временных аккаунта. Тестовые желания («Тест v146 …») в конце удаляются.
const { chromium } = require('playwright');
const base = process.env.GIMI_BASE || 'http://127.0.0.1:8766/-/', hook = process.env.GIMI_ALICE_URL || '';
const users = (process.env.GIMI_ALICE_USERS || '').split(',').map(x => { const i = x.indexOf(':'); return { email: x.slice(0, i), password: x.slice(i + 1) }; });
if (!hook || users.length < 2 || !users[1].email) { console.error('Нужны GIMI_ALICE_URL и GIMI_ALICE_USERS'); process.exit(2); }
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 600))); };
const rnd = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
const until = async (what, fn, ms = 30000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 700)); } throw Error('не дождались: ' + what); };

// Устройство с Алисой: помнит session_state между репликами, как это делает Яндекс.
function device({ user = rnd(), app = rnd() } = {}) {
  let state = {}, n = 0, slow = 0;
  return { user, app, get slow() { return slow; },
    async say(command, { isNew = false, entities = [], url = hook } = {}) {
      const body = { meta: { locale: 'ru-RU', timezone: 'Europe/Moscow', client_id: 'ru.yandex.searchplugin/7.16 (none none; android 4.4.2)', interfaces: { screen: {}, account_linking: {} } },
        request: { command, original_utterance: command, type: 'SimpleUtterance', markup: { dangerous_context: false }, nlu: { tokens: command.split(' ').filter(Boolean), entities, intents: {} } },
        session: { message_id: n++, session_id: 'test-' + app.slice(0, 12), skill_id: 'test-skill-v146', user_id: app, ...(user ? { user: { user_id: user } } : {}), application: { application_id: app }, new: isNew },
        state: { session: state, user: {}, application: {} }, version: '1.0' };
      const started = Date.now(), res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      slow = Math.max(slow, Date.now() - started);
      const json = res.status === 200 ? await res.json() : null;
      if (json) state = json.session_state || {};
      return { status: res.status, json, text: json?.response?.text || '', buttons: json?.response?.buttons || [], state, end: json?.response?.end_session };
    } };
}
const codeOf = text => (/Твой код: ((?:\d ){5}\d)/.exec(text) || [])[1]?.replace(/ /g, '') || '';

(async () => {
  const browser = await chromium.launch(), errors = [];
  async function session(who) {
    const page = await (await browser.newContext({ viewport: { width: 420, height: 900 } })).newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof db !== 'undefined' && !!db && typeof openAliceV146 === 'function', null, { timeout: 30000 });
    await page.evaluate(() => openAuth());
    await page.locator('#modal [data-auth-tab-v77="login"]').click({ timeout: 2000 }).catch(() => {});
    await page.locator('#modal input[type=email]:visible').first().fill(who.email);
    await page.locator('#modal input[type=password]:visible').first().fill(who.password);
    await page.locator('#modal input[type=password]:visible').first().press('Enter');
    await page.waitForFunction(() => typeof user !== 'undefined' && !!user && typeof profile !== 'undefined' && !!profile, null, { timeout: 20000 });
    await page.waitForTimeout(1500);
    return page;
  }
  const rpc = (page, fn, args) => page.evaluate(async ([fn, args]) => { const r = await db.rpc(fn, args); return { data: r.data, error: r.error?.message || null }; }, [fn, args]);
  const TITLE = 'тест v146 зимние шины r16';

  /* ── Защита вебхука ── */
  const bare = hook.slice(0, hook.lastIndexOf('/'));
  const probe = device();
  check('вебхук без токена: 404', (await probe.say('', { url: bare })).status === 404);
  check('вебхук с чужим токеном: 404', (await probe.say('', { url: bare + '/' + 'x'.repeat(48) })).status === 404);
  check('вебхук с токеном, но не POST: 404', (await fetch(hook)).status === 404);
  const anonKey = await (async () => { const p = await (await browser.newContext()).newPage(); await p.goto(base, { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => !!window.HOCHU_CONFIG); return p.evaluate(() => [HOCHU_CONFIG.supabaseUrl, HOCHU_CONFIG.supabaseKey]); })();
  const direct = await fetch(anonKey[0] + '/rest/v1/rpc/gimi_alice_publish_v146', { method: 'POST', headers: { 'content-type': 'application/json', apikey: anonKey[1], authorization: 'Bearer ' + anonKey[1] }, body: JSON.stringify({ p_user_id: 'x'.repeat(20), p_app_id: '', p_title: 'Обход проверок', p_description: '', p_category: 'Другое', p_city: 'Москва', p_budget: 100 }) });
  check('служебные функции навыка закрыты для посетителей сайта', [401, 403, 404].includes(direct.status), direct.status);

  /* ── Новый пользователь слышит код ── */
  const alice = device();
  let r = await alice.say('', { isNew: true });
  const code = codeOf(r.text);
  check('новый пользователь: Алиса называет код и просит привязать аккаунт', r.status === 200 && /привяжите аккаунт/.test(r.text) && code.length === 6 && r.buttons.some(b => b.title === 'Открыть гими.рф'), r.text);
  r = await alice.say('хочу купить шины');
  check('до привязки желание не принимается, код тот же', codeOf(r.text) === code, r.text);

  /* ── Привязка на сайте, раздел «Алиса» ── */
  const page = await session(users[0]);
  await page.evaluate(() => navigate('profile'));
  await page.locator('#profile .profile-shortcuts [data-alice-open-v146]').click({ timeout: 15000 });
  check('в профиле есть раздел «Алиса» с подсказкой, что сказать', /Алиса, запусти навык ГИММИ/.test(await page.locator('#modal .alice-v146').innerText()));
  const wrong = code === '000000' ? '111111' : '000000';
  await page.locator('#aliceFormV146 [name=code]').fill(wrong);
  await page.locator('#aliceFormV146 button[type=submit]').click();
  await until('ответ на неверный код', async () => /не подошёл/.test(await page.locator('#aliceNoteV146').innerText()));
  check('неверный код: отказ и счётчик попыток', /Осталось попыток: \d/.test(await page.locator('#aliceNoteV146').innerText()), await page.locator('#aliceNoteV146').innerText());
  await page.locator('#aliceFormV146 [name=code]').fill(code.slice(0, 3) + ' ' + code.slice(3));
  await page.locator('#aliceFormV146 button[type=submit]').click();
  await until('привязка', async () => /Алиса привязана/.test(await page.locator('#aliceNoteV146').innerText()));
  await until('устройство в списке', async () => (await page.locator('#aliceLinksV146 .alice-link-v146').count()) === 1);
  check('верный код: устройство появилось в списке с датой и кнопкой «Отвязать»', /Аккаунт Яндекса/.test(await page.locator('#aliceLinksV146').innerText()) && /Привязано \d+ /.test(await page.locator('#aliceLinksV146').innerText()) && await page.locator('[data-alice-unlink-v146]').count() === 1);
  check('использованный код второй раз не действует', (await rpc(page, 'gimi_alice_confirm_v146', { p_code: code })).data?.ok === false);
  if (process.env.GIMI_SHOTS) await page.screenshot({ path: process.env.GIMI_SHOTS + '/alice-profile.png' });

  /* ── Желание с уточнением и подтверждением ── */
  r = await alice.say('готово');
  check('Алиса увидела привязку и предложила назвать желание', /Аккаунт привязан/.test(r.text), r.text);
  r = await alice.say('', { isNew: true });
  check('приветствие привязанного пользователя', r.text.startsWith('Привет! Что хотите найти? Например: хочу купить зимние шины R16 до 20 тысяч'), r.text);
  r = await alice.say('хочу купить ' + TITLE);
  let asked = [];
  for (let i = 0; i < 4 && r.state.step && r.state.step !== 'confirm'; i++) {
    asked.push(r.state.step);
    r = r.state.step === 'city' ? await alice.say('екатеринбург', { entities: [{ type: 'YANDEX.GEO', tokens: { start: 0, end: 1 }, value: { city: 'екатеринбург' } }] }) : r.state.step === 'budget' ? await alice.say('до 20 тысяч') : await alice.say(TITLE);
  }
  check('не хватает данных — уточняющие вопросы по одному', asked.length >= 1 && asked.includes('budget') && r.state.step === 'confirm', { asked, text: r.text });
  check('подтверждение перед публикацией', /^Публикую: тест v146 зимние шины R16, до 20 000 ₽, .+\. Верно\?$/.test(r.text), r.text);
  r = await alice.say('измени бюджет на 25');
  check('«измени бюджет на 25» правит черновик', /до 25 000 ₽/.test(r.text) && r.state.step === 'confirm', r.text);
  const before = (await page.evaluate(async () => (await db.from('requests').select('id', { count: 'exact', head: true }).eq('buyer_id', user.id)).count)) || 0;
  r = await alice.say('да');
  const open = r.buttons.find(b => b.title === 'Открыть желание'), wishId = (/[?&]wish=([0-9a-f-]{36})/.exec(open?.url || '') || [])[1];
  check('«да»: «Готово!…» и кнопка «Открыть желание» со ссылкой', r.text === 'Готово! Когда продавцы ответят, придёт уведомление.' && !!wishId, { text: r.text, buttons: r.buttons });
  const row = await page.evaluate(async id => (await db.from('requests').select('*').eq('id', id).maybeSingle()).data, wishId);
  check('желание создано от имени привязанного пользователя с названием, бюджетом и разделом', row && row.title === 'Тест v146 зимние шины R16' && Number(row.budget) === 25000 && row.category === 'Шины и диски' && row.status === 'open' && row.buyer_id === await page.evaluate(() => user.id), row);
  check('сработали правила сайта: срок актуальности и номер редакции выставлены триггерами', row && !!row.expires_at && !!row.last_confirmed_at && row.revision === 0 && row.valid_for_days === 30, row);
  const quota = await rpc(page, 'gimi_buyer_v58', { p_action: 'quota' });
  check('публикация учтена в лимите покупателя (как при публикации с сайта)', !quota.error && Number(quota.data?.used) >= 1, quota);
  const after = (await page.evaluate(async () => (await db.from('requests').select('id', { count: 'exact', head: true }).eq('buyer_id', user.id)).count)) || 0;
  check('создано ровно одно желание', after === before + 1, { before, after });
  const view = await (await browser.newContext({ viewport: { width: 420, height: 900 } })).newPage();
  await view.goto(base + '?wish=' + wishId, { waitUntil: 'domcontentloaded' });
  check('ссылка из кнопки открывает страницу желания', await until('страница желания', async () => /зимние шины R16/i.test(await view.locator('body').innerText())).then(() => true, () => false));

  /* ── Отклики ── */
  r = await alice.say('есть ли отклики');
  check('«есть ли отклики?»: желание названо, откликов пока нет', /«Тест v146 зимние шины R16» — откликов пока нет/.test(r.text) && r.buttons.some(b => b.url.includes(wishId)), r.text);
  const seller = await session(users[1]);
  const offer = await seller.evaluate(async id => { const r = await db.from('offers').insert({ request_id: id, seller_id: user.id, price: 18500, description: 'Тестовый отклик v146: шины в наличии, телефон +7 999 000-00-00' }).select('id').maybeSingle(); return { id: r.data?.id, error: r.error?.message }; }, wishId);
  if (offer.id) {
    r = await alice.say('что по моим желаниям');
    check('после отклика: «1 отклик, цена от 18 500 ₽», без телефона и имени продавца', /1 отклик, цена от 18 500 ₽/.test(r.text) && !/999|\+7|Тестовый отклик/.test(JSON.stringify(r.json)), r.text);
  } else check('отклик продавца для проверки создан', false, offer);
  r = await alice.say('помощь'); check('«помощь» отвечает и не завершает разговор', r.text.length > 50 && r.end === false);
  r = await alice.say('что ты умеешь'); check('«что ты умеешь»', /умею/.test(r.text));

  /* ── Подбор кода: 5 неверных вводов за 15 минут ── */
  const second = device({ user: '' });
  r = await second.say('', { isNew: true });
  const code2 = codeOf(r.text);
  check('устройство без входа в Яндекс получает свой код', code2.length === 6 && code2 !== code);
  let last = null; for (let i = 0; i < 5; i++) last = (await rpc(seller, 'gimi_alice_confirm_v146', { p_code: String(100000 + i) })).data;
  check('пятый неверный ввод блокирует попытки', last?.ok === false && last?.reason === 'locked', last);
  const locked = (await rpc(seller, 'gimi_alice_confirm_v146', { p_code: code2 })).data;
  check('во время блокировки даже верный код не принимается', locked?.ok === false && locked?.reason === 'locked', locked);
  const ok2 = (await rpc(page, 'gimi_alice_confirm_v146', { p_code: code2 })).data;
  check('другой пользователь тем же кодом привязывает второе устройство', ok2?.ok === true, ok2);
  await page.evaluate(() => openAliceV146());
  await until('два устройства', async () => (await page.locator('#aliceLinksV146 .alice-link-v146').count()) === 2);
  check('в списке два устройства, второе — «без входа в Яндекс»', /Устройство без входа в Яндекс/.test(await page.locator('#aliceLinksV146').innerText()));
  check('чужие привязки не видны и не удаляются', (await rpc(seller, 'gimi_alice_links_v146', {})).data?.length === 0);

  /* ── Отвязка: на сайте и голосом ── */
  const row2 = page.locator('#aliceLinksV146 .alice-link-v146', { hasText: 'без входа' });
  await row2.locator('[data-alice-unlink-v146]').click();
  await until('одно устройство', async () => (await page.locator('#aliceLinksV146 .alice-link-v146').count()) === 1);
  r = await second.say('есть ли отклики');
  check('после «Отвязать» на сайте устройство снова просит привязку', /привяжите аккаунт|не вижу привязки/.test(r.text), r.text);
  r = await alice.say('отвяжи аккаунт');
  check('«отвяжи аккаунт»: привязка удалена, разговор завершён', /Аккаунт отвязан/.test(r.text) && r.end === true, r.text);
  check('на сайте список привязок пуст', (await rpc(page, 'gimi_alice_links_v146', {})).data?.length === 0);
  r = await alice.say('хочу купить шины', { isNew: true });
  check('после отвязки публиковать нельзя — нужен новый код', /привяжите аккаунт/.test(r.text) && codeOf(r.text).length === 6 && codeOf(r.text) !== code, r.text);
  check('все ответы вебхука уложились в 3 секунды', Math.max(alice.slow, second.slow) < 3000, { alice: alice.slow, second: second.slow });

  /* ── Уборка ── */
  if (offer.id) await seller.evaluate(async id => { await db.from('offers').delete().eq('id', id); }, offer.id);
  const left = await page.evaluate(async () => { await db.from('requests').delete().eq('buyer_id', user.id).ilike('title', 'Тест v146%'); return (await db.from('requests').select('id').eq('buyer_id', user.id).ilike('title', 'Тест v146%')).data?.length; });
  console.log(left ? `  !!  тестовых желаний осталось: ${left} — удалите их вручную` : '  тестовые желания удалены');
  check('на страницах нет ошибок скриптов', errors.length === 0, errors);
  await browser.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('Сбой сценария:', e.message); process.exit(1); });
