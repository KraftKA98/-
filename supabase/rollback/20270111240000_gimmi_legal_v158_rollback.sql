-- Откат 20270111240000_gimmi_legal_v158.sql.
-- Архив gimmi_v158_private.legal_archive не удаляется: в нём могут быть доказательства согласий удалённых аккаунтов.
-- Снимаются только триггеры, задача очистки и отметка never; редакции документов возвращаются к 17.12.2026.
insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required) values
  ('terms', 'Пользовательское соглашение', '2026-12-17', '630af6b37f6c853082333fe1d4dd705a97051dbf33798b4378891e396eae3094', true),
  ('rules', 'Правила площадки', '2026-12-17', 'd666202dce55ebfbb7da9a8131a37aa1938778ca0ada4ea740313942f6985de7', true),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-17', '4be4f4e6ca309317f5103d6004ce16acbcbb5c5aabc83bf2d6c2ac177aa81034', true),
  ('privacy', 'Политика обработки персональных данных', '2026-12-17', 'c55b92651db06d270b6c122d2cc939bfddbce109e37b7c060df02ac56ebfdc4c', true),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-17', '4be4f4e6ca309317f5103d6004ce16acbcbb5c5aabc83bf2d6c2ac177aa81034', false)
on conflict (doc) do update set title = excluded.title, revision = excluded.revision, sha256 = excluded.sha256,
  required = excluded.required, updated_at = now();

drop trigger if exists zz_gimmi_archive_v158 on gimmi_v157_private.consents;
drop trigger if exists zz_gimmi_archive_v158 on gimi_meet_private.consents;
drop trigger if exists zz_gimmi_archive_v158 on hochu_guidance_private.tariff_orders;
delete from gimmi_ops_v151.tasks where name = 'legal-archive-clean-v158';
drop function if exists gimmi_v158_private.archive_consent();
drop function if exists gimmi_v158_private.archive_order();
drop function if exists gimmi_v158_private.archive_clean();

CREATE OR REPLACE FUNCTION public.gimmi_consent_status_v157()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  return pg_catalog.jsonb_build_object(
    'pending', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('doc', r.doc, 'title', r.title, 'revision', r.revision) order by r.doc)
      from gimmi_v157_private.doc_revisions r
      where r.required and not exists (select 1 from gimmi_v157_private.consents c
        where c.user_id = v and c.doc = r.doc and c.revision = r.revision and c.revoked_at is null)), '[]'::jsonb),
    'accepted', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('doc', c.doc, 'revision', c.revision, 'accepted_at', c.accepted_at, 'source', c.source) order by c.accepted_at desc)
      from (select * from gimmi_v157_private.consents c where c.user_id = v and c.revoked_at is null order by c.accepted_at desc limit 50) c), '[]'::jsonb));
end $function$;
