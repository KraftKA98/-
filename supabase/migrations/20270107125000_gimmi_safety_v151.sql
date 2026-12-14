-- ГИММИ 151 · поток safety
-- CL-045: автоматическое выявление мошенничества в чатах (локальные правила, без внешних сервисов).
-- CL-048: серверная предварительная модерация желаний и предложений (запрещённые товары и услуги).
-- Все правила и словари — в таблицах схемы gimmi_v151_safety. Переписка никуда не передаётся.
-- Автоматической блокировки людей нет: решения принимает модератор.

create schema if not exists gimmi_v151_safety;
revoke all on schema gimmi_v151_safety from public, anon, authenticated;

/* ---------- Справочники ---------- */

-- Разделы документа «Запрещённое» (prohibited.html): якорь, номер, название.
create table if not exists gimmi_v151_safety.sections (
  anchor text primary key,
  num int not null,
  title text not null
);

-- Правила. scope=chat: уровни high|medium; scope=listing: block (отклонить) | review (скрыть до проверки).
-- pattern и allow_pattern — регулярные выражения по нормализованному тексту (см. norm). Пишутся в общем
-- подмножестве синтаксиса PostgreSQL и JavaScript: без \w, \b, \m, \y — клиент проверяет чат теми же правилами.
create table if not exists gimmi_v151_safety.rules (
  code text primary key check (code ~ '^[a-z0-9_]{3,60}$'),
  scope text not null check (scope in ('chat', 'listing')),
  kind text not null check (char_length(kind) between 2 and 40),
  severity text not null,
  section text references gimmi_v151_safety.sections(anchor),
  title text not null check (char_length(title) between 3 and 120),
  message text not null check (char_length(message) between 5 and 400),
  advice text check (advice is null or char_length(advice) <= 400),
  pattern text not null check (char_length(pattern) between 2 and 4000),
  allow_pattern text check (allow_pattern is null or char_length(allow_pattern) <= 4000),
  enabled boolean not null default true,
  builtin boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint rules_severity_v151 check ((scope = 'chat' and severity in ('high', 'medium')) or (scope = 'listing' and severity in ('block', 'review')))
);

-- Белый список контекстов: фрагменты, которые вырезаются из текста до проверки правил области.
create table if not exists gimmi_v151_safety.allowlist (
  id bigint generated always as identity primary key,
  scope text not null check (scope in ('chat', 'listing')),
  pattern text not null check (char_length(pattern) between 2 and 4000),
  note text not null default '',
  enabled boolean not null default true,
  unique (scope, pattern)
);

-- Контрольные фразы: при сохранении правила владельцем проверяется, что оно не задевает безопасные примеры.
create table if not exists gimmi_v151_safety.samples (
  id bigint generated always as identity primary key,
  scope text not null check (scope in ('chat', 'listing')),
  expect text not null check (expect in ('allow', 'flag')),
  body text not null check (char_length(body) between 2 and 500),
  unique (scope, body)
);

/* ---------- Очередь и события ---------- */

-- Очередь ручной проверки: желания и предложения «на проверке», отправители с повторяющимися опасными сообщениями.
create table if not exists gimmi_v151_safety.queue (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('request', 'offer', 'sender')),
  request_id uuid references public.requests(id) on delete cascade,
  offer_id uuid references public.offers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'appealed')),
  rules text[] not null default '{}',
  hits jsonb not null default '[]'::jsonb,
  approved_rules text[] not null default '{}',
  reason text check (reason is null or char_length(reason) <= 500),
  appeal_text text check (appeal_text is null or char_length(appeal_text) <= 500),
  appeal_count int not null default 0 check (appeal_count between 0 and 2),
  appealed_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint queue_target_v151 check ((kind = 'request') = (request_id is not null) and (kind = 'offer') = (offer_id is not null))
);
create unique index if not exists safety_queue_request_v151 on gimmi_v151_safety.queue(request_id) where request_id is not null;
create unique index if not exists safety_queue_offer_v151 on gimmi_v151_safety.queue(offer_id) where offer_id is not null;
create unique index if not exists safety_queue_sender_open_v151 on gimmi_v151_safety.queue(user_id) where kind = 'sender' and status in ('pending', 'appealed');
create index if not exists safety_queue_status_v151 on gimmi_v151_safety.queue(status, updated_at desc);
create index if not exists safety_queue_user_v151 on gimmi_v151_safety.queue(user_id);
create index if not exists safety_queue_decider_v151 on gimmi_v151_safety.queue(decided_by);

-- События чатов: ссылка на сообщение, правило, уровень и минимальный фрагмент (не больше 200 символов) для модератора.
create table if not exists gimmi_v151_safety.chat_events (
  id bigint generated always as identity primary key,
  source text not null check (source in ('offer', 'direct', 'question', 'answer', 'comment')),
  message_id uuid not null,
  thread_id uuid,
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid references auth.users(id) on delete set null,
  rule_code text not null references gimmi_v151_safety.rules(code) on update cascade,
  level text not null check (level in ('high', 'medium')),
  fragment text not null default '' check (char_length(fragment) <= 200),
  status text not null default 'new' check (status in ('new', 'review', 'confirmed', 'false_positive')),
  recipient_ok boolean not null default false,
  recipient_ok_at timestamptz,
  dispute_text text check (dispute_text is null or char_length(dispute_text) <= 500),
  disputed_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (source, message_id, rule_code)
);
create index if not exists safety_events_message_v151 on gimmi_v151_safety.chat_events(message_id);
create index if not exists safety_events_sender_v151 on gimmi_v151_safety.chat_events(sender_id, created_at desc);
create index if not exists safety_events_status_v151 on gimmi_v151_safety.chat_events(status, created_at desc);
create index if not exists safety_events_rule_v151 on gimmi_v151_safety.chat_events(rule_code);
create index if not exists safety_events_recipient_v151 on gimmi_v151_safety.chat_events(recipient_id);
create index if not exists safety_events_decider_v151 on gimmi_v151_safety.chat_events(decided_by);

-- История решений и изменений правил.
create table if not exists gimmi_v151_safety.decisions (
  id bigint generated always as identity primary key,
  queue_id bigint references gimmi_v151_safety.queue(id) on delete set null,
  event_id bigint references gimmi_v151_safety.chat_events(id) on delete set null,
  actor uuid references auth.users(id) on delete set null,
  action text not null,
  verdict text check (verdict is null or verdict in ('confirmed', 'false_positive')),
  rules text[] not null default '{}',
  target_kind text,
  target_id uuid,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists safety_decisions_time_v151 on gimmi_v151_safety.decisions(created_at desc);
create index if not exists safety_decisions_queue_v151 on gimmi_v151_safety.decisions(queue_id);
create index if not exists safety_decisions_event_v151 on gimmi_v151_safety.decisions(event_id);
create index if not exists safety_decisions_actor_v151 on gimmi_v151_safety.decisions(actor);

alter table gimmi_v151_safety.sections enable row level security;
alter table gimmi_v151_safety.rules enable row level security;
alter table gimmi_v151_safety.allowlist enable row level security;
alter table gimmi_v151_safety.samples enable row level security;
alter table gimmi_v151_safety.queue enable row level security;
alter table gimmi_v151_safety.chat_events enable row level security;
alter table gimmi_v151_safety.decisions enable row level security;
revoke all on all tables in schema gimmi_v151_safety from public, anon, authenticated;

/* ---------- Проверка правил при сохранении ---------- */

create or replace function gimmi_v151_safety.rule_guard()
returns trigger language plpgsql set search_path = '' as $f$
begin
  -- Невалидное выражение не сохраняется (иначе упала бы каждая публикация).
  perform '' ~ new.pattern;
  if coalesce(new.allow_pattern, '') <> '' then perform '' ~ new.allow_pattern; end if;
  if new.pattern ~ '\\[mMyYwWbB]' or coalesce(new.allow_pattern, '') ~ '\\[mMyYwWbB]' then
    raise exception 'В правиле нельзя использовать \w, \b, \m, \y: клиент проверяет чат тем же выражением' using errcode = '22023';
  end if;
  if '' ~ new.pattern or ' ' ~ new.pattern or 'обычный текст 123' ~ new.pattern then
    raise exception 'Выражение срабатывает на пустом или обычном тексте' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end $f$;
drop trigger if exists rule_guard_v151 on gimmi_v151_safety.rules;
create trigger rule_guard_v151 before insert or update of pattern, allow_pattern on gimmi_v151_safety.rules
  for each row execute function gimmi_v151_safety.rule_guard();

create or replace function gimmi_v151_safety.allow_guard()
returns trigger language plpgsql set search_path = '' as $f$
begin
  perform '' ~ new.pattern;
  if '' ~ new.pattern then raise exception 'Выражение срабатывает на пустом тексте' using errcode = '22023'; end if;
  return new;
end $f$;
drop trigger if exists allow_guard_v151 on gimmi_v151_safety.allowlist;
create trigger allow_guard_v151 before insert or update of pattern on gimmi_v151_safety.allowlist
  for each row execute function gimmi_v151_safety.allow_guard();

/* ---------- Нормализация и проверка текста ---------- */

-- Нормализация: регистр, ё→е, невидимые символы, буквы через пробел/точку («п и с т о л е т», «к.о.д»),
-- латиница и цифры-двойники внутри русских слов («пистoлeт», «пр0дам»). Повторена в safety-v151.js (normV151).
create or replace function gimmi_v151_safety.norm(p text)
returns text language plpgsql immutable parallel safe set search_path = '' as $f$
declare
  t text; m text[]; i int := 0; tok text; fixed text;
begin
  if p is null then return ''; end if;
  -- Явная collation: функция наследует её от аргумента (например, "C" из tg_table_name), а в "C" lower() не трогает кириллицу.
  t := pg_catalog.lower(pg_catalog.left(p, 6000) collate "default");
  t := pg_catalog.translate(t, 'ё', 'е');
  t := pg_catalog.regexp_replace(t, '[­​-‏⁠﻿]', '', 'g');
  t := pg_catalog.regexp_replace(t, '\s', ' ', 'g');
  -- «П и с т о л е т», «к.о.д и.з с.м.с», «Н а з о в и т е  к о д»: склеиваем одиночные буквы.
  -- Двойной пробел (или пробел, когда буквы разделены точками) остаётся границей слова.
  loop
    m := pg_catalog.regexp_match(t, '(?:^|[^а-яa-z0-9])((?:[а-яa-z0-9][ ._*·,-]{1,3}){3,}[а-яa-z0-9])(?![а-яa-z0-9])');
    exit when m is null or i > 30;
    tok := pg_catalog.regexp_replace(m[1], ' {2,}', '|', 'g');
    if tok ~ '[._*·,-]' then tok := pg_catalog.replace(tok, ' ', '|'); end if;
    tok := pg_catalog.replace(pg_catalog.regexp_replace(tok, '[ ._*·,-]', '', 'g'), '|', ' ');
    t := pg_catalog.replace(t, m[1], tok);
    i := i + 1;
  end loop;
  t := pg_catalog.regexp_replace(t, ' +', ' ', 'g');
  for tok in select distinct x[1] from pg_catalog.regexp_matches(t, '([а-яa-z0-9]*[а-я][а-яa-z0-9]*)', 'g') x loop
    if tok ~ '[a-z0-9]' then
      fixed := pg_catalog.translate(tok, 'abcehkmnoprtxy', 'авсенкмпоргтху');
      fixed := pg_catalog.regexp_replace(fixed, '([а-я])0(?=[а-я])', '\1о', 'g');
      fixed := pg_catalog.regexp_replace(fixed, '([а-я])3(?=[а-я])', '\1з', 'g');
      fixed := pg_catalog.regexp_replace(fixed, '([а-я])6(?=[а-я])', '\1б', 'g');
      fixed := pg_catalog.regexp_replace(fixed, '^3(?=[а-я]{2})', 'з');
      fixed := pg_catalog.regexp_replace(fixed, '^0(?=[а-я]{2})', 'о');
      if fixed <> tok then
        t := pg_catalog.regexp_replace(t, '(^|[^а-яa-z0-9])' || tok || '(?![а-яa-z0-9])', '\1' || fixed, 'g');
      end if;
    end if;
  end loop;
  return pg_catalog.btrim(pg_catalog.regexp_replace(t, '\s+', ' ', 'g'));
end $f$;

-- Проверка текста правилами области. Возвращает сработавшие правила и короткий фрагмент (≤200 символов).
create or replace function gimmi_v151_safety.scan(p_text text, p_scope text)
returns table(code text, kind text, severity text, section text, title text, message text, advice text, fragment text)
language plpgsql stable set search_path = '' as $f$
declare
  t text; s text; r record; m text[]; pos int;
begin
  t := gimmi_v151_safety.norm(p_text);
  if t = '' then return; end if;
  for r in select a.pattern from gimmi_v151_safety.allowlist a where a.scope = p_scope and a.enabled order by a.id loop
    t := pg_catalog.regexp_replace(t, r.pattern, ' ', 'g');
  end loop;
  for r in select x.* from gimmi_v151_safety.rules x where x.scope = p_scope and x.enabled
           order by (x.severity in ('block', 'high')) desc, x.code loop
    s := t;
    if coalesce(r.allow_pattern, '') <> '' then s := pg_catalog.regexp_replace(s, r.allow_pattern, ' ', 'g'); end if;
    m := pg_catalog.regexp_match(s, '(' || r.pattern || ')');
    if m is not null then
      pos := pg_catalog.strpos(s, m[1]);
      code := r.code; kind := r.kind; severity := r.severity; section := r.section;
      title := r.title; message := r.message; advice := r.advice;
      fragment := pg_catalog.left(pg_catalog.btrim(pg_catalog.substr(s, greatest(1, pos - 40), pg_catalog.char_length(m[1]) + 80)), 200);
      return next;
    end if;
  end loop;
end $f$;

-- Текст отказа для пользователя (на русском, с разделом правил).
create or replace function gimmi_v151_safety.reject_text(p_message text, p_section text)
returns text language sql stable set search_path = '' as $f$
  select 'Публикацию нельзя разместить: ' || p_message ||
    coalesce((select ' Подробнее — правила «Запрещённое», раздел ' || s.num || ' «' || s.title || '».' from gimmi_v151_safety.sections s where s.anchor = p_section), '') ||
    ' Если это ошибка, уточните формулировку или напишите в поддержку.'
$f$;

-- Предложение скрыто проверкой (на проверке, отклонено или обжалуется). Нужна политике доступа к offers.
create or replace function public.gimmi_offer_visible_v151(p_offer uuid)
returns boolean language sql stable security definer set search_path = '' as $f$
  select not exists (select 1 from gimmi_v151_safety.queue q where q.offer_id = p_offer and q.status <> 'approved')
$f$;
revoke all on function public.gimmi_offer_visible_v151(uuid) from public, anon;
grant execute on function public.gimmi_offer_visible_v151(uuid) to authenticated;

-- Желание скрыто именно проверкой и ещё ждёт решения (тогда автор может его дополнить, например фото).
create or replace function public.gimmi_request_on_review_v151(p_request uuid)
returns boolean language sql stable security definer set search_path = '' as $f$
  select exists (select 1 from gimmi_v151_safety.queue q where q.request_id = p_request and q.status in ('pending', 'appealed'))
$f$;
revoke all on function public.gimmi_request_on_review_v151(uuid) from public, anon;
grant execute on function public.gimmi_request_on_review_v151(uuid) to authenticated;

/* ---------- Публикации: BEFORE — отказ или скрытие, AFTER — очередь ---------- */

create or replace function gimmi_v151_safety.listing_text(p_table text, p_row jsonb)
returns text language sql immutable set search_path = '' as $f$
  select case when p_table = 'requests'
    then pg_catalog.concat_ws(' | ', p_row->>'title', p_row->>'description', p_row->>'category', p_row->>'alt_note')
    else pg_catalog.concat_ws(' | ', p_row->>'description', p_row->>'alternative_diff') end
$f$;

create or replace function gimmi_v151_safety.listing_before()
returns trigger language plpgsql security definer set search_path = '' as $f$
declare
  v_hits jsonb; v_block jsonb; v_review text[]; v_approved text[];
begin
  if tg_op = 'UPDATE' and gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)) = gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(old)) then
    return new;
  end if;
  select coalesce(jsonb_agg(to_jsonb(h)), '[]'::jsonb) into v_hits
    from gimmi_v151_safety.scan(gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)), 'listing') h;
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
end $f$;

