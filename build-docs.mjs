// Раздел «Документы и правила»: страницы документов, оглавление раздела и PDF собираются из одного текста.
//   Текст документов — docs-src/<имя>.html (только содержимое: абзацы и разделы), сведения о редакциях — docs-src/docs.json.
//   node build-docs.mjs          — пересобрать страницы (terms.html, rules.html, privacy.html, consent.html, docs.html)
//   node build-docs.mjs --pdf    — пересобрать страницы и PDF (нужен Playwright с Chromium, как для проверок в supabase/tests)
//   node build-docs.mjs --pdf --only rules,recommendations — PDF только этих документов
//   node build-docs.mjs --check  — ничего не писать; ошибка, если страницы или PDF не соответствуют тексту в docs-src
//   --src <папка> --out <папка>   — собрать из другой папки с текстами в другую папку (так готовятся черновики на согласование:
//                                    они лежат вне репозитория, в docs.json у них "draft": true, на страницах и в PDF стоит пометка «Черновик»)
// PDF печатается с той же страницы, что видит посетитель (печатные стили docs.css), поэтому текст в PDF и на сайте один.
// Отпечаток текста, из которого собран PDF, хранится в pdf/manifest.json: если текст изменился, а PDF нет — сборка сообщит об этом.
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, cpSync } from 'node:fs';
const SITE = (process.env.SITE_URL || JSON.parse(readFileSync(new URL('./site.config.json', import.meta.url), 'utf8')).site).replace(/\/?$/, '/'); // 164.3.28 (п. 110): адрес — из site.config.json
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
/* 164.3.56 (аудит, п. 135): строгая политика для статических страниц — только свои скрипты, без 'unsafe-inline' для скриптов
   (данные application/ld+json не исполняются и политикой не блокируются). Встроенные стили разрешены: логотип и подписи PDF. */
const STATIC_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";

const ROOT = dirname(fileURLToPath(import.meta.url));
/* 164.3.85 (аудит, п. 175): текст не должен спорить с переключателями функций (docs-src/feature-flags.json). */
import { flagProblems, processingProblems } from './scripts/doc-flags-v164.mjs';
if (!process.argv.includes('--src')) { const bad = [...flagProblems(), ...processingProblems()]; if (bad.length) { console.error('Документы не совпадают с переключателями функций:\n' + bad.join('\n')); process.exit(1); } }
const argv = process.argv.slice(2), args = new Set(argv), option = name => argv.includes(name) ? resolve(argv[argv.indexOf(name) + 1]) : null;
const SRC = option('--src') || join(ROOT, 'docs-src'), OUT = option('--out') || ROOT;
const cfg = JSON.parse(readFileSync(join(SRC, 'docs.json'), 'utf8'));
if (OUT !== ROOT) { mkdirSync(OUT, { recursive: true }); for (const name of ['docs.css', 'brand-v164.css', 'docs.js', 'fonts', 'icon']) cpSync(join(ROOT, name), join(OUT, name), { recursive: true }); }
const DRAFT = cfg.draft ? '<style>@media print{mark{background:#fff1a8!important}}</style><div class="note draft-note"><b>Черновик на согласование.</b> Документ не опубликован и не действует.</div>' : '';
const esc = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const sha = text => createHash('sha256').update(text).digest('hex').slice(0, 16);
/* Имя файла — латиницей и с датой редакции: так оно одинаково сохраняется на iPhone, Android и компьютере. */
const pdfPath = doc => `pdf/gimi-${doc.pdf}-${doc.revision}.pdf`;
const manifestFile = join(OUT, 'pdf/manifest.json');
const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : {};
const css = readFileSync(join(ROOT, 'docs.css'), 'utf8');

