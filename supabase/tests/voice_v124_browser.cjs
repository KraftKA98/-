// ГИММИ v124 в браузере: голосовые сообщения — скорость 1× / 1,5× / 2× и продолжение с места остановки.
// Кнопками, на изолированном стенде (stand.cjs): телефон 390, 320, 430 и компьютер 1440. Звук настоящий: WAV создаётся кодом
// (тон 440 Гц), отдельно — запись MediaRecorder (webm/opus) с имитации микрофона Chromium. Хранилище записей перехвачено:
// подписанные ссылки с управляемым сроком, ответы по частям (Range), «файл удалён», «нет связи».
// Запуск из рабочей копии: STAND_DB=gimi_v124 node supabase/tests/voice_v124_browser.cjs [папка для скриншотов]   (ONLY=1,2,3; MODE=m|s|d)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8431), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
const ONLY = (process.env.ONLY || '1,2,3').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 800))); };
const M = '.overlay.show .modal';
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд */
/* Переписка «липнет» к низу, пока до него меньше 60 px (chat-catalog-v37.js): перед нажатием ставим кнопку в середину и отходим от низа, чтобы она не уехала из-под указателя. */
const reveal = (page, selector) => page.evaluate(sel => { const el = document.querySelector(sel); if (!el) return; el.scrollIntoView({ block: 'center' }); const box = el.closest('.chat-scroll'); if (!box) return; const gap = box.scrollHeight - box.clientHeight - box.scrollTop; if (gap > 0 && gap < 90) box.scrollTop = Math.max(0, box.scrollHeight - box.clientHeight - 90); }, selector);
const press = async (page, selector, wait = 700) => { await reveal(page, selector); await page.waitForTimeout(350); await page.locator(selector).first().click({ timeout: 8000 }); await page.waitForTimeout(wait); };
const until = async (fn, ms = 9000) => { const end = Date.now() + ms; for (;;) { try { if (await fn()) return true; } catch {} if (Date.now() > end) return false; await new Promise(r => setTimeout(r, 200)); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const seedWish = (who, title) => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, 'Нужен новый', 'Электроника', 'Екатеринбург', 70000) returning id`).trim(); };
const seedOffer = (who, wish) => { calm(); return S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(who.id)}, 65000, 'Новый, гарантия год') returning id`).trim(); };