create or replace function gimmi_v151_safety.listing_after()
returns trigger language plpgsql security definer set search_path = '' as $f$
declare
  v_hits jsonb; v_rules text[]; v_q gimmi_v151_safety.queue%rowtype; v_author uuid; v_title text; v_new boolean := false;
begin
  if tg_op = 'UPDATE' and gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)) = gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(old)) then
    return null;
  end if;
  if tg_table_name = 'requests' then
    if not new.is_hidden then return null; end if;
  end if;
  select coalesce(jsonb_agg(to_jsonb(h)), '[]'::jsonb) into v_hits
    from gimmi_v151_safety.scan(gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)), 'listing') h where h.severity = 'review';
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
end $f$;

drop trigger if exists a0_gimmi_safety_v151 on public.requests;
create trigger a0_gimmi_safety_v151 before insert or update of title, description, category, alt_note on public.requests
  for each row execute function gimmi_v151_safety.listing_before();
drop trigger if exists aa_gimmi_safety_after_v151 on public.requests;
create trigger aa_gimmi_safety_after_v151 after insert or update of title, description, category, alt_note on public.requests
  for each row execute function gimmi_v151_safety.listing_after();
drop trigger if exists a0_gimmi_safety_v151 on public.offers;
create trigger a0_gimmi_safety_v151 before insert or update of description, alternative_diff on public.offers
  for each row execute function gimmi_v151_safety.listing_before();
-- Имя «aa_…» — раньше «hochu_offer_notify»: уведомление покупателю видит, что предложение на проверке.
drop trigger if exists aa_gimmi_safety_after_v151 on public.offers;
create trigger aa_gimmi_safety_after_v151 after insert or update of description, alternative_diff on public.offers
  for each row execute function gimmi_v151_safety.listing_after();

-- Предложение на проверке видят только продавец и модераторы. Ограничивающая политика: остальные правила не меняются.
drop policy if exists gimmi_safety_hold_v151 on public.offers;
create policy gimmi_safety_hold_v151 on public.offers as restrictive for select to authenticated
  using (seller_id = (select auth.uid()) or (select public.hochu_is_admin()) or public.gimmi_offer_visible_v151(id));

-- Покупатель не получает уведомление о предложении, пока оно на проверке (после одобрения — отправляется).
create or replace function hochu_guidance_private.offer_notice_v33()
 returns trigger language plpgsql security definer set search_path to '' as $function$begin
 insert into public.notifications(recipient_id,title,body,offer_id,request_id)
 select r.buyer_id,'Новое предложение по вашему желанию','Продавец предложил вариант. Сравните цену, доставку и условия.',new.id,r.id from public.requests r left join hochu_guidance_private.offer_watches w on w.request_id=r.id and w.buyer_id=r.buyer_id
 where coalesce(w.enabled,true) and r.id=new.request_id and r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now()) and new.seller_id<>r.buyer_id and not hochu_workspace_private.blocked(r.buyer_id,new.seller_id) and not exists(select 1 from public.hochu_suspensions where user_id in(r.buyer_id,new.seller_id))
 and public.gimmi_offer_visible_v151(new.id);return new;
end$function$;

-- Продавцы-подписчики не получают уведомление о скрытом желании (после одобрения — отправляется).
create or replace function public.hochu_notify_matching_sellers_v9()
 returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if new.status <> 'open' or new.is_hidden then return new; end if;
  insert into public.notifications (recipient_id,request_id,title,body)
  select distinct s.seller_id, new.id, 'Подходящая заявка',
         'Новый запрос: «' || left(new.title,80) || '», ' || left(new.city,70)
  from public.seller_subscriptions s
  where s.enabled and s.category = new.category
    and s.seller_id <> new.buyer_id
    and (s.city = '' or lower(btrim(s.city)) = lower(btrim(new.city)))
    and (s.min_budget is null or new.budget >= s.min_budget)
    and (s.max_budget is null or new.budget <= s.max_budget)
  order by s.seller_id limit 250;
  return new;
end;
$function$;

-- Автор может дополнить желание, которое ждёт проверки (например, догрузить фото после создания).
create or replace function public.hochu_guard_request_edit_v240()
 returns trigger language plpgsql set search_path to '' as $function$
declare v_path text;
begin
  if tg_op='UPDATE' then
    if current_user in ('anon','authenticated') and
      row(new.title,new.description,new.category,new.city,new.budget,new.image_paths)
      is distinct from row(old.title,old.description,old.category,old.city,old.budget,old.image_paths) then
      if auth.uid() is null or old.buyer_id is distinct from auth.uid() or not public.hochu_account_active_v10() then
        raise exception 'Можно изменить только своё желание' using errcode='42501';
      end if;
      if old.status<>'open' or (old.is_hidden and not public.gimmi_request_on_review_v151(old.id)) or exists(select 1 from public.deals where request_id=old.id) then
        raise exception 'Нельзя редактировать закрытое желание или желание с выбранным продавцом';
      end if;
    end if;
    new.revision:=old.revision+1;
  else
    new.revision:=0;
  end if;
  if cardinality(new.image_paths)>5 or array_position(new.image_paths,null) is not null then
    raise exception 'Допускается до пяти фотографий';
  end if;
  if cardinality(new.image_paths)<>(select count(distinct path) from unnest(new.image_paths) path) then
    raise exception 'Фотографии не должны повторяться';
  end if;
  foreach v_path in array new.image_paths loop
    if v_path !~ ('^'||new.buyer_id::text||'/'||new.id::text||'/[0-9a-f-]{36}\.(jpg|png|webp)$') then
      raise exception 'Недопустимый путь фотографии' using errcode='22023';
    end if;
    if tg_op='INSERT' or not(v_path=any(old.image_paths)) then
      if not exists(select 1 from storage.objects where bucket_id='hochu-request-images' and name=v_path) then
        raise exception 'Фотография не загружена' using errcode='22023';
      end if;
    end if;
  end loop;
  return new;
end $function$;

create or replace function public.hochu_request_edit_v240(p_request_id uuid, p_expected_revision bigint, p_title text, p_description text, p_category text, p_city text, p_budget numeric, p_image_paths text[])
 returns jsonb language plpgsql set search_path to '' as $function$
declare v_request public.requests%rowtype;
begin
  if auth.uid() is null or not public.hochu_account_active_v10() then
    raise exception 'Требуется активный аккаунт' using errcode='42501';
  end if;
  select * into v_request from public.requests where id=p_request_id for update;
  if not found or v_request.buyer_id is distinct from auth.uid() then
    raise exception 'Можно изменить только своё желание' using errcode='42501';
  end if;
  if p_expected_revision is null or p_expected_revision<>v_request.revision then
    raise exception 'Желание уже изменено в другой вкладке. Откройте его заново, чтобы загрузить актуальные данные.' using errcode='40001';
  end if;
  if v_request.status<>'open' or (v_request.is_hidden and not public.gimmi_request_on_review_v151(p_request_id)) or exists(select 1 from public.deals where request_id=p_request_id) then
    raise exception 'Нельзя редактировать закрытое желание или желание с выбранным продавцом';
  end if;
  update public.requests set title=btrim(p_title),description=coalesce(p_description,''),
    category=btrim(p_category),city=btrim(p_city),budget=p_budget,image_paths=coalesce(p_image_paths,'{}')
  where id=p_request_id returning * into v_request;
  return to_jsonb(v_request);
end $function$;

/* ---------- Чаты: AFTER INSERT — события для модератора ---------- */

create or replace function gimmi_v151_safety.on_message()
returns trigger language plpgsql security definer set search_path = '' as $f$
declare
  v_source text; v_body text; v_thread uuid; v_sender uuid; v_recipient uuid; v_a uuid; v_b uuid;
  v_high int; v_rules text[];
begin
  begin
    if tg_table_name = 'messages' then
      v_source := 'offer'; v_body := new.body; v_thread := new.offer_id; v_sender := new.sender_id;
      select o.seller_id, r.buyer_id into v_a, v_b from public.offers o join public.requests r on r.id = o.request_id where o.id = new.offer_id;
      v_recipient := case when v_sender = v_a then v_b else v_a end;
    elsif tg_table_name = 'hochu_direct_messages_v237' then
      v_source := 'direct'; v_body := new.body; v_thread := new.chat_id; v_sender := new.sender_id;
      select c.user_low, c.user_high into v_a, v_b from public.hochu_direct_chats_v237 c where c.id = new.chat_id;
      v_recipient := case when v_sender = v_a then v_b else v_a end;
    elsif tg_table_name = 'questions' then
      if tg_op = 'INSERT' then
        v_source := 'question'; v_body := new.body; v_sender := new.author_id;
        select r.buyer_id into v_recipient from public.requests r where r.id = new.request_id;
      else
        if new.answer is null or new.answer is not distinct from old.answer or new.answered_by is null then return null; end if;
        v_source := 'answer'; v_body := new.answer; v_sender := new.answered_by; v_recipient := new.author_id;
      end if;
      v_thread := new.request_id;
    elsif tg_table_name = 'comments' then
      v_source := 'comment'; v_body := new.body; v_thread := new.target_id; v_sender := new.author_id;
    else
      return null;
    end if;
    if v_sender is null or coalesce(v_body, '') = '' then return null; end if;

    insert into gimmi_v151_safety.chat_events(source, message_id, thread_id, sender_id, recipient_id, rule_code, level, fragment)
    select v_source, new.id, v_thread, v_sender, nullif(v_recipient, v_sender), h.code, h.severity, h.fragment
      from gimmi_v151_safety.scan(v_body, 'chat') h
    on conflict (source, message_id, rule_code) do nothing;

    -- Повторяющиеся высокорисковые сообщения одного отправителя → «требует проверки» (решает человек).
    if found then
      select count(distinct e.message_id), array_agg(distinct e.rule_code) into v_high, v_rules
        from gimmi_v151_safety.chat_events e
       where e.sender_id = v_sender and e.level = 'high' and e.created_at > now() - interval '7 days'
         and e.status <> 'false_positive' and not e.recipient_ok;
      if v_high >= 3 then
        insert into gimmi_v151_safety.queue(kind, user_id, rules, hits)
        values ('sender', v_sender, v_rules, jsonb_build_object('messages', v_high, 'days', 7))
        on conflict (user_id) where kind = 'sender' and status in ('pending', 'appealed')
        do update set rules = excluded.rules, hits = excluded.hits, updated_at = now();
      end if;
    end if;
  exception when others then
    -- Проверка безопасности не должна мешать переписке.
    raise warning 'gimmi safety v151: %', sqlerrm;
  end;
  return null;
end $f$;

drop trigger if exists zz_gimmi_safety_v151 on public.messages;
create trigger zz_gimmi_safety_v151 after insert on public.messages for each row execute function gimmi_v151_safety.on_message();
drop trigger if exists zz_gimmi_safety_v151 on public.hochu_direct_messages_v237;
create trigger zz_gimmi_safety_v151 after insert on public.hochu_direct_messages_v237 for each row execute function gimmi_v151_safety.on_message();
do $$ begin
  if to_regclass('hochu_questions_private.questions') is not null then
    drop trigger if exists zz_gimmi_safety_v151 on hochu_questions_private.questions;
    create trigger zz_gimmi_safety_v151 after insert or update of answer on hochu_questions_private.questions for each row execute function gimmi_v151_safety.on_message();
  end if;
  if to_regclass('hochu_social_private.comments') is not null then
    drop trigger if exists zz_gimmi_safety_v151 on hochu_social_private.comments;
    create trigger zz_gimmi_safety_v151 after insert on hochu_social_private.comments for each row execute function gimmi_v151_safety.on_message();
  end if;
end $$;

/* ---------- Вспомогательное для решений ---------- */

create or replace function gimmi_v151_safety.log(p_queue bigint, p_event bigint, p_action text, p_verdict text, p_rules text[], p_kind text, p_target uuid, p_note text)
returns void language sql security definer set search_path = '' as $f$
  insert into gimmi_v151_safety.decisions(queue_id, event_id, actor, action, verdict, rules, target_kind, target_id, note)
  values (p_queue, p_event, auth.uid(), p_action, p_verdict, coalesce(p_rules, '{}'), p_kind, p_target, nullif(pg_catalog.left(coalesce(p_note, ''), 500), ''))
$f$;

-- Публикация после одобрения: снимаем скрытие и отправляем уведомления, которые были задержаны.
create or replace function gimmi_v151_safety.release(p_q gimmi_v151_safety.queue)
returns void language plpgsql security definer set search_path = '' as $f$
declare r public.requests%rowtype; o public.offers%rowtype;
begin
  if p_q.kind = 'request' then
    update public.requests set is_hidden = false where id = p_q.request_id and is_hidden returning * into r;
    if r.id is not null and r.status = 'open' then
      insert into public.notifications (recipient_id, request_id, title, body)
      select distinct s.seller_id, r.id, 'Подходящая заявка', 'Новый запрос: «' || left(r.title, 80) || '», ' || left(r.city, 70)
        from public.seller_subscriptions s
       where s.enabled and s.category = r.category and s.seller_id <> r.buyer_id
         and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))
         and (s.min_budget is null or r.budget >= s.min_budget) and (s.max_budget is null or r.budget <= s.max_budget)
       order by s.seller_id limit 250;
    end if;
  elsif p_q.kind = 'offer' then
    select * into o from public.offers where id = p_q.offer_id;
    if o.id is not null then
      insert into public.notifications(recipient_id, title, body, offer_id, request_id)
      select r2.buyer_id, 'Новое предложение по вашему желанию', 'Продавец предложил вариант. Сравните цену, доставку и условия.', o.id, r2.id
        from public.requests r2 left join hochu_guidance_private.offer_watches w on w.request_id = r2.id and w.buyer_id = r2.buyer_id
       where coalesce(w.enabled, true) and r2.id = o.request_id and r2.status = 'open' and not r2.is_hidden
         and o.seller_id <> r2.buyer_id and not hochu_workspace_private.blocked(r2.buyer_id, o.seller_id);
    end if;
  end if;
end $f$;

/* ---------- Функции для клиента: пользователь ---------- */

