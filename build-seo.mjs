import {cover} from './scripts/preview.mjs';
import { jobsAvailable, jobsRpc } from './scripts/ci/jobs-client-v164.mjs';
import { brief, cityKey, cityNames, cityShown, commonest, each, personal, personalWords, prepare, publicLines, slugCut, tooMany } from './scripts/wish-pages-v164.mjs';
// Гимми 140 — публичные страницы для поисковиков и превью в мессенджерах.
//   node build-seo.mjs            — собрать публичные статические страницы без реальных желаний/городов
//   node build-seo.mjs --prepare-approved-wishes --out /отдельная/папка — только подготовка после разрешения владельца
//   node build-seo.mjs --check    — ничего не писать; код 1, если страницы устарели
// Берутся только открытые, не скрытые и не истёкшие желания — те же, что видит любой посетитель в ленте
// (публичный ключ из config.js, правила доступа базы те же). Телефоны, авторы и переписка на страницы не попадают.
// Страницы без дат сборки: если желания не менялись, повторный запуск не меняет ни одного файла.
// Запускается при каждой публикации сайта и по расписанию: .github/workflows/deploy-pages-v151.yml
// Новый аудит, п. 565: одно необычное желание не останавливает публикацию. Текст желаний чистится (scripts/wish-pages-v164.mjs),
// «Москва», «москва» и «Москва » — один город, имя папки города не длиннее 60 знаков. Желание, на котором сборка споткнулась,
// остаётся без своей страницы и называется в предупреждении; остальные страницы собираются. Если таких много — сообщение владельцу
// (в GitHub: выходные значения skipped, total, many → задача «Желания без страницы» в deploy-pages-v151.yml).
// Ошибка самой сборки (нет связи с базой, сломан шаблон или рисование обложки) по-прежнему останавливает публикацию.
//   node build-seo.mjs --wishes <файл.json> --out <папка> — проверочная сборка: желания из файла, страницы — в отдельную папку
//   (только вместе: проверочные желания не должны попасть в папку сайта). Так работает supabase/tests/wish_pages_v164_test.mjs.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync, appendFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
/* 164.3.56 (аудит, п. 135): строгая политика для статических страниц — только свои скрипты, без 'unsafe-inline' для скриптов
   (данные application/ld+json не исполняются и политикой не блокируются). Встроенные стили разрешены: логотип и подписи PDF. */
// 164.3.57 (аудит, п. 002): выбор тёмного экрана — общий с приложением и документами.
const THEME_JS = 'theme-static-v164.js';
const OPEN_JS = 'open-wish-v164.js'; // п. 275: открывает желание по ссылке без своей страницы
const STATIC_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";

const ROOT = dirname(fileURLToPath(import.meta.url));
/* Адрес сайта. При переезде на свой домен меняется только эта строка (и og:url в index.src.html). */
const SITE = (process.env.SITE_URL || JSON.parse(readFileSync(new URL('./site.config.json', import.meta.url), 'utf8')).site).replace(/\/?$/, '/'); // 164.3.28 (п. 110): адрес — из site.config.json
const CHECK = process.argv.includes('--check');
const LIMIT = 5000;
const option = name => { const i = process.argv.indexOf(name); return i > 0 ? String(process.argv[i + 1] || '') : ''; };
const OUT = option('--out') ? resolve(option('--out')) : ROOT, SAMPLE = option('--wishes');
const PREPARE_APPROVED = process.argv.includes('--prepare-approved-wishes');
const WITHHOLD = process.argv.includes('--withhold-wishes') || (!SAMPLE && !PREPARE_APPROVED);
// До отдельного решения владельца нельзя собрать реальные или проверочные страницы в папку сайта даже через символьную ссылку.
function realDestination(path) {
  const tail=[];
  while(!existsSync(path)){tail.unshift(basename(path));const parent=dirname(path);if(parent===path)break;path=parent;}
  return resolve(realpathSync(path),...tail);
}
if (SAMPLE || PREPARE_APPROVED && !WITHHOLD) {
  const rel=relative(realpathSync(ROOT),realDestination(OUT));
  const inside=!rel || !isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('../')&&!rel.startsWith('..\\');
  if (inside) throw Error(SAMPLE?'--wishes работает только вместе с --out вне папки сайта: проверочные желания не должны попасть в папку сайта':'--prepare-approved-wishes требует --out вне папки сайта');
}

