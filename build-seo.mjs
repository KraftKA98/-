// Гимми 140 — публичные страницы для поисковиков и превью в мессенджерах.
//   node build-seo.mjs            — собрать wish/<id>/index.html, category/<имя>/index.html и sitemap.xml
//   node build-seo.mjs --check    — ничего не писать; код 1, если страницы устарели
// Берутся только открытые, не скрытые и не истёкшие желания — те же, что видит любой посетитель в ленте
// (публичный ключ из config.js, правила доступа базы те же). Телефоны, авторы и переписка на страницы не попадают.
// Страницы без дат сборки: если желания не менялись, повторный запуск не меняет ни одного файла.
// Запускается по расписанию раз в 20 минут: .github/workflows/gimmi-seo-pages-v140.yml
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = dirname(fileURLToPath(import.meta.url));
/* Адрес сайта. При переезде на свой домен меняется только эта строка (и og:url в index.src.html). */
const SITE = 'https://kraftka98.github.io/-/';
const CHECK = process.argv.includes('--check');
const LIMIT = 5000;

const sandbox = { window: {} }; vm.runInNewContext(readFileSync(join(ROOT, 'config.js'), 'utf8'), sandbox);
const { supabaseUrl, supabaseKey } = sandbox.window.HOCHU_CONFIG;
const catBox = {}; vm.runInNewContext(readFileSync(join(ROOT, 'categories.js'), 'utf8') + '\n;globalThis.__tree = categoryTree;', catBox);
const TREE = catBox.__tree.map(([icon, name, subs]) => ({ icon, name, subs: [...subs] }));

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const TR = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'c',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya' };
const slug = s => String(s).toLowerCase().replace(/[а-яё]/g, c => TR[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const rub = n => Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' ') + ' ₽';
const cut = (s, n) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
const photo = path => supabaseUrl.replace(/\/$/, '') + '/storage/v1/object/public/hochu-request-images/' + String(path).split('/').map(encodeURIComponent).join('/');
const parentOf = name => TREE.find(c => c.name === name || c.subs.includes(name)) || TREE.find(c => c.name === 'Другое');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/* Описание желания: строки «Поле: значение» становятся таблицей, свободный текст — абзацем. Служебные строки не показываем. */
const HIDDEN = /^(Дата выбора срока|Единица цены|Цена за единицу|Количество единиц|Бюджет указан)/i;
const PRIVATE = /@|https?:|www\.|\d[\d\s()+-]{8,}\d/;
function describe(text) {
  const facts = [], free = [];
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const line = raw.trim(); if (!line || HIDDEN.test(line) || PRIVATE.test(line)) continue;
    const m = line.match(/^([А-ЯЁA-Z][^:]{1,40}):\s*(.+)$/);
    if (m) facts.push([m[1], m[2]]); else free.push(line);
  }
  return { facts, free: free.join('\n') };
}

const LOGO = readFileSync(join(ROOT, 'icon/logo.svg'), 'utf8').replace(/<svg /, '<svg role="img" aria-label="Гимми" ');
function page({ path, depth, title, description, image, body, ld, noindex }) {
  const up = '../'.repeat(depth), url = SITE + path;
  return `<!doctype html><!-- Собрано build-seo.mjs. Не править вручную. --><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#f4f1e8"><title>${esc(title)}</title><meta name="description" content="${esc(description)}">${noindex ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${esc(url)}"><link rel="icon" href="${up}icon/favicon.svg" type="image/svg+xml"><link rel="icon" href="${up}icon/icon-192.png" sizes="192x192"><link rel="apple-touch-icon" href="${up}icon/icon-180.png"><meta property="og:type" content="website"><meta property="og:site_name" content="Гимми"><meta property="og:locale" content="ru_RU"><meta property="og:url" content="${esc(url)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${esc(image || SITE + 'icon/og-image.png')}"><meta name="twitter:card" content="summary_large_image"><link rel="stylesheet" href="${up}seo.css">${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}</head><body><header class="top"><a class="logo" href="${up}" aria-label="Гимми — на главную">${LOGO}</a><a class="open" href="${up}">Открыть Гимми →</a></header><main>${body}</main><footer><p>Гимми — маркетплейс желаний: покупатель пишет, что хочет купить, продавцы предлагают варианты и цену.</p><p><a href="${up}">Главная</a> · <a href="${up}prodavcam/">Продавцам</a> · <a href="${up}docs.html">Документы и правила</a></p></footer></body></html>\n`;
}
const catPath = c => `category/${slug(c.name)}/`;
const wishPath = w => `wish/${w.id}/`;
/* Корпоративные заказы (Гимми 145): обычные желания с пометкой. Наружу — только количество и срок. */
const corpMark = w => w.corp ? `<span class="corp">🏢 Корпоративный заказ · ${Number(w.corp.quantity).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' ')} шт.</span>` : '';
const wishCard = (w, up) => `<li><a href="${up}${wishPath(w)}">${corpMark(w)}<b>${esc(w.title)}</b><span>${esc(w.city)} · ${esc(w.category)}</span><strong>до ${esc(rub(w.budget))}</strong></a></li>`;

