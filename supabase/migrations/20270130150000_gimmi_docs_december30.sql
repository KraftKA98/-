-- 164.3.119: новая редакция документов (аудит 164.3.117, пп. 789–797, 799, 800; аудит 164.3.118, пп. 868–871, 874).
-- Опубликована 30 декабря 2026 г., действует с 7 января 2027 г. У соглашения и политики — только сообщение, у Согласия — новая отметка.
-- Применять ПОСЛЕ выкладки сайта: сообщение ведёт на новые тексты.
insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required, accept_from, effective) values
  ('terms', 'Пользовательское соглашение', '2026-12-30', '2d16bcda6cfbc59aae1937ac2dd08abcd6a639f43627bc3dfe5baec12f4d6399', true, '2026-12-20', '2027-01-07'),
  ('rules', 'Правила площадки', '2026-12-20', '2a6f63a0e92ed257f6e20678657e51bf2a5761d9f262ab2fc9d7fd528d44673c', true, '2026-12-20', null),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-30', 'cc5edc14e6bf728860c1418ae11dc295973959ae078dd2e5f6cc70272c7ace12', true, '2026-12-30', '2027-01-07'),
  ('privacy', 'Политика обработки персональных данных', '2026-12-30', 'b7052d1e9aed663458c78bbccb2ea87ade64804f447d9f78dec6a279737962f9', true, null, '2027-01-07'),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-20', '707d4d5152f6584941de74be120404718da588fce3ad77c27d2854d51e226dec', false, null, null)
on conflict (doc) do update set title = excluded.title, revision = excluded.revision, sha256 = excluded.sha256,
  required = excluded.required, accept_from = excluded.accept_from, effective = excluded.effective, updated_at = now();
