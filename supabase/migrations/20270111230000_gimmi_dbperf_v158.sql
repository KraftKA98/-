-- ГИММИ 158 (AUDIT-3, партия 4): запись предложений и желаний без тяжёлых побочных действий.
--   AUDIT-020  счётчик «Сообщество ГИММИ» больше не пересчитывается под глобальной блокировкой на каждую запись:
--              statement-триггеры gimi_population_* сняты, пересчёт — задача диспетчера раз в 5 минут.
--   AUDIT-021  совпадения с сохранёнными поисками считаются не в транзакции автора желания: триггер только ставит
--              желание в очередь, диспетчер раз в минуту разбирает её пачками, не больше 500 получателей на желание.
--   AUDIT-072  модерация текста не выполняется дважды на одну запись: AFTER-триггер берёт результат BEFORE.
--   AUDIT-124  пять индексов-дублей сняты (их работу делают более полные индексы), добавлены индексы внешних ключей.
--   AUDIT-127  очистка звонков — раз в 10 минут вместо ежеминутной.
-- Откат: supabase/rollback/20270111230000_gimmi_dbperf_v158_rollback.sql.

-- ── AUDIT-020 ──
drop trigger if exists gimi_population_auth on auth.users;
drop trigger if exists gimi_population_deletion on hochu_deletion_private.markers;
drop trigger if exists gimi_population_offers on public.offers;
drop trigger if exists gimi_population_profiles on public.profiles;
drop trigger if exists gimi_population_shops on hochu_growth_private.shops;
drop trigger if exists gimi_population_suspensions on public.hochu_suspensions;
insert into gimmi_ops_v151.tasks (name, fn, every, priority, description)
values ('gimi-population-v158', 'gimi_private.refresh_population_v57()', interval '5 minutes', 60,
        'Счётчик «Сообщество ГИММИ» (люди и продавцы) — вместо пересчёта на каждую запись (AUDIT-020)')
on conflict (name) do update set fn = excluded.fn, every = excluded.every, enabled = true;
select gimi_private.refresh_population_v57();

-- ── AUDIT-021 ──
create table if not exists hochu_search_private.pending_v158 (
  request_id uuid primary key references public.requests(id) on delete cascade,
  queued_at timestamptz not null default now()
);
alter table hochu_search_private.pending_v158 enable row level security;
revoke all on hochu_search_private.pending_v158 from public, anon, authenticated;

-- Триггер: только поставить желание в очередь (повтор схлопывается по первичному ключу).
create or replace function hochu_search_private.notify_saved_searches()
 returns trigger language plpgsql security definer set search_path = '' as $function$
begin
 if auth.uid() is null then return new; end if;
 if new.status <> 'open' or new.is_hidden then return new; end if;
 insert into hochu_search_private.pending_v158 (request_id) values (new.id) on conflict do nothing;
 return new;
end;$function$;

-- Диспетчер: до 50 желаний за проход, по каждому — не больше 500 получателей; уже уведомлённые не повторяются.
create or replace function hochu_search_private.process_pending_v158()
 returns void language plpgsql security definer set search_path = '' as $function$
declare p record; r public.requests;
begin
 for p in select q.request_id from hochu_search_private.pending_v158 q order by q.queued_at limit 50 for update skip locked loop
  select * into r from public.requests where id = p.request_id;
  if found and r.status = 'open' and not r.is_hidden then
   with recipients as (
    select distinct s.user_id from public.saved_searches s
    where s.enabled and s.user_id <> r.buyer_id and (s.category = '' or s.categories @> array[r.category])
      and s.created_at <= r.created_at and hochu_search_private.matches(s, r)
    limit 500
   ), fresh as (
    insert into hochu_search_private.notified_requests (user_id, request_id)
    select user_id, r.id from recipients on conflict do nothing returning user_id
   )
   insert into public.notifications (recipient_id, request_id, title, body)
   select f.user_id, r.id, 'Совпадение с сохранённым поиском', 'Новый запрос: «' || left(r.title, 80) || '», ' || left(r.city, 70)
   from fresh f where not exists (select 1 from public.notifications n where n.recipient_id = f.user_id and n.request_id = r.id);
  end if;
  delete from hochu_search_private.pending_v158 where request_id = p.request_id;
 end loop;
end;$function$;
revoke all on function hochu_search_private.process_pending_v158() from public, anon, authenticated;
insert into gimmi_ops_v151.tasks (name, fn, every, priority, description)
values ('saved-search-notify-v158', 'hochu_search_private.process_pending_v158()', interval '1 minute', 20,
        'Уведомления «Совпадение с сохранённым поиском» — пачками вне транзакции автора желания (AUDIT-021)')
on conflict (name) do update set fn = excluded.fn, every = excluded.every, enabled = true;

