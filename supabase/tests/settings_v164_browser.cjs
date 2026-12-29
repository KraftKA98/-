// ГИММИ 164 (новый аудит, п. 421) на закрытом стенде, Chromium: настройки — один список, где видно, что включено.
//  · профиль открывает окно сразу: сначала заглушка, затем пять групп; состояния приходят позже, строки при этом не сдвигаются;
//  · каждая прежняя настройка на месте (профиль, номер, звонки, чёрный список, защита входа, пароль, почта, выгрузка,
//    «Что видно без входа», юрлица, вложения, проверка подключения, удаление аккаунта, выход, версия);
//  · «Принимать звонки» переключается на месте и сохраняется сразу — после обновления страницы состояние то же;
//  · без сети переключатель возвращается и объясняет почему; «Показывать номер собеседникам» — вопрос без «не»;
//  · строки открывают прежние окна; колокольчик ведёт в этот же список.
// Запуск: STAND_DB=<база> STAND_PORT=<порт> node supabase/tests/settings_v164_browser.cjs [папка для снимков]
const pw = require('playwright'), path = require('node:path');
const S = require('./stand.cjs');
const PORT = Number(process.env.STAND_PORT || process.env.PORT || 9904), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 900))); };
const M = '#modal .g-set ';
/* прежние настройки: отметка или действие, по которому строку находили раньше */
const FORMER = { 'Редактировать профиль': '[data-go="profile"]', 'Связь и приватность (номер)': '[data-go="contact"]', 'Скрыть номер → показывать номер': '[data-set="phone-show"] .g-set-switch',
  'Входящие звонки': '[data-set="calls"] .g-set-switch', 'Чёрный список': '[data-go="blocked"]', 'Очистить неотправленные вложения': '[data-go="unsent"]',
  'Двухфакторная защита': '[data-mfa-open-v144]', 'Сменить пароль': '[data-action="sec-open"][data-name="password"]', 'Сменить почту': '[data-action="sec-open"][data-name="email"]',
  'Скачать мои данные': '[data-export-v144]', 'Что видно без входа': '[data-set="publicity"][data-publicity-open-v157]', 'Работа с юрлицами': '[data-corp-seller-v145]',
  'Проверка подключения': '[data-go="check"]', 'Удалить аккаунт': '[data-on-click="openAccountDeletionV31()"]', 'Выйти': '[data-go="exit"]',
  'Уведомления на устройство': '[data-set="device"]', 'Тихие часы': '[data-set="quiet"] .g-set-switch', 'Сводка раз в неделю': '[data-set="weekly"]', 'Письма на почту': '[data-set="mail"]',
  'Тема': '[data-set="dark"] .g-set-switch', 'Анимации': '[data-set="motion"] .g-set-switch', 'Последний вход': '[data-last-login-v164]', 'Версия': '.version-v56[data-about-v156]' };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, person = S.addUser('st' + n);
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: person });
    const page = await st.open('');
    page.setDefaultTimeout(15000);
    const ready = () => page.waitForFunction(() => typeof requestsReadyV138 !== 'undefined' && requestsReadyV138 && !refreshFlightV601 && !!user).then(() => true, () => false);
    const shot = async name => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
    const filled = () => page.waitForFunction(() => document.querySelector('#modal .g-set') && !document.querySelector('#modal .g-set .g-set-wait')).then(() => true, () => false);
    const openSettings = async () => { await page.evaluate(() => { closeModal(); navigate('profile'); }); await page.locator('#profileContent [data-on-click="openProfileSettingsV36()"]').first().click(); await page.waitForSelector(M); };
    const sw = id => page.locator(`${M}[data-set="${id}"] .g-set-switch`);
    const state = id => page.evaluate(i => { const row = document.querySelector(`#modal .g-set [data-set="${i}"]`), box = row?.querySelector('.g-set-switch');
      return { on: box && !box.hidden ? box.checked : null, text: row?.querySelector('.g-set-state')?.textContent.trim() ?? null }; }, id);

    await ready();
    await page.evaluate(() => phoneRpcV39('save', { phone: '+79995550142', hidden: true }));

    /* Задерживаем ответы о состояниях: сначала должен появиться список с заглушками */
    let release = () => {};
    const gate = new Promise(r => { release = r; });
    const held = /\/rest\/v1\/rpc\/(hochu_phone_v39|hochu_calls_v38|gimmi_publicity_v157|gimi_mfa_status_v144|gimmi_push_prefs|gimmi_mail_v157)$/;
    await page.route(held, async route => { await gate; await route.fallback(); });
    await openSettings();
    const first = await page.evaluate(() => ({ title: document.querySelector('#modal h2')?.textContent, key: viewCurrentV50?.key, groups: [...document.querySelectorAll('#modal .g-set h3')].map(h => h.textContent),
      waits: document.querySelectorAll('#modal .g-set .g-set-wait').length, tops: [...document.querySelectorAll('#modal .g-set [data-set]')].map(r => Math.round(r.getBoundingClientRect().top + document.getElementById('modal').scrollTop)) }));
    check('окно «Настройки» открыто из профиля, пять групп по порядку', first.title === 'Настройки' && first.key === 'settings' && first.groups.join('|') === 'Что видят другие|Уведомления и связь|Вход и защита|Вид|Данные', first);
    check('состояния ещё не пришли — на их месте заглушки', first.waits >= 3, first.waits); // часть состояний сайт уже знает из недавних ответов
    await shot('wait-390-light');
    release();
    check('состояния загрузились, заглушек не осталось', await filled());
    await page.unroute(held);
    const tops = await page.evaluate(() => [...document.querySelectorAll('#modal .g-set [data-set]')].map(r => Math.round(r.getBoundingClientRect().top + document.getElementById('modal').scrollTop)));
    check('строки не сдвинулись, когда пришли состояния', tops.length === first.tops.length && tops.every((t, i) => Math.abs(t - first.tops[i]) <= 1), { before: first.tops, after: tops });

    /* Каждая прежняя настройка — в списке */
    const missing = await page.evaluate(([map, root]) => Object.entries(map).filter(([, sel]) => document.querySelectorAll(root + sel).length !== 1).map(([name]) => name), [FORMER, M]);
    check(`каждая прежняя настройка есть в списке (${Object.keys(FORMER).length})`, missing.length === 0, missing);
    const rows = await page.evaluate(() => [...document.querySelectorAll('#modal .g-set [data-set]')].map(r => ({ id: r.dataset.set, name: r.querySelector('.g-set-name')?.textContent || '', left: Math.round(r.querySelector('.g-set-name').getBoundingClientRect().left),
      right: Math.round((r.querySelector('.g-set-switch:not([hidden])') || r.querySelector('.g-set-state')).getBoundingClientRect().right), w: Math.round(r.getBoundingClientRect().right) })));
    check('в каждой строке слева название, справа состояние или переключатель', rows.length >= 20 && rows.every(r => r.name && r.left < 60 && r.w - r.right <= 40), rows.filter(r => !(r.name && r.left < 60 && r.w - r.right <= 40)));
    check('вопросы без «не»: названия переключателей утвердительные', rows.filter(r => ['phone-show', 'calls', 'calls-known', 'quiet', 'weekly', 'dark', 'motion'].includes(r.id)).every(r => !/(^|\s)(не|скрыть|запретить|отключить)\s/i.test(r.name)), rows.map(r => r.name));
    const knob = await page.evaluate(() => [...document.querySelectorAll('#modal .g-set .g-set-switch:not([hidden])')].map(b => { const r = b.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); }));
    check('переключатели одного размера 48×28', knob.length >= 5 && knob.every(k => k === '48x28'), knob);
    const emoji = await page.evaluate(() => (document.querySelector('#modal .g-set').innerText.match(/\p{Extended_Pictographic}/gu) || []).join(''));
    check('в списке нет эмодзи', emoji === '', emoji);
    const start = { phone: await state('phone-show'), calls: await state('calls'), mfa: await state('mfa'), guests: await state('photo-guests'), seo: await state('seo'), quiet: await state('quiet'), weekly: await state('weekly'), dark: await state('dark'), number: await state('phone') };
    check('состояния видны сразу: номер скрыт, звонки включены, защита выключена, согласий нет', start.phone.on === false && start.calls.on === true && start.mfa.text === 'выключена' && start.guests.text === 'нет' && start.seo.text === 'нет'
      && start.quiet.on === true && start.weekly.text === 'для продавцов' && start.dark.on === false && /\d{2}/.test(start.number.text), start);
    await shot('list-390-light');

    /* Переключить звонки → сохранилось сразу → после обновления то же */
    await sw('calls').click();
    check('«Принимать звонки»: выключено и сохранено на сервере сразу', await page.waitForFunction(() => gimmiCallsEntry.rpc('preferences').then(p => p.incoming === false)).then(() => true, () => false));
    await sw('phone-show').click();
    check('«Показывать номер собеседникам»: включено — на сервере номер больше не скрыт', await page.waitForFunction(() => phoneRpcV39('settings').then(p => p.hidden === false)).then(() => true, () => false));
    await S.reload(page, st);
    await ready();
    await openSettings();
    await filled();
    const again = { calls: await state('calls'), phone: await state('phone-show') };
    check('после обновления страницы: звонки выключены, номер показывается', again.calls.on === false && again.phone.on === true, again);

    /* Без сети: переключатель возвращается и объясняет */
    await page.route('**/rest/v1/rpc/hochu_calls_v38', route => route.abort('internetdisconnected'));
    await st.ctx.setOffline(true);
    await sw('calls').click();
    const failedSave = await page.waitForSelector(M + '[data-set="calls"] + .g-set-error').then(e => e.innerText(), () => '');
    check('без сети: под строкой объяснение «Не сохранилось: нет связи…»', /^Не сохранилось: нет связи\. Проверь интернет и переключи ещё раз\.$/.test(failedSave.trim()), failedSave);
    check('без сети: переключатель вернулся в прежнее положение и снова доступен', await page.waitForFunction(() => { const b = document.querySelector('#modal .g-set [data-set="calls"] .g-set-switch'); return b.checked === false && !b.disabled; }).then(() => true, () => false));
    await shot('offline-390-light');
    await st.ctx.setOffline(false);
    await page.unroute('**/rest/v1/rpc/hochu_calls_v38');
    await sw('calls').click();
    check('сеть вернулась: переключилось, объяснение убрано', await page.waitForFunction(() => !document.querySelector('#modal .g-set .g-set-error') && gimmiCallsEntry.rpc('preferences').then(p => p.incoming !== false)).then(() => true, () => false));

    /* Отказ сервера: причина словами */
    await page.route('**/rest/v1/rpc/gimmi_push_prefs', route => route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'P0001', message: 'Слишком часто. Попробуй через минуту' }) }));
    await sw('quiet').click();
    const refused = await page.waitForSelector(M + '[data-set="quiet"] + .g-set-error').then(e => e.innerText(), () => '');
    check('отказ сервера: переключатель вернулся, причина показана по-русски', /^Не сохранилось: /.test(refused) && !/[A-Za-z]{4,}/.test(refused) && (await state('quiet')).on === true, refused);
    await page.unroute('**/rest/v1/rpc/gimmi_push_prefs');

    /* Аудит 119, п. 829: «Торги, которые кончаются ночью, — сразу» — выключено, включается на месте и помнится. */
    const nightOff = await state('night-trades');
    await sw('night-trades').click();
    const saved = await page.waitForFunction(() => { const b = document.querySelector('#modal .g-set [data-set="night-trades"] .g-set-switch'); return b.checked && !b.disabled; }).then(() => page.evaluate(() => db.rpc('gimmi_push_prefs').then(r => r.data)), e => String(e));
    check('п. 829: по умолчанию выключено, включилось и сохранилось, тихие часы не тронуты', nightOff.on === false && saved.night_trades === true && saved.quiet === true, [nightOff, saved]);

    /* «Скачать мои данные»: код выгрузки приходит по нажатию (аудит 119) */
    await page.route('**/functions/v1/gimi-data-export-v144', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '{"profile":{"name":"Проверка"}}' }));
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }).catch(() => null), page.locator(M + '[data-export-v144]').click()]);
    check('«Скачать мои данные» отдаёт файл', /^gimmi-moi-dannye-[\d-]+\.json$/.test(file?.suggestedFilename() || ''), file?.suggestedFilename());
    await page.unroute('**/functions/v1/gimi-data-export-v144');

    /* Тема */
    await sw('dark').click();
    check('«Тёмный экран» переключает тему на месте', await page.evaluate(() => document.documentElement.dataset.themeV78 === 'dark' && localStorage.getItem('gimi-theme-v78') === 'dark'));
    await shot('list-390-dark');
    await sw('dark').click();
    check('и обратно — светлая', await page.evaluate(() => document.documentElement.dataset.themeV78 !== 'dark'));

    const motion = await page.evaluate(() => document.documentElement.dataset.motionV64);
    await sw('motion').click();
    check('«Анимации» переключаются на месте', await page.evaluate(m => document.documentElement.dataset.motionV64 !== m, motion));
    await sw('motion').click();

    const phoneRow = () => page.evaluate(() => phoneRpcV39('settings'));
    /* Строки открывают прежние окна */
    await page.locator(M + '[data-mfa-open-v144]').click();
    check('«Двухфакторная защита» открывает прежнее окно', await page.waitForSelector('#mfaPanelV144').then(() => true, () => false));
    await openSettings();
    await page.locator(M + '[data-set="publicity"]').click();
    check('«Что видно без входа» открывает прежнее окно согласия', await page.waitForSelector('#modal [data-publicity-form-v157]').then(() => true, () => false));
    await openSettings();
    await page.locator(M + '[data-go="contact"]').click();
    /* Аудит 116, п. 690: то же окно, но строки — те же, что в «Настройках»: слова, вид и состояние совпадают в обоих местах */
    const C = '#modal [data-contacts-v165] ';
    check('«Контактный номер» открывает окно «Связь и приватность»', await page.waitForSelector(C + '[data-set="presence"] .g-set-switch:not([hidden]):not(:disabled)').then(() => true, () => false));
    const lines = root => page.evaluate(r => { const o = {}; for (const id of ['phone', 'phone-show', 'phone-check', 'calls', 'calls-known', 'presence']) { const e = document.querySelector(r + '[data-set="' + id + '"]'), b = e?.querySelector('.g-set-switch'); o[id] = e ? [e.querySelector('.g-set-name').firstChild.textContent.trim(), b ? b.checked : e.querySelector('.g-set-state').textContent.trim()].join(' = ') : null; } return o; }, root);
    const inner = await lines(C), text = await page.innerText('#modal');
    check('690: в окне шесть строк и ни одной старой галочки или кнопки «Сохранить»', Object.values(inner).every(Boolean) && !(await page.$('#communicationPhoneV40, #communicationVisibilityV40')) && await page.locator(C + 'input[type=checkbox]:not(.g-set-switch)').count() === 0 && await page.locator(C + 'button[type=submit]:visible').count() === 0, inner);
    check('690: о числе звонков, связи и CRM сказано один раз', (text.match(/CRM/g) || []).length <= 1 && (text.match(/тихие часы/g) || []).length <= 1, text.slice(0, 900));
    await openSettings(); await filled();
    const outer = await lines(M);
    check('690: названия и состояния в «Настройках» и в «Связь и приватность» совпадают', JSON.stringify(inner) === JSON.stringify(outer), { inner, outer });
    await page.locator(M + '[data-go="contact"]').click(); await page.waitForSelector(C + '[data-set="phone-show"] .g-set-switch:not([hidden]):not(:disabled)');
    const shown = (await phoneRow()).hidden;
    await page.locator(C + '[data-set="phone"]').click(); await page.fill('#setPhoneV165', '+7 900 123-45-67'); await shot('contacts-390-edit'); await page.locator(C + 'form [type=submit]').click();
    const wrote = await page.waitForFunction(() => phoneRpcV39('settings').then(p => /9001234567$/.test(String(p.phone).replace(/\D/g, '')))).then(() => true, () => false);
    check('690: номер изменён, видимость прежняя, строка показывает новый', wrote && (await phoneRow()).hidden === shown && await page.waitForFunction(c => /45.?67/.test(document.querySelector(c + '[data-set="phone"] .g-set-state').textContent), C).then(() => true, () => false), [await phoneRow(), await lines(C)]);
    await page.locator(C + '[data-set="phone-show"] .g-set-switch').click();
    await page.waitForFunction(h => phoneRpcV39('settings').then(p => p.hidden !== h), shown);
    await openSettings(); await filled();
    check('690: переключили там — здесь то же положение', (await state('phone-show')).on === !(await phoneRow()).hidden && (await phoneRow()).hidden === !shown, [await state('phone-show'), await phoneRow()]);
    await openSettings();
    await page.locator(M + '[data-go="profile"]').click();
    check('«Имя, город и фото профиля» открывает редактирование профиля', await page.waitForSelector('#modal form [name=name]').then(() => true, () => false));
    await openSettings();
    await page.locator(M + '[data-on-click="openAccountDeletionV31()"]').click();
    check('«Удалить аккаунт» открывает прежнее окно удаления', await page.waitForFunction(() => /Удал/.test(document.querySelector('#modal h2')?.textContent || '') && !document.querySelector('#modal .g-set')).then(() => true, () => false));

    /* Колокольчик ведёт сюда же */
    await page.evaluate(() => { closeModal(); return openNotificationsV36(); });
    await page.waitForSelector('#modal .notice-settings-v158 [data-action="settings-open"]', { state: 'attached' });
    await page.evaluate(() => { document.querySelector('#modal .notice-settings-v158').open = true; });
    await page.locator('#modal .notice-settings-v158 [data-action="settings-open"]').click();
    check('из окна колокольчика «Все настройки» открывает тот же список', await page.waitForSelector(M).then(() => true, () => false));
    await filled();
    await page.locator(M + '[data-set="device"]').click();
    check('«Уведомления на этом устройстве» открывает окно уведомлений с раскрытыми настройками', await page.waitForFunction(() => document.querySelector('#modal .notice-settings-v158')?.open === true && !!document.getElementById('pushRowV67')).then(() => true, () => false));

    /* Снимки на широком экране */
    if (SHOTS) {
      await page.setViewportSize({ width: 1280, height: 800 });
      await openSettings(); await filled(); await S.settle(page, 1500); await shot('list-1280-light');
      await sw('dark').click(); await S.settle(page, 1500); await shot('list-1280-dark');
      await sw('dark').click();
    }
    check('ошибок на странице нет', st.pageErrors.length === 0, st.pageErrors);
  } catch (e) {
    check('сценарий дошёл до конца', false, String(e.stack || e).slice(0, 600));
  } finally {
    await browser.close(); server.close();
  }
  console.log(`settings_v164: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
