-- 918: informational document editions, never additional acceptance. Existing log retained.
set local lock_timeout = '2s';
alter table gimmi_v157_private.doc_revisions drop constraint doc_revisions_doc_check,
  add constraint doc_revisions_doc_check check (doc in ('terms', 'rules', 'consent', 'privacy', 'publicity', 'posting-rules', 'prohibited', 'recommendations', 'paid')) not valid;
alter table gimmi_v157_private.doc_revisions validate constraint doc_revisions_doc_check;
alter table gimmi_v157_private.consents drop constraint consents_doc_check,
  add constraint consents_doc_check check (doc in ('terms','rules','consent','privacy','publicity','analytics','posting-rules','prohibited','recommendations','paid')) not valid;
alter table gimmi_v157_private.consents validate constraint consents_doc_check;
-- Preserve later function patches (Yandex source, resumption after re-consent).
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n = 0 and strpos(v_def, p_to) > 0 then return; end if; -- reapply after non-destructive rollback
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $$;
select pg_temp.patch('gimmi_v157_private.record_consents(uuid,text[],text,jsonb,text)',
  'r.doc = ''privacy'' or p_kind = ''notified''',
  'r.doc in (''privacy'', ''posting-rules'', ''prohibited'', ''recommendations'', ''paid'') or p_kind = ''notified''');
-- Only the combined prompt has shown the additional documents. Registration via phone/VK/Yandex
-- must not falsely record that a person has seen those documents before the next login.
select pg_temp.patch('public.gimmi_consent_accept_v157(text[],text)',
  'where r.required), p_source, null, ''notified''',
  'where r.required and (p_source = ''prompt'' or r.doc in (''terms'', ''rules'', ''consent'', ''privacy''))), p_source, null, ''notified''');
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
