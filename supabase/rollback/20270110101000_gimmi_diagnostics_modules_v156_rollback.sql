-- Откат ГИММИ 156 (AUD-022): вернуть приём диагностики 138 и хранение 7 дней, убрать колонки module/fn.
-- Строки с привязкой к модулю сворачиваются в строки без привязки (счётчики суммируются), остальные данные сохраняются.
-- Клиент 156 после отката продолжает работать: сервер отвечает «Некорректная диагностика», клиент это не показывает.

CREATE OR REPLACE FUNCTION gimi_launch_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();c text:=p_data->>'code';p text:=p_data->>'phase';b text:=p_data->>'agent';v text:=p_data->>'version';w timestamptz:=date_trunc('minute',clock_timestamp());n integer;t public.notifications;ticket uuid;did uuid;
begin
 if p_action='capabilities' then return jsonb_build_object('version','62.0.0','diagnostics',true,'limits',true);end if;
 if p_action='record' then
  if pg_column_size(p_data)>512 or c is null or c not in('js_error','promise_error','api_error','network_error','slow_api','feed_failure','feed_timeout','resource_error') or p is null or p not in('home','catalog','activity','chats','profile','other') or b is null or b not in('safari','other') or (v is null or v not in ('62.0.0','138.0.0')) then raise exception 'Некорректная диагностика' using errcode='22023';end if;
  -- No URL, stack, body, user ID, IP address or device identifier is accepted/stored.
  if p_data-array['code','phase','agent','version']<>'{}'::jsonb then raise exception 'Лишние поля диагностики' using errcode='22023';end if;
  insert into gimi_launch_private.diagnostic_budget values(date_trunc('day',w),'day',1) on conflict(minute_at,scope) do update set used=gimi_launch_private.diagnostic_budget.used+1 where gimi_launch_private.diagnostic_budget.used<1000 returning used into n;
  if n is null then return jsonb_build_object('accepted',false);end if;
  insert into gimi_launch_private.diagnostic_budget values(w,'minute',1) on conflict(minute_at,scope) do update set used=gimi_launch_private.diagnostic_budget.used+1 where gimi_launch_private.diagnostic_budget.used<30 returning used into n;
  if n is null then return jsonb_build_object('accepted',false);end if;
  insert into gimi_launch_private.diagnostics(minute_at,code,phase,agent,version) values(w,c,p,b,v) on conflict(minute_at,code,phase,agent,version) do update set hits=gimi_launch_private.diagnostics.hits+1,last_seen=clock_timestamp();
  return jsonb_build_object('accepted',true);
 end if;
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 if p_action='summary' then
  if not (public.hochu_is_admin() or public.hochu_is_owner_v11()) then raise exception 'Доступ только администрации' using errcode='42501';end if;
  return jsonb_build_object('sampled',true,'retention_days',7,'window_hours',24,'errors',coalesce((select jsonb_agg(x) from(select code,phase,agent,version,sum(hits) as hits,max(last_seen) as last_seen from gimi_launch_private.diagnostics where minute_at>clock_timestamp()-interval '24 hours' group by code,phase,agent,version order by sum(hits) desc limit 100)x),'[]'::jsonb),'sample_limit_per_minute',30,'sample_limit_per_day',1000);
 elsif p_action='notification_target' then
  select * into t from public.notifications where id=(p_data->>'id')::uuid and recipient_id=a;
  if not found then raise exception 'Уведомление недоступно' using errcode='42501';end if;
  if t.title like 'Поддержка%№%' then
   select id into ticket from hochu_service_private.tickets where number=substring(t.title from '№([0-9]+)')::bigint and (owner_id=a or public.hochu_is_admin());
   if ticket is not null then return jsonb_build_object('kind','support','id',ticket);end if;
  elsif t.offer_id is not null and (t.title in('Сделка ждёт следующего шага','Наступил согласованный срок сделки','Напоминание о сроке сделки') or t.title like 'Срок сделки%') then
   select id into did from public.deals where offer_id=t.offer_id and a in(buyer_id,seller_id) order by selected_at desc limit 1;
   if did is not null then return jsonb_build_object('kind','deal','id',did);end if;
  end if;
  return jsonb_build_object('kind','unavailable');
 end if;
 raise exception 'Неизвестное действие' using errcode='22023';
end$function$;

create temporary table diag_v156 on commit drop as
  select minute_at, code, phase, agent, version, sum(hits)::integer as hits, max(last_seen) as last_seen
  from gimi_launch_private.diagnostics group by minute_at, code, phase, agent, version;
delete from gimi_launch_private.diagnostics;
alter table gimi_launch_private.diagnostics drop constraint diagnostics_pkey;
alter table gimi_launch_private.diagnostics drop constraint if exists diagnostics_module_v156_check, drop constraint if exists diagnostics_fn_v156_check;
alter table gimi_launch_private.diagnostics drop column if exists module, drop column if exists fn;
alter table gimi_launch_private.diagnostics add constraint diagnostics_pkey primary key (minute_at, code, phase, agent, version);
insert into gimi_launch_private.diagnostics (minute_at, code, phase, agent, version, hits, last_seen) select * from diag_v156;

create or replace function gimi_launch_private.clean()
 returns void
 language sql
 security definer
 set search_path to ''
as $function$
 delete from gimi_launch_private.diagnostics where minute_at<clock_timestamp()-interval '7 days';
 delete from gimi_launch_private.diagnostic_budget where minute_at<clock_timestamp()-interval '2 days';
 delete from gimi_launch_private.rate_windows where window_at<clock_timestamp()-interval '2 days';
$function$;
