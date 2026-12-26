-- Новый аудит, п. 484: об одном событии — одно уведомление.
-- Было: магазин с подпиской на раздел и мониторингом каталога получал о новом желании две записи — «Подходящая заявка»
-- и «Расширенный мониторинг · новая заявка»; вторая не называла желание. У владельца двух магазинов мониторинг писал дважды.
-- Стало: 1) мониторинг сначала смотрит, писали ли уже этому человеку об этом желании. Писали — второе не уходит, а к первому
--    дописано «Подходит к твоему каталогу.». Не писали — уходит одно, с названием и городом;
-- 2) следующие волны «Подходящей заявки» и повторный проход мониторинга не пишут тому, кому о желании уже сообщили;
-- 3) завершение сделки одним нажатием уже даёт одну запись (п. 451, gimmi_market.deal_finish) — это закреплено тестом.
-- Совместимость: для сайта ничего не меняется, заголовки прежние.
-- Откат: supabase/rollback/20270125040200_gimmi_notice_once_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Писали ли человеку о новом желании: любым из видов «подходит тебе».
create or replace function gimmi_outbox.wish_told(p_user uuid, p_request uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.notifications x where x.request_id = p_request and x.recipient_id = p_user
                  and x.title in ('Подходящая заявка', '⭐ PRO · Умное совпадение', 'Расширенный мониторинг · новая заявка', 'Расширенный мониторинг · совпадение'))
$$;
revoke all on function gimmi_outbox.wish_told(uuid, uuid) from public, anon, authenticated;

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
    on conflict do nothing returning shop_id),
  -- владелец двух магазинов — один человек: одна запись
  owners as (select distinct s.owner_id from matched mm join hochu_growth_private.shops s on s.id = mm.shop_id),
  -- уже писали об этом желании: дополняем ту запись
  told as (
    update public.notifications x set body = left(x.body || ' Подходит к твоему каталогу.', 500)
      from owners o
     where x.request_id = n.id and x.recipient_id = o.owner_id and x.title in ('Подходящая заявка', '⭐ PRO · Умное совпадение')
       and x.body not like '%Подходит к твоему каталогу.'
    returning x.recipient_id)
  insert into public.notifications(recipient_id, request_id, title, body)
  select o.owner_id, n.id, 'Расширенный мониторинг · новая заявка',
         '«' || left(n.title, 80) || '», ' || left(n.city, 70) || ' — подходит к твоему каталогу. Контакты покупателя не раскрываются.'
    from owners o where not gimmi_outbox.wish_told(o.owner_id, n.id);
end $function$;
revoke all on function gimmi_outbox.request_monitor(public.requests) from public, anon, authenticated;

-- Следующая волна не зовёт того, кому о желании уже написал мониторинг.
select pg_temp.patch('gimmi_outbox.request_match(public.requests,jsonb)',
  $$    from gimmi_outbox.wish_calls c where c.request_id = n.id and c.wave = v_wave and not c.pro;
$$,
  $$    from gimmi_outbox.wish_calls c where c.request_id = n.id and c.wave = v_wave and not c.pro
     and not gimmi_outbox.wish_told(c.seller_id, n.id);
$$);

-- Проход мониторинга раз в 15 минут: не повторяет уже сказанное и называет желание.
select pg_temp.patch('hochu_social_private.tick()',
  $$if found then insert into public.notifications(recipient_id,request_id,title,body) values(v_rule.owner_id,v_req.id,'Расширенный мониторинг · совпадение','Найден актуальный товар твоего магазина в бюджете покупателя.');end if;$$,
  $$if found and not gimmi_outbox.wish_told(v_rule.owner_id,v_req.id) then insert into public.notifications(recipient_id,request_id,title,body) values(v_rule.owner_id,v_req.id,'Расширенный мониторинг · совпадение','«'||left(v_req.title,80)||'», '||left(v_req.city,70)||': в твоём каталоге есть подходящий товар в бюджете покупателя.');end if;$$);