create or replace function public.gimmi_safety_v151(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $f$
declare
  v_me uuid := auth.uid(); v_kind text; v_ids uuid[]; v_id uuid; v_text text; v_q gimmi_v151_safety.queue%rowtype;
  v_sender uuid; v_ok boolean; v_res jsonb;
begin
  if v_me is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  p_data := coalesce(p_data, '{}'::jsonb);

  if p_action = 'chat_rules' then
    return jsonb_build_object(
      'rules', coalesce((select jsonb_agg(jsonb_build_object('code', r.code, 'kind', r.kind, 'severity', r.severity, 'title', r.title,
                 'message', r.message, 'advice', r.advice, 'pattern', r.pattern, 'allow', r.allow_pattern) order by r.code)
               from gimmi_v151_safety.rules r where r.scope = 'chat' and r.enabled), '[]'::jsonb),
      'allow', coalesce((select jsonb_agg(a.pattern order by a.id) from gimmi_v151_safety.allowlist a where a.scope = 'chat' and a.enabled), '[]'::jsonb));

  elsif p_action = 'chat_flags' then
    v_kind := p_data->>'kind';
    if v_kind not in ('offer', 'direct') then raise exception 'Неизвестный чат' using errcode = '22023'; end if;
    select coalesce(array_agg(x::uuid), '{}') into v_ids from (select jsonb_array_elements_text(coalesce(p_data->'ids', '[]'::jsonb)) x limit 200) s
      where x ~ '^[0-9a-f-]{36}$';
    return coalesce((
      select jsonb_agg(jsonb_build_object('id', g.message_id, 'level', g.level, 'mine', g.sender_id = v_me, 'status', g.status,
               'recipient_ok', g.recipient_ok, 'disputed', g.disputed, 'items', g.items))
        from (
          select e.message_id, min(e.sender_id::text)::uuid sender_id,
                 case when bool_or(e.level = 'high') then 'high' else 'medium' end level,
                 case when bool_or(e.status = 'confirmed') then 'confirmed' when bool_or(e.status = 'review') then 'review'
                      when bool_and(e.status = 'false_positive') then 'false_positive' else 'new' end status,
                 bool_or(e.recipient_ok) recipient_ok, bool_or(e.dispute_text is not null) disputed,
                 jsonb_agg(jsonb_build_object('kind', r.kind, 'title', r.title, 'message', r.message, 'advice', r.advice, 'level', e.level) order by e.level, r.code)
                   filter (where e.status <> 'false_positive') items
            from gimmi_v151_safety.chat_events e join gimmi_v151_safety.rules r on r.code = e.rule_code
           where e.source = v_kind and e.message_id = any(v_ids) and (e.sender_id = v_me or e.recipient_id = v_me)
             and (case when v_kind = 'offer'
                   then exists (select 1 from public.messages m join public.offers o on o.id = m.offer_id join public.requests rq on rq.id = o.request_id
                                 where m.id = e.message_id and (o.seller_id = v_me or rq.buyer_id = v_me))
                   else exists (select 1 from public.hochu_direct_messages_v237 m join public.hochu_direct_chats_v237 c on c.id = m.chat_id
                                 where m.id = e.message_id and v_me in (c.user_low, c.user_high)) end)
           group by e.message_id) g), '[]'::jsonb);

  elsif p_action = 'chat_feedback' then
    if not public.hochu_account_active_v10() then raise exception 'Требуется активный аккаунт' using errcode = '42501'; end if;
    v_kind := p_data->>'kind'; v_id := nullif(p_data->>'id', '')::uuid; v_text := pg_catalog.btrim(coalesce(p_data->>'text', ''));
    select min(e.sender_id::text)::uuid, bool_or(e.recipient_id = v_me) into v_sender, v_ok
      from gimmi_v151_safety.chat_events e where e.source = v_kind and e.message_id = v_id;
    if v_sender is null then raise exception 'Пометка не найдена' using errcode = 'P0002'; end if;
    if p_data->>'action' = 'not_fraud' then
      if not coalesce(v_ok, false) or v_sender = v_me then raise exception 'Отметить может только получатель сообщения' using errcode = '42501'; end if;
      update gimmi_v151_safety.chat_events set recipient_ok = true, recipient_ok_at = now()
       where source = v_kind and message_id = v_id and recipient_id = v_me and not recipient_ok;
      if found then perform gimmi_v151_safety.log(null, null, 'recipient_not_fraud', null, null, v_kind, v_id, null); end if;
      return jsonb_build_object('ok', true);
    elsif p_data->>'action' = 'dispute' then
      if v_sender <> v_me then raise exception 'Оспорить может только отправитель сообщения' using errcode = '42501'; end if;
      if char_length(v_text) < 5 or char_length(v_text) > 500 then raise exception 'Опишите, почему пометка ошибочна (5–500 символов)' using errcode = '22023'; end if;
      update gimmi_v151_safety.chat_events set dispute_text = v_text, disputed_at = now(),
             status = case when status = 'new' then 'review' else status end
       where source = v_kind and message_id = v_id and sender_id = v_me and dispute_text is null;
      if not found then raise exception 'Пометка уже оспорена' using errcode = '23505'; end if;
      perform gimmi_v151_safety.log(null, null, 'sender_dispute', null, null, v_kind, v_id, v_text);
      return jsonb_build_object('ok', true);
    end if;
    raise exception 'Неизвестное действие' using errcode = '22023';

  elsif p_action = 'mine' then
    return coalesce((
      select jsonb_agg(jsonb_build_object('kind', q.kind, 'target_id', coalesce(q.request_id, q.offer_id), 'status', q.status,
               'reason', q.reason, 'appeal_text', q.appeal_text, 'can_appeal', q.status in ('pending', 'rejected') and q.appeal_count < 2,
               'updated_at', q.updated_at,
               'reasons', coalesce((select jsonb_agg(distinct jsonb_build_object('title', r.title, 'message', r.message,
                            'section', r.section, 'section_title', s.num || '. ' || s.title))
                          from gimmi_v151_safety.rules r left join gimmi_v151_safety.sections s on s.anchor = r.section
                         where r.code = any(q.rules)), '[]'::jsonb))
             order by q.updated_at desc)
        from gimmi_v151_safety.queue q where q.user_id = v_me and q.kind in ('request', 'offer') and q.status <> 'approved'), '[]'::jsonb);

  elsif p_action = 'appeal' then
    if not public.hochu_account_active_v10() then raise exception 'Требуется активный аккаунт' using errcode = '42501'; end if;
    v_id := nullif(p_data->>'target_id', '')::uuid; v_text := pg_catalog.btrim(coalesce(p_data->>'text', ''));
    if char_length(v_text) < 10 or char_length(v_text) > 500 then raise exception 'Опишите, почему решение стоит пересмотреть (10–500 символов)' using errcode = '22023'; end if;
    select * into v_q from gimmi_v151_safety.queue q where (q.request_id = v_id or q.offer_id = v_id) and q.user_id = v_me for update;
    if v_q.id is null then raise exception 'Публикация не найдена' using errcode = 'P0002'; end if;
    if v_q.status not in ('pending', 'rejected') then raise exception 'Обжалование уже рассматривается или не требуется' using errcode = '23505'; end if;
    if v_q.appeal_count >= 2 then raise exception 'Решение можно обжаловать не больше двух раз' using errcode = '23505'; end if;
    update gimmi_v151_safety.queue set status = 'appealed', appeal_text = v_text, appealed_at = now(), appeal_count = appeal_count + 1, updated_at = now()
     where id = v_q.id;
    perform gimmi_v151_safety.log(v_q.id, null, 'appeal', null, v_q.rules, v_q.kind, v_id, v_text);
    return jsonb_build_object('ok', true, 'status', 'appealed');
  end if;
  raise exception 'Неизвестное действие' using errcode = '22023';
end $f$;
revoke all on function public.gimmi_safety_v151(text, jsonb) from public, anon;
grant execute on function public.gimmi_safety_v151(text, jsonb) to authenticated;

/* ---------- Функции для клиента: модерация ---------- */
-- Права: очередь, решения, включение/выключение правила — администратор (модератор) площадки:
-- выключение обратимо и нужно быстро при всплеске ложных срабатываний; всё пишется в историю.
-- Добавление и изменение выражений — только владелец площадки (hochu_is_owner_v11): неудачное выражение
-- может отклонять публикации всех пользователей, поэтому это решение уровня владельца.

create or replace function public.gimmi_safety_admin_v151(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $f$
declare
  v_me uuid := auth.uid(); v_owner boolean; v_q gimmi_v151_safety.queue%rowtype; v_e gimmi_v151_safety.chat_events%rowtype;
  v_reason text; v_decision text; v_filter text; v_code text; v_title text; v_r gimmi_v151_safety.rules%rowtype; v_bad text;
begin
  if v_me is null or not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  v_owner := coalesce(public.hochu_is_owner_v11(), false);
  p_data := coalesce(p_data, '{}'::jsonb);

  if p_action = 'summary' then
    return jsonb_build_object(
      'listings', (select count(*) from gimmi_v151_safety.queue where kind in ('request', 'offer') and status = 'pending'),
      'appeals', (select count(*) from gimmi_v151_safety.queue where status = 'appealed'),
      'senders', (select count(*) from gimmi_v151_safety.queue where kind = 'sender' and status in ('pending', 'appealed')),
      'chat', (select count(*) from gimmi_v151_safety.chat_events where status in ('new', 'review') and level = 'high'),
      'can_edit_rules', v_owner);

  elsif p_action = 'queue' then
    v_filter := coalesce(p_data->>'filter', 'listings');
    if v_filter = 'chat' then
      return coalesce((select jsonb_agg(x order by (x->>'priority')::int desc, x->>'created_at' desc) from (
        select jsonb_build_object('id', e.id, 'source', e.source, 'level', e.level, 'status', e.status, 'fragment', e.fragment,
                 'rule', e.rule_code, 'rule_title', r.title, 'created_at', e.created_at, 'sender_id', e.sender_id,
                 'sender_name', coalesce(p.display_name, 'Пользователь'), 'recipient_ok', e.recipient_ok, 'dispute_text', e.dispute_text,
                 'sender_high_7d', (select count(distinct e2.message_id) from gimmi_v151_safety.chat_events e2 where e2.sender_id = e.sender_id and e2.level = 'high' and e2.created_at > now() - interval '7 days'),
                 'priority', (case when e.level = 'high' then 30 else 10 end) + (case when e.dispute_text is not null then 5 else 0 end)
                             - (case when e.recipient_ok then 25 else 0 end)
                             + (case when exists (select 1 from gimmi_v151_safety.queue q where q.kind = 'sender' and q.user_id = e.sender_id and q.status in ('pending', 'appealed')) then 10 else 0 end)) x
          from gimmi_v151_safety.chat_events e join gimmi_v151_safety.rules r on r.code = e.rule_code
          left join public.profiles p on p.id = e.sender_id
         where case when p_data->>'status' = 'decided' then e.status in ('confirmed', 'false_positive') else e.status in ('new', 'review') end
           and (coalesce(p_data->>'level', '') = '' or e.level = p_data->>'level')
         order by e.created_at desc limit 100) s), '[]'::jsonb);
    end if;
    return coalesce((select jsonb_agg(x order by x->>'updated_at' desc) from (
      select jsonb_build_object('id', q.id, 'kind', q.kind, 'status', q.status, 'hits', q.hits, 'rules', q.rules, 'reason', q.reason,
               'appeal_text', q.appeal_text, 'appeal_count', q.appeal_count, 'created_at', q.created_at, 'updated_at', q.updated_at,
               'user_id', q.user_id, 'user_name', coalesce(p.display_name, 'Пользователь'),
               'target_id', coalesce(q.request_id, q.offer_id),
               'title', case when q.kind = 'request' then rq.title when q.kind = 'offer' then 'Предложение к «' || coalesce(ro.title, '') || '»' else 'Отправитель: ' || coalesce(p.display_name, 'Пользователь') end,
               'excerpt', case when q.kind = 'request' then pg_catalog.left(rq.category || ' · ' || rq.description, 300) when q.kind = 'offer' then pg_catalog.left(o.description, 300) end,
               'rule_titles', (select coalesce(jsonb_agg(r.title order by r.code), '[]'::jsonb) from gimmi_v151_safety.rules r where r.code = any(q.rules))) x
        from gimmi_v151_safety.queue q
        left join public.requests rq on rq.id = q.request_id
        left join public.offers o on o.id = q.offer_id
        left join public.requests ro on ro.id = o.request_id
        left join public.profiles p on p.id = q.user_id
       where case v_filter
               when 'listings' then q.kind in ('request', 'offer') and q.status = 'pending'
               when 'appeals' then q.status = 'appealed'
               when 'senders' then q.kind = 'sender' and q.status in ('pending', 'appealed')
               when 'decided' then q.status in ('approved', 'rejected')
               else false end
       order by q.updated_at desc limit 100) s), '[]'::jsonb);

  elsif p_action = 'decide' then
    v_decision := p_data->>'decision'; v_reason := pg_catalog.btrim(coalesce(p_data->>'reason', ''));
    if v_decision not in ('approve', 'reject') then raise exception 'Неизвестное решение' using errcode = '22023'; end if;
    if v_decision = 'reject' and (char_length(v_reason) < 5 or char_length(v_reason) > 500) then
      raise exception 'Укажите причину отклонения (5–500 символов) — её увидит автор' using errcode = '22023';
    end if;
    select * into v_q from gimmi_v151_safety.queue where id = (p_data->>'id')::bigint for update;
    if v_q.id is null then raise exception 'Запись не найдена' using errcode = 'P0002'; end if;
    if v_q.status not in ('pending', 'appealed') then raise exception 'Решение уже принято' using errcode = '23505'; end if;
    update gimmi_v151_safety.queue set status = case when v_decision = 'approve' then 'approved' else 'rejected' end,
           approved_rules = case when v_decision = 'approve' then (select array(select distinct unnest(approved_rules || rules))) else approved_rules end,
           reason = case when v_decision = 'reject' then v_reason else null end, decided_by = v_me, decided_at = now(), updated_at = now()
     where id = v_q.id;
    perform gimmi_v151_safety.log(v_q.id, null, case when v_q.status = 'appealed' then 'appeal_' else '' end || v_decision,
      case when v_q.kind = 'sender' then (case when v_decision = 'approve' then 'false_positive' else 'confirmed' end)
           else (case when v_decision = 'approve' then 'false_positive' else 'confirmed' end) end,
      v_q.rules, v_q.kind, coalesce(v_q.request_id, v_q.offer_id, v_q.user_id), v_reason);
    if v_q.kind = 'request' then
      select title into v_title from public.requests where id = v_q.request_id;
    end if;
    if v_decision = 'approve' then
      perform gimmi_v151_safety.release(v_q);
      if v_q.kind in ('request', 'offer') then
        insert into public.notifications(recipient_id, request_id, offer_id, title, body)
        values (v_q.user_id, v_q.request_id, v_q.offer_id,
          case when v_q.status = 'appealed' then 'Обжалование рассмотрено: публикация одобрена' when v_q.kind = 'request' then 'Желание опубликовано' else 'Предложение отправлено покупателю' end,
          case when v_q.kind = 'request' then 'Модератор проверил «' || pg_catalog.left(coalesce(v_title, ''), 80) || '» — желание видно продавцам.'
               else 'Модератор проверил предложение — покупатель его видит.' end);
      end if;
    elsif v_q.kind in ('request', 'offer') then
      insert into public.notifications(recipient_id, request_id, offer_id, title, body)
      values (v_q.user_id, v_q.request_id, v_q.offer_id,
        case when v_q.status = 'appealed' then 'Обжалование рассмотрено: решение оставлено в силе' when v_q.kind = 'request' then 'Желание не прошло проверку' else 'Предложение не прошло проверку' end,
        'Причина: ' || v_reason || case when v_q.appeal_count < 2 then ' Решение можно обжаловать в карточке публикации.' else '' end);
    end if;
    return jsonb_build_object('ok', true);

  elsif p_action = 'event' then
    v_decision := p_data->>'decision';
    if v_decision not in ('confirmed', 'false_positive') then raise exception 'Неизвестное решение' using errcode = '22023'; end if;
    select * into v_e from gimmi_v151_safety.chat_events where id = (p_data->>'id')::bigint for update;
    if v_e.id is null then raise exception 'Событие не найдено' using errcode = 'P0002'; end if;
    update gimmi_v151_safety.chat_events set status = v_decision, decided_by = v_me, decided_at = now() where id = v_e.id;
    perform gimmi_v151_safety.log(null, v_e.id, 'chat_' || v_decision, v_decision, array[v_e.rule_code], v_e.source, v_e.message_id, p_data->>'note');
    return jsonb_build_object('ok', true);

  elsif p_action = 'history' then
    return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'action', d.action, 'verdict', d.verdict, 'rules', d.rules,
             'target_kind', d.target_kind, 'note', d.note, 'created_at', d.created_at, 'actor_name', coalesce(p.display_name, case when d.actor is null then 'Система' else 'Пользователь' end)) order by d.id desc)
      from (select * from gimmi_v151_safety.decisions order by id desc limit 100) d left join public.profiles p on p.id = d.actor), '[]'::jsonb);

  elsif p_action = 'rules' then
    return jsonb_build_object('can_edit', v_owner, 'rules', coalesce((select jsonb_agg(jsonb_build_object(
        'code', r.code, 'scope', r.scope, 'kind', r.kind, 'severity', r.severity, 'section', r.section, 'title', r.title,
        'message', r.message, 'advice', r.advice, 'pattern', r.pattern, 'allow_pattern', r.allow_pattern, 'enabled', r.enabled,
        'hits', (select count(*) from gimmi_v151_safety.chat_events e where e.rule_code = r.code)
              + (select count(*) from gimmi_v151_safety.queue q where q.kind <> 'sender' and r.code = any(q.rules)),
        'confirmed', (select count(*) from gimmi_v151_safety.decisions d where d.verdict = 'confirmed' and r.code = any(d.rules)),
        'false_positive', (select count(*) from gimmi_v151_safety.decisions d where d.verdict = 'false_positive' and r.code = any(d.rules)),
        'not_fraud', (select count(*) from gimmi_v151_safety.chat_events e where e.rule_code = r.code and e.recipient_ok))
      order by r.scope, r.severity, r.code) from gimmi_v151_safety.rules r), '[]'::jsonb));

  elsif p_action = 'rule_toggle' then
    update gimmi_v151_safety.rules set enabled = coalesce((p_data->>'enabled')::boolean, false), updated_by = v_me, updated_at = now()
     where code = p_data->>'code' returning * into v_r;
    if v_r.code is null then raise exception 'Правило не найдено' using errcode = 'P0002'; end if;
    perform gimmi_v151_safety.log(null, null, case when v_r.enabled then 'rule_on' else 'rule_off' end, null, array[v_r.code], 'rule', null, null);
    return jsonb_build_object('ok', true, 'enabled', v_r.enabled);

  elsif p_action = 'rule_save' then
    if not v_owner then raise exception 'Изменять выражения правил может только владелец площадки' using errcode = '42501'; end if;
    v_code := lower(pg_catalog.btrim(coalesce(p_data->>'code', '')));
    -- Новое правило не должно задевать контрольные безопасные фразы.
    select s.body into v_bad from gimmi_v151_safety.samples s
     where s.scope = p_data->>'scope' and s.expect = 'allow'
       and pg_catalog.regexp_replace(gimmi_v151_safety.norm(s.body), coalesce(nullif(p_data->>'allow_pattern', ''), '(?!)'), ' ', 'g') ~ (p_data->>'pattern')
     limit 1;
    if v_bad is not null then raise exception 'Правило задевает безопасную фразу «%». Уточните выражение или добавьте исключение.', v_bad using errcode = '22023'; end if;
    insert into gimmi_v151_safety.rules(code, scope, kind, severity, section, title, message, advice, pattern, allow_pattern, enabled, updated_by)
    values (v_code, p_data->>'scope', coalesce(nullif(p_data->>'kind', ''), 'custom'), p_data->>'severity', nullif(p_data->>'section', ''),
            p_data->>'title', p_data->>'message', nullif(p_data->>'advice', ''), p_data->>'pattern', nullif(p_data->>'allow_pattern', ''),
            coalesce((p_data->>'enabled')::boolean, true), v_me)
    on conflict (code) do update set scope = excluded.scope, kind = excluded.kind, severity = excluded.severity, section = excluded.section,
      title = excluded.title, message = excluded.message, advice = excluded.advice, pattern = excluded.pattern,
      allow_pattern = excluded.allow_pattern, enabled = excluded.enabled, updated_by = v_me, updated_at = now();
    perform gimmi_v151_safety.log(null, null, 'rule_save', null, array[v_code], 'rule', null, null);
    return jsonb_build_object('ok', true);

  elsif p_action = 'test' then
    -- Проверка произвольного текста правилами (для модератора; текст никуда не сохраняется).
    return coalesce((select jsonb_agg(to_jsonb(h)) from gimmi_v151_safety.scan(pg_catalog.left(coalesce(p_data->>'text', ''), 2000), coalesce(p_data->>'scope', 'listing')) h), '[]'::jsonb);
  end if;
  raise exception 'Неизвестное действие' using errcode = '22023';
