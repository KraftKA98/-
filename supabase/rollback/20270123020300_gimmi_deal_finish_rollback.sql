-- Откат 20270123020300_gimmi_deal_finish.sql (новый аудит, пп. 451 и 452): «Получил» снова ждёт отметку продавца и идёт двумя запросами.
-- Завершённые и возвращённые сделки, история этапов и счёт напоминаний остаются; столбцы напоминаний удаляются.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('gimi_launch_private.api(text,jsonb)',
  $$t.title in('Сделка ждёт следующего шага','Получилось?',$$,
  $$t.title in('Сделка ждёт следующего шага',$$);

select pg_temp.patch('hochu_guidance_private.outcomes_v33(text,jsonb)',
  $$when buyer and stage='received' then 'complete' when buyer then 'receive' end,1,selected_at from base where (stage='selected' and not(case when buyer then ba else sa end)) or (not buyer and stage in('agreed','started')) or (buyer and not held and (ask or stage in('ready','shipped','work_done','received')))
  -- п. 452: открытый спор — дело обеих сторон, в том числе по завершённой сделке.
  union all select d.id,d.request_id,d.offer_id,q.title,'case',0,c.created_at from hochu_growth_private.cases c join public.deals d on d.id=c.deal_id join public.requests q on q.id=d.request_id where c.status='open' and a in(d.buyer_id,d.seller_id) and not q.is_hidden$$,
  $$when buyer and stage in('ready','shipped','work_done') then 'receive' when buyer and stage='received' then 'complete' end,1,selected_at from base where (stage='selected' and not(case when buyer then ba else sa end)) or (not buyer and stage in('agreed','started')) or (buyer and stage in('ready','shipped','work_done','received'))$$);
select pg_temp.patch('hochu_guidance_private.outcomes_v33(text,jsonb)',
  $$s.proposal_at,s.proposed_by,s.agreed_at,d.selected_at,
    exists(select 1 from hochu_growth_private.cases c where c.deal_id=d.id and c.status='open' and c.opened_by=d.buyer_id) as held,d.buyer_id=a and gimmi_market.deal_ask(d.id) as ask
$$,
  $$s.proposal_at,s.proposed_by,s.agreed_at,d.selected_at
$$);
select pg_temp.patch('public.gimi_states_v121()',
  $$             s.agreed_at,
             exists (select 1 from hochu_growth_private.cases c where c.deal_id = d.id and c.status = 'open') as dispute,
$$,
  $$             s.agreed_at,
$$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'can_review',gimmi_reviews.can_review(d.id,actor),'case',gimmi_market.deal_case(d.id,actor),'ask',is_buyer and gimmi_market.deal_ask(d.id),'back_until',case when is_buyer then gimmi_market.deal_back(d.id) end,$$,
  $$'can_review',gimmi_reviews.can_review(d.id,actor),$$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$   elsif step in ('received','settle') and is_buyer and gimmi_market.receivable(f.stage,coalesce(service,false)) then
    perform gimmi_market.deal_finish(id,step='settle');return hochu_workspace_private.api('deal_get',jsonb_build_object('deal_id',id));
   elsif step='wait' and is_buyer and gimmi_market.receivable(f.stage,coalesce(service,false)) then
    insert into gimi_journey_private.reminders as w (user_id,deal_id,last_at,answered_at) values(actor,id,clock_timestamp(),clock_timestamp()) on conflict(user_id,deal_id) do update set last_at=excluded.last_at,answered_at=excluded.answered_at,sent=greatest(w.sent,1);
    return hochu_workspace_private.api('deal_get',jsonb_build_object('deal_id',id));
$$,
  $$   elsif step='received' and is_buyer and ((not service and f.stage in ('ready','shipped')) or (service and f.stage='work_done')) then next_stage:='received';
$$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$   if p_data->>'step'='return' and f.stage='completed' then perform gimmi_market.deal_return(id);return hochu_workspace_private.api('deal_get',jsonb_build_object('deal_id',id));end if;
   if p_data->>'step'='complete' and is_buyer and f.stage='completed' then return hochu_workspace_private.api('deal_get',jsonb_build_object('deal_id',id));end if;
   if f.stage in ('completed','cancelled') then raise exception 'Сделка уже завершена';end if;$$,
  $$   if f.stage in ('completed','cancelled') then raise exception 'Сделка уже завершена';end if;$$);
select pg_temp.patch('gimmi_reviews.late_cancel(uuid)',
  $$       and (gimmi_market.deal_received(d.id) or exists (select 1 from hochu_workspace_private.events e
                    where e.deal_id = d.id and e.stage in ('shipped', 'work_done') and e.id < c.id)))$$,
  $$       and exists (select 1 from hochu_workspace_private.events e
                    where e.deal_id = d.id and e.stage in ('shipped', 'received', 'work_done') and e.id < c.id))$$);
