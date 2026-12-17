-- ГИММИ 157.3.0 · CL2-LAW-02, CL2-LAW-10
-- LAW-02: серверный журнал принятия документов (какой документ, какая редакция и её хеш, когда, каким способом),
--         запись при регистрации (метаданные формы) и при повторном принятии после смены редакции; журнал — в «Скачать мои данные».
-- LAW-10: запреты на распространение персональных данных: фото профиля гостям (по умолчанию скрыто),
--         желания на страницах для поисковиков (по умолчанию разрешено — автор там не показывается).
-- Ничего не удаляет. Откат: supabase/rollback/20270111130000_gimmi_consents_v157_rollback.sql

create schema if not exists gimmi_v157_private;
revoke all on schema gimmi_v157_private from public, anon, authenticated;

-- Действующие редакции документов. Меняются отдельной миграцией вместе с публикацией новой редакции
-- (проверка: node scripts/ci/consent-revisions-v157.mjs).
create table if not exists gimmi_v157_private.doc_revisions (
  doc text primary key check (doc in ('terms', 'rules', 'consent', 'privacy', 'publicity')),
  title text not null,
  revision date not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  required boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table gimmi_v157_private.doc_revisions enable row level security;
revoke all on gimmi_v157_private.doc_revisions from public, anon, authenticated;

create table if not exists gimmi_v157_private.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  doc text not null check (doc in ('terms', 'rules', 'consent', 'privacy', 'publicity')),
  revision date not null,
  sha256 text not null,
  accepted_at timestamptz not null default now(),
  source text not null check (source in ('email', 'phone', 'vk', 'prompt', 'profile')),
  details jsonb,
  revoked_at timestamptz
);
create index if not exists consents_user_v157 on gimmi_v157_private.consents (user_id, doc, accepted_at desc);
alter table gimmi_v157_private.consents enable row level security;
revoke all on gimmi_v157_private.consents from public, anon, authenticated;
-- Читать журнал — только через gimmi_consent_status_v157 и «Скачать мои данные» (свои записи).

create table if not exists gimmi_v157_private.publicity (
  user_id uuid primary key references auth.users(id) on delete cascade,
  photo_guests boolean not null default false,
  seo boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table gimmi_v157_private.publicity enable row level security;
revoke all on gimmi_v157_private.publicity from public, anon, authenticated;

-- Действующие редакции (node scripts/consent-revisions-v157.mjs).
insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required) values
  ('terms', 'Пользовательское соглашение', '2026-12-17', '630af6b37f6c853082333fe1d4dd705a97051dbf33798b4378891e396eae3094', true),
  ('rules', 'Правила площадки', '2026-12-17', 'd666202dce55ebfbb7da9a8131a37aa1938778ca0ada4ea740313942f6985de7', true),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-17', '4be4f4e6ca309317f5103d6004ce16acbcbb5c5aabc83bf2d6c2ac177aa81034', true),
  ('privacy', 'Политика обработки персональных данных', '2026-12-17', 'c55b92651db06d270b6c122d2cc939bfddbce109e37b7c060df02ac56ebfdc4c', true),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-17', '4be4f4e6ca309317f5103d6004ce16acbcbb5c5aabc83bf2d6c2ac177aa81034', false)
on conflict (doc) do update set title = excluded.title, revision = excluded.revision, sha256 = excluded.sha256,
  required = excluded.required, updated_at = now();

