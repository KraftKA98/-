// Новый аудит, п. 724: изменение существующей таблицы ждёт своей очереди не дольше пары секунд. Без предела обновление, попавшее
// на долгую операцию, встаёт в очередь, а за ним — все обычные обращения к таблице: люди видят ошибки. С пределом оно отступает
// само; тогда его целиком повторяют через минуту.
// Правило — для миграций с меткой позже AFTER: до первой такой команды стоит «set local lock_timeout = '2s';» (не больше 5 с).
// Таблицы, созданные в этой же миграции, не считаются: их ещё никто не читает.
//   node scripts/ci/migrations-lock-v164.mjs [папка с миграциями]
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const AFTER = '20270127010100', MAX = 5000;
const NAME = '((?:"[^"]+"|[\\w$]+)(?:\\s*\\.\\s*(?:"[^"]+"|[\\w$]+))?)', IF = '(?:if\\s+(?:not\\s+)?exists\\s+)?';
const clean = name => name.replace(/["\s]/g, '').toLowerCase().replace(/^public\./, '');
/* Команды с исключительным доступом к таблице; в скобках — её имя (у drop index имени таблицы нет). */
const LOCKS = [
  `alter\\s+table\\s+${IF}(?:only\\s+)?${NAME}`,
  `create\\s+(?:unique\\s+)?index\\s+(?:${IF}${NAME}\\s+)?on\\s+(?:only\\s+)?${NAME}`,
  `(?:create(?:\\s+or\\s+replace)?(?:\\s+constraint)?|drop|alter)\\s+(?:trigger|policy|rule)\\s+${IF}(?:"[^"]+"|[\\w$]+)\\s[^;]*?\\bon\\s+${NAME}`,
  `drop\\s+table\\s+${IF}${NAME}`, `drop\\s+index\\s+${IF}${NAME}`, `truncate\\s+(?:table\\s+)?(?:only\\s+)?${NAME}`, `lock\\s+table\\s+(?:only\\s+)?${NAME}`,
];

export function check(sql) {
  /* Комментарии убираем; тела функций — тоже: они выполняются потом. Блоки do $$…$$ выполняются сразу и остаются. */
  const text = sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ').replace(/\bas\s+(\$\w*\$)[\s\S]*?\1/gi, 'as body');
  if (/\bindex\s+concurrently\b/i.test(text)) return 'create index concurrently внутри миграции невозможен: для большой таблицы это отдельная ручная операция';
  const fresh = new Set([...text.matchAll(RegExp(`\\bcreate\\s+(?:(?:temp|temporary|unlogged)\\s+)?table\\s+${IF}${NAME}`, 'gi'))].map(m => clean(m[1])));
  const schemas = new Set([...text.matchAll(RegExp(`\\bcreate\\s+schema\\s+${IF}([\\w$]+)`, 'gi'))].map(m => m[1].toLowerCase()));
  const locks = LOCKS.flatMap(p => [...text.matchAll(RegExp('\\b' + p, 'gi'))].map(m => ({ at: m.index, table: clean(m.at(-1) || ''), what: m[0].replace(/\s+/g, ' ').slice(0, 90) })))
    .filter(x => !fresh.has(x.table) && !schemas.has(x.table.split('.')[0])).sort((a, b) => a.at - b.at);
  if (!locks.length) return '';
  const limit = [...text.matchAll(/\bset\s+local\s+lock_timeout\s*(?:=|to)\s*'?\s*(\d+)\s*(ms|s)?\s*'?\s*;/gi)].find(m => { const ms = m[1] * (m[2]?.toLowerCase() === 's' ? 1000 : 1); return ms > 0 && ms <= MAX; });
  return limit && limit.index < locks[0].at ? '' : `«${locks[0].what}» без предела ожидания`;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const dir = process.argv[2] || new URL('../../supabase/migrations/', import.meta.url).pathname;
  const files = readdirSync(dir).filter(f => /^\d{14}_.+\.sql$/.test(f) && f.slice(0, 14) > AFTER).sort();
  const bad = files.map(f => [f, check(readFileSync(join(dir, f), 'utf8'))]).filter(x => x[1]);
  if (bad.length) {
    console.error(bad.map(x => x.join(': ')).join('\n') + "\nПоставь в начало миграции: set local lock_timeout = '2s';");
    process.exit(1);
  }
  console.log(`Предел ожидания в новых миграциях на месте: проверено ${files.length} после ${AFTER}.`);
}
