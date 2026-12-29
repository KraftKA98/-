-- Пп. 876,877,878,879,912,914,915,916. Только синтетическая база; транзакция с откатом.
\set QUIET on
begin;
create function pg_temp.actor(u uuid) returns void language sql as $$
 select set_config('request.jwt.claims', json_build_object('sub',u,'role','authenticated')::text,true);
$$;
create function pg_temp.denied(q text, expected text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm = expected then return; end if;
    raise exception 'Не тот отказ: %, ожидался %',sqlerrm,expected;
  end;
  raise exception 'Не получен отказ: %',expected;
end $$;

do $$
declare b uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); own uuid:=gen_random_uuid();
  m uuid:=gen_random_uuid(); r uuid:=gen_random_uuid(); r2 uuid:=gen_random_uuid(); r3 uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); o2 uuid:=gen_random_uuid(); o3 uuid:=gen_random_uuid(); d uuid:=gen_random_uuid();
  d2 uuid:=gen_random_uuid(); doc uuid:=gen_random_uuid(); dispute uuid:=gen_random_uuid(); v_meet uuid; v_prop uuid; j jsonb; grp uuid:=gen_random_uuid();
  old_path text; new_path text; bad_path text; corp_path text; doc_path text;
  revoked_msg text:='Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт';
  photo_msg text:='После выбора продавца фотографии предложения менять нельзя';
