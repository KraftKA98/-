/* Гими v121 — понятные статусы ожидания.
   Одно чтение состояний для текущего пользователя: этап каждой его сделки и чей сейчас ход,
   а по открытым желаниям — кто написал последним в переписке по предложению и что известно о наличии.
   Только чтение. Только свои сделки и свои переписки (покупатель желания или автор предложения).
   Текст сообщений, цены, контакты и чужие сделки не возвращаются. Правила доступа прежние:
   нужен действующий аккаунт; скрытые желания и пары с блокировкой не показываются. */
create or replace function public.gimi_states_v121()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a uuid := (select auth.uid());
  v_today date := gimi_v119_private.today();
begin
  if a is null or not public.hochu_account_active_v10() then
    raise exception 'Нужен вход в аккаунт' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'today', v_today,
    'deals', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select d.id as deal_id, d.request_id, d.offer_id,
             case when d.buyer_id = a then 'buyer' else 'seller' end as role,
             d.status,
             coalesce(f.stage, case when d.status in ('completed', 'cancelled') then d.status else 'selected' end) as stage,
             coalesce(f.buyer_agreed, false) as buyer_agreed,
             coalesce(f.seller_agreed, false) as seller_agreed,
             t.status as availability, t.expected_from, t.expected_to,
             coalesce(t.status = 'expected' and coalesce(t.expected_to, t.expected_from) < v_today, false) as overdue,
             s.agreed_at,
             coalesce(s.proposal_at > now() and s.proposed_by <> a, false) as date_proposed
      from public.deals d
      join public.requests q on q.id = d.request_id
      left join hochu_workspace_private.flow f on f.deal_id = d.id
      left join gimi_v119_private.deal_terms t on t.deal_id = d.id
      left join hochu_guidance_private.schedule s on s.deal_id = d.id
      where a in (d.buyer_id, d.seller_id)
        and not q.is_hidden
        and not hochu_workspace_private.blocked(d.buyer_id, d.seller_id)
      order by d.selected_at desc, d.id
      limit 300) x), '[]'::jsonb),
    'offers', coalesce((select jsonb_agg(to_jsonb(y)) from (
      select o.id as offer_id, o.request_id,
             case when q.buyer_id = a then 'buyer' else 'seller' end as role,
             case when m.sender_id is null then null when m.sender_id = q.buyer_id then 'buyer' else 'seller' end as last_from,
             m.created_at as last_at,
             v.status as availability, v.expected_from, v.expected_to,
             coalesce(v.status = 'expected' and coalesce(v.expected_to, v.expected_from) < v_today, false) as overdue,
             case when v.status = 'expected' then (select w.answer from gimi_v119_private.wait_answers w where w.offer_id = o.id and w.buyer_id = q.buyer_id and w.term_revision = v.term_revision) end as wait_answer
      from public.offers o
      join public.requests q on q.id = o.request_id
      left join lateral (select m.sender_id, m.created_at from public.messages m where m.offer_id = o.id order by m.created_at desc, m.id desc limit 1) m on true
      left join gimi_v119_private.availability v on v.offer_id = o.id
      where a in (o.seller_id, q.buyer_id)
        and q.status = 'open' and not q.is_hidden
        and not exists (select 1 from public.deals d where d.request_id = q.id)
        and not hochu_workspace_private.blocked(o.seller_id, q.buyer_id)
      order by o.created_at desc, o.id
      limit 500) y), '[]'::jsonb));
end;
$$;
revoke all on function public.gimi_states_v121() from public, anon;
grant execute on function public.gimi_states_v121() to authenticated;
comment on function public.gimi_states_v121() is 'Гими v121: состояния своих сделок и переписок для статусов ожидания (только чтение).';
