// ГИМИ v147: проверка подлинности фото. Чистая логика без сети: перцептивный отпечаток, сравнение, разбор ответа поиска по картинке.
// Используется функцией gimi-photo-auth-v147 и тестами (supabase/tests/photo_auth_v147_test.mjs).

// ---------- Отпечаток (pHash, 64 бита): серая картинка 32×32 → двумерное косинусное преобразование → 8×8 низких частот → сравнение с медианой.
const N = 32, K = 8;
const COS = (() => { const t = new Float64Array(N * N); for (let u = 0; u < N; u++) for (let x = 0; x < N; x++) t[u * N + x] = Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N)); return t; })();
// Уменьшение усреднением по площади: устойчиво к изменению размера и сжатию.
export function grayGrid(rgba, width, height, size = N) {
  const out = new Float64Array(size * size);
  for (let gy = 0; gy < size; gy++) {
    const y0 = Math.floor((gy * height) / size), y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / size));
    for (let gx = 0; gx < size; gx++) {
      const x0 = Math.floor((gx * width) / size), x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / size));
      let sum = 0, n = 0;
      // Для больших фото берём не каждый пиксель клетки, а равномерную выборку — отпечаток тот же, работа быстрее.
      const sy = Math.max(1, Math.floor((y1 - y0) / 8)), sx = Math.max(1, Math.floor((x1 - x0) / 8));
      for (let y = y0; y < y1 && y < height; y += sy) for (let x = x0; x < x1 && x < width; x += sx) {
        const i = (y * width + x) * 4, a = rgba[i + 3] / 255;
        sum += (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) * a + 255 * (1 - a); n++;
      }
      out[gy * size + gx] = n ? sum / n : 0;
    }
  }
  return out;
}
export function phash(rgba, width, height) {
  if (!rgba || width < 8 || height < 8 || rgba.length < width * height * 4) throw new Error('image too small');
  const g = grayGrid(rgba, width, height), rows = new Float64Array(N * K), coef = new Float64Array(K * K);
  for (let y = 0; y < N; y++) for (let u = 0; u < K; u++) { let s = 0; for (let x = 0; x < N; x++) s += g[y * N + x] * COS[u * N + x]; rows[y * K + u] = s; }
  for (let v = 0; v < K; v++) for (let u = 0; u < K; u++) { let s = 0; for (let y = 0; y < N; y++) s += rows[y * K + u] * COS[v * N + y]; coef[v * K + u] = s; }
  const rest = Array.from(coef.slice(1)).sort((a, b) => a - b), median = (rest[31] + rest[30]) / 2;
  let hex = '';
  for (let i = 0; i < 64; i += 4) { let nib = 0; for (let b = 0; b < 4; b++) nib = (nib << 1) | (coef[i + b] > median ? 1 : 0); hex += nib.toString(16); }
  return hex;
}
const POP = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
export function hamming(a, b) { if (!/^[0-9a-f]{16}$/.test(a) || !/^[0-9a-f]{16}$/.test(b)) return 64; let d = 0; for (let i = 0; i < 16; i++) d += POP[parseInt(a[i], 16) ^ parseInt(b[i], 16)]; return d; }
// Однотонная картинка (пустой фон, заливка) даёт бессмысленный отпечаток — такие не сравниваем.
export function flat(rgba, width, height) { const g = grayGrid(rgba, width, height, 16); let min = 255, max = 0; for (const v of g) { if (v < min) min = v; if (v > max) max = v; } return max - min < 12; }

