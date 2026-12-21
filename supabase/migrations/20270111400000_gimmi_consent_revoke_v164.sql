-- ГИММИ 164.3.1 (аудит, п. 199): отзыв согласия на обработку персональных данных кнопкой в профиле.
-- В журнале согласий ставится отметка отзыва (revoked_at) у согласия на обработку и на распространение,
-- публичный показ (фото гостям, страницы для поиска) выключается, владельцу и модераторам уходит уведомление —
-- чтобы оператор в срок (152-ФЗ, ст. 21, ч. 5) проверил, какую обработку нужно прекратить.
-- Аккаунт не удаляется: при следующем входе сайт снова попросит согласие (gimmi_consent_status_v157 → pending).
create or replace function public.gimmi_consent_revoke()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v uuid := auth.uid(); v_n integer;
begin
  if v is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  update gimmi_v157_private.consents set revoked_at = clock_timestamp()
   where user_id = v and doc in ('consent', 'publicity') and revoked_at is null;
  get diagnostics v_n = row_count;
  update gimmi_v157_private.publicity set photo_guests = false, seo = false, updated_at = now() where user_id = v;
  if v_n > 0 then
    insert into public.notifications (recipient_id, title, body)
    select s.user_id, 'Отзыв согласия на обработку данных',
           'Пользователь отозвал согласие. Запись — в журнале согласий (отметка отзыва). Проверь основания обработки в течение 30 дней.'
      from (select user_id from public.hochu_owners union select user_id from public.hochu_admins) s
     where s.user_id <> v;
  end if;
  return v_n;
end $$;
revoke all on function public.gimmi_consent_revoke() from public, anon;
grant execute on function public.gimmi_consent_revoke() to authenticated;
