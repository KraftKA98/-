// ГИММИ (новый аудит, пп. 562, 585) на закрытом стенде, Chromium.
// 562 — снимок с геометкой уходит в хранилище БЕЗ места съёмки и данных телефона: спор, «Чеки и документы»,
//       файлы компании и лента сообщества. Проверяется само тело запроса к хранилищу. HEIC и «не фото» — честный отказ.
// 585 — в форме профиля видно текущее фото и кнопки «Заменить» и «Убрать»; прежний файл уходит в очередь удаления.
// Запуск: STAND_DB=<база> node supabase/tests/files_clean_browser.cjs [папка для снимков]
//   Снимки формы профиля: телефон 390 и компьютер 1280, светлая и тёмная тема (эмуляция Playwright, не настоящие устройства).
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const { randomUUID } = require('crypto');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 9210), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600))); };
const one = sql => admin(sql);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { try { if (await fn()) return true; } catch { /* ещё не готово */ } if (Date.now() > end) return false; await sleep(150); } };
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch { /* таблиц может не быть */ } };
const TERMS = 'Условия предложения:\nПолучение товара: Самовывоз\nГарантия: Продавца\nГарантия, месяцев: 12\n\nНовый, с чеком';

/* Блок EXIF с местом съёмки и моделью телефона: настоящий TIFF с разделом GPS. */
const MAKE = 'GIMMIPHONE-X1';
function exifGps() {
  const t = Buffer.alloc(200), make = Buffer.from(MAKE + '\0');
  t.write('II', 0, 'latin1'); t.writeUInt16LE(42, 2); t.writeUInt32LE(8, 4);
  const entry = (at, tag, type, count, value) => { t.writeUInt16LE(tag, at); t.writeUInt16LE(type, at + 2); t.writeUInt32LE(count, at + 4); if (Buffer.isBuffer(value)) value.copy(t, at + 8); else t.writeUInt32LE(value, at + 8); };
  t.writeUInt16LE(2, 8);                                   // IFD0: два поля
  entry(10, 0x010f, 2, make.length, 60);                   // Make → смещение 60
  entry(22, 0x8825, 4, 1, 80);                             // GPSInfo → смещение 80
  make.copy(t, 60);
  t.writeUInt16LE(4, 80);                                  // GPS: четыре поля
  entry(82, 1, 2, 2, Buffer.from('N\0\0\0')); entry(94, 2, 5, 3, 140);
  entry(106, 3, 2, 2, Buffer.from('E\0\0\0')); entry(118, 4, 5, 3, 164);
  [[56, 1], [50, 1], [2023, 100]].forEach(([n, d], i) => { t.writeUInt32LE(n, 140 + i * 8); t.writeUInt32LE(d, 144 + i * 8); });
  [[60, 1], [36, 1], [2077, 100]].forEach(([n, d], i) => { t.writeUInt32LE(n, 164 + i * 8); t.writeUInt32LE(d, 168 + i * 8); });
  return Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t.subarray(0, 188)]);
}
const GPS_BYTES = (() => { const b = Buffer.alloc(8); b.writeUInt32LE(2023, 0); b.writeUInt32LE(100, 4); return b; })(); // секунды широты 20,23
const withGps = b64 => { const b = Buffer.from(b64, 'base64'), x = exifGps(), head = Buffer.from([0xff, 0xe1, (x.length + 2) >> 8, (x.length + 2) & 255]); return Buffer.concat([b.subarray(0, 2), head, x, b.subarray(2)]); };
const canvasFile = (page, type) => page.evaluate(t => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d'); g.fillStyle = 'rgb(60,70,110)'; g.fillRect(0, 0, 1600, 1200); g.fillStyle = 'rgb(230,220,200)'; g.fillRect(300, 250, 900, 600); return c.toDataURL(t, 0.9).split(',')[1]; }, type);
const leaks = body => ['Exif', MAKE].filter(s => body.includes(Buffer.from(s, 'latin1'))).concat(body.includes(GPS_BYTES) ? ['координаты'] : []);
const isJpeg = body => body.includes(Buffer.from([0xff, 0xd8, 0xff]));

/* Тела запросов загрузки в хранилище: что на самом деле ушло с устройства. */
function watchUploads(page) {
  const sent = [];
  page.route(/\/storage\/v1\/object\/(hochu-deal-evidence-v26|gimmi-docs-v151|gimi-corp-files-v145|hochu-social-v27)\//, async route => {
    const r = route.request();
    if (r.method() === 'POST') { const m = new URL(r.url()).pathname.match(/\/object\/([^/]+)\/(.+)$/); sent.push({ bucket: m[1], name: decodeURIComponent(m[2]), body: r.postDataBuffer() || Buffer.alloc(0) }); }
    return route.fallback();
  });
  return sent;
}
/* Серверная проверка файла (вторая линия): на стенде отвечает этот заменитель — так, как велит сценарий.
   Саму функцию с настоящим разбором файлов проверяют file_core_test.mjs и file_check_edge_test.mjs. */
