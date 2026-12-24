import {cover} from './scripts/preview.mjs';
// Гимми 140 — публичные страницы для поисковиков и превью в мессенджерах.
//   node build-seo.mjs            — собрать wish/<id>/index.html, wish/pages.json, open/index.html, category/<имя>/index.html и sitemap.xml
//   node build-seo.mjs --check    — ничего не писать; код 1, если страницы устарели
// Берутся только открытые, не скрытые и не истёкшие желания — те же, что видит любой посетитель в ленте
// (публичный ключ из config.js, правила доступа базы те же). Телефоны, авторы и переписка на страницы не попадают.
// Страницы без дат сборки: если желания не менялись, повторный запуск не меняет ни одного файла.
// Запускается по расписанию раз в 20 минут: .github/workflows/gimmi-seo-pages-v140.yml
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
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

const sandbox = { window: {} }; vm.runInNewContext(readFileSync(join(ROOT, 'config.js'), 'utf8'), sandbox);
const { supabaseUrl, supabaseKey } = sandbox.window.HOCHU_CONFIG;
const catBox = {}; vm.runInNewContext(readFileSync(join(ROOT, 'categories.js'), 'utf8') + '\n;globalThis.__tree = categoryTree;', catBox);
const TREE = catBox.__tree.map(([icon, name, subs]) => ({ icon, name, subs: [...subs] }));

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

const LOGO = readFileSync(join(ROOT, 'icon/logo.svg'), 'utf8').replace(/<svg /, '<svg role="img" aria-label="ГИММИ" ');
function page({ path, depth, title, description, image, body, ld, noindex }) {
  const up = '../'.repeat(depth), url = SITE + path;
  const crumbs=[{name:'ГИММИ',item:SITE}];
  if(depth>1)crumbs.push(path.startsWith('guide/')?{name:'Справочник',item:SITE+'guide/'}:{name:'Категории',item:SITE+'category/'});
  crumbs.push({name:title.split('|')[0].trim(),item:url});
  const schema={'@context':'https://schema.org','@graph':[
    {'@type':'WebPage',name:title,url,description},
    {'@type':'BreadcrumbList',itemListElement:crumbs.map((c,i)=>({'@type':'ListItem',position:i+1,...c}))},
    ...(ld?[ld]:[])
  ]};
  return `<!doctype html><!-- Собрано build-seo.mjs. Не править вручную. --><html lang="ru"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${STATIC_CSP}"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#f4f1e8"><title>${esc(title)}</title><meta name="description" content="${esc(description)}">${noindex ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${esc(url)}"><link rel="icon" href="${up}icon/favicon.svg" type="image/svg+xml"><link rel="icon" href="${up}icon/icon-192.png" sizes="192x192"><link rel="apple-touch-icon" href="${up}icon/icon-180.png"><meta property="og:type" content="website"><meta property="og:site_name" content="ГИММИ"><meta property="og:locale" content="ru_RU"><meta property="og:url" content="${esc(url)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${esc(image || SITE + 'icon/og-image.png')}"><meta name="twitter:card" content="summary_large_image"><link rel="stylesheet" href="${up}seo.css"><link rel="stylesheet" href="${up}brand-v164.css"><script src="${up}${THEME_JS}"></script>${schema ? `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>` : ''}</head><body><header class="top"><a class="logo" href="${up}" aria-label="ГИММИ — на главную">${LOGO}</a><a class="open" href="${up}">Открыть ГИММИ →</a><button type="button" class="theme-btn" data-theme-toggle aria-label="Тёмный экран" hidden></button></header><main>${body}</main><footer><p>ГИММИ — маркетплейс желаний: покупатель пишет, что хочет купить, продавцы предлагают варианты и цену.</p><p><a href="${up}">Главная</a> · <a href="${up}prodavcam/">Продавцам</a> · ${['prodavcam/', 'biznesu/'].includes(path) ? '<a href="../category/">Категории желаний</a> · ' : ''}<a href="${up}guide/">Справочник</a> · <a href="${up}docs.html">Документы и правила</a></p></footer></body></html>\n`;
}
const collection=rows=>({'@type':'CollectionPage',mainEntity:{'@type':'ItemList',itemListElement:rows.map((w,i)=>({'@type':'ListItem',position:i+1,url:SITE+wishPath(w),name:w.title}))}});
const catPath = c => `category/${slug(c.name)}/`;
const wishPath = w => `wish/${w.id}/`;
/* Корпоративные заказы (Гимми 145): обычные желания с пометкой. Наружу — только количество и срок. */
const corpMark = w => w.corp ? `<span class="corp">🏢 Корпоративный заказ · ${Number(w.corp.quantity).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' ')} шт.</span>` : '';
const wishCard = (w, up) => `<li><a href="${up}${wishPath(w)}">${corpMark(w)}<b>${esc(w.title)}</b><span>${esc(w.city)} · ${esc(w.category)}</span><strong>до ${esc(rub(w.budget))}</strong></a></li>`;

