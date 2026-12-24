-- ГИММИ 164.3.88 (аудит, п. 261): письмо продавцу о новом подходящем желании — вид «wishes» в очереди писем.
-- Частота — на выбор: «сразу» (не чаще письма в час, желания за час собираются в одно), раз в день или не присылать.
-- Отправителя писем нет, пока почтовый сервис не назван в Политике (docs-src/feature-flags.json, event_mail): очередь копится и чистится.
alter table gimmi_mail157_private.outbox drop constraint outbox_kind_check;
alter table gimmi_mail157_private.outbox add constraint outbox_kind_check check (kind in ('offers', 'chosen', 'question', 'answer', 'wishes'));
alter table gimmi_mail157_private.outbox add column send_after timestamptz;
alter table gimmi_mail157_private.outbox add column items uuid[];
comment on column gimmi_mail157_private.outbox.send_after is 'Отправлять не раньше этого времени (сводка желаний); пусто — сразу';
comment on column gimmi_mail157_private.outbox.items is 'Желания в письме вида wishes — до 10, новые в конце';
create unique index outbox_wishes_waiting on gimmi_mail157_private.outbox (recipient) where kind = 'wishes' and sent_at is null;
alter table gimmi_mailpref157_private.prefs add column wishes text not null default 'hour' check (wishes in ('hour', 'day', 'off'));

-- Кому подходит желание — одно правило для уведомления на сайте и для письма.
create or replace function gimmi_outbox.request_sellers(n public.requests)
returns setof uuid language sql stable security definer set search_path = '' as $function$
  select distinct s.seller_id from public.seller_subscriptions s
   where n.status = 'open' and not n.is_hidden and s.enabled and s.category = any (public.gimmi_category_keys_v158(n.category))
     and s.seller_id <> n.buyer_id
     and (s.city = '' or lower(btrim(s.city)) = lower(btrim(n.city)))
     and (s.min_budget is null or n.budget >= s.min_budget)
     and (s.max_budget is null or n.budget <= s.max_budget)
   order by s.seller_id limit 250;
$function$;
revoke all on function gimmi_outbox.request_sellers(public.requests) from public, anon, authenticated;

create or replace function gimmi_outbox.request_match(n public.requests)
returns void language sql security definer set search_path = '' as $function$
  insert into public.notifications (recipient_id, request_id, title, body)
  select x, n.id, 'Подходящая заявка', 'Новый запрос: «' || left(n.title, 80) || '», ' || left(n.city, 70)
    from gimmi_outbox.request_sellers(n) x;
$function$;

-- Текст письма по перечню желаний; закрытые, скрытые и удалённые в него не попадают.
create or replace function gimmi_outbox.wish_mail_text(p_items uuid[], out subject text, out body text, out link text)
language sql stable security definer set search_path = '' as $function$
  with w as (
    select q.id, q.title, q.city, q.budget, x.place, count(*) over () as n
      from unnest(p_items) with ordinality x(id, place) join public.requests q on q.id = x.id and q.status = 'open' and not q.is_hidden
  )
  select case when max(n) = 1 then left('Новое желание: «' || min(title) || '»', 200) else 'Новые желания по твоим подпискам: ' || max(n) end,
    case when max(n) = 1 then 'Покупатель ищет то, что ты продаёшь. ' else 'Покупатели ищут то, что ты продаёшь.' || E'\n\n' end
      || string_agg('«' || left(title, 120) || '» — ' || left(city, 70) || ', бюджет ' || regexp_replace(trunc(budget)::text, '(\d)(?=(\d{3})+$)', '\1 ', 'g') || ' ₽'
           || case when n > 1 then E'\nhttps://kraftka98.github.io/-/?wish=' || id || '&utm_source=email&utm_medium=wishes' else '. Открой желание и отправь предложение.' end, E'\n\n' order by place),
    case when max(n) = 1 then 'https://kraftka98.github.io/-/?wish=' || min(id::text) || '&utm_source=email&utm_medium=wishes' else 'https://kraftka98.github.io/-/?go=catalog&utm_source=email&utm_medium=wishes' end
  from w having count(*) > 0;
$function$;
revoke all on function gimmi_outbox.wish_mail_text(uuid[]) from public, anon, authenticated;

