-- Гими (ХОЧУ) — схема базы данных Supabase.
-- Снимок структуры рабочего проекта hochu-marketplace, PostgreSQL 17.11.
-- Только структура: данных пользователей, паролей и ключей здесь нет.
--
-- Состав: 22 схем, 150 таблиц, 248 функций, 206 политик доступа,
-- 78 триггеров, 191 индексов, 8 бакетов хранилища, 10 задач по расписанию.
--
-- Восстановление: выполнить ОДИН раз в ПУСТОМ проекте Supabase (SQL Editor) от имени postgres.
-- Файл собран запросами к системному каталогу, а не pg_dump, и на чистом проекте не проверялся:
-- перед использованием в бою прогоните его на тестовом проекте.
-- Не входит в файл: данные таблиц, пользователи auth, файлы хранилища, секреты Vault,
-- настройки авторизации и секреты GitHub Actions.

set check_function_bodies = off;
set client_min_messages = warning;


-- ============================================================================
-- Расширения (7)
-- ============================================================================

create extension if not exists dblink with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_stat_statements with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists supabase_vault with schema vault;
create extension if not exists "uuid-ossp" with schema extensions;


-- ============================================================================
-- Схемы (21)
-- ============================================================================

create schema if not exists gimi_buyer_private;
create schema if not exists gimi_journey_private;
create schema if not exists gimi_launch_private;
create schema if not exists gimi_private;
create schema if not exists hochu_auction_private;
create schema if not exists hochu_calls_private;
create schema if not exists hochu_comfort_private;
create schema if not exists hochu_crowd_media_private;
create schema if not exists hochu_deletion_private;
create schema if not exists hochu_growth_private;
create schema if not exists hochu_guidance_private;
create schema if not exists hochu_kindness_private;
create schema if not exists hochu_lifetime_private;
create schema if not exists hochu_questions_private;
create schema if not exists hochu_saved_seller_private;
create schema if not exists hochu_search_private;
create schema if not exists hochu_service_private;
create schema if not exists hochu_social_private;
create schema if not exists hochu_test;
create schema if not exists hochu_trade_private;
create schema if not exists hochu_workspace_private;


-- ============================================================================
-- Права на схемы (30)
-- ============================================================================

grant usage on schema gimi_buyer_private to authenticated;
grant usage on schema gimi_journey_private to authenticated;
grant usage on schema gimi_launch_private to anon;
grant usage on schema gimi_launch_private to authenticated;
grant usage on schema hochu_auction_private to anon;
grant usage on schema hochu_auction_private to authenticated;
grant usage on schema hochu_calls_private to authenticated;
grant usage on schema hochu_comfort_private to authenticated;
grant usage on schema hochu_crowd_media_private to anon;
grant usage on schema hochu_crowd_media_private to authenticated;
grant usage on schema hochu_deletion_private to anon;
grant usage on schema hochu_deletion_private to authenticated;
grant usage on schema hochu_deletion_private to service_role;
grant usage on schema hochu_growth_private to anon;
grant usage on schema hochu_growth_private to authenticated;
grant usage on schema hochu_guidance_private to anon;
grant usage on schema hochu_guidance_private to authenticated;
grant usage on schema hochu_guidance_private to service_role;
grant usage on schema hochu_kindness_private to authenticated;
grant usage on schema hochu_lifetime_private to authenticated;
grant usage on schema hochu_questions_private to anon;
grant usage on schema hochu_questions_private to authenticated;
grant usage on schema hochu_saved_seller_private to authenticated;
grant usage on schema hochu_search_private to authenticated;
grant usage on schema hochu_service_private to authenticated;
grant usage on schema hochu_social_private to anon;
grant usage on schema hochu_social_private to authenticated;
grant usage on schema hochu_trade_private to authenticated;
grant usage on schema hochu_workspace_private to anon;
grant usage on schema hochu_workspace_private to authenticated;


-- ============================================================================
-- Таблицы (150)
-- ============================================================================

create table gimi_buyer_private.publications (
  user_id uuid not null,
  kind text not null,
  item_id uuid not null,
  created_at timestamp with time zone default clock_timestamp() not null,
  paid_order_id uuid
);

create table gimi_journey_private.launch (
  id boolean default true not null,
  started_at timestamp with time zone default clock_timestamp() not null
);

create table gimi_journey_private.preferences (
  user_id uuid not null,
  enabled boolean default true not null
);

create table gimi_journey_private.reminders (
  user_id uuid not null,
  deal_id uuid not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table gimi_launch_private.diagnostic_budget (
  minute_at timestamp with time zone not null,
  scope text not null,
  used integer not null
);

create table gimi_launch_private.diagnostics (
  minute_at timestamp with time zone not null,
  code text not null,
  phase text not null,
  agent text not null,
  version text not null,
  hits integer default 1 not null,
  last_seen timestamp with time zone default clock_timestamp() not null
);

create table gimi_launch_private.rate_windows (
  actor uuid not null,
  kind text not null,
  window_at timestamp with time zone not null,
  seconds integer not null,
  used integer not null
);

create table gimi_private.push_config_v67 (
  key text not null,
  value text not null
);

create table gimi_private.push_subscriptions_v67 (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text default ''::text not null,
  created_at timestamp with time zone default now() not null,
  last_test_at timestamp with time zone
);

create table hochu_auction_private.auctions (
  request_id uuid not null,
  buyer_id uuid not null,
  starts_at timestamp with time zone default clock_timestamp() not null,
  ends_at timestamp with time zone not null,
  min_step numeric(12,2) not null,
  revision bigint default 0 not null
);

create table hochu_auction_private.bid_events (
  id bigint generated always as identity not null,
  request_id uuid not null,
  offer_id uuid not null,
  seller_id uuid not null,
  price numeric(12,2) not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_auction_private.notice_jobs (
  request_id uuid not null,
  phase text default 'end'::text not null,
  next_due_at timestamp with time zone not null,
  finished_at timestamp with time zone,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_auction_private.notice_receipts (
  request_id uuid not null,
  recipient_id uuid not null,
  event text not null,
  sent_at timestamp with time zone not null
);

create table hochu_calls_private.attention_reads_v53 (
  user_id uuid not null,
  call_id uuid not null,
  seen_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_calls_private.calls (
  id uuid not null,
  caller_id uuid not null,
  callee_id uuid not null,
  kind text not null,
  context_id uuid not null,
  state text not null,
  created_at timestamp with time zone default clock_timestamp() not null,
  accepted_at timestamp with time zone,
  ended_at timestamp with time zone,
  caller_seen timestamp with time zone default clock_timestamp() not null,
  callee_seen timestamp with time zone,
  caller_token uuid not null,
  callee_token uuid,
  offer_sdp text,
  answer_sdp text
);

create table hochu_calls_private.phone_contacts (
  user_id uuid not null,
  phone text default ''::text not null,
  hidden boolean default true not null,
  updated_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_calls_private.preferences (
  user_id uuid not null,
  incoming boolean default true not null,
  ice_at timestamp with time zone default '-infinity'::timestamp with time zone not null
);

create table hochu_calls_private.slots (
  user_id uuid not null,
  call_id uuid not null
);

create table hochu_comfort_private.offer_history (
  id bigint generated always as identity not null,
  offer_id uuid not null,
  old_price numeric,
  new_price numeric,
  old_description text,
  new_description text,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_comfort_private.pins (
  kind text not null,
  context_id uuid not null,
  message_id uuid not null,
  actor_id uuid,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_comfort_private.preferred (
  user_id uuid not null,
  request_id uuid not null,
  offer_id uuid not null
);

create table hochu_comfort_private.replies (
  kind text not null,
  context_id uuid not null,
  message_id uuid not null,
  reply_id uuid not null
);

create table hochu_comfort_private.sends (
  actor_id uuid not null,
  token uuid not null,
  kind text not null,
  context_id uuid not null,
  message_id uuid not null,
  fingerprint text not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_crowd_media_private.creations (
  owner_id uuid not null,
  token uuid not null,
  campaign_id uuid not null,
  payload jsonb not null
);

create table hochu_crowd_media_private.favorites (
  user_id uuid not null,
  campaign_id uuid not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_deletion_private.context (
  backend integer not null,
  transaction_id bigint not null
);

create table hochu_deletion_private.files (
  job_id uuid not null,
  bucket text not null,
  path text not null
);

create table hochu_deletion_private.jobs (
  id uuid default gen_random_uuid() not null,
  user_id uuid,
  token_hash text not null,
  stage text default 'prepare'::text not null,
  lease_until timestamp with time zone default '-infinity'::timestamp with time zone not null,
  attempts integer default 0 not null,
  last_error text,
  created_at timestamp with time zone default now() not null,
  finished_at timestamp with time zone
);

create table hochu_deletion_private.markers (
  user_id uuid not null,
  created_at timestamp with time zone default now() not null
);

create table hochu_deletion_private.tick (
  id boolean default true not null,
  last_at timestamp with time zone default '-infinity'::timestamp with time zone not null
);

create table hochu_growth_private.api_windows (
  shop_id uuid not null,
  minute timestamp with time zone not null,
  calls integer not null
);

create table hochu_growth_private.auto_buyers (
  request_id uuid not null,
  maximum numeric not null,
  enabled boolean default true not null
);

create table hochu_growth_private.auto_sellers (
  offer_id uuid not null,
  enabled boolean default true not null
);

create table hochu_growth_private.buyer_reviews (
  deal_id uuid not null,
  seller_id uuid not null,
  buyer_id uuid not null,
  rating integer not null,
  comment text default ''::text not null,
  created_at timestamp with time zone default now() not null
);

create table hochu_growth_private.case_messages (
  id bigint generated always as identity not null,
  case_id uuid not null,
  author_id uuid not null,
  body text not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_growth_private.cases (
  id uuid default gen_random_uuid() not null,
  deal_id uuid not null,
  opened_by uuid not null,
  reason text not null,
  status text default 'open'::text not null,
  decision text,
  resolution text,
  reviewed_by uuid,
  created_at timestamp with time zone default now() not null,
  resolved_at timestamp with time zone
);

create table hochu_growth_private.catalog_quotes (
  id uuid default gen_random_uuid() not null,
  shop_id uuid not null,
  request_id uuid not null,
  product_id uuid not null,
  price numeric not null,
  terms text not null,
  offer_id uuid,
  expires_at timestamp with time zone default (now() + '48:00:00'::interval) not null
);

create table hochu_growth_private.city_points (
  city text not null,
  lat double precision not null,
  lon double precision not null
);

create table hochu_growth_private.evidence (
  id uuid default gen_random_uuid() not null,
  deal_id uuid not null,
  author_id uuid not null,
  note text not null,
  object_path text,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_growth_private.leads (
  id uuid default gen_random_uuid() not null,
  partner_id uuid not null,
  request_id uuid not null,
  from_shop uuid not null,
  to_shop uuid not null,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default now() not null
);

create table hochu_growth_private.locations (
  request_id uuid not null,
  district text not null
);

create table hochu_growth_private.partners (
  id uuid default gen_random_uuid() not null,
  from_shop uuid not null,
  to_shop uuid not null,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_growth_private.products (
  id uuid default gen_random_uuid() not null,
  shop_id uuid not null,
  sku text not null,
  title text not null,
  category text not null,
  brand text default ''::text not null,
  price numeric not null,
  stock integer not null,
  url text not null,
  active boolean default true not null,
  updated_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_growth_private.programs (
  seller_id uuid not null,
  enabled boolean default false not null,
  reward_rub numeric not null
);

create table hochu_growth_private.quotes (
  id uuid default gen_random_uuid() not null,
  offer_id uuid not null,
  origin text not null,
  price numeric not null,
  base_price numeric not null,
  expires_at timestamp with time zone not null,
  buyer_ok boolean default false not null,
  seller_ok boolean default false not null,
  status text default 'offered'::text not null,
  deal_id uuid,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_growth_private.receipts (
  deal_id uuid not null,
  title text not null,
  category text not null,
  city text not null,
  price numeric not null,
  request_description text not null,
  offer_description text not null,
  created_at timestamp with time zone default now() not null,
  recommendation_id uuid
);

create table hochu_growth_private.recommendations (
  id uuid default gen_random_uuid() not null,
  request_id uuid not null,
  seller_id uuid not null,
  referrer_id uuid not null,
  reward_rub numeric not null,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default clock_timestamp() not null,
  approved_at timestamp with time zone
);

create table hochu_growth_private.rewards (
  id uuid default gen_random_uuid() not null,
  recommendation_id uuid not null,
  deal_id uuid not null,
  payer_id uuid not null,
  recipient_id uuid not null,
  amount numeric not null,
  available_at timestamp with time zone not null,
  status text default 'pending'::text not null,
  payment_note text default ''::text not null,
  reported_at timestamp with time zone,
  paid_at timestamp with time zone
);

create table hochu_growth_private.sales (
  product_id uuid not null,
  day date not null,
  units integer not null
);

create table hochu_growth_private.sharing (
  request_id uuid not null,
  enabled boolean default true not null,
  updated_at timestamp with time zone default now() not null
);

create table hochu_growth_private.shops (
  id uuid default gen_random_uuid() not null,
  owner_id uuid not null,
  name text not null,
  url text not null,
  city text default ''::text not null,
  network_enabled boolean default false not null,
  active boolean default true not null,
  token_hash text,
  token_prefix text,
  token_created_at timestamp with time zone,
  created_at timestamp with time zone default now() not null
);

create table hochu_guidance_private.events (
  id bigint generated always as identity not null,
  deal_id uuid not null,
  actor_id uuid,
  kind text not null,
  at timestamp with time zone,
  note text default ''::text not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_guidance_private.notices (
  deal_id uuid not null,
  revision integer not null,
  kind text not null,
  recipient_id uuid not null,
  created_at timestamp with time zone default now() not null
);

create table hochu_guidance_private.offer_watches (
  request_id uuid not null,
  buyer_id uuid not null,
  enabled boolean default true not null,
  updated_at timestamp with time zone default now() not null
);

create table hochu_guidance_private.schedule (
  deal_id uuid not null,
  agreed_at timestamp with time zone,
  proposal_at timestamp with time zone,
  proposed_by uuid,
  revision integer default 0 not null,
  agreed_revision integer default 0 not null,
  delay_note text default ''::text not null,
  delayed_by uuid,
  updated_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_guidance_private.seller_views (
  request_id uuid not null,
  viewer_id uuid not null,
  seen_at timestamp with time zone default now() not null
);

create table hochu_guidance_private.tariff_catalog (
  code text not null,
  title text not null,
  kind text not null,
  price_min integer not null,
  price_max integer,
  unit_minor bigint,
  enabled boolean default false not null,
  sort integer not null
);

create table hochu_guidance_private.tariff_drafts (
  user_id uuid not null,
  items jsonb default '{}'::jsonb not null,
  note text default ''::text not null,
  revision integer default 0 not null,
  updated_at timestamp with time zone default now() not null
);

create table hochu_guidance_private.tariff_events (
  id bigint generated always as identity not null,
  order_id uuid not null,
  kind text not null,
  note text default ''::text not null,
  created_at timestamp with time zone default now() not null
);

create table hochu_guidance_private.tariff_orders (
  id uuid not null,
  user_id uuid not null,
  items jsonb not null,
  snapshot jsonb not null,
  note text not null,
  status text default 'requested'::text not null,
  amount_minor bigint,
  currency text default 'RUB'::text not null,
  terms text default ''::text not null,
  reviewer_id uuid,
  reviewed_at timestamp with time zone,
  expires_at timestamp with time zone,
  provider_id text,
  attempt_started_at timestamp with time zone,
  confirmation_url text,
  provider_test boolean,
  paid_at timestamp with time zone,
  fulfilled_at timestamp with time zone,
  fulfillment_note text,
  refunded_minor bigint default 0 not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

create table hochu_kindness_private.events (
  id bigint generated always as identity not null,
  wish_id uuid not null,
  actor_id uuid not null,
  kind text not null,
  note text default ''::text not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_kindness_private.offers (
  id uuid default gen_random_uuid() not null,
  wish_id uuid not null,
  helper_id uuid not null,
  body text not null,
  status text default 'proposed'::text not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_kindness_private.reports (
  id uuid default gen_random_uuid() not null,
  wish_id uuid not null,
  reporter_id uuid not null,
  reason text not null,
  status text default 'new'::text not null,
  reviewer_id uuid,
  note text,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_kindness_private.wishes (
  id uuid default gen_random_uuid() not null,
  author_id uuid not null,
  title text not null,
  body text not null,
  category text not null,
  city text not null,
  status text default 'open'::text not null,
  helper_id uuid,
  hidden boolean default false not null,
  created_at timestamp with time zone default clock_timestamp() not null,
  updated_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_questions_private.questions (
  id uuid default gen_random_uuid() not null,
  request_id uuid not null,
  author_id uuid not null,
  body text not null,
  question_key text not null,
  answer text,
  answered_at timestamp with time zone,
  answered_by uuid,
  is_hidden boolean default false not null,
  hidden_at timestamp with time zone,
  hidden_by uuid,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_questions_private.reports (
  id uuid default gen_random_uuid() not null,
  question_id uuid not null,
  reporter_id uuid not null,
  reason text not null,
  details text default ''::text not null,
  status text default 'new'::text not null,
  reviewed_by uuid,
  reviewed_at timestamp with time zone,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_search_private.notified_requests (
  user_id uuid not null,
  request_id uuid not null
);

create table hochu_service_private.chat_files (
  id uuid default gen_random_uuid() not null,
  chat_id uuid not null,
  message_id uuid not null,
  owner_id uuid not null,
  path text not null,
  name text not null,
  mime text not null,
  size bigint not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_service_private.replies (
  id uuid default gen_random_uuid() not null,
  ticket_id uuid not null,
  author_id uuid not null,
  staff boolean default false not null,
  body text not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_service_private.ticket_events (
  id bigint generated always as identity not null,
  ticket_id uuid not null,
  actor_id uuid not null,
  status text not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_service_private.tickets (
  id uuid default gen_random_uuid() not null,
  number bigint generated always as identity not null,
  owner_id uuid not null,
  subject text not null,
  category text not null,
  status text default 'new'::text not null,
  created_at timestamp with time zone default clock_timestamp() not null,
  updated_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_social_private.ad_views (
  campaign_id uuid not null,
  user_id uuid not null,
  day date default CURRENT_DATE not null,
  clicked boolean default false not null
);

create table hochu_social_private.ai_usage (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  shop_id uuid not null,
  request_id uuid not null,
  created_at timestamp with time zone default clock_timestamp() not null,
  status text default 'reserved'::text not null
);

create table hochu_social_private.campaigns (
  id uuid default gen_random_uuid() not null,
  shop_id uuid not null,
  offer_id uuid not null,
  title text not null,
  body text not null,
  advertiser text not null,
  inn text not null,
  erid text not null,
  status text default 'pending'::text not null,
  ends_at timestamp with time zone not null,
  reviewed_by uuid,
  review_note text,
  created_at timestamp with time zone default now() not null
);

create table hochu_social_private.comments (
  id uuid default gen_random_uuid() not null,
  author_id uuid not null,
  target_kind text not null,
  target_id uuid not null,
  body text not null,
  hidden boolean default false not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_social_private.drafts (
  id uuid not null,
  user_id uuid not null,
  data jsonb not null,
  updated_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_social_private.favorites (
  user_id uuid not null,
  request_id uuid not null
);

create table hochu_social_private.follows (
  user_id uuid not null,
  target_id uuid not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_social_private.history (
  user_id uuid not null,
  request_id uuid not null,
  seen_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_social_private.lead_access (
  shop_id uuid not null,
  request_id uuid not null,
  contact_status text default 'pending'::text not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_social_private.license_events (
  id bigint generated always as identity not null,
  user_id uuid not null,
  plan text not null,
  valid_until timestamp with time zone not null,
  granted_by uuid,
  reason text not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_social_private.licenses (
  user_id uuid not null,
  plan text not null,
  valid_until timestamp with time zone not null,
  granted_by uuid,
  reason text not null
);

create table hochu_social_private.members (
  user_id uuid not null,
  category text not null,
  created_at timestamp with time zone default now() not null
);

create table hochu_social_private.monitor_seen (
  shop_id uuid not null,
  request_id uuid not null,
  created_at timestamp with time zone default now() not null
);

create table hochu_social_private.plan_requests (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  plan text not null,
  note text not null,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default now() not null
);

create table hochu_social_private.posts (
  id uuid default gen_random_uuid() not null,
  author_id uuid not null,
  kind text not null,
  body text not null,
  category text not null,
  request_id uuid,
  deal_id uuid,
  media_path text,
  hidden boolean default false not null,
  expires_at timestamp with time zone,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_social_private.qualification (
  request_id uuid not null,
  deadline date,
  leads_enabled boolean default false not null,
  ai_enabled boolean default false not null,
  contact text default ''::text not null
);

create table hochu_social_private.reactions (
  user_id uuid not null,
  target_kind text not null,
  target_id uuid not null,
  kind text not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_social_private.recurring (
  id uuid default gen_random_uuid() not null,
  buyer_id uuid not null,
  shop_id uuid,
  title text not null,
  category text not null,
  city text not null,
  budget numeric not null,
  interval_days integer not null,
  next_at timestamp with time zone not null,
  enabled boolean default true not null
);

create table hochu_social_private.recurring_offers (
  id uuid default gen_random_uuid() not null,
  recurring_id uuid not null,
  product_id uuid not null,
  price numeric not null,
  body text not null,
  created_at timestamp with time zone default now() not null,
  expires_at timestamp with time zone default (now() + '7 days'::interval) not null
);

create table hochu_social_private.reports (
  id uuid default gen_random_uuid() not null,
  reporter_id uuid not null,
  target_kind text not null,
  target_id uuid not null,
  reason text not null,
  status text default 'new'::text not null,
  reviewer_id uuid,
  review_note text,
  reviewed_at timestamp with time zone,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_social_private.rules (
  shop_id uuid not null,
  auto_drafts boolean default false not null,
  monitor boolean default false not null,
  min_budget numeric,
  max_budget numeric,
  deadline_days integer default 30 not null,
  next_run timestamp with time zone default now() not null
);

create table hochu_social_private.settings (
  user_id uuid not null,
  enabled boolean default false not null,
  presence boolean default false not null,
  topics text[] default '{}'::text[] not null,
  last_seen timestamp with time zone,
  persona text default 'buyer'::text not null,
  precise_presence_v41 boolean default false not null
);

create table hochu_social_private.storefronts (
  shop_id uuid not null,
  slug text not null,
  about text not null,
  color text default '#526f5b'::text not null,
  enabled boolean default false not null
);

create table hochu_social_private.tasks (
  id uuid default gen_random_uuid() not null,
  shop_id uuid not null,
  request_id uuid not null,
  assignee_id uuid,
  due_at timestamp with time zone,
  status text default 'open'::text not null,
  note text default ''::text not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_social_private.team (
  shop_id uuid not null,
  user_id uuid not null,
  role text not null,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default now() not null
);

create table hochu_test.buyers (
  deal_id uuid not null,
  buyer_id uuid not null
);

create table hochu_test.confirmations (
  deal_id uuid not null,
  buyer_id uuid not null,
  decision text not null
);

create table hochu_test.deals (
  id uuid default gen_random_uuid() not null,
  status text default 'confirming'::text not null,
  confirmation_deadline timestamp with time zone not null,
  created_at timestamp with time zone default now() not null
);

create table hochu_test.snapshot_guard_103 (
  deal_id uuid not null,
  buyer_id uuid not null
);

create table hochu_test.snapshot_locks_107 (
  deal_id uuid not null,
  locked_at timestamp with time zone default now() not null
);

create table hochu_trade_private.feedback (
  offer_id uuid not null,
  buyer_id uuid not null,
  reason text not null,
  note text default ''::text not null,
  active boolean default true not null,
  notified_at timestamp with time zone,
  updated_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_trade_private.notes (
  user_id uuid not null,
  seller_id uuid not null,
  note text not null
);

create table hochu_trade_private.price_notices (
  request_id uuid not null,
  offer_id uuid not null,
  generation bigint not null
);

create table hochu_trade_private.renewals (
  offer_id uuid not null,
  valid_until timestamp with time zone not null
);

create table hochu_trade_private.voices (
  kind text not null,
  context_id uuid not null,
  message_id uuid not null,
  owner_id uuid not null,
  path text not null,
  mime text not null,
  size bigint not null,
  duration_ms integer not null,
  fingerprint text not null
);

create table hochu_trade_private.watches (
  request_id uuid not null,
  buyer_id uuid not null,
  threshold numeric not null,
  enabled boolean default true not null,
  generation bigint default 1 not null
);

create table hochu_workspace_private.blocks (
  owner_id uuid not null,
  other_id uuid not null,
  created_at timestamp with time zone default now() not null
);

create table hochu_workspace_private.category_map (
  category text not null,
  parent text not null,
  service boolean not null
);

create table hochu_workspace_private.events (
  id bigint generated always as identity not null,
  deal_id uuid not null,
  actor_id uuid,
  stage text not null,
  note text default ''::text not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table hochu_workspace_private.floors (
  offer_id uuid not null,
  amount numeric not null
);

create table hochu_workspace_private.flow (
  deal_id uuid not null,
  stage text default 'selected'::text not null,
  buyer_agreed boolean default false not null,
  seller_agreed boolean default false not null,
  revision bigint default 0 not null,
  cancel_reason text,
  updated_at timestamp with time zone default now() not null
);

create table hochu_workspace_private.hidden (
  user_id uuid not null,
  request_id uuid not null,
  created_at timestamp with time zone default now() not null
);

create table hochu_workspace_private.preferences (
  user_id uuid not null,
  categories text[] default '{}'::text[] not null,
  cities text[] default '{}'::text[] not null,
  brands text[] default '{}'::text[] not null
);

create table hochu_workspace_private.templates (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  title text not null,
  body text not null,
  created_at timestamp with time zone default now() not null
);

create table public.deals (
  id uuid default gen_random_uuid() not null,
  request_id uuid not null,
  offer_id uuid not null,
  buyer_id uuid not null,
  seller_id uuid not null,
  status text default 'selected'::text not null,
  selected_at timestamp with time zone default now() not null,
  completed_at timestamp with time zone,
  quantity integer default 1 not null,
  offer_price numeric,
  offer_description text
);

create table public.gimi_population_v57 (
  id boolean default true not null,
  users_count bigint not null,
  sellers_count bigint not null,
  updated_at timestamp with time zone default clock_timestamp() not null
);

create table public.hochu_admin_audit_v16 (
  id bigint generated always as identity not null,
  admin_id uuid not null,
  action text not null,
  target_id uuid,
  details jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null
);

create table public.hochu_admins (
  user_id uuid not null,
  created_at timestamp with time zone default now() not null
);

create table public.hochu_ai_calls_v171 (
  id bigint generated always as identity not null,
  user_id uuid not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table public.hochu_business_verification_audit_v181 (
  id bigint generated always as identity not null,
  seller_id uuid not null,
  reviewer_id uuid,
  action text not null,
  note text not null,
  created_at timestamp with time zone default now() not null
);

create table public.hochu_business_verifications_v181 (
  seller_id uuid not null,
  kind text not null,
  legal_name text not null,
  inn text not null,
  ogrn text not null,
  status text default 'pending'::text not null,
  review_note text,
  reviewer_id uuid,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  reviewed_at timestamp with time zone
);

create table public.hochu_crowd_bids_v200 (
  id uuid default gen_random_uuid() not null,
  campaign_id uuid not null,
  seller_id uuid not null,
  min_buyers integer not null,
  unit_price numeric(12,2) not null,
  details text default ''::text not null,
  created_at timestamp with time zone default now() not null,
  auto_open_enabled boolean default false not null
);

create table public.hochu_crowd_campaigns_v200 (
  id uuid default gen_random_uuid() not null,
  creator_id uuid not null,
  title text not null,
  category text not null,
  city text not null,
  description text default ''::text not null,
  target_size integer not null,
  status text default 'open'::text not null,
  ends_at timestamp with time zone not null,
  created_at timestamp with time zone default now() not null,
  wanted_price numeric(12,2),
  image_paths text[] default '{}'::text[] not null
);

create table public.hochu_crowd_confirmations_v210 (
  id uuid default gen_random_uuid() not null,
  deal_id uuid not null,
  buyer_id uuid not null,
  decision text not null,
  responded_at timestamp with time zone default now() not null
);

create table public.hochu_crowd_deal_buyers_v214 (
  deal_id uuid not null,
  buyer_id uuid not null,
  captured_at timestamp with time zone default now() not null
);

create table public.hochu_crowd_deals_v210 (
  id uuid default gen_random_uuid() not null,
  campaign_id uuid not null,
  bid_id uuid not null,
  seller_id uuid not null,
  locked_price numeric(14,2) not null,
  min_buyers integer not null,
  status text default 'confirming'::text not null,
  confirmation_deadline timestamp with time zone not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

create table public.hochu_crowd_members_v200 (
  campaign_id uuid not null,
  buyer_id uuid not null,
  joined_at timestamp with time zone default now() not null
);

create table public.hochu_crowd_price_events_v203 (
  id bigint generated always as identity not null,
  campaign_id uuid not null,
  bid_id uuid not null,
  unit_price numeric(12,2) not null,
  min_buyers integer not null,
  member_count integer not null,
  created_at timestamp with time zone default now() not null
);

create table public.hochu_direct_chats_v237 (
  id uuid default gen_random_uuid() not null,
  user_low uuid not null,
  user_high uuid not null,
  created_at timestamp with time zone default now() not null,
  last_message_at timestamp with time zone
);

create table public.hochu_direct_messages_v237 (
  id uuid default gen_random_uuid() not null,
  chat_id uuid not null,
  sender_id uuid not null,
  body text not null,
  created_at timestamp with time zone default now() not null,
  read_at timestamp with time zone
);

create table public.hochu_owners (
  user_id uuid not null,
  created_at timestamp with time zone default now() not null
);

create table public.hochu_pro_alert_deliveries_v192 (
  seller_id uuid not null,
  request_id uuid not null,
  notification_id uuid,
  score integer not null,
  delivered_at timestamp with time zone default now() not null
);

create table public.hochu_pro_audit_v19 (
  id bigint generated always as identity not null,
  seller_id uuid not null,
  actor_id uuid not null,
  action text not null,
  days integer not null,
  valid_until timestamp with time zone not null,
  created_at timestamp with time zone default now() not null
);

create table public.hochu_pro_entitlements_v19 (
  seller_id uuid not null,
  valid_until timestamp with time zone not null,
  updated_at timestamp with time zone default now() not null,
  granted_by uuid,
  grant_reason text default 'manual_test'::text not null
);

create table public.hochu_pro_reminders_v193 (
  seller_id uuid not null,
  reminder_type text not null,
  valid_until timestamp with time zone not null,
  notification_id uuid,
  sent_at timestamp with time zone default now() not null
);

create table public.hochu_rate_events_v15 (
  id bigint generated always as identity not null,
  user_id uuid not null,
  kind text not null,
  source_id uuid not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table public.hochu_reports (
  id uuid default gen_random_uuid() not null,
  reporter_id uuid not null,
  target_type text not null,
  target_id uuid not null,
  reason text not null,
  details text default ''::text not null,
  status text default 'new'::text not null,
  created_at timestamp with time zone default now() not null,
  reviewed_at timestamp with time zone
);

create table public.hochu_suspensions (
  user_id uuid not null,
  reason text not null,
  created_at timestamp with time zone default now() not null
);

create table public.hochu_verification_submissions_v182 (
  id bigint generated always as identity not null,
  seller_id uuid not null,
  submitted_at timestamp with time zone default now() not null
);

create table public.messages (
  id uuid default gen_random_uuid() not null,
  offer_id uuid not null,
  sender_id uuid not null,
  body text not null,
  created_at timestamp with time zone default now() not null
);

create table public.notifications (
  id uuid default gen_random_uuid() not null,
  recipient_id uuid not null,
  offer_id uuid,
  title text not null,
  body text not null,
  read_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  request_id uuid,
  auction_event text,
  request_event text,
  question_id uuid,
  qa_event text
);

create table public.offer_images (
  id uuid default gen_random_uuid() not null,
  offer_id uuid not null,
  path text not null,
  created_at timestamp with time zone default now() not null
);

create table public.offers (
  id uuid default gen_random_uuid() not null,
  request_id uuid not null,
  seller_id uuid not null,
  price numeric(12,2) not null,
  description text not null,
  created_at timestamp with time zone default now() not null,
  valid_until timestamp with time zone
);

create table public.profiles (
  id uuid not null,
  display_name text default 'Пользователь'::text not null,
  city text default ''::text not null,
  about text default ''::text not null,
  created_at timestamp with time zone default now() not null,
  avatar_path text,
  seller_type text default 'individual'::text not null
);

create table public.requests (
  id uuid default gen_random_uuid() not null,
  buyer_id uuid not null,
  title text not null,
  description text default ''::text not null,
  category text not null,
  city text not null,
  budget numeric(12,2) not null,
  status text default 'open'::text not null,
  created_at timestamp with time zone default now() not null,
  is_hidden boolean default false not null,
  image_paths text[] default '{}'::text[] not null,
  revision bigint default 0 not null,
  valid_for_days integer default 30 not null,
  expires_at timestamp with time zone,
  last_confirmed_at timestamp with time zone,
  expired_at timestamp with time zone,
  quantity integer default 1 not null
);

create table public.saved_searches (
  id uuid default gen_random_uuid() not null,
  user_id uuid default auth.uid() not null,
  name text not null,
  category text default ''::text not null,
  categories text[] default '{}'::text[] not null,
  query text default ''::text not null,
  city text default ''::text not null,
  brand text default ''::text not null,
  brand_keys text[] default '{}'::text[] not null,
  model text default ''::text not null,
  model_keys text[] default '{}'::text[] not null,
  min_budget numeric,
  max_budget numeric,
  enabled boolean default true not null,
  created_at timestamp with time zone default now() not null,
  query_keys text[] default '{}'::text[] not null
);

create table public.saved_sellers (
  user_id uuid default auth.uid() not null,
  seller_id uuid not null,
  created_at timestamp with time zone default clock_timestamp() not null
);

create table public.seller_reviews (
  id uuid default gen_random_uuid() not null,
  deal_id uuid not null,
  buyer_id uuid not null,
  seller_id uuid not null,
  rating integer not null,
  comment text default ''::text not null,
  created_at timestamp with time zone default now() not null
);

create table public.seller_subscriptions (
  id uuid default gen_random_uuid() not null,
  seller_id uuid not null,
  category text not null,
  city text default ''::text not null,
  min_budget numeric(12,2),
  max_budget numeric(12,2),
  enabled boolean default true not null,
  created_at timestamp with time zone default now() not null
);


-- ============================================================================
-- Функции (248)
-- ============================================================================

CREATE OR REPLACE FUNCTION gimi_buyer_private.api(p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare a uuid:=auth.uid();state jsonb;pending uuid;begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 if p_action='quota' then return gimi_buyer_private.quota(a)||jsonb_build_object('price_minor',19900,'plan_enabled',(select enabled from hochu_guidance_private.tariff_catalog where code='buyer_month'));end if;
 if p_action='order' then
 perform pg_advisory_xact_lock(hashtextextended(a::text||':publication-v58',0));state:=gimi_buyer_private.quota(a);if state->>'plan'='paid' and (state->>'remaining')::bigint>0 then raise exception 'Подписка уже активна. Используйте оставшиеся публикации.';end if;
 if not coalesce((select enabled from hochu_guidance_private.tariff_catalog where code='buyer_month'),false) then raise exception 'Подписка временно недоступна';end if;
 select id into pending from hochu_guidance_private.tariff_orders where user_id=a and items='{"buyer_month":1}'::jsonb and status in('requested','approved','payment_pending','paid') order by created_at desc limit 1;if found then return jsonb_build_object('id',pending);end if;
 return public.hochu_tariff_v35('submit',jsonb_build_object('id',gen_random_uuid())||'{"items":{"buyer_month":1},"note":"Подписка покупателя: 199 ₽, 25 новых публикаций на 30 дней с подключения, без автопродления. Общая для желаний, Толпой и бесплатной помощи."}'::jsonb);
 end if;raise exception 'Неизвестное действие';end$function$
;

CREATE OR REPLACE FUNCTION gimi_buyer_private.count_publication()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare owner_id uuid;item uuid;kind_name text;state jsonb;begin
 if tg_table_schema='public' and tg_table_name='requests' then owner_id:=new.buyer_id;item:=new.id;kind_name:='wish';elsif tg_table_schema='public' then owner_id:=new.creator_id;item:=new.id;kind_name:='crowd';else owner_id:=new.author_id;item:=new.id;kind_name:='kindness';end if;
 if auth.uid() is not null and auth.uid()<>owner_id then raise exception 'Публикация доступна только автору' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text||':publication-v58',0));
 if exists(select 1 from gimi_buyer_private.publications p where p.kind=kind_name and p.item_id=item) then raise exception 'Идентификатор публикации уже использован';end if;
 state:=gimi_buyer_private.quota(owner_id);if (state->>'remaining')::bigint<=0 then raise exception 'Лимит публикаций исчерпан. Откройте «Подписка покупателя» в профиле. Покупки, Толпой и помощь считаются вместе.' using errcode='P0001';end if;
 insert into gimi_buyer_private.publications(user_id,kind,item_id,paid_order_id) values(owner_id,kind_name,item,(state->>'order_id')::uuid);return new;
end$function$
;

CREATE OR REPLACE FUNCTION gimi_buyer_private.quota(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare start_at timestamptz:=(date_trunc('month',clock_timestamp() at time zone 'Asia/Yekaterinburg') at time zone 'Asia/Yekaterinburg');ord record;used_count bigint;begin
 select o.id,o.fulfilled_at into ord from hochu_guidance_private.tariff_orders o where o.user_id=p_user and o.status='fulfilled' and o.provider_test is false and o.paid_at is not null and o.fulfilled_at<=clock_timestamp() and o.fulfilled_at+interval '30 days'>clock_timestamp() and o.refunded_minor=0 and exists(select 1 from jsonb_array_elements(o.snapshot->'lines') line where line->>'code'='buyer_month' and line->>'qty'='1' and line->>'unit_minor'='19900') order by ((select count(*) from gimi_buyer_private.publications pu where pu.paid_order_id=o.id)<25) desc,o.fulfilled_at,o.id limit 1;
 if found then select count(*) into used_count from gimi_buyer_private.publications where user_id=p_user and paid_order_id=ord.id;return jsonb_build_object('plan','paid','limit',25,'used',used_count,'remaining',greatest(0,25-used_count),'period_start',ord.fulfilled_at,'period_end',ord.fulfilled_at+interval '30 days','order_id',ord.id);end if;
 select count(*) into used_count from gimi_buyer_private.publications where user_id=p_user and paid_order_id is null and created_at>=start_at and created_at<start_at+interval '1 month';return jsonb_build_object('plan','free','limit',30,'used',used_count,'remaining',greatest(0,30-used_count),'period_start',start_at,'period_end',start_at+interval '1 month');
end$function$
;

CREATE OR REPLACE FUNCTION gimi_buyer_private.select_offer(p_offer_id uuid, p_expected_price numeric, p_expected_description text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare a uuid:=auth.uid();rq uuid;buyer uuid;ofr public.offers%rowtype;begin
 if a is null or not public.hochu_account_active_v10() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 select o.request_id into rq from public.offers o where o.id=p_offer_id;if not found then raise exception 'Предложение недоступно';end if;
 select q.buyer_id into buyer from public.requests q where q.id=rq for update;if buyer is distinct from a then raise exception 'Выбрать предложение может только покупатель' using errcode='42501';end if;
 select * into ofr from public.offers where id=p_offer_id for update;if not found or ofr.request_id<>rq then raise exception 'Предложение недоступно';end if;
 if ofr.price is distinct from p_expected_price or coalesce(ofr.description,'') is distinct from coalesce(p_expected_description,'') then raise exception 'Цена или условия изменились. Обновите предложение и проверьте итог заново.' using errcode='40001';end if;
 perform public.hochu_select_offer_v8(p_offer_id);return '{"ok":true}'::jsonb;
end$function$
;

CREATE OR REPLACE FUNCTION gimi_journey_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare a uuid:=auth.uid();q jsonb;breakdown jsonb;begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 if p_action='quota' then
 perform pg_advisory_xact_lock(hashtextextended(a::text||':publication-v58',0));q:=gimi_buyer_private.api('quota');
 select jsonb_object_agg(x.kind,x.n) into breakdown from(select p.kind,count(*) as n from gimi_buyer_private.publications p where p.user_id=a and ((q->>'plan'='paid' and p.paid_order_id=(q->>'order_id')::uuid) or (q->>'plan'='free' and p.paid_order_id is null and p.created_at>=(q->>'period_start')::timestamptz and p.created_at<(q->>'period_end')::timestamptz)) group by p.kind)x;
 return q||jsonb_build_object('by_kind','{"wish":0,"crowd":0,"kindness":0}'::jsonb||coalesce(breakdown,'{}'::jsonb));
 elsif p_action='preferences_set' then
 if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise exception 'Укажите настройку напоминаний';end if;
 insert into gimi_journey_private.preferences(user_id,enabled) values(a,(p_data->>'enabled')::boolean) on conflict(user_id) do update set enabled=excluded.enabled;
 elsif p_action<>'preferences' then raise exception 'Неизвестное действие';end if;
 return jsonb_build_object('enabled',coalesce((select enabled from gimi_journey_private.preferences where user_id=a),true));end$function$
;

CREATE OR REPLACE FUNCTION gimi_journey_private.remind()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare n integer;begin
 with candidates as(select d.id as deal_id,u.user_id,d.offer_id,d.request_id from public.deals d left join hochu_workspace_private.flow f on f.deal_id=d.id left join hochu_guidance_private.schedule s on s.deal_id=d.id cross join gimi_journey_private.launch start cross join lateral(values(d.buyer_id),(d.seller_id))u(user_id) left join gimi_journey_private.preferences pref on pref.user_id=u.user_id
 where d.status not in('completed','cancelled') and coalesce(f.stage,'selected') not in('completed','cancelled') and (s.agreed_at is null or f.stage='received') and coalesce(pref.enabled,true) and greatest(d.selected_at,coalesce(f.updated_at,d.selected_at),coalesce(s.updated_at,d.selected_at),start.started_at)<=clock_timestamp()-interval '72 hours'
 and ((coalesce(f.stage,'selected')='selected' and ((u.user_id=d.buyer_id and not coalesce(f.buyer_agreed,false)) or (u.user_id=d.seller_id and not coalesce(f.seller_agreed,false)))) or (f.stage in('agreed','started') and u.user_id=d.seller_id) or f.stage='ready' or (f.stage in('shipped','work_done','received') and u.user_id=d.buyer_id)) and not hochu_workspace_private.blocked(d.buyer_id,d.seller_id) and not exists(select 1 from public.hochu_suspensions sus where sus.user_id in(d.buyer_id,d.seller_id)) and not exists(select 1 from hochu_deletion_private.markers m where m.user_id in(d.buyer_id,d.seller_id)) and exists(select 1 from auth.users a where a.id=u.user_id and a.deleted_at is null)),fresh as(insert into gimi_journey_private.reminders(user_id,deal_id) select user_id,deal_id from candidates on conflict do nothing returning user_id,deal_id)
 insert into public.notifications(recipient_id,title,body,offer_id,request_id) select f.user_id,'Сделка ждёт следующего шага','Этап сделки не менялся три дня. Откройте переписку, уточните условия или продолжите этапы сделки. Напоминания можно отключить в профиле.',d.offer_id,d.request_id from fresh f join public.deals d on d.id=f.deal_id;
 get diagnostics n=row_count;return n;end$function$
;

CREATE OR REPLACE FUNCTION gimi_launch_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();c text:=p_data->>'code';p text:=p_data->>'phase';b text:=p_data->>'agent';v text:=p_data->>'version';w timestamptz:=date_trunc('minute',clock_timestamp());n integer;t public.notifications;ticket uuid;did uuid;
begin
 if p_action='capabilities' then return jsonb_build_object('version','62.0.0','diagnostics',true,'limits',true);end if;
 if p_action='record' then
  if pg_column_size(p_data)>512 or c is null or c not in('js_error','promise_error','api_error','network_error','slow_api','feed_failure','feed_timeout','resource_error') or p is null or p not in('home','catalog','activity','chats','profile','other') or b is null or b not in('safari','other') or v is distinct from '62.0.0' then raise exception 'Некорректная диагностика' using errcode='22023';end if;
  -- No URL, stack, body, user ID, IP address or device identifier is accepted/stored.
  if p_data-array['code','phase','agent','version']<>'{}'::jsonb then raise exception 'Лишние поля диагностики' using errcode='22023';end if;
  insert into gimi_launch_private.diagnostic_budget values(date_trunc('day',w),'day',1) on conflict(minute_at,scope) do update set used=gimi_launch_private.diagnostic_budget.used+1 where gimi_launch_private.diagnostic_budget.used<1000 returning used into n;
  if n is null then return jsonb_build_object('accepted',false);end if;
  insert into gimi_launch_private.diagnostic_budget values(w,'minute',1) on conflict(minute_at,scope) do update set used=gimi_launch_private.diagnostic_budget.used+1 where gimi_launch_private.diagnostic_budget.used<30 returning used into n;
  if n is null then return jsonb_build_object('accepted',false);end if;
  insert into gimi_launch_private.diagnostics(minute_at,code,phase,agent,version) values(w,c,p,b,v) on conflict(minute_at,code,phase,agent,version) do update set hits=gimi_launch_private.diagnostics.hits+1,last_seen=clock_timestamp();
  return jsonb_build_object('accepted',true);
 end if;
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 if p_action='summary' then
  if not (public.hochu_is_admin() or public.hochu_is_owner_v11()) then raise exception 'Доступ только администрации' using errcode='42501';end if;
  return jsonb_build_object('sampled',true,'retention_days',7,'window_hours',24,'errors',coalesce((select jsonb_agg(x) from(select code,phase,agent,version,sum(hits) as hits,max(last_seen) as last_seen from gimi_launch_private.diagnostics where minute_at>clock_timestamp()-interval '24 hours' group by code,phase,agent,version order by sum(hits) desc limit 100)x),'[]'::jsonb),'sample_limit_per_minute',30,'sample_limit_per_day',1000);
 elsif p_action='notification_target' then
  select * into t from public.notifications where id=(p_data->>'id')::uuid and recipient_id=a;
  if not found then raise exception 'Уведомление недоступно' using errcode='42501';end if;
  if t.title like 'Поддержка%№%' then
   select id into ticket from hochu_service_private.tickets where number=substring(t.title from '№([0-9]+)')::bigint and (owner_id=a or public.hochu_is_admin());
   if ticket is not null then return jsonb_build_object('kind','support','id',ticket);end if;
  elsif t.offer_id is not null and (t.title in('Сделка ждёт следующего шага','Наступил согласованный срок сделки','Напоминание о сроке сделки') or t.title like 'Срок сделки%') then
   select id into did from public.deals where offer_id=t.offer_id and a in(buyer_id,seller_id) order by selected_at desc limit 1;
   if did is not null then return jsonb_build_object('kind','deal','id',did);end if;
  end if;
  return jsonb_build_object('kind','unavailable');
 end if;
 raise exception 'Неизвестное действие' using errcode='22023';
end$function$
;

CREATE OR REPLACE FUNCTION gimi_launch_private.clean()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 delete from gimi_launch_private.diagnostics where minute_at<clock_timestamp()-interval '7 days';
 delete from gimi_launch_private.diagnostic_budget where minute_at<clock_timestamp()-interval '2 days';
 delete from gimi_launch_private.rate_windows where window_at<clock_timestamp()-interval '2 days';
$function$
;

CREATE OR REPLACE FUNCTION gimi_launch_private.consume(a uuid, k text, s integer, cap integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare w timestamptz:=to_timestamp(floor(extract(epoch from clock_timestamp())/s)*s);n integer;
begin
 insert into gimi_launch_private.rate_windows(actor,kind,window_at,seconds,used) values(a,k,w,s,1)
 on conflict(actor,kind,seconds,window_at) do update set used=gimi_launch_private.rate_windows.used+1 where gimi_launch_private.rate_windows.used<cap returning used into n;
 if n is null then raise exception 'Слишком много действий. Подождите и повторите попытку.' using errcode='P0001';end if;
end$function$
;

CREATE OR REPLACE FUNCTION gimi_launch_private.guard_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();k text:=tg_argv[0];m integer:=tg_argv[1]::integer;h integer:=tg_argv[2]::integer;
begin
 if a is null then return new;end if;
 if tg_table_schema='storage' then if new.bucket_id not in('hochu-avatars','hochu-request-images','hochu-offer-images','hochu-chat-files-v30','hochu-crowd-images-v43','hochu-social-v27','hochu-deal-evidence-v26','hochu-voice-v55') then return new;end if;end if;
 perform gimi_launch_private.consume(a,k,60,m);perform gimi_launch_private.consume(a,k,3600,h);return new;
end$function$
;

CREATE OR REPLACE FUNCTION gimi_private.population_trigger_v57()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$begin perform gimi_private.refresh_population_v57();return null;end$function$
;

CREATE OR REPLACE FUNCTION gimi_private.push_dispatch_v67(p_user uuid, p_title text, p_body text, p_tag text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_subs jsonb; v_secret text; v_priv text; v_pub text;
begin
  select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) into v_subs
  from (select endpoint, p256dh, auth from gimi_private.push_subscriptions_v67 where user_id = p_user order by created_at desc limit 10) s;
  if v_subs is null then return; end if;
  select value into v_secret from gimi_private.push_config_v67 where key = 'hook_secret';
  select value into v_priv from gimi_private.push_config_v67 where key = 'vapid_private';
  select value into v_pub from gimi_private.push_config_v67 where key = 'vapid_public';
  if v_secret is null or v_priv is null or v_pub is null then return; end if;
  perform net.http_post(
    url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimi-push-v67',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('secret', v_secret, 'vapid', jsonb_build_object('public', v_pub, 'private', v_priv),
      'subs', v_subs, 'title', left(coalesce(p_title, 'Гими'), 120), 'body', left(coalesce(p_body, ''), 300), 'tag', p_tag),
    timeout_milliseconds := 8000);
end $function$
;

CREATE OR REPLACE FUNCTION gimi_private.push_on_notification_v67()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  begin
    perform gimi_private.push_dispatch_v67(new.recipient_id, new.title, new.body, new.id::text);
  exception when others then
    null; -- доставка на телефон никогда не должна мешать записи уведомления
  end;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION gimi_private.refresh_population_v57()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u bigint;s bigint;
begin
 perform pg_advisory_xact_lock(5700570057);
 with eligible as (select p.id from public.profiles p join auth.users a on a.id=p.id where a.deleted_at is null and not exists(select 1 from public.hochu_suspensions x where x.user_id=p.id) and not exists(select 1 from hochu_deletion_private.markers m where m.user_id=p.id))
 select count(*),count(*) filter(where exists(select 1 from public.offers o where o.seller_id=eligible.id) or exists(select 1 from hochu_growth_private.shops sh where sh.owner_id=eligible.id and sh.active)) into u,s from eligible;
 insert into public.gimi_population_v57(id,users_count,sellers_count) values(true,u,s) on conflict(id) do update set users_count=excluded.users_count,sellers_count=excluded.sellers_count,updated_at=clock_timestamp() where (gimi_population_v57.users_count,gimi_population_v57.sellers_count) is distinct from (excluded.users_count,excluded.sellers_count);
end $function$
;

CREATE OR REPLACE FUNCTION hochu_auction_private.deliver_notice_once(p_request_id uuid, p_recipient_id uuid, p_event text, p_offer_id uuid, p_title text, p_body text, p_now timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare claimed integer;
begin
 insert into hochu_auction_private.notice_receipts(request_id,recipient_id,event,sent_at)
 values(p_request_id,p_recipient_id,p_event,p_now) on conflict do nothing;
 get diagnostics claimed=row_count;
 if claimed=0 then return false;end if;
 insert into public.notifications(recipient_id,request_id,offer_id,auction_event,title,body,created_at)
 values(p_recipient_id,p_request_id,p_offer_id,p_event,p_title,p_body,p_now);
 return true;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_auction_private.enqueue_end_notice()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 insert into hochu_auction_private.notice_jobs(request_id,next_due_at) values(new.request_id,new.ends_at) on conflict do nothing;
 return new;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_auction_private.feed(p_request_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare moment timestamptz:=statement_timestamp(); result jsonb;
begin
 if p_request_ids is null or cardinality(p_request_ids)>200 or array_position(p_request_ids,null) is not null then
  raise exception 'Передайте до 200 идентификаторов желаний' using errcode='22023';
 end if;
 -- Intentionally public: no auth-only fields, own bid or seller identities are returned.
 -- Visibility is the same for auth.uid() IS NULL and signed-in users.
 select coalesce(jsonb_agg(jsonb_build_object(
  'request_id',r.id,'status',case when moment>=a.ends_at then 'ended' else 'active' end,
  'best_price',b.best,'offer_count',b.amount,'min_step',a.min_step,'ends_at',a.ends_at,'server_now',moment
 ) order by a.ends_at,r.id),'[]'::jsonb) into result
 from public.requests r join hochu_auction_private.auctions a on a.request_id=r.id
 cross join lateral(select min(o.price) best,count(*) amount from public.offers o where o.request_id=r.id
  and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id)) b
 where r.id=any(p_request_ids) and r.status='open' and not r.is_hidden
  and not exists(select 1 from public.deals d where d.request_id=r.id);
 return result;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_auction_private.finish_now_v42(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();r public.requests%rowtype;t hochu_auction_private.auctions%rowtype;
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 select * into r from public.requests where id=p_request_id for update;
 if r.id is null or r.buyer_id<>a or r.status<>'open' or r.is_hidden or exists(select 1 from public.deals where request_id=r.id) then raise exception 'Завершить торги может только покупатель своего открытого желания до выбора продавца' using errcode='42501';end if;
 select * into t from hochu_auction_private.auctions where request_id=r.id for update;
 if t.request_id is null then raise exception 'Торги не запускались';end if;
 if t.ends_at>clock_timestamp() then
  update hochu_auction_private.auctions set ends_at=least(ends_at,greatest(clock_timestamp(),starts_at+interval '1 microsecond')),revision=revision+1 where request_id=r.id;
  update hochu_auction_private.notice_jobs set next_due_at=clock_timestamp() where request_id=r.id and phase='end';
 end if;
 return hochu_auction_private.state(r.id);
end$function$
;

CREATE OR REPLACE FUNCTION hochu_auction_private.guard_deal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.requests%rowtype; finish timestamptz;
begin
 select * into r from public.requests where id=new.request_id for update;
 select ends_at into finish from hochu_auction_private.auctions where request_id=new.request_id;
 if finish is not null then
  if auth.uid() is null or auth.uid() is distinct from r.buyer_id then raise exception 'Выбрать продавца может только покупатель' using errcode='42501';end if;
  if r.is_hidden then raise exception 'Желание скрыто';end if;
  if clock_timestamp()<finish then raise exception 'Выбрать продавца можно после окончания торгов';end if;
 end if;
 return new;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_auction_private.guard_offer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.requests%rowtype; a hochu_auction_private.auctions%rowtype; best numeric;
begin
 if auth.uid() is null or new.seller_id is distinct from auth.uid() or not public.hochu_account_active_v10() then
  raise exception 'Требуется активный аккаунт продавца' using errcode='42501';
 end if;
 -- Request row is the common lock for start, insert, lower, close and select.
 select * into r from public.requests where id=new.request_id for update;
 if not found or r.status<>'open' or r.is_hidden or r.buyer_id=auth.uid()
  or exists(select 1 from public.deals where request_id=r.id) then
  raise exception 'Желание недоступно для предложений' using errcode='42501';
 end if;
 select * into a from hochu_auction_private.auctions where request_id=r.id;
 if tg_op='UPDATE' then
  if a.request_id is null then raise exception 'Изменение цены доступно только в торгах';end if;
  if row(new.id,new.request_id,new.seller_id,new.description,new.created_at) is distinct from row(old.id,old.request_id,old.seller_id,old.description,old.created_at) then
   raise exception 'В торгах можно менять только цену' using errcode='42501';
  end if;
  if new.price>=old.price then raise exception 'Новая цена должна быть ниже вашей предыдущей';end if;
 end if;
 if a.request_id is null then return new;end if;
 if clock_timestamp()>=a.ends_at then raise exception 'Торги завершены. Новые ставки не принимаются';end if;
 if new.price is null or not(new.price between 1 and 1000000000) or new.price<>trunc(new.price,2) then
  raise exception 'Цена — от 1 до 1 000 000 000 ₽, не более двух знаков после запятой';
 end if;
 select min(o.price) into best from public.offers o where o.request_id=r.id
  and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id);
 if (best is null and new.price>r.budget) or (best is not null and new.price>best-a.min_step) then
  raise exception 'Цена должна быть не выше % ₽',coalesce(best-a.min_step,r.budget) using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':auction',0));
 if (select count(*) from hochu_auction_private.bid_events where seller_id=auth.uid() and created_at>clock_timestamp()-interval '1 hour')>=30 then
  raise exception 'Не более 30 ставок в час. Попробуйте позже';
 end if;
 return new;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_auction_private.guard_request_terms()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if row(new.title,new.description,new.category,new.city,new.budget,new.image_paths)
 is distinct from row(old.title,old.description,old.category,old.city,old.budget,old.image_paths)
 and exists(select 1 from hochu_auction_private.auctions where request_id=old.id) then
  if auth.uid() is null then raise exception 'Требуется авторизация' using errcode='42501';end if;
  raise exception 'После начала торгов условия желания зафиксированы. Можно закрыть желание';
 end if;
 return new;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_auction_private.lower_bid(p_offer_id uuid, p_price numeric, p_expected_price numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.offers%rowtype; req uuid;
begin
 if auth.uid() is null or not public.hochu_account_active_v10() then raise exception 'Требуется активный аккаунт продавца' using errcode='42501';end if;
 select request_id into req from public.offers where id=p_offer_id and seller_id=auth.uid();
 if not found then raise exception 'Предложение недоступно' using errcode='42501';end if;
 perform 1 from public.requests where id=req for update;
 select * into o from public.offers where id=p_offer_id for update;
 if o.price is distinct from p_expected_price then raise exception 'Цена уже изменилась. Обновите торги' using errcode='40001';end if;
 update public.offers set price=p_price where id=o.id;
 return hochu_auction_private.state(req);
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_auction_private.mine(p_filter text, p_limit integer, p_offset integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); moment timestamptz:=statement_timestamp(); active_account boolean; result jsonb;
begin
 if actor is null then raise exception 'Требуется авторизация' using errcode='42501';end if;
 if p_filter is null or p_filter not in ('all','leading','outbid','ended','paused','selected') or p_limit is null or p_limit<1 or p_limit>50 or p_offset is null or p_offset<0 or p_offset>100000 then
  raise exception 'Некорректные параметры списка торгов' using errcode='22023';
 end if;
 active_account:=public.hochu_account_active_v10();
 with base as (
  select r.id request_id,r.title,r.category,r.city,r.budget,r.description,r.buyer_id,r.status request_status,
   r.is_hidden,r.created_at,r.image_paths,r.revision request_revision,a.ends_at,a.min_step,a.revision,
   o.id own_offer_id,o.price own_price,o.created_at own_created_at,b.best,b.amount,
   d.offer_id selected_offer,
   case when d.id is not null then 'selected' when r.status<>'open' or r.is_hidden then 'closed'
    when moment>=a.ends_at then 'ended' else 'active' end auction_status
  from public.offers o join hochu_auction_private.auctions a on a.request_id=o.request_id
   join public.requests r on r.id=a.request_id left join public.deals d on d.request_id=r.id
   cross join lateral(select min(candidate.price) best,count(*) amount from public.offers candidate where candidate.request_id=r.id
    and not exists(select 1 from public.hochu_suspensions s where s.user_id=candidate.seller_id)) b
  where o.seller_id=actor
 ), classified as (
  select *,case when auction_status='selected' then 'selected' when auction_status='closed' or not active_account then 'paused'
   when auction_status='ended' then 'ended' when own_price=best then 'leading' else 'outbid' end bucket from base
 ), filtered as (
  select * from classified where p_filter='all' or bucket=p_filter
 ), page as (
  select * from filtered order by case when auction_status='active' then 0 else 1 end,
   case when auction_status='active' then ends_at end,own_created_at desc,own_offer_id
  limit p_limit offset p_offset
 )
 select jsonb_build_object('server_now',moment,'total',(select count(*) from filtered),
  'has_more',(select count(*) from filtered)>p_offset+p_limit,
  'counts',jsonb_build_object('all',(select count(*) from classified),'leading',(select count(*) from classified where bucket='leading'),
   'outbid',(select count(*) from classified where bucket='outbid'),'ended',(select count(*) from classified where bucket='ended'),
   'paused',(select count(*) from classified where bucket='paused'),'selected',(select count(*) from classified where bucket='selected')),
  'items',coalesce((select jsonb_agg(jsonb_build_object('request_id',request_id,
   'request',case when is_hidden then null else jsonb_build_object('id',request_id,'buyer_id',buyer_id,'title',title,'description',description,
    'category',category,'city',city,'budget',budget,'status',request_status,'is_hidden',false,'created_at',created_at,'image_paths',image_paths,'revision',request_revision) end,
   'bucket',bucket,'is_hidden',is_hidden,'won',selected_offer=own_offer_id,
   'own_offer',jsonb_build_object('id',own_offer_id,'request_id',request_id,'seller_id',actor,'price',own_price,'created_at',own_created_at),
   'state',jsonb_build_object('request_id',request_id,'status',auction_status,'server_now',moment,'ends_at',ends_at,'min_step',min_step,
    'best_price',best,'offer_count',amount,'own_offer_id',own_offer_id,'own_price',own_price,'is_leader',own_price=best,
    'max_next_price',best-min_step,'revision',revision,
    'can_bid',auction_status='active' and active_account and best-min_step>=1)
  )) from page),'[]'::jsonb)) into result;
 return result;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_auction_private.process_end_notices(p_request_ids uuid[] DEFAULT NULL::uuid[], p_now timestamp with time zone DEFAULT clock_timestamp(), p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare job record; seller record; sellers jsonb; best numeric; amount integer; delivered integer:=0; processed integer:=0; buyer_sent timestamptz; next_reminder timestamptz;
begin
 if p_now is null or p_limit is null or p_limit<1 or p_limit>500 or (p_request_ids is not null and cardinality(p_request_ids)>500) then
  raise exception 'Некорректные параметры обработки уведомлений' using errcode='22023';
 end if;
 if not pg_try_advisory_xact_lock(hashtextextended('hochu-auction-end-notices-v246',0)) then
  return jsonb_build_object('processed_auctions',0,'notifications',0,'busy',true);
 end if;
 for job in
  select j.request_id,j.phase,a.ends_at,r.buyer_id,r.title,r.status,r.is_hidden
  from hochu_auction_private.notice_jobs j join hochu_auction_private.auctions a on a.request_id=j.request_id
   join public.requests r on r.id=j.request_id
  where j.phase<>'done' and j.next_due_at<=p_now and a.ends_at<=p_now
   and (p_request_ids is null or j.request_id=any(p_request_ids))
  order by j.next_due_at,j.request_id limit p_limit for update of j,r skip locked
 loop
  processed:=processed+1;
  -- Request lock serializes this decision with closing, hiding and seller selection.
  if job.status<>'open' or job.is_hidden or exists(select 1 from public.deals where request_id=job.request_id)
   or exists(select 1 from public.hochu_suspensions where user_id=job.buyer_id) then
   update hochu_auction_private.notice_jobs set phase='done',finished_at=p_now where request_id=job.request_id;
   continue;
  end if;
  -- One snapshot supplies both the comparison price and eligible recipient list.
  select coalesce(jsonb_agg(jsonb_build_object('offer_id',o.id,'seller_id',o.seller_id,'price',o.price)),'[]'::jsonb),min(o.price),count(*)
  into sellers,best,amount from public.offers o where o.request_id=job.request_id
   and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id);
  if job.phase='end' then
   if hochu_auction_private.deliver_notice_once(job.request_id,job.buyer_id,'auction_ended_buyer',null,
    case when amount=0 then 'Торги завершились без предложений' else 'Торги завершены — сравните предложения' end,
    case when amount=0 then 'По желанию «'||left(job.title,80)||'» нет доступных предложений. Можно закрыть желание и создать новое.'
     else 'По желанию «'||left(job.title,80)||'» доступно предложений: '||amount||'. Сравните цену, доставку и гарантию. Продавца выбираете вы.' end,p_now) then delivered:=delivered+1;end if;
   for seller in select * from jsonb_to_recordset(sellers) as x(offer_id uuid,seller_id uuid,price numeric)
   loop
    if hochu_auction_private.deliver_notice_once(job.request_id,seller.seller_id,'auction_ended_seller',seller.offer_id,'Торги завершены',
     'По желанию «'||left(job.title,70)||'» ваша цена '||seller.price||' ₽. '||
     case when seller.price=best then 'Она лучшая среди доступных предложений. Это не означает победу: решение принимает покупатель.'
      else 'Лучшая доступная цена — '||best||' ₽. Окончательный выбор делает покупатель.' end,p_now) then delivered:=delivered+1;end if;
   end loop;
   select sent_at into buyer_sent from hochu_auction_private.notice_receipts where request_id=job.request_id and recipient_id=job.buyer_id and event='auction_ended_buyer';
   if amount>0 and buyer_sent is not null then
    update hochu_auction_private.notice_jobs set phase='reminder',next_due_at=greatest(job.ends_at+interval '24 hours',buyer_sent+interval '24 hours') where request_id=job.request_id;
   else
    update hochu_auction_private.notice_jobs set phase='done',finished_at=p_now where request_id=job.request_id;
   end if;
  else
   select sent_at into buyer_sent from hochu_auction_private.notice_receipts where request_id=job.request_id and recipient_id=job.buyer_id and event='auction_ended_buyer';
   next_reminder:=greatest(job.ends_at+interval '24 hours',buyer_sent+interval '24 hours');
   if buyer_sent is not null and p_now<next_reminder then
    update hochu_auction_private.notice_jobs set next_due_at=next_reminder where request_id=job.request_id;continue;
   end if;
   if amount>0 and buyer_sent is not null then
    if hochu_auction_private.deliver_notice_once(job.request_id,job.buyer_id,'auction_choice_reminder',null,'Выберите продавца по завершённым торгам',
     'По желанию «'||left(job.title,80)||'» есть доступные предложения. Сравните условия и выберите продавца либо закройте желание. Автоматического победителя нет.',p_now) then delivered:=delivered+1;end if;
   end if;
   update hochu_auction_private.notice_jobs set phase='done',finished_at=p_now where request_id=job.request_id;
  end if;
 end loop;
 return jsonb_build_object('processed_auctions',processed,'notifications',delivered,'busy',false);
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_auction_private.record_bid()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare previous_offer uuid; previous_seller uuid; req_title text; best_other numeric;
begin
 if auth.uid() is null then raise exception 'Требуется авторизация' using errcode='42501';end if;
 if not exists(select 1 from hochu_auction_private.auctions where request_id=new.request_id) then return new;end if;
 insert into hochu_auction_private.bid_events(request_id,offer_id,seller_id,price) values(new.request_id,new.id,new.seller_id,new.price);
 update hochu_auction_private.auctions set revision=revision+1 where request_id=new.request_id;
 select o.id,o.seller_id,o.price into previous_offer,previous_seller,best_other from public.offers o
 where o.request_id=new.request_id and o.id<>new.id
  and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id)
 order by o.price,o.created_at,o.id limit 1;
 -- On UPDATE, the old own price may have been the actual previous leader.
 if previous_offer is not null and (tg_op='INSERT' or old.price>best_other) then
  insert into public.notifications(recipient_id,offer_id,title,body)
  values(previous_seller,previous_offer,'Вашу цену перебили','В торгах появилась цена '||new.price||' ₽. Можно снизить свою ставку до окончания торгов.');
 end if;
 if tg_op='UPDATE' then
  select title into req_title from public.requests where id=new.request_id;
  insert into public.notifications(recipient_id,offer_id,title,body)
  select buyer_id,new.id,'Продавец снизил цену','Новая цена '||new.price||' ₽ по желанию «'||left(req_title,70)||'»'
  from public.requests where id=new.request_id;
 end if;
 return new;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_auction_private.start_auction(p_request_id uuid, p_hours integer, p_min_step numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.requests%rowtype;
begin
 if auth.uid() is null or not public.hochu_account_active_v10() then raise exception 'Требуется активный аккаунт' using errcode='42501';end if;
 if p_hours is null or p_hours<1 or p_hours>168 or p_min_step is null or not(p_min_step between 0.01 and 1000000000) or p_min_step<>trunc(p_min_step,2) then
  raise exception 'Срок — от 1 до 168 часов, шаг — от 0,01 ₽';
 end if;
 select * into r from public.requests where id=p_request_id for update;
 if not found or r.buyer_id<>auth.uid() or r.status<>'open' or r.is_hidden or exists(select 1 from public.deals where request_id=r.id) then
  raise exception 'Включить торги можно только для своего активного желания' using errcode='42501';
 end if;
 if exists(select 1 from hochu_auction_private.auctions where request_id=r.id) then raise exception 'Торги по этому желанию уже запускались';end if;
 if exists(select 1 from public.offers where request_id=r.id) then raise exception 'Включите торги до первого предложения продавца';end if;
 if p_min_step>=r.budget then raise exception 'Шаг должен быть меньше бюджета';end if;
 insert into hochu_auction_private.auctions(request_id,buyer_id,ends_at,min_step) values(r.id,auth.uid(),clock_timestamp()+p_hours*interval '1 hour',p_min_step);
 return hochu_auction_private.state(r.id);
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_auction_private.state(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.requests%rowtype; a hochu_auction_private.auctions%rowtype; own public.offers%rowtype;
 best numeric; amount int; moment timestamptz; status text; maximum numeric;
begin
 if auth.uid() is null then raise exception 'Требуется авторизация' using errcode='42501';end if;
 select * into r from public.requests where id=p_request_id for share;
 moment:=clock_timestamp();
 if not found or (r.is_hidden and r.buyer_id<>auth.uid() and not exists(select 1 from public.offers where request_id=r.id and seller_id=auth.uid())) then
  raise exception 'Желание недоступно' using errcode='42501';
 end if;
 select * into a from hochu_auction_private.auctions where request_id=r.id;
 if not found then return jsonb_build_object('request_id',r.id,'status','none','server_now',moment);end if;
 select min(o.price),count(*) into best,amount from public.offers o where o.request_id=r.id
 and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id);
 select * into own from public.offers where request_id=r.id and seller_id=auth.uid();
 status:=case when exists(select 1 from public.deals where request_id=r.id) then 'selected' when r.status<>'open' or r.is_hidden then 'closed' when moment>=a.ends_at then 'ended' else 'active' end;
 maximum:=case when best is null then r.budget else best-a.min_step end;
 return jsonb_build_object('request_id',r.id,'status',status,'ends_at',a.ends_at,'server_now',moment,'min_step',a.min_step,
 'best_price',best,'offer_count',amount,'max_next_price',maximum,'revision',a.revision,
 'own_offer_id',own.id,'own_price',own.price,'is_leader',own.id is not null and own.price=best,
 'can_bid',status='active' and r.buyer_id<>auth.uid() and maximum>=1 and public.hochu_account_active_v10());
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_calls_private.allowed_pair(lo uuid, hi uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select lo is not null and hi is not null and lo<>hi and exists(select 1 from auth.users where id=lo) and exists(select 1 from auth.users where id=hi)
 and not hochu_workspace_private.blocked(lo,hi) and not exists(select 1 from public.hochu_suspensions where user_id in(lo,hi))
$function$
;

CREATE OR REPLACE FUNCTION hochu_calls_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();cid uuid:=(p_data->>'id')::uuid;token uuid:=(p_data->>'token')::uuid;k text:=p_data->>'kind';ctx uuid:=(p_data->>'context_id')::uuid;lo uuid;hi uuid;peer uuid;c hochu_calls_private.calls;result jsonb;sdp text:=p_data->>'sdp';
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 perform hochu_calls_private.clean();
 if p_action='preferences' then
  if p_data ? 'incoming' then insert into hochu_calls_private.preferences(user_id,incoming) values(a,(p_data->>'incoming')::boolean) on conflict(user_id) do update set incoming=excluded.incoming;end if;
  return jsonb_build_object('incoming',coalesce((select incoming from hochu_calls_private.preferences where user_id=a),true));
 end if;
 if p_action='inbox' then
  select x.* into c from hochu_calls_private.calls x where a in(x.caller_id,x.callee_id) and state in('ringing','accepted') and hochu_calls_private.allowed_pair(caller_id,callee_id) order by created_at desc limit 1;
  return jsonb_build_object('call',case when c.id is not null then hochu_calls_private.view_call(c,a,token,false) end);
 end if;
 if p_action='history' then
  return jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select hochu_calls_private.view_call(h,a,null,false) as call from hochu_calls_private.calls h where a in(caller_id,callee_id) and kind=k and context_id=ctx and hochu_calls_private.allowed_pair(caller_id,callee_id) order by created_at desc limit 20)x),'[]'::jsonb));
 end if;
 if p_action='ice' then
  if k='direct' then select user_low,user_high into lo,hi from public.hochu_direct_chats_v237 where id=ctx;
  elsif k='offer' then select r.buyer_id,o.seller_id into lo,hi from public.offers o join public.requests r on r.id=o.request_id where o.id=ctx;end if;
  if lo is null or hi is null or a not in(lo,hi) or not hochu_calls_private.allowed_pair(lo,hi) then raise exception 'Звонок недоступен' using errcode='42501';end if;
  insert into hochu_calls_private.preferences(user_id,ice_at) values(a,clock_timestamp()) on conflict(user_id) do update set ice_at=excluded.ice_at where hochu_calls_private.preferences.ice_at<clock_timestamp()-interval '3 seconds';
  if not found then raise exception 'Подождите несколько секунд перед повторным звонком';end if;
  return jsonb_build_object('allowed',true);
 end if;
 if p_action='start' then
  if cid is null or token is null then raise exception 'Некорректный вызов';end if;
  if k='direct' then select user_low,user_high into lo,hi from public.hochu_direct_chats_v237 where id=ctx;
  elsif k='offer' then select r.buyer_id,o.seller_id into lo,hi from public.offers o join public.requests r on r.id=o.request_id where o.id=ctx;end if;
  if lo is null or hi is null or a not in(lo,hi) or not hochu_calls_private.allowed_pair(lo,hi) then raise exception 'Звонок недоступен' using errcode='42501';end if;
  peer:=case when a=lo then hi else lo end;
  perform pg_advisory_xact_lock(hashtextextended(least(a,peer)::text,38));perform pg_advisory_xact_lock(hashtextextended(greatest(a,peer)::text,38));
  select * into c from hochu_calls_private.calls where id=cid;
  if c.id is not null then
   if c.caller_id=a and c.caller_token=token and c.kind=k and c.context_id=ctx then return hochu_calls_private.view_call(c,a,token,false);end if;
   raise exception 'Некорректный вызов' using errcode='42501';
  end if;
  if not coalesce((select incoming from hochu_calls_private.preferences where user_id=peer),true) then raise exception 'Пользователь отключил входящие звонки';end if;
  if exists(select 1 from hochu_calls_private.slots where user_id in(a,peer)) then raise exception 'Вы или собеседник уже участвуете в звонке';end if;
  if (select count(*) from hochu_calls_private.calls where caller_id=a and created_at>clock_timestamp()-interval '10 minutes')>=5 then raise exception 'Слишком много звонков. Попробуйте позже';end if;
  if sdp is null or octet_length(sdp)>65536 or position('m=audio' in sdp)=0 or position('m=video' in sdp)>0 or position('m=application' in sdp)>0 then raise exception 'Нужен аудиовызов';end if;
  insert into hochu_calls_private.calls(id,caller_id,callee_id,kind,context_id,state,caller_token,offer_sdp) values(cid,a,peer,k,ctx,'ringing',token,sdp) returning * into c;
  insert into hochu_calls_private.slots values(a,cid),(peer,cid);
  return hochu_calls_private.view_call(c,a,token,false);
 end if;
 select * into c from hochu_calls_private.calls where id=cid for update;
 if c.id is null or a not in(c.caller_id,c.callee_id) or not hochu_calls_private.allowed_pair(c.caller_id,c.callee_id) then raise exception 'Звонок недоступен' using errcode='42501';end if;
 if p_action='accept' then
  if a<>c.callee_id or token is null then raise exception 'Принять может только собеседник' using errcode='42501';end if;
  if c.state='ringing' then update hochu_calls_private.calls set state='accepted',callee_token=token,accepted_at=clock_timestamp(),callee_seen=clock_timestamp(),caller_seen=clock_timestamp() where id=cid returning * into c;
  elsif c.state<>'accepted' or token<>c.callee_token then raise exception 'Звонок уже принят или завершён';end if;
 elsif p_action='answer' then
  if a<>c.callee_id or token is distinct from c.callee_token or c.state<>'accepted' then raise exception 'Ответ недоступен' using errcode='42501';end if;
  if sdp is null or octet_length(sdp)>65536 or position('m=audio' in sdp)=0 or position('m=video' in sdp)>0 or position('m=application' in sdp)>0 then raise exception 'Нужен аудиоответ';end if;
  if c.answer_sdp is not null and c.answer_sdp<>sdp then raise exception 'Ответ уже сохранён';end if;
  update hochu_calls_private.calls set answer_sdp=sdp,callee_seen=clock_timestamp() where id=cid returning * into c;
 elsif p_action='sync' then
  if c.state='accepted' and (a=c.caller_id and token=c.caller_token or a=c.callee_id and token=c.callee_token) then
   update hochu_calls_private.calls set caller_seen=case when a=caller_id then clock_timestamp() else caller_seen end,callee_seen=case when a=callee_id then clock_timestamp() else callee_seen end where id=cid returning * into c;
  end if;
 elsif p_action in('end','decline','fail') then
  if p_action='decline' and (a<>c.callee_id or c.state<>'ringing') then raise exception 'Отклонить можно входящий вызов';end if;
  if c.state in('ringing','accepted') then
   update hochu_calls_private.calls set state=case when p_action='decline' then 'declined' when p_action='fail' then 'failed' else 'ended' end,ended_at=clock_timestamp(),offer_sdp=null,answer_sdp=null where id=cid returning * into c;
   delete from hochu_calls_private.slots where call_id=cid;
  end if;
 else raise exception 'Неизвестное действие';end if;
 return hochu_calls_private.view_call(c,a,token,true);
end$function$
;

CREATE OR REPLACE FUNCTION hochu_calls_private.attention_v53(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();cid uuid;off integer:=greatest(0,least(100000,coalesce((p_data->>'offset')::integer,0)));result jsonb;
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 if p_action='seen' then
  cid:=(p_data->>'id')::uuid;
  if not exists(select 1 from hochu_calls_private.calls c where c.id=cid and c.callee_id=a and c.accepted_at is null and c.state in('missed','ended','failed') and hochu_calls_private.allowed_pair(c.caller_id,c.callee_id)) then raise exception 'Вызов недоступен' using errcode='42501';end if;
  insert into hochu_calls_private.attention_reads_v53(user_id,call_id) values(a,cid) on conflict(user_id,call_id) do nothing;
  return '{}'::jsonb;
 elsif p_action='list' then
  with available as(select c.id,c.kind,c.context_id,c.created_at,coalesce(p.display_name,'Пользователь') as peer_name
   from hochu_calls_private.calls c left join public.profiles p on p.id=c.caller_id
   where c.callee_id=a and c.accepted_at is null and c.state in('missed','ended','failed') and c.created_at>=clock_timestamp()-interval '30 days'
   and hochu_calls_private.allowed_pair(c.caller_id,c.callee_id)
   and not exists(select 1 from hochu_calls_private.attention_reads_v53 r where r.user_id=a and r.call_id=c.id)),paged as(select * from available order by created_at desc,id offset off limit 21)
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select * from paged order by created_at desc,id limit 20)x),'[]'::jsonb),'more',(select count(*)>20 from paged)) into result;
  return result;
 end if;
 raise exception 'Неизвестное действие';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_calls_private.clean()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 update hochu_calls_private.calls c set state=case when state='ringing' then 'missed' else 'ended' end,ended_at=clock_timestamp(),offer_sdp=null,answer_sdp=null
 where state in('ringing','accepted') and (created_at<clock_timestamp()-interval '2 hours' or state='ringing' and created_at<clock_timestamp()-interval '45 seconds' or state='accepted' and (caller_seen<clock_timestamp()-interval '60 seconds' or callee_seen<clock_timestamp()-interval '60 seconds') or not hochu_calls_private.allowed_pair(caller_id,callee_id));
 delete from hochu_calls_private.slots s where not exists(select 1 from hochu_calls_private.calls c where c.id=s.call_id and c.state in('ringing','accepted'));
 delete from hochu_calls_private.calls where created_at<clock_timestamp()-interval '30 days';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_calls_private.phone_api_v39(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();n text;k text:=p_data->>'kind';ctx uuid:=(p_data->>'context_id')::uuid;lo uuid;hi uuid;peer uuid;h boolean;own hochu_calls_private.phone_contacts;
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 if p_action='save' then
  n:=regexp_replace(btrim(coalesce(p_data->>'phone','')),'[[:space:]()-]','','g');
  if n~'^[78][0-9]{10}$' then n:='+7'||substr(n,2);end if;
  if n<>'' and n!~'^\+[1-9][0-9]{7,14}$' then raise exception 'Введите телефон в международном формате, например +79991234567';end if;
  h:=coalesce((p_data->>'hidden')::boolean,true);
  insert into hochu_calls_private.phone_contacts(user_id,phone,hidden) values(a,n,h) on conflict(user_id) do update set phone=excluded.phone,hidden=excluded.hidden,updated_at=clock_timestamp() returning * into own;
  return jsonb_build_object('phone',own.phone,'hidden',own.hidden);
 elsif p_action='settings' then
  select * into own from hochu_calls_private.phone_contacts where user_id=a;
  return jsonb_build_object('phone',coalesce(own.phone,''),'hidden',coalesce(own.hidden,true));
 elsif p_action='contact' then
  if k='direct' then select user_low,user_high into lo,hi from public.hochu_direct_chats_v237 where id=ctx;
  elsif k='offer' then select r.buyer_id,o.seller_id into lo,hi from public.offers o join public.requests r on r.id=o.request_id where o.id=ctx;end if;
  if lo is null or hi is null or a not in(lo,hi) or not hochu_calls_private.allowed_pair(lo,hi) then raise exception 'Контакт недоступен' using errcode='42501';end if;
  peer:=case when a=lo then hi else lo end;
  select * into own from hochu_calls_private.phone_contacts where user_id=peer;
  if own.user_id is null or own.phone='' then return jsonb_build_object('status','missing');end if;
  if own.hidden then return jsonb_build_object('status','hidden');end if;
  return jsonb_build_object('status','available','phone',own.phone);
 end if;
 raise exception 'Неизвестное действие';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_calls_private.tools_v41(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();ids uuid[];result jsonb;lo uuid;hi uuid;k text:=p_data->>'kind';ctx uuid:=(p_data->>'context_id')::uuid;off integer:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),100000));filter text:=coalesce(p_data->>'filter','all');
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 if p_action='presence_settings' then return jsonb_build_object('visible',coalesce((select presence and precise_presence_v41 from hochu_social_private.settings where user_id=a),false));
 elsif p_action='presence_save' then
  insert into hochu_social_private.settings(user_id,presence,precise_presence_v41) values(a,coalesce((p_data->>'visible')::boolean,false),coalesce((p_data->>'visible')::boolean,false)) on conflict(user_id) do update set presence=excluded.presence,precise_presence_v41=excluded.precise_presence_v41,last_seen=case when excluded.presence then hochu_social_private.settings.last_seen else null end;
  return jsonb_build_object('saved',true);
 elsif p_action='heartbeat' then
  update hochu_social_private.settings set last_seen=clock_timestamp() where user_id=a and presence and (last_seen is null or last_seen<clock_timestamp()-interval '15 seconds');
  return '{}'::jsonb;
 elsif p_action='presence' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>100 then raise exception 'Слишком много пользователей';end if;
  ids:=array(select value::uuid from jsonb_array_elements_text(p_data->'ids'));
  select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'state',case when coalesce(s.presence,false) and (u.id=a or hochu_calls_private.allowed_pair(a,u.id)) then case when s.last_seen>clock_timestamp()-interval '45 seconds' then 'online' when s.last_seen is not null then case when s.precise_presence_v41 then 'offline' else 'recent' end else 'unknown' end else 'hidden' end,'last_seen',case when s.presence and s.precise_presence_v41 and (u.id=a or hochu_calls_private.allowed_pair(a,u.id)) then s.last_seen end)),'[]'::jsonb) into result from auth.users u left join hochu_social_private.settings s on s.user_id=u.id where u.id=any(ids);
  return result;
 elsif p_action='attachments' then
  if k='direct' then select user_low,user_high into lo,hi from public.hochu_direct_chats_v237 where id=ctx;
  elsif k='offer' then select r.buyer_id,o.seller_id into lo,hi from public.offers o join public.requests r on r.id=o.request_id where o.id=ctx;end if;
  if lo is null or hi is null or a not in(lo,hi) or not hochu_calls_private.allowed_pair(lo,hi) then raise exception 'Вложения недоступны' using errcode='42501';end if;
  if filter not in('all','photos','files') then raise exception 'Неизвестный фильтр';end if;
  if k='direct' then
   with found as(select id,message_id,path,name,mime,size,created_at,'hochu-chat-files-v30'::text as bucket from hochu_service_private.chat_files where chat_id=ctx and (filter='all' or filter='photos' and mime in('image/jpeg','image/png','image/webp') or filter='files' and mime not in('image/jpeg','image/png','image/webp')) order by created_at desc,id desc offset off limit 31)
   select jsonb_build_object('rows',coalesce((select jsonb_agg(t) from(select * from found order by created_at desc,id desc limit 30)t),'[]'::jsonb),'more',(select count(*)>30 from found)) into result;
  else
   with found as(select id,path,'Фото предложения'::text as name,'image/jpeg'::text as mime,'hochu-offer-images'::text as bucket from public.offer_images where offer_id=ctx and filter<>'files' order by id desc offset off limit 31)
   select jsonb_build_object('rows',coalesce((select jsonb_agg(t) from(select * from found order by id desc limit 30)t),'[]'::jsonb),'more',(select count(*)>30 from found),'note','Фотографии предложения. Файлы сообщений доступны в личном чате.') into result;
  end if;return result;
 end if;raise exception 'Неизвестное действие';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_calls_private.view_call(c hochu_calls_private.calls, a uuid, token uuid, details boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',c.id,'kind',c.kind,'context_id',c.context_id,'state',c.state,'created_at',c.created_at,'accepted_at',c.accepted_at,'ended_at',c.ended_at,'incoming',a=c.callee_id,
 'peer_name',coalesce((select display_name from public.profiles where id=case when a=c.caller_id then c.callee_id else c.caller_id end),'Пользователь'),
 'owned',case when a=c.caller_id then token=c.caller_token else c.callee_token is null or token=c.callee_token end,
 'offer',case when details and a=c.callee_id and token=c.callee_token and c.state='accepted' then c.offer_sdp end,
 'answer',case when details and a=c.caller_id and token=c.caller_token and c.state='accepted' then c.answer_sdp end)
$function$
;

CREATE OR REPLACE FUNCTION hochu_comfort_private.access(k text, ctx uuid, a uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select case when k='direct' then hochu_service_private.chat_access(ctx) when k='offer' then exists(select 1 from public.offers o join public.requests r on r.id=o.request_id where o.id=ctx and a in(o.seller_id,r.buyer_id) and not r.is_hidden and hochu_calls_private.allowed_pair(o.seller_id,r.buyer_id)) else false end
$function$
;

CREATE OR REPLACE FUNCTION hochu_comfort_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();k text:=p_data->>'kind';ctx uuid:=(p_data->>'context_id')::uuid;mid uuid;rid uuid;oid uuid;reply uuid;send_token uuid;finger text;existing hochu_comfort_private.sends;body text;result jsonb;off integer:=greatest(0,least(100000,coalesce((p_data->>'offset')::integer,0)));
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 if p_action in('preferred_get','preferred_set') then
  rid:=(p_data->>'request_id')::uuid;oid:=(p_data->>'offer_id')::uuid;
  if not exists(select 1 from public.requests r where r.id=rid and r.buyer_id=a and not r.is_hidden) then raise exception 'Желание недоступно' using errcode='42501';end if;
  if p_action='preferred_set' then
   if oid is not null and not exists(select 1 from public.offers o where o.id=oid and o.request_id=rid and hochu_calls_private.allowed_pair(a,o.seller_id)) then raise exception 'Предложение недоступно' using errcode='42501';end if;
   if oid is null then delete from hochu_comfort_private.preferred where user_id=a and request_id=rid;
   else insert into hochu_comfort_private.preferred values(a,rid,oid) on conflict(user_id,request_id) do update set offer_id=excluded.offer_id;end if;
  end if;
  return jsonb_build_object('offer_id',(select p.offer_id from hochu_comfort_private.preferred p join public.offers o on o.id=p.offer_id where p.user_id=a and p.request_id=rid and hochu_calls_private.allowed_pair(a,o.seller_id)));
 end if;
 if p_action='history' then
  oid:=(p_data->>'offer_id')::uuid;if not hochu_comfort_private.access('offer',oid,a) then raise exception 'Предложение недоступно' using errcode='42501';end if;
  with page as(select h.* from hochu_comfort_private.offer_history h where h.offer_id=oid order by h.id desc offset off limit 21)
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select id,old_price,new_price,old_description,new_description,created_at from page order by id desc limit 20)x),'[]'::jsonb),'more',(select count(*)>20 from page),'deal_id',(select d.id from public.deals d where d.offer_id=oid and a in(d.buyer_id,d.seller_id) limit 1)) into result;return result;
 end if;
 if not hochu_comfort_private.access(k,ctx,a) then raise exception 'Переписка недоступна' using errcode='42501';end if;
 if p_action='chat_meta' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>200 then raise exception 'До 200 сообщений за запрос';end if;
  return jsonb_build_object('replies',coalesce((select jsonb_agg(jsonb_build_object('message_id',r.message_id,'reply_id',r.reply_id,'message',hochu_comfort_private.message(k,ctx,r.reply_id))) from hochu_comfort_private.replies r where r.kind=k and r.context_id=ctx and r.message_id in(select value::uuid from jsonb_array_elements_text(p_data->'ids')) and hochu_comfort_private.message(k,ctx,r.message_id) is not null),'[]'::jsonb),'pins',coalesce((select jsonb_agg(jsonb_build_object('id',p.message_id,'message',hochu_comfort_private.message(k,ctx,p.message_id)) order by p.created_at) from hochu_comfort_private.pins p where p.kind=k and p.context_id=ctx and hochu_comfort_private.message(k,ctx,p.message_id) is not null),'[]'::jsonb));
 elsif p_action='pin' then
  mid:=(p_data->>'message_id')::uuid;if hochu_comfort_private.message(k,ctx,mid) is null then raise exception 'Сообщение недоступно' using errcode='42501';end if;
  perform pg_advisory_xact_lock(hashtextextended('comfort:pin:'||k||ctx::text,0));
  if coalesce((p_data->>'enabled')::boolean,true) then
   if not exists(select 1 from hochu_comfort_private.pins where kind=k and context_id=ctx and message_id=mid) and (select count(*) from hochu_comfort_private.pins where kind=k and context_id=ctx)>=3 then raise exception 'Можно закрепить до трёх сообщений';end if;
   insert into hochu_comfort_private.pins(kind,context_id,message_id,actor_id) values(k,ctx,mid,a) on conflict do nothing;
  else delete from hochu_comfort_private.pins where kind=k and context_id=ctx and message_id=mid;end if;return '{}'::jsonb;
 elsif p_action='send' then
  send_token:=(p_data->>'token')::uuid;reply:=(p_data->>'reply_id')::uuid;body:=btrim(coalesce(p_data->>'body',''));
  if send_token is null or char_length(body)>2000 or body='' and not(p_data ? 'path') then raise exception 'Напишите сообщение до 2000 символов';end if;
  finger:=md5(jsonb_build_array(k,ctx,reply,body,p_data->>'path',p_data->>'name')::text);
  perform pg_advisory_xact_lock(hashtextextended('comfort:send:'||a::text||send_token::text,0));
  select * into existing from hochu_comfort_private.sends where actor_id=a and sends.token=send_token;
  if found then if existing.fingerprint<>finger then raise exception 'Этот запрос уже отправлен с другим содержимым';end if;return jsonb_build_object('id',existing.message_id);end if;
  if reply is not null and hochu_comfort_private.message(k,ctx,reply) is null then raise exception 'Сообщение для ответа недоступно' using errcode='42501';end if;
  if k='direct' then
   if p_data ? 'path' then result:=public.hochu_service_v30('file_send',jsonb_build_object('chat_id',ctx,'path',p_data->>'path','name',p_data->>'name','body',body));mid:=(result#>>'{}')::uuid;
   else mid:=public.hochu_direct_send_v237(ctx,body);end if;
  else
   if p_data ? 'path' then raise exception 'Вложения отправляются через личный чат';end if;
   if not public.hochu_can_post_v10('message') then raise exception 'Достигнут лимит сообщений' using errcode='42501';end if;
   insert into public.messages(offer_id,sender_id,body) values(ctx,a,body) returning id into mid;
  end if;
  if reply is not null then insert into hochu_comfort_private.replies(kind,context_id,message_id,reply_id) values(k,ctx,mid,reply) on conflict do nothing;end if;
  insert into hochu_comfort_private.sends(actor_id,token,kind,context_id,message_id,fingerprint) values(a,send_token,k,ctx,mid,finger);
  return jsonb_build_object('id',mid);
 end if;
 raise exception 'Неизвестное действие';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_comfort_private.capture_offer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$begin
 if new.price is distinct from old.price or new.description is distinct from old.description then insert into hochu_comfort_private.offer_history(offer_id,old_price,new_price,old_description,new_description) values(new.id,old.price,new.price,old.description,new.description);end if;return new;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_comfort_private.message(k text, ctx uuid, mid uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select case when k='direct' then (select jsonb_build_object('id',m.id,'sender_id',m.sender_id,'body',m.body,'created_at',m.created_at) from public.hochu_direct_messages_v237 m where m.id=mid and m.chat_id=ctx) else (select jsonb_build_object('id',m.id,'sender_id',m.sender_id,'body',m.body,'created_at',m.created_at) from public.messages m where m.id=mid and m.offer_id=ctx) end
$function$
;

CREATE OR REPLACE FUNCTION hochu_comfort_private.message_deleted()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare k text:=case when tg_table_name='messages' then 'offer' else 'direct' end;begin
 delete from hochu_comfort_private.replies where kind=k and (message_id=old.id or reply_id=old.id);
 delete from hochu_comfort_private.pins where kind=k and message_id=old.id;
 delete from hochu_comfort_private.sends where kind=k and message_id=old.id;
 return old;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_crowd_media_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();v_token uuid:=(p_data->>'token')::uuid;cid uuid;v_campaign public.hochu_crowd_campaigns_v200;old hochu_crowd_media_private.creations;paths text[];path text;price numeric;raw text;result jsonb;off integer:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),1000000));arch boolean:=coalesce((p_data->>'archive')::boolean,false);lim integer;
begin
 if a is not null and (not public.hochu_account_active_v10() or not hochu_deletion_private.allowed()) then raise exception 'Аккаунт недоступен' using errcode='42501';end if;
 if p_action='create' then
  if a is null or v_token is null then raise exception 'Войдите в аккаунт' using errcode='42501';end if;
  perform pg_advisory_xact_lock(hashtextextended(a::text,200));
  select * into old from hochu_crowd_media_private.creations where owner_id=a and creations.token=v_token;
  if old.campaign_id is not null then return jsonb_build_object('id',old.campaign_id,'already_created',true,'submitted_data_changed',old.payload is distinct from p_data);end if;
  raw:=nullif(btrim(p_data->>'wanted_price'),'');
  if raw is not null and (raw!~'^[0-9]+(\.[0-9]{1,2})?$' or length(raw)>14) then raise exception 'Цена — рубли и не более двух знаков копеек';end if;
  price:=raw::numeric;if price is not null and (price<=0 or price>1000000000) then raise exception 'Цена должна быть больше нуля и не выше 1 000 000 000 ₽';end if;
  paths:=array(select value from jsonb_array_elements_text(coalesce(p_data->'image_paths','[]'::jsonb)));
  if cardinality(paths)>5 or cardinality(paths)<>(select count(distinct x) from unnest(paths)x) then raise exception 'Добавьте не более пяти разных фотографий';end if;
  foreach path in array paths loop
   if split_part(path,'/',2)<>v_token::text or not hochu_crowd_media_private.can_write(path,false) or not exists(select 1 from storage.objects o where o.bucket_id='hochu-crowd-images-v43' and o.name=path and o.metadata->>'mimetype' in('image/jpeg','image/png','image/webp') and (o.metadata->>'size')~'^[0-9]+$' and (o.metadata->>'size')::bigint between 1 and 5242880) then raise exception 'Фото не загружено или недоступно' using errcode='42501';end if;
  end loop;
  cid:=public.hochu_crowd_create_v200(p_data->>'title',p_data->>'category',p_data->>'city',p_data->>'description',(p_data->>'target')::integer,(p_data->>'days')::integer);
  update public.hochu_crowd_campaigns_v200 set wanted_price=price,image_paths=paths where id=cid and creator_id=a;
  insert into hochu_crowd_media_private.creations values(a,v_token,cid,p_data);
  return jsonb_build_object('id',cid,'already_created',false);
 elsif p_action='detail' then
  select * into v_campaign from public.hochu_crowd_campaigns_v200 where id=(p_data->>'id')::uuid;
  if not hochu_crowd_media_private.visible(v_campaign) then raise exception 'Группа недоступна' using errcode='42501';end if;
  return hochu_crowd_media_private.row_json(v_campaign,true);
 elsif p_action='list' then
  return coalesce((select jsonb_agg(hochu_crowd_media_private.row_json(c,true) order by c.created_at desc,c.id desc) from(select * from public.hochu_crowd_campaigns_v200 x where hochu_crowd_media_private.visible(x) order by created_at desc,id desc limit 50)c),'[]'::jsonb);
 elsif p_action in('feed','my') then
  if p_action='my' and a is null then raise exception 'Войдите в аккаунт' using errcode='42501';end if;
  lim:=case when p_action='feed' then 100 else 30 end;
  with found as(select x.* from public.hochu_crowd_campaigns_v200 x where hochu_crowd_media_private.visible(x) and case when p_action='feed' then x.status='open' and x.ends_at>clock_timestamp() else x.creator_id=a and ((x.status='open' and x.ends_at>clock_timestamp())<>arch) end order by created_at desc,id desc offset off limit lim+1)
  select jsonb_build_object('items',coalesce((select jsonb_agg(hochu_crowd_media_private.row_json(c,p_action='my') order by c.created_at desc,c.id desc) from(select * from found order by created_at desc,id desc limit lim)c),'[]'::jsonb),'more',(select count(*)>lim from found)) into result;return result;
 end if;raise exception 'Неизвестное действие';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_crowd_media_private.can_read(p_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select (auth.uid() is not null and public.hochu_account_active_v10() and hochu_deletion_private.allowed() and split_part(p_path,'/',1)=auth.uid()::text) or exists(select 1 from public.hochu_crowd_campaigns_v200 c where c.image_paths @> array[p_path] and hochu_crowd_media_private.visible(c))$function$
;

CREATE OR REPLACE FUNCTION hochu_crowd_media_private.can_write(p_path text, p_delete boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select auth.uid() is not null and public.hochu_account_active_v10() and hochu_deletion_private.allowed() and p_path~('^'||auth.uid()::text||'/[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|png|webp)$') and (not p_delete or not exists(select 1 from public.hochu_crowd_campaigns_v200 where image_paths @> array[p_path]))$function$
;

CREATE OR REPLACE FUNCTION hochu_crowd_media_private.favorite_api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();cid uuid;want boolean;off integer:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),1000000));result jsonb;
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войдите в действующий аккаунт' using errcode='42501';end if;
 if p_action='set' then
  cid:=(p_data->>'id')::uuid;want:=(p_data->>'saved')::boolean;
  if cid is null or want is null then raise exception 'Проверьте параметры избранного';end if;
  perform pg_advisory_xact_lock(hashtextextended(a::text,45));
  if want then
   if not exists(select 1 from public.hochu_crowd_campaigns_v200 c where c.id=cid and hochu_crowd_media_private.visible(c)) then raise exception 'Группа недоступна' using errcode='42501';end if;
   if not exists(select 1 from hochu_crowd_media_private.favorites where user_id=a and campaign_id=cid) and (select count(*) from hochu_crowd_media_private.favorites where user_id=a)>=500 then raise exception 'В избранном уже 500 групп. Удалите ненужные.';end if;
   insert into hochu_crowd_media_private.favorites(user_id,campaign_id) values(a,cid) on conflict do nothing;
  else delete from hochu_crowd_media_private.favorites where user_id=a and campaign_id=cid;end if;
  return jsonb_build_object('id',cid,'saved',want);
 elsif p_action='ids' then
  return coalesce((select jsonb_agg(f.campaign_id order by f.created_at desc,f.campaign_id) from hochu_crowd_media_private.favorites f join public.hochu_crowd_campaigns_v200 c on c.id=f.campaign_id where f.user_id=a and hochu_crowd_media_private.visible(c)),'[]'::jsonb);
 elsif p_action='list' then
  with found as(select c.*,f.created_at saved_at from hochu_crowd_media_private.favorites f join public.hochu_crowd_campaigns_v200 c on c.id=f.campaign_id where f.user_id=a and hochu_crowd_media_private.visible(c) order by f.created_at desc,c.id desc offset off limit 31)
  select jsonb_build_object('items',coalesce((select jsonb_agg(hochu_crowd_media_private.row_json((select live from public.hochu_crowd_campaigns_v200 live where live.id=c.id),true) order by c.saved_at desc,c.id desc) from(select x.id,x.creator_id,x.title,x.category,x.city,x.description,x.target_size,x.status,x.ends_at,x.created_at,x.wanted_price,x.image_paths,x.saved_at from found x order by saved_at desc,id desc limit 30)c),'[]'::jsonb),'more',(select count(*)>30 from found)) into result;
  return result;
 end if;raise exception 'Неизвестное действие';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_crowd_media_private.row_json(c public.hochu_crowd_campaigns_v200, details boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',c.id,'title',c.title,'category',c.category,'city',c.city,'description',c.description,'target_size',c.target_size,'ends_at',c.ends_at,'status',c.status,'created_at',c.created_at,'wanted_price',c.wanted_price,'image_paths',c.image_paths,
 'creator',coalesce(c.creator_id=auth.uid(),false),'joined',exists(select 1 from public.hochu_crowd_members_v200 m where m.campaign_id=c.id and m.buyer_id=auth.uid()),'members',(select count(*) from public.hochu_crowd_members_v200 where campaign_id=c.id),
 'best_price',(select min(b.unit_price) from public.hochu_crowd_bids_v200 b where b.campaign_id=c.id and b.min_buyers<=(select count(*) from public.hochu_crowd_members_v200 where campaign_id=c.id) and not exists(select 1 from public.hochu_suspensions where user_id=b.seller_id) and not exists(select 1 from hochu_deletion_private.markers where user_id=b.seller_id)),
 'next_discount',(with eligible_bids as(select b.* from public.hochu_crowd_bids_v200 b where b.campaign_id=c.id and not exists(select 1 from public.hochu_suspensions where user_id=b.seller_id) and not exists(select 1 from hochu_deletion_private.markers where user_id=b.seller_id)),members as(select count(*) n from public.hochu_crowd_members_v200 where campaign_id=c.id),best as(select min(unit_price) price from eligible_bids,members where min_buyers<=n) select jsonb_build_object('unit_price',b.unit_price,'min_buyers',b.min_buyers,'missing',b.min_buyers-m.n,'saving',case when best.price is not null then best.price-b.unit_price else null end) from eligible_bids b cross join members m cross join best where b.min_buyers>m.n and (best.price is null or b.unit_price<best.price) order by b.min_buyers,b.unit_price,b.id limit 1),
 'bids',case when details then coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'seller_id',b.seller_id,'min_buyers',b.min_buyers,'unit_price',b.unit_price,'details',b.details,'created_at',b.created_at,'auto_open_enabled',b.auto_open_enabled) order by b.unit_price,b.min_buyers) from public.hochu_crowd_bids_v200 b where b.campaign_id=c.id and not exists(select 1 from public.hochu_suspensions where user_id=b.seller_id) and not exists(select 1 from hochu_deletion_private.markers where user_id=b.seller_id)),'[]'::jsonb) else '[]'::jsonb end)
$function$
;

CREATE OR REPLACE FUNCTION hochu_crowd_media_private.visible(c public.hochu_crowd_campaigns_v200)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select c.id is not null and exists(select 1 from auth.users where id=c.creator_id) and not exists(select 1 from public.hochu_suspensions where user_id=c.creator_id) and not exists(select 1 from hochu_deletion_private.markers where user_id=c.creator_id) and (auth.uid() is null or c.creator_id=auth.uid() or not hochu_workspace_private.blocked(auth.uid(),c.creator_id))$function$
;

CREATE OR REPLACE FUNCTION hochu_deletion_private.allowed()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select auth.uid() is null or (exists(select 1 from auth.users where id=auth.uid()) and not exists(select 1 from hochu_deletion_private.markers where user_id=auth.uid()))$function$
;

CREATE OR REPLACE FUNCTION hochu_deletion_private.app_table(p_rel oid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$select exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.oid=p_rel and c.relkind='r' and (n.nspname in ('hochu_auction_private','hochu_growth_private','hochu_kindness_private','hochu_questions_private','hochu_search_private','hochu_service_private','hochu_social_private','hochu_workspace_private','hochu_guidance_private') or n.nspname='public' and (c.relname like 'hochu_%' or c.relname in ('profiles','requests','offers','messages','deals','notifications','seller_reviews','seller_subscriptions','saved_searches','saved_sellers'))))$function$
;

CREATE OR REPLACE FUNCTION hochu_deletion_private.collect_files(p_job uuid, p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare t record;v_col text;begin
 perform hochu_deletion_private.graph(p_user);
 insert into hochu_deletion_private.files select p_job,o.bucket_id,o.name from storage.objects o where split_part(o.name,'/',1)=p_user::text or to_jsonb(o)->>'owner_id'=p_user::text or to_jsonb(o)->>'owner'=p_user::text on conflict do nothing;
 for t in select distinct rel from pg_temp.delete_rows_v31 loop
  for v_col in select attname from pg_attribute where attrelid=t.rel and attnum>0 and not attisdropped and attname in ('path','media_path','avatar_path','image_paths','file_path') loop
   execute format('insert into hochu_deletion_private.files select $1,o.bucket_id,o.name from %s r join pg_temp.delete_rows_v31 d on d.rel=%s and d.k=%s join storage.objects o on to_jsonb(r)->%L=to_jsonb(o.name) or (jsonb_typeof(to_jsonb(r)->%L)=''array'' and (to_jsonb(r)->%L)?o.name) on conflict do nothing',t.rel::regclass,t.rel,hochu_deletion_private.pk(t.rel,'r'),v_col,v_col,v_col) using p_job;
  end loop;
 end loop;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_deletion_private.edge(p_oid oid, p_child text, p_parent text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$select string_agg(format('%I.%I=%I.%I',p_child,ca.attname,p_parent,pa.attname),' and ' order by x.n) from pg_constraint f cross join lateral unnest(f.conkey,f.confkey) with ordinality x(c,p,n) join pg_attribute ca on ca.attrelid=f.conrelid and ca.attnum=x.c join pg_attribute pa on pa.attrelid=f.confrelid and pa.attnum=x.p where f.oid=p_oid$function$
;

CREATE OR REPLACE FUNCTION hochu_deletion_private.graph(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t record;f record;v_key text;v_col text;v_n integer;v_added integer;begin
 create temporary table if not exists delete_rows_v31(rel oid,k jsonb,primary key(rel,k)) on commit drop;truncate pg_temp.delete_rows_v31;
 for t in select c.oid from pg_class c where hochu_deletion_private.app_table(c.oid) loop
  v_key:=hochu_deletion_private.pk(t.oid,'r');if v_key is null then raise exception 'Таблица без ключа: %',t.oid::regclass;end if;
  for v_col in select a.attname from pg_attribute a where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped and a.atttypid='uuid'::regtype and a.attname in ('user_id','owner_id','buyer_id','seller_id','sender_id','author_id','actor_id','admin_id','creator_id','recipient_id','referrer_id','payer_id','opened_by','user_low','user_high','reporter_id','other_id','target_id') loop
   execute format('insert into pg_temp.delete_rows_v31 select %s,%s from %s r where r.%I=$1 on conflict do nothing',t.oid,v_key,t.oid::regclass,v_col) using p_user;
  end loop;
  if t.oid='public.profiles'::regclass then execute format('insert into pg_temp.delete_rows_v31 select %s,%s from public.profiles r where r.id=$1 on conflict do nothing',t.oid,v_key) using p_user;end if;
 end loop;
 loop
  v_added:=0;
  for f in select * from pg_constraint where contype='f' and confdeltype not in ('n','d') and hochu_deletion_private.app_table(conrelid) and hochu_deletion_private.app_table(confrelid) loop
   execute format('insert into pg_temp.delete_rows_v31 select %s,%s from %s ch join %s pa on %s join pg_temp.delete_rows_v31 d on d.rel=%s and d.k=%s on conflict do nothing',f.conrelid,hochu_deletion_private.pk(f.conrelid,'ch'),f.conrelid::regclass,f.confrelid::regclass,hochu_deletion_private.edge(f.oid,'ch','pa'),f.confrelid,hochu_deletion_private.pk(f.confrelid,'pa'));
   get diagnostics v_n=row_count;v_added:=v_added+v_n;
  end loop;exit when v_added=0;
 end loop;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_deletion_private.in_purge()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select exists(select 1 from hochu_deletion_private.context where backend=pg_backend_pid() and transaction_id=txid_current())$function$
;

CREATE OR REPLACE FUNCTION hochu_deletion_private.pk(p_rel oid, p_alias text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$select 'jsonb_build_object('||string_agg(quote_literal(a.attname)||',to_jsonb('||quote_ident(p_alias)||')->'||quote_literal(a.attname),',' order by k.n)||')' from pg_index i cross join lateral unnest(i.indkey) with ordinality k(attnum,n) join pg_attribute a on a.attrelid=i.indrelid and a.attnum=k.attnum where i.indrelid=p_rel and i.indisprimary$function$
;

CREATE OR REPLACE FUNCTION hochu_deletion_private.purge(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare t record;f record;v_attr record;v_sets text;v_guard text;v_n integer;v_progress integer;begin
 perform hochu_deletion_private.graph(p_user);
 -- Keep other users' entitlements and moderation records; remove the departing person's attribution.
 for v_attr in select c.oid as rel,a.attname,a.attnotnull from pg_class c join pg_attribute a on a.attrelid=c.oid where hochu_deletion_private.app_table(c.oid) and a.attnum>0 and not a.attisdropped and a.atttypid='uuid'::regtype and a.attname in ('granted_by','reviewed_by','reviewer_id','assignee_id','hidden_by','answered_by') loop
  execute format('update %s set %I=null where %I=$1',v_attr.rel::regclass,v_attr.attname,v_attr.attname) using p_user;
 end loop;
 -- Normal writes remain immediately checked. Only this service transaction defers internal NO ACTION keys.
 insert into hochu_deletion_private.context values(pg_backend_pid(),txid_current());
 set constraints all deferred;
 for t in select distinct rel from pg_temp.delete_rows_v31 loop
  execute format('delete from %s r where exists(select 1 from pg_temp.delete_rows_v31 d where d.rel=%s and d.k=%s)',t.rel::regclass,t.rel,hochu_deletion_private.pk(t.rel,'r'));
 end loop;
 set constraints all immediate;
 delete from hochu_deletion_private.context where backend=pg_backend_pid() and transaction_id=txid_current();

end$function$
;

CREATE OR REPLACE FUNCTION hochu_deletion_private.status(p_id uuid, p_token text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select jsonb_build_object('stage',stage,'finished',stage='done') from hochu_deletion_private.jobs where id=p_id and token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')$function$
;

CREATE OR REPLACE FUNCTION hochu_deletion_private.worker(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare j hochu_deletion_private.jobs%rowtype;v_user uuid;v_token text;begin
 if p_action='begin' then
  v_user:=(p_data->>'user_id')::uuid;v_token:=p_data->>'token';if v_token!~'^[0-9a-f]{64}$' or v_token is null or not exists(select 1 from auth.users where id=v_user) then raise exception 'Invalid request';end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text,31));select * into j from hochu_deletion_private.jobs where user_id=v_user;
  if j.id is null then insert into hochu_deletion_private.jobs(user_id,token_hash) values(v_user,encode(sha256(convert_to(v_token,'UTF8')),'hex')) returning * into j;else update hochu_deletion_private.jobs set token_hash=encode(sha256(convert_to(v_token,'UTF8')),'hex') where id=j.id;end if;
  insert into hochu_deletion_private.markers(user_id) values(v_user) on conflict do nothing;return jsonb_build_object('id',j.id);
 elsif p_action='claim' then
  update hochu_deletion_private.tick set last_at=clock_timestamp() where id and last_at<clock_timestamp()-interval '10 seconds';if not found then return null;end if;
  select * into j from hochu_deletion_private.jobs where stage<>'done' and lease_until<clock_timestamp() order by created_at for update skip locked limit 1;
  if j.id is null then return null;end if;update hochu_deletion_private.jobs set lease_until=clock_timestamp()+interval '180 seconds',attempts=attempts+1 where id=j.id;return jsonb_build_object('id',j.id,'user_id',j.user_id,'stage',j.stage);
 end if;
 select * into j from hochu_deletion_private.jobs where id=(p_data->>'id')::uuid for update;if j.id is null then raise exception 'Job not found';end if;
 if p_action='prepare' and j.stage='prepare' then perform hochu_deletion_private.collect_files(j.id,j.user_id);update hochu_deletion_private.jobs set stage='files' where id=j.id;
 elsif p_action='files' then return coalesce((select jsonb_agg(x) from(select bucket,path from hochu_deletion_private.files where job_id=j.id order by bucket,path limit 100)x),'[]'::jsonb);
 elsif p_action='ack' then delete from hochu_deletion_private.files f using jsonb_to_recordset(p_data->'files') x(bucket text,path text) where f.job_id=j.id and f.bucket=x.bucket and f.path=x.path;
 elsif p_action='purge' and j.stage='files' then if exists(select 1 from hochu_deletion_private.files where job_id=j.id) then raise exception 'Files remain';end if;perform hochu_deletion_private.purge(j.user_id);update hochu_deletion_private.jobs set stage='auth' where id=j.id;
 elsif p_action='finish' and j.stage='auth' then if exists(select 1 from auth.users where id=j.user_id) then raise exception 'Auth account still exists';end if;delete from hochu_deletion_private.markers where user_id=j.user_id;update hochu_deletion_private.jobs set stage='done',user_id=null,finished_at=clock_timestamp(),lease_until='-infinity',last_error=null where id=j.id;
 elsif p_action='refresh_files' then perform hochu_deletion_private.collect_files(j.id,j.user_id);update hochu_deletion_private.jobs set stage='files' where id=j.id;
 elsif p_action='release' then update hochu_deletion_private.jobs set lease_until=case when coalesce(p_data->>'error','')='' then '-infinity'::timestamptz else clock_timestamp()+least(300,attempts*30)*interval '1 second' end,last_error=left(coalesce(p_data->>'error',''),120) where id=j.id;
 else raise exception 'Invalid stage';end if;return '{}'::jsonb;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_growth_private.api(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null then raise exception 'Войдите в аккаунт' using errcode='42501';end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'Некорректные параметры';end if;
 if p_action not in ('archive','deal_context','protection_get','case_queue','buyer_reputation','quotes_list','auto_get','referral_get','program_directory','shops_mine','shop_catalog','shop_quotes','shared_requests','sharing_get','network_directory','network_mine','demand_get','district_get') and not public.hochu_account_active_v10() then raise exception 'Аккаунт ограничен' using errcode='42501';end if;
 if p_action in ('archive','deal_context','protection_get','evidence_add','case_open','case_message','case_resolve','case_queue','buyer_review','buyer_reputation') then return hochu_growth_private.deal_api(p_action,p_data);
 elsif p_action in ('quotes_list','auto_get','auto_set','auto_compute','discount_create','quote_accept','quote_select','quote_decline') then return hochu_growth_private.quote_api(p_action,p_data);
 elsif p_action in ('referral_get','program_directory','referral_program','recommend','recommend_review','reward_report','reward_confirm') then return hochu_growth_private.reward_api(p_action,p_data);
 elsif p_action in ('shops_mine','shop_save','shop_key','shop_catalog','shop_quotes','catalog_publish','shared_requests','sharing_set','sharing_get','network_directory','network_mine','network_invite','network_review','network_close','lead_send','lead_review') then return hochu_growth_private.shop_api(p_action,p_data);
 elsif p_action in ('district_set','district_get','demand_get') then return hochu_growth_private.demand_api(p_action,p_data);
 end if;raise exception 'Неизвестное действие';end$function$
;

CREATE OR REPLACE FUNCTION hochu_growth_private.can_deal(p_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select auth.uid() is not null and exists(select 1 from public.deals where id=p_deal and (buyer_id=auth.uid() or seller_id=auth.uid() or (public.hochu_is_admin() and public.hochu_account_active_v10())))$function$
;

CREATE OR REPLACE FUNCTION hochu_growth_private.deal_api(p_action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare actor uuid:=auth.uid();id uuid;d public.deals%rowtype;c hochu_growth_private.cases%rowtype;off integer:=coalesce((p->>'offset')::integer,0);filter text:=coalesce(p->>'status','archive');result jsonb;path text;body text;
begin
 if off<0 or off>100000 then raise exception 'Некорректная страница';end if;
 if p_action='archive' then
  if p->>'role' not in ('buyer','seller') or p->>'role' is null or filter not in ('archive','all','selected','completed','cancelled') or char_length(coalesce(p->>'search',''))>100 then raise exception 'Некорректный фильтр';end if;
  with rows as(select _sql_d.id,_sql_d.request_id,_sql_d.offer_id,_sql_d.status,_sql_d.selected_at,_sql_d.completed_at,_sql_rc.title,_sql_rc.city,_sql_rc.price,_sql_rc.category from public.deals _sql_d join hochu_growth_private.receipts _sql_rc on _sql_rc.deal_id=_sql_d.id
   where (case when p->>'role'='buyer' then _sql_d.buyer_id=actor else _sql_d.seller_id=actor end)
    and (filter='all' or (filter='archive' and _sql_d.status in ('completed','cancelled')) or _sql_d.status=filter)
    and (coalesce(p->>'search','')='' or position(lower(p->>'search') in lower(_sql_rc.title||' '||_sql_rc.city||' '||_sql_rc.category))>0)),page as(select * from rows order by rows.selected_at desc,rows.id limit 30 offset off)
  select jsonb_build_object('total',(select count(*) from rows),'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;return result;
 elsif p_action='deal_context' then
  id:=(p->>'deal_id')::uuid;if not hochu_growth_private.can_deal(id) then raise exception 'Сделка недоступна' using errcode='42501';end if;
  select * into d from public.deals where deals.id=id;
  return jsonb_build_object('deal',to_jsonb(d),'request',(select to_jsonb(_sql_r) from public.requests _sql_r where _sql_r.id=d.request_id),'offer',(select to_jsonb(_sql_o) from public.offers _sql_o where _sql_o.id=d.offer_id),'receipt',(select to_jsonb(_sql_r)-'deal_id' from hochu_growth_private.receipts _sql_r where _sql_r.deal_id=id));
 elsif p_action in ('protection_get','evidence_add','case_open') then
  id:=(p->>'deal_id')::uuid;if not hochu_growth_private.can_deal(id) then raise exception 'Сделка недоступна' using errcode='42501';end if;
  select * into d from public.deals where deals.id=id for update;
  if p_action in ('evidence_add','case_open') then
   if actor not in (d.buyer_id,d.seller_id) or (d.status<>'selected' and not (d.status='completed' and d.completed_at>now()-interval '14 days')) then raise exception 'Срок обращения истёк или сделка недоступна' using errcode='42501';end if;
  end if;
  if p_action='evidence_add' then
   body:=btrim(p->>'note');path:=nullif(p->>'path','');
   if body is null or char_length(body) not between 10 and 1500 then raise exception 'Описание доказательства — 10–1500 символов';end if;
   if (select count(*) from hochu_growth_private.evidence where deal_id=id)>=40 then raise exception 'До 40 доказательств на сделку';end if;
   if path is not null and (not hochu_growth_private.evidence_path(path,true) or split_part(path,'/',1)<>id::text or not exists(select 1 from storage.objects where bucket_id='hochu-deal-evidence-v26' and name=path)) then raise exception 'Файл не загружен в вашу папку сделки' using errcode='42501';end if;
   insert into hochu_growth_private.evidence(deal_id,author_id,note,object_path) values(id,actor,body,path);
  elsif p_action='case_open' then
   body:=btrim(p->>'reason');if body is null or char_length(body) not between 10 and 2000 then raise exception 'Причина — 10–2000 символов';end if;
   insert into hochu_growth_private.cases(deal_id,opened_by,reason) values(id,actor,body) on conflict(deal_id) do nothing;
   if found then insert into public.notifications(recipient_id,offer_id,request_id,title,body) values(case when actor=d.buyer_id then d.seller_id else d.buyer_id end,d.offer_id,d.request_id,'Открыта претензия по сделке','Откройте защиту сделки, чтобы ответить и добавить доказательства.');end if;
  end if;
  select * into c from hochu_growth_private.cases where deal_id=id;
  return jsonb_build_object('deal_id',id,'can_submit',actor in (d.buyer_id,d.seller_id) and (d.status='selected' or (d.status='completed' and d.completed_at>now()-interval '14 days')),'is_admin',public.hochu_is_admin(),'case',case when c.id is null then null else to_jsonb(c)-'opened_by'-'reviewed_by' end,
   'evidence',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'note',e.note,'path',e.object_path,'role',case when e.author_id=d.buyer_id then 'buyer' else 'seller' end,'created_at',e.created_at) order by e.created_at) from hochu_growth_private.evidence e where e.deal_id=id),'[]'::jsonb),
   'messages',coalesce((select jsonb_agg(jsonb_build_object('body',m.body,'role',case when m.author_id=d.buyer_id then 'buyer' when m.author_id=d.seller_id then 'seller' else 'moderator' end,'created_at',m.created_at) order by m.id) from hochu_growth_private.case_messages m where case_id=c.id),'[]'::jsonb));
 elsif p_action in ('case_message','case_resolve') then
  id:=(p->>'case_id')::uuid;select * into c from hochu_growth_private.cases where cases.id=id;
  if not found or not hochu_growth_private.can_deal(c.deal_id) then raise exception 'Претензия недоступна' using errcode='42501';end if;
  perform 1 from public.deals where deals.id=c.deal_id for update;select * into c from hochu_growth_private.cases where cases.id=id for update;
  if c.status<>'open' then raise exception 'Претензия уже рассмотрена';end if;
  body:=btrim(p->>'body');
  if p_action='case_message' then
   if body is null or char_length(body) not between 2 and 2000 then raise exception 'Сообщение — 2–2000 символов';end if;
   if (select count(*) from hochu_growth_private.case_messages where case_id=id)>=100 then raise exception 'До 100 сообщений в претензии';end if;
   insert into hochu_growth_private.case_messages(case_id,author_id,body) values(id,actor,body);
  else
   if not public.hochu_is_admin() or not public.hochu_account_active_v10() then raise exception 'Доступ только модератору' using errcode='42501';end if;
   if exists(select 1 from public.deals where deals.id=c.deal_id and actor in (buyer_id,seller_id)) then raise exception 'Участник не может рассматривать собственную претензию' using errcode='42501';end if;
   if body is null or char_length(body) not between 20 and 2000 or p->>'decision' is null or p->>'decision' not in ('agreement','buyer','seller','no_agreement') then raise exception 'Укажите решение и обоснование 20–2000 символов';end if;
   update hochu_growth_private.cases set status='resolved',decision=p->>'decision',resolution=body,reviewed_by=actor,resolved_at=clock_timestamp() where cases.id=id;
   select * into d from public.deals where deals.id=c.deal_id;
   insert into public.notifications(recipient_id,offer_id,request_id,title,body) select u,d.offer_id,d.request_id,'Претензия рассмотрена','Решение и обоснование доступны участникам в защите сделки.' from unnest(array[d.buyer_id,d.seller_id]) u;
  end if;return hochu_growth_private.deal_api('protection_get',jsonb_build_object('deal_id',c.deal_id));
 elsif p_action='case_queue' then
  if not public.hochu_is_admin() or not public.hochu_account_active_v10() then raise exception 'Доступ только модератору' using errcode='42501';end if;
  if filter not in ('open','resolved') then raise exception 'Некорректный фильтр';end if;
  with rows as(select _sql_c.id,_sql_c.deal_id,_sql_c.reason,_sql_c.status,_sql_c.created_at,_sql_r.title from hochu_growth_private.cases _sql_c join hochu_growth_private.receipts _sql_r on _sql_r.deal_id=_sql_c.deal_id where _sql_c.status=filter),page as(select * from rows order by rows.created_at,rows.id limit 30 offset off)
  select jsonb_build_object('total',(select count(*) from rows),'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;return result;
 elsif p_action='buyer_review' then
  id:=(p->>'deal_id')::uuid;select * into d from public.deals where deals.id=id for update;
  if not found or d.seller_id<>actor or d.status<>'completed' then raise exception 'Отзыв доступен продавцу завершённой сделки' using errcode='42501';end if;
  if (p->>'rating')::integer is null or (p->>'rating')::integer not between 1 and 5 or char_length(coalesce(p->>'comment',''))>500 then raise exception 'Проверьте отзыв';end if;
  insert into hochu_growth_private.buyer_reviews(deal_id,seller_id,buyer_id,rating,comment) values(id,actor,d.buyer_id,(p->>'rating')::integer,btrim(coalesce(p->>'comment','')));return '{}'::jsonb;
 elsif p_action='buyer_reputation' then
  id:=(p->>'buyer_id')::uuid;
  if not exists(select 1 from public.profiles where profiles.id=id) or exists(select 1 from public.hochu_suspensions where user_id=id) then raise exception 'Профиль недоступен' using errcode='42501';end if;
  return jsonb_build_object('buyer_id',id,'completed',(select count(*) from public.deals where buyer_id=id and status='completed'),'cancelled_by_buyer',(select count(distinct e.deal_id) from hochu_workspace_private.events e join public.deals _sql_d on _sql_d.id=e.deal_id where _sql_d.buyer_id=id and e.actor_id=id and e.stage='cancelled'),
   'confirmed_requests',(select count(*) from public.requests where buyer_id=id and last_confirmed_at is not null and not is_hidden),'review_count',(select count(*) from hochu_growth_private.buyer_reviews where buyer_id=id),'rating',(select round(avg(rating),2) from hochu_growth_private.buyer_reviews where buyer_id=id),
   'reviews',coalesce((select jsonb_agg(x) from(select rating,comment,created_at from hochu_growth_private.buyer_reviews where buyer_id=id order by created_at desc limit 10)x),'[]'::jsonb));
 end if;raise exception 'Неизвестное действие сделки';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_growth_private.demand_api(p_action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare actor uuid:=auth.uid();id uuid;v_district text;result jsonb;
begin
 if p_action='district_set' then
  id:=(p->>'request_id')::uuid;v_district:=btrim(coalesce(p->>'district',''));
  if not exists(select 1 from public.requests where requests.id=id and buyer_id=actor) then raise exception 'Желание недоступно' using errcode='42501';end if;
  if v_district='' then delete from hochu_growth_private.locations where request_id=id;return '{}'::jsonb;end if;
  if char_length(v_district)>80 or v_district ~ '[[:digit:]]{5,}|[@:/]' then raise exception 'Укажите только название района, без адреса и контактов';end if;
  insert into hochu_growth_private.locations(request_id,district) values(id,v_district) on conflict(request_id) do update set district=excluded.district;return '{}'::jsonb;
 elsif p_action='district_get' then
  id:=(p->>'request_id')::uuid;if not exists(select 1 from public.requests where requests.id=id and buyer_id=actor) then raise exception 'Желание недоступно' using errcode='42501';end if;
  return jsonb_build_object('district',coalesce((select district from hochu_growth_private.locations where request_id=id),''));
 elsif p_action='demand_get' then
  if char_length(coalesce(p->>'city',''))>100 or char_length(coalesce(p->>'category',''))>100 then raise exception 'Некорректный фильтр';end if;
  with base as(select _sql_r.id,_sql_r.buyer_id,_sql_r.city,coalesce(m.parent,_sql_r.category) as category,coalesce(_sql_l.district,'Без указания района') as district,_sql_r.created_at,_sql_r.status,_sql_r.expires_at,
   exists(select 1 from public.offers _sql_o where _sql_o.request_id=_sql_r.id and not exists(select 1 from public.hochu_suspensions where user_id=_sql_o.seller_id)) as has_offer
   from public.requests _sql_r left join hochu_workspace_private.category_map m on m.category=_sql_r.category left join hochu_growth_private.locations _sql_l on _sql_l.request_id=_sql_r.id
   where not _sql_r.is_hidden and _sql_r.created_at>=clock_timestamp()-interval '28 days' and _sql_r.created_at<=clock_timestamp() and not exists(select 1 from public.hochu_suspensions where user_id=_sql_r.buyer_id)),
  grouped as(select city,category,district,count(*) as n28,count(distinct buyer_id) as buyers,min(created_at) as oldest,
   count(*) filter(where created_at>=clock_timestamp()-interval '7 days') as n7,
   count(*) filter(where created_at>=clock_timestamp()-interval '14 days' and created_at<clock_timestamp()-interval '7 days') as previous7,
   count(*) filter(where created_at>=clock_timestamp()-interval '14 days') as n14,
   count(distinct buyer_id) filter(where created_at>=clock_timestamp()-interval '14 days') as buyers14,
   count(*) filter(where status='open' and (expires_at is null or expires_at>clock_timestamp())) as active,
   count(*) filter(where status='open' and (expires_at is null or expires_at>clock_timestamp()) and not has_offer) as unanswered,
   count(*) filter(where created_at>=clock_timestamp()-interval '14 days' and not has_offer) as unanswered14 from base group by city,category,district having count(distinct buyer_id)>=3),
  page as(select g.city,g.category,g.district,g.n28,g.buyers,g.n7,g.previous7,g.n14,g.active,g.unanswered,cp.lat,cp.lon,
   round(100.0*g.n7/(g.n7+10)) as demand_index,
   case when g.previous7>0 then round(100.0*(g.n7-g.previous7)/g.previous7) else null end as growth_percent,
   (g.n14>=20 and g.buyers14>=5 and g.oldest<=clock_timestamp()-interval '14 days') as enough_history,
   case when g.n14>=20 and g.buyers14>=5 and g.oldest<=clock_timestamp()-interval '14 days' then ceil(g.n14/2.0*greatest(0.5,least(1.5,g.n7::numeric/greatest(1,g.previous7)))) else null end as expected_requests7,
   case when g.n14>=20 and g.buyers14>=5 and g.oldest<=clock_timestamp()-interval '14 days' then ceil(g.n14/2.0*greatest(0.5,least(1.5,g.n7::numeric/greatest(1,g.previous7)))*g.unanswered14/greatest(1,g.n14)) else null end as expected_unanswered7
   from grouped g left join hochu_growth_private.city_points cp on cp.city=g.city where (coalesce(p->>'city','')='' or lower(g.city)=lower(p->>'city')) and (coalesce(p->>'category','')='' or g.category=p->>'category') order by demand_index desc,g.city,g.category,g.district limit 200)
  select jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(page)),'[]'::jsonb),'window_days',28,'privacy_min_buyers',3,'as_of',clock_timestamp(),'formula','100 × новых желаний за 7 дней / (новых желаний за 7 дней + 10)') into result from page;return result;
 end if;raise exception 'Неизвестное действие аналитики';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_growth_private.evidence_path(p_path text, p_write boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;begin
 if auth.uid() is null or p_path!~'^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|pdf)$' then return false;end if;
 begin v_id:=split_part(p_path,'/',1)::uuid;exception when invalid_text_representation then return false;end;
 if not hochu_growth_private.can_deal(v_id) then return false;end if;
 if p_write then return split_part(p_path,'/',2)=auth.uid()::text and public.hochu_account_active_v10() and exists(select 1 from public.deals _sql_d where _sql_d.id=v_id and (_sql_d.buyer_id=auth.uid() or _sql_d.seller_id=auth.uid()) and (_sql_d.status='selected' or _sql_d.completed_at>now()-interval '14 days')) and (select count(*) from storage.objects where bucket_id='hochu-deal-evidence-v26' and name like v_id::text||'/%')<40;end if;
 return exists(select 1 from hochu_growth_private.evidence where object_path=p_path) or split_part(p_path,'/',2)=auth.uid()::text;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_growth_private.guard_case()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$begin
 if new.status is distinct from old.status and exists(select 1 from hochu_growth_private.cases where deal_id=old.id and status='open') then raise exception 'Сначала завершите рассмотрение претензии' using errcode='42501';end if;return new;end$function$
;

CREATE OR REPLACE FUNCTION hochu_growth_private.merchant(p_token text, p_action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare s hochu_growth_private.shops%rowtype;product hochu_growth_private.products%rowtype;r public.requests%rowtype;q hochu_growth_private.catalog_quotes%rowtype;item jsonb;id uuid;amount numeric;counter integer;result jsonb;off integer:=coalesce((p->>'offset')::integer,0);v_day date;
begin
 if p_token is null or char_length(p_token)<>67 or p is null or jsonb_typeof(p)<>'object' then raise exception 'Неверный ключ магазина' using errcode='42501';end if;
 select * into s from hochu_growth_private.shops where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and active;
 if not found or exists(select 1 from public.hochu_suspensions where user_id=s.owner_id) then raise exception 'Неверный ключ магазина' using errcode='42501';end if;
 if off<0 or off>100000 then raise exception 'Некорректная страница';end if;
 insert into hochu_growth_private.api_windows(shop_id,minute,calls) values(s.id,date_trunc('minute',clock_timestamp()),1) on conflict(shop_id,minute) do update set calls=api_windows.calls+1 returning calls into counter;
 if counter>60 then raise exception 'Лимит API — 60 запросов в минуту' using errcode='54000';end if;
 delete from hochu_growth_private.api_windows where shop_id=s.id and minute<clock_timestamp()-interval '2 days';
 if p_action='catalog_upsert' then
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') not between 1 and 100 then raise exception 'В пакете 1–100 товаров';end if;
  for item in select value from jsonb_array_elements(p->'items') loop
   if not exists(select 1 from hochu_workspace_private.category_map where category=item->>'category') then raise exception 'Неизвестная категория';end if;
   insert into hochu_growth_private.products(shop_id,sku,title,category,brand,price,stock,url,active) values(s.id,btrim(item->>'sku'),btrim(item->>'title'),item->>'category',btrim(coalesce(item->>'brand','')),(item->>'price')::numeric,(item->>'stock')::integer,btrim(item->>'url'),coalesce((item->>'active')::boolean,true))
    on conflict(shop_id,sku) do update set title=excluded.title,category=excluded.category,brand=excluded.brand,price=excluded.price,stock=excluded.stock,url=excluded.url,active=excluded.active,updated_at=clock_timestamp();
  end loop;
  if (select count(*) from hochu_growth_private.products where shop_id=s.id)>2000 then raise exception 'До 2000 товаров на магазин';end if;return jsonb_build_object('processed',jsonb_array_length(p->'items'));
 elsif p_action='sales_upsert' then
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') not between 1 and 100 then raise exception 'В пакете 1–100 записей';end if;
  for item in select value from jsonb_array_elements(p->'items') loop
   select * into product from hochu_growth_private.products where shop_id=s.id and sku=item->>'sku';v_day:=(item->>'day')::date;
   if not found or v_day is null or v_day<current_date-90 or v_day>=current_date then raise exception 'Передайте SKU и завершённый день за последние 90 дней';end if;
   insert into hochu_growth_private.sales(product_id,day,units) values(product.id,v_day,(item->>'units')::integer) on conflict(product_id,day) do update set units=excluded.units;
  end loop;return jsonb_build_object('processed',jsonb_array_length(p->'items'));
 elsif p_action='wishes' then
  return coalesce((select jsonb_agg(to_jsonb(x)) from(select _sql_r.id,_sql_r.title,_sql_r.description,_sql_r.category,_sql_r.city,_sql_r.budget,_sql_r.created_at from public.requests _sql_r join hochu_growth_private.sharing sh on sh.request_id=_sql_r.id and sh.enabled
   where _sql_r.status='open' and not _sql_r.is_hidden and (_sql_r.expires_at is null or _sql_r.expires_at>clock_timestamp()) and _sql_r.buyer_id<>s.owner_id and not hochu_workspace_private.blocked(_sql_r.buyer_id,s.owner_id) and not exists(select 1 from public.deals where request_id=_sql_r.id) and not exists(select 1 from public.hochu_suspensions where user_id=_sql_r.buyer_id)
    and (s.city='' or lower(s.city)=lower(_sql_r.city)) and exists(select 1 from hochu_growth_private.products _sql_pr left join hochu_workspace_private.category_map pm on pm.category=_sql_pr.category left join hochu_workspace_private.category_map rm on rm.category=_sql_r.category where _sql_pr.shop_id=s.id and _sql_pr.active and _sql_pr.stock>0 and _sql_pr.updated_at>clock_timestamp()-interval '24 hours' and coalesce(pm.parent,_sql_pr.category)=coalesce(rm.parent,_sql_r.category))
   order by _sql_r.created_at desc,_sql_r.id limit 50 offset off)x),'[]'::jsonb);
 elsif p_action in ('quote','publish') then
  if p_action='quote' then
   select * into r from public.requests where requests.id=(p->>'request_id')::uuid for update;
   select * into product from hochu_growth_private.products where shop_id=s.id and sku=p->>'sku' and active and stock>0 and updated_at>clock_timestamp()-interval '24 hours';
   if r.id is null or product.id is null or r.buyer_id=s.owner_id or r.status<>'open' or r.is_hidden or (r.expires_at is not null and r.expires_at<=clock_timestamp()) or exists(select 1 from public.deals where request_id=r.id) or not exists(select 1 from hochu_growth_private.sharing where request_id=r.id and enabled) or hochu_workspace_private.blocked(r.buyer_id,s.owner_id) then raise exception 'Желание недоступно магазину' using errcode='42501';end if;
   if s.city<>'' and lower(s.city)<>lower(r.city) then raise exception 'Город магазина не совпадает с желанием';end if;
   if (select parent from hochu_workspace_private.category_map where category=product.category) is distinct from (select parent from hochu_workspace_private.category_map where category=r.category) then raise exception 'Категория товара не соответствует желанию';end if;
   if (select count(*) from hochu_growth_private.catalog_quotes where shop_id=s.id)>=2000 and not exists(select 1 from hochu_growth_private.catalog_quotes where shop_id=s.id and request_id=r.id and product_id=product.id) then raise exception 'До 2000 черновиков магазина';end if;
   amount:=coalesce((p->>'price')::numeric,product.price);
   insert into hochu_growth_private.catalog_quotes(shop_id,request_id,product_id,price,terms) values(s.id,r.id,product.id,amount,btrim(p->>'terms')) on conflict(shop_id,request_id,product_id) do update set price=excluded.price,terms=excluded.terms,expires_at=clock_timestamp()+interval '48 hours' where catalog_quotes.offer_id is null returning * into q;
   if q.id is null then select * into q from hochu_growth_private.catalog_quotes where shop_id=s.id and request_id=r.id and product_id=product.id;end if;
   return jsonb_build_object('quote_id',q.id,'offer_id',q.offer_id,'status',case when q.offer_id is null then 'draft' else 'published' end);
  end if;
  return hochu_growth_private.publish_catalog_quote(s.id,(p->>'quote_id')::uuid);
 elsif p_action='orders' then
  if auth.uid() is distinct from s.owner_id then raise exception 'Для заказов нужен JWT владельца' using errcode='42501';end if;
  return coalesce((select jsonb_agg(to_jsonb(x)) from(select _sql_d.id as deal_id,_sql_d.status,f.stage,_sql_rc.price,_sql_d.selected_at,_sql_d.completed_at from public.deals _sql_d join hochu_growth_private.catalog_quotes _sql_q on _sql_q.offer_id=_sql_d.offer_id join hochu_workspace_private.flow f on f.deal_id=_sql_d.id join hochu_growth_private.receipts _sql_rc on _sql_rc.deal_id=_sql_d.id where _sql_q.shop_id=s.id and _sql_d.seller_id=s.owner_id order by _sql_d.selected_at desc limit 50 offset off)x),'[]'::jsonb);
 end if;raise exception 'Неизвестное действие API';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_growth_private.orphan(p_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select auth.uid() is not null and split_part(p_path,'/',2)=auth.uid()::text and not exists(select 1 from hochu_growth_private.evidence where object_path=p_path)$function$
;

CREATE OR REPLACE FUNCTION hochu_growth_private.publish_catalog_quote(p_shop uuid, p_quote uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s hochu_growth_private.shops%rowtype;q hochu_growth_private.catalog_quotes%rowtype;v_id uuid;
begin
 select * into s from hochu_growth_private.shops where id=p_shop and active;
 if not found or auth.uid() is distinct from s.owner_id or not public.hochu_account_active_v10() then raise exception 'Публикует только владелец магазина' using errcode='42501';end if;
 select * into q from hochu_growth_private.catalog_quotes where id=p_quote and shop_id=s.id;
 if q.id is not null then perform 1 from public.requests where id=q.request_id for update;end if;
 select * into q from hochu_growth_private.catalog_quotes where id=p_quote and shop_id=s.id for update;
 if not found then raise exception 'Черновик не найден';end if;
 if q.offer_id is not null then return jsonb_build_object('offer_id',q.offer_id);end if;
 if q.expires_at<=clock_timestamp() or not exists(select 1 from hochu_growth_private.sharing where request_id=q.request_id and enabled) then raise exception 'Срок предложения или согласие истекли';end if;
 if not exists(select 1 from hochu_growth_private.products _sql_pr join public.requests _sql_r on _sql_r.id=q.request_id left join hochu_workspace_private.category_map pm on pm.category=_sql_pr.category left join hochu_workspace_private.category_map rm on rm.category=_sql_r.category where _sql_pr.id=q.product_id and _sql_pr.active and _sql_pr.stock>0 and _sql_pr.updated_at>clock_timestamp()-interval '24 hours' and coalesce(pm.parent,_sql_pr.category)=coalesce(rm.parent,_sql_r.category)) then raise exception 'Товар недоступен или категория изменилась';end if;
 insert into public.offers(request_id,seller_id,price,description) values(q.request_id,s.owner_id,q.price,q.terms) on conflict(request_id,seller_id) do nothing returning id into v_id;
 if v_id is null then raise exception 'Предложение уже существует. Управляйте им в чате';end if;
 update hochu_growth_private.catalog_quotes set offer_id=v_id where id=q.id;return jsonb_build_object('offer_id',v_id);
end$function$
;

CREATE OR REPLACE FUNCTION hochu_growth_private.quote_api(p_action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare actor uuid:=auth.uid();id uuid;o public.offers%rowtype;r public.requests%rowtype;q hochu_growth_private.quotes%rowtype;amount numeric;maximum numeric;minimum numeric;deadline timestamptz;deal uuid;result jsonb;
begin
 if p_action='quotes_list' then
  return coalesce((select jsonb_agg(x) from(select _sql_q.id,_sql_q.offer_id,_sql_q.origin,_sql_q.price,_sql_q.base_price,_sql_q.expires_at,_sql_q.buyer_ok,_sql_q.seller_ok,case when _sql_q.expires_at<=clock_timestamp() and _sql_q.status in ('offered','approved') then 'expired' else _sql_q.status end as status,_sql_q.deal_id,_sql_q.created_at,_sql_r.title,_sql_r.id as request_id,(_sql_r.buyer_id=actor) as is_buyer,_sql_pr.display_name as seller_name from hochu_growth_private.quotes _sql_q join public.offers _sql_o on _sql_o.id=_sql_q.offer_id join public.requests _sql_r on _sql_r.id=_sql_o.request_id left join public.profiles _sql_pr on _sql_pr.id=_sql_o.seller_id where actor in (_sql_o.seller_id,_sql_r.buyer_id) order by _sql_q.created_at desc limit 100)x),'[]'::jsonb);
 end if;
 if p_action in ('quote_accept','quote_select','quote_decline') then
  id:=(p->>'quote_id')::uuid;select * into q from hochu_growth_private.quotes where quotes.id=id;
  select * into o from public.offers where offers.id=q.offer_id;select * into r from public.requests where requests.id=o.request_id for update;
  if r.id is null or actor not in (o.seller_id,r.buyer_id) then raise exception 'Предложение недоступно' using errcode='42501';end if;
  select * into q from hochu_growth_private.quotes where quotes.id=id for update;
 else
  id:=(p->>'offer_id')::uuid;select * into o from public.offers where offers.id=id;select * into r from public.requests where requests.id=o.request_id for update;
  if r.id is null or actor not in (o.seller_id,r.buyer_id) then raise exception 'Предложение недоступно' using errcode='42501';end if;
 end if;
 select * into o from public.offers where offers.id=o.id for update;
 if p_action='auto_get' then
  return jsonb_build_object('offer_id',o.id,'request_id',r.id,'is_buyer',actor=r.buyer_id,'enabled',case when actor=r.buyer_id then coalesce((select enabled from hochu_growth_private.auto_buyers where request_id=r.id),false) else coalesce((select enabled from hochu_growth_private.auto_sellers where offer_id=o.id),false) end,'own_limit',case when actor=r.buyer_id then (select a.maximum from hochu_growth_private.auto_buyers a where request_id=r.id) else (select ff.amount from hochu_workspace_private.floors ff where ff.offer_id=o.id) end,'own_price',o.price);
 end if;
 if r.status<>'open' or r.is_hidden or (r.expires_at is not null and r.expires_at<=clock_timestamp()) or exists(select 1 from public.deals where request_id=r.id) or hochu_workspace_private.blocked(r.buyer_id,o.seller_id) or exists(select 1 from public.hochu_suspensions where user_id in (r.buyer_id,o.seller_id)) then raise exception 'Желание больше не принимает предложения' using errcode='42501';end if;
 if exists(select 1 from hochu_auction_private.auctions where request_id=r.id) then raise exception 'Закрытые соглашения доступны вне аукционов. В торгах используйте обычную ставку';end if;
 if p_action='auto_set' then
  amount:=nullif(p->>'amount','')::numeric;
  if amount is null or amount<1 or amount>1000000000 or amount<>round(amount,2) then raise exception 'Укажите предел от 1 до 1 000 000 000 ₽';end if;
  if actor=r.buyer_id then
   insert into hochu_growth_private.auto_buyers(request_id,maximum,enabled) values(r.id,amount,coalesce((p->>'enabled')::boolean,true)) on conflict(request_id) do update set maximum=excluded.maximum,enabled=excluded.enabled;
   update hochu_growth_private.quotes set status='expired' where origin='auto' and status in ('offered','approved') and offer_id in(select offers.id from public.offers where request_id=r.id);
  else
   perform hochu_workspace_private.api('floor_set',jsonb_build_object('offer_id',o.id,'amount',amount));
   insert into hochu_growth_private.auto_sellers(offer_id,enabled) values(o.id,coalesce((p->>'enabled')::boolean,true)) on conflict(offer_id) do update set enabled=excluded.enabled;
   update hochu_growth_private.quotes set status='expired' where origin='auto' and status in ('offered','approved') and offer_id=o.id;
  end if;return hochu_growth_private.quote_api('auto_get',jsonb_build_object('offer_id',o.id));
 elsif p_action in ('auto_compute','discount_create') then
  if p_action='auto_compute' then
   select a.maximum into maximum from hochu_growth_private.auto_buyers a where request_id=r.id and enabled;
   select f.amount into minimum from hochu_workspace_private.floors f join hochu_growth_private.auto_sellers a using(offer_id) where f.offer_id=o.id and a.enabled;
   if maximum is null or minimum is null then return jsonb_build_object('matched',false,'message','Обе стороны должны включить автоторг');end if;
   if maximum<minimum then return jsonb_build_object('matched',false,'message','Совместимого варианта пока нет');end if;
   select max(round(o.price*n/20,2)) into amount from generate_series(1,20)n where round(o.price*n/20,2) between minimum and maximum;
   if amount is null then return jsonb_build_object('matched',false,'message','Совместимого варианта на ценовой сетке пока нет');end if;deadline:=clock_timestamp()+interval '24 hours';
  else
   if actor<>o.seller_id then raise exception 'Скидку создаёт продавец' using errcode='42501';end if;
   amount:=(p->>'price')::numeric;deadline:=clock_timestamp()+make_interval(hours=>coalesce((p->>'hours')::integer,24));
   if amount is null or amount<1 or amount>=o.price or amount<>round(amount,2) or deadline>clock_timestamp()+interval '7 days' or deadline<=clock_timestamp() then raise exception 'Скидка должна быть ниже цены, срок — 1–168 часов';end if;
   if amount<(select f.amount from hochu_workspace_private.floors f where f.offer_id=o.id) then raise exception 'Скидка ниже вашего личного предела цены';end if;
   if (select count(*) from hochu_growth_private.quotes where origin='discount' and offer_id in(select offers.id from public.offers where seller_id=actor) and created_at>clock_timestamp()-interval '24 hours')>=20 then raise exception 'До 20 персональных скидок в сутки';end if;
  end if;
  select * into q from hochu_growth_private.quotes where offer_id=o.id and origin=case when p_action='auto_compute' then 'auto' else 'discount' end and status in ('offered','approved') and expires_at>clock_timestamp() and price=amount and base_price=o.price order by created_at desc limit 1;
  if q.id is null then
   if p_action='auto_compute' and (select count(*) from hochu_growth_private.quotes where offer_id=o.id and origin='auto' and created_at>clock_timestamp()-interval '24 hours')>=5 then raise exception 'До 5 новых вариантов автоторга на предложение за сутки';end if;
   update hochu_growth_private.quotes set status='expired' where offer_id=o.id and status in ('offered','approved') and origin=case when p_action='auto_compute' then 'auto' else 'discount' end;
   insert into hochu_growth_private.quotes(offer_id,origin,price,base_price,expires_at,seller_ok) values(o.id,case when p_action='auto_compute' then 'auto' else 'discount' end,amount,o.price,least(deadline,coalesce(r.expires_at,deadline)),p_action='discount_create') returning * into q;
   if p_action='discount_create' then insert into public.notifications(recipient_id,request_id,offer_id,title,body) values(r.buyer_id,r.id,o.id,'Персональная закрытая скидка','Продавец предложил персональные условия. Они доступны только вам и продавцу.');end if;
  end if;return jsonb_build_object('matched',true,'quote_id',q.id,'price',q.price);
 elsif p_action in ('quote_accept','quote_select','quote_decline') then
  if q.status not in ('offered','approved') or q.expires_at<=clock_timestamp() or q.base_price<>o.price then raise exception 'Условия устарели. Запросите новое предложение';end if;
  if q.price<(select f.amount from hochu_workspace_private.floors f where f.offer_id=o.id) then raise exception 'Минимум продавца изменился. Запросите новые условия';end if;
  if q.origin='auto' and not exists(select 1 from hochu_growth_private.auto_buyers b join hochu_growth_private.auto_sellers _sql_s on _sql_s.offer_id=o.id join hochu_workspace_private.floors f on f.offer_id=o.id where b.request_id=r.id and b.enabled and _sql_s.enabled and q.price<=b.maximum and q.price>=f.amount) then raise exception 'Скрытые пределы изменились';end if;
  if p_action='quote_decline' then update hochu_growth_private.quotes set status='declined' where quotes.id=q.id;return '{}'::jsonb;end if;
  if p_action='quote_accept' then
   update hochu_growth_private.quotes set buyer_ok=buyer_ok or actor=r.buyer_id,seller_ok=seller_ok or actor=o.seller_id where quotes.id=q.id;
   update hochu_growth_private.quotes set status='approved' where quotes.id=q.id and buyer_ok and seller_ok;return '{}'::jsonb;
  end if;
  if actor<>r.buyer_id or not q.buyer_ok or not q.seller_ok or q.status<>'approved' then raise exception 'Покупатель выбирает вариант после согласия обеих сторон' using errcode='42501';end if;
  update hochu_growth_private.quotes set status='selecting' where quotes.id=q.id;
  deal:=public.hochu_select_offer_v8(o.id);
  update hochu_growth_private.quotes set status='selected',deal_id=deal where quotes.id=q.id;
  update hochu_growth_private.quotes set status='expired' where offer_id in(select offers.id from public.offers where request_id=r.id) and status in ('offered','approved');
  return jsonb_build_object('deal_id',deal);
 end if;raise exception 'Неизвестное действие переговоров';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_growth_private.receipt_and_reward()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if tg_op='INSERT' then
  insert into hochu_growth_private.receipts(deal_id,title,category,city,price,request_description,offer_description,recommendation_id)
  select new.id,_sql_r.title,_sql_r.category,_sql_r.city,coalesce((select price from hochu_growth_private.quotes _sql_q where _sql_q.offer_id=new.offer_id and _sql_q.status='selecting' and _sql_q.expires_at>clock_timestamp() order by created_at desc limit 1),_sql_o.price),_sql_r.description,_sql_o.description,(select rec.id from hochu_growth_private.recommendations rec where rec.request_id=new.request_id and rec.seller_id=new.seller_id and rec.status='approved' and rec.referrer_id not in (new.buyer_id,new.seller_id) limit 1) from public.requests _sql_r join public.offers _sql_o on _sql_o.request_id=_sql_r.id where _sql_o.id=new.offer_id;
 elsif new.status='completed' and old.status is distinct from new.status then
  insert into hochu_growth_private.rewards(recommendation_id,deal_id,payer_id,recipient_id,amount,available_at)
  select _sql_rc.id,new.id,new.seller_id,_sql_rc.referrer_id,_sql_rc.reward_rub,coalesce(new.completed_at,clock_timestamp())+interval '14 days' from hochu_growth_private.recommendations _sql_rc
  where _sql_rc.request_id=new.request_id and _sql_rc.seller_id=new.seller_id and _sql_rc.status='approved' and exists(select 1 from hochu_growth_private.receipts rr where rr.deal_id=new.id and rr.recommendation_id=_sql_rc.id) and _sql_rc.referrer_id not in (new.buyer_id,new.seller_id)
   and not exists(select 1 from public.hochu_suspensions where user_id in (_sql_rc.referrer_id,_sql_rc.seller_id)) on conflict do nothing;
 end if;return new;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_growth_private.reward_api(p_action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare actor uuid:=auth.uid();id uuid;other uuid;rc hochu_growth_private.recommendations%rowtype;rw hochu_growth_private.rewards%rowtype;r public.requests%rowtype;amount numeric;
begin
 if p_action='program_directory' then
  return coalesce((select jsonb_agg(x) from(select _sql_pr.seller_id,_sql_p.display_name as name,_sql_pr.reward_rub from hochu_growth_private.programs _sql_pr join public.profiles _sql_p on _sql_p.id=_sql_pr.seller_id where _sql_pr.enabled and _sql_pr.seller_id<>actor and not exists(select 1 from public.hochu_suspensions where user_id=_sql_pr.seller_id) and not hochu_workspace_private.blocked(actor,_sql_pr.seller_id) order by _sql_p.display_name,_sql_pr.seller_id limit 100)x),'[]'::jsonb);
 elsif p_action='referral_get' then
  return jsonb_build_object('program',coalesce((select to_jsonb(x)-'seller_id' from hochu_growth_private.programs x where seller_id=actor),'{"enabled":false,"reward_rub":100}'::jsonb),
   'recommendations',coalesce((select jsonb_agg(x) from(select _sql_rc.id,_sql_rc.request_id,_sql_rc.seller_id,_sql_rc.reward_rub,_sql_rc.status,_sql_rc.created_at,_sql_r.title,(_sql_rc.seller_id=actor) as is_seller from hochu_growth_private.recommendations _sql_rc join public.requests _sql_r on _sql_r.id=_sql_rc.request_id where actor in (_sql_rc.referrer_id,_sql_rc.seller_id) order by _sql_rc.created_at desc limit 100)x),'[]'::jsonb),
   'rewards',coalesce((select jsonb_agg(x) from(select _sql_rw.id,_sql_rw.deal_id,_sql_rw.amount,_sql_rw.available_at,_sql_rw.status,_sql_rw.payment_note,_sql_rw.paid_at,(_sql_rw.payer_id=actor) as is_payer,
    (_sql_rw.available_at<=clock_timestamp() and not exists(select 1 from hochu_growth_private.cases _sql_c where _sql_c.deal_id=_sql_rw.deal_id and (_sql_c.status='open' or _sql_c.decision in ('buyer','no_agreement')))) as payable from hochu_growth_private.rewards _sql_rw where actor in (_sql_rw.payer_id,_sql_rw.recipient_id) order by _sql_rw.available_at desc limit 100)x),'[]'::jsonb));
 elsif p_action='referral_program' then
  amount:=(p->>'amount')::numeric;if amount is null or amount<1 or amount>1000000 or amount<>round(amount,2) then raise exception 'Вознаграждение — 1–1 000 000 ₽';end if;
  insert into hochu_growth_private.programs(seller_id,enabled,reward_rub) values(actor,coalesce((p->>'enabled')::boolean,false),amount) on conflict(seller_id) do update set enabled=excluded.enabled,reward_rub=excluded.reward_rub;return '{}'::jsonb;
 elsif p_action='recommend' then
  id:=(p->>'request_id')::uuid;other:=(p->>'seller_id')::uuid;select * into r from public.requests where requests.id=id for update;
  if not found or actor in (r.buyer_id,other) or r.buyer_id=other or r.status<>'open' or r.is_hidden or (r.expires_at is not null and r.expires_at<=clock_timestamp()) or exists(select 1 from public.deals where request_id=id) or exists(select 1 from public.offers where request_id=id and seller_id=other) or hochu_workspace_private.blocked(actor,other) or hochu_workspace_private.blocked(r.buyer_id,other) then raise exception 'Рекомендация недоступна' using errcode='42501';end if;
  select reward_rub into amount from hochu_growth_private.programs where seller_id=other and enabled;
  if amount is null or exists(select 1 from public.hochu_suspensions where user_id=other) then raise exception 'Продавец не участвует в программе';end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text||':recommend',0));
  if (select count(*) from hochu_growth_private.recommendations where referrer_id=actor and created_at>clock_timestamp()-interval '24 hours')>=10 then raise exception 'До 10 рекомендаций за сутки';end if;
  insert into hochu_growth_private.recommendations(request_id,seller_id,referrer_id,reward_rub) values(id,other,actor,amount) on conflict(request_id,seller_id) do nothing returning * into rc;
  if rc.id is null then raise exception 'Продавца уже рекомендовали на это желание';end if;
  insert into public.notifications(recipient_id,request_id,title,body) values(other,id,'Вас рекомендовали покупателю','Подтвердите рекомендацию в разделе «За результат», если согласны с вознаграждением.');return to_jsonb(rc.id);
 elsif p_action='recommend_review' then
  id:=(p->>'id')::uuid;select * into rc from hochu_growth_private.recommendations where recommendations.id=id;
  if rc.id is not null then perform 1 from public.requests where requests.id=rc.request_id for update;end if;
  select * into rc from hochu_growth_private.recommendations where recommendations.id=id for update;
  if not found or rc.seller_id<>actor or rc.status<>'pending' then raise exception 'Рекомендация недоступна' using errcode='42501';end if;
  if coalesce((p->>'approved')::boolean,false) then
   if exists(select 1 from public.deals where request_id=rc.request_id) or exists(select 1 from public.offers where request_id=rc.request_id and seller_id=actor) then raise exception 'Рекомендацию нужно принять до отправки предложения';end if;
   update hochu_growth_private.recommendations set status='approved',approved_at=clock_timestamp() where recommendations.id=id;
   insert into public.notifications(recipient_id,request_id,title,body) select buyer_id,rc.request_id,'Вам рекомендовали продавца','Рекомендованный продавец готов рассмотреть желание. Посмотрите его профиль и условия.' from public.requests where requests.id=rc.request_id;
  else update hochu_growth_private.recommendations set status='declined' where recommendations.id=id;end if;return '{}'::jsonb;
 elsif p_action in ('reward_report','reward_confirm') then
  id:=(p->>'id')::uuid;select * into rw from hochu_growth_private.rewards where rewards.id=id for update;
  if not found or actor not in (rw.payer_id,rw.recipient_id) then raise exception 'Вознаграждение недоступно' using errcode='42501';end if;
  if rw.available_at>clock_timestamp() or exists(select 1 from hochu_growth_private.cases where deal_id=rw.deal_id and (status='open' or decision in ('buyer','no_agreement'))) then raise exception 'Вознаграждение пока не доступно к расчёту';end if;
  if p_action='reward_report' then
   if actor<>rw.payer_id or rw.status<>'pending' or char_length(btrim(coalesce(p->>'note',''))) not between 5 and 200 then raise exception 'Укажите подтверждение оплаты 5–200 символов';end if;
   update hochu_growth_private.rewards set status='reported',payment_note=btrim(p->>'note'),reported_at=clock_timestamp() where rewards.id=id;
  else
   if actor<>rw.recipient_id or rw.status<>'reported' then raise exception 'Получение подтверждает получатель после отметки продавца' using errcode='42501';end if;
   update hochu_growth_private.rewards set status='paid',paid_at=clock_timestamp() where rewards.id=id;
  end if;return '{}'::jsonb;
 end if;raise exception 'Неизвестное действие рекомендации';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_growth_private.shop_api(p_action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare actor uuid:=auth.uid();id uuid;other uuid;s hochu_growth_private.shops%rowtype;pr hochu_growth_private.partners%rowtype;l hochu_growth_private.leads%rowtype;r public.requests%rowtype;token text;result jsonb;off integer:=coalesce((p->>'offset')::integer,0);
begin
 if off<0 or off>100000 then raise exception 'Некорректная страница';end if;
 if p_action='shops_mine' then
  return coalesce((select jsonb_agg(to_jsonb(x)) from(select ss.id,ss.name,ss.url,ss.city,ss.network_enabled,ss.active,ss.token_prefix,ss.token_created_at from hochu_growth_private.shops ss where ss.owner_id=actor order by ss.created_at)x),'[]'::jsonb);
 elsif p_action='shop_save' then
  id:=nullif(p->>'id','')::uuid;
  perform pg_advisory_xact_lock(hashtextextended(actor::text||':shop',0));
  if id is null then
   if (select count(*) from hochu_growth_private.shops where owner_id=actor)>=3 then raise exception 'До трёх магазинов на аккаунт';end if;
   insert into hochu_growth_private.shops(owner_id,name,url,city,network_enabled) values(actor,btrim(p->>'name'),btrim(p->>'url'),btrim(coalesce(p->>'city','')),coalesce((p->>'network_enabled')::boolean,false)) returning shops.id into id;
  else update hochu_growth_private.shops set name=btrim(p->>'name'),url=btrim(p->>'url'),city=btrim(coalesce(p->>'city','')),network_enabled=coalesce((p->>'network_enabled')::boolean,false),active=coalesce((p->>'active')::boolean,true) where shops.id=id and owner_id=actor;if not found then raise exception 'Магазин недоступен' using errcode='42501';end if;end if;
  return to_jsonb(id);
 elsif p_action='shop_key' then
  id:=(p->>'id')::uuid;select * into s from hochu_growth_private.shops where shops.id=id and owner_id=actor for update;
  if not found then raise exception 'Магазин недоступен' using errcode='42501';end if;
  if coalesce((p->>'revoke')::boolean,false) then update hochu_growth_private.shops set token_hash=null,token_prefix=null,token_created_at=null where shops.id=id;return '{}'::jsonb;end if;
  token:='hk_'||replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
  update hochu_growth_private.shops set token_hash=encode(sha256(convert_to(token,'UTF8')),'hex'),token_prefix=left(token,11),token_created_at=clock_timestamp() where shops.id=id;
  return jsonb_build_object('token',token,'shop_id',id);
 elsif p_action='shop_catalog' then
  id:=(p->>'id')::uuid;if not exists(select 1 from hochu_growth_private.shops where shops.id=id and owner_id=actor) then raise exception 'Магазин недоступен' using errcode='42501';end if;
  with rows as(select _sql_pr.*,coalesce(stock_stats.days,0) as sales_days,coalesce(stock_stats.units,0) as units_14d,(_sql_pr.updated_at>clock_timestamp()-interval '24 hours') as fresh,
   case when stock_stats.recent_days=7 and stock_stats.units>0 and _sql_pr.updated_at>clock_timestamp()-interval '24 hours' then round(_sql_pr.stock::numeric/(stock_stats.units::numeric/stock_stats.days),1) else null end as days_cover
   from hochu_growth_private.products _sql_pr left join lateral(select count(*) as days,sum(units) as units,count(*) filter(where day>=current_date-7) as recent_days from hochu_growth_private.sales where product_id=_sql_pr.id and day>=current_date-14 and day<current_date)stock_stats on true where shop_id=id),page as(select * from rows order by rows.title,rows.id limit 30 offset off)
  select jsonb_build_object('total',(select count(*) from rows),'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;return result;
 elsif p_action='shop_quotes' then
  id:=(p->>'id')::uuid;if not exists(select 1 from hochu_growth_private.shops where shops.id=id and owner_id=actor) then raise exception 'Магазин недоступен' using errcode='42501';end if;
  return coalesce((select jsonb_agg(x) from(select _sql_q.id,_sql_q.price,_sql_q.terms,_sql_q.offer_id,_sql_q.expires_at,_sql_r.title,_sql_pr.sku from hochu_growth_private.catalog_quotes _sql_q join public.requests _sql_r on _sql_r.id=_sql_q.request_id join hochu_growth_private.products _sql_pr on _sql_pr.id=_sql_q.product_id where _sql_q.shop_id=id order by _sql_q.expires_at desc limit 100)x),'[]'::jsonb);
 elsif p_action='catalog_publish' then
  return hochu_growth_private.publish_catalog_quote((p->>'shop_id')::uuid,(p->>'quote_id')::uuid);
 elsif p_action='shared_requests' then
  if not exists(select 1 from hochu_growth_private.shops where owner_id=actor and active and network_enabled) then raise exception 'Включите свой магазин в Network';end if;
  return coalesce((select jsonb_agg(x) from(select _sql_r.id,_sql_r.title,_sql_r.city,_sql_r.category from public.requests _sql_r join hochu_growth_private.sharing sh on sh.request_id=_sql_r.id and sh.enabled where _sql_r.status='open' and not _sql_r.is_hidden and (_sql_r.expires_at is null or _sql_r.expires_at>clock_timestamp()) and _sql_r.buyer_id<>actor and not hochu_workspace_private.blocked(actor,_sql_r.buyer_id) and not exists(select 1 from public.deals where request_id=_sql_r.id) order by _sql_r.created_at desc,_sql_r.id limit 100)x),'[]'::jsonb);
 elsif p_action='sharing_set' then
  id:=(p->>'request_id')::uuid;select * into r from public.requests where requests.id=id for update;
  if not found or r.buyer_id<>actor then raise exception 'Желание недоступно' using errcode='42501';end if;
  insert into hochu_growth_private.sharing(request_id,enabled) values(id,coalesce((p->>'enabled')::boolean,false)) on conflict(request_id) do update set enabled=excluded.enabled,updated_at=clock_timestamp();return '{}'::jsonb;
 elsif p_action='sharing_get' then
  id:=(p->>'request_id')::uuid;if not exists(select 1 from public.requests where requests.id=id and buyer_id=actor) then raise exception 'Желание недоступно' using errcode='42501';end if;
  return jsonb_build_object('enabled',coalesce((select enabled from hochu_growth_private.sharing where request_id=id),false));
 elsif p_action='network_directory' then
  if char_length(coalesce(p->>'search',''))>100 then raise exception 'Поиск — до 100 символов';end if;
  with rows as(select _sql_s.id,_sql_s.name,_sql_s.city,_sql_s.url from hochu_growth_private.shops _sql_s where _sql_s.active and _sql_s.network_enabled and _sql_s.owner_id<>actor and not exists(select 1 from public.hochu_suspensions where user_id=_sql_s.owner_id) and not hochu_workspace_private.blocked(actor,_sql_s.owner_id) and (coalesce(p->>'search','')='' or position(lower(p->>'search') in lower(_sql_s.name||' '||_sql_s.city))>0)),page as(select * from rows order by rows.name,rows.id limit 30 offset off)
  select jsonb_build_object('total',(select count(*) from rows),'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;return result;
 elsif p_action='network_mine' then
  return jsonb_build_object('partners',coalesce((select jsonb_agg(x) from(select _sql_p.id,_sql_p.from_shop,_sql_p.to_shop,_sql_p.status,a.name as from_name,b.name as to_name,(b.owner_id=actor) as incoming from hochu_growth_private.partners _sql_p join hochu_growth_private.shops a on a.id=_sql_p.from_shop join hochu_growth_private.shops b on b.id=_sql_p.to_shop where actor in (a.owner_id,b.owner_id) order by _sql_p.created_at desc limit 100)x),'[]'::jsonb),
   'leads',coalesce((select jsonb_agg(x) from(select _sql_l.id,_sql_l.request_id,_sql_l.partner_id,_sql_l.from_shop,_sql_l.to_shop,_sql_l.status,a.name as from_name,b.name as to_name,(b.owner_id=actor) as incoming,_sql_r.title,_sql_r.city,_sql_r.category from hochu_growth_private.leads _sql_l join hochu_growth_private.shops a on a.id=_sql_l.from_shop join hochu_growth_private.shops b on b.id=_sql_l.to_shop join public.requests _sql_r on _sql_r.id=_sql_l.request_id join hochu_growth_private.sharing sh on sh.request_id=_sql_r.id and sh.enabled where actor in (a.owner_id,b.owner_id) and not _sql_r.is_hidden and _sql_r.status='open' and (_sql_r.expires_at is null or _sql_r.expires_at>clock_timestamp()) and not hochu_workspace_private.blocked(actor,_sql_r.buyer_id) order by _sql_l.created_at desc limit 100)x),'[]'::jsonb));
 elsif p_action='network_invite' then
  id:=(p->>'from_shop')::uuid;other:=(p->>'to_shop')::uuid;
  select * into s from hochu_growth_private.shops where shops.id=id and owner_id=actor and active and network_enabled;
  if not found or not exists(select 1 from hochu_growth_private.shops t where t.id=other and t.owner_id<>actor and active and network_enabled and not hochu_workspace_private.blocked(actor,t.owner_id) and not exists(select 1 from public.hochu_suspensions where user_id=t.owner_id)) then raise exception 'Партнёр недоступен' using errcode='42501';end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text||':network',0));
  if (select count(*) from hochu_growth_private.partners pp join hochu_growth_private.shops ss on ss.id=pp.from_shop where ss.owner_id=actor and pp.created_at>clock_timestamp()-interval '24 hours')>=5 then raise exception 'До 5 приглашений за сутки';end if;
  insert into hochu_growth_private.partners(from_shop,to_shop) values(id,other) returning * into pr;
  insert into public.notifications(recipient_id,title,body) select owner_id,'Приглашение в ХОЧУ Network','Магазин «'||s.name||'» предлагает партнёрство.' from hochu_growth_private.shops where shops.id=other;return to_jsonb(pr.id);
 elsif p_action in ('network_review','network_close','lead_send') then
  id:=(p->>'partner_id')::uuid;select * into pr from hochu_growth_private.partners where partners.id=id for update;
  if not found then raise exception 'Партнёрство недоступно' using errcode='42501';end if;
  if p_action='network_close' then
   if not exists(select 1 from hochu_growth_private.shops where shops.id in (pr.from_shop,pr.to_shop) and owner_id=actor) then raise exception 'Партнёрство недоступно' using errcode='42501';end if;
   update hochu_growth_private.partners set status='closed' where partners.id=id;return '{}'::jsonb;
  end if;
  if p_action='network_review' then
   if not exists(select 1 from hochu_growth_private.shops where shops.id=pr.to_shop and owner_id=actor) or pr.status<>'pending' then raise exception 'Приглашение недоступно' using errcode='42501';end if;
   update hochu_growth_private.partners set status=case when coalesce((p->>'accepted')::boolean,false) then 'active' else 'declined' end where partners.id=id;return '{}'::jsonb;
  end if;
  if pr.status<>'active' then raise exception 'Партнёрство не активно';end if;
  select * into s from hochu_growth_private.shops where shops.id in (pr.from_shop,pr.to_shop) and owner_id=actor and active and network_enabled;
  if not found then raise exception 'Магазин недоступен' using errcode='42501';end if;
  other:=case when s.id=pr.from_shop then pr.to_shop else pr.from_shop end;
  select * into r from public.requests where requests.id=(p->>'request_id')::uuid and status='open' and not is_hidden and (expires_at is null or expires_at>clock_timestamp());
  if not found or not exists(select 1 from hochu_growth_private.sharing where request_id=r.id and enabled) or hochu_workspace_private.blocked(actor,r.buyer_id) or not exists(select 1 from hochu_growth_private.shops where shops.id=other and active and network_enabled and not hochu_workspace_private.blocked(owner_id,r.buyer_id) and not hochu_workspace_private.blocked(owner_id,actor)) then raise exception 'Покупатель не разрешил передачу или желание недоступно' using errcode='42501';end if;
  insert into hochu_growth_private.leads(partner_id,request_id,from_shop,to_shop) values(id,r.id,s.id,other) on conflict do nothing returning * into l;
  if l.id is not null then insert into public.notifications(recipient_id,request_id,title,body) select owner_id,r.id,'Партнёр передал подходящее желание','Посмотрите заявку в ХОЧУ Network.' from hochu_growth_private.shops where shops.id=other;end if;return '{}'::jsonb;
 elsif p_action='lead_review' then
  id:=(p->>'id')::uuid;select * into l from hochu_growth_private.leads where leads.id=id for update;
  if not found or not exists(select 1 from hochu_growth_private.shops where shops.id=l.to_shop and owner_id=actor) then raise exception 'Заявка недоступна' using errcode='42501';end if;
  if not exists(select 1 from hochu_growth_private.sharing where request_id=l.request_id and enabled) then raise exception 'Покупатель отозвал согласие';end if;
  update hochu_growth_private.leads set status=case when coalesce((p->>'accepted')::boolean,false) then 'accepted' else 'declined' end where leads.id=id;return '{}'::jsonb;
 end if;raise exception 'Неизвестное действие магазина';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_guidance_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid();v_deal public.deals%rowtype;v_row hochu_guidance_private.schedule%rowtype;v_id uuid;v_other uuid;v_at timestamptz;v_note text:=btrim(coalesce(p_data->>'note',''));v_revision integer;v_result jsonb;
begin
 if v_actor is not null and not public.hochu_account_active_v10() then raise exception 'Аккаунт недоступен' using errcode='42501';end if;
 if p_action='activity' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>100 then raise exception 'До 100 желаний за запрос';end if;
  return coalesce((select jsonb_agg(x) from(select r.id as request_id,count(o.id)::integer as offer_count,
   greatest(max(o.created_at),case when r.buyer_id=v_actor then (select max(m.created_at) from public.messages m join public.offers mo on mo.id=m.offer_id where mo.request_id=r.id and m.sender_id=mo.seller_id and not exists(select 1 from public.hochu_suspensions where user_id=m.sender_id)) else null end) as last_at,
   r.buyer_id=v_actor as own from public.requests r left join public.offers o on o.request_id=r.id and not exists(select 1 from public.hochu_suspensions where user_id=o.seller_id)
   where r.id in(select value::uuid from jsonb_array_elements_text(p_data->'ids')) and not r.is_hidden and (r.buyer_id=v_actor or (r.status='open' and (r.expires_at is null or r.expires_at>now()))) and not hochu_workspace_private.blocked(v_actor,r.buyer_id) and not exists(select 1 from public.hochu_suspensions where user_id=r.buyer_id) group by r.id,r.buyer_id)x),'[]'::jsonb);
 end if;
 if v_actor is null or not public.hochu_account_active_v10() then raise exception 'Войдите в активный аккаунт' using errcode='42501';end if;
 v_id:=(p_data->>'deal_id')::uuid;select * into v_deal from public.deals where id=v_id and v_actor in(buyer_id,seller_id) for update;
 if v_deal.id is null or v_actor not in(v_deal.buyer_id,v_deal.seller_id) then raise exception 'Сделка недоступна' using errcode='42501';end if;
 v_other:=case when v_actor=v_deal.buyer_id then v_deal.seller_id else v_deal.buyer_id end;
 if p_action='get' then
  select * into v_row from hochu_guidance_private.schedule where deal_id=v_id;
  return jsonb_build_object('deal_id',v_id,'agreed_at',v_row.agreed_at,'proposal_at',v_row.proposal_at,'proposed_by',v_row.proposed_by,'revision',coalesce(v_row.revision,0),'delay_note',coalesce(v_row.delay_note,''),'own_proposal',v_row.proposed_by=v_actor,'active',v_deal.status not in ('completed','cancelled') and not exists(select 1 from hochu_workspace_private.flow f where f.deal_id=v_id and f.stage in ('received','completed','cancelled')),'events',coalesce((select jsonb_agg(x) from(select e.kind,e.at,e.note,e.created_at,e.actor_id=v_actor as own from hochu_guidance_private.events e where e.deal_id=v_id order by e.created_at,e.id)x),'[]'::jsonb));
 end if;
 if v_deal.status in ('completed','cancelled') or exists(select 1 from hochu_workspace_private.flow f where f.deal_id=v_id and f.stage in ('received','completed','cancelled')) then raise exception 'Передача завершена или сделка закрыта';end if;
 if hochu_workspace_private.blocked(v_actor,v_other) or exists(select 1 from public.hochu_suspensions where user_id=v_other) then raise exception 'Согласование недоступно' using errcode='42501';end if;
 if p_action not in ('propose','accept','decline','withdraw','delay') then raise exception 'Неизвестное действие';end if;
 insert into hochu_guidance_private.schedule(deal_id) values(v_id) on conflict do nothing;
 select * into v_row from hochu_guidance_private.schedule where deal_id=v_id for update;
 if coalesce((p_data->>'revision')::integer,-1)<>v_row.revision then raise exception 'Условия изменились. Обновите окно и проверьте дату.' using errcode='40001';end if;
 if (select count(*) from hochu_guidance_private.events where actor_id=v_actor and created_at>now()-interval '24 hours')>=30 then raise exception 'До 30 изменений сроков за сутки';end if;
 if char_length(v_note)>500 then raise exception 'Комментарий — до 500 символов';end if;
 if p_action='propose' then
  if coalesce(p_data->>'at','')!~'(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'Дата должна содержать часовой пояс';end if;
  v_at:=(p_data->>'at')::timestamptz;if v_at<=now()+interval '1 minute' or v_at>now()+interval '365 days' then raise exception 'Выберите будущую дату в пределах года';end if;
  if v_row.agreed_at is not null and char_length(v_note)<4 then raise exception 'Укажите причину переноса — от 4 символов';end if;
  update hochu_guidance_private.schedule set proposal_at=v_at,proposed_by=v_actor,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 elsif p_action='accept' then
  if v_row.proposal_at is null or v_row.proposed_by=v_actor or v_row.proposal_at<=now() then raise exception 'Подтвердить можно актуальную дату второй стороны' using errcode='42501';end if;
  v_at:=v_row.proposal_at;
  update hochu_guidance_private.schedule set agreed_at=v_at,agreed_revision=agreed_revision+1,proposal_at=null,proposed_by=null,delay_note='',delayed_by=null,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 elsif p_action in ('decline','withdraw') then
  if v_row.proposal_at is null or (p_action='withdraw' and v_row.proposed_by<>v_actor) or (p_action='decline' and v_row.proposed_by=v_actor) then raise exception 'Предложение недоступно' using errcode='42501';end if;
  v_at:=v_row.proposal_at;
  update hochu_guidance_private.schedule set proposal_at=null,proposed_by=null,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 elsif p_action='delay' then
  if v_row.agreed_at is null or char_length(v_note)<4 then raise exception 'Сначала согласуйте дату и укажите причину задержки';end if;
  v_at:=v_row.agreed_at;
  update hochu_guidance_private.schedule set delay_note=v_note,delayed_by=v_actor,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 end if;
 insert into hochu_guidance_private.events(deal_id,actor_id,kind,at,note) values(v_id,v_actor,p_action,v_at,v_note);
 insert into public.notifications(recipient_id,title,body,offer_id,request_id) values(v_other,'Срок сделки · '||case p_action when 'propose' then 'предложена дата' when 'accept' then 'дата согласована' when 'delay' then 'сообщение о задержке' else 'предложение даты изменено' end,'Откройте сделку и раздел «Дата передачи или выполнения».',v_deal.offer_id,v_deal.request_id);
 return '{}'::jsonb;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_guidance_private.chat_tools_v37(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();v_kind text:=p_data->>'kind';v_id uuid:=(p_data->>'id')::uuid;v_mode text:=coalesce(p_data->>'mode','messages');q text:=btrim(coalesce(p_data->>'query',''));off integer:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),1000000));lo uuid;hi uuid;anchor record;result jsonb;
begin
 if a is null or not public.hochu_account_active_v10() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 if v_kind='direct' then select user_low,user_high into lo,hi from public.hochu_direct_chats_v237 where id=v_id;
 elsif v_kind='offer' then select r.buyer_id,o.seller_id into lo,hi from public.offers o join public.requests r on r.id=o.request_id where o.id=v_id;
 else raise exception 'Неизвестный тип переписки';end if;
 if lo is null or hi is null or a not in(lo,hi) or hochu_workspace_private.blocked(lo,hi) or exists(select 1 from public.hochu_suspensions where user_id in(lo,hi)) then raise exception 'Переписка недоступна' using errcode='42501';end if;
 if p_action='older' then
  if v_kind='direct' then select id,created_at into anchor from public.hochu_direct_messages_v237 where id=(p_data->>'before_id')::uuid and chat_id=v_id;
  else select id,created_at into anchor from public.messages where id=(p_data->>'before_id')::uuid and offer_id=v_id;end if;
  if anchor.id is null then raise exception 'Сообщение недоступно' using errcode='42501';end if;
  if v_kind='direct' then return jsonb_build_object('more',exists(select 1 from public.hochu_direct_messages_v237 m where m.chat_id=v_id and (m.created_at,m.id)<(anchor.created_at,anchor.id)));
  else return jsonb_build_object('more',exists(select 1 from public.messages m where m.offer_id=v_id and (m.created_at,m.id)<(anchor.created_at,anchor.id)));end if;
 end if;
 if p_action<>'search' or v_mode not in('messages','files') or char_length(q)>100 then raise exception 'Проверьте условия поиска';end if;
 if v_kind='offer' and v_mode='files' then return jsonb_build_object('rows','[]'::jsonb,'more',false,'files_supported',false);end if;
 if v_kind='direct' then
  with found as(select m.id,m.sender_id,m.body,m.created_at,m.read_at,case when f.id is not null then jsonb_build_object('id',f.id,'message_id',f.message_id,'path',f.path,'name',f.name,'mime',f.mime,'size',f.size) end as file
  from public.hochu_direct_messages_v237 m left join hochu_service_private.chat_files f on f.message_id=m.id and f.chat_id=m.chat_id
  where m.chat_id=v_id and (v_mode<>'files' or f.id is not null) and (q='' or position(lower(q) in lower(coalesce(m.body,'')))>0 or position(lower(q) in lower(coalesce(f.name,'')))>0)
  order by m.created_at desc,m.id desc offset off limit 31)
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select * from found order by created_at desc,id desc limit 30)x),'[]'::jsonb),'more',(select count(*)>30 from found),'files_supported',true) into result;
 else
  with found as(select m.id,m.sender_id,m.body,m.created_at,null::timestamptz as read_at,null::jsonb as file from public.messages m where m.offer_id=v_id and (q='' or position(lower(q) in lower(coalesce(m.body,'')))>0) order by m.created_at desc,m.id desc offset off limit 31)
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select * from found order by created_at desc,id desc limit 30)x),'[]'::jsonb),'more',(select count(*)>30 from found),'files_supported',false) into result;
 end if;return result;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_guidance_private.offer_notice_v33()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$begin
 insert into public.notifications(recipient_id,title,body,offer_id,request_id)
 select r.buyer_id,'Новое предложение по вашему желанию','Продавец предложил вариант. Сравните цену, доставку и условия.',new.id,r.id from public.requests r left join hochu_guidance_private.offer_watches w on w.request_id=r.id and w.buyer_id=r.buyer_id
 where coalesce(w.enabled,true) and r.id=new.request_id and r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now()) and new.seller_id<>r.buyer_id and not hochu_workspace_private.blocked(r.buyer_id,new.seller_id) and not exists(select 1 from public.hochu_suspensions where user_id in(r.buyer_id,new.seller_id));return new;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_guidance_private.outcomes_v33(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();r public.requests%rowtype;rid uuid;result jsonb;off integer:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),1000000));
begin
 if a is null or not public.hochu_account_active_v10() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 if p_action in ('seen','watch_get','watch_set') then
  rid:=(p_data->>'id')::uuid;select * into r from public.requests where id=rid;
  if not found or r.is_hidden or hochu_workspace_private.blocked(a,r.buyer_id) or exists(select 1 from public.hochu_suspensions where user_id=r.buyer_id) or (r.buyer_id<>a and (r.status<>'open' or (r.expires_at is not null and r.expires_at<=now()))) then raise exception 'Желание недоступно' using errcode='42501';end if;
  if p_action='seen' then
   if r.buyer_id<>a and (exists(select 1 from public.offers where seller_id=a) or exists(select 1 from public.profiles where id=a and seller_type='business')) then insert into hochu_guidance_private.seller_views(request_id,viewer_id) values(r.id,a) on conflict do nothing;end if;return '{}'::jsonb;
  end if;
  if r.buyer_id<>a then raise exception 'Только владелец желания' using errcode='42501';end if;
  if p_action='watch_set' then insert into hochu_guidance_private.offer_watches(request_id,buyer_id,enabled) values(r.id,a,coalesce((p_data->>'enabled')::boolean,false)) on conflict(request_id) do update set buyer_id=excluded.buyer_id,enabled=excluded.enabled,updated_at=now();end if;
  return jsonb_build_object('enabled',coalesce((select enabled from hochu_guidance_private.offer_watches where request_id=r.id and buyer_id=a),true),'viewers',(select count(*) from hochu_guidance_private.seller_views v where request_id=r.id and not hochu_workspace_private.blocked(a,v.viewer_id) and not exists(select 1 from public.hochu_suspensions where user_id=v.viewer_id)));
 elsif p_action='prior' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>100 then raise exception 'До 100 предложений';end if;
  return coalesce((select jsonb_agg(o.id) from public.offers o join public.requests q on q.id=o.request_id where o.id in(select value::uuid from jsonb_array_elements_text(p_data->'ids')) and q.buyer_id=a and not q.is_hidden and not hochu_workspace_private.blocked(a,o.seller_id) and not exists(select 1 from public.hochu_suspensions where user_id=o.seller_id) and exists(select 1 from public.deals d where d.buyer_id=a and d.seller_id=o.seller_id and d.status='completed')),'[]'::jsonb);
 elsif p_action='actions' then
  with base as(select d.id,d.request_id,d.offer_id,q.title,d.buyer_id=a as buyer,coalesce(f.stage,case when d.status in ('completed','cancelled') then d.status else 'selected' end) as stage,coalesce(f.buyer_agreed,false) as ba,coalesce(f.seller_agreed,false) as sa,s.proposal_at,s.proposed_by,s.agreed_at,d.selected_at
   from public.deals d join public.requests q on q.id=d.request_id left join hochu_workspace_private.flow f on f.deal_id=d.id left join hochu_guidance_private.schedule s on s.deal_id=d.id
   where a in(d.buyer_id,d.seller_id) and d.status not in('completed','cancelled') and not q.is_hidden and not hochu_workspace_private.blocked(d.buyer_id,d.seller_id) and not exists(select 1 from public.hochu_suspensions where user_id in(d.buyer_id,d.seller_id))),items as(
  select id,request_id,offer_id,title,'date'::text as kind,0 as priority,proposal_at as at from base where proposal_at>now() and proposed_by<>a and stage not in('received','completed','cancelled')
  union all select id,request_id,offer_id,title,case when stage='selected' then 'agree' when not buyer and stage='agreed' then 'handover' when not buyer and stage='started' then 'work_done' when buyer and stage in('ready','shipped','work_done') then 'receive' when buyer and stage='received' then 'complete' end,1,selected_at from base where (stage='selected' and not(case when buyer then ba else sa end)) or (not buyer and stage in('agreed','started')) or (buyer and stage in('ready','shipped','work_done','received'))
  union all select c.id,null::uuid,null::uuid,'Личный чат: непрочитанные сообщения','chat',0,min(m.created_at) from public.hochu_direct_chats_v237 c join public.hochu_direct_messages_v237 m on m.chat_id=c.id and m.sender_id<>a and m.read_at is null where a in(c.user_low,c.user_high) and not hochu_workspace_private.blocked(c.user_low,c.user_high) and not exists(select 1 from public.hochu_suspensions where user_id in(c.user_low,c.user_high)) group by c.id
  union all select id,request_id,offer_id,title,'due',2,agreed_at from base where agreed_at<=now() and stage not in('received','completed','cancelled')),
  paged as(select * from items order by priority,at,id,kind offset off limit 31)
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select * from paged order by priority,at,id,kind limit 30)x),'[]'::jsonb),'more',(select count(*)>30 from paged)) into result;return result;
 end if;
 raise exception 'Неизвестное действие';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_guidance_private.payment_sync_v35(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare o hochu_guidance_private.tariff_orders%rowtype;st text;refund bigint;pid text:=p_data->>'payment_id';begin
 select * into o from hochu_guidance_private.tariff_orders where id=(p_data->>'order_id')::uuid for update;if not found or o.amount_minor is null then raise exception 'Unknown payment order';end if;
 if pid!~'^[a-f0-9-]{36}$' or (p_data->>'amount_minor')::bigint is distinct from o.amount_minor or p_data->>'currency' is distinct from 'RUB' or (o.provider_id is not null and o.provider_id<>pid) then raise exception 'Payment identity or amount mismatch';end if;
 if o.provider_test is not null and o.provider_test is distinct from (p_data->>'test')::boolean then raise exception 'Payment mode mismatch';end if;
 if not exists(select 1 from auth.users where id=o.user_id) or exists(select 1 from public.hochu_suspensions where user_id=o.user_id) or hochu_workspace_private.blocked(o.user_id,o.user_id) then raise exception 'Account unavailable';end if;
 if o.status not in('approved','payment_pending','paid','fulfilled','refunded','partially_refunded') then raise exception 'Order not payable';end if;
 st:=p_data->>'status';if st not in('pending','waiting_for_capture','succeeded','canceled') or jsonb_typeof(p_data->'test') is distinct from 'boolean' then raise exception 'Invalid verified status';end if;
 if p_data->>'confirmation_url' is not null and p_data->>'confirmation_url'!~'^https://([a-z0-9-]+\.)?(yoomoney\.ru|yookassa\.ru)/' then raise exception 'Unexpected provider URL';end if;
 refund:=coalesce((p_data->>'refunded_minor')::bigint,0);if refund<0 or refund>o.amount_minor then raise exception 'Invalid refund amount';end if;
 if refund>0 and st='succeeded' then update hochu_guidance_private.tariff_orders set status=case when greatest(refunded_minor,refund)=amount_minor then 'refunded' else 'partially_refunded' end,refunded_minor=greatest(refunded_minor,refund),provider_id=pid,provider_test=(p_data->>'test')::boolean,updated_at=now() where id=o.id;
 elsif o.status not in('paid','fulfilled','refunded','partially_refunded') then
  if st='succeeded' and coalesce((p_data->>'paid')::boolean,false) then update hochu_guidance_private.tariff_orders set status='paid',paid_at=coalesce(paid_at,now()),provider_id=pid,provider_test=(p_data->>'test')::boolean,updated_at=now() where id=o.id;insert into hochu_guidance_private.tariff_events(order_id,kind) values(o.id,'payment_verified');
  elsif st='canceled' then update hochu_guidance_private.tariff_orders set status='cancelled',provider_id=pid,provider_test=(p_data->>'test')::boolean,updated_at=now() where id=o.id;
  else update hochu_guidance_private.tariff_orders set status='payment_pending',provider_id=pid,provider_test=(p_data->>'test')::boolean,confirmation_url=coalesce(p_data->>'confirmation_url',confirmation_url),updated_at=now() where id=o.id;end if;
 end if;
 return (select jsonb_build_object('id',id,'status',status,'confirmation_url',confirmation_url,'test',provider_test) from hochu_guidance_private.tariff_orders where id=o.id);
end$function$
;

CREATE OR REPLACE FUNCTION hochu_guidance_private.remind()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare v_n integer;begin
 with candidates as(select s.deal_id,s.agreed_revision as revision,case when s.agreed_at<=now() then 'due' else 'soon' end as kind,u.recipient_id,d.offer_id,d.request_id from hochu_guidance_private.schedule s join public.deals d on d.id=s.deal_id cross join lateral(values(d.buyer_id),(d.seller_id))u(recipient_id) where s.agreed_at<=now()+interval '24 hours' and d.status not in ('completed','cancelled') and not exists(select 1 from hochu_workspace_private.flow f where f.deal_id=d.id and f.stage in ('received','completed','cancelled')) and not hochu_workspace_private.blocked(d.buyer_id,d.seller_id) and not exists(select 1 from public.hochu_suspensions where user_id in(d.buyer_id,d.seller_id))),fresh as(insert into hochu_guidance_private.notices(deal_id,revision,kind,recipient_id) select deal_id,revision,kind,recipient_id from candidates on conflict do nothing returning *)
 insert into public.notifications(recipient_id,title,body,offer_id,request_id) select f.recipient_id,case f.kind when 'due' then 'Наступил согласованный срок сделки' else 'Напоминание о сроке сделки' end,'Проверьте передачу товара или выполнение работы. Если срок меняется, предложите новую дату в сделке.',d.offer_id,d.request_id from fresh f join public.deals d on d.id=f.deal_id;
 get diagnostics v_n=row_count;return v_n;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_guidance_private.tariff_api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare a uuid:=auth.uid();own boolean;d hochu_guidance_private.tariff_drafts%rowtype;o hochu_guidance_private.tariff_orders%rowtype;v_id uuid;v_quote jsonb;v_items jsonb:=coalesce(p_data->'items','{}');v_note text:=btrim(coalesce(p_data->>'note',''));v_revision int;v_offset int:=greatest(0,least(coalesce((p_data->>'offset')::int,0),1000000));e record;v_terms text;begin
 if a is null or not public.hochu_account_active_v10() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;own:=public.hochu_is_owner_v11();
 if p_action='load' then return jsonb_build_object('catalog',(select jsonb_agg(to_jsonb(c) order by sort) from hochu_guidance_private.tariff_catalog c),'draft',(select to_jsonb(x)-'user_id' from hochu_guidance_private.tariff_drafts x where user_id=a),'orders',coalesce((select jsonb_agg(x) from(select id,status,snapshot,amount_minor,currency,note,terms,provider_test,paid_at,fulfilled_at,fulfillment_note,expires_at,created_at,refunded_minor from hochu_guidance_private.tariff_orders where user_id=a order by created_at desc,id limit 20)x),'[]'),'owner',own);end if;
 if p_action in('save','submit','quote') then
  if char_length(v_note)>500 then raise exception 'Комментарий — до 500 символов';end if;v_quote:=hochu_guidance_private.tariff_quote(v_items);if p_action='quote' then return v_quote;end if;
  perform pg_advisory_xact_lock(hashtextextended('hochu-tariff-'||a,0));
  if p_action='save' then insert into hochu_guidance_private.tariff_drafts(user_id) values(a) on conflict do nothing;select * into d from hochu_guidance_private.tariff_drafts where user_id=a for update;v_revision:=(p_data->>'revision')::int;if v_revision is distinct from d.revision then raise exception 'Набор изменён на другом устройстве. Откройте конструктор снова.' using errcode='40001';end if;update hochu_guidance_private.tariff_drafts set items=v_items,note=v_note,revision=revision+1,updated_at=now() where user_id=a returning * into d;return jsonb_build_object('revision',d.revision,'quote',v_quote);end if;
  if jsonb_array_length(v_quote->'lines')=0 then raise exception 'Выберите хотя бы один инструмент';end if;v_id:=(p_data->>'id')::uuid;if v_id is null then raise exception 'Не указан номер заказа';end if;select * into o from hochu_guidance_private.tariff_orders where id=v_id;if found then if o.user_id<>a then raise exception 'Заказ недоступен' using errcode='42501';end if;if o.items<>v_items or o.note<>v_note then raise exception 'Этот номер уже использован для другого набора' using errcode='40001';end if;return jsonb_build_object('id',o.id,'status',o.status);end if;
  if exists(select 1 from hochu_guidance_private.tariff_orders where user_id=a and status in('requested','approved','payment_pending')) then raise exception 'У вас уже есть заказ на согласовании или оплате. Откройте его в истории.';end if;
  if (select count(*) from hochu_guidance_private.tariff_orders where user_id=a and created_at>now()-interval '1 day')>=5 then raise exception 'До пяти заявок в сутки';end if;
  insert into hochu_guidance_private.tariff_orders(id,user_id,items,snapshot,note) values(v_id,a,v_items,v_quote,v_note);insert into hochu_guidance_private.tariff_events(order_id,kind) values(v_id,'requested');return jsonb_build_object('id',v_id,'status','requested');
 end if;
 if p_action='owner' then if not own then raise exception 'Доступ владельцу площадки' using errcode='42501';end if;return jsonb_build_object('catalog',(select jsonb_agg(to_jsonb(c) order by sort) from hochu_guidance_private.tariff_catalog c),'orders',coalesce((select jsonb_agg(x) from(select ord.*,p.display_name from hochu_guidance_private.tariff_orders ord left join public.profiles p on p.id=ord.user_id order by ord.created_at desc,ord.id offset v_offset limit 30)x),'[]'));end if;
 if p_action='prices' then
  if not own then raise exception 'Доступ владельцу площадки' using errcode='42501';end if;if jsonb_typeof(p_data->'prices') is distinct from 'array' or jsonb_array_length(p_data->'prices')<>11 or (select count(distinct x->>'code') from jsonb_array_elements(p_data->'prices')x)<>11 then raise exception 'Укажите все 11 цен';end if;
  for e in select value from jsonb_array_elements(p_data->'prices') loop if not exists(select 1 from hochu_guidance_private.tariff_catalog where code=e.value->>'code') or (e.value->>'unit_minor')!~'^[0-9]{3,12}$' then raise exception 'Проверьте точные цены';end if;update hochu_guidance_private.tariff_catalog set unit_minor=(e.value->>'unit_minor')::bigint,enabled=coalesce((e.value->>'enabled')::boolean,false) where code=e.value->>'code';end loop;return '{}'::jsonb;
 end if;
 v_id:=(p_data->>'id')::uuid;select * into o from hochu_guidance_private.tariff_orders where id=v_id for update;if not found or (o.user_id<>a and not own) then raise exception 'Заказ недоступен' using errcode='42501';end if;
 if p_action='get' then return jsonb_build_object('order',to_jsonb(o)-'confirmation_url','events',coalesce((select jsonb_agg(to_jsonb(ev) order by ev.created_at,ev.id) from hochu_guidance_private.tariff_events ev where ev.order_id=o.id),'[]'));end if;
 if p_action='prepare' then if o.user_id<>a or o.status not in('approved','payment_pending') or (o.status='approved' and o.provider_id is null and o.expires_at<now()) then raise exception 'Заказ пока нельзя оплатить';end if;if o.provider_id is null and o.attempt_started_at<now()-interval '23 hours' then raise exception 'Нужно проверить предыдущую попытку оплаты через поддержку';end if;update hochu_guidance_private.tariff_orders set attempt_started_at=coalesce(attempt_started_at,now()) where id=o.id returning * into o;return to_jsonb(o);end if;
 if p_action='cancel' then if o.user_id<>a or o.status<>'requested' then raise exception 'Можно отменить только заявку до согласования';end if;update hochu_guidance_private.tariff_orders set status='cancelled',updated_at=now() where id=o.id;insert into hochu_guidance_private.tariff_events(order_id,kind) values(o.id,'cancelled');return '{}'::jsonb;end if;
 if p_action='review' then
  if not own or o.status<>'requested' then raise exception 'Доступна новая заявка владельцу площадки';end if;v_terms:=btrim(coalesce(p_data->>'terms',''));if char_length(v_terms) not between 10 and 1000 then raise exception 'Укажите условия подключения или причину отказа — 10–1000 символов';end if;
  if coalesce((p_data->>'approve')::boolean,false) then v_quote:=hochu_guidance_private.tariff_quote(o.items);if not (v_quote->>'ready')::boolean then raise exception 'Сначала задайте и включите точные цены выбранных инструментов';end if;update hochu_guidance_private.tariff_orders set status='approved',snapshot=v_quote,amount_minor=(v_quote->>'amount_minor')::bigint,terms=v_terms,reviewer_id=a,reviewed_at=now(),expires_at=now()+interval '7 days',updated_at=now() where id=o.id;else update hochu_guidance_private.tariff_orders set status='rejected',terms=v_terms,reviewer_id=a,reviewed_at=now(),updated_at=now() where id=o.id;end if;insert into hochu_guidance_private.tariff_events(order_id,kind,note) values(o.id,'reviewed',v_terms);return '{}'::jsonb;
 end if;
 if p_action='fulfill' then if not own or o.status<>'paid' or o.provider_test is distinct from false or char_length(v_note) not between 10 and 500 then raise exception 'Подключение подтверждает владелец после оплаты. Укажите результат.';end if;update hochu_guidance_private.tariff_orders set status='fulfilled',fulfilled_at=now(),fulfillment_note=v_note,updated_at=now() where id=o.id;insert into hochu_guidance_private.tariff_events(order_id,kind,note) values(o.id,'fulfilled',v_note);return '{}'::jsonb;end if;
 raise exception 'Неизвестное действие';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_guidance_private.tariff_quote(p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare e record;c record;q integer;rows jsonb:='[]';monthly_min numeric:=0;monthly_max numeric:=0;usage_min numeric:=0;usage_max numeric:=0;lo numeric;hi numeric;open_price boolean;monthly_open boolean:=false;usage_open boolean:=false;exact_total bigint:=0;ready boolean:=true;begin
 if jsonb_typeof(p_items) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_items))>11 then raise exception 'Выберите до 11 инструментов';end if;
 for e in select key,value from jsonb_each(p_items) loop
  select * into c from hochu_guidance_private.tariff_catalog where code=e.key;if not found or jsonb_typeof(e.value)<>'number' or e.value::text!~'^[0-9]{1,5}$' then raise exception 'Некорректный инструмент или количество';end if;q:=(e.value::text)::int;if q<1 or q>10000 or (c.kind='month' and q<>1) then raise exception 'Проверьте количество';end if;
  rows:=rows||jsonb_build_array(jsonb_build_object('code',c.code,'title',c.title,'kind',c.kind,'qty',q,'unit_minor',c.unit_minor,'enabled',c.enabled,'price_min',c.price_min,'price_max',c.price_max));
  lo:=case when c.enabled and c.unit_minor is not null then c.unit_minor/100.0 else c.price_min end;hi:=case when c.enabled and c.unit_minor is not null then lo else coalesce(c.price_max,c.price_min) end;open_price:=(not c.enabled or c.unit_minor is null) and c.price_max is null;if c.kind='month' then monthly_min:=monthly_min+lo*q;monthly_max:=monthly_max+hi*q;monthly_open:=monthly_open or open_price;else usage_min:=usage_min+lo*q;usage_max:=usage_max+hi*q;usage_open:=usage_open or open_price;end if;
  ready:=ready and c.enabled and c.unit_minor is not null;exact_total:=exact_total+coalesce(c.unit_minor,0)*q;
 end loop;
 if exact_total>100000000000 then raise exception 'Сумма превышает допустимый предел';end if;
 return jsonb_build_object('lines',rows,'monthly_min',monthly_min,'monthly_max',monthly_max,'monthly_open',monthly_open,'usage_min',usage_min,'usage_max',usage_max,'usage_open',usage_open,'ready',ready and jsonb_array_length(rows)>0,'amount_minor',case when ready and jsonb_array_length(rows)>0 then exact_total end);
end$function$
;

CREATE OR REPLACE FUNCTION hochu_kindness_private.api(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();v_w hochu_kindness_private.wishes%rowtype;v_o hochu_kindness_private.offers%rowtype;v_r hochu_kindness_private.reports%rowtype;i uuid;n text;off integer:=coalesce((p_data->>'offset')::integer,0);m text:=coalesce(p_data->>'mode','open');result jsonb;
begin
 if a is null or not public.hochu_account_active_v10() then raise exception 'Войдите в активный аккаунт' using errcode='42501';end if;
 if off<0 or off>10000 then raise exception 'Некорректная страница';end if;
 if p_action='profile' then
  i:=(p_data->>'user_id')::uuid;if hochu_workspace_private.blocked(a,i) or exists(select 1 from public.hochu_suspensions where user_id=i) then raise exception 'Профиль недоступен' using errcode='42501';end if;
  select jsonb_build_object('id',p.id,'name',p.display_name,'city',p.city,'about',p.about,'social_enabled',exists(select 1 from hochu_social_private.settings s where s.user_id=p.id and s.enabled),'helped',(select count(*) from hochu_kindness_private.wishes where helper_id=p.id and status='completed' and not hidden),'received',(select count(*) from hochu_kindness_private.wishes where author_id=p.id and status='completed' and not hidden)) into result from public.profiles p where p.id=i;
  if result is null then raise exception 'Профиль недоступен';end if;return result;
 elsif p_action='feed' then
  if m not in ('open','completed','mine','helping') then raise exception 'Неизвестный фильтр';end if;
  return coalesce((select jsonb_agg(x) from(select fw.id,fw.author_id,p.display_name as author_name,fw.title,fw.body,fw.city,fw.category,fw.status,fw.created_at,0 as price,(select count(*) from hochu_kindness_private.offers where wish_id=fw.id and status<>'withdrawn') as helpers from hochu_kindness_private.wishes fw join public.profiles p on p.id=fw.author_id where not fw.hidden and not hochu_workspace_private.blocked(a,fw.author_id) and not exists(select 1 from public.hochu_suspensions where user_id=fw.author_id) and case m when 'mine' then fw.author_id=a when 'helping' then fw.helper_id=a or exists(select 1 from hochu_kindness_private.offers where wish_id=fw.id and helper_id=a and status<>'withdrawn') else fw.status=m end and (coalesce(p_data->>'city','')='' or lower(fw.city)=lower(p_data->>'city')) and (coalesce(p_data->>'category','')='' or fw.category=p_data->>'category' or (select parent from hochu_workspace_private.category_map where category=fw.category)=p_data->>'category') and (coalesce(p_data->>'q','')='' or fw.title ilike '%'||left(p_data->>'q',100)||'%' or fw.body ilike '%'||left(p_data->>'q',100)||'%') order by fw.created_at desc limit 20 offset off)x),'[]'::jsonb);
 elsif p_action='create' then
  if not exists(select 1 from hochu_workspace_private.category_map where category=p_data->>'category') then raise exception 'Выберите категорию';end if;
  perform pg_advisory_xact_lock(hashtextextended(a::text||':kindness',0));
  if (select count(*) from hochu_kindness_private.wishes where author_id=a and created_at>now()-interval '7 days')>=5 then raise exception 'До 5 добрых желаний за неделю';end if;
  if coalesce((p_data->>'consent')::boolean,false) is not true then raise exception 'Подтвердите бесплатный и публичный характер желания';end if;
  insert into hochu_kindness_private.wishes(author_id,title,body,category,city) values(a,btrim(p_data->>'title'),btrim(p_data->>'body'),p_data->>'category',btrim(p_data->>'city')) returning id into i;
  insert into hochu_kindness_private.events(wish_id,actor_id,kind) values(i,a,'created');return to_jsonb(i);
 elsif p_action in ('queue','review') then
  if not public.hochu_is_admin() then raise exception 'Доступ модератору' using errcode='42501';end if;
  if p_action='queue' then return coalesce((select jsonb_agg(x) from(select qr.id,qr.wish_id,qr.reason,qw.title,qw.body from hochu_kindness_private.reports qr join hochu_kindness_private.wishes qw on qw.id=qr.wish_id where qr.status='new' order by qr.created_at limit 100)x),'[]'::jsonb);end if;
  select * into v_r from hochu_kindness_private.reports where id=(p_data->>'id')::uuid for update;
  select * into v_w from hochu_kindness_private.wishes where id=v_r.wish_id for update;
  if v_r.id is null or v_r.status<>'new' or v_r.reporter_id=a or v_w.author_id=a or v_w.helper_id=a then raise exception 'Нужна независимая проверка';end if;
  n:=btrim(coalesce(p_data->>'note',''));if char_length(n) not between 10 and 500 then raise exception 'Укажите основание';end if;
  if coalesce((p_data->>'hide')::boolean,false) then update hochu_kindness_private.wishes set hidden=true,updated_at=clock_timestamp() where id=v_w.id;end if;
  update hochu_kindness_private.reports set status=case when coalesce((p_data->>'hide')::boolean,false) then 'hidden' else 'dismissed' end,reviewer_id=a,note=n where id=v_r.id;return '{}'::jsonb;
 end if;
 i:=(p_data->>'id')::uuid;select * into v_w from hochu_kindness_private.wishes where id=i for update;
 if v_w.id is null or hochu_workspace_private.blocked(a,v_w.author_id) or exists(select 1 from public.hochu_suspensions where user_id=v_w.author_id) or (v_w.hidden and a<>v_w.author_id and a is distinct from v_w.helper_id) then raise exception 'Желание недоступно' using errcode='42501';end if;
 if p_action='get' then
  return jsonb_build_object('wish',to_jsonb(v_w)||jsonb_build_object('price',0,'author_name',(select display_name from public.profiles where id=v_w.author_id),'helper_name',(select display_name from public.profiles where id=v_w.helper_id)),
   'offers',coalesce((select jsonb_agg(x) from(select fo.id,fo.helper_id,fo.body,fo.status,p.display_name as name from hochu_kindness_private.offers fo join public.profiles p on p.id=fo.helper_id where fo.wish_id=v_w.id and (v_w.author_id=a or fo.helper_id=a) and not hochu_workspace_private.blocked(a,fo.helper_id) and not exists(select 1 from public.hochu_suspensions where user_id=fo.helper_id) order by fo.created_at)x),'[]'::jsonb),
   'events',case when a=v_w.author_id or a=v_w.helper_id then coalesce((select jsonb_agg(x) from(select kind,note,created_at from hochu_kindness_private.events where wish_id=v_w.id order by created_at)x),'[]'::jsonb) else '[]'::jsonb end);
 elsif p_action='report' then
  if (select count(*) from hochu_kindness_private.reports where reporter_id=a and created_at>now()-interval '24 hours')>=10 then raise exception 'До 10 жалоб в сутки';end if;
  insert into hochu_kindness_private.reports(wish_id,reporter_id,reason) values(v_w.id,a,btrim(p_data->>'reason')) on conflict(wish_id,reporter_id) do nothing;return '{}'::jsonb;
 end if;
 if v_w.hidden then raise exception 'Желание скрыто модератором';end if;
 if p_action='offer' then
  if v_w.status<>'open' or v_w.author_id=a then raise exception 'Помощь сейчас недоступна';end if;
  perform pg_advisory_xact_lock(hashtextextended(a::text||':kindness-offer',0));
  if (select count(*) from hochu_kindness_private.events where actor_id=a and kind='offered' and created_at>now()-interval '24 hours')>=10 then raise exception 'До 10 предложений помощи в сутки';end if;
  insert into hochu_kindness_private.offers(wish_id,helper_id,body) values(v_w.id,a,btrim(p_data->>'body')) on conflict(wish_id,helper_id) do update set body=excluded.body,status='proposed';
  insert into hochu_kindness_private.events(wish_id,actor_id,kind) values(v_w.id,a,'offered');
  insert into public.notifications(recipient_id,title,body) values(v_w.author_id,'Добрые дела · предложена помощь','Кто-то готов бесплатно исполнить ваше желание. Откройте «Добрые дела → Мои».');return '{}'::jsonb;
 elsif p_action='withdraw' then
  update hochu_kindness_private.offers set status='withdrawn' where wish_id=v_w.id and helper_id=a and status='proposed';if not found then raise exception 'Отозвать можно своё невыбранное предложение';end if;return '{}'::jsonb;
 elsif p_action='choose' then
  if v_w.author_id<>a or v_w.status<>'open' then raise exception 'Выбор доступен автору открытого желания' using errcode='42501';end if;
  select * into v_o from hochu_kindness_private.offers where id=(p_data->>'offer_id')::uuid and wish_id=v_w.id and status='proposed';
  if v_o.id is null or hochu_workspace_private.blocked(a,v_o.helper_id) or exists(select 1 from public.hochu_suspensions where user_id=v_o.helper_id) then raise exception 'Помощник недоступен';end if;
  update hochu_kindness_private.wishes set helper_id=v_o.helper_id,status='matched',updated_at=clock_timestamp() where id=v_w.id;
  update hochu_kindness_private.offers set status='chosen' where id=v_o.id;
  insert into public.notifications(recipient_id,title,body) values(v_o.helper_id,'Добрые дела · вас выбрали','Автор выбрал вашу бесплатную помощь. Согласуйте детали в личном чате.');n:='matched';
 elsif p_action='ready' then
  if a is distinct from v_w.helper_id or v_w.status<>'matched' then raise exception 'Отметить готовность может выбранный помощник' using errcode='42501';end if;
  update hochu_kindness_private.wishes set status='ready',updated_at=clock_timestamp() where id=v_w.id;n:='ready';
  insert into public.notifications(recipient_id,title,body) values(v_w.author_id,'Добрые дела · помощь готова','Подтвердите исполнение, только когда действительно получили помощь.');
 elsif p_action='complete' then
  if a<>v_w.author_id or v_w.status<>'ready' then raise exception 'Получение подтверждает автор после готовности' using errcode='42501';end if;
  update hochu_kindness_private.wishes set status='completed',updated_at=clock_timestamp() where id=v_w.id;n:='completed';
  insert into public.notifications(recipient_id,title,body) values(v_w.helper_id,'Спасибо за доброе дело!','Автор подтвердил исполнение желания.');
 elsif p_action in ('cancel','release') then
  if v_w.status not in ('open','matched','ready') or (p_action='cancel' and a<>v_w.author_id) or (p_action='release' and a is distinct from v_w.helper_id) then raise exception 'Действие недоступно' using errcode='42501';end if;
  n:=btrim(coalesce(p_data->>'reason',''));if char_length(n) not between 10 and 500 then raise exception 'Укажите причину — 10–500 символов';end if;
  insert into hochu_kindness_private.events(wish_id,actor_id,kind,note) values(v_w.id,a,p_action,n);
  if p_action='release' then update hochu_kindness_private.offers set status='withdrawn' where wish_id=v_w.id and helper_id=a;
   update hochu_kindness_private.wishes set status='open',helper_id=null,updated_at=clock_timestamp() where id=v_w.id;
  else update hochu_kindness_private.wishes set status='cancelled',updated_at=clock_timestamp() where id=v_w.id;end if;return '{}'::jsonb;
 else raise exception 'Неизвестное действие';end if;
 insert into hochu_kindness_private.events(wish_id,actor_id,kind) values(v_w.id,a,n);return '{}'::jsonb;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_lifetime_private.expire_due(p_request_ids uuid[] DEFAULT NULL::uuid[], p_now timestamp with time zone DEFAULT clock_timestamp(), p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r record; processed integer:=0;
begin
 if p_now is null or p_limit is null or p_limit<1 or p_limit>500 then raise exception 'Некорректные параметры обработки';end if;
 if not pg_try_advisory_xact_lock(hashtextextended('hochu-request-expiry-v248',0)) then return jsonb_build_object('expired',0,'busy',true);end if;
 for r in select q.* from public.requests q where q.status='open' and q.expires_at<=p_now and (p_request_ids is null or q.id=any(p_request_ids))
  and not exists(select 1 from public.deals d where d.request_id=q.id) order by q.expires_at,q.id limit p_limit for update of q skip locked
 loop
  update public.requests set status='closed',expired_at=p_now where id=r.id;
  if not r.is_hidden and not exists(select 1 from public.hochu_suspensions where user_id=r.buyer_id) then
   insert into public.notifications(recipient_id,request_id,title,body,request_event,created_at) values(r.buyer_id,r.id,'Срок желания истёк','Вы всё ещё ищете «'||left(r.title,80)||'»? Подтвердите актуальность, чтобы снова принимать предложения.','request_expired',p_now);
  end if;
  processed:=processed+1;
 end loop;
 return jsonb_build_object('expired',processed,'busy',false);
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_lifetime_private.guard_auction()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare expiry timestamptz;
begin
 select expires_at into expiry from public.requests where id=new.request_id for update;
 if expiry is not null and new.ends_at>expiry then raise exception 'Сначала продлите актуальность: торги не могут длиться дольше желания';end if;
 return new;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_lifetime_private.guard_deal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare expiry timestamptz;
begin
 if auth.uid() is null then raise exception 'Требуется авторизация' using errcode='42501';end if;
 select expires_at into expiry from public.requests where id=new.request_id for update;
 if expiry is not null and expiry<=clock_timestamp() then raise exception 'Подтвердите актуальность перед выбором продавца' using errcode='42501';end if;
 return new;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_lifetime_private.guard_offer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare expiry timestamptz;
begin
 if auth.uid() is null or new.seller_id is distinct from auth.uid() then raise exception 'Требуется аккаунт продавца' using errcode='42501';end if;
 select expires_at into expiry from public.requests where id=new.request_id for update;
 if expiry is not null and expiry<=clock_timestamp() then raise exception 'Срок актуальности желания истёк' using errcode='42501';end if;
 return new;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_lifetime_private.guard_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare moment timestamptz:=clock_timestamp();
begin
 if tg_op='INSERT' then
  if new.valid_for_days is null or new.valid_for_days not in (7,14,30,90) then raise exception 'Срок актуальности: 7, 14, 30 или 90 дней';end if;
  new.expires_at:=moment+new.valid_for_days*interval '1 day';new.last_confirmed_at:=moment;new.expired_at:=null;
 else
  if current_user in ('anon','authenticated') and row(new.valid_for_days,new.expires_at,new.last_confirmed_at,new.expired_at) is distinct from row(old.valid_for_days,old.expires_at,old.last_confirmed_at,old.expired_at) then
   raise exception 'Срок меняется через подтверждение актуальности' using errcode='42501';
  end if;
  if new.status='open' and old.status='closed' then
   if current_user in ('anon','authenticated') and (auth.uid() is distinct from old.buyer_id or not public.hochu_account_active_v10()) then raise exception 'Требуется активный аккаунт владельца' using errcode='42501';end if;
   if exists(select 1 from public.deals where request_id=old.id) then raise exception 'Продавец уже выбран';end if;
   new.expires_at:=greatest(coalesce(new.expires_at,moment),moment+new.valid_for_days*interval '1 day');new.last_confirmed_at:=moment;new.expired_at:=null;
  end if;
  if new.status='open' and new.expires_at is not null and new.expires_at<=moment and row(new.title,new.description,new.category,new.city,new.budget,new.image_paths) is distinct from row(old.title,old.description,old.category,old.city,old.budget,old.image_paths) then raise exception 'Сначала подтвердите актуальность желания';end if;
 end if;
 return new;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_lifetime_private.renew(p_request_id uuid, p_days integer, p_expected_revision bigint)
 RETURNS public.requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.requests%rowtype; moment timestamptz:=clock_timestamp(); finish timestamptz;
begin
 if auth.uid() is null or not public.hochu_account_active_v10() then raise exception 'Требуется активный аккаунт' using errcode='42501';end if;
 if p_days is null or p_days not in (7,14,30,90) then raise exception 'Выберите 7, 14, 30 или 90 дней';end if;
 select * into r from public.requests where id=p_request_id for update;
 if not found or r.buyer_id is distinct from auth.uid() or r.is_hidden then raise exception 'Можно подтвердить только своё доступное желание' using errcode='42501';end if;
 if exists(select 1 from public.deals where request_id=r.id) then raise exception 'Для желания уже выбран продавец';end if;
 if r.status<>'open' and r.expired_at is null then raise exception 'Желание закрыто владельцем. Сначала откройте его снова';end if;
 if r.revision is distinct from p_expected_revision then raise exception 'Желание изменилось. Обновите страницу' using errcode='40001';end if;
 select ends_at into finish from hochu_auction_private.auctions where request_id=r.id;
 update public.requests set valid_for_days=p_days,expires_at=greatest(coalesce(r.expires_at,moment),moment+p_days*interval '1 day',finish),last_confirmed_at=moment,expired_at=null,status='open' where id=r.id returning * into r;
 return r;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_questions_private.answer_question(p_question_id uuid, p_answer text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare q hochu_questions_private.questions%rowtype;r public.requests%rowtype;actor uuid:=auth.uid();answer_body text:=btrim(p_answer);req uuid;
begin
 if actor is null or not public.hochu_account_active_v10() then raise exception 'Войдите в активный аккаунт' using errcode='42501';end if;
 if answer_body is null or char_length(answer_body)<2 or char_length(answer_body)>1500 then raise exception 'Ответ — от 2 до 1500 символов';end if;
 select request_id into req from hochu_questions_private.questions where id=p_question_id;
 select * into r from public.requests where id=req for update;
 if not found or r.buyer_id<>actor or r.status<>'open' or r.is_hidden or (r.expires_at is not null and r.expires_at<=clock_timestamp()) or exists(select 1 from public.deals where request_id=r.id) then raise exception 'Ответить может владелец активного желания' using errcode='42501';end if;
 select * into q from hochu_questions_private.questions where id=p_question_id for update;
 if q.is_hidden then raise exception 'Вопрос скрыт';end if;
 if q.answer is not null then raise exception 'Ответ уже опубликован. Обновите вопросы' using errcode='40001';end if;
 update hochu_questions_private.questions set answer=answer_body,answered_at=clock_timestamp(),answered_by=actor where id=q.id;
 if not exists(select 1 from public.hochu_suspensions where user_id=q.author_id) then
  insert into public.notifications(recipient_id,request_id,question_id,qa_event,title,body) values(q.author_id,r.id,q.id,'question_answered','Покупатель ответил на вопрос','Ответ опубликован в желании «'||left(r.title,80)||'».');
 end if;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_questions_private.ask(p_request_id uuid, p_body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.requests%rowtype;actor uuid:=auth.uid();body text:=btrim(p_body);key text;question uuid;hidden boolean;
begin
 if actor is null or not public.hochu_account_active_v10() then raise exception 'Войдите в активный аккаунт' using errcode='42501';end if;
 if body is null or char_length(body)<5 or char_length(body)>500 then raise exception 'Вопрос — от 5 до 500 символов';end if;
 select * into r from public.requests where id=p_request_id for update;
 if not found or r.buyer_id=actor or r.status<>'open' or r.is_hidden or (r.expires_at is not null and r.expires_at<=clock_timestamp()) or exists(select 1 from public.deals where request_id=r.id) then raise exception 'Новые вопросы к этому желанию недоступны' using errcode='42501';end if;
 key:=lower(regexp_replace(body,'[[:space:]]+',' ','g'));
 select id,is_hidden into question,hidden from hochu_questions_private.questions where request_id=r.id and author_id=actor and question_key=key;
 if found then if hidden then raise exception 'Этот вопрос уже был отправлен и скрыт';end if;return question;end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text||':questions',0));
 if (select count(*) from hochu_questions_private.questions where author_id=actor and created_at>clock_timestamp()-interval '24 hours')>=20 then raise exception 'Не более 20 вопросов за сутки';end if;
 if (select count(*) from hochu_questions_private.questions where author_id=actor and request_id=r.id)>=3 then raise exception 'До трёх вопросов от одного продавца к желанию';end if;
 if (select count(*) from hochu_questions_private.questions where request_id=r.id)>=100 then raise exception 'Лимит вопросов к этому желанию достигнут';end if;
 insert into hochu_questions_private.questions(request_id,author_id,body,question_key) values(r.id,actor,body,key) returning id into question;
 insert into public.notifications(recipient_id,request_id,question_id,qa_event,title,body) values(r.buyer_id,r.id,question,'question_asked','Новый вопрос к желанию','Продавец уточнил условия желания «'||left(r.title,80)||'».');
 return question;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_questions_private.can_view(p_request_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.requests r where r.id=p_request_id and
  (public.hochu_is_admin() or r.buyer_id=auth.uid() or
   (not r.is_hidden and ((r.status='open' and (r.expires_at is null or r.expires_at>statement_timestamp()))
    or exists(select 1 from public.offers o where o.request_id=r.id and o.seller_id=auth.uid())
    or exists(select 1 from hochu_questions_private.questions q where q.request_id=r.id and q.author_id=auth.uid())))));
$function$
;

CREATE OR REPLACE FUNCTION hochu_questions_private.hide_question(p_question_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare q hochu_questions_private.questions%rowtype;r public.requests%rowtype;actor uuid:=auth.uid();req uuid;
begin
 if actor is null then raise exception 'Войдите в аккаунт' using errcode='42501';end if;
 select request_id into req from hochu_questions_private.questions where id=p_question_id;
 select * into r from public.requests where id=req for update;
 select * into q from hochu_questions_private.questions where id=p_question_id for update;
 if not found or not(actor=q.author_id or actor=r.buyer_id or public.hochu_is_admin()) then raise exception 'Скрыть этот вопрос нельзя' using errcode='42501';end if;
 update hochu_questions_private.questions set is_hidden=true,hidden_at=coalesce(hidden_at,clock_timestamp()),hidden_by=coalesce(hidden_by,actor) where id=q.id;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_questions_private.list_questions(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid();r public.requests%rowtype;active boolean;admin boolean;result jsonb;
begin
 if not hochu_questions_private.can_view(p_request_id) then raise exception 'Вопросы этого желания недоступны' using errcode='42501';end if;
 select * into r from public.requests where id=p_request_id;
 admin:=public.hochu_is_admin();active:=r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>statement_timestamp()) and not exists(select 1 from public.deals where request_id=r.id);
 select jsonb_build_object('request_id',r.id,'is_owner',coalesce(r.buyer_id=actor,false),'can_ask',actor is not null and actor<>r.buyer_id and active and public.hochu_account_active_v10(),
 'read_only',not active,'items',coalesce(jsonb_agg(jsonb_build_object('id',q.id,'body',q.body,'answer',q.answer,'created_at',q.created_at,'answered_at',q.answered_at,
  'is_hidden',q.is_hidden,'is_own',coalesce(q.author_id=actor,false),'can_answer',active and not q.is_hidden and q.answer is null and r.buyer_id=actor and public.hochu_account_active_v10(),
  'can_hide',not q.is_hidden and actor is not null and (actor=q.author_id or actor=r.buyer_id or admin),
  'can_report',not q.is_hidden and actor is not null and actor<>q.author_id and public.hochu_account_active_v10() and not exists(select 1 from hochu_questions_private.reports rp where rp.question_id=q.id and rp.reporter_id=actor)
 ) order by q.created_at,q.id),'[]'::jsonb)) into result from hochu_questions_private.questions q
 where q.request_id=r.id and (not q.is_hidden or q.author_id=actor or r.buyer_id=actor or admin);
 return result;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_questions_private.report_question(p_question_id uuid, p_reason text, p_details text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare q hochu_questions_private.questions%rowtype;actor uuid:=auth.uid();req uuid;report uuid;
begin
 if actor is null or not public.hochu_account_active_v10() then raise exception 'Войдите в активный аккаунт' using errcode='42501';end if;
 if p_reason is null or p_reason not in ('Спам','Оскорбления','Личные данные','Другое') or char_length(coalesce(p_details,''))>500 then raise exception 'Проверьте причину жалобы';end if;
 select request_id into req from hochu_questions_private.questions where id=p_question_id;
 perform 1 from public.requests where id=req for update;
 if not hochu_questions_private.can_view(req) then raise exception 'Вопрос недоступен' using errcode='42501';end if;
 select * into q from hochu_questions_private.questions where id=p_question_id;
 if q.author_id=actor or q.is_hidden then raise exception 'Жалоба на этот вопрос недоступна';end if;
 select id into report from hochu_questions_private.reports where question_id=q.id and reporter_id=actor;if found then return report;end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text||':question_reports',0));
 if (select count(*) from hochu_questions_private.reports where reporter_id=actor and created_at>clock_timestamp()-interval '24 hours')>=20 then raise exception 'Не более 20 жалоб за сутки';end if;
 insert into hochu_questions_private.reports(question_id,reporter_id,reason,details) values(q.id,actor,p_reason,btrim(coalesce(p_details,''))) returning id into report;return report;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_questions_private.report_queue(p_status text, p_offset integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if auth.uid() is null or not public.hochu_is_admin() or not public.hochu_account_active_v10() then raise exception 'Доступ только модератору' using errcode='42501';end if;
 if p_status is null or p_status not in ('new','hidden','dismissed') or p_offset is null or p_offset<0 or p_offset>100000 then raise exception 'Некорректный фильтр';end if;
 with filtered as(select rp.id,rp.question_id,rp.reason,rp.details,rp.status,rp.created_at,rp.reviewed_at,q.request_id,q.body,q.answer,q.is_hidden,r.title from hochu_questions_private.reports rp join hochu_questions_private.questions q on q.id=rp.question_id join public.requests r on r.id=q.request_id where rp.status=p_status),page as(select * from filtered order by created_at,id limit 30 offset p_offset)
 select jsonb_build_object('total',(select count(*) from filtered),'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;return result;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_questions_private.review_report(p_report_id uuid, p_action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare req uuid;question uuid;rp hochu_questions_private.reports%rowtype;
begin
 if auth.uid() is null or not public.hochu_is_admin() or not public.hochu_account_active_v10() then raise exception 'Доступ только модератору' using errcode='42501';end if;
 if p_action is null or p_action not in ('hide','dismiss') then raise exception 'Неизвестное действие';end if;
 select q.request_id,q.id into req,question from hochu_questions_private.reports r join hochu_questions_private.questions q on q.id=r.question_id where r.id=p_report_id;
 perform 1 from public.requests where id=req for update;perform 1 from hochu_questions_private.questions where id=question for update;
 select * into rp from hochu_questions_private.reports where id=p_report_id for update;
 if not found or rp.status<>'new' then raise exception 'Жалоба уже рассмотрена или недоступна';end if;
 if p_action='hide' then update hochu_questions_private.questions set is_hidden=true,hidden_at=coalesce(hidden_at,clock_timestamp()),hidden_by=coalesce(hidden_by,auth.uid()) where id=question;end if;
 update hochu_questions_private.reports set status=case when p_action='hide' then 'hidden' else 'dismissed' end,reviewed_at=clock_timestamp(),reviewed_by=auth.uid() where id=rp.id;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_saved_seller_private.guard_save()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or new.user_id is distinct from auth.uid() or not public.hochu_account_active_v10() then
  raise exception 'Сохранять продавцов можно только в своём активном аккаунте' using errcode='42501';
 end if;
 if new.user_id=new.seller_id then raise exception 'Свой профиль сохранять не нужно' using errcode='23514';end if;
 -- Match the public reputation eligibility gate: an actual seller with a profile.
 if not exists(select 1 from public.profiles where id=new.seller_id)
  or not exists(select 1 from public.offers where seller_id=new.seller_id)
  or exists(select 1 from public.hochu_suspensions where user_id=new.seller_id) then
  raise exception 'Профиль продавца недоступен' using errcode='P0002';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(new.user_id::text||':saved_sellers',0));
 if not exists(select 1 from public.saved_sellers where user_id=new.user_id and seller_id=new.seller_id)
 and (select count(*) from public.saved_sellers where user_id=new.user_id)>=200 then
  raise exception 'Можно сохранить до 200 продавцов' using errcode='23514';
 end if;
 new.created_at:=clock_timestamp();return new;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_saved_seller_private.mine()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null then raise exception 'Требуется авторизация' using errcode='42501';end if;
 with mine as materialized (
  select s.seller_id,s.created_at,p.display_name,p.city,p.avatar_path,p.seller_type,
   exists(select 1 from public.offers o where o.seller_id=s.seller_id)
    and not exists(select 1 from public.hochu_suspensions b where b.user_id=s.seller_id) available
  from public.saved_sellers s join public.profiles p on p.id=s.seller_id where s.user_id=actor
 ), completed as (
  select d.seller_id,count(*) amount from public.deals d join mine m on m.seller_id=d.seller_id where d.status='completed' group by d.seller_id
 ), ratings as (
  select sr.seller_id,count(*) amount,round(avg(sr.rating)::numeric,1) average
  from public.seller_reviews sr join public.deals d on d.id=sr.deal_id and d.seller_id=sr.seller_id and d.status='completed'
   join mine m on m.seller_id=sr.seller_id where sr.rating between 1 and 5 group by sr.seller_id
 )
 select jsonb_build_object('total',count(*),'server_now',statement_timestamp(),'items',coalesce(jsonb_agg(jsonb_build_object(
  'seller_id',m.seller_id,'saved_at',m.created_at,'available',m.available,
  'display_name',case when m.available then m.display_name end,'city',case when m.available then m.city end,
  'avatar_path',case when m.available then m.avatar_path end,'seller_type',case when m.available then m.seller_type end,
  'review_count',case when m.available then coalesce(r.amount,0) end,'average_rating',case when m.available then r.average end,
  'completed_deals',case when m.available then coalesce(c.amount,0) end,
  'business_verified',m.available and m.seller_type='business' and exists(select 1 from public.hochu_business_verifications_v181 v where v.seller_id=m.seller_id and v.status='verified')
 ) order by m.created_at desc,m.seller_id),'[]'::jsonb)) into result
 from mine m left join completed c on c.seller_id=m.seller_id left join ratings r on r.seller_id=m.seller_id;
 return result;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_search_private.guard_saved_search()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,242));
 if (select count(*) from public.saved_searches where user_id=new.user_id)>=20 then
  raise exception 'Можно сохранить до 20 поисков' using errcode='23514';
 end if;
 new.created_at:=clock_timestamp();
 return new;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_search_private.matches(s public.saved_searches, r public.requests)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare actual_brand text; actual_model text; full_text text; k text;
begin
 if r.status<>'open' or r.is_hidden or r.buyer_id=s.user_id then return false;end if;
 if s.category<>'' and not(r.category=any(s.categories)) then return false;end if;
 if s.city<>'' and strpos(hochu_search_private.words(r.city),hochu_search_private.words(s.city))=0 then return false;end if;
 if (s.min_budget is not null and r.budget<s.min_budget) or (s.max_budget is not null and r.budget>s.max_budget) then return false;end if;
 full_text:=hochu_search_private.words(r.title||' '||r.description||' '||r.city||' '||r.category);
 if s.query<>'' and strpos(full_text,hochu_search_private.words(s.query))=0 then
  actual_brand:=substring(r.description from '(?n)^Бренд / марка:[ \t]*([^\r\n]+)');
  if actual_brand is not null then
   if not(hochu_search_private.words(actual_brand)=any(s.query_keys)) then return false;end if;
  elsif not exists(select 1 from unnest(s.query_keys) a where strpos(' '||full_text||' ',' '||a||' ')>0) then return false;end if;
 end if;
 if s.brand<>'' then
  actual_brand:=substring(r.description from '(?n)^Бренд / марка:[ \t]*([^\r\n]+)');
  if actual_brand is not null then
   if not(hochu_search_private.words(actual_brand)=any(s.brand_keys)) then return false;end if;
  elsif not exists(select 1 from unnest(s.brand_keys) a where strpos(' '||full_text||' ',' '||a||' ')>0) then return false;end if;
 end if;
 if s.model<>'' then
  actual_model:=substring(r.description from '(?n)^Модель:[ \t]*([^\r\n]+)');
  if actual_model is not null then
   k:=hochu_search_private.model_key(actual_model);
   if not(k=any(s.model_keys)) and not exists(select 1 from unnest(s.brand_keys) b cross join unnest(s.model_keys) m where k=hochu_search_private.model_key(b)||m) then return false;end if;
  elsif not exists(select 1 from unnest(s.model_keys) m where strpos(hochu_search_private.model_key(r.title||' '||r.description),m)>0) then return false;end if;
 end if;
 return true;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_search_private.model_key(value text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select regexp_replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(coalesce(value,'')),'цивик','civic'),'ё','е'),'галакси','galaxy'),'айфон','iphone'),'редми','redmi'),'поко','poco'),'камри','camry'),'королла','corolla'),'гранта','granta'),'солярис','solaris'),'лансер','lancer'),'+','plus'),'[^[:alnum:]]','','g');
$function$
;

CREATE OR REPLACE FUNCTION hochu_search_private.notify_saved_searches()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null then return new;end if;
 -- No client-callable privileged RPC: this function is only invoked by the request trigger.
 if new.status<>'open' or new.is_hidden then return new;end if;
 with recipients as (
  select distinct s.user_id from public.saved_searches s
  where s.enabled and (s.category='' or s.categories @> array[new.category])
   and s.created_at<=new.created_at and hochu_search_private.matches(s,new)
 ), fresh as (
  insert into hochu_search_private.notified_requests(user_id,request_id)
  select user_id,new.id from recipients on conflict do nothing returning user_id
 )
 insert into public.notifications(recipient_id,request_id,title,body)
 select f.user_id,new.id,'Совпадение с сохранённым поиском',
  'Новый запрос: «'||left(new.title,80)||'», '||left(new.city,70)
 from fresh f where not exists(select 1 from public.notifications n where n.recipient_id=f.user_id and n.request_id=new.id);
 return new;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_search_private.words(value text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select btrim(regexp_replace(replace(lower(coalesce(value,'')),'ё','е'),'[^[:alnum:]]+',' ','g'));
$function$
;

CREATE OR REPLACE FUNCTION hochu_service_private.api(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid();v_staff boolean:=coalesce(public.hochu_is_admin() and public.hochu_account_active_v10(),false);v_id uuid;v_chat uuid;v_message uuid;v_ticket hochu_service_private.tickets%rowtype;v_file hochu_service_private.chat_files%rowtype;v_path text;v_mime text;v_name text;v_body text;v_status text;v_size bigint;v_meta jsonb;v_offset integer:=coalesce((p_data->>'offset')::integer,0);
begin
 if v_actor is null then raise exception 'Войдите в аккаунт' using errcode='42501';end if;
 if v_offset<0 or v_offset>100000 then raise exception 'Некорректная страница';end if;
 if p_action='ticket_create' then
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text||':support',0));
  v_id:=coalesce(nullif(p_data->>'id','')::uuid,gen_random_uuid());select * into v_ticket from hochu_service_private.tickets where id=v_id;if found then if v_ticket.owner_id<>v_actor then raise exception 'Обращение недоступно' using errcode='42501';end if;return jsonb_build_object('id',v_ticket.id,'number',v_ticket.number);end if;
  if (select count(*) from hochu_service_private.tickets where owner_id=v_actor and created_at>now()-interval '24 hours')>=5 then raise exception 'До 5 обращений за сутки';end if;
  insert into hochu_service_private.tickets(id,owner_id,subject,category) values(v_id,v_actor,btrim(p_data->>'subject'),p_data->>'category') returning * into v_ticket;
  insert into hochu_service_private.replies(ticket_id,author_id,body) values(v_ticket.id,v_actor,btrim(p_data->>'body'));
  insert into hochu_service_private.ticket_events(ticket_id,actor_id,status) values(v_ticket.id,v_actor,'new');
  insert into public.notifications(recipient_id,title,body) select x.user_id,'Поддержка · новое обращение','Обращение №'||v_ticket.number||'. Откройте очередь поддержки.' from (select user_id from public.hochu_admins where user_id<>v_actor and not exists(select 1 from public.hochu_suspensions where user_id=hochu_admins.user_id) limit 20)x;
  return jsonb_build_object('id',v_ticket.id,'number',v_ticket.number);
 elsif p_action in ('tickets','support_queue') then
  if p_action='support_queue' and not v_staff then raise exception 'Доступ сотруднику поддержки' using errcode='42501';end if;
  return jsonb_build_object('items',coalesce((select jsonb_agg(x) from(select t.id,t.number,t.subject,t.category,t.status,t.created_at,t.updated_at from hochu_service_private.tickets t where (p_action='support_queue' or t.owner_id=v_actor) and (coalesce(p_data->>'status','')='' or t.status=p_data->>'status') order by t.updated_at desc,t.id limit 30 offset v_offset)x),'[]'::jsonb),'staff',v_staff);
 elsif p_action in ('ticket_get','ticket_reply','ticket_status') then
  select * into v_ticket from hochu_service_private.tickets where id=(p_data->>'id')::uuid for update;
  if v_ticket.id is null or (v_ticket.owner_id<>v_actor and not v_staff) then raise exception 'Обращение недоступно' using errcode='42501';end if;
  if p_action='ticket_get' then return jsonb_build_object('ticket',to_jsonb(v_ticket),'staff',v_staff and v_ticket.owner_id<>v_actor,'replies',coalesce((select jsonb_agg(x) from(select r.id,r.body,r.staff,r.created_at from hochu_service_private.replies r where r.ticket_id=v_ticket.id order by r.created_at,r.id)x),'[]'::jsonb),'events',coalesce((select jsonb_agg(x) from(select e.status,e.created_at from hochu_service_private.ticket_events e where e.ticket_id=v_ticket.id order by e.created_at,e.id)x),'[]'::jsonb));end if;
  if p_action='ticket_reply' then
   if v_ticket.status='closed' then raise exception 'Сначала откройте обращение снова';end if;
   perform pg_advisory_xact_lock(hashtextextended(v_actor::text||':support-reply',0));
   if (select count(*) from hochu_service_private.replies where author_id=v_actor and created_at>now()-interval '24 hours')>=50 then raise exception 'До 50 сообщений поддержке за сутки';end if;
   insert into hochu_service_private.replies(ticket_id,author_id,staff,body) values(v_ticket.id,v_actor,v_staff and v_ticket.owner_id<>v_actor,btrim(p_data->>'body'));
   v_status:=case when v_ticket.owner_id=v_actor then 'in_progress' else 'waiting' end;
   if v_ticket.owner_id<>v_actor then insert into public.notifications(recipient_id,title,body) values(v_ticket.owner_id,'Поддержка · ответ по №'||v_ticket.number,'Откройте поддержку в профиле, чтобы прочитать ответ.');end if;
  else
   v_status:=p_data->>'status';if v_status not in ('new','in_progress','waiting','resolved','closed') or v_status is null then raise exception 'Неизвестный статус';end if;
   if v_ticket.owner_id=v_actor and not ((v_status='closed' and v_ticket.status<>'closed') or (v_status='in_progress' and v_ticket.status in ('closed','resolved'))) then raise exception 'Автор может закрыть или повторно открыть обращение' using errcode='42501';end if;
   if v_ticket.owner_id<>v_actor and v_status<>v_ticket.status then insert into public.notifications(recipient_id,title,body) values(v_ticket.owner_id,'Поддержка · статус №'||v_ticket.number,'Статус вашего обращения изменён. Посмотрите историю в поддержке.');end if;
  end if;
  update hochu_service_private.tickets set status=v_status,updated_at=clock_timestamp() where id=v_ticket.id;
  if v_ticket.status<>v_status then insert into hochu_service_private.ticket_events(ticket_id,actor_id,status) values(v_ticket.id,v_actor,v_status);end if;return '{}'::jsonb;
 elsif p_action in ('chat_files','file_send','file_orphans') then
  if not public.hochu_account_active_v10() then raise exception 'Аккаунт ограничен' using errcode='42501';end if;
  if p_action='file_orphans' then return coalesce((select jsonb_agg(o.name) from storage.objects o where o.bucket_id='hochu-chat-files-v30' and split_part(o.name,'/',1)=v_actor::text and not exists(select 1 from hochu_service_private.chat_files where path=o.name)),'[]'::jsonb);end if;
  v_chat:=(p_data->>'chat_id')::uuid;if not hochu_service_private.chat_access(v_chat) then raise exception 'Диалог недоступен' using errcode='42501';end if;
  if p_action='chat_files' then
   if jsonb_typeof(p_data->'message_ids') is distinct from 'array' or jsonb_array_length(p_data->'message_ids')>500 then raise exception 'До 500 сообщений за запрос';end if;
   return coalesce((select jsonb_agg(x) from(select f.message_id,f.path,f.name,f.mime,f.size from hochu_service_private.chat_files f where f.chat_id=v_chat and f.message_id in(select value::uuid from jsonb_array_elements_text(p_data->'message_ids')))x),'[]'::jsonb);
  end if;
  v_path:=p_data->>'path';v_name:=btrim(p_data->>'name');
  if v_path is null or v_path!~'^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|pdf|txt|docx|xlsx|zip)$' or split_part(v_path,'/',1)<>v_actor::text or split_part(v_path,'/',2)<>v_chat::text then raise exception 'Некорректное вложение' using errcode='42501';end if;
  perform pg_advisory_xact_lock(hashtextextended(v_path,0));
  select * into v_file from hochu_service_private.chat_files where path=v_path and owner_id=v_actor and chat_id=v_chat;
  if v_file.id is not null then return to_jsonb(v_file.message_id);end if;
  select metadata into v_meta from storage.objects where bucket_id='hochu-chat-files-v30' and name=v_path;
  v_size:=(v_meta->>'size')::bigint;v_mime:=lower(v_meta->>'mimetype');
  if v_size is null or v_size not between 1 and 10485760 or v_mime is null or v_mime is distinct from (case split_part(v_path,'.',2) when 'jpg' then 'image/jpeg' when 'png' then 'image/png' when 'webp' then 'image/webp' when 'pdf' then 'application/pdf' when 'txt' then 'text/plain' when 'docx' then 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' when 'xlsx' then 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' when 'zip' then 'application/zip' end) then raise exception 'Файл отсутствует, слишком большой или имеет неподдерживаемый тип';end if;
  if v_name is null or char_length(v_name) not between 1 and 120 or v_name~'[[:cntrl:]/\\]' then raise exception 'Некорректное имя файла';end if;
  v_body:=btrim(coalesce(p_data->>'body',''));if v_body='' then v_body:='📎 '||v_name;end if;
  v_message:=public.hochu_direct_send_v237(v_chat,v_body);
  insert into hochu_service_private.chat_files(chat_id,message_id,owner_id,path,name,mime,size) values(v_chat,v_message,v_actor,v_path,v_name,v_mime,v_size);return to_jsonb(v_message);
 end if;raise exception 'Неизвестное действие';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_service_private.chat_access(p_chat uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select auth.uid() is not null and public.hochu_account_active_v10() and exists(select 1 from public.hochu_direct_chats_v237 c where c.id=p_chat and auth.uid() in(c.user_low,c.user_high) and not hochu_workspace_private.blocked(c.user_low,c.user_high) and not exists(select 1 from public.hochu_suspensions s where s.user_id in(c.user_low,c.user_high)))
$function$
;

CREATE OR REPLACE FUNCTION hochu_service_private.file_access(p_path text, p_write boolean DEFAULT false, p_delete boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_chat uuid;begin
 if auth.uid() is null or p_path!~'^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|pdf|txt|docx|xlsx|zip)$' then return false;end if;
 v_chat:=split_part(p_path,'/',2)::uuid;
 if p_delete then return split_part(p_path,'/',1)=auth.uid()::text and not exists(select 1 from hochu_service_private.chat_files where path=p_path);end if;
 if not hochu_service_private.chat_access(v_chat) then return false;end if;
 if p_write then return split_part(p_path,'/',1)=auth.uid()::text and not exists(select 1 from hochu_service_private.chat_files where path=p_path) and (select count(*) from storage.objects where bucket_id='hochu-chat-files-v30' and split_part(name,'/',1)=auth.uid()::text)<200;end if;
 return exists(select 1 from hochu_service_private.chat_files f where f.path=p_path and f.chat_id=v_chat and exists(select 1 from public.hochu_direct_messages_v237 m where m.id=f.message_id and m.chat_id=v_chat)) or split_part(p_path,'/',1)=auth.uid()::text;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_social_private.api(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$begin
 if p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'Некорректные параметры';end if;
 if p_action in ('public_wish','public_store') then return hochu_social_private.extra(p_action,p_data);end if;
 if auth.uid() is null then raise exception 'Войдите в аккаунт' using errcode='42501';end if;
 if p_action not in ('settings','profile','following','communities','target','own_posts','feed','history','drafts','favorites','plans','license_history','plan_queue','qualification_get','contact_inbox','recurring_list','team_invitations','business_shops','team_get','tasks','storefront_get','rules_get','leads','manufacturer_report','repeat_shops','owned_offers','shop_requests','business_report','catalog_items','recurring_customers','recurring_offers','campaigns','campaign_queue','ad_get') and not public.hochu_account_active_v10() then raise exception 'Аккаунт ограничен' using errcode='42501';end if;
 if p_action in ('repeat_shops','owned_offers','shop_requests','manufacturer_report','repeat_shops','owned_offers','shop_requests','business_report','catalog_items','recurring_customers','recurring_offer','recurring_offers') then return hochu_social_private.professional(p_action,p_data);
 elsif p_action in ('settings','settings_save','heartbeat','profile','follow_set','following','communities','community_set','react','target','comment_add','comment_hide','post_create','post_hide','own_posts','feed','history','seen','history_clear','drafts','draft_save','draft_delete','report','report_queue','report_resolve') then return hochu_social_private.social(p_action,p_data);
 elsif p_action in ('favorites','favorite_set','nearby','campaigns','campaign_create','campaign_queue','campaign_review','ad_get','ad_click') then return hochu_social_private.extra(p_action,p_data);
 else return hochu_social_private.business(p_action,p_data);end if;end$function$
;

CREATE OR REPLACE FUNCTION hochu_social_private.business(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid();v_shop uuid;v_id uuid;v_user uuid;v_level integer;v_body text;v_products jsonb;v_result jsonb;v_row record;v_item jsonb;
begin
 if p_action='plans' then return jsonb_build_object('level',hochu_social_private.plan(v_actor),'license',(select to_jsonb(l)-'granted_by' from hochu_social_private.licenses l where user_id=v_actor),'billing_enabled',false,'prices_are_proposals',true,'free',0,'pro',990,'business',3990);end if;
 if p_action='license_history' then return coalesce((select jsonb_agg(x) from(select plan,valid_until,reason,created_at from hochu_social_private.license_events where user_id=v_actor order by created_at desc limit 100)x),'[]'::jsonb);end if;
 if p_action='plan_request' then
  if p_data->>'plan' not in ('pro','business') or char_length(coalesce(p_data->>'note',''))>500 then raise exception 'Проверьте заявку';end if;
  if exists(select 1 from hochu_social_private.plan_requests where user_id=v_actor and status='pending') then raise exception 'Заявка уже ожидает обработки';end if;
  insert into hochu_social_private.plan_requests(user_id,plan,note) values(v_actor,p_data->>'plan',coalesce(p_data->>'note',''));return '{}'::jsonb;
 elsif p_action in ('plan_queue','license_grant') then
  if not public.hochu_is_owner_v11() or not public.hochu_account_active_v10() then raise exception 'Доступ владельцу площадки' using errcode='42501';end if;
  if p_action='license_grant' then
   if p_data->>'plan' not in ('free','pro','business') or (p_data->>'days')::integer not between 1 and 365 or char_length(btrim(coalesce(p_data->>'reason',''))) not between 10 and 500 then raise exception 'Укажите тариф, срок 1–365 дней и основание';end if;
   v_user:=(p_data->>'user_id')::uuid;insert into hochu_social_private.licenses(user_id,plan,valid_until,granted_by,reason) values(v_user,p_data->>'plan',clock_timestamp()+make_interval(days=>(p_data->>'days')::integer),v_actor,p_data->>'reason') on conflict(user_id) do update set plan=excluded.plan,valid_until=excluded.valid_until,granted_by=v_actor,reason=excluded.reason;
   insert into hochu_social_private.license_events(user_id,plan,valid_until,granted_by,reason) select user_id,plan,valid_until,v_actor,reason from hochu_social_private.licenses where user_id=v_user;
   update hochu_social_private.plan_requests set status='approved' where user_id=v_user and status='pending';return '{}'::jsonb;
  end if;
  return coalesce((select jsonb_agg(x) from(select r.id,r.user_id,p.display_name as name,r.plan,r.note,r.created_at from hochu_social_private.plan_requests r join public.profiles p on p.id=r.user_id where r.status='pending' order by r.created_at limit 100)x),'[]'::jsonb);
 elsif p_action='qualification_get' then
  v_id:=(p_data->>'request_id')::uuid;if not exists(select 1 from public.requests where id=v_id and buyer_id=v_actor) then raise exception 'Нет доступа' using errcode='42501';end if;
  return coalesce((select to_jsonb(q)-'request_id' from hochu_social_private.qualification q where request_id=v_id),'{"leads_enabled":false,"ai_enabled":false,"contact":""}'::jsonb);
 elsif p_action='qualification_set' then
  v_id:=(p_data->>'request_id')::uuid;if not exists(select 1 from public.requests where id=v_id and buyer_id=v_actor and status='open' and not is_hidden) then raise exception 'Нет доступа' using errcode='42501';end if;
  if nullif(p_data->>'deadline','')::date<current_date or nullif(p_data->>'deadline','')::date>current_date+365 then raise exception 'Срок покупки — не более года';end if;
  insert into hochu_social_private.qualification(request_id,deadline,leads_enabled,ai_enabled,contact) values(v_id,nullif(p_data->>'deadline','')::date,coalesce((p_data->>'leads_enabled')::boolean,false),coalesce((p_data->>'ai_enabled')::boolean,false),coalesce(p_data->>'contact','')) on conflict(request_id) do update set deadline=excluded.deadline,leads_enabled=excluded.leads_enabled,ai_enabled=excluded.ai_enabled,contact=excluded.contact;return '{}'::jsonb;
 elsif p_action='contact_inbox' then
  return coalesce((select jsonb_agg(x) from(select l.shop_id,l.request_id,l.contact_status,s.name as shop_name,r.title from hochu_social_private.lead_access l join public.requests r on r.id=l.request_id join hochu_growth_private.shops s on s.id=l.shop_id where r.buyer_id=v_actor order by l.created_at desc limit 100)x),'[]'::jsonb);
 elsif p_action='contact_review' then
  v_shop:=(p_data->>'shop_id')::uuid;v_id:=(p_data->>'request_id')::uuid;
  if not exists(select 1 from public.requests where id=v_id and buyer_id=v_actor) then raise exception 'Нет доступа' using errcode='42501';end if;
  update hochu_social_private.lead_access set contact_status=case when coalesce((p_data->>'approve')::boolean,false) then 'approved' else 'declined' end where shop_id=v_shop and request_id=v_id;return '{}'::jsonb;
 elsif p_action in ('recurring_list','recurring_save','recurring_delete') then
  if p_action='recurring_save' then
   if (select count(*) from hochu_social_private.recurring where buyer_id=v_actor)>=20 then raise exception 'До 20 регулярных желаний';end if;
   if not exists(select 1 from hochu_workspace_private.category_map where category=p_data->>'category') or (p_data->>'next_at')::timestamptz<now() then raise exception 'Выберите категорию и будущую дату';end if;
   insert into hochu_social_private.recurring(buyer_id,shop_id,title,category,city,budget,interval_days,next_at) values(v_actor,nullif(p_data->>'shop_id','')::uuid,p_data->>'title',p_data->>'category',p_data->>'city',(p_data->>'budget')::numeric,(p_data->>'interval_days')::integer,(p_data->>'next_at')::timestamptz);
  elsif p_action='recurring_delete' then delete from hochu_social_private.recurring where id=(p_data->>'id')::uuid and buyer_id=v_actor;end if;
  return coalesce((select jsonb_agg(x) from(select id,title,category,city,budget,interval_days,next_at,shop_id from hochu_social_private.recurring where buyer_id=v_actor order by next_at)x),'[]'::jsonb);
 elsif p_action='team_invitations' then
  return coalesce((select jsonb_agg(x) from(select t.shop_id,t.role,t.status,s.name from hochu_social_private.team t join hochu_growth_private.shops s on s.id=t.shop_id where t.user_id=v_actor and t.status='pending')x),'[]'::jsonb);
 elsif p_action='team_accept' then
  update hochu_social_private.team set status=case when coalesce((p_data->>'accept')::boolean,false) then 'active' else 'declined' end where shop_id=(p_data->>'shop_id')::uuid and user_id=v_actor and status='pending';return '{}'::jsonb;
 elsif p_action='business_shops' then
  return coalesce((select jsonb_agg(x) from(select s.id,s.name,hochu_social_private.shop_role(s.id) as role,hochu_social_private.plan(s.owner_id) as level from hochu_growth_private.shops s where hochu_social_private.shop_role(s.id)>0 order by s.name)x),'[]'::jsonb);
 end if;
 v_shop:=nullif(p_data->>'shop_id','')::uuid;
 if v_shop is not null then
  if hochu_social_private.shop_role(v_shop)=0 then raise exception 'Нет доступа к магазину' using errcode='42501';end if;
  select hochu_social_private.plan(owner_id) into v_level from hochu_growth_private.shops where id=v_shop;
 end if;
 if p_action in ('team_get','team_invite','team_remove','tasks','task_save','task_update') then
  if v_level<2 then raise exception 'Нужен Business-доступ владельца магазина' using errcode='42501';end if;
  if p_action='team_invite' then
   if hochu_social_private.shop_role(v_shop)<>3 then raise exception 'Приглашает только владелец' using errcode='42501';end if;
   v_user:=(p_data->>'user_id')::uuid;if v_user=v_actor or (select count(*) from hochu_social_private.team where shop_id=v_shop and status in ('pending','active'))>=20 then raise exception 'До 20 сотрудников; себя приглашать не нужно';end if;
   insert into hochu_social_private.team(shop_id,user_id,role) values(v_shop,v_user,p_data->>'role') on conflict(shop_id,user_id) do update set role=excluded.role,status='pending';return '{}'::jsonb;
  elsif p_action='team_remove' then
   if hochu_social_private.shop_role(v_shop)<>3 then raise exception 'Удаляет только владелец' using errcode='42501';end if;
   update hochu_social_private.team set status='removed' where shop_id=v_shop and user_id=(p_data->>'user_id')::uuid;return '{}'::jsonb;
  elsif p_action='team_get' then
   return coalesce((select jsonb_agg(x) from(select t.user_id,p.display_name as name,t.role,t.status,(select count(*) from hochu_social_private.tasks tt where tt.shop_id=v_shop and tt.assignee_id=t.user_id) as assigned,(select count(*) from hochu_social_private.tasks tt join public.deals d on d.request_id=tt.request_id join hochu_growth_private.catalog_quotes cq on cq.offer_id=d.offer_id and cq.shop_id=tt.shop_id join hochu_growth_private.shops ss on ss.id=tt.shop_id and ss.owner_id=d.seller_id where tt.shop_id=v_shop and tt.assignee_id=t.user_id and d.status in ('selected','completed')) as won from hochu_social_private.team t join public.profiles p on p.id=t.user_id where t.shop_id=v_shop)x),'[]'::jsonb);
  elsif p_action='task_save' then
   if hochu_social_private.shop_role(v_shop)<>3 then raise exception 'Назначает владелец' using errcode='42501';end if;
   v_id:=(p_data->>'request_id')::uuid;v_user:=nullif(p_data->>'assignee_id','')::uuid;
   if v_user is not null and not exists(select 1 from hochu_social_private.team where shop_id=v_shop and user_id=v_user and status='active' and role='manager') then raise exception 'Выберите активного менеджера';end if;
   if not exists(select 1 from public.requests r join hochu_growth_private.sharing sh on sh.request_id=r.id and sh.enabled where r.id=v_id and r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now())) then raise exception 'Нет согласия покупателя или желание не активно';end if;
   insert into hochu_social_private.tasks(shop_id,request_id,assignee_id,due_at) values(v_shop,v_id,v_user,nullif(p_data->>'due_at','')::timestamptz) on conflict(shop_id,request_id) do update set assignee_id=excluded.assignee_id,due_at=excluded.due_at;return '{}'::jsonb;
  elsif p_action='task_update' then
   v_id:=(p_data->>'id')::uuid;update hochu_social_private.tasks set note=coalesce(p_data->>'note',''),status=p_data->>'status' where id=v_id and shop_id=v_shop and (hochu_social_private.shop_role(v_shop)=3 or (assignee_id=v_actor and hochu_social_private.shop_role(v_shop)>=2));if not found then raise exception 'Нет права редактировать задачу' using errcode='42501';end if;return '{}'::jsonb;
  end if;
  return coalesce((select jsonb_agg(x) from(select t.*,r.title,(select min(o.created_at) from public.offers o join hochu_growth_private.catalog_quotes cq on cq.offer_id=o.id and cq.shop_id=t.shop_id join hochu_growth_private.shops ss on ss.id=t.shop_id where o.request_id=t.request_id and o.seller_id=ss.owner_id and o.created_at>=t.created_at) as first_response_at from hochu_social_private.tasks t join public.requests r on r.id=t.request_id where t.shop_id=v_shop and (hochu_social_private.shop_role(v_shop)=3 or t.assignee_id=v_actor))x),'[]'::jsonb);
 elsif p_action in ('storefront_get','storefront_save') then
  if v_level<1 then raise exception 'Нужен PRO-доступ' using errcode='42501';end if;
  if p_action='storefront_save' then
   if hochu_social_private.shop_role(v_shop)<>3 then raise exception 'Настройки меняет владелец' using errcode='42501';end if;
   insert into hochu_social_private.storefronts(shop_id,slug,about,color,enabled) values(v_shop,p_data->>'slug',coalesce(p_data->>'about',''),p_data->>'color',coalesce((p_data->>'enabled')::boolean,false)) on conflict(shop_id) do update set slug=excluded.slug,about=excluded.about,color=excluded.color,enabled=excluded.enabled;
  end if;return coalesce((select to_jsonb(s) from hochu_social_private.storefronts s where shop_id=v_shop),'{}'::jsonb);
 elsif p_action='catalog_import' then
  if hochu_social_private.shop_role(v_shop)<2 then raise exception 'Недостаточно прав' using errcode='42501';end if;
  if jsonb_typeof(p_data->'items') is distinct from 'array' or jsonb_array_length(p_data->'items') not between 1 and 100 then raise exception 'Пакет 1–100 товаров';end if;
  for v_item in select value from jsonb_array_elements(p_data->'items') loop
   if not exists(select 1 from hochu_workspace_private.category_map where category=v_item->>'category') then raise exception 'Неизвестная категория';end if;
   insert into hochu_growth_private.products(shop_id,sku,title,category,brand,price,stock,url,active) values(v_shop,v_item->>'sku',v_item->>'title',v_item->>'category',coalesce(v_item->>'brand',''),(v_item->>'price')::numeric,(v_item->>'stock')::integer,v_item->>'url',coalesce((v_item->>'active')::boolean,true)) on conflict(shop_id,sku) do update set title=excluded.title,category=excluded.category,brand=excluded.brand,price=excluded.price,stock=excluded.stock,url=excluded.url,active=excluded.active,updated_at=clock_timestamp();
  end loop;if (select count(*) from hochu_growth_private.products where shop_id=v_shop)>2000 then raise exception 'До 2000 товаров';end if;return '{}'::jsonb;
 elsif p_action in ('rules_get','rules_save') then
  if v_level<1 or hochu_social_private.shop_role(v_shop)<>3 then raise exception 'Настройки доступны владельцу с PRO' using errcode='42501';end if;
  if p_action='rules_save' then if nullif(p_data->>'min_budget','')::numeric>nullif(p_data->>'max_budget','')::numeric then raise exception 'Минимальный бюджет выше максимального';end if;insert into hochu_social_private.rules(shop_id,auto_drafts,monitor,min_budget,max_budget,deadline_days) values(v_shop,coalesce((p_data->>'auto_drafts')::boolean,false),coalesce((p_data->>'monitor')::boolean,false),nullif(p_data->>'min_budget','')::numeric,nullif(p_data->>'max_budget','')::numeric,coalesce((p_data->>'deadline_days')::integer,30)) on conflict(shop_id) do update set auto_drafts=excluded.auto_drafts,monitor=excluded.monitor,min_budget=excluded.min_budget,max_budget=excluded.max_budget,deadline_days=excluded.deadline_days,next_run=clock_timestamp();end if;
  return coalesce((select to_jsonb(r) from hochu_social_private.rules r where shop_id=v_shop),'{}'::jsonb);
 elsif p_action in ('leads','lead_unlock') then
  if v_level<2 or hochu_social_private.shop_role(v_shop)<2 then raise exception 'Квалифицированные заявки доступны Business-команде' using errcode='42501';end if;
  if p_action='lead_unlock' then
   v_id:=(p_data->>'request_id')::uuid;
   if not exists(select 1 from public.requests r join hochu_social_private.qualification q on q.request_id=r.id join hochu_growth_private.sharing sh on sh.request_id=r.id and sh.enabled where r.id=v_id and q.leads_enabled and q.deadline>=current_date and r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now())) then raise exception 'Нет согласия или актуальной квалификации';end if;
   if (select count(*) from hochu_social_private.lead_access where shop_id=v_shop and created_at>now()-interval '24 hours')>=30 then raise exception 'До 30 запросов за сутки';end if;
   insert into hochu_social_private.lead_access(shop_id,request_id) values(v_shop,v_id) on conflict do nothing;return '{}'::jsonb;
  end if;
  return coalesce((select jsonb_agg(x) from(select r.id,r.title,r.category,r.city,r.budget,q.deadline,l.contact_status,case when l.contact_status='approved' then q.contact else null end as contact from public.requests r join hochu_social_private.qualification q on q.request_id=r.id and q.leads_enabled and q.deadline>=current_date join hochu_growth_private.sharing sh on sh.request_id=r.id and sh.enabled join hochu_growth_private.shops ss on ss.id=v_shop left join hochu_social_private.lead_access l on l.shop_id=v_shop and l.request_id=r.id left join hochu_social_private.rules rr on rr.shop_id=v_shop where r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now()) and r.buyer_id<>ss.owner_id and not hochu_workspace_private.blocked(ss.owner_id,r.buyer_id) and (ss.city='' or lower(ss.city)=lower(r.city)) and (rr.min_budget is null or r.budget>=rr.min_budget) and (rr.max_budget is null or r.budget<=rr.max_budget) and q.deadline<=current_date+coalesce(rr.deadline_days,90) order by r.created_at desc limit 100)x),'[]'::jsonb);
 elsif p_action in ('ai_context','ai_finish') then
  if v_level<1 or hochu_social_private.shop_role(v_shop)<2 then raise exception 'ИИ доступен PRO-владельцу или Business-менеджеру' using errcode='42501';end if;
  if p_action='ai_finish' then update hochu_social_private.ai_usage set status=case when coalesce((p_data->>'ok')::boolean,false) then 'completed' else 'failed' end where id=(p_data->>'id')::uuid and user_id=v_actor and shop_id=v_shop and status='reserved';return '{}'::jsonb;end if;
  v_id:=(p_data->>'request_id')::uuid;
  select r.* into v_row from public.requests r join hochu_growth_private.sharing sh on sh.request_id=r.id and sh.enabled join hochu_social_private.qualification q on q.request_id=r.id and q.ai_enabled join hochu_growth_private.shops s on s.id=v_shop where r.id=v_id and r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now()) and not hochu_workspace_private.blocked(r.buyer_id,s.owner_id);
  if v_row.id is null then raise exception 'Покупатель не разрешил ИИ-подбор или желание недоступно';end if;
  select coalesce(jsonb_agg(x),'[]'::jsonb) into v_products from(select p.id,p.sku,p.title,p.brand,p.price,p.category,p.url from hochu_growth_private.products p join hochu_workspace_private.category_map pc on pc.category=p.category join hochu_workspace_private.category_map rc on rc.category=v_row.category where p.shop_id=v_shop and p.active and p.stock>0 and p.updated_at>now()-interval '24 hours' and pc.parent=rc.parent and p.price<=v_row.budget order by p.price limit 5)x;
  if jsonb_array_length(v_products)=0 then raise exception 'Нет актуальных товаров в бюджете';end if;
  perform pg_advisory_xact_lock(hashtextextended(v_shop::text||':ai',0));if (select count(*) from hochu_social_private.ai_usage where shop_id=v_shop and created_at>=current_date)>=(case when v_level=2 then 100 else 20 end) then raise exception 'Дневной лимит попыток ИИ исчерпан';end if;
  insert into hochu_social_private.ai_usage(user_id,shop_id,request_id) values(v_actor,v_shop,v_id) returning id into v_id;return jsonb_build_object('ticket',v_id,'request',jsonb_build_object('title',v_row.title,'description',v_row.description,'budget',v_row.budget,'category',v_row.category),'products',v_products);
 elsif p_action='manufacturer_report' then
  if hochu_social_private.plan(v_actor)<1 then raise exception 'Отчёт доступен PRO' using errcode='42501';end if;
  return hochu_growth_private.demand_api('demand_get',p_data);
 end if;raise exception 'Неизвестное бизнес-действие';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_social_private.extra(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid();v_shop uuid;v_id uuid;v_result jsonb;v_row record;v_lat double precision;v_lon double precision;v_radius numeric;
begin
 if p_action='favorites' then return coalesce((select jsonb_agg(request_id) from hochu_social_private.favorites where user_id=v_actor),'[]'::jsonb);
 elsif p_action='favorite_set' then
  v_id:=(p_data->>'id')::uuid;if coalesce((p_data->>'saved')::boolean,false) then
   if not exists(select 1 from public.requests where id=v_id and not is_hidden and (buyer_id=v_actor or (status='open' and (expires_at is null or expires_at>now())))) then raise exception 'Желание недоступно';end if;
   perform pg_advisory_xact_lock(hashtextextended(v_actor::text||':favorites',0));if (select count(*) from hochu_social_private.favorites where user_id=v_actor)>=500 then raise exception 'До 500 избранных желаний';end if;insert into hochu_social_private.favorites(user_id,request_id) values(v_actor,v_id) on conflict do nothing;
  else delete from hochu_social_private.favorites where user_id=v_actor and request_id=v_id;end if;return '{}'::jsonb;
 elsif p_action='nearby' then
  v_radius:=(p_data->>'radius')::numeric;if v_radius is null or v_radius<1 or v_radius>5000 then raise exception 'Радиус — 1–5000 км';end if;
  select lat,lon into v_lat,v_lon from hochu_growth_private.city_points where city=p_data->>'city';if v_lat is null then raise exception 'Город без однозначных координат. Выберите другой город';end if;
  return coalesce((select jsonb_agg(x) from(select r.*,round((6371*acos(least(1::double precision,greatest(-1::double precision,sin(radians(v_lat))*sin(radians(cp.lat))+cos(radians(v_lat))*cos(radians(cp.lat))*cos(radians(cp.lon-v_lon))))))::numeric,1) as distance_km from public.requests r join hochu_growth_private.city_points cp on cp.city=r.city where r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now()) and not hochu_workspace_private.blocked(v_actor,r.buyer_id) and not exists(select 1 from public.hochu_suspensions where user_id=r.buyer_id) and (coalesce(p_data->>'category','')='' or r.category=p_data->>'category' or (select parent from hochu_workspace_private.category_map where category=r.category)=p_data->>'category') order by distance_km,r.created_at desc limit 100)x where x.distance_km<=v_radius),'[]'::jsonb);
 elsif p_action='public_wish' then
  v_id:=(p_data->>'id')::uuid;select r.title,left(r.description,180) as description,r.category,r.city,r.budget,r.id into v_row from public.requests r where r.id=v_id and r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now()) and not exists(select 1 from public.hochu_suspensions where user_id=r.buyer_id);if v_row.id is null then raise exception 'Желание недоступно' using errcode='42501';end if;return to_jsonb(v_row);
 elsif p_action='public_store' then
  return (select jsonb_build_object('shop_id',s.id,'name',s.name,'url',s.url,'city',s.city,'about',sf.about,'color',sf.color,'items',coalesce((select jsonb_agg(x) from(select p.title,p.price,p.brand,p.category,p.url,(p.stock>0) as in_stock from hochu_growth_private.products p where p.shop_id=s.id and p.active and p.stock>0 and p.updated_at>now()-interval '24 hours' order by p.title limit 100)x),'[]'::jsonb)) from hochu_growth_private.shops s join hochu_social_private.storefronts sf on sf.shop_id=s.id where sf.slug=p_data->>'slug' and sf.enabled and s.active and hochu_social_private.plan(s.owner_id)>=1 and not exists(select 1 from public.hochu_suspensions where user_id=s.owner_id) and not hochu_workspace_private.blocked(v_actor,s.owner_id));
 elsif p_action='campaigns' then
  v_shop:=(p_data->>'shop_id')::uuid;if hochu_social_private.shop_role(v_shop)<>3 then raise exception 'Доступ владельцу' using errcode='42501';end if;
  return coalesce((select jsonb_agg(x) from(select c.*,(select count(*) from hochu_social_private.ad_views where campaign_id=c.id) as viewer_days,(select count(*) from hochu_social_private.ad_views where campaign_id=c.id and clicked) as clicks from hochu_social_private.campaigns c where c.shop_id=v_shop order by c.created_at desc)x),'[]'::jsonb);
 elsif p_action='campaign_create' then
  v_shop:=(p_data->>'shop_id')::uuid;if hochu_social_private.shop_role(v_shop)<>3 or not exists(select 1 from hochu_growth_private.shops s where s.id=v_shop and hochu_social_private.plan(s.owner_id)>=1) then raise exception 'Нужен PRO-владелец магазина' using errcode='42501';end if;
  v_id:=(p_data->>'offer_id')::uuid;if not exists(select 1 from public.offers o join hochu_growth_private.shops s on s.owner_id=o.seller_id where s.id=v_shop and o.id=v_id) or (p_data->>'days')::integer not between 1 and 14 then raise exception 'Выберите своё предложение и срок 1–14 дней';end if;
  if (select count(*) from hochu_social_private.campaigns where shop_id=v_shop and created_at>now()-interval '24 hours')>=5 then raise exception 'До 5 кампаний за сутки';end if;
  insert into hochu_social_private.campaigns(shop_id,offer_id,title,body,advertiser,inn,erid,ends_at) values(v_shop,v_id,p_data->>'title',p_data->>'body',p_data->>'advertiser',p_data->>'inn',p_data->>'erid',clock_timestamp()+make_interval(days=>(p_data->>'days')::integer));return '{}'::jsonb;
 elsif p_action in ('campaign_queue','campaign_review') then
  if not public.hochu_is_admin() or not public.hochu_account_active_v10() then raise exception 'Доступ модератору' using errcode='42501';end if;
  if p_action='campaign_review' then
   v_id:=(p_data->>'id')::uuid;if char_length(coalesce(p_data->>'note','')) not between 10 and 500 then raise exception 'Укажите основание проверки ERID и реквизитов';end if;
   update hochu_social_private.campaigns set status=case when coalesce((p_data->>'approve')::boolean,false) then 'approved' else 'rejected' end,reviewed_by=v_actor,review_note=p_data->>'note' where id=v_id and status='pending' and not exists(select 1 from hochu_growth_private.shops s where s.id=campaigns.shop_id and s.owner_id=v_actor);if not found then raise exception 'Кампания недоступна для независимой проверки';end if;return '{}'::jsonb;
  end if;return coalesce((select jsonb_agg(x) from(select * from hochu_social_private.campaigns where status='pending' order by created_at limit 100)x),'[]'::jsonb);
 elsif p_action in ('ad_get','ad_click') then
  if p_action='ad_click' then v_id:=(p_data->>'campaign_id')::uuid;select o.request_id into v_shop from hochu_social_private.campaigns c join public.offers o on o.id=c.offer_id where c.id=v_id;else v_shop:=(p_data->>'request_id')::uuid;end if;
  if not exists(select 1 from public.requests where id=v_shop and buyer_id=v_actor and status='open' and not is_hidden and (expires_at is null or expires_at>now())) then return '[]'::jsonb;end if;
  select c.* into v_row from hochu_social_private.campaigns c join public.offers o on o.id=c.offer_id join hochu_growth_private.shops s on s.id=c.shop_id where o.request_id=v_shop and c.status='approved' and c.ends_at>now() and s.active and hochu_social_private.plan(s.owner_id)>=1 and not exists(select 1 from public.hochu_suspensions where user_id=s.owner_id) and not hochu_workspace_private.blocked(v_actor,s.owner_id) and (p_action<>'ad_click' or c.id=v_id) order by c.created_at desc limit 1;
  if v_row.id is null then return '[]'::jsonb;end if;
  insert into hochu_social_private.ad_views(campaign_id,user_id,clicked) values(v_row.id,v_actor,p_action='ad_click') on conflict(campaign_id,user_id,day) do update set clicked=ad_views.clicked or excluded.clicked;
  return jsonb_build_object('id',v_row.id,'offer_id',v_row.offer_id,'title',v_row.title,'body',v_row.body,'advertiser',v_row.advertiser,'inn',v_row.inn,'erid',v_row.erid);
 end if;raise exception 'Неизвестное действие';end$function$
;

CREATE OR REPLACE FUNCTION hochu_social_private.immediate_monitor()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$begin
 if new.status<>'open' or new.is_hidden then return new;end if;
 with matched as(insert into hochu_social_private.monitor_seen(shop_id,request_id)
  select rr.shop_id,new.id from hochu_social_private.rules rr join hochu_growth_private.shops s on s.id=rr.shop_id where rr.monitor and s.active and hochu_social_private.plan(s.owner_id)>=1 and s.owner_id<>new.buyer_id and not hochu_workspace_private.blocked(s.owner_id,new.buyer_id) and (s.city='' or s.city=new.city) and (rr.min_budget is null or new.budget>=rr.min_budget) and (rr.max_budget is null or new.budget<=rr.max_budget) and exists(select 1 from hochu_growth_private.products p join hochu_workspace_private.category_map pc on pc.category=p.category join hochu_workspace_private.category_map rc on rc.category=new.category where p.shop_id=s.id and p.active and p.stock>0 and p.updated_at>now()-interval '24 hours' and pc.parent=rc.parent and p.price<=new.budget) on conflict do nothing returning shop_id)
 insert into public.notifications(recipient_id,request_id,title,body) select s.owner_id,new.id,'Расширенный мониторинг · новая заявка','Найдено соответствие правилам и актуальному каталогу. Контакты покупателя не раскрываются.' from matched mm join hochu_growth_private.shops s on s.id=mm.shop_id;
 return new;end$function$
;

CREATE OR REPLACE FUNCTION hochu_social_private.media(p_path text, p_write boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$begin
 if p_path !~'^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|mp4|webm)$' or auth.uid() is null then return false;end if;
 if p_write then return split_part(p_path,'/',1)=auth.uid()::text and public.hochu_account_active_v10() and exists(select 1 from hochu_social_private.settings where user_id=auth.uid() and enabled) and (select count(*) from storage.objects where bucket_id='hochu-social-v27' and split_part(name,'/',1)=auth.uid()::text)<100;end if;
 return split_part(p_path,'/',1)=auth.uid()::text or (public.hochu_is_admin() and public.hochu_account_active_v10()) or exists(select 1 from hochu_social_private.posts where media_path=p_path and hochu_social_private.target_owner('post',id) is not null);end$function$
;

CREATE OR REPLACE FUNCTION hochu_social_private.media_delete(p_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select auth.uid() is not null and split_part(p_path,'/',1)=auth.uid()::text and not exists(select 1 from hochu_social_private.posts where media_path=p_path and not hidden and (expires_at is null or expires_at>now()))$function$
;

CREATE OR REPLACE FUNCTION hochu_social_private.plan(p_user uuid)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$declare v_plan text;v_old boolean;begin
 select plan into v_plan from hochu_social_private.licenses where user_id=p_user and valid_until>now();if v_plan='business' then return 2;elsif v_plan='pro' then return 1;end if;
 if to_regclass('public.hochu_pro_entitlements_v19') is not null then execute 'select exists(select 1 from public.hochu_pro_entitlements_v19 where seller_id=$1 and valid_until>now())' into v_old using p_user;if v_old then return 1;end if;end if;return 0;end$function$
;

CREATE OR REPLACE FUNCTION hochu_social_private.professional(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid();v_shop uuid;v_id uuid;v_row record;v_result jsonb;
begin
 if p_action='repeat_shops' then return coalesce((select jsonb_agg(x) from(select s.id,s.name from hochu_growth_private.shops s where s.active and (s.network_enabled or exists(select 1 from hochu_social_private.storefronts sf where sf.shop_id=s.id and sf.enabled) or exists(select 1 from public.deals d where d.buyer_id=v_actor and d.seller_id=s.owner_id and d.status='completed')) order by s.name limit 100)x),'[]'::jsonb);
 elsif p_action='owned_offers' then v_shop:=(p_data->>'shop_id')::uuid;if hochu_social_private.shop_role(v_shop)<>3 then raise exception 'Доступ владельцу' using errcode='42501';end if;return coalesce((select jsonb_agg(x) from(select o.id,r.title from public.offers o join public.requests r on r.id=o.request_id join hochu_growth_private.shops s on s.owner_id=o.seller_id where s.id=v_shop and r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now()) order by o.created_at desc limit 100)x),'[]'::jsonb);
 elsif p_action='shop_requests' then
  v_shop:=(p_data->>'shop_id')::uuid;if hochu_social_private.shop_role(v_shop)<1 then raise exception 'Нет доступа' using errcode='42501';end if;
  return coalesce((select jsonb_agg(x) from(select r.id,r.title,r.category,r.city,r.budget from public.requests r join hochu_growth_private.sharing sh on sh.request_id=r.id and sh.enabled join hochu_growth_private.shops s on s.id=v_shop where r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now()) and r.buyer_id<>s.owner_id and not hochu_workspace_private.blocked(s.owner_id,r.buyer_id) and (s.city='' or s.city=r.city) order by r.created_at desc limit 100)x),'[]'::jsonb);
 elsif p_action='catalog_items' then v_shop:=(p_data->>'shop_id')::uuid;if hochu_social_private.shop_role(v_shop)<1 then raise exception 'Нет доступа' using errcode='42501';end if;return coalesce((select jsonb_agg(x) from(select id,sku,title,category,brand,price,stock,url,active from hochu_growth_private.products where shop_id=v_shop order by title limit 2000)x),'[]'::jsonb);
 elsif p_action='recurring_offers' then return coalesce((select jsonb_agg(x) from(select o.id,o.recurring_id,o.price,o.body,o.expires_at,p.title,s.name as shop_name from hochu_social_private.recurring_offers o join hochu_social_private.recurring r on r.id=o.recurring_id join hochu_growth_private.products p on p.id=o.product_id join hochu_growth_private.shops s on s.id=p.shop_id where r.buyer_id=v_actor and r.enabled and r.shop_id=s.id and s.active and p.active and p.stock>0 and p.updated_at>now()-interval '24 hours' and not hochu_workspace_private.blocked(s.owner_id,v_actor) and o.expires_at>now() order by o.created_at desc limit 100)x),'[]'::jsonb);
 elsif p_action in ('recurring_customers','recurring_offer') then
  v_shop:=(p_data->>'shop_id')::uuid;if hochu_social_private.shop_role(v_shop)<2 or not exists(select 1 from hochu_growth_private.shops s where s.id=v_shop and hochu_social_private.plan(s.owner_id)>=1) then raise exception 'Нужен PRO-владелец или Business-менеджер' using errcode='42501';end if;
  if p_action='recurring_offer' then
   v_id:=(p_data->>'recurring_id')::uuid;
   select r.* into v_row from hochu_social_private.recurring r where r.id=v_id and r.shop_id=v_shop and r.enabled and not hochu_workspace_private.blocked(v_actor,r.buyer_id);if v_row.id is null then raise exception 'График недоступен';end if;
   if not exists(select 1 from hochu_growth_private.products where id=(p_data->>'product_id')::uuid and shop_id=v_shop and active and stock>0 and updated_at>now()-interval '24 hours') or (p_data->>'price')::numeric>v_row.budget then raise exception 'Товар устарел или цена выше бюджета';end if;
   if (select count(*) from hochu_social_private.recurring_offers where recurring_id=v_id and created_at>now()-interval '24 hours')>=1 then raise exception 'Одно повторное предложение в сутки';end if;
   insert into hochu_social_private.recurring_offers(recurring_id,product_id,price,body) values(v_id,(p_data->>'product_id')::uuid,(p_data->>'price')::numeric,p_data->>'body');
   insert into public.notifications(recipient_id,title,body) values(v_row.buyer_id,'Предложение к регулярной покупке','Магазин подготовил повторное предложение. Посмотрите его в регулярных покупках.');return '{}'::jsonb;
  end if;
  return coalesce((select jsonb_agg(x) from(select r.id,r.title,r.category,r.city,r.budget,r.interval_days,r.next_at,p.display_name as buyer_name from hochu_social_private.recurring r join public.profiles p on p.id=r.buyer_id where r.shop_id=v_shop and r.enabled order by r.next_at limit 100)x),'[]'::jsonb);
 elsif p_action in ('manufacturer_report','business_report') then
  if hochu_social_private.plan(v_actor)<(case when p_action='business_report' then 2 else 1 end) then raise exception 'Недостаточный тариф' using errcode='42501';end if;
  with grouped as(select r.city,coalesce(m.parent,r.category) as category,date_trunc('month',r.created_at)::date as month,count(*) as wishes,count(distinct r.buyer_id) as buyers,round(percentile_cont(0.5) within group(order by r.budget)::numeric,2) as median_budget,count(*) filter(where not exists(select 1 from public.offers o where o.request_id=r.id)) as unanswered
   from public.requests r left join hochu_workspace_private.category_map m on m.category=r.category where r.created_at>=now()-interval '365 days' and not r.is_hidden and not exists(select 1 from public.hochu_suspensions where user_id=r.buyer_id) and (coalesce(p_data->>'city','')='' or lower(r.city)=lower(p_data->>'city')) and (coalesce(p_data->>'category','')='' or coalesce(m.parent,r.category)=p_data->>'category') group by r.city,coalesce(m.parent,r.category),date_trunc('month',r.created_at)::date having count(distinct r.buyer_id)>=3)
  select jsonb_build_object('items',coalesce(jsonb_agg(x),'[]'::jsonb),'as_of',now(),'period_days',365) into v_result from(select *,round(100.0*unanswered/greatest(1,wishes)) as unanswered_percent,(wishes>=20 and buyers>=5 and unanswered::numeric/greatest(1,wishes)>=0.6) as niche_signal from grouped order by month desc,wishes desc limit 500)x;return v_result;
 end if;raise exception 'Неизвестное действие PRO';end$function$
;

CREATE OR REPLACE FUNCTION hochu_social_private.shop_role(p_shop uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select case when auth.uid() is null then 0 when exists(select 1 from hochu_growth_private.shops s where s.id=p_shop and s.owner_id=auth.uid() and s.active) then 3 else coalesce((select case role when 'manager' then 2 else 1 end from hochu_social_private.team where shop_id=p_shop and user_id=auth.uid() and status='active' and exists(select 1 from hochu_growth_private.shops s where s.id=p_shop and s.active and hochu_social_private.plan(s.owner_id)>=2)),0) end$function$
;

CREATE OR REPLACE FUNCTION hochu_social_private.social(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid();v_id uuid;v_target uuid;v_owner uuid;v_kind text;v_body text;v_path text;v_count integer;v_offset integer:=coalesce((p_data->>'offset')::integer,0);v_result jsonb;v_row record;
begin
 if v_offset<0 or v_offset>100000 then raise exception 'Некорректная страница';end if;
 if p_action in ('settings','settings_save','heartbeat') then
  if p_action='settings_save' then
   if jsonb_typeof(p_data->'topics') is distinct from 'array' or jsonb_array_length(p_data->'topics')>23 or exists(select 1 from jsonb_array_elements_text(p_data->'topics')x where not exists(select 1 from hochu_workspace_private.category_map m where m.category=x and m.parent=x)) then raise exception 'Проверьте интересы';end if;
   insert into hochu_social_private.settings(user_id,enabled,presence,topics,persona) values(v_actor,coalesce((p_data->>'enabled')::boolean,false),coalesce((p_data->>'presence')::boolean,false),array(select value from jsonb_array_elements_text(p_data->'topics')),coalesce(p_data->>'persona','buyer')) on conflict(user_id) do update set enabled=excluded.enabled,presence=excluded.presence,topics=excluded.topics,persona=excluded.persona;
  elsif p_action='heartbeat' then update hochu_social_private.settings set last_seen=clock_timestamp() where user_id=v_actor and enabled and presence;return '{}'::jsonb;end if;
  return coalesce((select to_jsonb(s)-'user_id'-'last_seen' from hochu_social_private.settings s where user_id=v_actor),'{"enabled":false,"presence":false,"topics":[]}'::jsonb);
 elsif p_action='profile' then
  v_target:=(p_data->>'user_id')::uuid;if not hochu_social_private.visible_user(v_target) then raise exception 'Социальный профиль закрыт или недоступен' using errcode='42501';end if;
  return (select jsonb_build_object('user_id',p.id,'persona',s.persona,'name',p.display_name,'city',p.city,'about',p.about,'avatar_path',p.avatar_path,'is_own',v_actor=p.id,'following',exists(select 1 from hochu_social_private.follows where user_id=v_actor and target_id=p.id),'followers',(select count(*) from hochu_social_private.follows f where f.target_id=p.id and not exists(select 1 from public.hochu_suspensions where user_id=f.user_id)),
    'presence',case when not s.presence then 'hidden' when s.last_seen>now()-interval '5 minutes' then 'online' when s.last_seen>now()-interval '24 hours' then 'recent' else 'hidden' end) from public.profiles p join hochu_social_private.settings s on s.user_id=p.id where p.id=v_target);
 elsif p_action='follow_set' then
  v_target:=(p_data->>'user_id')::uuid;if v_target=v_actor then raise exception 'Нельзя подписаться на себя';end if;
  if coalesce((p_data->>'follow')::boolean,false) then
   if not hochu_social_private.visible_user(v_target) then raise exception 'Профиль недоступен' using errcode='42501';end if;
   perform pg_advisory_xact_lock(hashtextextended(v_actor::text||':follows',0));
   if (select count(*) from hochu_social_private.follows where user_id=v_actor)>=200 then raise exception 'До 200 подписок';end if;
   insert into hochu_social_private.follows(user_id,target_id) values(v_actor,v_target) on conflict do nothing;
  else delete from hochu_social_private.follows where user_id=v_actor and target_id=v_target;end if;return '{}'::jsonb;
 elsif p_action='following' then
  return coalesce((select jsonb_agg(x) from(select f.target_id,p.display_name as name,(hochu_social_private.visible_user(f.target_id)) as available from hochu_social_private.follows f left join public.profiles p on p.id=f.target_id where f.user_id=v_actor order by f.created_at desc)x),'[]'::jsonb);
 elsif p_action in ('communities','community_set') then
  if p_action='community_set' then
   if not exists(select 1 from hochu_workspace_private.category_map where category=p_data->>'category' and category=parent) then raise exception 'Неизвестное сообщество';end if;
   if coalesce((p_data->>'join')::boolean,false) then insert into hochu_social_private.members(user_id,category) values(v_actor,p_data->>'category') on conflict do nothing;else delete from hochu_social_private.members where user_id=v_actor and category=p_data->>'category';end if;
  end if;
  return coalesce((select jsonb_agg(x) from(select m.category,exists(select 1 from hochu_social_private.members mm where mm.user_id=v_actor and mm.category=m.category) as joined,(select count(*) from hochu_social_private.members mm where mm.category=m.category) as members from hochu_workspace_private.category_map m where m.category=m.parent order by m.category)x),'[]'::jsonb);
 elsif p_action in ('react','target') then
  v_id:=(p_data->>'id')::uuid;v_kind:=p_data->>'kind';v_owner:=hochu_social_private.target_owner(v_kind,v_id);
  if v_owner is null then raise exception 'Обсуждение недоступно' using errcode='42501';end if;
  if p_action='react' then
   if v_actor=v_owner then raise exception 'Реакцию на своё желание или публикацию ставить нельзя';end if;
   if nullif(p_data->>'reaction','') is null then delete from hochu_social_private.reactions where user_id=v_actor and target_kind=v_kind and target_id=v_id;
   else
    perform pg_advisory_xact_lock(hashtextextended(v_actor::text||':reactions',0));
    if (select count(*) from hochu_social_private.reactions where user_id=v_actor and created_at>now()-interval '24 hours')>=300 then raise exception 'До 300 реакций за сутки';end if;
    insert into hochu_social_private.reactions(user_id,target_kind,target_id,kind) values(v_actor,v_kind,v_id,p_data->>'reaction') on conflict(user_id,target_kind,target_id) do update set kind=excluded.kind;
   end if;
  end if;
  return jsonb_build_object('id',v_id,'kind',v_kind,'author_id',v_owner,'own',v_owner=v_actor,'reaction',(select kind from hochu_social_private.reactions where user_id=v_actor and target_kind=v_kind and target_id=v_id),'want',(select count(*) from hochu_social_private.reactions where target_kind=v_kind and target_id=v_id and kind='want'),'interesting',(select count(*) from hochu_social_private.reactions where target_kind=v_kind and target_id=v_id and kind='interesting'),'bought',(select count(*) from hochu_social_private.reactions where target_kind=v_kind and target_id=v_id and kind='bought'),
   'comments',coalesce((select jsonb_agg(x) from(select c.id,c.body,c.created_at,c.author_id,p.display_name as name,(c.author_id=v_actor or v_owner=v_actor or public.hochu_is_admin()) as can_hide from hochu_social_private.comments c join public.profiles p on p.id=c.author_id where c.target_kind=v_kind and c.target_id=v_id and not c.hidden and hochu_social_private.visible_user(c.author_id) order by c.created_at,c.id limit 100)x),'[]'::jsonb));
 elsif p_action='comment_add' then
  v_id:=(p_data->>'id')::uuid;v_kind:=p_data->>'kind';v_owner:=hochu_social_private.target_owner(v_kind,v_id);v_body:=btrim(p_data->>'body');
  if v_owner is null or not hochu_social_private.visible_user(v_actor) then raise exception 'Включите социальный профиль; обсуждение должно быть доступно' using errcode='42501';end if;
  if v_body is null or char_length(v_body) not between 2 and 1000 then raise exception 'Комментарий — 2–1000 символов';end if;
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text||':comments',0));
  if (select count(*) from hochu_social_private.comments where author_id=v_actor and created_at>now()-interval '24 hours')>=30 or (select count(*) from hochu_social_private.comments where target_kind=v_kind and target_id=v_id)>=100 then raise exception 'Лимит комментариев: 30 за сутки, 100 на обсуждение';end if;
  insert into hochu_social_private.comments(author_id,target_kind,target_id,body) values(v_actor,v_kind,v_id,v_body);return '{}'::jsonb;
 elsif p_action='comment_hide' then
  v_id:=(p_data->>'id')::uuid;select * into v_row from hochu_social_private.comments where id=v_id;
  v_owner:=hochu_social_private.target_owner(v_row.target_kind,v_row.target_id);
  if v_row.id is null or v_actor not in (v_row.author_id,coalesce(v_owner,v_row.author_id)) and not public.hochu_is_admin() then raise exception 'Нет доступа' using errcode='42501';end if;
  update hochu_social_private.comments set hidden=true where id=v_id;return '{}'::jsonb;
 elsif p_action='post_create' then
  if not hochu_social_private.visible_user(v_actor) then raise exception 'Сначала включите социальный профиль';end if;
  v_kind:=p_data->>'kind';v_body:=btrim(p_data->>'body');v_path:=nullif(p_data->>'media_path','');v_id:=nullif(p_data->>'request_id','')::uuid;v_target:=nullif(p_data->>'deal_id','')::uuid;
  if not exists(select 1 from hochu_workspace_private.category_map where category=p_data->>'category' and category=parent) then raise exception 'Выберите сообщество';end if;
  if v_kind='purchase' and not exists(select 1 from public.deals where id=v_target and buyer_id=v_actor and status='completed') then raise exception 'Историю публикует покупатель завершённой сделки' using errcode='42501';end if;
  if v_id is not null and hochu_social_private.target_owner('wish',v_id) is null then raise exception 'Связанное желание недоступно';end if;
  if v_path is not null and (not hochu_social_private.media(v_path,true) or not exists(select 1 from storage.objects where bucket_id='hochu-social-v27' and name=v_path)) then raise exception 'Файл не загружен в вашу папку' using errcode='42501';end if;
  if v_kind='story' and v_path is null then raise exception 'Для Stories нужно фото или видео';end if;
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text||':posts',0));if (select count(*) from hochu_social_private.posts where author_id=v_actor and created_at>now()-interval '24 hours')>=10 then raise exception 'До 10 публикаций и Stories за сутки';end if;
  insert into hochu_social_private.posts(author_id,kind,body,category,request_id,deal_id,media_path,expires_at) values(v_actor,v_kind,v_body,p_data->>'category',v_id,case when v_kind='purchase' then v_target else null end,v_path,case when v_kind='story' then clock_timestamp()+interval '24 hours' else null end) returning id into v_id;return to_jsonb(v_id);
 elsif p_action='own_posts' then return coalesce((select jsonb_agg(x) from(select id,kind,body,media_path,hidden,expires_at,created_at from hochu_social_private.posts where author_id=v_actor order by created_at desc limit 200)x),'[]'::jsonb);
 elsif p_action='post_hide' then
  v_id:=(p_data->>'id')::uuid;update hochu_social_private.posts set hidden=true where id=v_id and (author_id=v_actor or public.hochu_is_admin()) returning media_path into v_path;if not found then raise exception 'Нет доступа' using errcode='42501';end if;return jsonb_build_object('media_path',v_path);
 elsif p_action='feed' then
  if coalesce(p_data->>'mode','all') not in ('all','following','popular','stories') then raise exception 'Некорректная лента';end if;
  with all_items as(
   select r.id,'wish'::text as kind,r.buyer_id as author_id,r.title,r.description as body,m.parent as category,r.city,r.budget as price,r.created_at,null::text as media_path,null::timestamptz as expires_at from public.requests r left join hochu_workspace_private.category_map m on m.category=r.category where hochu_social_private.target_owner('wish',r.id) is not null
   union all select p.id,p.kind,p.author_id,case p.kind when 'purchase' then 'История покупки' when 'story' then 'ХОЧУ Stories' else 'Публикация' end,p.body,p.category,''::text,null::numeric,p.created_at,p.media_path,p.expires_at from hochu_social_private.posts p where hochu_social_private.target_owner('post',p.id) is not null),
  ranked as(select a.*,pr.display_name as author_name,(select count(*) from hochu_social_private.reactions re where re.target_kind=case when a.kind='wish' then 'wish' else 'post' end and re.target_id=a.id) as reactions,
   (case when exists(select 1 from hochu_social_private.follows f where f.user_id=v_actor and f.target_id=a.author_id) then 40 else 0 end+case when a.category=any(coalesce((select topics from hochu_social_private.settings where user_id=v_actor),'{}')) then 25 else 0 end+case when exists(select 1 from hochu_social_private.members mm where mm.user_id=v_actor and mm.category=a.category) then 20 else 0 end+greatest(0,20-extract(epoch from(now()-a.created_at))/86400)::numeric+least(20,(select count(*) from hochu_social_private.reactions re where re.target_kind=case when a.kind='wish' then 'wish' else 'post' end and re.target_id=a.id))) as score
   from all_items a join public.profiles pr on pr.id=a.author_id where (coalesce(p_data->>'category','')='' or a.category=p_data->>'category') and (coalesce(p_data->>'author_id','')='' or a.author_id=(p_data->>'author_id')::uuid)
    and (coalesce(p_data->>'mode','all')<>'following' or exists(select 1 from hochu_social_private.follows where user_id=v_actor and target_id=a.author_id)) and (coalesce(p_data->>'mode','all')<>'stories' or a.kind='story')),
  page as(select * from ranked order by case when p_data->>'mode'='popular' then reactions else score end desc,created_at desc,id limit 20 offset v_offset)
  select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'total',(select count(*) from ranked)) into v_result;return v_result;
 elsif p_action in ('history','seen','history_clear') then
  if p_action='seen' then v_id:=(p_data->>'id')::uuid;if exists(select 1 from public.requests where id=v_id and not is_hidden and status='open' and (expires_at is null or expires_at>now())) then insert into hochu_social_private.history(user_id,request_id) values(v_actor,v_id) on conflict(user_id,request_id) do update set seen_at=clock_timestamp();delete from hochu_social_private.history where user_id=v_actor and request_id not in(select request_id from hochu_social_private.history where user_id=v_actor order by seen_at desc limit 200);end if;return '{}'::jsonb;
  elsif p_action='history_clear' then delete from hochu_social_private.history where user_id=v_actor;return '{}'::jsonb;end if;
  return coalesce((select jsonb_agg(x) from(select h.request_id,h.seen_at,case when r.is_hidden or r.status<>'open' or (r.expires_at is not null and r.expires_at<=now()) then 'Желание недоступно' else r.title end as title,(not r.is_hidden and r.status='open' and (r.expires_at is null or r.expires_at>now())) as available from hochu_social_private.history h join public.requests r on r.id=h.request_id where h.user_id=v_actor order by h.seen_at desc)x),'[]'::jsonb);
 elsif p_action in ('drafts','draft_save','draft_delete') then
  if p_action='draft_save' then
   v_id:=(p_data->>'id')::uuid;if jsonb_typeof(p_data->'data') is distinct from 'object' then raise exception 'Некорректный черновик';end if;
   perform pg_advisory_xact_lock(hashtextextended(v_actor::text||':drafts',0));delete from hochu_social_private.drafts dd where dd.user_id=v_actor and exists(select 1 from public.requests rr where rr.id=dd.id and rr.buyer_id=v_actor);if exists(select 1 from public.requests where id=v_id and buyer_id=v_actor) then return '{}'::jsonb;end if;if (select count(*) from hochu_social_private.drafts where user_id=v_actor)>=30 and not exists(select 1 from hochu_social_private.drafts where id=v_id and user_id=v_actor) then raise exception 'До 30 черновиков';end if;
   insert into hochu_social_private.drafts(id,user_id,data) values(v_id,v_actor,p_data->'data') on conflict(id) do update set data=excluded.data,updated_at=clock_timestamp() where drafts.user_id=v_actor;return '{}'::jsonb;
  elsif p_action='draft_delete' then delete from hochu_social_private.drafts where id=(p_data->>'id')::uuid and user_id=v_actor;return '{}'::jsonb;end if;
  return coalesce((select jsonb_agg(x) from(select id,data,updated_at from hochu_social_private.drafts d where d.user_id=v_actor and not exists(select 1 from public.requests rr where rr.id=d.id and rr.buyer_id=v_actor) order by updated_at desc)x),'[]'::jsonb);
 elsif p_action='report' then
  v_kind:=p_data->>'kind';v_id:=(p_data->>'id')::uuid;
  if v_kind='comment' then select author_id into v_owner from hochu_social_private.comments where id=v_id and not hidden and hochu_social_private.target_owner(target_kind,target_id) is not null;else v_owner:=hochu_social_private.target_owner(v_kind,v_id);end if;
  if v_owner is null or v_owner=v_actor then raise exception 'Жалоба недоступна' using errcode='42501';end if;
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text||':social_reports',0));if (select count(*) from hochu_social_private.reports where reporter_id=v_actor and created_at>now()-interval '24 hours')>=20 then raise exception 'До 20 жалоб за сутки';end if;
  insert into hochu_social_private.reports(reporter_id,target_kind,target_id,reason) values(v_actor,v_kind,v_id,btrim(p_data->>'reason')) on conflict do nothing;return '{}'::jsonb;
 elsif p_action in ('report_queue','report_resolve') then
  if not public.hochu_is_admin() or not public.hochu_account_active_v10() then raise exception 'Доступ модератору' using errcode='42501';end if;
  if p_action='report_resolve' then
   v_id:=(p_data->>'id')::uuid;select * into v_row from hochu_social_private.reports where id=v_id for update;if not found or v_row.status<>'new' or v_row.reporter_id=v_actor or (v_row.target_kind='post' and exists(select 1 from hochu_social_private.posts where id=v_row.target_id and author_id=v_actor)) or (v_row.target_kind='comment' and exists(select 1 from hochu_social_private.comments where id=v_row.target_id and author_id=v_actor)) or (v_row.target_kind='wish' and exists(select 1 from public.requests where id=v_row.target_id and buyer_id=v_actor)) then raise exception 'Жалоба недоступна';end if;
   if char_length(btrim(coalesce(p_data->>'note',''))) not between 10 and 500 then raise exception 'Обоснование — 10–500 символов';end if;
   if coalesce((p_data->>'hide')::boolean,false) then
    if v_row.target_kind='post' then update hochu_social_private.posts set hidden=true where id=v_row.target_id;elsif v_row.target_kind='comment' then update hochu_social_private.comments set hidden=true where id=v_row.target_id;else update public.requests set is_hidden=true where id=v_row.target_id;end if;
   end if;
   update hochu_social_private.reports set status=case when coalesce((p_data->>'hide')::boolean,false) then 'hidden' else 'dismissed' end,reviewer_id=v_actor,review_note=p_data->>'note',reviewed_at=clock_timestamp() where id=v_id;return '{}'::jsonb;
  end if;
  return coalesce((select jsonb_agg(x) from(select r.id,r.target_kind,r.target_id,r.reason,r.created_at,case r.target_kind when 'post' then (select body from hochu_social_private.posts where id=r.target_id) when 'comment' then (select body from hochu_social_private.comments where id=r.target_id) else (select title from public.requests where id=r.target_id) end as body from hochu_social_private.reports r where r.status='new' order by r.created_at limit 30 offset v_offset)x),'[]'::jsonb);
 end if;raise exception 'Неизвестное социальное действие';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_social_private.target_owner(p_kind text, p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$declare v_owner uuid;begin
 if p_kind='wish' then select buyer_id into v_owner from public.requests where id=p_id and status='open' and not is_hidden and (expires_at is null or expires_at>now());
 elsif p_kind='post' then select author_id into v_owner from hochu_social_private.posts where id=p_id and not hidden and (expires_at is null or expires_at>now());end if;
 if v_owner is not null and hochu_social_private.visible_user(v_owner) then return v_owner;end if;return null;end$function$
;

CREATE OR REPLACE FUNCTION hochu_social_private.tick()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_rule record;v_req record;v_product record;v_rec record;v_count integer:=0;
begin
 for v_rec in select * from hochu_social_private.recurring where enabled and next_at<=clock_timestamp() order by next_at limit 100 for update skip locked loop
  if not exists(select 1 from public.hochu_suspensions where user_id=v_rec.buyer_id) then insert into public.notifications(recipient_id,title,body) values(v_rec.buyer_id,'Пора повторить покупку','Откройте «Регулярные покупки»: '||left(v_rec.title,100)||'. Новое желание публикуется только после вашего подтверждения.');end if;
  update hochu_social_private.recurring set next_at=clock_timestamp()+make_interval(days=>v_rec.interval_days) where id=v_rec.id;v_count:=v_count+1;
 end loop;
 for v_rule in select rr.*,s.owner_id,s.city from hochu_social_private.rules rr join hochu_growth_private.shops s on s.id=rr.shop_id where s.active and (rr.monitor or rr.auto_drafts) and rr.next_run<=clock_timestamp() and hochu_social_private.plan(s.owner_id)>=1 and not exists(select 1 from public.hochu_suspensions where user_id=s.owner_id) order by rr.next_run limit 30 for update of rr skip locked loop
  for v_req in select r.* from public.requests r join hochu_growth_private.sharing sh on sh.request_id=r.id and sh.enabled left join hochu_social_private.qualification q on q.request_id=r.id where r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>clock_timestamp()) and r.buyer_id<>v_rule.owner_id and not hochu_workspace_private.blocked(r.buyer_id,v_rule.owner_id) and not exists(select 1 from public.hochu_suspensions where user_id=r.buyer_id) and not exists(select 1 from public.deals where request_id=r.id) and (v_rule.city='' or r.city=v_rule.city) and (v_rule.min_budget is null or r.budget>=v_rule.min_budget) and (v_rule.max_budget is null or r.budget<=v_rule.max_budget) and (q.deadline is null or q.deadline between current_date and current_date+v_rule.deadline_days) order by r.created_at desc limit 20 loop
   select p.* into v_product from hochu_growth_private.products p join hochu_workspace_private.category_map pc on pc.category=p.category join hochu_workspace_private.category_map rc on rc.category=v_req.category where p.shop_id=v_rule.shop_id and p.active and p.stock>0 and p.updated_at>clock_timestamp()-interval '24 hours' and p.price<=v_req.budget and pc.parent=rc.parent order by p.price limit 1;
   if v_product.id is null then continue;end if;
   if v_rule.auto_drafts and not exists(select 1 from public.offers where request_id=v_req.id and seller_id=v_rule.owner_id) and (select count(*) from hochu_growth_private.catalog_quotes where shop_id=v_rule.shop_id)<2000 then
    insert into hochu_growth_private.catalog_quotes(shop_id,request_id,product_id,price,terms) values(v_rule.shop_id,v_req.id,v_product.id,v_product.price,'В наличии: '||v_product.title||'. Цена '||v_product.price||' ₽. Доставку и гарантию согласуем отдельно.') on conflict(shop_id,request_id,product_id) do nothing;
   end if;
   if v_rule.monitor then insert into hochu_social_private.monitor_seen(shop_id,request_id) values(v_rule.shop_id,v_req.id) on conflict do nothing;if found then insert into public.notifications(recipient_id,request_id,title,body) values(v_rule.owner_id,v_req.id,'Расширенный мониторинг · совпадение','Найден актуальный товар вашего магазина в бюджете покупателя.');end if;end if;
  end loop;
  update hochu_social_private.rules set next_run=clock_timestamp()+interval '15 minutes' where shop_id=v_rule.shop_id;
 end loop;return jsonb_build_object('recurring_reminders',v_count);
end$function$
;

CREATE OR REPLACE FUNCTION hochu_social_private.visible_user(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select exists(select 1 from hochu_social_private.settings s where s.user_id=p_user and s.enabled) and not exists(select 1 from public.hochu_suspensions where user_id=p_user) and not hochu_workspace_private.blocked(auth.uid(),p_user)$function$
;

CREATE OR REPLACE FUNCTION hochu_test.finalize_deal(p_deal_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_deal hochu_test.deals%ROWTYPE;
  v_total integer;
  v_confirmed integer;
  v_declined integer;
  v_status text;
BEGIN
  SELECT *
  INTO v_deal
  FROM hochu_test.deals
  WHERE id = p_deal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deal not found';
  END IF;

  IF v_deal.status <> 'confirming' THEN
    RETURN v_deal.status;
  END IF;

  SELECT count(*)
  INTO v_total
  FROM hochu_test.buyers
  WHERE deal_id = p_deal_id;

  SELECT
    count(*) FILTER (
      WHERE decision = 'confirmed'
    ),
    count(*) FILTER (
      WHERE decision = 'declined'
    )
  INTO v_confirmed, v_declined
  FROM hochu_test.confirmations
  WHERE deal_id = p_deal_id;

  IF v_declined > 0 THEN
    v_status := 'cancelled';

  ELSIF v_total >= 2
    AND v_confirmed = v_total
    AND v_deal.confirmation_deadline >= now()
  THEN
    v_status := 'completed';

  ELSIF v_deal.confirmation_deadline < now()
  THEN
    v_status := 'expired';

  ELSE
    v_status := 'confirming';
  END IF;

  IF v_status <> 'confirming' THEN
    UPDATE hochu_test.deals
    SET status = v_status
    WHERE id = p_deal_id;
  END IF;

  RETURN v_status;
END;
$function$
;

CREATE OR REPLACE FUNCTION hochu_test.lock_deal_before_snapshot_115()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  -- Используем тот же замок строки сделки,
  -- что и при добавлении покупателей.
  PERFORM 1
  FROM hochu_test.deals
  WHERE id = NEW.deal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deal does not exist';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION hochu_test.prevent_late_buyer_insert_103()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_created_xid xid;
BEGIN
  SELECT xmin
  INTO v_created_xid
  FROM hochu_test.deals
  WHERE id = NEW.deal_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deal does not exist';
  END IF;

  IF v_created_xid <> pg_current_xact_id()::text::xid THEN
    RAISE EXCEPTION
      'Buyer snapshot is already locked';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION hochu_test.prevent_locked_buyer_insert_108()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  -- Блокируем строку сделки для сериализации
  -- операций фиксации и добавления покупателей.
  PERFORM 1
  FROM hochu_test.deals
  WHERE id = NEW.deal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deal does not exist';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM hochu_test.snapshot_locks_107
    WHERE deal_id = NEW.deal_id
  ) THEN
    RAISE EXCEPTION
      'Buyer snapshot is permanently locked';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION hochu_test.prevent_snapshot_lock_change_110()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  RAISE EXCEPTION
    'Buyer snapshot lock cannot be changed';
END;
$function$
;

CREATE OR REPLACE FUNCTION hochu_trade_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();rid uuid:=(p_data->>'request_id')::uuid;oid uuid:=(p_data->>'offer_id')::uuid;k text:=p_data->>'kind';ctx uuid:=(p_data->>'context_id')::uuid;sid uuid:=(p_data->>'seller_id')::uuid;r public.requests;o public.offers;d public.deals;f hochu_trade_private.feedback;w hochu_trade_private.watches;v hochu_trade_private.voices;reason text;pnote text;target numeric;flag boolean;result jsonb;p text;meta jsonb;mime text;bytes bigint;duration integer;mid uuid;finger text;
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 if p_action='meta' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>200 then raise exception 'До 200 предложений';end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'valid_until',x.valid_until,'quantity',x.quantity,'feedback',case when x.active then jsonb_build_object('reason',x.reason,'note',x.note) end)) from(
   select ofr.id,coalesce(ren.valid_until,ofr.valid_until) as valid_until,req.quantity,fb.active,fb.reason,fb.note
   from public.offers ofr join public.requests req on req.id=ofr.request_id
   left join hochu_trade_private.feedback fb on fb.offer_id=ofr.id
   left join hochu_trade_private.renewals ren on ren.offer_id=ofr.id
   where ofr.id in(select value::uuid from jsonb_array_elements_text(p_data->'ids'))
   and a in(ofr.seller_id,req.buyer_id) and not req.is_hidden and hochu_calls_private.allowed_pair(ofr.seller_id,req.buyer_id)
  )x),'[]'::jsonb);
 elsif p_action='renew' then
  select * into o from public.offers where id=oid;select * into r from public.requests where id=o.request_id for update;
  if o.seller_id is distinct from a or r.status<>'open' or r.is_hidden or not hochu_calls_private.allowed_pair(a,r.buyer_id) or exists(select 1 from public.deals where request_id=r.id) then raise exception 'Подтверждение цены недоступно' using errcode='42501';end if;
  if coalesce((select valid_until from hochu_trade_private.renewals where offer_id=oid),o.valid_until) is null or coalesce((select valid_until from hochu_trade_private.renewals where offer_id=oid),o.valid_until)>clock_timestamp() then raise exception 'Срок текущей цены ещё не истёк';end if;
  if (p_data->>'valid_until')::timestamptz<=clock_timestamp() or (p_data->>'valid_until')::timestamptz>clock_timestamp()+interval '90 days' or p_data->>'valid_until' is null then raise exception 'Укажите будущую дату, не дальше 90 дней';end if;
  insert into hochu_trade_private.renewals values(oid,(p_data->>'valid_until')::timestamptz) on conflict(offer_id) do update set valid_until=excluded.valid_until;
  perform hochu_trade_private.check_price(oid);return '{}'::jsonb;
 elsif p_action in('note_get','note_set') then
  if sid=a or not(exists(select 1 from public.offers ofr join public.requests req on req.id=ofr.request_id where ofr.seller_id=sid and req.buyer_id=a) or exists(select 1 from hochu_trade_private.notes where user_id=a and seller_id=sid)) then raise exception 'Продавец недоступен' using errcode='42501';end if;
  if p_action='note_set' then pnote:=btrim(coalesce(p_data->>'note',''));if char_length(pnote)>1000 then raise exception 'До 1000 символов';end if;if pnote='' then delete from hochu_trade_private.notes where user_id=a and seller_id=sid;else insert into hochu_trade_private.notes values(a,sid,pnote) on conflict(user_id,seller_id) do update set note=excluded.note;end if;end if;
  return jsonb_build_object('note',coalesce((select note from hochu_trade_private.notes where user_id=a and seller_id=sid),''));
 elsif p_action='feedback' then
  select * into o from public.offers where id=oid;select * into r from public.requests where id=o.request_id for update;
  if r.buyer_id is distinct from a or r.is_hidden or not hochu_calls_private.allowed_pair(a,o.seller_id) or exists(select 1 from public.deals where request_id=r.id) then raise exception 'Отказ сейчас недоступен' using errcode='42501';end if;
  flag:=coalesce((p_data->>'active')::boolean,true);reason:=coalesce(p_data->>'reason','unspecified');pnote:=btrim(coalesce(p_data->>'note',''));if reason not in('price','model','delivery','other','unspecified') or char_length(pnote)>300 then raise exception 'Проверьте причину и комментарий';end if;
  select * into f from hochu_trade_private.feedback where offer_id=oid;
  insert into hochu_trade_private.feedback(offer_id,buyer_id,reason,note,active) values(oid,a,reason,pnote,flag) on conflict(offer_id) do update set reason=excluded.reason,note=excluded.note,active=excluded.active,updated_at=clock_timestamp();
  if flag and (f.notified_at is null or f.notified_at<clock_timestamp()-interval '24 hours') then
   insert into public.notifications(recipient_id,request_id,offer_id,title,body) values(o.seller_id,r.id,o.id,'Покупатель отклонил предложение',case reason when 'price' then 'Не подошла цена' when 'model' then 'Не подошла модель или характеристики' when 'delivery' then 'Не подошли условия получения' when 'other' then 'Другая причина' else 'Причина не указана' end||case when pnote<>'' then ': '||pnote else '' end);
   update hochu_trade_private.feedback set notified_at=clock_timestamp() where offer_id=oid;
  end if;return '{}'::jsonb;
 elsif p_action in('watch_get','watch_set','stats') then
  select * into r from public.requests where id=rid;if r.buyer_id is distinct from a or r.is_hidden then raise exception 'Желание недоступно' using errcode='42501';end if;
  if p_action='stats' then
   return jsonb_build_object(
    'views',(select count(*) from hochu_guidance_private.seller_views sv where sv.request_id=rid and hochu_calls_private.allowed_pair(a,sv.viewer_id)),
    'offered_after_view',(select count(*) from hochu_guidance_private.seller_views sv where sv.request_id=rid and hochu_calls_private.allowed_pair(a,sv.viewer_id) and exists(select 1 from public.offers ofr where ofr.request_id=rid and ofr.seller_id=sv.viewer_id and ofr.created_at>=sv.seen_at)),
    'offers',(select count(*) from public.offers ofr where ofr.request_id=rid and hochu_calls_private.allowed_pair(a,ofr.seller_id)),
    'selected',(select count(*) from public.deals dl where dl.request_id=rid and hochu_calls_private.allowed_pair(dl.buyer_id,dl.seller_id)),
    'completed',(select count(*) from public.deals dl where dl.request_id=rid and dl.status='completed' and hochu_calls_private.allowed_pair(dl.buyer_id,dl.seller_id)));
  end if;
  if p_action='watch_set' then
   target:=(p_data->>'threshold')::numeric;flag:=coalesce((p_data->>'enabled')::boolean,true);if target is null or target<=0 or target>1000000000 or target<>trunc(target,2) then raise exception 'Укажите сумму от 0,01 до 1 000 000 000 ₽';end if;
   insert into hochu_trade_private.watches values(rid,a,target,flag,1) on conflict(request_id) do update set threshold=excluded.threshold,enabled=excluded.enabled,generation=case when watches.threshold is distinct from excluded.threshold or not watches.enabled and excluded.enabled then watches.generation+1 else watches.generation end;
   for oid in select id from public.offers where request_id=rid order by price,id loop perform hochu_trade_private.check_price(oid);end loop;
  end if;
  select * into w from hochu_trade_private.watches where request_id=rid;return jsonb_build_object('threshold',w.threshold,'enabled',coalesce(w.enabled,false));
 elsif p_action='handover' then
  select * into d from public.deals where id=(p_data->>'deal_id')::uuid and a in(buyer_id,seller_id);if d.id is null or not hochu_comfort_private.access('offer',d.offer_id,a) then raise exception 'Сделка недоступна' using errcode='42501';end if;
  select * into r from public.requests where id=d.request_id;select * into o from public.offers where id=d.offer_id;
  return jsonb_build_object('quantity',d.quantity,'price',coalesce(d.offer_price,o.price),'description',coalesce(d.offer_description,o.description),'city',r.city,'category',r.category,'offer_id',d.offer_id,'schedule',public.hochu_guidance_v32('get',jsonb_build_object('deal_id',d.id)));
 elsif p_action in('voice_send','voice_meta') then
  if not hochu_comfort_private.access(k,ctx,a) then raise exception 'Переписка недоступна' using errcode='42501';end if;
  if p_action='voice_meta' then
   if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>200 then raise exception 'До 200 сообщений';end if;
   return coalesce((select jsonb_agg(jsonb_build_object('message_id',x.message_id,'path',x.path,'mime',x.mime,'duration_ms',x.duration_ms,'size',x.size)) from hochu_trade_private.voices x where x.kind=k and x.context_id=ctx and x.message_id in(select value::uuid from jsonb_array_elements_text(p_data->'ids'))),'[]'::jsonb);
  end if;
  p:=p_data->>'path';duration:=(p_data->>'duration_ms')::integer;finger:=md5(jsonb_build_array(coalesce(p_data->>'body',''),p_data->>'reply_id')::text);
  if split_part(p,'/',1)<>a::text or split_part(p,'/',2)<>k or split_part(p,'/',3)<>ctx::text then raise exception 'Неверное вложение' using errcode='42501';end if;
  perform pg_advisory_xact_lock(hashtextextended('voice:'||p,0));select * into v from hochu_trade_private.voices where path=p;
  if found then if v.owner_id<>a or v.fingerprint<>finger then raise exception 'Запись уже отправлена с другой подписью';end if;return jsonb_build_object('id',v.message_id);end if;
  if not hochu_trade_private.voice_access(p,'write') or duration is null or duration not between 1 and 180000 then raise exception 'Нужна запись до трёх минут';end if;
  select metadata into meta from storage.objects where bucket_id='hochu-voice-v55' and name=p;mime:=lower(meta->>'mimetype');bytes:=(meta->>'size')::bigint;
  if mime is null or mime not in('audio/webm','audio/ogg','audio/mp4') or bytes is null or bytes not between 1 and 10485760 or (split_part(p,'.',2)='m4a' and mime<>'audio/mp4') or (split_part(p,'.',2)='webm' and mime<>'audio/webm') or (split_part(p,'.',2)='ogg' and mime<>'audio/ogg') then raise exception 'Файл записи не найден или имеет неверный формат';end if;
  result:=public.hochu_comfort_v54('send',jsonb_build_object('kind',k,'context_id',ctx,'token',p_data->>'token','reply_id',p_data->>'reply_id','body',coalesce(nullif(btrim(p_data->>'body'),''),'🎤 Голосовое сообщение')));mid:=(result->>'id')::uuid;
  insert into hochu_trade_private.voices values(k,ctx,mid,a,p,mime,bytes,duration,finger);return jsonb_build_object('id',mid);
 end if;
 raise exception 'Неизвестное действие';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_trade_private.check_price(oid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare o public.offers;r public.requests;w hochu_trade_private.watches;fresh integer;begin
 select * into o from public.offers where id=oid;select * into r from public.requests where id=o.request_id;
 select * into w from hochu_trade_private.watches where request_id=r.id for update;
 if not found or not w.enabled or r.status<>'open' or r.is_hidden or r.expires_at<=clock_timestamp() or o.price>w.threshold or coalesce((select valid_until from hochu_trade_private.renewals where offer_id=o.id),o.valid_until)<=clock_timestamp() or not hochu_calls_private.allowed_pair(r.buyer_id,o.seller_id) or exists(select 1 from hochu_trade_private.feedback where offer_id=o.id and active) then return;end if;
 insert into hochu_trade_private.price_notices values(r.id,o.id,w.generation) on conflict do nothing;get diagnostics fresh=row_count;
 if fresh>0 then insert into public.notifications(recipient_id,request_id,offer_id,title,body) values(r.buyer_id,r.id,o.id,'Цена достигла вашего порога','Предложение по желанию «'||left(r.title,80)||'»: '||o.price||' ₽ за всё количество, без доставки.');end if;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_trade_private.deal_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare q public.requests;o public.offers;begin
 select * into q from public.requests where id=new.request_id for update;select * into o from public.offers where id=new.offer_id and request_id=q.id;
 if o.id is null then raise exception 'Предложение недоступно' using errcode='42501';end if;
 if coalesce((select valid_until from hochu_trade_private.renewals where offer_id=o.id),o.valid_until)<=clock_timestamp() then raise exception 'Срок действия предложения истёк. Уточните новую цену в чате';end if;
 if exists(select 1 from hochu_trade_private.feedback where offer_id=o.id and active) then raise exception 'Сначала верните предложение на рассмотрение';end if;
 new.quantity:=q.quantity;new.offer_price:=o.price;new.offer_description:=o.description;return new;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_trade_private.offer_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare ends timestamptz;begin
 if tg_op='UPDATE' and new.valid_until is distinct from old.valid_until then raise exception 'Срок предложения фиксируется при отправке';end if;
 if tg_op='INSERT' and new.valid_until is not null then
  if new.valid_until<=clock_timestamp() or new.valid_until>clock_timestamp()+interval '90 days' then raise exception 'Срок предложения должен быть в будущем, не дальше 90 дней';end if;
  select ends_at into ends from hochu_auction_private.auctions where request_id=new.request_id;
  if ends is not null and new.valid_until<ends then raise exception 'Цена должна действовать как минимум до окончания торгов';end if;
 end if;return new;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_trade_private.price_trigger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$begin perform hochu_trade_private.check_price(new.id);return new;end$function$
;

CREATE OR REPLACE FUNCTION hochu_trade_private.quantity_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$begin
 if new.quantity<>old.quantity then raise exception 'Количество фиксируется при публикации. Создайте новое желание для другого количества';end if;return new;end$function$
;

CREATE OR REPLACE FUNCTION hochu_trade_private.voice_access(p_path text, mode text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$declare a uuid:=auth.uid();k text;ctx uuid;begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() or p_path!~'^[0-9a-f-]{36}/(direct|offer)/[0-9a-f-]{36}/[0-9a-f-]{36}\.(webm|ogg|m4a)$' then return false;end if;
 k:=split_part(p_path,'/',2);ctx:=split_part(p_path,'/',3)::uuid;
 if mode='delete' then return split_part(p_path,'/',1)=a::text and not exists(select 1 from hochu_trade_private.voices where path=p_path);end if;
 if not hochu_comfort_private.access(k,ctx,a) then return false;end if;
 if mode='write' then return split_part(p_path,'/',1)=a::text and not exists(select 1 from hochu_trade_private.voices where path=p_path) and (select count(*) from storage.objects where bucket_id='hochu-voice-v55' and split_part(name,'/',1)=a::text)<200;
 elsif mode='delete' then return split_part(p_path,'/',1)=a::text and not exists(select 1 from hochu_trade_private.voices where path=p_path);
 else return split_part(p_path,'/',1)=a::text or exists(select 1 from hochu_trade_private.voices where path=p_path and kind=k and context_id=ctx);end if;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_trade_private.voice_deleted()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$begin delete from hochu_trade_private.voices where kind=case when tg_table_name='messages' then 'offer' else 'direct' end and message_id=old.id;return old;end$function$
;

CREATE OR REPLACE FUNCTION hochu_workspace_private.api(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare actor uuid:=auth.uid();id uuid;other uuid;d public.deals%rowtype;f hochu_workspace_private.flow%rowtype;is_buyer boolean;service boolean;next_stage text;step text;reason text;result jsonb;pref hochu_workspace_private.preferences%rowtype;values_text text[];item text;amount numeric;o public.offers%rowtype;
begin
 if p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'Некорректные параметры';end if;
 if p_action='trust' then
  id:=(p_data->>'seller_id')::uuid;
  if not exists(select 1 from public.profiles where profiles.id=id) or exists(select 1 from public.hochu_suspensions where user_id=id) then raise exception 'Профиль недоступен' using errcode='42501';end if;
  return jsonb_build_object('seller_id',id,'registered_at',(select created_at from auth.users where users.id=id),'phone_verified',exists(select 1 from auth.users where users.id=id and phone_confirmed_at is not null and coalesce(phone,'')<>''),'completed_deals',(select count(*) from public.deals where seller_id=id and status='completed'),'reviews',coalesce((select jsonb_agg(x) from (select sr.id,sr.rating,sr.comment,sr.created_at,'Подтверждённая завершённая сделка'::text as deal_label from public.seller_reviews sr join public.deals dd on dd.id=sr.deal_id where dd.status='completed' and sr.seller_id=id and dd.seller_id=id order by sr.created_at desc limit 10)x),'[]'::jsonb));
 end if;
 if actor is null then raise exception 'Войдите в аккаунт' using errcode='42501';end if;
 if p_action not in ('deal_get','block_list','preferences_get','hidden_list','templates_get','floor_get','stats','discover') and not public.hochu_account_active_v10() then raise exception 'Аккаунт ограничен' using errcode='42501';end if;
 if p_action in ('deal_get','deal_step') then
  id:=(p_data->>'deal_id')::uuid;
  if p_action='deal_step' then select * into d from public.deals where deals.id=id for update;else select * into d from public.deals where deals.id=id;end if;
  if not found or actor not in (d.buyer_id,d.seller_id) then raise exception 'Сделка недоступна' using errcode='42501';end if;
  select * into f from hochu_workspace_private.flow where deal_id=id;
  is_buyer:=actor=d.buyer_id;
  select coalesce(m.service,false) into service from public.requests r left join hochu_workspace_private.category_map m on m.category=r.category where r.id=d.request_id;
  if p_action='deal_step' then
   if f.revision is distinct from (p_data->>'revision')::bigint then raise exception 'Этап изменился. Обновите сделку' using errcode='40001';end if;
   if f.stage in ('completed','cancelled') then raise exception 'Сделка уже завершена';end if;
   step:=p_data->>'step';next_stage:=null;reason:=btrim(coalesce(p_data->>'reason',''));
   if step='agree' and f.stage='selected' then
    if (is_buyer and f.buyer_agreed) or (not is_buyer and f.seller_agreed) then raise exception 'Согласие уже сохранено';end if;
    if is_buyer then f.buyer_agreed:=true;else f.seller_agreed:=true;end if;
    next_stage:=case when f.buyer_agreed and f.seller_agreed then 'agreed' else 'selected' end;
   elsif step in ('ready','shipped') and not service and not is_buyer and f.stage='agreed' then next_stage:=step;
   elsif step='shipped' and not service and not is_buyer and f.stage='ready' then next_stage:='shipped';
   elsif step='started' and service and not is_buyer and f.stage='agreed' then next_stage:='started';
   elsif step='work_done' and service and not is_buyer and f.stage='started' then next_stage:='work_done';
   elsif step='received' and is_buyer and ((not service and f.stage in ('ready','shipped')) or (service and f.stage='work_done')) then next_stage:='received';
   elsif step='complete' and is_buyer and f.stage='received' then
    perform public.hochu_complete_deal_v8(id);return hochu_workspace_private.api('deal_get',jsonb_build_object('deal_id',id));
   elsif step='cancel' then
    if char_length(reason)<5 or char_length(reason)>500 then raise exception 'Причина отмены — от 5 до 500 символов';end if;
    next_stage:='cancelled';
   end if;
   if next_stage is null then raise exception 'Этот переход недоступен вашей роли на текущем этапе' using errcode='42501';end if;
   update hochu_workspace_private.flow set stage=next_stage,buyer_agreed=f.buyer_agreed,seller_agreed=f.seller_agreed,revision=revision+1,cancel_reason=case when step='cancel' then reason else null end,updated_at=clock_timestamp() where deal_id=id;
   if step='cancel' then update public.deals set status='cancelled' where deals.id=id;end if;
   insert into hochu_workspace_private.events(deal_id,actor_id,stage,note) values(id,actor,case when step='agree' and next_stage='selected' then 'agreement' else next_stage end,case when step='cancel' then reason else '' end);
   insert into public.notifications(recipient_id,offer_id,request_id,title,body) values(case when is_buyer then d.seller_id else d.buyer_id end,d.offer_id,d.request_id,'Обновлён этап сделки',case next_stage when 'cancelled' then 'Участник отменил сделку. Причина указана в истории.' when 'agreed' then 'Обе стороны согласовали условия.' when 'received' then 'Покупатель подтвердил получение.' else 'Откройте сделку, чтобы посмотреть новый этап.' end);
   select * into f from hochu_workspace_private.flow where deal_id=id;
  end if;
  return jsonb_build_object('deal_id',d.id,'offer_id',d.offer_id,'request_id',d.request_id,'title',(select title from public.requests where requests.id=d.request_id),'stage',f.stage,'revision',f.revision,'buyer_agreed',f.buyer_agreed,'seller_agreed',f.seller_agreed,'is_buyer',is_buyer,'service',service,'cancel_reason',f.cancel_reason,'events',coalesce((select jsonb_agg(jsonb_build_object('stage',e.stage,'note',e.note,'actor',case when e.actor_id=d.buyer_id then 'buyer' else 'seller' end,'created_at',e.created_at) order by e.id) from hochu_workspace_private.events e where e.deal_id=id),'[]'::jsonb));
 elsif p_action='block_set' then
  other:=(p_data->>'user_id')::uuid;if other is null or other=actor then raise exception 'Выберите другого пользователя';end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text||':blocks',0));
  if coalesce((p_data->>'blocked')::boolean,true) then
   if not exists(select 1 from auth.users where users.id=other) then raise exception 'Пользователь недоступен';end if;
   if (select count(*) from hochu_workspace_private.blocks where owner_id=actor)>=200 and not exists(select 1 from hochu_workspace_private.blocks where owner_id=actor and other_id=other) then raise exception 'Не более 200 пользователей';end if;
   insert into hochu_workspace_private.blocks(owner_id,other_id) values(actor,other) on conflict do nothing;
  else delete from hochu_workspace_private.blocks where owner_id=actor and other_id=other;end if;return '{}'::jsonb;
 elsif p_action='block_list' then
  return coalesce((select jsonb_agg(jsonb_build_object('user_id',b.other_id,'name',coalesce(p.display_name,'Пользователь'),'created_at',b.created_at) order by b.created_at desc) from hochu_workspace_private.blocks b left join public.profiles p on p.id=b.other_id where b.owner_id=actor),'[]'::jsonb);
 elsif p_action in ('preferences_get','preferences_set') then
  if p_action='preferences_set' then
   foreach item in array array['categories','cities','brands'] loop
    if jsonb_typeof(p_data->item) is distinct from 'array' or jsonb_array_length(p_data->item)>30 then raise exception 'До 30 значений в каждом списке';end if;
    if exists(select 1 from jsonb_array_elements(p_data->item) x where jsonb_typeof(x)<>'string' or char_length(btrim(x#>>'{}')) not between 1 and 100) then raise exception 'Проверьте значения подбора';end if;
   end loop;
   insert into hochu_workspace_private.preferences(user_id,categories,cities,brands) values(actor,array(select distinct btrim(x) from jsonb_array_elements_text(p_data->'categories') x),array(select distinct btrim(x) from jsonb_array_elements_text(p_data->'cities') x),array(select distinct btrim(x) from jsonb_array_elements_text(p_data->'brands') x)) on conflict(user_id) do update set categories=excluded.categories,cities=excluded.cities,brands=excluded.brands;
  end if;
  return coalesce((select to_jsonb(p)-'user_id' from hochu_workspace_private.preferences p where user_id=actor),'{"categories":[],"cities":[],"brands":[]}'::jsonb);
 elsif p_action='hide_set' then
  id:=(p_data->>'request_id')::uuid;
  if coalesce((p_data->>'hidden')::boolean,true) then
   if not exists(select 1 from public.requests where requests.id=id and buyer_id<>actor and not is_hidden and status='open' and (expires_at is null or expires_at>clock_timestamp())) then raise exception 'Желание недоступно';end if;
   perform pg_advisory_xact_lock(hashtextextended(actor::text||':hidden',0));
   if (select count(*) from hochu_workspace_private.hidden where user_id=actor)>=500 then raise exception 'До 500 скрытых желаний';end if;
   insert into hochu_workspace_private.hidden(user_id,request_id) values(actor,id) on conflict do nothing;
  else delete from hochu_workspace_private.hidden where user_id=actor and request_id=id;end if;return '{}'::jsonb;
 elsif p_action='hidden_list' then
  return coalesce((select jsonb_agg(jsonb_build_object('request_id',h.request_id,'title',case when r.is_hidden then 'Недоступное желание' else r.title end)) from hochu_workspace_private.hidden h join public.requests r on r.id=h.request_id where h.user_id=actor),'[]'::jsonb);
 elsif p_action='discover' then
  select * into pref from hochu_workspace_private.preferences where user_id=actor;
  id:=nullif(p_data->>'similar_to','')::uuid;
  if id is not null and not exists(select 1 from public.requests r where r.id=id and not r.is_hidden and r.status='open' and (r.expires_at is null or r.expires_at>clock_timestamp())) then raise exception 'Исходное желание недоступно';end if;
  return coalesce((select jsonb_agg(to_jsonb(x)) from (select r.* from public.requests r left join hochu_workspace_private.category_map m on m.category=r.category
   where r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>clock_timestamp()) and r.buyer_id<>actor and not hochu_workspace_private.blocked(actor,r.buyer_id)
   and not exists(select 1 from public.deals where request_id=r.id) and not exists(select 1 from hochu_workspace_private.hidden where user_id=actor and request_id=r.id)
   and (id is null or (r.id<>id and coalesce(m.parent,r.category)=(select coalesce(mm.parent,rr.category) from public.requests rr left join hochu_workspace_private.category_map mm on mm.category=rr.category where rr.id=id)))
   and (id is not null or cardinality(pref.categories) is null or cardinality(pref.categories)=0 or r.category=any(pref.categories) or m.parent=any(pref.categories))
   and (id is not null or cardinality(pref.cities) is null or cardinality(pref.cities)=0 or lower(r.city)=any(array(select lower(c) from unnest(pref.cities)c)))
   and (id is not null or cardinality(pref.brands) is null or cardinality(pref.brands)=0 or exists(select 1 from unnest(pref.brands)b where lower(split_part(split_part(r.description,'Бренд / марка: ',2),E'\n',1))=lower(b)))
   order by case when id is not null and r.city=(select city from public.requests where requests.id=id) then 0 else 1 end,r.created_at desc,r.id limit 100)x),'[]'::jsonb);
 elsif p_action='templates_get' then
  return coalesce((select jsonb_agg(to_jsonb(t)-'user_id' order by t.created_at desc) from hochu_workspace_private.templates t where user_id=actor),'[]'::jsonb);
 elsif p_action='templates_save' then
  perform pg_advisory_xact_lock(hashtextextended(actor::text||':templates',0));
  if (select count(*) from hochu_workspace_private.templates where user_id=actor)>=20 then raise exception 'До 20 шаблонов';end if;
  insert into hochu_workspace_private.templates(user_id,title,body) values(actor,btrim(p_data->>'title'),btrim(p_data->>'body')) returning templates.id into id;return to_jsonb(id);
 elsif p_action='templates_delete' then
  delete from hochu_workspace_private.templates where templates.id=(p_data->>'id')::uuid and user_id=actor;return '{}'::jsonb;
 elsif p_action in ('floor_get','floor_set') then
  id:=(p_data->>'offer_id')::uuid;select * into o from public.offers where offers.id=id for update;
  if not found or o.seller_id<>actor then raise exception 'Предложение недоступно' using errcode='42501';end if;
  if p_action='floor_set' then
   amount:=nullif(p_data->>'amount','')::numeric;
   if amount is null then delete from hochu_workspace_private.floors where offer_id=id;
   else if amount<1 or amount>o.price or amount<>round(amount,2) then raise exception 'Предел — от 1 ₽ до текущей цены, не больше двух знаков после запятой';end if;
    insert into hochu_workspace_private.floors(offer_id,amount) values(id,amount) on conflict(offer_id) do update set amount=excluded.amount;
   end if;
  end if;
  return jsonb_build_object('offer_id',id,'amount',(select ff.amount from hochu_workspace_private.floors ff where offer_id=id));
 elsif p_action='stats' then
  return jsonb_build_object('offers',(select count(*) from public.offers where seller_id=actor),'selected',(select count(*) from public.deals where seller_id=actor),'completed',(select count(*) from public.deals where seller_id=actor and status='completed'),'cancelled',(select count(*) from public.deals where seller_id=actor and status='cancelled'),'active',(select count(*) from public.deals where seller_id=actor and status='selected'),'average_rating',(select round(avg(rating),2) from public.seller_reviews where seller_id=actor),'reviews',(select count(*) from public.seller_reviews where seller_id=actor));
 end if;
 raise exception 'Неизвестное действие';
end$function$
;

CREATE OR REPLACE FUNCTION hochu_workspace_private.blocked(a uuid, b uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select exists(select 1 from hochu_workspace_private.blocks where (owner_id=a and other_id=b) or (owner_id=b and other_id=a)) or exists(select 1 from hochu_deletion_private.markers where user_id in(a,b))$function$
;

CREATE OR REPLACE FUNCTION hochu_workspace_private.guard_contact()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid;b uuid;floor_price numeric;
begin
 if tg_table_name='offers' then a:=new.seller_id;select buyer_id into b from public.requests where id=new.request_id;
  if tg_op='UPDATE' then select amount into floor_price from hochu_workspace_private.floors where offer_id=new.id;if new.price<floor_price then raise exception 'Цена ниже вашего личного предела' using errcode='23514';end if;end if;
 elsif tg_table_name='messages' then select seller_id,r.buyer_id into a,b from public.offers o join public.requests r on r.id=o.request_id where o.id=new.offer_id;
 elsif tg_table_name='hochu_direct_chats_v237' then a:=new.user_low;b:=new.user_high;
 elsif tg_table_name='hochu_direct_messages_v237' then select user_low,user_high into a,b from public.hochu_direct_chats_v237 where id=new.chat_id;
 elsif tg_table_name='questions' then a:=new.author_id;select buyer_id into b from public.requests where id=new.request_id;
 elsif tg_table_name='deals' then a:=new.buyer_id;b:=new.seller_id;
 end if;
 if hochu_workspace_private.blocked(a,b) then raise exception 'Взаимодействие с этим пользователем ограничено' using errcode='42501';end if;
 return new;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_workspace_private.guard_deal_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f hochu_workspace_private.flow%rowtype;
begin
 if tg_op='INSERT' then
  insert into hochu_workspace_private.flow(deal_id) values(new.id);
  insert into hochu_workspace_private.events(deal_id,actor_id,stage) values(new.id,auth.uid(),'selected');return new;
 end if;
 if new.status is not distinct from old.status then return new;end if;
 select * into f from hochu_workspace_private.flow where deal_id=old.id for update;
 if old.status<>'selected' or not public.hochu_account_active_v10() then raise exception 'Сделка уже завершена или аккаунт недоступен' using errcode='42501';end if;
 if new.status='completed' and (new.buyer_id is distinct from auth.uid() or f.stage is distinct from 'received') then raise exception 'Сначала покупатель должен подтвердить получение' using errcode='42501';end if;
 if new.status='cancelled' and (auth.uid() is null or auth.uid() not in (old.buyer_id,old.seller_id) or f.stage is distinct from 'cancelled' or char_length(coalesce(f.cancel_reason,''))<5) then raise exception 'Укажите причину отмены через этапы сделки' using errcode='42501';end if;
 if new.status='completed' then update hochu_workspace_private.flow set stage='completed',revision=revision+1,updated_at=clock_timestamp() where deal_id=old.id;
  insert into hochu_workspace_private.events(deal_id,actor_id,stage) values(old.id,auth.uid(),'completed');
 end if;
 return new;
end$function$
;

CREATE OR REPLACE FUNCTION hochu_workspace_private.guard_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not public.hochu_account_active_v10() or not exists(select 1 from public.deals d where d.id=new.deal_id and d.buyer_id=auth.uid() and new.buyer_id=d.buyer_id and new.seller_id=d.seller_id and d.status='completed') then raise exception 'Отзыв доступен покупателю после завершения сделки' using errcode='42501';end if;return new;
end$function$
;

CREATE OR REPLACE FUNCTION public.gimi_buyer_v58(p_action text DEFAULT 'quota'::text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select gimi_buyer_private.api(p_action)$function$
;

CREATE OR REPLACE FUNCTION public.gimi_journey_v59(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select gimi_journey_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.gimi_launch_v62(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select gimi_launch_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.gimi_push_hook_v67(p_secret text, p_gone text[] DEFAULT '{}'::text[])
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v text;
begin
  select value into v from gimi_private.push_config_v67 where key = 'hook_secret';
  if v is null or p_secret is null or v <> p_secret then return false; end if;
  if coalesce(array_length(p_gone, 1), 0) > 0 then
    delete from gimi_private.push_subscriptions_v67 where endpoint = any(p_gone);
  end if;
  return true;
end $function$
;

CREATE OR REPLACE FUNCTION public.gimi_push_v67(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_endpoint text := p_data->>'endpoint';
  v_last timestamptz;
begin
  if v_uid is null then raise exception 'Login required' using errcode = '42501'; end if;
  if p_action = 'subscribe' then
    if v_endpoint is null or char_length(v_endpoint) not between 20 and 2000 or v_endpoint !~ '^https://\S+$'
       or coalesce(p_data->>'p256dh', '') = '' or coalesce(p_data->>'auth', '') = '' then
      raise exception 'Invalid subscription' using errcode = '22023';
    end if;
    delete from gimi_private.push_subscriptions_v67 where id in (
      select id from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint <> v_endpoint
      order by created_at desc offset 9);
    insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth, user_agent)
    values (v_uid, v_endpoint, p_data->>'p256dh', p_data->>'auth', left(coalesce(p_data->>'user_agent', ''), 300))
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
    return jsonb_build_object('subscribed', true);
  elsif p_action = 'unsubscribe' then
    delete from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint = v_endpoint;
    return jsonb_build_object('subscribed', false);
  elsif p_action = 'status' then
    return jsonb_build_object(
      'devices', (select count(*) from gimi_private.push_subscriptions_v67 where user_id = v_uid),
      'this_device', exists(select 1 from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint = v_endpoint));
  elsif p_action = 'test' then
    select max(last_test_at) into v_last from gimi_private.push_subscriptions_v67 where user_id = v_uid;
    if v_last is not null and v_last > now() - interval '20 seconds' then
      raise exception 'Too many test notifications' using errcode = '54000';
    end if;
    update gimi_private.push_subscriptions_v67 set last_test_at = now() where user_id = v_uid;
    if not found then raise exception 'No devices' using errcode = 'P0002'; end if;
    perform gimi_private.push_dispatch_v67(v_uid, 'Гими', 'Уведомления работают. Так придёт новое предложение продавца.', 'test');
    return jsonb_build_object('sent', true);
  end if;
  raise exception 'Unknown action' using errcode = '22023';
end $function$
;

CREATE OR REPLACE FUNCTION public.gimi_select_offer_v58(p_offer_id uuid, p_expected_price numeric, p_expected_description text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select gimi_buyer_private.select_offer(p_offer_id,p_expected_price,p_expected_description)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_account_active_v10()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select auth.uid() is not null and exists(select 1 from auth.users where id=auth.uid()) and not exists(select 1 from public.hochu_suspensions where user_id=auth.uid()) and hochu_deletion_private.allowed()$function$
;

CREATE OR REPLACE FUNCTION public.hochu_admin_action_v10(p_action text, p_target uuid, p_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_admin uuid := auth.uid();
  v_reason text;
  v_details jsonb := '{}'::jsonb;
BEGIN
  IF v_admin IS NULL
     OR NOT COALESCE(public.hochu_is_admin(), false)
  THEN
    RAISE EXCEPTION 'Доступ запрещён'
      USING ERRCODE = '42501';
  END IF;

  IF p_target IS NULL THEN
    RAISE EXCEPTION 'Не указана цель действия'
      USING ERRCODE = '22023';
  END IF;

  IF p_action = 'hide_request' THEN

    v_reason := pg_catalog.btrim(
      COALESCE(p_reason, '')
    );

    IF pg_catalog.char_length(v_reason) < 8
       OR pg_catalog.char_length(v_reason) > 500
    THEN
      RAISE EXCEPTION
        'Укажите причину скрытия (8–500 символов)'
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.requests
    SET is_hidden = true
    WHERE id = p_target
      AND is_hidden IS DISTINCT FROM true;

    IF NOT FOUND THEN
      IF EXISTS (
        SELECT 1 FROM public.requests
        WHERE id = p_target
      ) THEN
        RAISE EXCEPTION 'Заявка уже скрыта';
      END IF;

      RAISE EXCEPTION 'Заявка не найдена';
    END IF;

    v_details := pg_catalog.jsonb_build_object(
      'reason', v_reason
    );

  ELSIF p_action = 'show_request' THEN

    UPDATE public.requests
    SET is_hidden = false
    WHERE id = p_target
      AND is_hidden IS DISTINCT FROM false;

    IF NOT FOUND THEN
      IF EXISTS (
        SELECT 1 FROM public.requests
        WHERE id = p_target
      ) THEN
        RAISE EXCEPTION 'Заявка уже видима';
      END IF;

      RAISE EXCEPTION 'Заявка не найдена';
    END IF;

    v_reason := pg_catalog.left(
      pg_catalog.btrim(COALESCE(p_reason, '')),
      500
    );

    IF v_reason <> '' THEN
      v_details := pg_catalog.jsonb_build_object(
        'reason', v_reason
      );
    END IF;

  ELSIF p_action = 'suspend_user' THEN

    IF p_target = v_admin THEN
      RAISE EXCEPTION 'Нельзя заблокировать себя';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.hochu_owners
      WHERE user_id = p_target
    ) THEN
      RAISE EXCEPTION
        'Нельзя заблокировать владельца';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.hochu_admins
      WHERE user_id = p_target
    ) THEN
      RAISE EXCEPTION
        'Нельзя заблокировать администратора';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = p_target
    ) THEN
      RAISE EXCEPTION 'Пользователь не найден';
    END IF;

    v_reason := pg_catalog.left(
      COALESCE(
        NULLIF(pg_catalog.btrim(p_reason), ''),
        'Нарушение правил платформы'
      ),
      500
    );

    INSERT INTO public.hochu_suspensions (
      user_id, reason
    )
    VALUES (p_target, v_reason)
    ON CONFLICT (user_id)
    DO UPDATE SET
      reason = EXCLUDED.reason,
      created_at = now();

    v_details := pg_catalog.jsonb_build_object(
      'reason', v_reason
    );

  ELSIF p_action = 'unsuspend_user' THEN

    DELETE FROM public.hochu_suspensions
    WHERE user_id = p_target;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Аккаунт уже не ограничен';
    END IF;

  ELSIF p_action = 'resolve_report' THEN

    UPDATE public.hochu_reports
    SET status = 'resolved',
        reviewed_at = now()
    WHERE id = p_target
      AND status IS DISTINCT FROM 'resolved';

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'Жалоба не найдена или уже рассмотрена';
    END IF;

  ELSIF p_action = 'dismiss_report' THEN

    UPDATE public.hochu_reports
    SET status = 'dismissed',
        reviewed_at = now()
    WHERE id = p_target
      AND status IS DISTINCT FROM 'dismissed';

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'Жалоба не найдена или уже отклонена';
    END IF;

  ELSE
    RAISE EXCEPTION 'Неизвестное действие'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.hochu_admin_audit_v16 (
    admin_id,
    action,
    target_id,
    details
  )
  VALUES (
    v_admin,
    p_action,
    p_target,
    v_details
  );

END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_admin_audit_list_v161()
 RETURNS TABLE(id bigint, admin_id uuid, action text, target_id uuid, details jsonb, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.hochu_is_admin(), false) THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT a.id, a.admin_id, a.action, a.target_id, a.details, a.created_at
  FROM public.hochu_admin_audit_v16 AS a
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT 100;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_admin_request_history_v163(p_request_id uuid)
 RETURNS TABLE(id bigint, admin_id uuid, action text, target_id uuid, details jsonb, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

  IF auth.uid() IS NULL
     OR NOT COALESCE(
       public.hochu_is_admin(), false
     )
  THEN
    RAISE EXCEPTION
      'Administrator access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION
      'Request ID is required'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    a.id,
    a.admin_id,
    a.action,
    a.target_id,
    a.details,
    a.created_at
  FROM public.hochu_admin_audit_v16 a
  WHERE a.target_id = p_request_id
    AND a.action IN (
      'hide_request',
      'show_request'
    )
  ORDER BY
    a.created_at DESC,
    a.id DESC
  LIMIT 50;

END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_admin_suspensions_v10()
 RETURNS TABLE(user_id uuid, reason text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not public.hochu_is_admin() then raise exception 'Доступ запрещён'; end if;
 return query select s.user_id,s.reason,s.created_at from public.hochu_suspensions s order by s.created_at desc limit 200;
end $function$
;

CREATE OR REPLACE FUNCTION public.hochu_ai_claim_v171()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Login required'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.hochu_suspensions s
    WHERE s.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'Account is restricted'
      USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'ai-v171:' || v_uid::text, 0
    )
  );

  SELECT count(*)
  INTO v_count
  FROM public.hochu_ai_calls_v171
  WHERE user_id = v_uid
    AND created_at >
      pg_catalog.clock_timestamp()
      - interval '24 hours';

  IF v_count >= 12 THEN
    RAISE EXCEPTION
      'Daily AI limit reached (12 checks per 24 hours)'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.hochu_ai_calls_v171 (
    user_id
  )
  VALUES (v_uid);

  RETURN 11 - v_count;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_attention_calls_v53(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_calls_private.attention_v53(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_auction_feed_v245(p_request_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$select hochu_auction_private.feed(p_request_ids)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_auction_finish_v42(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_auction_private.finish_now_v42(p_request_id)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_auction_lower_v244(p_offer_id uuid, p_price numeric, p_expected_price numeric)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_auction_private.lower_bid(p_offer_id,p_price,p_expected_price)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_auction_start_v244(p_request_id uuid, p_hours integer, p_min_step numeric)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_auction_private.start_auction(p_request_id,p_hours,p_min_step)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_auction_state_v244(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_auction_private.state(p_request_id)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_business_api_v27(p_token text, p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$begin
 if p_action='demand_report' then perform public.hochu_shop_v26(p_token,'orders','{}'::jsonb);return public.hochu_social_v27('business_report',p_data);end if;
 return public.hochu_shop_v26(p_token,p_action,p_data);end$function$
;

CREATE OR REPLACE FUNCTION public.hochu_calls_v38(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_calls_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_can_post_v10(kind text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n integer; uid uuid := auth.uid();
begin
  if uid is null then return false; end if;
  if exists(select 1 from public.hochu_suspensions where user_id=uid) then return false; end if;
  if kind='request' then
    select count(*) into n from public.requests where buyer_id=uid and created_at>now()-interval '24 hours';
    return n < 10;
  elsif kind='offer' then
    select count(*) into n from public.offers where seller_id=uid and created_at>now()-interval '24 hours';
    return n < 30;
  elsif kind='message' then
    select count(*) into n from public.messages where sender_id=uid and created_at>now()-interval '1 hour';
    return n < 60;
  end if;
  return false;
end $function$
;

CREATE OR REPLACE FUNCTION public.hochu_chat_tools_v37(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_guidance_private.chat_tools_v37(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_comfort_v54(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_comfort_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_complete_deal_v8(p_deal_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid(); v_deal public.deals%rowtype;
begin
 if v_user is null then raise exception 'Требуется авторизация'; end if;
 select * into v_deal from public.deals where id=p_deal_id for update;
 if not found or v_deal.buyer_id<>v_user then raise exception 'Только покупатель может завершить сделку'; end if;
 if v_deal.status<>'selected' then raise exception 'Сделка уже завершена'; end if;
 update public.deals set status='completed',completed_at=now() where id=p_deal_id;
 insert into public.notifications(recipient_id,offer_id,title,body)
 values(v_deal.seller_id,v_deal.offer_id,'Сделка завершена','Покупатель подтвердил завершение сделки');
end; $function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_auto_open_internal_v212(p_campaign_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_campaign public.hochu_crowd_campaigns_v200%ROWTYPE;
  v_bid public.hochu_crowd_bids_v200%ROWTYPE;
  v_members integer;
  v_deal_id uuid;
BEGIN

  -- Блокируем кампанию от одновременных операций
  SELECT *
  INTO v_campaign
  FROM public.hochu_crowd_campaigns_v200
  WHERE id = p_campaign_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Проверяем статус и срок кампании
  IF v_campaign.status <> 'open'
     OR v_campaign.ends_at <= now()
  THEN
    RETURN NULL;
  END IF;

  -- Защита от повторного открытия v21.7
  IF EXISTS (
    SELECT 1
    FROM public.hochu_crowd_deals_v210
    WHERE campaign_id = p_campaign_id
      AND status IN ('confirming', 'completed')
  ) THEN
    RETURN NULL;
  END IF;

  -- Подсчитываем покупателей
  SELECT count(*)::integer
  INTO v_members
  FROM public.hochu_crowd_members_v200
  WHERE campaign_id = p_campaign_id;

  -- Выбираем лучшее подходящее предложение
  -- Исключаем заблокированных продавцов
  SELECT *
  INTO v_bid
  FROM public.hochu_crowd_bids_v200 b
  WHERE b.campaign_id = p_campaign_id
    AND b.auto_open_enabled IS TRUE
    AND b.min_buyers <= v_members
    AND NOT EXISTS (
      SELECT 1
      FROM public.hochu_suspensions s
      WHERE s.user_id = b.seller_id
    )
  ORDER BY
    b.unit_price ASC,
    b.min_buyers ASC,
    b.id ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Открываем подтверждение на 48 часов
  INSERT INTO public.hochu_crowd_deals_v210 (
    campaign_id,
    bid_id,
    seller_id,
    locked_price,
    min_buyers,
    status,
    confirmation_deadline
  )
  VALUES (
    p_campaign_id,
    v_bid.id,
    v_bid.seller_id,
    v_bid.unit_price,
    v_bid.min_buyers,
    'confirming',
    now() + interval '48 hours'
  )
  RETURNING id INTO v_deal_id;

  RETURN v_deal_id;

END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_bid_auto_trigger_v212()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

  PERFORM
    public.hochu_crowd_auto_open_internal_v212(
      NEW.campaign_id
    );

  RETURN NEW;

END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_bid_event_v203()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
  v_previous_price numeric;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RETURN NEW;
  END IF;

  -- Serialize with membership changes
  PERFORM 1
  FROM public.hochu_crowd_campaigns_v200
  WHERE id = NEW.campaign_id
  FOR UPDATE;

  SELECT count(*)::integer
    INTO v_count
  FROM public.hochu_crowd_members_v200
  WHERE campaign_id = NEW.campaign_id;

  -- Best price excluding the newly inserted bid
  SELECT min(b.unit_price)
    INTO v_previous_price
  FROM public.hochu_crowd_bids_v200 b
  WHERE b.campaign_id = NEW.campaign_id
    AND b.id <> NEW.id
    AND b.min_buyers <= v_count;

  PERFORM public.hochu_crowd_price_change_v203(
    NEW.campaign_id,
    v_previous_price
  );

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_bid_v200(p_campaign_id uuid, p_min_buyers integer, p_unit_price numeric, p_details text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_campaign public.hochu_crowd_campaigns_v200%ROWTYPE;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Login required'
      USING ERRCODE = '42501';
  END IF;

  -- Новая проверка блокировки
  IF NOT public.hochu_account_active_v10() THEN
    RAISE EXCEPTION 'Account suspended'
      USING ERRCODE = '42501';
  END IF;

  -- Serialize operations within one campaign
  SELECT *
  INTO v_campaign
  FROM public.hochu_crowd_campaigns_v200
  WHERE id = p_campaign_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_campaign.status <> 'open'
     OR v_campaign.ends_at <= now() THEN
    RAISE EXCEPTION 'Group not open'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_campaign.creator_id = v_uid
     OR EXISTS (
       SELECT 1
       FROM public.hochu_crowd_members_v200
       WHERE campaign_id = p_campaign_id
         AND buyer_id = v_uid
     ) THEN
    RAISE EXCEPTION 'Group buyer cannot bid'
      USING ERRCODE = '42501';
  END IF;

  IF p_min_buyers NOT BETWEEN 2
      AND v_campaign.target_size
     OR p_unit_price IS NULL
     OR p_unit_price < 1
     OR p_unit_price > 1000000000
     OR length(coalesce(p_details, '')) > 500 THEN
    RAISE EXCEPTION 'Invalid offer'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.hochu_crowd_bids_v200 (
    campaign_id,
    seller_id,
    min_buyers,
    unit_price,
    details
  )
  VALUES (
    p_campaign_id,
    v_uid,
    p_min_buyers,
    p_unit_price,
    coalesce(p_details, '')
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_broadcast_v204()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_campaign_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_campaign_id := OLD.campaign_id;
  ELSE
    v_campaign_id := NEW.campaign_id;
  END IF;

  IF v_campaign_id IS NOT NULL THEN
    PERFORM realtime.send(
      pg_catalog.jsonb_build_object(
        'campaign_id', v_campaign_id,
        'change', 'refresh'
      ),
      'crowd_refresh',
      'crowd:' || v_campaign_id::text,
      false
    );
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_capture_buyers_v214()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
BEGIN

  INSERT INTO public.hochu_crowd_deal_buyers_v214 (
    deal_id,
    buyer_id
  )
  SELECT
    NEW.id,
    m.buyer_id
  FROM public.hochu_crowd_members_v200 AS m
  WHERE m.campaign_id = NEW.campaign_id;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  IF v_count < NEW.min_buyers THEN
    RAISE EXCEPTION
      'Not enough captured buyers';
  END IF;

  RETURN NEW;

END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_confirmation_finalize_v215()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  -- После записи решения покупателя
  -- пересчитываем состояние сделки

  PERFORM
    public.hochu_crowd_finalize_internal_v215(
      NEW.deal_id
    );

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_confirmation_immutable_v214()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN IF TG_OP='DELETE' AND hochu_deletion_private.in_purge() THEN RETURN OLD;END IF;
  RAISE EXCEPTION
    'Buyer decision is final and cannot be changed';
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_create_v200(p_title text, p_category text, p_city text, p_description text, p_target_size integer, p_days integer DEFAULT 14)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Login required'
      USING ERRCODE = '42501';
  END IF;

  -- Новая проверка блокировки
  IF NOT public.hochu_account_active_v10() THEN
    RAISE EXCEPTION 'Account suspended'
      USING ERRCODE = '42501';
  END IF;

  IF length(btrim(coalesce(p_title, '')))
       NOT BETWEEN 5 AND 120
     OR length(btrim(coalesce(p_category, '')))
       NOT BETWEEN 2 AND 80
     OR length(btrim(coalesce(p_city, '')))
       NOT BETWEEN 2 AND 100
     OR length(coalesce(p_description, '')) > 1000
     OR p_target_size NOT BETWEEN 2 AND 100
     OR p_days NOT BETWEEN 1 AND 30
  THEN
    RAISE EXCEPTION 'Invalid campaign fields'
      USING ERRCODE = '22023';
  END IF;

  -- Сохраняем защиту от параллельного создания
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_uid::text, 200)
  );

  -- Не более трёх групп за 24 часа
  IF (
    SELECT count(*)
    FROM public.hochu_crowd_campaigns_v200
    WHERE creator_id = v_uid
      AND created_at > now() - interval '24 hours'
  ) >= 3 THEN
    RAISE EXCEPTION 'Daily group limit reached'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.hochu_crowd_campaigns_v200 (
    creator_id,
    title,
    category,
    city,
    description,
    target_size,
    ends_at
  )
  VALUES (
    v_uid,
    btrim(p_title),
    btrim(p_category),
    btrim(p_city),
    coalesce(p_description, ''),
    p_target_size,
    now() + make_interval(days => p_days)
  )
  RETURNING id INTO v_id;

  -- Создатель автоматически становится участником
  INSERT INTO public.hochu_crowd_members_v200 (
    campaign_id,
    buyer_id
  )
  VALUES (v_id, v_uid);

  RETURN v_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_deal_status_v213(p_campaign_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid;
  v_deal record;
  v_is_member boolean;
  v_my_decision text;
  v_confirmed bigint;
  v_declined bigint;
BEGIN
  v_user := auth.uid();

  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  SELECT
    d.id,
    d.campaign_id,
    d.bid_id,
    d.seller_id,
    d.locked_price,
    d.min_buyers,
    d.status,
    d.confirmation_deadline,
    d.created_at
  INTO v_deal
  FROM public.hochu_crowd_deals_v210 d
  WHERE d.campaign_id = p_campaign_id
  ORDER BY d.created_at DESC, d.id DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'has_deal', false
    );
  END IF;

  -- Проверяем состав именно этой сделки,
  -- а не текущий состав группы.
  SELECT EXISTS (
    SELECT 1
    FROM public.hochu_crowd_deal_buyers_v214 b
    WHERE b.deal_id = v_deal.id
      AND b.buyer_id = v_user
  )
  INTO v_is_member;

  -- Посторонним не раскрываем данные сделки.
  -- Возвращаем совместимый с сайтом ответ.
  IF NOT v_is_member
     AND v_deal.seller_id IS DISTINCT FROM v_user
  THEN
    RETURN jsonb_build_object(
      'has_deal', false
    );
  END IF;

  SELECT c.decision
  INTO v_my_decision
  FROM public.hochu_crowd_confirmations_v210 c
  WHERE c.deal_id = v_deal.id
    AND c.buyer_id = v_user
  ORDER BY c.responded_at DESC
  LIMIT 1;

  SELECT
    count(*) FILTER (
      WHERE c.decision = 'confirmed'
    ),
    count(*) FILTER (
      WHERE c.decision = 'declined'
    )
  INTO v_confirmed, v_declined
  FROM public.hochu_crowd_confirmations_v210 c
  WHERE c.deal_id = v_deal.id;

  RETURN jsonb_build_object(
    'has_deal', true,
    'deal_id', v_deal.id,
    'campaign_id', v_deal.campaign_id,
    'bid_id', v_deal.bid_id,
    'seller_id', v_deal.seller_id,
    'locked_price', v_deal.locked_price,
    'min_buyers', v_deal.min_buyers,
    'status', v_deal.status,
    'confirmation_deadline',
      v_deal.confirmation_deadline,
    'created_at', v_deal.created_at,
    'is_seller', v_deal.seller_id = v_user,
    'is_member', v_is_member,
    'my_decision', v_my_decision,
    'confirmed_count', v_confirmed,
    'declined_count', v_declined
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_expire_batch_v215()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_deal_id uuid;
  v_status text;
  v_processed integer := 0;
BEGIN
  -- Выбираем просроченные сделки
  -- и блокируем их для защиты от гонок

  FOR v_deal_id IN
    SELECT id
    FROM public.hochu_crowd_deals_v210
    WHERE status = 'confirming'
      AND confirmation_deadline <= now()
    ORDER BY confirmation_deadline, id
    LIMIT 100
    FOR UPDATE SKIP LOCKED
  LOOP

    -- Используем уже проверенную
    -- функцию определения итогового статуса

    v_status :=
      public.hochu_crowd_finalize_internal_v215(
        v_deal_id
      );

    IF v_status = 'expired' THEN
      v_processed := v_processed + 1;
    END IF;

  END LOOP;

  RETURN v_processed;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_favorites_v45(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_crowd_media_private.favorite_api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_finalize_internal_v215(p_deal_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_deal public.hochu_crowd_deals_v210%ROWTYPE;
  v_total bigint;
  v_confirmed bigint;
  v_declined bigint;
  v_next_status text;
BEGIN
  -- Блокируем сделку
  SELECT *
  INTO v_deal
  FROM public.hochu_crowd_deals_v210
  WHERE id = p_deal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deal not found';
  END IF;

  -- Финальный статус не меняем
  IF v_deal.status <> 'confirming' THEN
    RETURN v_deal.status;
  END IF;

  -- Количество покупателей из снимка
  SELECT count(*)
  INTO v_total
  FROM public.hochu_crowd_deal_buyers_v214
  WHERE deal_id = p_deal_id;

  -- Количество решений
  SELECT
    count(*) FILTER (
      WHERE decision = 'confirmed'
    ),
    count(*) FILTER (
      WHERE decision = 'declined'
    )
  INTO v_confirmed, v_declined
  FROM public.hochu_crowd_confirmations_v210
  WHERE deal_id = p_deal_id;

  -- Определяем итоговый статус
  IF v_declined > 0 THEN
    v_next_status := 'cancelled';

  ELSIF v_total > 0
        AND v_confirmed = v_total
        AND v_deal.confirmation_deadline > now()
  THEN
    v_next_status := 'completed';

  ELSIF v_deal.confirmation_deadline <= now() THEN
    v_next_status := 'expired';

  ELSE
    RETURN 'confirming';
  END IF;

  -- Сохраняем финальный статус
  UPDATE public.hochu_crowd_deals_v210
  SET
    status = v_next_status,
    updated_at = now()
  WHERE id = p_deal_id
    AND status = 'confirming';

  RETURN v_next_status;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_list_v200()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

SELECT COALESCE(
  jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'title', c.title,
      'category', c.category,
      'city', c.city,
      'description', c.description,
      'target_size', c.target_size,
      'ends_at', c.ends_at,
      'status', c.status,
      'created_at', c.created_at,

      'members', (
        SELECT count(*)
        FROM public.hochu_crowd_members_v200 m
        WHERE m.campaign_id = c.id
      ),

      'joined', COALESCE((
        SELECT EXISTS(
          SELECT 1
          FROM public.hochu_crowd_members_v200 m
          WHERE m.campaign_id = c.id
            AND m.buyer_id = auth.uid()
        )
      ), false),

      'creator',
        c.creator_id = auth.uid(),

      'bids', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', b.id,
            'seller_id', b.seller_id,
            'min_buyers', b.min_buyers,
            'unit_price', b.unit_price,
            'details', b.details,
            'created_at', b.created_at,
            'auto_open_enabled',
              b.auto_open_enabled
          )
          ORDER BY
            b.unit_price ASC,
            b.min_buyers ASC
        )
        FROM public.hochu_crowd_bids_v200 b
        WHERE b.campaign_id = c.id
          AND NOT EXISTS (
            SELECT 1
            FROM public.hochu_suspensions s
            WHERE s.user_id = b.seller_id
          )
      ), '[]'::jsonb)

    )
    ORDER BY c.created_at DESC
  ),
  '[]'::jsonb
)
FROM (
  SELECT *
  FROM public.hochu_crowd_campaigns_v200
  ORDER BY created_at DESC
  LIMIT 50
) c;

$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_member_auto_trigger_v212()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

  PERFORM
    public.hochu_crowd_auto_open_internal_v212(
      NEW.campaign_id
    );

  RETURN NEW;

END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_member_event_v203()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
  v_previous_price numeric;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RETURN NEW;
  END IF;

  SELECT count(*)::integer
    INTO v_count
  FROM public.hochu_crowd_members_v200
  WHERE campaign_id = NEW.campaign_id;

  -- Best price before this buyer joined
  SELECT min(b.unit_price)
    INTO v_previous_price
  FROM public.hochu_crowd_bids_v200 b
  WHERE b.campaign_id = NEW.campaign_id
    AND b.min_buyers <= v_count - 1;

  PERFORM public.hochu_crowd_price_change_v203(
    NEW.campaign_id,
    v_previous_price
  );

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_membership_v200(p_campaign_id uuid, p_join boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_campaign public.hochu_crowd_campaigns_v200%ROWTYPE;
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Login required'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_campaign
  FROM public.hochu_crowd_campaigns_v200
  WHERE id = p_campaign_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Group not found'
      USING ERRCODE = '22023';
  END IF;

  IF v_campaign.status <> 'open'
     OR v_campaign.ends_at <= now() THEN
    RAISE EXCEPTION 'Group closed'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_join IS NULL THEN
    RAISE EXCEPTION 'Choose join or leave'
      USING ERRCODE = '22023';
  END IF;

  IF p_join THEN

    -- Новая проверка: только при вступлении
    IF NOT public.hochu_account_active_v10() THEN
      RAISE EXCEPTION 'Account suspended'
        USING ERRCODE = '42501';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.hochu_crowd_bids_v200
      WHERE campaign_id = p_campaign_id
        AND seller_id = v_uid
    ) THEN
      RAISE EXCEPTION
        'Seller who bid cannot join as buyer'
        USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.hochu_crowd_members_v200
      WHERE campaign_id = p_campaign_id
        AND buyer_id = v_uid
    ) THEN
      SELECT count(*)
      INTO v_count
      FROM public.hochu_crowd_members_v200
      WHERE campaign_id = p_campaign_id;

      IF v_count >= v_campaign.target_size THEN
        RAISE EXCEPTION 'Group full'
          USING ERRCODE = 'P0001';
      END IF;

      INSERT INTO public.hochu_crowd_members_v200 (
        campaign_id, buyer_id
      )
      VALUES (p_campaign_id, v_uid);
    END IF;

  ELSE
    -- Выход остаётся доступным заблокированным
    IF v_uid = v_campaign.creator_id THEN
      RAISE EXCEPTION 'Creator cannot leave group'
        USING ERRCODE = 'P0001';
    END IF;

    DELETE FROM public.hochu_crowd_members_v200
    WHERE campaign_id = p_campaign_id
      AND buyer_id = v_uid;
  END IF;

  SELECT count(*)
  INTO v_count
  FROM public.hochu_crowd_members_v200
  WHERE campaign_id = p_campaign_id;

  RETURN pg_catalog.jsonb_build_object(
    'members', v_count,
    'joined', p_join
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_open_deal_v211(p_bid_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_bid record;
  v_campaign record;
  v_members integer;
  v_deal_id uuid;
BEGIN
  IF NOT public.hochu_account_active_v10() THEN
    RAISE EXCEPTION 'Account suspended'
      USING ERRCODE = '42501';
  END IF;


  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Требуется авторизация';
  END IF;

  SELECT *
  INTO v_bid
  FROM public.hochu_crowd_bids_v200
  WHERE id = p_bid_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Предложение не найдено';
  END IF;

  IF v_bid.seller_id <> auth.uid() THEN
    RAISE EXCEPTION 'Нет прав продавца';
  END IF;

  SELECT *
  INTO v_campaign
  FROM public.hochu_crowd_campaigns_v200
  WHERE id = v_bid.campaign_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_campaign.status <> 'open'
     OR v_campaign.ends_at <= now()
  THEN
    RAISE EXCEPTION 'Закупка закрыта';
  END IF;

  -- Запрещаем повторное открытие
  -- активной или завершённой сделки

  IF EXISTS (
    SELECT 1
    FROM public.hochu_crowd_deals_v210
    WHERE campaign_id = v_bid.campaign_id
      AND status IN ('confirming', 'completed')
  ) THEN
    RAISE EXCEPTION
      'В этой закупке уже есть активная или завершённая сделка';
  END IF;

  SELECT COUNT(*)::integer
  INTO v_members
  FROM public.hochu_crowd_members_v200
  WHERE campaign_id = v_bid.campaign_id;

  IF v_members < v_bid.min_buyers THEN
    RAISE EXCEPTION
      'Недостаточно участников';
  END IF;

  INSERT INTO public.hochu_crowd_deals_v210 (
    campaign_id,
    bid_id,
    seller_id,
    locked_price,
    min_buyers,
    status,
    confirmation_deadline
  )
  VALUES (
    v_bid.campaign_id,
    v_bid.id,
    v_bid.seller_id,
    v_bid.unit_price,
    v_bid.min_buyers,
    'confirming',
    now() + interval '48 hours'
  )
  RETURNING id INTO v_deal_id;

  RETURN v_deal_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_price_change_v203(p_campaign_id uuid, p_previous_price numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
  v_bid record;
  v_event_id bigint;
  v_title text;
BEGIN
  SELECT c.title
    INTO v_title
  FROM public.hochu_crowd_campaigns_v200 c
  WHERE c.id = p_campaign_id
    AND c.status = 'open'
    AND c.ends_at > now();

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT count(*)::integer
    INTO v_count
  FROM public.hochu_crowd_members_v200
  WHERE campaign_id = p_campaign_id;

  SELECT b.id, b.unit_price, b.min_buyers
    INTO v_bid
  FROM public.hochu_crowd_bids_v200 b
  WHERE b.campaign_id = p_campaign_id
    AND b.min_buyers <= v_count
  ORDER BY
    b.unit_price,
    b.min_buyers,
    b.created_at,
    b.id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Only notify for a newly available
  -- or strictly lower price.
  IF p_previous_price IS NOT NULL
     AND v_bid.unit_price >= p_previous_price THEN
    RETURN;
  END IF;

  INSERT INTO public.hochu_crowd_price_events_v203 (
    campaign_id,
    bid_id,
    unit_price,
    min_buyers,
    member_count
  )
  VALUES (
    p_campaign_id,
    v_bid.id,
    v_bid.unit_price,
    v_bid.min_buyers,
    v_count
  )
  ON CONFLICT (campaign_id, bid_id)
  DO NOTHING
  RETURNING id INTO v_event_id;

  -- Duplicate event: no repeated notifications
  IF v_event_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.notifications (
    recipient_id,
    title,
    body
  )
  SELECT
    m.buyer_id,
    '👥 ТОЛПОЙ · Новая доступная цена',
    'В закупке «' || left(v_title, 120)
    || '» доступна цена '
    || v_bid.unit_price::text
    || ' ₽ за штуку при '
    || v_bid.min_buyers::text
    || ' покупателях. '
    || 'Предложение не является подтверждённой сделкой.'
  FROM public.hochu_crowd_members_v200 m
  WHERE m.campaign_id = p_campaign_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_price_history_v203(p_campaign_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'price', x.unit_price,
        'min_buyers', x.min_buyers,
        'members', x.member_count,
        'created_at', x.created_at
      )
      ORDER BY x.created_at DESC, x.id DESC
    ),
    '[]'::jsonb
  )
  FROM (
    SELECT
      id, unit_price, min_buyers,
      member_count, created_at
    FROM public.hochu_crowd_price_events_v203
    WHERE campaign_id = p_campaign_id
    ORDER BY created_at DESC, id DESC
    LIMIT 30
  ) x;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_price_v202(p_campaign_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_campaign record;
  v_count integer;
  v_best record;
  v_next record;
BEGIN

  IF p_campaign_id IS NULL THEN
    RAISE EXCEPTION 'Не указана закупка';
  END IF;

  SELECT
    c.id,
    c.target_size,
    c.status,
    c.ends_at
  INTO v_campaign
  FROM public.hochu_crowd_campaigns_v200 c
  WHERE c.id = p_campaign_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Закупка не найдена';
  END IF;

  SELECT count(*)::integer
  INTO v_count
  FROM public.hochu_crowd_members_v200 m
  WHERE m.campaign_id = p_campaign_id;

  -- Best price from non-suspended sellers
  SELECT
    b.unit_price,
    b.min_buyers
  INTO v_best
  FROM public.hochu_crowd_bids_v200 b
  WHERE b.campaign_id = p_campaign_id
    AND b.min_buyers <= v_count
    AND NOT EXISTS (
      SELECT 1
      FROM public.hochu_suspensions s
      WHERE s.user_id = b.seller_id
    )
  ORDER BY
    b.unit_price ASC,
    b.min_buyers ASC,
    b.created_at ASC,
    b.id ASC
  LIMIT 1;

  -- Next better price threshold
  SELECT
    b.unit_price,
    b.min_buyers
  INTO v_next
  FROM public.hochu_crowd_bids_v200 b
  WHERE b.campaign_id = p_campaign_id
    AND b.min_buyers > v_count
    AND b.min_buyers <= v_campaign.target_size
    AND NOT EXISTS (
      SELECT 1
      FROM public.hochu_suspensions s
      WHERE s.user_id = b.seller_id
    )
    AND (
      v_best.unit_price IS NULL
      OR b.unit_price < v_best.unit_price
    )
  ORDER BY
    b.min_buyers ASC,
    b.unit_price ASC,
    b.created_at ASC,
    b.id ASC
  LIMIT 1;

  RETURN jsonb_build_object(
    'campaign_id', p_campaign_id,
    'status', v_campaign.status,
    'is_open',
      v_campaign.status = 'open'
      AND v_campaign.ends_at > now(),
    'members', v_count,
    'target_size', v_campaign.target_size,
    'best_price', v_best.unit_price,
    'best_min_buyers', v_best.min_buyers,
    'next_price', v_next.unit_price,
    'next_min_buyers', v_next.min_buyers,
    'people_needed',
      CASE
        WHEN v_next.min_buyers IS NULL
        THEN NULL
        ELSE greatest(
          v_next.min_buyers - v_count,
          0
        )
      END,
    'potential_saving',
      CASE
        WHEN v_best.unit_price IS NULL
          OR v_next.unit_price IS NULL
        THEN NULL
        ELSE
          v_best.unit_price
          - v_next.unit_price
      END
  );

END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_respond_deal_v211(p_deal_id uuid, p_decision text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_deal public.hochu_crowd_deals_v210%ROWTYPE;
  v_confirmation_id uuid;
BEGIN
  v_uid := auth.uid();

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Требуется авторизация'
      USING ERRCODE = '42501';
  END IF;

  IF p_decision IS NULL
     OR p_decision NOT IN ('confirmed', 'declined')
  THEN
    RAISE EXCEPTION 'Недопустимое решение';
  END IF;

  -- Блокировка сделки предотвращает гонку ответов
  SELECT *
  INTO v_deal
  FROM public.hochu_crowd_deals_v210
  WHERE id = p_deal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Сделка не найдена';
  END IF;

  IF v_deal.status IS DISTINCT FROM 'confirming'
     OR v_deal.confirmation_deadline IS NULL
     OR v_deal.confirmation_deadline <= now()
  THEN
    RAISE EXCEPTION 'Подтверждение закрыто';
  END IF;

  -- Только покупатель из снимка на момент открытия
  IF NOT EXISTS (
    SELECT 1
    FROM public.hochu_crowd_deal_buyers_v214 AS b
    WHERE b.deal_id = p_deal_id
      AND b.buyer_id = v_uid
  ) THEN
    RAISE EXCEPTION
      'Вы не входили в состав сделки при открытии'
      USING ERRCODE = '42501';
  END IF;

  -- Запрет повторного решения
  IF EXISTS (
    SELECT 1
    FROM public.hochu_crowd_confirmations_v210 AS c
    WHERE c.deal_id = p_deal_id
      AND c.buyer_id = v_uid
  ) THEN
    RAISE EXCEPTION
      'Вы уже приняли окончательное решение';
  END IF;

  -- Только INSERT, без ON CONFLICT DO UPDATE
  INSERT INTO public.hochu_crowd_confirmations_v210 (
    deal_id,
    buyer_id,
    decision
  )
  VALUES (
    p_deal_id,
    v_uid,
    p_decision
  )
  RETURNING id INTO v_confirmation_id;

  RETURN v_confirmation_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_set_auto_open_v212(p_bid_id uuid, p_enabled boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_seller_id uuid;
BEGIN

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION
      'Требуется авторизация';
  END IF;

  -- Новая проверка блокировки
  IF NOT public.hochu_account_active_v10() THEN
    RAISE EXCEPTION
      'Аккаунт заблокирован'
      USING ERRCODE = '42501';
  END IF;

  IF p_bid_id IS NULL
     OR p_enabled IS NULL THEN
    RAISE EXCEPTION
      'Некорректные параметры';
  END IF;

  SELECT b.seller_id
  INTO v_seller_id
  FROM public.hochu_crowd_bids_v200 b
  WHERE b.id = p_bid_id
  FOR UPDATE;

  IF v_seller_id IS NULL THEN
    RAISE EXCEPTION
      'Предложение не найдено';
  END IF;

  IF v_seller_id <> auth.uid() THEN
    RAISE EXCEPTION
      'Нет прав продавца';
  END IF;

  UPDATE public.hochu_crowd_bids_v200
  SET auto_open_enabled = p_enabled
  WHERE id = p_bid_id;

  RETURN p_enabled;

END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_snapshot_immutable_v214()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN IF TG_OP='DELETE' AND hochu_deletion_private.in_purge() THEN RETURN OLD;END IF;
  RAISE EXCEPTION
    'Deal buyer snapshot cannot be changed';
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_crowd_v43(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_crowd_media_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_delete_status_v31(p_id uuid, p_token text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_deletion_private.status(p_id,p_token)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_delete_worker_v31(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$begin if current_user<>'service_role' then raise exception 'Service only' using errcode='42501';end if;return hochu_deletion_private.worker(p_action,p_data);end$function$
;

CREATE OR REPLACE FUNCTION public.hochu_direct_chat_open_v237(p_other uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 v_me uuid := auth.uid();
 v_chat uuid;
 v_low uuid;
 v_high uuid;
BEGIN
 IF v_me IS NULL OR NOT public.hochu_account_active_v10() THEN
  RAISE EXCEPTION 'Требуется активный аккаунт';
 END IF;

 IF p_other IS NULL OR p_other = v_me THEN
  RAISE EXCEPTION 'Неверный собеседник';
 END IF;

 IF NOT EXISTS (
  SELECT 1 FROM public.profiles WHERE id = p_other
 ) THEN
  RAISE EXCEPTION 'Профиль не найден';
 END IF;

 IF EXISTS (
  SELECT 1 FROM public.hochu_suspensions WHERE user_id = p_other
 ) THEN
  RAISE EXCEPTION 'Собеседник заблокирован';
 END IF;

 v_low := least(v_me,p_other);
 v_high := greatest(v_me,p_other);

 PERFORM pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended(v_me::text,237)
 );

 SELECT id INTO v_chat
 FROM public.hochu_direct_chats_v237
 WHERE user_low = v_low AND user_high = v_high;

 IF v_chat IS NOT NULL THEN
  RETURN v_chat;
 END IF;

 IF (
  SELECT count(*)
  FROM public.hochu_direct_chats_v237
  WHERE created_at > now() - interval '24 hours'
   AND (user_low = v_me OR user_high = v_me)
 ) >= 10 THEN
  RAISE EXCEPTION 'Лимит новых диалогов: 10 за 24 часа';
 END IF;

 INSERT INTO public.hochu_direct_chats_v237(user_low,user_high)
 VALUES(v_low,v_high)
 ON CONFLICT (user_low,user_high)
 DO UPDATE SET user_low = excluded.user_low
 RETURNING id INTO v_chat;

 RETURN v_chat;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_direct_inbox_v237()
 RETURNS TABLE(chat_id uuid, other_user_id uuid, other_name text, last_message_at timestamp with time zone, last_message text, unread_count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT
  c.id,
  CASE
   WHEN c.user_low = auth.uid() THEN c.user_high
   ELSE c.user_low
  END,
  p.display_name,
  c.last_message_at,
  (
   SELECT m.body
   FROM public.hochu_direct_messages_v237 m
   WHERE m.chat_id = c.id
   ORDER BY m.created_at DESC,m.id DESC
   LIMIT 1
  ),
  (
   SELECT count(*)
   FROM public.hochu_direct_messages_v237 m
   WHERE m.chat_id = c.id
    AND m.sender_id <> auth.uid()
    AND m.read_at IS NULL
  )
 FROM public.hochu_direct_chats_v237 c
 JOIN public.profiles p ON p.id = (
  CASE
   WHEN c.user_low = auth.uid() THEN c.user_high
   ELSE c.user_low
  END
 )
 WHERE auth.uid() IS NOT NULL
  AND (c.user_low = auth.uid() OR c.user_high = auth.uid())
 ORDER BY c.last_message_at DESC NULLS LAST,c.created_at DESC
 LIMIT 200;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_direct_mark_read_v237(p_chat uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 v_me uuid := auth.uid();
 v_count integer;
BEGIN
 IF v_me IS NULL THEN
  RAISE EXCEPTION 'Требуется авторизация';
 END IF;

 IF NOT EXISTS (
  SELECT 1
  FROM public.hochu_direct_chats_v237
  WHERE id = p_chat
   AND (user_low = v_me OR user_high = v_me)
 ) THEN
  RAISE EXCEPTION 'Диалог недоступен';
 END IF;

 UPDATE public.hochu_direct_messages_v237
 SET read_at = now()
 WHERE chat_id = p_chat
  AND sender_id <> v_me
  AND read_at IS NULL;

 GET DIAGNOSTICS v_count = ROW_COUNT;
 RETURN v_count;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_direct_send_v237(p_chat uuid, p_body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 v_me uuid := auth.uid();
 v_chat public.hochu_direct_chats_v237%rowtype;
 v_other uuid;
 v_id uuid;
BEGIN
 IF v_me IS NULL OR NOT public.hochu_account_active_v10() THEN
  RAISE EXCEPTION 'Требуется активный аккаунт';
 END IF;

 IF p_body IS NULL OR char_length(btrim(p_body)) NOT BETWEEN 1 AND 2000 THEN
  RAISE EXCEPTION 'Длина сообщения: от 1 до 2000 символов';
 END IF;

 SELECT * INTO v_chat
 FROM public.hochu_direct_chats_v237
 WHERE id = p_chat;

 IF NOT FOUND OR (
  v_me <> v_chat.user_low AND v_me <> v_chat.user_high
 ) THEN
  RAISE EXCEPTION 'Диалог недоступен';
 END IF;

 v_other := CASE
  WHEN v_me = v_chat.user_low THEN v_chat.user_high
  ELSE v_chat.user_low
 END;

 IF EXISTS (
  SELECT 1 FROM public.hochu_suspensions
  WHERE user_id = v_other
 ) THEN
  RAISE EXCEPTION 'Собеседник заблокирован';
 END IF;

 PERFORM pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended(v_me::text,238)
 );

 IF (
  SELECT count(*)
  FROM public.hochu_direct_messages_v237
  WHERE sender_id = v_me
   AND created_at > now() - interval '1 hour'
 ) >= 60 THEN
  RAISE EXCEPTION 'Лимит сообщений: 60 за час';
 END IF;

 INSERT INTO public.hochu_direct_messages_v237(
  chat_id,sender_id,body
 )
 VALUES(p_chat,v_me,btrim(p_body))
 RETURNING id INTO v_id;

 UPDATE public.hochu_direct_chats_v237
 SET last_message_at = now()
 WHERE id = p_chat;

 RETURN v_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_growth_v26(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_growth_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_guard_deal_request_v8()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.status='open' and old.status='closed'
  and exists(select 1 from public.deals where request_id=new.id) then
   raise exception 'Нельзя повторно открыть заявку с выбранным продавцом';
 end if;
 return new;
end; $function$
;

CREATE OR REPLACE FUNCTION public.hochu_guard_request_edit_v240()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_path text;
begin
  if tg_op='UPDATE' then
    if current_user in ('anon','authenticated') and
      row(new.title,new.description,new.category,new.city,new.budget,new.image_paths)
      is distinct from row(old.title,old.description,old.category,old.city,old.budget,old.image_paths) then
      if auth.uid() is null or old.buyer_id is distinct from auth.uid() or not public.hochu_account_active_v10() then
        raise exception 'Можно изменить только своё желание' using errcode='42501';
      end if;
      if old.status<>'open' or old.is_hidden or exists(select 1 from public.deals where request_id=old.id) then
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
end $function$
;

CREATE OR REPLACE FUNCTION public.hochu_guidance_v32(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_guidance_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_inn_valid_v182(p_value text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
DECLARE x text:=COALESCE(p_value,''); a int[]; i int; total int; c1 int; c2 int;
BEGIN
 IF x !~ '^[0-9]{10}$' AND x !~ '^[0-9]{12}$' THEN RETURN false; END IF;
 a:=ARRAY[]::int[];
 FOR i IN 1..length(x) LOOP a:=array_append(a,substring(x FROM i FOR 1)::int); END LOOP;
 IF length(x)=10 THEN
  total:=a[1]*2+a[2]*4+a[3]*10+a[4]*3+a[5]*5+a[6]*9+a[7]*4+a[8]*6+a[9]*8;
  RETURN (total%11)%10=a[10];
 END IF;
 total:=a[1]*7+a[2]*2+a[3]*4+a[4]*10+a[5]*3+a[6]*5+a[7]*9+a[8]*4+a[9]*6+a[10]*8;
 c1:=(total%11)%10;
 total:=a[1]*3+a[2]*7+a[3]*2+a[4]*4+a[5]*10+a[6]*3+a[7]*5+a[8]*9+a[9]*4+a[10]*6+a[11]*8;
 c2:=(total%11)%10;
 RETURN c1=a[11] AND c2=a[12];
END;$function$
;

CREATE OR REPLACE FUNCTION public.hochu_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select exists(select 1 from public.hochu_admins a where a.user_id = (select auth.uid())); $function$
;

CREATE OR REPLACE FUNCTION public.hochu_is_owner_v11()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select exists(select 1 from public.hochu_owners where user_id = (select auth.uid())); $function$
;

CREATE OR REPLACE FUNCTION public.hochu_kindness_v28(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_kindness_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_matching_requests_v9()
 RETURNS SETOF public.requests
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select r.* from public.requests r
  where r.status = 'open'
    and r.buyer_id <> (select auth.uid())
    and exists (
      select 1 from public.seller_subscriptions s
      where s.seller_id = (select auth.uid()) and s.enabled
        and s.category = r.category
        and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))
        and (s.min_budget is null or r.budget >= s.min_budget)
        and (s.max_budget is null or r.budget <= s.max_budget)
    )
  order by r.created_at desc
  limit 100;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_my_auctions_v245(p_filter text DEFAULT 'all'::text, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$select hochu_auction_private.mine(p_filter,p_limit,p_offset)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_my_pro_alert_status_v192()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_pro boolean;
  v_subscriptions bigint;
  v_sent bigint;
  v_last timestamptz;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Login required'
      USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.hochu_pro_entitlements_v19
    WHERE seller_id = v_user
      AND valid_until > now()
  )
  INTO v_pro;

  SELECT count(*) INTO v_subscriptions
  FROM public.seller_subscriptions
  WHERE seller_id = v_user
    AND enabled;

  SELECT
    count(*),
    max(delivered_at)
  INTO
    v_sent,
    v_last
  FROM public.hochu_pro_alert_deliveries_v192
  WHERE seller_id = v_user;

  RETURN pg_catalog.jsonb_build_object(
    'active_pro', v_pro,
    'enabled_subscriptions', v_subscriptions,
    'pro_alerts_sent', v_sent,
    'last_pro_alert_at', v_last,
    'system_push_enabled', false
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_my_pro_history_v193()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE
  v_uid uuid := auth.uid();

  v_until timestamptz;

  v_events jsonb := '[]'::jsonb;

  v_reminders jsonb := '[]'::jsonb;

BEGIN

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Login required'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.valid_until
  INTO v_until
  FROM public.hochu_pro_entitlements_v19 e
  WHERE e.seller_id = v_uid;

  -- История тестовых выдач PRO

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'action', a.action,
        'days', a.days,
        'valid_until', a.valid_until,
        'created_at', a.created_at
      )
      ORDER BY
        a.created_at DESC,
        a.id DESC
    ),
    '[]'::jsonb
  )
  INTO v_events

  FROM (
    SELECT
      id,
      action,
      days,
      valid_until,
      created_at

    FROM public.hochu_pro_audit_v19

    WHERE seller_id = v_uid

    ORDER BY
      created_at DESC,
      id DESC

    LIMIT 30
  ) a;

  -- История напоминаний

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'type', r.reminder_type,
        'sent_at', r.sent_at,
        'valid_until', r.valid_until
      )
      ORDER BY r.sent_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_reminders

  FROM (
    SELECT
      reminder_type,
      sent_at,
      valid_until

    FROM public.hochu_pro_reminders_v193

    WHERE seller_id = v_uid

    ORDER BY sent_at DESC

    LIMIT 10
  ) r;

  RETURN pg_catalog.jsonb_build_object(

    'active',
      COALESCE(v_until > now(), false),

    'valid_until',
      v_until,

    'days_remaining',
      CASE
        WHEN v_until > now() THEN
          pg_catalog.ceil(
            EXTRACT(
              EPOCH FROM (v_until - now())
            ) / 86400
          )::integer
        ELSE 0
      END,

    'grants',
      v_events,

    'reminders',
      v_reminders,

    'billing_enabled',
      false
  );

END;

$function$
;

CREATE OR REPLACE FUNCTION public.hochu_my_pro_v19()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_until timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE = '42501';
  END IF;
  SELECT valid_until INTO v_until
  FROM public.hochu_pro_entitlements_v19 WHERE seller_id = v_uid;
  RETURN pg_catalog.jsonb_build_object(
    'plan', CASE WHEN v_until > now() THEN 'pro' ELSE 'free' END,
    'active', COALESCE(v_until > now(), false),
    'valid_until', v_until,
    'billing_enabled', false
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_notify_matching_sellers_v9()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status <> 'open' then return new; end if;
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
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_notify_new_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  seller uuid;
  buyer uuid;
begin
  select o.seller_id, r.buyer_id
  into seller, buyer
  from public.offers o
  join public.requests r on r.id = o.request_id
  where o.id = new.offer_id;

  if new.sender_id = seller and buyer is not null then
    insert into public.notifications
      (recipient_id,offer_id,title,body)
    values (
      buyer,
      new.offer_id,
      'Новое сообщение',
      'Покупатель получил сообщение от продавца'
    );
  elsif new.sender_id = buyer and seller is not null then
    insert into public.notifications
      (recipient_id,offer_id,title,body)
    values (
      seller,
      new.offer_id,
      'Новое сообщение',
      'Продавец получил сообщение от покупателя'
    );
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_notify_new_offer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  buyer uuid;
  req_title text;
begin
  select r.buyer_id, r.title
  into buyer, req_title
  from public.requests r
  where r.id = new.request_id;

  if buyer is not null and buyer <> new.seller_id then
    insert into public.notifications
      (recipient_id,offer_id,title,body)
    values (
      buyer,
      new.id,
      'Новое предложение',
      'На запрос «' || left(req_title,75) ||
      '» пришёл отклик'
    );
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_ogrn_valid_v182(p_value text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
DECLARE x text:=COALESCE(p_value,''); n numeric; check_digit int;
BEGIN
 IF x ~ '^[0-9]{13}$' THEN
  n:=substring(x FROM 1 FOR 12)::numeric;
  check_digit:=((mod(n,11))::int)%10;
  RETURN check_digit=substring(x FROM 13 FOR 1)::int;
 ELSIF x ~ '^[0-9]{15}$' THEN
  n:=substring(x FROM 1 FOR 14)::numeric;
  check_digit:=((mod(n,13))::int)%10;
  RETURN check_digit=substring(x FROM 15 FOR 1)::int;
 END IF;
 RETURN false;
END;$function$
;

CREATE OR REPLACE FUNCTION public.hochu_outcomes_v33(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_guidance_private.outcomes_v33(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_owner_analytics_v13()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if auth.uid() is null or not exists (select 1 from public.hochu_owners where user_id=auth.uid()) then
  raise exception 'Owner access required' using errcode='42501';
 end if;
 select jsonb_build_object(
  'users_today',(select count(*) from auth.users where created_at >= current_date),
  'users_7d',(select count(*) from auth.users where created_at >= now()-interval '7 days'),
  'users_30d',(select count(*) from auth.users where created_at >= now()-interval '30 days'),
  'requests_30d',(select count(*) from public.requests where created_at >= now()-interval '30 days'),
  'offers_30d',(select count(*) from public.offers where created_at >= now()-interval '30 days'),
  'completed_deals',(select count(*) from public.deals where status='completed'),
  'completed_value',(select coalesce(sum(o.price),0) from public.deals d join public.offers o on o.id=d.offer_id where d.status='completed'),
  'conversion_percent',(select case when count(*)=0 then 0 else round(100.0*(select count(*) from public.deals where status='completed')/count(*),1) end from public.requests),
  'daily',(select coalesce(jsonb_agg(jsonb_build_object('day',to_char(s.day,'DD.MM'),'users',(select count(*) from auth.users u where u.created_at>=s.day and u.created_at<s.day+interval '1 day'),'requests',(select count(*) from public.requests r where r.created_at>=s.day and r.created_at<s.day+interval '1 day'),'offers',(select count(*) from public.offers o where o.created_at>=s.day and o.created_at<s.day+interval '1 day')) order by s.day),'[]'::jsonb) from generate_series(current_date-13,current_date,interval '1 day') as s(day)),
  'categories',(select coalesce(jsonb_agg(jsonb_build_object('category',t.category,'requests',t.n) order by t.n desc,t.category),'[]'::jsonb) from (select category,count(*) n from public.requests group by category order by n desc,category limit 10) t)
 ) into result;
 return result;
end $function$
;

CREATE OR REPLACE FUNCTION public.hochu_owner_dashboard_v11()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.hochu_owners where user_id=auth.uid()) then
  raise exception 'Доступ запрещён' using errcode='42501';
 end if;
 select jsonb_build_object(
  'users',(select count(*) from auth.users),
  'requests',(select count(*) from public.requests),
  'offers',(select count(*) from public.offers),
  'deals',(select count(*) from public.deals),
  'open_reports',(select count(*) from public.hochu_reports where status='new'),
  'moderators',(select count(*) from public.hochu_admins),
  'admins',(select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'email',u.email,'is_owner',o.user_id is not null) order by u.email),'[]'::jsonb)
    from public.hochu_admins a join auth.users u on u.id=a.user_id left join public.hochu_owners o on o.user_id=a.user_id)
 ) into result;
 return result;
end $function$
;

CREATE OR REPLACE FUNCTION public.hochu_owner_pro_stats_v193()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE
  v_stats jsonb;
  v_latest jsonb;

BEGIN

  IF auth.uid() IS NULL
     OR NOT COALESCE(
       public.hochu_is_owner_v11(),
       false
     )
  THEN
    RAISE EXCEPTION 'Owner only'
      USING ERRCODE = '42501';
  END IF;

  SELECT pg_catalog.jsonb_build_object(

    'active_pro',
      count(*) FILTER (
        WHERE valid_until > now()
      ),

    'expiring_3d',
      count(*) FILTER (
        WHERE valid_until > now()
          AND valid_until <= now() + interval '3 days'
      ),

    'expired',
      count(*) FILTER (
        WHERE valid_until <= now()
      ),

    'total_entitlements',
      count(*)

  )
  INTO v_stats

  FROM public.hochu_pro_entitlements_v19;

  -- Последние 20 выдач подписок

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(

        'seller_id', a.seller_id,
        'action', a.action,
        'days', a.days,
        'created_at', a.created_at,
        'valid_until', a.valid_until

      )
      ORDER BY
        a.created_at DESC,
        a.id DESC
    ),
    '[]'::jsonb
  )
  INTO v_latest

  FROM (
    SELECT
      id,
      seller_id,
      action,
      days,
      created_at,
      valid_until

    FROM public.hochu_pro_audit_v19

    ORDER BY
      created_at DESC,
      id DESC

    LIMIT 20
  ) a;

  RETURN pg_catalog.jsonb_build_object(

    'stats',
      v_stats,

    'recent_grants',
      v_latest,

    'billing_enabled',
      false
  );

END;

$function$
;

CREATE OR REPLACE FUNCTION public.hochu_owner_user_action_v12(p_action text, p_user_id uuid, p_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not exists(select 1 from public.hochu_owners where user_id=auth.uid()) then
  raise exception 'Owner access required';
 end if;
 if p_user_id is null or not exists(select 1 from auth.users where id=p_user_id) then
  raise exception 'User not found';
 end if;
 if exists(select 1 from public.hochu_owners where user_id=p_user_id) then
  raise exception 'Cannot modify an owner';
 end if;
 case p_action
 when 'add_admin' then
  insert into public.hochu_admins(user_id) values(p_user_id) on conflict(user_id) do nothing;
 when 'remove_admin' then
  delete from public.hochu_admins where user_id=p_user_id;
 when 'suspend' then
  if length(trim(coalesce(p_reason,'')))<4 then raise exception 'Reason is too short'; end if;
  insert into public.hochu_suspensions(user_id,reason) values(p_user_id,trim(p_reason))
  on conflict(user_id) do update set reason=excluded.reason;
 when 'unsuspend' then
  delete from public.hochu_suspensions where user_id=p_user_id;
 else raise exception 'Unsupported action';
 end case;
end $function$
;

CREATE OR REPLACE FUNCTION public.hochu_owner_users_v12()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not exists (select 1 from public.hochu_owners where user_id=auth.uid()) then
  raise exception 'Owner access required';
 end if;
 return coalesce((
  select jsonb_agg(to_jsonb(t) order by t.created_at desc)
  from (
   select u.id as user_id,u.email,u.created_at,p.display_name,
    exists(select 1 from public.hochu_owners o where o.user_id=u.id) as is_owner,
    exists(select 1 from public.hochu_admins a where a.user_id=u.id) as is_admin,
    exists(select 1 from public.hochu_suspensions s where s.user_id=u.id) as is_suspended,
    (select count(*) from public.requests r where r.buyer_id=u.id) as requests_count,
    (select count(*) from public.offers f where f.seller_id=u.id) as offers_count,
    (select count(*) from public.deals d where d.buyer_id=u.id or d.seller_id=u.id) as deals_count
   from auth.users u left join public.profiles p on p.id=u.id
   order by u.created_at desc limit 500
  ) t
 ),'[]'::jsonb);
end $function$
;

CREATE OR REPLACE FUNCTION public.hochu_payment_sync_v35(p_data jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_guidance_private.payment_sync_v35(p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_phone_v39(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_calls_private.phone_api_v39(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_pro_alert_batch_v192(p_limit integer DEFAULT 250)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_max integer := LEAST(GREATEST(COALESCE(p_limit, 250), 1), 500);
  v_row record;
  v_notification_id uuid;
  v_inserted integer;
  v_processed integer := 0;
  v_enriched integer := 0;
  v_created integer := 0;
  v_text text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required'
      USING ERRCODE = '42501';
  END IF;

  -- Защита от параллельных запусков расписания.
  IF NOT pg_catalog.pg_try_advisory_xact_lock(192, 192) THEN
    RETURN pg_catalog.jsonb_build_object(
      'busy', true,
      'processed', 0
    );
  END IF;

  FOR v_row IN
    SELECT
      r.id AS request_id,
      r.title,
      r.city,
      r.budget,
      r.created_at,
      s.seller_id,

      LEAST(
        100,
        MAX(
          70
          + CASE
              WHEN pg_catalog.btrim(s.city) <> '' THEN 15
              ELSE 0
            END
          + CASE
              WHEN s.min_budget IS NOT NULL
                OR s.max_budget IS NOT NULL
              THEN 10
              ELSE 0
            END
          + CASE
              WHEN r.created_at >= now() - interval '1 hour'
              THEN 5
              ELSE 0
            END
        )
      )::integer AS score

    FROM public.requests r

    JOIN public.seller_subscriptions s
      ON s.enabled = true
      AND s.category = r.category
      AND s.seller_id <> r.buyer_id
      AND (
        pg_catalog.btrim(s.city) = ''
        OR pg_catalog.lower(pg_catalog.btrim(s.city))
          = pg_catalog.lower(pg_catalog.btrim(r.city))
      )
      AND (
        s.min_budget IS NULL
        OR r.budget >= s.min_budget
      )
      AND (
        s.max_budget IS NULL
        OR r.budget <= s.max_budget
      )

    JOIN public.hochu_pro_entitlements_v19 e
      ON e.seller_id = s.seller_id
      AND e.valid_until > now()

    WHERE r.status = 'open'
      AND r.is_hidden IS NOT TRUE
      AND r.created_at >= now() - interval '48 hours'
      AND r.created_at <= now()

      AND NOT EXISTS (
        SELECT 1
        FROM public.hochu_pro_alert_deliveries_v192 d
        WHERE d.seller_id = s.seller_id
          AND d.request_id = r.id
      )

    GROUP BY
      r.id,
      r.title,
      r.city,
      r.budget,
      r.created_at,
      s.seller_id

    ORDER BY
      r.created_at ASC,
      r.id,
      s.seller_id

    LIMIT v_max

  LOOP
    INSERT INTO public.hochu_pro_alert_deliveries_v192
      (seller_id, request_id, score)
    VALUES (
      v_row.seller_id,
      v_row.request_id,
      v_row.score
    )
    ON CONFLICT (seller_id, request_id) DO NOTHING;

    GET DIAGNOSTICS v_inserted = ROW_COUNT;

    IF v_inserted = 0 THEN
      CONTINUE;
    END IF;

    v_text :=
      'Совпадение ' || v_row.score::text
      || '/100 · «'
      || pg_catalog.left(v_row.title, 80)
      || '» · '
      || pg_catalog.left(v_row.city, 65)
      || ' · бюджет '
      || pg_catalog.to_char(v_row.budget, 'FM999999999990')
      || ' ₽';

    -- Старый триггер v9 присылает ровно такую тему.
    SELECT n.id INTO v_notification_id
    FROM public.notifications n
    WHERE n.recipient_id = v_row.seller_id
      AND n.request_id = v_row.request_id
      AND n.title = 'Подходящая заявка'
    ORDER BY n.created_at DESC
    LIMIT 1;

    IF v_notification_id IS NOT NULL THEN
      UPDATE public.notifications
      SET
        title = '⭐ PRO · Умное совпадение',
        body = v_text,
        read_at = NULL
      WHERE id = v_notification_id;

      v_enriched := v_enriched + 1;

    ELSE
      INSERT INTO public.notifications (
        recipient_id,
        request_id,
        title,
        body
      )
      VALUES (
        v_row.seller_id,
        v_row.request_id,
        '⭐ PRO · Умное совпадение',
        v_text
      )
      RETURNING id INTO v_notification_id;

      v_created := v_created + 1;
    END IF;

    UPDATE public.hochu_pro_alert_deliveries_v192
    SET notification_id = v_notification_id
    WHERE seller_id = v_row.seller_id
      AND request_id = v_row.request_id;

    v_notification_id := NULL;
    v_processed := v_processed + 1;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'busy', false,
    'processed', v_processed,
    'enriched_existing', v_enriched,
    'created_missing', v_created,
    'window_hours', 48
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_pro_demand_analytics_v191()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE = '42501';
  END IF;

  -- Проверка оплаты/выдачи на сервере: пользователь не передаёт seller_id.
  IF NOT EXISTS (
    SELECT 1
    FROM public.hochu_pro_entitlements_v19 e
    WHERE e.seller_id = v_uid AND e.valid_until > now()
  ) THEN
    RAISE EXCEPTION 'Active PRO required' USING ERRCODE = '42501';
  END IF;

  WITH base AS MATERIALIZED (
    SELECT r.id, r.category, r.city, r.budget, r.status, r.created_at,
           EXISTS (SELECT 1 FROM public.offers o WHERE o.request_id = r.id) AS has_offer
    FROM public.requests r
    WHERE r.created_at >= now() - INTERVAL '30 days'
      AND r.created_at <= now()
      AND r.status IN ('open','closed')
      AND r.is_hidden IS NOT TRUE
  ),
  metrics AS (
    SELECT
      count(*) FILTER (WHERE created_at >= now() - INTERVAL '7 days') AS requests_7d,
      count(*) AS requests_30d,
      count(*) FILTER (WHERE created_at >= now() - INTERVAL '7 days'
                       AND created_at < now()) AS current_7d,
      count(*) FILTER (WHERE created_at >= now() - INTERVAL '14 days'
                       AND created_at < now() - INTERVAL '7 days') AS previous_7d,
      round(avg(budget) FILTER (WHERE created_at >= now() - INTERVAL '7 days'), 2) AS average_budget_7d,
      round(avg(budget), 2) AS average_budget_30d,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY budget::double precision)
        FILTER (WHERE created_at >= now() - INTERVAL '7 days') AS median_budget_7d,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY budget::double precision) AS median_budget_30d,
      count(*) FILTER (WHERE created_at >= now() - INTERVAL '7 days'
                        AND status='open' AND NOT has_offer) AS open_without_offers_7d,
      count(*) FILTER (WHERE created_at >= now() - INTERVAL '7 days'
                        AND status='open') AS open_7d,
      count(*) FILTER (WHERE status='open' AND NOT has_offer) AS open_without_offers_30d,
      count(*) FILTER (WHERE status='open') AS open_30d
    FROM base
  ),
  categories AS (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('name', category, 'count', qty)
                       ORDER BY qty DESC, category), '[]'::jsonb) AS items
    FROM (SELECT category, count(*) AS qty FROM base
          GROUP BY category ORDER BY qty DESC, category LIMIT 8) s
  ),
  cities AS (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('name', city, 'count', qty)
                       ORDER BY qty DESC, city), '[]'::jsonb) AS items
    FROM (SELECT city, count(*) AS qty FROM base
          GROUP BY city ORDER BY qty DESC, city LIMIT 8) s
  ),
  days AS (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('date', d.day::text,
                                                  'count', COALESCE(s.qty,0))
                              ORDER BY d.day), '[]'::jsonb) AS items
    FROM generate_series((now() AT TIME ZONE 'UTC')::date - 13,
                         (now() AT TIME ZONE 'UTC')::date,
                         INTERVAL '1 day') d(day)
    LEFT JOIN (
      SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS qty
      FROM base GROUP BY 1
    ) s ON s.day=d.day::date
  )
  SELECT jsonb_build_object(
    'generated_at', now(),
    'scope', 'Все нескрытые заявки со статусом open/closed за 30 дней',
    'time_zone', 'UTC',
    'requests_7d', m.requests_7d,
    'requests_30d', m.requests_30d,
    'previous_7d', m.previous_7d,
    'average_budget_7d', m.average_budget_7d,
    'average_budget_30d', m.average_budget_30d,
    'median_budget_7d', m.median_budget_7d,
    'median_budget_30d', m.median_budget_30d,
    'open_without_offers_7d', m.open_without_offers_7d,
    'open_7d', m.open_7d,
    'open_without_offers_30d', m.open_without_offers_30d,
    'open_30d', m.open_30d,
    'categories_30d', c.items,
    'cities_30d', ct.items,
    'daily_14d_utc', d.items
  ) INTO v_result
  FROM metrics m CROSS JOIN categories c CROSS JOIN cities ct CROSS JOIN days d;

  RETURN v_result;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_pro_expiry_batch_v193(p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  v_limit integer :=
    LEAST(
      GREATEST(
        COALESCE(p_limit, 100),
        1
      ),
      200
    );

  v_row record;

  v_notification_id uuid;

  v_claimed integer;

  v_sent integer := 0;

BEGIN

  -- Доступ только для service_role

  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required'
      USING ERRCODE = '42501';
  END IF;

  -- Защита от параллельных запусков

  IF NOT pg_catalog.pg_try_advisory_xact_lock(
    193,
    193
  ) THEN

    RETURN pg_catalog.jsonb_build_object(
      'busy', true,
      'sent', 0
    );

  END IF;

  -- Поиск истекающих и недавно завершённых PRO

  FOR v_row IN

    SELECT
      e.seller_id,
      e.valid_until,

      CASE
        WHEN e.valid_until > now()
          THEN 'expiring_3d'
        ELSE 'expired'
      END AS reminder_type

    FROM public.hochu_pro_entitlements_v19 e

    WHERE
      (
        e.valid_until > now()
        AND e.valid_until <= now() + interval '3 days'
      )
      OR
      (
        e.valid_until <= now()
        AND e.valid_until > now() - interval '7 days'
      )

    ORDER BY
      e.valid_until,
      e.seller_id

    LIMIT v_limit

  LOOP

    -- Не создаём повторное напоминание

    INSERT INTO public.hochu_pro_reminders_v193 (
      seller_id,
      reminder_type,
      valid_until
    )

    VALUES (
      v_row.seller_id,
      v_row.reminder_type,
      v_row.valid_until
    )

    ON CONFLICT DO NOTHING;

    GET DIAGNOSTICS v_claimed = ROW_COUNT;

    IF v_claimed = 0 THEN
      CONTINUE;
    END IF;

    -- Создаём внутреннее уведомление

    INSERT INTO public.notifications (
      recipient_id,
      title,
      body
    )

    VALUES (

      v_row.seller_id,

      CASE
        WHEN v_row.reminder_type = 'expired'
          THEN '⭐ Срок PRO завершился'
        ELSE '⏳ PRO скоро закончится'
      END,

      CASE
        WHEN v_row.reminder_type = 'expired'
        THEN
          'Тестовый доступ PRO закончился. '
          || 'Бесплатные функции ХОЧУ остаются доступны.'

        ELSE
          'До завершения PRO осталось менее 3 дней. '
          || 'Дата окончания: '
          || pg_catalog.to_char(
               v_row.valid_until AT TIME ZONE 'UTC',
               'DD.MM.YYYY HH24:MI'
             )
          || ' UTC. '
          || 'Автоматическая оплата не подключена.'
      END
    )

    RETURNING id INTO v_notification_id;

    -- Связываем уведомление с записью журнала

    UPDATE public.hochu_pro_reminders_v193

    SET notification_id = v_notification_id

    WHERE seller_id = v_row.seller_id
      AND reminder_type = v_row.reminder_type
      AND valid_until = v_row.valid_until;

    v_sent := v_sent + 1;

  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'busy', false,
    'sent', v_sent
  );

END;

$function$
;

CREATE OR REPLACE FUNCTION public.hochu_pro_grant_test_v19(p_seller_id uuid, p_days integer DEFAULT 7)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_until timestamptz;
BEGIN
  IF v_actor IS NULL OR NOT COALESCE(public.hochu_is_owner_v11(),false) THEN
    RAISE EXCEPTION 'Owner only' USING ERRCODE = '42501';
  END IF;
  IF p_seller_id IS NULL OR p_days IS NULL OR p_days < 1 OR p_days > 30 THEN
    RAISE EXCEPTION 'Invalid seller or duration' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_seller_id) THEN
    RAISE EXCEPTION 'Seller not found' USING ERRCODE = '22023';
  END IF;
  -- Последовательные тестовые выдачи не сокращают активный срок.
  INSERT INTO public.hochu_pro_entitlements_v19
    (seller_id, valid_until, updated_at, granted_by, grant_reason)
  VALUES (p_seller_id, now() + pg_catalog.make_interval(days => p_days), now(), v_actor, 'owner_test')
  ON CONFLICT (seller_id) DO UPDATE SET
    valid_until = GREATEST(public.hochu_pro_entitlements_v19.valid_until,now())
      + pg_catalog.make_interval(days => p_days),
    updated_at = now(),
    granted_by = v_actor,
    grant_reason = 'owner_test'
  RETURNING valid_until INTO v_until;

  INSERT INTO public.hochu_pro_audit_v19(seller_id,actor_id,action,days,valid_until)
  VALUES(p_seller_id,v_actor,'grant_test',p_days,v_until);

  RETURN pg_catalog.jsonb_build_object('seller_id',p_seller_id,'valid_until',v_until);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_question_answer_v249(p_question_id uuid, p_answer text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_questions_private.answer_question(p_question_id,p_answer)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_question_ask_v249(p_request_id uuid, p_body text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_questions_private.ask(p_request_id,p_body)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_question_hide_v249(p_question_id uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_questions_private.hide_question(p_question_id)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_question_report_v249(p_question_id uuid, p_reason text, p_details text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_questions_private.report_question(p_question_id,p_reason,p_details)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_question_reports_v249(p_status text DEFAULT 'new'::text, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$select hochu_questions_private.report_queue(p_status,p_offset)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_question_review_v249(p_report_id uuid, p_action text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_questions_private.review_report(p_report_id,p_action)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_questions_v249(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$select hochu_questions_private.list_questions(p_request_id)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_rate_guard_v15()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_kind text;
  v_actor uuid;
  v_limit integer;
  v_window interval;
  v_count bigint;
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Unsupported rate-limit operation' USING ERRCODE = '42501';
  END IF;

  CASE TG_TABLE_NAME
    WHEN 'requests' THEN
      v_kind := 'request'; v_actor := NEW.buyer_id;
      v_limit := 10; v_window := interval '24 hours';
    WHEN 'offers' THEN
      v_kind := 'offer'; v_actor := NEW.seller_id;
      v_limit := 30; v_window := interval '24 hours';
    WHEN 'messages' THEN
      v_kind := 'message'; v_actor := NEW.sender_id;
      v_limit := 60; v_window := interval '1 hour';
    ELSE
      RAISE EXCEPTION 'Unsupported table' USING ERRCODE = '42501';
  END CASE;

  IF v_uid IS NULL OR v_actor IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Account authorization required' USING ERRCODE = '42501';
  END IF;

  -- Сериализуем параллельные публикации одного пользователя одного вида.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_uid::text || ':' || v_kind, 0)
  );

  IF EXISTS (
    SELECT 1 FROM public.hochu_suspensions s WHERE s.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'Account is restricted' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.hochu_rate_events_v15 e
  WHERE e.user_id = v_uid AND e.kind = v_kind
    AND e.created_at > pg_catalog.clock_timestamp() - v_window;

  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'Publication limit exceeded (% per %)',
      v_limit, v_window USING ERRCODE = 'P0001';
  END IF;

  -- Журнал пишется в той же транзакции, что и публикация.
  -- Если публикация отменена, запись журнала тоже откатывается.
  INSERT INTO public.hochu_rate_events_v15 (user_id, kind, source_id)
  VALUES (v_uid, v_kind, NEW.id);

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_request_clock_v248()
 RETURNS timestamp with time zone
 LANGUAGE sql
 SET search_path TO ''
AS $function$select clock_timestamp()$function$
;

CREATE OR REPLACE FUNCTION public.hochu_request_edit_v240(p_request_id uuid, p_expected_revision bigint, p_title text, p_description text, p_category text, p_city text, p_budget numeric, p_image_paths text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  if v_request.status<>'open' or v_request.is_hidden or exists(select 1 from public.deals where request_id=p_request_id) then
    raise exception 'Нельзя редактировать закрытое желание или желание с выбранным продавцом';
  end if;
  update public.requests set title=btrim(p_title),description=coalesce(p_description,''),
    category=btrim(p_category),city=btrim(p_city),budget=p_budget,image_paths=coalesce(p_image_paths,'{}')
  where id=p_request_id returning * into v_request;
  return to_jsonb(v_request);
end $function$
;

CREATE OR REPLACE FUNCTION public.hochu_request_renew_v248(p_request_id uuid, p_days integer, p_expected_revision bigint)
 RETURNS public.requests
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_lifetime_private.renew(p_request_id,p_days,p_expected_revision)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_request_set_status_v220(p_request_id uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_request public.requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Требуется авторизация';
  END IF;

  IF NOT public.hochu_account_active_v10() THEN
    RAISE EXCEPTION 'Аккаунт заблокирован';
  END IF;

  IF p_status NOT IN ('open', 'closed') OR p_status IS NULL THEN
    RAISE EXCEPTION 'Недопустимый статус';
  END IF;

  SELECT * INTO v_request
  FROM public.requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Заявка не найдена';
  END IF;

  IF v_request.buyer_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Можно изменить только свою заявку';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.deals
    WHERE request_id = p_request_id
  ) THEN
    RAISE EXCEPTION 'Нельзя изменить статус заявки со сделкой';
  END IF;

  UPDATE public.requests
  SET status = p_status
  WHERE id = p_request_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_review_seller_v8(p_deal_id uuid, p_rating integer, p_comment text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid(); v_deal public.deals%rowtype; v_review uuid;
begin
 if v_user is null then raise exception 'Требуется авторизация'; end if;
 if p_rating not between 1 and 5 or char_length(coalesce(p_comment,''))>1000 then
  raise exception 'Недопустимая оценка или длина комментария'; end if;
 select * into v_deal from public.deals where id=p_deal_id for update;
 if not found or v_deal.buyer_id<>v_user then raise exception 'Отзыв может оставить только покупатель'; end if;
 if v_deal.status<>'completed' then raise exception 'Сначала завершите сделку'; end if;
 insert into public.seller_reviews(deal_id,buyer_id,seller_id,rating,comment)
 values(v_deal.id,v_user,v_deal.seller_id,p_rating,trim(coalesce(p_comment,'')))
 returning id into v_review;
 insert into public.notifications(recipient_id,offer_id,title,body)
 values(v_deal.seller_id,v_deal.offer_id,'Новый отзыв','Покупатель оставил оценку вашей сделки');
 return v_review;
end; $function$
;

CREATE OR REPLACE FUNCTION public.hochu_revoke_on_profile_type_v182()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF OLD.seller_type='business' AND NEW.seller_type IS DISTINCT FROM 'business' THEN
  UPDATE public.hochu_business_verifications_v181
  SET status='revoked',updated_at=now(),reviewed_at=now(),review_note='Автоматически отозвано после смены типа профиля',reviewer_id=NULL
  WHERE seller_id=NEW.id AND status='verified';
  -- Условие FOUND относится к UPDATE; не создаём запись, если проверки не было.
  IF FOUND THEN
   INSERT INTO public.hochu_business_verification_audit_v181(seller_id,reviewer_id,action,note)
   VALUES(NEW.id,NEW.id,'auto_revoke_profile_type','Автоматически отозвано после смены типа профиля');
  END IF;
 END IF;
 RETURN NEW;
END;$function$
;

CREATE OR REPLACE FUNCTION public.hochu_saved_search_results_v242(p_search_id uuid)
 RETURNS SETOF public.requests
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select r.* from public.saved_searches s join public.requests r on hochu_search_private.matches(s,r)
 where s.id=p_search_id and s.user_id=(select auth.uid())
 order by r.created_at desc limit 100;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_saved_sellers_v247()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$select hochu_saved_seller_private.mine()$function$
;

CREATE OR REPLACE FUNCTION public.hochu_select_offer_v8(p_offer_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_offer public.offers%rowtype;
  v_req public.requests%rowtype;
  v_deal uuid;
BEGIN

  IF v_user IS NULL THEN
    RAISE EXCEPTION
      'Требуется авторизация';
  END IF;

  IF NOT public.hochu_account_active_v10()
  THEN
    RAISE EXCEPTION
      'Аккаунт заблокирован';
  END IF;

  SELECT *
  INTO v_offer
  FROM public.offers
  WHERE id = p_offer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Предложение не найдено';
  END IF;

  SELECT *
  INTO v_req
  FROM public.requests
  WHERE id = v_offer.request_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_req.buyer_id <> v_user
  THEN
    RAISE EXCEPTION
      'Вы не покупатель этой заявки';
  END IF;

  IF v_req.status <> 'open' THEN
    RAISE EXCEPTION
      'Заявка уже закрыта';
  END IF;

  -- Проверяем блокировку продавца
  IF EXISTS (
    SELECT 1
    FROM public.hochu_suspensions s
    WHERE s.user_id = v_offer.seller_id
  ) THEN
    RAISE EXCEPTION
      'Продавец заблокирован';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.deals
    WHERE request_id = v_req.id
  ) THEN
    RAISE EXCEPTION
      'Продавец уже выбран';
  END IF;

  INSERT INTO public.deals (
    request_id,
    offer_id,
    buyer_id,
    seller_id
  )
  VALUES (
    v_req.id,
    v_offer.id,
    v_req.buyer_id,
    v_offer.seller_id
  )
  RETURNING id INTO v_deal;

  UPDATE public.requests
  SET status = 'closed'
  WHERE id = v_req.id;

  INSERT INTO public.notifications (
    recipient_id,
    offer_id,
    title,
    body
  )
  VALUES (
    v_offer.seller_id,
    v_offer.id,
    'Ваше предложение выбрано',
    'Покупатель выбрал ваше предложение по заявке «'
      || left(v_req.title, 80) || '»'
  );

  RETURN v_deal;

END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_seller_reputation_v18(p_seller_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_profile record;
  v_completed bigint := 0;
  v_review_count bigint := 0;
  v_average numeric;
  v_reviews jsonb := '[]'::jsonb;
  v_distribution jsonb;
BEGIN
  IF p_seller_id IS NULL THEN
    RAISE EXCEPTION 'Seller id is required' USING ERRCODE = '22023';
  END IF;

  -- Не даём использовать RPC как каталог всех учётных записей.
  IF NOT EXISTS (SELECT 1 FROM public.offers o WHERE o.seller_id = p_seller_id) THEN
    RAISE EXCEPTION 'Public seller profile not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT p.display_name, p.city, p.about, p.seller_type, p.avatar_path
    INTO v_profile
  FROM public.profiles p
  WHERE p.id = p_seller_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Public seller profile not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT count(*) INTO v_completed
  FROM public.deals d
  WHERE d.seller_id = p_seller_id AND d.status = 'completed';

  SELECT count(*), round(avg(sr.rating)::numeric, 1)
    INTO v_review_count, v_average
  FROM public.seller_reviews sr
  INNER JOIN public.deals d ON d.id = sr.deal_id
  WHERE sr.seller_id = p_seller_id
    AND d.seller_id = p_seller_id
    AND d.status = 'completed'
    AND sr.rating BETWEEN 1 AND 5;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
       'rating', q.rating,
       'comment', q.comment,
       'created_at', q.created_at
     ) ORDER BY q.created_at DESC), '[]'::jsonb)
    INTO v_reviews
  FROM (
    SELECT sr.rating, left(COALESCE(sr.comment, ''), 1000) AS comment, sr.created_at
    FROM public.seller_reviews sr
    JOIN public.deals d ON d.id = sr.deal_id
    WHERE sr.seller_id = p_seller_id
      AND d.seller_id = p_seller_id
      AND d.status = 'completed'
      AND sr.rating BETWEEN 1 AND 5
    ORDER BY sr.created_at DESC
    LIMIT 10
  ) q;

  SELECT jsonb_build_object(
    '5', count(*) FILTER (WHERE sr.rating = 5),
    '4', count(*) FILTER (WHERE sr.rating = 4),
    '3', count(*) FILTER (WHERE sr.rating = 3),
    '2', count(*) FILTER (WHERE sr.rating = 2),
    '1', count(*) FILTER (WHERE sr.rating = 1)
  ) INTO v_distribution
  FROM public.seller_reviews sr
  JOIN public.deals d ON d.id = sr.deal_id
  WHERE sr.seller_id = p_seller_id
    AND d.seller_id = p_seller_id
    AND d.status = 'completed';

  RETURN pg_catalog.jsonb_build_object(
    'seller_id', p_seller_id,
    'display_name', v_profile.display_name,
    'city', v_profile.city,
    'about', v_profile.about,
    'seller_type', v_profile.seller_type,
    'avatar_path', v_profile.avatar_path,
    'business_verified', EXISTS (SELECT 1 FROM public.hochu_business_verifications_v181 bv WHERE bv.seller_id = p_seller_id AND bv.status = 'verified' AND v_profile.seller_type = 'business'),
    'completed_deals', v_completed,
    'review_count', v_review_count,
    'average_rating', v_average,
    'rating_distribution', COALESCE(v_distribution, '{}'::jsonb),
    'recent_reviews', v_reviews
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_service_v30(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$begin if not hochu_deletion_private.allowed() then raise exception 'Аккаунт удаляется или удалён' using errcode='42501';end if;return hochu_service_private.api(p_action,p_data);end$function$
;

CREATE OR REPLACE FUNCTION public.hochu_shop_v26(p_token text, p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_growth_private.merchant(p_token,p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_social_v27(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_social_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_tariff_v35(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_guidance_private.tariff_api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_tools_v41(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_calls_private.tools_v41(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_trade_v55(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_trade_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_validate_report_v10()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare owner_id uuid;
begin
  new.created_at := now();
  if (select count(*) from public.hochu_reports
      where reporter_id = new.reporter_id and created_at > now()-interval '24 hours') >= 10 then
    raise exception 'Лимит жалоб: не более 10 за сутки';
  end if;
  if new.target_type='request' then
    select buyer_id into owner_id from public.requests where id=new.target_id;
  else
    select id into owner_id from public.profiles where id=new.target_id;
  end if;
  if owner_id is null then raise exception 'Объект жалобы не найден'; end if;
  if owner_id=new.reporter_id then raise exception 'Нельзя жаловаться на себя'; end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.hochu_verification_admin_list_v183(p_status text DEFAULT 'all'::text, p_search text DEFAULT ''::text, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_search text := pg_catalog.btrim(COALESCE(p_search, ''));
  v_status text := COALESCE(p_status, 'all');
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 30), 1), 50);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_total bigint := 0;
  v_pending bigint := 0;
  v_verified bigint := 0;
  v_rejected bigint := 0;
  v_revoked bigint := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  -- Проверка выполняется в БД, а не только в интерфейсе.
  IF auth.uid() IS NULL OR NOT COALESCE(public.hochu_is_admin(), false) THEN
    RAISE EXCEPTION 'Admin only' USING ERRCODE = '42501';
  END IF;

  IF v_status NOT IN ('all', 'pending', 'verified', 'rejected', 'revoked') THEN
    RAISE EXCEPTION 'Invalid status filter' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.char_length(v_search) > 120 OR v_offset > 10000 THEN
    RAISE EXCEPTION 'Search or offset limit exceeded' USING ERRCODE = '22023';
  END IF;

  SELECT
    count(*) FILTER (WHERE status = 'pending'),
    count(*) FILTER (WHERE status = 'verified'),
    count(*) FILTER (WHERE status = 'rejected'),
    count(*) FILTER (WHERE status = 'revoked')
  INTO v_pending, v_verified, v_rejected, v_revoked
  FROM public.hochu_business_verifications_v181;

  SELECT count(*) INTO v_total
  FROM public.hochu_business_verifications_v181 v
  WHERE (v_status = 'all' OR v.status = v_status)
    AND (
      v_search = ''
      OR pg_catalog.strpos(
        pg_catalog.lower(v.legal_name),
        pg_catalog.lower(v_search)
      ) > 0
      OR pg_catalog.strpos(
        pg_catalog.lower(v.seller_id::text),
        pg_catalog.lower(v_search)
      ) > 0
    );

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'seller_id', z.seller_id,
        'kind', z.kind,
        'legal_name', z.legal_name,
        'inn', z.inn,
        'ogrn', z.ogrn,
        'status', z.status,
        'created_at', z.created_at,
        'updated_at', z.updated_at,
        'reviewed_at', z.reviewed_at,
        'review_note', z.review_note,
        'reviewer_id', z.reviewer_id
      )
      ORDER BY z.updated_at DESC, z.seller_id
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      v.seller_id,
      v.kind,
      v.legal_name,
      v.inn,
      v.ogrn,
      v.status,
      v.created_at,
      v.updated_at,
      v.reviewed_at,
      v.review_note,
      v.reviewer_id
    FROM public.hochu_business_verifications_v181 v
    WHERE (v_status = 'all' OR v.status = v_status)
      AND (
        v_search = ''
        OR pg_catalog.strpos(
          pg_catalog.lower(v.legal_name),
          pg_catalog.lower(v_search)
        ) > 0
        OR pg_catalog.strpos(
          pg_catalog.lower(v.seller_id::text),
          pg_catalog.lower(v_search)
        ) > 0
      )
    ORDER BY v.updated_at DESC, v.seller_id
    LIMIT v_limit OFFSET v_offset
  ) z;

  RETURN pg_catalog.jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'has_more',
      (v_offset + pg_catalog.jsonb_array_length(v_items) < v_total),
    'stats', pg_catalog.jsonb_build_object(
      'pending', v_pending,
      'verified', v_verified,
      'rejected', v_rejected,
      'revoked', v_revoked,
      'all', v_pending + v_verified + v_rejected + v_revoked
    )
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_verification_history_v182(p_seller_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT COALESCE(public.hochu_is_admin(),false) THEN
  RAISE EXCEPTION 'Admin only' USING ERRCODE='42501'; END IF;
 IF p_seller_id IS NULL THEN RAISE EXCEPTION 'Seller required' USING ERRCODE='22023'; END IF;
 SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'action',z.action,'note',z.note,'reviewer_id',z.reviewer_id,'created_at',z.created_at)
  ORDER BY z.created_at DESC),'[]'::jsonb) INTO v_result
 FROM (SELECT action,note,reviewer_id,created_at
       FROM public.hochu_business_verification_audit_v181
       WHERE seller_id=p_seller_id ORDER BY created_at DESC LIMIT 50) z;
 RETURN v_result;
END;$function$
;

CREATE OR REPLACE FUNCTION public.hochu_verification_mine_v181()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_id uuid := auth.uid(); v_row jsonb;
BEGIN
 IF v_id IS NULL THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 SELECT pg_catalog.jsonb_build_object('status',v.status,'kind',v.kind,'legal_name',v.legal_name,'review_note',v.review_note,'updated_at',v.updated_at) INTO v_row
 FROM public.hochu_business_verifications_v181 v WHERE v.seller_id=v_id;
 RETURN COALESCE(v_row,'{"status":"none"}'::jsonb);
END;$function$
;

CREATE OR REPLACE FUNCTION public.hochu_verification_queue_v181()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_items jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT COALESCE(public.hochu_is_admin(),false) THEN RAISE EXCEPTION 'Admin only' USING ERRCODE='42501'; END IF;
 SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('seller_id',q.seller_id,'kind',q.kind,'legal_name',q.legal_name,'inn',q.inn,'ogrn',q.ogrn,'status',q.status,'updated_at',q.updated_at) ORDER BY q.updated_at DESC),'[]'::jsonb) INTO v_items
 FROM (SELECT seller_id,kind,legal_name,inn,ogrn,status,updated_at FROM public.hochu_business_verifications_v181
 WHERE status IN ('pending','verified') ORDER BY updated_at DESC LIMIT 100) q;
 RETURN v_items;
END;$function$
;

CREATE OR REPLACE FUNCTION public.hochu_verification_review_v181(p_seller_id uuid, p_decision text, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin uuid:=auth.uid();v_note text:=pg_catalog.btrim(COALESCE(p_note,''));v_row record;
BEGIN
 IF v_admin IS NULL OR NOT COALESCE(public.hochu_is_admin(),false) THEN
  RAISE EXCEPTION 'Admin only' USING ERRCODE='42501'; END IF;
 IF p_seller_id IS NULL OR p_decision IS NULL OR p_decision NOT IN ('approve','reject','revoke')
 OR pg_catalog.char_length(v_note) NOT BETWEEN 12 AND 500 THEN
  RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023'; END IF;
 SELECT seller_id,status,kind,inn,ogrn,legal_name INTO v_row
 FROM public.hochu_business_verifications_v181 WHERE seller_id=p_seller_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Application not found' USING ERRCODE='P0002'; END IF;
 IF (p_decision IN ('approve','reject') AND v_row.status<>'pending')
 OR (p_decision='revoke' AND v_row.status<>'verified') THEN
  RAISE EXCEPTION 'Invalid status transition' USING ERRCODE='P0001'; END IF;
 IF p_decision='approve' THEN
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_seller_id AND seller_type='business') THEN
   RAISE EXCEPTION 'Seller profile is not business' USING ERRCODE='22023'; END IF;
  IF NOT public.hochu_inn_valid_v182(v_row.inn) OR NOT public.hochu_ogrn_valid_v182(v_row.ogrn)
    OR (v_row.kind='ip' AND (length(v_row.inn)<>12 OR length(v_row.ogrn)<>15))
    OR (v_row.kind='company' AND (length(v_row.inn)<>10 OR length(v_row.ogrn)<>13)) THEN
   RAISE EXCEPTION 'Cannot approve invalid business identifiers' USING ERRCODE='22023'; END IF;
 END IF;
 UPDATE public.hochu_business_verifications_v181
 SET status=CASE p_decision WHEN 'approve' THEN 'verified' WHEN 'reject' THEN 'rejected' ELSE 'revoked' END,
 reviewer_id=v_admin,review_note=v_note,reviewed_at=now(),updated_at=now() WHERE seller_id=p_seller_id;
 INSERT INTO public.hochu_business_verification_audit_v181(seller_id,reviewer_id,action,note)
 VALUES(p_seller_id,v_admin,p_decision,v_note);
END;$function$
;

CREATE OR REPLACE FUNCTION public.hochu_verification_submit_v181(p_kind text, p_legal_name text, p_inn text, p_ogrn text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 v_id uuid:=auth.uid();
 v_name text:=pg_catalog.btrim(COALESCE(p_legal_name,''));
 v_inn text:=pg_catalog.btrim(COALESCE(p_inn,''));
 v_ogrn text:=pg_catalog.btrim(COALESCE(p_ogrn,''));
 v_last timestamptz; v_month_count bigint;
BEGIN
 IF v_id IS NULL THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.hochu_suspensions s WHERE s.user_id=v_id) THEN
  RAISE EXCEPTION 'Account restricted' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=v_id AND p.seller_type='business') THEN
  RAISE EXCEPTION 'Set profile type to Company / Store first' USING ERRCODE='22023'; END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('ip','company') OR pg_catalog.char_length(v_name) NOT BETWEEN 3 AND 200 THEN
  RAISE EXCEPTION 'Invalid entity type or name' USING ERRCODE='22023'; END IF;
 IF (p_kind='ip' AND (v_inn !~ '^[0-9]{12}$' OR v_ogrn !~ '^[0-9]{15}$'))
 OR (p_kind='company' AND (v_inn !~ '^[0-9]{10}$' OR v_ogrn !~ '^[0-9]{13}$')) THEN
  RAISE EXCEPTION 'Invalid INN or OGRN format' USING ERRCODE='22023'; END IF;
 IF NOT public.hochu_inn_valid_v182(v_inn) OR NOT public.hochu_ogrn_valid_v182(v_ogrn) THEN
  RAISE EXCEPTION 'Invalid INN or OGRN checksum' USING ERRCODE='22023'; END IF;

 -- Не допускаем одновременную отправку в параллельных транзакциях.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_id::text||':verification',0));
 IF EXISTS(SELECT 1 FROM public.hochu_business_verifications_v181 WHERE seller_id=v_id AND status IN ('pending','verified')) THEN
  RAISE EXCEPTION 'Application is pending or already verified' USING ERRCODE='P0001'; END IF;
 SELECT max(submitted_at),count(*) FILTER (WHERE submitted_at>now()-interval '30 days')
 INTO v_last,v_month_count FROM public.hochu_verification_submissions_v182 WHERE seller_id=v_id;
 IF v_last>now()-interval '24 hours' THEN
  RAISE EXCEPTION 'Please wait 24 hours before submitting again' USING ERRCODE='P0001'; END IF;
 IF v_month_count>=3 THEN
  RAISE EXCEPTION 'Monthly verification application limit reached' USING ERRCODE='P0001'; END IF;

 INSERT INTO public.hochu_business_verifications_v181(seller_id,kind,legal_name,inn,ogrn,status)
 VALUES(v_id,p_kind,v_name,v_inn,v_ogrn,'pending')
 ON CONFLICT(seller_id) DO UPDATE SET kind=EXCLUDED.kind, legal_name=EXCLUDED.legal_name,
 inn=EXCLUDED.inn,ogrn=EXCLUDED.ogrn,status='pending',review_note=NULL,reviewer_id=NULL,
 reviewed_at=NULL,updated_at=now()
 WHERE public.hochu_business_verifications_v181.status IN ('rejected','revoked');
 IF NOT FOUND THEN RAISE EXCEPTION 'Application is pending or already verified' USING ERRCODE='P0001'; END IF;
 INSERT INTO public.hochu_verification_submissions_v182(seller_id) VALUES(v_id);
 RETURN pg_catalog.jsonb_build_object('status','pending');
END;$function$
;

CREATE OR REPLACE FUNCTION public.hochu_workspace_v25(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_workspace_private.api(p_action,p_data)$function$
;


-- ============================================================================
-- Ограничения (первичные ключи, уникальность, проверки, затем внешние ключи) (640)
-- ============================================================================

alter table gimi_buyer_private.publications add constraint publications_pkey PRIMARY KEY (kind, item_id);
alter table gimi_journey_private.launch add constraint launch_pkey PRIMARY KEY (id);
alter table gimi_journey_private.preferences add constraint preferences_pkey PRIMARY KEY (user_id);
alter table gimi_journey_private.reminders add constraint reminders_pkey PRIMARY KEY (user_id, deal_id);
alter table gimi_launch_private.diagnostic_budget add constraint diagnostic_budget_pkey PRIMARY KEY (minute_at, scope);
alter table gimi_launch_private.diagnostics add constraint diagnostics_pkey PRIMARY KEY (minute_at, code, phase, agent, version);
alter table gimi_launch_private.rate_windows add constraint rate_windows_pkey PRIMARY KEY (actor, kind, seconds, window_at);
alter table gimi_private.push_config_v67 add constraint push_config_v67_pkey PRIMARY KEY (key);
alter table gimi_private.push_subscriptions_v67 add constraint push_subscriptions_v67_pkey PRIMARY KEY (id);
alter table hochu_auction_private.auctions add constraint auctions_pkey PRIMARY KEY (request_id);
alter table hochu_auction_private.bid_events add constraint bid_events_pkey PRIMARY KEY (id);
alter table hochu_auction_private.notice_jobs add constraint notice_jobs_pkey PRIMARY KEY (request_id);
alter table hochu_auction_private.notice_receipts add constraint notice_receipts_pkey PRIMARY KEY (request_id, recipient_id, event);
alter table hochu_calls_private.attention_reads_v53 add constraint attention_reads_v53_pkey PRIMARY KEY (user_id, call_id);
alter table hochu_calls_private.calls add constraint calls_pkey PRIMARY KEY (id);
alter table hochu_calls_private.phone_contacts add constraint phone_contacts_pkey PRIMARY KEY (user_id);
alter table hochu_calls_private.preferences add constraint preferences_pkey PRIMARY KEY (user_id);
alter table hochu_calls_private.slots add constraint slots_pkey PRIMARY KEY (user_id);
alter table hochu_comfort_private.offer_history add constraint offer_history_pkey PRIMARY KEY (id);
alter table hochu_comfort_private.pins add constraint pins_pkey PRIMARY KEY (kind, context_id, message_id);
alter table hochu_comfort_private.preferred add constraint preferred_pkey PRIMARY KEY (user_id, request_id);
alter table hochu_comfort_private.replies add constraint replies_pkey PRIMARY KEY (kind, message_id);
alter table hochu_comfort_private.sends add constraint sends_pkey PRIMARY KEY (actor_id, token);
alter table hochu_crowd_media_private.creations add constraint creations_pkey PRIMARY KEY (owner_id, token);
alter table hochu_crowd_media_private.favorites add constraint favorites_pkey PRIMARY KEY (user_id, campaign_id);
alter table hochu_deletion_private.context add constraint context_pkey PRIMARY KEY (backend, transaction_id);
alter table hochu_deletion_private.files add constraint files_pkey PRIMARY KEY (job_id, bucket, path);
alter table hochu_deletion_private.jobs add constraint jobs_pkey PRIMARY KEY (id);
alter table hochu_deletion_private.markers add constraint markers_pkey PRIMARY KEY (user_id);
alter table hochu_deletion_private.tick add constraint tick_pkey PRIMARY KEY (id);
alter table hochu_growth_private.api_windows add constraint api_windows_pkey PRIMARY KEY (shop_id, minute);
alter table hochu_growth_private.auto_buyers add constraint auto_buyers_pkey PRIMARY KEY (request_id);
alter table hochu_growth_private.auto_sellers add constraint auto_sellers_pkey PRIMARY KEY (offer_id);
alter table hochu_growth_private.buyer_reviews add constraint buyer_reviews_pkey PRIMARY KEY (deal_id);
alter table hochu_growth_private.case_messages add constraint case_messages_pkey PRIMARY KEY (id);
alter table hochu_growth_private.cases add constraint cases_pkey PRIMARY KEY (id);
alter table hochu_growth_private.catalog_quotes add constraint catalog_quotes_pkey PRIMARY KEY (id);
alter table hochu_growth_private.city_points add constraint city_points_pkey PRIMARY KEY (city);
alter table hochu_growth_private.evidence add constraint evidence_pkey PRIMARY KEY (id);
alter table hochu_growth_private.leads add constraint leads_pkey PRIMARY KEY (id);
alter table hochu_growth_private.locations add constraint locations_pkey PRIMARY KEY (request_id);
alter table hochu_growth_private.partners add constraint partners_pkey PRIMARY KEY (id);
alter table hochu_growth_private.products add constraint products_pkey PRIMARY KEY (id);
alter table hochu_growth_private.programs add constraint programs_pkey PRIMARY KEY (seller_id);
alter table hochu_growth_private.quotes add constraint quotes_pkey PRIMARY KEY (id);
alter table hochu_growth_private.receipts add constraint receipts_pkey PRIMARY KEY (deal_id);
alter table hochu_growth_private.recommendations add constraint recommendations_pkey PRIMARY KEY (id);
alter table hochu_growth_private.rewards add constraint rewards_pkey PRIMARY KEY (id);
alter table hochu_growth_private.sales add constraint sales_pkey PRIMARY KEY (product_id, day);
alter table hochu_growth_private.sharing add constraint sharing_pkey PRIMARY KEY (request_id);
alter table hochu_growth_private.shops add constraint shops_pkey PRIMARY KEY (id);
alter table hochu_guidance_private.events add constraint events_pkey PRIMARY KEY (id);
alter table hochu_guidance_private.notices add constraint notices_pkey PRIMARY KEY (deal_id, revision, kind, recipient_id);
alter table hochu_guidance_private.offer_watches add constraint offer_watches_pkey PRIMARY KEY (request_id);
alter table hochu_guidance_private.schedule add constraint schedule_pkey PRIMARY KEY (deal_id);
alter table hochu_guidance_private.seller_views add constraint seller_views_pkey PRIMARY KEY (request_id, viewer_id);
alter table hochu_guidance_private.tariff_catalog add constraint tariff_catalog_pkey PRIMARY KEY (code);
alter table hochu_guidance_private.tariff_drafts add constraint tariff_drafts_pkey PRIMARY KEY (user_id);
alter table hochu_guidance_private.tariff_events add constraint tariff_events_pkey PRIMARY KEY (id);
alter table hochu_guidance_private.tariff_orders add constraint tariff_orders_pkey PRIMARY KEY (id);
alter table hochu_kindness_private.events add constraint events_pkey PRIMARY KEY (id);
alter table hochu_kindness_private.offers add constraint offers_pkey PRIMARY KEY (id);
alter table hochu_kindness_private.reports add constraint reports_pkey PRIMARY KEY (id);
alter table hochu_kindness_private.wishes add constraint wishes_pkey PRIMARY KEY (id);
alter table hochu_questions_private.questions add constraint questions_pkey PRIMARY KEY (id);
alter table hochu_questions_private.reports add constraint reports_pkey PRIMARY KEY (id);
alter table hochu_search_private.notified_requests add constraint notified_requests_pkey PRIMARY KEY (user_id, request_id);
alter table hochu_service_private.chat_files add constraint chat_files_pkey PRIMARY KEY (id);
alter table hochu_service_private.replies add constraint replies_pkey PRIMARY KEY (id);
alter table hochu_service_private.ticket_events add constraint ticket_events_pkey PRIMARY KEY (id);
alter table hochu_service_private.tickets add constraint tickets_pkey PRIMARY KEY (id);
alter table hochu_social_private.ad_views add constraint ad_views_pkey PRIMARY KEY (campaign_id, user_id, day);
alter table hochu_social_private.ai_usage add constraint ai_usage_pkey PRIMARY KEY (id);
alter table hochu_social_private.campaigns add constraint campaigns_pkey PRIMARY KEY (id);
alter table hochu_social_private.comments add constraint comments_pkey PRIMARY KEY (id);
alter table hochu_social_private.drafts add constraint drafts_pkey PRIMARY KEY (id);
alter table hochu_social_private.favorites add constraint favorites_pkey PRIMARY KEY (user_id, request_id);
alter table hochu_social_private.follows add constraint follows_pkey PRIMARY KEY (user_id, target_id);
alter table hochu_social_private.history add constraint history_pkey PRIMARY KEY (user_id, request_id);
alter table hochu_social_private.lead_access add constraint lead_access_pkey PRIMARY KEY (shop_id, request_id);
alter table hochu_social_private.license_events add constraint license_events_pkey PRIMARY KEY (id);
alter table hochu_social_private.licenses add constraint licenses_pkey PRIMARY KEY (user_id);
alter table hochu_social_private.members add constraint members_pkey PRIMARY KEY (user_id, category);
alter table hochu_social_private.monitor_seen add constraint monitor_seen_pkey PRIMARY KEY (shop_id, request_id);
alter table hochu_social_private.plan_requests add constraint plan_requests_pkey PRIMARY KEY (id);
alter table hochu_social_private.posts add constraint posts_pkey PRIMARY KEY (id);
alter table hochu_social_private.qualification add constraint qualification_pkey PRIMARY KEY (request_id);
alter table hochu_social_private.reactions add constraint reactions_pkey PRIMARY KEY (user_id, target_kind, target_id);
alter table hochu_social_private.recurring add constraint recurring_pkey PRIMARY KEY (id);
alter table hochu_social_private.recurring_offers add constraint recurring_offers_pkey PRIMARY KEY (id);
alter table hochu_social_private.reports add constraint reports_pkey PRIMARY KEY (id);
alter table hochu_social_private.rules add constraint rules_pkey PRIMARY KEY (shop_id);
alter table hochu_social_private.settings add constraint settings_pkey PRIMARY KEY (user_id);
alter table hochu_social_private.storefronts add constraint storefronts_pkey PRIMARY KEY (shop_id);
alter table hochu_social_private.tasks add constraint tasks_pkey PRIMARY KEY (id);
alter table hochu_social_private.team add constraint team_pkey PRIMARY KEY (shop_id, user_id);
alter table hochu_test.buyers add constraint buyers_pkey PRIMARY KEY (deal_id, buyer_id);
alter table hochu_test.confirmations add constraint confirmations_pkey PRIMARY KEY (deal_id, buyer_id);
alter table hochu_test.deals add constraint deals_pkey PRIMARY KEY (id);
alter table hochu_test.snapshot_guard_103 add constraint snapshot_guard_103_pkey PRIMARY KEY (deal_id, buyer_id);
alter table hochu_test.snapshot_locks_107 add constraint snapshot_locks_107_pkey PRIMARY KEY (deal_id);
alter table hochu_trade_private.feedback add constraint feedback_pkey PRIMARY KEY (offer_id);
alter table hochu_trade_private.notes add constraint notes_pkey PRIMARY KEY (user_id, seller_id);
alter table hochu_trade_private.price_notices add constraint price_notices_pkey PRIMARY KEY (request_id, offer_id, generation);
alter table hochu_trade_private.renewals add constraint renewals_pkey PRIMARY KEY (offer_id);
alter table hochu_trade_private.voices add constraint voices_pkey PRIMARY KEY (kind, message_id);
alter table hochu_trade_private.watches add constraint watches_pkey PRIMARY KEY (request_id);
alter table hochu_workspace_private.blocks add constraint blocks_pkey PRIMARY KEY (owner_id, other_id);
alter table hochu_workspace_private.category_map add constraint category_map_pkey PRIMARY KEY (category);
alter table hochu_workspace_private.events add constraint events_pkey PRIMARY KEY (id);
alter table hochu_workspace_private.floors add constraint floors_pkey PRIMARY KEY (offer_id);
alter table hochu_workspace_private.flow add constraint flow_pkey PRIMARY KEY (deal_id);
alter table hochu_workspace_private.hidden add constraint hidden_pkey PRIMARY KEY (user_id, request_id);
alter table hochu_workspace_private.preferences add constraint preferences_pkey PRIMARY KEY (user_id);
alter table hochu_workspace_private.templates add constraint templates_pkey PRIMARY KEY (id);
alter table public.deals add constraint deals_pkey PRIMARY KEY (id);
alter table public.gimi_population_v57 add constraint gimi_population_v57_pkey PRIMARY KEY (id);
alter table public.hochu_admin_audit_v16 add constraint hochu_admin_audit_v16_pkey PRIMARY KEY (id);
alter table public.hochu_admins add constraint hochu_admins_pkey PRIMARY KEY (user_id);
alter table public.hochu_ai_calls_v171 add constraint hochu_ai_calls_v171_pkey PRIMARY KEY (id);
alter table public.hochu_business_verification_audit_v181 add constraint hochu_business_verification_audit_v181_pkey PRIMARY KEY (id);
alter table public.hochu_business_verifications_v181 add constraint hochu_business_verifications_v181_pkey PRIMARY KEY (seller_id);
alter table public.hochu_crowd_bids_v200 add constraint hochu_crowd_bids_v200_pkey PRIMARY KEY (id);
alter table public.hochu_crowd_campaigns_v200 add constraint hochu_crowd_campaigns_v200_pkey PRIMARY KEY (id);
alter table public.hochu_crowd_confirmations_v210 add constraint hochu_crowd_confirmations_v210_pkey PRIMARY KEY (id);
alter table public.hochu_crowd_deal_buyers_v214 add constraint hochu_crowd_deal_buyers_v214_pkey PRIMARY KEY (deal_id, buyer_id);
alter table public.hochu_crowd_deals_v210 add constraint hochu_crowd_deals_v210_pkey PRIMARY KEY (id);
alter table public.hochu_crowd_members_v200 add constraint hochu_crowd_members_v200_pkey PRIMARY KEY (campaign_id, buyer_id);
alter table public.hochu_crowd_price_events_v203 add constraint hochu_crowd_price_events_v203_pkey PRIMARY KEY (id);
alter table public.hochu_direct_chats_v237 add constraint hochu_direct_chats_v237_pkey PRIMARY KEY (id);
alter table public.hochu_direct_messages_v237 add constraint hochu_direct_messages_v237_pkey PRIMARY KEY (id);
alter table public.hochu_owners add constraint hochu_owners_pkey PRIMARY KEY (user_id);
alter table public.hochu_pro_alert_deliveries_v192 add constraint hochu_pro_alert_deliveries_v192_pkey PRIMARY KEY (seller_id, request_id);
alter table public.hochu_pro_audit_v19 add constraint hochu_pro_audit_v19_pkey PRIMARY KEY (id);
alter table public.hochu_pro_entitlements_v19 add constraint hochu_pro_entitlements_v19_pkey PRIMARY KEY (seller_id);
alter table public.hochu_pro_reminders_v193 add constraint hochu_pro_reminders_v193_pkey PRIMARY KEY (seller_id, reminder_type, valid_until);
alter table public.hochu_rate_events_v15 add constraint hochu_rate_events_v15_pkey PRIMARY KEY (id);
alter table public.hochu_reports add constraint hochu_reports_pkey PRIMARY KEY (id);
alter table public.hochu_suspensions add constraint hochu_suspensions_pkey PRIMARY KEY (user_id);
alter table public.hochu_verification_submissions_v182 add constraint hochu_verification_submissions_v182_pkey PRIMARY KEY (id);
alter table public.messages add constraint messages_pkey PRIMARY KEY (id);
alter table public.notifications add constraint notifications_pkey PRIMARY KEY (id);
alter table public.offer_images add constraint offer_images_pkey PRIMARY KEY (id);
alter table public.offers add constraint offers_pkey PRIMARY KEY (id);
alter table public.profiles add constraint profiles_pkey PRIMARY KEY (id);
alter table public.requests add constraint requests_pkey PRIMARY KEY (id);
alter table public.saved_searches add constraint saved_searches_pkey PRIMARY KEY (id);
alter table public.saved_sellers add constraint saved_sellers_pkey PRIMARY KEY (user_id, seller_id);
alter table public.seller_reviews add constraint seller_reviews_pkey PRIMARY KEY (id);
alter table public.seller_subscriptions add constraint seller_subscriptions_pkey PRIMARY KEY (id);
alter table gimi_buyer_private.publications add constraint publications_kind_check CHECK ((kind = ANY (ARRAY['wish'::text, 'crowd'::text, 'kindness'::text])));
alter table gimi_journey_private.launch add constraint launch_id_check CHECK (id);
alter table gimi_launch_private.rate_windows add constraint rate_windows_used_check CHECK ((used > 0));
alter table gimi_private.push_subscriptions_v67 add constraint push_subscriptions_v67_auth_check CHECK (((char_length(auth) >= 8) AND (char_length(auth) <= 100)));
alter table gimi_private.push_subscriptions_v67 add constraint push_subscriptions_v67_endpoint_check CHECK ((((char_length(endpoint) >= 20) AND (char_length(endpoint) <= 2000)) AND (endpoint ~~ 'https://%'::text)));
alter table gimi_private.push_subscriptions_v67 add constraint push_subscriptions_v67_endpoint_key UNIQUE (endpoint);
alter table gimi_private.push_subscriptions_v67 add constraint push_subscriptions_v67_p256dh_check CHECK (((char_length(p256dh) >= 20) AND (char_length(p256dh) <= 300)));
alter table gimi_private.push_subscriptions_v67 add constraint push_subscriptions_v67_user_agent_check CHECK ((char_length(user_agent) <= 300));
alter table hochu_auction_private.auctions add constraint auctions_check CHECK ((ends_at > starts_at));
alter table hochu_auction_private.auctions add constraint auctions_min_step_check CHECK (((min_step >= 0.01) AND (min_step <= (1000000000)::numeric)));
alter table hochu_auction_private.notice_jobs add constraint notice_jobs_phase_check CHECK ((phase = ANY (ARRAY['end'::text, 'reminder'::text, 'done'::text])));
alter table hochu_auction_private.notice_receipts add constraint notice_receipts_event_check CHECK ((event = ANY (ARRAY['auction_ended_buyer'::text, 'auction_ended_seller'::text, 'auction_choice_reminder'::text])));
alter table hochu_calls_private.calls add constraint calls_check CHECK ((caller_id <> callee_id));
alter table hochu_calls_private.calls add constraint calls_kind_check CHECK ((kind = ANY (ARRAY['direct'::text, 'offer'::text])));
alter table hochu_calls_private.calls add constraint calls_state_check CHECK ((state = ANY (ARRAY['ringing'::text, 'accepted'::text, 'ended'::text, 'declined'::text, 'missed'::text, 'failed'::text])));
alter table hochu_calls_private.phone_contacts add constraint phone_contacts_phone_check CHECK (((phone = ''::text) OR (phone ~ '^\+[1-9][0-9]{7,14}$'::text)));
alter table hochu_comfort_private.pins add constraint pins_kind_check CHECK ((kind = ANY (ARRAY['direct'::text, 'offer'::text])));
alter table hochu_comfort_private.replies add constraint replies_kind_check CHECK ((kind = ANY (ARRAY['direct'::text, 'offer'::text])));
alter table hochu_deletion_private.jobs add constraint jobs_stage_check CHECK ((stage = ANY (ARRAY['prepare'::text, 'files'::text, 'data'::text, 'auth'::text, 'done'::text])));
alter table hochu_deletion_private.jobs add constraint jobs_user_id_key UNIQUE (user_id);
alter table hochu_deletion_private.tick add constraint tick_id_check CHECK (id);
alter table hochu_growth_private.auto_buyers add constraint auto_buyers_maximum_check CHECK (((maximum >= (1)::numeric) AND (maximum <= (1000000000)::numeric)));
alter table hochu_growth_private.buyer_reviews add constraint buyer_reviews_comment_check CHECK ((char_length(comment) <= 500));
alter table hochu_growth_private.buyer_reviews add constraint buyer_reviews_rating_check CHECK (((rating >= 1) AND (rating <= 5)));
alter table hochu_growth_private.case_messages add constraint case_messages_body_check CHECK (((char_length(body) >= 2) AND (char_length(body) <= 2000)));
alter table hochu_growth_private.cases add constraint cases_deal_id_key UNIQUE (deal_id);
alter table hochu_growth_private.cases add constraint cases_decision_check CHECK ((decision = ANY (ARRAY['agreement'::text, 'buyer'::text, 'seller'::text, 'no_agreement'::text])));
alter table hochu_growth_private.cases add constraint cases_reason_check CHECK (((char_length(reason) >= 10) AND (char_length(reason) <= 2000)));
alter table hochu_growth_private.cases add constraint cases_status_check CHECK ((status = ANY (ARRAY['open'::text, 'resolved'::text])));
alter table hochu_growth_private.catalog_quotes add constraint catalog_quotes_price_check CHECK ((((price >= (1)::numeric) AND (price <= (1000000000)::numeric)) AND (price = round(price, 2))));
alter table hochu_growth_private.catalog_quotes add constraint catalog_quotes_shop_id_request_id_product_id_key UNIQUE (shop_id, request_id, product_id);
alter table hochu_growth_private.catalog_quotes add constraint catalog_quotes_terms_check CHECK (((char_length(terms) >= 4) AND (char_length(terms) <= 1500)));
alter table hochu_growth_private.evidence add constraint evidence_note_check CHECK (((char_length(note) >= 10) AND (char_length(note) <= 1500)));
alter table hochu_growth_private.evidence add constraint evidence_object_path_key UNIQUE (object_path);
alter table hochu_growth_private.leads add constraint leads_partner_id_request_id_from_shop_key UNIQUE (partner_id, request_id, from_shop);
alter table hochu_growth_private.leads add constraint leads_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'declined'::text])));
alter table hochu_growth_private.locations add constraint locations_district_check CHECK (((char_length(district) >= 1) AND (char_length(district) <= 80)));
alter table hochu_growth_private.partners add constraint partners_check CHECK ((from_shop <> to_shop));
alter table hochu_growth_private.partners add constraint partners_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'declined'::text, 'closed'::text])));
alter table hochu_growth_private.products add constraint products_brand_check CHECK ((char_length(brand) <= 80));
alter table hochu_growth_private.products add constraint products_price_check CHECK ((((price >= (1)::numeric) AND (price <= (1000000000)::numeric)) AND (price = round(price, 2))));
alter table hochu_growth_private.products add constraint products_shop_id_sku_key UNIQUE (shop_id, sku);
alter table hochu_growth_private.products add constraint products_sku_check CHECK (((char_length(sku) >= 1) AND (char_length(sku) <= 80)));
alter table hochu_growth_private.products add constraint products_stock_check CHECK (((stock >= 0) AND (stock <= 1000000)));
alter table hochu_growth_private.products add constraint products_title_check CHECK (((char_length(title) >= 2) AND (char_length(title) <= 150)));
alter table hochu_growth_private.products add constraint products_url_check CHECK (((url ~ '^https://[^[:space:]]+$'::text) AND ((char_length(url) >= 11) AND (char_length(url) <= 508))));
alter table hochu_growth_private.programs add constraint programs_reward_rub_check CHECK (((reward_rub >= (1)::numeric) AND (reward_rub <= (1000000)::numeric)));
alter table hochu_growth_private.quotes add constraint quotes_origin_check CHECK ((origin = ANY (ARRAY['auto'::text, 'discount'::text])));
alter table hochu_growth_private.quotes add constraint quotes_price_check CHECK ((((price >= (1)::numeric) AND (price <= (1000000000)::numeric)) AND (price = round(price, 2))));
alter table hochu_growth_private.quotes add constraint quotes_status_check CHECK ((status = ANY (ARRAY['offered'::text, 'approved'::text, 'selecting'::text, 'selected'::text, 'expired'::text, 'declined'::text])));
alter table hochu_growth_private.recommendations add constraint recommendations_check CHECK ((seller_id <> referrer_id));
alter table hochu_growth_private.recommendations add constraint recommendations_request_id_seller_id_key UNIQUE (request_id, seller_id);
alter table hochu_growth_private.recommendations add constraint recommendations_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'declined'::text])));
alter table hochu_growth_private.rewards add constraint rewards_deal_id_key UNIQUE (deal_id);
alter table hochu_growth_private.rewards add constraint rewards_payment_note_check CHECK ((char_length(payment_note) <= 200));
alter table hochu_growth_private.rewards add constraint rewards_recommendation_id_key UNIQUE (recommendation_id);
alter table hochu_growth_private.rewards add constraint rewards_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'reported'::text, 'paid'::text])));
alter table hochu_growth_private.sales add constraint sales_units_check CHECK (((units >= 0) AND (units <= 1000000)));
alter table hochu_growth_private.shops add constraint shops_city_check CHECK ((char_length(city) <= 100));
alter table hochu_growth_private.shops add constraint shops_name_check CHECK (((char_length(name) >= 2) AND (char_length(name) <= 80)));
alter table hochu_growth_private.shops add constraint shops_url_check CHECK (((url ~ '^https://[^[:space:]]+$'::text) AND ((char_length(url) >= 11) AND (char_length(url) <= 508))));
alter table hochu_guidance_private.events add constraint events_note_check CHECK ((char_length(note) <= 500));
alter table hochu_guidance_private.notices add constraint notices_kind_check CHECK ((kind = ANY (ARRAY['soon'::text, 'due'::text])));
alter table hochu_guidance_private.schedule add constraint schedule_check CHECK (((proposal_at IS NULL) = (proposed_by IS NULL)));
alter table hochu_guidance_private.schedule add constraint schedule_delay_note_check CHECK ((char_length(delay_note) <= 500));
alter table hochu_guidance_private.tariff_catalog add constraint buyer_price_v58 CHECK (((code <> 'buyer_month'::text) OR ((kind = 'month'::text) AND (price_min = 199) AND (price_max = 199) AND (unit_minor = 19900))));
alter table hochu_guidance_private.tariff_catalog add constraint tariff_catalog_check CHECK (((price_max IS NULL) OR (price_max >= price_min)));
alter table hochu_guidance_private.tariff_catalog add constraint tariff_catalog_kind_check CHECK ((kind = ANY (ARRAY['month'::text, 'lead'::text, 'campaign'::text, 'report'::text])));
alter table hochu_guidance_private.tariff_catalog add constraint tariff_catalog_unit_minor_check CHECK (((unit_minor >= 100) AND (unit_minor <= '100000000000'::bigint)));
alter table hochu_guidance_private.tariff_drafts add constraint tariff_drafts_note_check CHECK ((char_length(note) <= 500));
alter table hochu_guidance_private.tariff_orders add constraint tariff_orders_amount_minor_check CHECK ((amount_minor > 0));
alter table hochu_guidance_private.tariff_orders add constraint tariff_orders_currency_check CHECK ((currency = 'RUB'::text));
alter table hochu_guidance_private.tariff_orders add constraint tariff_orders_note_check CHECK ((char_length(note) <= 500));
alter table hochu_guidance_private.tariff_orders add constraint tariff_orders_provider_id_key UNIQUE (provider_id);
alter table hochu_guidance_private.tariff_orders add constraint tariff_orders_status_check CHECK ((status = ANY (ARRAY['requested'::text, 'approved'::text, 'payment_pending'::text, 'paid'::text, 'fulfilled'::text, 'rejected'::text, 'cancelled'::text, 'refunded'::text, 'partially_refunded'::text])));
alter table hochu_kindness_private.offers add constraint offers_body_check CHECK (((char_length(btrim(body)) >= 4) AND (char_length(btrim(body)) <= 1000)));
alter table hochu_kindness_private.offers add constraint offers_status_check CHECK ((status = ANY (ARRAY['proposed'::text, 'chosen'::text, 'withdrawn'::text])));
alter table hochu_kindness_private.offers add constraint offers_wish_id_helper_id_key UNIQUE (wish_id, helper_id);
alter table hochu_kindness_private.reports add constraint reports_reason_check CHECK (((char_length(btrim(reason)) >= 10) AND (char_length(btrim(reason)) <= 500)));
alter table hochu_kindness_private.reports add constraint reports_status_check CHECK ((status = ANY (ARRAY['new'::text, 'hidden'::text, 'dismissed'::text])));
alter table hochu_kindness_private.reports add constraint reports_wish_id_reporter_id_key UNIQUE (wish_id, reporter_id);
alter table hochu_kindness_private.wishes add constraint wishes_body_check CHECK (((char_length(btrim(body)) >= 10) AND (char_length(btrim(body)) <= 2000)));
alter table hochu_kindness_private.wishes add constraint wishes_check CHECK (((helper_id IS NULL) OR (helper_id <> author_id)));
alter table hochu_kindness_private.wishes add constraint wishes_check1 CHECK (((status <> ALL (ARRAY['matched'::text, 'ready'::text, 'completed'::text])) OR (helper_id IS NOT NULL)));
alter table hochu_kindness_private.wishes add constraint wishes_city_check CHECK (((char_length(btrim(city)) >= 2) AND (char_length(btrim(city)) <= 100)));
alter table hochu_kindness_private.wishes add constraint wishes_status_check CHECK ((status = ANY (ARRAY['open'::text, 'matched'::text, 'ready'::text, 'completed'::text, 'cancelled'::text])));
alter table hochu_kindness_private.wishes add constraint wishes_title_check CHECK (((char_length(btrim(title)) >= 4) AND (char_length(btrim(title)) <= 120)));
alter table hochu_questions_private.questions add constraint questions_answer_check CHECK (((answer IS NULL) OR ((char_length(answer) >= 2) AND (char_length(answer) <= 1500))));
alter table hochu_questions_private.questions add constraint questions_body_check CHECK (((char_length(body) >= 5) AND (char_length(body) <= 500)));
alter table hochu_questions_private.questions add constraint questions_request_id_author_id_question_key_key UNIQUE (request_id, author_id, question_key);
alter table hochu_questions_private.reports add constraint reports_details_check CHECK ((char_length(details) <= 500));
alter table hochu_questions_private.reports add constraint reports_question_id_reporter_id_key UNIQUE (question_id, reporter_id);
alter table hochu_questions_private.reports add constraint reports_reason_check CHECK ((reason = ANY (ARRAY['Спам'::text, 'Оскорбления'::text, 'Личные данные'::text, 'Другое'::text])));
alter table hochu_questions_private.reports add constraint reports_status_check CHECK ((status = ANY (ARRAY['new'::text, 'dismissed'::text, 'hidden'::text])));
alter table hochu_service_private.chat_files add constraint chat_files_message_id_key UNIQUE (message_id);
alter table hochu_service_private.chat_files add constraint chat_files_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 120)));
alter table hochu_service_private.chat_files add constraint chat_files_path_key UNIQUE (path);
alter table hochu_service_private.chat_files add constraint chat_files_size_check CHECK (((size >= 1) AND (size <= 10485760)));
alter table hochu_service_private.replies add constraint replies_body_check CHECK (((char_length(btrim(body)) >= 2) AND (char_length(btrim(body)) <= 4000)));
alter table hochu_service_private.tickets add constraint tickets_category_check CHECK ((category = ANY (ARRAY['account'::text, 'deal'::text, 'technical'::text, 'other'::text])));
alter table hochu_service_private.tickets add constraint tickets_number_key UNIQUE (number);
alter table hochu_service_private.tickets add constraint tickets_status_check CHECK ((status = ANY (ARRAY['new'::text, 'in_progress'::text, 'waiting'::text, 'resolved'::text, 'closed'::text])));
alter table hochu_service_private.tickets add constraint tickets_subject_check CHECK (((char_length(btrim(subject)) >= 4) AND (char_length(btrim(subject)) <= 120)));
alter table hochu_social_private.ai_usage add constraint ai_usage_status_check CHECK ((status = ANY (ARRAY['reserved'::text, 'completed'::text, 'failed'::text])));
alter table hochu_social_private.campaigns add constraint campaigns_advertiser_check CHECK (((char_length(advertiser) >= 4) AND (char_length(advertiser) <= 150)));
alter table hochu_social_private.campaigns add constraint campaigns_body_check CHECK (((char_length(body) >= 4) AND (char_length(body) <= 500)));
alter table hochu_social_private.campaigns add constraint campaigns_erid_check CHECK ((erid ~ '^[a-zA-Z0-9_-]{5,100}$'::text));
alter table hochu_social_private.campaigns add constraint campaigns_inn_check CHECK ((inn ~ '^[0-9]{10}([0-9]{2})?$'::text));
alter table hochu_social_private.campaigns add constraint campaigns_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'stopped'::text])));
alter table hochu_social_private.campaigns add constraint campaigns_title_check CHECK (((char_length(title) >= 4) AND (char_length(title) <= 120)));
alter table hochu_social_private.comments add constraint comments_body_check CHECK (((char_length(body) >= 2) AND (char_length(body) <= 1000)));
alter table hochu_social_private.comments add constraint comments_target_kind_check CHECK ((target_kind = ANY (ARRAY['wish'::text, 'post'::text])));
alter table hochu_social_private.drafts add constraint drafts_data_check CHECK ((octet_length((data)::text) <= 16000));
alter table hochu_social_private.follows add constraint follows_check CHECK ((user_id <> target_id));
alter table hochu_social_private.lead_access add constraint lead_access_contact_status_check CHECK ((contact_status = ANY (ARRAY['pending'::text, 'approved'::text, 'declined'::text])));
alter table hochu_social_private.licenses add constraint licenses_plan_check CHECK ((plan = ANY (ARRAY['free'::text, 'pro'::text, 'business'::text])));
alter table hochu_social_private.licenses add constraint licenses_reason_check CHECK (((char_length(reason) >= 10) AND (char_length(reason) <= 500)));
alter table hochu_social_private.plan_requests add constraint plan_requests_note_check CHECK ((char_length(note) <= 500));
alter table hochu_social_private.plan_requests add constraint plan_requests_plan_check CHECK ((plan = ANY (ARRAY['pro'::text, 'business'::text])));
alter table hochu_social_private.posts add constraint posts_body_check CHECK (((char_length(body) >= 4) AND (char_length(body) <= 2000)));
alter table hochu_social_private.posts add constraint posts_kind_check CHECK ((kind = ANY (ARRAY['post'::text, 'story'::text, 'purchase'::text])));
alter table hochu_social_private.posts add constraint posts_media_path_key UNIQUE (media_path);
alter table hochu_social_private.qualification add constraint qualification_contact_check CHECK ((char_length(contact) <= 150));
alter table hochu_social_private.reactions add constraint reactions_kind_check CHECK ((kind = ANY (ARRAY['want'::text, 'interesting'::text, 'bought'::text])));
alter table hochu_social_private.reactions add constraint reactions_target_kind_check CHECK ((target_kind = ANY (ARRAY['wish'::text, 'post'::text])));
alter table hochu_social_private.recurring add constraint recurring_budget_check CHECK (((budget >= (1)::numeric) AND (budget <= (1000000000)::numeric)));
alter table hochu_social_private.recurring add constraint recurring_interval_days_check CHECK (((interval_days >= 1) AND (interval_days <= 365)));
alter table hochu_social_private.recurring add constraint recurring_title_check CHECK (((char_length(title) >= 4) AND (char_length(title) <= 120)));
alter table hochu_social_private.recurring_offers add constraint recurring_offers_body_check CHECK (((char_length(body) >= 4) AND (char_length(body) <= 1000)));
alter table hochu_social_private.recurring_offers add constraint recurring_offers_price_check CHECK (((price >= (1)::numeric) AND (price <= (1000000000)::numeric)));
alter table hochu_social_private.reports add constraint reports_reason_check CHECK (((char_length(reason) >= 4) AND (char_length(reason) <= 500)));
alter table hochu_social_private.reports add constraint reports_reporter_id_target_kind_target_id_key UNIQUE (reporter_id, target_kind, target_id);
alter table hochu_social_private.reports add constraint reports_status_check CHECK ((status = ANY (ARRAY['new'::text, 'hidden'::text, 'dismissed'::text])));
alter table hochu_social_private.reports add constraint reports_target_kind_check CHECK ((target_kind = ANY (ARRAY['wish'::text, 'post'::text, 'comment'::text])));
alter table hochu_social_private.rules add constraint rules_deadline_days_check CHECK (((deadline_days >= 1) AND (deadline_days <= 90)));
alter table hochu_social_private.rules add constraint rules_max_budget_check CHECK ((max_budget >= (0)::numeric));
alter table hochu_social_private.rules add constraint rules_min_budget_check CHECK ((min_budget >= (0)::numeric));
alter table hochu_social_private.settings add constraint settings_persona_check CHECK ((persona = ANY (ARRAY['buyer'::text, 'seller'::text, 'expert'::text])));
alter table hochu_social_private.storefronts add constraint storefronts_about_check CHECK ((char_length(about) <= 1000));
alter table hochu_social_private.storefronts add constraint storefronts_color_check CHECK ((color ~ '^#[0-9a-fA-F]{6}$'::text));
alter table hochu_social_private.storefronts add constraint storefronts_slug_check CHECK ((slug ~ '^[a-z0-9-]{3,60}$'::text));
alter table hochu_social_private.storefronts add constraint storefronts_slug_key UNIQUE (slug);
alter table hochu_social_private.tasks add constraint tasks_note_check CHECK ((char_length(note) <= 1500));
alter table hochu_social_private.tasks add constraint tasks_shop_id_request_id_key UNIQUE (shop_id, request_id);
alter table hochu_social_private.tasks add constraint tasks_status_check CHECK ((status = ANY (ARRAY['open'::text, 'draft'::text, 'sent'::text, 'closed'::text])));
alter table hochu_social_private.team add constraint team_role_check CHECK ((role = ANY (ARRAY['manager'::text, 'viewer'::text])));
alter table hochu_social_private.team add constraint team_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'declined'::text, 'removed'::text])));
alter table hochu_test.confirmations add constraint confirmations_decision_check CHECK ((decision = ANY (ARRAY['confirmed'::text, 'declined'::text])));
alter table hochu_test.deals add constraint deals_status_check CHECK ((status = ANY (ARRAY['confirming'::text, 'completed'::text, 'cancelled'::text, 'expired'::text])));
alter table hochu_trade_private.feedback add constraint feedback_note_check CHECK ((char_length(note) <= 300));
alter table hochu_trade_private.feedback add constraint feedback_reason_check CHECK ((reason = ANY (ARRAY['price'::text, 'model'::text, 'delivery'::text, 'other'::text, 'unspecified'::text])));
alter table hochu_trade_private.notes add constraint notes_note_check CHECK ((char_length(note) <= 1000));
alter table hochu_trade_private.voices add constraint voices_duration_ms_check CHECK (((duration_ms >= 1) AND (duration_ms <= 180000)));
alter table hochu_trade_private.voices add constraint voices_kind_check CHECK ((kind = ANY (ARRAY['direct'::text, 'offer'::text])));
alter table hochu_trade_private.voices add constraint voices_path_key UNIQUE (path);
alter table hochu_trade_private.voices add constraint voices_size_check CHECK (((size >= 1) AND (size <= 10485760)));
alter table hochu_trade_private.watches add constraint watches_threshold_check CHECK (((threshold > (0)::numeric) AND (threshold <= (1000000000)::numeric)));
alter table hochu_workspace_private.blocks add constraint blocks_check CHECK ((owner_id <> other_id));
alter table hochu_workspace_private.floors add constraint floors_amount_check CHECK (((amount >= (1)::numeric) AND (amount <= (1000000000)::numeric)));
alter table hochu_workspace_private.flow add constraint flow_stage_check CHECK ((stage = ANY (ARRAY['selected'::text, 'agreed'::text, 'ready'::text, 'shipped'::text, 'started'::text, 'work_done'::text, 'received'::text, 'completed'::text, 'cancelled'::text])));
alter table hochu_workspace_private.templates add constraint templates_body_check CHECK (((char_length(body) >= 4) AND (char_length(body) <= 1500)));
alter table hochu_workspace_private.templates add constraint templates_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 80)));
alter table public.deals add constraint deals_offer_id_key UNIQUE (offer_id);
alter table public.deals add constraint deals_request_id_key UNIQUE (request_id);
alter table public.deals add constraint deals_status_check CHECK ((status = ANY (ARRAY['selected'::text, 'completed'::text, 'cancelled'::text])));
alter table public.gimi_population_v57 add constraint gimi_population_v57_check CHECK (((sellers_count >= 0) AND (sellers_count <= users_count)));
alter table public.gimi_population_v57 add constraint gimi_population_v57_id_check CHECK (id);
alter table public.gimi_population_v57 add constraint gimi_population_v57_users_count_check CHECK ((users_count >= 0));
alter table public.hochu_business_verifications_v181 add constraint hochu_business_verifications_v181_kind_check CHECK ((kind = ANY (ARRAY['ip'::text, 'company'::text])));
alter table public.hochu_business_verifications_v181 add constraint hochu_business_verifications_v181_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'verified'::text, 'rejected'::text, 'revoked'::text])));
alter table public.hochu_crowd_bids_v200 add constraint hochu_crowd_bids_v200_campaign_id_seller_id_min_buyers_key UNIQUE (campaign_id, seller_id, min_buyers);
alter table public.hochu_crowd_bids_v200 add constraint hochu_crowd_bids_v200_details_check CHECK ((char_length(details) <= 500));
alter table public.hochu_crowd_bids_v200 add constraint hochu_crowd_bids_v200_min_buyers_check CHECK (((min_buyers >= 2) AND (min_buyers <= 100)));
alter table public.hochu_crowd_bids_v200 add constraint hochu_crowd_bids_v200_unit_price_check CHECK (((unit_price >= (1)::numeric) AND (unit_price <= (1000000000)::numeric)));
alter table public.hochu_crowd_campaigns_v200 add constraint hochu_crowd_campaigns_v200_category_check CHECK (((char_length(category) >= 2) AND (char_length(category) <= 80)));
alter table public.hochu_crowd_campaigns_v200 add constraint hochu_crowd_campaigns_v200_city_check CHECK (((char_length(city) >= 2) AND (char_length(city) <= 100)));
alter table public.hochu_crowd_campaigns_v200 add constraint hochu_crowd_campaigns_v200_description_check CHECK ((char_length(description) <= 1000));
alter table public.hochu_crowd_campaigns_v200 add constraint hochu_crowd_campaigns_v200_image_paths_check CHECK ((cardinality(image_paths) <= 5));
alter table public.hochu_crowd_campaigns_v200 add constraint hochu_crowd_campaigns_v200_status_check CHECK ((status = ANY (ARRAY['open'::text, 'closed'::text])));
alter table public.hochu_crowd_campaigns_v200 add constraint hochu_crowd_campaigns_v200_target_size_check CHECK (((target_size >= 2) AND (target_size <= 100)));
alter table public.hochu_crowd_campaigns_v200 add constraint hochu_crowd_campaigns_v200_title_check CHECK (((char_length(title) >= 5) AND (char_length(title) <= 120)));
alter table public.hochu_crowd_campaigns_v200 add constraint hochu_crowd_campaigns_v200_wanted_price_check CHECK (((wanted_price > (0)::numeric) AND (wanted_price <= (1000000000)::numeric)));
alter table public.hochu_crowd_confirmations_v210 add constraint hochu_crowd_confirmations_v210_deal_id_buyer_id_key UNIQUE (deal_id, buyer_id);
alter table public.hochu_crowd_confirmations_v210 add constraint hochu_crowd_confirmations_v210_decision_check CHECK ((decision = ANY (ARRAY['confirmed'::text, 'declined'::text])));
alter table public.hochu_crowd_deals_v210 add constraint hochu_crowd_deals_v210_bid_id_key UNIQUE (bid_id);
alter table public.hochu_crowd_deals_v210 add constraint hochu_crowd_deals_v210_check CHECK ((confirmation_deadline > created_at));
alter table public.hochu_crowd_deals_v210 add constraint hochu_crowd_deals_v210_locked_price_check CHECK ((locked_price > (0)::numeric));
alter table public.hochu_crowd_deals_v210 add constraint hochu_crowd_deals_v210_min_buyers_check CHECK (((min_buyers >= 2) AND (min_buyers <= 100)));
alter table public.hochu_crowd_deals_v210 add constraint hochu_crowd_deals_v210_status_check CHECK ((status = ANY (ARRAY['confirming'::text, 'completed'::text, 'cancelled'::text, 'expired'::text])));
alter table public.hochu_crowd_price_events_v203 add constraint hochu_crowd_price_events_v203_campaign_id_bid_id_key UNIQUE (campaign_id, bid_id);
alter table public.hochu_direct_chats_v237 add constraint hochu_direct_chats_v237_order CHECK ((user_low < user_high));
alter table public.hochu_direct_chats_v237 add constraint hochu_direct_chats_v237_pair UNIQUE (user_low, user_high);
alter table public.hochu_direct_messages_v237 add constraint hochu_direct_messages_v237_body_check CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 2000)));
alter table public.hochu_pro_alert_deliveries_v192 add constraint hochu_pro_alert_deliveries_v192_score_check CHECK (((score >= 0) AND (score <= 100)));
alter table public.hochu_pro_reminders_v193 add constraint hochu_pro_reminders_v193_reminder_type_check CHECK ((reminder_type = ANY (ARRAY['expiring_3d'::text, 'expired'::text])));
alter table public.hochu_rate_events_v15 add constraint hochu_rate_events_v15_kind_check CHECK ((kind = ANY (ARRAY['request'::text, 'offer'::text, 'message'::text])));
alter table public.hochu_rate_events_v15 add constraint hochu_rate_events_v15_kind_source_id_key UNIQUE (kind, source_id);
alter table public.hochu_reports add constraint hochu_reports_details_check CHECK ((char_length(details) <= 1000));
alter table public.hochu_reports add constraint hochu_reports_reason_check CHECK ((reason = ANY (ARRAY['spam'::text, 'fraud'::text, 'prohibited'::text, 'abuse'::text, 'other'::text])));
alter table public.hochu_reports add constraint hochu_reports_reporter_id_target_type_target_id_key UNIQUE (reporter_id, target_type, target_id);
alter table public.hochu_reports add constraint hochu_reports_status_check CHECK ((status = ANY (ARRAY['new'::text, 'resolved'::text, 'dismissed'::text])));
alter table public.hochu_reports add constraint hochu_reports_target_type_check CHECK ((target_type = ANY (ARRAY['request'::text, 'seller'::text])));
alter table public.hochu_suspensions add constraint hochu_suspensions_reason_check CHECK (((char_length(reason) >= 4) AND (char_length(reason) <= 500)));
alter table public.messages add constraint messages_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 2000)));
alter table public.notifications add constraint notifications_auction_event_check CHECK (((auction_event IS NULL) OR (auction_event = ANY (ARRAY['auction_ended_buyer'::text, 'auction_ended_seller'::text, 'auction_choice_reminder'::text]))));
alter table public.notifications add constraint notifications_qa_event_check CHECK (((qa_event IS NULL) OR (qa_event = ANY (ARRAY['question_asked'::text, 'question_answered'::text]))));
alter table public.notifications add constraint notifications_request_event_check CHECK (((request_event IS NULL) OR (request_event = 'request_expired'::text)));
alter table public.offer_images add constraint offer_images_path_key UNIQUE (path);
alter table public.offers add constraint offers_description_check CHECK (((char_length(description) >= 4) AND (char_length(description) <= 2000)));
alter table public.offers add constraint offers_price_check CHECK (((price > (0)::numeric) AND (price <= (1000000000)::numeric)));
alter table public.offers add constraint offers_request_id_seller_id_key UNIQUE (request_id, seller_id);
alter table public.profiles add constraint profiles_about_check CHECK ((char_length(about) <= 700));
alter table public.profiles add constraint profiles_city_check CHECK ((char_length(city) <= 100));
alter table public.profiles add constraint profiles_display_name_check CHECK (((char_length(display_name) >= 1) AND (char_length(display_name) <= 80)));
alter table public.profiles add constraint profiles_seller_type_check CHECK ((seller_type = ANY (ARRAY['individual'::text, 'business'::text])));
alter table public.requests add constraint request_photo_count_v240 CHECK (((cardinality(image_paths) <= 5) AND (array_position(image_paths, NULL::text) IS NULL) AND (revision >= 0)));
alter table public.requests add constraint requests_budget_check CHECK (((budget > (0)::numeric) AND (budget <= (1000000000)::numeric)));
alter table public.requests add constraint requests_category_check CHECK (((char_length(category) >= 2) AND (char_length(category) <= 80)));
alter table public.requests add constraint requests_city_check CHECK (((char_length(city) >= 2) AND (char_length(city) <= 100)));
alter table public.requests add constraint requests_description_check CHECK ((char_length(description) <= 2000));
alter table public.requests add constraint requests_quantity_check CHECK (((quantity >= 1) AND (quantity <= 10000)));
alter table public.requests add constraint requests_status_check CHECK ((status = ANY (ARRAY['open'::text, 'closed'::text])));
alter table public.requests add constraint requests_title_check CHECK (((char_length(title) >= 4) AND (char_length(title) <= 120)));
alter table public.requests add constraint requests_valid_for_days_check CHECK ((valid_for_days = ANY (ARRAY[7, 14, 30, 90])));
alter table public.saved_searches add constraint saved_searches_brand_check CHECK ((char_length(brand) <= 80));
alter table public.saved_searches add constraint saved_searches_brand_keys_check CHECK (((cardinality(brand_keys) <= 30) AND (array_position(brand_keys, NULL::text) IS NULL)));
alter table public.saved_searches add constraint saved_searches_categories_check CHECK (((cardinality(categories) <= 150) AND (array_position(categories, NULL::text) IS NULL)));
alter table public.saved_searches add constraint saved_searches_category_check CHECK ((char_length(category) <= 100));
alter table public.saved_searches add constraint saved_searches_check CHECK (((char_length(model) <= 120) AND ((model = ''::text) OR (brand <> ''::text))));
alter table public.saved_searches add constraint saved_searches_check1 CHECK (((min_budget IS NULL) OR (max_budget IS NULL) OR (min_budget <= max_budget)));
alter table public.saved_searches add constraint saved_searches_check2 CHECK (((brand = ''::text) OR (cardinality(brand_keys) > 0)));
alter table public.saved_searches add constraint saved_searches_check3 CHECK (((model = ''::text) OR (cardinality(model_keys) > 0)));
alter table public.saved_searches add constraint saved_searches_check4 CHECK (((category = ''::text) OR (cardinality(categories) > 0)));
alter table public.saved_searches add constraint saved_searches_check5 CHECK (((octet_length((categories)::text) <= 20000) AND (octet_length((brand_keys)::text) <= 4000) AND (octet_length((model_keys)::text) <= 2000)));
alter table public.saved_searches add constraint saved_searches_city_check CHECK ((char_length(city) <= 100));
alter table public.saved_searches add constraint saved_searches_max_budget_check CHECK (((max_budget >= (0)::numeric) AND (max_budget <= (1000000000)::numeric)));
alter table public.saved_searches add constraint saved_searches_min_budget_check CHECK (((min_budget >= (0)::numeric) AND (min_budget <= (1000000000)::numeric)));
alter table public.saved_searches add constraint saved_searches_model_keys_check CHECK (((cardinality(model_keys) <= 10) AND (array_position(model_keys, NULL::text) IS NULL)));
alter table public.saved_searches add constraint saved_searches_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 80)));
alter table public.saved_searches add constraint saved_searches_query_check CHECK ((char_length(query) <= 120));
alter table public.saved_searches add constraint saved_searches_query_keys_check CHECK (((cardinality(query_keys) <= 30) AND (array_position(query_keys, NULL::text) IS NULL) AND (octet_length((query_keys)::text) <= 4000)));
alter table public.saved_sellers add constraint saved_sellers_check CHECK ((user_id <> seller_id));
alter table public.seller_reviews add constraint seller_reviews_comment_check CHECK ((char_length(comment) <= 1000));
alter table public.seller_reviews add constraint seller_reviews_deal_id_key UNIQUE (deal_id);
alter table public.seller_reviews add constraint seller_reviews_rating_check CHECK (((rating >= 1) AND (rating <= 5)));
alter table public.seller_subscriptions add constraint seller_subscriptions_category_check CHECK (((char_length(category) >= 2) AND (char_length(category) <= 80)));
alter table public.seller_subscriptions add constraint seller_subscriptions_city_check CHECK ((char_length(city) <= 100));
alter table public.seller_subscriptions add constraint seller_subscriptions_max_budget_check CHECK (((max_budget IS NULL) OR ((max_budget > (0)::numeric) AND (max_budget <= (1000000000)::numeric))));
alter table public.seller_subscriptions add constraint seller_subscriptions_min_budget_check CHECK (((min_budget IS NULL) OR ((min_budget >= (0)::numeric) AND (min_budget <= (1000000000)::numeric))));
alter table public.seller_subscriptions add constraint unique_seller_category_city UNIQUE (seller_id, category, city);
alter table public.seller_subscriptions add constraint valid_budget_range CHECK (((min_budget IS NULL) OR (max_budget IS NULL) OR (min_budget <= max_budget)));
alter table gimi_buyer_private.publications add constraint publications_paid_order_id_fkey FOREIGN KEY (paid_order_id) REFERENCES hochu_guidance_private.tariff_orders(id) ON DELETE CASCADE DEFERRABLE;
alter table gimi_buyer_private.publications add constraint publications_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table gimi_journey_private.preferences add constraint preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table gimi_journey_private.reminders add constraint reminders_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;
alter table gimi_journey_private.reminders add constraint reminders_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table gimi_launch_private.rate_windows add constraint rate_windows_actor_fkey FOREIGN KEY (actor) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table gimi_private.push_subscriptions_v67 add constraint push_subscriptions_v67_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_auction_private.auctions add constraint auctions_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_auction_private.auctions add constraint auctions_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_auction_private.bid_events add constraint bid_events_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE CASCADE;
alter table hochu_auction_private.bid_events add constraint bid_events_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_auction_private.bid_events add constraint bid_events_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_auction_private.notice_jobs add constraint notice_jobs_request_id_fkey FOREIGN KEY (request_id) REFERENCES hochu_auction_private.auctions(request_id) ON DELETE CASCADE;
alter table hochu_auction_private.notice_receipts add constraint notice_receipts_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_auction_private.notice_receipts add constraint notice_receipts_request_id_fkey FOREIGN KEY (request_id) REFERENCES hochu_auction_private.auctions(request_id) ON DELETE CASCADE;
alter table hochu_calls_private.attention_reads_v53 add constraint attention_reads_v53_call_id_fkey FOREIGN KEY (call_id) REFERENCES hochu_calls_private.calls(id) ON DELETE CASCADE;
alter table hochu_calls_private.attention_reads_v53 add constraint attention_reads_v53_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_calls_private.calls add constraint calls_callee_id_fkey FOREIGN KEY (callee_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_calls_private.calls add constraint calls_caller_id_fkey FOREIGN KEY (caller_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_calls_private.phone_contacts add constraint phone_contacts_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_calls_private.preferences add constraint preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_calls_private.slots add constraint slots_call_id_fkey FOREIGN KEY (call_id) REFERENCES hochu_calls_private.calls(id) ON DELETE CASCADE;
alter table hochu_calls_private.slots add constraint slots_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_comfort_private.offer_history add constraint offer_history_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE CASCADE;
alter table hochu_comfort_private.pins add constraint pins_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_comfort_private.preferred add constraint preferred_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE CASCADE;
alter table hochu_comfort_private.preferred add constraint preferred_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_comfort_private.preferred add constraint preferred_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_comfort_private.sends add constraint sends_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_crowd_media_private.creations add constraint creations_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.hochu_crowd_campaigns_v200(id) ON DELETE CASCADE;
alter table hochu_crowd_media_private.creations add constraint creations_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_crowd_media_private.favorites add constraint favorites_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.hochu_crowd_campaigns_v200(id) ON DELETE CASCADE;
alter table hochu_crowd_media_private.favorites add constraint favorites_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_deletion_private.files add constraint files_job_id_fkey FOREIGN KEY (job_id) REFERENCES hochu_deletion_private.jobs(id) ON DELETE CASCADE;
alter table hochu_growth_private.api_windows add constraint api_windows_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES hochu_growth_private.shops(id) ON DELETE CASCADE;
alter table hochu_growth_private.auto_buyers add constraint auto_buyers_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_growth_private.auto_sellers add constraint auto_sellers_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE CASCADE;
alter table hochu_growth_private.buyer_reviews add constraint buyer_reviews_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id);
alter table hochu_growth_private.buyer_reviews add constraint buyer_reviews_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;
alter table hochu_growth_private.buyer_reviews add constraint buyer_reviews_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id);
alter table hochu_growth_private.case_messages add constraint case_messages_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id);
alter table hochu_growth_private.case_messages add constraint case_messages_case_id_fkey FOREIGN KEY (case_id) REFERENCES hochu_growth_private.cases(id) ON DELETE CASCADE;
alter table hochu_growth_private.cases add constraint cases_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;
alter table hochu_growth_private.cases add constraint cases_opened_by_fkey FOREIGN KEY (opened_by) REFERENCES auth.users(id);
alter table hochu_growth_private.cases add constraint cases_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id);
alter table hochu_growth_private.catalog_quotes add constraint catalog_quotes_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE SET NULL;
alter table hochu_growth_private.catalog_quotes add constraint catalog_quotes_product_id_fkey FOREIGN KEY (product_id) REFERENCES hochu_growth_private.products(id) ON DELETE CASCADE;
alter table hochu_growth_private.catalog_quotes add constraint catalog_quotes_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_growth_private.catalog_quotes add constraint catalog_quotes_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES hochu_growth_private.shops(id) ON DELETE CASCADE;
alter table hochu_growth_private.evidence add constraint evidence_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_growth_private.evidence add constraint evidence_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;
alter table hochu_growth_private.leads add constraint leads_from_shop_fkey FOREIGN KEY (from_shop) REFERENCES hochu_growth_private.shops(id) DEFERRABLE;
alter table hochu_growth_private.leads add constraint leads_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES hochu_growth_private.partners(id) DEFERRABLE;
alter table hochu_growth_private.leads add constraint leads_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_growth_private.leads add constraint leads_to_shop_fkey FOREIGN KEY (to_shop) REFERENCES hochu_growth_private.shops(id) DEFERRABLE;
alter table hochu_growth_private.locations add constraint locations_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_growth_private.partners add constraint partners_from_shop_fkey FOREIGN KEY (from_shop) REFERENCES hochu_growth_private.shops(id) DEFERRABLE;
alter table hochu_growth_private.partners add constraint partners_to_shop_fkey FOREIGN KEY (to_shop) REFERENCES hochu_growth_private.shops(id) DEFERRABLE;
alter table hochu_growth_private.products add constraint products_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES hochu_growth_private.shops(id) ON DELETE CASCADE;
alter table hochu_growth_private.programs add constraint programs_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_growth_private.quotes add constraint quotes_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE SET NULL;
alter table hochu_growth_private.quotes add constraint quotes_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE CASCADE;
alter table hochu_growth_private.receipts add constraint receipts_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;
alter table hochu_growth_private.receipts add constraint receipts_recommendation_id_fkey FOREIGN KEY (recommendation_id) REFERENCES hochu_growth_private.recommendations(id) ON DELETE SET NULL;
alter table hochu_growth_private.recommendations add constraint recommendations_referrer_id_fkey FOREIGN KEY (referrer_id) REFERENCES auth.users(id);
alter table hochu_growth_private.recommendations add constraint recommendations_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_growth_private.recommendations add constraint recommendations_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id);
alter table hochu_growth_private.rewards add constraint rewards_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;
alter table hochu_growth_private.rewards add constraint rewards_payer_id_fkey FOREIGN KEY (payer_id) REFERENCES auth.users(id);
alter table hochu_growth_private.rewards add constraint rewards_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES auth.users(id);
alter table hochu_growth_private.rewards add constraint rewards_recommendation_id_fkey FOREIGN KEY (recommendation_id) REFERENCES hochu_growth_private.recommendations(id) DEFERRABLE;
alter table hochu_growth_private.sales add constraint sales_product_id_fkey FOREIGN KEY (product_id) REFERENCES hochu_growth_private.products(id) ON DELETE CASCADE;
alter table hochu_growth_private.sharing add constraint sharing_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_growth_private.shops add constraint shops_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id);
alter table hochu_guidance_private.events add constraint events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table hochu_guidance_private.events add constraint events_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;
alter table hochu_guidance_private.notices add constraint notices_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;
alter table hochu_guidance_private.notices add constraint notices_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_guidance_private.offer_watches add constraint offer_watches_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_guidance_private.offer_watches add constraint offer_watches_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_guidance_private.schedule add constraint schedule_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;
alter table hochu_guidance_private.schedule add constraint schedule_delayed_by_fkey FOREIGN KEY (delayed_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table hochu_guidance_private.schedule add constraint schedule_proposed_by_fkey FOREIGN KEY (proposed_by) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_guidance_private.seller_views add constraint seller_views_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_guidance_private.seller_views add constraint seller_views_viewer_id_fkey FOREIGN KEY (viewer_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_guidance_private.tariff_drafts add constraint tariff_drafts_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_guidance_private.tariff_events add constraint tariff_events_order_id_fkey FOREIGN KEY (order_id) REFERENCES hochu_guidance_private.tariff_orders(id) ON DELETE CASCADE;
alter table hochu_guidance_private.tariff_orders add constraint tariff_orders_reviewer_id_fkey FOREIGN KEY (reviewer_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table hochu_guidance_private.tariff_orders add constraint tariff_orders_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_kindness_private.events add constraint events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id);
alter table hochu_kindness_private.events add constraint events_wish_id_fkey FOREIGN KEY (wish_id) REFERENCES hochu_kindness_private.wishes(id) ON DELETE CASCADE;
alter table hochu_kindness_private.offers add constraint offers_helper_id_fkey FOREIGN KEY (helper_id) REFERENCES auth.users(id);
alter table hochu_kindness_private.offers add constraint offers_wish_id_fkey FOREIGN KEY (wish_id) REFERENCES hochu_kindness_private.wishes(id) ON DELETE CASCADE;
alter table hochu_kindness_private.reports add constraint reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES auth.users(id);
alter table hochu_kindness_private.reports add constraint reports_reviewer_id_fkey FOREIGN KEY (reviewer_id) REFERENCES auth.users(id);
alter table hochu_kindness_private.reports add constraint reports_wish_id_fkey FOREIGN KEY (wish_id) REFERENCES hochu_kindness_private.wishes(id) DEFERRABLE;
alter table hochu_kindness_private.wishes add constraint wishes_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id);
alter table hochu_kindness_private.wishes add constraint wishes_helper_id_fkey FOREIGN KEY (helper_id) REFERENCES auth.users(id);
alter table hochu_questions_private.questions add constraint questions_answered_by_fkey FOREIGN KEY (answered_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table hochu_questions_private.questions add constraint questions_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_questions_private.questions add constraint questions_hidden_by_fkey FOREIGN KEY (hidden_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table hochu_questions_private.questions add constraint questions_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_questions_private.reports add constraint reports_question_id_fkey FOREIGN KEY (question_id) REFERENCES hochu_questions_private.questions(id) ON DELETE CASCADE;
alter table hochu_questions_private.reports add constraint reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_questions_private.reports add constraint reports_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table hochu_search_private.notified_requests add constraint notified_requests_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_search_private.notified_requests add constraint notified_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_service_private.chat_files add constraint chat_files_chat_id_fkey FOREIGN KEY (chat_id) REFERENCES public.hochu_direct_chats_v237(id) ON DELETE CASCADE;
alter table hochu_service_private.chat_files add constraint chat_files_message_id_fkey FOREIGN KEY (message_id) REFERENCES public.hochu_direct_messages_v237(id) ON DELETE CASCADE;
alter table hochu_service_private.chat_files add constraint chat_files_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id);
alter table hochu_service_private.replies add constraint replies_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id);
alter table hochu_service_private.replies add constraint replies_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES hochu_service_private.tickets(id) ON DELETE CASCADE;
alter table hochu_service_private.ticket_events add constraint ticket_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id);
alter table hochu_service_private.ticket_events add constraint ticket_events_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES hochu_service_private.tickets(id) ON DELETE CASCADE;
alter table hochu_service_private.tickets add constraint tickets_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id);
alter table hochu_social_private.ad_views add constraint ad_views_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES hochu_social_private.campaigns(id) DEFERRABLE;
alter table hochu_social_private.ad_views add constraint ad_views_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id);
alter table hochu_social_private.ai_usage add constraint ai_usage_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) DEFERRABLE;
alter table hochu_social_private.ai_usage add constraint ai_usage_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES hochu_growth_private.shops(id) DEFERRABLE;
alter table hochu_social_private.ai_usage add constraint ai_usage_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id);
alter table hochu_social_private.campaigns add constraint campaigns_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) DEFERRABLE;
alter table hochu_social_private.campaigns add constraint campaigns_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id);
alter table hochu_social_private.campaigns add constraint campaigns_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES hochu_growth_private.shops(id) DEFERRABLE;
alter table hochu_social_private.comments add constraint comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_social_private.drafts add constraint drafts_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_social_private.favorites add constraint favorites_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_social_private.favorites add constraint favorites_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_social_private.follows add constraint follows_target_id_fkey FOREIGN KEY (target_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_social_private.follows add constraint follows_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_social_private.history add constraint history_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_social_private.history add constraint history_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_social_private.lead_access add constraint lead_access_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) DEFERRABLE;
alter table hochu_social_private.lead_access add constraint lead_access_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES hochu_growth_private.shops(id) DEFERRABLE;
alter table hochu_social_private.license_events add constraint license_events_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES auth.users(id);
alter table hochu_social_private.license_events add constraint license_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id);
alter table hochu_social_private.licenses add constraint licenses_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES auth.users(id);
alter table hochu_social_private.licenses add constraint licenses_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id);
alter table hochu_social_private.members add constraint members_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_social_private.monitor_seen add constraint monitor_seen_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) DEFERRABLE;
alter table hochu_social_private.monitor_seen add constraint monitor_seen_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES hochu_growth_private.shops(id) DEFERRABLE;
alter table hochu_social_private.plan_requests add constraint plan_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id);
alter table hochu_social_private.posts add constraint posts_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_social_private.posts add constraint posts_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE SET NULL;
alter table hochu_social_private.posts add constraint posts_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE SET NULL;
alter table hochu_social_private.qualification add constraint qualification_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_social_private.reactions add constraint reactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_social_private.recurring add constraint recurring_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id);
alter table hochu_social_private.recurring add constraint recurring_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES hochu_growth_private.shops(id) DEFERRABLE;
alter table hochu_social_private.recurring_offers add constraint recurring_offers_product_id_fkey FOREIGN KEY (product_id) REFERENCES hochu_growth_private.products(id) DEFERRABLE;
alter table hochu_social_private.recurring_offers add constraint recurring_offers_recurring_id_fkey FOREIGN KEY (recurring_id) REFERENCES hochu_social_private.recurring(id) ON DELETE CASCADE;
alter table hochu_social_private.reports add constraint reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES auth.users(id);
alter table hochu_social_private.reports add constraint reports_reviewer_id_fkey FOREIGN KEY (reviewer_id) REFERENCES auth.users(id);
alter table hochu_social_private.rules add constraint rules_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES hochu_growth_private.shops(id) ON DELETE CASCADE;
alter table hochu_social_private.settings add constraint settings_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_social_private.storefronts add constraint storefronts_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES hochu_growth_private.shops(id) ON DELETE CASCADE;
alter table hochu_social_private.tasks add constraint tasks_assignee_id_fkey FOREIGN KEY (assignee_id) REFERENCES auth.users(id);
alter table hochu_social_private.tasks add constraint tasks_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) DEFERRABLE;
alter table hochu_social_private.tasks add constraint tasks_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES hochu_growth_private.shops(id) DEFERRABLE;
alter table hochu_social_private.team add constraint team_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES hochu_growth_private.shops(id) ON DELETE CASCADE;
alter table hochu_social_private.team add constraint team_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_test.buyers add constraint buyers_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES hochu_test.deals(id) ON DELETE CASCADE;
alter table hochu_test.confirmations add constraint confirmations_deal_id_buyer_id_fkey FOREIGN KEY (deal_id, buyer_id) REFERENCES hochu_test.buyers(deal_id, buyer_id) ON DELETE CASCADE;
alter table hochu_test.snapshot_locks_107 add constraint snapshot_locks_107_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES hochu_test.deals(id) ON DELETE CASCADE;
alter table hochu_trade_private.feedback add constraint feedback_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_trade_private.feedback add constraint feedback_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE CASCADE;
alter table hochu_trade_private.notes add constraint notes_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_trade_private.notes add constraint notes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_trade_private.price_notices add constraint price_notices_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE CASCADE;
alter table hochu_trade_private.price_notices add constraint price_notices_request_id_fkey FOREIGN KEY (request_id) REFERENCES hochu_trade_private.watches(request_id) ON DELETE CASCADE;
alter table hochu_trade_private.renewals add constraint renewals_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE CASCADE;
alter table hochu_trade_private.voices add constraint voices_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_trade_private.watches add constraint watches_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_trade_private.watches add constraint watches_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_workspace_private.blocks add constraint blocks_other_id_fkey FOREIGN KEY (other_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_workspace_private.blocks add constraint blocks_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_workspace_private.events add constraint events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table hochu_workspace_private.events add constraint events_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;
alter table hochu_workspace_private.floors add constraint floors_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE CASCADE;
alter table hochu_workspace_private.flow add constraint flow_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;
alter table hochu_workspace_private.hidden add constraint hidden_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table hochu_workspace_private.hidden add constraint hidden_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_workspace_private.preferences add constraint preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table hochu_workspace_private.templates add constraint templates_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.deals add constraint deals_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id);
alter table public.deals add constraint deals_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE CASCADE;
alter table public.deals add constraint deals_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table public.deals add constraint deals_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id);
alter table public.hochu_admins add constraint hochu_admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hochu_business_verifications_v181 add constraint hochu_business_verifications_v181_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hochu_crowd_bids_v200 add constraint hochu_crowd_bids_v200_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.hochu_crowd_campaigns_v200(id) ON DELETE CASCADE;
alter table public.hochu_crowd_bids_v200 add constraint hochu_crowd_bids_v200_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id);
alter table public.hochu_crowd_campaigns_v200 add constraint hochu_crowd_campaigns_v200_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES auth.users(id);
alter table public.hochu_crowd_confirmations_v210 add constraint hochu_crowd_confirmations_v210_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id);
alter table public.hochu_crowd_confirmations_v210 add constraint hochu_crowd_confirmations_v210_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.hochu_crowd_deals_v210(id) ON DELETE CASCADE;
alter table public.hochu_crowd_deal_buyers_v214 add constraint hochu_crowd_deal_buyers_v214_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id);
alter table public.hochu_crowd_deal_buyers_v214 add constraint hochu_crowd_deal_buyers_v214_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.hochu_crowd_deals_v210(id) ON DELETE CASCADE;
alter table public.hochu_crowd_deals_v210 add constraint hochu_crowd_deals_v210_bid_id_fkey FOREIGN KEY (bid_id) REFERENCES public.hochu_crowd_bids_v200(id) DEFERRABLE;
alter table public.hochu_crowd_deals_v210 add constraint hochu_crowd_deals_v210_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.hochu_crowd_campaigns_v200(id) DEFERRABLE;
alter table public.hochu_crowd_deals_v210 add constraint hochu_crowd_deals_v210_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id);
alter table public.hochu_crowd_members_v200 add constraint hochu_crowd_members_v200_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id);
alter table public.hochu_crowd_members_v200 add constraint hochu_crowd_members_v200_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.hochu_crowd_campaigns_v200(id) ON DELETE CASCADE;
alter table public.hochu_crowd_price_events_v203 add constraint hochu_crowd_price_events_v203_bid_id_fkey FOREIGN KEY (bid_id) REFERENCES public.hochu_crowd_bids_v200(id) ON DELETE CASCADE;
alter table public.hochu_crowd_price_events_v203 add constraint hochu_crowd_price_events_v203_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.hochu_crowd_campaigns_v200(id) ON DELETE CASCADE;
alter table public.hochu_direct_chats_v237 add constraint hochu_direct_chats_v237_user_high_fkey FOREIGN KEY (user_high) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.hochu_direct_chats_v237 add constraint hochu_direct_chats_v237_user_low_fkey FOREIGN KEY (user_low) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.hochu_direct_messages_v237 add constraint hochu_direct_messages_v237_chat_id_fkey FOREIGN KEY (chat_id) REFERENCES public.hochu_direct_chats_v237(id) ON DELETE CASCADE;
alter table public.hochu_direct_messages_v237 add constraint hochu_direct_messages_v237_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.hochu_owners add constraint hochu_owners_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hochu_pro_alert_deliveries_v192 add constraint hochu_pro_alert_deliveries_v192_notification_id_fkey FOREIGN KEY (notification_id) REFERENCES public.notifications(id) ON DELETE SET NULL;
alter table public.hochu_pro_alert_deliveries_v192 add constraint hochu_pro_alert_deliveries_v192_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table public.hochu_pro_alert_deliveries_v192 add constraint hochu_pro_alert_deliveries_v192_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hochu_pro_audit_v19 add constraint hochu_pro_audit_v19_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id);
alter table public.hochu_pro_audit_v19 add constraint hochu_pro_audit_v19_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hochu_pro_entitlements_v19 add constraint hochu_pro_entitlements_v19_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES auth.users(id);
alter table public.hochu_pro_entitlements_v19 add constraint hochu_pro_entitlements_v19_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hochu_pro_reminders_v193 add constraint hochu_pro_reminders_v193_notification_id_fkey FOREIGN KEY (notification_id) REFERENCES public.notifications(id) ON DELETE SET NULL;
alter table public.hochu_pro_reminders_v193 add constraint hochu_pro_reminders_v193_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hochu_rate_events_v15 add constraint hochu_rate_events_v15_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hochu_reports add constraint hochu_reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hochu_suspensions add constraint hochu_suspensions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hochu_verification_submissions_v182 add constraint hochu_verification_submissions_v182_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.messages add constraint messages_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE CASCADE;
alter table public.messages add constraint messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.notifications add constraint notifications_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE SET NULL;
alter table public.notifications add constraint notifications_question_id_fkey FOREIGN KEY (question_id) REFERENCES hochu_questions_private.questions(id) ON DELETE SET NULL;
alter table public.notifications add constraint notifications_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.notifications add constraint notifications_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE SET NULL;
alter table public.offer_images add constraint offer_images_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE CASCADE;
alter table public.offers add constraint offers_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE CASCADE;
alter table public.offers add constraint offers_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.profiles add constraint profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.requests add constraint requests_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.saved_searches add constraint saved_searches_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.saved_sellers add constraint saved_sellers_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.saved_sellers add constraint saved_sellers_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.seller_reviews add constraint seller_reviews_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id);
alter table public.seller_reviews add constraint seller_reviews_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE CASCADE;
alter table public.seller_reviews add constraint seller_reviews_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id);
alter table public.seller_subscriptions add constraint seller_subscriptions_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;


-- ============================================================================
-- Индексы (191)
-- ============================================================================

CREATE INDEX publications_paid_v58 ON gimi_buyer_private.publications USING btree (paid_order_id) WHERE (paid_order_id IS NOT NULL);
CREATE INDEX publications_user_month_v58 ON gimi_buyer_private.publications USING btree (user_id, created_at);
CREATE INDEX journey_reminder_deal_v59 ON gimi_journey_private.reminders USING btree (deal_id);
CREATE INDEX launch_rate_expiry_v62 ON gimi_launch_private.rate_windows USING btree (window_at);
CREATE INDEX push_subscriptions_user_v67 ON gimi_private.push_subscriptions_v67 USING btree (user_id);
CREATE INDEX auction_buyer_idx ON hochu_auction_private.auctions USING btree (buyer_id);
CREATE INDEX auction_events_offer_idx ON hochu_auction_private.bid_events USING btree (offer_id);
CREATE INDEX auction_events_request_time_idx ON hochu_auction_private.bid_events USING btree (request_id, created_at DESC);
CREATE INDEX auction_events_seller_time_idx ON hochu_auction_private.bid_events USING btree (seller_id, created_at DESC);
CREATE INDEX auction_notice_due_idx ON hochu_auction_private.notice_jobs USING btree (next_due_at, request_id) WHERE (phase <> 'done'::text);
CREATE INDEX auction_notice_recipient_idx ON hochu_auction_private.notice_receipts USING btree (recipient_id);
CREATE INDEX attention_reads_call_v53 ON hochu_calls_private.attention_reads_v53 USING btree (call_id);
CREATE INDEX calls_active_v38 ON hochu_calls_private.calls USING btree (state) WHERE (state = ANY (ARRAY['ringing'::text, 'accepted'::text]));
CREATE INDEX calls_callee_history_v38 ON hochu_calls_private.calls USING btree (callee_id, created_at DESC);
CREATE INDEX calls_caller_history_v38 ON hochu_calls_private.calls USING btree (caller_id, created_at DESC);
CREATE INDEX calls_slots_id_v38 ON hochu_calls_private.slots USING btree (call_id);
CREATE INDEX offer_history_offer ON hochu_comfort_private.offer_history USING btree (offer_id, id DESC);
CREATE INDEX pins_actor_v54 ON hochu_comfort_private.pins USING btree (actor_id);
CREATE INDEX pins_message ON hochu_comfort_private.pins USING btree (kind, message_id);
CREATE INDEX preferred_offer_v54 ON hochu_comfort_private.preferred USING btree (offer_id);
CREATE INDEX preferred_request_v54 ON hochu_comfort_private.preferred USING btree (request_id);
CREATE INDEX replies_context ON hochu_comfort_private.replies USING btree (kind, context_id);
CREATE INDEX replies_parent ON hochu_comfort_private.replies USING btree (kind, reply_id);
CREATE INDEX sends_message ON hochu_comfort_private.sends USING btree (kind, message_id);
CREATE INDEX g62_fk_e4e4e0c29c931c80 ON hochu_crowd_media_private.creations USING btree (campaign_id);
CREATE INDEX g62_fk_9ed5714afc714500 ON hochu_crowd_media_private.favorites USING btree (campaign_id);
CREATE INDEX growth_buyer_reviews_buyer_idx ON hochu_growth_private.buyer_reviews USING btree (buyer_id, created_at);
CREATE INDEX growth_buyer_reviews_seller_idx ON hochu_growth_private.buyer_reviews USING btree (seller_id);
CREATE INDEX growth_case_messages_author_idx ON hochu_growth_private.case_messages USING btree (author_id);
CREATE INDEX growth_case_messages_case_idx ON hochu_growth_private.case_messages USING btree (case_id, id);
CREATE INDEX growth_cases_opened_idx ON hochu_growth_private.cases USING btree (opened_by);
CREATE INDEX growth_cases_queue_idx ON hochu_growth_private.cases USING btree (status, created_at);
CREATE INDEX growth_cases_reviewed_idx ON hochu_growth_private.cases USING btree (reviewed_by);
CREATE INDEX growth_catalog_quotes_offer_idx ON hochu_growth_private.catalog_quotes USING btree (offer_id);
CREATE INDEX growth_catalog_quotes_product_idx ON hochu_growth_private.catalog_quotes USING btree (product_id);
CREATE INDEX growth_catalog_quotes_request_idx ON hochu_growth_private.catalog_quotes USING btree (request_id);
CREATE INDEX growth_evidence_author_idx ON hochu_growth_private.evidence USING btree (author_id);
CREATE INDEX growth_evidence_deal_idx ON hochu_growth_private.evidence USING btree (deal_id, created_at);
CREATE INDEX growth_leads_from_idx ON hochu_growth_private.leads USING btree (from_shop);
CREATE INDEX growth_leads_request_idx ON hochu_growth_private.leads USING btree (request_id);
CREATE INDEX growth_leads_to_idx ON hochu_growth_private.leads USING btree (to_shop);
CREATE INDEX growth_partners_from_idx ON hochu_growth_private.partners USING btree (from_shop);
CREATE UNIQUE INDEX growth_partners_pair_idx ON hochu_growth_private.partners USING btree (LEAST(from_shop, to_shop), GREATEST(from_shop, to_shop));
CREATE INDEX growth_partners_to_idx ON hochu_growth_private.partners USING btree (to_shop);
CREATE INDEX growth_products_category_idx ON hochu_growth_private.products USING btree (category);
CREATE INDEX growth_quotes_deal_idx ON hochu_growth_private.quotes USING btree (deal_id);
CREATE INDEX growth_quotes_offer_idx ON hochu_growth_private.quotes USING btree (offer_id, created_at DESC);
CREATE INDEX growth_receipt_recommendation_idx ON hochu_growth_private.receipts USING btree (recommendation_id);
CREATE INDEX growth_recommendations_referrer_idx ON hochu_growth_private.recommendations USING btree (referrer_id, created_at);
CREATE INDEX growth_recommendations_seller_idx ON hochu_growth_private.recommendations USING btree (seller_id, created_at);
CREATE INDEX growth_rewards_payer_idx ON hochu_growth_private.rewards USING btree (payer_id, available_at);
CREATE INDEX growth_rewards_recipient_idx ON hochu_growth_private.rewards USING btree (recipient_id, available_at);
CREATE UNIQUE INDEX growth_shop_token_idx ON hochu_growth_private.shops USING btree (token_hash) WHERE (token_hash IS NOT NULL);
CREATE INDEX growth_shops_owner_idx ON hochu_growth_private.shops USING btree (owner_id);
CREATE INDEX guidance_events_actor_idx ON hochu_guidance_private.events USING btree (actor_id, created_at);
CREATE INDEX guidance_events_deal_idx ON hochu_guidance_private.events USING btree (deal_id, created_at);
CREATE INDEX guidance_notices_recipient_idx ON hochu_guidance_private.notices USING btree (recipient_id);
CREATE INDEX guidance_watches_buyer_idx ON hochu_guidance_private.offer_watches USING btree (buyer_id);
CREATE INDEX guidance_schedule_agreed_idx ON hochu_guidance_private.schedule USING btree (agreed_at) WHERE (agreed_at IS NOT NULL);
CREATE INDEX guidance_schedule_delay_actor_idx ON hochu_guidance_private.schedule USING btree (delayed_by);
CREATE INDEX guidance_schedule_proposer_idx ON hochu_guidance_private.schedule USING btree (proposed_by);
CREATE INDEX guidance_views_actor_idx ON hochu_guidance_private.seller_views USING btree (viewer_id);
CREATE INDEX tariff_events_order_idx ON hochu_guidance_private.tariff_events USING btree (order_id, created_at);
CREATE INDEX tariff_orders_created_idx ON hochu_guidance_private.tariff_orders USING btree (created_at DESC, id);
CREATE INDEX tariff_orders_queue_idx ON hochu_guidance_private.tariff_orders USING btree (status, created_at);
CREATE INDEX tariff_orders_reviewer_idx ON hochu_guidance_private.tariff_orders USING btree (reviewer_id);
CREATE INDEX tariff_orders_user_idx ON hochu_guidance_private.tariff_orders USING btree (user_id, created_at DESC);
CREATE INDEX kindness_events_actor_idx ON hochu_kindness_private.events USING btree (actor_id);
CREATE INDEX kindness_events_wish_idx ON hochu_kindness_private.events USING btree (wish_id, created_at);
CREATE INDEX kindness_offers_helper_idx ON hochu_kindness_private.offers USING btree (helper_id, created_at);
CREATE INDEX kindness_reports_queue_idx ON hochu_kindness_private.reports USING btree (status, created_at);
CREATE INDEX kindness_reports_reporter_idx ON hochu_kindness_private.reports USING btree (reporter_id);
CREATE INDEX kindness_reports_reviewer_idx ON hochu_kindness_private.reports USING btree (reviewer_id);
CREATE INDEX kindness_reports_wish_idx ON hochu_kindness_private.reports USING btree (wish_id);
CREATE INDEX kindness_wishes_author_idx ON hochu_kindness_private.wishes USING btree (author_id, created_at DESC);
CREATE INDEX kindness_wishes_feed_idx ON hochu_kindness_private.wishes USING btree (status, created_at DESC) WHERE (NOT hidden);
CREATE INDEX kindness_wishes_helper_idx ON hochu_kindness_private.wishes USING btree (helper_id);
CREATE INDEX request_questions_answerer_idx ON hochu_questions_private.questions USING btree (answered_by);
CREATE INDEX request_questions_author_idx ON hochu_questions_private.questions USING btree (author_id, created_at DESC);
CREATE INDEX request_questions_hider_idx ON hochu_questions_private.questions USING btree (hidden_by);
CREATE INDEX request_questions_request_idx ON hochu_questions_private.questions USING btree (request_id, created_at, id);
CREATE INDEX question_reports_queue_idx ON hochu_questions_private.reports USING btree (status, created_at, id);
CREATE INDEX question_reports_reporter_idx ON hochu_questions_private.reports USING btree (reporter_id, created_at DESC);
CREATE INDEX question_reports_reviewer_idx ON hochu_questions_private.reports USING btree (reviewed_by);
CREATE INDEX notified_requests_request_idx ON hochu_search_private.notified_requests USING btree (request_id);
CREATE INDEX service_files_chat_idx ON hochu_service_private.chat_files USING btree (chat_id, created_at);
CREATE INDEX service_files_owner_idx ON hochu_service_private.chat_files USING btree (owner_id, created_at);
CREATE INDEX service_replies_author_idx ON hochu_service_private.replies USING btree (author_id, created_at);
CREATE INDEX service_replies_ticket_idx ON hochu_service_private.replies USING btree (ticket_id, created_at);
CREATE INDEX service_events_actor_idx ON hochu_service_private.ticket_events USING btree (actor_id);
CREATE INDEX service_events_ticket_idx ON hochu_service_private.ticket_events USING btree (ticket_id, created_at);
CREATE INDEX service_ticket_owner_idx ON hochu_service_private.tickets USING btree (owner_id, updated_at DESC);
CREATE INDEX service_ticket_queue_idx ON hochu_service_private.tickets USING btree (status, updated_at);
CREATE INDEX social_ad_views_user_idx ON hochu_social_private.ad_views USING btree (user_id);
CREATE INDEX social_ai_usage_request_idx ON hochu_social_private.ai_usage USING btree (request_id);
CREATE INDEX social_ai_usage_shop_idx ON hochu_social_private.ai_usage USING btree (shop_id);
CREATE INDEX social_ai_usage_user_idx ON hochu_social_private.ai_usage USING btree (user_id, created_at);
CREATE INDEX social_campaigns_offer_idx ON hochu_social_private.campaigns USING btree (offer_id);
CREATE INDEX social_campaigns_reviewer_idx ON hochu_social_private.campaigns USING btree (reviewed_by);
CREATE INDEX social_campaigns_shop_idx ON hochu_social_private.campaigns USING btree (shop_id);
CREATE INDEX social_comments_author_idx ON hochu_social_private.comments USING btree (author_id, created_at);
CREATE INDEX social_comments_target_idx ON hochu_social_private.comments USING btree (target_kind, target_id, created_at);
CREATE INDEX social_drafts_owner_idx ON hochu_social_private.drafts USING btree (user_id, updated_at);
CREATE INDEX social_favorites_request_idx ON hochu_social_private.favorites USING btree (request_id);
CREATE INDEX social_follow_target_idx ON hochu_social_private.follows USING btree (target_id);
CREATE INDEX social_history_request_idx ON hochu_social_private.history USING btree (request_id);
CREATE INDEX social_lead_access_request_idx ON hochu_social_private.lead_access USING btree (request_id);
CREATE INDEX social_license_events_granter_idx ON hochu_social_private.license_events USING btree (granted_by);
CREATE INDEX social_license_events_user_idx ON hochu_social_private.license_events USING btree (user_id, created_at);
CREATE INDEX social_licenses_granter_idx ON hochu_social_private.licenses USING btree (granted_by);
CREATE INDEX social_monitor_request_idx ON hochu_social_private.monitor_seen USING btree (request_id);
CREATE INDEX social_plan_requests_owner_idx ON hochu_social_private.plan_requests USING btree (user_id, created_at);
CREATE INDEX social_posts_author_idx ON hochu_social_private.posts USING btree (author_id, created_at DESC);
CREATE INDEX social_posts_deal_idx ON hochu_social_private.posts USING btree (deal_id);
CREATE INDEX social_posts_feed_idx ON hochu_social_private.posts USING btree (category, created_at DESC) WHERE (NOT hidden);
CREATE INDEX social_posts_request_idx ON hochu_social_private.posts USING btree (request_id);
CREATE INDEX social_reactions_target_idx ON hochu_social_private.reactions USING btree (target_kind, target_id);
CREATE INDEX social_recurring_buyer_idx ON hochu_social_private.recurring USING btree (buyer_id, next_at);
CREATE INDEX social_recurring_shop_idx ON hochu_social_private.recurring USING btree (shop_id);
CREATE INDEX social_recurring_offers_product_idx ON hochu_social_private.recurring_offers USING btree (product_id);
CREATE INDEX social_recurring_offers_schedule_idx ON hochu_social_private.recurring_offers USING btree (recurring_id);
CREATE INDEX social_reports_queue_idx ON hochu_social_private.reports USING btree (status, created_at);
CREATE INDEX social_reports_reviewer_idx ON hochu_social_private.reports USING btree (reviewer_id);
CREATE INDEX social_tasks_assignee_idx ON hochu_social_private.tasks USING btree (assignee_id);
CREATE INDEX social_tasks_request_idx ON hochu_social_private.tasks USING btree (request_id);
CREATE INDEX social_team_user_idx ON hochu_social_private.team USING btree (user_id);
CREATE INDEX feedback_buyer ON hochu_trade_private.feedback USING btree (buyer_id);
CREATE INDEX notes_seller ON hochu_trade_private.notes USING btree (seller_id);
CREATE INDEX price_notices_offer ON hochu_trade_private.price_notices USING btree (offer_id);
CREATE INDEX voices_context ON hochu_trade_private.voices USING btree (kind, context_id);
CREATE INDEX voices_owner ON hochu_trade_private.voices USING btree (owner_id);
CREATE INDEX watches_buyer ON hochu_trade_private.watches USING btree (buyer_id);
CREATE INDEX workspace_blocks_other_idx ON hochu_workspace_private.blocks USING btree (other_id);
CREATE INDEX workspace_events_actor_idx ON hochu_workspace_private.events USING btree (actor_id);
CREATE INDEX workspace_events_deal_idx ON hochu_workspace_private.events USING btree (deal_id, id);
CREATE INDEX workspace_hidden_request_idx ON hochu_workspace_private.hidden USING btree (request_id);
CREATE INDEX workspace_templates_owner_idx ON hochu_workspace_private.templates USING btree (user_id, created_at);
CREATE INDEX deals_buyer_idx ON public.deals USING btree (buyer_id);
CREATE INDEX deals_seller_idx ON public.deals USING btree (seller_id);
CREATE INDEX hochu_ai_calls_v171_user_time_idx ON public.hochu_ai_calls_v171 USING btree (user_id, created_at DESC);
CREATE INDEX g62_fk_5f8ed5b95a3327a3 ON public.hochu_crowd_bids_v200 USING btree (seller_id);
CREATE INDEX hochu_crowd_bids_campaign_v200 ON public.hochu_crowd_bids_v200 USING btree (campaign_id, unit_price);
CREATE INDEX crowd_images_v43_idx ON public.hochu_crowd_campaigns_v200 USING gin (image_paths);
CREATE INDEX g62_fk_44a6026e43dc2f42 ON public.hochu_crowd_campaigns_v200 USING btree (creator_id);
CREATE INDEX hochu_crowd_campaigns_time_v200 ON public.hochu_crowd_campaigns_v200 USING btree (created_at DESC);
CREATE INDEX hochu_crowd_confirmations_buyer_idx_v210 ON public.hochu_crowd_confirmations_v210 USING btree (buyer_id);
CREATE INDEX hochu_crowd_confirmations_deal_idx_v210 ON public.hochu_crowd_confirmations_v210 USING btree (deal_id, decision);
CREATE INDEX hochu_crowd_deal_buyers_v214_buyer_idx ON public.hochu_crowd_deal_buyers_v214 USING btree (buyer_id);
CREATE INDEX g62_fk_e2b05deb00253aee ON public.hochu_crowd_deals_v210 USING btree (seller_id);
CREATE INDEX hochu_crowd_deals_campaign_idx_v210 ON public.hochu_crowd_deals_v210 USING btree (campaign_id, status);
CREATE UNIQUE INDEX hochu_crowd_one_active_deal_v211 ON public.hochu_crowd_deals_v210 USING btree (campaign_id) WHERE (status = 'confirming'::text);
CREATE INDEX g62_fk_f7c15ad5a6a98fa3 ON public.hochu_crowd_members_v200 USING btree (buyer_id);
CREATE INDEX g62_fk_bd230c000c1eeba4 ON public.hochu_crowd_price_events_v203 USING btree (bid_id);
CREATE INDEX hochu_dc_v237_high_idx ON public.hochu_direct_chats_v237 USING btree (user_high, last_message_at DESC);
CREATE INDEX hochu_dc_v237_low_idx ON public.hochu_direct_chats_v237 USING btree (user_low, last_message_at DESC);
CREATE INDEX chat_direct_history_v37_idx ON public.hochu_direct_messages_v237 USING btree (chat_id, created_at DESC, id DESC);
CREATE INDEX hochu_dm_v237_chat_time_idx ON public.hochu_direct_messages_v237 USING btree (chat_id, created_at DESC, id);
CREATE INDEX hochu_dm_v237_sender_time_idx ON public.hochu_direct_messages_v237 USING btree (sender_id, created_at DESC);
CREATE INDEX g62_fk_56d22a5352d64ee8 ON public.hochu_pro_alert_deliveries_v192 USING btree (request_id);
CREATE INDEX g62_fk_8c098e04552a3720 ON public.hochu_pro_alert_deliveries_v192 USING btree (notification_id);
CREATE INDEX hochu_pro_alert_deliveries_seller_time_v192 ON public.hochu_pro_alert_deliveries_v192 USING btree (seller_id, delivered_at DESC);
CREATE INDEX g62_fk_06812aef3762829c ON public.hochu_pro_audit_v19 USING btree (seller_id);
CREATE INDEX g62_fk_ea2ff1d7f0210953 ON public.hochu_pro_audit_v19 USING btree (actor_id);
CREATE INDEX g62_fk_dd15adf8bc2ad527 ON public.hochu_pro_entitlements_v19 USING btree (granted_by);
CREATE INDEX g62_fk_6864e2a1199124bd ON public.hochu_pro_reminders_v193 USING btree (notification_id);
CREATE INDEX hochu_rate_events_v15_lookup ON public.hochu_rate_events_v15 USING btree (user_id, kind, created_at DESC);
CREATE INDEX hochu_reports_status_idx ON public.hochu_reports USING btree (status, created_at DESC);
CREATE INDEX hochu_verification_submissions_v182_seller_date ON public.hochu_verification_submissions_v182 USING btree (seller_id, submitted_at DESC);
CREATE INDEX chat_offer_history_v37_idx ON public.messages USING btree (offer_id, created_at DESC, id DESC);
CREATE INDEX g62_fk_0882759e3c2771f1 ON public.messages USING btree (sender_id);
CREATE INDEX messages_offer_created_idx ON public.messages USING btree (offer_id, created_at);
CREATE INDEX g62_fk_01731cf8d12f83b9 ON public.notifications USING btree (request_id);
CREATE INDEX g62_fk_4c97d187763dbc4e ON public.notifications USING btree (question_id);
CREATE INDEX g62_fk_e1f63b3a105c86e1 ON public.notifications USING btree (offer_id);
CREATE INDEX notification_recipient_cursor_v62 ON public.notifications USING btree (recipient_id, created_at DESC, id DESC);
CREATE INDEX notifications_question_idx ON public.notifications USING btree (question_id) WHERE (question_id IS NOT NULL);
CREATE INDEX notifications_recipient_created_idx ON public.notifications USING btree (recipient_id, created_at DESC);
CREATE INDEX offer_images_offer_idx ON public.offer_images USING btree (offer_id);
CREATE INDEX offers_request_idx ON public.offers USING btree (request_id);
CREATE INDEX offers_seller_idx ON public.offers USING btree (seller_id);
CREATE INDEX request_expiry_due_idx ON public.requests USING btree (expires_at, id) WHERE ((status = 'open'::text) AND (expires_at IS NOT NULL));
CREATE INDEX requests_buyer_idx ON public.requests USING btree (buyer_id);
CREATE INDEX requests_created_cursor_v62 ON public.requests USING btree (created_at DESC, id DESC);
CREATE INDEX requests_created_idx ON public.requests USING btree (created_at DESC);
CREATE INDEX saved_searches_categories_idx ON public.saved_searches USING gin (categories) WHERE enabled;
CREATE INDEX saved_searches_user_created_idx ON public.saved_searches USING btree (user_id, created_at DESC);
CREATE INDEX saved_sellers_owner_time_idx ON public.saved_sellers USING btree (user_id, created_at DESC, seller_id);
CREATE INDEX saved_sellers_seller_idx ON public.saved_sellers USING btree (seller_id);
CREATE INDEX g62_fk_65d36d3778cbef4c ON public.seller_reviews USING btree (buyer_id);
CREATE INDEX seller_reviews_seller_idx ON public.seller_reviews USING btree (seller_id);
CREATE INDEX seller_subscriptions_match_idx ON public.seller_subscriptions USING btree (category, lower(city)) WHERE enabled;


-- ============================================================================
-- Триггеры (78)
-- ============================================================================

CREATE TRIGGER gimi_population_auth AFTER DELETE OR UPDATE OF deleted_at ON auth.users FOR EACH STATEMENT EXECUTE FUNCTION gimi_private.population_trigger_v57();
CREATE TRIGGER auction_enqueue_end_notice AFTER INSERT ON hochu_auction_private.auctions FOR EACH ROW EXECUTE FUNCTION hochu_auction_private.enqueue_end_notice();
CREATE TRIGGER guard_auction_request_lifetime BEFORE INSERT ON hochu_auction_private.auctions FOR EACH ROW EXECUTE FUNCTION hochu_lifetime_private.guard_auction();
CREATE TRIGGER launch_call_v62 AFTER INSERT ON hochu_calls_private.calls FOR EACH ROW EXECUTE FUNCTION gimi_launch_private.guard_insert('call', '3', '15');
CREATE TRIGGER gimi_population_deletion AFTER INSERT OR DELETE ON hochu_deletion_private.markers FOR EACH STATEMENT EXECUTE FUNCTION gimi_private.population_trigger_v57();
CREATE TRIGGER gimi_population_shops AFTER INSERT OR DELETE OR UPDATE ON hochu_growth_private.shops FOR EACH STATEMENT EXECUTE FUNCTION gimi_private.population_trigger_v57();
CREATE TRIGGER launch_kindness_v62 AFTER INSERT ON hochu_kindness_private.wishes FOR EACH ROW EXECUTE FUNCTION gimi_launch_private.guard_insert('publication', '3', '20');
CREATE TRIGGER zzz_buyer_quota_v58 BEFORE INSERT ON hochu_kindness_private.wishes FOR EACH ROW EXECUTE FUNCTION gimi_buyer_private.count_publication();
CREATE TRIGGER aa_workspace_question BEFORE INSERT ON hochu_questions_private.questions FOR EACH ROW EXECUTE FUNCTION hochu_workspace_private.guard_contact();
CREATE TRIGGER launch_reply_v62 AFTER INSERT ON hochu_service_private.replies FOR EACH ROW EXECUTE FUNCTION gimi_launch_private.guard_insert('support_reply', '10', '50');
CREATE TRIGGER launch_ticket_v62 AFTER INSERT ON hochu_service_private.tickets FOR EACH ROW EXECUTE FUNCTION gimi_launch_private.guard_insert('ticket', '3', '5');
CREATE TRIGGER trg_prevent_locked_buyer_insert_108 BEFORE INSERT ON hochu_test.snapshot_guard_103 FOR EACH ROW EXECUTE FUNCTION hochu_test.prevent_locked_buyer_insert_108();
CREATE TRIGGER trg_lock_deal_before_snapshot_115 BEFORE INSERT ON hochu_test.snapshot_locks_107 FOR EACH ROW EXECUTE FUNCTION hochu_test.lock_deal_before_snapshot_115();
CREATE TRIGGER trg_snapshot_lock_immutable_110 BEFORE DELETE OR UPDATE ON hochu_test.snapshot_locks_107 FOR EACH ROW EXECUTE FUNCTION hochu_test.prevent_snapshot_lock_change_110();
CREATE TRIGGER aa_growth_open_case BEFORE UPDATE OF status ON public.deals FOR EACH ROW EXECUTE FUNCTION hochu_growth_private.guard_case();
CREATE TRIGGER aa_request_expiry_deal BEFORE INSERT ON public.deals FOR EACH ROW EXECUTE FUNCTION hochu_lifetime_private.guard_deal();
CREATE TRIGGER aa_trade_deal_v55 BEFORE INSERT ON public.deals FOR EACH ROW EXECUTE FUNCTION hochu_trade_private.deal_guard();
CREATE TRIGGER aa_workspace_deal_contact BEFORE INSERT ON public.deals FOR EACH ROW EXECUTE FUNCTION hochu_workspace_private.guard_contact();
CREATE TRIGGER auction_guard_selection BEFORE INSERT ON public.deals FOR EACH ROW EXECUTE FUNCTION hochu_auction_private.guard_deal();
CREATE TRIGGER growth_receipt AFTER INSERT ON public.deals FOR EACH ROW EXECUTE FUNCTION hochu_growth_private.receipt_and_reward();
CREATE TRIGGER growth_reward AFTER UPDATE OF status ON public.deals FOR EACH ROW EXECUTE FUNCTION hochu_growth_private.receipt_and_reward();
CREATE TRIGGER workspace_deal_init AFTER INSERT ON public.deals FOR EACH ROW EXECUTE FUNCTION hochu_workspace_private.guard_deal_status();
CREATE TRIGGER workspace_deal_status BEFORE UPDATE OF status ON public.deals FOR EACH ROW EXECUTE FUNCTION hochu_workspace_private.guard_deal_status();
CREATE TRIGGER hochu_crowd_bid_auto_v212 AFTER INSERT OR UPDATE OF auto_open_enabled, min_buyers, unit_price ON public.hochu_crowd_bids_v200 FOR EACH ROW EXECUTE FUNCTION public.hochu_crowd_bid_auto_trigger_v212();
CREATE TRIGGER hochu_crowd_bid_event_v203 AFTER INSERT ON public.hochu_crowd_bids_v200 FOR EACH ROW EXECUTE FUNCTION public.hochu_crowd_bid_event_v203();
CREATE TRIGGER hochu_crowd_bids_broadcast_v204 AFTER INSERT OR DELETE OR UPDATE ON public.hochu_crowd_bids_v200 FOR EACH ROW EXECUTE FUNCTION public.hochu_crowd_broadcast_v204();
CREATE TRIGGER launch_crowd_v62 AFTER INSERT ON public.hochu_crowd_campaigns_v200 FOR EACH ROW EXECUTE FUNCTION gimi_launch_private.guard_insert('publication', '3', '20');
CREATE TRIGGER zzz_buyer_quota_v58 BEFORE INSERT ON public.hochu_crowd_campaigns_v200 FOR EACH ROW EXECUTE FUNCTION gimi_buyer_private.count_publication();
CREATE TRIGGER hochu_crowd_confirmation_immutable_v214 BEFORE DELETE OR UPDATE ON public.hochu_crowd_confirmations_v210 FOR EACH ROW EXECUTE FUNCTION public.hochu_crowd_confirmation_immutable_v214();
CREATE TRIGGER hochu_crowd_finalize_after_response_v215 AFTER INSERT ON public.hochu_crowd_confirmations_v210 FOR EACH ROW EXECUTE FUNCTION public.hochu_crowd_confirmation_finalize_v215();
CREATE TRIGGER hochu_crowd_snapshot_immutable_v214 BEFORE DELETE OR UPDATE ON public.hochu_crowd_deal_buyers_v214 FOR EACH ROW EXECUTE FUNCTION public.hochu_crowd_snapshot_immutable_v214();
CREATE TRIGGER hochu_crowd_capture_buyers_v214 AFTER INSERT ON public.hochu_crowd_deals_v210 FOR EACH ROW EXECUTE FUNCTION public.hochu_crowd_capture_buyers_v214();
CREATE TRIGGER hochu_crowd_member_auto_v212 AFTER INSERT ON public.hochu_crowd_members_v200 FOR EACH ROW EXECUTE FUNCTION public.hochu_crowd_member_auto_trigger_v212();
CREATE TRIGGER hochu_crowd_member_event_v203 AFTER INSERT ON public.hochu_crowd_members_v200 FOR EACH ROW EXECUTE FUNCTION public.hochu_crowd_member_event_v203();
CREATE TRIGGER hochu_crowd_members_broadcast_v204 AFTER INSERT OR DELETE ON public.hochu_crowd_members_v200 FOR EACH ROW EXECUTE FUNCTION public.hochu_crowd_broadcast_v204();
CREATE TRIGGER aa_workspace_direct_chat BEFORE INSERT ON public.hochu_direct_chats_v237 FOR EACH ROW EXECUTE FUNCTION hochu_workspace_private.guard_contact();
CREATE TRIGGER aa_workspace_direct_message BEFORE INSERT ON public.hochu_direct_messages_v237 FOR EACH ROW EXECUTE FUNCTION hochu_workspace_private.guard_contact();
CREATE TRIGGER comfort_direct_deleted_v54 AFTER DELETE ON public.hochu_direct_messages_v237 FOR EACH ROW EXECUTE FUNCTION hochu_comfort_private.message_deleted();
CREATE TRIGGER launch_dm_v62 AFTER INSERT ON public.hochu_direct_messages_v237 FOR EACH ROW EXECUTE FUNCTION gimi_launch_private.guard_insert('message', '30', '300');
CREATE TRIGGER trade_voice_direct_deleted_v55 AFTER DELETE ON public.hochu_direct_messages_v237 FOR EACH ROW EXECUTE FUNCTION hochu_trade_private.voice_deleted();
CREATE TRIGGER hochu_validate_report_trigger BEFORE INSERT ON public.hochu_reports FOR EACH ROW EXECUTE FUNCTION public.hochu_validate_report_v10();
CREATE TRIGGER launch_report_v62 AFTER INSERT ON public.hochu_reports FOR EACH ROW EXECUTE FUNCTION gimi_launch_private.guard_insert('report', '3', '15');
CREATE TRIGGER gimi_population_suspensions AFTER INSERT OR DELETE OR UPDATE ON public.hochu_suspensions FOR EACH STATEMENT EXECUTE FUNCTION gimi_private.population_trigger_v57();
CREATE TRIGGER aa_workspace_message BEFORE INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION hochu_workspace_private.guard_contact();
CREATE TRIGGER comfort_message_deleted_v54 AFTER DELETE ON public.messages FOR EACH ROW EXECUTE FUNCTION hochu_comfort_private.message_deleted();
CREATE TRIGGER hochu_message_notify AFTER INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.hochu_notify_new_message();
CREATE TRIGGER hochu_rate_guard_messages_v15 BEFORE INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.hochu_rate_guard_v15();
CREATE TRIGGER launch_message_v62 AFTER INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION gimi_launch_private.guard_insert('message', '30', '300');
CREATE TRIGGER trade_voice_message_deleted_v55 AFTER DELETE ON public.messages FOR EACH ROW EXECUTE FUNCTION hochu_trade_private.voice_deleted();
CREATE TRIGGER gimi_push_v67 AFTER INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION gimi_private.push_on_notification_v67();
CREATE TRIGGER a_auction_offer_guard BEFORE INSERT OR UPDATE ON public.offers FOR EACH ROW EXECUTE FUNCTION hochu_auction_private.guard_offer();
CREATE TRIGGER aa_request_expiry_offer BEFORE INSERT OR UPDATE ON public.offers FOR EACH ROW EXECUTE FUNCTION hochu_lifetime_private.guard_offer();
CREATE TRIGGER aa_trade_offer_v55 BEFORE INSERT OR UPDATE OF valid_until ON public.offers FOR EACH ROW EXECUTE FUNCTION hochu_trade_private.offer_guard();
CREATE TRIGGER aa_workspace_offer BEFORE INSERT OR UPDATE ON public.offers FOR EACH ROW EXECUTE FUNCTION hochu_workspace_private.guard_contact();
CREATE TRIGGER comfort_offer_history_v54 AFTER UPDATE OF price, description ON public.offers FOR EACH ROW EXECUTE FUNCTION hochu_comfort_private.capture_offer();
CREATE TRIGGER gimi_population_offers AFTER INSERT OR DELETE OR UPDATE OF seller_id ON public.offers FOR EACH STATEMENT EXECUTE FUNCTION gimi_private.population_trigger_v57();
CREATE TRIGGER hochu_offer_notify AFTER INSERT ON public.offers FOR EACH ROW EXECUTE FUNCTION hochu_guidance_private.offer_notice_v33();
CREATE TRIGGER hochu_rate_guard_offers_v15 BEFORE INSERT ON public.offers FOR EACH ROW EXECUTE FUNCTION public.hochu_rate_guard_v15();
CREATE TRIGGER launch_offer_v62 AFTER INSERT ON public.offers FOR EACH ROW EXECUTE FUNCTION gimi_launch_private.guard_insert('offer', '10', '80');
CREATE TRIGGER z_auction_record_bid AFTER INSERT OR UPDATE ON public.offers FOR EACH ROW EXECUTE FUNCTION hochu_auction_private.record_bid();
CREATE TRIGGER zz_trade_price_v55 AFTER INSERT OR UPDATE OF price ON public.offers FOR EACH ROW EXECUTE FUNCTION hochu_trade_private.price_trigger();
CREATE TRIGGER gimi_population_profiles AFTER INSERT OR DELETE ON public.profiles FOR EACH STATEMENT EXECUTE FUNCTION gimi_private.population_trigger_v57();
CREATE TRIGGER hochu_revoke_on_profile_type_v182 AFTER UPDATE OF seller_type ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.hochu_revoke_on_profile_type_v182();
CREATE TRIGGER auction_freeze_request_terms BEFORE UPDATE ON public.requests FOR EACH ROW EXECUTE FUNCTION hochu_auction_private.guard_request_terms();
CREATE TRIGGER b_request_lifetime_guard BEFORE INSERT OR UPDATE ON public.requests FOR EACH ROW EXECUTE FUNCTION hochu_lifetime_private.guard_request();
CREATE TRIGGER hochu_guard_deal_request_v8 BEFORE UPDATE OF status ON public.requests FOR EACH ROW EXECUTE FUNCTION public.hochu_guard_deal_request_v8();
CREATE TRIGGER hochu_guard_request_edit_v240 BEFORE INSERT OR UPDATE ON public.requests FOR EACH ROW EXECUTE FUNCTION public.hochu_guard_request_edit_v240();
CREATE TRIGGER hochu_notify_matching_sellers_v9 AFTER INSERT ON public.requests FOR EACH ROW EXECUTE FUNCTION public.hochu_notify_matching_sellers_v9();
CREATE TRIGGER hochu_rate_guard_requests_v15 BEFORE INSERT ON public.requests FOR EACH ROW EXECUTE FUNCTION public.hochu_rate_guard_v15();
CREATE TRIGGER launch_publication_v62 AFTER INSERT ON public.requests FOR EACH ROW EXECUTE FUNCTION gimi_launch_private.guard_insert('publication', '3', '20');
CREATE TRIGGER social_instant_monitor AFTER INSERT ON public.requests FOR EACH ROW EXECUTE FUNCTION hochu_social_private.immediate_monitor();
CREATE TRIGGER trade_quantity_guard_v55 BEFORE UPDATE OF quantity ON public.requests FOR EACH ROW EXECUTE FUNCTION hochu_trade_private.quantity_guard();
CREATE TRIGGER z_saved_search_notifications AFTER INSERT OR UPDATE OF title, description, category, city, budget, status, is_hidden ON public.requests FOR EACH ROW EXECUTE FUNCTION hochu_search_private.notify_saved_searches();
CREATE TRIGGER zzz_buyer_quota_v58 BEFORE INSERT ON public.requests FOR EACH ROW EXECUTE FUNCTION gimi_buyer_private.count_publication();
CREATE TRIGGER guard_saved_search BEFORE INSERT ON public.saved_searches FOR EACH ROW EXECUTE FUNCTION hochu_search_private.guard_saved_search();
CREATE TRIGGER guard_saved_seller BEFORE INSERT ON public.saved_sellers FOR EACH ROW EXECUTE FUNCTION hochu_saved_seller_private.guard_save();
CREATE TRIGGER workspace_review BEFORE INSERT ON public.seller_reviews FOR EACH ROW EXECUTE FUNCTION hochu_workspace_private.guard_review();
CREATE TRIGGER launch_upload_v62 AFTER INSERT ON storage.objects FOR EACH ROW EXECUTE FUNCTION gimi_launch_private.guard_insert('upload', '12', '100');


-- ============================================================================
-- Row Level Security (150)
-- ============================================================================

alter table gimi_buyer_private.publications enable row level security;
alter table gimi_journey_private.launch enable row level security;
alter table gimi_journey_private.preferences enable row level security;
alter table gimi_journey_private.reminders enable row level security;
alter table gimi_launch_private.diagnostic_budget enable row level security;
alter table gimi_launch_private.diagnostics enable row level security;
alter table gimi_launch_private.rate_windows enable row level security;
alter table gimi_private.push_config_v67 enable row level security;
alter table gimi_private.push_subscriptions_v67 enable row level security;
alter table hochu_auction_private.auctions enable row level security;
alter table hochu_auction_private.bid_events enable row level security;
alter table hochu_auction_private.notice_jobs enable row level security;
alter table hochu_auction_private.notice_receipts enable row level security;
alter table hochu_calls_private.attention_reads_v53 enable row level security;
alter table hochu_calls_private.calls enable row level security;
alter table hochu_calls_private.phone_contacts enable row level security;
alter table hochu_calls_private.preferences enable row level security;
alter table hochu_calls_private.slots enable row level security;
alter table hochu_comfort_private.offer_history enable row level security;
alter table hochu_comfort_private.pins enable row level security;
alter table hochu_comfort_private.preferred enable row level security;
alter table hochu_comfort_private.replies enable row level security;
alter table hochu_comfort_private.sends enable row level security;
alter table hochu_crowd_media_private.creations enable row level security;
alter table hochu_crowd_media_private.favorites enable row level security;
alter table hochu_deletion_private.context enable row level security;
alter table hochu_deletion_private.files enable row level security;
alter table hochu_deletion_private.jobs enable row level security;
alter table hochu_deletion_private.markers enable row level security;
alter table hochu_deletion_private.tick enable row level security;
alter table hochu_growth_private.api_windows enable row level security;
alter table hochu_growth_private.auto_buyers enable row level security;
alter table hochu_growth_private.auto_sellers enable row level security;
alter table hochu_growth_private.buyer_reviews enable row level security;
alter table hochu_growth_private.case_messages enable row level security;
alter table hochu_growth_private.cases enable row level security;
alter table hochu_growth_private.catalog_quotes enable row level security;
alter table hochu_growth_private.city_points enable row level security;
alter table hochu_growth_private.evidence enable row level security;
alter table hochu_growth_private.leads enable row level security;
alter table hochu_growth_private.locations enable row level security;
alter table hochu_growth_private.partners enable row level security;
alter table hochu_growth_private.products enable row level security;
alter table hochu_growth_private.programs enable row level security;
alter table hochu_growth_private.quotes enable row level security;
alter table hochu_growth_private.receipts enable row level security;
alter table hochu_growth_private.recommendations enable row level security;
alter table hochu_growth_private.rewards enable row level security;
alter table hochu_growth_private.sales enable row level security;
alter table hochu_growth_private.sharing enable row level security;
alter table hochu_growth_private.shops enable row level security;
alter table hochu_guidance_private.events enable row level security;
alter table hochu_guidance_private.notices enable row level security;
alter table hochu_guidance_private.offer_watches enable row level security;
alter table hochu_guidance_private.schedule enable row level security;
alter table hochu_guidance_private.seller_views enable row level security;
alter table hochu_guidance_private.tariff_catalog enable row level security;
alter table hochu_guidance_private.tariff_drafts enable row level security;
alter table hochu_guidance_private.tariff_events enable row level security;
alter table hochu_guidance_private.tariff_orders enable row level security;
alter table hochu_kindness_private.events enable row level security;
alter table hochu_kindness_private.offers enable row level security;
alter table hochu_kindness_private.reports enable row level security;
alter table hochu_kindness_private.wishes enable row level security;
alter table hochu_questions_private.questions enable row level security;
alter table hochu_questions_private.reports enable row level security;
alter table hochu_search_private.notified_requests enable row level security;
alter table hochu_service_private.chat_files enable row level security;
alter table hochu_service_private.replies enable row level security;
alter table hochu_service_private.ticket_events enable row level security;
alter table hochu_service_private.tickets enable row level security;
alter table hochu_social_private.ad_views enable row level security;
alter table hochu_social_private.ai_usage enable row level security;
alter table hochu_social_private.campaigns enable row level security;
alter table hochu_social_private.comments enable row level security;
alter table hochu_social_private.drafts enable row level security;
alter table hochu_social_private.favorites enable row level security;
alter table hochu_social_private.follows enable row level security;
alter table hochu_social_private.history enable row level security;
alter table hochu_social_private.lead_access enable row level security;
alter table hochu_social_private.license_events enable row level security;
alter table hochu_social_private.licenses enable row level security;
alter table hochu_social_private.members enable row level security;
alter table hochu_social_private.monitor_seen enable row level security;
alter table hochu_social_private.plan_requests enable row level security;
alter table hochu_social_private.posts enable row level security;
alter table hochu_social_private.qualification enable row level security;
alter table hochu_social_private.reactions enable row level security;
alter table hochu_social_private.recurring enable row level security;
alter table hochu_social_private.recurring_offers enable row level security;
alter table hochu_social_private.reports enable row level security;
alter table hochu_social_private.rules enable row level security;
alter table hochu_social_private.settings enable row level security;
alter table hochu_social_private.storefronts enable row level security;
alter table hochu_social_private.tasks enable row level security;
alter table hochu_social_private.team enable row level security;
alter table hochu_test.buyers enable row level security;
alter table hochu_test.confirmations enable row level security;
alter table hochu_test.deals enable row level security;
alter table hochu_test.snapshot_guard_103 enable row level security;
alter table hochu_test.snapshot_locks_107 enable row level security;
alter table hochu_trade_private.feedback enable row level security;
alter table hochu_trade_private.notes enable row level security;
alter table hochu_trade_private.price_notices enable row level security;
alter table hochu_trade_private.renewals enable row level security;
alter table hochu_trade_private.voices enable row level security;
alter table hochu_trade_private.watches enable row level security;
alter table hochu_workspace_private.blocks enable row level security;
alter table hochu_workspace_private.category_map enable row level security;
alter table hochu_workspace_private.events enable row level security;
alter table hochu_workspace_private.floors enable row level security;
alter table hochu_workspace_private.flow enable row level security;
alter table hochu_workspace_private.hidden enable row level security;
alter table hochu_workspace_private.preferences enable row level security;
alter table hochu_workspace_private.templates enable row level security;
alter table public.deals enable row level security;
alter table public.gimi_population_v57 enable row level security;
alter table public.hochu_admin_audit_v16 enable row level security;
alter table public.hochu_admins enable row level security;
alter table public.hochu_ai_calls_v171 enable row level security;
alter table public.hochu_business_verification_audit_v181 enable row level security;
alter table public.hochu_business_verifications_v181 enable row level security;
alter table public.hochu_crowd_bids_v200 enable row level security;
alter table public.hochu_crowd_campaigns_v200 enable row level security;
alter table public.hochu_crowd_confirmations_v210 enable row level security;
alter table public.hochu_crowd_deal_buyers_v214 enable row level security;
alter table public.hochu_crowd_deals_v210 enable row level security;
alter table public.hochu_crowd_members_v200 enable row level security;
alter table public.hochu_crowd_price_events_v203 enable row level security;
alter table public.hochu_direct_chats_v237 enable row level security;
alter table public.hochu_direct_messages_v237 enable row level security;
alter table public.hochu_owners enable row level security;
alter table public.hochu_pro_alert_deliveries_v192 enable row level security;
alter table public.hochu_pro_audit_v19 enable row level security;
alter table public.hochu_pro_entitlements_v19 enable row level security;
alter table public.hochu_pro_reminders_v193 enable row level security;
alter table public.hochu_rate_events_v15 enable row level security;
alter table public.hochu_reports enable row level security;
alter table public.hochu_suspensions enable row level security;
alter table public.hochu_verification_submissions_v182 enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.offer_images enable row level security;
alter table public.offers enable row level security;
alter table public.profiles enable row level security;
alter table public.requests enable row level security;
alter table public.saved_searches enable row level security;
alter table public.saved_sellers enable row level security;
alter table public.seller_reviews enable row level security;
alter table public.seller_subscriptions enable row level security;


-- ============================================================================
-- Политики доступа (206)
-- ============================================================================

create policy publications_deny_clients_v58 on gimi_buyer_private.publications as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on gimi_journey_private.launch as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on gimi_journey_private.preferences as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on gimi_journey_private.reminders as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on gimi_launch_private.diagnostic_budget as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on gimi_launch_private.diagnostics as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on gimi_launch_private.rate_windows as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy auction_deny_direct on hochu_auction_private.auctions as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy auction_events_deny_direct on hochu_auction_private.bid_events as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy auction_notice_jobs_deny on hochu_auction_private.notice_jobs as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy auction_notice_receipts_deny on hochu_auction_private.notice_receipts as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients_v53 on hochu_calls_private.attention_reads_v53 as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_calls_private.calls as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_calls_private.phone_contacts as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_calls_private.preferences as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_calls_private.slots as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_comfort_private.offer_history as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_comfort_private.pins as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_comfort_private.preferred as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_comfort_private.replies as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_comfort_private.sends as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_crowd_media_private.creations as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_crowd_media_private.favorites as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_deletion_private.context as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_deletion_private.files as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_deletion_private.jobs as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_deletion_private.markers as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_deletion_private.tick as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.api_windows as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.auto_buyers as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.auto_sellers as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.buyer_reviews as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.case_messages as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.cases as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.catalog_quotes as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.city_points as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.evidence as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.leads as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.locations as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.partners as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.products as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.programs as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.quotes as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.receipts as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.recommendations as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.rewards as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.sales as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.sharing as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_growth_private.shops as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_guidance_private.events as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_guidance_private.notices as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_guidance_private.offer_watches as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_guidance_private.schedule as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_guidance_private.seller_views as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_guidance_private.tariff_catalog as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_guidance_private.tariff_drafts as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_guidance_private.tariff_events as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_guidance_private.tariff_orders as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_kindness_private.events as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_kindness_private.offers as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_kindness_private.reports as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_kindness_private.wishes as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy questions_deny_direct on hochu_questions_private.questions as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy question_reports_deny_direct on hochu_questions_private.reports as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy receipts_deny_client_access on hochu_search_private.notified_requests as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_service_private.chat_files as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_service_private.replies as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_service_private.ticket_events as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_service_private.tickets as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.ad_views as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.ai_usage as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.campaigns as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.comments as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.drafts as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.favorites as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.follows as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.history as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.lead_access as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.license_events as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.licenses as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.members as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.monitor_seen as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.plan_requests as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.posts as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.qualification as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.reactions as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.recurring as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.recurring_offers as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.reports as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.rules as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.settings as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.storefronts as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.tasks as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_social_private.team as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_trade_private.feedback as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_trade_private.notes as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_trade_private.price_notices as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_trade_private.renewals as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_trade_private.voices as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_clients on hochu_trade_private.watches as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_client on hochu_workspace_private.blocks as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_client on hochu_workspace_private.category_map as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_client on hochu_workspace_private.events as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_client on hochu_workspace_private.floors as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_client on hochu_workspace_private.flow as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_client on hochu_workspace_private.hidden as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_client on hochu_workspace_private.preferences as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy deny_client on hochu_workspace_private.templates as permissive for all to anon, authenticated
  using (false)
  with check (false);

create policy account_deletion_guard_v31 on public.deals as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy deals_participants_read_v8 on public.deals as permissive for select to authenticated
  using (((buyer_id = ( SELECT auth.uid() AS uid)) OR (seller_id = ( SELECT auth.uid() AS uid))));

create policy population_read on public.gimi_population_v57 as permissive for select to authenticated
  using (( SELECT public.hochu_account_active_v10() AS hochu_account_active_v10));

create policy account_deletion_guard_v31 on public.hochu_admin_audit_v16 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_admins as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_ai_calls_v171 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_business_verification_audit_v181 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_business_verifications_v181 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_crowd_bids_v200 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_crowd_campaigns_v200 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_crowd_confirmations_v210 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_crowd_deal_buyers_v214 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_crowd_deals_v210 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_crowd_members_v200 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_crowd_price_events_v203 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_direct_chats_v237 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy hochu_dc_v237_select on public.hochu_direct_chats_v237 as permissive for select to authenticated
  using (((auth.uid() = user_low) OR (auth.uid() = user_high)));

create policy account_deletion_guard_v31 on public.hochu_direct_messages_v237 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy hochu_dm_v237_select on public.hochu_direct_messages_v237 as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM public.hochu_direct_chats_v237 c
  WHERE ((c.id = hochu_direct_messages_v237.chat_id) AND ((c.user_low = auth.uid()) OR (c.user_high = auth.uid()))))));

create policy account_deletion_guard_v31 on public.hochu_owners as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_pro_alert_deliveries_v192 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_pro_audit_v19 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_pro_entitlements_v19 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_pro_reminders_v193 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_rate_events_v15 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_reports as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy hochu_reports_insert on public.hochu_reports as permissive for insert to authenticated
  with check (((reporter_id = ( SELECT auth.uid() AS uid)) AND (status = 'new'::text) AND (reviewed_at IS NULL)));

create policy hochu_reports_read on public.hochu_reports as permissive for select to authenticated
  using (((reporter_id = ( SELECT auth.uid() AS uid)) OR ( SELECT public.hochu_is_admin() AS hochu_is_admin)));

create policy account_deletion_guard_v31 on public.hochu_suspensions as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.hochu_verification_submissions_v182 as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy account_deletion_guard_v31 on public.messages as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy hochu_messages_antispam_v10 on public.messages as restrictive for insert to authenticated
  with check (( SELECT public.hochu_can_post_v10('message'::text) AS hochu_can_post_v10));

create policy messages_participants_insert on public.messages as permissive for insert to authenticated
  with check (((sender_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM (public.offers o
     JOIN public.requests r ON ((r.id = o.request_id)))
  WHERE ((o.id = messages.offer_id) AND ((o.seller_id = ( SELECT auth.uid() AS uid)) OR (r.buyer_id = ( SELECT auth.uid() AS uid))))))));

create policy messages_participants_read on public.messages as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM (public.offers o
     JOIN public.requests r ON ((r.id = o.request_id)))
  WHERE ((o.id = messages.offer_id) AND ((o.seller_id = ( SELECT auth.uid() AS uid)) OR (r.buyer_id = ( SELECT auth.uid() AS uid)))))));

create policy account_deletion_guard_v31 on public.notifications as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy notifications_mark_read_self on public.notifications as permissive for update to authenticated
  using ((recipient_id = ( SELECT auth.uid() AS uid)))
  with check ((recipient_id = ( SELECT auth.uid() AS uid)));

create policy notifications_read_self on public.notifications as permissive for select to authenticated
  using ((recipient_id = ( SELECT auth.uid() AS uid)));

create policy hochu_offer_images_active_v10 on public.offer_images as restrictive for insert to authenticated
  with check (( SELECT public.hochu_account_active_v10() AS hochu_account_active_v10));

create policy offer_images_participants_read on public.offer_images as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM (public.offers o
     JOIN public.requests r ON ((r.id = o.request_id)))
  WHERE ((o.id = offer_images.offer_id) AND ((o.seller_id = ( SELECT auth.uid() AS uid)) OR (r.buyer_id = ( SELECT auth.uid() AS uid)))))));

create policy offer_images_seller_insert on public.offer_images as permissive for insert to authenticated
  with check ((EXISTS ( SELECT 1
   FROM public.offers o
  WHERE ((o.id = offer_images.offer_id) AND (o.seller_id = ( SELECT auth.uid() AS uid)) AND (split_part(offer_images.path, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text) AND (split_part(offer_images.path, '/'::text, 2) = (offer_images.offer_id)::text)))));

create policy account_deletion_guard_v31 on public.offers as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy hochu_offers_antispam_v10 on public.offers as restrictive for insert to authenticated
  with check (( SELECT public.hochu_can_post_v10('offer'::text) AS hochu_can_post_v10));

create policy offers_participants_read on public.offers as permissive for select to authenticated
  using (((seller_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM public.requests r
  WHERE ((r.id = offers.request_id) AND (r.buyer_id = ( SELECT auth.uid() AS uid)))))));

create policy offers_seller_insert on public.offers as permissive for insert to authenticated
  with check (((seller_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.requests r
  WHERE ((r.id = offers.request_id) AND (r.status = 'open'::text) AND (r.buyer_id <> ( SELECT auth.uid() AS uid)))))));

create policy account_deletion_guard_v31 on public.profiles as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy profiles_insert_self on public.profiles as permissive for insert to authenticated
  with check ((id = ( SELECT auth.uid() AS uid)));

create policy profiles_read on public.profiles as permissive for select to authenticated
  using (true);

create policy profiles_update_self on public.profiles as permissive for update to authenticated
  using ((id = ( SELECT auth.uid() AS uid)))
  with check ((id = ( SELECT auth.uid() AS uid)));

create policy account_deletion_guard_v31 on public.requests as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy guests_can_read_open_requests on public.requests as permissive for select to anon
  using (((status = 'open'::text) AND ((expires_at IS NULL) OR (expires_at > statement_timestamp()))));

create policy hochu_requests_antispam_v10 on public.requests as restrictive for insert to authenticated
  with check (( SELECT public.hochu_can_post_v10('request'::text) AS hochu_can_post_v10));

create policy hochu_requests_visibility_v10 on public.requests as restrictive for select to public
  using (((NOT is_hidden) OR (buyer_id = ( SELECT auth.uid() AS uid)) OR ( SELECT public.hochu_is_admin() AS hochu_is_admin)));

create policy requests_delete_self on public.requests as permissive for delete to authenticated
  using ((buyer_id = ( SELECT auth.uid() AS uid)));

create policy requests_insert_self on public.requests as permissive for insert to authenticated
  with check ((buyer_id = ( SELECT auth.uid() AS uid)));

create policy requests_read on public.requests as permissive for select to authenticated
  using (true);

create policy requests_update_self on public.requests as permissive for update to authenticated
  using ((buyer_id = ( SELECT auth.uid() AS uid)))
  with check ((buyer_id = ( SELECT auth.uid() AS uid)));

create policy account_deletion_guard_v31 on public.saved_searches as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy saved_search_delete_own on public.saved_searches as permissive for delete to authenticated
  using ((user_id = ( SELECT auth.uid() AS uid)));

create policy saved_search_insert_own on public.saved_searches as permissive for insert to authenticated
  with check (((user_id = ( SELECT auth.uid() AS uid)) AND ( SELECT public.hochu_account_active_v10() AS hochu_account_active_v10)));

create policy saved_search_read_own on public.saved_searches as permissive for select to authenticated
  using ((user_id = ( SELECT auth.uid() AS uid)));

create policy saved_search_update_own on public.saved_searches as permissive for update to authenticated
  using ((user_id = ( SELECT auth.uid() AS uid)))
  with check (((user_id = ( SELECT auth.uid() AS uid)) AND ( SELECT public.hochu_account_active_v10() AS hochu_account_active_v10)));

create policy account_deletion_guard_v31 on public.saved_sellers as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy saved_sellers_delete_own on public.saved_sellers as permissive for delete to authenticated
  using ((user_id = ( SELECT auth.uid() AS uid)));

create policy saved_sellers_insert_own on public.saved_sellers as permissive for insert to authenticated
  with check (((user_id = ( SELECT auth.uid() AS uid)) AND ( SELECT public.hochu_account_active_v10() AS hochu_account_active_v10)));

create policy saved_sellers_read_own on public.saved_sellers as permissive for select to authenticated
  using ((user_id = ( SELECT auth.uid() AS uid)));

create policy account_deletion_guard_v31 on public.seller_reviews as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy seller_reviews_read_v8 on public.seller_reviews as permissive for select to authenticated
  using (true);

create policy account_deletion_guard_v31 on public.seller_subscriptions as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy hochu_subscriptions_active_v10 on public.seller_subscriptions as restrictive for insert to authenticated
  with check (( SELECT public.hochu_account_active_v10() AS hochu_account_active_v10));

create policy seller_subscriptions_delete_self on public.seller_subscriptions as permissive for delete to authenticated
  using ((seller_id = ( SELECT auth.uid() AS uid)));

create policy seller_subscriptions_insert_self on public.seller_subscriptions as permissive for insert to authenticated
  with check ((seller_id = ( SELECT auth.uid() AS uid)));

create policy seller_subscriptions_select_self on public.seller_subscriptions as permissive for select to authenticated
  using ((seller_id = ( SELECT auth.uid() AS uid)));

create policy seller_subscriptions_update_self on public.seller_subscriptions as permissive for update to authenticated
  using ((seller_id = ( SELECT auth.uid() AS uid)))
  with check ((seller_id = ( SELECT auth.uid() AS uid)));

create policy account_deletion_guard_v31 on storage.objects as restrictive for all to authenticated
  using (( SELECT hochu_deletion_private.allowed() AS allowed))
  with check (( SELECT hochu_deletion_private.allowed() AS allowed));

create policy crowd_images_delete_v43 on storage.objects as permissive for delete to authenticated
  using (((bucket_id = 'hochu-crowd-images-v43'::text) AND hochu_crowd_media_private.can_write(name, true)));

create policy crowd_images_insert_v43 on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'hochu-crowd-images-v43'::text) AND hochu_crowd_media_private.can_write(name, false)));

create policy crowd_images_read_v43 on storage.objects as permissive for select to anon, authenticated
  using (((bucket_id = 'hochu-crowd-images-v43'::text) AND hochu_crowd_media_private.can_read(name)));

create policy growth_evidence_insert on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'hochu-deal-evidence-v26'::text) AND hochu_growth_private.evidence_path(name, true)));

create policy growth_evidence_orphan_delete on storage.objects as permissive for delete to authenticated
  using (((bucket_id = 'hochu-deal-evidence-v26'::text) AND hochu_growth_private.orphan(name)));

create policy growth_evidence_read on storage.objects as permissive for select to authenticated
  using (((bucket_id = 'hochu-deal-evidence-v26'::text) AND hochu_growth_private.evidence_path(name, false)));

create policy hochu_avatars_insert on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'hochu-avatars'::text) AND (split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text)));

create policy hochu_avatars_read on storage.objects as permissive for select to public
  using ((bucket_id = 'hochu-avatars'::text));

create policy hochu_offer_files_delete on storage.objects as permissive for delete to authenticated
  using (((bucket_id = 'hochu-offer-images'::text) AND (split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text)));

create policy hochu_offer_files_insert on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'hochu-offer-images'::text) AND (split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM public.offers o
  WHERE (((o.id)::text = split_part(objects.name, '/'::text, 2)) AND (o.seller_id = ( SELECT auth.uid() AS uid)))))));

create policy hochu_offer_files_read on storage.objects as permissive for select to authenticated
  using (((bucket_id = 'hochu-offer-images'::text) AND (EXISTS ( SELECT 1
   FROM (public.offers o
     JOIN public.requests r ON ((r.id = o.request_id)))
  WHERE (((o.id)::text = split_part(objects.name, '/'::text, 2)) AND ((o.seller_id)::text = split_part(objects.name, '/'::text, 1)) AND ((o.seller_id = ( SELECT auth.uid() AS uid)) OR (r.buyer_id = ( SELECT auth.uid() AS uid))))))));

create policy hochu_request_files_delete_v240 on storage.objects as permissive for delete to authenticated
  using (((bucket_id = 'hochu-request-images'::text) AND (split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text) AND (NOT (EXISTS ( SELECT 1
   FROM public.requests r
  WHERE ((r.buyer_id = ( SELECT auth.uid() AS uid)) AND (objects.name = ANY (r.image_paths))))))));

create policy hochu_request_files_insert_v240 on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'hochu-request-images'::text) AND (split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text) AND ( SELECT public.hochu_account_active_v10() AS hochu_account_active_v10) AND (EXISTS ( SELECT 1
   FROM public.requests r
  WHERE ((r.id =
        CASE
            WHEN (split_part(objects.name, '/'::text, 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) THEN (split_part(objects.name, '/'::text, 2))::uuid
            ELSE NULL::uuid
        END) AND (r.buyer_id = ( SELECT auth.uid() AS uid)) AND (r.status = 'open'::text) AND (NOT r.is_hidden) AND (NOT (EXISTS ( SELECT 1
           FROM public.deals d
          WHERE (d.request_id = r.id)))))))));

create policy hochu_request_files_read_v240 on storage.objects as permissive for select to anon, authenticated
  using (((bucket_id = 'hochu-request-images'::text) AND (EXISTS ( SELECT 1
   FROM public.requests r
  WHERE ((r.id =
        CASE
            WHEN (split_part(objects.name, '/'::text, 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) THEN (split_part(objects.name, '/'::text, 2))::uuid
            ELSE NULL::uuid
        END) AND ((r.buyer_id)::text = split_part(objects.name, '/'::text, 1)) AND ((r.buyer_id = ( SELECT auth.uid() AS uid)) OR ((r.status = 'open'::text) AND (NOT r.is_hidden) AND (objects.name = ANY (r.image_paths)))))))));

create policy hochu_storage_active_v10 on storage.objects as restrictive for insert to authenticated
  with check (((bucket_id <> ALL (ARRAY['hochu-offer-images'::text, 'hochu-avatars'::text])) OR ( SELECT public.hochu_account_active_v10() AS hochu_account_active_v10)));

create policy service_chat_file_delete on storage.objects as permissive for delete to authenticated
  using (((bucket_id = 'hochu-chat-files-v30'::text) AND hochu_service_private.file_access(name, false, true)));

create policy service_chat_file_insert on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'hochu-chat-files-v30'::text) AND hochu_service_private.file_access(name, true, false)));

create policy service_chat_file_read on storage.objects as permissive for select to authenticated
  using (((bucket_id = 'hochu-chat-files-v30'::text) AND hochu_service_private.file_access(name, false, false)));

create policy social_media_delete on storage.objects as permissive for delete to authenticated
  using (((bucket_id = 'hochu-social-v27'::text) AND hochu_social_private.media_delete(name)));

create policy social_media_insert on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'hochu-social-v27'::text) AND hochu_social_private.media(name, true)));

create policy social_media_read on storage.objects as permissive for select to authenticated
  using (((bucket_id = 'hochu-social-v27'::text) AND hochu_social_private.media(name, false)));

create policy trade_voice_delete_v55 on storage.objects as permissive for delete to authenticated
  using (((bucket_id = 'hochu-voice-v55'::text) AND hochu_trade_private.voice_access(name, 'delete'::text)));

create policy trade_voice_insert_v55 on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'hochu-voice-v55'::text) AND hochu_trade_private.voice_access(name, 'write'::text)));

create policy trade_voice_read_v55 on storage.objects as permissive for select to authenticated
  using (((bucket_id = 'hochu-voice-v55'::text) AND hochu_trade_private.voice_access(name, 'read'::text)));


-- ============================================================================
-- Права на таблицы и последовательности (167)
-- ============================================================================

revoke all on table gimi_buyer_private.publications from public, anon, authenticated, service_role;

revoke all on table gimi_journey_private.launch from public, anon, authenticated, service_role;

revoke all on table gimi_journey_private.preferences from public, anon, authenticated, service_role;

revoke all on table gimi_journey_private.reminders from public, anon, authenticated, service_role;

revoke all on table gimi_launch_private.diagnostic_budget from public, anon, authenticated, service_role;

revoke all on table gimi_launch_private.diagnostics from public, anon, authenticated, service_role;

revoke all on table gimi_launch_private.rate_windows from public, anon, authenticated, service_role;

revoke all on table gimi_private.push_config_v67 from public, anon, authenticated, service_role;

revoke all on table gimi_private.push_subscriptions_v67 from public, anon, authenticated, service_role;

revoke all on table hochu_auction_private.auctions from public, anon, authenticated, service_role;

revoke all on table hochu_auction_private.bid_events from public, anon, authenticated, service_role;

revoke all on sequence hochu_auction_private.bid_events_id_seq from public, anon, authenticated, service_role;

revoke all on table hochu_auction_private.notice_jobs from public, anon, authenticated, service_role;

revoke all on table hochu_auction_private.notice_receipts from public, anon, authenticated, service_role;

revoke all on table hochu_calls_private.attention_reads_v53 from public, anon, authenticated, service_role;

revoke all on table hochu_calls_private.calls from public, anon, authenticated, service_role;

revoke all on table hochu_calls_private.phone_contacts from public, anon, authenticated, service_role;

revoke all on table hochu_calls_private.preferences from public, anon, authenticated, service_role;

revoke all on table hochu_calls_private.slots from public, anon, authenticated, service_role;

revoke all on table hochu_comfort_private.offer_history from public, anon, authenticated, service_role;

revoke all on sequence hochu_comfort_private.offer_history_id_seq from public, anon, authenticated, service_role;

revoke all on table hochu_comfort_private.pins from public, anon, authenticated, service_role;

revoke all on table hochu_comfort_private.preferred from public, anon, authenticated, service_role;

revoke all on table hochu_comfort_private.replies from public, anon, authenticated, service_role;

revoke all on table hochu_comfort_private.sends from public, anon, authenticated, service_role;

revoke all on table hochu_crowd_media_private.creations from public, anon, authenticated, service_role;

revoke all on table hochu_crowd_media_private.favorites from public, anon, authenticated, service_role;

revoke all on table hochu_deletion_private.context from public, anon, authenticated, service_role;

revoke all on table hochu_deletion_private.files from public, anon, authenticated, service_role;

revoke all on table hochu_deletion_private.jobs from public, anon, authenticated, service_role;

revoke all on table hochu_deletion_private.markers from public, anon, authenticated, service_role;

revoke all on table hochu_deletion_private.tick from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.api_windows from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.auto_buyers from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.auto_sellers from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.buyer_reviews from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.case_messages from public, anon, authenticated, service_role;

revoke all on sequence hochu_growth_private.case_messages_id_seq from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.cases from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.catalog_quotes from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.city_points from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.evidence from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.leads from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.locations from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.partners from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.products from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.programs from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.quotes from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.receipts from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.recommendations from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.rewards from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.sales from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.sharing from public, anon, authenticated, service_role;

revoke all on table hochu_growth_private.shops from public, anon, authenticated, service_role;

revoke all on table hochu_guidance_private.events from public, anon, authenticated, service_role;

revoke all on sequence hochu_guidance_private.events_id_seq from public, anon, authenticated, service_role;

revoke all on table hochu_guidance_private.notices from public, anon, authenticated, service_role;

revoke all on table hochu_guidance_private.offer_watches from public, anon, authenticated, service_role;

revoke all on table hochu_guidance_private.schedule from public, anon, authenticated, service_role;

revoke all on table hochu_guidance_private.seller_views from public, anon, authenticated, service_role;

revoke all on table hochu_guidance_private.tariff_catalog from public, anon, authenticated, service_role;

revoke all on table hochu_guidance_private.tariff_drafts from public, anon, authenticated, service_role;

revoke all on table hochu_guidance_private.tariff_events from public, anon, authenticated, service_role;

revoke all on sequence hochu_guidance_private.tariff_events_id_seq from public, anon, authenticated, service_role;

revoke all on table hochu_guidance_private.tariff_orders from public, anon, authenticated, service_role;

revoke all on table hochu_kindness_private.events from public, anon, authenticated, service_role;

revoke all on sequence hochu_kindness_private.events_id_seq from public, anon, authenticated, service_role;

revoke all on table hochu_kindness_private.offers from public, anon, authenticated, service_role;

revoke all on table hochu_kindness_private.reports from public, anon, authenticated, service_role;

revoke all on table hochu_kindness_private.wishes from public, anon, authenticated, service_role;

revoke all on table hochu_questions_private.questions from public, anon, authenticated, service_role;

revoke all on table hochu_questions_private.reports from public, anon, authenticated, service_role;

revoke all on table hochu_search_private.notified_requests from public, anon, authenticated, service_role;

revoke all on table hochu_service_private.chat_files from public, anon, authenticated, service_role;

revoke all on table hochu_service_private.replies from public, anon, authenticated, service_role;

revoke all on table hochu_service_private.ticket_events from public, anon, authenticated, service_role;

revoke all on sequence hochu_service_private.ticket_events_id_seq from public, anon, authenticated, service_role;

revoke all on table hochu_service_private.tickets from public, anon, authenticated, service_role;

revoke all on sequence hochu_service_private.tickets_number_seq from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.ad_views from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.ai_usage from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.campaigns from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.comments from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.drafts from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.favorites from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.follows from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.history from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.lead_access from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.license_events from public, anon, authenticated, service_role;

revoke all on sequence hochu_social_private.license_events_id_seq from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.licenses from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.members from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.monitor_seen from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.plan_requests from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.posts from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.qualification from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.reactions from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.recurring from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.recurring_offers from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.reports from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.rules from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.settings from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.storefronts from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.tasks from public, anon, authenticated, service_role;

revoke all on table hochu_social_private.team from public, anon, authenticated, service_role;

revoke all on table hochu_test.buyers from public, anon, authenticated, service_role;

revoke all on table hochu_test.confirmations from public, anon, authenticated, service_role;

revoke all on table hochu_test.deals from public, anon, authenticated, service_role;

revoke all on table hochu_test.snapshot_guard_103 from public, anon, authenticated, service_role;

revoke all on table hochu_test.snapshot_locks_107 from public, anon, authenticated, service_role;

revoke all on table hochu_trade_private.feedback from public, anon, authenticated, service_role;

revoke all on table hochu_trade_private.notes from public, anon, authenticated, service_role;

revoke all on table hochu_trade_private.price_notices from public, anon, authenticated, service_role;

revoke all on table hochu_trade_private.renewals from public, anon, authenticated, service_role;

revoke all on table hochu_trade_private.voices from public, anon, authenticated, service_role;

revoke all on table hochu_trade_private.watches from public, anon, authenticated, service_role;

revoke all on table hochu_workspace_private.blocks from public, anon, authenticated, service_role;

revoke all on table hochu_workspace_private.category_map from public, anon, authenticated, service_role;

revoke all on table hochu_workspace_private.events from public, anon, authenticated, service_role;

revoke all on sequence hochu_workspace_private.events_id_seq from public, anon, authenticated, service_role;

revoke all on table hochu_workspace_private.floors from public, anon, authenticated, service_role;

revoke all on table hochu_workspace_private.flow from public, anon, authenticated, service_role;

revoke all on table hochu_workspace_private.hidden from public, anon, authenticated, service_role;

revoke all on table hochu_workspace_private.preferences from public, anon, authenticated, service_role;

revoke all on table hochu_workspace_private.templates from public, anon, authenticated, service_role;

revoke all on table public.deals from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.deals to service_role;
grant select on table public.deals to authenticated;

revoke all on table public.gimi_population_v57 from public, anon, authenticated, service_role;
grant maintain, references, trigger, truncate on table public.gimi_population_v57 to service_role;
grant select on table public.gimi_population_v57 to authenticated;

revoke all on table public.hochu_admin_audit_v16 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_admin_audit_v16 to service_role;

revoke all on sequence public.hochu_admin_audit_v16_id_seq from public, anon, authenticated, service_role;
grant select, update, usage on sequence public.hochu_admin_audit_v16_id_seq to service_role;

revoke all on table public.hochu_admins from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_admins to service_role;

revoke all on table public.hochu_ai_calls_v171 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_ai_calls_v171 to service_role;

revoke all on sequence public.hochu_ai_calls_v171_id_seq from public, anon, authenticated, service_role;
grant select, update, usage on sequence public.hochu_ai_calls_v171_id_seq to service_role;

revoke all on table public.hochu_business_verification_audit_v181 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_business_verification_audit_v181 to service_role;

revoke all on sequence public.hochu_business_verification_audit_v181_id_seq from public, anon, authenticated, service_role;
grant select, update, usage on sequence public.hochu_business_verification_audit_v181_id_seq to service_role;

revoke all on table public.hochu_business_verifications_v181 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_business_verifications_v181 to service_role;

revoke all on table public.hochu_crowd_bids_v200 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_crowd_bids_v200 to service_role;

revoke all on table public.hochu_crowd_campaigns_v200 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_crowd_campaigns_v200 to service_role;

revoke all on table public.hochu_crowd_confirmations_v210 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_crowd_confirmations_v210 to service_role;

revoke all on table public.hochu_crowd_deal_buyers_v214 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_crowd_deal_buyers_v214 to service_role;

revoke all on table public.hochu_crowd_deals_v210 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_crowd_deals_v210 to service_role;

revoke all on table public.hochu_crowd_members_v200 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_crowd_members_v200 to service_role;

revoke all on table public.hochu_crowd_price_events_v203 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_crowd_price_events_v203 to service_role;

revoke all on sequence public.hochu_crowd_price_events_v203_id_seq from public, anon, authenticated, service_role;
grant select, update, usage on sequence public.hochu_crowd_price_events_v203_id_seq to service_role;

revoke all on table public.hochu_direct_chats_v237 from public, anon, authenticated, service_role;
grant maintain, references, trigger, truncate on table public.hochu_direct_chats_v237 to service_role;
grant select on table public.hochu_direct_chats_v237 to authenticated;

revoke all on table public.hochu_direct_messages_v237 from public, anon, authenticated, service_role;
grant maintain, references, trigger, truncate on table public.hochu_direct_messages_v237 to service_role;
grant select on table public.hochu_direct_messages_v237 to authenticated;

revoke all on table public.hochu_owners from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_owners to service_role;

revoke all on table public.hochu_pro_alert_deliveries_v192 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_pro_alert_deliveries_v192 to service_role;

revoke all on table public.hochu_pro_audit_v19 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_pro_audit_v19 to service_role;

revoke all on sequence public.hochu_pro_audit_v19_id_seq from public, anon, authenticated, service_role;
grant select, update, usage on sequence public.hochu_pro_audit_v19_id_seq to service_role;

revoke all on table public.hochu_pro_entitlements_v19 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_pro_entitlements_v19 to service_role;

revoke all on table public.hochu_pro_reminders_v193 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_pro_reminders_v193 to service_role;

revoke all on table public.hochu_rate_events_v15 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_rate_events_v15 to service_role;

revoke all on sequence public.hochu_rate_events_v15_id_seq from public, anon, authenticated, service_role;
grant select, update, usage on sequence public.hochu_rate_events_v15_id_seq to service_role;

revoke all on table public.hochu_reports from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_reports to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_reports to service_role;

revoke all on table public.hochu_suspensions from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_suspensions to service_role;

revoke all on table public.hochu_verification_submissions_v182 from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.hochu_verification_submissions_v182 to service_role;

revoke all on sequence public.hochu_verification_submissions_v182_id_seq from public, anon, authenticated, service_role;
grant select, update, usage on sequence public.hochu_verification_submissions_v182_id_seq to service_role;

revoke all on table public.messages from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.messages to service_role;
grant insert, maintain, references, select on table public.messages to authenticated;

revoke all on table public.notifications from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.notifications to service_role;
grant select on table public.notifications to authenticated;

revoke all on table public.offer_images from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.offer_images to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.offer_images to service_role;

revoke all on table public.offers from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.offers to service_role;
grant insert, maintain, references, select on table public.offers to authenticated;

revoke all on table public.profiles from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.profiles to service_role;
grant delete, insert, maintain, references, select, update on table public.profiles to authenticated;

revoke all on table public.requests from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate on table public.requests to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.requests to service_role;
grant select on table public.requests to anon;

revoke all on table public.saved_searches from public, anon, authenticated, service_role;
grant delete, select on table public.saved_searches to authenticated;
grant maintain, references, trigger, truncate on table public.saved_searches to service_role;

revoke all on table public.saved_sellers from public, anon, authenticated, service_role;
grant delete, select on table public.saved_sellers to authenticated;
grant maintain, references, trigger, truncate on table public.saved_sellers to service_role;

revoke all on table public.seller_reviews from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.seller_reviews to service_role;
grant select on table public.seller_reviews to authenticated;

revoke all on table public.seller_subscriptions from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.seller_subscriptions to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.seller_subscriptions to service_role;


-- ============================================================================
-- Права на отдельные столбцы (7)
-- ============================================================================

grant insert (user_id, name, category, categories, query, city, brand, brand_keys, model, model_keys, min_budget, max_budget, enabled, query_keys), update (enabled) on table public.saved_searches to authenticated;
grant insert (user_id, seller_id) on table public.saved_sellers to authenticated;
grant insert (valid_for_days, quantity), select (valid_for_days, expires_at, last_confirmed_at, expired_at, quantity), update (title, description, category, city, budget, status, image_paths) on table public.requests to authenticated;
grant insert (valid_until), select (valid_until) on table public.offers to authenticated;
grant select (auction_event, request_event, question_id, qa_event), update (read_at) on table public.notifications to authenticated;
grant select (quantity, offer_price, offer_description) on table public.deals to authenticated;
grant select (valid_for_days, expires_at, last_confirmed_at, expired_at, quantity) on table public.requests to anon;


-- ============================================================================
-- Права на функции (248)
-- ============================================================================

revoke all on function gimi_buyer_private.api(text) from public, anon, authenticated, service_role;
grant execute on function gimi_buyer_private.api(text) to authenticated;

revoke all on function gimi_buyer_private.count_publication() from public, anon, authenticated, service_role;

revoke all on function gimi_buyer_private.quota(uuid) from public, anon, authenticated, service_role;

revoke all on function gimi_buyer_private.select_offer(uuid,numeric,text) from public, anon, authenticated, service_role;
grant execute on function gimi_buyer_private.select_offer(uuid,numeric,text) to authenticated;

revoke all on function gimi_journey_private.api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function gimi_journey_private.api(text,jsonb) to authenticated;

revoke all on function gimi_journey_private.remind() from public, anon, authenticated, service_role;

revoke all on function gimi_launch_private.api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function gimi_launch_private.api(text,jsonb) to anon;
grant execute on function gimi_launch_private.api(text,jsonb) to authenticated;

revoke all on function gimi_launch_private.clean() from public, anon, authenticated, service_role;

revoke all on function gimi_launch_private.consume(uuid,text,integer,integer) from public, anon, authenticated, service_role;

revoke all on function gimi_launch_private.guard_insert() from public, anon, authenticated, service_role;

revoke all on function gimi_private.population_trigger_v57() from public, anon, authenticated, service_role;

revoke all on function gimi_private.push_dispatch_v67(uuid,text,text,text) from public, anon, authenticated, service_role;

revoke all on function gimi_private.push_on_notification_v67() from public, anon, authenticated, service_role;

revoke all on function gimi_private.refresh_population_v57() from public, anon, authenticated, service_role;

revoke all on function hochu_auction_private.deliver_notice_once(uuid,uuid,text,uuid,text,text,timestamp with time zone) from public, anon, authenticated, service_role;

revoke all on function hochu_auction_private.enqueue_end_notice() from public, anon, authenticated, service_role;

revoke all on function hochu_auction_private.feed(uuid[]) from public, anon, authenticated, service_role;
grant execute on function hochu_auction_private.feed(uuid[]) to anon;
grant execute on function hochu_auction_private.feed(uuid[]) to authenticated;

revoke all on function hochu_auction_private.finish_now_v42(uuid) from public, anon, authenticated, service_role;
grant execute on function hochu_auction_private.finish_now_v42(uuid) to authenticated;

revoke all on function hochu_auction_private.guard_deal() from public, anon, authenticated, service_role;

revoke all on function hochu_auction_private.guard_offer() from public, anon, authenticated, service_role;

revoke all on function hochu_auction_private.guard_request_terms() from public, anon, authenticated, service_role;

revoke all on function hochu_auction_private.lower_bid(uuid,numeric,numeric) from public, anon, authenticated, service_role;
grant execute on function hochu_auction_private.lower_bid(uuid,numeric,numeric) to authenticated;

revoke all on function hochu_auction_private.mine(text,integer,integer) from public, anon, authenticated, service_role;
grant execute on function hochu_auction_private.mine(text,integer,integer) to authenticated;

revoke all on function hochu_auction_private.process_end_notices(uuid[],timestamp with time zone,integer) from public, anon, authenticated, service_role;

revoke all on function hochu_auction_private.record_bid() from public, anon, authenticated, service_role;

revoke all on function hochu_auction_private.start_auction(uuid,integer,numeric) from public, anon, authenticated, service_role;
grant execute on function hochu_auction_private.start_auction(uuid,integer,numeric) to authenticated;

revoke all on function hochu_auction_private.state(uuid) from public, anon, authenticated, service_role;
grant execute on function hochu_auction_private.state(uuid) to authenticated;

revoke all on function hochu_calls_private.allowed_pair(uuid,uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_calls_private.api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_calls_private.api(text,jsonb) to authenticated;

revoke all on function hochu_calls_private.attention_v53(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_calls_private.attention_v53(text,jsonb) to authenticated;

revoke all on function hochu_calls_private.clean() from public, anon, authenticated, service_role;

revoke all on function hochu_calls_private.phone_api_v39(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_calls_private.phone_api_v39(text,jsonb) to authenticated;

revoke all on function hochu_calls_private.tools_v41(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_calls_private.tools_v41(text,jsonb) to authenticated;

revoke all on function hochu_calls_private.view_call(hochu_calls_private.calls,uuid,uuid,boolean) from public, anon, authenticated, service_role;

revoke all on function hochu_comfort_private.access(text,uuid,uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_comfort_private.api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_comfort_private.api(text,jsonb) to authenticated;

revoke all on function hochu_comfort_private.capture_offer() from public, anon, authenticated, service_role;

revoke all on function hochu_comfort_private.message_deleted() from public, anon, authenticated, service_role;

revoke all on function hochu_comfort_private.message(text,uuid,uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_crowd_media_private.api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_crowd_media_private.api(text,jsonb) to anon;
grant execute on function hochu_crowd_media_private.api(text,jsonb) to authenticated;

revoke all on function hochu_crowd_media_private.can_read(text) from public, anon, authenticated, service_role;
grant execute on function hochu_crowd_media_private.can_read(text) to anon;
grant execute on function hochu_crowd_media_private.can_read(text) to authenticated;

revoke all on function hochu_crowd_media_private.can_write(text,boolean) from public, anon, authenticated, service_role;
grant execute on function hochu_crowd_media_private.can_write(text,boolean) to authenticated;

revoke all on function hochu_crowd_media_private.favorite_api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_crowd_media_private.favorite_api(text,jsonb) to authenticated;

revoke all on function hochu_crowd_media_private.row_json(public.hochu_crowd_campaigns_v200,boolean) from public, anon, authenticated, service_role;

revoke all on function hochu_crowd_media_private.visible(public.hochu_crowd_campaigns_v200) from public, anon, authenticated, service_role;

revoke all on function hochu_deletion_private.allowed() from public, anon, authenticated, service_role;
grant execute on function hochu_deletion_private.allowed() to anon;
grant execute on function hochu_deletion_private.allowed() to authenticated;

revoke all on function hochu_deletion_private.app_table(oid) from public, anon, authenticated, service_role;

revoke all on function hochu_deletion_private.collect_files(uuid,uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_deletion_private.edge(oid,text,text) from public, anon, authenticated, service_role;

revoke all on function hochu_deletion_private.graph(uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_deletion_private.in_purge() from public, anon, authenticated, service_role;
grant execute on function hochu_deletion_private.in_purge() to authenticated;

revoke all on function hochu_deletion_private.pk(oid,text) from public, anon, authenticated, service_role;

revoke all on function hochu_deletion_private.purge(uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_deletion_private.status(uuid,text) from public, anon, authenticated, service_role;
grant execute on function hochu_deletion_private.status(uuid,text) to anon;
grant execute on function hochu_deletion_private.status(uuid,text) to authenticated;

revoke all on function hochu_deletion_private.worker(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_deletion_private.worker(text,jsonb) to service_role;

revoke all on function hochu_growth_private.api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_growth_private.api(text,jsonb) to authenticated;

revoke all on function hochu_growth_private.can_deal(uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_growth_private.deal_api(text,jsonb) from public, anon, authenticated, service_role;

revoke all on function hochu_growth_private.demand_api(text,jsonb) from public, anon, authenticated, service_role;

revoke all on function hochu_growth_private.evidence_path(text,boolean) from public, anon, authenticated, service_role;
grant execute on function hochu_growth_private.evidence_path(text,boolean) to authenticated;

revoke all on function hochu_growth_private.guard_case() from public, anon, authenticated, service_role;

revoke all on function hochu_growth_private.merchant(text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_growth_private.merchant(text,text,jsonb) to anon;
grant execute on function hochu_growth_private.merchant(text,text,jsonb) to authenticated;

revoke all on function hochu_growth_private.orphan(text) from public, anon, authenticated, service_role;
grant execute on function hochu_growth_private.orphan(text) to authenticated;

revoke all on function hochu_growth_private.publish_catalog_quote(uuid,uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_growth_private.quote_api(text,jsonb) from public, anon, authenticated, service_role;

revoke all on function hochu_growth_private.receipt_and_reward() from public, anon, authenticated, service_role;

revoke all on function hochu_growth_private.reward_api(text,jsonb) from public, anon, authenticated, service_role;

revoke all on function hochu_growth_private.shop_api(text,jsonb) from public, anon, authenticated, service_role;

revoke all on function hochu_guidance_private.api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_guidance_private.api(text,jsonb) to anon;
grant execute on function hochu_guidance_private.api(text,jsonb) to authenticated;

revoke all on function hochu_guidance_private.chat_tools_v37(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_guidance_private.chat_tools_v37(text,jsonb) to authenticated;

revoke all on function hochu_guidance_private.offer_notice_v33() from public, anon, authenticated, service_role;

revoke all on function hochu_guidance_private.outcomes_v33(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_guidance_private.outcomes_v33(text,jsonb) to authenticated;

revoke all on function hochu_guidance_private.payment_sync_v35(jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_guidance_private.payment_sync_v35(jsonb) to service_role;

revoke all on function hochu_guidance_private.remind() from public, anon, authenticated, service_role;

revoke all on function hochu_guidance_private.tariff_api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_guidance_private.tariff_api(text,jsonb) to authenticated;

revoke all on function hochu_guidance_private.tariff_quote(jsonb) from public, anon, authenticated, service_role;

revoke all on function hochu_kindness_private.api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_kindness_private.api(text,jsonb) to authenticated;

revoke all on function hochu_lifetime_private.expire_due(uuid[],timestamp with time zone,integer) from public, anon, authenticated, service_role;

revoke all on function hochu_lifetime_private.guard_auction() from public, anon, authenticated, service_role;

revoke all on function hochu_lifetime_private.guard_deal() from public, anon, authenticated, service_role;

revoke all on function hochu_lifetime_private.guard_offer() from public, anon, authenticated, service_role;

revoke all on function hochu_lifetime_private.guard_request() from public, anon, authenticated, service_role;

revoke all on function hochu_lifetime_private.renew(uuid,integer,bigint) from public, anon, authenticated, service_role;
grant execute on function hochu_lifetime_private.renew(uuid,integer,bigint) to authenticated;

revoke all on function hochu_questions_private.answer_question(uuid,text) from public, anon, authenticated, service_role;
grant execute on function hochu_questions_private.answer_question(uuid,text) to authenticated;

revoke all on function hochu_questions_private.ask(uuid,text) from public, anon, authenticated, service_role;
grant execute on function hochu_questions_private.ask(uuid,text) to authenticated;

revoke all on function hochu_questions_private.can_view(uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_questions_private.hide_question(uuid) from public, anon, authenticated, service_role;
grant execute on function hochu_questions_private.hide_question(uuid) to authenticated;

revoke all on function hochu_questions_private.list_questions(uuid) from public, anon, authenticated, service_role;
grant execute on function hochu_questions_private.list_questions(uuid) to anon;
grant execute on function hochu_questions_private.list_questions(uuid) to authenticated;

revoke all on function hochu_questions_private.report_question(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function hochu_questions_private.report_question(uuid,text,text) to authenticated;

revoke all on function hochu_questions_private.report_queue(text,integer) from public, anon, authenticated, service_role;
grant execute on function hochu_questions_private.report_queue(text,integer) to authenticated;

revoke all on function hochu_questions_private.review_report(uuid,text) from public, anon, authenticated, service_role;
grant execute on function hochu_questions_private.review_report(uuid,text) to authenticated;

revoke all on function hochu_saved_seller_private.guard_save() from public, anon, authenticated, service_role;

revoke all on function hochu_saved_seller_private.mine() from public, anon, authenticated, service_role;
grant execute on function hochu_saved_seller_private.mine() to authenticated;

revoke all on function hochu_search_private.guard_saved_search() from public, anon, authenticated, service_role;

revoke all on function hochu_search_private.matches(public.saved_searches,public.requests) from public, anon, authenticated, service_role;
grant execute on function hochu_search_private.matches(public.saved_searches,public.requests) to authenticated;

revoke all on function hochu_search_private.model_key(text) from public, anon, authenticated, service_role;
grant execute on function hochu_search_private.model_key(text) to authenticated;

revoke all on function hochu_search_private.notify_saved_searches() from public, anon, authenticated, service_role;

revoke all on function hochu_search_private.words(text) from public, anon, authenticated, service_role;
grant execute on function hochu_search_private.words(text) to authenticated;

revoke all on function hochu_service_private.api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_service_private.api(text,jsonb) to authenticated;

revoke all on function hochu_service_private.chat_access(uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_service_private.file_access(text,boolean,boolean) from public, anon, authenticated, service_role;
grant execute on function hochu_service_private.file_access(text,boolean,boolean) to authenticated;

revoke all on function hochu_social_private.api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_social_private.api(text,jsonb) to anon;
grant execute on function hochu_social_private.api(text,jsonb) to authenticated;

revoke all on function hochu_social_private.business(text,jsonb) from public, anon, authenticated, service_role;

revoke all on function hochu_social_private.extra(text,jsonb) from public, anon, authenticated, service_role;

revoke all on function hochu_social_private.immediate_monitor() from public, anon, authenticated, service_role;

revoke all on function hochu_social_private.media_delete(text) from public, anon, authenticated, service_role;
grant execute on function hochu_social_private.media_delete(text) to authenticated;

revoke all on function hochu_social_private.media(text,boolean) from public, anon, authenticated, service_role;
grant execute on function hochu_social_private.media(text,boolean) to authenticated;

revoke all on function hochu_social_private.plan(uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_social_private.professional(text,jsonb) from public, anon, authenticated, service_role;

revoke all on function hochu_social_private.shop_role(uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_social_private.social(text,jsonb) from public, anon, authenticated, service_role;

revoke all on function hochu_social_private.target_owner(text,uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_social_private.tick() from public, anon, authenticated, service_role;

revoke all on function hochu_social_private.visible_user(uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_test.finalize_deal(uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_test.lock_deal_before_snapshot_115() from public, anon, authenticated, service_role;

revoke all on function hochu_test.prevent_late_buyer_insert_103() from public, anon, authenticated, service_role;

revoke all on function hochu_test.prevent_locked_buyer_insert_108() from public, anon, authenticated, service_role;

revoke all on function hochu_test.prevent_snapshot_lock_change_110() from public, anon, authenticated, service_role;

revoke all on function hochu_trade_private.api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_trade_private.api(text,jsonb) to authenticated;

revoke all on function hochu_trade_private.check_price(uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_trade_private.deal_guard() from public, anon, authenticated, service_role;

revoke all on function hochu_trade_private.offer_guard() from public, anon, authenticated, service_role;

revoke all on function hochu_trade_private.price_trigger() from public, anon, authenticated, service_role;

revoke all on function hochu_trade_private.quantity_guard() from public, anon, authenticated, service_role;

revoke all on function hochu_trade_private.voice_access(text,text) from public, anon, authenticated, service_role;
grant execute on function hochu_trade_private.voice_access(text,text) to authenticated;

revoke all on function hochu_trade_private.voice_deleted() from public, anon, authenticated, service_role;

revoke all on function hochu_workspace_private.api(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function hochu_workspace_private.api(text,jsonb) to anon;
grant execute on function hochu_workspace_private.api(text,jsonb) to authenticated;

revoke all on function hochu_workspace_private.blocked(uuid,uuid) from public, anon, authenticated, service_role;

revoke all on function hochu_workspace_private.guard_contact() from public, anon, authenticated, service_role;

revoke all on function hochu_workspace_private.guard_deal_status() from public, anon, authenticated, service_role;

revoke all on function hochu_workspace_private.guard_review() from public, anon, authenticated, service_role;

revoke all on function public.gimi_buyer_v58(text) from public, anon, authenticated, service_role;
grant execute on function public.gimi_buyer_v58(text) to authenticated;

revoke all on function public.gimi_journey_v59(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.gimi_journey_v59(text,jsonb) to authenticated;

revoke all on function public.gimi_launch_v62(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.gimi_launch_v62(text,jsonb) to anon;
grant execute on function public.gimi_launch_v62(text,jsonb) to authenticated;

revoke all on function public.gimi_push_hook_v67(text,text[]) from public, anon, authenticated, service_role;
grant execute on function public.gimi_push_hook_v67(text,text[]) to anon;
grant execute on function public.gimi_push_hook_v67(text,text[]) to service_role;

revoke all on function public.gimi_push_v67(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.gimi_push_v67(text,jsonb) to authenticated;

revoke all on function public.gimi_select_offer_v58(uuid,numeric,text) from public, anon, authenticated, service_role;
grant execute on function public.gimi_select_offer_v58(uuid,numeric,text) to authenticated;

revoke all on function public.hochu_account_active_v10() from public, anon, authenticated, service_role;
grant execute on function public.hochu_account_active_v10() to authenticated;
grant execute on function public.hochu_account_active_v10() to service_role;

revoke all on function public.hochu_admin_action_v10(text,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_admin_action_v10(text,uuid,text) to authenticated;
grant execute on function public.hochu_admin_action_v10(text,uuid,text) to service_role;

revoke all on function public.hochu_admin_audit_list_v161() from public, anon, authenticated, service_role;
grant execute on function public.hochu_admin_audit_list_v161() to authenticated;
grant execute on function public.hochu_admin_audit_list_v161() to service_role;

revoke all on function public.hochu_admin_request_history_v163(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_admin_request_history_v163(uuid) to authenticated;
grant execute on function public.hochu_admin_request_history_v163(uuid) to service_role;

revoke all on function public.hochu_admin_suspensions_v10() from public, anon, authenticated, service_role;
grant execute on function public.hochu_admin_suspensions_v10() to authenticated;
grant execute on function public.hochu_admin_suspensions_v10() to service_role;

revoke all on function public.hochu_ai_claim_v171() from public, anon, authenticated, service_role;
grant execute on function public.hochu_ai_claim_v171() to authenticated;
grant execute on function public.hochu_ai_claim_v171() to service_role;

revoke all on function public.hochu_attention_calls_v53(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_attention_calls_v53(text,jsonb) to authenticated;

revoke all on function public.hochu_auction_feed_v245(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.hochu_auction_feed_v245(uuid[]) to anon;
grant execute on function public.hochu_auction_feed_v245(uuid[]) to authenticated;

revoke all on function public.hochu_auction_finish_v42(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_auction_finish_v42(uuid) to authenticated;

revoke all on function public.hochu_auction_lower_v244(uuid,numeric,numeric) from public, anon, authenticated, service_role;
grant execute on function public.hochu_auction_lower_v244(uuid,numeric,numeric) to authenticated;

revoke all on function public.hochu_auction_start_v244(uuid,integer,numeric) from public, anon, authenticated, service_role;
grant execute on function public.hochu_auction_start_v244(uuid,integer,numeric) to authenticated;

revoke all on function public.hochu_auction_state_v244(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_auction_state_v244(uuid) to authenticated;

revoke all on function public.hochu_business_api_v27(text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_business_api_v27(text,text,jsonb) to authenticated;

revoke all on function public.hochu_calls_v38(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_calls_v38(text,jsonb) to authenticated;

revoke all on function public.hochu_can_post_v10(text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_can_post_v10(text) to authenticated;
grant execute on function public.hochu_can_post_v10(text) to service_role;

revoke all on function public.hochu_chat_tools_v37(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_chat_tools_v37(text,jsonb) to authenticated;

revoke all on function public.hochu_comfort_v54(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_comfort_v54(text,jsonb) to authenticated;

revoke all on function public.hochu_complete_deal_v8(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_complete_deal_v8(uuid) to authenticated;
grant execute on function public.hochu_complete_deal_v8(uuid) to service_role;

revoke all on function public.hochu_crowd_auto_open_internal_v212(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_auto_open_internal_v212(uuid) to service_role;

revoke all on function public.hochu_crowd_bid_auto_trigger_v212() from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_bid_auto_trigger_v212() to service_role;

revoke all on function public.hochu_crowd_bid_event_v203() from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_bid_event_v203() to service_role;

revoke all on function public.hochu_crowd_bid_v200(uuid,integer,numeric,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_bid_v200(uuid,integer,numeric,text) to authenticated;
grant execute on function public.hochu_crowd_bid_v200(uuid,integer,numeric,text) to service_role;

revoke all on function public.hochu_crowd_broadcast_v204() from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_broadcast_v204() to service_role;

revoke all on function public.hochu_crowd_capture_buyers_v214() from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_capture_buyers_v214() to service_role;

revoke all on function public.hochu_crowd_confirmation_finalize_v215() from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_confirmation_finalize_v215() to service_role;

revoke all on function public.hochu_crowd_confirmation_immutable_v214() from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_confirmation_immutable_v214() to service_role;

revoke all on function public.hochu_crowd_create_v200(text,text,text,text,integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_create_v200(text,text,text,text,integer,integer) to authenticated;
grant execute on function public.hochu_crowd_create_v200(text,text,text,text,integer,integer) to service_role;

revoke all on function public.hochu_crowd_deal_status_v213(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_deal_status_v213(uuid) to authenticated;
grant execute on function public.hochu_crowd_deal_status_v213(uuid) to service_role;

revoke all on function public.hochu_crowd_expire_batch_v215() from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_expire_batch_v215() to service_role;

revoke all on function public.hochu_crowd_favorites_v45(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_favorites_v45(text,jsonb) to authenticated;

revoke all on function public.hochu_crowd_finalize_internal_v215(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_finalize_internal_v215(uuid) to service_role;

revoke all on function public.hochu_crowd_list_v200() from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_list_v200() to anon;
grant execute on function public.hochu_crowd_list_v200() to authenticated;
grant execute on function public.hochu_crowd_list_v200() to service_role;

revoke all on function public.hochu_crowd_member_auto_trigger_v212() from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_member_auto_trigger_v212() to service_role;

revoke all on function public.hochu_crowd_member_event_v203() from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_member_event_v203() to service_role;

revoke all on function public.hochu_crowd_membership_v200(uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_membership_v200(uuid,boolean) to authenticated;
grant execute on function public.hochu_crowd_membership_v200(uuid,boolean) to service_role;

revoke all on function public.hochu_crowd_open_deal_v211(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_open_deal_v211(uuid) to authenticated;
grant execute on function public.hochu_crowd_open_deal_v211(uuid) to service_role;

revoke all on function public.hochu_crowd_price_change_v203(uuid,numeric) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_price_change_v203(uuid,numeric) to service_role;

revoke all on function public.hochu_crowd_price_history_v203(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_price_history_v203(uuid) to anon;
grant execute on function public.hochu_crowd_price_history_v203(uuid) to authenticated;
grant execute on function public.hochu_crowd_price_history_v203(uuid) to service_role;

revoke all on function public.hochu_crowd_price_v202(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_price_v202(uuid) to anon;
grant execute on function public.hochu_crowd_price_v202(uuid) to authenticated;
grant execute on function public.hochu_crowd_price_v202(uuid) to service_role;

revoke all on function public.hochu_crowd_respond_deal_v211(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_respond_deal_v211(uuid,text) to authenticated;
grant execute on function public.hochu_crowd_respond_deal_v211(uuid,text) to service_role;

revoke all on function public.hochu_crowd_set_auto_open_v212(uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_set_auto_open_v212(uuid,boolean) to authenticated;
grant execute on function public.hochu_crowd_set_auto_open_v212(uuid,boolean) to service_role;

revoke all on function public.hochu_crowd_snapshot_immutable_v214() from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_snapshot_immutable_v214() to service_role;

revoke all on function public.hochu_crowd_v43(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_crowd_v43(text,jsonb) to anon;
grant execute on function public.hochu_crowd_v43(text,jsonb) to authenticated;

revoke all on function public.hochu_delete_status_v31(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_delete_status_v31(uuid,text) to anon;
grant execute on function public.hochu_delete_status_v31(uuid,text) to authenticated;

revoke all on function public.hochu_delete_worker_v31(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_delete_worker_v31(text,jsonb) to service_role;

revoke all on function public.hochu_direct_chat_open_v237(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_direct_chat_open_v237(uuid) to authenticated;

revoke all on function public.hochu_direct_inbox_v237() from public, anon, authenticated, service_role;
grant execute on function public.hochu_direct_inbox_v237() to authenticated;

revoke all on function public.hochu_direct_mark_read_v237(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_direct_mark_read_v237(uuid) to authenticated;

revoke all on function public.hochu_direct_send_v237(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_direct_send_v237(uuid,text) to authenticated;

revoke all on function public.hochu_growth_v26(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_growth_v26(text,jsonb) to authenticated;

revoke all on function public.hochu_guard_deal_request_v8() from public, anon, authenticated, service_role;
grant execute on function public.hochu_guard_deal_request_v8() to service_role;

revoke all on function public.hochu_guard_request_edit_v240() from public, anon, authenticated, service_role;

revoke all on function public.hochu_guidance_v32(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_guidance_v32(text,jsonb) to anon;
grant execute on function public.hochu_guidance_v32(text,jsonb) to authenticated;

revoke all on function public.hochu_inn_valid_v182(text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_inn_valid_v182(text) to service_role;

revoke all on function public.hochu_is_admin() from public, anon, authenticated, service_role;
grant execute on function public.hochu_is_admin() to anon;
grant execute on function public.hochu_is_admin() to authenticated;
grant execute on function public.hochu_is_admin() to service_role;

revoke all on function public.hochu_is_owner_v11() from public, anon, authenticated, service_role;
grant execute on function public.hochu_is_owner_v11() to authenticated;
grant execute on function public.hochu_is_owner_v11() to service_role;

revoke all on function public.hochu_kindness_v28(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_kindness_v28(text,jsonb) to authenticated;

revoke all on function public.hochu_matching_requests_v9() from public, anon, authenticated, service_role;
grant execute on function public.hochu_matching_requests_v9() to authenticated;
grant execute on function public.hochu_matching_requests_v9() to service_role;

revoke all on function public.hochu_my_auctions_v245(text,integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.hochu_my_auctions_v245(text,integer,integer) to authenticated;

revoke all on function public.hochu_my_pro_alert_status_v192() from public, anon, authenticated, service_role;
grant execute on function public.hochu_my_pro_alert_status_v192() to authenticated;
grant execute on function public.hochu_my_pro_alert_status_v192() to service_role;

revoke all on function public.hochu_my_pro_history_v193() from public, anon, authenticated, service_role;
grant execute on function public.hochu_my_pro_history_v193() to authenticated;
grant execute on function public.hochu_my_pro_history_v193() to service_role;

revoke all on function public.hochu_my_pro_v19() from public, anon, authenticated, service_role;
grant execute on function public.hochu_my_pro_v19() to authenticated;
grant execute on function public.hochu_my_pro_v19() to service_role;

revoke all on function public.hochu_notify_matching_sellers_v9() from public, anon, authenticated, service_role;
grant execute on function public.hochu_notify_matching_sellers_v9() to service_role;

revoke all on function public.hochu_notify_new_message() from public, anon, authenticated, service_role;
grant execute on function public.hochu_notify_new_message() to service_role;

revoke all on function public.hochu_notify_new_offer() from public, anon, authenticated, service_role;
grant execute on function public.hochu_notify_new_offer() to service_role;

revoke all on function public.hochu_ogrn_valid_v182(text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_ogrn_valid_v182(text) to service_role;

revoke all on function public.hochu_outcomes_v33(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_outcomes_v33(text,jsonb) to authenticated;

revoke all on function public.hochu_owner_analytics_v13() from public, anon, authenticated, service_role;
grant execute on function public.hochu_owner_analytics_v13() to authenticated;
grant execute on function public.hochu_owner_analytics_v13() to service_role;

revoke all on function public.hochu_owner_dashboard_v11() from public, anon, authenticated, service_role;
grant execute on function public.hochu_owner_dashboard_v11() to authenticated;
grant execute on function public.hochu_owner_dashboard_v11() to service_role;

revoke all on function public.hochu_owner_pro_stats_v193() from public, anon, authenticated, service_role;
grant execute on function public.hochu_owner_pro_stats_v193() to authenticated;
grant execute on function public.hochu_owner_pro_stats_v193() to service_role;

revoke all on function public.hochu_owner_user_action_v12(text,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_owner_user_action_v12(text,uuid,text) to authenticated;
grant execute on function public.hochu_owner_user_action_v12(text,uuid,text) to service_role;

revoke all on function public.hochu_owner_users_v12() from public, anon, authenticated, service_role;
grant execute on function public.hochu_owner_users_v12() to authenticated;
grant execute on function public.hochu_owner_users_v12() to service_role;

revoke all on function public.hochu_payment_sync_v35(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_payment_sync_v35(jsonb) to service_role;

revoke all on function public.hochu_phone_v39(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_phone_v39(text,jsonb) to authenticated;

revoke all on function public.hochu_pro_alert_batch_v192(integer) from public, anon, authenticated, service_role;
grant execute on function public.hochu_pro_alert_batch_v192(integer) to service_role;

revoke all on function public.hochu_pro_demand_analytics_v191() from public, anon, authenticated, service_role;
grant execute on function public.hochu_pro_demand_analytics_v191() to authenticated;
grant execute on function public.hochu_pro_demand_analytics_v191() to service_role;

revoke all on function public.hochu_pro_expiry_batch_v193(integer) from public, anon, authenticated, service_role;
grant execute on function public.hochu_pro_expiry_batch_v193(integer) to service_role;

revoke all on function public.hochu_pro_grant_test_v19(uuid,integer) from public, anon, authenticated, service_role;
grant execute on function public.hochu_pro_grant_test_v19(uuid,integer) to authenticated;
grant execute on function public.hochu_pro_grant_test_v19(uuid,integer) to service_role;

revoke all on function public.hochu_question_answer_v249(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_question_answer_v249(uuid,text) to authenticated;

revoke all on function public.hochu_question_ask_v249(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_question_ask_v249(uuid,text) to authenticated;

revoke all on function public.hochu_question_hide_v249(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_question_hide_v249(uuid) to authenticated;

revoke all on function public.hochu_question_report_v249(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_question_report_v249(uuid,text,text) to authenticated;

revoke all on function public.hochu_question_reports_v249(text,integer) from public, anon, authenticated, service_role;
grant execute on function public.hochu_question_reports_v249(text,integer) to authenticated;

revoke all on function public.hochu_question_review_v249(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_question_review_v249(uuid,text) to authenticated;

revoke all on function public.hochu_questions_v249(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_questions_v249(uuid) to anon;
grant execute on function public.hochu_questions_v249(uuid) to authenticated;

revoke all on function public.hochu_rate_guard_v15() from public, anon, authenticated, service_role;
grant execute on function public.hochu_rate_guard_v15() to service_role;

revoke all on function public.hochu_request_clock_v248() from public, anon, authenticated, service_role;
grant execute on function public.hochu_request_clock_v248() to anon;
grant execute on function public.hochu_request_clock_v248() to authenticated;

revoke all on function public.hochu_request_edit_v240(uuid,bigint,text,text,text,text,numeric,text[]) from public, anon, authenticated, service_role;
grant execute on function public.hochu_request_edit_v240(uuid,bigint,text,text,text,text,numeric,text[]) to authenticated;

revoke all on function public.hochu_request_renew_v248(uuid,integer,bigint) from public, anon, authenticated, service_role;
grant execute on function public.hochu_request_renew_v248(uuid,integer,bigint) to authenticated;

revoke all on function public.hochu_request_set_status_v220(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_request_set_status_v220(uuid,text) to authenticated;

revoke all on function public.hochu_review_seller_v8(uuid,integer,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_review_seller_v8(uuid,integer,text) to authenticated;
grant execute on function public.hochu_review_seller_v8(uuid,integer,text) to service_role;

revoke all on function public.hochu_revoke_on_profile_type_v182() from public, anon, authenticated, service_role;
grant execute on function public.hochu_revoke_on_profile_type_v182() to service_role;

revoke all on function public.hochu_saved_search_results_v242(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_saved_search_results_v242(uuid) to authenticated;

revoke all on function public.hochu_saved_sellers_v247() from public, anon, authenticated, service_role;
grant execute on function public.hochu_saved_sellers_v247() to authenticated;

revoke all on function public.hochu_select_offer_v8(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_select_offer_v8(uuid) to authenticated;
grant execute on function public.hochu_select_offer_v8(uuid) to service_role;

revoke all on function public.hochu_seller_reputation_v18(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_seller_reputation_v18(uuid) to anon;
grant execute on function public.hochu_seller_reputation_v18(uuid) to authenticated;
grant execute on function public.hochu_seller_reputation_v18(uuid) to service_role;

revoke all on function public.hochu_service_v30(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_service_v30(text,jsonb) to authenticated;

revoke all on function public.hochu_shop_v26(text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_shop_v26(text,text,jsonb) to anon;
grant execute on function public.hochu_shop_v26(text,text,jsonb) to authenticated;

revoke all on function public.hochu_social_v27(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_social_v27(text,jsonb) to anon;
grant execute on function public.hochu_social_v27(text,jsonb) to authenticated;

revoke all on function public.hochu_tariff_v35(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_tariff_v35(text,jsonb) to authenticated;

revoke all on function public.hochu_tools_v41(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_tools_v41(text,jsonb) to authenticated;

revoke all on function public.hochu_trade_v55(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_trade_v55(text,jsonb) to authenticated;

revoke all on function public.hochu_validate_report_v10() from public, anon, authenticated, service_role;
grant execute on function public.hochu_validate_report_v10() to service_role;

revoke all on function public.hochu_verification_admin_list_v183(text,text,integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.hochu_verification_admin_list_v183(text,text,integer,integer) to authenticated;
grant execute on function public.hochu_verification_admin_list_v183(text,text,integer,integer) to service_role;

revoke all on function public.hochu_verification_history_v182(uuid) from public, anon, authenticated, service_role;
grant execute on function public.hochu_verification_history_v182(uuid) to authenticated;
grant execute on function public.hochu_verification_history_v182(uuid) to service_role;

revoke all on function public.hochu_verification_mine_v181() from public, anon, authenticated, service_role;
grant execute on function public.hochu_verification_mine_v181() to authenticated;
grant execute on function public.hochu_verification_mine_v181() to service_role;

revoke all on function public.hochu_verification_queue_v181() from public, anon, authenticated, service_role;
grant execute on function public.hochu_verification_queue_v181() to authenticated;
grant execute on function public.hochu_verification_queue_v181() to service_role;

revoke all on function public.hochu_verification_review_v181(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_verification_review_v181(uuid,text,text) to authenticated;
grant execute on function public.hochu_verification_review_v181(uuid,text,text) to service_role;

revoke all on function public.hochu_verification_submit_v181(text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.hochu_verification_submit_v181(text,text,text,text) to authenticated;
grant execute on function public.hochu_verification_submit_v181(text,text,text,text) to service_role;

revoke all on function public.hochu_workspace_v25(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hochu_workspace_v25(text,jsonb) to anon;
grant execute on function public.hochu_workspace_v25(text,jsonb) to authenticated;


-- ============================================================================
-- Права по умолчанию для новых объектов (5)
-- ============================================================================

-- В рабочем проекте новые объекты, созданные ролью postgres в схеме public, не получают
-- автоматически права чтения и записи для anon, authenticated и service_role.
alter default privileges for role postgres in schema public revoke select, insert, update, delete on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke select, usage on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated, service_role;


-- ============================================================================
-- Хранилище: бакеты (8)
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('hochu-avatars', 'hochu-avatars', 't', '3145728', '{image/jpeg,image/png,image/webp}') on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('hochu-chat-files-v30', 'hochu-chat-files-v30', 'f', '10485760', '{image/jpeg,image/png,image/webp,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/zip}') on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('hochu-crowd-images-v43', 'hochu-crowd-images-v43', 'f', '5242880', '{image/jpeg,image/png,image/webp}') on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('hochu-deal-evidence-v26', 'hochu-deal-evidence-v26', 'f', '5242880', '{image/jpeg,image/png,image/webp,application/pdf}') on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('hochu-offer-images', 'hochu-offer-images', 'f', '5242880', '{image/jpeg,image/png,image/webp}') on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('hochu-request-images', 'hochu-request-images', 'f', '5242880', '{image/jpeg,image/png,image/webp}') on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('hochu-social-v27', 'hochu-social-v27', 'f', '20971520', '{image/jpeg,image/png,image/webp,video/mp4,video/webm}') on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('hochu-voice-v55', 'hochu-voice-v55', 'f', '10485760', '{audio/webm,audio/ogg,audio/mp4}') on conflict (id) do nothing;


-- ============================================================================
-- Realtime (3)
-- ============================================================================

alter publication supabase_realtime add table public.gimi_population_v57;
alter publication supabase_realtime add table public.hochu_crowd_bids_v200;
alter publication supabase_realtime add table public.hochu_crowd_members_v200;


-- ============================================================================
-- Задачи по расписанию (pg_cron) (10)
-- ============================================================================

select cron.schedule('hochu-crowd-expire-v215', '* * * * *', 'SELECT public.hochu_crowd_expire_batch_v215();');
select cron.schedule('hochu-auction-notifications-v246', '* * * * *', 'select hochu_auction_private.process_end_notices();');
select cron.schedule('hochu-request-expiry-v248', '* * * * *', 'select hochu_lifetime_private.expire_due();');
select cron.schedule('hochu-social-business-v27', '*/5 * * * *', 'select hochu_social_private.tick();');
select cron.schedule('hochu-account-deletion-v31', '* * * * *', 'select net.http_post(url:=''https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/hochu-delete-account-v31'',headers:=''{"Content-Type":"application/json"}''::jsonb,body:=''{"op":"tick"}''::jsonb);');
select cron.schedule('hochu-deletion-receipts-v31', '23 3 * * *', 'delete from hochu_deletion_private.jobs where stage=''done'' and finished_at<now()-interval ''30 days'';');
select cron.schedule('hochu-deal-schedule-v32', '*/5 * * * *', 'select hochu_guidance_private.remind();');
select cron.schedule('hochu-calls-clean-v38', '* * * * *', 'select hochu_calls_private.clean();');
select cron.schedule('gimi-stalled-deals-v59', '*/30 * * * *', 'select gimi_journey_private.remind();');
select cron.schedule('gimi-launch-clean-v62', '17 * * * *', 'select gimi_launch_private.clean()');

