-- Откат 164.3.3 (п. 200): убрать причину «нет 18 лет». Если такие жалобы уже поданы, ограничение не возвращается —
-- сначала их нужно разобрать и решить судьбу строк вручную.
do $rb$
begin
  if not exists (select 1 from public.hochu_reports where reason = 'underage') then
    alter table public.hochu_reports drop constraint if exists hochu_reports_reason_check;
    alter table public.hochu_reports add constraint hochu_reports_reason_check
      check (reason = any (array['spam','fraud','prohibited','abuse','other','prepay','offsite']));
  end if;
end $rb$;
