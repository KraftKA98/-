// Навык Алисы (v146): разбор фраз и диалог без сети и без базы. Запуск: node supabase/tests/alice_v146_test.mjs
import { readFileSync } from 'node:fs';
import { handleAlice, parseWish, extractBudget, extractCity, guessCategory, CATEGORY_RULES, TEXTS, rub } from '../functions/gimi-alice-v146/alice-core.mjs';
import { CATEGORIES, CITIES } from '../functions/gimi-alice-v146/data.mjs';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail))); };

// ---------- Разбор фраз: [фраза, название, бюджет, город, состояние, раздел]
const PHRASES = [
  ['хочу купить зимние шины r16 до 20 тысяч', 'Зимние шины R16', 20000, null, '', 'Шины и диски'],
  ['хочу купить зимние шины r16 до 20000 в екатеринбурге', 'Зимние шины R16', 20000, 'Екатеринбург', '', 'Шины и диски'],
  ['ищу айфон 15 256 гб до 80000 рублей в екатеринбурге', 'Айфон 15 256 гб', 80000, 'Екатеринбург', '', 'Телефоны и аксессуары'],
  ['куплю диван б/у в нижнем новгороде за 15 тысяч', 'Диван', 15000, 'Нижний Новгород', 'Б/у', 'Диваны и кресла'],
  ['нужен велосипед', 'Велосипед', null, null, '', 'Велосипеды'],
  ['найди ноутбук от 40 до 60 тысяч в ростове-на-дону', 'Ноутбук', 60000, 'Ростов-на-Дону', '', 'Ноутбуки'],
  ['хочу новый холодильник в питере не дороже 45 тысяч рублей', 'Холодильник', 45000, 'Санкт-Петербург', 'Новое', 'Холодильники'],
  ['детская коляска до 10 тысяч в набережных челнах', 'Детская коляска', 10000, 'Набережные Челны', '', 'Коляски и автокресла'],
  ['купить телевизор 55 дюймов до 50 тысяч', 'Телевизор 55 дюймов', 50000, null, '', 'Телевизоры и проекторы'],
  ['подарок на новый год до 3000 рублей в москве', 'Подарок на новый год', 3000, 'Москва', '', 'Подарки и сувениры'],
  ['монитор 27 дюймов бюджет 25к', 'Монитор 27 дюймов', 25000, null, '', 'Мониторы'],
  ['квартиру в казани до 5 миллионов', 'Квартиру', 5000000, 'Казань', '', 'Квартиры'],
  ['стиральная машина полторы тысячи рублей', 'Стиральная машина', 1500, null, '', 'Стиральные машины'],
  ['шины до 20', 'Шины', 20000, null, '', 'Шины и диски'],
  ['Хочу купить пылесос, до 12 000 ₽, Самара', 'Пылесос самара', 12000, null, '', 'Пылесосы и уборочная техника'],
  ['алиса найди мне пожалуйста гитару подержанную в новосибирске за 7 тысяч', 'Гитару', 7000, 'Новосибирск', 'Б/у', 'Музыкальные инструменты'],
  ['хочу плейстейшн 5 с рук до 35 тыс в краснодаре', 'Плейстейшн 5', 35000, 'Краснодар', 'Б/у', 'Игры и приставки'],
  ['ищу репетитора по математике в туле до 1500 рублей', 'Репетитора по математике', 1500, 'Тула', '', 'Обучение и репетиторы'],
  ['нужна духовка до 30 тысяч', 'Духовка', 30000, null, '', 'Плиты и духовые шкафы'],
  ['хочу духи шанель до 10 тысяч', 'Духи шанель', 10000, null, '', 'Парфюмерия'],
  ['куплю плитку для ванной 20 квадратных метров до 40 тысяч', 'Плитку для ванной 20 квадратных метров', 40000, null, '', 'Плитка и керамогранит'],
  ['хочу купить машину в хорошем состоянии до полутора миллионов', 'Машину в хорошем состоянии до полутора миллионов', null, null, '', 'Легковые автомобили'], // ошибка распознавания: сумму словами не понять — спросим
  ['зимние жины эр 16 до двадцати тысяч', 'Зимние жины эр 16 до двадцати тысяч', null, null, '', 'Другое'], // искажённая фраза: ничего не выдумываем
  ['хочу купить самокат ребенку в городе сочи примерно 8 тысяч', 'Самокат ребенку', 8000, 'Сочи', '', 'Самокаты и гироскутеры'],
  ['найди кроссовки найк 42 размер до 9 тысяч рублей в спб', 'Кроссовки найк 42 размер', 9000, 'Санкт-Петербург', '', 'Обувь'],
  ['хочу стол в белом цвете до 7 тысяч', 'Стол в белом цвете', 7000, null, '', 'Столы и стулья'], // «в белом» — не город Белый
  ['попроси гимми найти велосипед до 15 тысяч в казани', 'Велосипед', 15000, 'Казань', '', 'Велосипеды'],
  ['ищу работу', 'Работу', null, null, '', 'Другое'],
];
for (const [text, title, budget, city, condition, category] of PHRASES) {
  const p = parseWish(text);
  check(`фраза: «${text}»`, p.title === title && p.budget === budget && p.city === city && p.condition === condition && p.category === category, p);
}
check('в наборе не меньше 20 фраз', PHRASES.length >= 20);
let p = parseWish('хочу купить лыжи в орле до 5 тысяч', { tokens: ['хочу', 'купить', 'лыжи', 'в', 'орле', 'до', '5', 'тысяч'], entities: [{ type: 'YANDEX.GEO', tokens: { start: 3, end: 5 }, value: { city: 'орёл' } }] });
check('город из сущности YANDEX.GEO, когда словарь не справился', p.city === 'Орёл' && p.title === 'Лыжи' && p.budget === 5000, p);
p = parseWish('лыжи', { tokens: ['лыжи'], entities: [{ type: 'YANDEX.GEO', tokens: { start: 0, end: 1 }, value: { city: 'нью-йорк' } }] });
check('чужой город из YANDEX.GEO не подставляется', p.city === null, p);
check('бюджет: свободный ответ «25»', extractBudget('25', { loose: true }).budget === 25000);
check('бюджет: «500 рублей» остаётся 500', extractBudget('500 рублей').budget === 500);
check('бюджет: дюймы, годы и гигабайты не деньги', [ 'телевизор 55 дюймов', 'ребенку от 3 лет', 'телефон на 256 гб', 'за 2 года' ].every(t => extractBudget(t).budget === null));
check('бюджет: сумма выше миллиарда не принимается', extractBudget('до 5000 миллионов').budget === null);
check('город: свободный ответ «екатеринбург» и «в твери»', extractCity('екатеринбург', { loose: true }).city === 'Екатеринбург' && extractCity('в твери').city === 'Тверь');
check('город: слово без предлога в обычной фразе городом не считается', extractCity('куплю орел из бронзы').city === null);
check('словарь разделов ссылается только на разделы сайта', CATEGORY_RULES.every(([, cat]) => CATEGORIES.includes(cat)), CATEGORY_RULES.filter(([, c]) => !CATEGORIES.includes(c)).map(r => r[1]));
check('неизвестная вещь — раздел «Другое»', guessCategory('штуковина непонятная') === 'Другое' && CATEGORIES.includes('Другое') && CITIES.length > 1000);
check('сумма читается с пробелами', rub(20000) === '20 000 ₽');

