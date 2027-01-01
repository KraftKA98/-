// LAW-005, DES-008, LAW-004: страница документа сама называет редакцию, которая действует сегодня; прежние редакции свёрнуты;
// новая обработка данных не начинается раньше текста о ней.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { onDay, processingProblems } from '../../scripts/doc-flags-v164.mjs';

const ROOT = new URL('../../', import.meta.url), read = f => readFileSync(new URL(f, ROOT), 'utf8');
const js = read('docs.js');
/* Страница с часами, переведёнными на нужный момент. */
function open(slug, moment) {
  const dom = new JSDOM(read(slug + '.html'), { runScripts: 'outside-only', url: 'https://s.test/-/' + slug + '.html' }), w = dom.window;
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.eval(`{ const Real = Date; Date = class extends Real { constructor(...a) { super(...(a.length ? a : ['${moment}'])); } static now() { return new Real('${moment}').getTime(); } }; }`);
  w.eval(js); w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  const line = w.document.querySelector('.doc-today');
  return { d: w.document, text: line && !line.hidden ? line.textContent.replace(/\s+/g, ' ') : '', href: line?.querySelector('a')?.getAttribute('href') || '' };
}
const noon = d => d + 'T09:00:00Z';
let x = open('terms', noon('2027-01-01'));
assert.equal(x.text, 'Сегодня действует редакция от 20 декабря 2026 г. Ниже — новая, она начнёт действовать 8 января 2027 г.');
assert.equal(x.href, './pdf/gimi-polzovatelskoe-soglashenie-2026-12-20.pdf');
assert.match(open('terms', noon('2027-01-07')).text, /редакция от 29 декабря 2026 г\./);
assert.match(open('terms', '2027-01-07T20:59:00Z').text, /^Сегодня действует редакция от 29/, '23:59 по Москве — ещё прежняя');
assert.equal(open('terms', '2027-01-07T21:00:00Z').text, 'Сегодня действует эта редакция — с 8 января 2027 г.');
assert.match(open('privacy', noon('2027-01-01')).text, /редакция от 27 декабря 2026 г\./);
assert.match(open('consent', noon('2027-01-01')).text, /^Для новых согласий сегодня действует этот текст\. .*редакция от 20 декабря/);
assert.equal(open('rules', noon('2027-01-01')).text, '', 'у документа без даты вступления строки нет');
console.log('ok: шапка документа называет действующую редакцию на любую дату, сутки — московские');

const older = x.d.querySelector('details.older');
assert(!older.open && older.querySelector('summary').textContent === 'Прежние редакции · 5' && older.querySelectorAll('a[href$=".pdf"]').length === 5);
assert(!open('consent', noon('2027-01-01')).d.querySelector('details.older'), 'одна прежняя редакция не прячется');
console.log('ok: прежние редакции свёрнуты в одну строку, все файлы на месте');

const reg = () => JSON.parse(read('docs-src/feature-flags.json')), has = (bad, re) => assert(bad.some(b => re.test(b)), bad.join('\n') || 'отказа нет');
assert.deepEqual(processingProblems(), []);
let r = reg(); const row = { key: 'new_one', title: 'Новое', doc: 'privacy', phrase: 'Социальный профиль.', textFrom: '2027-02-10', since: '2027-02-09' };
r.processing.push(row); has(processingProblems(r), /new_one: функция работает с 2027-02-09, а текст/);
row.since = '2027-02-10'; assert.deepEqual(processingProblems(r), []);
delete row.since; row.early = true; has(processingProblems(r), /new_one: early/);
r = reg(); r.processing[0].phrase = 'Такого в Политике нет'; has(processingProblems(r), /presence: в privacy нет фразы/);
r = reg(); r.flags.find(f => f.key === 'inn_lookup').state = 'on'; has(processingProblems(r), /inn_lookup: включён, но в processing нет строки/);
assert.equal(onDay('2027-01-07').missing.length, 4); assert.deepEqual(onDay('2027-01-08').missing, []);
assert(onDay('2027-01-01').editions.every(e => e.of !== '?'));
const cli = spawnSync(process.execPath, ['scripts/doc-flags-v164.mjs', '--on', '2027-01-08'], { cwd: fileURLToPath(ROOT), encoding: 'utf8' });
assert.equal(cli.status, 0, cli.stderr); assert.match(cli.stdout, /Политика обработки персональных данных: действует редакция от 2026-12-30/);
console.log('ok: обработка не раньше текста; 8 января все четыре блока Политики действуют');