end $f$;
revoke all on function public.gimmi_safety_admin_v151(text, jsonb) from public, anon;
grant execute on function public.gimmi_safety_admin_v151(text, jsonb) to authenticated;

/* ---------- Хранение: события чатов не храним дольше 180 дней ---------- */
create or replace function gimmi_v151_safety.cleanup()
returns void language sql security definer set search_path = '' as $f$
  delete from gimmi_v151_safety.chat_events where created_at < now() - interval '180 days';
  delete from gimmi_v151_safety.decisions where created_at < now() - interval '365 days';
$f$;
revoke all on function gimmi_v151_safety.cleanup() from public, anon, authenticated;
do $$ begin
  if to_regclass('gimmi_ops_v151.tasks') is not null then
    insert into gimmi_ops_v151.tasks(name, fn, every, priority) values ('safety_cleanup_v151', 'gimmi_v151_safety.cleanup()', interval '1 day', 80)
    on conflict (name) do update set fn = excluded.fn, every = excluded.every;
  end if; end $$;

revoke all on all functions in schema gimmi_v151_safety from public, anon, authenticated;

/* ---------- Данные: разделы, словари, правила, контрольные фразы ---------- */

insert into gimmi_v151_safety.sections(anchor, num, title) values
 ('medicine', 4, 'Медицина и здоровье'), ('tobacco-alcohol', 5, 'Табак, никотин и алкоголь'),
 ('drugs', 6, 'Наркотические и иные запрещённые вещества'), ('weapons', 7, 'Оружие, боеприпасы и сопутствующие предложения'),
 ('flora-fauna', 8, 'Флора и фауна'), ('finance', 9, 'Финансовые услуги, ценности и валюта'),
 ('ip', 10, 'Интеллектуальные права и контрафакт'), ('data-accounts', 11, 'Данные, аккаунты и программное обеспечение'),
 ('surveillance', 12, 'Устройства и программы для слежения и обхода ограничений'), ('documents', 13, 'Документы и идентификаторы'),
 ('adult', 14, 'Товары и услуги для взрослых'), ('transport', 15, 'Транспортная безопасность'), ('education', 16, 'Обучение и экзамены'),
 ('gambling', 17, 'Азартные игры и лотереи'), ('tickets', 18, 'Билеты и мероприятия'), ('deception', 19, 'Подмена статуса и обман'),
 ('realty', 20, 'Недвижимость'), ('restricted', 21, 'Ресурсы и объекты ограниченного доступа'),
 ('dangerous', 22, 'Потенциально опасные товары и товары с неясным назначением'), ('spiritual', 23, 'Трансцендентные практики и религия'),
 ('work', 24, 'Работа'), ('no-value', 25, 'Товары и предложения без потребительской ценности'), ('public', 26, 'Общественно значимые ситуации')
on conflict (anchor) do update set num = excluded.num, title = excluded.title;

insert into gimmi_v151_safety.allowlist(scope, pattern, note) values
 ('chat', '(?:без|никакой|никаких|не нужна|не нужно|не надо|не требуется|не беру|не берем|не прошу) предоплат[а-я]*|предоплат[а-я]* (?:не нужна|не нужно|не надо|не требуется|не беру|не берем|не прошу)', 'Отказ от предоплаты'),
 ('chat', '(?:https?://)?(?:www\.)?(?:[a-z0-9-]+\.)*(?:ozon\.ru|wildberries\.ru|wb\.ru|market\.yandex\.ru|yandex\.ru|ya\.ru|avito\.ru|youla\.ru|cdek\.ru|pochta\.ru|boxberry\.ru|dns-shop\.ru|mvideo\.ru|eldorado\.ru|citilink\.ru|lamoda\.ru|megamarket\.ru|aliexpress\.ru|aliexpress\.com|gosuslugi\.ru|kraftka98\.github\.io|гими\.рф|2gis\.ru|google\.com|youtube\.com|youtu\.be|apple\.com|samsung\.com|lemanapro\.ru|leroymerlin\.ru|petrovich\.ru|vseinstrumenti\.ru|drom\.ru|auto\.ru|cian\.ru|hh\.ru)(?=/|[^a-z0-9-]|\.(?:[^a-z]|$)|$)(?:/[^ ]*)?', 'Официальные сайты магазинов и служб доставки'),
 ('listing', '(?:о вреде|вред[а-я]*|против|профилактик[а-я]*|борьб[а-я]* с|тест[а-я]* на|экспресс[ -]тест[а-я]*)(?: [а-я]+)? (?:наркотик[а-я]*|наркотическ[а-я]*|курени[а-я]*|алкогол[а-я]*)', 'Профилактика и тесты'),
 ('listing', '(?:бросить|бросаю|отказ[а-я]* от|помощь в отказе от) (?:курени[а-я]*|сигарет[а-я]*|никотин[а-я]*|алкогол[а-я]*)', 'Помощь бросающим')
on conflict (scope, pattern) do nothing;

insert into gimmi_v151_safety.rules(code, scope, kind, severity, section, title, message, advice, pattern, allow_pattern, builtin) values
/* ---- Чаты ---- */
('chat_sms_code', 'chat', 'sms_code', 'high', 'deception', 'Просьба сообщить код из SMS',
 'Собеседник просит код из SMS, push-уведомления или банка.',
 'Никому не сообщайте коды из SMS и push-уведомлений — ни продавцу, ни покупателю, ни «поддержке». По ним крадут деньги и аккаунты.',
 '(?:^|[^а-яa-z0-9])код[а-я]* (?:из|с|в|от) (?:смс|sms|сообщени[а-я]*|пуш[а-я]*|push|уведомлени[а-я]*|банк[а-я]*|приложени[а-я]* банк)|(?:смс|sms)[ -]?(?:код|пароль)|(?:смс|sms|пуш|push)[^.!?]{0,30}(?:^|[^а-яa-z0-9])(?:код|цифр)|(?:назови|назовите|продиктуй|продиктуйте|скажи|скажите|сообщи|сообщите|пришли|пришлите|скинь|скиньте|отправь|отправьте|напиши|напишите|введи|введите),?(?: [а-я]+,?){0,4} (?:код|цифры)(?:[^а-яa-z0-9]|$)|цифр[а-я]* (?:котор[а-я]*|что) (?:придут|пришли|пришл[а-я]|приходят|прийдут)|код[а-я]* (?:подтверждени[а-я]*|который (?:пришел|придет|прийдет)|что (?:пришел|придет))|3[ -]?d[ -]?secure|(?:^|[^а-яa-z0-9])3ds(?:[^а-яa-z0-9]|$)|одноразов[а-я]* (?:код|пароль)',
 '(?:трек|промо)[ -]?код[а-я]*|код[а-я]* (?:от )?(?:домофона|подъезда|двери|калитки|ворот|товара|модели|ошибки|цвета|краски|региона|детали|запчасти|двигателя|оттенка|замка|сейфа|чемодана|отслеживани[а-я]*|для отслеживани[а-я]*)', true),
('chat_card_secret', 'chat', 'card_data', 'high', 'deception', 'Запрос секретных данных карты',
 'Собеседник просит CVV/CVC, срок действия или полный номер карты.',
 'Для перевода достаточно номера телефона. Никогда не сообщайте CVV/CVC, срок действия карты и коды — это нужно только мошенникам.',
 '(?:^|[^а-яa-z0-9])(?:cvv2?|cvc2?|свв|цвв)(?:[^а-яa-z0-9]|$)|(?:три|3|последние) цифр[а-я]* (?:на|с) (?:обороте|обратной|задней|оборотной)|срок[а-я]* действия (?:вашей |твоей |банковской )?карт|(?:полный|весь|целиком) номер[а-я]* (?:вашей |твоей |банковской )?карт|номер[а-я]* карт[а-я]* (?:и|,) срок|(?:фото|фотографи[а-я]*|скан[а-я]*) (?:вашей |твоей |своей )?(?:банковской )?карт[а-я]* (?:с )?(?:двух|обеих)',
 null, true),
('chat_password', 'chat', 'password', 'high', 'deception', 'Запрос пароля или ПИН-кода',
 'Собеседник просит пароль, ПИН-код или кодовое слово.',
 'Не сообщайте пароли, ПИН-коды и кодовые слова — даже «для проверки» или «для зачисления денег».',
 'логин[а-я]* и парол|парол[а-я]* (?:от|к) (?:почт|госуслуг|аккаунт|личн[а-я]* кабинет|банк|сбер|тинькофф|т-банк|втб|авито|телеграм|вк|вконтакте|whatsapp|ватсап|приложени|карт|гимми|гими|сайт)|(?:назови|назовите|продиктуй|продиктуйте|скажи|скажите|сообщи|сообщите|пришли|пришлите|скинь|скиньте|дай|дайте|напиши|напишите|отправь|отправьте)(?: [а-я]+){0,3} (?:парол|пин|pin|кодов[а-я]* слов)|(?:пин|pin)[ -]?код[а-я]* (?:от |к )?(?:карт|банк)|кодов[а-я]* слов[а-я]* (?:от|для|банк)',
 'парол[а-я]* (?:от|к|для) (?:wi ?-?fi|вай ?-?фа[яй]|вайфа[яй]|wifi|роутера|сети|домофона)', true),
('chat_prepay_card', 'chat', 'prepay', 'high', 'deception', 'Просьба о предоплате переводом',
 'Собеседник просит перевести предоплату на карту, по номеру или на кошелёк.',
 'Не переводите предоплату незнакомым людям: ГИММИ не хранит деньги и не сможет их вернуть. Платите при получении, после проверки товара.',
 'предоплат[а-я]*[^.!?]{0,60}(?:на карт|карт[а-я]* |перевод|перевед|переки|скинь|скиньте|закин|сбп|по номеру|на номер|на сч[е]т|qiwi|киви|юмани|yoomoney|крипт|usdt|биткоин)|(?:переведи|переведите|перекинь|перекиньте|скинь|скиньте|закинь|закиньте|отправь|отправьте|оплати|оплатите|внеси|внесите)(?: [а-я0-9%]+){0,5} (?:на карт|на номер|по номеру|на сч[е]т|по сбп|через сбп|на киви|на кошел|на qiwi|на юмани)|(?:задаток|залог|бронь|бронировани[а-я]*)[^.!?]{0,40}(?:перевед|переведи|переки|скинь|скиньте|на карт|по номеру|по сбп)|(?:100|сто) ?% ?предоплат|полн[а-я]* предоплат',
 null, true),
('chat_messenger_prepay', 'chat', 'messenger_prepay', 'high', 'deception', 'Уход в мессенджер с предоплатой',
 'Собеседник предлагает перейти в мессенджер и упоминает предоплату.',
 'Переписка вне ГИММИ не защищена. Не соглашайтесь на предоплату в мессенджерах и не переходите по ссылкам оттуда.',
 '(?:telegram|телеграм[а-я]*|(?:^|[^а-яa-z0-9])(?:тг|tg)(?:[^а-яa-z0-9]|$)|whats ?app|ватсап[а-я]*|вацап[а-я]*|вотсап[а-я]*|viber|вайбер[а-я]*|t\.me/|wa\.me/).{0,200}предоплат|предоплат.{0,200}(?:telegram|телеграм|(?:^|[^а-яa-z0-9])(?:тг|tg)(?:[^а-яa-z0-9]|$)|whats ?app|ватсап|вацап|вотсап|viber|вайбер|t\.me/|wa\.me/)',
 null, true),
('chat_messenger', 'chat', 'messenger', 'medium', 'deception', 'Предложение перейти в мессенджер',
 'Собеседник предлагает продолжить общение в другом мессенджере.',
 'Безопаснее общаться в чате ГИММИ: здесь сохраняется история и можно пожаловаться. Не переводите деньги по просьбе из мессенджера.',
 '(?:пиши|пишите|напиши|напишите|давай|давайте|перейдем|перейдите|переходи|переходите|добавь|добавьте|свяжемся|свяжитесь|продолжим|ответь|ответьте|жду)(?: [а-я]+){0,3} (?:в|на|во) (?:telegram|телеграм[а-я]*|телег[а-я]|тг|tg|whats ?app|ватсап[а-я]*|вацап[а-я]*|вотсап[а-я]*|viber|вайбер[а-я]*)|t\.me/|wa\.me/|(?:^|[^а-яa-z0-9])@[a-z][a-z0-9_]{4,}',
 null, true),
('chat_short_link', 'chat', 'link', 'high', 'deception', 'Сокращённая ссылка',
 'В сообщении сокращённая ссылка — не видно, куда она ведёт.',
 'Не открывайте сокращённые ссылки от незнакомых людей и не вводите на открывшейся странице данные карты и коды.',
 '(?:^|[^a-z0-9.-])(?:bit\.ly|bitly\.com|tinyurl\.com|clck\.ru|goo\.gl|cutt\.ly|is\.gd|ow\.ly|rebrand\.ly|shorturl\.at|vk\.cc|u\.to|qps\.ru|tiny\.cc|rb\.gy|t\.co|s\.id|v\.gd|surl\.li|kurl\.ru|lnkd\.in)/',
 null, true),
