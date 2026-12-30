-- Restore the pre-publication metadata; never delete journal events.
insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required, accept_from, effective) values
  ('terms', 'Пользовательское соглашение', '2026-12-29', 'b7c616dbe27d2297c9e4821288a1bd89f64f59c342b96d69c790eee20d094f13', true, '2026-12-20', '2027-01-07'),
  ('rules', 'Правила площадки', '2026-12-20', '2a6f63a0e92ed257f6e20678657e51bf2a5761d9f262ab2fc9d7fd528d44673c', true, '2026-12-20', null),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-29', 'cc5edc14e6bf728860c1418ae11dc295973959ae078dd2e5f6cc70272c7ace12', true, '2026-12-29', '2027-01-07'),
  ('privacy', 'Политика обработки персональных данных', '2026-12-29', 'd3db7e632097bc0a5b69af8c7e561c13d490206a759646800b5375fa1afcb822', true, null, '2027-01-07'),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-20', '707d4d5152f6584941de74be120404718da588fce3ad77c27d2854d51e226dec', false, null, null),
  ('posting-rules', 'Правила размещения желаний и предложений', '2026-12-29', '81d6a8e8b4788b337d97c7b1677e7c889ddbba611fcbb06dcaaf7c9483f3ee6e', true, null, '2027-01-07'),
  ('prohibited', 'Запрещённый контент', '2026-12-29', '78481b8a871a61255d6d4e0cca6b83d5ebdbfc6e6bf34de602bfe86fa98df10c', true, null, '2027-01-07'),
  ('recommendations', 'Правила применения рекомендательных технологий', '2026-12-29', 'ba33c880574faf4ad6051486319a93e7e6eebda8bba2326aa93bb5530650e4e8', true, null, '2027-01-07'),
  ('paid', 'Проект оферты на платные инструменты ГИММИ', '2026-12-20', '6a6c009aafe7f3891affbe742e4fd525665e350f47bb8b032de0c98b6bcb3a3f', false, null, null)
on conflict (doc) do update set title = excluded.title, revision = excluded.revision, sha256 = excluded.sha256,
  required = excluded.required, accept_from = excluded.accept_from, effective = excluded.effective, updated_at = now();
drop function if exists gimmi_v157_private.publish_final_document_revisions();