/* Разделы документа: у каждого заголовка есть якорь. Прежние якоря (#rights, #meet, #rec) не меняются. */
function sections(doc) {
  const source = readFileSync(join(SRC, `${doc.slug}.html`), 'utf8').trim().replaceAll(cfg.site, SITE); // MIG-021: адрес, под который написан текст (docs.json), меняется на адрес сборки
  const list = [], used = new Set();
  const body = source.replace(/<h2(\s[^>]*)?>([\s\S]*?)<\/h2>/g, (all, attrs = '', inner) => {
    const text = inner.replace(/<[^>]+>/g, '').trim(), number = (text.match(/^(\d+)\./) || [])[1];
    let id = (attrs.match(/\sid="([^"]+)"/) || [])[1] || (number && doc.anchors?.[number]) || (number ? 's' + number : 's' + (list.length + 1));
    if (used.has(id)) throw Error(`${doc.slug}: якорь «${id}» повторяется`);
    used.add(id); list.push({ id, text, html: inner });
    return `<h2 id="${id}">${inner}</h2>`;
  });
  return { source, body, list };
}
/* Аудит 164.3.117, п. 798: отпечаток текста и отпечаток оформления — порознь. Разный текст в PDF и на странице останавливает выпуск
   (docs_pdf_v164_test.mjs в проверках перед публикацией), разное оформление — только предупреждение. */
const fingerprint = (doc, body) => sha(JSON.stringify([doc.title, doc.revisionText, body]));
const styleprint = () => sha(css);

function pdfInfo(doc) {
  const file = join(OUT, pdfPath(doc));
  if (!existsSync(file)) return null;
  const raw = readFileSync(file), pages = (raw.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length, kb = Math.max(1, Math.round(statSync(file).size / 1024));
  return { pages, kb };
}

const ICON_PDF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>';
/* Повторный аудит, п. 13: проекты документов («Не действует») открываются по ссылке, но в поиск не идут. */
const head = (title, description, file, hidden = false) => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${STATIC_CSP}"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#f4f1e8"><link rel="icon" href="./icon/favicon.svg" type="image/svg+xml"><link rel="icon" href="./icon/icon-192.png" sizes="192x192"><title>${esc(title)}</title><meta name="description" content="${esc(description)}">${hidden ? '<meta name="robots" content="noindex,follow">' : ''}<link rel="canonical" href="${SITE}${file}"><meta property="og:type" content="website"><meta property="og:url" content="${SITE}${file}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${SITE}icon/og-image.png"><script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org','@type':'WebPage',name:title,url:SITE+file}).replaceAll('<','\\u003c')}</script><link rel="stylesheet" href="./docs.css"><link rel="stylesheet" href="./brand-v164.css"><script src="./docs.js"></script></head>`;
// ГИММИ 158 (AUDIT-147): логотип в шапке документов — как на остальных страницах.
const LOGO = readFileSync(join(ROOT, 'icon/logo.svg'), 'utf8').replace(/<svg /, '<svg role="img" aria-label="ГИММИ" height="28" style="width:auto;margin-right:12px;flex:none" ');
// 164.3.58 (п. 005): шапка как у поисковых страниц — знак, «Открыть ГИММИ →», кнопка тёмного экрана.
const top = `<div class="doc-top" role="banner"><a class="back" href="./" aria-label="ГИММИ — на главную">${LOGO}</a><a class="open" href="./">Открыть ГИММИ →</a><button type="button" class="theme-btn" id="docTheme" aria-label="Тёмный экран" hidden></button></div>`;
/* Прежние редакции остаются доступны. Больше одной — свёрнуты в строку «Прежние редакции · 4» (DES-008), чтобы начало текста было видно
   без прокрутки; в печати и PDF список раскрыт. */
const edition = a => `<p class="meta previous">${esc(a.text)} · <a href="./${a.pdf}" type="application/pdf">PDF</a></p>`;
const previous = doc => { const list = (doc.archive || [doc.previous].filter(Boolean)).map(edition); return list.length > 1 ? `<details class="older"><summary>Прежние редакции · ${list.length}</summary>${list.join('')}</details>` : list.join(''); };
/* LAW-005: какая редакция действует сегодня. Страница собрана заранее и дня не знает, поэтому строку по датам пишет docs.js;
   без скриптов остаётся revisionText. inForce в docs.json — редакции до новой: с какого дня, от какого числа, файл. */
const today = doc => doc.effective && doc.inForce ? `<p class="meta doc-today" data-from="${doc.effective}" data-before="${esc(JSON.stringify(doc.inForce))}"${doc.newAtOnce ? ' data-new-at-once' : ''} hidden></p>` : '';
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
function dateProblems(doc) {
  const bad = [], chain = doc.inForce || [];
  if (doc.effective && !chain.length) bad.push(`${doc.slug}: нет inForce — страница не сможет сказать, какая редакция действует до ${doc.effective}`);
  chain.forEach((e, i) => {
    const next = chain[i + 1]?.from || doc.effective;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.from) || !(e.from < next)) bad.push(`${doc.slug}: даты inForce идут не по порядку`);
    if (!existsSync(join(OUT, e.pdf))) bad.push(`${doc.slug}: нет файла ${e.pdf}`);
    if (doc.revision > '2026-12-30' && days(e.from, next) < 7) bad.push(`${doc.slug}: редакция от ${e.of} действовала бы меньше 7 дней — назови её заменённой до вступления`);
  });
  if (doc.revision > '2026-12-30' && doc.effective && days(doc.revision, doc.effective) < 7) bad.push(`${doc.slug}: от публикации до вступления меньше 7 дней`);
  return bad;
}
/* Новый аудит, п. 615: на телефоне кнопки документов свёрнуты в одну строку «Соглашение · Другие документы». Кнопку показывает
   docs.css только на узком экране и только когда работает docs.js; без скриптов, на компьютере и в печати её нет. */
