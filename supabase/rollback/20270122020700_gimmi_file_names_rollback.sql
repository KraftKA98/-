-- Откат 20270122020700_gimmi_file_names.sql (новый аудит, п. 561): имя файла снова сохраняется и отдаётся как прислал человек.
-- Имена, уже сохранённые в честном виде, остаются такими.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('public.gimi_corp_offers_v145(uuid)',
  $$'file', case when c.file ? 'path' then jsonb_build_object('path', c.file ->> 'path', 'name', gimmi_core.file_name(c.file ->> 'name', c.file ->> 'path')) else c.file end)$$,
  $$'file', c.file)$$);
select pg_temp.patch('public.gimi_corp_list_v145(uuid[])',
  $$'files', coalesce((select jsonb_agg(jsonb_build_object('path', x.f ->> 'path', 'name', gimmi_core.file_name(x.f ->> 'name', x.f ->> 'path')) order by x.n) from jsonb_array_elements(c.files) with ordinality x(f, n)), '[]'::jsonb),$$,
  $$'files', c.files,$$);
select pg_temp.patch('public.gimi_corp_offer_save_v145(uuid,jsonb)',
  $$'name', gimmi_core.file_name(coalesce(v_file ->> 'name', 'КП'), v_file ->> 'path')$$,
  $$'name', left(regexp_replace(coalesce(v_file ->> 'name', 'КП.pdf'), '[[:cntrl:]<>"]', '', 'g'), 120)$$);
select pg_temp.patch('public.gimi_corp_save_v145(uuid,jsonb)',
  $$'name', gimmi_core.file_name(f ->> 'name', f ->> 'path')$$,
  $$'name', left(regexp_replace(coalesce(f ->> 'name', 'файл'), '[[:cntrl:]<>"]', '', 'g'), 120)$$);
select pg_temp.patch('hochu_service_private.api(text,jsonb)',
  $$select f.message_id,f.path,gimmi_core.file_name(f.name,f.path) as name,f.mime,f.size from hochu_service_private.chat_files f$$,
  $$select f.message_id,f.path,f.name,f.mime,f.size from hochu_service_private.chat_files f$$);
select pg_temp.patch('hochu_service_private.api(text,jsonb)',
  $$if v_name is null or v_name='' or v_name~'[/\\]' then raise exception 'Некорректное имя файла';end if;v_name:=gimmi_core.file_name(v_name,v_path); -- п. 561: расширение по типу, без невидимых знаков$$,
  $$if v_name is null or char_length(v_name) not between 1 and 120 or v_name~'[[:cntrl:]/\\]' then raise exception 'Некорректное имя файла';end if;$$);

drop function if exists gimmi_core.file_name(text, text);
