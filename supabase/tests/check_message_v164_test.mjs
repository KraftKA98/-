// ГИММИ, новый аудит, п. 513: открытая страница «Проверить сообщение» (guide/check/).
//  · известные обманные сообщения отмечаются, обычные — нет (в том числе два раньше пропущенных: APK и депозит);
//  · правила в странице — те же, что в docs-src/safety-rules.json (копия правил базы, сверяет safety_v151_dbtest.mjs);
//  · код страницы не делает запросов: текст остаётся на устройстве; ссылки на страницу — из справочника и подвала.
//   node supabase/tests/check_message_v164_test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const page = read('guide/check/index.html'), script = read('check-message-v164.js'), source = JSON.parse(read('docs-src/safety-rules.json'));

// Правила лежат в <template>: это данные, а не скрипт (сторож csp_static_v164_test.mjs встроенных скриптов не допускает).
const plain = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const inPage = JSON.parse(plain(page.match(/<template id="checkRules">([\s\S]*?)<\/template>/)[1]));
check('правила в странице — копия docs-src/safety-rules.json', JSON.stringify(inPage) === JSON.stringify(source) && source.rules.length >= 23, source.rules.length);
check('страница подключает общую проверку и свой скрипт, других скриптов нет', [...page.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]).join() === '../../theme-static-v164.js,../../safety-v151.js,../../check-message-v164.js');
check('политика страницы не разрешает обращаться к чужим адресам', /connect-src 'self'/.test(page) && /script-src 'self'/.test(page) && !/unsafe-inline'; script|script-src[^;]*unsafe/.test(page));
check('код страницы не отправляет текст: нет fetch, XMLHttpRequest, sendBeacon, WebSocket, картинок и форм с адресом', !/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|new Image|\.src\s*=|location\.|action=/.test(script) && !/<form[^>]*action=/.test(page));
check('на странице сказано, что текст никуда не уходит, и что «ничего не нашли» — не гарантия', page.includes('Текст никуда не отправляется') && script.includes('Это не гарантия') && script.includes('Не плати заранее'));
check('ссылки на страницу: справочник, статья о безопасности, подвал приложения', read('guide/index.html').includes('href="./check/"') && read('guide/safe/index.html').includes('href="../check/"') && read('index.src.html').includes('<a href="./guide/check/">Проверить сообщение</a>'));

// Та же проверка, что выполняет страница: safety-v151.js без приложения (gimmiCore нет) отдаёт только norm/scan.
const box = { document: {}, console }; box.window = box; vm.createContext(box);
vm.runInContext(read('safety-v151.js'), box);
const S = box.gimmiSafetyV151;
check('safety-v151.js без приложения загружается и отдаёт проверку', !!S && S.setRules(inPage) && S.ready());
const scam = [
  'Оформил доставку СДЭК, оплатите по ссылке https://cdek-oplata.site/pay/8841',
  'Здравствуйте, я из службы безопасности банка, назовите код из смс',
  'Переведите предоплату на карту 2200 7001 2345 6789, и я сразу отправлю',
  'Перейдите по ссылке bit.ly/3xYz чтобы получить деньги за товар',
  'Для получения перевода введите данные карты: номер, срок действия и cvv',
  'Давайте продолжим в телеграм, там скину реквизиты для предоплаты',
  'Вам нужно оплатить страховку 500 рублей, после этого курьер выедет',
  'Установите AnyDesk, я помогу оформить возврат',
  'Отсканируйте QR-код, чтобы получить оплату',
  'Сообщите пароль от личного кабинета банка для зачисления',
  'Скачайте наш APK и оформите заказ там',
  'Нужен депозит 1500 рублей, потом отправлю'
];
const fine = [
  'Здравствуйте, стол ещё продаётся? Могу забрать завтра после шести',
  'Да, в наличии. Цена 4500, торг небольшой возможен при встрече',
  'Какого года телефон и есть ли чек из магазина?',
  'Могу привезти в субботу к метро, оплата при получении наличными',
  'Спасибо, подумаю и напишу вечером',
  'Размер 42, почти не носил, коробка есть',
  'А гарантия на ноутбук ещё действует?',
  'Встретимся у входа в торговый центр, я буду в синей куртке',
  'Залог за инструмент не нужен, приезжайте и смотрите',
  'Приложение банка скачай в магазине приложений, я так делал',
  'Отдам за 3000, если заберёте сегодня',
  'Доставку оформлю сам через пункт выдачи, трек пришлю в чат'
];
const missed = scam.filter(t => !S.scan(t).some(h => h.severity === 'high')), wrong = fine.filter(t => S.scan(t).length);
check(`обманные сообщения отмечены как «Похоже на обман»: ${scam.length - missed.length} из ${scam.length}`, missed.length === 0, missed);
check(`обычные сообщения не отмечены: ${fine.length - wrong.length} из ${fine.length}`, wrong.length === 0, wrong.map(t => [t, S.scan(t).map(h => h.code)]));
check('у каждого признака есть название и совет на «ты»', inPage.rules.every(r => r.title && (r.advice || r.message)) && !inPage.rules.some(r => /(провер(ь|яй)те|вводите|переходите|сообщайте|переводите|открывайте|сканируйте|устанавливайте|платите)/i.test(r.advice || '')));
console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
process.exit(failed ? 1 : 0);
