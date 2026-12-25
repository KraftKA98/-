// Новый аудит, п. 565: название и город желания чистятся при сохранении (миграция gimmi_wish_text_clean).
// Проверяется: 1) правило чистки в базе (gimmi_pure.clean_line) и в сборке сайта (scripts/wish-pages-v164.mjs, cleanLine)
// одно и то же — по всем знакам основной плоскости Юникода; 2) ни одно название из справочника городов чистка не меняет;
// 3) желание сохраняется уже чистым, слишком длинный город не принимается, старые строки при других правках не трогаются.
//   STAND_DB=<стенд> node supabase/tests/wish_text_v164_test.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
import { cleanLine, cityKey, CITY_MAX } from '../../scripts/wish-pages-v164.mjs';

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
// Длинный запрос (весь справочник городов) — через стандартный ввод: в аргумент командной строки он не помещается.
const big = sql => execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-f', '-'], { input: sql, encoding: 'utf8', env: { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_full' } }).trim();

console.log('1. Одно правило чистки в базе и в сборке сайта');
{
  // Знак между «а» и «б»: d — убран, s — стал пробелом, остальные остаются (в том числе склеиваются с «а» при нормализации).
  const kind = out => (out === 'аб' ? 'd' : out === 'а б' ? 's' : 'k');
  const extra = Array.from({ length: 16 }, (_, p) => [(p + 1) * 0x10000 + 0xFFFE, (p + 1) * 0x10000 + 0xFFFF]).flat().filter(cp => cp <= 0x10FFFF).concat([0x1F600, 0x10000, 0x2FFFD]);
  const points = [...Array.from({ length: 0xFFFF }, (_, i) => i + 1).filter(cp => cp < 0xD800 || cp > 0xDFFF), ...extra];
  const inJs = points.map(cp => [cp, kind(cleanLine('а' + String.fromCodePoint(cp) + 'б'))]).filter(([, k]) => k !== 'k').map(([cp, k]) => cp + k).join(',');
  const inDb = big(`select coalesce(string_agg(cp || k, ',' order by n), '') from (select cp, n, case gimmi_pure.clean_line('а' || chr(cp) || 'б') when 'аб' then 'd' when 'а б' then 's' else 'k' end k from unnest(array[${points.join(',')}]) with ordinality t(cp, n)) x where k <> 'k'`);
  const changed = inJs.split(',').length;
  check(`все ${points.length} проверенных знаков база и сборка чистят одинаково (меняется ${changed})`, inJs === inDb && changed > 100, { js: inJs.slice(0, 200), db: inDb.slice(0, 200) });
  check('редкий знак U+FFFE, звонок и разворот письма убираются, эмодзи и буквы остаются', admin(`select gimmi_pure.clean_line(${q('Чайник \uFFFE с\u0007 редким \u202Eзнаком 😀 ёЁ')})`) === 'Чайник с редким знаком 😀 ёЁ' && cleanLine('Чайник \uFFFE с\u0007 редким \u202Eзнаком 😀 ёЁ') === 'Чайник с редким знаком 😀 ёЁ');
  check('пробелы по краям и подряд, неразрывный пробел, табуляция и перевод строки — один пробел', admin(`select '[' || gimmi_pure.clean_line(${q('  Москва \u00A0\t\n на  Дону  ')}) || ']'`) === '[Москва на Дону]');
  check('пустое значение — пустая строка, без ошибки', admin(`select '[' || gimmi_pure.clean_line(null) || gimmi_pure.clean_line('') || ']'`) === '[]');
  const box = {}; vm.runInNewContext(readFileSync(new URL('../../cities-data.js', import.meta.url), 'utf8') + '\n;globalThis.__c = russianCities;', box);
  const names = [...new Set(box.__c.flatMap(([name, region]) => [name, region, `${name}, ${region}`]))];
  const spoiled = big(`select count(*) from jsonb_array_elements_text(${q(JSON.stringify(names))}::jsonb) n where gimmi_pure.clean_line(n) <> n or char_length(n) > ${CITY_MAX}`);
  check(`справочник городов (${names.length} названий, областей и пар «город, область») чистка не меняет, и все они короче предела`, spoiled === '0' && names.every(n => cleanLine(n) === n) && names.length > 2000, spoiled);
  check('служебные функции закрыты от посетителей', refused(run(null, `select gimmi_pure.clean_line('x')`), /^permission denied for (schema gimmi_pure|function clean_line)$/) && refused(run(mkUser('reader'), `select gimmi_pure.clean_line('x')`), /^permission denied for function clean_line$/));
}