const sandbox = { window: {} }; vm.runInNewContext(readFileSync(join(ROOT, 'config.js'), 'utf8'), sandbox);
const { supabaseUrl, supabaseKey } = sandbox.window.HOCHU_CONFIG;
const catBox = {}; vm.runInNewContext(readFileSync(join(ROOT, 'categories.js'), 'utf8') + '\n;globalThis.__tree = categoryTree;', catBox);
const TREE = catBox.__tree.map(([icon, name, subs]) => ({ icon, name, subs: [...subs] }));
const cityBox = {}; vm.runInNewContext(readFileSync(join(ROOT, 'cities-data.js'), 'utf8') + '\n;globalThis.__cities = russianCities;', cityBox);
const CITIES = cityNames(cityBox.__cities); // п. 565: «москва» и «Москва » показываются как «Москва»

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/* 164.3.20 (аудит, п. 012): линейные значки из общего набора ui-icons.js вместо эмодзи */
const ICONS = readFileSync(join(ROOT, 'ui-icons.js'), 'utf8');
const lineIcon = name => { const m = ICONS.match(new RegExp('[{,\\s]' + name + "\\s*:\\s*'([^']+)'")); return m ? `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="${m[1]}"/></svg>` : ''; };
const TR = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'c',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya' };
const slug = s => String(s).toLowerCase().replace(/[а-яё]/g, c => TR[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const rub = n => Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' ') + ' ₽';
const cut = (s, n) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
const photo = path => supabaseUrl.replace(/\/$/, '') + '/storage/v1/object/public/hochu-request-images/' + String(path).split('/').map(encodeURIComponent).join('/');
const parentOf = name => TREE.find(c => c.name === name || c.subs.includes(name)) || TREE.find(c => c.name === 'Другое');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/* Описание желания: строки «Поле: значение» становятся таблицей, свободный текст — абзацем. Служебные строки не показываем. */
const HIDDEN = /^(Дата выбора срока|Единица цены|Цена за единицу|Количество единиц|Бюджет указан)/i;
/* Аудит 119, п. 855: адрес, имя, «звоните» и контакты не попадают ни на страницу, ни в описание для выдачи. Список слов — общий с «Хочу такое же». */
const PERSONAL = personalWords(readFileSync(join(ROOT, 'same-v108.js'), 'utf8'));
function describe(text) {
  const facts = [], free = [];
  for (const line of publicLines(text, PERSONAL)) {
    if (HIDDEN.test(line)) continue;
    const m = line.match(/^([А-ЯЁA-Z][^:]{1,40}):\s*(.+)$/);
    if (m) facts.push([m[1], m[2]]); else free.push(line);
  }
  return { facts, free: free.join('\n') };
}

const LOGO = readFileSync(join(ROOT, 'icon/logo.svg'), 'utf8').replace(/<svg /, '<svg role="img" aria-label="ГИММИ" ');
function page({ path, depth, title, description, image, body, ld, noindex, crumb = true, parent = null }) {
  const up = '../'.repeat(depth), url = SITE + path;
  const crumbs=[{name:'ГИММИ',item:SITE}];
  if(parent)crumbs.push(parent);
  else if(depth>1&&crumb)crumbs.push(path.startsWith('guide/')?{name:'Справочник',item:SITE+'guide/'}:{name:'Категории',item:SITE+'category/'});
  crumbs.push({name:title.split('|')[0].trim(),item:url});
  const schema={'@context':'https://schema.org','@graph':[
    {'@type':'WebPage',name:title,url,description},
    {'@type':'BreadcrumbList',itemListElement:crumbs.map((c,i)=>({'@type':'ListItem',position:i+1,...c}))},
    ...(ld?[ld]:[])
  ]};
  return `<!doctype html><!-- Собрано build-seo.mjs. Не править вручную. --><html lang="ru"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${STATIC_CSP}"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#f4f1e8"><title>${esc(title)}</title><meta name="description" content="${esc(description)}">${noindex ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${esc(url)}"><link rel="icon" href="${up}icon/favicon.svg" type="image/svg+xml"><link rel="icon" href="${up}icon/icon-192.png" sizes="192x192"><link rel="apple-touch-icon" href="${up}icon/icon-180.png"><meta property="og:type" content="website"><meta property="og:site_name" content="ГИММИ"><meta property="og:locale" content="ru_RU"><meta property="og:url" content="${esc(url)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${esc(image || SITE + 'icon/og-image.png')}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><link rel="stylesheet" href="${up}seo.css"><link rel="stylesheet" href="${up}brand-v164.css"><script src="${up}${THEME_JS}"></script>${schema ? `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>` : ''}</head><body><header class="top"><a class="logo" href="${up}" aria-label="ГИММИ — на главную">${LOGO}</a><a class="open" href="${up}">Открыть ГИММИ →</a><button type="button" class="theme-btn" data-theme-toggle aria-label="Тёмный экран" hidden></button></header><main>${body}</main><footer><p>ГИММИ — маркетплейс желаний: покупатель пишет, что хочет купить, продавцы предлагают варианты и цену.</p><p><a href="${up}">Главная</a> · <a href="${up}prodavcam/">Продавцам</a> · ${['prodavcam/', 'biznesu/'].includes(path) ? '<a href="../category/">Категории желаний</a> · ' : ''}<a href="${up}guide/">Справочник</a> · <a href="${up}docs.html">Документы и правила</a></p></footer></body></html>\n`;
}
const collection=rows=>({'@type':'CollectionPage',mainEntity:{'@type':'ItemList',itemListElement:rows.map((w,i)=>({'@type':'ListItem',position:i+1,url:SITE+wishPath(w),name:w.title}))}});
const catPath = c => `category/${slug(c.name)}/`;
/* Новый аудит, п. 737: на странице раздела — только желания, авторы которых разрешили поиск; остальные есть в каталоге. Поэтому «желаний
   нет» здесь не пишем, а ведём в каталог с этим разделом. */
const feed = (up, c) => `${up}?go=catalog${c ? '&amp;cat=' + encodeURIComponent(c.name) : ''}`;
const wishPath = w => `wish/${w.id}/`;
/* Корпоративные заказы (Гимми 145): обычные желания с пометкой. Наружу — только количество и срок. */
const corpMark = w => w.corp ? `<span class="corp">🏢 Корпоративный заказ · ${Number(w.corp.quantity).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' ')} шт.</span>` : '';
const wishCard = (w, up) => `<li><a href="${up}${wishPath(w)}">${corpMark(w)}<b>${esc(w.title)}</b><span>${esc(w.city)} · ${esc(w.category)}</span><strong>до ${esc(rub(w.budget))}</strong></a></li>`;

/* Аудит 119, п. 867: услуги, работу и аренду не «покупают». Слова по разделу: want — хвост заголовка, who — кто пишет, price — подпись к цене,
   sell — подсказка тому, кто отвечает, kind — надпись на обложке. Товары — прежние слова. */
const GOODS = { want: 'хочу купить', who: 'Покупатель', price: 'бюджет покупателя', sell: 'Продаёшь такое? Открой желание в ГИММИ и отправь покупателю цену и условия.', kind: 'ЖЕЛАНИЕ ПОКУПАТЕЛЯ' };
const RENT = /^(?:Аренда|Жильё посуточно)/;
function wording(w) {
  const root = parentOf(w.category).name;
  if (root === 'Услуги') return { ...GOODS, want: 'ищу исполнителя', who: 'Заказчик', price: 'бюджет заказчика', sell: 'Делаешь такое? Открой желание в ГИММИ и отправь заказчику цену и условия.', kind: 'НУЖЕН ИСПОЛНИТЕЛЬ' };
  if (root === 'Работа') return { ...GOODS, want: /^Ищу /.test(w.category) ? w.category.toLowerCase() : 'работа', who: 'Автор желания', price: 'оплата', sell: 'Подходит? Открой желание в ГИММИ и ответь автору.', kind: 'РАБОТА' };
  if (RENT.test(w.category) || root === 'Недвижимость' && /^Что нужно: Снять /m.test(w.description || ''))
    return { ...GOODS, want: root === 'Авто' ? 'возьму в аренду' : 'хочу снять', who: 'Арендатор', price: 'бюджет арендатора', sell: 'Сдаёшь такое? Открой желание в ГИММИ и отправь цену и условия.', kind: root === 'Авто' ? 'НУЖНА АРЕНДА' : 'ХОЧУ СНЯТЬ' };
  return GOODS;
}
/* Раздел целиком: о чём страница и кто на ней пишет и отвечает. */
const SECTIONS = { 'Услуги': ['что нужно сделать', 'желания заказчиков', 'заказчики', 'Исполнители'], 'Работа': ['кого и что ищут', 'желания', 'люди', 'Другие'], 'Недвижимость': ['что хотят купить и снять', 'желания покупателей и арендаторов', 'покупатели и арендаторы', 'Продавцы и собственники'] };
const section = c => SECTIONS[c.name] || ['что хотят купить', 'желания покупателей', 'покупатели', 'Продавцы'];
function wishPage(w) {
  const say = wording(w);
  const cat = parentOf(w.category), d = describe(w.description), img = null; /* CL2-LAW-10/12: на страницах для поисковиков фото желаний не показываются (Политика, разд. 2) */
  const until = w.expires_at ? new Date(w.expires_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow' }) : null;
  const n = Number(w.quantity) > 1 ? Number(w.quantity) : 0;
  const title = cut(`${w.title} — ${say.want}, ${w.city}, до ${rub(w.budget)} | ГИММИ`, 110);
  const description = cut(`${say.who} ищет: ${w.title}. ${w.city}, бюджет до ${rub(w.budget)}. ${d.facts.map(([k, v]) => `${k}: ${v}`).join('. ').replace(/[^.!?…]$/, '$&.')} Предложи свой вариант и цену на ГИММИ.`, 250);
  const app = `../../?wish=${w.id}`; // новый аудит, п. 740: same=1 — сразу форма «Хочу такое же» (route-v164.js)
  const body = `<p class="crumbs"><a href="../../">ГИММИ</a> › <a href="../../${catPath(cat)}">${esc(cat.name)}</a>${cat.name !== w.category ? ' › ' + esc(w.category) : ''}</p>
<article class="card wish"${w.expires_at ? ` data-until="${esc(new Date(w.expires_at).toISOString())}"` : ''}>${img ? `<img class="photo" src="${esc(img)}" alt="${esc(w.title)}" loading="lazy">` : ''}<div>${corpMark(w)}<h1>${esc(w.title)}</h1><p class="price">до ${esc(rub(w.budget))}<small>${say.price}${n ? ` за ${n} шт.` : ''}</small></p><ul class="meta"><li>${esc(w.city)}</li><li>${esc(w.category)}</li>${until ? `<li>актуально до ${esc(until)}</li>` : ''}${w.corp ? `<li>нужно к ${esc(new Date(w.corp.need_by + 'T00:00:00Z').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }))}</li>` : ''}</ul>${d.facts.length ? `<dl class="facts">${d.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}${d.free ? `<p class="text">${esc(d.free)}</p>` : ''}<div class="actions"><a class="btn" href="${app}">Предложить свой вариант</a><a class="btn ghost" href="${app}&amp;same=1">Хочу такое же</a></div><p class="hint">${say.sell} Ищешь то же самое — создай своё желание в один шаг.</p></div></article><script src="../../${OPEN_JS}"></script>`; // п. 509: метка share=1 из ссылки — кнопкам «Открыть в ГИММИ»
  const ld = { '@type': 'Demand', name: w.title, url: SITE + wishPath(w), areaServed: w.city, ...(Number(w.budget)>0?{priceSpecification: { '@type': 'PriceSpecification', maxPrice: Number(w.budget), priceCurrency: 'RUB' }}:{}), ...(w.expires_at ? { validThrough: w.expires_at } : {}) };
  return page({ path: wishPath(w), depth: 2, title, description, image: SITE+wishPath(w)+"cover.png", body, ld, parent: { name: cat.name, item: SITE + catPath(cat) } });
}
/* SEO-008: постоянный текст раздела — подготовлен и выключен, условия включения — в docs-src/category-texts.json. */
const SECTION_TEXT = JSON.parse(readFileSync(join(ROOT, 'docs-src/category-texts.json'), 'utf8')).sections;
for (const name of Object.keys(SECTION_TEXT)) if (!TREE.some(c => c.name === name)) throw Error('docs-src/category-texts.json: нет раздела ' + name);
const sectionText = c => editorialIndex && SECTION_TEXT[c.name]?.on === true ? SECTION_TEXT[c.name].text : null;
function categoryPage(c, wishes, duplicate = false) {
  const mine = wishes.filter(w => parentOf(w.category) === c);
  const [about, whose, authors, sellers] = section(c), title = `${c.name}: ${about} — ${whose} | ГИММИ`;
  const description = cut(`${c.name}: ${mine.length ? `сейчас ищут — ${mine.slice(0, 4).map(w => w.title).join(', ')}.` : 'опубликуй желание — продавцы сами предложат варианты и цену.'} ${c.subs.length ? c.subs.slice(0, 6).join(', ') + '.' : ''}`, 250);
  const body = `<p class="crumbs"><a href="../../">ГИММИ</a> › Категории</p><h1>${esc(c.name)}: ${about}</h1><p class="lead">Здесь ${authors} пишут, что им нужно и сколько они готовы заплатить. ${sellers} отвечают своими вариантами и ценой.</p>${(sectionText(c) || []).map(t => `<p>${esc(t)}</p>`).join('')}
${mine.length ? `<ul class="list">${mine.map(w => wishCard(w, '../../')).join('')}</ul>` : `<div class="empty">Желания этого раздела — в каталоге ГИММИ.</div>`}
<div class="actions"><a class="btn" href="${feed('../../', c)}">Смотреть желания: ${esc(c.name)}</a><a class="btn ghost" href="../../">Написать, что ${about.includes('купить') ? 'хочу купить' : 'мне нужно'}</a><a class="btn ghost" href="../../prodavcam/">Я продавец</a></div>
${c.subs.length ? `<h2>Что входит в категорию</h2><p class="lead">${esc(c.subs.join(' · '))}</p>` : ''}
<h2>Другие категории</h2><ul class="cats">${TREE.filter(x => x !== c).map(x => `<li><a href="../../${catPath(x)}">${esc(x.name)}</a></li>`).join('')}</ul>`;
  return page({ path: catPath(c), depth: 2, title, description, body, ld:collection(mine), noindex: !sectionText(c) && (!mine.length || duplicate) });
}
function categoryIndex(wishes, open) {
  const body = `<p class="crumbs"><a href="../">ГИММИ</a> › Категории</p><h1>Категории желаний</h1>${cityLinks.length?'<ul class="cats">'+cityLinks.join("")+"</ul>":""}<p class="lead">Выбери раздел. Все открытые желания — в каталоге ГИММИ.</p><div class="actions"><a class="btn" href="${feed('../')}">Смотреть все желания</a><a class="btn ghost" href="../">Написать, что хочу купить</a><a class="btn ghost" href="../prodavcam/">Я продавец</a></div><ul class="cats">${TREE.map(c => `<li><a href="../${catPath(c)}">${esc(c.name)}${wishes.some(w => parentOf(w.category) === c) ? ' · ' + wishes.filter(w => parentOf(w.category) === c).length : ''}</a></li>`).join('')}</ul>${wishes.length ? `<h2>Свежие желания</h2><ul class="list">${wishes.slice(0, 60).map(w => wishCard(w, '../')).join('')}</ul>` : ''}`;
  return page({ path: 'category/', depth: 1, ld:collection(wishes), title: 'Категории желаний — что хотят купить | ГИММИ', description: 'Все категории маркетплейса желаний ГИММИ: электроника, авто, услуги, недвижимость и другие. Покупатели пишут, что хотят купить, продавцы предлагают цену.', body, noindex: !open });
}

async function load() {
  if (SAMPLE) { const sample = JSON.parse(readFileSync(SAMPLE, 'utf8')); if (!Array.isArray(sample)) throw Error('В файле --wishes должен быть список желаний'); return sample; }
  const rows = [];
  for (let from = 0; from < LIMIT; from += 1000) {
    const q = new URLSearchParams({ select: 'id,title,description,category,city,budget,created_at,image_paths,expires_at,quantity', status: 'eq.open', is_hidden: 'eq.false', expired_at: 'is.null', or: '(expires_at.is.null,expires_at.gt.now)', order: 'created_at.desc,id.asc', limit: '1000', offset: String(from) });
    const r = await fetch(`${supabaseUrl}/rest/v1/requests?${q}`, { headers: { apikey: supabaseKey }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw Error(`Не удалось получить желания: ${r.status} ${await r.text()}`);
    const part = await r.json(); rows.push(...part); if (part.length < 1000) break;
  }
  const corp = await fetch(`${supabaseUrl}/rest/v1/rpc/gimi_corp_list_v145`, { method: 'POST', headers: { apikey: supabaseKey, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(30000) });
  if (!corp.ok) throw Error(`Не удалось получить корпоративные заказы: ${corp.status} ${await corp.text()}`);
  const marks = new Map((await corp.json() || []).filter(c => Number(c.quantity) >= 2 && /^\d{4}-\d{2}-\d{2}$/.test(c.need_by)).map(c => [c.id, { quantity: Number(c.quantity), need_by: c.need_by }]));
  /* П. 982: проверяем точный список после чтения желаний. Нет явного разрешения — нет страницы.
     Закрытие, удаление либо отзыв между запросами теперь только убирают желание из выдачи. */
  const candidates = rows.filter(w => UUID.test(w.id) && String(w.title || '').trim() && String(w.city || '').trim());
  if (!candidates.length) return [];
  const ids = [...new Set(candidates.map(w => w.id))], requested = new Set(ids);
  const allowRes = await fetch(`${supabaseUrl}/rest/v1/rpc/gimmi_seo_allowed`, {
    method: 'POST', headers: { apikey: supabaseKey, 'content-type': 'application/json' },
    body: JSON.stringify({p_ids: ids}), signal: AbortSignal.timeout(30000)
  });
  if (!allowRes.ok) throw Error('Не удалось получить разрешения показа: HTTP ' + allowRes.status);
  const allowed = await allowRes.json();
  if (!Array.isArray(allowed) || !allowed.every(id => typeof id === 'string' && UUID.test(id) && requested.has(id)))
    throw Error('Нет достоверных настроек распространения');
  const permitted = new Set(allowed);
  return candidates.filter(w => permitted.has(w.id)).map(w => marks.has(w.id) ? { ...w, corp: marks.get(w.id) } : w);
}
/* Страница и обложка одного желания. Сбой здесь оставляет без страницы только это желание (п. 565). */
async function wishFiles(w) {
  const html = wishPage(w); wishCard(w, '../');
  /* CL2-LAW-12: обложка собирается без фото покупателя — фото не попадает в git и удаляется вместе с желанием. */
  const png = await cover({title:w.title,kind:w.corp?'ЗАКУПКА ДЛЯ КОМПАНИИ':wording(w).kind,price:Number(w.budget)>0?'до '+rub(w.budget):'Бюджет обсуждается',subtitle:w.city+' · '+w.category,url:null});
  return [[wishPath(w) + 'index.html', html], [wishPath(w) + 'cover.png', png]];
}

/* Лендинг для компаний: biznesu/. Кнопка ведёт в форму желания с включённым «Покупаю для компании». */
function businessPage() {
  const go = '../?business=1';
  const what = [['gift', 'Подарки сотрудникам', 'Наборы к Новому году, 23 Февраля и 8 Марта, детские подарки'], ['tag', 'Мерч с логотипом', 'Футболки, худи, кружки, ежедневники, ручки'], ['doc', 'Канцелярия', 'Бумага, папки, расходники для офиса'], ['phone', 'Техника для офиса', 'Ноутбуки, мониторы, принтеры, телефоны'], ['people', 'Кейтеринг', 'Фуршеты, кофе-брейки, обеды в офис'], ['tool', 'Услуги', 'Уборка, ремонт, перевозки, полиграфия']];
  const body = `<p class="crumbs"><a href="../">ГИММИ</a> › Для бизнеса</p><h1>Закупки для компании: опиши задачу — поставщики предложат цены</h1><p class="lead">ГИММИ — маркетплейс наоборот. Ты не обзваниваешь поставщиков и не собираешь коммерческие предложения по почте: публикуешь заказ, а продавцы сами присылают цену за штуку, сроки и условия по документам. Размещение бесплатное.</p>
<div class="actions"><a class="btn" href="${go}">Разместить заказ</a></div>
<h2>Как это работает</h2><ol class="steps"><li><b>Опиши заказ</b><span>Что нужно, сколько штук, бюджет за штуку или на весь заказ и к какой дате. Приложи техзадание и логотип.</span></li><li><b>Получи предложения</b><span>Поставщики отвечают ценой за штуку, сроком изготовления и доставки, пишут, работают ли с НДС и нанесут ли логотип.</span></li><li><b>Сравни и выбери</b><span>Все предложения — в одной таблице: итог, НДС, срок, образец, рейтинг продавца. Таблицу можно скачать и отправить руководителю.</span></li></ol>
<h2>Что можно заказать</h2><ul class="what">${what.map(([i, t, d]) => `<li><span aria-hidden="true">${lineIcon(i)}</span><b>${t}</b><small>${d}</small></li>`).join('')}</ul>
<h2>Документы и НДС</h2><p class="lead">В заказе ты отмечаешь, что нужен счёт, закрывающие документы (УПД) и цена с НДС или без. Поставщик в ответе указывает, с НДС его цена или нет. ИНН и контактное лицо твоей компании видят только поставщики, которые откликнулись; название компании можно скрыть до отклика.</p><p class="hint">ГИММИ не является стороной сделки и не принимает оплату за товар: договор, счёт и закрывающие документы оформляют напрямую покупатель и поставщик.</p>
<div class="actions"><a class="btn" href="${go}">Разместить заказ</a><a class="btn ghost" href="../prodavcam/">Я поставщик</a></div>`;
  return page({ path: 'biznesu/', depth: 1, title: 'Закупки для бизнеса — сравни предложения поставщиков | ГИММИ', description: 'Опиши заказ для компании: количество, бюджет, срок, счёт и НДС. Поставщики сами пришлют цены за штуку и сроки. Сравнение предложений в одной таблице. Размещение бесплатное.', image: SITE + 'icon/og-biznesu.png', body });
}

const withheld = w => [w.title,w.city,w.category].some(t=>personal(String(t ?? ''),PERSONAL)||/телефон для связи|паспорт/i.test(t));
const loaded = (WITHHOLD ? [] : await load()).filter(w => UUID.test(String(w?.id)));
/* Самопроверка (п. 565): обычное желание обязано собраться. Если нет — сломана сама сборка, а не чьё-то желание: публикация останавливается. */
await wishFiles(prepare({ id: '00000000-0000-4000-8000-000000000000', title: 'Проверка сборки', description: 'Цвет: зелёный\nОбычный текст', category: TREE[0].name, city: 'москва ', budget: 1000, created_at: '2026-01-01T00:00:00Z', expires_at: '2027-01-01T00:00:00Z', quantity: 2, corp: { quantity: 2, need_by: '2027-01-01' } }, CITIES));
const files = new Map();
/* Желания по одному: чистка текста → проверка на личные данные (такие молча не публикуются, как и раньше) → страница и обложка. */
const { done, skipped } = await each(loaded, async row => { const w = prepare(row, CITIES); return withheld(w) ? null : { w, pieces: await wishFiles(w) }; });
const wishes = done.filter(Boolean).map(d => d.w);
for (const d of done.filter(Boolean)) for (const [f, body] of d.pieces) files.set(f, body);
const warnings = skipped.map(x => `Желание ${x.id} осталось без страницы для поиска: ${x.why}`);
/* 164.3.89 (аудит, п. 275): «Поделиться» берёт отсюда, у каких желаний есть своя страница с превью. Для остальных — нейтральная
   страница open/: в превью нет ни названия, ни цены, ни города, а само желание открывает приложение. */
files.set('wish/pages.json', JSON.stringify(wishes.map(w => w.id).sort()) + '\n');
files.set('open/index.html', page({ path: 'open/', depth: 1, noindex: true, title: 'Желание на ГИММИ', description: 'Открой желание покупателя и предложи свой вариант и цену.', image: SITE + 'icon/og-wish.png',
  body: `<h1>Открываем желание…</h1><p class="lead">Сейчас откроется ГИММИ. Если этого не произошло — нажми кнопку.</p><div class="actions"><a class="btn" id="openWish" href="../">Открыть в ГИММИ</a></div><script src="../${OPEN_JS}"></script>` }));
/* Новый аудит, п. 613: ещё пять общих страниц для ссылок из «Поделиться» — встреча, совместная покупка, профиль, витрина,
   приглашение продавцу. В превью только то, что это за ссылка: ни имён, ни названий, ни города. От поиска закрыты. */
for (const [kind, title, description, lead] of [
  ['meet', 'Встреча «Идём вместе» на ГИММИ', 'Тебя зовут на встречу: посмотри, когда, где и сколько людей уже собралось.', 'Открываем встречу…'],
  ['crowd', 'Совместная покупка на ГИММИ', 'Купим вместе: чем больше покупателей, тем ниже цена за штуку. Участие не обязывает покупать.', 'Открываем совместную покупку…'],
  ['seller', 'Профиль на ГИММИ: отзывы и предложения', 'Посмотри отзывы, рейтинг и предложения.', 'Открываем профиль…'],
  ['store', 'Витрина магазина на ГИММИ', 'Товары магазина и цены в одном месте. Посмотреть можно без входа.', 'Открываем витрину…'],
  ['invite', 'У тебя есть такое? Предложи цену', 'Покупатель написал на ГИММИ, что ищет, и ждёт твоего предложения. Отправить его бесплатно.', 'Открываем желание…']
]) files.set(`open/${kind}/index.html`, page({ path: `open/${kind}/`, depth: 2, crumb: false, noindex: true, title, description, image: SITE + `icon/og-${kind}.png`,
  body: `<h1>${lead}</h1><p class="lead">Если ГИММИ не откроется — нажми кнопку.</p><div class="actions"><a class="btn" id="openWish" data-kind="${kind}" href="../../">Открыть в ГИММИ</a></div><script src="../../${OPEN_JS}"></script>` }));
/* Аудит 164.3.117, п. 788: описание страницы гида для поиска — своё, законченной фразой: какой вопрос решает и что сделает человек.
   Статья без описания здесь (добавили в guide-source.json) получает подзаголовок и две первые фразы целиком. */
const GUIDE_ABOUT = {
  start: 'Как купить на ГИММИ: опиши, что нужно, и укажи город и бюджет — продавцы сами пришлют предложения. Останется сравнить условия и выбрать.',
  wish: 'Как написать желание, чтобы продавцы ответили по делу: понятное название, нужные характеристики, бюджет и город. Три шага с примерами.',
  budget: 'Как посчитать полную стоимость покупки: доставка, подъём, установка и расходники. Что уточнить у продавца до выбора, чтобы не доплачивать потом.',
  compare: 'Как сравнить ответы нескольких продавцов: цена, комплектация, состояние, гарантия и срок. На что смотреть, если товары называются одинаково.',
  safe: 'Как безопасно договориться о покупке: проверить продавца, вести переписку в чате и осмотреть товар при получении. Какие просьбы должны насторожить.',
  together: 'Как купить вместе и дешевле: найти группу в своём городе, сверить цену и число покупателей и договориться о получении. Участие не обязывает покупать.',
  seller: 'Как продавцу найти покупателей на ГИММИ: выбери город и раздел, прочитай желания и отправь предложение с ценой. Что написать в первом ответе.',
  offer: 'Как предложить покупателю похожий товар вместо того, что он ищет: какие отличия назвать сразу и как объяснить цену, чтобы ответ не отклонили.',
  tools: 'Что есть в кабинете продавца на ГИММИ: подписки на нужные разделы, новые желания, свои предложения и сделки. Как настроить его под свой товар.',
  company: 'Как компании оформить закупку на ГИММИ: составить список позиций, указать требования к счёту и НДС, загрузить таблицу и сравнить ответы поставщиков.'
};
const guides = JSON.parse(readFileSync(join(ROOT,'guide-source.json'),'utf8'));
/* Редакционные материалы (аудит 164.3.121, пп. 10, 12): не зависят от желаний, данных пользователей и цен.
   В демоверсии доступны людям, но не поиску. После подтверждённого переезда и решения владельца
   передать GIMMI_EDITORIAL_INDEX=1 в запуск сборки на согласованном домене; на github.io флаг не действует. */
const editorial = JSON.parse(readFileSync(join(ROOT, 'guide-editorial.json'), 'utf8'));
const siteHost = new URL(SITE).hostname.toLowerCase();
const editorialIndex = process.env.GIMMI_EDITORIAL_INDEX === '1' && new URL(SITE).protocol === 'https:' &&
  siteHost !== 'github.io' && !siteHost.endsWith('.github.io');
const editorialIds = new Set();
const guideTitles = new Map(guides.map(([id, title]) => [id, title]));
guideTitles.set('shop-api', 'Как подключить магазин');
guideTitles.set('check', 'Проверить сообщение');
for (const a of editorial) {
  if (!/^[a-z]+(-[a-z]+)*$/.test(a.id) || guideTitles.has(a.id) || !a.title || !a.description ||
      !a.summary || !a.intro || !/^\d{4}-\d{2}-\d{2}$/.test(a.reviewed) || (a.sources || []).some(x => !x.label || !/^https:\/\/support\.apple\.com\/ru-ru\/\d+$/.test(x.url)) || !Array.isArray(a.sections) || a.sections.length < 3 ||
      a.sections.some(s => !s.heading || !Array.isArray(s.points) || s.points.length < 2 || s.points.some(t => typeof t !== 'string' || !t.trim())) ||
      !Array.isArray(a.related) || a.related.length < 2 || a.cta !== 'buyer') throw Error('Проверь редакционную статью ' + a.id);
  editorialIds.add(a.id);
  guideTitles.set(a.id, a.title);
}
for (const a of editorial) if (new Set(a.related).size !== a.related.length || a.related.some(id => !guideTitles.has(id) || id === a.id))
  throw Error('Проверь ссылки редакционной статьи ' + a.id);
const relatedGuides = ids => ids.length ? '<h2>Смотри также</h2><ul class="cats">' +
  ids.map(id => '<li><a href="../' + id + '/">' + esc(guideTitles.get(id)) + '</a></li>').join('') + '</ul>' : '';
const editorialRelated = id => relatedGuides(editorial.filter(a => a.related.includes(id)).map(a => a.id));
function editorialPage(a) {
  const path = 'guide/' + a.id + '/';
  return page({ path, depth: 2, title: /ГИММИ/.test(a.title) ? a.title : a.title + ' | ГИММИ',
    description: a.description, noindex: !editorialIndex,
    ld: { '@type': 'Article', headline: a.title, author: { '@type': 'Organization', name: 'ГИММИ' }, url: SITE + path, datePublished: a.published, dateModified: a.reviewed },
    body: '<p class="crumbs"><a href="../">Справочник</a> › ' + esc(a.title) + '</p><article class="guide"><h1>' + esc(a.title) +
      '</h1><p>Проверено: <time datetime="' + esc(a.reviewed) + '">' + esc(a.reviewed.split('-').reverse().join('.')) + '</time></p><p class="lead">' + esc(a.intro) + '</p>' + a.sections.map(s => '<h2>' + esc(s.heading) + '</h2><ul>' +
      s.points.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>').join('') +
      (a.sources?.length ? '<h2>Справка Apple</h2><ul>' + a.sources.map(x => '<li><a href="' + esc(x.url) + '">' + esc(x.label) + '</a></li>').join('') + '</ul>' : '') +
      '<div class="actions"><a class="btn" href="../../">Написать желание</a><a class="btn ghost" href="../../?go=catalog">Смотреть каталог</a></div>' +
      relatedGuides(a.related) + '</article>' });
}
/* Новый аудит, п. 614: «Как подключить магазин» — примеры и ошибки из docs-src/shop-api.json; те же примеры выполняет на стенде
   supabase/tests/shop_api_guide_v164_test.mjs, поэтому страница не расходится с базой. Ключей на странице нет — только места для них. */
function shopApiPage() {
  const api = JSON.parse(readFileSync(join(ROOT, 'docs-src/shop-api.json'), 'utf8')), json = v => esc(JSON.stringify(v, null, 2));
  const call = a => esc(`curl -X POST '${supabaseUrl}/rest/v1/rpc/hochu_shop_v26' \\\n  -H 'apikey: ПУБЛИЧНЫЙ_КЛЮЧ' \\\n  -H 'Content-Type: application/json' \\\n  -d '${JSON.stringify({ p_token: 'КЛЮЧ_МАГАЗИНА', p_action: a.action, p_data: a.data }, null, 2)}'`);
  const steps = [['Подключи магазин', 'Войди в ГИММИ и открой: профиль → «Кабинет продавца» → «Подключить магазин». Укажи название, город и адрес сайта с https.'],
    ['Получи ключ', 'В окне «Мой магазин» нажми «Получить ключ для обмена». Ключ покажем один раз — сохрани его в защищённых настройках своего сервера. Рядом будет публичный ключ сайта: он нужен для адреса и не секретный.'],
    ['Отправь один товар', 'Скопируй пример «Передать товары и остатки», подставь оба ключа и выполни на своём сервере. В ответ придёт {"processed": 1}.'],
    ['Проверь каталог', 'Открой «Мой магазин» → «Товары и прогноз остатков». Товар уже там.'],
    ['Настрой обмен', 'Передавай товары и остатки хотя бы раз в сутки: товары, которые не обновлялись дольше, не показываем на витрине и не предлагаем покупателям.']];
  const title = 'Как подключить магазин';
  return page({ path: 'guide/shop-api/', depth: 2, title: title + ' | ГИММИ', description: 'Передавай товары и остатки со своего сайта в ГИММИ: ключ, пять шагов, готовые примеры запросов и список ошибок.',
    ld: { '@type': 'Article', headline: title, datePublished: '2026-12-25', author: { '@type': 'Organization', name: 'ГИММИ' }, url: SITE + 'guide/shop-api/' },
    body: `<p class="crumbs"><a href="../">Справочник</a> › ${title}</p><article class="guide"><h1>${title}</h1><p>Твой сайт сам передаёт в ГИММИ товары, цены и остатки. Тогда работают витрина магазина, черновики предложений и прогноз остатков. Понадобится программист или настройщик сайта. Без программиста загрузи товары файлом: «Мой магазин» → «Загрузить товары файлом».</p>
<h2>Пять шагов</h2><ol>${steps.map(([b, t]) => `<li><b>${b}.</b> ${esc(t)}</li>`).join('')}</ol>
<p><b>Ключ магазина никому не показывай.</b> Не вставляй его в страницы сайта, приложения и переписку: с ним можно изменить твой каталог. Если ключ увидел посторонний — выпусти новый, прежний сразу перестанет работать.</p>
<h2>Как устроен запрос</h2><p>Адрес один, метод POST. Меняются только действие p_action и данные p_data. Не больше 60 запросов в минуту на магазин.</p>
${api.actions.map(a => `<h2>${esc(a.title)}</h2><p>${esc(a.about)}</p><pre tabindex="0" aria-label="Пример запроса">${call(a)}</pre><p>Ответ:</p><pre tabindex="0" aria-label="Пример ответа">${json(a.answer)}</pre>`).join('\n')}
<h2>Чего по ключу сделать нельзя</h2><p>Отправить предложение покупателю, прочитать переписку и заказы. Это делаешь ты сам после входа в ГИММИ.</p>
<h2>Если пришла ошибка</h2><p>Текст ошибки — в поле message ответа.</p><dl>${api.errors.map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d)}</dd>`).join('')}</dl>
<a href="../seller/">Далее · Как работать продавцу →</a></article>` });
}
/* Новый аудит, п. 513: «Проверить сообщение» — открытая страница с проверкой текста на признаки обмана. Правила чата ГИММИ
   вставляются в страницу как данные (docs-src/safety-rules.json — копия правил базы, сверяет safety_v151_dbtest.mjs);
   проверяет safety-v151.js на устройстве человека, текст никуда не уходит (check-message-v164.js). */
