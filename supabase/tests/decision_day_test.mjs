// П. 997: настоящий стенд PostgreSQL. Отказ — ожидаемая причина, содержимое не меняется.
import { strict as A } from 'node:assert';
import { execFileSync, spawn } from 'node:child_process';
import { admin, q, run, mkUser } from './roles_v116_lib.mjs';
const env={...process.env,PGHOST:'127.0.0.1',PGPORT:'54329',PGUSER:'postgres',PGDATABASE:process.env.STAND_DB||'gimi_full'};
const ok=(name,fn)=>{fn();console.log('ok  '+name);};
const calm=()=>admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const B=mkUser('decision-buyer'), S=mkUser('decision-seller'), T=mkUser('decision-second'), O=mkUser('decision-other');
const call=(actor,action,data={})=>run(actor,`select public.gimmi_decision(${q(action)},${q(JSON.stringify(data))}::jsonb)`);
const good=(r)=>{A.equal(r.ok,true,r.err);return JSON.parse(r.out);};
const on=(state)=>admin(`update gimmi_v156_private.flags set enabled=${state} where key='decision_day'`);
const snap=()=>admin(`select coalesce(md5(string_agg(x::text,',' order by request_id)),'') from gimmi_decision.appointments x`);
const bad=(r,reason,before)=>{A.equal(r.ok,false);A.equal(r.err,reason);A.equal(snap(),before);};
const wish=(title)=>{calm();const r=run(B,`insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(B)},${q(title)},'Нужен к празднику','Фотоаппараты и объективы','Екатеринбург',10000) returning id`);A.equal(r.ok,true,r.err);return r.out;};
const offer=(who,w,price)=>{calm();const r=run(who,`insert into public.offers(request_id,seller_id,price,description) values(${q(w)},${q(who)},${price},'Есть в наличии') returning id`);A.equal(r.ok,true,r.err);return r.out;};
const W=wish('Куплю объектив ко дню рождения'), EMPTY=wish('Куплю фотоаппарат');
const SO=offer(S,W,5000), TO=offer(T,W,6000);
const req={request_id:W,zone:'Asia/Yekaterinburg',revision:0,choice:'tomorrow'};
ok('флаг выключен и пропавшая строка не открывает функцию',()=>{
 on(false); // Проверяем отключение после разрешённого включения выпуска.
 let before=snap();A.deepEqual(good(call(B,'state',req)),{available:false,off:true});bad(call(B,'set',req),'День решения пока выключен',before);
 admin("delete from gimmi_v156_private.flags where key='decision_day'");A.deepEqual(good(call(B,'state',req)),{available:false,off:true});bad(call(B,'set',req),'День решения пока выключен',before);
 admin("insert into gimmi_v156_private.flags (key,enabled,needs_edition,description) values('decision_day',true,false,'test')");
});
ok('доступ к таблице и внутренним функциям закрыт, гость не вызывает RPC',()=>{
 A.equal(admin(`select has_table_privilege('authenticated','gimmi_decision.appointments','select')||':'||has_schema_privilege('authenticated','gimmi_decision','usage')||':'||has_function_privilege('anon','public.gimmi_decision(text,jsonb)','execute')||':'||has_function_privilege('authenticated','gimmi_decision.remind()','execute')||':'||has_function_privilege('authenticated','public.gimmi_decision(text,jsonb)','execute')`),'false:false:false:false:true');
 A.equal(admin(`select count(*) from gimmi_core.deletion_gaps()`),'0');
 A.equal(admin(`select count(*) from pg_trigger where tgrelid='gimmi_decision.appointments'::regclass and tgname='gimmi_maintenance_guard' and tgenabled in ('O','A')`),'1');
});
ok('чужая запись, отсутствие ответа и неверный пояс отклоняются; состояние без записи',()=>{
 const before=snap();bad(call(O,'set',req),'День решения назначает только автор желания',before);
 const empty={...req,request_id:EMPTY};A.deepEqual(good(call(B,'state',empty)),{available:false});bad(call(B,'set',empty),'День решения доступен у открытого желания с действующим предложением',before);
 bad(call(B,'set',{...req,zone:'Not/AZone'}),'Укажи часовой пояс',before);
 bad(call(B,'set',{...req,choice:'next_year'}),'Выбери будущий день до окончания желания',before);
 A.equal(good(call(B,'state',req)).choices.some(x=>x.choice==='tomorrow'),true);A.deepEqual(good(call(S,'state',req)),{available:false});
});
ok('сервер вычисляет локальные часы, выходные и границу окончания поясов',()=>{
 const pick=(at,exp,zone='America/New_York')=>JSON.parse(admin(`select gimmi_decision.choice_times(${q(zone)},${q(at)}::timestamptz,${exp?q(exp)+'::timestamptz':'null'})`));
 let x=pick('2026-03-07T23:59:00Z',null);A.equal(new Date(x.find(y=>y.choice==='today').due_at).toISOString(),'2026-03-08T00:00:00.000Z');
 // После 19:00 субботы в Нью-Йорке выходные — воскресенье, переход на летнее время учитывается.
 x=pick('2026-03-08T00:01:00Z',null);A.equal(new Date(x.find(y=>y.choice==='weekend').due_at).toISOString(),'2026-03-08T23:00:00.000Z');A.equal(x.some(y=>y.choice==='today'),false);
 A.deepEqual(pick('2026-03-08T00:01:00Z','2026-03-08T22:59:59Z'),[]);
});
let x;
ok('автор назначил день; продавец видит только срок и пояс, не состояние автора',()=>{
 x=good(call(B,'set',req));A.equal(x.revision,1);A.equal(x.zone,req.zone);A.equal(x.active,true);A.equal(x.moves,0);
 A.equal(admin(`select (due_at at time zone zone)::time from gimmi_decision.appointments where request_id=${q(W)}`),'19:00:00');
 const seller=good(call(S,'state',req));A.deepEqual(seller,{available:true,due_at:x.due_at,zone:req.zone});
 A.equal(admin(`select count(*) from public.deals where request_id=${q(W)}`),'0');
 const before=snap();bad(call(B,'set',req),'Дата решения уже изменилась. Обнови желание',before);
 // Попытка повторного назначения с правильной ревизией не обходит счётчик.
 bad(call(B,'set',{...req,revision:x.revision}),'У желания уже назначался день решения',before);
});
ok('личная выгрузка содержит только свои данные дня решения',()=>{
 const by=good(run(B,'select public.gimi_data_export_v144()'));const sell=good(run(S,'select public.gimi_data_export_v144()'));
 A.equal(by['Мои дни решения'].length,1);A.equal(by['Мои дни решения'][0]['желание'],W);A.deepEqual(sell['Мои дни решения'],[]);
});
ok('диспетчер в режиме работ не создаёт уведомление; до срока тоже тишина',()=>{
 const count=()=>admin(`select count(*) from public.notifications where request_id=${q(W)} and title='Время выбирать'`);
 A.equal(admin(`select gimmi_decision.remind()`),'0');A.equal(count(),'0');
 admin(`update gimmi_decision.appointments set due_at=clock_timestamp()-interval '10 seconds' where request_id=${q(W)}`);
 admin("update gimmi_maintenance.state set enabled=true,until_at=now()+interval '1 hour' where singleton");
 A.equal(admin(`select gimmi_decision.remind()`),'0');A.equal(count(),'0');
 admin("update gimmi_maintenance.state set enabled=false,until_at=null where singleton");
});
ok('один итог через настоящий диспетчер: низкая цена, раннее наличие, новое, без автовыбора',()=>{
 // Заведомо разные цены, только у второго предложения указанное наличие. Изменяем синтетические данные.
 admin(`insert into gimi_v119_private.availability (offer_id,status,expected_from,expected_to,updated_by) values(${q(TO)},'in_stock',null,null,${q(T)}) on conflict(offer_id) do update set status='in_stock'`);
 A.equal(admin(`select gimmi_ops_v151.run_task('gimmi-decision-remind',clock_timestamp())`),'ok');
 const body=admin(`select body from public.notifications where request_id=${q(W)} and title='Время выбирать' and recipient_id=${q(B)}`);
 A.match(body,/Действующих основных: 2, новых: 0, изменённых:/);A.match(body,/Тест decision-seller — 5 000 ₽/);A.match(body,/Тест decision-second — \d{2}\.\d{2}\.\d{4}/);
 A.equal(admin('select gimmi_decision.remind()'),'0');A.equal(admin(`select count(*) from public.notifications where request_id=${q(W)} and title='Время выбирать'`),'1');
 A.equal(admin(`select count(*) from public.deals where request_id=${q(W)}`),'0');
});
ok('максимум два переноса; каждый новый явно назначенный срок даёт максимум один итог',()=>{
 x=good(call(B,'move',{...req,revision:x.revision}));A.equal(x.revision,2);A.equal(x.moves,1);
 admin(`update gimmi_decision.appointments set due_at=clock_timestamp()-interval '10 seconds' where request_id=${q(W)}`);
 A.equal(admin('select gimmi_decision.remind()'),'1');A.equal(admin('select gimmi_decision.remind()'),'0');
 x=good(call(B,'move',{...req,revision:x.revision}));A.equal(x.revision,3);A.equal(x.moves,2);
 const before=snap();bad(call(B,'move',{...req,revision:x.revision}),'День решения можно перенести только два раза',before);
 x=good(call(B,'undecided',{...req,revision:x.revision}));A.equal(x.active,false);A.equal(x.revision,4);
 const after=snap();bad(call(B,'set',{...req,revision:x.revision}),'У желания уже назначался день решения',after);
 A.deepEqual(good(call(S,'state',req)),{available:false});A.equal(admin('select gimmi_decision.remind()'),'0');
});
ok('произвольная поздняя дата и непригодное желание не записываются',()=>{
 const w=wish('Куплю объектив в короткий срок');offer(T,w,5000);const args={...req,request_id:w};
 // Синтетически меняем срок: серверу нельзя обещать завтра, если желание истекает через час.
 admin(`set session_replication_role=replica; update public.requests set expires_at=now()+interval '1 hour' where id=${q(w)}`);
 let before=snap();bad(call(B,'set',args),'Выбери будущий день до окончания желания',before);
 admin(`set session_replication_role=replica; update public.requests set is_hidden=true where id=${q(w)}`);
 A.deepEqual(good(call(T,'state',args)),{available:false});bad(call(B,'set',args),'День решения доступен у открытого желания с действующим предложением',before);
});
ok('выбор продавца до срока не создаёт напоминление',()=>{
 const w=wish('Куплю объектив для съёмки'),o=offer(S,w,5000);const args={...req,request_id:w};good(call(B,'set',args));
 const result=run(B,`select public.gimi_selection_v122('select',jsonb_build_object('offer_id',${q(o)},'expected',public.gimi_selection_v122('terms',jsonb_build_object('offer_id',${q(o)}))->'version'))`);
 A.equal(result.ok,true,result.err);admin(`update gimmi_decision.appointments set due_at=now()-interval '1 minute' where request_id=${q(w)}`);
 A.equal(admin('select gimmi_decision.remind()'),'0');A.equal(admin(`select count(*) from public.deals where request_id=${q(w)}`),'1');
});
// Соревнование двух реальных SQL-соединений: одинаковая ревизия, только один перенос.
const RW=wish('Куплю камеру для поездки');offer(T,RW,5000);const ra={...req,request_id:RW};good(call(B,'set',ra));
const raced=JSON.stringify({...ra,revision:1});
const sql=`set role authenticated; select set_config('request.jwt.claims',${q(JSON.stringify({sub:B,role:'authenticated'}))},false); select public.gimmi_decision('move',${q(raced)}::jsonb);`;
function concurrent() {return new Promise(resolve=>{const p=spawn('psql',['-X','-At','-q','-v','ON_ERROR_STOP=1','-c',sql],{env});let err='';p.stderr.on('data',d=>err+=d);p.on('close',code=>resolve({code,err}));});}
const race=await Promise.all([concurrent(),concurrent()]);
ok('две одновременные команды — один перенос и явный отказ устаревшей ревизии',()=>{
 A.equal(race.filter(a=>a.code===0).length,1);A.match(race.find(a=>a.code!==0).err,/Дата решения уже изменилась/);A.equal(admin(`select moves||':'||revision from gimmi_decision.appointments where request_id=${q(RW)}`),'1:2');
});
ok('отключение флага не удаляет содержимое; повторное включение не сбрасывает лимиты',()=>{
 const before=snap();on(false);A.deepEqual(good(call(B,'state',ra)),{available:false,off:true});A.equal(admin('select gimmi_decision.remind()'),'0');A.equal(snap(),before);on(true);A.equal(good(call(B,'state',ra)).moves,1);
});
ok('отзыв согласия закрывает новый срок, перенос и напоминание',()=>{
 calm(); const w=wish('Куплю объектив для фотосессии');offer(T,w,4800);
 const args={...req,request_id:w};good(call(B,'set',args));
 A.equal(run(B,`select public.gimmi_consent_accept_v157(array['terms','consent'],'prompt')`).ok,true);
 A.equal(run(B,'select public.gimmi_consent_revoke()').ok,true);
 let before=snap();bad(call(B,'move',{...args,revision:1}),'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт',before);
 A.deepEqual(good(call(T,'state',args)),{available:false});
 admin(`update gimmi_decision.appointments set due_at=now()-interval '1 minute' where request_id=${q(w)}`);
 A.equal(admin('select gimmi_decision.remind()'),'0');
 A.equal(admin(`select count(*) from public.notifications where request_id=${q(w)} and title='Время выбирать'`),'0');
 calm();A.equal(run(B,`select public.gimmi_consent_accept_v157(array['terms','consent'],'prompt')`).ok,true);
});
// Проверяем безопасный откат на синтетических данных. При заполненной таблице отказ без удаления.
const rb='supabase/rollback/20270130161000_gimmi_decision_day_rollback.sql';
const apply=(file)=>execFileSync('psql',['-X','-q','-1','-v','ON_ERROR_STOP=1','-f',file],{env,stdio:['ignore','pipe','pipe']});
ok('откат заполненной схемы отказывает, отключение доступно; удаление желания каскадное',()=>{
 const before=snap();try { apply(rb);A.fail('откат не отказал'); }catch(e){A.match(String(e.stderr),/День решения уже использовали/);}
 A.equal(snap(),before);admin(`delete from public.requests where id=${q(RW)}`);A.equal(admin(`select count(*) from gimmi_decision.appointments where request_id=${q(RW)}`),'0');
});
ok('удаление аккаунта и откат пустой схемы + повторная миграция',()=>{
 admin(`begin; select hochu_deletion_private.purge(${q(B)}); delete from auth.users where id=${q(B)}; commit;`);A.equal(admin('select count(*) from gimmi_decision.appointments'),'0');apply(rb);
 A.equal(admin(`select to_regnamespace('gimmi_decision') is null and not exists(select from gimmi_v156_private.flags where key='decision_day') and not exists(select from gimmi_ops_v151.tasks where name='gimmi-decision-remind')`),'t');
 apply('supabase/migrations/20270130161000_gimmi_decision_day.sql');A.equal(admin(`select not gimmi_decision.enabled() and (select count(*) from gimmi_core.deletion_gaps())=0`),'t');
});
console.log('П. 997: все проверки SQL и отката прошли.');