function wishPage(w) {
  const cat = parentOf(w.category), d = describe(w.description), img = null; /* CL2-LAW-10/12: на страницах для поисковиков фото желаний не показываются (Политика, разд. 2) */
  const until = w.expires_at ? new Date(w.expires_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow' }) : null;
  const n = Number(w.quantity) > 1 ? Number(w.quantity) : 0;
  const title = cut(`${w.title} — хочу купить, ${w.city}, до ${rub(w.budget)} | ГИММИ`, 110);
  const description = cut(`Покупатель ищет: ${w.title}. ${w.city}, бюджет до ${rub(w.budget)}. ${d.facts.map(([k, v]) => `${k}: ${v}`).join('. ')} Предложи свой вариант и цену на ГИММИ.`, 250);
  const app = `../../?wish=${w.id}`;
  const body = `<p class="crumbs"><a href="../../">ГИММИ</a> › <a href="../../${catPath(cat)}">${esc(cat.name)}</a>${cat.name !== w.category ? ' › ' + esc(w.category) : ''}</p>
<article class="card wish">${img ? `<img class="photo" src="${esc(img)}" alt="${esc(w.title)}" loading="lazy">` : ''}<div>${corpMark(w)}<h1>${esc(w.title)}</h1><p class="price">до ${esc(rub(w.budget))}<small>бюджет покупателя${n ? ` за ${n} шт.` : ''}</small></p><ul class="meta"><li>${esc(w.city)}</li><li>${esc(w.category)}</li>${until ? `<li>актуально до ${esc(until)}</li>` : ''}${w.corp ? `<li>нужно к ${esc(new Date(w.corp.need_by + 'T00:00:00Z').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }))}</li>` : ''}</ul>${d.facts.length ? `<dl class="facts">${d.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}${d.free ? `<p class="text">${esc(d.free)}</p>` : ''}<div class="actions"><a class="btn" href="${app}">Предложить свой вариант</a><a class="btn ghost" href="${app}">Хочу такое же</a></div><p class="hint">Продаёшь такое? Открой желание в ГИММИ и отправь покупателю цену и условия. Ищешь то же самое — создай своё желание в один шаг.</p></div></article>`;
  const ld = { '@type': 'Demand', name: w.title, url: SITE + wishPath(w), areaServed: w.city, category:w.category, ...(Number(w.budget)>0?{priceSpecification: { '@type': 'PriceSpecification', maxPrice: Number(w.budget), priceCurrency: 'RUB' }}:{}), ...(w.expires_at ? { validThrough: w.expires_at } : {}) };
  return page({ path: wishPath(w), depth: 2, title, description, image: SITE+wishPath(w)+"cover.png", body, ld });
}
function categoryPage(c, wishes) {
  const mine = wishes.filter(w => parentOf(w.category) === c);
  const title = `${c.name}: что хотят купить — желания покупателей | ГИММИ`;
  const description = cut(`${c.name}: ${mine.length ? `сейчас покупатели ищут — ${mine.slice(0, 4).map(w => w.title).join(', ')}.` : 'опубликуй желание — продавцы сами предложат варианты и цену.'} ${c.subs.slice(0, 6).join(', ')}.`, 250);
  const body = `<p class="crumbs"><a href="../../">ГИММИ</a> › Категории</p><h1>${esc(c.name)}: что хотят купить</h1><p class="lead">Здесь покупатели пишут, что им нужно и сколько они готовы заплатить. Продавцы отвечают своими вариантами и ценой.</p>
