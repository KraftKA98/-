// Аудит 126: № 941, 955, 962, 993. Только локальный стенд, выдуманные пользователи и данные.
// Проверяем реальные роли/API: точный отказ, неизменность строк, тот же запрос после принятия согласия.
import assert from 'node:assert/strict';
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
import { deal as fullDeal, step, growth } from './deal_lib.mjs';
let n=0;
const check=(name, fn)=>{fn();console.log('ok  '+name);n++};
const result=(r)=>{assert(r.ok,r.err);return r.out};
const rpc=(uid,name,action,data={})=>run(uid,`select public.${name}(${q(action)},${q(JSON.stringify(data))}::jsonb)`);
const data=(r)=>JSON.parse(result(r));
const count=(table,where='true')=>admin(`select count(*) from ${table} where ${where}`);
const same=(table,where='true')=>admin(`select coalesce(jsonb_agg(x order by to_jsonb(x)::text),'[]')::text from ${table} x where ${where}`);
const calm=()=>admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const accept=u=>result(run(u,"select public.gimmi_consent_accept_v157(array['terms','rules','consent'],'prompt')"));
const revoke=u=>result(run(u,'select public.gimmi_consent_revoke()'));
const user=name=>{const u=mkUser(name);accept(u);return u};
const reason='Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт';
const A=user('a66withdraw'),B=user('a66buyer'),C=user('a66other'),D=user('a66fourth'),M=user('a66staff'),O=user('a66owner');
admin(`insert into public.hochu_admins(user_id) values(${q(M)});insert into public.hochu_owners(user_id) values(${q(O)})`);
const wish=(u,t)=>{calm();return result(run(u,`insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(u)},${q(t)},'Описание для проверки','Электроника','Екатеринбург',40000) returning id`))};
const WA=wish(A,'Желание автора после согласия'), WB=wish(B,'Кофемашина для дома'), WD=wish(B,'Монитор для работы');
const chat=result(run(A,`select public.hochu_direct_chat_open_v237(${q(B)})`));
const Q=result(run(B,`select public.hochu_question_ask_v249(${q(WA)},'Какая модель нужна?')`));
const offer=result(run(A,`insert into public.offers(request_id,seller_id,price,description) values(${q(WD)},${q(A)},30000,'Новый монитор') returning id`));
result(run(B,`select public.gimi_selection_v122('select',jsonb_build_object('offer_id',${q(offer)},'expected',public.gimi_selection_v122('terms',jsonb_build_object('offer_id',${q(offer)}))->'version'))`));
const deal=admin(`select id from public.deals where request_id=${q(WD)}`);
assert(deal);
const social=(u,a,d)=>rpc(u,'hochu_social_v27',a,d);
const settings={enabled:true,presence:true,topics:[],persona:'buyer'};
result(social(A,'settings_save',settings));result(social(B,'settings_save',settings));result(social(C,'settings_save',settings));
result(social(A,'follow_set',{user_id:B,follow:true}));
result(social(A,'community_set',{category:'Электроника',join:true}));
const meet=(u,a,d)=>rpc(u,'gimi_meet_v101',a,d);
const m1=data(meet(B,'create',{title:'Футбол в субботу',format:'football',city:'Екатеринбург',needed:4})).id;
const m2=data(meet(B,'create',{title:'Футбол в воскресенье',format:'football',city:'Екатеринбург',needed:4})).id;
const priorMeet=data(meet(A,'create',{title:'Футбол в пятницу',format:'football',city:'Екатеринбург',needed:4})).id;
admin(`update gimi_meet_private.meets set status='done' where id=${q(priorMeet)}`);
result(meet(A,'interest',{id:m1,on:true}));
const subscription=result(run(A,`insert into public.seller_subscriptions(seller_id,category,city) values(${q(A)},'Электроника','Екатеринбург') returning id`));
const search=result(run(A,`insert into public.saved_searches(user_id,name,query) values(${q(A)},'Техника','монитор') returning id`));
const disputeDeal=fullDeal(A,C,'Шкаф для спорной доставки',{to:'shipped'}).d;
const completeDeal=fullDeal(A,D,'Кресло для завершения',{to:'shipped'}).d;
const pubRevision=admin("select revision from gimmi_v157_private.doc_revisions where doc='publicity'");
revoke(A);
const actions=[
  ['новый личный чат',()=>run(A,`select public.hochu_direct_chat_open_v237(${q(C)})`),'public.hochu_direct_chats_v237',`${q(A)} in(user_low,user_high)`],
  ['личное сообщение',()=>run(A,`select public.hochu_direct_send_v237(${q(chat)},'Привет, есть вопрос')`),'public.hochu_direct_messages_v237',`chat_id=${q(chat)}`],
  ['вопрос к желанию',()=>run(A,`select public.hochu_question_ask_v249(${q(WB)},'Подойдёт ли новая кофемашина?')`),'hochu_questions_private.questions',`request_id=${q(WB)}`],
  ['ответ к желанию',()=>run(A,`select public.hochu_question_answer_v249(${q(Q)},'Подойдёт новая модель')`),'hochu_questions_private.questions',`id=${q(Q)}`],
  ['видимость сообщества',()=>social(A,'settings_save',settings),'hochu_social_private.settings',`user_id=${q(A)}`],
  ['запись сообщества',()=>social(A,'post_create',{kind:'post',category:'Электроника',body:'Обсуждаем кофемашины и модели'}),'hochu_social_private.posts',`author_id=${q(A)}`],
  ['комментарий',()=>social(A,'comment_add',{kind:'wish',id:WB,body:'Какая кофемашина нужна?'}),'hochu_social_private.comments',`author_id=${q(A)}`],
  ['новая подписка на человека',()=>social(A,'follow_set',{user_id:C,follow:true}),'hochu_social_private.follows',`user_id=${q(A)}`],
  ['повтор встречи',()=>meet(A,'repeat',{id:priorMeet}),'gimi_meet_private.meets',`author_id=${q(A)}`],
  ['новая отметка о встрече',()=>meet(A,'interest',{id:m2,on:true}),'gimi_meet_private.interests',`user_id=${q(A)}`],
  ['подписка на желания',()=>run(A,`insert into public.seller_subscriptions(seller_id,category,city) values(${q(A)},'Электроника','Тюмень')`),'public.seller_subscriptions',`seller_id=${q(A)}`],
  ['сохранённый поиск',()=>run(A,`insert into public.saved_searches(user_id,name,query) values(${q(A)},'Кофе','кофемашина')`),'public.saved_searches',`user_id=${q(A)}`],
  ['публичность включить',()=>run(A,`select public.gimmi_publicity_save(true,true,${q(pubRevision)})`),'gimmi_v157_private.publicity',`user_id=${q(A)}`]
];
for(const [name,act,table,where] of actions){
  calm(); const before=same(table,where), r=act();
  check('941 отказ без изменения: '+name,()=>{assert.equal(r.err,reason,JSON.stringify(r));assert.equal(same(table,where),before)});
}
check('941 разрешены снятие отметки, отписка, выход из сообщества и отключение публичности',()=>{
  result(meet(A,'interest',{id:m1,on:false}));result(social(A,'follow_set',{user_id:B,follow:false}));result(social(A,'community_set',{category:'Электроника',join:false}));
  result(run(A,`update public.seller_subscriptions set enabled=false where id=${q(subscription)}`)); result(run(A,`update public.saved_searches set enabled=false where id=${q(search)}`));
  result(run(A,`select public.gimmi_publicity_save(false,false,${q(pubRevision)})`));result(social(A,'settings_save',{...settings,enabled:false,presence:false}));
  assert.equal(count('gimi_meet_private.interests',`meet_id=${q(m1)} and user_id=${q(A)}`),'0');
  assert.equal(admin(`select enabled from public.seller_subscriptions where id=${q(subscription)}`),'f');
  assert.equal(admin(`select enabled from public.saved_searches where id=${q(search)}`),'f');
  result(run(A,`delete from public.seller_subscriptions where id=${q(subscription)}`)); result(run(A,`delete from public.saved_searches where id=${q(search)}`));
  assert.equal(count('public.seller_subscriptions',`id=${q(subscription)}`),'0');assert.equal(count('public.saved_searches',`id=${q(search)}`),'0');
});
check('941 действующая сделка и поддержка остаются доступны',()=>{
  calm();result(run(A,`insert into public.messages(offer_id,sender_id,body) values(${q(offer)},${q(A)},'Продолжаем доставку монитора')`));
  calm();result(rpc(A,'hochu_service_v30','ticket_create',{id:crypto.randomUUID(),subject:'Помощь с согласием',category:'account',body:'Прошу разъяснить, как вернуть согласие'}));
  assert.equal(count('public.messages',`offer_id=${q(offer)} and sender_id=${q(A)} and body='Продолжаем доставку монитора'`),'1');
});
check('941 разрешены жалоба, выгрузка данных, спор и завершение действующей сделки',()=>{
  calm();result(run(A,`insert into public.hochu_reports(reporter_id,target_type,target_id,reason,details) values(${q(A)},'request',${q(WB)},'other','Проверка разрешения жалобы')`));
  assert.equal(count('public.hochu_reports',`reporter_id=${q(A)} and target_id=${q(WB)}`),'1');
  assert(data(run(A,'select public.gimi_data_export_v144()'))['Согласия']);
  result(growth(A,'case_open',{deal_id:disputeDeal,reason:'В товаре обнаружился дефект после доставки'}));
  assert.equal(count('hochu_growth_private.cases',`deal_id=${q(disputeDeal)} and status='open'`),'1');
  result(step(A,completeDeal,'received'));
  assert.equal(admin(`select status from public.deals where id=${q(completeDeal)}`),'completed');
});
accept(A);
for(const [name,act] of actions){calm();check('941 после принятия: '+name,()=>result(act()))}
// Если в будущем подключат новую таблицу к общей защите, неизвестный формат не должен молча разрешить запись.
const unknownActor=user('a66unknown');revoke(unknownActor);
const unknownTable='public.a66_fixture_consent_unknown';
admin(`create table ${unknownTable}(actor_id uuid not null);alter table ${unknownTable} enable row level security;
  grant insert,select on ${unknownTable} to authenticated;
  create policy fixture_owner on ${unknownTable} to authenticated using(actor_id=auth.uid()) with check(actor_id=auth.uid());
  create trigger aa_consent_revoked_write before insert on ${unknownTable} for each row execute function gimmi_v157_private.guard_revoked_write()`);
