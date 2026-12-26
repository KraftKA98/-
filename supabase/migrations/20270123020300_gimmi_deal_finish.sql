-- Новый аудит, пп. 451 и 452: покупатель завершает сделку сам; открытый спор виден в сделке.
-- Было: «Получил» ждало отметку продавца, а получение и завершение шли двумя запросами: при открытом споре второй отклонялся,
-- а этап уже был «получено». Напоминание о зависшей сделке приходило один раз и только тому, чей шаг.
-- Стало:
--   · received (покупатель) доступен сразу после согласования условий, для услуг — после начала работы, и одним действием
--     отмечает получение и завершает сделку; отказ (открыт спор покупателя) ничего не меняет;
--   · settle — «Вопрос решён, завершить»: закрывает свой спор покупателя вместе со сделкой;
--   · return — вернуть сделку на прежний этап в течение часа, пока нет отзыва, гарантии и отметки об оплате вознаграждения;
--   · wait — ответ «Ещё жду» на вопрос «Получилось?»;
--   · напоминания о сделке без движения — через 3, 7 и 14 дней, покупателю — вопросом «Получилось?»;
--   · deal_get отдаёт case (спор), ask (пора спросить), back_until; «Мои дела» — вид case; сводка состояний — dispute.
-- Совместимость: выложенный сайт вторым запросом зовёт complete, только если этап received, — теперь он сразу видит completed;
-- complete по уже завершённой сделке отвечает её состоянием. Новые поля и виды дел он пропускает.
-- Откат: supabase/rollback/20270123020300_gimmi_deal_finish_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- ── 1. Правила: когда покупатель может завершить, когда спросить, до какого времени вернуть ──
create or replace function gimmi_market.receivable(p_stage text, p_service boolean) returns boolean
language sql immutable set search_path = '' as $$
  select p_stage = any (case when p_service then array['started', 'work_done', 'received'] else array['agreed', 'ready', 'shipped', 'received'] end)
$$;
revoke all on function gimmi_market.receivable(text, boolean) from public, anon, authenticated;

create or replace function gimmi_market.deal_service(p_request uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select m.service from public.requests r join hochu_workspace_private.category_map m on m.category = r.category where r.id = p_request), false)
$$;
revoke all on function gimmi_market.deal_service(uuid) from public, anon, authenticated;

-- Открытый спор глазами участника: кто открыл, что заявлено, чей ответ нужен (последним написал не он).
create or replace function gimmi_market.deal_case(p_deal uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'reason', c.reason, 'opened_at', coalesce(back.at, c.created_at), 'mine', c.opened_by = p_user,
      'opened_role', case when c.opened_by = d.buyer_id then 'buyer' else 'seller' end,
      'answer', case when last.author_id is null or last.author_id = c.opened_by then case when c.opened_by = d.buyer_id then 'seller' else 'buyer' end
                     when last.author_id in (d.buyer_id, d.seller_id) then case when c.opened_by = d.buyer_id then 'buyer' else 'seller' end
                     else 'both' end)
    from hochu_growth_private.cases c join public.deals d on d.id = c.deal_id
    left join lateral (select x.author_id from (
        select m.author_id, m.created_at from hochu_growth_private.case_messages m where m.case_id = c.id
        union all select e.author_id, e.created_at from hochu_growth_private.evidence e where e.deal_id = c.deal_id and e.created_at > c.created_at) x
      order by x.created_at desc limit 1) last on true
    left join lateral (select max(m.created_at) as at from hochu_growth_private.case_messages m
      where m.case_id = c.id and c.reopened > 0 and m.author_id = c.opened_by and m.body like 'Открываю спор снова%') back on true
   where c.deal_id = p_deal and c.status = 'open'
$$;
revoke all on function gimmi_market.deal_case(uuid, uuid) from public, anon, authenticated;

