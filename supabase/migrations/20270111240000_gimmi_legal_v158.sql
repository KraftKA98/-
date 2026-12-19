-- ГИММИ 158 (AUDIT-3, партия 6): юридические тексты и доказательства согласий.
--   AUDIT-003/051/112/114  новые редакции Соглашения, Правил и Политики от 19.12.2026 — в журнале редакций.
--   AUDIT-049  при удалении аккаунта согласия и оплаченные заказы тарифов переходят в обезличенный архив
--              (вместо user_id — необратимый идентификатор); аккаунт без единого согласия получает отметку never.
-- Откат: supabase/rollback/20270111240000_gimmi_legal_v158_rollback.sql.

-- ── Редакции документов (node scripts/consent-revisions-v157.mjs) ──
insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required) values
  ('terms', 'Пользовательское соглашение', '2026-12-19', '6cebb7e0cd4feb53a1f753b7be1023f6b7d833363411cde1ef3306a1942b03f6', true),
  ('rules', 'Правила площадки', '2026-12-19', 'f105b58e1030e70f18acae2d37a5426da729d74c833581028aaa64304602f7bf', true),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-17', '4be4f4e6ca309317f5103d6004ce16acbcbb5c5aabc83bf2d6c2ac177aa81034', true),
  ('privacy', 'Политика обработки персональных данных', '2026-12-19', 'c7978a929823da1b87117c4b1c4ccad094321b8de6e8d2b6d3aa92e326f1a9d9', true),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-17', '4be4f4e6ca309317f5103d6004ce16acbcbb5c5aabc83bf2d6c2ac177aa81034', false)
on conflict (doc) do update set title = excluded.title, revision = excluded.revision, sha256 = excluded.sha256,
  required = excluded.required, updated_at = now();
-- ── AUDIT-049: обезличенный архив ──
create schema if not exists gimmi_v158_private;
revoke all on schema gimmi_v158_private from public, anon, authenticated;

-- Соль для необратимого идентификатора: без неё uuid удалённого аккаунта можно было бы сверить перебором известных uuid.
create table if not exists gimmi_v158_private.archive_salt (
  id boolean primary key default true check (id),
  value text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));
insert into gimmi_v158_private.archive_salt (id) values (true) on conflict (id) do nothing;

create table if not exists gimmi_v158_private.legal_archive (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('consent', 'meet_consent', 'tariff_order')),
  subject text not null,                 -- sha256(соль || user_id): по нему нельзя восстановить аккаунт
  record jsonb not null,                 -- дата, редакция, хеш документа или сумма и статус заказа — без контактов
  archived_at timestamptz not null default now(),
  keep_until timestamptz not null);
create index if not exists legal_archive_keep_v158 on gimmi_v158_private.legal_archive (keep_until);
alter table gimmi_v158_private.legal_archive enable row level security;
revoke all on gimmi_v158_private.legal_archive, gimmi_v158_private.archive_salt from public, anon, authenticated;
alter table gimmi_v158_private.archive_salt enable row level security;

create or replace function gimmi_v158_private.subject(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select encode(pg_catalog.sha256(convert_to((select s.value from gimmi_v158_private.archive_salt s) || p_user::text, 'UTF8')), 'hex')
$$;
revoke all on function gimmi_v158_private.subject(uuid) from public, anon, authenticated;

-- Согласие: срок исковой давности — 3 года (ст. 196 ГК РФ).
create or replace function gimmi_v158_private.archive_consent()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into gimmi_v158_private.legal_archive (kind, subject, record, keep_until)
  values (case tg_table_name when 'consents' then case tg_table_schema when 'gimi_meet_private' then 'meet_consent' else 'consent' end end,
          gimmi_v158_private.subject(old.user_id), to_jsonb(old) - 'user_id', now() + interval '3 years');
  return old;
end $$;
revoke all on function gimmi_v158_private.archive_consent() from public, anon, authenticated;
drop trigger if exists zz_gimmi_archive_v158 on gimmi_v157_private.consents;
create trigger zz_gimmi_archive_v158 before delete on gimmi_v157_private.consents
  for each row execute function gimmi_v158_private.archive_consent();
drop trigger if exists zz_gimmi_archive_v158 on gimi_meet_private.consents;
create trigger zz_gimmi_archive_v158 before delete on gimi_meet_private.consents
  for each row execute function gimmi_v158_private.archive_consent();

-- Оплаченный заказ: первичные учётные документы хранятся 5 лет (ст. 29 Закона № 402-ФЗ). Неоплаченные черновики не архивируются.
create or replace function gimmi_v158_private.archive_order()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.paid_at is not null or old.status in ('paid', 'fulfilled', 'refunded', 'partially_refunded') then
    insert into gimmi_v158_private.legal_archive (kind, subject, record, keep_until)
    values ('tariff_order', gimmi_v158_private.subject(old.user_id),
      jsonb_build_object('id', old.id, 'status', old.status, 'amount_minor', old.amount_minor, 'currency', old.currency,
        'refunded_minor', old.refunded_minor, 'items', old.items, 'terms', old.terms, 'provider_id', old.provider_id,
        'provider_test', old.provider_test, 'pay_method', old.pay_method_v144, 'created_at', old.created_at,
        'paid_at', old.paid_at, 'fulfilled_at', old.fulfilled_at),
      now() + interval '5 years');
  end if;
  return old;
end $$;
revoke all on function gimmi_v158_private.archive_order() from public, anon, authenticated;
drop trigger if exists zz_gimmi_archive_v158 on hochu_guidance_private.tariff_orders;
create trigger zz_gimmi_archive_v158 before delete on hochu_guidance_private.tariff_orders
  for each row execute function gimmi_v158_private.archive_order();

create or replace function gimmi_v158_private.archive_clean()
returns void language sql security definer set search_path = '' as $$
  delete from gimmi_v158_private.legal_archive where keep_until < now();
$$;
revoke all on function gimmi_v158_private.archive_clean() from public, anon, authenticated;
insert into gimmi_ops_v151.tasks (name, fn, every, priority, description)
values ('legal-archive-clean-v158', 'gimmi_v158_private.archive_clean()', interval '1 day', 90,
        'Удаление обезличенных записей согласий и заказов после срока хранения (AUDIT-049)')
on conflict (name) do update set fn = excluded.fn, every = excluded.every, enabled = true;

-- ── AUDIT-049: аккаунт без единого согласия — отметка never: сайт не предлагает «Напомнить позже» ──
CREATE OR REPLACE FUNCTION public.gimmi_consent_status_v157()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  return pg_catalog.jsonb_build_object(
    'pending', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('doc', r.doc, 'title', r.title, 'revision', r.revision) order by r.doc)
      from gimmi_v157_private.doc_revisions r
      where r.required and not exists (select 1 from gimmi_v157_private.consents c
        where c.user_id = v and c.doc = r.doc and c.revision = r.revision and c.revoked_at is null)), '[]'::jsonb),
    'never', not exists (select 1 from gimmi_v157_private.consents c where c.user_id = v and c.doc in ('terms', 'consent') and c.revoked_at is null),
    'accepted', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('doc', c.doc, 'revision', c.revision, 'accepted_at', c.accepted_at, 'source', c.source) order by c.accepted_at desc)
      from (select * from gimmi_v157_private.consents c where c.user_id = v and c.revoked_at is null order by c.accepted_at desc limit 50) c), '[]'::jsonb));
end $function$;
