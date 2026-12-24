-- Откат 20270111880000: переключатели снова включаются без проверки редакции документов.
do $patch$
declare v text := pg_get_functiondef('public.gimmi_flags_admin_v156(text,jsonb)'::regprocedure);
begin
  v := replace(v, $a$'needs_edition', x.needs_edition, $a$, '');
  execute replace(v, $a$
  if v_on and f.needs_edition then
    raise exception 'Сначала новая редакция документов: в ней должно быть сказано об этой функции' using errcode = '55000';
  end if;$a$, '');
end $patch$;
alter table gimmi_v156_private.flags drop column needs_edition;
