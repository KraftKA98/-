-- Откат 20270111230000_gimmi_dbperf_v158: прежние триггеры счётчика и рассылка в транзакции желания.
delete from gimmi_ops_v151.tasks where name in ('gimi-population-v158', 'saved-search-notify-v158');
select hochu_search_private.process_pending_v158();
drop function if exists hochu_search_private.process_pending_v158();
drop table if exists hochu_search_private.pending_v158;
CREATE OR REPLACE FUNCTION hochu_search_private.notify_saved_searches()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null then return new;end if;
 -- No client-callable privileged RPC: this function is only invoked by the request trigger.
 if new.status<>'open' or new.is_hidden then return new;end if;
 with recipients as (
  select distinct s.user_id from public.saved_searches s
  where s.enabled and (s.category='' or s.categories @> array[new.category])
   and s.created_at<=new.created_at and hochu_search_private.matches(s,new)
 ), fresh as (
  insert into hochu_search_private.notified_requests(user_id,request_id)
  select user_id,new.id from recipients on conflict do nothing returning user_id
 )
 insert into public.notifications(recipient_id,request_id,title,body)
 select f.user_id,new.id,'Совпадение с сохранённым поиском',
  'Новый запрос: «'||left(new.title,80)||'», '||left(new.city,70)
 from fresh f where not exists(select 1 from public.notifications n where n.recipient_id=f.user_id and n.request_id=new.id);
 return new;
end;$function$

;
CREATE TRIGGER gimi_population_auth AFTER DELETE OR UPDATE OF deleted_at ON auth.users FOR EACH STATEMENT EXECUTE FUNCTION gimi_private.population_trigger_v57();
CREATE TRIGGER gimi_population_deletion AFTER INSERT OR DELETE ON hochu_deletion_private.markers FOR EACH STATEMENT EXECUTE FUNCTION gimi_private.population_trigger_v57();
CREATE TRIGGER gimi_population_offers AFTER INSERT OR DELETE OR UPDATE OF seller_id ON public.offers FOR EACH STATEMENT EXECUTE FUNCTION gimi_private.population_trigger_v57();
CREATE TRIGGER gimi_population_profiles AFTER INSERT OR DELETE ON public.profiles FOR EACH STATEMENT EXECUTE FUNCTION gimi_private.population_trigger_v57();
CREATE TRIGGER gimi_population_shops AFTER INSERT OR DELETE OR UPDATE ON hochu_growth_private.shops FOR EACH STATEMENT EXECUTE FUNCTION gimi_private.population_trigger_v57();
CREATE TRIGGER gimi_population_suspensions AFTER INSERT OR DELETE OR UPDATE ON public.hochu_suspensions FOR EACH STATEMENT EXECUTE FUNCTION gimi_private.population_trigger_v57();

