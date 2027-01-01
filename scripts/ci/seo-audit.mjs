import {existsSync,readFileSync,writeFileSync} from 'node:fs';
const base=(process.env.SITE_URL||JSON.parse(readFileSync('site.config.json','utf8')).site).replace(/\/?$/,'/'); // MIG-021: адрес — как у сборки
const get=f=>readFileSync(f,'utf8');
const urls=[...get('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
const errors=[],warnings=[],titles=new Set(),descriptions=new Set();
const pathOf=url=>url.slice(base.length).split(/[?#]/)[0].replace(/(^|\/)$/,'$1index.html');
if(!get('robots.txt').includes('Sitemap: '+base+'sitemap.xml')||!urls.includes(base))errors.push('Отсутствует карта сайта');
if(new Set(urls).size!==urls.length)errors.push('Дубли адресов в sitemap');
for(const url of urls){
  const f=pathOf(url), fail=what=>errors.push(f+' · '+what);
  if(!url.startsWith(base)||! /^(index\.html|(category|wish|guide|prodavcam|biznesu)\/[\w/-]*index\.html|(terms|docs|privacy|consent|prohibited|posting-rules|rules|recommendations|publicity|claims|licenses)\.html)$/.test(f)){fail('Непубличный адрес');continue}
  if(!existsSync(f)){fail('Файл отсутствует');continue}
  const html=get(f), head=html.split('</head>')[0];
  const meta=k=>head.match(new RegExp('(?:name|property)="'+k+'" content="([^"]+)"','i'))?.[1];
  if(/noindex|http-equiv="refresh"/i.test(head))fail('Скрыто от поиска');
  const title=head.match(/<title>(.*?)<\/title>/)?.[1],description=meta('description');
  if(!title||titles.has(title))fail('Нет уникального заголовка');
  if(!description||descriptions.has(description))fail('Нет уникального описания');
  titles.add(title);descriptions.add(description);
  if(!head.includes('rel="canonical" href="'+url+'"'))fail('canonical');
  for(const k of ['og:title','og:description','og:type','og:image','og:url'])if(!meta(k))fail(k);
  if(meta('og:url')!==url)fail('og:url отличается от canonical');
  const image=meta('og:image');
  if(image?.startsWith(base)&&!existsSync(pathOf(image)))fail('Нет обложки');
  const markup=[...head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if(!markup.length)fail('Нет JSON-LD');
  for(const m of markup)try{
    const doc=JSON.parse(m[1]);
    if(doc['@context']!=='https://schema.org'||(!doc['@type']&&!doc['@graph']?.length))fail('Неверный тип Schema.org');
    if(f.startsWith('wish/')&&/"@type":"(Product|Offer|Review|AggregateRating)"/.test(m[1]))fail('Неверная разметка желания');
  }catch{fail('Нечитаемый JSON-LD')}
  const body=html.split('</head>')[1].replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  if(!/<h1\b/i.test(body))fail('Нет H1');
  if(/<h3\b/i.test(body)&&!/<h2\b/i.test(body))warnings.push(f+' · пропуск уровня заголовка');
  for(const m of body.matchAll(/(?:href|src)="([^"]+)"/g)){
    const dest=new URL(m[1],url).href;
    if(dest.startsWith(base)&&!existsSync(pathOf(dest)))fail('Ссылка · '+pathOf(dest));
  }
}
const report={pages:urls.length,errors,warnings};
console.log(JSON.stringify(report));
if(process.argv.includes('--report'))writeFileSync('seo-report.json',JSON.stringify(report)+'\n');
if(errors.length)process.exitCode=1;
