// Аудит 119, п. 826: названия по-русски и латиницей находят одно и то же — каталог, сохранённый поиск, группы, подбор.
// Словарь на странице (catalog-v149.js) и в базе (gimmi_words_v149) — одна и та же строка и один и тот же результат.
//   STAND_DB=<стенд> node supabase/tests/search_words_v164_test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const file = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const source = file('catalog-v149.js'), part = source.slice(source.indexOf('const NAMES_V164'), source.indexOf('function matchesV149'));
const dir = file('search-directory.js'), box = vm.createContext({});
vm.runInContext(dir.slice(0, dir.indexOf('/*')) + part + ';globalThis.words = searchWordsV149; globalThis.names = NAMES_V164;', box);
const inBase = admin(`select substring(prosrc from 'names constant text:=''([^'']+)''') from pg_proc where oid = 'public.gimmi_words_v149(text)'::regprocedure`);
check('словарь на странице и в базе — одна строка', inBase === box.names && box.names.split(';').length >= 20, [inBase, box.names]);

const words = box.names.split(';').flatMap(row => row.split('|')), ends = ['', 'а', 'у', 'е', 'ы', 'и', 'ом', 'ой', 'ов', 'ами', 'ах'];
const samples = [...words.flatMap(w => ends.map(e => w + e)), ...words.map(w => 'не' + w), ...words.map(w => w + 'ка'), 'Плейстейшен-5 про', 'айпад2', 'АйПад Про 11', 'Айфон 15 промакс', 'бошка', 'соник', 'лакосте', 'компас ниже', 'кардинал', 'шкаф', '15 про макс', 'ёлка'];
const db = JSON.parse(admin(`select jsonb_agg(public.gimmi_words_v149(x) order by n) from jsonb_array_elements_text(${q(JSON.stringify(samples))}::jsonb) with ordinality t(x, n)`));
const differ = samples.map((x, i) => [x, box.words(x), db[i]]).filter(([, a, b]) => a !== b);
check(`страница и база приводят слова одинаково (${samples.length} примеров)`, !differ.length, differ.slice(0, 8));
check('повторное приведение ничего не меняет', db.every((x, i) => box.words(x) === x), db.filter(x => box.words(x) !== x).slice(0, 8));
const same = x => box.words(x) === x.toLowerCase().replaceAll('ё', 'е');
check('похожие слова не задеты: меняется только целое слово', ['бошка', 'соник', 'неайпад', 'айпадка', 'кардинал', 'никонор', 'легон'].every(same), ['бошка', 'соник', 'неайпад', 'айпадка', 'кардинал', 'никонор', 'легон'].map(x => box.words(x)));

console.log('Каталог, сохранённый поиск, слежение за группами');
const B = mkUser('seller'), calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
let people = 0;
const wish = title => { calm(); const A = mkUser('buyer' + people++), r = run(A, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(A)},${q(title)},'Для дома','Электроника','Екатеринбург',50000) returning id`); if (!r.ok) throw Error(r.err); return r.out.split('\n')[0]; };
const pairs = [['iPad Pro', 'айпад'], ['Айпад мини', 'ipad'], ['PlayStation 5', 'плейстейшен'], ['Плейстейшн 4', 'playstation'], ['MacBook Air', 'макбук'], ['Макбук Эйр', 'macbook'], ['Xiaomi 14', 'ксиаоми'], ['Ксиаоми 13', 'xiaomi'],
  ['AirPods 3', 'аирподс'], ['Xbox Series', 'иксбокс'], ['Пылесос Roborock', 'роборок'], ['Стеллаж Икеа', 'ikea'], ['Телевизор Sony 55', 'телевизор сони'], ['Кроссовки Nike', 'кроссовки найки']];
const filter = terms => ({ terms, aliases: [], categories: [], city: '', min: '', max: '', sort: 'new', smart: [], band: null, comp: null, map: false, counts: false, auction: false, soon: false, hidden: [], blocked: [] });
for (const [title, ask] of pairs) {
  const wid = wish(title), found = (terms, who = B) => { const r = run(who, `select public.gimi_catalog_v138(${q(JSON.stringify(filter(terms)))}::jsonb, 0)`); return r.ok && r.out.includes(wid); };
  /* старая вкладка присылает слово как набрано, новая — тоже: приводит сервер */
  const catalog = found(ask.toLowerCase().split(' ')), own = found(title.toLowerCase().split(' '));
  calm(); const s = run(B, `insert into public.saved_searches (user_id,name,query) values (${q(B)},${q('Поиск ' + ask)},${q(ask)}) returning id`), sid = s.out?.split('\n')[0];
  const saved = run(B, `select count(*) from public.hochu_saved_search_results_v242(${q(sid)}) where id = ${q(wid)}`);
  check(`«${title}» ← «${ask}»: каталог, прежнее написание и сохранённый поиск`, catalog && own && saved.out === '1', { catalog, own, saved, s });
  admin(`delete from public.saved_searches where user_id = ${q(B)}`);
}
const miss = wish('Посудомойка Bosch'), none = run(B, `select public.gimi_catalog_v138(${q(JSON.stringify(filter(['бош'])))}::jsonb, 0)`);
check('короткое «бош» находит Bosch', none.ok && none.out.includes(miss), none);
calm(); const long = run(B, `select public.gimi_catalog_v138(${q(JSON.stringify(filter(Array.from({ length: 257 }, (_, i) => 'слово' + i))))}::jsonb, 0)`);
check('предел слов в запросе прежний', !long.ok && /Слишком много условий поиска/.test(long.err || ''), long);
calm(); const watch = run(B, `select public.gimi_account_v149('watch', jsonb_build_object('term', 'Айпад', 'city', ''))`), term = admin(`select string_agg(term, ',') from gimmi_market.watches where actor = ${q(B)}`);
check('слежение за группами хранит приведённое слово и находит обе записи', watch.ok && term === 'ipad' && admin(`select bool_and(public.gimmi_match_v149(x, array['ipad'])) from unnest(array['iPad Pro вместе', 'Купим айпады']) x`) === 't', [watch, term]);
check('подбор: «ремонт макбуков» и «Нужен ремонт MacBook» — общие основы', admin(`select cardinality(array(select unnest(gimmi_match.stems('ремонт макбуков')) intersect select unnest(gimmi_match.stems('Нужен ремонт MacBook'))))`) === '2');
check('приведённый текст желания гостю по-прежнему доступен для поиска', run(null, `select count(*) from public.requests where search_words like '%ipad%'`).ok !== false && admin(`select has_column_privilege('anon', 'public.requests', 'search_words', 'select')`) === 't');

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
process.exit(failed ? 1 : 0);