function wishPage(w) {
  const cat = parentOf(w.category), d = describe(w.description), img = Array.isArray(w.image_paths) && w.image_paths[0] ? photo(w.image_paths[0]) : null;
  const until = w.expires_at ? new Date(w.expires_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow' }) : null;
  const n = Number(w.quantity) > 1 ? Number(w.quantity) : 0;
  const title = cut(`${w.title} — хочу купить, ${w.city}, до ${rub(w.budget)} | Гимми`, 110);
  const description = cut(`Покупатель ищет: ${w.title}. ${w.city}, бюджет до ${rub(w.budget)}. ${d.facts.map(([k, v]) => `${k}: ${v}`).join('. ')} Предложите свой вариант и цену на Гимми.`, 250);
  const app = `../../?wish=${w.id}`;
  const body = `<p class="crumbs"><a href="../../">Гимми</a> › <a href="../../${catPath(cat)}">${esc(cat.name)}</a>${cat.name !== w.category ? ' › ' + esc(w.category) : ''}</p>
<article class="card wish">${img ? `<img class="photo" src="${esc(img)}" alt="${esc(w.title)}" loading="lazy">` : ''}<div>${corpMark(w)}<h1>${esc(w.title)}</h1><p class="price">до ${esc(rub(w.budget))}<small>бюджет покупателя${n ? ` за ${n} шт.` : ''}</small></p><ul class="meta"><li>${esc(w.city)}</li><li>${esc(w.category)}</li>${until ? `<li>актуально до ${esc(until)}</li>` : ''}${w.corp ? `<li>нужно к ${esc(new Date(w.corp.need_by + 'T00:00:00Z').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }))}</li>` : ''}</ul>${d.facts.length ? `<dl class="facts">${d.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}${d.free ? `<p class="text">${esc(d.free)}</p>` : ''}<div class="actions"><a class="btn" href="${app}">Предложить свой вариант</a><a class="btn ghost" href="${app}">Хочу такое же</a></div><p class="hint">Продаёте такое? Откройте желание в Гимми и отправьте покупателю цену и условия. Ищете то же самое — создайте своё желание в один шаг.</p></div></article>`;
  const ld = { '@context': 'https://schema.org', '@type': 'Demand', name: w.title, url: SITE + wishPath(w), areaServed: w.city, itemOffered: { '@type': 'Product', name: w.title, category: w.category, ...(img ? { image: img } : {}) }, priceSpecification: { '@type': 'PriceSpecification', maxPrice: Number(w.budget) || 0, priceCurrency: 'RUB' }, ...(w.expires_at ? { validThrough: w.expires_at } : {}) };
  return page({ path: wishPath(w), depth: 2, title, description, image: img, body, ld });
}
function categoryPage(c, wishes) {
  const mine = wishes.filter(w => parentOf(w.category) === c);
  const title = `${c.name}: что хотят купить — желания покупателей | Гимми`;
  const description = cut(`${c.name}: ${mine.length ? `сейчас покупатели ищут — ${mine.slice(0, 4).map(w => w.title).join(', ')}.` : 'опубликуйте желание — продавцы сами предложат варианты и цену.'} ${c.subs.slice(0, 6).join(', ')}.`, 250);
  const body = `<p class="crumbs"><a href="../../">Гимми</a> › Категории</p><h1>${esc(c.name)}: что хотят купить</h1><p class="lead">Здесь покупатели пишут, что им нужно и сколько они готовы заплатить. Продавцы отвечают своими вариантами и ценой.</p>
