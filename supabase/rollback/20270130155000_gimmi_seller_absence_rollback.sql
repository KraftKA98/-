-- П. 932. Откат до начала использования функции. Не удаляем даты и заметки продавцов после запуска:
-- если записи уже появились, сначала нужен отдельный миграционный план сохранения действующих периодов.
set local lock_timeout='2s';
do $$begin
 if exists(select 1 from gimmi_absence.periods) then
   raise exception 'Откат отсутствия остановлен: есть данные продавцов. Нужен отдельный план сохранения этих данных.';
 end if;
end$$;
create function pg_temp.absence_unpatch(p_fn regprocedure,p_from text,p_to text) returns void language plpgsql as $$
declare v text:=pg_get_functiondef(p_fn);
begin
 if (length(v)-length(replace(v,p_from,'')))/length(p_from)<>1 then raise exception 'Откат паузы: отрывок не найден точно один раз в %',p_fn; end if;
 execute replace(v,p_from,p_to);
end $$;
select pg_temp.absence_unpatch('gimmi_outbox.request_mail(public.requests)','where c.request_id = n.id and not c.mailed and gimmi_absence.active(c.seller_id) is null
       and','where c.request_id = n.id and not c.mailed
       and');
select pg_temp.absence_unpatch('gimmi_ops_v151.cleanup()','perform gimmi_absence.finish_due(); return jsonb_build_object(''log''','return jsonb_build_object(''log''');
select pg_temp.absence_unpatch('gimi_private.push_on_notification_v67()',
 'if gimmi_absence.active(new.recipient_id) is not null and (new.title in (''Подходящая заявка'',''⭐ PRO · Умное совпадение'') or (new.title = ''Новое сообщение'' and not exists(select 1 from public.deals d where d.offer_id=new.offer_id and d.status=''selected''))) then return new; end if;
  if gimmi_push.skip(new.recipient_id, new.title, new.offer_id) then return new; end if;',
 'if gimmi_push.skip(new.recipient_id, new.title, new.offer_id) then return new; end if;');
select pg_temp.absence_unpatch('public.gimi_selection_v122(text,jsonb)','if p_action=''select'' then perform pg_advisory_xact_lock(hashtextextended(''gimmi-absence:''||o.seller_id::text,0)); end if;
  v_now := gimi_v122_private.offer_version(o.id);','v_now := gimi_v122_private.offer_version(o.id);');
select pg_temp.absence_unpatch('public.gimi_selection_v122(text,jsonb)','''deal_id'', d.id, ''absence'', gimmi_absence.active(o.seller_id),','''deal_id'', d.id,');
select pg_temp.absence_unpatch('public.gimi_selection_v122(text,jsonb)',
 'if p_action = ''terms'' then return v_state; end if;
  if v_state->''absence'' <> ''null''::jsonb and (p_data->>''wait_token'') is distinct from (v_state->''absence''->>''wait_token'') then return v_state || jsonb_build_object(''ok'',false,''changed'',true); end if;',
 'if p_action = ''terms'' then return v_state; end if;');
select pg_temp.absence_unpatch('gimmi_v156_private.response_compute(uuid)', $$gimmi_absence.work_seconds(p_seller,t.created_at,(select min(m2.created_at) from public.messages m2
                               where m2.offer_id = t.offer_id and m2.sender_id = p_seller and m2.created_at > t.created_at
                                 and m2.created_at <= now())) secs$$,
 $$extract(epoch from (select min(m2.created_at) from public.messages m2
                               where m2.offer_id = t.offer_id and m2.sender_id = p_seller and m2.created_at > t.created_at
                                 and m2.created_at <= now()) - t.created_at) secs$$);
select pg_temp.absence_unpatch('gimmi_v156_private.response_compute(uuid)','gimmi_absence.work_seconds(p_seller,n.at,f.created_at) secs','extract(epoch from f.created_at - n.at) secs');
select pg_temp.absence_unpatch('gimmi_v156_private.response_compute(uuid)','gimmi_absence.work_seconds(p_seller,c.asked,now()) > 172800','c.asked < now() - interval ''48 hours''');
select pg_temp.absence_unpatch('gimmi_v151_trust.compute(uuid)','coalesce(gimmi_absence.work_seconds(p_seller,asked,answered), 1e9) secs','coalesce(extract(epoch from answered - asked), 1e9) secs');
select pg_temp.absence_unpatch('gimmi_v151_trust.compute(uuid)','gimmi_absence.work_seconds(p_seller,asked,now()) > 172800','asked < now() - interval ''48 hours''');
drop function pg_temp.absence_unpatch(regprocedure,text,text);
create or replace function gimmi_outbox.request_sellers(n public.requests)
returns table (seller_id uuid, score integer)
language sql stable security definer set search_path = '' as $function$
  select s.seller_id,
         least(100, max(70 + case when btrim(s.city) <> '' then 15 else 0 end
                           + case when s.min_budget is not null or s.max_budget is not null then 10 else 0 end))::integer
    from public.seller_subscriptions s
   where n.status = 'open' and not n.is_hidden and (n.expires_at is null or n.expires_at > now())
     and not exists (select 1 from public.hochu_suspensions h where h.user_id = n.buyer_id)
     and s.enabled and s.category = any (public.gimmi_category_keys_v158(n.category))
     and s.seller_id <> n.buyer_id
     and (s.city = '' or lower(btrim(s.city)) = lower(btrim(n.city)))
     and (s.min_budget is null or n.budget >= s.min_budget)
     and (s.max_budget is null or n.budget <= s.max_budget)
     and not exists (select 1 from hochu_workspace_private.blocks b
                      where (b.owner_id = n.buyer_id and b.other_id = s.seller_id) or (b.owner_id = s.seller_id and b.other_id = n.buyer_id))
     and not exists (select 1 from hochu_deletion_private.markers k where k.user_id in (s.seller_id, n.buyer_id))
   group by s.seller_id;
$function$;
revoke all on function gimmi_outbox.request_sellers(public.requests) from public, anon, authenticated;
drop function public.gimmi_seller_absence(text,jsonb);
drop function gimmi_absence.finish_due(uuid);
drop function gimmi_absence.matches(public.requests,uuid);
drop function gimmi_absence.work_seconds(uuid,timestamptz,timestamptz);
drop function gimmi_absence.active(uuid);
drop table gimmi_absence.warned;
drop table gimmi_absence.periods;
delete from gimmi_core.modules where schema_name='gimmi_absence';
drop schema gimmi_absence;
