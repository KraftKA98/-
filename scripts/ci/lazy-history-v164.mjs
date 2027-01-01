// ГИММИ 164.3.92 (аудит, пп. 092 и 104): вкладка, открытая до выпуска, догружает разделы своей версии — lazy/<имя>-<отпечаток>.js.
// Собранных файлов в репозитории нет, поэтому перед сборкой берём журнал и файлы прежних версий с самого сайта.
// Отпечаток в имени сверяется с содержимым: чужой или обрезанный файл не попадёт в выпуск.
// Новый аудит, п. 544: «такого файла нет» (ответ 404) и «сеть подвела» (нет ответа, 5xx) — разные случаи.
//   • Не пришёл один файл — из журнала убирается только он, остальные разделы той версии остаются.
//   • Не пришёл сам журнал или сеть не отдала больше NET_LOST_MAX файлов — публикация останавливается (код 1):
//     прежний сайт работает, а потерянное на сайт уже не вернуть. Следующий запуск (по расписанию — через 15 минут) повторит.
//   • Журнала на сайте нет вовсе (404) или он повреждён — собираем без прежних версий: повтор этого не исправит.
//   • LAZY_HISTORY=optional (ручная публикация с rollback = true) — не останавливаться: срочный откат важнее.
// Запуск: node scripts/ci/lazy-history-v164.mjs [адрес сайта]
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const NAME = /^lazy\/[\w.-]+-([0-9a-f]{10})\.js$/;
export const NET_LOST_MAX = 1;
/* Аудит 164.3.136, FIX-012: выпусков бывает по шесть в день, и «три прежние версии» — это полдня. Храним по времени: файл, которого
   в новой версии нет, остаётся на сайте ещё KEEP_DAYS дней после её выхода. VERSIONS_MAX — предохранитель размера сайта. */
export const KEEP_DAYS = 14, VERSIONS_MAX = 120;
/* Журнал: первая запись — текущая версия со всеми файлами; прежние — только с теми, которых нет в более новых.
   at — когда версия впервые собрана для сайта (мс). Записи прежнего вида, без at, считаются вышедшими сейчас. */
export function keepVersions(current, older, now = Date.now()) {
  const known = older.find(v => v.version === current.version);
  const out = [{ version: current.version, at: known?.at || now, files: current.files }], seen = new Set(current.files);
  for (const v of older) {
    const newer = out[out.length - 1];
    if (v.version === current.version) continue;
    if (out.length >= VERSIONS_MAX || now - newer.at > KEEP_DAYS * 86400000) break; // её сменили слишком давно
    const files = v.files.filter(f => !seen.has(f));
    files.forEach(f => seen.add(f));
    out.push({ version: v.version, at: Math.min(v.at || now, newer.at), files });
  }
  return out;
}
export const intact = (name, body) => NAME.exec(name)?.[1] === createHash('sha256').update(body).digest('hex').slice(0, 10);

/* get(путь) → содержимое Buffer; null, если такого файла на сайте нет; исключение, если сеть подвела.
   Возвращает { versions, files: Map(имя → содержимое), lost: [имена], why: Map(имя → причина), stop: причина остановки или null }. */