// ---------- Диалог на подставной базе
function fakeDb() {
  const s = { drafts: new Map(), oldDb: false, slow: false, failOnce: false, links: new Map(), codes: new Map(), wishes: [], calls: [], limit: false, fail: false, publishReason: '' , profileCity: '' };
  const key = a => a.p_user_id || a.p_app_id;
  return { s, async rpc(name, a) {
    s.calls.push(name);
    if (s.fail) throw new Error('db down');
    if (s.failOnce) { s.failOnce = false; throw new Error('db slow'); }
    if (name === 'gimi_alice_touch_v146') return s.limit ? { limited: true, linked: false } : { limited: false, linked: s.links.has(a.p_user_id) || s.links.has(a.p_app_id), city: s.profileCity };
    if (name === 'gimi_alice_code_v146') { const code = String(100000 + s.codes.size * 7919 + 381527).slice(-6); s.codes.set(code, key(a)); return { ok: true, code }; }
    if (name === 'gimi_alice_unlink_voice_v146') { s.links.delete(a.p_user_id); s.links.delete(a.p_app_id); return { ok: true }; }
    if (name === 'gimi_alice_publish_v146' && s.oldDb && 'p_draft' in a) throw new Error('gimi_alice_publish_v146: 404'); // база без параметра p_draft
    if (name === 'gimi_alice_publish_v146' && a.p_draft && s.drafts.has(a.p_draft)) return { ok: true, id: s.drafts.get(a.p_draft), repeat: true };
    if (name === 'gimi_alice_publish_v146') { if (s.publishReason) return { ok: false, reason: s.publishReason }; const id = '00000000-0000-4000-8000-00000000000' + (s.wishes.length + 1); s.wishes.push({ id, title: a.p_title, city: a.p_city, budget: a.p_budget, category: a.p_category, description: a.p_description, offers: 0, min_price: null }); if (a.p_draft) s.drafts.set(a.p_draft, id); if (s.slow) throw new Error('gimi_alice_publish_v146: The operation was aborted due to timeout'); return { ok: true, id }; }
    if (name === 'gimi_alice_wishes_v146') return { ok: true, wishes: s.wishes.slice(-3).reverse() };
    throw new Error('unexpected ' + name);
  } };
}
let n = 0;
const reqOf = (command, state = {}, { user = 'U'.repeat(64), app = 'A'.repeat(64), isNew = false, skill = 'skill-1', utter, nlu, danger = false } = {}) => ({
  meta: { locale: 'ru-RU', timezone: 'UTC', client_id: 'test', interfaces: { screen: {} } },
  request: { command, original_utterance: utter ?? command, type: 'SimpleUtterance', markup: danger ? { dangerous_context: true } : undefined, nlu: nlu || { tokens: command.split(' ').filter(Boolean), entities: [], intents: {} } },
  session: { message_id: n++, session_id: 's1', skill_id: skill, ...(user ? { user: { user_id: user } } : {}), application: { application_id: app }, new: isNew },
  state: { session: state, user: {}, application: {} }, version: '1.0',
});
const logs = [];
const run = async (db, command, state, opts = {}) => (await handleAlice({ body: reqOf(command, state, opts), db, env: opts.env || { ALICE_SKILL_ID: 'skill-1' }, log: t => logs.push(t) }));
const valid = r => r.status === 200 && r.json.version === '1.0' && typeof r.json.response.text === 'string' && r.json.response.text.length > 0 && r.json.response.text.length <= 1024 && typeof r.json.response.end_session === 'boolean'
  && (!r.json.response.tts || r.json.response.tts.length <= 1024) && new TextEncoder().encode(JSON.stringify(r.json.session_state)).length <= 1024 && (r.json.response.buttons || []).every(b => b.title && b.title.length <= 64);