function checkPage() {
  const rules = JSON.parse(readFileSync(join(ROOT, 'docs-src/safety-rules.json'), 'utf8')), title = 'Проверить сообщение';
  const signs = [...new Set(rules.rules.filter(r => r.severity === 'high').map(r => r.title))];
  return page({ path: 'guide/check/', depth: 2, title: title + ': похоже ли оно на обман | ГИММИ', description: 'Вставь сообщение от продавца или покупателя с любого сайта — покажем признаки обмана: поддельные ссылки на доставку, предоплату, коды из SMS. Текст никуда не отправляется.',
    ld: { '@type': 'WebApplication', name: title, applicationCategory: 'SecurityApplication', operatingSystem: 'Any', offers: { '@type': 'Offer', price: 0, priceCurrency: 'RUB' }, url: SITE + 'guide/check/' },
    body: `<p class="crumbs"><a href="../">Справочник</a> › ${title}</p><article class="guide check"><h1>${title}</h1>
<p>Прислали странное сообщение на доске объявлений, в мессенджере или по почте? Вставь его сюда — покажем, похоже ли оно на обман.</p>
<form id="checkForm"><label for="checkText">Текст сообщения</label><textarea id="checkText" rows="7" maxlength="6000" placeholder="Например: Оформил доставку, оплатите по ссылке…"></textarea>
<p class="hint">Текст никуда не отправляется: проверка идёт на твоём устройстве.</p>
<div class="actions"><button class="btn" type="submit">Проверить</button><button class="btn ghost" type="button" id="checkClear">Очистить</button></div></form>
<section id="checkResult" class="check-result" tabindex="-1" role="status" hidden></section>
<h2>Что мы ищем</h2><ul class="check-signs">${signs.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
<h2>Если уже перевёл деньги или назвал код</h2><p>Сразу позвони в банк по номеру на карте и попроси заблокировать её. Смени пароли. Сохрани переписку и подай заявление в полицию.</p>
<h2>Как покупать спокойнее</h2><p>На ГИММИ ты пишешь, что хочешь купить, а продавцы сами предлагают цену. Сайт не принимает оплату, а в переписке такие сообщения помечаются сразу. <a href="../../">Написать желание</a></p>
<a href="../safe/">Далее · Как безопасно договориться о покупке →</a></article>
<template id="checkRules">${esc(JSON.stringify(rules))}</template>${['safety-v151.js', 'check-message-v164.js'].map(file => `<script src="../../${file}"></script>`).join('')}` });
}
/* SEO-004: четыре статьи дописаны по делу — примеры, вопросы, ошибки. Заголовок страницы — вопросом, как его задаёт человек. */
const MORE = JSON.parse(readFileSync(join(ROOT, 'docs-src/guide-more.json'), 'utf8'));
for (const [id, m] of Object.entries(MORE)) if (!guides.some(g => g[0] === id) || !/\?$/.test(m.ask) || !/^\d{4}-\d{2}-\d{2}$/.test(m.updated) || m.sections.some(([h, p]) => !h || !p.length)) throw Error('Проверь дополнение статьи ' + id);
const moreBody = m => m.sections.map(([h, points]) => `<h2>${esc(h)}</h2><ul>${points.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`).join('') +
  `<h2>Коротко о частых вопросах</h2><dl>${m.faq.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join('')}</dl>`;
