-- Откат ГИММИ 151 · safety (CL-045 мошенничество в чатах, CL-048 запрещённые товары).
-- Удаляются триггеры, политика, функции gimmi_*_v151 и схема gimmi_v151_safety (правила, очередь, события чатов, журнал).
-- Четыре общие функции возвращаются к состоянию до 151.
-- Желания, которые проверка скрыла и по которым модератор ещё не решил (pending/appealed), снова открываются:
-- без схемы проверки их некому было бы рассмотреть, и они остались бы скрытыми навсегда.
-- Желания, отклонённые модератором (rejected), остаются скрытыми — это решение человека.
-- Предложения, задержанные проверкой, после отката снова видны покупателю.
begin;

do $$ begin
  if to_regclass('gimmi_v151_safety.queue') is not null then
    update public.requests r set is_hidden = false
      from gimmi_v151_safety.queue q
     where q.kind = 'request' and q.request_id = r.id and q.status in ('pending', 'appealed') and r.is_hidden;
  end if;
end $$;

drop trigger if exists a0_gimmi_safety_v151 on public.requests;
drop trigger if exists aa_gimmi_safety_after_v151 on public.requests;
drop trigger if exists a0_gimmi_safety_v151 on public.offers;
drop trigger if exists aa_gimmi_safety_after_v151 on public.offers;
drop trigger if exists zz_gimmi_safety_v151 on public.messages;
drop trigger if exists zz_gimmi_safety_v151 on public.hochu_direct_messages_v237;
do $$ begin
  if to_regclass('hochu_questions_private.questions') is not null then
    drop trigger if exists zz_gimmi_safety_v151 on hochu_questions_private.questions;
  end if;
  if to_regclass('hochu_social_private.comments') is not null then
    drop trigger if exists zz_gimmi_safety_v151 on hochu_social_private.comments;
  end if;
  if to_regclass('gimmi_ops_v151.tasks') is not null then
    delete from gimmi_ops_v151.tasks where name = 'safety_cleanup_v151';
  end if;
end $$;
drop policy if exists gimmi_safety_hold_v151 on public.offers;

-- Исходные версии общих функций (до 151).
CREATE OR REPLACE FUNCTION public.hochu_guard_request_edit_v240()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_path text;
begin
  if tg_op='UPDATE' then
    if current_user in ('anon','authenticated') and
      row(new.title,new.description,new.category,new.city,new.budget,new.image_paths)
      is distinct from row(old.title,old.description,old.category,old.city,old.budget,old.image_paths) then
      if auth.uid() is null or old.buyer_id is distinct from auth.uid() or not public.hochu_account_active_v10() then
        raise exception 'Можно изменить только своё желание' using errcode='42501';
      end if;
      if old.status<>'open' or old.is_hidden or exists(select 1 from public.deals where request_id=old.id) then
        raise exception 'Нельзя редактировать закрытое желание или желание с выбранным продавцом';
      end if;
    end if;
    new.revision:=old.revision+1;
  else
    new.revision:=0;
  end if;
  if cardinality(new.image_paths)>5 or array_position(new.image_paths,null) is not null then
    raise exception 'Допускается до пяти фотографий';
  end if;
  if cardinality(new.image_paths)<>(select count(distinct path) from unnest(new.image_paths) path) then
    raise exception 'Фотографии не должны повторяться';
  end if;
  foreach v_path in array new.image_paths loop
    if v_path !~ ('^'||new.buyer_id::text||'/'||new.id::text||'/[0-9a-f-]{36}\.(jpg|png|webp)$') then
      raise exception 'Недопустимый путь фотографии' using errcode='22023';
    end if;
    if tg_op='INSERT' or not(v_path=any(old.image_paths)) then
      if not exists(select 1 from storage.objects where bucket_id='hochu-request-images' and name=v_path) then
        raise exception 'Фотография не загружена' using errcode='22023';
      end if;
    end if;
  end loop;
  return new;