function watchChecks(page) {
  const state = { answer: 'pass', calls: [] }, cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  page.route('**/functions/v1/gimi-image-check-v116', route => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    state.calls.push(JSON.parse(r.postData() || '{}'));
    if (state.answer === 'down') return route.abort();
    const [status, body] = { pass: [200, { ok: true, kind: 'image' }], old: [400, { ok: false, code: 'bad_request' }], busy: [503, { ok: false, code: 'store', message: 'Проверка файла временно недоступна. Повтори попытку.' }],
      reject: [422, { ok: false, code: 'not_an_image', message: 'Файл повреждён или не является фотографией' }] }[state.answer];
    return route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  });
  return state;
}
async function open(browser, who, size, theme) {
  const st = await S.openBrowser(browser, { desktop: size === 'd', origin: ORIGIN, startAs: who, context: size === 'd' ? { viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1 } : { deviceScaleFactor: SHOTS ? 2 : 1 } });
  await st.ctx.addInitScript(t => { try { localStorage.setItem('gimi-theme-v78', t); } catch { /* хранилище недоступно */ } }, theme);
  const page = await st.open();
  await page.waitForFunction(() => typeof user !== 'undefined' && !!user && !!profile, null, { timeout: 20000 });
  await S.settle(page, 600);
  return { st, page };
}