// ---------- Разбор ответа поиска по картинке (Yandex Search API, ImageSearchService.SearchByImage)
export const DEFAULT_ADS = ['avito.ru', 'youla.ru', 'drom.ru', 'auto.ru', 'farpost.ru', 'irr.ru', 'cian.ru', 'domclick.ru', 'meshok.net', 'au.ru'];
export const DEFAULT_SHOPS = ['ozon.ru', 'wildberries.ru', 'market.yandex.ru', 'megamarket.ru', 'aliexpress.ru', 'dns-shop.ru', 'mvideo.ru', 'eldorado.ru', 'citilink.ru', 'lamoda.ru', 'leroymerlin.ru', 'lemanapro.ru', 'sima-land.ru', 'detmir.ru', 'sportmaster.ru', 'apple.com', 'samsung.com', 'mi.com', 'lg.com', 'bosch.ru'];
export function hostOf(value) { try { const h = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value).hostname.toLowerCase().replace(/^www\./, ''); return /^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(h) ? h : ''; } catch { return ''; } }
const inList = (host, list) => (list || []).some(d => { d = String(d).toLowerCase().replace(/^www\./, ''); return d && (host === d || host.endsWith('.' + d)); });
export function hostKind(host, lists = {}) { if (!host) return ''; if (inList(host, lists.ads ?? DEFAULT_ADS)) return 'ad'; if (inList(host, lists.shops ?? DEFAULT_SHOPS)) return 'shop'; return 'site'; }
// Из ответа Яндекса берём страницы: адрес картинки, адрес страницы, домен. Лишнее отбрасываем.
export function parseSearch(json, limit = 12) {
  const out = [];
  for (const it of Array.isArray(json?.images) ? json.images : []) {
    const page = String(it?.pageUrl ?? it?.page_url ?? ''), image = String(it?.url ?? ''), host = hostOf(it?.host || page);
    if (!host || !/^https?:\/\//i.test(image)) continue;
    out.push({ host, page: /^https?:\/\//i.test(page) ? page.slice(0, 500) : '', image: image.slice(0, 1000), title: String(it?.pageTitle ?? it?.page_title ?? '').slice(0, 200) });
    if (out.length >= limit) break;
  }
  return out;
}
// Итог слоя 2. pages — только страницы, где найдена ТА ЖЕ картинка (подтверждено сравнением отпечатков).
// condition: 'new' | 'used' | '' (не указано).
export function webVerdict(pages, lists = {}, condition = '') {
  const kinds = pages.map(p => ({ ...p, kind: hostKind(p.host, lists) }));
  if (!kinds.length) return { level: 'own', kind: '', pages: [] };
  const ad = kinds.some(p => p.kind === 'ad'), shop = kinds.some(p => p.kind === 'shop');
  if (ad && condition !== 'new') return { level: 'ads', kind: 'ad', pages: kinds };
  return { level: 'web', kind: ad ? 'ad' : shop ? 'shop' : 'site', pages: kinds };
}
// Состояние товара из текста отклика и желания («Состояние: Новое / Б/у»).
export function conditionOf(...texts) {
  for (const t of texts) { const m = /Состояние:\s*([^\n]+)/i.exec(String(t || '')); if (m) { if (/б\s*\/?\s*у|подерж/i.test(m[1])) return 'used'; if (/нов/i.test(m[1])) return 'new'; } }
  return '';
}

// ---------- Подробная подпись для подтверждения совпадения: серая картинка 16×16, приведённая к нулевому среднему и единичному разбросу
// (не зависит от яркости и контраста), 256 значений по 4 бита. Сходство — корреляция от -1 до 1.
// Короткий отпечаток быстро находит кандидатов по индексу, подпись отсекает разные фото похожих товаров.
const SIG = 16;
export function signature(rgba, width, height) {
  const g = grayGrid(rgba, width, height, SIG); let mean = 0; for (const v of g) mean += v; mean /= g.length;
  let dev = 0; for (const v of g) dev += (v - mean) ** 2; dev = Math.sqrt(dev / g.length) || 1;
  let hex = ''; for (const v of g) hex += Math.max(0, Math.min(15, Math.round(((v - mean) / dev) * 3 + 7.5))).toString(16);
  return hex;
}
export function similarity(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== SIG * SIG || b.length !== SIG * SIG) return -1;
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0; const n = a.length;
  for (let i = 0; i < n; i++) { const x = parseInt(a[i], 16), y = parseInt(b[i], 16); sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y; }
  const va = saa - (sa * sa) / n, vb = sbb - (sb * sb) / n; if (va <= 0 || vb <= 0) return -1;
  return (sab - (sa * sb) / n) / Math.sqrt(va * vb);
}

// ---------- Формат файла по содержимому
export function sniffFormat(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp';
  return '';
}
const validPrint = p => p && /^[0-9a-f]{16}$/.test(p.hash || '') && /^[0-9a-f]{256}$/.test(p.sig || '');
// Отпечаток и подпись из байтов файла. decode(bytes, format) → { data: RGBA, width, height } (JPEG и PNG).
export function printOf(bytes, decode) {
  const format = sniffFormat(bytes); if (format !== 'jpeg' && format !== 'png') return null;
  const img = decode(bytes, format); if (!img || img.width < 16 || img.height < 16) return null;
  if (flat(img.data, img.width, img.height)) return { flat: true };
  return { hash: phash(img.data, img.width, img.height), sig: signature(img.data, img.width, img.height) };
}
export const samePhoto = (a, b, maxDistance = 10, minSimilarity = 0.93) => { const d = hamming(a.hash, b.hash), s = similarity(a.sig, b.sig); return { same: d <= maxDistance && s >= minSimilarity, distance: d, similarity: Math.round(s * 1000) / 1000 }; };

const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|\d+\.\d+\.\d+\.\d+|\[.*\])$/i;
// Слой 2: запрос к поиску по картинке Яндекса и подтверждение, что найдена та же картинка (скачиваем найденные и сравниваем отпечатки).
// Возвращает { status: 'done', level, kind, pages } или { status: 'skip', reason } — при любой ошибке фото остаётся без пометки.
export async function checkWeb({ bytes, print, env = {}, fetcher, decode, lists = {}, condition = '', maxDistance = 10, minSimilarity = 0.93, timeoutMs = 7000 }) {
  if (!env.YANDEX_SEARCH_API_KEY || !env.YANDEX_FOLDER_ID) return { status: 'skip', reason: 'no_key' };
  if (bytes.length > 3145728) return { status: 'skip', reason: 'too_large' };
  let json;
  try {
    const res = await fetcher('https://searchapi.api.cloud.yandex.net/v2/image/search_by_image', { method: 'POST', signal: AbortSignal.timeout(timeoutMs),
      headers: { 'Content-Type': 'application/json', Authorization: 'Api-Key ' + env.YANDEX_SEARCH_API_KEY }, body: JSON.stringify({ folderId: env.YANDEX_FOLDER_ID, data: b64(bytes), page: 0 }) });
    if (!res.ok) return { status: 'skip', reason: 'http_' + res.status };
    json = await res.json();
  } catch (e) { return { status: 'skip', reason: e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'network' }; }
  const found = parseSearch(json, 30);
  if (!found.length) return { status: 'done', level: 'own', kind: '', pages: [] };
  // Сначала объявления, затем магазины, затем прочие сайты; с одного сайта — одна страница. Проверяем не больше шести.
  const rank = p => ({ ad: 0, shop: 1, site: 2 })[hostKind(p.host, lists)], seen = new Set(), pick = [];
  for (const p of [...found].sort((a, b) => rank(a) - rank(b))) { if (seen.has(p.host)) continue; seen.add(p.host); pick.push(p); if (pick.length >= 6) break; }
  let compared = 0; const same = [];
  await Promise.all(pick.map(async p => {
    try {
      const u = new URL(p.image); if (!/^https?:$/.test(u.protocol) || PRIVATE_HOST.test(u.hostname)) return;
      const res = await fetcher(p.image, { signal: AbortSignal.timeout(3500), headers: { Accept: 'image/jpeg,image/png;q=0.9' }, redirect: 'follow' });
      if (!res.ok || Number(res.headers?.get?.('content-length') || 0) > 2500000) return;
      const data = new Uint8Array(await res.arrayBuffer()); if (data.length > 2500000) return;
      const other = printOf(data, decode); if (!validPrint(other)) return;
      compared++;
      const r = samePhoto(print, other, maxDistance, minSimilarity);
      if (r.same) same.push({ host: p.host, page: p.page, title: p.title, distance: r.distance, similarity: r.similarity });
    } catch { /* недоступная картинка просто не учитывается */ }
  }));
  if (!compared) return { status: 'skip', reason: 'unverified' }; // ничего не удалось сравнить — вывода не делаем
  const verdict = webVerdict(same, lists, condition);
  return { status: 'done', level: verdict.level, kind: verdict.kind, pages: verdict.pages };
}

// Полная проверка одного фото. db.rpc(name, args) → данные. Возвращает то, что можно отдать владельцу фото: { ok, level, kind }.
export async function runCheck(args) { const { stored: _stored, ...rest } = await checkFull(args); return rest; }
// То же с признаком stored: отпечаток записан в базу (нужен фоновой досчитке, владельцу фото не отдаётся).
export async function checkFull({ bucket, path, bytes, clientPrint = null, db, env = {}, fetcher, decode, silent = false, log = () => {} }) {
  let print = null, source = 'server';
  try { print = printOf(bytes, decode); } catch (e) { log('decode: ' + (e?.message || e)); }
  if (print?.flat) return { ok: true, level: null, reason: 'flat' };
  if (!validPrint(print)) { if (sniffFormat(bytes) === 'webp' && validPrint(clientPrint)) { print = { hash: clientPrint.hash, sig: clientPrint.sig }; source = 'client'; } else return { ok: true, level: null, reason: 'format' }; }
  const r = await db.rpc('gimi_photo_print_v147', { p_bucket: bucket, p_path: path, p_hash: print.hash, p_sig: print.sig, p_source: source, p_web: !!(env && env.YANDEX_SEARCH_API_KEY && env.YANDEX_FOLDER_ID) });
  if (!r?.ok) return { ok: true, level: null, reason: r?.reason || 'store' };
  const min = Number(r.min_similarity) || 0.93;
  let best = null;
  for (const c of r.candidates || []) { const s = similarity(print.sig, c.sig); if (s >= min && (!best || s > best.similarity)) best = { bucket: c.bucket, path: c.path, owner: c.owner, distance: c.distance, similarity: Math.round(s * 1000) / 1000 }; }
  if (best) {
    await db.rpc('gimi_photo_mark_v147', { p_bucket: bucket, p_path: path, p_level: 'dup', p_kind: '', p_match: best, p_pages: [], p_hash: null, p_silent: silent });
    return { ok: true, level: silent ? null : 'dup', kind: '', stored: true };
  }
  if (bucket !== 'hochu-offer-images' || (r.web !== 'call' && r.web !== 'cached')) return { ok: true, level: null, stored: true };
  const lists = { ads: r.ads, shops: r.shops };
  let web;
  if (r.web === 'cached') { const v = webVerdict(Array.isArray(r.pages) ? r.pages : [], lists, r.condition); web = { status: 'done', level: v.level, kind: v.kind, pages: v.pages }; }
  else if (source === 'client') web = { status: 'skip', reason: 'format' };
  else web = await checkWeb({ bytes, print, env, fetcher, decode, lists, condition: r.condition, minSimilarity: min });
  if (web.status !== 'done') { log('layer2 skip: ' + web.reason); return { ok: true, level: null, reason: web.reason, stored: true }; }
  await db.rpc('gimi_photo_mark_v147', { p_bucket: bucket, p_path: path, p_level: web.level, p_kind: web.kind, p_match: null, p_pages: web.pages, p_hash: print.hash, p_silent: silent });
  return { ok: true, level: silent ? null : web.level, kind: web.kind, stored: true };
}

// Фоновая досчитка (новый аудит, п. 536). «Обработано» — только фото, у которых появился отпечаток (stored);
// остальные считаются пропущенными с причиной, и неудача записывается в базу: после трёх попыток фото уходит из очереди
// и не заслоняет новые. download(bucket, path) → { bytes } или { reason }; check(...) → итог checkFull.
// Возвращает null, если токен досчитки не принят.
export async function runSweep({ token, db, download, check, limit = 8, log = _text => {} }) {
  const pending = await db.rpc('gimi_photo_pending_v147', { p_token: token, p_limit: limit });
  if (!pending?.ok) return null;
  const items = Array.isArray(pending.items) ? pending.items : [], skipped = {};
  let done = 0, journal = true;
  for (const item of items) {
    let reason = 'error';
    try {
      const file = await download(item.bucket, item.path);
      if (!file?.bytes) reason = file?.reason || 'download';
      else {
        const r = await check(item.bucket, item.path, file.bytes, null, Boolean(item.silent));
        if (r?.stored) { done++; continue; }
        reason = r?.reason || 'error';
      }
    } catch (e) { log('sweep: ' + (e?.message || e)); }
    skipped[reason] = (skipped[reason] || 0) + 1;
    if (!journal) continue;
    // База без журнала неудач (функция выложена раньше миграции) — работаем как прежде, без записи.
    try { await db.rpc('gimmi_photo_miss', { p_token: token, p_bucket: item.bucket, p_path: item.path, p_reason: reason }); }
    catch (e) { journal = false; log('sweep miss: ' + (e?.message || e)); }
  }
  return { ok: true, done, skipped, left: items.length - done };
}
