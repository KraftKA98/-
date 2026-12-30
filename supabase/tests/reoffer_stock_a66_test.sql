-- Аудит 66, пп. 965/985: отсутствие, продажа, ещё одна вещь, немедленная отмена и точный предварительный отбор.
\set QUIET on
begin;
do $$
declare s uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); win uuid:=gen_random_uuid(); b2 uuid:=gen_random_uuid(); b3 uuid:=gen_random_uuid();
  origin uuid:=gen_random_uuid(); target uuid:=gen_random_uuid(); nextw uuid:=gen_random_uuid(); miss uuid:=gen_random_uuid(); src uuid:=gen_random_uuid(); chosen uuid:=gen_random_uuid(); rep uuid:=gen_random_uuid();
  title0 text:='ПроверкаА66-'||src::text; due date:=(now() at time zone 'Europe/Moscow')::date+5; p uuid; old_watch timestamptz; old_changed timestamptz; result jsonb; action text; hint text;
begin
 set local session_replication_role=replica;
 insert into auth.users(id,email) values(s,s||'@test.local'),(b,b||'@test.local'),(win,win||'@test.local'),(b2,b2||'@test.local'),(b3,b3||'@test.local');
 insert into public.profiles(id,display_name) values(s,'Продавец'),(b,'Первый покупатель'),(win,'Победитель'),(b2,'Второй покупатель'),(b3,'Третий покупатель');
 insert into public.requests(id,buyer_id,title,description,category,city,budget,status,created_at,expires_at)
 values(origin,b,title0,'Нужен чайник','Электроника','Екатеринбург',1500,'open',now()-interval '10 days',now()+interval '20 days'),
 (target,b2,title0,'Нужен чайник','Электроника','Екатеринбург',1500,'open',now()-interval '1 hour',now()+interval '20 days'),
 (nextw,b3,title0,'Нужен чайник','Электроника','Екатеринбург',1500,'open',now(),now()+interval '20 days'),
 (miss,b3,title0,'Нужен чайник','Электроника','Тюмень',1500,'open',now(),now()+interval '20 days');
 insert into public.offers(id,request_id,seller_id,price,description) values(src,origin,s,900,'Чайник'),(chosen,origin,win,1200,'Чайник'),(rep,target,s,900,'Чайник');
 insert into public.deals(request_id,offer_id,buyer_id,seller_id,status) values(origin,chosen,b,win,'selected');
 set local session_replication_role=origin;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',s,'role','authenticated')::text,true);
 -- Maintenance reads are permitted, including a never-opened stock item, but must leave no row.
 update gimmi_maintenance.state set enabled=true,until_at=now()+interval '1 hour' where singleton;
 execute 'set local role authenticated';
 result:=public.gimmi_reoffer('find',src,null);
 if result->>'state'<>'available' then raise exception 'FAIL frozen new stock read';end if;
 hint:=null;
 begin perform public.gimmi_reoffer('record',src,rep);exception when others then get stacked diagnostics hint=pg_exception_hint;end;
 if hint is distinct from 'maintenance' then raise exception 'FAIL frozen record mutation not fenced (hint %)',hint;end if;
 execute 'reset role';
 if exists(select from gimmi_reoffer.stock where source=src) then raise exception 'FAIL frozen read created stock';end if;
 update gimmi_maintenance.state set enabled=false,until_at=null where singleton;
 perform public.gimmi_reoffer('watch',src,null);
 perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due));
 select id into p from gimmi_absence.periods where seller_id=s and summary_at is null;
 update gimmi_absence.periods set started_at=now()-interval '2 hours' where id=p;
 -- Для подборки на время отсутствия используем ещё не отправленное следующее желание.
 set local session_replication_role=replica;update public.requests set created_at=now()-interval '30 minutes' where id=nextw;set local session_replication_role=origin;
 perform gimmi_reoffer.notify((select n from public.requests n where n.id=nextw));
 if exists(select from public.notifications where recipient_id=s and offer_id=src and title='Появилось желание для твоей вещи') then raise exception 'FAIL подсказка во время отсутствия'; end if;
 perform public.gimmi_seller_absence('end','{}');perform gimmi_absence.finish_due(s);
 if not exists(select from public.notifications where recipient_id=s and title='Пока тебя не было' and body like '%Подходящих желаний для твоих вещей: 1.%') then raise exception 'FAIL нет сводки повторных желаний'; end if;
 perform public.gimmi_reoffer('record',src,rep);
 perform public.gimmi_seller_absence('set',jsonb_build_object('return_on',due));
 set local session_replication_role=replica;
 insert into public.deals(request_id,offer_id,buyer_id,seller_id,status,selected_at,completed_at) values(target,rep,b2,s,'completed',now()-interval '1 minute',clock_timestamp());
 update public.requests set created_at=clock_timestamp() where id=nextw;
 set local session_replication_role=origin;
 -- A completed reoffer is reported as available during maintenance, without resetting
 -- the stored watch (or its deadlines); new user writes still hit the real fence.
 select watch_until,changed_at into old_watch,old_changed from gimmi_reoffer.stock where source=src;
 update gimmi_maintenance.state set enabled=true,until_at=now()+interval '1 hour' where singleton;
 execute 'set local role authenticated';
 if public.gimmi_reoffer('state',src,null)->>'state'<>'available' then raise exception 'FAIL frozen state read';end if;
 result:=public.gimmi_reoffer('find',src,null);
 if result->>'state'<>'available' then raise exception 'FAIL frozen completed stock read';end if;
 foreach action in array array['sold','watch'] loop
   hint:=null;
   begin perform public.gimmi_reoffer(action,src,rep); exception when others then get stacked diagnostics hint=pg_exception_hint; end;
   if hint is distinct from 'maintenance' then raise exception 'FAIL frozen % mutation not fenced (hint %)',action,hint;end if;
 end loop;
 execute 'reset role';
 if not exists(select from gimmi_reoffer.stock where source=src and state='watch' and watch_until=old_watch and changed_at=old_changed) then raise exception 'FAIL frozen read changed watch';end if;
 update gimmi_maintenance.state set enabled=false,until_at=null where singleton;
 perform gimmi_reoffer.notify((select n from public.requests n where n.id=nextw));
 if exists(select from public.notifications where recipient_id=s and offer_id=src and title='Появилось желание для твоей вещи') then raise exception 'FAIL вещь уже продана, но подсказка пришла'; end if;
 if gimmi_reoffer.finish_stock()<>0 then raise exception 'FAIL подсказка о наличии во время отсутствия';end if;
 perform public.gimmi_seller_absence('end','{}');perform gimmi_absence.finish_due(s);
 if gimmi_reoffer.finish_stock()<>1 then raise exception 'FAIL подписка не остановлена';end if;
 if (select state from gimmi_reoffer.stock where source=src)<>'available' or not exists(select from public.notifications where recipient_id=s and offer_id=src and title='Есть ещё такая вещь?') then raise exception 'FAIL не предложили подтвердить ещё одну вещь'; end if;
 if gimmi_reoffer.finish_stock()<>0 then raise exception 'FAIL повторная подсказка'; end if;
 -- Ещё одна вещь: явно подтверждённая новая подписка работает, и случайное «Уже продал» обратимо.
 perform public.gimmi_reoffer('watch',src,null);
 select watch_until into old_watch from gimmi_reoffer.stock where source=src;
 perform public.gimmi_reoffer('sold',src,null);
 update gimmi_maintenance.state set enabled=true,until_at=now()+interval '1 hour' where singleton;
 execute 'set local role authenticated';
 hint:=null;
 begin perform public.gimmi_reoffer('undo',src,null);exception when others then get stacked diagnostics hint=pg_exception_hint;end;
 if hint is distinct from 'maintenance' then raise exception 'FAIL frozen undo mutation not fenced (hint %)',hint;end if;
 execute 'reset role';
 if (select state from gimmi_reoffer.stock where source=src)<>'sold' then raise exception 'FAIL frozen undo changed stock';end if;
 update gimmi_maintenance.state set enabled=false,until_at=null where singleton;
 perform public.gimmi_reoffer('undo',src,null);
 if not exists(select from gimmi_reoffer.stock where source=src and state='watch' and watch_until=old_watch) then raise exception 'FAIL отмена не вернула подписку'; end if;
 perform public.gimmi_reoffer('sold',src,null);
 update gimmi_reoffer.stock set changed_at=clock_timestamp()-interval '1 minute' where source=src;
 begin perform public.gimmi_reoffer('undo',src,null);raise exception 'FAIL поздняя отмена';exception when sqlstate '55000' then if sqlerrm<>'Отмена уже недоступна' then raise;end if;end;
 if (select state from gimmi_reoffer.stock where source=src)<>'sold' then raise exception 'FAIL отказ изменил состояние'; end if;
 raise notice 'ok 965/985: пауза, краткая сводка, прекращение после продажи, ещё одна вещь и отмена/предел';
end $$;
rollback;
