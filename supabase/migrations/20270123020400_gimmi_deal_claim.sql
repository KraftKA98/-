-- Новый аудит, п. 457: право на претензию после отмены сделки.
-- Было: после отмены ни претензию, ни чек подать было нельзя, форма молча исчезала; отменить можно было и после «Получил».
-- Стало:
--   · ещё 14 дней после отмены претензию и материалы принимаем от того, кто сделку не отменял; второй стороне — право ответить:
--     пока спор открыт, материалы прикладывают обе стороны;
--   · после подтверждённого получения отмена закрыта обеим сторонам;
--   · отказ называет причину и срок; protection_get и deal_get отдают claim: {until, why, used, cancelled_by}.
-- Одно правило (gimmi_market.claim) для подачи, загрузки файла и повторного открытия спора.
-- Совместимость: выложенный сайт показывает форму по can_submit — у отменённой сделки она появится сама.
-- Откат: supabase/rollback/20270123020400_gimmi_deal_claim_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- «7 января» — день, когда срок заканчивается, по московскому времени.
create or replace function gimmi_market.day_text(p_at timestamptz) returns text
language sql immutable set search_path = '' as $$
  select extract(day from p_at at time zone 'Europe/Moscow')::integer || ' ' ||
    (array['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'])[extract(month from p_at at time zone 'Europe/Moscow')::integer]
$$;
revoke all on function gimmi_market.day_text(timestamptz) from public, anon, authenticated;

-- Может ли участник открыть претензию: until — до какого времени (null — срока нет или подать нельзя), why — почему нельзя.
create or replace function gimmi_market.claim(p_deal uuid, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d public.deals; v_by uuid; v_at timestamptz; v_until timestamptz; v_why text;
begin
  select * into d from public.deals where deals.id = p_deal;
  if d.id is null or p_user is null or p_user not in (d.buyer_id, d.seller_id) then return jsonb_build_object('why', 'Открыть спор могут только покупатель и продавец'); end if;
  if d.status = 'completed' then
    v_until := d.completed_at + interval '14 days';
    if v_until <= now() then v_why := 'Срок обращения истёк ' || gimmi_market.day_text(v_until) || ': после завершения сделки на него было 14 дней'; end if;
  elsif d.status = 'cancelled' then
    select e.actor_id, e.created_at into v_by, v_at from hochu_workspace_private.events e
     where e.deal_id = p_deal and e.stage = 'cancelled' order by e.id desc limit 1;
    v_until := v_at + interval '14 days';
    if v_by = p_user then
      v_until := null;
      v_why := 'Сделка отменена тобой. Открыть спор может только вторая сторона';
    elsif v_until is null or v_until <= now() then
      v_why := 'Срок обращения истёк' || coalesce(' ' || gimmi_market.day_text(v_until), '') || ': после отмены сделки на него было 14 дней';
    end if;
  end if;
  return jsonb_build_object('until', case when v_why is null then v_until end, 'why', v_why, 'used', exists (select 1 from hochu_growth_private.cases c where c.deal_id = p_deal),
    'cancelled_by', case when d.status <> 'cancelled' then null when v_by = d.buyer_id then 'buyer' when v_by = d.seller_id then 'seller' end);
end $$;
revoke all on function gimmi_market.claim(uuid, uuid) from public, anon, authenticated;

-- Приложить материал: срок претензии не вышел или спор открыт (тогда отвечают обе стороны).
create or replace function gimmi_market.claim_files(p_deal uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.deals d where d.id = p_deal and p_user in (d.buyer_id, d.seller_id)
    and (gimmi_market.claim(d.id, p_user) ->> 'why' is null
      or exists (select 1 from hochu_growth_private.cases c where c.deal_id = d.id and c.status = 'open')))
$$;
revoke all on function gimmi_market.claim_files(uuid, uuid) from public, anon, authenticated;

-- ── Подача, материалы, повторное открытие ──
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$   if actor not in (d.buyer_id,d.seller_id) or (d.status<>'selected' and not (d.status='completed' and d.completed_at>now()-interval '14 days')) then raise exception 'Срок обращения истёк или сделка недоступна' using errcode='42501';end if;$$,
  $$   if (p_action='evidence_add' and not gimmi_market.claim_files(id,actor)) or (p_action='case_open' and gimmi_market.claim(id,actor)->>'why' is not null) then raise exception '%',gimmi_market.claim(id,actor)->>'why' using errcode='42501';end if;$$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$'can_submit',actor in (d.buyer_id,d.seller_id) and (d.status='selected' or (d.status='completed' and d.completed_at>now()-interval '14 days')),$$,
  $$'can_submit',gimmi_market.claim_files(id,actor),'claim',gimmi_market.claim(id,actor),'deal_status',d.status,$$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$and c.reopened<2 and actor in (d.buyer_id,d.seller_id) and (d.status='selected' or (d.status='completed' and d.completed_at>now()-interval '14 days'))) end,$$,
  $$and c.reopened<2 and gimmi_market.claim(id,actor)->>'why' is null) end,$$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$'Вторая сторона отозвала спор. Доказательства сохранены. Сделку можно завершить или отменить как обычно.'$$,
  $$'Вторая сторона отозвала спор. Доказательства сохранены.'||case when d.status='selected' then ' Сделку можно завершить или отменить как обычно.' else '' end$$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$'Обе стороны нажали «Мы договорились». Сделку можно завершить или отменить как обычно.'$$,
  $$'Обе стороны нажали «Мы договорились».'||case when d.status='selected' then ' Сделку можно завершить или отменить как обычно.' else '' end$$);
select pg_temp.patch('hochu_growth_private.evidence_path(text,boolean)',
  $$exists(select 1 from public.deals _sql_d where _sql_d.id=v_id and (_sql_d.buyer_id=auth.uid() or _sql_d.seller_id=auth.uid()) and (_sql_d.status='selected' or _sql_d.completed_at>now()-interval '14 days'))$$,
  $$gimmi_market.claim_files(v_id,auth.uid())$$);
select pg_temp.patch('public.gimmi_upload_why(text,text)',
  $$    if not exists (select 1 from public.deals d where d.id = v_deal and a in (d.buyer_id, d.seller_id)
                      and (d.status = 'selected' or d.completed_at > now() - interval '14 days')) then
      return 'Сделка закрыта — приложить файл уже нельзя'; end if;$$,
  $$    if not gimmi_market.claim_files(v_deal, a) then return gimmi_market.claim(v_deal, a) ->> 'why'; end if;$$);

-- ── Отмена: закрыта после получения; второй стороне — что делать дальше ──
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$   elsif step='cancel' then
$$,
  $$   elsif step='cancel' then
    if f.stage='received' and not exists(select 1 from hochu_growth_private.cases _sql_c where _sql_c.deal_id=d.id and _sql_c.status='open') then raise exception 'Получение уже подтверждено: отменить сделку нельзя. Если что-то не так, открой «Спор по сделке»' using errcode='42501';end if;
$$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'Вторая сторона отменила сделку. Причина — в истории сделки.'$$,
  $$'Вторая сторона отменила сделку. Причина — в истории сделки. Если уже есть оплата или передача, спор можно открыть до '||gimmi_market.day_text(now()+interval '14 days')||'.'$$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'back_until',case when is_buyer$$,
  $$'claim',case when f.stage in ('completed','cancelled') then gimmi_market.claim(d.id,actor) end,'back_until',case when is_buyer$$);