(async () => {
  const server = await S.serve(PORT), browser = await chromium.launch();
  try {
    const n = Date.now() % 1e6, B = S.addUser('fb' + n), SE = S.addUser('fs' + n);
    calm();
    const wish = S.runAs(B, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(B.id)}, ${q('Наушники ' + n)}, '', 'Электроника', 'Екатеринбург', 9000) returning id`).trim().split('\n')[0];
    const offer = S.runAs(SE, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(SE.id)}, 8000, ${q(TERMS)}) returning id`).trim().split('\n')[0];
    S.rpc(B, 'stand_select_offer', { p_offer_id: offer, p_expected_price: 8000, p_expected_description: TERMS });
    const deal = one(`select id from public.deals where request_id = ${q(wish)}`);
    if (!deal) throw Error('сделка не создана');
    const open2 = S.runAs(B, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(B.id)}, ${q('Подарки ' + n)}, '', 'Электроника', 'Екатеринбург', 90000) returning id`).trim().split('\n')[0];

    /* ───────── 562. Спор, документы, файлы компании, лента: снимок без места съёмки ───────── */
    console.log('— п. 562: снимок с геометкой');
    let { st, page } = await open(browser, B, 'm', 'light');
    const sent = watchUploads(page), server = watchChecks(page);
    const jpg = withGps(await canvasFile(page, 'image/jpeg')), png = Buffer.from(await canvasFile(page, 'image/png'), 'base64');
    check('исходный снимок содержит место съёмки и модель телефона (иначе проверка пустая)', leaks(jpg).length === 3 && isJpeg(jpg), leaks(jpg));
    check('браузер открывает такой снимок как фото', await page.evaluate(async b => { const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: 'image/jpeg' })); return bmp.width === 1600; }, jpg.toString('base64')));

    const evidenceForm = '#modal form[data-on-submit^="addDealEvidence"]';
    const addEvidence = async (file, note) => {
      await page.evaluate(id => openDealProtection(id), deal);
      await page.waitForSelector(evidenceForm, { timeout: 15000 });
      await page.fill(evidenceForm + ' [name=note]', note);
      if (file) await page.setInputFiles(evidenceForm + ' [name=file]', file);
      await page.click(evidenceForm + ' button[type=submit]');
    };
    const evidenceCount = () => Number(one(`select count(*) from hochu_growth_private.evidence where deal_id = ${q(deal)}`));
    await addEvidence({ name: 'IMG_2041.jpg', mimeType: 'image/jpeg', buffer: jpg }, 'Фото коробки: модель не та, что в предложении');
    check('спор: запись с фото сохранена', await until(() => evidenceCount() === 1), st.errors.slice(-3));
    let up = sent.filter(x => x.bucket === 'hochu-deal-evidence-v26');
    check('спор: в хранилище ушёл один файл — JPEG в папке сделки и участника', up.length === 1 && isJpeg(up[0].body) && new RegExp(`^${deal}/${B.id}/[0-9a-f-]{36}\\.jpg$`).test(up[0].name), up.map(x => x.name));
    check('спор: в отправленном файле нет места съёмки, модели телефона и блока EXIF', up.length === 1 && leaks(up[0].body).length === 0, up[0] && leaks(up[0].body));
    check('спор: качество сохранено — снимок не уменьшен (1600×1200) и не пуст', up.length === 1 && up[0].body.length > 5000 && await page.evaluate(async b => { const raw = Uint8Array.from(atob(b), c => c.charCodeAt(0)); let at = -1; for (let i = 0; i < raw.length - 2; i++) if (raw[i] === 0xff && raw[i + 1] === 0xd8 && raw[i + 2] === 0xff) { at = i; break; } const bmp = await createImageBitmap(new Blob([raw.subarray(at)], { type: 'image/jpeg' })); return bmp.width + 'x' + bmp.height; }, up[0].body.toString('base64')) === '1600x1200');

    await addEvidence({ name: 'IMG_0001.HEIC', mimeType: 'image/heic', buffer: Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(400, 3)]) }, 'Снимок с айфона в формате HEIC, проверка');
    check('спор: HEIC, который браузер не открывает, — честный отказ с подсказкой', await until(async () => /HEIC/.test(await page.locator(evidenceForm + ' [role=alert]').innerText()) && /JPEG|снимок экрана/.test(await page.locator(evidenceForm + ' [role=alert]').innerText())), await page.locator(evidenceForm + ' [role=alert]').innerText().catch(() => ''));
    await addEvidence({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('MZ\x90\0 это программа, а не фото '.repeat(40), 'latin1') }, 'Файл с расширением фото, но внутри программа');
    check('спор: программа с расширением .jpg не принимается', await until(async () => /Подойдут фото/.test(await page.locator(evidenceForm + ' [role=alert]').innerText())), await page.locator(evidenceForm + ' [role=alert]').innerText().catch(() => ''));
    check('спор: после отказов в хранилище ничего не ушло и записей не прибавилось', sent.filter(x => x.bucket === 'hochu-deal-evidence-v26').length === 1 && evidenceCount() === 1);
    await addEvidence({ name: 'Акт.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% акт приёма-передачи\n') }, 'Акт приёма-передачи, подписан обеими сторонами');
    const pdfSaved = await until(() => evidenceCount() === 2);
    up = sent.filter(x => x.bucket === 'hochu-deal-evidence-v26');
    check('спор: PDF принимается как раньше', pdfSaved && up.length === 2 && /\.pdf$/.test(up[1].name) && up[1].body.includes(Buffer.from('%PDF-1.4')), up.map(x => x.name));
    await page.evaluate(() => closeModal());

    /* «Чеки и документы» в окне сделки */
    await page.evaluate(async id => { await openDealFlow(id); document.querySelector('#dealFlowPanel [data-deal-row="docs"]').open = true; /* новый аудит, п. 460: чеки — в строке «Чеки и гарантия» */ }, deal); await S.settle(page, 3000);
    const docInput = '#dealFlowPanel [data-deal-docs-v151] [data-dm-file]';
    check('документы: в окне сделки есть загрузка', await page.locator(docInput).count() === 1);
    await page.locator(docInput).setInputFiles({ name: 'Чек из магазина.jpg', mimeType: 'image/jpeg', buffer: jpg });
    const docs = () => Number(one(`select count(*) from gimmi_v151_demand.documents where deal_id = ${q(deal)}`));
    check('документы: фото чека сохранено', await until(() => docs() === 1), st.errors.slice(-3));
    up = sent.filter(x => x.bucket === 'gimmi-docs-v151');
    check('документы: в хранилище ушёл JPEG без места съёмки и данных телефона', up.length === 1 && isJpeg(up[0].body) && leaks(up[0].body).length === 0 && new RegExp(`^${deal}/[0-9a-f-]{36}\\.jpg$`).test(up[0].name), up[0] ? [up[0].name, leaks(up[0].body)] : 'нет запроса');
    await page.locator(docInput).setInputFiles({ name: 'Гарантия.png', mimeType: 'image/png', buffer: png });
    check('документы: PNG остаётся PNG (текст на снимке экрана не размывается)', await until(() => docs() === 2) && /\.png$/.test(sent.filter(x => x.bucket === 'gimmi-docs-v151')[1]?.name || ''), sent.filter(x => x.bucket === 'gimmi-docs-v151').map(x => x.name));
    await page.locator(docInput).setInputFiles({ name: 'Чек.heic', mimeType: 'image/heic', buffer: Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(400, 3)]) });
    check('документы: HEIC без поддержки в браузере — отказ с подсказкой, файл не ушёл', await until(async () => /HEIC/.test(await page.evaluate(() => document.querySelector('#toast')?.textContent || document.body.innerText.slice(-600)))) && sent.filter(x => x.bucket === 'gimmi-docs-v151').length === 2 && docs() === 2);
    await page.evaluate(() => closeModal());

    /* Файлы компании и лента сообщества: тот же общий путь отправки (форму компании целиком проходит ручной corp_v145_browser) */
    const viaModule = (bucket, folder, file, only) => page.evaluate(async a => {
      const m = await gimmiCore.lazy('files-v164.js', () => window.gimmiFiles);
      const f = new File([Uint8Array.from(atob(a.b64), c => c.charCodeAt(0))], a.name, { type: a.type });
      try { return { path: (await m.send(a.bucket, a.folder, f, a.only ? { only: a.only } : {})).path }; } catch (e) { return { error: e.message }; }
    }, { bucket, folder, only, name: file.name, type: file.mimeType, b64: file.buffer.toString('base64') });
    let r = await viaModule('gimi-corp-files-v145', `${B.id}/${open2}/`, { name: 'Логотип.jpg', mimeType: 'image/jpeg', buffer: jpg }, 'jpg');
    up = sent.filter(x => x.bucket === 'gimi-corp-files-v145');
    check('файлы компании: снимок ушёл без места съёмки и данных телефона', !!r.path && up.length === 1 && isJpeg(up[0].body) && leaks(up[0].body).length === 0, [r, up[0] && leaks(up[0].body)]);
    r = await viaModule('gimi-corp-files-v145', `${B.id}/${open2}/`, { name: 'КП.pdf', mimeType: 'application/pdf', buffer: jpg }, 'pdf');
    check('файлы компании: «PDF» с содержимым картинки не отправляется (п. 561)', /Это не документ PDF/.test(r.error || '') && sent.filter(x => x.bucket === 'gimi-corp-files-v145').length === 1, r);
    r = await viaModule('hochu-social-v27', `${B.id}/`, { name: 'Покупка.jpg', mimeType: 'image/jpeg', buffer: jpg });
    up = sent.filter(x => x.bucket === 'hochu-social-v27');
    check('лента сообщества: снимок ушёл без места съёмки и данных телефона', !!r.path && up.length === 1 && isJpeg(up[0].body) && leaks(up[0].body).length === 0, [r, up[0] && leaks(up[0].body)]);
    const src = f => fs.readFileSync(path.join(S.ROOT, f), 'utf8');
    // Файлы компании теперь лениво загружаются; проверяем оба этапа делегирования и запрещаем обход.
    const corp = src('corp-v145.js'), corpFiles = src('corp-files-v164.js');
    const corpShared = /const files\s*=\s*\(\)\s*=>\s*gimmiCore\.lazy\('corp-files-v164\.js',\s*\(\)\s*=>\s*window\.corpFilesV164\)/.test(corp)
      && /const upload\s*=\s*\(\.\.\.args\)\s*=>\s*files\(\)\.then\(m\s*=>\s*m\.upload\(\.\.\.args\)\)/.test(corp)
      && /await upload\(item\.file, item\.kind, p\.id, p\.actor\)/.test(corp)
      && /await upload\(p\.kp\.file, p\.kp\.kind, p\.request, p\.actor\)/.test(corp)
      && /const files\s*=\s*await gimmiCore\.lazy\('files-v164\.js',\s*\(\)\s*=>\s*window\.gimmiFiles\)/.test(corpFiles)
      && /await files\.send\(BUCKET,\s*`\$\{actor\}\/\$\{requestId\}\/`,\s*file,\s*\{ only: kind \}\)/.test(corpFiles)
      && /window\.corpFilesV164\s*=\s*\{download,checkFile,upload\}/.test(corpFiles)
      && !/\.upload\s*\(/.test(corp.replace(/m\.upload\(\.\.\.args\)/, '')) && !/\.upload\s*\(/.test(corpFiles);
    check('формы компании, ленты, спора и документов отправляют файл только через общий модуль', corpShared
      && /gimmiFiles\)\)\.send\('hochu-social-v27'/.test(src('social-screens-v164.js')) && /gimmiFiles\)\)\.send\('hochu-deal-evidence-v26'/.test(src('archives-protection.js')) && /files\.clean\(file, 10\)/.test(src('demand-page-v151.js')));
    /* Вторая линия: после каждой загрузки сайт просит сервер проверить файл и слушается только явного отказа */
    console.log('— пп. 561, 562: серверная проверка после загрузки');
    const uploaded = sent.map(x => x.bucket + ' ' + x.name).sort(), asked = server.calls.map(x => x.bucket + ' ' + x.path).sort();
    check('после каждой загрузки сайт вызвал серверную проверку с адресом этого файла (спор, документы, компания, лента)', uploaded.length === 6 && JSON.stringify(uploaded) === JSON.stringify(asked), [uploaded, asked]);
    const before = evidenceCount(), files = () => sent.filter(x => x.bucket === 'hochu-deal-evidence-v26').length, filesBefore = files();
    server.answer = 'reject';
    await addEvidence({ name: 'IMG_2042.jpg', mimeType: 'image/jpeg', buffer: jpg }, 'Второй снимок коробки, сервер его не принял');
    check('сервер отклонил файл — в форме его причина, запись в споре не появилась', await until(async () => /Файл повреждён или не является фотографией/.test(await page.locator(evidenceForm + ' [role=alert]').innerText())) && files() === filesBefore + 1 && evidenceCount() === before,
      await page.locator(evidenceForm + ' [role=alert]').innerText().catch(() => ''));
    for (const [answer, what] of [['old', 'функция прежней версии отвечает 400'], ['busy', 'проверка временно недоступна (503)'], ['down', 'сеть оборвалась']]) {
      server.answer = answer;
      const n = evidenceCount();
      await addEvidence({ name: 'IMG_2043.jpg', mimeType: 'image/jpeg', buffer: jpg }, 'Снимок коробки, проверка сервера недоступна: ' + answer);
      check(`${what} — снимок, очищенный в браузере, всё равно прикладывается`, await until(() => evidenceCount() === n + 1) && leaks(sent[sent.length - 1].body).length === 0, st.errors.slice(-2));
    }
    await page.evaluate(() => closeModal());
    server.answer = 'reject';
    await page.evaluate(async id => { await openDealFlow(id); document.querySelector('#dealFlowPanel [data-deal-row="docs"]').open = true; /* новый аудит, п. 460: чеки — в строке «Чеки и гарантия» */ }, deal); await S.settle(page, 3000);
    const docsBefore = docs();
    await page.locator(docInput).setInputFiles({ name: 'Чек второй.jpg', mimeType: 'image/jpeg', buffer: jpg });
    check('документы: отказ сервера показан, документ не записан', await until(async () => /Файл повреждён или не является фотографией/.test(await page.evaluate(() => document.querySelector('#toast')?.textContent || ''))) && docs() === docsBefore,
      await page.evaluate(() => document.querySelector('#toast')?.textContent || ''));
    await page.evaluate(() => closeModal());
    check('п. 562: ошибок страницы нет', st.pageErrors.length === 0, st.pageErrors.slice(0, 3));
    await st.ctx.close();

    /* ───────── 585. Форма профиля: текущее фото, «Заменить» и «Убрать» ───────── */
    console.log('— п. 585: фото профиля');
    const avatar = () => one(`select coalesce(avatar_path, '') from public.profiles where id = ${q(SE.id)}`);
    const trash = () => one(`select coalesce(string_agg(path, ',' order by path), '') from gimmi_ops_v151.file_trash where bucket = 'hochu-avatars'`);
    const putAvatar = () => { const p = SE.id + '/' + randomUUID() + '.jpg'; admin(`insert into storage.objects (id, bucket_id, name, owner) values (gen_random_uuid(), 'hochu-avatars', ${q(p)}, ${q(SE.id)})`); S.markPhoto('hochu-avatars', p); admin(`update public.profiles set avatar_path = ${q(p)} where id = ${q(SE.id)}`); return p; };
    const first = putAvatar();
    admin(`delete from gimmi_ops_v151.file_trash`);
    const FORM = '#modal form[data-on-submit^="saveProfile"]';
    for (const [size, theme] of [['m', 'light'], ['m', 'dark'], ['d', 'light'], ['d', 'dark']]) {
      const tag = (size === 'm' ? 'телефон 390' : 'компьютер 1280') + ' · ' + (theme === 'light' ? 'светлая' : 'тёмная');
      ({ st, page } = await open(browser, SE, size, theme));
      await page.evaluate(() => openEditProfile());
      const ready = await until(() => page.evaluate(() => { const i = document.querySelector('#modal .avatar-edit-now img'); return !!i && !i.hidden && i.complete && i.naturalWidth > 0; }));
      const v = await page.evaluate(sel => { const f = document.querySelector(sel); return { replace: f.querySelector('[data-avatar-edit] .g-file>span')?.textContent, clear: f.querySelector('[data-action="avatar-clear"]')?.textContent, wide: document.documentElement.scrollWidth <= innerWidth + 1 && f.scrollWidth <= f.clientWidth + 1 }; }, FORM);
      check(`${tag}: в форме видно текущее фото и две кнопки — «Заменить» и «Убрать»`, ready && v.replace === 'Заменить' && v.clear === 'Убрать', v);
      check(`${tag}: форма без горизонтальной прокрутки`, v.wide);
      if (SHOTS) { await page.locator('#modal [data-avatar-edit]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(SHOTS, `profile-photo-${size === 'm' ? '390' : '1280'}-${theme}.png`) }); }
      check(`${tag}: ошибок страницы нет`, st.pageErrors.length === 0, st.pageErrors.slice(0, 3));
      if (size === 'd' && theme === 'dark') {
        /* «Заменить»: новое фото в профиле, прежний файл — в очереди удаления */
        await page.setInputFiles(FORM + ' [name=avatar]', { name: 'я.png', mimeType: 'image/png', buffer: png });
        await page.click(FORM + ' button.block');
        check('«Заменить»: в профиле новое фото из своей папки', await until(() => avatar() !== first && avatar().startsWith(SE.id + '/')), [avatar(), st.errors.slice(-3)]);
        check('«Заменить»: прежний файл поставлен в очередь удаления, новый — нет', await until(() => trash() === first), trash());
        const second = avatar();
        /* «Убрать»: вопрос, потом в профиле снова буква. Сначала ждём, пока форма сохранится и закроется сама. */
        await until(() => page.evaluate(() => !document.querySelector('.overlay.show')));
        await S.settle(page, 800);
        await page.evaluate(() => openEditProfile());
        await page.waitForSelector('#modal [data-action="avatar-clear"]', { timeout: 15000 });
        await page.click('#modal [data-action="avatar-clear"]');
        await page.waitForSelector('dialog.g-ask[open]', { timeout: 8000 });
        check('«Убрать»: сначала вопрос, что будет дальше', /Убрать фото из профиля/.test(await page.locator('dialog.g-ask').innerText()));
        await page.click('dialog.g-ask button[value=cancel]');
        await sleep(400);
        check('«Оставить»: фото на месте', avatar() === second && await page.locator('#modal .avatar-edit-now').count() === 1 && await page.locator('#modal [data-action="avatar-clear"]').count() === 1);
        await page.click('#modal [data-action="avatar-clear"]');
        await page.waitForSelector('dialog.g-ask[open]', { timeout: 8000 });
        await page.click('dialog.g-ask button[value=ok]');
        check('«Убрать»: в профиле фото больше нет', await until(() => avatar() === ''), avatar());
        check('«Убрать»: файл поставлен в очередь удаления', await until(() => trash().split(',').sort().join() === [first, second].sort().join()), trash());
        check('«Убрать»: в форме снова «Выбрать фото», кнопки «Убрать» нет', await until(() => page.evaluate(sel => { const f = document.querySelector(sel); return !!f && !f.querySelector('.avatar-edit-now') && f.querySelector('[data-avatar-edit] .g-file>span')?.textContent === 'Выбрать фото'; }, FORM)));
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'profile-photo-1280-dark-removed.png') });
        await page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); openEditProfile(); });
        await sleep(1200);
        check('без фото: в форме только «Выбрать фото»', await page.evaluate(sel => { const f = document.querySelector(sel); return !!f && !f.querySelector('.avatar-edit-now') && !f.querySelector('[data-action="avatar-clear"]') && f.querySelector('[data-avatar-edit] .g-file>span')?.textContent === 'Выбрать фото'; }, FORM));
        check('после «Убрать»: ошибок страницы нет', st.pageErrors.length === 0, st.pageErrors.slice(0, 3));
      }
      await st.ctx.close();
    }
  } catch (e) {
    failed++; console.log('FAIL  сценарий прерван — ' + (e.stack || e.message).slice(0, 900));
  } finally {
    await browser.close(); server.close();
  }
  console.log(`\nfiles_clean_browser: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