${mine.length ? `<ul class="list">${mine.map(w => wishCard(w, '../../')).join('')}</ul>` : `<div class="empty">В этой категории пока нет открытых желаний. Опубликуй своё — продавцы увидят его первым.</div>`}
<div class="actions"><a class="btn" href="../../">Написать, что хочу купить</a><a class="btn ghost" href="../../prodavcam/">Я продавец</a></div>
${c.subs.length ? `<h2>Что входит в категорию</h2><p class="lead">${esc(c.subs.join(' · '))}</p>` : ''}
<h2>Другие категории</h2><ul class="cats">${TREE.filter(x => x !== c).map(x => `<li><a href="../../${catPath(x)}">${esc(x.name)}</a></li>`).join('')}</ul>`;
  return page({ path: catPath(c), depth: 2, title, description, body, ld:collection(mine), noindex: !mine.length });
}
function categoryIndex(wishes) {
  const body = `<p class="crumbs"><a href="../">ГИММИ</a> › Категории</p><h1>Категории желаний</h1>${cityLinks.length?'<ul class="cats">'+cityLinks.join("")+"</ul>":""}<p class="lead">Выбери раздел и посмотри, что сейчас хотят купить.</p><ul class="cats">${TREE.map(c => `<li><a href="../${catPath(c)}">${esc(c.name)}${wishes.some(w => parentOf(w.category) === c) ? ' · ' + wishes.filter(w => parentOf(w.category) === c).length : ''}</a></li>`).join('')}</ul>${wishes.length ? `<h2>Свежие желания</h2><ul class="list">${wishes.slice(0, 60).map(w => wishCard(w, '../')).join('')}</ul>` : ''}`;
  return page({ path: 'category/', depth: 1, ld:collection(wishes), title: 'Категории желаний — что хотят купить | ГИММИ', description: 'Все категории маркетплейса желаний ГИММИ: электроника, авто, услуги, недвижимость и другие. Покупатели пишут, что хотят купить, продавцы предлагают цену.', body });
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
  /* CL2-LAW-10: желания авторов, запретивших показ на страницах для поисковиков, не публикуются. */
  const hiddenRes = await fetch(`${supabaseUrl}/rest/v1/rpc/gimmi_seo_hidden_v157`, { method: 'POST', headers: { apikey: supabaseKey, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(30000) });
  if (!hiddenRes.ok) throw Error(`Не удалось получить запреты показа: ${hiddenRes.status} ${await hiddenRes.text()}`);
  const denied = await hiddenRes.json();
  if (!Array.isArray(denied) || !denied.every(id => typeof id === 'string' && UUID.test(id))) throw Error('Нет достоверных настроек распространения');
  const hidden = new Set(denied);
  return rows.filter(w => !hidden.has(w.id)).filter(w => UUID.test(w.id) && String(w.title || '').trim() && String(w.city || '').trim()).map(w => marks.has(w.id) ? { ...w, corp: marks.get(w.id) } : w);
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

const wishes = (process.argv.includes('--withhold-wishes') ? [] : await load()).filter(w=>![w.title,w.city,w.category].some(t=>PRIVATE.test(String(t))||/телефон для связи|звоните|паспорт|адрес:|t\.me\//i.test(t)));
const files = new Map();
for (const w of wishes) {
  files.set(wishPath(w) + 'index.html', wishPage(w));
  /* CL2-LAW-12: обложка собирается без фото покупателя — фото не попадает в git и удаляется вместе с желанием. */
  const url=null;
  files.set(wishPath(w)+'cover.png',await cover({title:w.title,kind:w.corp?'ЗАКУПКА ДЛЯ КОМПАНИИ':'ЖЕЛАНИЕ ПОКУПАТЕЛЯ',price:Number(w.budget)>0?'до '+rub(w.budget):'Бюджет обсуждается',subtitle:w.city+' · '+w.category,url}));
}
/* 164.3.89 (аудит, п. 275): «Поделиться» берёт отсюда, у каких желаний есть своя страница с превью. Для остальных — нейтральная
   страница open/: в превью нет ни названия, ни цены, ни города, а само желание открывает приложение. */
files.set('wish/pages.json', JSON.stringify(wishes.map(w => w.id).sort()) + '\n');
files.set('open/index.html', page({ path: 'open/', depth: 1, noindex: true, title: 'Желание на ГИММИ', description: 'Открой желание покупателя и предложи свой вариант и цену.', image: SITE + 'icon/og-wish.png',
  body: `<h1>Открываем желание…</h1><p class="lead">Сейчас откроется ГИММИ. Если этого не произошло — нажми кнопку.</p><div class="actions"><a class="btn" id="openWish" href="../">Открыть в ГИММИ</a></div><script src="../${OPEN_JS}"></script>` }));
const guides = JSON.parse(readFileSync(join(ROOT,'guide-source.json'),'utf8'));
const cards = guides.map(([id,title,summary])=>`<li><a href="./${id}/"><b>${esc(title)}</b><span>${esc(summary)}</span></a></li>`).join('');
files.set('guide/index.html',page({path:'guide/',depth:1,title:'Справочник покупателя и продавца | ГИММИ',description:'Как опубликовать желание, сравнить ответы, оформить закупку и проверить условия сделки.',body:`<h1>Справочник ГИММИ</h1><ul class="list">${cards}</ul>`}));
for(const [i,[id,title,summary,...steps]] of guides.entries()){
  if(!/^[a-z]+(-[a-z]+)*$/.test(id)||steps.length<3||files.has('guide/'+id+'/index.html'))throw Error('Проверь статью '+id);
  const published=steps.length===4?steps.pop():'2026-12-15';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(published)||!Number.isFinite(Date.parse(published)))throw Error('Проверь дату публикации');
  const path='guide/'+id+'/',next=guides[(i+1)%guides.length];
  files.set(path+'index.html',page({path,depth:2,title:title+' | ГИММИ',description:summary+'. '+steps[0].split('.')[0]+'.',
   ld:{'@type':'Article',headline:title,datePublished:published,author:{'@type':'Organization',name:'ГИММИ'},url:SITE+path},
   body:`<p class="crumbs"><a href="../">Справочник</a> › ${esc(title)}</p><article class="guide"><h1>${esc(title)}</h1><time datetime="${published}">${new Date(published).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})}</time><h2>${esc(summary)}</h2>${steps.map(t=>'<p>'+esc(t)+'</p>').join('')}<a href="../${next[0]}/">Далее · ${esc(next[1])} →</a></article>`}));
}
const cityLinks=[];
for(const city of new Set(wishes.map(w=>w.city))){
 const local=wishes.filter(w=>w.city===city), base='category/city/'+slug(city)+'/';
 const enough=rows=>new Set(rows.map(r=>r.title.trim().toLowerCase())).size>=3;
 if(!slug(city)||!enough(local))continue;
 const links=[];
 for(const c of [...TREE,null]){
   const rows=c?local.filter(w=>parentOf(w.category)===c):local;
   if(!enough(rows))continue;
   const path=base+(c?slug(c.name)+'/':''),up=c?'../../../../':'../../../';
   if(files.has(path+'index.html'))throw Error('Совпали адреса городов');
   const label=(c?c.name+' · ':'Что хотят купить · ')+city;
   const description='Открытые желания покупателей · '+(c?c.name+' · ':'')+city+'. '+rows.slice(0,3).map(w=>w.title).join(', ')+'.';
   files.set(path+'index.html',page({path,depth:c?4:3,title:label+' | ГИММИ',description,
     ld:collection(rows),body:`<p class="crumbs"><a href="${up}category/">Каталог</a> › ${c?'<a href="../">'+esc(city)+'</a> › '+esc(c.name):esc(city)}</p><h1>${esc(label)}</h1><ul class="cats">${c?'':links.join('')}</ul><ul class="list">${rows.map(w=>wishCard(w,up)).join('')}</ul><a class="btn" href="${up}prodavcam/">Предложить товар местным покупателям</a>`}));
   if(c)links.push('<li><a href="./'+slug(c.name)+'/">'+esc(c.name)+'</a></li>');
 }
 cityLinks.push('<li><a href="../'+base+'">'+esc(city)+'</a></li>');
}
const sellerTitle='Найди покупателей, которые уже хотят купить твой товар';
files.set('prodavcam/index.html',page({path:'prodavcam/',depth:1,title:sellerTitle+' | ГИММИ',description:'Узнай, что ищут в твоём городе. Выбери покупателя, предложи цену и согласуй условия в чате ГИММИ.',image:SITE+'prodavcam/cover.png',body:`
<p class="crumbs"><a href="../">ГИММИ</a> › Продавцам</p><h1>${sellerTitle}</h1>
<p class="lead">Покупатель описывает задачу, город и бюджет. Ты выбираешь подходящие желания и отвечаешь конкретным предложением.</p>
<div class="actions"><a class="btn" href="../?joinSeller=1#prodavcam">Регистрация продавца</a><a class="btn ghost" href="../#prodavcam">Актуальные желания</a></div>
<h2>Как начать</h2><ol class="steps"><li><b>Выбери спрос</b><span>Смотри город, сроки и требования в каталоге.</span></li><li><b>Назови цену</b><span>Опиши комплектацию, наличие, стоимость и срок доставки.</span></li><li><b>Обсуди детали</b><span>Покупатель сравнит ответы. Согласуй условия в чате.</span></li></ol>
<h2>Что ищут сейчас</h2>${wishes.length?'<ul class="list">'+wishes.slice(0,4).map(w=>wishCard(w,'../')).join('')+'</ul>':'<p>Пока нет открытых желаний.</p>'}
<h2>Рабочее место продавца</h2><p>Радар помогает находить запросы, карта спроса показывает интерес по городам и категориям. В кабинете доступны переписка, предложения и статистика. <a href="../guide/tools/">Обзор инструментов</a></p>
<h2>Условия и тарифы</h2><p>Регистрация и отправка предложений бесплатны. Комиссии с продажи нет. Дополнительные возможности PRO подключаются отдельно. Действующие цены и сроки доступны в кабинете перед подключением.</p>
<h2>Частые вопросы</h2><details><summary>Нужен второй аккаунт?</summary><p>Нет. В профиле выбери режим продавца.</p></details><details><summary>Можно предложить замену?</summary><p>Проверь пожелания покупателя и явно отметь отличия. <a href="../guide/offer/">Как описать вариант</a></p></details><details><summary>Кто выбирает предложение?</summary><p>Покупатель. Отправка ответа сама по себе не означает согласия на сделку.</p></details>`}));
// 164.3.58 (п. 010): обложка «Продавцам» — фирменная, по шаблону «Бизнесу» (рисует scripts/covers-v164.mjs).
files.set('prodavcam/cover.png',readFileSync('icon/og-prodavcam.png'));

for (const c of TREE) files.set(catPath(c) + 'index.html', categoryPage(c, wishes));
files.set('category/index.html', categoryIndex(wishes));
files.set('biznesu/index.html', businessPage());
/* Документы берутся из docs-src/docs.json — новый документ попадает в карту сайта сам, с датой редакции. */
const DOCS = JSON.parse(readFileSync(join(ROOT, 'docs-src/docs.json'), 'utf8')).docs.filter(d => existsSync(join(ROOT, d.slug + '.html')) && !/^Проект/.test(d.revisionText || ''));
const DOC_DATE = new Map(DOCS.map(d => [d.slug + '.html', d.revision]));
DOC_DATE.set('docs.html', DOCS.map(d => d.revision).sort().pop());
const STATIC = ['', 'prodavcam/', 'biznesu/', 'docs.html', ...DOCS.map(d => d.slug + '.html'), 'category/'];
files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...STATIC.map(p => `  <url><loc>${SITE}${p}</loc>${DOC_DATE.get(p) ? `<lastmod>${DOC_DATE.get(p)}</lastmod>` : ''}</url>`), ...[...files.keys()].filter(f=>/^(guide|category\/city)\/.*index\.html$/.test(f)).map(f=>`  <url><loc>${SITE}${f.replace(/index\.html$/,'')}</loc></url>`), ...TREE.filter(c=>wishes.some(w=>parentOf(w.category)===c)).map(c => `  <url><loc>${SITE}${catPath(c)}</loc></url>`), ...wishes.map(w => `  <url><loc>${SITE}${wishPath(w)}</loc><lastmod>${String(w.created_at).slice(0, 10)}</lastmod></url>`)].join('\n')}\n</urlset>\n`);

