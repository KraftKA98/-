-- ГИММИ 164 (новый аудит, п. 461): продавец задал вопрос к желанию — автору это «Твой шаг», а не «Ждём предложений».
-- gimi_states_v121() дополнительно отдаёт asked: свои действующие желания с вопросом без ответа (первый вопрос и сколько ещё).
-- По нему сайт пишет на карточке «Ответь на вопрос» и показывает вопрос с полем ответа в верхней рамке желания.
-- Данные не меняются; уже выложенный сайт лишний ключ не читает.
CREATE OR REPLACE FUNCTION public.gimi_states_v121()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
             exists (select 1 from hochu_growth_private.cases c where c.deal_id = d.id and c.status = 'open') as dispute,
             coalesce(s.proposal_at > now() and s.proposed_by <> a, false) as date_proposed,
             -- Новый аудит, п. 588: вторая сторона сделки пока не может отвечать (аккаунт ограничен). Причину не передаём.
             exists (select 1 from public.hochu_suspensions z where z.user_id = case when d.buyer_id = a then d.seller_id else d.buyer_id end) as other_off
      from public.deals d
      join public.requests q on q.id = d.request_id
      left join hochu_workspace_private.flow f on f.deal_id = d.id
      left join gimi_v119_private.deal_terms t on t.deal_id = d.id
      left join hochu_guidance_private.schedule s on s.deal_id = d.id
      where (d.buyer_id = a or d.seller_id = a)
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
             case when v.status = 'expected' then (select w.answer from gimi_v119_private.wait_answers w where w.offer_id = o.id and w.buyer_id = q.buyer_id and w.term_revision = v.term_revision) end as wait_answer,
             -- Новый аудит, п. 588: покупателю — «продавец сейчас недоступен» (выбрать его нельзя).
             (q.buyer_id = a and exists (select 1 from public.hochu_suspensions z where z.user_id = o.seller_id)) as seller_off
      from (
        -- Новый аудит, п. 550: сначала свои предложения — по указателям («я продавец» и «желание моё»),
        -- а не соединение всех предложений со всеми желаниями.
        select o1.id, o1.request_id, o1.seller_id, o1.created_at from public.offers o1 where o1.seller_id = a
        union all
        select o2.id, o2.request_id, o2.seller_id, o2.created_at
          from public.requests q2 join public.offers o2 on o2.request_id = q2.id
         where q2.buyer_id = a and o2.seller_id is distinct from a
      ) o
      join public.requests q on q.id = o.request_id
      left join lateral (select m.sender_id, m.created_at from public.messages m where m.offer_id = o.id order by m.created_at desc, m.id desc limit 1) m on true
      left join gimi_v119_private.availability v on v.offer_id = o.id
      where a in (o.seller_id, q.buyer_id)
        and q.status = 'open' and not q.is_hidden
        and not exists (select 1 from public.deals d where d.request_id = q.id and d.status<>'cancelled')
        and not exists (select 1 from public.deals c where c.offer_id = o.id)
        and not hochu_workspace_private.blocked(o.seller_id, q.buyer_id)
      order by o.created_at desc, o.id
      limit 500) y), '[]'::jsonb),
    -- Новый аудит, п. 588: желания «на паузе» (автор пока не может отвечать) — для тех, кто уже ответил на них.
    'paused', coalesce((select jsonb_agg(p.request_id order by p.request_id)
                          from gimmi_market.paused_wishes p
                         where exists (select 1 from public.offers o where o.request_id = p.request_id and o.seller_id = a)), '[]'::jsonb),
    -- Новый аудит, п. 461: свои действующие желания, где продавец ждёт ответа на вопрос: первый такой вопрос и сколько ещё.
    -- Скрытые вопросы, вопросы с признаками увода из переписки и вопросы недоступных авторов «твоим шагом» не становятся.
    'asked', coalesce((select jsonb_agg(jsonb_build_object('request_id', z.request_id, 'id', z.id, 'body', z.body, 'more', z.n - 1) order by z.created_at, z.id)
      from (
        select distinct on (k.request_id) k.request_id, k.id, k.body, k.created_at, count(*) over (partition by k.request_id) as n
          from hochu_questions_private.questions k
          join public.requests r on r.id = k.request_id
         where r.buyer_id = a and r.status = 'open' and not r.is_hidden
           and (r.expires_at is null or r.expires_at > statement_timestamp())
           and not exists (select 1 from public.deals d where d.request_id = r.id and d.status <> 'cancelled')
           and k.answer is null and not k.is_hidden
           and not hochu_workspace_private.blocked(a, k.author_id)
           and not exists (select 1 from public.hochu_suspensions z where z.user_id = k.author_id)
           and not exists (select 1 from gimmi_v151_safety.chat_events e
                            where e.source = 'question' and e.message_id = k.id and e.level = 'high' and e.status <> 'false_positive')
         order by k.request_id, k.created_at, k.id) z), '[]'::jsonb));
end;
$function$;
