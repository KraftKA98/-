-- ГИММИ 157.7 · CL2-UX-13: уведомления на «ты».
-- Тексты уведомлений собираются многими функциями разных версий. Вместо переписывания
-- каждой — триггер перед вставкой в public.notifications приводит известные фразы на «вы»
-- к общему голосу сайта. Уже доставленные уведомления не меняются.
create or replace function hochu_guidance_private.notice_voice_v157(p text)
returns text language sql immutable set search_path = '' as $$
  select case when p is null then null else
    regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    regexp_replace(regexp_replace(regexp_replace(regexp_replace(p,
      'по вашему желанию', 'по твоему желанию', 'g'),
      'Вы всё ещё ищете', 'Ты всё ещё ищешь', 'g'),
      'Подтвердите актуальность', 'Подтверди актуальность', 'g'),
      'Выберите продавца', 'Выбери продавца', 'g'),
      'выберите продавца', 'выбери продавца', 'g'),
      'Сравните', 'Сравни', 'g'),
      'сравните', 'сравни', 'g'),
      'Ваше предложение', 'Твоё предложение', 'g'),
      'ваше предложение', 'твоё предложение', 'g')
  end
$$;
revoke all on function hochu_guidance_private.notice_voice_v157(text) from public, anon, authenticated;

create or replace function hochu_guidance_private.notice_voice_trg_v157()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.title := hochu_guidance_private.notice_voice_v157(new.title);
  new.body := hochu_guidance_private.notice_voice_v157(new.body);
  return new;
end
$$;
revoke all on function hochu_guidance_private.notice_voice_trg_v157() from public, anon, authenticated;

drop trigger if exists notice_voice_v157 on public.notifications;
create trigger notice_voice_v157 before insert on public.notifications
  for each row execute function hochu_guidance_private.notice_voice_trg_v157();
