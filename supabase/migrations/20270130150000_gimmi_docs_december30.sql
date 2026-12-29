-- 164.3.119: новая редакция документов (аудит 164.3.117, пп. 789–797, 799, 800; аудит 164.3.118, пп. 868–871, 874).
-- Опубликована 30 декабря 2026 г., действует с 7 января 2027 г. У соглашения и политики — только сообщение, у Согласия — новая отметка.
-- Применять ПОСЛЕ выкладки сайта: сообщение ведёт на новые тексты.
insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required, accept_from, effective) values
  ('terms', 'Пользовательское соглашение', '2026-12-30', '1d6d3ee64f82870543d429af683a7a6c61284ec9d5b05372c36b98c444797f01', true, '2026-12-20', '2027-01-07'),
  ('rules', 'Правила площадки', '2026-12-20', '2a6f63a0e92ed257f6e20678657e51bf2a5761d9f262ab2fc9d7fd528d44673c', true, '2026-12-20', null),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-30', 'cc5edc14e6bf728860c1418ae11dc295973959ae078dd2e5f6cc70272c7ace12', true, '2026-12-30', '2027-01-07'),
  ('privacy', 'Политика обработки персональных данных', '2026-12-30', 'd3db7e632097bc0a5b69af8c7e561c13d490206a759646800b5375fa1afcb822', true, null, '2027-01-07'),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-20', '707d4d5152f6584941de74be120404718da588fce3ad77c27d2854d51e226dec', false, null, null)
on conflict (doc) do update set title = excluded.title, revision = excluded.revision, sha256 = excluded.sha256,
  required = excluded.required, accept_from = excluded.accept_from, effective = excluded.effective, updated_at = now();