-- С какого времени сделка стоит на месте: этап, предложенная дата; согласованная дата ещё впереди — ждём её.
create or replace function gimmi_market.deal_idle(p_deal uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select greatest(d.selected_at, f.updated_at, s.updated_at, s.agreed_at)
    from public.deals d left join hochu_workspace_private.flow f on f.deal_id = d.id left join hochu_guidance_private.schedule s on s.deal_id = d.id
   where d.id = p_deal
$$;
revoke all on function gimmi_market.deal_idle(uuid) from public, anon, authenticated;

alter table gimi_journey_private.reminders
  add column if not exists sent smallint not null default 1,
  add column if not exists last_at timestamptz,
  add column if not exists answered_at timestamptz;
comment on column gimi_journey_private.reminders.sent is 'Сколько напоминаний ушло, пока этап не менялся (3, 7 и 14 дней)';
comment on column gimi_journey_private.reminders.answered_at is 'Когда покупатель ответил «Ещё жду»';

-- Пора спросить покупателя «Получилось?»: три дня без движения и три дня после ответа «Ещё жду».
create or replace function gimmi_market.deal_ask(p_deal uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.deals d join hochu_workspace_private.flow f on f.deal_id = d.id
      left join gimi_journey_private.reminders r on r.deal_id = d.id and r.user_id = d.buyer_id
    where d.id = p_deal and d.status = 'selected' and gimmi_market.receivable(f.stage, gimmi_market.deal_service(d.request_id))
      and greatest(gimmi_market.deal_idle(d.id), r.answered_at) <= now() - interval '3 days'
      and not exists (select 1 from hochu_growth_private.cases c where c.deal_id = d.id and c.status = 'open'))
$$;
revoke all on function gimmi_market.deal_ask(uuid) from public, anon, authenticated;

-- До какого времени покупатель может вернуть завершённую сделку; null — уже нельзя.
create or replace function gimmi_market.deal_back(p_deal uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select d.completed_at + interval '1 hour' from public.deals d
   where d.id = p_deal and d.status = 'completed' and d.completed_at > now() - interval '1 hour' and gimmi_market.deal_received(d.id)
     and not exists (select 1 from public.seller_reviews x where x.deal_id = d.id)
     and not exists (select 1 from hochu_growth_private.buyer_reviews x where x.deal_id = d.id)
     and not exists (select 1 from hochu_growth_private.rewards x where x.deal_id = d.id and x.status <> 'pending')
     and not exists (select 1 from hochu_growth_private.cases x where x.deal_id = d.id and x.status = 'open')
     and not exists (select 1 from gimmi_v151_demand.warranties x where x.deal_id = d.id)
$$;
revoke all on function gimmi_market.deal_back(uuid) from public, anon, authenticated;

-- ── 2. Получение и завершение одним действием. Вызывает только deal_step: сделка уже заперта, участник и этап проверены ──
create or replace function gimmi_market.deal_finish(p_deal uuid, p_settle boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.deals; v_stage text; v_case hochu_growth_private.cases;
begin
  select * into d from public.deals where deals.id = p_deal for update;
  select * into v_case from hochu_growth_private.cases c where c.deal_id = p_deal and c.status = 'open' for update;
  if p_settle then
    if v_case.id is null then raise exception 'Спор уже закрыт. Обнови сделку' using errcode = '40001'; end if;
    if v_case.opened_by <> d.buyer_id then raise exception 'Отозвать спор может только тот, кто его открыл' using errcode = '42501'; end if;
    update hochu_growth_private.cases set status = 'resolved', decision = 'withdrawn', resolved_at = clock_timestamp(),
      resolution = 'Вопрос решён: покупатель закрыл свой спор и завершил сделку. Доказательства сохранены.' where cases.id = v_case.id;
    insert into hochu_growth_private.case_messages (case_id, author_id, body) values (v_case.id, d.buyer_id, 'Вопрос решён. Закрываю спор и завершаю сделку.');
  elsif v_case.opened_by = d.buyer_id then
    raise exception 'Сначала заверши рассмотрение претензии' using errcode = '42501';
  end if;
  select f.stage into v_stage from hochu_workspace_private.flow f where f.deal_id = p_deal for update;
  if v_stage <> 'received' then
    update hochu_workspace_private.flow set stage = 'received', revision = revision + 1, updated_at = clock_timestamp() where flow.deal_id = p_deal;
    insert into hochu_workspace_private.events (deal_id, actor_id, stage, note) values (p_deal, d.buyer_id, 'received',
      case v_stage when 'agreed' then 'Передачу отметил покупатель: отметки продавца не было.' when 'started' then 'Выполнение работы отметил покупатель: отметки продавца не было.' else '' end);
  end if;
  perform public.hochu_complete_deal_v8(p_deal);
end $$;
revoke all on function gimmi_market.deal_finish(uuid, boolean) from public, anon, authenticated;

-- Одно уведомление продавцу вместо двух — с тем, что делать, если это не так.
select pg_temp.patch('public.hochu_complete_deal_v8(uuid)',
  $$ insert into public.notifications(recipient_id,offer_id,title,body)
 values(v_deal.seller_id,v_deal.offer_id,'Сделка завершена','Покупатель подтвердил завершение сделки');$$,
  $$ insert into public.notifications(recipient_id,request_id,offer_id,title,body)
 values(v_deal.seller_id,v_deal.request_id,v_deal.offer_id,'Покупатель подтвердил получение','Сделка завершена. Если это не так, открой «Спор по сделке» — на это есть 14 дней.');$$);

-- ── 3. Вернуть завершённую сделку на прежний этап ──
create or replace function gimmi_market.deal_return(p_deal uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.deals; v_stage text;
begin
  select * into d from public.deals where deals.id = p_deal for update;
  if d.buyer_id is distinct from auth.uid() then raise exception 'Вернуть сделку в работу может только покупатель' using errcode = '42501'; end if;
  if gimmi_market.deal_back(p_deal) is null then
    raise exception 'Вернуть сделку можно в течение часа после завершения, пока нет отзыва и спора' using errcode = '42501';
  end if;
  select e.stage into v_stage from hochu_workspace_private.events e
   where e.deal_id = p_deal and e.stage in ('agreed', 'ready', 'shipped', 'started', 'work_done') order by e.id desc limit 1;
  -- Вознаграждение за рекомендацию ещё не наступило (срок — 14 дней) и появится снова вместе с завершением.
  delete from hochu_growth_private.rewards where rewards.deal_id = p_deal and rewards.status = 'pending';
  update hochu_workspace_private.flow set stage = coalesce(v_stage, 'agreed'), revision = revision + 1, updated_at = clock_timestamp() where flow.deal_id = p_deal;
  insert into hochu_workspace_private.events (deal_id, actor_id, stage, note) values (p_deal, d.buyer_id, 'returned', 'Получение отметили по ошибке. Сделка снова в работе.');
  update public.deals set status = 'selected', completed_at = null where deals.id = p_deal;
  insert into public.notifications (recipient_id, request_id, offer_id, title, body)
  values (d.seller_id, d.request_id, d.offer_id, 'Покупатель вернул сделку в работу', 'Получение отметили по ошибке. Сделка снова на прежнем этапе — открой её и проверь следующий шаг.');
end $$;
revoke all on function gimmi_market.deal_return(uuid) from public, anon, authenticated;

select pg_temp.patch('hochu_workspace_private.guard_deal_status()',
  $$ if old.status<>'selected' or not public.hochu_account_active_v10()$$,
  $$ -- п. 451: возврат в течение часа — только покупателем и только после того, как deal_return вернул этап.
 if old.status='completed' and new.status='selected' and old.buyer_id=auth.uid() and old.completed_at>now()-interval '1 hour' and f.stage not in ('completed','cancelled') and public.hochu_account_active_v10() then return new;end if;
 if old.status<>'selected' or not public.hochu_account_active_v10()$$);

-- «Отменил после передачи» — по последней отметке получения: возвращённая сделка передачей не считается.
select pg_temp.patch('gimmi_reviews.late_cancel(uuid)',
  $$       and exists (select 1 from hochu_workspace_private.events e
                    where e.deal_id = d.id and e.stage in ('shipped', 'received', 'work_done') and e.id < c.id))$$,
  $$       and (gimmi_market.deal_received(d.id) or exists (select 1 from hochu_workspace_private.events e
                    where e.deal_id = d.id and e.stage in ('shipped', 'work_done') and e.id < c.id)))$$);

-- ── 4. Этапы сделки ──
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$   if f.stage in ('completed','cancelled') then raise exception 'Сделка уже завершена';end if;$$,
  $$   if p_data->>'step'='return' and f.stage='completed' then perform gimmi_market.deal_return(id);return hochu_workspace_private.api('deal_get',jsonb_build_object('deal_id',id));end if;
   if p_data->>'step'='complete' and is_buyer and f.stage='completed' then return hochu_workspace_private.api('deal_get',jsonb_build_object('deal_id',id));end if;
   if f.stage in ('completed','cancelled') then raise exception 'Сделка уже завершена';end if;$$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$   elsif step='received' and is_buyer and ((not service and f.stage in ('ready','shipped')) or (service and f.stage='work_done')) then next_stage:='received';
$$,
  $$   elsif step in ('received','settle') and is_buyer and gimmi_market.receivable(f.stage,coalesce(service,false)) then
    perform gimmi_market.deal_finish(id,step='settle');return hochu_workspace_private.api('deal_get',jsonb_build_object('deal_id',id));
   elsif step='wait' and is_buyer and gimmi_market.receivable(f.stage,coalesce(service,false)) then
    insert into gimi_journey_private.reminders as w (user_id,deal_id,last_at,answered_at) values(actor,id,clock_timestamp(),clock_timestamp()) on conflict(user_id,deal_id) do update set last_at=excluded.last_at,answered_at=excluded.answered_at,sent=greatest(w.sent,1);
    return hochu_workspace_private.api('deal_get',jsonb_build_object('deal_id',id));
$$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'can_review',gimmi_reviews.can_review(d.id,actor),$$,
  $$'can_review',gimmi_reviews.can_review(d.id,actor),'case',gimmi_market.deal_case(d.id,actor),'ask',is_buyer and gimmi_market.deal_ask(d.id),'back_until',case when is_buyer then gimmi_market.deal_back(d.id) end,$$);

-- ── 5. Сводка состояний и «Мои дела» ──
select pg_temp.patch('public.gimi_states_v121()',
  $$             s.agreed_at,
$$,
  $$             s.agreed_at,
             exists (select 1 from hochu_growth_private.cases c where c.deal_id = d.id and c.status = 'open') as dispute,
$$);
select pg_temp.patch('hochu_guidance_private.outcomes_v33(text,jsonb)',
  $$s.proposal_at,s.proposed_by,s.agreed_at,d.selected_at
$$,
  $$s.proposal_at,s.proposed_by,s.agreed_at,d.selected_at,
    exists(select 1 from hochu_growth_private.cases c where c.deal_id=d.id and c.status='open' and c.opened_by=d.buyer_id) as held,d.buyer_id=a and gimmi_market.deal_ask(d.id) as ask
$$);
select pg_temp.patch('hochu_guidance_private.outcomes_v33(text,jsonb)',
  $$when buyer and stage in('ready','shipped','work_done') then 'receive' when buyer and stage='received' then 'complete' end,1,selected_at from base where (stage='selected' and not(case when buyer then ba else sa end)) or (not buyer and stage in('agreed','started')) or (buyer and stage in('ready','shipped','work_done','received'))$$,
  $$when buyer and stage='received' then 'complete' when buyer then 'receive' end,1,selected_at from base where (stage='selected' and not(case when buyer then ba else sa end)) or (not buyer and stage in('agreed','started')) or (buyer and not held and (ask or stage in('ready','shipped','work_done','received')))
  -- п. 452: открытый спор — дело обеих сторон, в том числе по завершённой сделке.
  union all select d.id,d.request_id,d.offer_id,q.title,'case',0,c.created_at from hochu_growth_private.cases c join public.deals d on d.id=c.deal_id join public.requests q on q.id=d.request_id where c.status='open' and a in(d.buyer_id,d.seller_id) and not q.is_hidden$$);

-- ── 6. Сделка без движения: 3, 7 и 14 дней ──
-- Сменился этап — счёт начинается заново. Между напоминаниями не меньше 4 и 7 дней: старые сделки не получат два сразу.
create or replace function gimi_journey_private.remind() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with side as (
    select d.id as deal_id, u.user_id, d.offer_id, d.request_id, u.user_id = d.buyer_id as buyer, d.buyer_id, d.seller_id,
           coalesce(f.stage, 'selected') as stage, coalesce(f.buyer_agreed, false) as ba, coalesce(f.seller_agreed, false) as sa,
           greatest(gimmi_market.deal_idle(d.id), start.started_at) as idle
      from public.deals d
      left join hochu_workspace_private.flow f on f.deal_id = d.id
      cross join gimi_journey_private.launch start
      cross join lateral (values (d.buyer_id), (d.seller_id)) u(user_id)
      left join gimi_journey_private.preferences pref on pref.user_id = u.user_id
     where d.status not in ('completed', 'cancelled') and coalesce(f.stage, 'selected') not in ('completed', 'cancelled') and coalesce(pref.enabled, true)),
  due as (
    select s.*, s.buyer and gimmi_market.receivable(s.stage, gimmi_market.deal_service(s.request_id)) as ask,
           case when r.user_id is null or s.idle > coalesce(r.last_at, r.created_at) then 0 else r.sent end as was,
           coalesce(r.last_at, r.created_at) as last_at
      from side s left join gimi_journey_private.reminders r on r.user_id = s.user_id and r.deal_id = s.deal_id
     where s.idle <= clock_timestamp() - interval '72 hours'),
  candidates as (
    select * from due x
     where (x.was = 0 or (x.was = 1 and x.idle <= clock_timestamp() - interval '7 days' and x.last_at <= clock_timestamp() - interval '4 days')
                      or (x.was = 2 and x.idle <= clock_timestamp() - interval '14 days' and x.last_at <= clock_timestamp() - interval '7 days'))
       and ((x.stage = 'selected' and not (case when x.buyer then x.ba else x.sa end)) or (not x.buyer and x.stage in ('agreed', 'started', 'ready')) or x.ask)
       and not hochu_workspace_private.blocked(x.buyer_id, x.seller_id)
       and not exists (select 1 from hochu_growth_private.cases c where c.deal_id = x.deal_id and c.status = 'open')
       and not exists (select 1 from public.hochu_suspensions sus where sus.user_id in (x.buyer_id, x.seller_id))
       and not exists (select 1 from hochu_deletion_private.markers m where m.user_id in (x.buyer_id, x.seller_id))
       and exists (select 1 from auth.users a where a.id = x.user_id and a.deleted_at is null)),
  fresh as (
    insert into gimi_journey_private.reminders as w (user_id, deal_id, sent, last_at)
    select c.user_id, c.deal_id, 1, clock_timestamp() from candidates c
    on conflict (user_id, deal_id) do update set last_at = excluded.last_at,
      sent = (select c.was + 1 from candidates c where c.user_id = w.user_id and c.deal_id = w.deal_id)
    returning w.user_id, w.deal_id)
  insert into public.notifications (recipient_id, title, body, request_id, offer_id)
  select c.user_id, case when c.ask then 'Получилось?' else 'Сделка ждёт следующего шага' end,
         case when c.ask then 'Сделка стоит на месте уже несколько дней. Открой её и ответь: получил, ещё ждёшь или не состоялось. Напоминания можно отключить в профиле.'
              else 'Этап сделки не менялся несколько дней. Открой переписку, уточни условия или продолжи этапы сделки. Напоминания можно отключить в профиле.' end,
         c.request_id, c.offer_id
    from fresh f join candidates c on c.user_id = f.user_id and c.deal_id = f.deal_id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function gimi_journey_private.remind() from public, anon, authenticated;

-- «Получилось?» открывает этапы сделки, как и прежнее напоминание.
select pg_temp.patch('gimi_launch_private.api(text,jsonb)',
  $$t.title in('Сделка ждёт следующего шага',$$,
  $$t.title in('Сделка ждёт следующего шага','Получилось?',$$);