end $function$

;
CREATE OR REPLACE FUNCTION public.hochu_request_edit_v240(p_request_id uuid, p_expected_revision bigint, p_title text, p_description text, p_category text, p_city text, p_budget numeric, p_image_paths text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_request public.requests%rowtype;
begin
  if auth.uid() is null or not public.hochu_account_active_v10() then
    raise exception 'Требуется активный аккаунт' using errcode='42501';
  end if;
  select * into v_request from public.requests where id=p_request_id for update;
  if not found or v_request.buyer_id is distinct from auth.uid() then
    raise exception 'Можно изменить только своё желание' using errcode='42501';
  end if;
  if p_expected_revision is null or p_expected_revision<>v_request.revision then
    raise exception 'Желание уже изменено в другой вкладке. Откройте его заново, чтобы загрузить актуальные данные.' using errcode='40001';
  end if;
  if v_request.status<>'open' or v_request.is_hidden or exists(select 1 from public.deals where request_id=p_request_id) then
    raise exception 'Нельзя редактировать закрытое желание или желание с выбранным продавцом';
  end if;
  update public.requests set title=btrim(p_title),description=coalesce(p_description,''),
    category=btrim(p_category),city=btrim(p_city),budget=p_budget,image_paths=coalesce(p_image_paths,'{}')
  where id=p_request_id returning * into v_request;
  return to_jsonb(v_request);
end $function$

;
CREATE OR REPLACE FUNCTION hochu_guidance_private.offer_notice_v33()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$begin
 insert into public.notifications(recipient_id,title,body,offer_id,request_id)
 select r.buyer_id,'Новое предложение по вашему желанию','Продавец предложил вариант. Сравните цену, доставку и условия.',new.id,r.id from public.requests r left join hochu_guidance_private.offer_watches w on w.request_id=r.id and w.buyer_id=r.buyer_id
 where coalesce(w.enabled,true) and r.id=new.request_id and r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now()) and new.seller_id<>r.buyer_id and not hochu_workspace_private.blocked(r.buyer_id,new.seller_id) and not exists(select 1 from public.hochu_suspensions where user_id in(r.buyer_id,new.seller_id));return new;
end$function$

;
CREATE OR REPLACE FUNCTION public.hochu_notify_matching_sellers_v9()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status <> 'open' then return new; end if;
  insert into public.notifications (recipient_id,request_id,title,body)
  select distinct s.seller_id, new.id, 'Подходящая заявка',
         'Новый запрос: «' || left(new.title,80) || '», ' || left(new.city,70)
  from public.seller_subscriptions s
  where s.enabled and s.category = new.category
    and s.seller_id <> new.buyer_id
    and (s.city = '' or lower(btrim(s.city)) = lower(btrim(new.city)))
    and (s.min_budget is null or new.budget >= s.min_budget)
    and (s.max_budget is null or new.budget <= s.max_budget)
  order by s.seller_id limit 250;
  return new;
end;
$function$

;

drop function if exists public.gimmi_safety_v151(text, jsonb);
drop function if exists public.gimmi_safety_admin_v151(text, jsonb);
drop function if exists public.gimmi_offer_visible_v151(uuid);
drop function if exists public.gimmi_request_on_review_v151(uuid);
-- Данные не удаляются: схема gimmi_v151_safety переименовывается в архивную (gimmi_v151_safety_archive_<дата>), доступ клиентов к ней закрыт.
-- Повторное применение миграции создаст новую пустую схему; данные остаются в архиве до решения владельца.
do $$ declare a text := 'gimmi_v151_safety_archive_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS'); begin
  if exists (select 1 from pg_namespace where nspname = 'gimmi_v151_safety') then
    execute pg_catalog.format('alter schema %I rename to %I', 'gimmi_v151_safety', a);
    execute pg_catalog.format('revoke all on schema %I from public, anon, authenticated', a);
  end if;
end $$;

commit;