-- ── AUDIT-072 ──
CREATE OR REPLACE FUNCTION gimmi_v151_safety.listing_before()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_hits jsonb; v_block jsonb; v_review text[]; v_approved text[];
begin
  if tg_op = 'UPDATE' and gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)) = gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(old)) then
    return new;
  end if;
  select coalesce(jsonb_agg(to_jsonb(h)), '[]'::jsonb) into v_hits
    from gimmi_v151_safety.scan(gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)), 'listing') h;
  -- ГИММИ 158 (AUDIT-072): результат проверки — для AFTER-триггера той же записи, чтобы не сканировать текст второй раз.
  perform set_config('gimmi.scan_v158', md5(gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new))) || '|' || v_hits::text, true);
  select h into v_block from jsonb_array_elements(v_hits) h where h->>'severity' = 'block' limit 1;
  if v_block is not null then
    raise exception using errcode = '23514', message = gimmi_v151_safety.reject_text(v_block->>'message', v_block->>'section'),
      hint = 'safety_v151:' || (v_block->>'code');
  end if;
  if tg_table_name = 'requests' then
    select array_agg(h->>'code') into v_review from jsonb_array_elements(v_hits) h where h->>'severity' = 'review';
    if v_review is not null then
      select q.approved_rules into v_approved from gimmi_v151_safety.queue q where q.request_id = new.id;
      if not (v_review <@ coalesce(v_approved, '{}')) then new.is_hidden := true; end if;
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_v151_safety.listing_after()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cache text; v_hits jsonb; v_rules text[]; v_q gimmi_v151_safety.queue%rowtype; v_author uuid; v_title text; v_new boolean := false;
begin
  if tg_op = 'UPDATE' and gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)) = gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(old)) then
    return null;
  end if;
  if tg_table_name = 'requests' then
    if not new.is_hidden then return null; end if;
  end if;
  v_cache := current_setting('gimmi.scan_v158', true);
  if v_cache is not null and left(v_cache, 33) = md5(gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new))) || '|' then
    -- ГИММИ 158 (AUDIT-072): тот же текст уже проверен BEFORE-триггером в этой транзакции.
    select coalesce(jsonb_agg(h), '[]'::jsonb) into v_hits from jsonb_array_elements(substr(v_cache, 34)::jsonb) h where h->>'severity' = 'review';
  else
    select coalesce(jsonb_agg(to_jsonb(h)), '[]'::jsonb) into v_hits
      from gimmi_v151_safety.scan(gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)), 'listing') h where h.severity = 'review';
  end if;
  select array_agg(h->>'code') into v_rules from jsonb_array_elements(v_hits) h;
  if tg_table_name = 'requests' then
    select * into v_q from gimmi_v151_safety.queue q where q.request_id = new.id;
    if v_rules is null then
      -- Автор дополнил желание на проверке: правки сохраняем в очереди, решение остаётся за модератором.
      if v_q.id is not null and v_q.status in ('pending', 'appealed') then
        update gimmi_v151_safety.queue set hits = v_hits, updated_at = now() where id = v_q.id;
      end if;
      return null;
    end if;
    if v_rules <@ coalesce(v_q.approved_rules, '{}') then return null; end if;
    v_author := new.buyer_id; v_title := new.title;
    if v_q.id is null then
      insert into gimmi_v151_safety.queue(kind, request_id, user_id, rules, hits) values ('request', new.id, v_author, v_rules, v_hits);
      v_new := true;
    else
      v_new := v_q.status = 'approved';
      update gimmi_v151_safety.queue set rules = v_rules, hits = v_hits, updated_at = now(),
        status = case when status = 'appealed' then 'appealed' else 'pending' end where id = v_q.id;
    end if;
    if v_new then
      insert into public.notifications(recipient_id, request_id, title, body)
      values (v_author, new.id, 'Желание на проверке', 'Желание «' || pg_catalog.left(v_title, 80) || '» скрыто до проверки модератором: в тексте есть формулировки, которые нужно посмотреть вручную. Обычно это занимает до суток.');
    end if;
  else
    if v_rules is null then return null; end if;
    select * into v_q from gimmi_v151_safety.queue q where q.offer_id = new.id;
    if v_rules <@ coalesce(v_q.approved_rules, '{}') then return null; end if;
    v_author := new.seller_id;
    if v_q.id is null then
      insert into gimmi_v151_safety.queue(kind, offer_id, user_id, rules, hits) values ('offer', new.id, v_author, v_rules, v_hits);
      v_new := true;
    else
      v_new := v_q.status = 'approved';
      update gimmi_v151_safety.queue set rules = v_rules, hits = v_hits, updated_at = now(),
        status = case when status = 'appealed' then 'appealed' else 'pending' end where id = v_q.id;
    end if;
    if v_new then
      insert into public.notifications(recipient_id, offer_id, request_id, title, body)
      values (v_author, new.id, new.request_id, 'Предложение на проверке', 'Покупатель увидит предложение после проверки модератором: в тексте есть формулировки, которые нужно посмотреть вручную. Обычно это занимает до суток.');
    end if;
  end if;
  return null;
end $function$;

-- ── AUDIT-124: дубли индексов (каждый — префикс более полного индекса той же таблицы) ──
drop index if exists public.requests_created_idx;                -- ⊂ requests_created_cursor_v62 (created_at desc, id desc)
drop index if exists public.messages_offer_created_idx;          -- ⊂ chat_offer_history_v37_idx (offer_id, created_at desc, id desc)
drop index if exists public.notifications_recipient_created_idx; -- ⊂ notification_recipient_cursor_v62
drop index if exists public.hochu_dm_v237_chat_time_idx;         -- ≈ chat_direct_history_v37_idx
drop index if exists public.offers_request_idx;                  -- ⊂ offers_request_id_seller_id_key (уникальный)
create index if not exists outbox_request_v158 on gimmi_mail157_private.outbox (request_id);
create index if not exists settings_updated_by_v158 on gimmi_own157_private.settings (updated_by);
-- gimmi_pure на стенде создаётся последней миграцией (pure_v153), поэтому индекс — только если таблица уже есть.
do $$ begin
  if to_regclass('gimmi_pure.bids') is not null then
    execute 'create index if not exists bids_seller_v158 on gimmi_pure.bids (seller)';
  end if;
end $$;

-- ── AUDIT-127 ──
update gimmi_ops_v151.tasks set every = interval '10 minutes' where name = 'hochu-calls-clean-v38' and every < interval '10 minutes';
