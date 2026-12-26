-- Откат 20270124040300_gimmi_team: прежние правила команды. Выход, «Не приглашать меня» и ссылки-приглашения пропадают.
-- Данные: пометки asked_role, decided_at, never и неиспользованные ссылки удаляются; сами строки команды остаются.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %: %', p_fn, v_n, left(p_from, 60); end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('public.gimmi_seller_desk()',
  $$where t.user_id = v_me and (t.status = 'pending' or (t.status = 'active' and t.asked_role is not null)))$$,
  $$where t.user_id = v_me and t.status = 'pending')$$);
select pg_temp.patch('public.gimmi_seller_desk()',
  $$'role', coalesce(t.asked_role, t.role), 'change', t.status = 'active') order by s.name)$$,
  $$'role', t.role) order by s.name)$$);
select pg_temp.patch('gimi_v120_private.team_left()',
  $$    update hochu_social_private.tasks x set assignee_id = null where x.shop_id = old.shop_id and x.assignee_id = old.user_id;
    update gimi_v120_private.member_settings set can_assign = false$$,
  $$    update gimi_v120_private.member_settings set can_assign = false$$);
select pg_temp.patch('gimi_v120_private.team_left()',
  $$          v_name || case when tg_op = 'UPDATE' and new.status = 'active' then ' теперь наблюдатель' else ' больше не в команде' end || '. Сделку ведёшь ты — при необходимости назначь нового ответственного.');
        perform gimi_v120_private.note((select x.buyer_id from public.deals x where x.id = q.deal_id), q.deal_id, 'Твою сделку ведёт владелец магазина',
          v_name || ' больше не отвечает за неё. Пиши в ту же переписку: она сохранилась, ответит владелец магазина.');$$,
  $$          v_name || ' больше не в команде. Сделку ведёшь ты — при необходимости назначь нового ответственного.');$$);
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$join public.profiles p on p.id=t.user_id where t.shop_id=v_shop and (t.status='active' or hochu_social_private.shop_role(v_shop)=3) order by (t.status='active') desc,(t.status='pending') desc,t.created_at)x$$,
  $$join public.profiles p on p.id=t.user_id where t.shop_id=v_shop)x$$);
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$t.user_id,p.display_name as name,t.role,t.status,t.asked_role,t.decided_at,$$,
  $$t.user_id,p.display_name as name,t.role,t.status,$$);
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$return public.gimmi_team('invite',p_data);$$,
  $$v_user:=(p_data->>'user_id')::uuid;if v_user=v_actor or (select count(*) from hochu_social_private.team where shop_id=v_shop and status in ('pending','active'))>=20 then raise exception 'До 20 сотрудников; себя приглашать не нужно';end if;
   insert into hochu_social_private.team(shop_id,user_id,role) values(v_shop,v_user,p_data->>'role') on conflict(shop_id,user_id) do update set role=excluded.role,status='pending';return '{}'::jsonb;$$);
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$return public.gimmi_team('accept',p_data);$$,
  $$update hochu_social_private.team set status=case when coalesce((p_data->>'accept')::boolean,false) then 'active' else 'declined' end where shop_id=(p_data->>'shop_id')::uuid and user_id=v_actor and status='pending';return '{}'::jsonb;$$);
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$select t.shop_id,coalesce(t.asked_role,t.role) as role,t.status,s.name from hochu_social_private.team t join hochu_growth_private.shops s on s.id=t.shop_id where t.user_id=v_actor and (t.status='pending' or (t.status='active' and t.asked_role is not null))$$,
  $$select t.shop_id,t.role,t.status,s.name from hochu_social_private.team t join hochu_growth_private.shops s on s.id=t.shop_id where t.user_id=v_actor and t.status='pending'$$);
drop function if exists public.gimmi_team(text, jsonb);
drop table if exists hochu_social_private.gimmi_team_links;
alter table hochu_social_private.team drop column if exists asked_role, drop column if exists decided_at, drop column if exists never;