-- Записать принятие документов в действующих редакциях. Неизвестные документы пропускаются.
create or replace function gimmi_v157_private.record_consents(p_user uuid, p_docs text[], p_source text, p_details jsonb default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  insert into gimmi_v157_private.consents (user_id, doc, revision, sha256, source, details)
  select p_user, r.doc, r.revision, r.sha256,
         case when p_source in ('email', 'phone', 'vk', 'prompt', 'profile') then p_source else 'email' end, p_details
  from gimmi_v157_private.doc_revisions r
  where r.doc = any (coalesce(p_docs, '{}'::text[]))
    and not exists (select 1 from gimmi_v157_private.consents c where c.user_id = p_user and c.doc = r.doc
                    and c.revision = r.revision and c.revoked_at is null and r.doc <> 'publicity');
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function gimmi_v157_private.record_consents(uuid, text[], text, jsonb) from public, anon, authenticated;

-- Регистрация: форма кладёт отметки в метаданные (gimmi_consent: {docs: [...], source}). Ошибка здесь не мешает регистрации:
-- если записи нет, при первом входе человек увидит окно принятия документов.
create or replace function gimmi_v157_private.signup_consent()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v jsonb := new.raw_user_meta_data -> 'gimmi_consent'; v_docs text[];
begin
  if v is null or pg_catalog.jsonb_typeof(v -> 'docs') <> 'array' then return new; end if;
  begin
    select pg_catalog.array_agg(x) into v_docs from pg_catalog.jsonb_array_elements_text(v -> 'docs') x;
    -- Без обеих отметок (соглашение и согласие на обработку) запись не создаётся.
    if v_docs @> array['terms', 'consent'] then
      perform gimmi_v157_private.record_consents(new.id, v_docs || array['rules', 'privacy'], v ->> 'source', null);
    end if;
  exception when others then
    raise warning 'gimmi signup consent: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function gimmi_v157_private.signup_consent() from public, anon, authenticated;
drop trigger if exists zz_gimmi_signup_consent_v157 on auth.users;
create trigger zz_gimmi_signup_consent_v157 after insert on auth.users
  for each row execute function gimmi_v157_private.signup_consent();

-- Что из обязательных документов человек ещё не принял в действующей редакции.
create or replace function public.gimmi_consent_status_v157()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  return pg_catalog.jsonb_build_object(
    'pending', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('doc', r.doc, 'title', r.title, 'revision', r.revision) order by r.doc)
      from gimmi_v157_private.doc_revisions r
      where r.required and not exists (select 1 from gimmi_v157_private.consents c
        where c.user_id = v and c.doc = r.doc and c.revision = r.revision and c.revoked_at is null)), '[]'::jsonb),
    'accepted', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('doc', c.doc, 'revision', c.revision, 'accepted_at', c.accepted_at, 'source', c.source) order by c.accepted_at desc)
      from (select * from gimmi_v157_private.consents c where c.user_id = v and c.revoked_at is null order by c.accepted_at desc limit 50) c), '[]'::jsonb));
end $$;
revoke all on function public.gimmi_consent_status_v157() from public, anon;
grant execute on function public.gimmi_consent_status_v157() to authenticated;

-- Принять документы (окно «Мы обновили документы» или регистрация по телефону/VK). Только за себя.
create or replace function public.gimmi_consent_accept_v157(p_docs text[], p_source text default 'prompt')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if not coalesce(p_docs @> array['terms', 'consent'], false) then
    raise exception 'Нужно принять соглашение и дать согласие на обработку персональных данных' using errcode = '22023';
  end if;
  if p_source not in ('email', 'phone', 'vk', 'prompt') then p_source := 'prompt'; end if;
  perform gimmi_v157_private.record_consents(v, array(select d from pg_catalog.unnest(p_docs) d where d <> 'publicity') || array['rules', 'privacy'], p_source, null);
  return public.gimmi_consent_status_v157();
end $$;
revoke all on function public.gimmi_consent_accept_v157(text[], text) from public, anon;
grant execute on function public.gimmi_consent_accept_v157(text[], text) to authenticated;

-- LAW-10: запреты на распространение. Без записи: фото гостям не показывается, желания на страницах для поисковиков — да.
create or replace function public.gimmi_publicity_v157()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v uuid := auth.uid(); r record;
begin
  if v is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  select p.photo_guests, p.seo, p.updated_at into r from gimmi_v157_private.publicity p where p.user_id = v;
  return pg_catalog.jsonb_build_object('photo_guests', coalesce(r.photo_guests, false), 'seo', coalesce(r.seo, true), 'updated_at', r.updated_at);
end $$;
revoke all on function public.gimmi_publicity_v157() from public, anon;
grant execute on function public.gimmi_publicity_v157() to authenticated;

