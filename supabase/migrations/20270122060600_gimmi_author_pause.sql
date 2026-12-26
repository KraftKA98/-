-- ГИММИ · новый аудит, п. 588: не звать продавцов к желанию, автор которого ограничен (вариант «Скрыть на время»).
--
-- Было: модератор ограничил аккаунт — человек не может ни отвечать, ни выбирать, а его желание остаётся в каталоге
-- как обычное: продавцы шлют предложения и ждут ответа, которого не будет. И наоборот: продавец ограничен, а покупателю
-- по-прежнему предлагают его выбрать — что нельзя, выясняется из ошибки «Продавец заблокирован».
--
-- Стало:
--   1) Пока автор ограничен, его открытые желания «на паузе»: статус 'closed' + отметка в gimmi_market.paused_wishes.
--      Закрытое желание уже сейчас не попадает ни в каталог, ни гостю, ни в одну рассылку (волны, PRO, сохранённые
--      поиски, «Вместе дешевле», недельная сводка), а видят его только автор, модератор и те, кто уже ответил, —
--      правила доступа менять не пришлось. Срок не сгорает: закрытые желания не истекают, а при возврате остаётся
--      столько же, сколько было в момент паузы. Новое предложение не принимается — с понятным текстом.
--   2) Ограничение сняли — желания сами возвращаются в каталог, предложения и переписка на месте.
--   3) Тем, кто уже ответил, и второй стороне идущей сделки сайт говорит нейтрально: «пока не может отвечать».
--      Причину не раскрываем: отказ «Продавец заблокирован» заменён на «Продавец сейчас недоступен».
--   4) Действует и на тех, кто ограничен прямо сейчас (последний шаг миграции).

-- 1. Отметка «на паузе». Номера человека здесь нет — строка уходит вместе с желанием.
create table gimmi_market.paused_wishes (
  request_id uuid primary key references public.requests (id) on delete cascade,
  paused_at timestamptz not null default now(),
  expires_left interval
);
comment on table gimmi_market.paused_wishes is
  'п. 588: желания, закрытые на время, пока аккаунт автора ограничен. expires_left — сколько оставалось до конца срока в момент паузы';
alter table gimmi_market.paused_wishes enable row level security;
revoke all on gimmi_market.paused_wishes from public, anon, authenticated;

-- 2. Пауза: открытые действующие желания автора без выбранного продавца закрываются на время.
--    Второй стороне идущих сделок — нейтральное уведомление (p_notify = false — молча, для переноса старых случаев).
create function gimmi_market.pause_author(p_user uuid, p_notify boolean default true)
returns integer language plpgsql security definer set search_path = '' as $function$
declare v_n integer := 0;
begin
  if p_user is null then return 0; end if;
  with w as (
    select r.id, r.expires_at
      from public.requests r
     where r.buyer_id = p_user and r.status = 'open'
       and (r.expires_at is null or r.expires_at > now())
       and not exists (select 1 from public.deals d where d.request_id = r.id)
       for update of r
  ), ins as (
    insert into gimmi_market.paused_wishes (request_id, expires_left)
    select w.id, w.expires_at - now() from w
    on conflict (request_id) do nothing
    returning request_id
  )
  update public.requests r set status = 'closed' from ins where r.id = ins.request_id;
  get diagnostics v_n = row_count;

  if p_notify then
    insert into public.notifications (recipient_id, request_id, offer_id, title, body)
    select case when d.buyer_id = p_user then d.seller_id else d.buyer_id end, d.request_id, d.offer_id,
           'Вторая сторона сделки пока не может отвечать',
           '«' || pg_catalog.left(r.title, 80) || '». Сделка не отменена. Если уже заплатил, ждёшь товар или что-то идёт не так — напиши в «Поддержку», поможем.'
      from public.deals d join public.requests r on r.id = d.request_id
     where p_user in (d.buyer_id, d.seller_id) and d.status = 'selected' and d.buyer_id <> d.seller_id
       and not exists (select 1 from public.hochu_suspensions s
                        where s.user_id = case when d.buyer_id = p_user then d.seller_id else d.buyer_id end);
  end if;
  return v_n;
end $function$;
revoke all on function gimmi_market.pause_author(uuid, boolean) from public, anon, authenticated;

