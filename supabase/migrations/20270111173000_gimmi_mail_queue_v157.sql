-- ГИММИ 157.9 · CL2-BIZ-02 (часть 1, без почтового сервиса): очередь писем о предложениях.
-- Письмо покупателю — о первом предложении по желанию и затем не чаще одного в 3 часа по этому желанию
-- («По желанию «…» — 3 предложения, от 41 900 ₽»); письмо продавцу — когда покупатель выбрал его предложение.
-- В очереди только id получателя, тема и текст: адрес берётся при отправке. Отправки пока нет — почтовый сервис
-- подключает владелец (CL2-BIZ-03); до тех пор строки старше 14 дней удаляет диспетчер, чтобы очередь не росла.
-- Откат: supabase/rollback/20270111173000_gimmi_mail_queue_v157_rollback.sql

create schema if not exists gimmi_mail157_private;
revoke all on schema gimmi_mail157_private from public, anon, authenticated;

create table if not exists gimmi_mail157_private.outbox (
  id bigserial primary key,
  recipient uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('offers', 'chosen')),
  request_id uuid references public.requests(id) on delete cascade,
  subject text not null,
  body text not null,
  link text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  error text
);
create index if not exists outbox_recent_v157 on gimmi_mail157_private.outbox (recipient, request_id, kind, created_at desc);
comment on table gimmi_mail157_private.outbox is 'CL2-BIZ-02: письма к отправке. Адрес не хранится; отправка — после подключения почтового сервиса.';

create or replace function gimmi_mail157_private.on_offer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; v_n int; v_min numeric;
begin
  select q.id, q.buyer_id, q.title into r from public.requests q where q.id = new.request_id;
  if not found or r.buyer_id = new.seller_id then return null; end if;
  if exists (select 1 from gimmi_mail157_private.outbox o where o.recipient = r.buyer_id and o.request_id = r.id and o.kind = 'offers'
             and o.created_at > now() - interval '3 hours') then return null; end if;
  select count(*), min(o.price) into v_n, v_min from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id;
  insert into gimmi_mail157_private.outbox (recipient, kind, request_id, subject, body, link)
  values (r.buyer_id, 'offers', r.id,
    left('По желанию «' || r.title || '» — ' || v_n || case when v_n % 10 = 1 and v_n % 100 <> 11 then ' предложение' when v_n % 10 between 2 and 4 and v_n % 100 not between 12 and 14 then ' предложения' else ' предложений' end, 200),
    'Продавцы ответили на твоё желание «' || left(r.title, 120) || '». ' || case when v_min is not null then 'Цена — от ' || regexp_replace(trunc(v_min)::text, '(\d)(?=(\d{3})+$)', '\1 ', 'g') || ' ₽. ' else '' end || 'Сравни предложения и выбери лучшее.',
    'https://kraftka98.github.io/-/?wish=' || r.id || '&utm_source=email&utm_medium=offers');
  return null;
end $$;
revoke all on function gimmi_mail157_private.on_offer() from public, anon, authenticated;
drop trigger if exists zz_mail_offer_v157 on public.offers;
create trigger zz_mail_offer_v157 after insert on public.offers for each row execute function gimmi_mail157_private.on_offer();

create or replace function gimmi_mail157_private.on_deal() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_title text;
begin
  select q.title into v_title from public.requests q where q.id = new.request_id;
  insert into gimmi_mail157_private.outbox (recipient, kind, request_id, subject, body, link)
  values (new.seller_id, 'chosen', new.request_id, left('Покупатель выбрал твоё предложение: «' || coalesce(v_title, 'желание') || '»', 200),
    'Твоё предложение выбрали. Открой сделку, договорись о передаче и ответь покупателю в переписке.',
    'https://kraftka98.github.io/-/?wish=' || new.request_id || '&utm_source=email&utm_medium=chosen');
  return null;
end $$;
revoke all on function gimmi_mail157_private.on_deal() from public, anon, authenticated;
drop trigger if exists zz_mail_deal_v157 on public.deals;
create trigger zz_mail_deal_v157 after insert on public.deals for each row execute function gimmi_mail157_private.on_deal();

create or replace function gimmi_mail157_private.cleanup() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from gimmi_mail157_private.outbox where created_at < now() - interval '14 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function gimmi_mail157_private.cleanup() from public, anon, authenticated;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, description)
values ('gimmi-mail-cleanup-v157', 'gimmi_mail157_private.cleanup()', interval '1 day', 90, true, '2026-01-01 02:17:00+00',
        'CL2-BIZ-02: удалить из очереди писем строки старше 14 дней (пока почтовый сервис не подключён)')
on conflict (name) do nothing;
