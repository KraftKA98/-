// Серверные проверки v122-B (единица цены и сводка перед подтверждением) на закрытом стенде: копия структуры рабочей базы без данных пользователей.
// Запуск: STAND_DB=gimi_v122b node supabase/tests/price_unit_v122_test.mjs
// Откат проверяется на отдельной копии базы <STAND_DB>_rb (структура до миграции); нет такой базы — эта часть пропускается с пометкой.
// Роли: гость, покупатель, продавцы, посторонний, владелец магазина и назначенный сотрудник (v120).
import { execFile, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// Аудит, п. 099: модуль берёт склонение из ядра (gimmiCore.pluralWord) — загружаем ядро так же, как страница.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
globalThis.window ??= globalThis;
globalThis.document = { addEventListener() {} }; // ядро подписывается на «данные обновлены»; страницы здесь нет
vm.runInThisContext(readFileSync(path.join(ROOT, 'core-helpers-v156.js'), 'utf8'));
delete globalThis.document;
const U = createRequire(import.meta.url)(path.join(ROOT, 'price-unit-v122.js'));
const DB = process.env.STAND_DB || 'gimi_v122b';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: DB };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const args = sql => ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql];
const admin = sql => execFileSync('psql', args(sql), { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const as = uid => uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);` : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
const fail = e => ({ error: String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] });
const parse = out => { const last = out.split('\n').filter(Boolean).pop(); try { return JSON.parse(last); } catch { return last; } };
const run = (uid, sql) => { try { return parse(admin(`${as(uid)} ${sql};`)); } catch (e) { return fail(e); } };
const together = calls => Promise.all(calls.map(([uid, sql]) => new Promise(resolve => execFile('psql', args(`${as(uid)} select pg_sleep(0.15); ${sql};`), { env, encoding: 'utf8' }, (error, stdout, stderr) => resolve(error ? fail({ stderr }) : parse(stdout.trim()))))));
const J = value => q(JSON.stringify(value)) + '::jsonb';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const section = name => console.log('\n— ' + name);
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); /* только стенд: посев не должен упираться в ограничение частоты */

const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
const user = name => { const id = admin(`insert into auth.users (email) values (${q('v122b-' + name + '-' + stamp + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do update set display_name = excluded.display_name`); return id; };
const sel = (uid, action, data = {}) => run(uid, `select public.gimi_selection_v122(${q(action)}, ${J(data)})`);
const selSql = (action, data = {}) => `select public.gimi_selection_v122(${q(action)}, ${J(data)})`;
const terms = (uid, action, data = {}) => run(uid, `select public.gimi_deal_terms_v122(${q(action)}, ${J(data)})`);
const termsSql = (action, data = {}) => `select public.gimi_deal_terms_v122(${q(action)}, ${J(data)})`;
const flow = (uid, action, data = {}) => run(uid, `select public.hochu_workspace_v25(${q(action)}, ${J(data)})`);
const social = (uid, action, data = {}) => run(uid, `select public.hochu_social_v27(${q(action)}, ${J(data)})`);
const wish = (uid, title, { quantity = 1, budget = 70000, description = 'Нужен новый, с гарантией и чеком', category = 'Электроника' } = {}) => { calm(); return run(uid, `insert into public.requests (buyer_id, title, description, category, city, budget, quantity) values (${q(uid)}, ${q(title)}, ${q(description)}, ${q(category)}, 'Екатеринбург', ${budget}, ${quantity}) returning to_jsonb(id)`); };
const offer = (uid, request, price, text) => { calm(); return run(uid, `insert into public.offers (request_id, seller_id, price, description) values (${q(request)}, ${q(uid)}, ${price}, ${q(text)}) returning to_jsonb(id)`); };
const T = (lines, free = 'Новый, гарантия год') => 'Условия предложения:\n' + lines.join('\n') + (free ? '\n\n' + free : '');
const isId = v => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v);
const dealOf = request => admin(`select id from public.deals where request_id = ${q(request)}`);
const dealRow = deal => JSON.parse(admin(`select jsonb_build_object('price', offer_price::text, 'description', offer_description, 'quantity', quantity, 'status', status) from public.deals where id = ${q(deal)}`));
const offerRow = id => JSON.parse(admin(`select jsonb_build_object('price', price::text, 'description', description) from public.offers where id = ${q(id)}`));
const notes = (uid, title) => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(uid)} and title = ${q(title)}`));
const frev = deal => Number(admin(`select revision from hochu_workspace_private.flow where deal_id = ${q(deal)}`));
const uuid = () => admin('select gen_random_uuid()');
const pick = (uid, offerId) => { const t = sel(uid, 'terms', { offer_id: offerId }); return sel(uid, 'select', { offer_id: offerId, expected: t.version }); };
const makeDeal = (buyerId, sellerId, title, price, text, opts) => { const w = wish(buyerId, title, opts), o = offer(sellerId, w, price, text), s = pick(buyerId, o); if (!s.ok) throw Error('сделка не создана: ' + JSON.stringify([w, o, s])); return { wish: w, offer: o, deal: s.deal_id }; };

const [buyer, buyer2, s1, s2, s3, s4, stranger, owner, staff] = ['buyer', 'buyer2', 's1', 's2', 's3', 's4', 'stranger', 'owner', 'staff'].map(user);

(async () => {
  // ───────────────────────── 0. Расчёты без сервера ─────────────────────────
  section('0. Расчёты (те же функции, что на сайте)');
  check('копейки: 1500 → 150000, 1500.5 → 150050, 1500.50 → 150050', U.kop('1500') === 150000 && U.kop('1500.5') === 150050 && U.kop('1500.50') === 150050);
  check('копейки: три знака, запятая, минус, пусто, текст — не принимаются', [U.kop('1.505'), U.kop('1,5'), U.kop('-5'), U.kop(''), U.kop('abc'), U.kop('1e3')].every(x => x === null));
  const piece = U.compose({ unit: 'piece', unitPrice: '1500.50', quantity: 3 });
  check('за штуку: 1500.50 × 3 = 4501.50, умножение один раз', piece.priceKop === 450150 && piece.price === '4501.50' && piece.lines.map(x => x.join(': ')).join('|') === 'Единица цены: за штуку|Цена за единицу, ₽: 1500.50|Количество единиц: 3', piece);
  check('разбор сохранённых строк не умножает повторно', (i => i.baseKop === 450150 && i.rateKop === 150050 && i.count === 3 && !i.error)(U.parse('4501.50', T(piece.lines.map(x => x.join(': '))))));
  check('за комплект без состава — ошибка; с составом — сумма за все комплекты', U.compose({ unit: 'kit', unitPrice: '900', count: '2', kit: '' }).field === 'kit' && U.compose({ unit: 'kit', unitPrice: '900', count: '2', kit: 'чехол и стекло' }).priceKop === 180000);
  const hourOpen = U.compose({ unit: 'hour', unitPrice: '1200', hours: '' }), hourSet = U.compose({ unit: 'hour', unitPrice: '1200', hours: '2,5' });
  check('за час без часов: сумма = ставка, итог не определён', hourOpen.open === true && hourOpen.priceKop === 120000 && U.totals(U.parse('1200', T(hourOpen.lines.map(x => x.join(': ')))), U.shipping(''), { goods: false }).totalKop === null);
  check('за час с часами: ставка × часы — предполагаемая сумма', hourSet.open === false && hourSet.priceKop === 300000 && U.parse('3000', T(hourSet.lines.map(x => x.join(': ')))).estimated === true);
  check('ноль, отрицательное, пустое, три знака копеек, шаг часов 0,25 — ошибки с указанием поля', ['0', '-1', '', '10.555'].every(v => U.compose({ unit: 'job', unitPrice: v }).field === 'price') && U.compose({ unit: 'hour', unitPrice: '100', hours: '0.25' }).field === 'hours' && U.compose({ unit: 'week', unitPrice: '1' }).field === 'unit');
  check('ставка × часы с дробной копейкой отклоняется', U.compose({ unit: 'hour', unitPrice: '0.01', hours: '0.5' }).field === 'hours');
  check('старая запись без строк: единица не определена, догадок нет', (i => i.declared === false && U.unitText(i) === 'Не указано: цена за штуку или за всё')(U.parse('65000', 'Новый телефон за штуку, привезу сам')));
  check('старая запись с количеством в желании больше одного: «за 3 шт.» из имеющихся данных', (i => { i.lot = 3; return U.unitText(i) === 'за 3 шт.'; })(U.parse('65000', 'Новый')));
  const tt = U.totals(U.parse('4501.50', T([...piece.lines.map(x => x.join(': ')), 'Получение товара: Доставка', 'Оплата доставки: По договорённости', 'Дополнительные услуги: подъём на этаж'])), U.shipping(T(['Получение товара: Доставка', 'Оплата доставки: По договорённости'])), { goods: true });
  check('неизвестная доставка и услуги не входят в базовую стоимость и названы отдельно', tt.baseKop === 450150 && tt.totalKop === null && tt.unknown.join('|') === 'стоимость доставки|стоимость дополнительных услуг', tt);
  const known = T(['Единица цены: за всю работу', 'Получение товара: Доставка', 'Оплата доставки: Фиксированная стоимость', 'Стоимость доставки, ₽: 500', 'Дополнительные услуги: установка', 'Стоимость дополнительных услуг, ₽: 300.50']);
  check('известные доставка и услуги: итог = база + доставка + услуги', (t => t.totalKop === 1000000 + 50000 + 30050 && t.baseKop === 1000000)(U.totals(U.parse('10000', known), U.shipping(known), { goods: true })));
  check('пометка единицы бюджета ставится и снимается без изменения текста', U.setWishNote('Нужен новый', 'piece') === 'Бюджет указан за штуку\n\nНужен новый' && U.setWishNote('Бюджет указан за штуку\n\nНужен новый', null) === 'Нужен новый' && U.wishUnit('Бюджет указан за час\n\nТекст').code === 'hour' && U.wishUnit('Просто текст').declared === false);
  check('«было → стало» содержит только изменившиеся строки', (d => d.map(x => x.label).join('|') === 'За что цена|Количество|Расчёт цены|Цена|Итого' && d[4].now === 'не посчитать, неизвестно: количество часов')(U.diff({ price: '3000', description: 'Сделаю за вечер', quantity: 1 }, { price: '1500', description: T(['Единица цены: за час', 'Цена за единицу, ₽: 1500'], 'Сделаю за вечер'), quantity: 1 }, { goods: false })), U.diff({ price: '3000', description: 'Сделаю за вечер', quantity: 1 }, { price: '1500', description: T(['Единица цены: за час', 'Цена за единицу, ₽: 1500'], 'Сделаю за вечер'), quantity: 1 }, { goods: false }));

  // ───────────────────────── 1. Предложение: проверка при записи ─────────────────────────
  section('1. Предложение: сервер сверяет единицу, количество и сумму');
  const W3 = wish(buyer, 'Смартфоны для офиса', { quantity: 3 }), W1 = wish(buyer, 'Настройка сети', { category: 'Услуги', budget: 20000 });
  check('(посев) желания созданы', isId(W3) && isId(W1), [W3, W1]);
  const bad = (name, price, lines, pattern, request = W3, who = s1) => { const r = offer(who, request, price, T(lines)); check(name, pattern.test(r?.error || ''), r); };
  bad('сумма не равна цене за единицу × количество — отклонено', 4500, ['Единица цены: за штуку', 'Цена за единицу, ₽: 1500.50', 'Количество единиц: 3'], /Стоимость не сходится/);
  bad('количество штук не совпадает с количеством в желании — отклонено', 3001, ['Единица цены: за штуку', 'Цена за единицу, ₽: 1500.50', 'Количество единиц: 2'], /должно совпадать с количеством в желании: 3/);
  bad('нулевая цена за единицу — отклонено', 1, ['Единица цены: за штуку', 'Цена за единицу, ₽: 0', 'Количество единиц: 3'], /больше нуля/);
  bad('три знака копеек — отклонено', 4501.5, ['Единица цены: за штуку', 'Цена за единицу, ₽: 1500.505', 'Количество единиц: 3'], /копейки — не больше двух знаков/);
  bad('цена за единицу не число — отклонено', 4500, ['Единица цены: за штуку', 'Цена за единицу, ₽: полторы тысячи', 'Количество единиц: 3'], /число, копейки/);
  bad('пустая цена за единицу — отклонено', 4500, ['Единица цены: за штуку', 'Цена за единицу, ₽:', 'Количество единиц: 3'], /Укажи цену за единицу/);
  bad('нет строки количества — отклонено', 4500, ['Единица цены: за штуку', 'Цена за единицу, ₽: 1500'], /Количество единиц — целое число/);
  bad('дробное количество — отклонено', 4500, ['Единица цены: за штуку', 'Цена за единицу, ₽: 1500', 'Количество единиц: 3.0'], /целое число/);
  bad('неизвестная единица — отклонено', 4500, ['Единица цены: за неделю'], /за штуку, за комплект, за час или за всю работу/);
  bad('единица указана дважды — отклонено', 4500, ['Единица цены: за всю работу', 'Единица цены: за час', 'Цена за единицу, ₽: 4500'], /указано дважды/);
  bad('цена за единицу без единицы — отклонено', 4500, ['Цена за единицу, ₽: 1500', 'Количество единиц: 3'], /Укажи единицу цены/);
  bad('комплект без состава — отклонено', 1800, ['Единица цены: за комплект', 'Цена за единицу, ₽: 900', 'Количество единиц: 2'], /состав комплекта/);
  bad('час: сумма не равна ставке, пока часы не согласованы — отклонено', 5000, ['Единица цены: за час', 'Цена за единицу, ₽: 1200'], /сумма предложения равна ставке/, W1);
  bad('час: шаг часов 0,25 — отклонено', 300, ['Единица цены: за час', 'Цена за единицу, ₽: 1200', 'Согласовано часов: 0.25'], /с шагом 0,5/, W1);
  bad('час: ставка × часы не сходится с суммой — отклонено', 2999, ['Единица цены: за час', 'Цена за единицу, ₽: 1200', 'Согласовано часов: 2.5'], /Стоимость не сходится/, W1);
  bad('вся работа с ценой за единицу — отклонено', 5000, ['Единица цены: за всю работу', 'Цена за единицу, ₽: 5000'], /только общая сумма/, W1);
  bad('стоимость услуг без описания услуг — отклонено', 5000, ['Единица цены: за всю работу', 'Стоимость дополнительных услуг, ₽: 100'], /Опиши дополнительные услуги/, W1);
  bad('отрицательная стоимость услуг — отклонено', 5000, ['Единица цены: за всю работу', 'Дополнительные услуги: выезд', 'Стоимость дополнительных услуг, ₽: -5'], /от 0 до 1 000 000 000/, W1);
  check('ни одно отклонённое предложение не записано', admin(`select count(*) from public.offers where request_id in (${q(W3)}, ${q(W1)})`) === '0');
  const P1 = T(['Единица цены: за штуку', 'Цена за единицу, ₽: 1500.50', 'Количество единиц: 3', 'Получение товара: Доставка', 'Оплата доставки: По договорённости']);
  const oPiece = offer(s1, W3, 4501.50, P1);
  check('за штуку: 1500.50 × 3 = 4501.50 принято', isId(oPiece), oPiece);
  const K1 = T(['Единица цены: за комплект', 'Цена за единицу, ₽: 2000', 'Количество единиц: 2', 'Состав комплекта: телефон, чехол, зарядное устройство', 'Получение товара: Самовывоз']);
  const oKit = offer(s2, W3, 4000, K1);
  check('за комплект с составом принято', isId(oKit), oKit);
  const oLegacy = offer(s3, W3, 4200, 'Три новых телефона, привезу сам');
  check('запись без строк единицы (как раньше) принимается без изменений', isId(oLegacy) && offerRow(oLegacy).description === 'Три новых телефона, привезу сам', oLegacy);
  const H1 = T(['Единица цены: за час', 'Цена за единицу, ₽: 1200'], 'Настрою сеть'), oHour = offer(s1, W1, 1200, H1);
  check('за час без часов: сумма = ставка, принято', isId(oHour), oHour);
  const H2 = T(['Единица цены: за час', 'Цена за единицу, ₽: 1200', 'Согласовано часов: 2.5', 'Дополнительные услуги: выезд за город', 'Стоимость дополнительных услуг, ₽: 300'], 'Настрою сеть'), oHour2 = offer(s2, W1, 3000, H2);
  check('за час с часами и доп. услугой: 1200 × 2,5 = 3000, услуга отдельно', isId(oHour2), oHour2);
  const oJob = offer(s3, W1, 9000, T(['Единица цены: за всю работу'], 'Настрою сеть'));
  check('за всю работу принято', isId(oJob), oJob);
  check('прямое изменение предложения его автором закрыто (как раньше)', /permission denied|доступно только в торгах/.test(run(s1, `update public.offers set price = 1, description = 'x' where id = ${q(oPiece)} returning to_jsonb(id)`).error || ''));
  check('посторонний не может записать предложение от чужого имени', /row-level security|permission denied|Требуется активный аккаунт/.test(run(stranger, `insert into public.offers (request_id, seller_id, price, description) values (${q(W1)}, ${q(s4)}, 9000, ${q(T(['Единица цены: за всю работу']))}) returning to_jsonb(id)`).error || ''));
  check('гость не может записать предложение', /row-level security|permission denied|Требуется/.test(run(null, `insert into public.offers (request_id, seller_id, price, description) values (${q(W1)}, ${q(s4)}, 9000, 'Сделаю быстро') returning to_jsonb(id)`).error || ''));

  section('2. Желание: единица бюджета');
  check('две пометки единицы сразу — отклонено', /одн/i.test(wish(buyer, 'Две пометки', { description: 'Бюджет указан за штуку\nБюджет указан за час\n\nТекст' }).error || ''), 1);
  check('бюджет за час при количестве больше одного — отклонено', /час/i.test(wish(buyer, 'Часы и штуки', { description: 'Бюджет указан за час\n\nНужна настройка', quantity: 3, category: 'Услуги' }).error || ''));
  check('одна пометка принимается', isId(wish(buyer, 'Чехлы', { description: 'Бюджет указан за штуку\n\nНужны чехлы', quantity: 4 })));
  check('желание без пометки (как раньше) принимается', isId(wish(buyer, 'Без пометки')));

  // ───────────────────────── 3. Торги ─────────────────────────
  section('3. Торги: ставка меняет сумму, цена за единицу пересчитывается');
  const WA = wish(buyer2, 'Мониторы на торги', { quantity: 2, budget: 50000 });
  const A1 = T(['Единица цены: за штуку', 'Цена за единицу, ₽: 20000', 'Количество единиц: 2', 'Получение товара: Самовывоз']);
  const started = run(buyer2, `select to_jsonb(public.hochu_auction_start_v244(${q(WA)}::uuid, 1, 100))`);
  const oa1 = offer(s1, WA, 40000, A1);
  const auction = !started?.error && isId(oa1);
  check('(посев) торги запущены, предложение с ценой за штуку принято', auction, [started, oa1]);
  if (auction) {
    const low = run(s1, `select to_jsonb(public.hochu_auction_lower_v244(${q(oa1)}::uuid, 39000, 40000))`);
    check('ставка 39000 за 2 шт.: цена за единицу стала 19500, условия не расходятся с суммой', !low?.error && offerRow(oa1).price === '39000.00' && /Цена за единицу, ₽: 19500\n/.test(offerRow(oa1).description) && admin(`select (gimi_v122_private.unit(price, description, 2) ->> 'error') is null from public.offers where id = ${q(oa1)}`) === 't', [low, offerRow(oa1)]);
    const odd = run(s1, `select to_jsonb(public.hochu_auction_lower_v244(${q(oa1)}::uuid, 38000.01, 39000))`);
    check('ставка, не делящаяся на количество в копейках, отклонена с понятной причиной', /цел|копе|делит/i.test(odd?.error || '') && offerRow(oa1).price === '39000.00', odd);
    const t = sel(buyer2, 'terms', { offer_id: oa1 });
    check('во время торгов сводка называет причину, по которой выбрать нельзя', t.blockers?.some(b => b.code === 'auction'), t.blockers);
    check('выбор во время торгов отклоняется прежней проверкой, сделки нет', !!sel(buyer2, 'select', { offer_id: oa1, expected: t.version }).error && dealOf(WA) === '');
  }

  // ───────────────────────── 4. Выбор продавца ─────────────────────────
  section('4. Выбор продавца: версия условий, права, повторы');
  check('гость не может вызвать функцию выбора', /permission denied|Войди/.test(sel(null, 'terms', { offer_id: oPiece }).error || ''));
  check('посторонний не получает условия чужого предложения', /Предложение недоступно/.test(sel(stranger, 'terms', { offer_id: oPiece }).error || '') && /Предложение недоступно/.test(sel(stranger, 'select', { offer_id: oPiece, expected: {} }).error || ''));
  check('другой продавец того же желания не видит чужое предложение через функцию', /Предложение недоступно/.test(sel(s2, 'terms', { offer_id: oPiece }).error || ''));
  const st = sel(s1, 'terms', { offer_id: oPiece });
  check('автор предложения видит условия, но выбрать не может', st.is_buyer === false && /только покупатель/.test(sel(s1, 'select', { offer_id: oPiece, expected: st.version }).error || ''), st);
  const bt = sel(buyer, 'terms', { offer_id: oPiece });
  check('покупатель получает версию условий: сумма, описание, количество, единица', bt.is_buyer === true && bt.version.price === '4501.50' && bt.version.description === P1 && bt.version.quantity === 3 && bt.unit.unit === 'piece' && bt.unit.base_kop === 450150 && bt.unit.error == null && Array.isArray(bt.blockers) && bt.blockers.length === 0, bt);
  check('открытие сводки ничего не подтверждает: сделки нет', dealOf(W3) === '');
  const wrong = sel(buyer, 'select', { offer_id: oPiece, expected: { ...bt.version, price: '4000.00' } });
  check('выбор с устаревшей суммой не проходит: возвращены действующие условия', wrong.ok === false && wrong.changed === true && wrong.version.price === '4501.50' && dealOf(W3) === '', wrong);
  check('выбор с изменённым описанием или без версии не проходит', sel(buyer, 'select', { offer_id: oPiece, expected: { ...bt.version, description: bt.version.description + ' ' } }).changed === true && sel(buyer, 'select', { offer_id: oPiece }).changed === true && sel(buyer, 'select', { offer_id: oPiece, expected: 'x' }).changed === true && dealOf(W3) === '');
  check('неизвестное действие и неверный идентификатор отклоняются', /Неизвестное действие/.test(sel(buyer, 'drop', { offer_id: oPiece }).error || '') && /Предложение недоступно/.test(sel(buyer, 'terms', { offer_id: "x'; drop table public.deals; --" }).error || ''));
  const both = await together([[buyer, selSql('select', { offer_id: oPiece, expected: bt.version })], [buyer, selSql('select', { offer_id: oPiece, expected: bt.version })]]);
  check('два одновременных выбора: одна сделка, второй ответ — та же сделка', both.every(r => r.ok === true) && both[0].deal_id === both[1].deal_id && both.filter(r => r.repeated).length === 1 && admin(`select count(*) from public.deals where request_id = ${q(W3)}`) === '1', both);
  const D3 = dealOf(W3);
  check('повтор после потерянного ответа: та же сделка, без дубликата', (r => r.ok === true && r.repeated === true && r.deal_id === D3)(sel(buyer, 'select', { offer_id: oPiece, expected: bt.version })) && admin(`select count(*) from public.deals where request_id = ${q(W3)}`) === '1');
  check('другое предложение после выбора: «Продавец уже выбран»', /Продавец уже выбран/.test(sel(buyer, 'select', { offer_id: oKit, expected: sel(buyer, 'terms', { offer_id: oKit }).version }).error || ''));
  check('после выбора сводка сообщает, что продавец уже выбран', (t => t.deal_id === D3 && t.blockers.some(b => b.code === 'selected'))(sel(buyer, 'terms', { offer_id: oKit })));
  check('в снимке сделки — согласованные единица, цена и количество', (d => d.price === '4501.50' && d.description === P1 && d.quantity === 3)(dealRow(D3)), dealRow(D3));
  const WE = wish(buyer, 'Срок цены', { budget: 9000 }), oe = offer(s1, WE, 5000, T(['Единица цены: за всю работу'], 'Привезу завтра'));
  admin(`set session_replication_role = replica; update public.offers set valid_until = now() - interval '1 hour' where id = ${q(oe)}`);
  const te = sel(buyer, 'terms', { offer_id: oe });
  check('истёкший срок цены: причина названа, выбор отклонён, сделки нет', te.blockers.some(b => b.code === 'expired' && b.next === 'chat') && !!sel(buyer, 'select', { offer_id: oe, expected: te.version }).error && dealOf(WE) === '', te);
  const WL = wish(buyer, 'Прежний путь выбора'), ol = offer(s3, WL, 6500, 'Новый, гарантия год');
  check('прежняя функция выбора работает как раньше (старые версии сайта)', !run(buyer, `select to_jsonb(public.stand_select_offer(${q(ol)}::uuid, 6500, 'Новый, гарантия год')::text)`)?.error && dealOf(WL) !== '');
  const WC = wish(buyer, 'Условия меняются до выбора', { quantity: 2, budget: 50000 }), oc = offer(s1, WC, 40000, A1), tc = sel(buyer, 'terms', { offer_id: oc });
  admin(`set session_replication_role = replica; update public.offers set price = 38000, description = replace(description, 'Цена за единицу, ₽: 20000', 'Цена за единицу, ₽: 19000') where id = ${q(oc)}`);   // имитация ставки/обновления предложения между показом сводки и нажатием
  const rc = sel(buyer, 'select', { offer_id: oc, expected: tc.version });
  check('условия изменились, пока сводка была открыта: выбор не выполнен, возвращено «стало»', rc.ok === false && rc.changed === true && rc.version.price === '38000.00' && rc.unit.rate_kop === 1900000 && dealOf(WC) === '', rc);
  check('после новой проверки выбор на обновлённых условиях проходит', sel(buyer, 'select', { offer_id: oc, expected: rc.version }).ok === true && dealRow(dealOf(WC)).price === '38000.00');
  const DC = dealOf(WC);
  const WV = wish(buyer2, 'Наличие меняется до выбора', { budget: 9000 }), ov = offer(s2, WV, 6000, T(['Единица цены: за штуку', 'Цена за единицу, ₽: 6000', 'Количество единиц: 1', 'Получение товара: Самовывоз'])), tv = sel(buyer2, 'terms', { offer_id: ov });
  const av = run(s2, `select public.gimi_offer_availability_v119('set', ${J({ offer_id: ov, status: 'expected', expected_from: admin('select (current_date + 5)::text') })})`);   // настоящий путь: продавец сам изменил наличие
  const rv = sel(buyer2, 'select', { offer_id: ov, expected: tv.version });
  check('продавец изменил наличие (v119), пока сводка была открыта: выбор не выполнен, в «стало» — ожидаемое поступление', !av?.error && tv.version.availability === undefined && rv.ok === false && rv.changed === true && rv.version.availability?.status === 'expected' && dealOf(WV) === '', [av, rv]);
  check('после новой проверки выбор с новым наличием проходит', sel(buyer2, 'select', { offer_id: ov, expected: rv.version }).ok === true && dealOf(WV) !== '');
  admin(`set session_replication_role = replica; update public.offers set price = 1000, description = 'Совсем другие условия' where id = ${q(oc)}`);   // имитация более поздней правки предложения
  check('позднее изменение предложения не меняет принятые условия сделки', (d => d.price === '38000.00' && /Цена за единицу, ₽: 19000/.test(d.description))(dealRow(DC)) && terms(buyer, 'get', { deal_id: DC }).price === '38000.00', dealRow(DC));

  // ───────────────────────── 5. Условия сделки ─────────────────────────
  section('5. Сделка: изменение условий — только с согласия покупателя');
  const L = makeDeal(buyer, s4, 'Ремонт ноутбука', 3000, 'Сделаю за вечер, запчасти мои', { category: 'Услуги', budget: 5000 });
  const g0 = terms(buyer, 'get', { deal_id: L.deal });
  check('старая сделка: единица не определена, версия условий 1', g0.role === 'buyer' && g0.revision === 1 && g0.unit.declared === false && g0.price === '3000.00' && g0.pending === null && g0.can_propose === false && g0.can_decide === false, g0);
  check('продавец видит ту же сделку и может предложить уточнение', (g => g.role === 'seller' && g.can_propose === true)(terms(s4, 'get', { deal_id: L.deal })));
  check('гость и посторонний условия сделки не получают', /permission denied|Войди/.test(terms(null, 'get', { deal_id: L.deal }).error || '') && /Сделка недоступна/.test(terms(stranger, 'get', { deal_id: L.deal }).error || '') && /Сделка недоступна/.test(terms(stranger, 'get', { deal_id: 'нет' }).error || ''));
  const prop = (who, t, extra = {}) => terms(who, 'propose', { deal_id: L.deal, revision: 1, key: uuid(), terms: t, ...extra });
  check('покупатель и посторонний предложить изменение не могут', /предлагает продавец/.test(prop(buyer, { unit: 'job', total: '2500' }).error || '') && /Сделка недоступна/.test(prop(stranger, { unit: 'job', total: '2500' }).error || ''));
  for (const [name, t, pattern] of [
    ['нулевая ставка', { unit: 'hour', unit_price: '0' }, /больше нуля/], ['три знака копеек', { unit: 'hour', unit_price: '10.555' }, /копейки — не больше двух знаков/],
    ['ставка текстом', { unit: 'hour', unit_price: 'тысяча' }, /число/], ['пустая сумма', { unit: 'job', total: '' }, /Сумма за всю работу/], ['отрицательная сумма', { unit: 'job', total: '-5' }, /Сумма за всю работу/],
    ['неизвестная единица', { unit: 'week', unit_price: '5' }, /за штуку, за комплект, за час или за всю работу/], ['комплект без состава', { unit: 'kit', unit_price: '5', count: '2' }, /состав комплекта/],
    ['дробное количество комплектов', { unit: 'kit', unit_price: '5', count: '1.5', kit: 'набор' }, /целое число/], ['шаг часов 0,25', { unit: 'hour', unit_price: '100', hours: '0.25' }, /с шагом 0,5/],
    ['стоимость доставки текстом', { delivery: 'Доставка', shipping: 'fixed', shipping_cost: 'сто' }, /Стоимость доставки/], ['условия не объектом', 'x', /Проверь условия/]
  ]) check(`некорректное изменение — ${name} — отклонено`, pattern.test(prop(s4, t).error || ''), prop(s4, t));
  check('длинный комментарий отклонён', /Комментарий/.test(prop(s4, { unit: 'job', total: '2500' }, { comment: 'я'.repeat(301) }).error || ''));
  check('условия, совпадающие с действующими, не отправляются', /совпадают/.test(prop(s4, {}).error || ''));
  check('устаревшая версия условий отклоняется', /уже изменились/.test(terms(s4, 'propose', { deal_id: L.deal, revision: 7, key: uuid(), terms: { unit: 'job', total: '2500' } }).error || ''));
  check('ни одно отклонённое изменение не записано', admin(`select count(*) from gimi_v122_private.term_changes where deal_id = ${q(L.deal)}`) === '0');
  const key = uuid(), n0 = notes(buyer, 'Продавец предложил изменить условия сделки');
  const p1 = terms(s4, 'propose', { deal_id: L.deal, revision: 1, key, terms: { unit: 'hour', unit_price: '1200.50', hours: '2', extras: 'срочный выезд', extras_cost: '300' }, comment: 'Уточнили ставку и часы' });
  check('продавец предлагает: за час 1200.50 × 2 ч = 2401 — сумму посчитал сервер', p1.ok === true && p1.repeated === false && p1.pending.new_price === '2401.00' && p1.pending.new_unit.unit === 'hour' && p1.pending.new_unit.hours === 2 && p1.pending.new_unit.estimated === true && p1.pending.new_unit.extras_kop === 30000 && p1.pending.mine === true, p1);
  check('свободный текст описания сохранён, строки условий добавлены', p1.pending.new_description === 'Условия предложения:\nЕдиница цены: за час\nЦена за единицу, ₽: 1200.50\nСогласовано часов: 2\nДополнительные услуги: срочный выезд\nСтоимость дополнительных услуг, ₽: 300\n\nСделаю за вечер, запчасти мои', p1.pending.new_description);
  check('до согласия покупателя действуют прежние условия', dealRow(L.deal).price === '3000.00' && terms(buyer, 'get', { deal_id: L.deal }).price === '3000.00' && terms(buyer, 'get', { deal_id: L.deal }).revision === 1);
  check('покупатель получил одно уведомление', notes(buyer, 'Продавец предложил изменить условия сделки') === n0 + 1);
  const p1again = terms(s4, 'propose', { deal_id: L.deal, revision: 1, key, terms: { unit: 'hour', unit_price: '1200.50', hours: '2' } });
  check('повтор того же запроса (потерянный ответ): без дубликата и второго уведомления', p1again.ok === true && p1again.repeated === true && p1again.change_id === p1.change_id && admin(`select count(*) from gimi_v122_private.term_changes where deal_id = ${q(L.deal)}`) === '1' && notes(buyer, 'Продавец предложил изменить условия сделки') === n0 + 1, p1again);
  check('второе предложение, пока покупатель не ответил, отклоняется', /ещё не ответил/.test(prop(s4, { unit: 'job', total: '2500' }).error || ''));
  const gb = terms(buyer, 'get', { deal_id: L.deal });
  check('покупатель видит «было» и «стало» и может решить', gb.can_decide === true && gb.pending.old_price === '3000.00' && gb.pending.new_price === '2401.00' && gb.pending.mine === false && gb.pending.comment === 'Уточнили ставку и часы' && gb.pending.old_unit.declared === false, gb);
  check('подтвердить условия, пока есть неотвеченное изменение, нельзя', /Сначала ответь/.test(terms(buyer, 'agree', { deal_id: L.deal, revision: 1, flow_revision: frev(L.deal) }).error || '') && /Сначала ответь/.test(terms(s4, 'agree', { deal_id: L.deal, revision: 1, flow_revision: frev(L.deal) }).error || ''));
  check('продавец и посторонний принять изменение не могут', /может покупатель/.test(terms(s4, 'accept', { deal_id: L.deal, change_id: p1.change_id, revision: 1 }).error || '') && /Сделка недоступна/.test(terms(stranger, 'accept', { deal_id: L.deal, change_id: p1.change_id, revision: 1 }).error || ''));
  check('принятие с устаревшей версией или чужим номером изменения отклоняется', /изменились/.test(terms(buyer, 'accept', { deal_id: L.deal, change_id: p1.change_id, revision: 5 }).error || '') && /не найдено/.test(terms(buyer, 'accept', { deal_id: L.deal, change_id: uuid(), revision: 1 }).error || '') && /изменились/.test(terms(buyer, 'accept', { deal_id: L.deal, change_id: p1.change_id }).error || '') && dealRow(L.deal).price === '3000.00');
  const acc = await together([[buyer, termsSql('accept', { deal_id: L.deal, change_id: p1.change_id, revision: 1 })], [buyer, termsSql('accept', { deal_id: L.deal, change_id: p1.change_id, revision: 1 })]]);
  check('два одновременных принятия: условия обновлены один раз, версия 2', acc.every(r => r.ok === true) && acc.filter(r => r.repeated).length === 1 && acc.every(r => r.revision === 2) && dealRow(L.deal).price === '2401.00' && notes(s4, 'Покупатель принял новые условия') === 1, acc);
  check('чек сделки показывает действующую сумму', admin(`select price::text from hochu_growth_private.receipts where deal_id = ${q(L.deal)}`) === '2401.00');
  check('само предложение продавца не изменилось', (o => o.price === '3000.00' && o.description === 'Сделаю за вечер, запчасти мои')(offerRow(L.offer)));
  check('повторное принятие — без изменений', (r => r.ok === true && r.repeated === true && r.revision === 2)(terms(buyer, 'accept', { deal_id: L.deal, change_id: p1.change_id, revision: 1 })));
  check('в истории — принятое изменение с «было» и «стало»', (h => h.length === 1 && h[0].status === 'accepted' && h[0].old_price === '3000.00' && h[0].new_price === '2401.00')(terms(buyer, 'get', { deal_id: L.deal }).history));
  // отклонение и отзыв
  const p2 = terms(s4, 'propose', { deal_id: L.deal, revision: 2, key: uuid(), terms: { unit: 'hour', unit_price: '1200.50', hours: '' } });
  check('час без часов: сумма = ставка, итог не определён', p2.ok === true && p2.pending.new_price === '1200.50' && p2.pending.new_unit.open === true && !/Согласовано часов/.test(p2.pending.new_description), p2);
  check('покупатель отклоняет: условия прежние, продавец уведомлён, повтор без дубликата', terms(buyer, 'decline', { deal_id: L.deal, change_id: p2.change_id }).ok === true && terms(buyer, 'decline', { deal_id: L.deal, change_id: p2.change_id }).repeated === true && dealRow(L.deal).price === '2401.00' && terms(buyer, 'get', { deal_id: L.deal }).revision === 2 && notes(s4, 'Покупатель отклонил изменение условий') === 1);
  check('отклонённое изменение принять уже нельзя', /неактуально/.test(terms(buyer, 'accept', { deal_id: L.deal, change_id: p2.change_id, revision: 2 }).error || ''));
  const p3 = terms(s4, 'propose', { deal_id: L.deal, revision: 2, key: uuid(), terms: { unit: 'job', total: '2600' } });
  check('покупатель отозвать чужое предложение не может; продавец отзывает; повтор без ошибки', /может продавец/.test(terms(buyer, 'withdraw', { deal_id: L.deal, change_id: p3.change_id }).error || '') && terms(s4, 'withdraw', { deal_id: L.deal, change_id: p3.change_id }).ok === true && terms(s4, 'withdraw', { deal_id: L.deal, change_id: p3.change_id }).repeated === true);
  check('отозванное изменение принять нельзя, условия прежние', /неактуально/.test(terms(buyer, 'accept', { deal_id: L.deal, change_id: p3.change_id, revision: 2 }).error || '') && dealRow(L.deal).price === '2401.00');
  const race = await together([[s4, termsSql('propose', { deal_id: L.deal, revision: 2, key: uuid(), terms: { unit: 'job', total: '2700' } })], [s4, termsSql('propose', { deal_id: L.deal, revision: 2, key: uuid(), terms: { unit: 'job', total: '2800' } })]]);
  check('два одновременных предложения: ждёт ответа только одно', race.filter(r => r.ok === true).length === 1 && race.filter(r => /ещё не ответил/.test(r.error || '')).length === 1 && admin(`select count(*) from gimi_v122_private.term_changes where deal_id = ${q(L.deal)} and status = 'pending'`) === '1', race);
  const live = terms(buyer, 'get', { deal_id: L.deal }).pending;
  check('пока сводка покупателя открыта, продавец отозвал и предложил другое: старое принять нельзя', terms(s4, 'withdraw', { deal_id: L.deal, change_id: live.id }).ok === true && isId(terms(s4, 'propose', { deal_id: L.deal, revision: 2, key: uuid(), terms: { unit: 'job', total: '2900' } }).change_id) && /неактуально/.test(terms(buyer, 'accept', { deal_id: L.deal, change_id: live.id, revision: 2 }).error || '') && dealRow(L.deal).price === '2401.00');
  terms(buyer, 'decline', { deal_id: L.deal, change_id: terms(buyer, 'get', { deal_id: L.deal }).pending.id });

  section('6. Количество, доставка, подтверждение условий, этапы');
  const Q = makeDeal(buyer, s2, 'Три монитора', 60000, 'Три новых монитора', { quantity: 3, budget: 70000 });
  const pq = terms(s2, 'propose', { deal_id: Q.deal, revision: 1, key: uuid(), terms: { unit: 'piece', unit_price: '19000.50', count: '99', delivery: 'Доставка', shipping: 'fixed', shipping_cost: '700' } });
  check('за штуку: количество берётся из сделки (3), а не от клиента (99): 19000.50 × 3 = 57001.50', pq.ok === true && pq.pending.new_price === '57001.50' && pq.pending.new_unit.count === 3 && /Количество единиц: 3\n/.test(pq.pending.new_description) && /Стоимость доставки, ₽: 700/.test(pq.pending.new_description), pq);
  check('доставка хранится отдельно от базовой стоимости', (i => i.base_kop === 5700150)(pq.pending.new_unit) && U.totals(U.parse(pq.pending.new_price, pq.pending.new_description), U.shipping(pq.pending.new_description), { goods: true }).totalKop === 5700150 + 70000);
  check('покупатель принимает; этап сделки не меняется', terms(buyer, 'accept', { deal_id: Q.deal, change_id: pq.change_id, revision: 1 }).ok === true && admin(`select stage from hochu_workspace_private.flow where deal_id = ${q(Q.deal)}`) === 'selected' && dealRow(Q.deal).quantity === 3);
  check('подтверждение условий с устаревшей версией отклоняется', /изменились/.test(terms(buyer, 'agree', { deal_id: Q.deal, revision: 1, flow_revision: frev(Q.deal) }).error || '') && admin(`select buyer_agreed from hochu_workspace_private.flow where deal_id = ${q(Q.deal)}`) === 'f');
  const ag = terms(buyer, 'agree', { deal_id: Q.deal, revision: 2, flow_revision: frev(Q.deal) });
  check('покупатель подтверждает действующие условия; повтор — без ошибки и дубликата', ag.ok === true && ag.repeated === false && ag.buyer_agreed === true && (r => r.ok === true && r.repeated === true)(terms(buyer, 'agree', { deal_id: Q.deal, revision: 2, flow_revision: 0 })), ag);
  check('посторонний подтвердить условия не может', /Сделка недоступна/.test(terms(stranger, 'agree', { deal_id: Q.deal, revision: 2, flow_revision: frev(Q.deal) }).error || ''));
  const ag2 = terms(s2, 'agree', { deal_id: Q.deal, revision: 2, flow_revision: frev(Q.deal) });
  check('после подтверждения продавцом условия согласованы (прежний этап сделки)', ag2.ok === true && ag2.stage === 'agreed' && ag2.buyer_agreed && ag2.seller_agreed, ag2);
  check('прежние этапы сделки работают дальше', !flow(s2, 'deal_step', { deal_id: Q.deal, step: 'ready', revision: frev(Q.deal) })?.error, admin(`select stage from hochu_workspace_private.flow where deal_id = ${q(Q.deal)}`));
  const X = makeDeal(buyer, s3, 'Отменённая сделка', 5000, 'Новый, гарантия год');
  flow(buyer, 'deal_step', { deal_id: X.deal, step: 'cancel', reason: 'Передумал, проверка стенда', revision: frev(X.deal) });
  check('в отменённой сделке условия уже не меняются', dealRow(X.deal).status === 'cancelled' && /уже не меняются/.test(terms(s3, 'propose', { deal_id: X.deal, revision: 1, key: uuid(), terms: { unit: 'job', total: '4000' } }).error || '') && terms(s3, 'get', { deal_id: X.deal }).can_propose === false, [dealRow(X.deal)]);

  section('7. Сотрудник магазина (v120): видит условия, но не согласует');
  admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(owner)}, 'business', now() + interval '30 days', 'Проверка на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
  const shop = admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(owner)}, 'Магазин v122', ${q('https://example.test/' + stamp)}, 'Екатеринбург') returning id`);
  social(owner, 'team_invite', { shop_id: shop, user_id: staff, role: 'manager' }); social(staff, 'team_accept', { shop_id: shop, accept: true });
  const Sd = makeDeal(buyer2, owner, 'Сделка магазина', 8000, 'Новый, гарантия год');
  const asg = run(owner, `select public.gimi_deal_team_v120('assign', ${J({ deal_id: Sd.deal, employee_id: staff, tasks: ['chat'] })})`);
  check('(посев) сотрудник назначен ответственным', !asg?.error, asg);
  const sp = terms(owner, 'propose', { deal_id: Sd.deal, revision: 1, key: uuid(), terms: { unit: 'job', total: '7500' } });
  check('назначенный сотрудник видит условия и предложенное изменение', (g => g.role === 'staff' && g.price === '8000.00' && g.pending?.new_price === '7500.00' && g.can_propose === false && g.can_decide === false)(terms(staff, 'get', { deal_id: Sd.deal })), terms(staff, 'get', { deal_id: Sd.deal }));
  check('сотрудник не может предложить, принять, отклонить, отозвать или подтвердить условия', ['propose', 'accept', 'decline', 'withdraw', 'agree'].every(a => /согласуют покупатель и продавец/.test(terms(staff, a, { deal_id: Sd.deal, change_id: sp.change_id, revision: 1, key: uuid(), terms: { unit: 'job', total: '1' }, flow_revision: frev(Sd.deal) }).error || '')) && dealRow(Sd.deal).price === '8000.00');
  check('неназначенный участник команды условия не видит', (() => { const other = user('other'); social(owner, 'team_invite', { shop_id: shop, user_id: other, role: 'manager' }); social(other, 'team_accept', { shop_id: shop, accept: true }); return /Сделка недоступна/.test(terms(other, 'get', { deal_id: Sd.deal }).error || ''); })());

  section('8. Права и состав изменений');
  check('таблицы версии условий закрыты от прямого доступа', ['deal_terms', 'term_changes'].every(t => /permission denied/.test(run(buyer, `select to_jsonb(count(*)) from gimi_v122_private.${t}`).error || '') && /permission denied/.test(run(null, `select to_jsonb(count(*)) from gimi_v122_private.${t}`).error || '')));
  check('служебные функции закрыты от прямого вызова', /permission denied/.test(run(buyer, `select gimi_v122_private.deal_state(${q(L.deal)}, ${q(buyer)})`).error || '') && /permission denied/.test(run(buyer, `select gimi_v122_private.set_lines('x', '{}'::jsonb)`).error || ''));
  check('прямое изменение условий сделки участником закрыто', /permission denied|row-level security/.test(run(s4, `update public.deals set offer_price = 1 where id = ${q(L.deal)} returning to_jsonb(id)`).error || '') || dealRow(L.deal).price === '2401.00');
  check('проверки при записи стоят только на предложениях и желаниях; совместные покупки не затронуты', admin(`select string_agg(tgrelid::regclass::text, ',' order by tgrelid::regclass::text) from pg_trigger where tgname = 'b_price_unit_v122'`) === 'offers,requests' || admin(`select string_agg(tgrelid::regclass::text, ',' order by tgrelid::regclass::text) from pg_trigger where tgname = 'b_price_unit_v122'`) === 'public.offers,public.requests', admin(`select string_agg(tgrelid::regclass::text, ',' order by tgrelid::regclass::text) from pg_trigger where tgname = 'b_price_unit_v122'`));
  check('функции раздела: выполнение только для вошедших', admin(`select string_agg(p.proname || ':' || has_function_privilege('anon', p.oid, 'execute') || ':' || has_function_privilege('authenticated', p.oid, 'execute'), ',' order by 1) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('gimi_selection_v122', 'gimi_deal_terms_v122')`) === 'gimi_deal_terms_v122:false:true,gimi_selection_v122:false:true');

  section('9. Откат');
  let rb = false; try { rb = execFileSync('psql', ['-X', '-At', '-c', `select 1 from pg_database where datname = ${q(DB + '_rb')}`], { env, encoding: 'utf8' }).trim() === '1'; } catch {}
  if (!rb) console.log(`  --  нет базы ${DB}_rb (копия структуры до миграции) — откат в этом прогоне не проверен`);
  else {
    const envRb = { ...env, PGDATABASE: DB + '_rb' };
    const dump = () => execFileSync('pg_dump', ['-s'], { env: envRb, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).split('\n').filter(l => !/^\\(un)?restrict /.test(l)).join('\n');
    const file = f => execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', path.join(ROOT, f)], { env: envRb, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const clean = execFileSync('psql', ['-X', '-At', '-c', `select to_regnamespace('gimi_v122_private') is null`], { env: envRb, encoding: 'utf8' }).trim() === 't';
    check('(посев) в копии для отката миграции ещё нет', clean);
    if (clean) {
      const before = dump();
      file('supabase/migrations/20261219130000_gimi_price_unit_v122.sql');
      const mid = dump();
      file('supabase/rollback/20261219130000_gimi_price_unit_v122_rollback.sql');
      const after = dump();
      check('миграция меняет структуру, откат возвращает её в точности к исходной', mid !== before && after === before, { before: before.length, mid: mid.length, after: after.length });
      file('supabase/migrations/20261219130000_gimi_price_unit_v122.sql'); file('supabase/migrations/20261219130000_gimi_price_unit_v122.sql');
      check('миграцию можно применить повторно без ошибок', dump() === mid);
      file('supabase/rollback/20261219130000_gimi_price_unit_v122_rollback.sql'); file('supabase/rollback/20261219130000_gimi_price_unit_v122_rollback.sql');
      check('повторный откат безопасен, копия возвращена в исходное состояние', dump() === before);
    }
  }

  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error('Тест прерван:', error); process.exit(1); });