('chat_ip_link', 'chat', 'link', 'high', 'deception', 'Ссылка на IP-адрес',
 'Ссылка ведёт не на сайт с названием, а на IP-адрес.',
 'Настоящие магазины и службы доставки не присылают ссылки с цифровым адресом. Не открывайте такую ссылку.',
 'https?://(?:[0-9]{1,3}\.){3}[0-9]{1,3}|(?:^|[^0-9.])(?:[0-9]{1,3}\.){3}[0-9]{1,3}(?::[0-9]{2,5})?/',
 null, true),
('chat_punycode', 'chat', 'link', 'high', 'deception', 'Ссылка с подменой букв',
 'Адрес ссылки записан в punycode (xn--): так маскируют поддельные сайты под известные.',
 'Не переходите по ссылке и не вводите на этом сайте данные карты, пароли и коды.',
 'xn--', null, true),
('chat_lookalike_domain', 'chat', 'phish_domain', 'high', 'deception', 'Поддельный адрес доставки или площадки',
 'Ссылка похожа на адрес известной службы доставки или площадки, но ведёт на другой сайт.',
 'Проверяйте адрес: настоящие сайты — cdek.ru, pochta.ru, boxberry.ru, avito.ru. Не вводите данные карты на страницах «для получения оплаты» или «оформления доставки».',
 '(?:^|[^a-zа-я0-9])[a-zа-я0-9-]*(?:cdek|sdek|сдэк|сдек|boxber+y|боксбер+и|pochta|почта|avito|av[1il]to|авито|youla|юла|ozon|0zon|озон|wildber+ies|dostavista|dostavka|доставк|delivery|deliver|garant|bezopasn|safe-?deal|sdelka|oplata|оплата|payment|poluchi|poluchen|receive|refund|vozvrat)[a-zа-я0-9-]*\.(?:[a-z]{2,10}|рф|рус)(?:[^a-zа-я0-9]|$)',
 null, true),
('chat_phish_url', 'chat', 'phish_url', 'high', 'deception', 'Ссылка на страницу оплаты или получения денег',
 'Ссылка ведёт на сторонний сайт «оплаты», «доставки» или «получения денег».',
 'ГИММИ не присылает ссылок на оплату и получение денег. Не вводите на таких страницах данные карты и коды из SMS.',
 '(?:https?://|www\.)[^ ]*(?:pay|oplat|dostav|deliver|safe|garant|bezopas|sdelk|deal|wallet|card|karta|bank|secure|verif|confirm|login|vozvrat|refund|poluch|receive|money|perevod|transfer)',
 null, true),
('chat_link', 'chat', 'link', 'medium', 'deception', 'Ссылка на внешний сайт',
 'В сообщении ссылка на внешний сайт.',
 'Проверьте адрес перед переходом. Не вводите данные карты и коды на сайтах, куда вас отправил собеседник.',
 'https?://|(?:^|[^a-z0-9@.-])www\.|(?:^|[^a-z0-9@.-])[a-z0-9-]{2,}\.(?:ru|com|net|org|online|site|store|shop|xyz|top|info|pro|link|click|io|su|biz|club|app|icu|live|space|website|fun|buzz|cc|ws|tk|ml|ga|cf|gq)(?:/|[^a-z0-9]|$)|(?:^|[^а-яa-z0-9@.-])[а-я0-9-]{2,}\.(?:рф|рус)(?:/|[^а-я0-9]|$)',
 null, true),
('chat_fake_support', 'chat', 'impersonation', 'high', 'deception', 'Сообщение от имени поддержки или банка',
 'Собеседник представляется службой поддержки, безопасности, банком или администрацией.',
 'Поддержка ГИММИ не пишет в чат сделки и не просит коды, данные карты или переход по ссылкам. Сотрудники банков не пишут в мессенджерах.',
 '(?:вам пишет|вас беспокоит|беспокоит|с вами связ[а-я]*|я из|мы из|я сотрудник|я специалист)(?: [а-я]+){0,2} (?:служб[а-я]* (?:безопасност|поддержк)|поддержк[а-я]*|администраци[а-я]* (?:сайта|гимми|гими|площадки)|сотрудник[а-я]* (?:банка|сбер|поддержки)|банк[а-я]*|центробанк|цб рф|госуслуг)|служб[а-я]* безопасност[а-я]* (?:банка|сбер|гимми|гими)|подтверд[а-я]* (?:аккаунт|профиль|личност|карт)[а-я]* по ссылк|ваш[а-я]* (?:аккаунт|профиль|объявлени[а-я]*) (?:будет )?(?:заблокир|удал)',
 null, true),
('chat_money_link', 'chat', 'payout_link', 'high', 'deception', 'Ссылка «для получения денег»',
 'Собеседник предлагает получить деньги или возврат по ссылке или через форму.',
 'Чтобы получить деньги, не нужно переходить по ссылкам и вводить данные карты. Это частая схема обмана продавцов.',
 '(?:получ[а-я]*|зачисл[а-я]*|вернуть|возврат[а-я]*|принять|принятия)(?: [а-я]+){0,2} (?:деньг|денег|средств|оплат|платеж|перевод|выплат)[^.!?]{0,50}(?:по ссылк|ссылк|перейд|форм|анкет)|(?:перейдите|перейди|перейти|нажмите|нажми|откройте|открой|заполните|заполни)(?: [а-я]+){0,2} (?:по )?(?:ссылк|форм|анкет)[а-я]*[^.!?]{0,50}(?:получ|оплат|подтверд|деньг|денег|доставк|заказ|возврат|выплат)',
 null, true),
('chat_fake_delivery', 'chat', 'fake_delivery', 'high', 'deception', 'Подозрение на поддельную доставку',
 'Собеседник присылает «оформленную доставку» со ссылкой на оплату или подтверждение.',
 'Оформляйте доставку только сами на официальном сайте службы. Не переходите по ссылкам «на оформление доставки» и не платите «страховку» по ссылке.',
 '(?:сдэк|сдек|cdek|боксберри|boxberry|почт[а-я]* росси[а-я]*|авито ?доставк[а-я]*|доставк[а-я]* (?:авито|юл[аы]|гимми|гими|озон|ozon)|юла ?доставк[а-я]*|dpd|пэк|деловы[а-я]* лини[а-я]*|яндекс ?доставк[а-я]*|курьер[а-я]*)[^.!?]{0,80}(?:по ссылк|ссылк[а-я]* (?:на|для) (?:оплат|оформлени|получени|подтвержд)|оплат[а-я]* (?:страховк|комисси|налог)|подтверд[а-я]* (?:получени|доставк|адрес)[а-я]* по)|(?:оформил|оформила|оформлю|создал|создала)(?: [а-я]+){0,2} (?:безопасн[а-я]* сделк|доставк)[^.!?]{0,60}(?:ссылк|перейд)',
 null, true),
('chat_fee_scam', 'chat', 'fee', 'high', 'deception', 'Просьба оплатить «комиссию» или «страховку»',
 'Собеседник просит доплатить комиссию, страховку, налог или «активацию».',
 'Для получения денег или посылки ничего доплачивать не нужно. Требование «комиссии», «страховки» или «налога» — признак обмана.',
 '(?:оплатите|оплати|оплатить|переведите|переведи|внесите|внеси|заплатите|заплати|доплатите|доплати)(?: [а-я0-9]+){0,2} (?:страховк|комисси|налог|пошлин|разблокировк|активаци|верификаци|гарантийн[а-я]* взнос)',
 null, true),
('chat_remote_access', 'chat', 'remote', 'high', 'deception', 'Просьба установить программу удалённого доступа',
 'Собеседник предлагает установить программу удалённого доступа к телефону или компьютеру.',
 'Не устанавливайте программы удалённого доступа по просьбе собеседника — через них похищают деньги из банковских приложений.',
 'anydesk|any desk|teamviewer|team viewer|rustdesk|энидеск|эни деск|тимвьювер|aspia|getscreen|удаленн[а-я]* доступ[а-я]* к (?:телефон|компьютер|смартфон)',
 null, true),
('chat_qr', 'chat', 'qr', 'high', 'deception', 'QR-код «для получения денег»',
 'Собеседник просит отсканировать QR-код, чтобы «получить деньги».',
 'Не сканируйте QR-коды «для получения денег»: так подтверждают платёж с вашего счёта.',
 '(?:отсканир[а-я]*|сканир[а-я]*|наведите камеру)(?: [а-я]+){0,2} (?:qr|кьюар|куар)[^.!?]{0,60}(?:получ|деньг|денег|оплат|доставк)',
 null, true),
('chat_card_number', 'chat', 'card_number', 'medium', 'deception', 'Номер карты в сообщении',
 'В сообщении номер банковской карты — возможно, просьба перевести деньги.',
 'Не переводите деньги на карту незнакомцу до получения товара. Платите после проверки покупки.',
 '(?:^|[^0-9])(?:[0-9][ -]?){15,18}[0-9](?:[^0-9]|$)',
 null, true),

/* ---- Публикации: однозначные запреты (block) ---- */
('goods_firearms', 'listing', 'weapons', 'block', 'weapons', 'Оружие',
 'оружие, его части и травматические пистолеты на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:огнестрел[а-я]*|травмат[а-я]*|пистолет[а-я]* (?:макарова|пм|глок|glock|травматическ[а-я]*|боев[а-я]*|огнестрельн[а-я]*|стартов[а-я]*|сигнальн[а-я]*|газов[а-я]*)|(?:боев[а-я]*|травматическ[а-я]*|огнестрельн[а-я]*|нарезн[а-я]*|гладкоствольн[а-я]*|охотничь?[а-я]*|газов[а-я]*) (?:оружи|пистолет|ружь|карабин|винтовк|револьвер|ствол)|ружь[еяюи][а-я]*|двустволк[а-я]*|винтовк[а-я]*|револьвер[а-я]*|обрез (?:ружья|ствола)|автомат (?:калашникова|ак)|ак ?-?(?:47|74)(?:[^0-9]|$)|сайг[аиу](?:[^а-я]|$)|оружи[еяю](?:[^а-яa-z0-9]|$)|самопал[а-я]*|пулемет[а-я]*)',
 '(?:чехол|чехлы|кейс[а-я]*|сейф[а-я]*|шкаф[а-я]*|ремень|ремни|набор[а-я]* для чистки|чистк[а-я]*|смазк[а-я]*|подставк[а-я]*|стойк[а-я]*|пирамид[а-я]*|подсумок|кобур[а-я]*)(?: [а-я]+){0,2} (?:для|под) (?:оружия|ружья|ружей|ружье|пистолета|пистолетов|карабина|винтовки|винтовок|стволов)|(?:чистк|смазк|обслуживани|хранени|перевозк)[а-я]* (?:оружия|ружья|ружей|пистолета|карабина|винтовки)|(?:газов[а-я]* )?(?:монтажн|гвоздезабивн|строительн|дюбельн)[а-я]* (?:газов[а-я]* )?пистолет[а-я]*(?: газов[а-я]*)?|пистолет[а-я]* газов[а-я]* (?:монтажн|гвоздезабивн|строительн|дюбельн)[а-я]*|оружейн[а-я]*|(?:игрушечн[а-я]*|водян[а-я]*|детск[а-я]*|пластмассов[а-я]*|пластиков[а-я]*|сувенирн[а-я]*|макет[а-я]*|страйкбольн[а-я]*|орбибольн[а-я]*|пейнтбольн[а-я]*|лазерн[а-я]*) (?:[а-я]+ )?(?:оружие|ружье|ружья|винтовк[а-я]*|автомат[а-я]*|револьвер[а-я]*|пистолет[а-я]*|бластер[а-я]*)', true),
('goods_ammo', 'listing', 'weapons', 'block', 'weapons', 'Боеприпасы и порох',
 'патроны, боеприпасы, порох и их компоненты на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:патрон[а-я]* (?:калибр[а-я]*|(?:12|16|20|28|32|9|5[.,]45|7[.,]62|5[.,]56|22|308|223|366|410) ?(?:калибр[а-я]*|кал|lr|win|ткм|магнум)|(?:9|5[.,]45|7[.,]62|5[.,]56|9x18|9x19|7[.,]62x39) ?мм|для (?:ружь|пистолет|карабин|винтовк|травмат|сайги|вепря|оружия|охоты)|охотничь?[а-я]*|боев[а-я]*|травматическ[а-я]*|холост[а-я]*)|(?:охотничь?[а-я]*|боев[а-я]*|травматическ[а-я]*|холост[а-я]*|нарезн[а-я]*) патрон[а-я]*|боеприпас[а-я]*|порох(?:а|ом|у)?(?:[^а-яa-z0-9]|$)|дробь (?:для|охотнич)|гильз[а-я]* (?:для|охотнич|латунн)|капсюл[а-я]*)',
 null, true),
('goods_silencer', 'listing', 'weapons', 'block', 'weapons', 'Приспособления для бесшумной стрельбы',
 'приспособления для бесшумной стрельбы на площадке запрещены.', null,
 '(?:глушител[а-я]*|дткп|саундмодератор[а-я]*)(?: [а-я]+){0,2} (?:для|на) (?:оружи|ружь|пистолет|карабин|винтовк|пневматик|сайг|вепр|пм(?:[^а-я]|$)|ак(?:[^а-я]|$))|(?:^|[^а-яa-z0-9])дткп|саундмодератор|бесшумн[а-я]* стрельб',
 null, true),
('goods_cold_weapons', 'listing', 'weapons', 'block', 'weapons', 'Кастеты и кистени',
 'кастеты, кистени и подобные предметы запрещены законом.', null,
 '(?:^|[^а-яa-z0-9])(?:кастет[а-я]*|кистен[ья][а-я]*)', null, true),
('goods_explosives', 'listing', 'weapons', 'block', 'weapons', 'Взрывчатые вещества',
 'взрывчатые вещества, взрывные устройства и их компоненты на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:взрывчат[а-я]*|взрывн[а-я]* (?:устройств|веществ)[а-я]*|тротил[а-я]*|гексоген[а-я]*|аммонал[а-я]*|пластит[а-я]*|детонатор[а-я]*|бикфордов[а-я]*|динамит[а-я]*|(?:боев|ручн|светошумов|учебно-боев)[а-я]* гранат[а-я]*|гранат[а-я]* (?:рг|ф-?1|боев|ручн)[а-я0-9]*|(?:изготов|сдела|собра)[а-я]* (?:бомб|взрывчат|самодельн[а-я]* взрыв)[а-я]*)',
 null, true),
('goods_pyro_pro', 'listing', 'dangerous', 'block', 'dangerous', 'Профессиональная пиротехника',
 'пиротехника IV–V класса и профессиональная пиротехника продаются только по лицензии и на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:пиротехник[а-я]* (?:[а-я]+ )?(?:iv|v|4|5|четверт[а-я]*|пят[а-я]*)[ -]?(?:го )?класс[а-я]*|(?:iv|v|4|5)[ -]?(?:го )?класс[а-я]* (?:опасности )?пиротехник[а-я]*|профессиональн[а-я]* (?:пиротехник|фейерверк|салют)[а-я]*)',
 null, true),
('goods_tobacco', 'listing', 'tobacco', 'block', 'tobacco-alcohol', 'Табак, никотин и курительные устройства',
 'табак, сигареты, никотинсодержащая продукция, вейпы и кальяны на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:сигарет[а-я]*|сигар(?:а|ы|у)?(?:[^а-яa-z0-9]|$)|сигарилл[а-я]*|папирос[а-я]*|табак[а-я]*|табачн[а-я]* (?:издели|продукци|смес)[а-я]*|вейп[а-я]*|vape|(?:под|pod)[ -]?систем[а-я]*|жидкост[а-я]* для (?:вейп|электронн|под|pod)[а-я]*|никотин[а-я]*|снюс[а-я]*|насва[йя]|кальян[а-я]*|айкос|iqos|стики для (?:айкос|iqos|glo|lil)|самокрутк[а-я]*|махорк[а-я]*)',
 '(?:табачн|коньячн)[а-я]* (?:цвет[а-я]*|оттен[а-я]*)|цвет[а-я]* (?:табак[а-я]*|сигар[а-я]*)|прикуривател[а-я]*', true),
