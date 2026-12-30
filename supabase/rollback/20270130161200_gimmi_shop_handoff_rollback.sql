set local lock_timeout='2s';
do $$begin
 if exists(select 1 from gimmi_handoff.delegations) or exists(select 1 from gimmi_handoff.deal_links)
 or exists(select 1 from gimmi_handoff.task_links) then raise exception 'Сначала необходимо безопасно вернуть временные назначения';end if;
end $$;
delete from gimmi_ops_v151.tasks where name='shop_handoff';
drop function public.gimmi_shop_handoff(text,jsonb);
create function pg_temp.handoff_patch(p_fn regprocedure,p_from text,p_to text) returns void language plpgsql as $$
declare v text:=pg_get_functiondef(p_fn);
begin
 if (length(v)-length(replace(v,p_from,'')))/length(p_from)<>1 then raise exception 'Замена: отрывок не найден точно один раз в %',p_fn;end if;
 execute replace(v,p_from,p_to);
end $$;
select pg_temp.handoff_patch('public.gimmi_seller_absence(text,jsonb)','jsonb_object_agg(o.id,coalesce(gimmi_handoff.badge(o.id,a,o.seller_id),gimmi_absence.active(o.seller_id))) filter(where coalesce(gimmi_handoff.badge(o.id,a,o.seller_id),gimmi_absence.active(o.seller_id)) is not null)','jsonb_object_agg(o.id,gimmi_absence.active(o.seller_id)) filter(where gimmi_absence.active(o.seller_id) is not null)');
select pg_temp.handoff_patch('hochu_social_private.business(text,jsonb)',$b$on conflict(shop_id,request_id) do update set assignee_id=excluded.assignee_id,due_at=excluded.due_at;
   update gimmi_handoff.task_links l set manual=true from hochu_social_private.tasks t where l.task_id=t.id and t.shop_id=v_shop and t.request_id=v_id and not l.manual;$b$,$a$on conflict(shop_id,request_id) do update set assignee_id=excluded.assignee_id,due_at=excluded.due_at;$a$);
select pg_temp.handoff_patch('hochu_social_private.business(text,jsonb)','or (t.assignee_id=v_actor and gimmi_handoff.task_valid(t.id))))x)','or t.assignee_id=v_actor))x)');
select pg_temp.handoff_patch('hochu_social_private.business(text,jsonb)','(assignee_id=v_actor and hochu_social_private.shop_role(v_shop)>=2 and gimmi_handoff.task_valid(id))','(assignee_id=v_actor and hochu_social_private.shop_role(v_shop)>=2)');
select pg_temp.handoff_patch('hochu_guidance_private.outcomes_v33(text,jsonb)','and gimi_v120_private.member_ok(g.shop_id,a) and gimmi_handoff.assignment_valid(g.id) and w.step is not null','and gimi_v120_private.member_ok(g.shop_id,a) and w.step is not null');
select pg_temp.handoff_patch('public.gimi_deal_team_v120(text,jsonb)',$b$    v_name := gimi_v120_private.shown_name(v_shop, v_user);
    if not v_stale and a.id is not null and a.employee_id=v_user and a.shop_id=v_shop then
      update gimmi_handoff.deal_links set manual=true where assignment_id=a.id and not manual;
    end if;

    if a.id is not null and a.employee_id = v_user and a.shop_id = v_shop and a.tasks = v_tasks then$b$,$a$    v_name := gimi_v120_private.shown_name(v_shop, v_user);

    if a.id is not null and a.employee_id = v_user and a.shop_id = v_shop and a.tasks = v_tasks then$a$);