const cards = guides.concat([['shop-api', 'Как подключить магазин', 'Передавай товары и остатки со своего сайта'], ['check', 'Проверить сообщение', 'Похоже ли оно на обман: вставь текст и узнай']], editorial.map(a => [a.id, a.title, a.summary])).map(([id,title,summary])=>`<li><a href="./${id}/"><b>${esc(title)}</b><span>${esc(summary)}</span></a></li>`).join('');
files.set('guide/index.html',page({path:'guide/',depth:1,title:'Справочник покупателя и продавца | ГИММИ',description:'Как опубликовать желание, сравнить ответы, оформить закупку и проверить условия сделки.',body:`<h1>Справочник ГИММИ</h1><ul class="list">${cards}</ul>`}));
for(const [i,[id,title,summary,...steps]] of guides.entries()){
  if(!/^[a-z]+(-[a-z]+)*$/.test(id)||steps.length<3||files.has('guide/'+id+'/index.html'))throw Error('Проверь статью '+id);
  const published=steps.length===4?steps.pop():'2026-12-15';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(published)||!Number.isFinite(Date.parse(published)))throw Error('Проверь дату публикации');
  const path='guide/'+id+'/',next=guides[(i+1)%guides.length],more=MORE[id],head=more?.ask||title;
  files.set(path+'index.html',page({path,depth:2,title:/ГИММИ/.test(head)?head:head+' | ГИММИ',description:GUIDE_ABOUT[id]||cut(summary+'. '+steps[0],160),
   ld:{'@type':'Article',headline:head,datePublished:published,...(more?{dateModified:more.updated}:{}),author:{'@type':'Organization',name:'ГИММИ'},url:SITE+path},
   body:`<p class="crumbs"><a href="../">Справочник</a> › ${esc(title)}</p><article class="guide"><h1>${esc(head)}</h1><time datetime="${more?.updated||published}">${more?'Дополнено ':''}${new Date(more?.updated||published).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})}</time><h2>${esc(summary)}</h2>${steps.map(t=>'<p>'+esc(t)+'</p>').join('')}${more?moreBody(more):''}${id==='safe'?'<p><a href="../check/">Проверить сообщение: похоже ли оно на обман</a></p>':''}<a href="../${next[0]}/">Далее · ${esc(next[1])} →</a>${editorialRelated(id)}</article>`}));
}
files.set('guide/shop-api/index.html', shopApiPage());
files.set('guide/check/index.html', checkPage());
for (const a of editorial) files.set('guide/' + a.id + '/index.html', editorialPage(a));
const cityLinks=[], cityIndex = new Set(), cityHistory = new Map(), CITY_HISTORY='category/city/pages.json';
const today = new Date().toISOString().slice(0,10);
const cutoff = new Date(Date.parse(today+'T00:00:00Z')-30*86400000).toISOString().slice(0,10);
const cityBase = name => 'category/city/'+slugCut(slug(name))+'/';
const cityPath = (name,c) => cityBase(name)+(c?slug(c.name)+'/':'');
const cardSet = rows => rows.map(w=>w.id).sort().join(',');
const enough = rows => new Set(rows.map(r=>r.title.trim().toLowerCase())).size>=5;
const previous = new Map();
/* П. 983: запоминаем только адрес и последнее подтверждение порога — не заголовки
   или номера желаний. На следующем выпуске Pages берёт журнал с прежнего сайта. */
