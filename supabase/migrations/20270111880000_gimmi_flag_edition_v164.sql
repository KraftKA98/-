-- ГИММИ 164.3.90 (аудит, п. 201): функция, о которой документы ещё молчат, не включается и по ошибке.
-- Признак needs_edition снимает миграция новой редакции документов — так же, как у сроков хранения (20270111830000).
-- Откат: supabase/rollback/20270111880000_gimmi_flag_edition_v164_rollback.sql
alter table gimmi_v156_private.flags add column needs_edition boolean not null default false;
comment on column gimmi_v156_private.flags.needs_edition is 'Включить можно только после новой редакции документов, где названа эта функция';
update gimmi_v156_private.flags set needs_edition = true where key in ('moderate_items', 'seller_pro_sale') and not enabled;

do $patch$
declare
  v text := pg_get_functiondef('public.gimmi_flags_admin_v156(text,jsonb)'::regprocedure);
  a constant text := $a$'enabled', x.enabled, 'description', x.description,$a$;
  b constant text := $a$  if f.enabled = v_on then return jsonb_build_object('ok', true, 'enabled', v_on, 'changed', false); end if;$a$;
begin
  if position(a in v) = 0 or position(b in v) = 0 then raise exception 'Не найдено место правки: public.gimmi_flags_admin_v156'; end if;
  v := replace(v, a, $b$'enabled', x.enabled, 'needs_edition', x.needs_edition, 'description', x.description,$b$);
  execute replace(v, b, b || $b$
  if v_on and f.needs_edition then
    raise exception 'Сначала новая редакция документов: в ней должно быть сказано об этой функции' using errcode = '55000';
  end if;$b$);
end $patch$;
