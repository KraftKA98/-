-- Заглушки окружения Supabase для тестовой среды на обычном PostgreSQL (CI и локальный стенд). К рабочему проекту не относится.
do $$ declare r text; begin foreach r in array array['anon','authenticated','service_role','supabase_admin','supabase_auth_admin','supabase_storage_admin','authenticator','dashboard_user','pgbouncer','supabase_realtime_admin','supabase_replication_admin','supabase_read_only_user','postgres'] loop
 if not exists(select 1 from pg_roles where rolname=r) then execute format('create role %I nologin',r); end if; end loop; end $$;
create schema if not exists extensions; create schema if not exists auth; create schema if not exists storage; create schema if not exists cron; create schema if not exists net; create schema if not exists vault; create schema if not exists realtime;
create extension if not exists "uuid-ossp" with schema extensions; create extension if not exists pg_trgm with schema extensions; create extension if not exists pgcrypto with schema extensions; create extension if not exists dblink with schema extensions;
-- search_path базы задаёт make-stand.sh
-- alter database gimmi_ci set search_path = "$user", public, extensions;
set search_path = public, extensions;
create table auth.users(instance_id uuid, id uuid primary key default gen_random_uuid(), aud text default 'authenticated', role text default 'authenticated', email text, encrypted_password text, email_confirmed_at timestamptz, invited_at timestamptz, confirmation_token text, confirmation_sent_at timestamptz, recovery_token text, recovery_sent_at timestamptz, email_change_token_new text, email_change text, email_change_sent_at timestamptz, last_sign_in_at timestamptz, raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}', is_super_admin boolean, created_at timestamptz default now(), updated_at timestamptz default now(), phone text, phone_confirmed_at timestamptz, phone_change text, phone_change_token text, phone_change_sent_at timestamptz, confirmed_at timestamptz, email_change_token_current text, email_change_confirm_status smallint, banned_until timestamptz, reauthentication_token text, reauthentication_sent_at timestamptz, is_sso_user boolean, deleted_at timestamptz, is_anonymous boolean);
create table auth.identities(provider_id text, user_id uuid, identity_data jsonb, provider text, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz, email text, id uuid primary key);
create table auth.mfa_factors(id uuid primary key, user_id uuid, friendly_name text, factor_type text, status text, created_at timestamptz, updated_at timestamptz, secret text, phone text, last_challenged_at timestamptz, web_authn_credential jsonb, web_authn_aaguid uuid, last_webauthn_challenge_data jsonb);
create table auth.sessions(id uuid primary key, user_id uuid, aal text, created_at timestamptz, not_after timestamptz, refreshed_at timestamp);
-- Как в Supabase: сначала устаревшая настройка request.jwt.claim.*, затем JSON request.jwt.claims
create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true),''), (nullif(current_setting('request.jwt.claims', true),'')::jsonb ->> 'sub'))::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true),''), (nullif(current_setting('request.jwt.claims', true),'')::jsonb ->> 'role'))::text $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb $$;
create function auth.email() returns text language sql stable as $$ select auth.jwt()->>'email' $$;
create table storage.buckets(id text primary key, name text, owner uuid, created_at timestamptz, updated_at timestamptz, public boolean, avif_autodetection boolean, file_size_limit bigint, allowed_mime_types text[], owner_id text, type text);
create table storage.objects(id uuid primary key, bucket_id text, name text, owner uuid, created_at timestamptz, updated_at timestamptz, last_accessed_at timestamptz, metadata jsonb, path_tokens text[], version text, owner_id text, user_metadata jsonb, level int);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
create function storage.filename(name text) returns text language sql immutable as $$ select (string_to_array(name,'/'))[array_length(string_to_array(name,'/'),1)] $$;
create function storage.extension(name text) returns text language sql immutable as $$ select reverse(split_part(reverse(name),'.',1)) $$;
create table cron.job(jobid bigint primary key, schedule text, command text, nodename text, nodeport int, database text, username text, active boolean, jobname text);
create function cron.schedule(text,text,text) returns bigint language sql as $$ select 0::bigint $$;
-- Как в настоящем pg_cron: у cron.schedule две перегрузки (без имени и с именем), поэтому to_regproc('cron.schedule') = NULL.
create function cron.schedule(text,text) returns bigint language sql as $$ select 0::bigint $$;
create function cron.unschedule(text) returns boolean language sql as $$ select true $$;
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ select 0::bigint $$;
create function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ select 0::bigint $$;
create table net._http_response(id bigint, status_code int, content text, created timestamptz);
create view vault.decrypted_secrets as select null::uuid id, null::text name, null::text decrypted_secret where false;
create table realtime.messages(id bigserial primary key, topic text, extension text, payload jsonb, event text, private boolean, inserted_at timestamptz default now());
alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as $$ select current_setting('realtime.topic', true) $$;
create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$ select $$;
create schema if not exists supabase_migrations; create table supabase_migrations.schema_migrations(version text primary key, statements text[], name text, created_by text, idempotency_key text, rollback text[]);

-- Mirror the hosted API roles for the auth.uid stub on this isolated stand.
grant usage on schema auth to anon, authenticated;
-- ГИММИ 156: как в Supabase — роли API имеют доступ к storage.objects, а что именно можно, решают политики RLS.
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
alter table storage.objects alter column id set default gen_random_uuid();