create or replace function gimmi_outbox.request_mail(n public.requests)
returns void language plpgsql security definer set search_path = '' as $function$
declare s record; v_items uuid[]; m record; v_last timestamptz;
begin
  for s in
    select x.id, coalesce(p.wishes, 'hour') as pace from gimmi_outbox.request_sellers(n) x(id)
      join auth.users u on u.id = x.id and coalesce(u.email, '') <> '' and u.email not like '%@login.xn--c1akap.xn--p1ai'
      left join gimmi_mailpref157_private.prefs p on p.user_id = x.id
     where coalesce(p.wishes, 'hour') <> 'off' and not exists (select 1 from public.hochu_suspensions h where h.user_id = x.id)
  loop
    -- Письмо, которое ещё ждёт отправки, дополняем: одно ожидающее письмо на человека.
    select o.items into v_items from gimmi_mail157_private.outbox o where o.recipient = s.id and o.kind = 'wishes' and o.sent_at is null;
    if n.id = any (v_items) then continue; end if;
    v_items := (array_remove(coalesce(v_items, '{}'), null) || n.id);
    v_items := v_items[greatest(1, cardinality(v_items) - 9):];
    select * into m from gimmi_outbox.wish_mail_text(v_items);
    if m.body is null then continue; end if;
    delete from gimmi_mail157_private.outbox o where o.recipient = s.id and o.kind = 'wishes' and o.sent_at is null returning o.send_after into v_last;
    if not found then
      select max(o.sent_at) into v_last from gimmi_mail157_private.outbox o where o.recipient = s.id and o.kind = 'wishes';
      v_last := greatest(now(), v_last + case s.pace when 'day' then interval '1 day' else interval '1 hour' end);
      -- Раз в день — в 10 утра по Москве.
      if s.pace = 'day' then
        v_last := (date_trunc('day', v_last at time zone 'Europe/Moscow') + interval '10 hours'
          + case when (v_last at time zone 'Europe/Moscow')::time > time '10:00' then interval '1 day' else interval '0' end) at time zone 'Europe/Moscow';
      end if;
    end if;
    -- request_id не ставим: удаление одного желания не должно стирать письмо об остальных.
    insert into gimmi_mail157_private.outbox (recipient, kind, subject, body, link, items, send_after)
    values (s.id, 'wishes', m.subject, m.body, m.link, v_items, v_last);
  end loop;
end $function$;
revoke all on function gimmi_outbox.request_mail(public.requests) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('gimmi_outbox.steps(text,text)', '''requests.stars'']', '''requests.stars'', ''requests.mail'']');
select pg_temp.patch('gimmi_outbox.run(jsonb)', '        when ''offers.notify'' then', '        when ''requests.mail'' then perform gimmi_outbox.request_mail(r);
        when ''offers.notify'' then');
select pg_temp.patch('gimmi_mailpref157_private.before_outbox()', 'when ''chosen'' then ''chosen'' else', 'when ''chosen'' then ''chosen'' when ''wishes'' then ''wishes'' else');
select pg_temp.patch('gimmi_mailpref157_private.before_outbox()', '(v_pref = ''questions'' and not p.questions)', '(v_pref = ''questions'' and not p.questions) or (v_pref = ''wishes'' and p.wishes = ''off'')');
select pg_temp.patch('public.gimmi_mail_v157(text,jsonb)', 'v_kind not in (''offers'', ''chosen'', ''questions'', ''all'')', 'v_kind not in (''offers'', ''chosen'', ''questions'', ''wishes'', ''all'')');
select pg_temp.patch('public.gimmi_mail_v157(text,jsonb)', '      questions = case when v_kind in (''questions'', ''all'') then false else questions end,', '      questions = case when v_kind in (''questions'', ''all'') then false else questions end,
      wishes = case when v_kind in (''wishes'', ''all'') then ''off'' else wishes end,');
select pg_temp.patch('public.gimmi_mail_v157(text,jsonb)', '      questions = coalesce((p_data->>''questions'')::boolean, questions),', '      questions = coalesce((p_data->>''questions'')::boolean, questions),
      wishes = case when p_data->>''wishes'' in (''hour'', ''day'', ''off'') then p_data->>''wishes'' else wishes end,');
select pg_temp.patch('public.gimmi_mail_v157(text,jsonb)', '''questions'', p.questions,', '''questions'', p.questions, ''wishes'', p.wishes,');
