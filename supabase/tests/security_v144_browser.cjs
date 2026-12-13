// Гимми 144: проверка в браузере — раздел «Безопасность», вход с кодом, выгрузка данных, выбор способа оплаты.
// Нужны адрес сайта и отдельный тестовый аккаунт без двухфакторной защиты:
//   GIMI_BASE=https://kraftka98.github.io/-/ GIMI_TEST_EMAIL=... GIMI_TEST_PASSWORD=... node supabase/tests/security_v144_browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const base = process.env.GIMI_BASE, email = process.env.GIMI_TEST_EMAIL, password = process.env.GIMI_TEST_PASSWORD;
if (!base || !email || !password) { console.log('skip: задайте GIMI_BASE, GIMI_TEST_EMAIL и GIMI_TEST_PASSWORD'); process.exit(0); }
let passed = 0; const ok = (name, cond) => { assert(cond, name); passed++; console.log('ok ' + name); };
function totp(secret, at = Date.now()) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of secret.replace(/[\s=]/g, '')) bits += abc.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2))), counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac('sha1', key).update(counter).digest(), o = h[19] & 15;
  return String(((h[o] & 127) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1e6).padStart(6, '0');
}
const nextStep = () => new Promise(r => setTimeout(r, 30000 - Date.now() % 30000 + 1500));
(async () => {
  const browser = await chromium.launch(), context = await browser.newContext({ viewport: { width: 420, height: 900 }, acceptDownloads: true }), page = await context.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const shot = name => process.env.GIMI_SHOTS ? page.screenshot({ path: process.env.GIMI_SHOTS + '/' + name + '.png' }) : null;
  const signIn = async () => {
    await page.evaluate(() => openAuth());
    await page.locator('#modal [data-auth-tab-v77="login"]').click({ timeout: 2000 }).catch(() => {});
    await page.locator('#modal input[type=email]:visible').first().fill(email);
    await page.locator('#modal input[type=password]:visible').first().fill(password);
    await page.locator('#modal input[type=password]:visible').first().press('Enter');
    await page.waitForFunction(() => typeof user !== 'undefined' && !!user, null, { timeout: 20000 });
  };
  const openSecurity = async () => { await page.evaluate(() => { navigate('profile'); openProfileSettingsV36(); }); await page.locator('#modal [data-mfa-open-v144]').click(); await page.waitForSelector('#mfaPanelV144[aria-busy=false]'); };

  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof db !== 'undefined' && !!db && typeof openSecurityV144 === 'function', null, { timeout: 30000 });
  await signIn();
  ok('вход по почте и паролю', true);
  await page.waitForTimeout(1500);
  ok('без включённой защиты код при входе не спрашивается', await page.locator('#mfaGateV144').count() === 0);

  // Настройки: кнопки «Безопасность» и «Скачать мои данные»
  await page.evaluate(() => { navigate('profile'); openProfileSettingsV36(); });
  ok('в настройках профиля есть «Безопасность» и «Скачать мои данные»', await page.locator('#modal [data-mfa-open-v144]').count() === 1 && await page.locator('#modal [data-export-v144]').count() === 1);
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('#modal [data-export-v144]').click()]);
  const file = await download.path(), data = JSON.parse(require('node:fs').readFileSync(file, 'utf8'));
  ok('файл с данными скачан: ' + download.suggestedFilename(), /^gimmi-moi-dannye-\d{4}-\d\d-\d\d\.json$/.test(download.suggestedFilename()) && data['О файле'] && data['Профиль']['электронная почта'] === email && 'Желания' in data && 'Мои файлы' in data);

  // Включение защиты
  await page.locator('#modal [data-mfa-open-v144]').click(); await page.waitForSelector('#mfaPanelV144[aria-busy=false]');
  ok('раздел «Безопасность»: защита выключена, есть понятные шаги', (await page.locator('#mfaPanelV144').innerText()).includes('Сейчас выключена') && await page.locator('.mfa-steps-v144 li').count() === 3);
  await shot('security-off');
  await page.locator('[data-mfa-enroll-v144]').click();
  await page.waitForSelector('[data-mfa-confirm-v144]');
  ok('показан QR-код и ключ текстом', await page.locator('.mfa-qr-v144 svg').count() === 1 && (await page.locator('.mfa-secret-v144 code').innerText()).replace(/\s/g, '').length >= 16);
  await shot('security-enroll');
  const secret = (await page.locator('.mfa-secret-v144 code').innerText()).replace(/\s/g, '');
  await page.locator('[data-mfa-confirm-v144] [name=code]').fill('000000'); await page.locator('[data-mfa-confirm-v144] [type=submit]').click();
  await page.waitForFunction(() => document.querySelector('[data-mfa-confirm-v144] [role=alert]')?.textContent.length > 0);
  ok('неверный код не включает защиту и объясняет ошибку', (await page.locator('[data-mfa-confirm-v144] [role=alert]').innerText()).includes('Код не подошёл'));
  await page.locator('[data-mfa-confirm-v144] [name=code]').fill(totp(secret)); await page.locator('[data-mfa-confirm-v144] [type=submit]').click();
  await page.waitForSelector('.mfa-state-v144.on', { timeout: 20000 });
  ok('после первого кода защита включена', (await page.locator('#mfaPanelV144').innerText()).includes('Включена'));
  ok('есть текст про потерянный телефон и адрес поддержки', (await page.locator('#mfaPanelV144').innerText()).includes('гими@гими.рф'));
  await shot('security-on');

  // Выход и вход: спрашивается код
  await page.evaluate(() => { closeModal(); return signOut(); });
  await page.waitForFunction(() => !user);
  await signIn();
  await page.waitForSelector('#mfaGateV144', { timeout: 20000 });
  ok('при входе после пароля спрашивается код', (await page.locator('#mfaGateV144').innerText()).includes('Подтвердите вход') && (await page.locator('#mfaGateV144').innerText()).includes('гими@гими.рф'));
  await shot('gate');
  const covered = await page.evaluate(() => { const g = document.getElementById('mfaGateV144').getBoundingClientRect(); const el = document.elementFromPoint(innerWidth / 2, innerHeight - 5); return g.width >= innerWidth && g.height >= innerHeight && !!el.closest('#mfaGateV144'); });
  ok('окно кода закрывает весь кабинет', covered);
  const blocked = await page.evaluate(async () => { const { error } = await db.rpc('hochu_phone_v39', { p_action: 'save', p_data: { phone: '', hidden: true } }); return error?.message || ''; });
  ok('до ввода кода сервер не даёт менять контакты', blocked.includes('двухфакторной'));
  await page.locator('#mfaGateV144 [name=code]').fill('000000'); await page.locator('#mfaGateV144 [type=submit]').click();
  await page.waitForFunction(() => document.querySelector('#mfaGateV144 [role=alert]')?.textContent.length > 0);
  ok('неверный код при входе не пускает', await page.locator('#mfaGateV144').count() === 1);
  await nextStep();
  await page.locator('#mfaGateV144 [name=code]').fill(totp(secret)); await page.locator('#mfaGateV144 [type=submit]').click();
  await page.waitForSelector('#mfaGateV144', { state: 'detached', timeout: 20000 }).catch(async e => { console.log('gate alert:', await page.locator('#mfaGateV144 [role=alert]').innerText().catch(() => '?')); throw e; });
  ok('верный код пускает в кабинет', true);
  const saved = await page.evaluate(async () => { const { error } = await db.rpc('hochu_phone_v39', { p_action: 'save', p_data: { phone: '', hidden: true } }); return error?.message || 'ok'; });
  ok('после кода контакты меняются', saved === 'ok');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof user !== 'undefined' && !!user, null, { timeout: 30000 }); await page.waitForTimeout(2500);
  ok('после перезагрузки страницы код повторно не спрашивается', await page.locator('#mfaGateV144').count() === 0);

  // Прежние разделы работают
  ok('конструктор тарифов открывается', await page.evaluate(async () => { await openTariffBuilderV35(); await new Promise(r => setTimeout(r, 2500)); return !!document.querySelector('#tariffFormV35'); }));
  ok('выбор оплаты: СБП по умолчанию, карта вторым способом', await page.evaluate(() => { const box = document.createElement('div'); box.innerHTML = tariffMethodsV144({ enabled: true, methods: ['sbp', 'bank_card'] }, {}); document.body.append(box); const r = [...box.querySelectorAll('input')].map(i => i.value + ':' + i.checked).join(); const chosen = tariffMethodV144(); box.remove(); return r === 'sbp:true,bank_card:false' && chosen === 'sbp' && box.textContent.includes('СБП') && box.textContent.includes('Банковская карта'); }));
  ok('если СБП в магазине не подключена — её нет в выборе', await page.evaluate(() => { const html = tariffMethodsV144({ enabled: true, methods: ['bank_card'] }, {}); return !html.includes('value="sbp"') && html.includes('value="bank_card" checked') && tariffMethodsV144({ enabled: false, methods: [] }, {}) === ''; }));

  // Отключение защиты: только с кодом
  await page.evaluate(() => closeModal());
  await openSecurity();
  await page.locator('.mfa-off-v144 summary').click();
  await page.locator('[data-mfa-disable-v144] [name=code]').fill('000000'); await page.locator('[data-mfa-disable-v144] [type=submit]').click();
  await page.waitForFunction(() => document.querySelector('[data-mfa-disable-v144] [role=alert]')?.textContent.length > 0);
  ok('с неверным кодом защита не отключается', await page.locator('.mfa-state-v144.on').count() === 1);
  await nextStep();
  await page.locator('[data-mfa-disable-v144] [name=code]').fill(totp(secret)); await page.locator('[data-mfa-disable-v144] [type=submit]').click();
  await page.waitForSelector('.mfa-state-v144.off', { timeout: 20000 });
  ok('с верным кодом защита отключена', true);
  await page.evaluate(() => { closeModal(); return signOut(); });
  await page.waitForFunction(() => !user);
  await signIn(); await page.waitForTimeout(2500);
  ok('после отключения вход снова только по паролю', await page.locator('#mfaGateV144').count() === 0);
  await page.evaluate(() => signOut());
  ok('ошибок на странице нет', errors.length === 0 || (console.log(errors), false));
  await browser.close();
  console.log(`\nВсе проверки пройдены: ${passed}`);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
