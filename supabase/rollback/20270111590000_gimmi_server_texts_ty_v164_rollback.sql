-- Откат ГИММИ 164.3.44: вернуть прежние определения функций (с обращением на «вы») из резервной таблицы.
do $$
declare r record;
begin
  if pg_catalog.to_regclass('gimmi_core.texts_ty_backup') is null then return; end if;
  for r in select fn, def from gimmi_core.texts_ty_backup loop
    if pg_catalog.to_regprocedure(r.fn) is not null then execute r.def; end if;
  end loop;
end $$;
drop table if exists gimmi_core.texts_ty_backup;
