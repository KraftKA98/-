-- Аудит 116, п. 729. Разрешение на необязательную аналитику — в журнале согласий, отказ удаляет источник перехода сразу.
--   • источник сохраняется к аккаунту только вместе с редакцией и временем выбора в плашке cookie; в журнал идёт запись
--     «analytics» (152-ФЗ, ст. 9, ч. 3). Уже выложенный сайт этих сведений не передаёт: получает прежний ответ
--     {"saved": false} без ошибки, источник просто не сохраняется;
--   • gimmi_analytics_revoke() — вошедший сам нажал «Только необходимые»; «Отозвать согласие» делает то же на сервере.
-- Тексты документов не меняются: Политика (разд. 2 и 9) уже называет выбор добровольным.

set local lock_timeout = '2s';
alter table gimmi_v157_private.consents drop constraint consents_doc_check,
  add constraint consents_doc_check check (doc in ('terms', 'rules', 'consent', 'privacy', 'publicity', 'analytics')) not valid;
alter table gimmi_v157_private.consents drop constraint consents_source_check,
  add constraint consents_source_check check (source in ('email', 'phone', 'vk', 'yandex', 'prompt', 'profile', 'cookie')) not valid;
alter table gimmi_v157_private.consents validate constraint consents_doc_check;
alter table gimmi_v157_private.consents validate constraint consents_source_check;

-- Отказ: источника больше нет, в журнале стоит дата отзыва.
create or replace function gimmi_v157_private.gimmi_analytics_off(p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_was boolean;
begin
  delete from gimmi_v156_private.user_sources where user_id = p_user;
  v_was := found;
  update gimmi_v157_private.consents set revoked_at = clock_timestamp() where user_id = p_user and doc = 'analytics' and revoked_at is null;
  return v_was or found;
end $$;
comment on function gimmi_v157_private.gimmi_analytics_off(uuid) is 'Аудит 116, п. 729: удалить источник перехода и отметить отзыв разрешения на аналитику.';
revoke all on function gimmi_v157_private.gimmi_analytics_off(uuid) from public, anon, authenticated;

create or replace function public.gimmi_analytics_revoke()
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  return gimmi_v157_private.gimmi_analytics_off(auth.uid());
end $$;
comment on function public.gimmi_analytics_revoke() is 'Аудит 116, п. 729: вошедший отказался от необязательной аналитики — источник перехода удаляется сразу.';
revoke all on function public.gimmi_analytics_revoke() from public, anon;
grant execute on function public.gimmi_analytics_revoke() to authenticated, service_role;

-- Новые параметры — со значением по умолчанию: прежние вызовы проходят. Старая запись удаляется, чтобы не было двух функций с одним именем.
drop function if exists public.gimmi_utm_attach_v156(text, text, text, text, timestamptz);
create or replace function public.gimmi_utm_attach_v156(p_source text default null, p_medium text default null, p_campaign text default null, p_ref text default null,
  p_first_at timestamptz default null, p_choice_revision date default null, p_choice_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_me uuid := auth.uid(); s record; v_created timestamptz; v_first timestamptz; v_saved boolean; v_now date; v_sha text;
begin
  if v_me is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if not gimmi_v156_private.flag('utm_sources') then return jsonb_build_object('saved', false); end if;
  -- П. 729: без отметки о разрешении (редакция и время, не старше 180 дней — столько действует выбор) источник не храним.
  select r.revision, r.sha256 into v_now, v_sha from gimmi_v157_private.doc_revisions r where r.doc = 'privacy';
  if p_choice_revision is null or p_choice_at is null or p_choice_revision < date '2026-12-27' or p_choice_revision > v_now
     or p_choice_at < now() - interval '180 days' or p_choice_at > now() + interval '1 day' then
    return jsonb_build_object('saved', false, 'reason', 'choice');
  end if;
  select u.created_at into v_created from auth.users u where u.id = v_me;
  v_first := least(coalesce(p_first_at, now()), now());
  -- Источник относится к пользователю, только если первый визит был до регистрации (с запасом в сутки на часы устройства).
  -- Давний пользователь, впервые зашедший с нового устройства по метке, к источнику не относится.
  if v_created is null or v_created < v_first - interval '1 day' then return jsonb_build_object('saved', false); end if;
  select * into s from gimmi_v156_private.source_of(p_source, p_medium, p_campaign, p_ref);
  insert into gimmi_v156_private.user_sources (user_id, source, medium, campaign, ref_domain, first_visit_at)
  values (v_me, s.source, s.medium, s.campaign, s.ref_domain, v_first)
  on conflict (user_id) do nothing;
  v_saved := found;
  if v_saved then
    insert into gimmi_v157_private.consents (user_id, doc, revision, sha256, accepted_at, source, details)
    values (v_me, 'analytics', p_choice_revision, case when p_choice_revision = v_now then v_sha else '' end, least(p_choice_at, now()), 'cookie',
      jsonb_build_object('решение', 'Принять аналитику', 'записано', now()));
  end if;
  return jsonb_build_object('saved', v_saved);
end $function$;
revoke all on function public.gimmi_utm_attach_v156(text, text, text, text, timestamptz, date, timestamptz) from public, anon;
grant execute on function public.gimmi_utm_attach_v156(text, text, text, text, timestamptz, date, timestamptz) to authenticated;

-- Две правки одного места в телах с актуального состояния базы: соседние правки этих функций не затираются.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimmi_consent_revoke()',
  '  update gimmi_v157_private.publicity set photo_guests = false,',
  E'  perform gimmi_v157_private.gimmi_analytics_off(v);  -- п. 729: вместе с согласием уходит и источник перехода\n  update gimmi_v157_private.publicity set photo_guests = false,');
select pg_temp.patch('public.gimi_data_export_v144()', 'coalesce(dr.title, c.doc)',
  'coalesce(dr.title, case c.doc when ''analytics'' then ''Разрешение на необязательную аналитику (Политика, раздел 9)'' else c.doc end)');
select pg_temp.patch('public.gimi_data_export_v144()', 'when ''prompt'' then ''отметка в окне «Мы обновили документы»''',
  'when ''prompt'' then ''отметка в окне «Мы обновили документы»'' when ''cookie'' then ''выбор в настройках cookie''');