if (!WITHHOLD && wishes.length) {
  let records = [];
  if (existsSync(join(OUT,CITY_HISTORY))) records=JSON.parse(readFileSync(join(OUT,CITY_HISTORY),'utf8'));
  else if (!SAMPLE) {
    const r=await fetch(SITE+CITY_HISTORY,{signal:AbortSignal.timeout(10000),cache:'no-store'});
    if (r.ok) records=await r.json(); else if(r.status!==404) throw Error('Журнал адресов городов недоступен: HTTP '+r.status);
  }
  if(!Array.isArray(records)||records.length>20000)throw Error('Неверный журнал адресов городов');
  for(const entry of records){
    const c=entry?.category?TREE.find(x=>x.name===entry.category):null;
    if(typeof entry?.city!=='string'||entry.city.length<2||entry.city.length>60||entry.category&&!c||
      !/^\d{4}-\d{2}-\d{2}$/.test(entry.lastReady||'')||entry.lastReady>today||
      entry.path!==cityPath(entry.city,c)||!/^category\/city\/[a-z0-9-]+\/(?:[a-z0-9-]+\/)?$/.test(entry.path))throw Error('Неверная запись адреса города');
    if(entry.lastReady>=cutoff)previous.set(entry.path,entry);
  }
}
const seoRpc=jobsAvailable()?jobsRpc():null;
let noPassWarning=false;
/* Пп. 951/957: запрос только к задаче GitHub, по точному набору карточек.
   Не подтверждённый ответ — сначала повтор, потом прежний сайт остаётся нетронут. */
