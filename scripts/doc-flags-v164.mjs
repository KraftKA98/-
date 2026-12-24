#!/usr/bin/env node
/* ГИММИ 164.3.85 (аудит, п. 175, 191). Два реестра и их сверка с кодом и документами.
   1) docs-src/feature-flags.json — переключатель функции → пункты документов. Функция выключена — в документе есть фраза
      «не подключено»; включена — этой фразы нет. Каждая такая фраза и каждый ключ внешнего сервиса есть в реестре.
   2) docs/data-registry.md — кому и куда уходят данные. Каждый внешний адрес из политики содержимого и серверных функций — в таблице.
   node scripts/doc-flags-v164.mjs   — напечатать расхождения (код 1, если они есть). Запускают build-docs.mjs и registry_v164_test.mjs. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFileSync(join(ROOT, file), 'utf8');
const plain = html => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
const flat = text => text.replace(/\s+/g, ' ').toLowerCase();

/* Ключи самой платформы: внешнего сервиса за ними нет. */
const OWN_ENV = /^(SUPABASE_|HOCHU_SITE_URL$)/;
/* Фразы документов, которые зависят от переключателя. */
const HANGING = /[^.>]*(?:не подключ[её]н[аоы]?|не продаются|не направляет|не подтверждает приём оплаты)[^.<]*/gi;

function functionSources() {
  const dir = join(ROOT, 'supabase/functions'), out = [];
  for (const name of readdirSync(dir)) {
    const at = join(dir, name);
    if (!existsSync(join(at, 'index.ts'))) continue;
    for (const file of readdirSync(at)) if (/\.(ts|js|mjs)$/.test(file)) out.push([name, readFileSync(join(at, file), 'utf8')]);
  }
  return out;
}

export function flagProblems(flags = JSON.parse(read('docs-src/feature-flags.json')).flags, doc = slug => read(`docs-src/${slug}.html`)) {
  const bad = [], keys = new Set(), meta = JSON.parse(read('docs-src/docs.json')).docs;
  const text = Object.fromEntries(meta.filter(d => existsSync(join(ROOT, 'docs-src', d.slug + '.html'))).map(d => [d.slug, flat(plain(doc(d.slug)))]));
  const offs = [];
  for (const f of flags) {
    if (keys.has(f.key)) bad.push(`${f.key}: повтор в реестре`);
    keys.add(f.key);
    if (!f.title || !f.where || !/^(on|off)$/.test(f.state) || !Array.isArray(f.docs)) { bad.push(`${f.key}: нужны title, where, state (on или off), docs`); continue; }
    if (f.file && (new RegExp(f.off_pattern).test(read(f.file)) ? 'off' : 'on') !== f.state) bad.push(`${f.key}: в ${f.file} состояние другое, чем в реестре (${f.state})`);
    if (f.state === 'on' && f.missing) bad.push(`${f.key}: функция включена, а в документах нет нужного текста: ${f.missing}`);
    for (const d of f.docs) {
      const source = d.field ? flat(meta.find(m => m.slug === d.doc)?.[d.field] || '') : text[d.doc];
      if (source == null) { bad.push(`${f.key}: нет документа ${d.doc}`); continue; }
      if (d.always && !source.includes(flat(d.always))) bad.push(`${f.key}: в ${d.doc} (${d.item}) нет фразы «${d.always}»`);
      if (!d.off) continue;
      offs.push([d.doc, flat(d.off)]);
      const there = source.includes(flat(d.off));
      if (f.state === 'off' && !there) bad.push(`${f.key}: выключено, а в ${d.doc} (${d.item}) нет фразы «${d.off}»`);
      if (f.state === 'on' && there) bad.push(`${f.key}: включено, а в ${d.doc} (${d.item}) всё ещё «${d.off}»`);
    }
  }
  // Каждая фраза «не подключено» в действующих документах — за каким-то переключателем.
  for (const [slug, body] of Object.entries(text)) {
    if (/^Проект/.test(meta.find(d => d.slug === slug).revisionText || '')) continue;
    for (const [phrase] of body.matchAll(HANGING)) {
      const p = phrase.trim();
      if (!offs.some(([d, off]) => d === slug && (p.includes(off) || off.includes(p)))) bad.push(`${slug}: фраза без переключателя в реестре — «${p.slice(0, 140)}»`);
    }
  }
  // Каждый переключатель кода — в реестре.
  const env = new Set(flags.flatMap(f => f.env || [])), db = new Set(flags.map(f => f.db_flag).filter(Boolean));
  for (const [name, code] of functionSources()) for (const [, key] of code.matchAll(/Deno\.env\.get\(\s*['"]([A-Z0-9_]+)['"]/g))
    if (!OWN_ENV.test(key) && !env.has(key)) bad.push(`${name}: ключ ${key} не описан в реестре переключателей`);
  for (const file of readdirSync(join(ROOT, 'supabase/migrations'))) {
    for (const [, list] of read('supabase/migrations/' + file).matchAll(/insert into gimmi_v156_private\.flags \(key,[^)]*\) values([\s\S]*?);/g))
      for (const [, key] of list.matchAll(/\(\s*'([a-z0-9_]+)'\s*,\s*(?:true|false)/g)) if (!db.has(key)) bad.push(`${file}: переключатель ${key} не описан в реестре`);
  }
  for (const [, key] of read('config.js').matchAll(/^\s*([a-zA-Z]+):\s*(?:true|false|''|"")/gm)) if (!flags.some(f => f.off_pattern?.startsWith(key + ':'))) bad.push(`config.js: ${key} не описан в реестре`);
  return [...new Set(bad)];
}

/* Адреса, на которые уходят запросы: политика содержимого (браузер) и код серверных функций. Комментарии не считаются. */
export function outsideHosts() {
  const hosts = new Map(), add = (host, from) => { if (host && !hosts.has(host)) hosts.set(host, from); };
  for (const line of read('deploy/regru/csp.txt').split('\n')) if (/^(script|connect|media|frame|worker|form|font|style)-/.test(line.trim()))
    for (const [, host] of line.matchAll(/(?:https|wss):\/\/([*a-z0-9.-]+)/g)) add(host, 'политика содержимого');
  for (const [name, code] of functionSources()) {
    const clean = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    for (const [, host] of clean.matchAll(/(?:https?:\/\/|stuns?:|turns?:)([a-z0-9-]+(?:\.[a-z0-9-]+)+)/g)) add(host, name);
  }
  return hosts;
}
export function registryProblems(table = read('docs/data-registry.md')) {
  const listed = new Set([...table.matchAll(/`([*a-z0-9.-]+\.[a-z0-9-]+)`/g)].map(m => m[1])), bad = [];
  for (const [host, from] of outsideHosts()) if (!listed.has(host)) bad.push(`${from}: адрес ${host} не описан в docs/data-registry.md`);
  return bad;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const bad = [...flagProblems(), ...registryProblems()];
  for (const line of bad) console.error(line);
  if (bad.length) process.exit(1);
  console.log('Реестр переключателей и реестр обработок совпадают с кодом и документами.');
}
