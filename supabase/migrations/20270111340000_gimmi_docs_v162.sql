-- ГИММИ 162: новая редакция «Правил площадки» от 20.12.2026 — раздел 9 ссылается на отдельный документ
-- «Правила применения рекомендательных технологий» (recommendations.html). Только строка журнала редакций; схема не меняется.
insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required) values
  ('terms', 'Пользовательское соглашение', '2026-12-19', '6cebb7e0cd4feb53a1f753b7be1023f6b7d833363411cde1ef3306a1942b03f6', true),
  ('rules', 'Правила площадки', '2026-12-20', '2a6f63a0e92ed257f6e20678657e51bf2a5761d9f262ab2fc9d7fd528d44673c', true),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-17', '4be4f4e6ca309317f5103d6004ce16acbcbb5c5aabc83bf2d6c2ac177aa81034', true),
  ('privacy', 'Политика обработки персональных данных', '2026-12-19', '4daa9591c3a872ce1d6835010dda8bb376966b1b4df63cbc7ce2016c03814d95', true),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-17', '4be4f4e6ca309317f5103d6004ce16acbcbb5c5aabc83bf2d6c2ac177aa81034', false)
on conflict (doc) do update set title = excluded.title, revision = excluded.revision, sha256 = excluded.sha256,
  required = excluded.required, updated_at = now();
