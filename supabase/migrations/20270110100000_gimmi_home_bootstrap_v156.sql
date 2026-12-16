-- ГИММИ 156 (AUD-013): один стартовый запрос главной вместо шести.
-- Возвращает одним ответом ровно то, что главная уже получала отдельными вызовами, с теми же правами:
--   feed     — первая страница ленты (та же выборка и те же поля, что firstRequestsV138: открытые, не скрытые, не истёкшие,
--              40 строк, total — точное число); условия повторяют правила RLS таблицы requests для роли вызывающего;
--   trust    — public.gimi_trust_stats_v142()
--   crowd    — public.hochu_crowd_v43('feed', {"offset":0})
--   corp     — public.gimi_corp_list_v145(null)
--   activity — public.hochu_guidance_v32('activity', {ids: id первой страницы})
--   roles    — только для вошедшего: hochu_is_admin(), hochu_is_owner_v11() (булевы признаки самого вызывающего)
--   now      — время сервера (hochu_request_clock_v248)
-- Вложенные функции — SECURITY DEFINER и сами определяют вызывающего по auth.uid() из JWT, поэтому их ответ здесь
-- совпадает с прямым вызовом. Гость не получает ничего, чего не получил бы сам: личные поля (ИНН, контакты, файлы
-- корпоративных желаний, признаки «моё») вложенные функции отдают только владельцу и откликнувшимся продавцам.
-- Ошибка одной части не ломает ответ: часть = null, клиент для неё делает прежний отдельный вызов.
-- Только чтение; изменений данных нет. Откат: supabase/rollback/20270110100000_gimmi_home_bootstrap_v156_rollback.sql

create or replace function public.gimmi_home_bootstrap_v156(p_limit integer default 40)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_limit integer := least(greatest(coalesce(p_limit, 40), 1), 40);
  v_feed jsonb; v_ids jsonb := '[]'::jsonb; v_total bigint := 0;
  v_trust jsonb; v_crowd jsonb; v_corp jsonb; v_activity jsonb; v_roles jsonb;
begin
  -- Лента: правила RLS public.requests для SELECT.
  --   anon: guests_can_read_open_requests (status = 'open' и не истекло) + hochu_requests_visibility_v10 (not is_hidden);
  --   authenticated: requests_read (true) + account_deletion_guard_v31 (hochu_deletion_private.allowed()) + видимость.
  -- Выборка клиента добавляет is_hidden = false, expired_at is null, expires_at is null or > now().
  begin
    with visible as (
      select r.id, r.buyer_id, r.title, r.description, r.category, r.city, r.budget, r.status, r.created_at, r.is_hidden,
             r.image_paths, r.revision, r.valid_for_days, r.expires_at, r.last_confirmed_at, r.expired_at, r.quantity
      from public.requests r
      where r.status = 'open' and not r.is_hidden and r.expired_at is null
        and (r.expires_at is null or r.expires_at > now())
        and (v_uid is not null or r.expires_at is null or r.expires_at > statement_timestamp())
        and (v_uid is null or (select hochu_deletion_private.allowed()))
    ), page as (
      select * from visible order by created_at desc, id desc limit v_limit
    )
    select coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc, p.id desc) from page p), '[]'::jsonb),
           coalesce((select jsonb_agg(to_jsonb(p.id) order by p.created_at desc, p.id desc) from page p), '[]'::jsonb),
           (select count(*) from visible)
      into v_feed, v_ids, v_total;
  exception when others then v_feed := null; v_ids := '[]'::jsonb; v_total := null;
  end;

  begin v_trust := public.gimi_trust_stats_v142(); exception when others then v_trust := null; end;
  begin v_crowd := public.hochu_crowd_v43('feed', '{"offset":0}'::jsonb); exception when others then v_crowd := null; end;
  begin v_corp := public.gimi_corp_list_v145(null); exception when others then v_corp := null; end;
  begin
    v_activity := case when jsonb_array_length(v_ids) > 0
      then public.hochu_guidance_v32('activity', jsonb_build_object('ids', v_ids)) else '[]'::jsonb end;
  exception when others then v_activity := null; end;
  if v_uid is not null then
    begin
      v_roles := jsonb_build_object('admin', coalesce(public.hochu_is_admin(), false), 'owner', coalesce(public.hochu_is_owner_v11(), false));
    exception when others then v_roles := null; end;
  end if;

  return jsonb_build_object(
    'v', 156,
    'now', clock_timestamp(),
    'feed', case when v_feed is null then null else jsonb_build_object('rows', v_feed, 'total', v_total) end,
    'trust', v_trust,
    'crowd', v_crowd,
    'corp', v_corp,
    'activity', case when v_activity is null then null else jsonb_build_object('ids', v_ids, 'rows', v_activity) end,
    'roles', v_roles);
end
$function$;

revoke all on function public.gimmi_home_bootstrap_v156(integer) from public;
grant execute on function public.gimmi_home_bootstrap_v156(integer) to anon, authenticated;
comment on function public.gimmi_home_bootstrap_v156(integer) is
  'ГИММИ 156: стартовые данные главной одним ответом (лента, счётчики, «Вместе дешевле», корпоративные пометки, активность). Только чтение, права вложенных функций.';
