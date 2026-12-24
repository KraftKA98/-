-- Версии публичных документов и отдельный выбор для поисковых страниц.
-- Не изменяем профили, публикации или ранее записанные решения при установке.
set local lock_timeout = '4s';
alter table gimmi_v157_private.publicity alter column seo set default false;
insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required) values
  ('terms', 'Пользовательское соглашение', '2026-12-20', 'c6f3f792b728d922b41746f15e6d6f0c33967ed0134e4d2df9969223f9e008aa', true),
  ('rules', 'Правила площадки', '2026-12-20', '2a6f63a0e92ed257f6e20678657e51bf2a5761d9f262ab2fc9d7fd528d44673c', true),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-20', 'a70c384981087b3a50abda5bad6082b52ef27bee5b6d47155d19ebb481083e4b', true),
  ('privacy', 'Политика обработки персональных данных', '2026-12-20', '65483580cacbd0fb47e0f96b4c4d009f8e0966b7235c531545343cf71fa7ce14', true),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-20', '707d4d5152f6584941de74be120404718da588fce3ad77c27d2854d51e226dec', false)
on conflict (doc) do update set title = excluded.title, revision = excluded.revision, sha256 = excluded.sha256,
  required = excluded.required, updated_at = now();
CREATE OR REPLACE FUNCTION gimmi_v157_private.signup_consent()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := new.raw_user_meta_data -> 'gimmi_consent'; v_docs text[];
begin
  if v is null or pg_catalog.jsonb_typeof(v -> 'docs') <> 'array' then return new; end if;
  begin
    select pg_catalog.array_agg(x) into v_docs from pg_catalog.jsonb_array_elements_text(v -> 'docs') x;
    -- Без обеих отметок (соглашение и согласие на обработку) запись не создаётся.
    if v_docs @> array['terms', 'consent'] then
      perform gimmi_v157_private.record_consents(new.id, pg_catalog.array_remove(v_docs, 'publicity') || array['rules', 'privacy'], v ->> 'source', null);
    end if;
  exception when others then
    raise warning 'gimmi signup consent: %', sqlerrm;
  end;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.gimmi_publicity_v157()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid := auth.uid(); r record;
begin
  if v is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  select p.photo_guests, p.seo and exists (select 1 from gimmi_v157_private.consents c where c.user_id=v and c.doc='publicity' and c.revoked_at is null and c.details->>'seo_opt_in'='true') as seo, p.updated_at into r from gimmi_v157_private.publicity p where p.user_id = v;
  return pg_catalog.jsonb_build_object('photo_guests', coalesce(r.photo_guests, false), 'seo', coalesce(r.seo, false), 'updated_at', r.updated_at);
end $function$;
CREATE OR REPLACE FUNCTION public.gimmi_publicity_save(p_photo_guests boolean, p_seo boolean, p_revision date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if p_photo_guests is null or p_seo is null then raise exception 'Нужны оба значения' using errcode = '22023'; end if;
  if not exists (select 1 from gimmi_v157_private.doc_revisions where doc='publicity' and revision=p_revision) then
    raise exception 'Редакция изменилась. Обновите страницу и проверьте условия.' using errcode='22023';
  end if;
  insert into gimmi_v157_private.publicity as p (user_id, photo_guests, seo) values (v, p_photo_guests, p_seo)
  on conflict (user_id) do update set photo_guests = excluded.photo_guests, seo = excluded.seo, updated_at = now();
  update gimmi_v157_private.consents set revoked_at=clock_timestamp()
    where user_id=v and doc='publicity' and revoked_at is null;
  -- Каждое изменение — запись в журнале: что разрешено, что запрещено, когда.
  perform gimmi_v157_private.record_consents(v, array['publicity'], 'profile',
    pg_catalog.jsonb_build_object('seo_opt_in', p_seo, 'решение', case when p_seo or p_photo_guests then 'выбор' else 'отказ' end, 'фото профиля гостям', p_photo_guests, 'желания на страницах для поисковиков', p_seo));
  if not (p_seo or p_photo_guests) then
    update gimmi_v157_private.consents set revoked_at=clock_timestamp()
      where user_id=v and doc='publicity' and revoked_at is null;
  end if;
  return public.gimmi_publicity_v157();
end $function$;

revoke all on function public.gimmi_publicity_save(boolean,boolean,date) from public, anon, authenticated;
grant execute on function public.gimmi_publicity_save(boolean,boolean,date) to authenticated;
-- Старые вкладки могли присылать заранее выбранное разрешение. Принимаем только отказ.
create or replace function public.gimmi_publicity_set_v157(p_photo_guests boolean,p_seo boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_photo_guests is false and p_seo is false then
    return public.gimmi_publicity_save(false,false,(select revision from gimmi_v157_private.doc_revisions where doc='publicity'));
  end if;
  raise exception 'Обновите страницу для подтверждения новых условий' using errcode='22023';
end $$;
CREATE OR REPLACE FUNCTION public.gimmi_seo_hidden_v157()
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(pg_catalog.array_agg(q.id), '{}'::uuid[])
  from public.requests q left join gimmi_v157_private.publicity p on p.user_id = q.buyer_id
  where q.status='open' and q.is_hidden=false and q.expired_at is null and (q.expires_at is null or q.expires_at>now())
    and (p.seo is not true or not exists (select 1 from gimmi_v157_private.consents c
      where c.user_id=q.buyer_id and c.doc='publicity' and c.revoked_at is null and c.details->>'seo_opt_in'='true'));
$function$;