begin
  insert into auth.users(id,email,created_at)
  select x,'tfinal54-'||x||'@example.test',now()-interval '120 days' from unnest(array[b,s,a,own,m]) x;
  insert into public.profiles(id,display_name,city) select x,'Тестовый человек','Пермь' from unnest(array[b,s,a,own,m]) x on conflict do nothing;
  insert into public.hochu_admins(user_id) values(a),(own);
  insert into public.hochu_owners(user_id) values(own);
  perform gimmi_v157_private.record_consents(b,array['terms','rules','consent','privacy'],'email',null);
  perform gimmi_v157_private.record_consents(s,array['terms','rules','consent','privacy'],'email',null);
  set local session_replication_role=replica;
  insert into public.requests(id,buyer_id,title,description,category,city,budget,status,valid_for_days,expires_at,last_confirmed_at)
    values(r,b,'Синтетическое желание','Тест','Разное','Пермь',9000,'open',30,now()+interval '10 days',now()),
          (r2,b,'Синтетическая сделка','Тест','Разное','Пермь',9000,'closed',30,now()+interval '10 days',now()),
          (r3,b,'Синтетическое второе желание','Тест','Разное','Пермь',9000,'open',30,now()+interval '10 days',now());
  insert into public.offers(id,request_id,seller_id,price,description) values(o,r,s,8000,'Тест'),(o2,r2,s,8000,'Тест'),(o3,r3,s,8000,'Тест');
  insert into public.deals(id,request_id,offer_id,buyer_id,seller_id,status,quantity,offer_price,offer_description)
    values(d,r,o,b,s,'cancelled',1,8000,'Тест'),(d2,r2,o2,b,s,'selected',1,8000,'Тест');
  set local session_replication_role=origin;
  -- 876: наличие отменённой сделки не мешает паузе и возврату.
  perform gimmi_market.pause_author(b,false);
  assert (select status from public.requests where id=r)='closed','876: пауза';
  perform gimmi_market.resume_author(b,false);
  assert (select status from public.requests where id=r)='open','876: возврат';
  perform pg_temp.actor(b);
  perform public.gimmi_consent_revoke();
  assert public.gimmi_consent_status_v157()->>'revoked'='true','877: правдивый статус';
  assert (select status from public.requests where id=r)='closed','876: отзыв с отменённой сделкой';
  perform pg_temp.denied(format('update public.requests set status=''open'' where id=%L',r),revoked_msg);
  perform pg_temp.denied(format('insert into public.requests(buyer_id,title,category,city,budget) values(%L,''Желание'',''Разное'',''Пермь'',1000)',b),revoked_msg);
  perform pg_temp.denied(format('update public.profiles set about=''Тест'' where id=%L',b),revoked_msg);
  perform pg_temp.denied(format('insert into public.messages(offer_id,sender_id,body) values(%L,%L,''Тест'')',o,b),revoked_msg);
  -- Действующая сделка и экспорт не блокируются.
  insert into public.messages(offer_id,sender_id,body) values(o2,b,'Сделка продолжается');
  j:=public.gimi_data_export_v144();
  assert j is not null;
  perform public.gimmi_consent_accept_v157(array['consent'],'prompt');
  assert (select status from public.requests where id=r)='open','876: новое согласие вернуло желание';
  -- 914: открытая встреча и группа становятся недоступными; прежнее предложение отмечено.
  perform pg_temp.actor(s);
  set local session_replication_role=replica;
  insert into public.hochu_crowd_campaigns_v200(id,creator_id,title,category,city,target_size,status,ends_at)
    values(grp,s,'Группа для проверки','Разное','Пермь',3,'open',now()+interval '10 days');
  insert into gimi_meet_private.meets(author_id,title,format,city,needed,status,terms_version)
    values(s,'Встреча для проверки','football','Пермь',2,'gathering',0) returning id into v_meet;
  insert into gimi_meet_private.interests(meet_id,user_id) values(v_meet,m);
  set local session_replication_role=origin;
  assert gimi_meet_private.gimmi_paused(v_meet) is null;
  assert (select hochu_crowd_media_private.visible(c) from public.hochu_crowd_campaigns_v200 c where id=grp);
  perform pg_temp.actor(s);
  perform public.gimmi_consent_revoke();
  perform pg_temp.denied(format('insert into public.offers(request_id,seller_id,price,description) values(%L,%L,7000,''Тест'')',r,s),revoked_msg);
  perform pg_temp.actor(b);
  assert gimi_meet_private.gimmi_paused(v_meet)='organizer';
  assert not (select hochu_crowd_media_private.visible(c) from public.hochu_crowd_campaigns_v200 c where id=grp);
  perform pg_temp.denied(format('select public.hochu_crowd_membership_v200(%L,true)',grp),'Организатор сейчас недоступен');
  assert exists (select 1 from jsonb_array_elements(public.gimi_states_v121()->'offers') x where x->>'seller_off'='true'),'914: предложению пометка';
  perform pg_temp.actor(s);
  perform public.gimmi_consent_accept_v157(array['consent'],'prompt');
  assert not gimmi_crowd.organizer_gone(s),'914: доступ вернулся';
  assert gimi_meet_private.gimmi_paused(v_meet) is null;
  assert (select hochu_crowd_media_private.visible(c) from public.hochu_crowd_campaigns_v200 c where id=grp);
  -- 912: замена до выбора работает, скрытый или непроверенный файл не принимается.
  old_path:=s||'/'||o||'/'||gen_random_uuid()||'.jpg';
  new_path:=s||'/'||o||'/'||gen_random_uuid()||'.jpg';
  bad_path:=s||'/'||o||'/'||gen_random_uuid()||'.jpg';
  insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'hochu-offer-images',old_path),
    (gen_random_uuid(),'hochu-offer-images',new_path),(gen_random_uuid(),'hochu-offer-images',bad_path);
  perform public.gimi_image_checked_v116('hochu-offer-images',old_path,100,100,1000);
  perform public.gimi_image_checked_v116('hochu-offer-images',new_path,100,100,1000);
  update gimi_private.image_check_config_v116 set required=true;
  insert into public.offer_images(offer_id,path) values(o,old_path);
  assert (public.gimi_photo_replace_v147(old_path,new_path)->>'ok')::boolean;
  perform pg_temp.denied(format('select public.gimi_photo_replace_v147(%L,%L)',new_path,bad_path),'Фотография не прошла проверку. Загрузи её ещё раз');
  perform public.gimi_image_checked_v116('hochu-offer-images',bad_path,100,100,1000);
  insert into gimmi_moderation.hidden_photos(bucket,path,author_id,target_id,reason) values('hochu-offer-images',bad_path,s,o,'Тест');
  perform pg_temp.denied(format('select public.gimi_photo_replace_v147(%L,%L)',new_path,bad_path),'Это фото скрыл модератор. Добавь другое');
  assert exists(select 1 from public.offer_images where offer_id=o and path=new_path);
  old_path:=s||'/'||o2||'/'||gen_random_uuid()||'.jpg';
  insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'hochu-offer-images',old_path);
  set local session_replication_role=replica;
  insert into public.offer_images(offer_id,path) values(o2,old_path);
  set local session_replication_role=origin;
  perform pg_temp.denied(format('insert into public.offer_images(offer_id,path) values(%L,%L)',o2,bad_path),photo_msg);
  new_path:=s||'/'||o2||'/'||gen_random_uuid()||'.jpg';
  insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'hochu-offer-images',new_path);
  perform public.gimi_image_checked_v116('hochu-offer-images',new_path,100,100,1000);
  perform pg_temp.denied(format('select public.gimi_photo_replace_v147(%L,%L)',old_path,new_path),photo_msg);
  perform pg_temp.denied(format('delete from storage.objects where name=%L',old_path),photo_msg);
  assert exists(select 1 from storage.objects where name=old_path);
  -- 915: корпоративные условия после выбора и прямое удаление связанного файла.
  corp_path:=s||'/'||r2||'/'||gen_random_uuid()||'.pdf';
  insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'gimi-corp-files-v145',corp_path);
  set local session_replication_role=replica;
  insert into gimi_v145_private.corp_offers(offer_id,seller_id,vat,file) values(o2,s,'with',jsonb_build_object('path',corp_path));
  set local session_replication_role=origin;
  perform pg_temp.denied(format('select public.gimi_corp_offer_save_v145(%L,%L)',o2,'{"vat":"without"}'),'Продавец уже выбран: условия меняются в сделке, с согласия покупателя');
  perform pg_temp.denied(format('delete from storage.objects where name=%L',corp_path),'Сначала убери файл из корпоративного заказа или предложения');
  doc_path:=d2||'/'||gen_random_uuid()||'.pdf';
  insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'gimmi-docs-v151',doc_path);
  insert into gimmi_v151_demand.documents(id,deal_id,uploader_id,path) values(doc,d2,s,doc_path);
  -- 916: без дела модератору доступа нет; владелец обязан назвать причину.
  perform pg_temp.actor(a);
  perform pg_temp.denied(format('select hochu_growth_private.deal_api(''deal_context'',jsonb_build_object(''deal_id'',%L::uuid))',d2),'Сделка недоступна');
  perform pg_temp.actor(own);
  perform pg_temp.denied(format('select hochu_growth_private.deal_api(''deal_context'',jsonb_build_object(''deal_id'',%L::uuid))',d2),'Укажи причину просмотра сделки');
  perform hochu_growth_private.deal_api('deal_context',jsonb_build_object('deal_id',d2,'reason','Тест контроля'));
  assert (select count(*) from gimmi_v156_private.card_views where target_id=b and deal_id=d2)=1;
  insert into hochu_growth_private.cases(id,deal_id,opened_by,reason,status) values(dispute,d2,b,'Тестовая претензия','open');
  perform pg_temp.actor(a);
  perform hochu_growth_private.deal_api('deal_context',jsonb_build_object('deal_id',d2));
  assert (select count(*) from gimmi_v156_private.card_views where target_id=b and deal_id=d2)=2;
  perform pg_temp.actor(s);
  perform pg_temp.denied(format('select public.gimmi_demand_doc_delete_v151(%L)',doc),'Документ нельзя удалить, пока открыт спор');
  assert (select path from gimmi_v151_demand.documents where id=doc)=doc_path;
  delete from hochu_growth_private.cases where id=dispute;
  assert public.gimmi_demand_doc_delete_v151(doc)=doc_path;
  assert (select removed_at is not null from gimmi_v151_demand.documents where id=doc);
  delete from storage.objects where name=doc_path;
  assert not exists(select 1 from storage.objects where name=doc_path);
  -- 878: срок набора прошёл, подтверждение ещё открыто. Выход — отказ; новое вступление закрыто.
  declare
    c uuid:=gen_random_uuid(); bid uuid:=gen_random_uuid(); cd uuid:=gen_random_uuid();
  begin
    set local session_replication_role=replica;
    insert into public.hochu_crowd_campaigns_v200(id,creator_id,title,category,city,target_size,status,ends_at)
      values(c,b,'Тест группы','Разное','Пермь',3,'closed',now()-interval '1 minute');
    insert into public.hochu_crowd_members_v200(campaign_id,buyer_id) values(c,b),(c,m);
    insert into public.hochu_crowd_bids_v200(id,campaign_id,seller_id,min_buyers,unit_price) values(bid,c,s,2,1000);
    insert into public.hochu_crowd_deals_v210(id,campaign_id,bid_id,seller_id,locked_price,min_buyers,confirmation_deadline) values(cd,c,bid,s,1000,2,now()+interval '1 day');
    insert into public.hochu_crowd_deal_buyers_v214(deal_id,buyer_id) values(cd,b),(cd,m);
    insert into public.hochu_crowd_confirmations_v210(deal_id,buyer_id,decision) values(cd,m,'confirmed');
    set local session_replication_role=origin;
    perform pg_temp.actor(a);
    perform pg_temp.denied(format('select public.hochu_crowd_membership_v200(%L,true)',c),'Group closed');
    perform pg_temp.actor(m);
    perform public.hochu_crowd_membership_v200(c,false);
    assert not exists(select 1 from public.hochu_crowd_members_v200 where campaign_id=c and buyer_id=m);
    assert (select decision from public.hochu_crowd_confirmations_v210 where deal_id=cd and buyer_id=m)='declined';
  end;
  -- 879 и 904: три встречи, явные ответы и итог.
  for i in 1..3 loop
    set local session_replication_role=replica;
    insert into gimi_meet_private.meets(author_id,title,format,city,needed,status,terms_version)
      values(b,'Тест скрытой встречи '||i,'football','Пермь',2,'booked',1) returning id into v_meet;
    insert into gimi_meet_private.proposals(meet_id,proposer_id,starts_at,address,price_per_person,confirm_deadline,status)
      values(v_meet,s,case when i=3 then now()+interval '2 days' else now()+interval '15 minutes' end,'Тестовый адрес',0,now()+interval '1 minute','accepted') returning id into v_prop;
    update gimi_meet_private.meets set chosen_proposal_id=v_prop,expires_at=now()-interval '1 day',hidden_at=case when i=1 then now() end where id=v_meet;
    insert into gimi_meet_private.confirmations(meet_id,user_id,terms_version,state) values(v_meet,b,1,'confirmed'),(v_meet,m,1,'confirmed');
    insert into gimi_meet_private.interests(meet_id,user_id) values(v_meet,b),(v_meet,m) on conflict do nothing;
    set local session_replication_role=origin;
    perform pg_temp.actor(s);
    if i=1 then
      perform pg_temp.denied(format('select public.gimi_meet_v101(''change_terms'',jsonb_build_object(''id'',%L::uuid))',v_meet),'Модератор скрыл встречу. Дождись решения или отмени её');
      perform pg_temp.denied(format('select public.gimi_meet_v101(''mark_booked'',jsonb_build_object(''id'',%L::uuid))',v_meet),'Модератор скрыл встречу. Дождись решения или отмени её');
      update gimi_meet_private.proposals set starts_at=now()-interval '7 hours',confirm_deadline=now()-interval '8 hours' where id=v_prop;
      perform gimi_meet_private.close_due();
      assert (select closed_reason from gimi_meet_private.meets where id=v_meet)='Встреча была приостановлена модератором';
      assert not exists(select 1 from gimi_meet_private.outcomes where meet_id=v_meet);
    else
      perform public.gimi_meet_v101('withdraw',jsonb_build_object('id',v_meet,'proposal_id',v_prop));
      if i=2 then
        assert (select finish from gimi_meet_private.meets where id=v_meet)='day_cancel';
        assert (select status from gimi_meet_private.meets where id=v_meet)='cancelled';
      else
        assert (select status from gimi_meet_private.meets where id=v_meet)='gathering';
        assert (select expires_at from gimi_meet_private.meets where id=v_meet)>=now()+interval '3 days';
      end if;
    end if;
  end loop;
  raise notice 'ok final54: 876,877,878,879,904,912,914,915,916';
end $$;

rollback;