try {
  const write=()=>run(unknownActor,`insert into ${unknownTable}(actor_id) values(${q(unknownActor)})`);
  check('941 неизвестная прикладная таблица: защита закрыта при отзыве согласия',()=>{
    assert.equal(write().err,reason);assert.equal(count(unknownTable),'0');
    accept(unknownActor);result(write());assert.equal(count(unknownTable),'1');
  });
} finally {admin(`drop table ${unknownTable}`);}
// 955: один продавец недоступен, второй покупатель вступает; при другом предложении запуск по действующему.
const S=user('a66seller'),T=user('a66seller2');
const group=t=>admin(`insert into public.hochu_crowd_campaigns_v200(creator_id,title,category,city,description,target_size,ends_at,wanted_price) values(${q(B)},${q(t)},'Электроника','Екатеринбург','Объединяем закупку',10,now()+interval '5 days',3000) returning id`);
const join=(u,g)=>{calm();return run(u,`select public.hochu_crowd_membership_v200(${q(g)}::uuid,true)`)};
const bid=(u,g,price)=>{calm();const b=result(run(u,`select public.hochu_crowd_bid_v200(${q(g)}::uuid,3,${price},'Есть в наличии')`));result(run(u,`select public.hochu_crowd_set_auto_open_v212(${q(b)}::uuid,true)`));return b};
const detail=(g)=>data(rpc(C,'hochu_crowd_v43','detail',{id:g}));
const g1=group('Общая покупка кофемашин'),g2=group('Общая покупка мониторов');result(join(B,g1));result(join(B,g2));
const bad1=bid(S,g1,2500),bad2=bid(S,g2,2500),good=bid(T,g2,2600);revoke(S);
check('955 недействующая цена и следующий порог не обещаются',()=>{
  const one=detail(g1),two=detail(g2);
  assert.equal(one.best_price,null);assert.equal(one.next_discount,null);assert(!one.bids.some(b=>b.id===bad1));
  assert.equal(two.next_discount.unit_price,2600);assert(!two.bids.some(b=>b.id===bad2));
});
check('955 оба покупателя вступили, новая сделка с отозвавшим не создана',()=>{
  result(join(C,g1));result(join(D,g1));assert.equal(count('public.hochu_crowd_members_v200',`campaign_id=${q(g1)}`),'3');
  assert.equal(count('public.hochu_crowd_deals_v210',`campaign_id=${q(g1)}`),'0');
  assert.equal(run(S,`select public.hochu_crowd_open_deal_v211(${q(bad1)}::uuid)`).err,'Предложение недоступно');
  assert.equal(count('public.hochu_crowd_deals_v210',`campaign_id=${q(g1)}`),'0');
});
check('955 запуск по другому продавцу и верная цена',()=>{
  result(join(C,g2));result(join(D,g2));assert.equal(count('public.hochu_crowd_members_v200',`campaign_id=${q(g2)}`),'3');
  assert.equal(admin(`select bid_id from public.hochu_crowd_deals_v210 where campaign_id=${q(g2)} and status='confirming'`),good);
  assert.equal(detail(g2).best_price,2600);
});
// Имитируем отзыв в узком промежутке между выбором цены и вставкой подтверждения.
const g3=group('Общая покупка с гонкой согласия');result(join(B,g3));result(join(C,g3));const raceBid=bid(T,g3,2700);
const triggerName='zz_a66_fixture_consent_race';
admin(`create function gimmi_crowd.a66_fixture_consent_race() returns trigger language plpgsql set search_path='' as $$begin
  if new.campaign_id=${q(g3)}::uuid then raise exception 'Продавец сейчас недоступен. Выбери другое предложение.' using errcode='42501';end if;return new;
end$$; create trigger ${triggerName} before insert on public.hochu_crowd_deals_v210 for each row execute function gimmi_crowd.a66_fixture_consent_race()`);
try {
  check('955 известный отказ автозапуска не откатывает вступление',()=>{
    result(join(D,g3));assert.equal(count('public.hochu_crowd_members_v200',`campaign_id=${q(g3)}`),'3');
    assert.equal(count('public.hochu_crowd_deals_v210',`campaign_id=${q(g3)}`),'0');
  });
} finally {admin(`drop trigger ${triggerName} on public.hochu_crowd_deals_v210; drop function gimmi_crowd.a66_fixture_consent_race()`);}
check('955 после устранения гонки действующий автозапуск доступен',()=>{
  admin(`select public.hochu_crowd_auto_open_internal_v212(${q(g3)}::uuid)`);
  assert.equal(admin(`select bid_id from public.hochu_crowd_deals_v210 where campaign_id=${q(g3)} and status='confirming'`),raceBid);
});
// 962: доступ имеет правообладатель, участникам остаются отдельные строки экспорта.
const accessReason='Проверка по обращению покупателя';
const open=(u,d,r)=>rpc(u,'hochu_growth_v26','deal_context',{deal_id:d,reason:r});
check('962 посторонний и модератор без связанного обращения не открывают сделку',()=>{
  assert.equal(open(C,deal,accessReason).err,'Сделка недоступна');assert.equal(open(M,deal,accessReason).err,'Сделка недоступна');
});
check('962 владелец видит причину, оба участника, одна строка; гость и посторонний журнал не видят',()=>{
  assert.equal(open(O,deal,'').err,'Укажи причину просмотра сделки');result(open(O,deal,accessReason));
  const rows=data(rpc(O,'gimmi_admin_users_v156','views')).filter(x=>x.deal_id===deal);
  assert.equal(rows.length,1,JSON.stringify(rows));assert.equal(rows[0].kind,'deal');assert.equal(rows[0].reason,accessReason);
  assert.deepEqual([...rows[0].target_ids].sort(),[A,B].sort());assert(rows[0].target_name.includes('a66withdraw')&&rows[0].target_name.includes('a66buyer'));
  assert.equal(count('gimmi_v156_private.card_views',`deal_id=${q(deal)} and admin_id=${q(O)}`),'2');
  assert(!rpc(null,'gimmi_admin_users_v156','views').ok);assert(!rpc(C,'gimmi_admin_users_v156','views').ok);
  result(open(O,deal,accessReason));
  assert.equal(data(rpc(O,'gimmi_admin_users_v156','views')).filter(x=>x.deal_id===deal).length,2);
  assert.equal(data(rpc(O,'gimmi_admin_users_v156','card',{id:A})).views.filter(v=>v.admin_id===O).length,1); // карточка не выдаёт просмотр сделки за просмотр карточки
  assert(open(M,disputeDeal,'').ok);
  const related=data(rpc(M,'gimmi_admin_users_v156','views')).filter(x=>x.deal_id===disputeDeal);
  assert.equal(related.length,1);assert.equal(related[0].reason,'Спор, жалоба или обращение по сделке');
});
// Старые записи одной транзакции: однозначные пары восстанавливаем, сомнительные не объединяем.
check('962 legacy: два однозначных просмотра раздельно, неоднозначные записи без ложной пары',()=>{
  const legacyAt=admin('select clock_timestamp()::text');
  const insertLegacy=(why,ids)=>admin(`insert into gimmi_v156_private.card_views(admin_id,target_id,deal_id,reason,at) values ${ids.map(t=>`(${q(O)},${q(t)},${q(deal)},${q(why)},${q(legacyAt)})`).join(',')}`);
  insertLegacy('Однозначная прежняя история',[A,B,B,A]);
  insertLegacy('Неоднозначная прежняя история',[A,B,A]);
  insertLegacy('Неоднозначные повторы участника',[A,A,B,B]);
  const rows=data(rpc(O,'gimmi_admin_users_v156','views')).filter(x=>x.deal_id===deal);
  const clear=rows.filter(x=>x.reason==='Однозначная прежняя история');
  assert.equal(clear.length,2,JSON.stringify(clear));assert(clear.every(x=>x.kind==='deal'&&x.target_ids.length===2));
  for (const [why,size] of [['Неоднозначная прежняя история',3],['Неоднозначные повторы участника',4]]) {
    const unclear=rows.filter(x=>x.reason===why);
    assert.equal(unclear.length,size,JSON.stringify(unclear));assert(unclear.every(x=>x.kind==='legacy'&&x.target_ids.length===1));
  }
});
// 993: старый интерфейс сохраняет прежний журнал; новая форма отмечает только показанные редакции.
const notices=JSON.parse(admin("select jsonb_object_agg(doc,revision::text) from gimmi_v157_private.doc_revisions where doc in ('posting-rules','prohibited','recommendations')"));
const signup=(seen,source='email')=>admin(`insert into auth.users(email,raw_user_meta_data) values(${q('a66new-'+crypto.randomUUID()+'@test.local')},${q(JSON.stringify({gimmi_consent:{docs:['terms','rules','consent','privacy'],source,...(seen?{notices:seen}:{})}}))}::jsonb) returning id`);
const fresh=signup(notices),old=signup(null),stale=signup({...notices,prohibited:'2020-01-01'}),nonEmail=signup(notices,'phone');
check('993 новые ссылки — три уведомления без лишних принятий; старый клиент ничего лишнего не записывает',()=>{
  assert.equal(count('gimmi_v157_private.consents',`user_id=${q(fresh)} and doc in ('posting-rules','prohibited','recommendations') and kind='notified'`),'3');
  assert.equal(data(run(fresh,'select public.gimmi_consent_status_v157()')).notices.length,0);
  assert.equal(data(run(old,'select public.gimmi_consent_status_v157()')).notices.length,3);
  assert.deepEqual(data(run(stale,'select public.gimmi_consent_status_v157()')).notices.map(x=>x.doc),['prohibited']);
  assert.equal(data(run(nonEmail,'select public.gimmi_consent_status_v157()')).notices.length,3);
});
check('993 следующая редакция становится новым уведомлением',()=>{
  admin("update gimmi_v157_private.doc_revisions set revision=revision+1 where doc='prohibited'");
  try { assert.deepEqual(data(run(fresh,'select public.gimmi_consent_status_v157()')).notices.map(x=>x.doc),['prohibited']); }
  finally {admin("update gimmi_v157_private.doc_revisions set revision=revision-1 where doc='prohibited'")}
});
console.log('audit66 consent/db: '+n+' проверок');
