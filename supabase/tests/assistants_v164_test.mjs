// ГИММИ 164.3.90 (аудит, пп. 279, 290, 292): функции gimmi-match, gimmi-telegram, gimmi-photo-draft.
// Только заглушки: Яндекс, Telegram и база не вызываются. На сайте все три функции выключены.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import * as yandex from '../functions/_shared/yandex.mjs';
import * as tg from '../functions/gimmi-telegram/telegram-core.mjs';
import * as photo from '../functions/gimmi-photo-draft/photo-draft-core.mjs';
let failed = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
const root = new URL('../../', import.meta.url), SITE = 'https://site.example/';
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const plain = v => JSON.parse(JSON.stringify(v)); // значения из песочницы — обычными объектами

/** Запустить функцию в песочнице: сеть — route(url, body), секреты — env. */
function start(name, env, route) {
  let handler; const sent = [], log = [];
  const code = stripTypeScriptTypes(readFileSync(new URL(`supabase/functions/${name}/index.ts`, root), 'utf8')).replace(/^import .*$/gm, '');
  const fetcher = async (url, o = {}) => { const body = o.body ? JSON.parse(o.body) : null; sent.push({ url, body, headers: o.headers || {} }); return route(url, body, o.headers || {}); };
  vm.runInNewContext(code, {
    Response, Request, AbortSignal, Uint8Array, atob, SITE_URL: SITE, console: { error: (...a) => log.push(a.join(' ')), warn: (...a) => log.push(a.join(' ')) },
    ...tg, ...photo, embed: a => yandex.embed({ ...a, fetcher }), look: a => yandex.look({ ...a, fetcher }), fetch: fetcher, serveWithCors: h => { handler = h; },
    Deno: { serve: h => { handler = h; }, env: { get: k => ({ SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon', ...env })[k] } }
  });
  return { sent, log, call: async (body, headers = {}) => { sent.length = 0; const r = await handler(new Request('https://edge.invalid/', { method: 'POST', headers, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; } };
}
const TOKEN = 't'.repeat(48), HOOK = 'h'.repeat(48), AI = { YANDEX_AI_API_KEY: 'ai-key', YANDEX_FOLDER_ID: 'folder' };

// ── 1. gimmi-match: векторы текстов ──
{
  const vec = Array.from({ length: 256 }, () => 0.1); let status = 200, saved;
  const route = (url, body) => {
    if (url.endsWith('/gimmi_match_pending')) return reply(body.p_token === TOKEN ? { ok: true, items: [{ k: 'seller', id: 's1', text: 'Ремонт телефонов' }, { k: 'wish', id: 'w1', text: 'Ремонт iPhone' }] } : { ok: false });
    if (url.endsWith('/gimmi_match_save')) { saved = body; return reply(body.p_items.length); }
    if (url === 'https://llm.api.cloud.yandex.net/foundationModels/v1/textEmbedding') return status === 200 ? reply({ embedding: vec.map(String), numTokens: '5' }) : reply({ error: 'x' }, status);
    throw Error('лишний адрес ' + url);
  };
  let f = start('gimmi-match', {}, route), r = await f.call({}, { 'x-gimmi-token': TOKEN });
  check('подбор: без ключа наружу ничего не уходит', r.status === 503 && !f.sent.length, r);
  f = start('gimmi-match', AI, route);
  r = await f.call({});
  check('подбор: без пропуска базы — отказ без обращений', r.status === 404 && !f.sent.length, r);
  r = await f.call({}, { 'x-gimmi-token': 'x'.repeat(48) });
  check('подбор: чужой пропуск — к модели не обращаемся', r.status === 404 && f.sent.length === 1, f.sent);
  r = await f.call({}, { 'x-gimmi-token': TOKEN });
  const model = f.sent.filter(s => s.url.includes('yandex'));
  check('подбор: оба вектора сохранены', r.body.saved === 2 && saved.p_items[0].vec.length === 256 && typeof saved.p_items[0].vec[0] === 'number', r);
  check('подбор: специализация и желание — разными моделями', model.map(m => m.body.modelUri).join() === 'emb://folder/text-search-query/latest,emb://folder/text-search-doc/latest', model);
  check('подбор: модель получает только текст', model.every(m => Object.keys(m.body).sort().join() === 'modelUri,text'), model);
  check('подбор: просим не хранить запросы', model.every(m => m.headers['x-data-logging-enabled'] === 'false' && m.headers.Authorization === 'Api-Key ai-key'), model);
  status = 429; r = await f.call({}, { 'x-gimmi-token': TOKEN });
  check('подбор: предел исчерпан — больше не обращаемся', f.sent.filter(s => s.url.includes('yandex')).length === 1 && r.body.saved === 0, f.sent.length);
  status = 500; r = await f.call({}, { 'x-gimmi-token': TOKEN });
  check('подбор: сбой на одном тексте не мешает остальным', f.sent.filter(s => s.url.includes('yandex')).length === 2 && r.status === 200, r);
}

// ── 2. gimmi-telegram ──
{
  const msg = (text, o = {}) => ({ update_id: 1, message: { message_id: 1, chat: { id: 777, type: 'private', ...o.chat }, from: { id: 777, is_bot: false, first_name: 'Имя', ...o.from }, text } });
  const code = 'a1'.repeat(16);
  check('бот: /start с кодом — привязка', JSON.stringify(tg.command(msg('/start ' + code))) === JSON.stringify({ action: 'link', chat: '777', code }));
  check('бот: /start без кода и с мусором — подсказка', tg.command(msg('/start')).action === 'help' && tg.command(msg('/start <b>')).action === 'help');
  check('бот: /stop — отключение', tg.command(msg('/stop')).action === 'stop');
  check('бот: группы, каналы, боты и пустые события пропускаются', [msg('/stop', { chat: { type: 'group' } }), msg('/stop', { from: { is_bot: true } }), {}, null, { edited_message: {} }].every(u => tg.command(u) === null));
  check('бот: итог отправки', tg.outcome(200, { ok: true }) === 'sent' && tg.outcome(403, { ok: false }) === 'gone' && tg.outcome(400, { description: 'Bad Request: chat not found' }) === 'gone' && tg.outcome(429, {}) === 'retry' && tg.outcome(0, null) === 'retry' && tg.outcome(400, { description: 'Bad Request' }) === 'sent');

  let api = {}, queue = [];
  const route = (url, body) => {
    if (url.endsWith('/gimmi_messenger_hook')) {
      const own = ['take', 'done', 'setup', 'bot'].includes(body.p_action);
      if (body.p_secret !== (own ? TOKEN : HOOK)) return reply({ ok: false, reason: 'secret' });
      if (body.p_action === 'setup') return reply({ ok: true, hook_secret: HOOK });
      if (body.p_action === 'take') return reply({ ok: true, items: queue });
      if (body.p_action === 'link') return reply(body.p_data.code === code ? { ok: true } : { ok: false, reason: 'code' });
      return reply({ ok: true, was: body.p_data.chat === '777' });
    }
    const method = url.replace('https://api.telegram.org/botbot-key/', '');
    if (method === url) throw Error('лишний адрес ' + url);
    if (method === 'getMe') return reply({ ok: true, result: { username: 'gimmi_test_bot' } });
    const a = method === 'sendMessage' && api[body.chat_id];
    return a ? reply(a[1], a[0]) : reply({ ok: true, result: true });
  };
  let f = start('gimmi-telegram', {}, route), r = await f.call({ action: 'send' }, { 'x-gimmi-token': TOKEN });
  check('бот: без ключа наружу ничего не уходит', r.status === 503 && !f.sent.length, r);
  f = start('gimmi-telegram', { TELEGRAM_BOT_TOKEN: 'bot-key' }, route);
  r = await f.call(msg('/start ' + code));
  check('бот: запрос без секрета отклонён без обращений', r.status === 404 && !f.sent.length, r);
  for (const text of ['/start ' + code, '/stop', 'привет']) {
    r = await f.call(msg(text), { 'x-telegram-bot-api-secret-token': 'z'.repeat(48) });
    check(`бот: чужой секрет, «${text.slice(0, 7)}» — бот молчит`, r.status === 403 && !f.sent.some(s => s.url.includes('telegram.org')), f.sent);
  }
  r = await f.call({ action: 'setup' }, { 'x-gimmi-token': TOKEN });
  const wired = f.sent.find(s => s.url.endsWith('/setWebhook'));
  check('бот: настройка — адрес функции, секрет, только сообщения', r.body.ok && wired.body.url === 'https://db.invalid/functions/v1/gimmi-telegram' && wired.body.secret_token === HOOK && wired.body.allowed_updates.join() === 'message', wired);
  check('бот: имя бота записано в базу', plain(f.sent.at(-1).body).p_data.bot === 'gimmi_test_bot', f.sent.at(-1));
  r = await f.call(msg('/start ' + code), { 'x-telegram-bot-api-secret-token': HOOK });
  let out = f.sent.at(-1);
  check('бот: привязал и ответил', r.status === 200 && out.url.endsWith('/sendMessage') && out.body.text.startsWith('Готово') && out.body.reply_markup.inline_keyboard[0][0].url === SITE, out);
  check('бот: имя человека из Telegram в базу не передаётся', !JSON.stringify(f.sent[0].body).includes('Имя'), f.sent[0]);
  await f.call(msg('/start ' + 'b2'.repeat(16)), { 'x-telegram-bot-api-secret-token': HOOK });
  check('бот: старый код — понятный ответ', f.sent.at(-1).body.text.startsWith('Код устарел'), f.sent.at(-1));
  await f.call(msg('Хочу айфон'), { 'x-telegram-bot-api-secret-token': HOOK });
  check('бот: на обычный текст — подсказка и кнопка «Написать желание»; текст в базу не уходит', f.sent.at(-1).body.reply_markup.inline_keyboard[0][0].url === SITE + '?go=wish' && !JSON.stringify(f.sent[0].body).includes('айфон'), f.sent);
  queue = [{ id: 1, chat: '777', text: 'Новое сообщение' }, { id: 2, chat: '888', text: 'Новое сообщение' }, { id: 3, chat: '888', text: 'Новости по сделке' }, { id: 4, chat: '999', text: 'Новое сообщение' }];
  api = { 888: [403, { ok: false, description: 'Forbidden: bot was blocked by the user' }] };
  r = await f.call({ action: 'send' }, { 'x-gimmi-token': TOKEN });
  const done = plain(f.sent.at(-1).body).p_data, texts = f.sent.filter(s => s.url.endsWith('/sendMessage'));
  check('бот: отправленное убрано, заблокировавший отвязан', done.sent.join() === '1,4' && done.gone.join() === '888' && texts.length === 3, done);
  check('бот: в сообщении — вид события и ссылка', texts[0].body.text === 'Новое сообщение. Подробности — на сайте.' && Object.keys(texts[0].body).sort().join() === 'chat_id,link_preview_options,reply_markup,text', texts[0]);
  api = { 777: [429, { ok: false }] };
  r = await f.call({ action: 'send' }, { 'x-gimmi-token': TOKEN });
  check('бот: предел Telegram — остаток ждёт', f.sent.filter(s => s.url.endsWith('/sendMessage')).length === 1 && plain(f.sent.at(-1).body).p_data.sent.length === 0, r);
  check('бот: ключа нет ни в ответах, ни в журнале', !JSON.stringify([r, f.log]).includes('bot-key'), f.log);
}

// ── 3. gimmi-photo-draft ──
{
  const seg = (mark, text) => { const b = Buffer.from(text); return Buffer.concat([Buffer.from([0xff, mark, (b.length + 2) >> 8, (b.length + 2) & 255]), b]); };
  const pixels = Buffer.concat([Buffer.from([0xff, 0xda, 0, 4, 1, 2]), Buffer.alloc(300, 7), Buffer.from([0xff, 0xd9])]);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, 'JFIF\0'), seg(0xe1, 'Exif\0\0GPS 56.8389'), seg(0xe1, 'http://ns.adobe.com/xap/ автор'), seg(0xfe, 'комментарий'), seg(0xdb, 'таблица'), pixels]);
  const clean = Buffer.from(photo.plainJpeg(new Uint8Array(jpeg)));
  check('фото: координаты, автор и комментарий убраны, изображение цело', !/GPS|adobe|комментарий/.test(clean.toString('utf8')) && clean.includes(pixels) && clean.includes(Buffer.from('таблица')) && clean.includes(Buffer.from('JFIF')));
  check('фото: не JPEG и обрезанный файл отклонены', [Buffer.alloc(400), jpeg.subarray(0, 40), Buffer.concat([jpeg.subarray(0, 30), Buffer.alloc(300)])].every(b => photo.plainJpeg(new Uint8Array(b)) === null));
  check('фото: base64 без искажений', photo.base64(new Uint8Array(jpeg)) === jpeg.toString('base64') && photo.base64(new Uint8Array(20000).fill(9)) === Buffer.alloc(20000, 9).toString('base64'));

  const s = photo.suggestion('```json\n{"people":false,"document":false,"title":"Кресло <b>офисное</b> +7 912 345-67-89","facts":[["Цвет:","чёрный"],["",""],["Сайт","https://x.example/a"],"x",["Материал","сетка"]],"sure":true}\n```');
  check('фото: ответ модели очищен от разметки, телефонов и ссылок', s.code === 'ok' && !/[<>]|912|http/.test(JSON.stringify(s)) && JSON.stringify(s.facts) === '[["Цвет","чёрный"],["Материал","сетка"]]', s);
  check('фото: человек, документ и непонятный ответ — причина вместо подсказки', photo.suggestion('{"people":true,"title":"Человек"}').code === 'people' && photo.suggestion('{"document":true}').code === 'document' && photo.suggestion('не знаю').code === 'unclear' && photo.suggestion('{"title":"аб"}').code === 'unclear');

  let claim = [200, 9], model = 200;
  const route = (url, body) => {
    if (url.endsWith('/gimmi_photo_draft_claim')) return reply(claim[1], claim[0]);
    if (url === 'https://ai.api.cloud.yandex.net/v1/chat/completions') return reply({ choices: [{ message: { content: '{"people":false,"document":false,"title":"Кресло офисное","facts":[["Цвет","чёрный"]],"sure":true}' } }] }, model);
    throw Error('лишний адрес ' + url);
  };
  const image = jpeg.toString('base64'), auth = { authorization: 'Bearer user-jwt' }, env = { ...AI, YANDEX_VISION_MODEL: 'vision-model' };
  let f = start('gimmi-photo-draft', AI, route), r = await f.call({ image }, auth);
  check('фото: без имени модели — «не подключено», наружу ничего не уходит', r.status === 503 && !f.sent.length, r);
  f = start('gimmi-photo-draft', env, route);
  r = await f.call({ image });
  check('фото: гость — отказ без обращений', r.status === 401 && !f.sent.length, r);
  r = await f.call({ image: 'AAAA' }, auth);
  check('фото: испорченный снимок — отказ до списания попытки', r.status === 400 && !f.sent.length, r);
  r = await f.call({ image: 'A'.repeat(950000) }, auth);
  check('фото: слишком большой снимок — отказ', r.status === 413 && !f.sent.length, r);
  r = await f.call({ image }, auth);
  const asked = f.sent[1];
  check('фото: подсказка и остаток попыток', r.status === 200 && r.body.title === 'Кресло офисное' && r.body.left === 9, r);
  check('фото: попытку база списывает от имени пользователя', f.sent[0].headers.Authorization === 'Bearer user-jwt' && f.sent[0].headers.apikey === 'anon', f.sent[0]);
  check('фото: модель получает снимок без координат и ничего о человеке', asked.body.model === 'gpt://folder/vision-model' && !Buffer.from(asked.body.messages[0].content[1].image_url.url.split(',')[1], 'base64').toString('utf8').includes('GPS') && !JSON.stringify(asked).includes('user-jwt') && asked.headers['x-data-logging-enabled'] === 'false', asked.headers);
  claim = [400, { message: 'На сегодня хватит: по фото можно заполнить 10 желаний в сутки' }];
  r = await f.call({ image }, auth);
  check('фото: предел за сутки — снимок никуда не уходит', r.status === 429 && r.body.error.startsWith('На сегодня хватит') && f.sent.length === 1, r);
  claim = [200, 8]; model = 500; r = await f.call({ image }, auth);
  check('фото: сбой модели — предложение описать словами', r.status === 503 && r.body.error.includes('словами'), r);
}
console.log(failed ? `Не пройдено: ${failed}` : 'Все проверки пройдены');
if (failed) process.exitCode = 1;