const MORE = '<button type="button" class="doc-more" id="docMore" aria-expanded="false">Другие документы</button>';
const tabs = current => `<nav class="docs" aria-label="Документы"><a href="./${cfg.hub.file}"${current === 'hub' ? ' aria-current="page"' : ''}>Все документы</a>${cfg.docs.map(d => `<a href="./${d.slug}.html"${current === d.slug ? ' aria-current="page"' : ''}>${esc(d.nav)}</a>`).join('')}${MORE}</nav>`;
const pdfButton = doc => { const info = pdfInfo(doc); return info ? `<a class="pdf" href="./${pdfPath(doc)}" download type="application/pdf">${ICON_PDF}Скачать PDF</a><span class="pdf-note">PDF · ${info.pages} стр. · ${info.kb} КБ</span>` : ''; };

function docPage(doc) {
  const { body, list } = sections(doc);
  const toc = `<details class="toc" aria-label="Оглавление"><summary>Оглавление <span>· ${list.length} ${list.length % 10 === 1 && list.length !== 11 ? 'раздел' : [2, 3, 4].includes(list.length % 10) && ![12, 13, 14].includes(list.length) ? 'раздела' : 'разделов'}</span></summary><ol>${list.map(s => `<li><a href="#${s.id}">${s.html}</a></li>`).join('')}</ol></details>`;
  const button = pdfButton(doc);
  return `${head(`${doc.title} — ГИММИ`, doc.description,doc.slug+".html", /^Проект/.test(doc.revisionText || ''))}<body><div class="wrap with-toc">${top}
${tabs(doc.slug)}
<main>
<header><h1>${esc(doc.title)}</h1>${today(doc)}<p class="meta">${esc(doc.revisionText)}</p>${previous(doc)}${DRAFT}${cfg.draft ? '' : `<p class="print-only">ГИММИ · ${esc(SITE + doc.slug + '.html')}</p>`}${button ? `<p class="doc-actions">${button}</p>` : ''}</header>
${toc}
<article>
${body}
</article>
<footer class="doc-foot"><a href="./${cfg.hub.file}">Все документы и правила</a></footer>
<button type="button" class="to-top" id="docTop" aria-label="Наверх" title="Наверх" hidden>↑</button>
</main></div></body></html>
`;
}

