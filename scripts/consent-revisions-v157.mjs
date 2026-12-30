#!/usr/bin/env node
/* ГИММИ 157.3.0 · CL2-LAW-02. Действующие редакции документов для журнала согласий.
   node scripts/consent-revisions-v157.mjs          — напечатать SQL для таблицы gimmi_v157_private.doc_revisions
   node scripts/consent-revisions-v157.mjs --check  — проверить, что последняя миграция с редакциями совпадает с docs-src
   Хеш — SHA-256 исходного текста документа (docs-src/<slug>.html). Новая редакция = новая миграция с этим SQL.
   164.3.85 (аудит, п. 205): нужна ли отметка, решает владелец в docs-src/docs.json:
     acceptFrom — просить принять, если не принята редакция с этой даты и новее. Мелкая правка — дату не меняем,
       пользователь увидит только сообщение; существенное изменение — ставим дату новой редакции.
     У Согласия отметка нужна при каждой новой редакции (текст согласия изменился), у Политики — никогда: о ней уведомляют.
     effective — с какого дня редакция действует (показываем в сообщении). */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = { terms: true, rules: true, consent: true, privacy: true, publicity: false, "posting-rules": true, prohibited: true, recommendations: true, paid: true }; // показывать ли новую редакцию
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const meta = JSON.parse(readFileSync(join(ROOT, 'docs-src/docs.json'), 'utf8')).docs;

export function noticeChanges(docs = meta) {
  return Object.fromEntries(Object.keys(DOCS).map(slug => {
    const doc = docs.find(d => d.slug === slug), summary = doc?.noticeChanges;
    if (!doc || !summary || summary.revision !== doc.revision || typeof summary.text !== 'string' || !summary.text.trim())
      throw Error('Нет описания изменений для действующей редакции ' + slug);
    return [slug, summary];
  }));
}
export function revisions() {
  noticeChanges();
  const rows = [];
  for (const slug of Object.keys(DOCS)) {
    const doc = meta.find(d => d.slug === slug);
    if (!doc) throw Error('Нет документа ' + slug + ' в docs-src/docs.json');
    if (!DATE.test(doc.revision)) throw Error('Неверная редакция у ' + slug);
    if (slug === 'privacy' && doc.acceptFrom) throw Error('Политику не принимают: acceptFrom у privacy не нужен');
    if (slug === 'consent' && doc.acceptFrom) throw Error('У Согласия отметка нужна при каждой редакции: acceptFrom не указывают');
    const accept = slug === 'consent' ? doc.revision : slug === 'terms' || slug === 'rules' ? doc.acceptFrom : null;
    if ((slug === 'terms' || slug === 'rules') && !DATE.test(accept || '')) throw Error('Нужна дата acceptFrom у ' + slug);
    if (accept && accept > doc.revision) throw Error('acceptFrom позже самой редакции у ' + slug);
    if (doc.effective && !DATE.test(doc.effective)) throw Error('Неверная дата effective у ' + slug);
    const sha256 = createHash('sha256').update(readFileSync(join(ROOT, 'docs-src', slug + '.html'))).digest('hex');
    rows.push({ doc: slug, title: doc.title, revision: doc.revision, sha256, required: DOCS[slug] && (slug !== 'paid' || !!doc.effective), accept: accept || null, effective: doc.effective || null });
  }
  return rows;
}

const q = s => "'" + String(s).replace(/'/g, "''") + "'";
const day = s => s ? q(s) : 'null';
const row = r => `(${q(r.doc)}, ${q(r.title)}, ${q(r.revision)}, ${q(r.sha256)}, ${r.required}, ${day(r.accept)}, ${day(r.effective)})`;
export const sql = rows => 'insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required, accept_from, effective) values\n' +
  rows.map(r => '  ' + row(r)).join(',\n') +
  '\non conflict (doc) do update set title = excluded.title, revision = excluded.revision, sha256 = excluded.sha256,\n  required = excluded.required, accept_from = excluded.accept_from, effective = excluded.effective, updated_at = now();\n';

if (process.argv.includes('--check')) {
  const dir = join(ROOT, 'supabase/migrations');
  const last = readdirSync(dir).filter(f => f.endsWith('.sql')).sort().reverse()
    .map(f => [f, readFileSync(join(dir, f), 'utf8')]).find(([, t]) => t.includes('insert into gimmi_v157_private.doc_revisions'));
  if (!last) { console.error('Нет миграции с редакциями документов'); process.exit(1); }
  const bad = revisions().filter(r => !last[1].includes(row(r)));
  if (bad.length) {
    console.error('Редакции документов в базе устарели (' + last[0] + '): ' + bad.map(r => r.doc).join(', ') +
      '.\nНовая редакция требует новой миграции: node scripts/consent-revisions-v157.mjs');
    process.exit(1);
  }
  console.log('Редакции документов в журнале согласий совпадают с docs-src (' + last[0] + ').');
} else if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.stdout.write(sql(revisions()));
}