select pg_temp.handoff_patch('public.gimi_deal_team_v120(text,jsonb)','''active'', gimi_v120_private.member_ok(q.shop_id, q.employee_id) and gimmi_handoff.assignment_valid(q.id))','''active'', gimi_v120_private.member_ok(q.shop_id, q.employee_id))');
select pg_temp.handoff_patch('public.gimi_deal_team_v120(text,jsonb)','and gimi_v120_private.member_ok(q.shop_id, v_uid) and gimmi_handoff.assignment_valid(q.id)','and gimi_v120_private.member_ok(q.shop_id, v_uid)');
select pg_temp.handoff_patch('gimi_v120_private.state(uuid,uuid)','v_valid := d.status = ''selected'' and gimi_v120_private.member_ok(a.shop_id, a.employee_id) and gimmi_handoff.assignment_valid(a.id)','v_valid := d.status = ''selected'' and gimi_v120_private.member_ok(a.shop_id, a.employee_id)');
select pg_temp.handoff_patch('gimi_v120_private.assigned(uuid,uuid)','and gimi_v120_private.member_ok(a.shop_id, p_uid) and gimmi_handoff.assignment_valid(a.id)','and gimi_v120_private.member_ok(a.shop_id, p_uid)');
drop function pg_temp.handoff_patch(regprocedure,text,text);
delete from gimmi_v156_private.flags where key='shop_handoff';
delete from gimmi_core.modules where schema_name='gimmi_handoff';
do $patch$declare f text:=pg_get_functiondef('public.gimi_data_export_v144()'::regprocedure);begin
 if length(f)-length(replace(f,$from$    'Временная замена магазина', coalesce((select jsonb_agg(jsonb_build_object('период',h.period_id,'создано',h.created_at,'до',h.until_at,'отозвано',h.revoked_at,
      'моя роль',case when h.employee_id=v then 'менеджер' else 'владелец' end))
      from gimmi_handoff.delegations h join gimmi_absence.periods p on p.id=h.period_id where h.employee_id=v or p.seller_id=v),'[]'::jsonb),
    'Мои временные назначения', jsonb_build_object('сделки',coalesce((select jsonb_agg(jsonb_build_object('назначение',a.id,'отменено',a.ended_at,'постоянное',l.manual))
      from gimmi_handoff.deal_links l join gimi_v120_private.assignments a on a.id=l.assignment_id where a.employee_id=v),'[]'::jsonb),
      'задачи',coalesce((select jsonb_agg(jsonb_build_object('задача',l.task_id,'постоянная',l.manual)) from gimmi_handoff.task_links l where l.employee_id=v),'[]'::jsonb)),
$from$,''))<>length($from$    'Временная замена магазина', coalesce((select jsonb_agg(jsonb_build_object('период',h.period_id,'создано',h.created_at,'до',h.until_at,'отозвано',h.revoked_at,
      'моя роль',case when h.employee_id=v then 'менеджер' else 'владелец' end))
      from gimmi_handoff.delegations h join gimmi_absence.periods p on p.id=h.period_id where h.employee_id=v or p.seller_id=v),'[]'::jsonb),
    'Мои временные назначения', jsonb_build_object('сделки',coalesce((select jsonb_agg(jsonb_build_object('назначение',a.id,'отменено',a.ended_at,'постоянное',l.manual))
      from gimmi_handoff.deal_links l join gimi_v120_private.assignments a on a.id=l.assignment_id where a.employee_id=v),'[]'::jsonb),
      'задачи',coalesce((select jsonb_agg(jsonb_build_object('задача',l.task_id,'постоянная',l.manual)) from gimmi_handoff.task_links l where l.employee_id=v),'[]'::jsonb)),
$from$) then raise exception 'Экспорт: ожидаемый фрагмент не найден';end if;
 execute replace(f,$from$    'Временная замена магазина', coalesce((select jsonb_agg(jsonb_build_object('период',h.period_id,'создано',h.created_at,'до',h.until_at,'отозвано',h.revoked_at,
      'моя роль',case when h.employee_id=v then 'менеджер' else 'владелец' end))
      from gimmi_handoff.delegations h join gimmi_absence.periods p on p.id=h.period_id where h.employee_id=v or p.seller_id=v),'[]'::jsonb),
    'Мои временные назначения', jsonb_build_object('сделки',coalesce((select jsonb_agg(jsonb_build_object('назначение',a.id,'отменено',a.ended_at,'постоянное',l.manual))
      from gimmi_handoff.deal_links l join gimi_v120_private.assignments a on a.id=l.assignment_id where a.employee_id=v),'[]'::jsonb),
      'задачи',coalesce((select jsonb_agg(jsonb_build_object('задача',l.task_id,'постоянная',l.manual)) from gimmi_handoff.task_links l where l.employee_id=v),'[]'::jsonb)),
$from$,$to$$to$);
end $patch$;
do $patch$declare f text:=pg_get_functiondef('gimi_v144_private.other_columns()'::regprocedure);begin
 if length(f)-length(replace(f,$from$and n.nspname not in ('auth', 'storage')
     and n.nspname <> 'gimmi_handoff'$from$,''))<>length($from$and n.nspname not in ('auth', 'storage')
     and n.nspname <> 'gimmi_handoff'$from$) then raise exception 'Экспорт: ожидаемый фрагмент не найден';end if;
 execute replace(f,$from$and n.nspname not in ('auth', 'storage')
     and n.nspname <> 'gimmi_handoff'$from$,$to$and n.nspname not in ('auth', 'storage')$to$);
end $patch$;
drop schema gimmi_handoff cascade;
select gimmi_maintenance.install();
