-- Isolated integration test. All test users, notifications and campaign roll back.
begin;
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); r uuid; v jsonb; g uuid; n uuid;
begin
 insert into auth.users(id,email) values (a,a::text||'@example.invalid'),(b,b::text||'@example.invalid');
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
 select id into r from public.requests where status='open' and not is_hidden and expires_at>now()+interval '2 hours' limit 1;
 perform public.gimi_account_v149('watch','{"term":"айфон 18 про","city":"Екатеринбург"}');
 perform public.gimi_account_v149('later',jsonb_build_object('id',r,'at',now()+interval '1 hour'));
 update gimmi_market.later set due=now()-interval '1 minute' where actor=a;
 perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true);
 insert into public.hochu_crowd_campaigns_v200(creator_id,title,category,city,target_size,ends_at) values (b,'iPhone18Pro','Электроника','Екатеринбург',10,now()+interval '2 days') returning id into g;
 perform gimmi_market.tick();perform gimmi_market.tick();
 assert (select count(*) from public.notifications where recipient_id=a and title in ('Напоминание об отклике','Открыт набор в группу'))=2;
 select id into n from public.notifications where recipient_id=a and title='Открыт набор в группу';
 assert public.gimi_account_v149('target',jsonb_build_object('id',n)) is null;
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
 assert (public.gimi_account_v149('target',jsonb_build_object('id',n))->>'id')::uuid=g;
end $test$;
select 'OK' as notification_delivery;rollback;