-- 3. Возврат: желания снова открыты, срок — сколько оставалось в момент паузы.
create function gimmi_market.resume_author(p_user uuid, p_notify boolean default true)
returns integer language plpgsql security definer set search_path = '' as $function$
declare w record; v_n integer := 0; v_wave integer;
begin
  if p_user is null then return 0; end if;
  for w in select p.request_id, p.expires_left, r.status
             from gimmi_market.paused_wishes p join public.requests r on r.id = p.request_id
            where r.buyer_id = p_user
            order by p.request_id
              for update of r loop
    if w.status = 'closed' and not exists (select 1 from public.deals d where d.request_id = w.request_id) then
      -- Открытие закрытого желания даёт полный новый срок (hochu_lifetime_private.guard_request) —
      -- вторым шагом возвращаем ровно столько, сколько оставалось.
      update public.requests set status = 'open' where id = w.request_id;
      if w.expires_left is not null then
        update public.requests set expires_at = clock_timestamp() + w.expires_left where id = w.request_id;
      end if;
      -- Волны приглашений продавцам (п. 549), пришедшиеся на паузу, прошли вхолостую — продолжаем со следующей.
      -- Кого уже звали, второй раз не позовут (gimmi_outbox.wish_calls); если на желание ответили, волна сама не пойдёт.
      select max(c.wave) into v_wave from gimmi_outbox.wish_calls c where c.request_id = w.request_id;
      if v_wave < 3 and not exists (select 1 from public.offers o where o.request_id = w.request_id) then
        perform gimmi_ops_v151.enqueue('outbox:requests',
          jsonb_build_object('t', 'requests', 'op', 'WAVE', 'id', w.request_id, 'ctx', jsonb_build_object('wave', v_wave + 1)),
          now(), 'wish-wave:' || w.request_id || ':' || (v_wave + 1));
      end if;
      v_n := v_n + 1;
    end if;
    delete from gimmi_market.paused_wishes where request_id = w.request_id;
  end loop;

  if p_notify then
    insert into public.notifications (recipient_id, request_id, offer_id, title, body)
    select case when d.buyer_id = p_user then d.seller_id else d.buyer_id end, d.request_id, d.offer_id,
           'Вторая сторона сделки снова на связи',
           '«' || pg_catalog.left(r.title, 80) || '». Сделку можно продолжать.'
      from public.deals d join public.requests r on r.id = d.request_id
     where p_user in (d.buyer_id, d.seller_id) and d.status = 'selected' and d.buyer_id <> d.seller_id
       and not exists (select 1 from public.hochu_suspensions s
                        where s.user_id = case when d.buyer_id = p_user then d.seller_id else d.buyer_id end);
  end if;
  return v_n;
end $function$;
revoke all on function gimmi_market.resume_author(uuid, boolean) from public, anon, authenticated;

-- 4. Новое предложение на желание ограниченного автора не принимается — с понятным текстом и до остальных проверок
--    (имя триггера стоит первым по алфавиту). Проверяется и отметка паузы, и само ограничение автора.
create function gimmi_market.offer_pause_guard()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if exists (select 1 from gimmi_market.paused_wishes p where p.request_id = new.request_id)
     or exists (select 1 from public.requests r join public.hochu_suspensions s on s.user_id = r.buyer_id where r.id = new.request_id) then
    raise exception 'Автор желания пока не может отвечать. Предложение не отправлено — попробуй позже.' using errcode = '42501';
  end if;
  return new;
end $function$;
revoke all on function gimmi_market.offer_pause_guard() from public, anon, authenticated;
create trigger a00_author_pause before insert on public.offers
  for each row execute function gimmi_market.offer_pause_guard();

-- 5. Ограничение и его снятие ставят и снимают паузу в той же транзакции. Остальное тело функций — без изменений.
create function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('gimmi_moderation.apply(text,uuid,boolean,text,text,text)',
  'on conflict (user_id) do update set reason = excluded.reason, rule = excluded.rule, reviewed_at = now();',
  'on conflict (user_id) do update set reason = excluded.reason, rule = excluded.rule, reviewed_at = now();
      -- Новый аудит, п. 588: желания ограниченного автора — на паузу; второй стороне идущих сделок — уведомление.
      if not v_again then perform gimmi_market.pause_author(p_target); end if;');
select pg_temp.patch('gimmi_moderation.apply(text,uuid,boolean,text,text,text)',
  'if not found then raise exception ''Аккаунт уже не ограничен''; end if;',
  'if not found then raise exception ''Аккаунт уже не ограничен''; end if;
      -- Новый аудит, п. 588: ограничение снято — желания возвращаются сами.
      perform gimmi_market.resume_author(p_target);');
-- Причину не раскрываем: вместо «Продавец заблокирован» — нейтральные слова.
select pg_temp.patch('public.hochu_select_offer_v8(uuid)',
  '''Продавец заблокирован''',
  '''Продавец сейчас недоступен. Выбери другое предложение.''');
drop function pg_temp.patch(regprocedure, text, text);

-- 6. Статусы: сайт узнаёт, что вторая сторона пока не может отвечать (без причины). Новые поля — старая страница
--    их не читает; остальное тело — как после п. 550.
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
        and not exists (select 1 from public.deals d where d.request_id = q.id)
        and not hochu_workspace_private.blocked(o.seller_id, q.buyer_id)
      order by o.created_at desc, o.id
      limit 500) y), '[]'::jsonb),
    -- Новый аудит, п. 588: желания «на паузе» (автор пока не может отвечать) — для тех, кто уже ответил на них.
    'paused', coalesce((select jsonb_agg(p.request_id order by p.request_id)
                          from gimmi_market.paused_wishes p
                         where exists (select 1 from public.offers o where o.request_id = p.request_id and o.seller_id = a)), '[]'::jsonb));
end;
$function$;

-- 7. Кто ограничен прямо сейчас: их открытые желания тоже уходят на паузу. Молча — без уведомлений вторым сторонам.
select gimmi_market.pause_author(s.user_id, false) from public.hochu_suspensions s order by s.user_id;