${mine.length ? `<ul class="list">${mine.map(w => wishCard(w, '../../')).join('')}</ul>` : `<div class="empty">В этой категории пока нет открытых желаний. Опубликуйте своё — продавцы увидят его первым.</div>`}
<div class="actions"><a class="btn" href="../../">Написать, что хочу купить</a><a class="btn ghost" href="../../prodavcam/">Я продавец</a></div>
${c.subs.length ? `<h2>Что входит в категорию</h2><p class="lead">${esc(c.subs.join(' · '))}</p>` : ''}
<h2>Другие категории</h2><ul class="cats">${TREE.filter(x => x !== c).map(x => `<li><a href="../../${catPath(x)}">${esc(x.name)}</a></li>`).join('')}</ul>`;
  return page({ path: catPath(c), depth: 2, title, description, body });
}
function categoryIndex(wishes) {
  const body = `<p class="crumbs"><a href="../">Гимми</a> › Категории</p><h1>Категории желаний</h1><p class="lead">Выберите раздел и посмотрите, что сейчас хотят купить.</p><ul class="cats">${TREE.map(c => `<li><a href="../${catPath(c)}">${esc(c.name)}${wishes.some(w => parentOf(w.category) === c) ? ' · ' + wishes.filter(w => parentOf(w.category) === c).length : ''}</a></li>`).join('')}</ul>${wishes.length ? `<h2>Свежие желания</h2><ul class="list">${wishes.slice(0, 60).map(w => wishCard(w, '../')).join('')}</ul>` : ''}`;
  return page({ path: 'category/', depth: 1, title: 'Категории желаний — что хотят купить | Гимми', description: 'Все категории маркетплейса желаний Гимми: электроника, авто, услуги, недвижимость и другие. Покупатели пишут, что хотят купить, продавцы предлагают цену.', body });
}

async function load() {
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
  return rows.filter(w => UUID.test(w.id) && String(w.title || '').trim() && String(w.city || '').trim()).map(w => marks.has(w.id) ? { ...w, corp: marks.get(w.id) } : w);
}

/* Лендинг для компаний: biznesu/. Кнопка ведёт в форму желания с включённым «Покупаю для компании». */
function businessPage() {
  const go = '../?business=1';
  const what = [['🎁', 'Подарки сотрудникам', 'Наборы к Новому году, 23 Февраля и 8 Марта, детские подарки'], ['👕', 'Мерч с логотипом', 'Футболки, худи, кружки, ежедневники, ручки'], ['🗂️', 'Канцелярия', 'Бумага, папки, расходники для офиса'], ['💻', 'Техника для офиса', 'Ноутбуки, мониторы, принтеры, телефоны'], ['🍽️', 'Кейтеринг', 'Фуршеты, кофе-брейки, обеды в офис'], ['🧰', 'Услуги', 'Уборка, ремонт, перевозки, полиграфия']];
  const body = `<p class="crumbs"><a href="../">Гимми</a> › Для бизнеса</p><h1>Закупки для компании: опишите задачу — поставщики предложат цены</h1><p class="lead">Гимми — маркетплейс наоборот. Вы не обзваниваете поставщиков и не собираете коммерческие предложения по почте: публикуете заказ, а продавцы сами присылают цену за штуку, сроки и условия по документам. Размещение бесплатное.</p>
