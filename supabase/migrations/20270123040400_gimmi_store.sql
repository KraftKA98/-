-- Новый аудит, п. 612: витрина магазина по ссылке видна всем, без входа; написать магазину может только вошедший.
-- public_store был открыт гостю и раньше. Меняется одно: владелец узнаёт свою витрину (own) — ему показываем ссылку, а не «Написать».
-- Размер ответа ограничен: до 100 товаров, длины строк — ограничениями таблиц. Людей, почты и телефонов в ответе нет.
-- gimmi_store_chat открывает личную переписку с владельцем открытой витрины; id владельца сайту не отдаётся.
-- Откат: supabase/rollback/20270123040400_gimmi_store_rollback.sql
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %: %', p_fn, v_n, left(p_from, 60); end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('hochu_social_private.extra(text,jsonb)',
  $$jsonb_build_object('shop_id',s.id,'name',s.name,'url',s.url,'city',s.city,'about',sf.about,'color',sf.color,'items',$$,
  $$jsonb_build_object('shop_id',s.id,'name',s.name,'url',s.url,'city',s.city,'about',sf.about,'color',sf.color,'own',coalesce(s.owner_id=v_actor,false),'items',$$);

create function public.gimmi_store_chat(p_slug text)
returns uuid language plpgsql security definer set search_path = '' as $function$
declare v_me uuid := auth.uid(); v_owner uuid;
begin
  if v_me is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  -- Те же условия, что и у показа витрины: закрытая, без тарифа, чужая из чёрного списка — недоступна.
  select s.owner_id into v_owner from hochu_social_private.storefronts f join hochu_growth_private.shops s on s.id = f.shop_id
   where f.slug = p_slug and f.enabled and s.active and hochu_social_private.plan(s.owner_id) >= 1
     and not exists (select 1 from public.hochu_suspensions x where x.user_id = s.owner_id)
     and not hochu_workspace_private.blocked(v_me, s.owner_id);
  if v_owner is null then raise exception 'Витрина выключена' using errcode = 'P0002'; end if;
  if v_owner = v_me then raise exception 'Это твоя витрина: покупатели пишут тебе отсюда' using errcode = 'P0001'; end if;
  return public.hochu_direct_chat_open_v237(v_owner);
end $function$;
revoke all on function public.gimmi_store_chat(text) from public, anon;
grant execute on function public.gimmi_store_chat(text) to authenticated;