/* Что лежит сейчас: страницы закрытых и скрытых желаний удаляются. */
const walk = dir => existsSync(join(ROOT, dir)) ? readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name]) : [];
const existing = [...walk('wish'), ...walk('category'),...walk('guide')];
const stale = existing.filter(f => !files.has(f));
const changed = [...files].filter(([f, text]) => !existsSync(join(ROOT, f)) || !readFileSync(join(ROOT,f)).equals(Buffer.from(text))).map(([f]) => f);
if (CHECK) { if (stale.length || changed.length) { console.error(`Страницы устарели: изменить ${changed.length}, удалить ${stale.length}`); process.exit(1); } console.log('Страницы актуальны'); process.exit(0); }
for (const f of stale) rmSync(join(ROOT, f));
for (const f of changed) { mkdirSync(dirname(join(ROOT, f)), { recursive: true }); writeFileSync(join(ROOT, f), files.get(f)); }
for (const dir of ['wish', 'category']) for (const e of existsSync(join(ROOT, dir)) ? readdirSync(join(ROOT, dir), { withFileTypes: true }) : []) if (e.isDirectory() && !readdirSync(join(ROOT, dir, e.name)).length) rmSync(join(ROOT, dir, e.name), { recursive: true });
console.log(`Желаний: ${wishes.length}, категорий: ${TREE.length}; записано файлов: ${changed.length}, удалено: ${stale.length}`);