select pg_temp.patch('hochu_workspace_private.guard_deal_status()',
  $$ -- п. 451: возврат в течение часа — только покупателем и только после того, как deal_return вернул этап.
 if old.status='completed' and new.status='selected' and old.buyer_id=auth.uid() and old.completed_at>now()-interval '1 hour' and f.stage not in ('completed','cancelled') and public.hochu_account_active_v10() then return new;end if;
 if old.status<>'selected' or not public.hochu_account_active_v10()$$,
  $$ if old.status<>'selected' or not public.hochu_account_active_v10()$$);
select pg_temp.patch('public.hochu_complete_deal_v8(uuid)',
  $$ insert into public.notifications(recipient_id,request_id,offer_id,title,body)
 values(v_deal.seller_id,v_deal.request_id,v_deal.offer_id,'Покупатель подтвердил получение','Сделка завершена. Если это не так, открой «Спор по сделке» — на это есть 14 дней.');$$,
  $$ insert into public.notifications(recipient_id,offer_id,title,body)
 values(v_deal.seller_id,v_deal.offer_id,'Сделка завершена','Покупатель подтвердил завершение сделки');$$);

CREATE OR REPLACE FUNCTION gimi_journey_private.remind()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare n integer;begin
 with candidates as(select d.id as deal_id,u.user_id,d.offer_id,d.request_id from public.deals d left join hochu_workspace_private.flow f on f.deal_id=d.id left join hochu_guidance_private.schedule s on s.deal_id=d.id cross join gimi_journey_private.launch start cross join lateral(values(d.buyer_id),(d.seller_id))u(user_id) left join gimi_journey_private.preferences pref on pref.user_id=u.user_id
 where d.status not in('completed','cancelled') and coalesce(f.stage,'selected') not in('completed','cancelled') and (s.agreed_at is null or f.stage='received') and coalesce(pref.enabled,true) and greatest(d.selected_at,coalesce(f.updated_at,d.selected_at),coalesce(s.updated_at,d.selected_at),start.started_at)<=clock_timestamp()-interval '72 hours'
 and ((coalesce(f.stage,'selected')='selected' and ((u.user_id=d.buyer_id and not coalesce(f.buyer_agreed,false)) or (u.user_id=d.seller_id and not coalesce(f.seller_agreed,false)))) or (f.stage in('agreed','started') and u.user_id=d.seller_id) or f.stage='ready' or (f.stage in('shipped','work_done','received') and u.user_id=d.buyer_id)) and not hochu_workspace_private.blocked(d.buyer_id,d.seller_id) and not exists(select 1 from public.hochu_suspensions sus where sus.user_id in(d.buyer_id,d.seller_id)) and not exists(select 1 from hochu_deletion_private.markers m where m.user_id in(d.buyer_id,d.seller_id)) and exists(select 1 from auth.users a where a.id=u.user_id and a.deleted_at is null)),fresh as(insert into gimi_journey_private.reminders(user_id,deal_id) select user_id,deal_id from candidates on conflict do nothing returning user_id,deal_id)
 insert into public.notifications(recipient_id,title,body,offer_id,request_id) select f.user_id,'Сделка ждёт следующего шага','Этап сделки не менялся три дня. Открой переписку, уточни условия или продолжи этапы сделки. Напоминания можно отключить в профиле.',d.offer_id,d.request_id from fresh f join public.deals d on d.id=f.deal_id;
 get diagnostics n=row_count;return n;end$function$;

drop function gimmi_market.deal_return(uuid);
drop function gimmi_market.deal_finish(uuid, boolean);
drop function gimmi_market.deal_back(uuid);
drop function gimmi_market.deal_ask(uuid);
drop function gimmi_market.deal_idle(uuid);
drop function gimmi_market.deal_case(uuid, uuid);
drop function gimmi_market.deal_service(uuid);
drop function gimmi_market.receivable(text, boolean);
alter table gimi_journey_private.reminders drop column if exists sent, drop column if exists last_at, drop column if exists answered_at;