async function cityReady(rows,key) {
 if (SAMPLE) return rows.every(w=>w.seo_city_ready!==false&&typeof w.seo_author_test==='string')&&new Set(rows.map(w=>w.seo_author_test)).size>=3;
 if (!seoRpc) {
   if(!noPassWarning){console.warn('::warning::Нет пропуска GitHub для проверки авторов: новые страницы городов не собираются.');noPassWarning=true;}
   if(previous.size)throw Error('Нельзя удалить ранее собранные страницы без проверки авторов');
   return false;
 }
 let last;
 for(let attempt=0;attempt<2;attempt++){
   try{
     const answer=await seoRpc('gimmi_seo_page_ready',{p_ids:rows.map(w=>w.id)});
     if(typeof answer!=='boolean')throw Error('ответ не является да/нет');
     return answer;
   }catch(e){last=e;console.warn('::warning::Не подтверждён порог авторов для '+key+' (попытка '+(attempt+1)+'): '+brief(e));}
 }
 throw Error('Проверка порога авторов не завершилась; прежний сайт не меняется: '+brief(last));
}
const byCity=new Map(); for(const w of wishes){const key=cityKey(w.city); byCity.set(key,[...(byCity.get(key)||[]),w]);}
for(const [key,local] of byCity){
 const city=commonest(local.map(w=>w.city)), name=slugCut(slug(city)), base=cityBase(city);
 if(!name)continue;
 if(files.has(base+'index.html')){warnings.push(`Страница города не собрана: адрес ${base} уже занят другим городом (желаний: ${local.length})`);continue}
 const planned=[];
 for(const c of [...TREE.filter(x=>!['Работа','Другое'].includes(x.name)),null]){
   const rows=c?local.filter(w=>parentOf(w.category)===c):local;
   if(!rows.length)continue;
   const path=cityPath(city,c),prior=previous.get(path);
   const ready=enough(rows)&&await cityReady(rows,key+(c?' / '+c.name:''));
   const keep=prior&&cityKey(prior.city)===key;
   if(!ready&&!keep)continue;
   const entry={path,city,category:c?c.name:null,lastReady:ready?today:prior.lastReady};
   cityHistory.set(path,entry);planned.push({c,rows,path,ready});
 }
 if(!planned.length)continue;
 const sections=planned.filter(x=>x.c);
 const links=sections.map(x=>'<li><a href="./'+slug(x.c.name)+'/">'+esc(x.c.name)+'</a></li>');
 for(const {c,rows,path,ready} of planned){
   const up=c?'../../../../':'../../../';
   const label=c?(key==='екатеринбург'?c.name+' в Екатеринбурге: '+section(c)[0]:c.name+' — '+city):(rows.every(w=>wording(w)===GOODS)?'Что хотят купить · ':'Что ищут · ')+city;
   // Если город и раздел имеют один набор карточек, предпочтителен раздел + город.
   const duplicate=!c&&sections.some(x=>x.ready&&cardSet(x.rows)===cardSet(rows));
   const index=ready&&!duplicate;
   const description=ready?'Открытые желания покупателей · '+(c?c.name+' · ':'')+city+'. '+rows.slice(0,3).map(w=>w.title).join(', ')+'.':'Смотри актуальные желания в каталоге ГИММИ.';
   const listing=ready?`<ul class="list">${rows.map(w=>wishCard(w,up)).join('')}</ul>`:`<div class="empty">Актуальные желания этого города доступны в каталоге.</div>`;
   const catalog=`${feed(up,c)}&amp;city=${encodeURIComponent(city)}`;
   const homeLink=files.has(base+'index.html')||planned.some(x=>!x.c)?'<a href="../">'+esc(city)+'</a>':esc(city);
   files.set(path+'index.html',page({path,depth:c?4:3,title:label+' | ГИММИ',description,noindex:!index,
     ...(ready?{ld:collection(rows)}:{}),body:`<p class="crumbs"><a href="${up}category/">Каталог</a> › ${c?homeLink+' › '+esc(c.name):esc(city)}</p><h1>${esc(label)}</h1>${c?'':'<ul class="cats">'+links.join('')+'</ul>'}${listing}<div class="actions"><a class="btn" href="${catalog}">Смотреть желания в каталоге</a><a class="btn ghost" href="${up}">Написать, что хочу купить</a><a class="btn ghost" href="${up}prodavcam/">${c&&!section(c)[0].includes('купить')?'Предложить свой вариант':'Предложить товар местным покупателям'}</a></div>`}));
   if(index)cityIndex.add(path);
 }
 if(planned.some(x=>!x.c))cityLinks.push('<li><a href="../'+base+'">'+esc(city)+'</a></li>');
}
files.set(CITY_HISTORY,JSON.stringify([...cityHistory.values()].sort((a,b)=>a.path.localeCompare(b.path)))+'\n');
const categoryIndexable = c => new Set(wishes.filter(w=>parentOf(w.category)===c).map(w=>cityKey(w.city))).size>=2;
const sellerTitle='Найди покупателей, которые уже хотят купить твой товар';
files.set('prodavcam/index.html',page({path:'prodavcam/',depth:1,title:sellerTitle+' | ГИММИ',description:'Узнай, что ищут в твоём городе. Выбери покупателя, предложи цену и согласуй условия в чате ГИММИ.',image:SITE+'prodavcam/cover.png',body:`
<p class="crumbs"><a href="../">ГИММИ</a> › Продавцам</p><h1>${sellerTitle}</h1>
<p class="lead">Покупатель описывает задачу, город и бюджет. Ты выбираешь подходящие желания и отвечаешь конкретным предложением.</p>
<div class="actions"><a class="btn" href="../?joinSeller=1#prodavcam">Выбрать, что продаю</a><a class="btn ghost" href="../#prodavcam">Актуальные желания</a></div>
<h2>Как начать</h2><ol class="steps"><li><b>Выбери спрос</b><span>Смотри город, сроки и требования в каталоге.</span></li><li><b>Назови цену</b><span>Опиши комплектацию, наличие, стоимость и срок доставки.</span></li><li><b>Обсуди детали</b><span>Покупатель сравнит ответы. Согласуй условия в чате.</span></li></ol>
<h2>Что ищут сейчас</h2>${wishes.length?'<ul class="list">'+wishes.slice(0,4).map(w=>wishCard(w,'../')).join('')+'</ul>':`<p>Желания покупателей — <a href="${feed('../')}">в каталоге ГИММИ</a>.</p>`}
<h2>Рабочее место продавца</h2><p>Радар помогает находить запросы, карта спроса показывает интерес по городам и категориям. В кабинете доступны переписка, предложения и статистика. <a href="../guide/tools/">Обзор инструментов</a></p>
<h2>Условия</h2><p>Регистрация и отправка предложений бесплатны. Комиссии с продажи нет. Платные услуги площадка сейчас не предлагает.</p>
<h2>Частые вопросы</h2><details><summary>Нужен второй аккаунт?</summary><p>Нет. В профиле выбери режим продавца.</p></details><details><summary>Можно предложить замену?</summary><p>Проверь пожелания покупателя и явно отметь отличия. <a href="../guide/offer/">Как описать вариант</a></p></details><details><summary>Кто выбирает предложение?</summary><p>Покупатель. Отправка ответа сама по себе не означает согласия на сделку.</p></details>`}));
// 164.3.58 (п. 010): обложка «Продавцам» — фирменная, по шаблону «Бизнесу» (рисует scripts/covers-v164.mjs).
files.set('prodavcam/cover.png',readFileSync('icon/og-prodavcam.png'));