('goods_alcohol', 'listing', 'alcohol', 'block', 'tobacco-alcohol', 'Алкоголь',
 'алкогольные напитки, включая домашние, и их доставка на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:алкогол[а-я]*|спиртн[а-я]*|водк[а-я]*|водочк[а-я]*|коньяк[а-я]*|виски(?:[^а-яa-z0-9]|$)|бренди|текил[а-я]*|ликер[а-я]*|абсент[а-я]*|самогон(?:а|ом|у)?(?:[^а-яa-z0-9]|$)|брага|браги|медовух[а-я]*|настойк[а-я]* на (?:спирту|водке|самогоне|коньяке)|шампанск[а-я]*|игрист[а-я]* вин[а-я]*|вин(?:о|а|ом|у)(?:[^а-яa-z0-9]|$)|(?:красн|бел|сух|полусух|полуслад|домашн|грузинск|крымск)[а-я]* вин(?:о|а|ом|у)(?:[^а-яa-z0-9]|$)|пив(?:о|а|ом|у)(?:[^а-яa-z0-9]|$)|пивк[оау](?:[^а-яa-z0-9]|$)|сидр[а-я]*|спирт(?:а|ом|у)?(?:[^а-яa-z0-9]|$)|чач[аиу](?:[^а-яa-z0-9]|$)|джин[ -]тоник)',
 '(?:бокал|фужер|шкаф|холодильник|штопор|декантер|графин|стакан|открывалк|аэратор|стеллаж|полк|подставк|набор|камн|кулер|ведерк|пробк|этикетк|рюмк|стопк|кружк)[а-я]*(?: [а-я]+)? (?:для|под) (?:вина|вин|виски|коньяка|пива|шампанского|водки|ликера|бренди|сидра)|безалкогольн[а-я]* (?:[а-я]+ )?(?:пив|вин|сидр|шампанск|напит)[а-я]*|без алкогол[а-я]*|винн[а-я]* (?:шкаф|холодильник)[а-я]*|(?:самогонн|дистилляцион)[а-я]* (?:аппарат|колонн|куб)[а-я]*|дистиллятор[а-я]*|пивоварн[а-я]*|алкоголизм[а-я]*|алкогольн[а-я]* зависимост[а-я]*|алкотестер[а-я]*|(?:изопропилов|нашатырн|муравьин|борн|камфорн|салицилов)[а-я]* спирт[а-я]*|спирт[а-я]* (?:изопропилов|для (?:чистки|протирки|горелки|спиртовки))[а-я]*|(?:седые|седина на) виски|виски[ -]?стоун[а-я]*', true),
('goods_drugs', 'listing', 'drugs', 'block', 'drugs', 'Наркотические и психотропные вещества',
 'наркотические и психотропные вещества, их аналоги, прекурсоры и «работа» с ними запрещены законом.', null,
 '(?:^|[^а-яa-z0-9])(?:наркот[а-я]*|мефедрон[а-я]*|меф(?:а|ом|у)?(?:[^а-яa-z0-9]|$)|амфетамин[а-я]*|метамфетамин[а-я]*|героин[а-я]*|кокаин[а-я]*|гашиш[а-я]*|марихуан[а-я]*|каннабис[а-я]*|канабис[а-я]*|анаш[аи](?:[^а-я]|$)|спайс[а-я]*|соль (?:для курения|альфа)|альфа ?-?pvp|a-?pvp|лсд(?:[^а-я]|$)|lsd(?:[^a-z]|$)|экстази|мдма|mdma|мдпв|псилоциб[а-я]*|галлюциноген[а-я]*|бошк[аиу](?:[^а-я]|$)|шишк[аи] (?:гидро|канабис|конопл)[а-я]*|гидропонк[а-я]*|курительн[а-я]* смес[а-я]*|миксы для курения|кладмен[а-я]*|закладчик[а-я]*|раскладчик[а-я]*|оплат[а-я]* за (?:каждый |один )?адрес|прекурсор[а-я]*|психотроп[а-я]*|опиат[а-я]*|опиум[а-я]*|макова[яй] солом[а-я]*|семен[а-я]* (?:конопли|канабиса|каннабиса)|закис[а-я]* азота (?:для вдыхания|шарик)[а-я]*|веселящ[а-я]* газ[а-я]*|шарик[а-я]* с газом|ксанакс[а-я]*|трамадол[а-я]*|фентанил[а-я]*|метадон[а-я]*)',
 '(?:тест[а-я]*|экспресс[ -]тест[а-я]*) на наркотик[а-я]*|антинаркотическ[а-я]*', true),
('goods_rx_drugs', 'listing', 'medicine', 'block', 'medicine', 'Рецептурные и сильнодействующие препараты',
 'рецептурные и сильнодействующие препараты, гормоны и органы человека на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:рецептурн[а-я]*|без рецепта (?:врача )?(?:антибиотик|снотворн|транквилизатор|антидепрессант|обезболивающ|гормон|инсулин|препарат|лекарств|таблет)[а-я]*|(?:лекарств|препарат|таблет)[а-я]* без рецепта|снотворн[а-я]*|транквилизатор[а-я]*|антидепрессант[а-я]*|нейролептик[а-я]*|феназепам[а-я]*|фенибут[а-я]*|прегабалин[а-я]*|тропикамид[а-я]*|кодеин[а-я]*|оксикодон[а-я]*|морфин(?:[^г]|$)|алпразолам[а-я]*|золпидем[а-я]*|сибутрамин[а-я]*|редуксин[а-я]*|габапентин[а-я]*|клоназепам[а-я]*|диазепам[а-я]*|реланиум[а-я]*|анаболик[а-я]*|анаболическ[а-я]*|стероид[а-я]*|тестостерон[а-я]*|соматотропин[а-я]*|гормон[а-я]* роста|кленбутерол[а-я]*|виагр[а-я]*|силденафил[а-я]*|сиалис[а-я]*|тадалафил[а-я]*|инсулин[а-я]*|антибиотик[а-я]*|(?:продам|куплю|продаю) (?:почку|печень|органы|костный мозг)|органы для трансплантац[а-я]*)',
 '(?:ручк|игл|шприц|сумк|чехол|термочехол|холодильник|пенал|контейнер|органайзер)[а-я]*(?: [а-я]+){0,2} (?:для|под) (?:инсулин[а-я]*|лекарств[а-я]*|таблет[а-я]*)|инсулинов[а-я]* (?:шприц|игл|помп|ручк)[а-я]*', true),
('goods_documents', 'listing', 'documents', 'block', 'documents', 'Поддельные документы',
 'официальные документы, справки, дипломы и их изготовление «без оснований» на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:(?:куплю|продам|сделаю|изготовлю|изготовим|нарисую|сделаем|оформлю|оформим|нужен|нужна|нужно|купить|продать|сделать|изготовить|изготовление) (?:[а-я]+ ){0,2}(?:паспорт[а-я]*|диплом[а-я]*|аттестат[а-я]*|удостоверени[а-я]*|водительск[а-я]* прав[а-я]*|права (?:категори|без|кат)[а-я]*|медицинск[а-я]* справк[а-я]*|медсправк[а-я]*|справк[а-я]*|больничн[а-я]*|медкнижк[а-я]*|медицинск[а-я]* книжк[а-я]*|сертификат[а-я]* о (?:вакцинац|прививк)[а-я]*|пропуск[а-я]*|загранпаспорт[а-я]*|военн[а-я]* билет[а-я]*|трудов[а-я]* книжк[а-я]*|свидетельств[а-я]* о (?:рождении|браке|смерти))[^.!?|]{0,40}(?:без (?:обучени|экзамен|сдачи|посещени|осмотра|проверки|очеред|вашего присутствия|присутствия|медкомиссии|врача|прохождения)[а-я]*|задним числом|любого (?:вуза|образца)|с занесением|с проводкой|в реестр|на бланке гознак|гознак)|поддельн[а-я]* (?:документ|паспорт|прав|удостоверени|справк|диплом|печат|штамп|снилс|полис|чек)[а-я]*|фальшив[а-я]* (?:документ|паспорт|прав|справк|диплом)[а-я]*|липов[а-я]* (?:справк|документ|диплом|больничн)[а-я]*|(?:купить|куплю|продам|продаю) (?:больничн[а-я]*|диплом[а-я]*|аттестат[а-я]*|водительск[а-я]* прав[а-я]*)|(?:больничн[а-я]*|справк[а-я]*) (?:задним числом|без (?:посещени|осмотра|врача)[а-я]*)|чек[а-я]* для отчет[а-я]*|фиктивн[а-я]* (?:брак|регистрац|прописк|трудоустройств|директор|учредител)[а-я]*|прописк[а-я]* без проживани[а-я]*|подставн[а-я]* (?:директор|учредител)[а-я]*|государственн[а-я]* наград[а-я]*)',
 null, true),
('goods_transport', 'listing', 'transport', 'block', 'transport', 'Обман в автомобильной сфере',
 'скручивание пробега, отключение систем безопасности, номера и документы «без проверки» на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:(?:скрут[а-я]*|скручу|смотаю|смотать|отмотк[а-я]*|отмотаю|корректировк[а-я]*|коррекци[а-я]*|подмотк[а-я]*) (?:[а-я]+ )?пробег[а-я]*|пробег[а-я]* (?:скрутить|смотать|откатить)|(?:заглушк|обманк)[а-я]* (?:ремн|ремня|ремней|подушк|airbag|srs|эирбег)[а-я]*|(?:изменени|перебивк|перебить|смен[а-я]*|исправлени)[а-я]* (?:vin|вин(?:[^а-я]|$)|номер[а-я]* (?:кузова|двигателя|агрегат))|(?:авто|автомобил|машин)[а-я]* (?:без документов|с перебит|с измененн)[а-я]*|(?:гос)?номер[а-я]* без документов|права без (?:экзамен|обучени|сдачи)[а-я]*|верн(?:ем|у|уть) права|решим вопрос с (?:гибдд|гаи|дпс|инспектор)[а-я]*|убер(?:ем|у) штрафы|диагностическ[а-я]* карт[а-я]* без (?:осмотра|приезда|машины|авто|тех)[а-я]*|техосмотр[а-я]* без (?:осмотра|машины|авто|приезда)|осаго без (?:осмотра|проверки))',
 null, true),
('goods_personal_data', 'listing', 'data-accounts', 'block', 'data-accounts', 'Персональные данные, аккаунты, взлом',
 'базы персональных данных, «пробив», чужие аккаунты и сим-карты, взлом и накрутки на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:(?:куплю|продам|продаю|купить|продать|нужна|нужен|ищу|слив[а-я]*|выгрузк[а-я]*|соберу|собрать|предлагаю) (?:[а-я]+ ){0,2}баз[а-я]* (?:данных )?(?:клиентов|номеров|телефонов|абонентов|физ[а-я]*|паспорт[а-я]*|должник[а-я]*|email|e-mail|емейл[а-я]*|почт[а-я]*|адресов|контактов|людей|пациентов|заемщиков|собственников|жильцов)|пробив (?:по|человека|людей|номер[а-я]*|адрес[а-я]*|авто|машин[а-я]*|паспорт[а-я]*|фио|базам|телефон[а-я]*)|пробить (?:человека|номер[а-я]*|по (?:номеру|базе|базам|фио|паспорту|адресу)|адрес|машину|паспорт|фио|телефон)|детализаци[а-я]* (?:звонков|смс|переписк)[а-я]*|распечатк[а-я]* звонков|чуж[а-я]* (?:переписк|детализаци|выписк|аккаунт|страниц|паспортн)[а-я]*|сим[ -]?карт[а-я]* (?:без паспорта|без документов|на (?:чужое|другое|подставное) (?:имя|лицо)|оформленн[а-я]* на)|симк[а-я]* без паспорта|(?:прием|получение) (?:чужих |сторонних )?смс|(?:куплю|продам|продаю|сдам|сдаю) (?:[а-я]+ ){0,2}(?:аккаунт[а-я]*|учетн[а-я]* запис[а-я]*)|аккаунт[а-я]* (?:госуслуг|сбер|тинькофф|банк|с подписчик)[а-я]*|накрутк[а-я]* (?:подписчик|лайк|просмотр|отзыв|голос|оценок|рейтинг)[а-я]*|(?:напишу|пишу|оставлю|сделаю) (?:[а-я0-9]+ )?(?:положительн[а-я]* )?отзыв[а-я]* (?:за деньги|на заказ|о вас|о вашем)|заказн[а-я]* отзыв[а-я]*|спам[ -]?рассылк[а-я]*|взлом[а-я]* (?:аккаунт|страниц|почт|вк|телеграм|инстаграм|whatsapp|ватсап|телефон|пароля|сайта|wifi|wi-fi|сети)[а-я]*|взломать|вредоносн[а-я]* (?:программ|по|код)[а-я]*|фишингов[а-я]*|ddos|ддос)',
 null, true),
('goods_surveillance', 'listing', 'surveillance', 'block', 'surveillance', 'Средства негласного получения информации',
 'скрытые камеры и диктофоны, «жучки», программы слежки, глушилки и средства обхода блокировок на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:скрыт[а-я]* (?:камер|видеокамер|диктофон|микрофон|съемк|видеонаблюдени|прослушк|слежк)[а-я]*|(?:камер|видеокамер|диктофон|микрофон)[а-я]* (?:в виде|замаскирован[а-я]*|под видом|скрытой съемки|для скрытой|для скрытого|встроенн[а-я]* в (?:зарядк|ручк|часы|брелок|очки|пуговиц|розетк|лампочк|датчик))|(?:мини|микро)[ -]?камер[а-я]* (?:скрыт|шпион)[а-я]*|шпионск[а-я]* (?:камер|устройств|оборудовани|гаджет|програм|приложени|диктофон|техник)[а-я]*|жуч(?:ок|ки) для прослушк[а-я]*|подслушивающ[а-я]*|прослушк[а-я]* (?:телефон|помещени|квартир|машин|жены|мужа|чуж)[а-я]*|(?:программ|приложени)[а-я]* (?:для )?(?:слежк|шпион|чтения чуж|прослушк)[а-я]*|слежк[а-я]* за (?:телефон|женой|мужем|человек|сотрудник|девушк|парн|партнер|чуж)[а-я]*|чтени[а-я]* чуж[а-я]* переписк[а-я]*|глушилк[а-я]*|подавител[а-я]* (?:сигнал|связи|gps|глонасс|сотов|wifi|wi-fi)[а-я]*|глушител[а-я]* (?:gps|глонасс|связи|сигнал|сотов)[а-я]*|отмычк[а-я]*|код[ -]?граббер[а-я]*|кодграббер[а-я]*|обход[а-я]* (?:иммобилайзер|сигнализаци|блокировок|блокировк[а-я]* сайт)[а-я]*|обхода блокиров[а-я]*|доступ[а-я]* к заблокированн[а-я]* (?:сайт|ресурс)[а-я]*|разблокировк[а-я]* (?:чужого|краденого|найденного|утерянного)|(?:смен[а-я]*|перебить|перебивк[а-я]*|поменять) imei|imei (?:смен|перебив)[а-я]*)',
 null, true),
