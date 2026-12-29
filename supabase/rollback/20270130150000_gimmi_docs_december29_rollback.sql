-- Откат: прежние редакции документов (как в 20270126070200_gimmi_cookie_policy.sql).
insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required, accept_from, effective) values
  ('terms', 'Пользовательское соглашение', '2026-12-20', 'c6f3f792b728d922b41746f15e6d6f0c33967ed0134e4d2df9969223f9e008aa', true, '2026-12-20', '2026-12-28'),
  ('rules', 'Правила площадки', '2026-12-20', '2a6f63a0e92ed257f6e20678657e51bf2a5761d9f262ab2fc9d7fd528d44673c', true, '2026-12-20', null),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-20', 'a70c384981087b3a50abda5bad6082b52ef27bee5b6d47155d19ebb481083e4b', true, '2026-12-20', '2026-12-20'),
  ('privacy', 'Политика обработки персональных данных', '2026-12-27', 'd8162315cb307f432a8bd4a13c24399e3ce4b7643750208611dc8eaeb8b2172e', true, null, '2026-12-27'),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-20', '707d4d5152f6584941de74be120404718da588fce3ad77c27d2854d51e226dec', false, null, null)
on conflict (doc) do update set title = excluded.title, revision = excluded.revision, sha256 = excluded.sha256,
  required = excluded.required, accept_from = excluded.accept_from, effective = excluded.effective, updated_at = now();
