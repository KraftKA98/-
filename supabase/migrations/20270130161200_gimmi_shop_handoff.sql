-- П. 999. Только заранее согласованная действующая команда магазина, не личные сделки.
-- До новой редакции и отдельного решения владельца функция выключена.
set local lock_timeout = '2s';
create schema gimmi_handoff;
revoke all on schema gimmi_handoff from public, anon, authenticated, service_role;
insert into gimmi_core.modules(schema_name,domain,deletion,title)
values ('gimmi_handoff','market','cascade','Временная замена сотрудником магазина');
insert into gimmi_v156_private.flags(key,enabled,needs_edition,description)
values ('shop_handoff',false,true,'Замена владельца магазина на время отсутствия: только действующий менеджер');
create table gimmi_handoff.delegations (
 id uuid primary key default gen_random_uuid(),
 period_id uuid not null references gimmi_absence.periods(id) on delete cascade,
 shop_id uuid not null references hochu_growth_private.shops(id) on delete cascade,
 employee_id uuid not null references auth.users(id) on delete cascade,
 until_at timestamptz not null, created_at timestamptz not null default now(), revoked_at timestamptz, scanned_at timestamptz
);
create unique index handoff_active_period on gimmi_handoff.delegations(period_id) where revoked_at is null;
create index handoff_shop on gimmi_handoff.delegations(shop_id);
create index handoff_employee on gimmi_handoff.delegations(employee_id);
-- Удаление периода/магазина не превращает временную выдачу в бессрочную: ссылка обнуляется, запрет остаётся.
create table gimmi_handoff.deal_links (
 assignment_id bigint primary key references gimi_v120_private.assignments(id) on delete cascade,
 delegation_id uuid references gimmi_handoff.delegations(id) on delete set null,
 deal_id uuid not null references public.deals(id) on delete cascade,
 manual boolean not null default false,
 unique(delegation_id,deal_id)
);
create table gimmi_handoff.task_links (
 task_id uuid primary key references hochu_social_private.tasks(id) on delete cascade,
 delegation_id uuid references gimmi_handoff.delegations(id) on delete set null,
 employee_id uuid references auth.users(id) on delete set null,
 manual boolean not null default false
);
create index handoff_task_delegation on gimmi_handoff.task_links(delegation_id);
alter table gimmi_handoff.delegations enable row level security;
alter table gimmi_handoff.deal_links enable row level security;
alter table gimmi_handoff.task_links enable row level security;
revoke all on all tables in schema gimmi_handoff from public,anon,authenticated,service_role;

create function gimmi_handoff.enabled() returns boolean language sql stable security definer set search_path='' as $$
 select exists (select 1 from gimmi_v156_private.flags f where f.key='shop_handoff' and f.enabled and not f.needs_edition)
$$;
create function gimmi_handoff.active(p_delegate uuid) returns boolean language sql stable security definer set search_path='' as $$
 select gimmi_handoff.enabled() and exists (
 select 1 from gimmi_handoff.delegations h join gimmi_absence.periods p on p.id=h.period_id
 join hochu_growth_private.shops s on s.id=h.shop_id and s.owner_id=p.seller_id
 where h.id=p_delegate and h.revoked_at is null and p.started_at<=statement_timestamp() and p.ended_at>statement_timestamp() and h.until_at>statement_timestamp()
   and s.active and gimi_v120_private.member_ok(h.shop_id,h.employee_id)
   and not gimmi_v157_private.gimmi_consent_off(p.seller_id) and not gimmi_v157_private.gimmi_consent_off(h.employee_id)
   and not exists(select 1 from hochu_deletion_private.markers m where m.user_id in(p.seller_id,h.employee_id))
   and not exists(select 1 from public.hochu_suspensions x where x.user_id=p.seller_id))