CREATE OR REPLACE FUNCTION gimmi_v151_safety.listing_before()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_hits jsonb; v_block jsonb; v_review text[]; v_approved text[];
begin
  if tg_op = 'UPDATE' and gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)) = gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(old)) then
    return new;
  end if;
  select coalesce(jsonb_agg(to_jsonb(h)), '[]'::jsonb) into v_hits
    from gimmi_v151_safety.scan(gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)), 'listing') h;
  select h into v_block from jsonb_array_elements(v_hits) h where h->>'severity' = 'block' limit 1;
  if v_block is not null then
    raise exception using errcode = '23514', message = gimmi_v151_safety.reject_text(v_block->>'message', v_block->>'section'),
      hint = 'safety_v151:' || (v_block->>'code');
  end if;
  if tg_table_name = 'requests' then
    select array_agg(h->>'code') into v_review from jsonb_array_elements(v_hits) h where h->>'severity' = 'review';
    if v_review is not null then
      select q.approved_rules into v_approved from gimmi_v151_safety.queue q where q.request_id = new.id;
      if not (v_review <@ coalesce(v_approved, '{}')) then new.is_hidden := true; end if;
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_v151_safety.listing_after()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_hits jsonb; v_rules text[]; v_q gimmi_v151_safety.queue%rowtype; v_author uuid; v_title text; v_new boolean := false;
begin
  if tg_op = 'UPDATE' and gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)) = gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(old)) then
    return null;
  end if;
  if tg_table_name = 'requests' then
    if not new.is_hidden then return null; end if;
  end if;
  select coalesce(jsonb_agg(to_jsonb(h)), '[]'::jsonb) into v_hits
    from gimmi_v151_safety.scan(gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)), 'listing') h where h.severity = 'review';
  select array_agg(h->>'code') into v_rules from jsonb_array_elements(v_hits) h;
  if tg_table_name = 'requests' then
    select * into v_q from gimmi_v151_safety.queue q where q.request_id = new.id;
    if v_rules is null then
      -- Автор дополнил желание на проверке: правки сохраняем в очереди, решение остаётся за модератором.
      if v_q.id is not null and v_q.status in ('pending', 'appealed') then
        update gimmi_v151_safety.queue set hits = v_hits, updated_at = now() where id = v_q.id;
      end if;
      return null;
    end if;
    if v_rules <@ coalesce(v_q.approved_rules, '{}') then return null; end if;
    v_author := new.buyer_id; v_title := new.title;
    if v_q.id is null then
      insert into gimmi_v151_safety.queue(kind, request_id, user_id, rules, hits) values ('request', new.id, v_author, v_rules, v_hits);
      v_new := true;
    else
      v_new := v_q.status = 'approved';
      update gimmi_v151_safety.queue set rules = v_rules, hits = v_hits, updated_at = now(),
        status = case when status = 'appealed' then 'appealed' else 'pending' end where id = v_q.id;
    end if;
    if v_new then
      insert into public.notifications(recipient_id, request_id, title, body)
      values (v_author, new.id, 'Желание на проверке', 'Желание «' || pg_catalog.left(v_title, 80) || '» скрыто до проверки модератором: в тексте есть формулировки, которые нужно посмотреть вручную. Обычно это занимает до суток.');
    end if;
  else
    if v_rules is null then return null; end if;
    select * into v_q from gimmi_v151_safety.queue q where q.offer_id = new.id;
    if v_rules <@ coalesce(v_q.approved_rules, '{}') then return null; end if;
    v_author := new.seller_id;
    if v_q.id is null then
      insert into gimmi_v151_safety.queue(kind, offer_id, user_id, rules, hits) values ('offer', new.id, v_author, v_rules, v_hits);
      v_new := true;
    else
      v_new := v_q.status = 'approved';
      update gimmi_v151_safety.queue set rules = v_rules, hits = v_hits, updated_at = now(),
        status = case when status = 'appealed' then 'appealed' else 'pending' end where id = v_q.id;
    end if;
    if v_new then
      insert into public.notifications(recipient_id, offer_id, request_id, title, body)
      values (v_author, new.id, new.request_id, 'Предложение на проверке', 'Покупатель увидит предложение после проверки модератором: в тексте есть формулировки, которые нужно посмотреть вручную. Обычно это занимает до суток.');
    end if;
  end if;
  return null;
end $function$;

update gimmi_ops_v151.tasks set every = interval '1 minute' where name = 'hochu-calls-clean-v38';
drop index if exists gimmi_mail157_private.outbox_request_v158;
drop index if exists gimmi_own157_private.settings_updated_by_v158;
drop index if exists gimmi_pure.bids_seller_v158;
create index if not exists requests_created_idx on public.requests using btree (created_at desc);
create index if not exists messages_offer_created_idx on public.messages using btree (offer_id, created_at);
create index if not exists notifications_recipient_created_idx on public.notifications using btree (recipient_id, created_at desc);
create index if not exists hochu_dm_v237_chat_time_idx on public.hochu_direct_messages_v237 using btree (chat_id, created_at desc, id);
create index if not exists offers_request_idx on public.offers using btree (request_id);
