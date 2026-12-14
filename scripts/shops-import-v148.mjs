// ГИММИ v148: ежедневный импорт товарных фидов для блока «Похожее в магазинах».
// Запускается задачей GitHub Actions .github/workflows/gimmi-shops-import-v148.yml.
// Адрес проекта и сервисный ключ берутся только из переменных окружения (секреты GitHub HOCHU_SUPABASE_URL и
// HOCHU_SUPABASE_SERVICE_ROLE_KEY) — в коде и в репозитории ключа нет.
//   SUPABASE_URL=… SERVICE_KEY=… node scripts/shops-import-v148.mjs            — все включённые фиды
//   node scripts/shops-import-v148.mjs --dry путь/к/фиду.xml                     — только разобрать файл и показать итог (без базы)
// Картинки не скачиваются: сохраняется только их адрес.
import { createParser } from './yml-v148.mjs';
import { createCsvParser } from './csv-v151.mjs';
import { createReadStream } from 'node:fs';

const BATCH = 1000, MAX_BYTES = 2 * 1024 ** 3, FEED_TIMEOUT_MS = 40 * 60 * 1000;

export async function importFeed({ feed, source, rpc, log = console.log }) {
  const begin = await rpc('gimi_shops_begin_v148', { p_feed: feed.id });
  const run = begin.run;
  let cats = [], catsSent = false, batch = [], sent = 0, stored = 0, capped = 0, bytes = 0;
  const sendCats = async () => { if (catsSent) return; catsSent = true; for (let i = 0; i < cats.length; i += 2000) await rpc('gimi_shops_cats_v148', { p_feed: feed.id, p_cats: cats.slice(i, i + 2000) }); };
  const flush = async () => {
    if (!batch.length) return;
    await sendCats();
    const items = batch; batch = []; sent += items.length;
    const r = await rpc('gimi_shops_upsert_v148', { p_feed: feed.id, p_run: run, p_items: items });
    stored += r.stored || 0; capped += r.capped || 0;
  };
  const queue = [];
  // ГИММИ 151: фид в CSV — свой разборщик с разметкой колонок из админки; выход тот же, что у YML.
  const parser = feed.format === 'csv'
    ? createCsvParser({ map: feed.csv_map || {}, onCategory: c => cats.push(c), onOffer: o => queue.push(o) })
    : createParser({ onCategory: c => cats.push(c), onOffer: o => queue.push(o) });
  try {
    for await (const chunk of source) {
      bytes += chunk.length;
      if (bytes > MAX_BYTES) throw new Error('фид больше 2 ГБ');
      parser.push(chunk);
      while (queue.length) { batch.push(queue.shift()); if (batch.length >= BATCH) await flush(); }
    }
    const fin = parser.end();
    if (fin?.error) throw new Error('CSV: ' + fin.error);
    while (queue.length) batch.push(queue.shift());
    await flush(); await sendCats();
    const st = parser.stats();
    const status = `товаров в фиде ${st.offers}, в наличии и подходят ${sent}, сохранено ${stored}${capped ? `, не поместилось из-за предела ${capped}` : ''}${st.broken ? `, повреждённых записей ${st.broken}` : ''}`;
    // Успешный импорт: товары, которых нет в свежем фиде, удаляются.
    await rpc('gimi_shops_finish_v148', { p_feed: feed.id, p_run: run, p_ok: true, p_status: status });
    log(`${feed.shop}: ${status}`);
    return { ok: true, stats: st, sent, stored, capped };
  } catch (e) {
    // Ошибка посреди фида: старые товары НЕ удаляем, чтобы блок не опустел из-за сбоя сети.
    const status = 'ошибка: ' + String(e?.message || e).slice(0, 200);
    await rpc('gimi_shops_finish_v148', { p_feed: feed.id, p_run: run, p_ok: false, p_status: status }).catch(() => {});
    log(`${feed.shop}: ${status}`);
    return { ok: false, error: status };
  }
}

async function* httpSource(url) {
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), FEED_TIMEOUT_MS);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'GimiShopsImport/1.0', 'Accept-Encoding': 'gzip' } });
    if (!r.ok || !r.body) throw new Error('фид не скачался: HTTP ' + r.status);
    // Фид-архив (.gz без заголовка сжатия) распаковываем на лету.
    const gz = /\.gz(\?|$)/i.test(url) || /gzip/i.test(r.headers.get('content-type') || '');
    for await (const chunk of gz ? r.body.pipeThrough(new DecompressionStream('gzip')) : r.body) yield chunk;
  } finally { clearTimeout(timer); }
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--dry') {
    const parser = createParser({ onOffer: () => {} });
    for await (const chunk of createReadStream(args[1])) parser.push(chunk);
    console.log(JSON.stringify(parser.end()));
    return;
  }
  const base = (process.env.SUPABASE_URL || '').replace(/\/$/, ''), key = process.env.SERVICE_KEY || '';
  if (!/^https:\/\//.test(base) || !key) { console.error('Нет секретов HOCHU_SUPABASE_URL / HOCHU_SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
  const rpc = async (fn, body) => {
    for (let attempt = 1; ; attempt++) {
      const r = await fetch(`${base}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (r.ok) return r.json();
      if (attempt >= 3 || r.status < 500) throw new Error(`${fn}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
      await new Promise(res => setTimeout(res, 2000 * attempt));
    }
  };
  const { feeds = [] } = await rpc('gimi_shops_feeds_v148', {});
  if (!feeds.length) { console.log('Включённых фидов нет'); return; }
  let failed = 0;
  for (const feed of feeds) { const r = await importFeed({ feed, source: httpSource(feed.url), rpc }); if (!r.ok) failed++; }
  if (failed === feeds.length) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e.message); process.exit(1); });
