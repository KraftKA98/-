-- Stage the new edition without requesting acceptance before its pages are live.
-- Activate transactionally as the database owner only after the published version and document hashes are verified.
create or replace function gimmi_v157_private.publish_final_document_revisions()
returns void language plpgsql set search_path = '' as $function$
begin
  if (select count(*) from gimmi_v157_private.doc_revisions where doc in ('terms','rules','consent','privacy','publicity','posting-rules','prohibited','recommendations','paid')) <> 9 then raise exception 'Unexpected document metadata; verify current edition before activation'; end if;
  if exists (
    select 1 from gimmi_v157_private.doc_revisions r
    where r.doc in ('terms','rules','consent','privacy','publicity','posting-rules','prohibited','recommendations','paid')
    and not exists (select 1 from (values
  ('terms', 'Пользовательское соглашение', '2026-12-29', 'b7c616dbe27d2297c9e4821288a1bd89f64f59c342b96d69c790eee20d094f13', true, '2026-12-20', '2027-01-07'),
  ('rules', 'Правила площадки', '2026-12-20', '2a6f63a0e92ed257f6e20678657e51bf2a5761d9f262ab2fc9d7fd528d44673c', true, '2026-12-20', null),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-29', 'cc5edc14e6bf728860c1418ae11dc295973959ae078dd2e5f6cc70272c7ace12', true, '2026-12-29', '2027-01-07'),
  ('privacy', 'Политика обработки персональных данных', '2026-12-29', 'd3db7e632097bc0a5b69af8c7e561c13d490206a759646800b5375fa1afcb822', true, null, '2027-01-07'),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-20', '707d4d5152f6584941de74be120404718da588fce3ad77c27d2854d51e226dec', false, null, null),
  ('posting-rules', 'Правила размещения желаний и предложений', '2026-12-29', '81d6a8e8b4788b337d97c7b1677e7c889ddbba611fcbb06dcaaf7c9483f3ee6e', true, null, '2027-01-07'),
  ('prohibited', 'Запрещённый контент', '2026-12-29', '78481b8a871a61255d6d4e0cca6b83d5ebdbfc6e6bf34de602bfe86fa98df10c', true, null, '2027-01-07'),
  ('recommendations', 'Правила применения рекомендательных технологий', '2026-12-29', 'ba33c880574faf4ad6051486319a93e7e6eebda8bba2326aa93bb5530650e4e8', true, null, '2027-01-07'),
  ('paid', 'Проект оферты на платные инструменты ГИММИ', '2026-12-20', '6a6c009aafe7f3891affbe742e4fd525665e350f47bb8b032de0c98b6bcb3a3f', false, null, null)
    ) as p(doc,title,revision,sha256,required,accept_from,effective)
      where r.doc=p.doc and r.title=p.title and r.revision=p.revision::date and r.sha256=p.sha256
        and r.required=p.required and r.accept_from is not distinct from p.accept_from::date and r.effective is not distinct from p.effective::date)
    and not exists (select 1 from (values
  ('terms', 'Пользовательское соглашение', '2026-12-30', 'f056a208694bc1718b0c4514ef4e595a6e6053eed01e0420fae98d67d963386c', true, '2026-12-30', '2027-01-08'),
  ('rules', 'Правила площадки', '2026-12-20', '2a6f63a0e92ed257f6e20678657e51bf2a5761d9f262ab2fc9d7fd528d44673c', true, '2026-12-20', null),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-29', 'cc5edc14e6bf728860c1418ae11dc295973959ae078dd2e5f6cc70272c7ace12', true, '2026-12-29', '2027-01-07'),
  ('privacy', 'Политика обработки персональных данных', '2026-12-30', 'c77d388cb18c971dd862229eab97b9bc19ed77f763d349c7d3350d64de598034', true, null, '2027-01-08'),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-20', '707d4d5152f6584941de74be120404718da588fce3ad77c27d2854d51e226dec', false, null, null),
  ('posting-rules', 'Правила размещения желаний и предложений', '2026-12-30', '723c7fb73d7fa9a5cfea3f4ff265c650da9d73a9d15d3eb320d81fae93062478', true, null, '2027-01-08'),
  ('prohibited', 'Запрещённый контент', '2026-12-30', '96b3ab1d9e89e17272df50256ccb20b3da128fb5bbb4bd0a1f9847d0d75b65d5', true, null, '2027-01-08'),
  ('recommendations', 'Правила применения рекомендательных технологий', '2026-12-29', 'ba33c880574faf4ad6051486319a93e7e6eebda8bba2326aa93bb5530650e4e8', true, null, '2027-01-07'),
  ('paid', 'Проект оферты на платные инструменты ГИММИ', '2026-12-20', '6a6c009aafe7f3891affbe742e4fd525665e350f47bb8b032de0c98b6bcb3a3f', false, null, null)
    ) as p(doc,title,revision,sha256,required,accept_from,effective)
      where r.doc=p.doc and r.title=p.title and r.revision=p.revision::date and r.sha256=p.sha256
        and r.required=p.required and r.accept_from is not distinct from p.accept_from::date and r.effective is not distinct from p.effective::date)
  ) then raise exception 'Unexpected document revision; verify live publication before activation'; end if;
  insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required, accept_from, effective) values
  ('terms', 'Пользовательское соглашение', '2026-12-30', 'f056a208694bc1718b0c4514ef4e595a6e6053eed01e0420fae98d67d963386c', true, '2026-12-30', '2027-01-08'),
  ('rules', 'Правила площадки', '2026-12-20', '2a6f63a0e92ed257f6e20678657e51bf2a5761d9f262ab2fc9d7fd528d44673c', true, '2026-12-20', null),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-29', 'cc5edc14e6bf728860c1418ae11dc295973959ae078dd2e5f6cc70272c7ace12', true, '2026-12-29', '2027-01-07'),
  ('privacy', 'Политика обработки персональных данных', '2026-12-30', 'c77d388cb18c971dd862229eab97b9bc19ed77f763d349c7d3350d64de598034', true, null, '2027-01-08'),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-20', '707d4d5152f6584941de74be120404718da588fce3ad77c27d2854d51e226dec', false, null, null),
  ('posting-rules', 'Правила размещения желаний и предложений', '2026-12-30', '723c7fb73d7fa9a5cfea3f4ff265c650da9d73a9d15d3eb320d81fae93062478', true, null, '2027-01-08'),
  ('prohibited', 'Запрещённый контент', '2026-12-30', '96b3ab1d9e89e17272df50256ccb20b3da128fb5bbb4bd0a1f9847d0d75b65d5', true, null, '2027-01-08'),
  ('recommendations', 'Правила применения рекомендательных технологий', '2026-12-29', 'ba33c880574faf4ad6051486319a93e7e6eebda8bba2326aa93bb5530650e4e8', true, null, '2027-01-07'),
  ('paid', 'Проект оферты на платные инструменты ГИММИ', '2026-12-20', '6a6c009aafe7f3891affbe742e4fd525665e350f47bb8b032de0c98b6bcb3a3f', false, null, null)
on conflict (doc) do update set title = excluded.title, revision = excluded.revision, sha256 = excluded.sha256,
  required = excluded.required, accept_from = excluded.accept_from, effective = excluded.effective, updated_at = now();
end;
$function$;
revoke all on function gimmi_v157_private.publish_final_document_revisions() from public, anon, authenticated, service_role;
