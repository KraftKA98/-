-- 921 / 922. Human review for the new restricted categories; retention cleanup applies
-- only after the new privacy policy enters into force. No existing records are removed by this migration.
insert into gimmi_v151_safety.rules(code,scope,kind,severity,section,title,message,advice,pattern,builtin) values
('review_foreign_satellite','listing','satellite','review','surveillance','Иностранная спутниковая связь — проверить разрешение ГКРЧ',
 'В тексте может быть терминал иностранной спутниковой системы. Модератор проверит назначение и разрешение.',
 'Проверьте, для какой системы предназначен терминал и есть ли решение ГКРЧ о выделении полос в РФ. С 01.03.2027 запрещены предложения розничной продажи устройств, подпадающих под 210-ФЗ. Обычная спутниковая ТВ-антенна сама по себе не запрещена.',
 '(?:^|[^а-яa-z0-9])(?:star[ -]?link|стар[ -]?линк|(?:(?:иностранн|зарубежн)[а-я]* спутников[а-я]* (?:систем|связ)[а-я]*|(?:терминал|приемник|передатчик)[а-я]* (?:для )?(?:иностранн|зарубежн)[а-я]* спутников[а-я]*))[а-я]*(?:[^а-яa-z0-9]|$)',true),
('review_n2o','listing','drugs','review','drugs','Возможно закись азота — проверить назначение',
 'В тексте упоминается N2O. Модератор проверит законное назначение.',
 'Разрешённое применение в пищевой промышленности, медицине, промышленности или технике не запрещено. Пропаганда нецелевого применения и незаконный сбыт запрещены; с 01.09.2027 действует 463-ФЗ.',
 '(?:^|[^а-яa-z0-9])(?:n2o|n₂o|n2о)(?:[^а-яa-z0-9]|$)',true)
on conflict (code) do update set enabled=true;
insert into gimmi_v151_safety.samples(scope,expect,body) values
  ('listing','allow','Спутниковая тарелка Триколор'),
  ('listing','flag','Терминал Starlink'),
  ('listing','flag','Спутниковый терминал старлинк'),
  ('listing','flag','Баллон N2O')
on conflict (scope,body) do nothing;

create or replace function gimmi_moderation.cleanup_report_material()
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- The new retention term must be published before the daily worker applies it.
  if not exists (select 1 from gimmi_v157_private.doc_revisions r where r.doc='privacy'
    and r.revision > date '2026-12-29' and r.effective <= current_date) then return; end if;
  -- Row locks serialize decisions/reopening against cleanup. A bounded batch avoids long locks.
  with due as materialized (
    select r.id from public.hochu_reports r
    where r.status in ('resolved','dismissed') and r.reviewed_at < now() - interval '1 year'
      and (r.evidence is not null or exists(select 1 from gimmi_moderation.report_material m where m.report_id=r.id))
    order by r.reviewed_at, r.id limit 500 for update of r skip locked
  ), snapshots as (
    delete from gimmi_moderation.report_material m using due where m.report_id=due.id returning m.report_id
  )
  update public.hochu_reports r set evidence=null from due where r.id=due.id and r.evidence is not null;
end $$;
revoke all on function gimmi_moderation.cleanup_report_material() from public, anon, authenticated;
insert into gimmi_ops_v151.tasks(name,fn,every,priority)
values ('report_material_cleanup_v164','gimmi_moderation.cleanup_report_material()', interval '1 day', 80)
on conflict(name) do update set fn=excluded.fn,every=excluded.every,enabled=true;
