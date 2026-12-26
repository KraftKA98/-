-- Откат 20270125040200_gimmi_notice_once.sql (новый аудит, п. 484): мониторинг каталога снова пишет отдельной записью.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('hochu_social_private.tick()',
  $$if found and not gimmi_outbox.wish_told(v_rule.owner_id,v_req.id) then insert into public.notifications(recipient_id,request_id,title,body) values(v_rule.owner_id,v_req.id,'Расширенный мониторинг · совпадение','«'||left(v_req.title,80)||'», '||left(v_req.city,70)||': в твоём каталоге есть подходящий товар в бюджете покупателя.');end if;$$,
  $$if found then insert into public.notifications(recipient_id,request_id,title,body) values(v_rule.owner_id,v_req.id,'Расширенный мониторинг · совпадение','Найден актуальный товар твоего магазина в бюджете покупателя.');end if;$$);
select pg_temp.patch('gimmi_outbox.request_match(public.requests,jsonb)',
  $$    from gimmi_outbox.wish_calls c where c.request_id = n.id and c.wave = v_wave and not c.pro
     and not gimmi_outbox.wish_told(c.seller_id, n.id);
$$,
  $$    from gimmi_outbox.wish_calls c where c.request_id = n.id and c.wave = v_wave and not c.pro;
$$);

create or replace function gimmi_outbox.request_monitor(n public.requests) returns void
language plpgsql security definer set search_path = '' as $function$
begin
  if n.status <> 'open' or n.is_hidden then return; end if;
  with matched as (
    insert into hochu_social_private.monitor_seen(shop_id, request_id)
    select rr.shop_id, n.id from hochu_social_private.rules rr join hochu_growth_private.shops s on s.id = rr.shop_id
    where rr.monitor and s.active and hochu_social_private.plan(s.owner_id) >= 1 and s.owner_id <> n.buyer_id
      and not hochu_workspace_private.blocked(s.owner_id, n.buyer_id) and (s.city = '' or s.city = n.city)
      and (rr.min_budget is null or n.budget >= rr.min_budget) and (rr.max_budget is null or n.budget <= rr.max_budget)
      and exists (select 1 from hochu_growth_private.products p
                  join hochu_workspace_private.category_map pc on pc.category = p.category
                  join hochu_workspace_private.category_map rc on rc.category = n.category
                  where p.shop_id = s.id and p.active and p.stock > 0 and p.updated_at > now() - interval '24 hours'
                    and pc.parent = rc.parent and p.price <= n.budget)
    on conflict do nothing returning shop_id)
  insert into public.notifications(recipient_id, request_id, title, body)
  select s.owner_id, n.id, 'Расширенный мониторинг · новая заявка',
         'Найдено соответствие правилам и актуальному каталогу. Контакты покупателя не раскрываются.'
  from matched mm join hochu_growth_private.shops s on s.id = mm.shop_id;
end $function$;
drop function if exists gimmi_outbox.wish_told(uuid, uuid);
