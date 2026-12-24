-- Восстановление исходных определений. Не возвращать старый SEO-генератор в работу
-- до проверки новых отказов. Историю решений не удаляем.
alter table gimmi_v157_private.publicity alter column seo set default true;
insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required) values
  ('terms', 'Пользовательское соглашение', '2026-12-19', '6cebb7e0cd4feb53a1f753b7be1023f6b7d833363411cde1ef3306a1942b03f6', true),
  ('rules', 'Правила площадки', '2026-12-20', '2a6f63a0e92ed257f6e20678657e51bf2a5761d9f262ab2fc9d7fd528d44673c', true),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-17', '4be4f4e6ca309317f5103d6004ce16acbcbb5c5aabc83bf2d6c2ac177aa81034', true),
  ('privacy', 'Политика обработки персональных данных', '2026-12-19', '4daa9591c3a872ce1d6835010dda8bb376966b1b4df63cbc7ce2016c03814d95', true),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-17', '4be4f4e6ca309317f5103d6004ce16acbcbb5c5aabc83bf2d6c2ac177aa81034', false)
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
      perform gimmi_v157_private.record_consents(new.id, v_docs || array['rules', 'privacy'], v ->> 'source', null);
    end if;
  exception when others then
    raise warning 'gimmi signup consent: %', sqlerrm;
  end;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.gimmi_publicity_set_v157(p_photo_guests boolean, p_seo boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if p_photo_guests is null or p_seo is null then raise exception 'Нужны оба значения' using errcode = '22023'; end if;
  insert into gimmi_v157_private.publicity as p (user_id, photo_guests, seo) values (v, p_photo_guests, p_seo)
  on conflict (user_id) do update set photo_guests = excluded.photo_guests, seo = excluded.seo, updated_at = now();
  -- Каждое изменение — запись в журнале: что разрешено, что запрещено, когда.
  perform gimmi_v157_private.record_consents(v, array['publicity'], 'profile',
    pg_catalog.jsonb_build_object('фото профиля гостям', p_photo_guests, 'желания на страницах для поисковиков', p_seo));
  return public.gimmi_publicity_v157();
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
  select p.photo_guests, p.seo, p.updated_at into r from gimmi_v157_private.publicity p where p.user_id = v;
  return pg_catalog.jsonb_build_object('photo_guests', coalesce(r.photo_guests, false), 'seo', coalesce(r.seo, true), 'updated_at', r.updated_at);
end $function$;
CREATE OR REPLACE FUNCTION public.gimmi_seo_hidden_v157()
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(pg_catalog.array_agg(q.id), '{}'::uuid[])
  from public.requests q join gimmi_v157_private.publicity p on p.user_id = q.buyer_id
  where p.seo = false and q.status = 'open';
$function$;
drop function if exists public.gimmi_publicity_save(boolean,boolean,date);
