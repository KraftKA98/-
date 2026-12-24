-- ГИММИ 164.3.90 (аудит, п. 292): «Заполнить по фото» — название и приметы вещи со снимка как подсказка для желания.
-- База хранит только время обращений — для суточного предела. Снимок и ответ модели не сохраняются.
-- Откат: supabase/rollback/20270111910000_gimmi_photo_draft_v164_rollback.sql
insert into gimmi_v156_private.flags (key, enabled, needs_edition, description) values
  ('photo_draft', false, true, 'п. 292: «Заполнить по фото» в форме желания. Снимок без геометки уходит модели Яндекса; нужны ключ и имя модели в секретах функции gimmi-photo-draft')
on conflict (key) do nothing;

create schema gimmi_photo;
revoke all on schema gimmi_photo from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_photo', 'market', 'cascade', 'Желание по фото: счёт обращений за сутки')
on conflict (schema_name) do nothing;
create table gimmi_photo.calls (
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default clock_timestamp()
);
create index calls_user_idx on gimmi_photo.calls (user_id, at);
alter table gimmi_photo.calls enable row level security;
revoke all on gimmi_photo.calls from public, anon, authenticated;

-- Одно обращение из десяти за сутки. Вызывает функция gimmi-photo-draft от имени пользователя, до отправки снимка.
create function public.gimmi_photo_draft_claim()
returns integer language plpgsql security definer set search_path = '' as $function$
declare v_uid uuid := auth.uid(); v_n integer;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if not gimmi_v156_private.flag('photo_draft') then raise exception 'Заполнение по фото пока не подключено' using errcode = 'P0001'; end if;
  if exists (select 1 from public.hochu_suspensions s where s.user_id = v_uid) then raise exception 'Аккаунт ограничен' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('photo-draft:' || v_uid::text, 0));
  delete from gimmi_photo.calls where at < now() - interval '1 day';
  select count(*) into v_n from gimmi_photo.calls where user_id = v_uid;
  if v_n >= 10 then raise exception 'На сегодня хватит: по фото можно заполнить 10 желаний в сутки' using errcode = 'P0001'; end if;
  insert into gimmi_photo.calls (user_id) values (v_uid);
  return 9 - v_n;
end $function$;
revoke all on function public.gimmi_photo_draft_claim() from public, anon;
grant execute on function public.gimmi_photo_draft_claim() to authenticated;
