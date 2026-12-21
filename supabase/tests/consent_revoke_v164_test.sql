-- ГИММИ 164.3.1 (аудит, п. 199): отзыв согласия ставит отметку в журнале, выключает публичный показ и снова требует согласие.
do $$
declare u uuid := gen_random_uuid(); a uuid := gen_random_uuid(); n integer; j jsonb;
begin
  insert into auth.users (id, email, created_at) values (u, 'cr-u-' || u || '@example.test', now()), (a, 'cr-a-' || a || '@example.test', now());
  insert into public.hochu_admins (user_id) values (a) on conflict do nothing;
  perform gimmi_v157_private.record_consents(u, array['terms', 'rules', 'consent', 'privacy', 'publicity'], 'email', null);
  insert into gimmi_v157_private.publicity (user_id, photo_guests, seo) values (u, true, true)
    on conflict (user_id) do update set photo_guests = true, seo = true;

  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  j := public.gimmi_consent_status_v157();
  if jsonb_path_exists(j, '$.pending[*] ? (@.doc == "consent")') then raise exception 'FAIL до отзыва согласие числится непринятым'; end if;

  n := public.gimmi_consent_revoke();
  if n < 1 then raise exception 'FAIL отметок отзыва: %', n; end if;
  if exists (select 1 from gimmi_v157_private.consents where user_id = u and doc in ('consent', 'publicity') and revoked_at is null) then
    raise exception 'FAIL осталось неотозванное согласие'; end if;
  if exists (select 1 from gimmi_v157_private.consents where user_id = u and doc = 'terms' and revoked_at is not null) then
    raise exception 'FAIL отозвано соглашение — оно не согласие на обработку'; end if;
  if exists (select 1 from gimmi_v157_private.publicity where user_id = u and (photo_guests or seo)) then raise exception 'FAIL публичный показ не выключен'; end if;
  j := public.gimmi_consent_status_v157();
  if not jsonb_path_exists(j, '$.pending[*] ? (@.doc == "consent")') then raise exception 'FAIL после отзыва сайт не просит согласие снова'; end if;
  if not exists (select 1 from public.notifications where recipient_id = a and title = 'Отзыв согласия на обработку данных') then
    raise exception 'FAIL модератор не получил уведомление'; end if;
  if public.gimmi_consent_revoke() <> 0 then raise exception 'FAIL повторный отзыв что-то изменил'; end if;
  if (select count(*) from public.notifications where recipient_id = a and title = 'Отзыв согласия на обработку данных') <> 1 then
    raise exception 'FAIL повторный отзыв прислал второе уведомление'; end if;

  if has_function_privilege('anon', 'public.gimmi_consent_revoke()', 'execute') then raise exception 'FAIL anon может вызвать'; end if;
  raise notice 'ok consent_revoke_v164';
end $$;