$$;
-- Постоянные назначения не изменяются; временные проверяются на каждом чтении и действии прежнего RPC.
create function gimmi_handoff.assignment_valid(p_assignment bigint) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from gimmi_handoff.deal_links l where l.assignment_id=p_assignment and not l.manual)
   or exists(select 1 from gimmi_handoff.deal_links l
     join gimmi_handoff.delegations h on h.id=l.delegation_id
     join gimi_v120_private.assignments a on a.id=l.assignment_id and a.shop_id=h.shop_id and a.employee_id=h.employee_id
     join public.deals d on d.id=a.deal_id and d.id=l.deal_id
     where l.assignment_id=p_assignment and gimmi_handoff.active(h.id) and d.status='selected' and a.ended_at is null
       and exists(select 1 from hochu_growth_private.catalog_quotes q where q.offer_id=d.offer_id and q.shop_id=h.shop_id)
       and not hochu_workspace_private.blocked(a.employee_id,d.buyer_id))
$$;
-- Только заявки с действующим разрешением покупателя на работу магазинов.
create function gimmi_handoff.task_scope(p_request uuid,p_owner uuid,p_employee uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.requests r join hochu_growth_private.sharing sh on sh.request_id=r.id and sh.enabled
 where r.id=p_request and r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>statement_timestamp())
   and r.buyer_id not in(p_owner,p_employee) and not gimmi_v157_private.gimmi_consent_off(r.buyer_id)
   and not exists(select 1 from public.hochu_suspensions s where s.user_id=r.buyer_id)
   and not exists(select 1 from hochu_deletion_private.markers m where m.user_id=r.buyer_id)
   and not hochu_workspace_private.blocked(p_owner,r.buyer_id) and not hochu_workspace_private.blocked(p_employee,r.buyer_id))
$$;
create function gimmi_handoff.task_valid(p_task uuid) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from gimmi_handoff.task_links l where l.task_id=p_task and not l.manual)
   or exists(select 1 from gimmi_handoff.task_links l
     join gimmi_handoff.delegations h on h.id=l.delegation_id
     join gimmi_absence.periods p on p.id=h.period_id
     join hochu_social_private.tasks t on t.id=l.task_id and t.shop_id=h.shop_id and t.assignee_id=h.employee_id
     where l.task_id=p_task and l.employee_id=h.employee_id and gimmi_handoff.active(h.id)
       and gimmi_handoff.task_scope(t.request_id,p.seller_id,h.employee_id))