/* Настоящий звук: WAV, 8 кГц, 16 бит, моно, тон 440 Гц с плавным началом. */
function wav(seconds) {
  const rate = 8000, n = Math.round(seconds * rate), buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / rate) * 6000 * Math.min(1, i / 400)), 44 + i * 2);
  return buf;
}
/* Хранилище записей: что отдавать по пути, какие ссылки ещё действуют, что «сломано». */
const store = { files: new Map(), tokens: new Map(), n: 0, sign: 'ok', gone: new Set(), down: false, hold: false, held: [], signs: 0 };
const expire = () => { for (const t of store.tokens.values()) t.expired = true; store.hold = false; for (const go of store.held.splice(0)) go(); };
const CHUNK = 64 * 1024, HOLD_FROM = Number(process.env.HOLD_FROM || 4) * CHUNK, cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
async function storage(route) {
  const request = route.request(), url = new URL(request.url()), method = request.method();
  const m = url.pathname.match(/^\/storage\/v1\/object\/sign\/hochu-voice-v55\/(.+)$/);
  if (!m) return route.fallback();
  if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  const name = decodeURIComponent(m[1]), json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  if (method === 'POST') {
    store.signs += 1;
    if (store.sign === 'down' || store.down) return route.abort('internetdisconnected');
    if (store.gone.has(name) || !store.files.has(name)) return json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    const token = 't' + (++store.n); store.tokens.set(token, { name, expired: false });
    return json(200, { signedURL: `/object/sign/hochu-voice-v55/${m[1]}?token=${token}` });
  }
  const serve = async () => {
    if (store.down) return route.abort('internetdisconnected');
    const token = store.tokens.get(url.searchParams.get('token'));
    if (!token || token.expired || token.name !== name) return json(400, { statusCode: '400', error: 'InvalidJWT', message: '"exp" claim timestamp check failed' });
    if (store.gone.has(name)) return json(404, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    const file = store.files.get(name), range = /bytes=(\d+)-(\d*)/.exec(request.headers().range || '');
    if (!range) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': file.type, 'accept-ranges': 'bytes' }, body: file.data });
    const start = Number(range[1]);
    /* «Задержка»: отдано только начало записи (первые секунды), остальное ждёт — так истечение ссылки застаёт плеер на середине. */
    if (start >= HOLD_FROM && store.hold) { await new Promise(go => store.held.push(go)); return serve(); }
    const end = Math.min(range[2] ? Number(range[2]) : file.data.length - 1, start + CHUNK - 1, file.data.length - 1);
    return route.fulfill({ status: 206, headers: { ...cors, 'content-type': file.type, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${file.data.length}` }, body: file.data.subarray(start, end + 1) });
  };
  return serve();
}
function seedVoice(who, offer, seconds, data, type = 'audio/wav') {
  const name = `${who.id}/offer/${offer}/${crypto.randomUUID()}.webm`;
  admin(`insert into storage.objects (bucket_id, name, owner, metadata) values ('hochu-voice-v55', ${q(name)}, ${q(who.id)}, ${q(JSON.stringify({ mimetype: 'audio/webm', size: data.length }))}::jsonb)`);
  calm();
  const id = S.rpc(who, 'hochu_trade_v55', { p_action: 'voice_send', p_data: { kind: 'offer', context_id: offer, path: name, duration_ms: Math.round(seconds * 1000), token: crypto.randomUUID(), reply_id: null, body: '' } }).id;
  store.files.set(name, { data, type });
  return { id, name };
}
const cell = id => `${M} [data-voice-message-v55="${id}"]`;
const openChat = async (page, offer, wait = 2600) => { await page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); }); await page.evaluate(id => openChat(id), offer); await page.waitForTimeout(wait); };
const view = (page, id) => page.evaluate(sel => {
  const c = document.querySelector(sel); if (!c) return null;
  const a = c.querySelector(':scope > audio'), t = c.querySelector('[data-voice-tools-v124]'), text = s => (t?.querySelector(s)?.innerText || '').trim(), speed = t?.querySelector('[data-voice-act-v124="speed"]');
  return { audio: !!a, paused: a ? a.paused : null, time: a ? a.currentTime : null, rate: a ? a.playbackRate : null, duration: a ? String(a.duration) : null, src: a ? a.currentSrc || a.src : '', muted: a ? a.muted : null,
    loader: [...c.children].find(n => n.tagName === 'BUTTON' && !n.dataset.voiceActV124)?.innerText || '', tools: !!t, speed: speed && !speed.hidden ? speed.innerText.trim() : '', label: speed?.getAttribute('aria-label') || '',
    actions: [...(t?.querySelectorAll('.voice-actions-v124 button') || [])].map(b => b.getAttribute('aria-label') || b.innerText.trim()), status: text('[data-voice-part-v124="status"]'), alert: text('[data-voice-part-v124="alert"]'), hint: (t?.querySelector('[data-voice-part-v124="hint"]')?.textContent || '').trim() /* с 136 — под значком «i» */ };
}, cell(id));
/* С версии 137 запись загружает и включает одна кнопка ▶; прежняя «Загрузить запись» осталась внутри и не видна.
   Для проверок останавливаем её сразу и возвращаем на начало. */
const load = async (page, id) => { await press(page, cell(id) + ' [data-voice-act-v124="toggle"]', 200); await until(() => page.evaluate(sel => !!document.querySelector(sel + ' > audio'), cell(id))); await page.waitForTimeout(500); await page.evaluate(sel => { const a = document.querySelector(sel + ' > audio'); if (a) { a.pause(); a.currentTime = 0; } }, cell(id)); await page.waitForTimeout(500); };
const saved = (page, who) => page.evaluate(key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return 'bad'; } }, 'gimi_voice_v124:' + who.id);
const audioDo = (page, id, code) => page.evaluate(([sel, code]) => { const a = document.querySelector(sel + ' > audio'); return a ? new Function('a', code)(a) : 'нет плеера'; }, [cell(id), code]);
const playing = (page, id, from = 0) => until(async () => { const v = await view(page, id); return v?.audio && !v.paused && v.time > from; });
const fits = page => page.evaluate(() => {
  const wide = [...document.querySelectorAll('.overlay.show [data-voice-tools-v124], .overlay.show [data-voice-tools-v124] *, .overlay.show [data-voice-message-v55] audio')].filter(e => e.offsetParent !== null && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1 || e.getBoundingClientRect().right > e.closest('.bubble, [data-voice-message-v55]').getBoundingClientRect().right + 1)).map(e => (e.className || e.tagName) + ':' + (e.innerText || '').slice(0, 30));
  const small = [...document.querySelectorAll('.overlay.show [data-voice-tools-v124] button')].filter(e => e.offsetParent !== null && (e.getBoundingClientRect().height < 43.5 || e.getBoundingClientRect().width < 43.5)).map(e => e.innerText + ':' + Math.round(e.getBoundingClientRect().height));
  const m = document.querySelector('.overlay.show .modal');
  return { page: document.documentElement.scrollWidth <= innerWidth + 1, modal: !m || m.scrollWidth <= m.clientWidth + 1, wide, small };
});
const fitOk = f => f.page && f.modal && !f.wide.length && !f.small.length;
/* Контраст текста (WCAG), включая прозрачную панель и фон родительского сообщения. */
const contrast = (page, id) => page.evaluate(sel => {
  const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const box = document.querySelector(sel + ' [data-voice-tools-v124]'), out = {};
  const surfaces = el => {
    for (let p = el; p; p = p.parentElement) {
      const cs = getComputedStyle(p), gradient = cs.backgroundImage.match(/rgba?\([^)]+\)/g);
      if (gradient?.length) return gradient;
      if (!/rgba?\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor)) return [cs.backgroundColor];
    }
    return ['rgb(255, 255, 255)'];
  };
  for (const el of box.querySelectorAll('button, [data-voice-part-v124]')) { if (el.offsetParent === null || !el.innerText.trim()) continue; out[el.className.split(' ').pop()] = Math.round(Math.min(...surfaces(el).map(bg => ratio(getComputedStyle(el).color, bg))) * 10) / 10; }
  return out;
}, cell(id));

/* ====================== 1. Полный путь слушателя ====================== */
async function flow(browser, mode) {
  const { tag, pre, desktop = false, context = {} } = mode, n = Date.now() % 100000;
  console.log(`\n=== 1. ГОЛОСОВЫЕ · ${tag.toUpperCase()} ===`);
  const buyer = S.addUser('vb' + pre + n), seller = S.addUser('vs' + pre + n);
  const wish = seedWish(buyer, `Велосипед ${pre}${n}`), offer = seedOffer(seller, wish);
  const A1 = seedVoice(seller, offer, 40, wav(40)), A2 = seedVoice(seller, offer, 12, wav(12)), MINE = seedVoice(buyer, offer, 6, wav(6));
  Object.assign(store, { sign: 'ok', down: false, hold: false, signs: 0 }); store.gone.clear();
  const A = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: buyer, context }), a = await A.open();
  await a.route('**/storage/v1/object/sign/hochu-voice-v55/**', storage);

  console.log('  — до загрузки записи: скорость есть, звука нет');
  await openChat(a, offer);
  let v = await view(a, A1.id);
  check(`${tag}: прежняя кнопка «Загрузить запись» на месте, плеер не подменён`, /^(▶ )?Загрузить запись · 0:40/.test(v?.loader || '') && !v.audio, v);
  check(`${tag}: рядом — кнопка скорости «1×» с понятной подписью`, v.speed === '1×' && v.label === 'Скорость воспроизведения: 1×. Нажми, чтобы включить 1,5×', v);
  check(`${tag}: без сохранённого места кнопки «Продолжить» и пояснения нет`, v.actions.length === 0 && !v.hint && !v.alert, v);
  check(`${tag}: при открытии переписки ничего не загружается и не играет`, await a.evaluate(() => document.querySelectorAll('.overlay.show audio').length === 0) && store.signs === 0);
  await load(a, A1.id);
  v = await view(a, A1.id);
  check(`${tag}: ▶ загружает запись, у неё обычный плеер браузера`, v.audio && v.paused === true && v.time === 0 && await a.evaluate(sel => document.querySelector(sel + ' > audio').controls === true, cell(A1.id)), v);

  console.log('  — скорость');
  await press(a, cell(A1.id) + ' [data-voice-act-v124="speed"]', 300); v = await view(a, A1.id);
  check(`${tag}: нажатие — 1,5×: плеер ускорен, подпись обновлена, фокус на кнопке`, v.speed === '1,5×' && v.rate === 1.5 && v.label === 'Скорость воспроизведения: 1,5×. Нажми, чтобы включить 2×' && await a.evaluate(sel => document.activeElement === document.querySelector(sel + ' [data-voice-act-v124="speed"]'), cell(A1.id)), v);
  check(`${tag}: скорость одна на все записи переписки`, (await view(a, A2.id)).speed === '1,5×');
  await audioDo(a, A1.id, 'a.play()');
  check(`${tag}: запись играет`, await playing(a, A1.id, 1.2), await view(a, A1.id));
  const before = (await view(a, A1.id)).time;
  await press(a, cell(A1.id) + ' [data-voice-act-v124="speed"]', 500); v = await view(a, A1.id);
  check(`${tag}: смена скорости на ходу — 2×, место не сброшено, запись продолжает играть`, v.speed === '2×' && v.rate === 2 && v.time >= before && v.paused === false, { before, v });
  await press(a, cell(A1.id) + ' [data-voice-act-v124="speed"]', 300); await press(a, cell(A1.id) + ' [data-voice-act-v124="speed"]', 300); v = await view(a, A1.id);
  check(`${tag}: дальше по кругу: 1× и снова 1,5×`, v.speed === '1,5×' && v.rate === 1.5, v);
  check(`${tag}: выбранная скорость сохранена на устройстве для этого аккаунта`, (await saved(a, buyer))?.rate === 1.5, await saved(a, buyer));

  console.log('  — пауза, перемотка, закрытие переписки');
  await audioDo(a, A1.id, 'a.pause()'); await a.waitForTimeout(400);
  v = await view(a, A1.id); let st = await saved(a, buyer);
  check(`${tag}: пауза: место сохранено по номеру сообщения, показано «Пауза на …» и пояснение`, Math.abs(st.items[A1.id].t - v.time) < 0.6 && st.items[A1.id].done === 0 && /^Пауза на 0:0\d$/.test(v.status) && v.hint === 'Место остановки запоминается только на этом устройстве.', { st, v });
  check(`${tag}: в сохранённом нет ни ссылки, ни пути к файлу`, !/token|http|\.webm|sign/.test(JSON.stringify(st)), st);
  await audioDo(a, A1.id, 'a.currentTime = 20'); await a.waitForTimeout(600);
  check(`${tag}: перемотка сохраняется`, Math.abs((await saved(a, buyer)).items[A1.id].t - 20) < 0.3, await saved(a, buyer));
  await audioDo(a, A1.id, 'a.play()'); await playing(a, A1.id, 20.5);
  await a.evaluate(() => closeModal()); await a.waitForTimeout(500);
  st = await saved(a, buyer);
  check(`${tag}: закрытие переписки останавливает звук и сохраняет место`, st.items[A1.id].t > 20.4 && await a.evaluate(() => [...document.querySelectorAll('audio')].every(x => x.paused)), st);
  const at = st.items[A1.id].t, label = `Продолжить с 0:${String(Math.floor(at)).padStart(2, '0')}`;

  console.log('  — возврат: «Продолжить с …» только по нажатию');
  await openChat(a, offer); v = await view(a, A1.id);
  check(`${tag}: при возврате — «${label}», запись не загружена и не играет`, v.actions.join() === label && !v.audio && v.hint === 'Место остановки запоминается только на этом устройстве.' && /Загрузить запись/.test(v.loader), v);
  let f = await fits(a); check(`${tag}: блок под записью помещается по ширине, кнопки не меньше 44 px`, fitOk(f), f);
  await shot(a, pre + '-01-resume');
  await press(a, cell(A1.id) + ' [data-voice-act-v124="resume"]', 300);
  check(`${tag}: «Продолжить»: запись играет с сохранённого места на сохранённой скорости, звук включён`, await playing(a, A1.id, at - 0.2) && (v = await view(a, A1.id)).rate === 1.5 && v.time < at + 8 && v.muted === false && v.actions.length === 0, await view(a, A1.id));

  console.log('  — две записи: играет одна, место каждой своё');
  await load(a, A2.id); await audioDo(a, A2.id, 'a.play()');
  check(`${tag}: вторая запись заиграла — первая встала на паузу, её место сохранено`, await playing(a, A2.id, 1.3) && (await view(a, A1.id)).paused === true && (await saved(a, buyer)).items[A1.id].t >= at, [await view(a, A1.id), await saved(a, buyer)]);
  await audioDo(a, A2.id, 'a.pause()'); await a.waitForTimeout(300); st = await saved(a, buyer);
  check(`${tag}: у второй записи своё место`, st.items[A2.id]?.t >= 1 && st.items[A2.id].t < 8 && st.items[A1.id].t >= at, st);
  await audioDo(a, A2.id, 'a.currentTime = 11.2; a.play()');
  check(`${tag}: дослушано до конца: «Прослушано» и «Слушать сначала»`, await until(async () => (await view(a, A2.id)).actions.join() === 'Слушать сначала') && (await view(a, A2.id)).status === 'Прослушано' && (await saved(a, buyer)).items[A2.id].done === 1, [await view(a, A2.id), await saved(a, buyer)]);
  await openChat(a, offer); v = await view(a, A2.id);
  check(`${tag}: при возврате дослушанная запись предлагает «Слушать сначала», а не «Продолжить»`, v.actions.join() === 'Слушать сначала' && !v.audio, v);
  await press(a, cell(A2.id) + ' [data-voice-act-v124="restart"]', 300);
  check(`${tag}: «Слушать сначала» запускает запись с начала`, await playing(a, A2.id, 0.3) && (await view(a, A2.id)).time < 6, await view(a, A2.id));
  await audioDo(a, A2.id, 'a.pause()');

  console.log('  — своё сообщение (тёмный фон) и вёрстка');
  await load(a, MINE.id); await audioDo(a, MINE.id, 'a.play()'); await playing(a, MINE.id, 1.3); await audioDo(a, MINE.id, 'a.pause()'); await a.waitForTimeout(300);
  const c1 = await contrast(a, MINE.id), c2 = await contrast(a, A1.id);
  check(`${tag}: текст и кнопки блока читаются в своём и чужом сообщении (контраст не ниже 4,5)`, Object.values(c1).length >= 2 && [...Object.values(c1), ...Object.values(c2)].every(x => x >= 4.5), [c1, c2]);
  f = await fits(a); check(`${tag}: три записи с плеерами и блоками помещаются по ширине`, fitOk(f), f);
  await shot(a, pre + '-02-players');

  console.log('  — повреждённые сохранённые значения');
  await a.evaluate(() => closeModal());
  await a.evaluate(([key, a1, a2, mine]) => { const d = JSON.parse(localStorage.getItem(key)); d.items[a1] = { t: 'abc', d: 40, at: Date.now(), done: 0, c: '' }; d.items[a2] = { t: 500, d: 12, at: Date.now(), done: 0, c: '' }; d.items[mine] = { t: -5, d: 6, at: Date.now(), done: 0, c: '' }; d.items['не-идентификатор'] = { t: 3, at: Date.now() }; d.rate = 7; localStorage.setItem(key, JSON.stringify(d)); }, ['gimi_voice_v124:' + buyer.id, A1.id, A2.id, MINE.id]);
  await openChat(a, offer);
  const bad = [await view(a, A1.id), await view(a, A2.id), await view(a, MINE.id)];
  check(`${tag}: не число, отрицательное и время за пределами записи: «Продолжить» не предлагается, скорость обычная`, bad.every(x => x.actions.length === 0 && x.speed === '1×' && !x.alert), bad);
  await load(a, A2.id); await audioDo(a, A2.id, 'a.play()');
  check(`${tag}: такая запись начинается с начала`, await playing(a, A2.id, 0.2) && (await view(a, A2.id)).time < 5, await view(a, A2.id));
  await audioDo(a, A2.id, 'a.pause()');
  await a.evaluate(key => localStorage.setItem(key, '{не json'), 'gimi_voice_v124:' + buyer.id);
  await openChat(a, offer);
  check(`${tag}: испорченная запись хранилища не ломает переписку`, (await view(a, A1.id))?.speed === '1×' && pageErrs(A).length === 0, pageErrs(A));

  console.log('  — другой аккаунт на этом устройстве');
  await load(a, A1.id); await audioDo(a, A1.id, 'a.currentTime = 15'); await a.waitForTimeout(500);
  await press(a, cell(A1.id) + ' [data-voice-act-v124="speed"]', 300);
  await a.evaluate(() => closeModal()); await a.evaluate(() => signOut()); await a.waitForTimeout(1500);
  await a.evaluate(email => db.auth.signInWithPassword({ email, password: 'stand' }), seller.email); await a.waitForTimeout(2600);
  await openChat(a, offer); v = await view(a, A1.id);
  check(`${tag}: продавец в той же переписке не видит места остановки и скорости покупателя`, v && v.actions.length === 0 && v.speed === '1×' && !v.hint, v);
  check(`${tag}: данные покупателя остались под его ключом, у продавца своих пока нет`, Math.abs((await saved(a, buyer)).items[A1.id].t - 15) < 0.3 && (await saved(a, buyer)).rate === 1.5 && (await saved(a, seller)) === null, [await saved(a, buyer), await saved(a, seller)]);
  check(`${tag}: ошибок страницы нет`, pageErrs(A).length === 0, pageErrs(A));
  await A.ctx.close();
}

/* ====================== 2. Истёкшая ссылка, сеть, удаление, хранилище недоступно ====================== */
async function edges(browser) {
  const n = Date.now() % 100000;
  console.log('\n=== 2. ССЫЛКА ИСТЕКЛА, СЕТЬ, УДАЛЕНИЕ, ХРАНИЛИЩЕ · ТЕЛЕФОН 390 ===');
  const buyer = S.addUser('veb' + n), seller = S.addUser('ves' + n), stranger = S.addUser('vex' + n);
  const wish = seedWish(buyer, `Самокат ${n}`), offer = seedOffer(seller, wish);
  const A1 = seedVoice(seller, offer, 40, wav(40)), A2 = seedVoice(seller, offer, 30, wav(30)), A3 = seedVoice(seller, offer, 20, wav(20)), A4 = seedVoice(seller, offer, 20, wav(20));
  Object.assign(store, { sign: 'ok', down: false, hold: false, signs: 0 }); store.gone.clear();
  const A = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }), a = await A.open();
  await a.route('**/storage/v1/object/sign/hochu-voice-v55/**', storage);

  console.log('  — ссылка истекла во время прослушивания');
  await openChat(a, offer);
  await press(a, cell(A1.id) + ' [data-voice-act-v124="speed"]', 300);
  store.hold = true;
  await load(a, A1.id); await audioDo(a, A1.id, 'a.play()');
  check('запись играет, пока ссылка действует (загружено только начало файла)', await playing(a, A1.id, 1.5), await view(a, A1.id));
  const src1 = (await view(a, A1.id)).src, t1 = (await view(a, A1.id)).time;
  expire();
  check('плеер сам получил новую ссылку и продолжил с того же места на той же скорости', await until(async () => { const v = await view(a, A1.id); return v?.audio && v.src !== src1 && !v.paused && v.time > t1 && v.rate === 1.5; }, 15000) && (await view(a, A1.id)).time < t1 + 12 && !(await view(a, A1.id)).alert, [src1.slice(-12), t1, await view(a, A1.id)]);
  check('прежний плеер не заменён сообщением «Скачать запись»', await a.evaluate(sel => !!document.querySelector(sel + ' > audio') && !/Скачать запись/.test(document.querySelector(sel).innerText), cell(A1.id)));
  await audioDo(a, A1.id, 'a.pause()'); await a.waitForTimeout(300);

  console.log('  — ссылка истекла на паузе, связи нет');
  store.hold = true;
  await load(a, A2.id); await audioDo(a, A2.id, 'a.play()'); await playing(a, A2.id, 1.2); await audioDo(a, A2.id, 'a.pause()'); await a.waitForTimeout(300);
  const paused = (await view(a, A2.id)).time;
  check('вторая запись поставлена на паузу после начала', paused > 1.2 && paused < 12, paused);
  await audioDo(a, A2.id, 'a.currentTime = 25'); await a.waitForTimeout(300);   /* перемотка за пределы загруженного: эта часть файла ещё не получена */
  store.sign = 'down'; expire();                                                  /* ссылка истекла, а новую не получить: связи нет */
  check('нет связи: понятное сообщение и кнопка «Повторить», плеер остаётся', await until(async () => { const v = await view(a, A2.id); return /Не удалось загрузить запись/.test(v.alert) && v.actions.join() === 'Повторить'; }, 12000), await view(a, A2.id));
  let v = await view(a, A2.id);
  check('сообщение об ошибке объявляется (role=alert), звук не запущен', v.audio && v.paused === true && await a.evaluate(sel => document.querySelector(sel + ' [data-voice-part-v124="alert"]').getAttribute('role') === 'alert', cell(A2.id)), v);
  const kept = (await saved(a, buyer)).items[A2.id];
  check('место, куда перематывали, и скорость при ошибке не потеряны', !!kept && Math.abs(kept.t - 25) < 0.5 && (await saved(a, buyer)).rate === 1.5, [paused, kept]);
  let f = await fits(a); check('сообщение об ошибке и «Повторить» помещаются по ширине', fitOk(f), f);
  await shot(a, 'm-03-error');
  await press(a, cell(A2.id) + ' [data-voice-act-v124="retry"]', 1500);
  check('повтор без связи: сообщение остаётся, ничего не ломается', /Не удалось загрузить запись/.test((await view(a, A2.id)).alert) && (await view(a, A2.id)).actions.join() === 'Повторить', await view(a, A2.id));
  store.sign = 'ok';
  await press(a, cell(A2.id) + ' [data-voice-act-v124="retry"]', 300);
  check('связь вернулась, «Повторить»: запись снова доступна с того же места, сама не заиграла', await until(async () => { const x = await view(a, A2.id); return x.audio && !x.alert && x.actions.length === 0 && Math.abs(x.time - 25) < 1 && x.paused === true && x.rate === 1.5; }, 12000), [kept, await view(a, A2.id)]);
  await audioDo(a, A2.id, 'a.play()');
  check('после восстановления запись играет дальше', await playing(a, A2.id, 25.5), await view(a, A2.id));
  await audioDo(a, A2.id, 'a.pause()');

  console.log('  — «Загрузить запись» без связи и с удалённым файлом');
  store.sign = 'down';
  await load(a, A3.id); v = await view(a, A3.id);
  check('первая загрузка без связи: прежнее «Повторить загрузку записи» и понятное сообщение', /Повторить загрузку записи/.test(v.loader) && /Не удалось загрузить запись/.test(v.alert) && !v.audio, v);
  store.sign = 'ok';
  await load(a, A3.id); await audioDo(a, A3.id, 'a.currentTime = 9'); await a.waitForTimeout(500);
  check('повтор загрузки сработал, сообщение убрано', (v = await view(a, A3.id)).audio && !v.alert && (await saved(a, buyer)).items[A3.id]?.t > 8.5, v);
  store.hold = true;
  await load(a, A4.id); await audioDo(a, A4.id, 'a.play()'); await playing(a, A4.id, 1.3); await audioDo(a, A4.id, 'a.pause()'); await a.waitForTimeout(300);
  check('у четвёртой записи место сохранено', (await saved(a, buyer)).items[A4.id]?.t >= 1, await saved(a, buyer));
  await audioDo(a, A4.id, 'a.currentTime = 18'); await a.waitForTimeout(300); store.gone.add(A4.name); expire();
  check('файл записи удалён: «Запись недоступна», сохранённое место стёрто, «Продолжить» не предлагается', await until(async () => { const x = await view(a, A4.id); return /Запись недоступна/.test(x.alert) && x.actions.length === 0 && !x.speed; }, 12000) && !(await saved(a, buyer)).items[A4.id], [await view(a, A4.id), await saved(a, buyer)]);
  store.gone.delete(A4.name);

  console.log('  — сообщение удалено, переписка недоступна');
  await a.evaluate(() => closeModal());
  check('перед удалением место третьей записи хранится', (await saved(a, buyer)).items[A3.id]?.t > 8.5);
  admin(`delete from public.messages where id = ${q(A3.id)}`);
  await openChat(a, offer, 3200);
  check('сообщение удалено: его нет в переписке, сохранённое место вычищено, остальные на месте', !(await view(a, A3.id)) && await until(async () => { const s = await saved(a, buyer); return !s.items[A3.id] && !!s.items[A2.id] && !!s.items[A1.id]; }, 6000), await saved(a, buyer));
  const denied = await S.openBrowser(browser, { origin: ORIGIN, startAs: stranger }), z = await denied.open();
  const alien = await z.evaluate(async ([offer, ids]) => { const r = await db.rpc('hochu_trade_v55', { p_action: 'voice_meta', p_data: { kind: 'offer', context_id: offer, ids } }); return r.error ? r.error.code : r.data.length; }, [offer, [A1.id, A2.id]]);
  await z.evaluate(([key, id]) => localStorage.setItem(key, JSON.stringify({ v: 1, rate: 2, items: { [id]: { t: 12, d: 40, at: Date.now(), done: 0, c: '' } } })), ['gimi_voice_v124:' + stranger.id, A1.id]);
  check('посторонний с подложенным «местом остановки» доступа к записи не получает: сведения о записях ему не отдаются', alien === '42501', alien);
  await denied.ctx.close();

  console.log('  — хранилище браузера недоступно');
  const B = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }), b = await B.ctx.newPage();
  b.on('pageerror', e => B.pageErrors.push(String(e.message)));
  await b.addInitScript(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) { if (String(key).startsWith('gimi_voice_v124')) throw new DOMException('quota', 'QuotaExceededError'); return set.call(this, key, value); }; });
  await b.route('**/storage/v1/object/sign/hochu-voice-v55/**', storage);
  await b.goto(ORIGIN, { waitUntil: 'load' }); await b.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db, null, { timeout: 30000 }).catch(() => {}); await b.waitForTimeout(1800);
  await openChat(b, offer);
  await press(b, cell(A1.id) + ' [data-voice-act-v124="speed"]', 300);
  await load(b, A1.id); await audioDo(b, A1.id, 'a.currentTime = 17'); await b.waitForTimeout(500);
  v = await view(b, A1.id);
  check('хранилище недоступно: скорость переключается, плеер работает, ошибок нет', v.speed === '1,5×' && v.rate === 1.5 && v.audio && pageErrs(B).length === 0, [v, pageErrs(B)]);
  await b.evaluate(() => closeModal()); await openChat(b, offer); v = await view(b, A1.id);
  check('место остановки помнится до закрытия вкладки, пояснение честное', v.actions.join() === 'Продолжить с 0:17' && v.speed === '1,5×' && /Хранилище браузера недоступно: место остановки запомнится до закрытия этой вкладки/.test(v.hint), v);
  await press(b, cell(A1.id) + ' [data-voice-act-v124="resume"]', 300);
  check('«Продолжить» работает и без хранилища', await playing(b, A1.id, 16.8), await view(b, A1.id));
  check('ошибок страницы нет', pageErrs(A).length === 0 && pageErrs(B).length === 0, [pageErrs(A), pageErrs(B)]);
  await B.ctx.close(); await A.ctx.close();
}

/* ====================== 3. Запись MediaRecorder (webm/opus), 430 px ====================== */
async function recorded(browser) {
  const n = Date.now() % 100000;
  console.log('\n=== 3. ЗАПИСЬ С МИКРОФОНА (WEBM/OPUS) · ТЕЛЕФОН 430 ===');
  const buyer = S.addUser('vrb' + n), seller = S.addUser('vrs' + n);
  const wish = seedWish(buyer, `Гитара ${n}`), offer = seedOffer(seller, wish);
  const A = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer, context: { viewport: { width: 430, height: 880 }, permissions: ['microphone'] } }), a = await A.open();
  await a.route('**/storage/v1/object/sign/hochu-voice-v55/**', storage);
  const clip = await a.evaluate(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), type = ['audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, { mimeType: type }), chunks = [];
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      const done = new Promise(r => { rec.onstop = r; }); rec.start(); await new Promise(r => setTimeout(r, 8000)); rec.stop(); await done; stream.getTracks().forEach(t => t.stop());
      const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer()); let text = ''; for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return { type, base64: btoa(text), size: bytes.length };
    } catch (error) { return { error: String(error.message || error) }; }
  });
  if (clip.error || !clip.size) { console.log('  не проверено: записать звук в этом браузере не удалось — ' + (clip.error || 'пустая запись')); await A.ctx.close(); return; }
  const R1 = seedVoice(seller, offer, 8, Buffer.from(clip.base64, 'base64'), 'audio/webm');
  await openChat(a, offer);
  await load(a, R1.id); await audioDo(a, R1.id, 'a.play()');
  check(`запись ${clip.type} (${clip.size} байт) играет в прежнем плеере`, await playing(a, R1.id, 2), await view(a, R1.id));
  let v = await view(a, R1.id);
  console.log(`    (длительность, которую сообщает браузер: ${v.duration}; в сообщении указано 8 с)`);
  await press(a, cell(R1.id) + ' [data-voice-act-v124="speed"]', 400);
  check('скорость 1,5× применяется и к записи с микрофона', (await view(a, R1.id)).rate === 1.5 && (await view(a, R1.id)).paused === false);
  await audioDo(a, R1.id, 'a.pause()'); await a.waitForTimeout(400);
  const t = (await saved(a, buyer)).items[R1.id]?.t;
  check('место остановки сохранено и у записи с микрофона', t > 2 && t < 8, await saved(a, buyer));
  await a.evaluate(() => closeModal()); await openChat(a, offer); v = await view(a, R1.id);
  check('при возврате — «Продолжить с 0:0…»', /^Продолжить с 0:0\d$/.test(v.actions.join()), v);
  await press(a, cell(R1.id) + ' [data-voice-act-v124="resume"]', 300);
  check('«Продолжить» перематывает запись с микрофона на сохранённое место', await playing(a, R1.id, t - 0.3), [t, await view(a, R1.id)]);
  const f = await fits(a); check('телефон 430: блок под записью помещается по ширине', fitOk(f), f);
  await shot(a, 'w-04-recorded');
  check('ошибок страницы нет', pageErrs(A).length === 0, pageErrs(A));
  await A.ctx.close();
}

(async () => {
  calm();
  const server = await S.serve(PORT, BASE);
  /* Звук запускается проверкой без нажатия — только на стенде; «Продолжить» и «Слушать сначала» нажимаются по-настоящему. */
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  try {
    if (ONLY.includes('1')) for (const mode of [{ tag: 'телефон 390', pre: 'm' }, { tag: 'телефон 320', pre: 's', context: { viewport: { width: 320, height: 640 } } }, { tag: 'компьютер 1440', pre: 'd', desktop: true }]) { if (process.env.MODE === 'all' || mode.pre === (process.env.MODE || 'm')) await flow(browser, mode); }
    if (ONLY.includes('2')) await edges(browser);
    if (ONLY.includes('3')) await recorded(browser);
  } catch (error) { failed++; console.log('FAIL  тест прерван: ' + (error.stack || error.message).slice(0, 900)); }
  finally { await browser.close(); server.close(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