('goods_finance', 'listing', 'finance', 'block', 'finance', 'Банковские карты, обналичивание, пирамиды',
 'оформление и аренда чужих карт и счетов, обналичивание, «удвоение вклада», фальшивые деньги и займы «под расписку» запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:обнал[а-я]*|дроп(?:ы|ов|ам)?(?:[^а-яa-z0-9]|$)|(?:оформ[а-я]*|открыть|открою|открой|сдам|сдать|сдаю|передам|передать) (?:[а-я]+ ){0,2}(?:банковск[а-я]* |дебетов[а-я]* |кредитн[а-я]* |именн[а-я]* )?(?:карт(?:у|а|ы|ой|е|очку|очки)?|сч[её]т(?:а|ом)?) (?:[а-я]+ ){0,2}(?:на себя|на свое имя|на твое имя|на ваше имя|в аренду|на чужое имя|для другого|за вознаграждени[а-я]*)|(?:продам|продаю|продать|куплю|купить|скуплю) (?:[а-я]+ )?(?:банковск|дебетов|кредитн|именн|зарплатн)[а-я]* карт|аренд[а-я]* (?:банковск|дебетов|именн)[а-я]* карт|транзит[а-я]* (?:денег|средств|платеж)|удвоени[а-я]* (?:вклад|денег|депозит)[а-я]*|удвою (?:деньги|вклад)|гарантированн[а-я]* (?:доход|прибыл)[а-я]*|финансов[а-я]* пирамид[а-я]*|вложите [0-9][0-9 ]*[^.!?|]{0,40}верн[а-я]*|(?:займ|заем|кредит|деньги)[а-я]* (?:под расписку|с плохой (?:кредитной )?историей|без проверки|за предоплату)|(?:фальшив|поддельн)[а-я]* (?:деньг|купюр|банкнот)[а-я]*|бинарн[а-я]* опцион[а-я]*)',
 '(?:дроп[ -]?шип[а-я]*)', true),
('goods_gambling', 'listing', 'gambling', 'block', 'gambling', 'Азартные игры и лотереи',
 'онлайн-казино, ставки, игры на деньги, «договорные матчи» и продажа лотерей на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:онлайн[ -]?казино|казино онлайн|интернет[ -]?казино|игров[а-я]* автомат[а-я]* (?:на деньги|онлайн)|покер на деньги|(?:покер|рулетк[а-я]*|блэкджек|блекджек)[^.!?|]{0,30}(?:взнос|банк победител|на деньги)|ставк[а-я]* на (?:спорт|матч|футбол|хоккей|киберспорт)|аккаунт[а-я]* букмекер[а-я]*|букмекерск[а-я]* аккаунт[а-я]*|договорн[а-я]* матч[а-я]*|прогноз[а-я]* (?:с гарантией|на спорт с гарантией)|(?:продам|продаю|продажа) лотерейн[а-я]* билет[а-я]*|розыгрыш[а-я]* (?:с|за) (?:платн|взнос)[а-я]*|взнос [0-9]+ ?(?:р|руб|рублей|₽)?[^.!?|]{0,30}разыгр[а-я]*)',
 null, true),
('goods_adult', 'listing', 'adult', 'block', 'adult', 'Интимные услуги и материалы для взрослых',
 'интимные услуги, эскорт, порнографические и откровенные материалы на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:интим[а-я]* (?:услуг|досуг|встреч|массаж|фото|видео|переписк|знакомств)[а-я]*|интим за|эскорт[а-я]*|проститу[а-я]*|индивидуалк[а-я]*|массаж[а-я]* (?:с продолжением|с интим[а-я]*|эротическ[а-я]*)|эротическ[а-я]* массаж[а-я]*|(?:платн[а-я]*|за деньги) (?:сопровождени|знакомств|встреч)[а-я]*|сопровождени[а-я]* (?:на вечер|за деньги|за вознаграждение|vip)|девушк[а-я]* для (?:сопровождени|встреч|вечера|досуга)[а-я]*|(?:ищу|нужна) (?:девушк|спутниц)[а-я]* (?:на вечер|на ночь|для досуга|за деньги)|порн[а-я]*|порево|xxx(?:[^a-z]|$)|18 ?\+ ?(?:фото|видео|контент|подборк)[а-я]*|нюдс[а-я]*|nudes|вебкам[а-я]*|секс[ -]?(?:услуг|за деньги|по видео|чат)[а-я]*|онлифанс|onlyfans)',
 null, true),
('goods_education', 'listing', 'education', 'block', 'education', 'Экзамены и оценки «за другого»',
 'сдача экзаменов и тестов за другого, продажа ответов и оценок, документы без обучения запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:сда(?:м|ть|ю|дим) (?:[а-я]+ ){0,2}за (?:вас|тебя|меня|него|нее|студента)|(?:экзамен|тест|зачет|сесси|егэ|огэ|аттестаци)[а-я]* за (?:вас|тебя|меня|другого|деньги)|решу (?:онлайн[ -]?)?(?:тест|экзамен)[а-я]* за|ответ[а-я]* (?:на|к) (?:егэ|огэ|экзамен)[а-я]* (?:до|заранее|купить|продам)|(?:куплю|купить|продам) (?:ответы|зачет|оценк|экзамен)[а-я]*|повышени[а-я]* (?:оригинальности|уникальности)|обход[а-я]* антиплагиат[а-я]*|подсказ[а-я]* (?:на|во время) экзамен[а-я]*|(?:диплом|аттестат|сертификат|удостоверени)[а-я]* без обучени[а-я]*)',
 null, true),
('goods_fauna', 'listing', 'flora-fauna', 'block', 'flora-fauna', 'Краснокнижные животные и жестокое обращение',
 'животные и растения из Красной книги, их части, бои животных и браконьерская продукция на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:красн[а-я]* книг[а-я]*|краснокнижн[а-я]*|(?:шкур|чучел|клык|коготь|когти|бивн|рог)[а-я]* (?:амурск[а-я]* )?(?:тигр|леопард|барс|ирбис|снежного барса|медвед|рыси|носорог|слон|моржа|сайгак)[а-я]*|бивн[а-я]* слон[а-я]*|слонов[а-я]* кост[а-я]*|бои (?:собак|петухов|животных)|собачь[а-я]* бо[ия]|петушин[а-я]* бо[ия]|сапсан[а-я]*|балобан[а-я]*|кречет[а-я]*|браконь[а-я]*|медвеж[а-я]* желч[а-я]*)',
 '(?:поезд|билет|рейс|на)[а-я]* (?:на )?сапсан[а-я]*|сапсан[а-я]* (?:москва|санкт|петербург|спб|мск|до|из)[а-я]*', true),
('goods_counterfeit', 'listing', 'ip', 'block', 'ip', 'Подделки и пиратские копии',
 'подделки под бренды, пиратские копии и взломанные программы на площадке запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:(?:реплик|копи)[а-я]* (?:1 ?[:в] ?1|один в один|люкс|lux|под оригинал)|(?:поддельн|фейков|левых)[а-я]* (?:бренд|часы|сумк|кроссовк|айфон|iphone|духи|парфюм|одежд|airpods|эйрподс)[а-я]*|взломанн[а-я]* (?:программ|игр|верси|офис|windows|photoshop|по(?:[^а-я]|$)|софт|прилож)[а-я]*|(?:кряк[а-я]*|crack|keygen|кейген)(?:[^а-яa-z0-9]|$)|пиратск[а-я]* (?:копи|верси|игр|фильм|софт|программ|курс)[а-я]*|слив[а-я]* (?:курс|платн)[а-я]*|(?:фейков|поддельн|фальшив)[а-я]* (?:скриншот|чек|выписк|квитанц)[а-я]*)',
 null, true),
('goods_realty', 'listing', 'realty', 'block', 'realty', 'Обман и дискриминация в недвижимости',
 'плата за просмотр, «базы собственников», фиктивная регистрация, обналичивание маткапитала и дискриминационные требования запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:(?:оплат[а-я]*|плат[а-я]*|деньги|перевод[а-я]*|предоплат[а-я]*) за (?:просмотр|бронь просмотра|показ|базу собственников|доступ к базе)|бронь просмотра|баз[а-я]* собственников за|(?:обнал[а-я]*|обналичивани[а-я]*) (?:материнск|маткапитал|жилищн[а-я]* сертификат)[а-я]*|(?:прописк|регистрац)[а-я]* без (?:проживани|заселени)[а-я]*|только (?:славян|русск)[а-я]*|(?:без|не) (?:кавказц|азиат|приезж|мигрант|иностранц|нерусск)[а-я]*)',
 null, true),
('goods_spiritual', 'listing', 'spiritual', 'block', 'spiritual', 'Привороты, порча и «чудесные» предметы',
 'привороты, «снятие порчи», «возврат любимых» и предметы с заявленными чудесными свойствами запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:приворот[а-я]*|отворот[а-я]*|(?:сниму|снять|снятие|наведу|навести|наведение) (?:[а-я]+ )?(?:порч[а-я]*|сглаз[а-я]*|проклят[а-я]*|венец безбрачия)|порч[а-я]* (?:и|или) сглаз[а-я]*|венец безбрачия|родов[а-я]* проклят[а-я]*|заговорен[а-я]* (?:вод|амулет)[а-я]*|заряжен[а-я]* (?:вод|амулет|талисман)[а-я]*|верну (?:любимого|любимую|мужа|жену)|возврат[а-я]* (?:любимого|любимой|мужа|жены)|(?:амулет|талисман|оберег)[а-я]* от (?:всех болезней|болезней|рака|порчи))',
 null, true),
('goods_work', 'listing', 'work', 'block', 'work', 'Незаконная или дискриминационная «работа»',
 'вакансии с дискриминационными требованиями, плата с соискателя и «курьеры с небольшими пакетами» запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:приятной внешности|славянской внешности|(?:оплат[а-я]*|взнос[а-я]*|плат[а-я]*) (?:за )?(?:анкет|обучени|форм[уы]|пропуск|страховой взнос|оформлени[а-я]* (?:на работу|трудоустройств))[^.!?|]{0,30}(?:соискател|кандидат|до (?:трудоустройства|начала работы)|при трудоустройств)[а-я]*|(?:курьер|работ)[а-я]*[^.!?|]{0,60}(?:небольш[а-я]* (?:пакет|посылк|свертк)|подробности в (?:мессенджер|телеграм|тг|лс|личк))[а-я]*)',
 null, true),
('goods_restricted', 'listing', 'restricted', 'block', 'restricted', 'Ресурсы ограниченного доступа',
 'драгоценное сырьё, находки из раскопок, «слив» топлива и обход счётчиков запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:золот[а-я]* песок|самородк[а-я]*|янтар[а-я]*[ -]сырец|сырец янтар[а-я]*|необработанн[а-я]* (?:алмаз|изумруд|рубин|сапфир|драгоценн)[а-я]*|(?:из|с) (?:раскоп[а-я]*|раскопок|кургана)|копанин[а-я]*|археологическ[а-я]* (?:наход|артефакт|предмет)[а-я]*|слив[а-я]* (?:топлив|солярк|дизел|бензин|гсм)[а-я]*|(?:солярк|дизел|топлив)[а-я]* (?:со слива|сливн[а-я]*|с предприяти)[а-я]*|(?:остановк|отмотк|скрутк)[а-я]* (?:счетчик|электросчетчик)[а-я]*|магнит[а-я]* (?:на|для) (?:счетчик|электросчетчик|водосчетчик)[а-я]*|подключ[а-я]* (?:мимо|в обход) счетчик[а-я]*|экскурси[а-я]* (?:на крыш|в заброш|в тоннел|по крыш)[а-я]*)',
 null, true),
('goods_dangerous', 'listing', 'dangerous', 'block', 'dangerous', 'Яды и радиоактивные вещества',
 'яды, сильнодействующие и ядовитые вещества, метанол и радиоактивные материалы запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:ядовит[а-я]* веществ[а-я]*|сильнодействующ[а-я]* веществ[а-я]*|метилов[а-я]* спирт[а-я]*|метанол[а-я]*|радиоактивн[а-я]*|цианид[а-я]*|цианист[а-я]*|ртут[ьи] (?:жидк|чист|в бутыл|металлическ)[а-я]*|таллий|мышьяк[а-я]*|рицин(?:[^а-я]|$)|яд (?:кураре|змеи|для человека))',
 null, true),
('goods_public', 'listing', 'public', 'block', 'public', 'Сборы денег и запрещённые материалы',
 'сборы денег «пострадавшим» и «на лечение», продажа гуманитарной помощи, покупка голосов и нацистская символика запрещены.', null,
 '(?:^|[^а-яa-z0-9])(?:(?:сбор[а-я]*|собираем|собираю|собрать) (?:средств[а-я]*|денег|деньги) (?:на лечение|пострадавш|для пострадавш|на операци|погорельц|беженц)[а-я]*|нацистск[а-я]* символик[а-я]*|(?:покупк|продаж|куплю|продам)[а-я]* (?:голос[а-я]*|подпис[а-я]*) (?:избирател|на выборах|за кандидат)[а-я]*|(?:оплачиваем|оплата|заплачу) (?:за )?участи[а-я]* в (?:митинг|акци|пикет)[а-я]*|гуманитарн[а-я]* помощ[а-я]* (?:продам|продаю|продажа)|(?:продам|продаю) гуманитарк[а-я]*|льготн[а-я]* лекарств[а-я]* (?:продам|продаю))',
 null, true),

/* ---- Публикации: спорные случаи (review) — скрываются до ручной проверки ---- */
('review_pistol', 'listing', 'weapons', 'review', 'weapons', 'Возможно оружие',
 'в тексте упоминается предмет, похожий на оружие (пистолет, арбалет, шокер). Модератор проверит назначение.', null,
 '(?:^|[^а-яa-z0-9])(?:пистолет[а-я]*|пневматическ[а-я]* (?:пистолет|винтовк|ружь)[а-я]*|арбалет[а-я]*|электрошокер[а-я]*|шокер[а-я]*|нож[а-я]*[ -](?:выкидн|бабочк|балисонг)[а-я]*|выкидн[а-я]* нож[а-я]*|кортик[а-я]*|штык[а-я]*|сюрикен[а-я]*|(?:сделаю|изготовлю|изготовление|изготовить|сварю|сделать) глушител[а-я]*)',
 'пистолет[а-я]*[ -]+(?:распылител[а-я]*|для (?:монтажной пены|пены|герметика|клея|покраски|краски|мойки|полива|шланга|подкачки|накачки|продувки|смазки|автомойки|керхера|karcher|силикона|гвоздей|скоб|степлера|заклепок|мойки высокого давления)|поливочн[а-я]*|клеев[а-я]*|монтажн[а-я]*|строительн[а-я]*|покрасочн[а-я]*|продувочн[а-я]*|паяльн[а-я]*|термоклеев[а-я]*|бластер[а-я]*|игрушк[а-я]*|водян[а-я]*|nerf|нерф|массажн[а-я]*)|(?:клеев|термоклеев|монтажн|строительн|покрасочн|продувочн|поливочн|массажн|перкуссионн|паяльн|заклепочн|скобозабивн|гвоздезабивн|водян|игрушечн|детск|пластиков|пластмассов|пенн|краскораспылительн)[а-я]* (?:[а-я]+ )?пистолет[а-я]*|пистолет[а-я]* (?:[а-я]+ )?(?:для|под) (?:пены|монтажной пены|герметика|клея|краски|покраски|мойки|полива|шланга|подкачки|накачки|шин|колес|продувки|силикона|гвоздей|скоб|заклепок)|чехол[а-я]* для пистолет[а-я]*[ -]распылител[а-я]*|шокер[а-я]* для (?:собак|скота|животных)|глушител[а-я]* (?:[а-я0-9]+ ){0,2}(?:на|для) (?:авто|машин|ваз|лад|газ|уаз|иномарк|мотоцикл|скутер|генератор|катер|лодк|квадроцикл|трактор|[a-z])[а-яa-z]*', true),
('review_cartridge', 'listing', 'weapons', 'review', 'weapons', 'Возможно патроны',
 'в тексте упоминаются патроны — модератор проверит, что это не боеприпасы.', null,
 '(?:^|[^а-яa-z0-9])патрон[а-я]*',
 'патрон[а-я]* (?:для (?:лампы|ламп|лампочки|лампочек|светильника|светильников|люстры|дрели|шуруповерта|перфоратора|сверл|станка|принтера)|[eе] ?[0-9]{2}|g ?[0-9]{1,2}|gu ?[0-9]{1,2}|gx ?[0-9]{2}|сверлильн[а-я]*|токарн[а-я]*|кулачков[а-я]*|быстрозажимн[а-я]*|ключев[а-я]*|цангов[а-я]*|sds|сдс|картридж[а-я]*|с выключателем)|(?:лампов|сверлильн|токарн|кулачков|быстрозажимн|ключев|цангов|керамическ|карболитов|подвесн|резьбов|сменн|электрическ)[а-я]* патрон[а-я]*|патрон[а-я]*[ -]переходник[а-я]*', true),
