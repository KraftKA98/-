-- Аудит 119, п. 834: сделки, которые ждут тебя, — первыми, давние выше; сколько их всего — в ответе (turns).
-- Порядок меняется только у нового вопроса сайта (sort = turn, сделки в работе). Архив и выложенный сайт получают прежний порядок.
set local lock_timeout = '2s';

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Чей шаг в сделке: те же правила, что на сайте (dealState в clarity-v121.js и «Вторая сторона пока не может отвечать»).
create or replace function gimmi_market.deal_turn(p_deal uuid, p_user uuid)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select coalesce((select case
      when d.status <> 'selected' or q.is_hidden or hochu_workspace_private.blocked(d.buyer_id, d.seller_id)
        or exists (select 1 from public.hochu_suspensions z where z.user_id = case when d.buyer_id = p_user then d.seller_id else d.buyer_id end) then false
      when exists (select 1 from hochu_growth_private.cases c where c.deal_id = d.id and c.status = 'open') then true
      else case coalesce(f.stage, 'selected')
        when 'selected' then coalesce(s.proposal_at > now() and s.proposed_by <> p_user, false)
          or not coalesce(case when d.buyer_id = p_user then f.buyer_agreed else f.seller_agreed end, false)
        when 'agreed' then d.seller_id = p_user
        when 'started' then d.seller_id = p_user
        when 'ready' then d.buyer_id = p_user
        when 'shipped' then d.buyer_id = p_user
        when 'work_done' then d.buyer_id = p_user
        when 'received' then d.buyer_id = p_user
        else false end end
    from public.deals d join public.requests q on q.id = d.request_id
    left join hochu_workspace_private.flow f on f.deal_id = d.id
    left join hochu_guidance_private.schedule s on s.deal_id = d.id
    where d.id = p_deal and p_user in (d.buyer_id, d.seller_id)), false)
$$;
revoke all on function gimmi_market.deal_turn(uuid, uuid) from public, anon, authenticated;

select pg_temp.patch('hochu_growth_private.deal_api(text, jsonb)',
  'where _sql_rq.id=_sql_d.request_id) as photo
',
  'where _sql_rq.id=_sql_d.request_id) as photo,
     case when p->>''sort''=''turn'' and filter=''selected'' then gimmi_market.deal_turn(_sql_d.id,actor) end as turn -- аудит 119, п. 834
');

select pg_temp.patch('hochu_growth_private.deal_api(text, jsonb)',
  'page as(select * from rows order by coalesce(rows.closed_at,rows.selected_at) desc,rows.id limit 30 offset off)',
  'page as(select * from rows order by coalesce(rows.turn,false) desc,case when rows.turn is not null then rows.selected_at end,coalesce(rows.closed_at,rows.selected_at) desc,rows.id limit 30 offset off)');

select pg_temp.patch('hochu_growth_private.deal_api(text, jsonb)',
  'select jsonb_build_object(''total'',(select count(*) from rows),''items'',coalesce((select jsonb_agg(to_jsonb(page)) from page),''[]''::jsonb),''departed''',
  'select jsonb_build_object(''total'',(select count(*) from rows),''turns'',(select count(*) from rows where rows.turn),''items'',coalesce((select jsonb_agg(to_jsonb(page)) from page),''[]''::jsonb),''departed''');
