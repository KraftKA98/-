// ГИММИ 164.3.92 (аудит, пп. 092 и 104): вкладка, открытая до выпуска, догружает разделы своей версии — lazy/<имя>-<отпечаток>.js.
// Собранных файлов в репозитории нет, поэтому перед сборкой берём журнал и файлы прежних версий с самого сайта.
// Отпечаток в имени сверяется с содержимым: чужой или обрезанный файл не попадёт в выпуск. Нет журнала или файла — предупреждение,
// выпуск не останавливаем: такая вкладка просто обновится. Запуск: node scripts/ci/lazy-history-v164.mjs [адрес сайта]
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const NAME = /^lazy\/[\w.-]+-([0-9a-f]{10})\.js$/;
export const intact = (name, body) => NAME.exec(name)?.[1] === createHash('sha256').update(body).digest('hex').slice(0, 10);

/* get(путь) → содержимое Buffer или null. Возвращает { versions, files: Map(имя → содержимое), lost: [имена] }. */
export async function history(get) {
  let log = null;
  try { log = JSON.parse(String(await get('lazy/manifest.json'))); } catch { /* ignore: журнала нет или он повреждён — собираем без прежних версий */ }
  const listed = (Array.isArray(log?.versions) ? log.versions : []).slice(0, 3)
    .filter(v => /^\d+\.\d+\.\d+$/.test(v?.version || '') && Array.isArray(v.files) && v.files.every(f => typeof f === 'string' && NAME.test(f)));
  const names = [...new Set(listed.flatMap(v => v.files))], files = new Map(), lost = [];
  for (let i = 0; i < names.length; i += 8) await Promise.all(names.slice(i, i + 8).map(async name => {
    const body = await get(name);
    if (body && intact(name, body)) files.set(name, body); else lost.push(name);
  }));
  return { versions: listed.filter(v => v.files.every(f => files.has(f))), files, lost };
}

if (process.argv[1]?.endsWith('lazy-history-v164.mjs')) {
  const site = (process.argv[2] || JSON.parse(readFileSync('site.config.json', 'utf8')).site).replace(/\/?$/, '/');
  const get = async path => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const r = await fetch(site + path, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
        if (r.ok) return Buffer.from(await r.arrayBuffer());
        if (r.status === 404) return null;
      } catch { /* ignore: повторим; после третьей попытки файл попадёт в список потерянных */ }
      await new Promise(done => setTimeout(done, attempt * 1500));
    }
    return null;
  };
  const { versions, lost } = await history(get).then(found => {
    mkdirSync('lazy', { recursive: true });
    const keep = new Set(found.versions.flatMap(v => v.files));
    for (const [name, body] of found.files) if (keep.has(name)) writeFileSync(name, body);
    writeFileSync('lazy/manifest.json', JSON.stringify({ versions: found.versions }) + '\n');
    return found;
  });
  if (!versions.length) console.log('::warning::Прежние версии разделов с сайта не получены: открытые вкладки обновятся сами.');
  if (lost.length) console.log('::warning::Не получены файлы: ' + lost.join(', '));
  console.log('Прежние версии разделов: ' + (versions.map(v => v.version).join(', ') || 'нет'));
}