export async function history(get, { maxNetLost = NET_LOST_MAX } = {}) {
  const none = stop => ({ versions: [], files: new Map(), lost: [], why: new Map(), stop });
  let text;
  try { text = await get('lazy/manifest.json'); } catch (e) { return none('журнал прежних версий (lazy/manifest.json) не получен: ' + (e?.message || e)); }
  let log = null;
  try { log = text == null ? null : JSON.parse(String(text)); } catch { /* ignore: журнал повреждён — собираем без прежних версий, повтор этого не исправит */ }
  const listed = (Array.isArray(log?.versions) ? log.versions : []).slice(0, VERSIONS_MAX)
    .filter(v => /^\d+\.\d+\.\d+$/.test(v?.version || '') && Array.isArray(v.files) && v.files.every(f => typeof f === 'string' && NAME.test(f)));
  const names = [...new Set(listed.flatMap(v => v.files))], files = new Map(), why = new Map();
  let netLost = 0;
  const take = async name => {
    for (let attempt = 1; attempt <= 2; attempt++) { // обрезанный по дороге файл — ещё одна попытка
      const body = await get(name);
      if (body == null) return 'на сайте такого файла нет';
      if (intact(name, body)) { files.set(name, body); return ''; }
    }
    return 'содержимое не совпало с отпечатком в имени';
  };
  for (let i = 0; i < names.length; i += 8) await Promise.all(names.slice(i, i + 8).map(async name => {
    let reason;
    try { reason = await take(name); } catch (e) { netLost++; reason = 'сеть: ' + (e?.message || e); }
    if (reason) why.set(name, reason);
  }));
  // Версия остаётся с теми файлами, что пришли; запись без файлов нужна только как отметка времени (keepVersions).
  const versions = listed.map(v => ({ version: v.version, ...(v.at > 0 ? { at: v.at } : {}), files: v.files.filter(f => files.has(f)) })).filter(v => v.files.length || v.at);
  const stop = netLost > maxNetLost ? `сеть не отдала ${netLost} файлов прежних версий (допустимо не больше ${maxNetLost})` : null;
  return { versions, files, lost: [...why.keys()], why, stop };
}

/* Чтение с сайта: 404/410 — файла нет (null); нет ответа, обрыв, 5xx и прочее — три попытки, потом исключение. */
export const fetcher = (site, { attempts = 3, pause = 1500, timeout = 20000 } = {}) => async path => {
  let last = 'нет ответа';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const r = await fetch(site + path, { cache: 'no-store', signal: AbortSignal.timeout(timeout) });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      if (r.status === 404 || r.status === 410) return null;
      last = 'ответ ' + r.status;
    } catch (e) { last = e?.name === 'TimeoutError' ? `нет ответа за ${timeout / 1000} с` : String(e?.cause?.code || e?.cause?.message || e?.message || e); }
    if (attempt < attempts) await new Promise(done => setTimeout(done, attempt * pause));
  }
  throw Error(`${last} (попыток: ${attempts})`);
};

if (process.argv[1]?.endsWith('lazy-history-v164.mjs')) {
  const site = (process.argv[2] || JSON.parse(readFileSync('site.config.json', 'utf8')).site).replace(/\/?$/, '/');
  const optional = process.env.LAZY_HISTORY === 'optional';
  const found = await history(fetcher(site, { pause: Number(process.env.LAZY_HISTORY_PAUSE || 1500) }));
  const lost = found.lost.map(name => `${name} — ${found.why.get(name)}`);
  if (found.stop && !optional) {
    console.log(`::error::Публикация остановлена: ${found.stop}. Прежний сайт работает; запусти публикацию ещё раз (по расписанию она повторится сама).`);
    if (lost.length) console.log('Не получены: ' + lost.join('; '));
    process.exit(1);
  }
  mkdirSync('lazy', { recursive: true });
  const keep = new Set(found.versions.flatMap(v => v.files));
  for (const [name, body] of found.files) if (keep.has(name)) writeFileSync(name, body);
  writeFileSync('lazy/manifest.json', JSON.stringify({ versions: found.versions }) + '\n');
  if (found.stop) console.log(`::warning::${found.stop} — публикация продолжается без них (LAZY_HISTORY=optional).`);
  if (!found.versions.length) console.log('::warning::Прежних версий разделов нет: открытые вкладки обновятся сами.');
  if (lost.length) console.log('::warning::Из журнала прежних версий убраны только эти файлы (остальные разделы на месте): ' + lost.join('; '));
  console.log('Прежние версии разделов: ' + (found.versions.map(v => `${v.version} (${v.files.length})`).join(', ') || 'нет'));
}