<div class="actions"><a class="btn" href="${go}">Разместить заказ</a></div>
<h2>Как это работает</h2><ol class="steps"><li><b>Опишите заказ</b><span>Что нужно, сколько штук, бюджет за штуку или на весь заказ и к какой дате. Приложите техзадание и логотип.</span></li><li><b>Получите предложения</b><span>Поставщики отвечают ценой за штуку, сроком изготовления и доставки, пишут, работают ли с НДС и нанесут ли логотип.</span></li><li><b>Сравните и выберите</b><span>Все предложения — в одной таблице: итог, НДС, срок, образец, рейтинг продавца. Таблицу можно скачать и отправить руководителю.</span></li></ol>
<h2>Что можно заказать</h2><ul class="what">${what.map(([i, t, d]) => `<li><span aria-hidden="true">${i}</span><b>${t}</b><small>${d}</small></li>`).join('')}</ul>
<h2>Документы и НДС</h2><p class="lead">В заказе вы отмечаете, что нужен счёт, закрывающие документы (УПД) и цена с НДС или без. Поставщик в ответе указывает, с НДС его цена или нет. ИНН и контактное лицо вашей компании видят только поставщики, которые откликнулись; название компании можно скрыть до отклика.</p><p class="hint">Гимми не является стороной сделки и не принимает оплату за товар: договор, счёт и закрывающие документы оформляют напрямую покупатель и поставщик.</p>
<div class="actions"><a class="btn" href="${go}">Разместить заказ</a><a class="btn ghost" href="../prodavcam/">Я поставщик</a></div>`;
  return page({ path: 'biznesu/', depth: 1, title: 'Закупки для бизнеса: подарки сотрудникам, мерч, техника — поставщики предложат цены | Гимми', description: 'Опишите заказ для компании: количество, бюджет, срок, счёт и НДС. Поставщики сами пришлют цены за штуку и сроки. Сравнение предложений в одной таблице. Размещение бесплатное.', image: SITE + 'icon/og-biznesu.png', body });
}

const wishes = await load();
const files = new Map();
for (const w of wishes) files.set(wishPath(w) + 'index.html', wishPage(w));
for (const c of TREE) files.set(catPath(c) + 'index.html', categoryPage(c, wishes));
files.set('category/index.html', categoryIndex(wishes));
files.set('biznesu/index.html', businessPage());
const STATIC = ['', 'prodavcam/', 'biznesu/', 'docs.html', 'terms.html', 'posting-rules.html', 'prohibited.html', 'rules.html', 'privacy.html', 'consent.html', 'category/'];
files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...STATIC.map(p => `  <url><loc>${SITE}${p}</loc></url>`), ...TREE.map(c => `  <url><loc>${SITE}${catPath(c)}</loc></url>`), ...wishes.map(w => `  <url><loc>${SITE}${wishPath(w)}</loc><lastmod>${String(w.created_at).slice(0, 10)}</lastmod></url>`)].join('\n')}\n</urlset>\n`);

/* Что лежит сейчас: страницы закрытых и скрытых желаний удаляются. */
const walk = dir => existsSync(join(ROOT, dir)) ? readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name]) : [];
const existing = [...walk('wish'), ...walk('category')];
const stale = existing.filter(f => !files.has(f));
const changed = [...files].filter(([f, text]) => !existsSync(join(ROOT, f)) || readFileSync(join(ROOT, f), 'utf8') !== text).map(([f]) => f);
if (CHECK) { if (stale.length || changed.length) { console.error(`Страницы устарели: изменить ${changed.length}, удалить ${stale.length}`); process.exit(1); } console.log('Страницы актуальны'); process.exit(0); }
for (const f of stale) rmSync(join(ROOT, f));
for (const f of changed) { mkdirSync(dirname(join(ROOT, f)), { recursive: true }); writeFileSync(join(ROOT, f), files.get(f)); }
for (const dir of ['wish', 'category']) for (const e of existsSync(join(ROOT, dir)) ? readdirSync(join(ROOT, dir), { withFileTypes: true }) : []) if (e.isDirectory() && !readdirSync(join(ROOT, dir, e.name)).length) rmSync(join(ROOT, dir, e.name), { recursive: true });
console.log(`Желаний: ${wishes.length}, категорий: ${TREE.length}; записано файлов: ${changed.length}, удалено: ${stale.length}`);
