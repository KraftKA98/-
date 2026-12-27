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

-- Аудит 116, п. 729: разрешение на аналитику — в журнале; отказ и отзыв согласия удаляют источник сразу и ставят дату отзыва.
begin;
do $$
declare u uuid := gen_random_uuid(); w uuid := gen_random_uuid(); x record; j jsonb;
begin
  insert into auth.users (id, email, created_at) values (u, 'an-u-' || u || '@example.test', now()), (w, 'an-w-' || w || '@example.test', now());
  perform gimmi_v157_private.record_consents(u, array['terms', 'rules', 'consent'], 'email', null);
  perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
  perform public.gimmi_utm_attach_v156('vk', null, null, null, now() - interval '1 hour', '2026-12-27', now() - interval '2 hours');
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  if (public.gimmi_utm_attach_v156('vk', 'cpc', 'zima', null, now() - interval '1 hour', '2026-12-27', now() - interval '2 hours') ->> 'saved')::boolean is not true then raise exception 'FAIL источник не сохранён'; end if;
  select * into x from gimmi_v157_private.consents where user_id = u and doc = 'analytics';
  if x.revision is distinct from date '2026-12-27' or x.source <> 'cookie' or x.kind <> 'accepted' or x.accepted_at <> now() - interval '2 hours' or x.revoked_at is not null then raise exception 'FAIL запись о разрешении: %', to_jsonb(x); end if;
  j := public.gimi_data_export_v144() #> '{Согласия,журнал документов}';
  if not jsonb_path_exists(j, '$[*] ? (@."документ" starts with "Разрешение на необязательную аналитику" && @."способ" == "выбор в настройках cookie")') then raise exception 'FAIL в выгрузке нет разрешения: %', j; end if;
  -- Отказ: источника нет, дата отзыва стоит; повтор ничего не меняет, чужое не тронуто.
  if not public.gimmi_analytics_revoke() then raise exception 'FAIL отказ не сработал'; end if;
  if exists (select 1 from gimmi_v156_private.user_sources where user_id = u) or not exists (select 1 from gimmi_v157_private.consents where user_id = u and doc = 'analytics' and revoked_at is not null) then raise exception 'FAIL источник после отказа'; end if;
  if public.gimmi_analytics_revoke() then raise exception 'FAIL повторный отказ что-то изменил'; end if;
  if exists (select 1 from gimmi_v157_private.consents where user_id = u and doc = 'consent' and revoked_at is not null) then raise exception 'FAIL отказ от аналитики отозвал общее согласие'; end if;
  -- Снова разрешил и отозвал согласие целиком
  perform public.gimmi_utm_attach_v156('vk', null, null, null, now() - interval '1 hour', '2026-12-27', now());
  perform public.gimmi_consent_revoke();
  if exists (select 1 from gimmi_v156_private.user_sources where user_id = u) or exists (select 1 from gimmi_v157_private.consents where user_id = u and doc = 'analytics' and revoked_at is null) then raise exception 'FAIL источник пережил отзыв согласия'; end if;
  if (select count(*) from gimmi_v157_private.consents where user_id = u and doc = 'analytics') <> 2 then raise exception 'FAIL журнал переписан'; end if;
  if not exists (select 1 from gimmi_v156_private.user_sources where user_id = w) or not exists (select 1 from gimmi_v157_private.consents where user_id = w and doc = 'analytics' and revoked_at is null) then raise exception 'FAIL задет другой человек'; end if;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform public.gimmi_analytics_revoke(); raise exception 'FAIL гость вызвал'; exception when insufficient_privilege then if sqlerrm <> 'Войди в аккаунт' then raise; end if; end;
  if has_function_privilege('anon', 'public.gimmi_analytics_revoke()', 'execute') or has_function_privilege('authenticated', 'gimmi_v157_private.gimmi_analytics_off(uuid)', 'execute') then raise exception 'FAIL лишние права'; end if;
  raise notice 'ok consent_revoke_v164: аналитика';
end $$;
rollback;