/* Аудит 116, п. 694: гость меняет выбор cookie и здесь. Текст и кнопки — те же, что в плашке главной (берутся из index.src.html). */
function cookies() {
  const panel = readFileSync(join(ROOT, 'index.src.html'), 'utf8').match(/<section id="gimmiCookieChoice"[\s\S]*?<\/section>/)[0];
  const style = '.g-ask{border:1px solid var(--line);border-radius:20px;padding:20px;width:min(420px,92vw);box-sizing:border-box;background:var(--card);color:inherit}.g-ask::backdrop{background:rgba(20,32,25,.5)}.g-ask p{font-size:14px}.g-ask .close{float:right;width:44px;height:44px;margin:-12px -12px 0 8px;border:0;background:none;color:inherit;font-size:22px;cursor:pointer}.g-cookie-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:16px}button.read{border:0;font-family:inherit;cursor:pointer}.g-cookie-actions button{min-height:44px;font-size:14px;font-weight:600;font-family:inherit;cursor:pointer;padding:8px;border:1px solid var(--line);border-radius:14px;background:var(--chip);color:var(--chip-ink)}@media(max-width:600px){.g-ask{width:100%;max-width:none;margin:auto 0 0;border-radius:20px 20px 0 0;padding-bottom:calc(20px + env(safe-area-inset-bottom,0px))}}';
  return `<section class="hub-group"><div class="hub-actions"><button type="button" class="read" data-cookie-settings>Настройки cookie</button></div><div hidden>${panel}</div></section><style>${style}</style><script src="./cookie-choice.js"></script>`;
}

function hubPage() {
  const card = doc => {
    const button = pdfButton(doc);
    return `<section class="hub-card" id="${doc.slug}"><h3><a href="./${doc.slug}.html">${esc(doc.title)}</a></h3><p class="meta">${esc(doc.revisionText)}</p>${previous(doc)}<p>${esc(doc.about)}</p><div class="hub-actions"><a class="read" href="./${doc.slug}.html">Читать</a>${button}</div>${doc.hubSections ? `<ul class="hub-sections" aria-label="Разделы документа">${doc.hubSections.map(s => `<li><a href="./${doc.slug}.html${s.href}"><b>${esc(s.label)}</b><small>${esc(doc.title)}, ${esc(s.note)}</small></a></li>`).join('')}</ul>` : ''}</section>`;
  };
  return `${head(`${cfg.hub.title} — ГИММИ`, cfg.hub.description,cfg.hub.file)}<body><div class="wrap">${top}
${tabs('hub')}
<main>
<header><h1>${esc(cfg.hub.title)}</h1>${DRAFT}<p class="hub-lead">${esc(cfg.hub.lead)}</p>
<div class="hub-card"><p><strong>На информационном ресурсе применяются рекомендательные технологии</strong></p><div class="hub-actions"><a class="read" href="./recommendations.html">Как работают рекомендации →</a></div></div></header>
${cfg.groups.map(g => `<section class="hub-group"><h2>${esc(g.title)}</h2>${g.slugs.map(slug => card(cfg.docs.find(d => d.slug === slug))).join('')}</section>`).join('\n')}
${cfg.hub.owner ? `<section class="hub-group" id="owner"><h2>${esc(cfg.hub.owner.title)}</h2><div class="hub-card"><p>${cfg.hub.owner.html}</p></div></section>` : ''}
${cfg.hub.help ? `<section class="hub-group"><h2>${esc(cfg.hub.help.title)}</h2><div class="hub-card"><p>${cfg.hub.help.html}</p></div></section>` : ''}
${cookies()}
<button type="button" class="to-top" id="docTop" aria-label="Наверх" title="Наверх" hidden>↑</button>
</main></div></body></html>
`;
}

