-- ГИММИ 157.7 (CL2-UX-13): уведомления на «ты».
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/voice_v157_test.sql
\set QUIET on
begin;
do $$ declare u uuid; t text; b text; begin
  select id into u from auth.users limit 1;
  if u is null then
    u := gen_random_uuid();
    insert into auth.users (id, email) values (u, 'voice157@example.test');
  end if;
  insert into public.notifications (recipient_id, title, body)
    values (u, 'Новое предложение по вашему желанию', 'Продавец предложил вариант. Сравните цену, доставку и условия.')
    returning title, body into t, b;
  if t <> 'Новое предложение по твоему желанию' or b <> 'Продавец предложил вариант. Сравни цену, доставку и условия.' then
    raise exception 'FAIL UX-13: уведомление не приведено к «ты»: % / %', t, b;
  end if;
  if hochu_guidance_private.notice_voice_v157('Вы всё ещё ищете «Диван»? Подтвердите актуальность') <> 'Ты всё ещё ищешь «Диван»? Подтверди актуальность' then
    raise exception 'FAIL UX-13: продление срока на «вы»';
  end if;
  if has_function_privilege('anon', 'hochu_guidance_private.notice_voice_trg_v157()', 'execute')
     or has_function_privilege('authenticated', 'hochu_guidance_private.notice_voice_v157(text)', 'execute') then
    raise exception 'FAIL UX-13: функции голоса доступны гостю или вошедшему';
  end if;
  raise notice 'ok  UX-13: уведомления на «ты», функции закрыты';
end $$;
rollback;