console.log('2. Желание сохраняется чистым');
const A = mkUser('buyer');
const wish = (title, city) => { calm(); return run(A, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(A)},${q(title)},'Доставка до двери','Диваны и кресла',${q(city)},60000) returning id || '|' || title || '|' || city || '|'`); };
const row = r => (r.out || '').split('\n')[0].split('|');
const count = () => admin(`select count(*) from public.requests where buyer_id = ${q(A)}`);
{
  const r = wish('  Диван \uFFFE угловой\u200B  серый ', 'Москва ');
  check('название без редкого знака и лишних пробелов, город без пробела на конце', r.ok && row(r)[1] === 'Диван угловой серый' && row(r)[2] === 'Москва', r);
  const same = ['москва', 'МОСКВА.', 'г. Москва', ' Москва\u00A0'].map(c => wish('Кресло для чтения ' + c.length, c)).map(x => cityKey(row(x)[2]));
  check('«москва», «МОСКВА.», «г. Москва» сохраняются как написаны, а для страниц это один город', same.every(k => k === 'москва'), same);
  const before = count(), long = wish('Шкаф в прихожую', 'щ'.repeat(100));
  check('город из ста букв не принимается — понятный отказ, желание не создано', refused(long, /^Название города слишком длинное — напиши только город, до 60 знаков$/) && count() === before, long);
  const edge = wish('Шкаф в прихожую', 'щ'.repeat(60));
  check('город ровно в 60 знаков принимается', edge.ok && row(edge)[2].length === 60, edge);
  const padded = wish('Тумба под телевизор', '  ' + 'Александровск-Сахалинский, Сахалинская область' + ' '.repeat(40));
  check('длина считается после чистки: длинный хвост пробелов не мешает', padded.ok && row(padded)[2] === 'Александровск-Сахалинский, Сахалинская область', padded);
  const empty = wish('\uFFFE\uFFFE\uFFFE\uFFFE\uFFFE', 'Казань');
  check('название из одних недопустимых знаков не принимается', refused(empty, /requests_title_check/) && count() === String(Number(before) + 2), empty);
}

console.log('3. Правка: чистится только то, что меняется');
{
  const W = row(wish('Стол письменный', 'Казань'))[0];
  const edited = run(A, `update public.requests set title = ${q('Стол\u0007  письменный белый ')}, city = ${q(' казань\uFEFF ')} where id = ${q(W)} returning title || '|' || city || '|'`);
  check('новое название и новый город чистятся', edited.ok && edited.out.split('\n')[0] === 'Стол письменный белый|казань|', edited);
  const tooLong = run(A, `update public.requests set city = ${q('я'.repeat(61))} where id = ${q(W)}`);
  check('слишком длинный город при правке — тот же отказ, город прежний', refused(tooLong, /^Название города слишком длинное/) && admin(`select city from public.requests where id = ${q(W)}`) === 'казань', tooLong);
  // Старая строка (сохранена до этой миграции): редкий знак в названии и город из ста букв.
  const old = row(wish('Комод старый', 'Тверь'))[0];
  force(`update public.requests set title = ${q('Комод \uFFFE старый')}, city = ${q('щ'.repeat(100))} where id = ${q(old)}`);
  const closed = run(A, `select public.hochu_request_set_status_v220(${q(old)}, 'closed')`);
  check('старое желание с необычным текстом закрывается как обычно, текст не трогается', closed.ok && admin(`select status || '|' || (title = ${q('Комод \uFFFE старый')})::text || '|' || char_length(city) from public.requests where id = ${q(old)}`) === 'closed|true|100', closed);
}

console.log(`\nwish_text_v164: пройдено ${passed}, не пройдено ${failed}`);
if (failed) process.exit(1);
