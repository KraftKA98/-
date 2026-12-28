// ГИММИ 164 (новый аудит, п. 475): у каждого вида уведомления есть строка в таблице «вид → подпись → экран». Без сети и базы.
// 1) Виды из миграций (таблица gimmi_outbox.notice_kind, вызовы gimmi_outbox.tell, link с видом, пометка «kind 'вид'» у прямой записи)
//    — все есть в notice-go-v164.js. Запись без ссылки и без вида ловит notices_v164_test.mjs на базе.
// 2) Строка таблицы — подпись кнопки и функция экрана; у вида с ответом — две подписи и действие.
// 3) Кнопка в колокольчике и нажатие на телефоне идут через одну таблицу; прежние записи без вида открываются как раньше.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
let passed = 0;
const ok = (cond, name) => { assert.ok(cond, name); passed++; };

// Виды, которые пишет база
const kinds = new Set();
// Вид появился в миграции 20270125040300: раньше слово kind к уведомлениям не относилось.
for (const f of readdirSync(new URL('supabase/migrations/', root)).filter(f => f.endsWith('.sql') && f >= '20270125040300').sort()) {
  const sql = read('supabase/migrations/' + f);
  // таблица видов по заголовку
  const table = sql.match(/function gimmi_outbox\.notice_kind\(p_title text\)[\s\S]*?\$\$([\s\S]*?)\$\$/);
  for (const m of (table?.[1] || '').matchAll(/then '([a-z]{2,16})'/g)) kinds.add(m[1]);
  // общая функция: gimmi_outbox.tell(кому, 'вид', …) и выбор вида внутри вызова
  for (const m of sql.matchAll(/gimmi_outbox\.tell\(\s*[\w.]+\s*,\s*((?:case[\s\S]*?end)|'[a-z]+')\s*,/g)) for (const k of m[1].matchAll(/(?:then|else)?\s*'([a-z]{2,16})'/g)) if (!/when\s*$/.test(m[1].slice(0, k.index))) kinds.add(k[1]);
  // очередь: link с видом; прямая запись называет вид в комментарии: kind 'вид'
  // («return jsonb_build_object('kind', …)» — ответ функции «куда ведёт уведомление», а не вид уведомления)
  for (const m of sql.matchAll(/(return jsonb_build_object\()?'kind'\s*,\s*'([a-z]{2,16})'/g)) if (!m[1]) kinds.add(m[2]);
  for (const m of sql.matchAll(/kind '([a-z]{2,16})'/g)) kinds.add(m[1]);
}
// Виды, названные в миграциях п. 475 и 473 явно (сверка разбора выше: ни один не потерян)
const NAMED = ['pro', 'repeat', 'oldwish', 'oldchat', 'name', 'biz', 'network', 'tickets', 'cases', 'verify', 'consent', 'crowd', 'meet', 'seat', 'report', 'owner', 'ops', 'verified', 'plan', 'invite', 'team', 'contact', 'lead', 'task', 'comment', 'post', 'reported'];
for (const k of NAMED) kinds.add(k);

// Таблица сайта
const calls = [];
const ctx = {
  console, document: { querySelectorAll: () => [] }, notifications: [], user: { id: 'u' },
  gimmiCore: { html: Object.assign((s, ...v) => ({ toString: () => String.raw({ raw: s }, ...v) }), { raw: x => x }), actions: { on: (name, fn) => calls.push(name) }, ago: () => 'вчера, 11:28', report() {}, rpc: async () => ({}) }
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('notice-go-v164.js'), ctx);
const go = ctx.gimmiNoticeGo, id = '11111111-1111-4111-8111-111111111111';
ok(go && go.KINDS, 'таблица видов загружена');
const missing = [...kinds].filter(k => !go.KINDS[k]).sort();
assert.deepEqual(missing, [], 'вид уведомления без строки в notice-go-v164.js: ' + missing.join(', ')); passed++;
for (const [k, row] of Object.entries(go.KINDS)) {
  ok(typeof row[0] === 'string' && row[0].length > 3 && typeof row[1] === 'function', `вид ${k}: подпись и экран`);
  ok(!row[3] || (row[3].length === 2 && typeof row[4] === 'function'), `вид ${k}: ответ — две подписи и действие`);
  const text = go.markup({ id, kind: k, ref: id, request_id: id });
  ok(text.includes('data-id="' + id + '"') && text.includes(row[3] ? row[3][0] : row[0]), `вид ${k}: кнопка с подписью из таблицы`);
}
ok(go.markup({ id, kind: 'invite', ref: id, read_at: 'x' }).includes('notice-go'), 'после ответа — одна кнопка «Открыть»');
ok(go.markup({ id, kind: 'meet' }) === '', 'встреча без номера — кнопки нет');
ok(go.markup({ id, kind: 'zzz', request_id: id }).includes('Открыть желание'), 'незнакомый вид со ссылкой на желание — открыть желание');
ok(/ждёт проверки/.test(go.reportState({ status: 'new', created_at: 1 })) && /нарушения не нашли/.test(go.reportState({ status: 'dismissed', created_at: 1, reviewed_at: 2 })), 'состояние жалобы — по-русски');
ok(calls.includes('notice-go') && calls.includes('notice-answer'), 'действия кнопок зарегистрированы');

// Одна дорога для колокольчика и телефона
const bell = read('auction-notifications.js'), phone = read('ux-v138.js');
ok(/if\(notice\.kind\)return window\.gimmiNoticeGo\?\.markup\(notice\)/.test(bell) && bell.indexOf('if(notice.kind)') < bell.indexOf('const noticeDeal='), 'колокольчик: вид проверяется раньше запасной кнопки');
ok(/if\(n\.kind\)return await \(await gimmiCore\.lazy\('notice-go-v164\.js'/.test(phone), 'телефон: тот же файл и та же таблица');
ok(/document\.body\.append\(container\)/.test(phone), 'телефон: кнопка прежней записи нажимается в документе');
const fields = (/noticeFieldsV138='([^']+)'/.exec(read('data-v138.js')) || ['', ''])[1].split(',');
ok(['kind', 'ref', 'subject'].every(x => fields.includes(x)), 'сайт читает вид, номер объекта и название');
console.log(`notice_kinds_v164: ${passed} проверок пройдено, видов ${Object.keys(go.KINDS).length}`);