create or replace function public.gimmi_publicity_set_v157(p_photo_guests boolean, p_seo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if p_photo_guests is null or p_seo is null then raise exception 'Нужны оба значения' using errcode = '22023'; end if;
  insert into gimmi_v157_private.publicity as p (user_id, photo_guests, seo) values (v, p_photo_guests, p_seo)
  on conflict (user_id) do update set photo_guests = excluded.photo_guests, seo = excluded.seo, updated_at = now();
  -- Каждое изменение — запись в журнале: что разрешено, что запрещено, когда.
  perform gimmi_v157_private.record_consents(v, array['publicity'], 'profile',
    pg_catalog.jsonb_build_object('фото профиля гостям', p_photo_guests, 'желания на страницах для поисковиков', p_seo));
  return public.gimmi_publicity_v157();
end $$;
revoke all on function public.gimmi_publicity_set_v157(boolean, boolean) from public, anon;
grant execute on function public.gimmi_publicity_set_v157(boolean, boolean) to authenticated;

-- Для сборки страниц для поисковиков (build-seo.mjs, ключ без прав): открытые желания авторов, запретивших показ.
-- Отдаёт только идентификаторы желаний, без сведений об авторах.
create or replace function public.gimmi_seo_hidden_v157()
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.array_agg(q.id), '{}'::uuid[])
  from public.requests q join gimmi_v157_private.publicity p on p.user_id = q.buyer_id
  where p.seo = false and q.status = 'open';
$$;
revoke all on function public.gimmi_seo_hidden_v157() from public;
grant execute on function public.gimmi_seo_hidden_v157() to anon, authenticated;

