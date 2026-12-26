-- Откат 20270123020400_gimmi_deal_claim.sql (новый аудит, п. 457): после отмены претензию и материалы снова не принимаем.
-- Уже открытые споры по отменённым сделкам и приложенные материалы остаются и рассматриваются как обычно.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'claim',case when f.stage in ('completed','cancelled') then gimmi_market.claim(d.id,actor) end,'back_until',case when is_buyer$$,
  $$'back_until',case when is_buyer$$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'Вторая сторона отменила сделку. Причина — в истории сделки. Если уже есть оплата или передача, спор можно открыть до '||gimmi_market.day_text(now()+interval '14 days')||'.'$$,
  $$'Вторая сторона отменила сделку. Причина — в истории сделки.'$$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$   elsif step='cancel' then
    if f.stage='received' and not exists(select 1 from hochu_growth_private.cases _sql_c where _sql_c.deal_id=d.id and _sql_c.status='open') then raise exception 'Получение уже подтверждено: отменить сделку нельзя. Если что-то не так, открой «Спор по сделке»' using errcode='42501';end if;
$$,
  $$   elsif step='cancel' then
$$);
select pg_temp.patch('public.gimmi_upload_why(text,text)',
  $$    if not gimmi_market.claim_files(v_deal, a) then return gimmi_market.claim(v_deal, a) ->> 'why'; end if;$$,
  $$    if not exists (select 1 from public.deals d where d.id = v_deal and a in (d.buyer_id, d.seller_id)
                      and (d.status = 'selected' or d.completed_at > now() - interval '14 days')) then
      return 'Сделка закрыта — приложить файл уже нельзя'; end if;$$);
select pg_temp.patch('hochu_growth_private.evidence_path(text,boolean)',
  $$gimmi_market.claim_files(v_id,auth.uid())$$,
  $$exists(select 1 from public.deals _sql_d where _sql_d.id=v_id and (_sql_d.buyer_id=auth.uid() or _sql_d.seller_id=auth.uid()) and (_sql_d.status='selected' or _sql_d.completed_at>now()-interval '14 days'))$$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$'Обе стороны нажали «Мы договорились».'||case when d.status='selected' then ' Сделку можно завершить или отменить как обычно.' else '' end$$,
  $$'Обе стороны нажали «Мы договорились». Сделку можно завершить или отменить как обычно.'$$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$'Вторая сторона отозвала спор. Доказательства сохранены.'||case when d.status='selected' then ' Сделку можно завершить или отменить как обычно.' else '' end$$,
  $$'Вторая сторона отозвала спор. Доказательства сохранены. Сделку можно завершить или отменить как обычно.'$$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$and c.reopened<2 and gimmi_market.claim(id,actor)->>'why' is null) end,$$,
  $$and c.reopened<2 and actor in (d.buyer_id,d.seller_id) and (d.status='selected' or (d.status='completed' and d.completed_at>now()-interval '14 days'))) end,$$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$'can_submit',gimmi_market.claim_files(id,actor),'claim',gimmi_market.claim(id,actor),'deal_status',d.status,$$,
  $$'can_submit',actor in (d.buyer_id,d.seller_id) and (d.status='selected' or (d.status='completed' and d.completed_at>now()-interval '14 days')),$$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$   if (p_action='evidence_add' and not gimmi_market.claim_files(id,actor)) or (p_action='case_open' and gimmi_market.claim(id,actor)->>'why' is not null) then raise exception '%',gimmi_market.claim(id,actor)->>'why' using errcode='42501';end if;$$,
  $$   if actor not in (d.buyer_id,d.seller_id) or (d.status<>'selected' and not (d.status='completed' and d.completed_at>now()-interval '14 days')) then raise exception 'Срок обращения истёк или сделка недоступна' using errcode='42501';end if;$$);

drop function gimmi_market.claim_files(uuid, uuid);
drop function gimmi_market.claim(uuid, uuid);
drop function gimmi_market.day_text(timestamptz);