async function makePdfs() {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png' };
  mkdirSync(join(OUT, 'pdf'), { recursive: true });
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ locale: 'ru-RU' });
    /* Страница открывается по своему настоящему адресу, а файлы берутся с диска: ссылки в PDF получаются полными и рабочими. */
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (!route.request().url().startsWith(SITE)) return route.abort();
      const file = join(OUT, decodeURIComponent(url.pathname.slice(new URL(SITE).pathname.length)) || 'index.html');
      return existsSync(file) ? route.fulfill({ body: readFileSync(file), contentType: types[extname(file)] || 'application/octet-stream' }) : route.fulfill({ status: 404, body: '' });
    });
    /* --only rules,recommendations — напечатать PDF только этих документов: у остальных файлы и отпечатки не меняются. */
    const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1].split(',') : null;
    for (const doc of cfg.docs.filter(d => !only || only.includes(d.slug))) {
      const page = await context.newPage();
      await page.goto(SITE + doc.slug + '.html');
      await page.emulateMedia({ media: 'print' });
      await page.evaluate(async () => { document.documentElement.removeAttribute('data-theme'); document.querySelectorAll('details').forEach(d => { d.open = true; }); await document.fonts.ready; });
      const foot = `<div style="width:100%;padding:0 16mm;font:8px sans-serif;color:#555;display:flex;justify-content:space-between"><span>${cfg.draft ? 'ЧЕРНОВИК, НЕ ДЕЙСТВУЕТ · ' : ''}ГИММИ — ${esc(doc.title)}. ${esc(doc.revisionText)}</span><span>стр. <span class="pageNumber"></span> из <span class="totalPages"></span></span></div>`;
      await page.pdf({ path: join(OUT, pdfPath(doc)), format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: foot, margin: { top: '16mm', bottom: '18mm', left: '18mm', right: '16mm' }, tagged: true, outline: true });
      await page.close();
      manifest[doc.slug] = { file: pdfPath(doc), revision: doc.revision, text: fingerprint(doc, sections(doc).body), style: styleprint() };
      console.log(`PDF: ${pdfPath(doc)}`);
    }
  } finally { await browser.close(); }
  writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
}

function writePages() {
  for (const doc of cfg.docs) writeFileSync(join(OUT, doc.slug + '.html'), docPage(doc));
  writeFileSync(join(OUT, cfg.hub.file), hubPage());
}
const styles = []; // документы, у PDF которых прежнее оформление
function problems() {
  const out = [];
  styles.length = 0;
  for (const doc of cfg.docs) {
    const { body } = sections(doc), entry = manifest[doc.slug];
    out.push(...dateProblems(doc));
    if (!existsSync(join(OUT, pdfPath(doc)))) out.push(`${doc.slug}: нет файла ${pdfPath(doc)} — запустите node build-docs.mjs --pdf`);
    else if (!entry || entry.file !== pdfPath(doc) || entry.text !== fingerprint(doc, body)) out.push(`${doc.slug}: PDF собран из другого текста — запустите node build-docs.mjs --pdf`);
    else if (entry.style !== styleprint()) styles.push(doc.slug);
    if (!existsSync(join(OUT, doc.slug + '.html')) || readFileSync(join(OUT, doc.slug + '.html'), 'utf8') !== docPage(doc)) out.push(`${doc.slug}: страница ${doc.slug}.html не соответствует тексту в docs-src — запустите node build-docs.mjs`);
  }
  if (!existsSync(join(OUT, cfg.hub.file)) || readFileSync(join(OUT, cfg.hub.file), 'utf8') !== hubPage()) out.push(`оглавление ${cfg.hub.file} устарело — запустите node build-docs.mjs`);
  return out;
}

if (args.has('--check')) {
  const list = problems();
  if (styles.length) console.warn('Предупреждение: у PDF прежнее оформление (текст тот же): ' + styles.join(', '));
  if (list.length) { console.error(list.join('\n')); process.exit(1); }
  console.log('Документы: страницы и PDF соответствуют тексту в docs-src.');
} else {
  writePages();                       /* страницы нужны до печати: PDF печатается с них */
  if (args.has('--pdf')) { await makePdfs(); writePages(); }   /* вторая запись — с размером и числом страниц PDF у кнопки */
  const list = problems();
  console.log(`Документы: ${cfg.docs.length} страницы и ${cfg.hub.file}` + (list.length ? '\nВнимание:\n' + list.join('\n') : ''));
  if (list.length && args.has('--pdf')) process.exit(1);
}
