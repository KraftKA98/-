-- Откат 20270111260000_gimmi_reports_v158. Жалобы, поданные из переписки, не удаляются:
-- прежние проверки типа и причины возвращаются как NOT VALID (новые строки остаются, новые такие жалобы запрещены).
drop function if exists public.gimmi_report_hide_close_v158(uuid, text);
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
end $function$;
alter table public.hochu_reports drop constraint if exists hochu_reports_target_type_check;
alter table public.hochu_reports add constraint hochu_reports_target_type_check
  check (target_type = any (array['request','seller'])) not valid;
alter table public.hochu_reports drop constraint if exists hochu_reports_reason_check;
alter table public.hochu_reports add constraint hochu_reports_reason_check
  check (reason = any (array['spam','fraud','prohibited','abuse','other'])) not valid;
drop index if exists public.hochu_reports_open_v158;
drop index if exists public.hochu_reports_reported_v158;
-- Поля reported_user_id и evidence остаются: в них могут быть сведения для уже открытых жалоб.
drop function if exists public.gimmi_moderation_inbox_v158();