let db = fakeDb(), r = await run(db, '', {}, { isNew: true });
const code1 = [...db.s.codes.keys()][0];
check('новый пользователь: слышит код из 6 цифр по одной и срок', valid(r) && r.json.response.text.includes('Твой код: ' + code1.split('').join(' ')) && /Код действует 10 минут/.test(r.json.response.text) && /раздел «Алиса»/.test(r.json.response.text), r.json);
check('в озвучке цифры разделены паузами', code1.split('').every(d => r.json.response.tts.includes(d)) && /sil <\[\d+\]>/.test(r.json.response.tts));
check('на экране кнопка «Открыть гими.рф» со ссылкой на сайт', r.json.response.buttons.some(b => b.title === 'Открыть гими.рф' && b.url.startsWith('https://xn--c1akap.xn--p1ai/')));
let st = r.json.session_state;
r = await run(db, 'готово', st);
check('код не введён: тот же код повторяется, новый не создаётся', valid(r) && r.json.response.text.includes(code1.split('').join(' ')) && db.s.codes.size === 1 && /Пока не вижу привязки/.test(r.json.response.text), r.json.response.text);
db.s.links.set('U'.repeat(64), 'user-1');
r = await run(db, 'готово', r.json.session_state);
check('после привязки на сайте: приветствие с примером', valid(r) && /Аккаунт привязан/.test(r.json.response.text) && !r.json.session_state.code);
r = await run(db, '', {}, { isNew: true });
check('привязанный пользователь: приветствие из задания', r.json.response.text === TEXTS.greet && r.json.response.end_session === false);
r = await run(db, 'хочу купить зимние шины r16 до 20 тысяч', {});
check('нет города: один уточняющий вопрос', valid(r) && r.json.response.text === TEXTS.askCity && r.json.session_state.step === 'city', r.json);
r = await run(db, 'екатеринбург', r.json.session_state, { nlu: { tokens: ['екатеринбург'], entities: [{ type: 'YANDEX.GEO', tokens: { start: 0, end: 1 }, value: { city: 'екатеринбург' } }] } });
check('подтверждение: «Публикую: зимние шины R16, до 20 000 ₽, Екатеринбург. Верно?»', r.json.response.text === 'Публикую: зимние шины R16, до 20 000 ₽, Екатеринбург. Верно?' && r.json.session_state.step === 'confirm', r.json.response.text);
st = r.json.session_state;
r = await run(db, 'измени бюджет на 25', st);
check('«измени бюджет на 25» → 25 000 ₽, снова подтверждение', /до 25 000 ₽, Екатеринбург\. Верно\?/.test(r.json.response.text) && db.s.wishes.length === 0, r.json.response.text);
r = await run(db, 'нет', r.json.session_state);
check('«нет»: спрашивает, что изменить, ничего не публикует', r.json.response.text === TEXTS.askEdit && db.s.wishes.length === 0);
r = await run(db, 'город казань', r.json.session_state);
check('«город Казань» меняет город', /Казань\. Верно\?/.test(r.json.response.text), r.json.response.text);
r = await run(db, 'ну не знаю', r.json.session_state);
check('непонятный ответ на подтверждение: не публикует, переспрашивает', db.s.wishes.length === 0 && /Скажи «да»/.test(r.json.response.text));
r = await run(db, 'да', r.json.session_state);
const w = db.s.wishes[0];
check('«да»: публикация через функцию сайта с названием, бюджетом, городом и разделом', valid(r) && w && w.title === 'Зимние шины R16' && w.budget === 25000 && w.city === 'Казань' && w.category === 'Шины и диски', w);
check('после публикации: «Готово!…» и кнопка «Открыть желание» со ссылкой на желание', r.json.response.text === TEXTS.done && r.json.response.buttons.some(b => b.title === 'Открыть желание' && b.url.endsWith('?wish=' + w.id)) && !r.json.session_state.step, r.json);
r = await run(db, 'да', r.json.session_state);
check('повторное «да» не публикует второй раз', db.s.wishes.length === 1);
let withCard = await run(db, 'да', { step: 'confirm', d: { t: 'Диван', k: 'Диваны и кресла', b: 5000, c: 'Москва', n: 'Б/у' } }, { env: { ALICE_SKILL_ID: 'skill-1', ALICE_IMAGE_ID: '1/abc' } });
check('с загруженной картинкой навыка ответ содержит карточку BigImage', withCard.json.response.card?.type === 'BigImage' && withCard.json.response.card.image_id === '1/abc' && withCard.json.response.card.button.url.includes('?wish=') && /Состояние: Б\/у/.test(db.s.wishes[1].description));
db.s.wishes[0].offers = 2; db.s.wishes[0].min_price = 18500; db.s.wishes[0].seller_phone = '+79990000000';
r = await run(db, 'есть ли отклики', {});
check('«есть ли отклики?»: число откликов и минимальная цена, без личных данных', valid(r) && /«Зимние шины R16» — 2 отклика, цена от 18 500 ₽/.test(r.json.response.text) && /«Диван» — откликов пока нет/.test(r.json.response.text) && !/7999|\+7/.test(JSON.stringify(r.json)) && r.json.response.buttons.every(b => b.url.includes('?wish=')), r.json.response.text);
r = await run(db, 'что по моим желаниям', {});
check('«что по моим желаниям?» понимается так же', /Зимние шины/.test(r.json.response.text));
db.s.profileCity = 'Самара';
r = await run(db, 'ищу пылесос до 12 тысяч', {});
check('город не назван — берётся из профиля', r.json.response.text === 'Публикую: пылесос, до 12 000 ₽, Самара. Верно?', r.json.response.text);
r = await run(db, 'отмена', r.json.session_state);
check('«отмена» сбрасывает черновик', r.json.response.text === TEXTS.cancelled && !r.json.session_state.step);
r = await run(db, 'хочу купить', {});
check('нет названия: вопрос «что именно»', r.json.response.text === TEXTS.askTitle && r.json.session_state.step === 'title');
r = await run(db, 'велосипед', r.json.session_state);
check('после названия спрашивает бюджет (на сайте он обязателен)', r.json.response.text === TEXTS.askBudget && r.json.session_state.step === 'budget', r.json.response.text);
r = await run(db, 'не знаю', r.json.session_state);
check('без суммы не публикует, просит назвать примерную', r.json.response.text === TEXTS.askBudgetAgain);
r = await run(db, '15 тысяч', r.json.session_state);
check('ответ «15 тысяч» → подтверждение', r.json.response.text === 'Публикую: велосипед, до 15 000 ₽, Самара. Верно?', r.json.response.text);
for (const [reason, re] of [['limit_day', /максимум за сутки/], ['quota', /подписка покупателя — на сайте, на странице «Тарифы»/], ['account', /недоступна/], ['other', /Не получилось опубликовать/]]) {
  db.s.publishReason = reason;
  const x = await run(db, 'да', r.json.session_state);
  check(`отказ сайта (${reason}) объясняется простыми словами`, valid(x) && re.test(x.json.response.text) && !/limit|exception|error|P0001/i.test(x.json.response.text), x.json.response.text);
}
db.s.publishReason = '';
r = await run(db, 'помощь', {}); check('«Помощь» — рассказ о командах', r.json.response.text === TEXTS.help && r.json.response.end_session === false);
// 164.3.72 (аудит, п. 018): навык говорит на «ты», как сайт; на экране ГИММИ, вслух — «Гимми».
check('«Помощь»: на экране ГИММИ, вслух «Гимми»', /на ГИММИ/.test(r.json.response.text) && /на Гимми/.test(r.json.response.tts) && !/ГИММИ/.test(r.json.response.tts), r.json.response.tts);
{
  const source = readFileSync(new URL('../functions/gimi-alice-v146/alice-core.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  const formal = source.match(/(?<![А-Яа-яё])(?:[Вв]ы|[Вв]ас|[Вв]ам|[Вв]аш[а-яё]*|[А-Яа-яё]+(?:айте|ите|жете|ойте))(?![А-Яа-яё])/g)?.filter(word => word !== 'сайте') || [];
  check('в фразах навыка нет обращения на «вы»', formal.length === 0, formal);
}
r = await run(db, 'что ты умеешь', {}); check('«Что ты умеешь?» — коротко о возможностях', r.json.response.text === TEXTS.can);
r = await run(db, 'хватит', {}); check('«хватит» завершает разговор', r.json.response.end_session === true && r.json.response.text === TEXTS.bye);
r = await run(db, 'все верно', { step: 'confirm', d: { t: 'Диван', k: 'Диваны и кресла', b: 5000, c: 'Москва', n: '' } }); check('«всё верно» при подтверждении — согласие, а не выход', r.json.response.text === TEXTS.done);
r = await run(db, 'хочу купить ружье', {}, { danger: true }); check('опасная тема (метка Яндекса): желание не создаётся', r.json.response.text === TEXTS.danger && !r.json.session_state.step);
const before = db.s.calls.length; r = await run(db, '', {}, { utter: 'ping' });
check('проверка Яндекса ping: ответ без обращения к базе', valid(r) && db.s.calls.length === before);
r = await run(db, 'привет', {}, { skill: 'other-skill' }); check('чужой навык (skill_id не совпал): 404', r.status === 404);
logs.length = 0; r = await run(db, 'помощь', {}, { skill: 'any', env: {} });
check('секрет навыка ещё не задан: запрос проходит, в журнале предупреждение', r.status === 200 && logs.some(t => /ALICE_SKILL_ID не задан/.test(t)));
r = await run(db, 'отвяжи аккаунт', {});
check('«отвяжи аккаунт»: привязка удалена, разговор завершён', db.s.links.size === 0 && r.json.response.text === TEXTS.unlinked && r.json.response.end_session === true);
r = await run(db, 'хочу купить шины', {});
check('после отвязки снова просит привязать и даёт новый код', /привяжи аккаунт/.test(r.json.response.text) && db.s.codes.size === 2);
db = fakeDb(); r = await run(db, '', {}, { user: '', isNew: true });
check('без входа в Яндекс работает по идентификатору приложения', valid(r) && [...db.s.codes.values()][0] === 'A'.repeat(64));
db.s.limit = true; r = await run(db, 'хочу купить шины', {}); check('слишком частые запросы: вежливая просьба подождать', r.json.response.text === TEXTS.busy); db.s.limit = false;
db.s.failOnce = true; r = await run(db, 'хочу купить шины', {}); check('разовая заминка базы: запрос повторяется, пользователь её не замечает', r.json.response.text !== TEXTS.fail, r.json.response.text);
db.s.fail = true; r = await run(db, 'хочу купить шины', { step: 'city', d: { t: 'Шины', k: 'Шины и диски', b: 0, c: '', n: '' } });
check('сбой базы: вежливая фраза, код 200, черновик сохранён', valid(r) && r.json.response.text === TEXTS.fail && r.json.session_state.step === 'city'); db.s.fail = false;
r = await handleAlice({ body: { nonsense: true }, db, env: {} }); check('мусор вместо запроса: 400', r.status === 400);

// ---------- Новый аудит, п. 535: обычные ответы не закрывают навык и не создают случайных желаний; повторное «да» — одно желание.
{
  const D = { t: 'Диван', k: 'Диваны и кресла', b: 30000, c: 'Москва', n: '' }, U = 'U'.repeat(64);
  const fresh = () => { const x = fakeDb(); x.s.links.set(U, 'user-1'); return x; };
  for (const say of ['все хорошо', 'всё хорошо', 'все ок', 'все нормально публикуй', 'все отлично', 'да все верно', 'вроде все правильно', 'хорошо']) {
    const x = fresh(), a = await run(x, say, { step: 'confirm', d: { ...D, i: 'draft00000000001' } });
    check(`подтверждение: «${say}» — согласие, желание опубликовано`, a.json.response.text === TEXTS.done && a.json.response.end_session === false && x.s.wishes.length === 1, a.json.response.text);
  }
  for (const say of ['все равно', 'всё равно', 'пока не знаю', 'не знаю пока', 'как получится']) {
    const x = fresh(), a = await run(x, say, { step: 'budget', d: { ...D, b: 0 } });
    check(`бюджет: «${say}» не закрывает навык, черновик цел`, a.json.response.end_session === false && a.json.response.text === TEXTS.askBudgetAgain && a.json.session_state.step === 'budget' && a.json.session_state.d.t === 'Диван', a.json);
  }
  for (const say of ['хватит', 'стоп', 'пока', 'все', 'всё', 'до свидания']) {
    for (const step of ['confirm', 'budget', 'city', 'title', '']) {
      const x = fresh(), a = await run(x, say, step ? { step, d: { ...D, i: 'draft00000000001' } } : {});
      if (!(a.json.response.end_session === true && a.json.response.text === TEXTS.bye && x.s.wishes.length === 0)) check(`выход: «${say}» на шаге «${step}»`, false, a.json.response.text);
    }
  }
  check('выход: «хватит», «стоп», «пока», «всё» целиком завершают разговор на любом шаге', true);
  let x = fresh(), a = await run(x, 'помоги найти диван до 30 тысяч', {});
  check('«помоги найти диван до 30 тысяч» — желание, а не справка', a.json.response.text !== TEXTS.help && a.json.session_state.d?.t === 'Диван' && a.json.session_state.d.b === 30000, a.json.response.text);
  a = await run(x, 'помоги', {}); check('«помоги» целиком — справка', a.json.response.text === TEXTS.help);
  a = await run(x, 'хочу купить кодовый замок', {});
  check('«хочу купить кодовый замок» — желание, а не привязка', !/привязан/.test(a.json.response.text) && a.json.session_state.d?.t === 'Кодовый замок', a.json.response.text);
  a = await run(x, 'привязать аккаунт', {}); check('«привязать аккаунт» целиком — ответ о привязке', /Аккаунт уже привязан/.test(a.json.response.text));
  a = await run(x, 'спасибо', {});
  check('«спасибо» после публикации не начинает желание «Спасибо»', a.json.response.text === TEXTS.thanks && !a.json.session_state.step && a.json.response.end_session === false, a.json);
  a = await run(x, 'удали желание про диван', {});
  check('«удали желание про диван» не создаёт черновик', a.json.response.text === TEXTS.removeOnSite && !a.json.session_state.step, a.json);
  a = await run(x, 'да', {}); check('«да» без вопроса не становится названием', a.json.response.text === TEXTS.askTitle && !a.json.session_state.d);
  for (const say of ['фен', 'дом']) {
    a = await run(x, say, {});
    check(`«${say}»: объясняет, что название короткое`, a.json.response.text === TEXTS.shortTitle && a.json.session_state.step === 'title', a.json.response.text);
    a = await run(x, say, a.json.session_state);
    check(`«${say}» второй раз: подсказка, что сказать`, a.json.response.text === TEXTS.hintTitle && a.json.response.end_session === false, a.json.response.text);
    a = await run(x, say === 'фен' ? 'фен для волос' : 'дом в деревне', a.json.session_state);
    check(`после подсказки «${say}…» принимается`, /Фен для волос|Дом в деревне/.test(a.json.session_state.d?.t || ''), a.json.session_state);
  }
  // Второй непонятый ответ — подсказка, что сказать.
  a = await run(x, 'ну такое', { step: 'city', d: { ...D, c: '' } }); const c1 = a.json.response.text;
  a = await run(x, 'ну такое', a.json.session_state);
  check('город: первый раз вопрос, второй — подсказка', c1 === TEXTS.askCityAgain && a.json.response.text === TEXTS.hintCity && a.json.session_state.step === 'city', [c1, a.json.response.text]);
  a = await run(x, 'казань', a.json.session_state);
  check('после подсказки ответ принят, счётчик непонятых сброшен', a.json.session_state.d?.c === 'Казань' && !a.json.session_state.m, a.json.session_state);
  a = await run(x, 'ну дорого наверное', { step: 'budget', d: { ...D, b: 0 } }); a = await run(x, 'много', a.json.session_state);
  check('бюджет: второй непонятый ответ — подсказка', a.json.response.text === TEXTS.hintBudget && a.json.session_state.step === 'budget', a.json.response.text);
  a = await run(x, 'ну не знаю', { step: 'confirm', d: { ...D, i: 'draft00000000001' } }); a = await run(x, 'может быть', a.json.session_state);
  check('подтверждение: второй непонятый ответ — подсказка, желание не опубликовано', a.json.response.text === TEXTS.hintConfirm && a.json.session_state.step === 'confirm' && x.s.wishes.length === 0, a.json.response.text);

  // Номер черновика: база записала желание, но ответила позже предела — второе «да» копию не создаёт.
  x = fresh(); a = await run(x, 'ищу диван до 30 тысяч в москве', {});
  const num = a.json.session_state.d?.i;
  check('у черновика на подтверждении есть номер', /^[a-z0-9]{16}$/.test(num || '') && valid(a), a.json.session_state);
  x.s.slow = true; a = await run(x, 'да', a.json.session_state);
  check('база ответила с задержкой: «попробуй ещё раз», черновик и номер сохранены', a.json.response.text === TEXTS.fail && a.json.session_state.d?.i === num && x.s.wishes.length === 1, a.json);
  x.s.slow = false; a = await run(x, 'да', a.json.session_state);
  check('второе «да»: «Готово», желание одно, ссылка на него', a.json.response.text === TEXTS.done && x.s.wishes.length === 1 && a.json.response.buttons.some(b => b.url.endsWith('?wish=' + x.s.wishes[0].id)) && !a.json.session_state.step, a.json);
  x.s.slow = true; a = await run(x, 'ищу диван до 30 тысяч в москве', {}); const s1 = a.json.session_state;
  a = await run(x, 'да', s1); const again = await run(x, 'да', s1), third = await run(x, 'да', s1); x.s.slow = false;
  check('три «да» с одним черновиком при медленной базе — одно новое желание', x.s.wishes.length === 2 && a.json.response.text === TEXTS.fail && again.json.response.text === TEXTS.done && third.json.response.text === TEXTS.done, [x.s.wishes.length, again.json.response.text]);
  a = await run(x, 'ищу диван до 30 тысяч в москве', {}); const n1 = a.json.session_state.d.i;
  a = await run(x, 'бюджет 35 тысяч', a.json.session_state);
  check('правка черновика меняет номер', a.json.session_state.d.i && a.json.session_state.d.i !== n1 && a.json.session_state.d.b === 35000, a.json.session_state);
  // «Слишком часто» и неизвестный сбой: черновик остаётся.
  x.s.publishReason = 'too_fast'; let b = await run(x, 'да', a.json.session_state);
  check('«слишком часто»: черновик сохранён, просит подождать минуту', b.json.response.text === TEXTS.tooFast && b.json.session_state.step === 'confirm' && b.json.session_state.d.i === a.json.session_state.d.i, b.json);
  x.s.publishReason = 'other'; b = await run(x, 'да', b.json.session_state);
  check('неизвестный сбой публикации: черновик сохранён', /Не получилось опубликовать/.test(b.json.response.text) && b.json.session_state.step === 'confirm', b.json);
  x.s.publishReason = ''; const was = x.s.wishes.length; b = await run(x, 'да', b.json.session_state);
  check('после паузы то же «да» публикует сохранённый черновик', b.json.response.text === TEXTS.done && x.s.wishes.length === was + 1 && x.s.wishes.at(-1).budget === 35000);
  // Новая функция со старой базой (параметра p_draft ещё нет): публикация проходит по-старому.
  x = fresh(); x.s.oldDb = true; a = await run(x, 'да', { step: 'confirm', d: { ...D, i: 'draft00000000001' } });
  check('база ещё без номера черновика: желание публикуется без него', a.json.response.text === TEXTS.done && x.s.wishes.length === 1 && x.s.calls.filter(c => c === 'gimi_alice_publish_v146').length === 2, a.json);
  // Старое состояние разговора (черновик без номера, начат до обновления функции) публикуется.
  x = fresh(); a = await run(x, 'да', { step: 'confirm', d: D });
  check('черновик без номера (разговор начат до обновления) публикуется', a.json.response.text === TEXTS.done && x.s.wishes.length === 1);
}
const src = readFileSync(new URL('../functions/gimi-alice-v146/index.ts', import.meta.url), 'utf8');
check('вебхук: без верного токена в адресе — 404, токен в коде не записан', /if \(!\(await tokenOk\(token\)\)\) return notFound\(\)/.test(src) && !/[A-Za-z0-9_-]{40,}/.test(src.replace(/https?:\/\/\S+/g, '')));
console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
process.exit(failed ? 1 : 0);
