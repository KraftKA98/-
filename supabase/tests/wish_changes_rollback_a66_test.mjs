// 971/978: откаты после появления новых данных обязаны отказать без потерь.
// Только отдельный одноразовый СИНТЕТИЧЕСКИЙ стенд: make-stand.sh gimi_a66_rollback.
// STAND_DB=gimi_a66_rollback PGHOST=127.0.0.1 PGPORT=<локальный порт> node supabase/tests/wish_changes_rollback_a66_test.mjs
// В конце тест действительно откатывает пять миграций на этой копии.
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
const name=process.env.STAND_DB, port=process.env.PGPORT;
if(!/^gimi_a66_rollback(?:_[a-z0-9]+)?$/.test(name||'') || process.env.PGHOST!=='127.0.0.1' || !/^\d+$/.test(port||''))
 throw Error('Требуется отдельный локальный синтетический стенд gimi_a66_rollback и явно указанный PGPORT');
const env={...process.env,PGHOST:'127.0.0.1',PGPORT:port,PGUSER:'postgres',PGDATABASE:name};
const root=fileURLToPath(new URL('../..',import.meta.url));
const call=args=>spawnSync('psql',['-X','-At','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose',...args],{env,encoding:'utf8'});
const sql=text=>{const r=call(['-c',text]);assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
const rb=(file)=>call(['-1','-f',root+'/supabase/rollback/'+file+'_rollback.sql']);
const ok=(s)=>console.log('ok '+s);
const R971='20270130160040_gimmi_wish_changes', R978='20270130160044_gimmi_wish_questions';
const q=x=>"'"+String(x).replaceAll("'","''")+"'";
const b=randomUUID(),s=randomUUID(),wish=randomUUID(),offer=randomUUID(),notice=randomUUID();
assert.equal(sql('select current_database()'),name);
const matching="(kind='outbox:requests' or kind like 'outbox:requests.%' or payload->>'t'='requests') and (payload->>'op'='CHANGED' or (payload->'steps') ? 'requests.changed')";
assert.equal(sql('select count(*) from gimmi_market.wish_changes'),'0','стенд должен быть чистым');
assert.equal(sql('select count(*) from gimmi_ops_v151.jobs where '+matching),'0','на стенде не должно быть прежней очереди 971');
assert.equal(sql("select count(*) from public.requests where alt_options && array['time','provider']::text[]"),'0','на стенде не должно быть новых вариантов');
sql(`set session_replication_role=replica;
insert into auth.users(id,email) values(${q(b)},${q('b-'+b+'@test.local')}),(${q(s)},${q('s-'+s+'@test.local')});
insert into public.requests(id,buyer_id,title,description,category,city,budget,status,expires_at,alt_options)
 values(${q(wish)},${q(b)},'Проверка отката','Товар','Электроника','Екатеринбург',90000,'open',now()+interval '10 days',array['used']);
insert into public.offers(id,request_id,seller_id,price,description) values(${q(offer)},${q(wish)},${q(s)},85000,'Предложение');
insert into public.notifications(id,recipient_id,offer_id,request_id,title,body) values(${q(notice)},${q(s)},${q(offer)},${q(wish)},'Проверка отката','Было и стало');
set session_replication_role=origin;`);
function schema971(){
 return sql(`select md5(concat_ws('|',
 (select string_agg(x::text,';' order by x.offer_id) from gimmi_market.wish_changes x),
 (select string_agg(x::text,';' order by x.id) from gimmi_ops_v151.jobs x where ${matching}),
 (select x::text from public.notifications x where x.id=${q(notice)}),
 pg_get_triggerdef((select oid from pg_trigger where tgrelid='public.requests'::regclass and tgname='zz_outbox_v159')),
 pg_get_functiondef('gimmi_outbox.run(jsonb)'::regprocedure),
 pg_get_functiondef('gimmi_outbox.capture()'::regprocedure),
 pg_get_functiondef('gimmi_outbox.steps(text,text)'::regprocedure),
 pg_get_functiondef('public.gimi_states_v121()'::regprocedure)))`);
}
function blocked(file,expected,trace){
 const before=trace(),r=rb(file);
 assert.notEqual(r.status,0,'откат не должен пройти');
 assert.match(r.stderr,/55000/);
 assert.ok(r.stderr.includes(expected),r.stderr);
 assert.equal(trace(),before,'данные/определения не должны измениться');
}
sql(`insert into gimmi_market.wish_changes(offer_id,fields,offer_revision,wave_at,old_budget,new_budget,pending,notice_id)
 values(${q(offer)},array['бюджет'],1,now(),90000,70000,false,${q(notice)})`);
blocked(R971,'Откат 971 остановлен: есть история изменений желаний или задания рассылки',schema971);
ok('971: сохранённая история и уведомление блокируют откат, записи и определения неизменны');
// Удаляем исключительно созданную тестом строку на одноразовой синтетической копии.
sql('delete from gimmi_market.wish_changes where offer_id='+q(offer));
for(const [status,payload,kind] of [
 ['pending',{t:'requests',op:'CHANGED',id:wish},'outbox:requests'],
 ['failed',{t:'requests',steps:['requests.changed'],id:wish},'outbox:requests.after'],
 ['running',{t:'requests',steps:['requests.changed'],id:wish},'outbox:requests'],
 ['done',{t:'requests',op:'CHANGED',id:wish},'outbox:requests'],
 ['dead',{t:'requests',op:'CHANGED',id:wish},'outbox:requests']
]){
 const job=sql(`insert into gimmi_ops_v151.jobs(kind,payload,status) values(${q(kind)},${q(JSON.stringify(payload))}::jsonb,${q(status)}) returning id`).split('\n')[0];
 blocked(R971,'Откат 971 остановлен: есть история изменений желаний или задания рассылки',schema971);
 ok('971: задание '+status+' остаётся нетронутым');
 sql('delete from gimmi_ops_v151.jobs where id='+Number(job));
}
sql(`set session_replication_role=replica; update public.requests set alt_options=array['used','time','provider'] where id=${q(wish)};set session_replication_role=origin;`);
const trace978=()=>sql(`select md5(concat_ws('|',(select x::text from public.requests x where x.id=${q(wish)}),
 pg_get_constraintdef((select oid from pg_constraint where conrelid='public.requests'::regclass and conname='requests_alt_options_v117')),
 pg_get_functiondef('gimi_v117_private.request_alt_guard()'::regprocedure),pg_get_functiondef('public.gimi_request_alternatives_v117(uuid,text[],text)'::regprocedure)))`);
blocked(R978,'Откат 978 остановлен: сохранены новые варианты альтернатив',trace978);
ok('978: новые и старые варианты не стираются; определение схемы не меняется');
sql(`set session_replication_role=replica;update public.requests set alt_options=array['used'] where id=${q(wish)};set session_replication_role=origin;`);
// Теперь состояние допускает откат; старые пользовательские данные не удаляются.
const oldRows=()=>sql(`select md5(concat_ws('|',(select x::text from public.requests x where x.id=${q(wish)}),(select x::text from public.offers x where x.id=${q(offer)}),(select x::text from public.notifications x where x.id=${q(notice)})))`);
const before=oldRows();
for(const file of [R978,'20270130160043_gimmi_catalog_corp','20270130160042_gimmi_way_seen','20270130160041_gimmi_offer_dispute_lock',R971]){
 const r=rb(file);assert.equal(r.status,0,r.stderr);assert.equal(oldRows(),before,'старые данные должны сохраниться');
 ok(file+': чистый откат, старые записи сохранены');
}
assert.equal(sql("select to_regclass('gimmi_market.wish_changes') is null"),'t');
assert.equal(sql(`select alt_options::text from public.requests where id=${q(wish)}`),'{used}');
assert.equal(sql(`select body from public.notifications where id=${q(notice)}`),'Было и стало');
ok('971/978: после чистого отката структура прежняя, уведомление и старые варианты сохранены');
