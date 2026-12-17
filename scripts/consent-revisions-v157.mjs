#!/usr/bin/env node
/* ГИММИ 157.3.0 · CL2-LAW-02. Действующие редакции документов для журнала согласий.
   node scripts/consent-revisions-v157.mjs          — напечатать SQL для таблицы gimmi_v157_private.doc_revisions
   node scripts/consent-revisions-v157.mjs --check  — проверить, что последняя миграция с редакциями совпадает с docs-src
   Хеш — SHA-256 исходного текста документа (docs-src/<slug>.html). Новая редакция = новая миграция с этим SQL. */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = { terms: true, rules: true, consent: true, privacy: true };
const meta = JSON.parse(readFileSync(join(ROOT, 'docs-src/docs.json'), 'utf8')).docs;

export function revisions() {
  const rows = [];
  for (const slug of Object.keys(DOCS)) {
    const doc = meta.find(d => d.slug === slug);
    if (!doc) throw Error('Нет документа ' + slug + ' в docs-src/docs.json');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(doc.revision)) throw Error('Неверная редакция у ' + slug);
    const sha256 = createHash('sha256').update(readFileSync(join(ROOT, 'docs-src', slug + '.html'))).digest('hex');
    rows.push({ doc: slug, title: doc.title, revision: doc.revision, sha256, required: true });
  }
  /* Согласие на распространение — раздел документа «Согласие»: та же редакция и хеш, не обязательно для входа. */
  const consent = rows.find(r => r.doc === 'consent');
  rows.push({ ...consent, doc: 'publicity', title: 'Согласие на распространение персональных данных', required: false });
  return rows;
}

const q = s => "'" + String(s).replace(/'/g, "''") + "'";
export const sql = rows => 'insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required) values\n' +
  rows.map(r => `  (${q(r.doc)}, ${q(r.title)}, ${q(r.revision)}, ${q(r.sha256)}, ${r.required})`).join(',\n') +
  '\non conflict (doc) do update set title = excluded.title, revision = excluded.revision, sha256 = excluded.sha256,\n  required = excluded.required, updated_at = now();\n';

if (process.argv.includes('--check')) {
  const dir = join(ROOT, 'supabase/migrations');
  const last = readdirSync(dir).filter(f => f.endsWith('.sql')).sort().reverse()
    .map(f => [f, readFileSync(join(dir, f), 'utf8')]).find(([, t]) => t.includes('insert into gimmi_v157_private.doc_revisions'));
  if (!last) { console.error('Нет миграции с редакциями документов'); process.exit(1); }
  const bad = revisions().filter(r => !last[1].includes(`(${q(r.doc)}, ${q(r.title)}, ${q(r.revision)}, ${q(r.sha256)}, ${r.required})`));
  if (bad.length) {
    console.error('Редакции документов в базе устарели (' + last[0] + '): ' + bad.map(r => r.doc).join(', ') +
      '.\nНовая редакция требует новой миграции: node scripts/consent-revisions-v157.mjs');
    process.exit(1);
  }
  console.log('Редакции документов в журнале согласий совпадают с docs-src (' + last[0] + ').');
} else if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.stdout.write(sql(revisions()));
}
