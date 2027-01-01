// Аудит 164.3.136, FIX-008: после выкладки проверяем сам сайт, а не только папку. Если до посетителей не дошёл хотя бы один файл
// новой версии, страница у них не откроется, а служебный скрипт не сохранит её для работы без сети.
// Запрашиваем каждый файл из version.json, страницу, служебный скрипт и разделы текущей версии и сверяем содержимое с выложенной папкой.
// Раздача обновляется не мгновенно — ждём до WAIT секунд. Не сошлось — код 1: задача красная, владельцу приходит письмо GitHub.
// Запуск: node scripts/ci/site-live-v164.mjs <папка сайта> [адрес сайта]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/* Файлы текущей версии: то, без чего сайт не откроется, и разделы по требованию. */
export function liveFiles(read) {
  const version = JSON.parse(read('version.json')), lazy = JSON.parse(read('lazy/manifest.json')).versions?.[0]?.files || [];
  return [...new Set(['version.json', 'index.html', 'sw.js', 'offline.html', ...version.assets, ...lazy])];
}
/* get(путь) → Buffer или null. Возвращает список «файл — причина»; пустой — всё на месте. */
export async function missing(names, local, get) {
  const bad = [];
  for (let i = 0; i < names.length; i += 8) await Promise.all(names.slice(i, i + 8).map(async name => {
    try {
      const body = await get(name);
      if (!body) bad.push(name + ' — нет на сайте');
      else if (!body.equals(local(name))) bad.push(name + ' — содержимое отличается');
    } catch (e) { bad.push(name + ' — ' + (e?.message || e)); }
  }));
  return bad;
}

if (process.argv[1]?.endsWith('site-live-v164.mjs')) {
  const dir = process.argv[2] || '../site', site = (process.argv[3] || JSON.parse(readFileSync('site.config.json', 'utf8')).site).replace(/\/?$/, '/');
  const wait = Number(process.env.SITE_LIVE_WAIT || 300) * 1000, pause = Number(process.env.SITE_LIVE_PAUSE || 10000), until = Date.now() + wait;
  const local = name => readFileSync(join(dir, name));
  const get = async name => {
    // Метка в адресе — мимо кэша раздачи: нужен ответ о файле, который лежит на сайте сейчас.
    const r = await fetch(`${site}${name}?live=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    if (r.status === 404) return null;
    if (!r.ok) throw Error('ответ ' + r.status);
    return Buffer.from(await r.arrayBuffer());
  };
  const all = liveFiles(name => local(name).toString());
  let left = all;
  for (;;) {
    left = await missing(left, local, get);
    if (!left.length || Date.now() >= until) break;
    left = left.map(x => x.split(' — ')[0]);
    await new Promise(done => setTimeout(done, pause));
  }
  if (left.length) {
    console.log(`::error::Сайт выложен не полностью: ${left.length} из ${all.length} файлов. ${left.slice(0, 10).join('; ')}. Запусти публикацию ещё раз.`);
    process.exit(1);
  }
  console.log(`Сайт на месте: проверено файлов — ${all.length}.`);
}
