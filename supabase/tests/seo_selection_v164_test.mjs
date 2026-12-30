// Проверочная сборка с перехватом всех fetch: ни одного запроса к рабочему проекту.
// Пп. 951/957/982/983: гонка разрешений, отказ задачи, сохранение прежних файлов, закрытый выпуск.
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync,mkdirSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const dir=mkdtempSync(join(tmpdir(),'gimmi-seo-audit66-')), modulePath=join(dir,'intercept.mjs'), fixturePath=join(dir,'fixture.json');
writeFileSync(modulePath,`
import {readFileSync,appendFileSync} from 'node:fs';
const cfg=JSON.parse(readFileSync(process.env.SEO_FIXTURE,'utf8'));
let calls=0;
globalThis.fetch=async (input,init={})=>{
 const u=String(input), body=init.body?JSON.parse(init.body):{};
 appendFileSync(process.env.SEO_TRACE,JSON.stringify({url:u,p:body})+'\\n');
 if(cfg.forbid)throw Error('Запрос при закрытом поиске');
 if(u.includes('/rest/v1/requests?'))return Response.json(cfg.rows);
 if(u.endsWith('/rest/v1/rpc/gimi_corp_list_v145'))return Response.json([]);
 if(u.endsWith('/rest/v1/rpc/gimmi_seo_allowed')){
  if(!Array.isArray(body.p_ids)||body.p_ids.length!==cfg.rows.length||!cfg.rows.every(w=>body.p_ids.includes(w.id)))throw Error('Список кандидатов неверен');
  return cfg.allowFail?new Response('unavailable',{status:503}):Response.json(cfg.allowed);
 }
 if(u.startsWith('https://gh.test/'))return Response.json({value:'h.'+Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+300})).toString('base64url')+'.s'});
 if(u.endsWith('/functions/v1/gimmi-jobs')){
  if(body.fn!=='gimmi_seo_page_ready'||!Array.isArray(body.args?.p_ids)||body.args.p_ids.some(id=>!cfg.allowed.includes(id)))throw Error('Неверные id проверки страницы');
  return cfg.badJob?++calls===1?Response.json({unexpected:true}):new Response('forbidden',{status:403}):Response.json(true);
 }
 if(u.endsWith('/category/city/pages.json'))return new Response('',{status:404});
 throw Error('Непредусмотренный запрос: '+u);
};
`);
let n=0;
const wish=title=>({id:'00000000-0000-4000-8000-'+String(++n).padStart(12,'0'),title,description:'Цвет: белый',category:'Электроника',city:'Казань',budget:5000,created_at:'2026-12-01T10:00:00Z',image_paths:[],expires_at:null,quantity:1});
const run=(out,cfg,args=['--prepare-approved-wishes'])=>{
 writeFileSync(fixturePath,JSON.stringify(cfg));const trace=join(dir,'trace-'+(++n)+'.log');writeFileSync(trace,'');
 const res=spawnSync(process.execPath,['--import',modulePath,'build-seo.mjs','--out',out,...args],{encoding:'utf8',env:{...process.env,SEO_FIXTURE:fixturePath,SEO_TRACE:trace,ACTIONS_ID_TOKEN_REQUEST_URL:'https://gh.test/token?v=2',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'synthetic'}});
 return {...res,trace:readFileSync(trace,'utf8')};
};
const read=(out,f)=>readFileSync(join(out,f),'utf8');
try{
 const out=join(dir,'race'),rows=['Разрешённый товар','Закрытый тест','Удалённый тест'].map(wish),good=rows[0].id;
 let r=run(out,{rows,allowed:[good]});
 assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(read(out,'wish/pages.json')),[good]);
 assert.ok(read(out,'sitemap.xml').includes(good));
 for(const item of rows.slice(1)){assert.ok(!existsSync(join(out,'wish',item.id,'index.html')));assert.ok(!read(out,'sitemap.xml').includes(item.id));assert.ok(!read(out,'category/elektronika/index.html').includes(item.title));}
 console.log('982: явный allowlist после чтения, закрытая/удалённая строки отсутствуют в страницах и карте');
 const prior=read(out,'wish/pages.json');
 for(const bad of [{rows,allowed:['not-uuid']},{rows,allowed:[good],allowFail:true}]){
  r=run(out,bad);assert.notEqual(r.status,0);assert.equal(read(out,'wish/pages.json'),prior);
 }
 console.log('982: ошибочный/отсутствующий allowlist не меняет прежние файлы');
 const cityOut=join(dir,'city'),cityRows=['Телефон','Монитор','Камера','Планшет','Колонки'].map(wish),allowed=cityRows.map(w=>w.id);
 r=run(cityOut,{rows:cityRows,allowed});assert.equal(r.status,0,r.stderr);
 const f='category/city/kazan/elektronika/index.html', old=read(cityOut,f);
 assert.ok(r.trace.includes('gimmi_seo_page_ready')&&r.trace.includes(cityRows[0].id));
 r=run(cityOut,{rows:cityRows,allowed,badJob:true});assert.notEqual(r.status,0);
 assert.match(r.stderr,/попытка 1/);assert.match(r.stderr,/попытка 2/);assert.equal(read(cityOut,f),old);
 console.log('951: ошибочный ответ задачи повторён, предупреждения и прежняя страница сохранены');
 const closed=join(dir,'closed');r=run(closed,{forbid:true},['--prepare-approved-wishes','--withhold-wishes']);assert.equal(r.status,0,r.stderr);assert.equal(r.trace,'');
 assert.deepEqual(JSON.parse(read(closed,'wish/pages.json')),[]);assert.deepEqual(JSON.parse(read(closed,'category/city/pages.json')),[]);
 assert.ok(!/<loc>[^<]*\/wish\/[0-9a-f]{8}-/.test(read(closed,'sitemap.xml'))&&!read(closed,'sitemap.xml').includes('/category/city/'));
 assert.ok(read(closed,'sitemap.xml').includes('/docs.html'));
 console.log('957/982/983: реальный путь закрытого выпуска не читает данные, сохраняет остальные страницы');
 const manual=join(dir,'manual');r=run(manual,{forbid:true},[]);assert.equal(r.status,0,r.stderr);assert.equal(r.trace,'');
 assert.deepEqual(JSON.parse(read(manual,'wish/pages.json')),[]);assert.ok(read(manual,'sitemap.xml').includes('/docs.html'));
 const denied=spawnSync(process.execPath,['--import',modulePath,'build-seo.mjs','--prepare-approved-wishes'],{encoding:'utf8',env:{...process.env,SEO_FIXTURE:fixturePath,SEO_TRACE:join(dir,'denied.log')}});
 assert.notEqual(denied.status,0);assert.match(denied.stderr,/требует --out вне папки сайта/);assert.ok(!existsSync(join(dir,'denied.log')));
 const alias=join(dir,'repo-alias');symlinkSync(process.cwd(),alias,'dir');
 const symlinkDenied=spawnSync(process.execPath,['--import',modulePath,'build-seo.mjs','--prepare-approved-wishes','--out',join(alias,'would-be-output')],{encoding:'utf8',env:{...process.env,SEO_FIXTURE:fixturePath,SEO_TRACE:join(dir,'denied.log')}});
 assert.notEqual(symlinkDenied.status,0);assert.match(symlinkDenied.stderr,/требует --out вне папки сайта/);assert.ok(!existsSync(join(dir,'denied.log')));
 console.log('Закрытый default: без флага нет чтения, подготовка в папку сайта запрещена');
}finally{rmSync(dir,{recursive:true,force:true})}