for (const c of TREE) files.set(catPath(c) + 'index.html', categoryPage(c, wishes, !categoryIndexable(c)));
/* SEO-003: оглавление разделов — в поиске и карте сайта, только пока туда открыт хотя бы один раздел или город. */
const catalogOpen = TREE.some(c => categoryIndexable(c) || sectionText(c)) || cityIndex.size > 0;
files.set('category/index.html', categoryIndex(wishes, catalogOpen));
files.set('biznesu/index.html', businessPage());
/* Документы берутся из docs-src/docs.json — новый документ попадает в карту сайта сам, с датой редакции. */
const DOCS = JSON.parse(readFileSync(join(ROOT, 'docs-src/docs.json'), 'utf8')).docs.filter(d => existsSync(join(ROOT, d.slug + '.html')) && !/^Проект/.test(d.revisionText || ''));
const DOC_DATE = new Map(DOCS.map(d => [d.slug + '.html', d.revision]));
DOC_DATE.set('docs.html', DOCS.map(d => d.revision).sort().pop());
const STATIC = ['', 'prodavcam/', 'biznesu/', 'docs.html', ...DOCS.map(d => d.slug + '.html'), ...(catalogOpen ? ['category/'] : [])];
/* SEO-006: дата статьи — когда её правили; у желания — когда его изменили (поле updated_at база пока не отдаёт, тогда даты нет). */
const GUIDE_DATE = new Map([...Object.entries(MORE).map(([id, m]) => [`guide/${id}/`, m.updated]), ...editorial.map(a => [`guide/${a.id}/`, a.reviewed])]);
const lastmod = date => date ? `<lastmod>${String(date).slice(0, 10)}</lastmod>` : '';
files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...STATIC.map(p => `  <url><loc>${SITE}${p}</loc>${DOC_DATE.get(p) ? `<lastmod>${DOC_DATE.get(p)}</lastmod>` : ''}</url>`), ...[...files.keys()].filter(f=>/^guide\/.*index\.html$/.test(f) && (editorialIndex || !editorialIds.has(f.split('/')[1])) || f.startsWith('category/city/')&&cityIndex.has(f.replace(/index\.html$/,''))).map(f=>f.replace(/index\.html$/,'')).map(f=>`  <url><loc>${SITE}${f}</loc>${lastmod(GUIDE_DATE.get(f))}</url>`), ...TREE.filter(c => categoryIndexable(c) || sectionText(c)).map(c => `  <url><loc>${SITE}${catPath(c)}</loc></url>`), ...wishes.map(w => `  <url><loc>${SITE}${wishPath(w)}</loc>${lastmod(w.updated_at)}</url>`)].join('\n')}\n</urlset>\n`);

/* п. 565: что пропущено — в журнал; в GitHub ещё и в выходные значения шага: по ним задача «Желания без страницы» сообщает владельцу. */
const many = tooMany(skipped.length, loaded.length);
for (const text of warnings) console.log('::warning::' + text);
if (many) console.log(`::error::Без страницы для поиска осталось ${skipped.length} из ${loaded.length} желаний — это много. Сайт обновлён, но причину нужно найти: список выше.`);
if (process.env.GITHUB_OUTPUT && !CHECK) appendFileSync(process.env.GITHUB_OUTPUT, `skipped=${skipped.length}\ntotal=${loaded.length}\nmany=${many}\n`);
if (process.env.GITHUB_STEP_SUMMARY && warnings.length && !CHECK) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Страницы желаний: предупреждения (${warnings.length})\n\n${warnings.map(t => '- ' + t).join('\n')}\n`);

