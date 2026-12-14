// Собирает data.mjs из справочников сайта (categories.js, cities-data.js). Запуск: node supabase/functions/gimi-alice-v146/make-data.mjs [--check]
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../../../', import.meta.url);
const read = name => readFileSync(new URL(name, root), 'utf8');
const { categoryTree } = new Function(read('categories.js') + ';return {categoryTree}')();
const { russianCities } = new Function(read('cities-data.js') + ';return {russianCities}')();
const categories = [...new Set(categoryTree.flatMap(([, name, children]) => [name, ...(children || []).map(c => Array.isArray(c) ? c[0] : c)]))];
const cities = [...new Set(russianCities.map(c => c[0]))];
const out = `// Собрано make-data.mjs из categories.js и cities-data.js. Не править вручную.\n// Города: hflabs/city, CC BY-SA 4.0 (см. DIRECTORY_SOURCES.md).\nexport const CATEGORIES = ${JSON.stringify(categories)};\nexport const CITIES = ${JSON.stringify(cities)};\n`;
const file = new URL('data.mjs', import.meta.url);
if (process.argv.includes('--check')) { if (readFileSync(file, 'utf8') !== out) { console.error('data.mjs устарел: запустите make-data.mjs'); process.exit(1); } console.log('data.mjs актуален'); }
else { writeFileSync(file, out); console.log(`Категорий: ${categories.length}, городов: ${cities.length}`); }
