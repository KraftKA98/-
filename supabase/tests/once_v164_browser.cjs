// Новый аудит, п. 525: повтор после оборванного ответа не создаёт вторую запись.
// Сбой: сервер запись создал, а ответ до страницы не дошёл (метро, лифт). Человек видел «Failed to fetch», нажимал ещё раз —
// и получал две регулярные покупки, два шаблона, две встречи.
// Здесь «ответ потерян» буквально: стенд выполняет запрос, а странице возвращается обрыв связи.
// 1) Форма шлёт номер отправки; на обрыв — «Не знаем, дошло ли. Нажми ещё раз — второй записи не будет», кнопка снова активна.
// 2) Повтор идёт с тем же номером, запись в базе одна, окно показывает одну запись.
// 3) После «готово» та же форма с теми же данными — уже новая отправка (новый номер).
// Формы: регулярная покупка, шаблон ответа, сохранённый поиск, встреча «Идём вместе». Остальные формы — на базе, once_v164_test.mjs.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 9411), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, who = S.addUser('g22o' + n), q = S.q;
  const count = sql => Number(S.admin(sql));
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
  const LOST = 'Не знаем, дошло ли. Нажми ещё раз — второй записи не будет.';
  try {
    const st = await S.openBrowser(browser, { origin, startAs: who });
    /* «Ответ потерян»: запрос выполнен на стенде, странице — обрыв связи. */
    const sent = []; let lose = 0;
    await st.ctx.route(/\/rest\/v1\/(rpc\/(hochu_social_v27|hochu_workspace_v25|gimi_meet_v101)$|saved_searches)/, async route => {
      const request = route.request(), url = new URL(request.url()), fn = url.pathname.split('/rpc/')[1];
      if (request.method() !== 'POST') return route.fallback();
      const body = JSON.parse(request.postData() || '{}'), action = fn ? body.p_action : 'saved_search';
      if (!['recurring_save', 'templates_save', 'create', 'saved_search'].includes(action)) return route.fallback();
      sent.push({ action, key: fn ? body.p_data?.client_key : body.name });
      if (lose <= 0) return route.fallback();
      lose--;
      try { if (fn) S.rpc(st.who, fn, body); else S.rest(st.who, 'POST', 'saved_searches', url.searchParams, body, request.headers().prefer || ''); }
      catch (error) { console.log('     стенд отказал: ' + String(error.message).slice(0, 200)); }
      return route.abort('connectionreset');
    });
    const p = await st.open(); await S.noBatch(p); await S.settle(p, 12000, 1200);
    const alertText = () => p.evaluate(() => [...document.querySelectorAll('#modal [role=alert]')].map(a => a.textContent.trim()).filter(Boolean).join(' | '));
    const toasts = () => p.evaluate(() => [...document.querySelectorAll('.toast, #toast, [data-toast]')].map(t => t.textContent.trim()).join(' | '));
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    const keys = action => sent.filter(s => s.action === action).map(s => s.key);

    /* ---------- 0. сам помощник: номер держится, пока данные те же и «готово» не было ---------- */
    const unit = await p.evaluate(() => {
      const form = document.createElement('form'), a = gimmiCore.once(form, { x: 1 }).client_key, b = gimmiCore.once(form, { x: 1 }).client_key, c = gimmiCore.once(form, { x: 2 }).client_key;
      gimmiCore.once.done(form); const d = gimmiCore.once(form, { x: 2 }).client_key;
      return { a, same: a === b, changed: c !== a, afterDone: d !== c, lost: [gimmiCore.once.lost({ code: '408' }), gimmiCore.once.lost(new TypeError('Failed to fetch')), gimmiCore.once.lost({ code: '23505', message: 'x' })] };
    });
    check('номер отправки: тот же при повторе, новый при других данных и после «готово»', uuid.test(unit.a) && unit.same && unit.changed && unit.afterDone, unit);
    check('«Не знаем, дошло ли…» — только когда ответа не было (обрыв, 20 секунд тишины), а не на отказ сервера', unit.lost[0] === LOST && unit.lost[1] === LOST && unit.lost[2] === '', unit.lost);

    /* ---------- 1. регулярная покупка ---------- */
    const recurring = () => count(`select count(*) from hochu_social_private.recurring where buyer_id=${q(who.id)}`);
    await p.evaluate(() => openRecurringPurchases());
    await p.waitForSelector('#modal form [name=next_at]', { timeout: 15000 });
    const fillRecurring = async () => {
      await p.fill('#modal [name=title]', 'Корм для кота ' + n); await p.fill('#modal [name=city]', 'Екатеринбург'); await p.fill('#modal [name=budget]', '1500');
      await p.fill('#modal [name=next_at]', '2031-03-01T10:00');
    };
    await fillRecurring(); lose = 1;
    await p.locator('#modal form button[type=submit]').click();
    await p.waitForFunction(() => /Не знаем, дошло ли/.test(document.querySelector('#modal [role=alert]')?.textContent || ''), null, { timeout: 15000 }).catch(() => null);
    check('регулярная покупка, ответ потерян: «Не знаем, дошло ли. Нажми ещё раз — второй записи не будет», кнопка снова активна',
      await alertText() === LOST && await p.locator('#modal form button[type=submit]').isEnabled() && recurring() === 1, { alert: await alertText(), db: recurring() });
    await p.locator('#modal form button[type=submit]').click();
    await p.waitForFunction(() => document.querySelectorAll('#modal .g-line-group [data-repeat-new]').length > 0, null, { timeout: 15000 }).catch(() => null);
    const k1 = keys('recurring_save');
    check('повтор ушёл с тем же номером; в базе и в окне одна регулярная покупка', k1.length === 2 && uuid.test(k1[0]) && k1[0] === k1[1] && recurring() === 1 && await p.locator('#modal .g-line-group [data-repeat-new]').count() === 1, { k1, db: recurring() });
    await fillRecurring();
    await p.locator('#modal form button[type=submit]').click();
    await p.waitForFunction(() => document.querySelectorAll('#modal .g-line-group [data-repeat-new]').length > 1, null, { timeout: 15000 }).catch(() => null);
    const k2 = keys('recurring_save');
    check('после «готово» та же форма с теми же данными — новая отправка: номер другой, записей две', k2.length === 3 && k2[2] !== k2[0] && recurring() === 2, { k2, db: recurring() });
    await p.evaluate(() => closeModal());

    /* ---------- 2. шаблон ответа ---------- */
    const templates = () => count(`select count(*) from hochu_workspace_private.templates where user_id=${q(who.id)}`);
    await p.evaluate(() => openReplyTemplates());
    await p.waitForSelector('#templateSaveFormV25', { timeout: 15000 });
    await p.fill('#templateSaveFormV25 [name=title]', 'Приветствие ' + n); await p.fill('#templateSaveFormV25 [name=body]', 'Здравствуйте! Есть в наличии, привезу завтра.');
    lose = 1;
    await p.locator('#templateSaveFormV25 button[type=submit]').click();
    await p.waitForFunction(() => /Не знаем, дошло ли/.test(document.querySelector('#templateSaveFormV25 [role=alert]')?.textContent || ''), null, { timeout: 15000 }).catch(() => null);
    check('шаблон ответа, ответ потерян: то же сообщение, шаблон на сервере уже есть', await alertText() === LOST && templates() === 1, { alert: await alertText(), db: templates() });
    await p.locator('#templateSaveFormV25 button[type=submit]').click();
    await p.waitForFunction(() => document.querySelectorAll('#templateRowsV25 article.card').length > 0, null, { timeout: 15000 }).catch(() => null);
    const k3 = keys('templates_save');
    check('повтор с тем же номером: шаблон один в базе и в окне', k3.length === 2 && uuid.test(k3[0]) && k3[0] === k3[1] && templates() === 1 && await p.locator('#templateRowsV25 article.card').count() === 1, { k3, db: templates() });
    await p.evaluate(() => closeModal());

    /* ---------- 3. сохранённый поиск ---------- */
    const searches = () => count(`select count(*) from public.saved_searches where user_id=${q(who.id)}`);
    await p.evaluate(() => { navigate('catalog'); }); await S.settle(p, 8000, 600);
    await p.evaluate(() => openSaveSearch('catalog'));
    await p.waitForSelector('#saveSearchForm', { timeout: 15000 });
    await p.fill('#savedSearchName', 'Мой поиск ' + n);
    lose = 1;
    await p.locator('#saveSearchForm button').first().click();
    await p.waitForFunction(() => /Не знаем, дошло ли/.test(document.querySelector('#saveSearchForm [role=alert]')?.textContent || ''), null, { timeout: 15000 }).catch(() => null);
    check('сохранённый поиск, ответ потерян: то же сообщение, поиск на сервере уже есть', await alertText() === LOST && searches() === 1, { alert: await alertText(), db: searches() });
    await p.locator('#saveSearchForm button').first().click();
    await p.waitForFunction(() => !document.getElementById('saveSearchForm'), null, { timeout: 15000 }).catch(() => null);
    check('повтор: «Поиск сохранён», в базе один поиск', searches() === 1 && keys('saved_search').length === 2 && !(await p.locator('#saveSearchForm').count()), { db: searches(), sent: keys('saved_search') });
    await p.evaluate(() => closeModal());

    /* ---------- 4. встреча «Идём вместе» ---------- */
    const meets = () => count(`select count(*) from gimi_meet_private.meets where author_id=${q(who.id)}`);
    await p.evaluate(() => navigate('meet')); await S.settle(p, 8000, 600);
    await p.evaluate(() => gimiMeetV101.openCreate());
    await p.waitForSelector('#modal form[data-meet-submit-v101=create]', { timeout: 15000 });
    const day = await p.evaluate(() => { const d = new Date(Date.now() + 5 * 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    await p.click('#modal .meet-radio-v101:has([value=boardgames])'); await p.fill('#meetTitleInV101', 'Настолки в субботу ' + n); await p.fill('#meetCityInV101', 'Екатеринбург'); await p.fill('#meetTimeInV101', day); await p.fill('#meetNeedInV101', '4');
    lose = 1;
    await p.locator('#modal form[data-meet-submit-v101=create] button[type=submit]').click();
    await p.waitForFunction(() => /Не знаем, дошло ли/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => null);
    const said = await p.evaluate(() => /Не знаем, дошло ли\. Нажми ещё раз — второй записи не будет/.test(document.body.innerText));
    check('встреча, ответ потерян: то же сообщение, форма на месте, кнопка активна', said && meets() === 1 && await p.locator('#modal form[data-meet-submit-v101=create] button[type=submit]').isEnabled(), { said, db: meets(), toasts: await toasts() });
    await p.locator('#modal form[data-meet-submit-v101=create] button[type=submit]').click();
    await p.waitForFunction(() => !document.querySelector('#modal form[data-meet-submit-v101=create]'), null, { timeout: 15000 }).catch(() => null);
    await S.settle(p, 6000, 500);
    const k4 = keys('create');
    check('повтор с тем же номером: встреча одна, открыта её карточка', k4.length === 2 && uuid.test(k4[0]) && k4[0] === k4[1] && meets() === 1 && !(await p.locator('#modal form[data-meet-submit-v101=create]').count()), { k4, db: meets() });

    const errors = [...st.pageErrors, ...st.unhandled].map(String).filter(line => !/Failed to fetch|ERR_CONNECTION_RESET|net::ERR/.test(line));
    check('ошибок сценария на странице нет', !errors.length, errors.slice(0, 5));
  } catch (error) { console.log('FAIL  тест прерван: ' + (error.stack || error.message)); failed++; }
  finally { await browser.close(); server.close(); }
  console.log(failed ? `ошибок: ${failed}` : 'п. 525: повтор после оборванного ответа — все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