/* Что лежит сейчас: страницы закрытых и скрытых желаний удаляются. */
const walk = dir => existsSync(join(OUT, dir)) ? readdirSync(join(OUT, dir), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name]) : [];
const existing = [...walk('wish'), ...walk('category'),...walk('guide')];
const stale = existing.filter(f => !files.has(f));
const changed = [...files].filter(([f, text]) => !existsSync(join(OUT, f)) || !readFileSync(join(OUT,f)).equals(Buffer.from(text))).map(([f]) => f);
if (CHECK) { if (stale.length || changed.length) { console.error(`Страницы устарели: изменить ${changed.length}, удалить ${stale.length}`); process.exit(1); } console.log('Страницы актуальны'); process.exit(0); }
for (const f of stale) rmSync(join(OUT, f));
for (const f of changed) { mkdirSync(dirname(join(OUT, f)), { recursive: true }); writeFileSync(join(OUT, f), files.get(f)); }
for (const dir of ['wish', 'category']) for (const e of existsSync(join(OUT, dir)) ? readdirSync(join(OUT, dir), { withFileTypes: true }) : []) if (e.isDirectory() && !readdirSync(join(OUT, dir, e.name)).length) rmSync(join(OUT, dir, e.name), { recursive: true });
console.log(`Желаний: ${wishes.length}${skipped.length ? `, без страницы: ${skipped.length}` : ''}, категорий: ${TREE.length}; записано файлов: ${changed.length}, удалено: ${stale.length}`);