$$;
create function gimmi_handoff.badge(p_offer uuid,p_buyer uuid,p_seller uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('manager_name',gimi_v120_private.shown_name(a.shop_id,a.employee_id))
 from public.deals d join gimi_v120_private.assignments a on a.deal_id=d.id and a.ended_at is null
 join gimmi_handoff.deal_links l on l.assignment_id=a.id and not l.manual
 where d.offer_id=p_offer and d.buyer_id=p_buyer and d.seller_id=p_seller and d.status='selected'
   and gimmi_handoff.assignment_valid(a.id)
$$;
create function public.gimmi_shop_handoff(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); p uuid; period_until timestamptz; h gimmi_handoff.delegations%rowtype; shop uuid; employee uuid;
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войди в доступный аккаунт' using errcode='42501';end if;
 if p_action='status' then return jsonb_build_object('enabled',gimmi_handoff.enabled());end if;
 if not gimmi_handoff.enabled() then raise exception 'Замена магазина пока недоступна' using errcode='55000';end if;
 if p_action is null or p_action not in ('get','set','clear') or jsonb_typeof(p_data) is distinct from 'object' then
   raise exception 'Неизвестное действие замены' using errcode='22023';
 end if;
 if exists(select 1 from jsonb_object_keys(p_data) k where k<>all(case when p_action='set' then array['shop_id','employee_id'] else '{}'::text[] end)) then
   raise exception 'Укажи только магазин и менеджера' using errcode='22023';
 end if;
 -- Тот же замок владельца, что у окна отсутствия. Сделки здесь не блокируются.
 if p_action<>'get' then perform pg_advisory_xact_lock(hashtextextended('gimmi-absence:'||a::text,0));end if;
 select id,ended_at into p,period_until from gimmi_absence.periods where seller_id=a and ended_at>now() and started_at<=now() order by started_at desc limit 1;
 if p_action='set' then
   if p is null then raise exception 'Сначала укажи срок отсутствия' using errcode='55000';end if;
   shop:=gimi_v122_private.as_uuid(p_data->>'shop_id');employee:=gimi_v122_private.as_uuid(p_data->>'employee_id');
   if not exists(select 1 from hochu_growth_private.shops s where s.id=shop and s.owner_id=a and s.active)
      or employee is null or employee=a or not gimi_v120_private.member_ok(shop,employee)
      or gimmi_v157_private.gimmi_consent_off(a) or gimmi_v157_private.gimmi_consent_off(employee)
      or exists(select 1 from hochu_deletion_private.markers m where m.user_id=employee) then
      raise exception 'Выбери действующего менеджера своего магазина' using errcode='42501';
   end if;
   select * into h from gimmi_handoff.delegations x where x.period_id=p and x.revoked_at is null for update;
   if h.id is null or h.shop_id<>shop or h.employee_id<>employee or h.until_at<>period_until then
      update gimmi_handoff.delegations set revoked_at=clock_timestamp() where period_id=p and revoked_at is null;
      insert into gimmi_handoff.delegations(period_id,shop_id,employee_id,until_at) values(p,shop,employee,period_until);
   end if;
 elsif p_action='clear' then
   update gimmi_handoff.delegations set revoked_at=clock_timestamp() where period_id=p and revoked_at is null;
 end if;
 return jsonb_build_object('active',(select jsonb_build_object('shop_id',x.shop_id,'employee_id',x.employee_id) from gimmi_handoff.delegations x where x.period_id=p and gimmi_handoff.active(x.id)),
  'managers',coalesce((select jsonb_agg(jsonb_build_object('shop_id',s.id,'shop_name',s.name,'employee_id',t.user_id,'name',gimi_v120_private.shown_name(s.id,t.user_id)) order by s.name,t.created_at)
  from hochu_growth_private.shops s join hochu_social_private.team t on t.shop_id=s.id
  where s.owner_id=a and s.active and gimi_v120_private.member_ok(s.id,t.user_id) and t.user_id<>a and not gimmi_v157_private.gimmi_consent_off(t.user_id)
  and not exists(select 1 from hochu_deletion_private.markers m where m.user_id=t.user_id)),'[]'::jsonb));
end $$;
revoke all on function public.gimmi_shop_handoff(text,jsonb) from public,anon,service_role;
grant execute on function public.gimmi_shop_handoff(text,jsonb) to authenticated;

-- Ограждаем старые RPC. Не заменяем их целиком, не меняем ACL или обычные постоянные назначения.
create function pg_temp.handoff_patch(p_fn regprocedure,p_from text,p_to text) returns void language plpgsql as $$
declare v text:=pg_get_functiondef(p_fn);
begin
 if (length(v)-length(replace(v,p_from,'')))/length(p_from)<>1 then raise exception 'Замена: отрывок не найден точно один раз в %',p_fn;end if;
 execute replace(v,p_from,p_to);
end $$;
select pg_temp.handoff_patch('gimi_v120_private.assigned(uuid,uuid)','and gimi_v120_private.member_ok(a.shop_id, p_uid)',
 'and gimi_v120_private.member_ok(a.shop_id, p_uid) and gimmi_handoff.assignment_valid(a.id)');
select pg_temp.handoff_patch('gimi_v120_private.state(uuid,uuid)','v_valid := d.status = ''selected'' and gimi_v120_private.member_ok(a.shop_id, a.employee_id)',
 'v_valid := d.status = ''selected'' and gimi_v120_private.member_ok(a.shop_id, a.employee_id) and gimmi_handoff.assignment_valid(a.id)');
select pg_temp.handoff_patch('public.gimi_deal_team_v120(text,jsonb)','and gimi_v120_private.member_ok(q.shop_id, v_uid)',
 'and gimi_v120_private.member_ok(q.shop_id, v_uid) and gimmi_handoff.assignment_valid(q.id)');
select pg_temp.handoff_patch('public.gimi_deal_team_v120(text,jsonb)','''active'', gimi_v120_private.member_ok(q.shop_id, q.employee_id))',
 '''active'', gimi_v120_private.member_ok(q.shop_id, q.employee_id) and gimmi_handoff.assignment_valid(q.id))');
-- Явное назначение того же сотрудника вне автоматики делает его обычным, в том числе при тех же задачах.
select pg_temp.handoff_patch('public.gimi_deal_team_v120(text,jsonb)',$a$    v_name := gimi_v120_private.shown_name(v_shop, v_user);

    if a.id is not null and a.employee_id = v_user and a.shop_id = v_shop and a.tasks = v_tasks then$a$,$b$    v_name := gimi_v120_private.shown_name(v_shop, v_user);
    if not v_stale and a.id is not null and a.employee_id=v_user and a.shop_id=v_shop then
      update gimmi_handoff.deal_links set manual=true where assignment_id=a.id and not manual;
    end if;

    if a.id is not null and a.employee_id = v_user and a.shop_id = v_shop and a.tasks = v_tasks then$b$);
select pg_temp.handoff_patch('hochu_guidance_private.outcomes_v33(text,jsonb)','and gimi_v120_private.member_ok(g.shop_id,a) and w.step is not null',
 'and gimi_v120_private.member_ok(g.shop_id,a) and gimmi_handoff.assignment_valid(g.id) and w.step is not null');
select pg_temp.handoff_patch('hochu_social_private.business(text,jsonb)','(assignee_id=v_actor and hochu_social_private.shop_role(v_shop)>=2)',
 '(assignee_id=v_actor and hochu_social_private.shop_role(v_shop)>=2 and gimmi_handoff.task_valid(id))');
select pg_temp.handoff_patch('hochu_social_private.business(text,jsonb)','or t.assignee_id=v_actor))x)',
 'or (t.assignee_id=v_actor and gimmi_handoff.task_valid(t.id))))x)');
select pg_temp.handoff_patch('hochu_social_private.business(text,jsonb)',$a$on conflict(shop_id,request_id) do update set assignee_id=excluded.assignee_id,due_at=excluded.due_at;$a$,
 $b$on conflict(shop_id,request_id) do update set assignee_id=excluded.assignee_id,due_at=excluded.due_at;
   update gimmi_handoff.task_links l set manual=true from hochu_social_private.tasks t where l.task_id=t.id and t.shop_id=v_shop and t.request_id=v_id and not l.manual;$b$);
select pg_temp.handoff_patch('public.gimmi_seller_absence(text,jsonb)',
 'jsonb_object_agg(o.id,gimmi_absence.active(o.seller_id)) filter(where gimmi_absence.active(o.seller_id) is not null)',
 'jsonb_object_agg(o.id,coalesce(gimmi_handoff.badge(o.id,a,o.seller_id),gimmi_absence.active(o.seller_id))) filter(where coalesce(gimmi_handoff.badge(o.id,a,o.seller_id),gimmi_absence.active(o.seller_id)) is not null)');
drop function pg_temp.handoff_patch(regprocedure,text,text);

-- Фоновая работа: только явно связанные с магазином сделки и разрешённые покупателем заявки;
-- уже назначенное другому человеку не трогаем. Ограничиваем объём за запуск, выбираем по очереди.
create function gimmi_handoff.run() returns jsonb language plpgsql security definer set search_path='' as $$
declare h record; q record; link record; result jsonb; aid bigint; old_claim text:=current_setting('request.jwt.claims',true);
        n_deal int:=0;n_task int:=0;n_end int:=0;
begin
 -- Немедленная проверка при каждом доступе выше; здесь закрываем уже отозванные строки и возвращаем задачи владельцу.
 for link in select l.assignment_id,l.deal_id,a.employee_id,a.tasks,a.shop_id,d.buyer_id
  from gimmi_handoff.deal_links l join gimi_v120_private.assignments a on a.id=l.assignment_id and a.ended_at is null
  join public.deals d on d.id=l.deal_id where not l.manual and not gimmi_handoff.assignment_valid(a.id)
  order by l.assignment_id limit 50
 loop
   if not pg_try_advisory_xact_lock(hashtextextended('gimi_v120_deal:'||link.deal_id::text,0)) then continue;end if;
   update gimi_v120_private.assignments a set ended_at=clock_timestamp(),end_reason='removed' where a.id=link.assignment_id and a.ended_at is null
      and exists(select 1 from gimmi_handoff.deal_links l where l.assignment_id=a.id and not l.manual) and not gimmi_handoff.assignment_valid(a.id);
   if found then
      insert into gimi_v120_private.history(deal_id,kind,employee_id,employee_name,tasks,actor_role)
      values(link.deal_id,'returned',link.employee_id,gimi_v120_private.shown_name(link.shop_id,link.employee_id),link.tasks,'system');
      perform gimi_v120_private.note(link.buyer_id,link.deal_id,'Твою сделку ведёт владелец магазина','Временная замена закончилась. Пиши в прежнюю переписку.',true);
      n_end:=n_end+1;
   end if;
 end loop;
 for link in select l.task_id,l.employee_id from gimmi_handoff.task_links l join hochu_social_private.tasks t on t.id=l.task_id
   where not l.manual and t.assignee_id=l.employee_id and not gimmi_handoff.task_valid(t.id)
   order by l.task_id limit 50 for update of t skip locked
 loop
   update hochu_social_private.tasks t set assignee_id=null where t.id=link.task_id and t.assignee_id=link.employee_id
     and exists(select 1 from gimmi_handoff.task_links l where l.task_id=t.id and not l.manual) and not gimmi_handoff.task_valid(t.id);
   if found then n_end:=n_end+1;end if;
 end loop;
 if not gimmi_handoff.enabled() then return jsonb_build_object('deals',0,'tasks',0,'returned',n_end);end if;
 for h in select d.id,d.shop_id,d.employee_id,p.seller_id,p.started_at from gimmi_handoff.delegations d
   join gimmi_absence.periods p on p.id=d.period_id where gimmi_handoff.active(d.id)
   order by d.scanned_at nulls first,d.created_at limit 10 for update of d skip locked
 loop
   if not gimmi_handoff.active(h.id) then continue;end if;
   for q in select d.id from public.deals d where d.seller_id=h.seller_id and d.status='selected' and d.buyer_id<>h.employee_id
     and exists(select 1 from hochu_growth_private.catalog_quotes cq where cq.offer_id=d.offer_id and cq.shop_id=h.shop_id)
     and not exists(select 1 from gimi_v120_private.assignments a where a.deal_id=d.id and a.ended_at is null)
     and not exists(select 1 from gimmi_handoff.deal_links l where l.delegation_id=h.id and l.deal_id=d.id)
     and not hochu_workspace_private.blocked(d.buyer_id,h.employee_id)
     order by d.selected_at limit 10
   loop
     if not pg_try_advisory_xact_lock(hashtextextended('gimi_v120_deal:'||q.id::text,0)) then continue;end if;
     perform 1 from public.deals d where d.id=q.id and d.status='selected' for update;
     if not found or not gimmi_handoff.active(h.id) or exists(select 1 from gimi_v120_private.assignments a where a.deal_id=q.id and a.ended_at is null) then continue;end if;
     -- Действие выполняется от имени владельца, который сам согласовал период и менеджера.
     -- Прежний RPC повторно проверяет владельца, команду, сделку, блокировки и лимит, ведёт историю и уведомления.
     perform set_config('request.jwt.claims',jsonb_build_object('sub',h.seller_id,'role','authenticated','aal','aal1')::text,true);
     result:=public.gimi_deal_team_v120('assign',jsonb_build_object('deal_id',q.id,'shop_id',h.shop_id,'employee_id',h.employee_id,'expected',0,'tasks',array['chat','prepare','handout']));
     perform set_config('request.jwt.claims',coalesce(old_claim,''),true);
     aid:=(result#>>'{assignment,id}')::bigint;
     if aid is null or not (result->>'changed')::boolean then raise exception 'Назначение замены не подтверждено';end if;
     insert into gimmi_handoff.deal_links(assignment_id,delegation_id,deal_id) values(aid,h.id,q.id);
     n_deal:=n_deal+1;
   end loop;
   -- Уже существующие задачи владельца, не назначенные кому-то вручную.
   for q in select t.id,t.request_id from hochu_social_private.tasks t where t.shop_id=h.shop_id and t.assignee_id is null and t.status='open'
      and gimmi_handoff.task_scope(t.request_id,h.seller_id,h.employee_id)
      and not exists(select 1 from gimmi_handoff.task_links l where l.task_id=t.id and l.delegation_id=h.id)
      order by t.created_at limit 20
   loop
     perform 1 from public.requests where id=q.request_id for update;
     if not gimmi_handoff.active(h.id) or not gimmi_handoff.task_scope(q.request_id,h.seller_id,h.employee_id) then continue;end if;
     update hochu_social_private.tasks set assignee_id=h.employee_id where id=q.id and assignee_id is null and status='open';
     if found then
       insert into gimmi_handoff.task_links(task_id,delegation_id,employee_id) values(q.id,h.id,h.employee_id)
        on conflict(task_id) do update set delegation_id=excluded.delegation_id,employee_id=excluded.employee_id,manual=false;
       n_task:=n_task+1;
     end if;
   end loop;
   -- Новые совпадения за период: правило подписки продавца плюс разрешение покупателя на работу магазинов.
   for q in select r.id from public.requests r where r.created_at>=h.started_at
     and gimmi_handoff.task_scope(r.id,h.seller_id,h.employee_id)
     and exists(select 1 from gimmi_absence.matches(r,h.seller_id))
     and not exists(select 1 from hochu_social_private.tasks t where t.shop_id=h.shop_id and t.request_id=r.id)
     order by r.created_at limit 20
   loop
     perform 1 from public.requests where id=q.id for update;
     if not gimmi_handoff.active(h.id) or not gimmi_handoff.task_scope(q.id,h.seller_id,h.employee_id) then continue;end if;
     insert into hochu_social_private.tasks(shop_id,request_id,assignee_id) values(h.shop_id,q.id,h.employee_id) on conflict(shop_id,request_id) do nothing returning id into link;
     if found then
       insert into gimmi_handoff.task_links(task_id,delegation_id,employee_id) values(link.id,h.id,h.employee_id);
       n_task:=n_task+1;
     end if;
   end loop;
   update gimmi_handoff.delegations set scanned_at=clock_timestamp() where id=h.id;
 end loop;
 return jsonb_build_object('deals',n_deal,'tasks',n_task,'returned',n_end);
end $$;
revoke all on all functions in schema gimmi_handoff from public,anon,authenticated,service_role;
insert into gimmi_ops_v151.tasks(name,fn,every,priority,description)
values('shop_handoff','gimmi_handoff.run()',interval '1 minute',60,'Только разрешённая временная замена магазина; возврат задач при отзыве');
do $patch$declare f text:=pg_get_functiondef('gimi_v144_private.other_columns()'::regprocedure);begin
 if length(f)-length(replace(f,$from$and n.nspname not in ('auth', 'storage')$from$,''))<>length($from$and n.nspname not in ('auth', 'storage')$from$) then raise exception 'Экспорт: ожидаемый фрагмент не найден';end if;
 execute replace(f,$from$and n.nspname not in ('auth', 'storage')$from$,$to$and n.nspname not in ('auth', 'storage')
     and n.nspname <> 'gimmi_handoff'$to$);
end $patch$;
do $patch$declare f text:=pg_get_functiondef('public.gimi_data_export_v144()'::regprocedure);begin
 if length(f)-length(replace(f,$from$    'Прочие записи', v_other,$from$,''))<>length($from$    'Прочие записи', v_other,$from$) then raise exception 'Экспорт: ожидаемый фрагмент не найден';end if;
 execute replace(f,$from$    'Прочие записи', v_other,$from$,$to$    'Временная замена магазина', coalesce((select jsonb_agg(jsonb_build_object('период',h.period_id,'создано',h.created_at,'до',h.until_at,'отозвано',h.revoked_at,
      'моя роль',case when h.employee_id=v then 'менеджер' else 'владелец' end))
      from gimmi_handoff.delegations h join gimmi_absence.periods p on p.id=h.period_id where h.employee_id=v or p.seller_id=v),'[]'::jsonb),
    'Мои временные назначения', jsonb_build_object('сделки',coalesce((select jsonb_agg(jsonb_build_object('назначение',a.id,'отменено',a.ended_at,'постоянное',l.manual))
      from gimmi_handoff.deal_links l join gimi_v120_private.assignments a on a.id=l.assignment_id where a.employee_id=v),'[]'::jsonb),
      'задачи',coalesce((select jsonb_agg(jsonb_build_object('задача',l.task_id,'постоянная',l.manual)) from gimmi_handoff.task_links l where l.employee_id=v),'[]'::jsonb)),
    'Прочие записи', v_other,$to$);
end $patch$;
select gimmi_maintenance.install();