-- CL2-LAW-10: фото профиля гостям — по разрешению. Остальное — как в 157.2.0.
create or replace function public.hochu_seller_reputation_v18(p_seller_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  v_profile record;
  v_completed bigint := 0;
  v_review_count bigint := 0;
  v_unchecked bigint := 0;
  v_average numeric;
  v_reviews jsonb := '[]'::jsonb;
  v_distribution jsonb;
begin
  if p_seller_id is null then
    raise exception 'Seller id is required' using errcode = '22023';
  end if;
  -- Не даём использовать RPC как каталог всех учётных записей.
  if not exists (select 1 from public.offers o where o.seller_id = p_seller_id) then
    raise exception 'Public seller profile not found' using errcode = 'P0002';
  end if;
  select p.display_name, p.city, p.about, p.seller_type, p.avatar_path into v_profile from public.profiles p where p.id = p_seller_id;
  if not found then
    raise exception 'Public seller profile not found' using errcode = 'P0002';
  end if;
  select count(*) into v_completed from public.deals d where d.seller_id = p_seller_id and d.status = 'completed';

  -- CL2-SEC-04: в числе отзывов, средней и распределении — только учтённые отзывы.
  with r as (
    select sr.id, sr.rating, sr.comment, sr.created_at, gimmi_v157_private.review_counted(sr.id) as counted
    from public.seller_reviews sr join public.deals d on d.id = sr.deal_id
    where sr.seller_id = p_seller_id and d.seller_id = p_seller_id and d.status = 'completed' and sr.rating between 1 and 5)
  select count(*) filter (where counted), round(avg(rating) filter (where counted)::numeric, 1), count(*) filter (where not counted),
         jsonb_build_object('5', count(*) filter (where counted and rating = 5), '4', count(*) filter (where counted and rating = 4),
           '3', count(*) filter (where counted and rating = 3), '2', count(*) filter (where counted and rating = 2), '1', count(*) filter (where counted and rating = 1)),
         coalesce((select jsonb_agg(jsonb_build_object('rating', q.rating, 'comment', q.comment, 'created_at', q.created_at, 'counted', q.counted) order by q.created_at desc)
                   from (select x.rating, left(coalesce(x.comment, ''), 1000) as comment, x.created_at, x.counted from r x order by x.created_at desc limit 10) q), '[]'::jsonb)
    into v_review_count, v_average, v_unchecked, v_distribution, v_reviews
  from r;

  return pg_catalog.jsonb_build_object(
    'seller_id', p_seller_id,
    'display_name', v_profile.display_name,
    'city', v_profile.city,
    'about', v_profile.about,
    'seller_type', v_profile.seller_type,
    -- CL2-LAW-10: гостю фото профиля показывается, только если человек это разрешил.
    'avatar_path', case when auth.uid() is not null
        or exists (select 1 from gimmi_v157_private.publicity pb where pb.user_id = p_seller_id and pb.photo_guests)
      then v_profile.avatar_path end,
    'business_verified', exists (select 1 from public.hochu_business_verifications_v181 bv where bv.seller_id = p_seller_id and bv.status = 'verified' and v_profile.seller_type = 'business'),
    'completed_deals', v_completed,
    'review_count', v_review_count,
    'unchecked_review_count', v_unchecked,
    'average_rating', v_average,
    'rating_distribution', coalesce(v_distribution, '{}'::jsonb),
    'recent_reviews', v_reviews
  );
end;
$function$;

-- CL2-LAW-02: журнал документов в «Скачать мои данные». Остальное — как в 144.
create or replace function public.gimi_data_export_v144()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v uuid := auth.uid();
  v_ok boolean;
  v_other jsonb := '{}'::jsonb;
  v_rows jsonb;
  r record;
  -- Таблицы, которые собраны в именованные разделы ниже либо не содержат данных пользователя (служебные счётчики и отпечатки).
  v_skip_tables text[] := array[
    'public.profiles','public.requests','public.offers','public.deals','public.messages','public.notifications',
    'public.seller_reviews','public.saved_searches','public.saved_sellers','public.seller_subscriptions',
    'public.hochu_direct_chats_v237','public.hochu_direct_messages_v237','public.hochu_business_verifications_v181',
    'public.hochu_rate_events_v15','hochu_guidance_private.tariff_orders','hochu_guidance_private.tariff_drafts',
    'hochu_calls_private.phone_contacts','hochu_social_private.favorites','hochu_crowd_media_private.favorites',
    'hochu_growth_private.buyer_reviews','gimi_meet_private.consents','gimi_launch_private.rate_windows',
    'hochu_deletion_private.reauth_v133','gimi_v144_private.export_log',
    'gimmi_v157_private.consents','gimmi_v157_private.publicity'];
  -- Столбцы, где пользователь указан не как владелец записи: чужие заметки, блокировки, подписки на него, решения модерации.
  v_skip_cols text[] := array[
    'hochu_workspace_private.blocks.other_id','hochu_social_private.follows.target_id','hochu_trade_private.notes.seller_id',
    'public.hochu_pro_audit_v19.actor_id','hochu_questions_private.questions.answered_by','gimi_v126_private.ideas.replied_by',
    'gimi_v122_private.term_changes.decided_by','hochu_guidance_private.schedule.delayed_by'];
begin
  if v is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  perform gimi_v144_private.require_aal2();

  -- Не чаще одного раза в 10 минут.
  insert into gimi_v144_private.export_log as l (user_id) values (v)
  on conflict (user_id) do update set last_at = now(), total = l.total + 1
    where l.last_at < now() - interval '10 minutes'
  returning true into v_ok;
  if v_ok is not true then
    raise exception 'Выгрузку можно запрашивать не чаще одного раза в 10 минут. Попробуйте чуть позже.'
      using errcode = 'P0001', hint = 'rate_limited';
  end if;

  for r in
    select n.nspname s, c.relname t, a.attname col
    from pg_catalog.pg_constraint k
    join pg_catalog.pg_class c on c.oid = k.conrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum = k.conkey[1]
    where k.contype = 'f' and pg_catalog.array_length(k.conkey, 1) = 1
      and k.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)
      and n.nspname not in ('auth', 'storage')
      and not (n.nspname || '.' || c.relname = any (v_skip_tables))
      and not (n.nspname || '.' || c.relname || '.' || a.attname = any (v_skip_cols))
      and a.attname !~ '(reviewer_id|reviewed_by|granted_by|hidden_by)'
    order by 1, 2, 3
  loop
    execute pg_catalog.format(
      'select coalesce(jsonb_agg(x), ''[]''::jsonb) from (select gimi_v144_private.clean(to_jsonb(t)) x from %I.%I t where t.%I = $1 limit 2000) q',
      r.s, r.t, r.col) using v into v_rows;
    if pg_catalog.jsonb_array_length(v_rows) > 0 then
      v_other := v_other || jsonb_build_object(r.t || ' · ' || r.col, v_rows);
    end if;
  end loop;

  return jsonb_build_object(
    'Профиль', (select jsonb_build_object(
        'идентификатор', u.id, 'электронная почта', u.email, 'телефон для входа', nullif(u.phone, ''),
        'дата регистрации', u.created_at, 'почта подтверждена', u.email_confirmed_at, 'последний вход', u.last_sign_in_at,
        'двухфакторная защита', gimi_v144_private.mfa_enabled(v),
        'анкета', (select to_jsonb(p) from public.profiles p where p.id = v),
        'телефон для связи', (select jsonb_build_object('номер', c.phone, 'скрыт от других', c.hidden, 'изменён', c.updated_at)
                              from hochu_calls_private.phone_contacts c where c.user_id = v),
        'проверка компании', (select jsonb_build_object('вид', b.kind, 'наименование', b.legal_name, 'ИНН', b.inn, 'ОГРН', b.ogrn,
                                'статус', b.status, 'комментарий проверки', b.review_note, 'подана', b.created_at, 'рассмотрена', b.reviewed_at)
                              from public.hochu_business_verifications_v181 b where b.seller_id = v))
      from auth.users u where u.id = v),
    'Желания', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.requests x where x.buyer_id = v), '[]'::jsonb),
    'Предложения', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.offers x where x.seller_id = v), '[]'::jsonb),
    'Сделки', coalesce((select jsonb_agg(to_jsonb(x) - 'buyer_id' - 'seller_id'
        || jsonb_build_object('моя роль', case when x.buyer_id = v then 'покупатель' else 'продавец' end) order by x.selected_at)
      from public.deals x where x.buyer_id = v or x.seller_id = v), '[]'::jsonb),
    'Сообщения в чатах', jsonb_build_object(
      'по предложениям', coalesce((select jsonb_agg(jsonb_build_object('предложение', m.offer_id, 'автор',
            case when m.sender_id = v then 'я' else 'собеседник' end, 'текст', m.body, 'дата', m.created_at) order by m.created_at)
          from (select m.* from public.messages m join public.offers o on o.id = m.offer_id join public.requests q on q.id = o.request_id
                where o.seller_id = v or q.buyer_id = v or m.sender_id = v order by m.created_at desc limit 20000) m), '[]'::jsonb),
      'личные', coalesce((select jsonb_agg(jsonb_build_object('чат', m.chat_id, 'автор',
            case when m.sender_id = v then 'я' else 'собеседник' end, 'текст', m.body, 'дата', m.created_at, 'прочитано', m.read_at) order by m.created_at)
          from (select m.* from public.hochu_direct_messages_v237 m join public.hochu_direct_chats_v237 c on c.id = m.chat_id
                where c.user_low = v or c.user_high = v order by m.created_at desc limit 20000) m), '[]'::jsonb)),
    'Отзывы', jsonb_build_object(
      'мои отзывы о продавцах', coalesce((select jsonb_agg(to_jsonb(x) - 'buyer_id') from public.seller_reviews x where x.buyer_id = v), '[]'::jsonb),
      'отзывы обо мне как о продавце', coalesce((select jsonb_agg(to_jsonb(x) - 'buyer_id' - 'seller_id') from public.seller_reviews x where x.seller_id = v), '[]'::jsonb),
      'мои отзывы о покупателях', coalesce((select jsonb_agg(to_jsonb(x) - 'seller_id') from hochu_growth_private.buyer_reviews x where x.seller_id = v), '[]'::jsonb),
      'отзывы обо мне как о покупателе', coalesce((select jsonb_agg(to_jsonb(x) - 'buyer_id' - 'seller_id') from hochu_growth_private.buyer_reviews x where x.buyer_id = v), '[]'::jsonb)),
    'Избранное', jsonb_build_object(
      'желания', coalesce((select jsonb_agg(jsonb_build_object('желание', f.request_id, 'название', q.title))
          from hochu_social_private.favorites f left join public.requests q on q.id = f.request_id where f.user_id = v), '[]'::jsonb),
      'совместные покупки', coalesce((select jsonb_agg(jsonb_build_object('кампания', f.campaign_id, 'добавлено', f.created_at))
          from hochu_crowd_media_private.favorites f where f.user_id = v), '[]'::jsonb)),
    'Сохранённые поиски', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' - 'brand_keys' - 'model_keys' - 'query_keys' order by x.created_at)
      from public.saved_searches x where x.user_id = v), '[]'::jsonb),
    'Сохранённые продавцы', coalesce((select jsonb_agg(jsonb_build_object('продавец', s.seller_id, 'имя', p.display_name, 'сохранён', s.created_at))
      from public.saved_sellers s left join public.profiles p on p.id = s.seller_id where s.user_id = v), '[]'::jsonb),
    'Подписки на желания', coalesce((select jsonb_agg(to_jsonb(x) - 'seller_id' order by x.created_at)
      from public.seller_subscriptions x where x.seller_id = v), '[]'::jsonb),
    'Заказы тарифов', jsonb_build_object(
      'заказы', coalesce((select jsonb_agg(jsonb_build_object('номер', o.id, 'состав', o.snapshot, 'выбор', o.items, 'пожелания', o.note,
          'статус', o.status, 'сумма, коп.', o.amount_minor, 'валюта', o.currency, 'условия', o.terms, 'действует до', o.expires_at,
          'оплачен', o.paid_at, 'подключён', o.fulfilled_at, 'комментарий о подключении', o.fulfillment_note,
          'возвращено, коп.', o.refunded_minor, 'создан', o.created_at, 'изменён', o.updated_at) order by o.created_at)
        from hochu_guidance_private.tariff_orders o where o.user_id = v), '[]'::jsonb),
      'черновик набора', (select to_jsonb(d) - 'user_id' from hochu_guidance_private.tariff_drafts d where d.user_id = v)),
    'Согласия', jsonb_build_object(
      'регистрация', (select jsonb_build_object('что', 'Принятие пользовательского соглашения и согласие на обработку персональных данных при регистрации',
          'дата', u.created_at) from auth.users u where u.id = v),
      'оплата тарифов', coalesce((select jsonb_agg(jsonb_build_object('что', 'Принятие суммы и условий заказа, согласие на передачу email в ЮKassa для платежа и чека',
          'заказ', o.id, 'дата', o.attempt_started_at)) from hochu_guidance_private.tariff_orders o where o.user_id = v and o.attempt_started_at is not null), '[]'::jsonb),
      'показ телефона', (select jsonb_build_object('что', 'Разрешение показывать номер телефона собеседникам', 'разрешено', not c.hidden, 'дата', c.updated_at)
          from hochu_calls_private.phone_contacts c where c.user_id = v),
      'встречи', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id') from gimi_meet_private.consents x where x.user_id = v), '[]'::jsonb),
      -- CL2-LAW-02, CL2-LAW-10: журнал принятия документов и запретов на распространение.
      'журнал документов', coalesce((select jsonb_agg(jsonb_build_object(
          'документ', coalesce(dr.title, c.doc), 'редакция от', c.revision, 'хеш текста', c.sha256, 'принято', c.accepted_at,
          'способ', case c.source when 'email' then 'отметка в форме регистрации по почте' when 'phone' then 'отметка в форме входа по телефону'
            when 'vk' then 'отметка в форме входа через VK ID' when 'prompt' then 'отметка в окне «Мы обновили документы»'
            else 'переключатель в настройках профиля' end,
          'выбор', c.details, 'отозвано', c.revoked_at) order by c.accepted_at)
        from gimmi_v157_private.consents c left join gimmi_v157_private.doc_revisions dr on dr.doc = c.doc where c.user_id = v), '[]'::jsonb),
      'распространение', (select jsonb_build_object('фото профиля гостям', p.photo_guests, 'желания на страницах для поисковиков', p.seo, 'изменено', p.updated_at)
          from gimmi_v157_private.publicity p where p.user_id = v)),
    'Уведомления', coalesce((select jsonb_agg(jsonb_build_object('заголовок', x.title, 'текст', x.body, 'дата', x.created_at, 'прочитано', x.read_at) order by x.created_at)
      from (select * from public.notifications n where n.recipient_id = v order by n.created_at desc limit 5000) x), '[]'::jsonb),
    'Прочие записи', v_other,
    '_files', coalesce((select jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'path', o.name, 'created_at', o.created_at,
          'size', (o.metadata ->> 'size')::bigint))
      from (select * from storage.objects o where o.owner_id = v::text order by o.created_at desc limit 500) o), '[]'::jsonb));
end $$;
revoke all on function public.gimi_data_export_v144() from public, anon;
grant execute on function public.gimi_data_export_v144() to authenticated;