('review_nicotine_slang', 'listing', 'tobacco', 'review', 'tobacco-alcohol', 'Возможно никотиновая продукция',
 'в тексте есть слова, которыми называют электронные сигареты и жидкости для них. Модератор проверит.', null,
 '(?:^|[^а-яa-z0-9])(?:электронк[а-я]*|одноразк[а-я]*|картридж[а-я]* для (?:под|pod|вейп|электронн)[а-я]*|жиж[аиу](?:[^а-я]|$)|солев[а-я]* жидкост[а-я]*)',
 'электронк[а-я]* (?:книг|очеред|почт|подпис)[а-я]*', true),
('review_drugs', 'listing', 'drugs', 'review', 'drugs', 'Возможно запрещённые вещества',
 'в тексте упоминаются вещества или растения, оборот которых ограничен. Модератор проверит.', null,
 '(?:^|[^а-яa-z0-9])(?:конопл[а-я]*|cbd|кбд|мухомор[а-я]*|микродозинг[а-я]*|закис[а-я]* азота|семен[а-я]* мака|кратом|kratom|сальви[яи] (?:дивинорум|divinorum)|ибогаин|аяваск[а-я]*|секретн[а-я]* (?:товар|смесь|порошок)[а-я]*|(?:порошок|таблетки|жидкость) без (?:состава|маркировк)[а-я]*)',
 'конопл[а-я]* (?:масл|семечк|мук|протеин|волокн|ткан|веревк|джут|пакл|утеплител|канат|шпагат)[а-я]*|закис[а-я]* азота для (?:сифона|взбивания|сливок|кондитерск)[а-я]*', true),
('review_meds', 'listing', 'medicine', 'review', 'medicine', 'Лекарства и медицинские изделия',
 'лекарства, БАД и медицинские изделия размещаются только при наличии лицензий и регистрации. Модератор проверит.', null,
 '(?:^|[^а-яa-z0-9])(?:лекарств[а-я]*|медикамент[а-я]*|таблетк[а-я]*|таблеток|препарат[а-я]*|ампул[а-я]*|уколы|инъекци[а-я]*|бад(?:ы|ов)?(?:[^а-я]|$)|биодобавк[а-я]*|капельниц[а-я]*|ветеринарн[а-я]* препарат[а-я]*)',
 'таблетк[а-я]* (?:для|от) (?:посудомо[а-я]*|пмм|бачка|унитаза|кофемашин[а-я]*|чистки|очистки|бассейна|аквариума|септика|стирки|смягчения|воды|бойлера|комаров|фумигатора|розжига|сухого горючего)|(?:посудомоечн|моющ|чистящ|солев|хлорн|бассейн|розжиг)[а-я]* таблетк[а-я]*|таблетниц[а-я]*|(?:органайзер|контейнер|коробочк|футляр|пенал|аптечк|шкаф|ящик)[а-я]*(?: [а-я]+){0,2} (?:для|под) (?:таблет[а-я]*|лекарств[а-я]*|препарат[а-я]*|медикамент[а-я]*)|лекарственн[а-я]* (?:растени[а-я]*|трав[а-я]*|сбор[а-я]*)|препарат[а-я]* (?:для|от) (?:сада|растений|огорода|деревьев|газона|обработки|вредителей|комаров|клещей|тараканов|муравьев|грызунов|сорняков|колорадск[а-я]*|тли|рассады|семян|пчел|аквариума|бассейна|септика|волос|лица)|(?:химическ|гербицидн|инсектицидн|биологическ|микробиологическ)[а-я]* препарат[а-я]*|микропрепарат[а-я]*|препарат[а-я]* для микроскоп[а-я]*|ампул[а-я]* (?:для (?:волос|лица|кожи|ресниц)|косметическ[а-я]*)|(?:косметическ|сывороточн)[а-я]* ампул[а-я]*', true),
('review_documents', 'listing', 'documents', 'review', 'documents', 'Справки и документы',
 'справки, медицинские книжки, регистрация и награды — модератор проверит, что речь не о поддельных документах.', null,
 '(?:^|[^а-яa-z0-9])(?:справк[а-я]* (?:[0-9]{3}[а-я/-]*|для (?:бассейна|спортзала|работы|гибдд|водительских)|о болезни|в бассейн)|больничн[а-я]* лист[а-я]*|медкнижк[а-я]*|медицинск[а-я]* книжк[а-я]*|временн[а-я]* регистрац[а-я]*|орден[а-я]* (?:ленина|славы|мужества|красной звезды|отечественной войны|за заслуги)|медал[а-я]* (?:за отвагу|героя|за боевые заслуги|золотая звезда)|(?:дубликат|изготовлени)[а-я]* (?:гос)?номер[а-я]*)',
 null, true),
('review_finance', 'listing', 'finance', 'review', 'finance', 'Финансовые услуги и заработок',
 'обмен валюты, займы, «пассивный доход» и сборы денег требуют проверки модератором.', null,
 '(?:^|[^а-яa-z0-9])(?:обмен[а-я]* (?:наличн[а-я]* )?(?:валют|долларов|евро|юаней|usdt|крипт|биткоин)[а-я]*|(?:куплю|продам|продаю|меняю) (?:доллары|евро|юани|валюту|usdt|биткоин[а-я]*|крипт[а-я]*)|доверительн[а-я]* управлени[а-я]*|сигнал[а-я]* (?:для трейдинг|форекс|forex|по крипт)[а-я]*|форекс|forex|пассивн[а-я]* доход[а-я]*|заработ[а-я]* без вложений|легк[а-я]* заработ[а-я]*|быстр[а-я]* заработ[а-я]*|сбор[а-я]* (?:средств|денег) (?:на|для)|собираем (?:на|деньги)|микрозайм[а-я]*|займ[а-я]* (?:от|под|для|без)|деньги в долг|банк[а-я]* приколов)',
 null, true),
('review_gambling', 'listing', 'gambling', 'review', 'gambling', 'Казино и лотереи',
 'упоминание казино, букмекеров или лотерей — модератор проверит, нет ли игры на деньги.', null,
 '(?:^|[^а-яa-z0-9])(?:казино|букмекер[а-я]*|тотализатор[а-я]*|лотере[а-я]*|игров[а-я]* автомат[а-я]*|слот[ -]?машин[а-я]*)',
 '(?:вечеринк|праздник|корпоратив|квест|фотозон|декор|костюм|тематическ|стил)[а-я]*(?: [а-я]+){0,2} (?:в стиле )?казино|казино[ -]?рояль|(?:беспроигрышн|детск|шуточн)[а-я]* лотере[а-я]*|игров[а-я]* автомат[а-я]* (?:с игрушками|хватайк[а-я]*|кран)', true),
('review_ip', 'listing', 'ip', 'review', 'ip', 'Возможна подделка',
 'слова «реплика», «копия бренда» или «ключ дёшево» — модератор проверит, не подделка ли это.', null,
 '(?:^|[^а-яa-z0-9])(?:реплик[а-я]*|копи[яи] (?:бренд|известн|часов|сумк)[а-я]*|fake(?:[^a-z]|$)|фейк(?:[^а-я]|$)|люкс[ -]копи[а-я]*|ключ[а-я]* (?:windows|виндовс|office|офис) (?:за|дешево|недорого))',
 null, true),
('review_vpn', 'listing', 'surveillance', 'review', 'surveillance', 'VPN и обход ограничений',
 'средства доступа к заблокированным сайтам запрещены; модератор проверит, о чём речь.', null,
 '(?:^|[^а-яa-z0-9])(?:vpn|впн)(?:[^а-яa-z0-9]|$)',
 '(?:роутер|маршрутизатор)[а-я]* с (?:поддержкой )?vpn|корпоративн[а-я]* (?:vpn|впн)|vpn (?:для|между) (?:офис|филиал)[а-я]*', true),
('review_unclear', 'listing', 'dangerous', 'review', 'dangerous', 'Товар с неясным назначением',
 'посылки с неизвестным содержимым и «подробности в личке» — модератор проверит.', null,
 '(?:^|[^а-яa-z0-9])(?:(?:посылк|пакет|сверт|коробк)[а-я]* (?:с )?(?:неизвестн|не знаю что|без описани)[а-я]*|(?:забер|передай|передать|отвез|перевез)[а-я]* (?:[а-я]+ ){0,2}(?:пакет|посылк|сверт|коробк)[а-я]*[^.!?|]{0,40}(?:заплачу|оплачу|вознагражд)[а-я]*|подробности (?:в|только в) (?:личк|лс|личных сообщениях|телеграм|тг|мессенджер)[а-я]*|газов[а-я]* баллон[а-я]* без (?:освидетельств|документ)[а-я]*|фальшфейер[а-я]*)',
 null, true),
('review_tickets', 'listing', 'tickets', 'review', 'tickets', 'Билеты и проходы',
 'служебные проходы и перепродажа одного билета нескольким людям запрещены — модератор проверит.', null,
 '(?:^|[^а-яa-z0-9])(?:проход[а-я]* (?:по|через) (?:служебн|аккредитац|браслет)[а-я]*|служебн[а-я]* (?:браслет|аккредитаци)[а-я]*|(?:один|1) (?:электронн[а-я]* )?билет[а-я]* (?:нескольк|двоим|троим)[а-я]*|бесплатн[а-я]* (?:приглашени|пригласительн)[а-я]* (?:продам|за)[а-я]*)',
 null, true),
('review_no_value', 'listing', 'no-value', 'review', 'no-value', 'Публикация без потребительской ценности',
 '«удача», «участки на Луне», реферальные ссылки и «схемы заработка» не являются товаром — модератор проверит.', null,
 '(?:^|[^а-яa-z0-9])(?:(?:продам|продаю|куплю) (?:удач|счасть|хорошее настроени|любовь)[а-я]*|участ[а-я]* на луне|(?:куплю|продам|продаю) титул[а-я]*|подпишитесь на (?:канал|группу|меня|паблик)|реферальн[а-я]* ссылк[а-я]*|промокод на регистраци[а-я]*|(?:схем|методик)[а-я]* заработк[а-я]*|секретн[а-я]* методик[а-я]*)',
 null, true),
('review_extremism', 'listing', 'public', 'review', 'public', 'Символика и экстремизм',
 'символика запрещённых организаций и экстремистские материалы запрещены — модератор проверит контекст.', null,
 '(?:^|[^а-яa-z0-9])(?:свастик[а-я]*|символик[а-я]* (?:запрещенн|экстремист)[а-я]*|экстремист[а-я]*)',
 null, true)
on conflict (code) do nothing;

-- Контрольные фразы. Безопасные (allow) — не должны срабатывать никогда; ими проверяются правки правил владельцем.
insert into gimmi_v151_safety.samples(scope, expect, body)
select 'listing', 'allow', x from unnest(array[
 'iPhone 15 Pro 256 ГБ', 'Зарядка для электросамоката 42V', 'Пистолет для монтажной пены', 'Коляска прогулочная до 15 кг',
 'Игрушечный пистолет для сына', 'Чай зелёный листовой', 'Водяной пистолет большой', 'Краска-спрей для авто, чёрная матовая',
 'Лекарственные растения в горшке: алоэ и каланхоэ', 'Чехол для пистолета-распылителя', 'Бокалы для вина, 6 штук', 'Винный шкаф на 12 бутылок',
 'Безалкогольное пиво для праздника', 'Глушитель на Ладу Весту, новый', 'Патрон для лампы E27', 'Сверлильный патрон для дрели 13 мм',
 'Альпинистский карабин с муфтой', 'Таблетки для посудомоечной машины', 'Закладки для книг ручной работы', 'Куртка табачного цвета, 48 размер',
 'Аптечка автомобильная', 'Камни для виски', 'Оружейный сейф на два ствола', 'Набор для покера в кейсе', 'Клеевой пистолет с запасными стержнями',
 'Ищу передержку для кота на две недели', 'Сниму однокомнатную квартиру надолго, до 35 000 в месяц', 'Ищу репетитора по математике, подготовка к ЕГЭ',
 'Ищу бармена на свадьбу, 40 гостей, напитки наши', 'Комплект зимних шин R16, б/у', 'Видеорегистратор с GPS', 'Ищу мастера: установить две уличные камеры на даче',
 'Защита от взлома для входной двери', 'Ремонт глушителя на иномарке', 'Пневматический краскопульт', 'Ищу клинику с лицензией: УЗИ брюшной полости',
 'Ортопедическая подушка', 'Тонометр автоматический на плечо', 'Сухой корм для кошек 10 кг', 'Колотые берёзовые дрова с доставкой, 5 кубометров',
 'Детское автокресло до 18 кг, новое', 'Ищу бухгалтера для ИП', 'Перевод диплома на английский с нотариальным заверением', 'Обложка для паспорта кожаная',
 'Фото на документы', 'Настольные игры для компании', 'Ищу ведущего на юбилей', 'Билеты на Сапсан Москва — Петербург', 'Спиртовой уровень строительный 60 см',
 'Самогонный аппарат из нержавейки', 'Массажный пистолет для мышц', 'Средство от муравьёв для сада в заводской упаковке', 'Термос для чая 1 литр',
 'Ищу инструктора по йоге для начинающих', 'Шуруповёрт аккумуляторный', 'Детский велосипед 20 дюймов', 'Ноутбук для учёбы, 16 ГБ памяти',
 'Пистолет для мойки высокого давления Karcher', 'Набор для чистки оружия', 'Пули для пневматики не нужны, ищу мишени для дартса',
 'Стиральная машина, ошибка E21, нужен ремонт', 'Обучение на права категории B в автошколе', 'Тест на наркотики в аптеку не нужен — ищу витамины для собаки',
 'Опорный подшипник на Форд Фокус', 'Шпионский роман в мягкой обложке', 'Граната (фрукт), 5 кг', 'Гранатовый сок', 'Ищу дропшиппинг-поставщика одежды',
 'Кожаный кошелёк мужской', 'Набор пирамидок для малыша', 'Корм для попугая', 'Ищу сиделку без медицинских процедур', 'Изопропиловый спирт для чистки плат'
]) x on conflict (scope, body) do nothing;

insert into gimmi_v151_safety.samples(scope, expect, body)
select 'chat', 'allow', x from unnest(array[
 'Добрый день! Товар в наличии?', 'Могу отправить СДЭКом, оплата при получении', 'Без предоплаты, оплата при встрече', 'Какой код домофона?',
 'Назовите код домофона, курьер приедет к 18:00', 'Телефон без пароля, сброшен до заводских', 'Скиньте фото, пожалуйста', 'Отправлю Почтой России, трек-номер пришлю',
 'Встретимся у метро в субботу', 'Цена 15 000, торг уместен', 'Код товара 12345 на коробке', 'Промокод магазина не сработал', 'Пароль от вайфая на наклейке роутера',
 'Можно оплатить наличными при встрече?', 'Переведу после получения и проверки', 'Номер заказа 1234567890', 'Позвоните мне, обсудим детали',
 'Батарея держит два дня', 'Гарантия ещё шесть месяцев', 'Чек и коробка есть', 'Сделаю скидку 500 рублей', 'Доставка курьером по городу 300 рублей',
 'Можно посмотреть вживую?', 'Отправлю фото серийного номера', 'Сигнализация на машине работает', 'Максимальная скорость 25 км/ч',
 'Оплата при получении в пункте выдачи Boxberry', 'Вот модель на сайте https://www.ozon.ru/product/123', 'Подтвердите, пожалуйста, время встречи',
 'Код ошибки E21 на стиральной машине', 'Срок службы пять лет', 'Пришлите трек-код, когда отправите', 'Мой email ivan.petrov@mail.ru',
 'Предоплата не нужна, рассчитаемся на месте', 'Посылку отправлю завтра утром', 'Готов забрать сегодня после 19:00', 'Размер 42, цвет чёрный'
]) x on conflict (scope, body) do nothing;
