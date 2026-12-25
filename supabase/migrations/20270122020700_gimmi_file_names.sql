-- Новый аудит, п. 561: имя файла в чате и в заявке компании говорит правду о типе и не содержит невидимых знаков.
-- Было: имя сохранялось как прислал человек — «Счёт на оплату.exe» мог быть PDF, а знаки смены направления письма
-- меняли показ расширения (спрятанное «.exe»).
-- Стало: сервер сам ставит расширение по типу файла (тип известен по адресу загрузки) и убирает невидимые знаки:
--   при сохранении — в чате (file_send) и в файлах компании (gimi_corp_save_v145, gimi_corp_offer_save_v145);
--   при выдаче — чтобы уже отправленные файлы тоже показывались и скачивались с честным именем.
-- Данные в таблицах не переписываются. «Договор № 5.pdf» остаётся как есть, второго «.pdf» не появляется.
-- Откат: supabase/rollback/20270122020700_gimmi_file_names_rollback.sql

create function gimmi_core.file_name(p_name text, p_path text)
returns text language plpgsql immutable set search_path = '' as $function$
declare
  v_ext text := lower(coalesce(substring(p_path from '\.([A-Za-z0-9]{1,8})$'), ''));
  v text := coalesce(p_name, '');
  v_tail text;
  v_base text;
begin
  -- невидимые знаки: управляющие, нулевой ширины, смены направления письма, мягкий перенос, метка порядка байтов
  v := regexp_replace(v, '[\u0001-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]', '', 'g');
  v := regexp_replace(v, '[\u00A0\u2000-\u200A\u202F\u205F\u3000]', ' ', 'g'); -- необычные пробелы — в обычный
  v := regexp_replace(v, '[/\\<>"]', '', 'g');
  v := regexp_replace(btrim(regexp_replace(v, '\s+', ' ', 'g')), '[. ]+$', '');
  if v_ext = '' then return coalesce(nullif(left(v, 120), ''), 'файл'); end if;
  v_tail := substring(v from '\.([A-Za-z0-9]{1,8})$');
  if v_tail is null or v_tail !~ '[A-Za-z]' then
    v_base := v;                                           -- расширения нет: «Отчёт за 2024.12» → «Отчёт за 2024.12.pdf»
  else
    v_base := left(v, length(v) - length(v_tail) - 1);
    if lower(v_tail) = v_ext or (lower(v_tail) in ('jpg', 'jpeg') and v_ext in ('jpg', 'jpeg')) then
      v_ext := v_tail;                                     -- расширение верное: оставляем как написал человек
    elsif lower(v_base) ~ ('\.' || v_ext || '$') then
      v_ext := right(v_base, length(v_ext));               -- «Счёт.pdf.exe» → «Счёт.pdf», без второго «.pdf»
      v_base := left(v_base, length(v_base) - length(v_ext) - 1);
    end if;                                                -- иначе чужое расширение заменяется: «Счёт.exe» → «Счёт.pdf»
  end if;
  v_base := regexp_replace(left(v_base, 119 - length(v_ext)), '[. ]+$', '');
  return coalesce(nullif(v_base, ''), 'файл') || '.' || v_ext;
end $function$;
revoke all on function gimmi_core.file_name(text, text) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Чат: имя приводится к честному перед сохранением и при выдаче списка файлов.
select pg_temp.patch('hochu_service_private.api(text,jsonb)',
  $$if v_name is null or char_length(v_name) not between 1 and 120 or v_name~'[[:cntrl:]/\\]' then raise exception 'Некорректное имя файла';end if;$$,
  $$if v_name is null or v_name='' or v_name~'[/\\]' then raise exception 'Некорректное имя файла';end if;v_name:=gimmi_core.file_name(v_name,v_path); -- п. 561: расширение по типу, без невидимых знаков$$);
select pg_temp.patch('hochu_service_private.api(text,jsonb)',
  $$select f.message_id,f.path,f.name,f.mime,f.size from hochu_service_private.chat_files f$$,
  $$select f.message_id,f.path,gimmi_core.file_name(f.name,f.path) as name,f.mime,f.size from hochu_service_private.chat_files f$$);

-- Файлы компании: то же при сохранении заявки и коммерческого предложения…
select pg_temp.patch('public.gimi_corp_save_v145(uuid,jsonb)',
  $$'name', left(regexp_replace(coalesce(f ->> 'name', 'файл'), '[[:cntrl:]<>"]', '', 'g'), 120)$$,
  $$'name', gimmi_core.file_name(f ->> 'name', f ->> 'path')$$);
select pg_temp.patch('public.gimi_corp_offer_save_v145(uuid,jsonb)',
  $$'name', left(regexp_replace(coalesce(v_file ->> 'name', 'КП.pdf'), '[[:cntrl:]<>"]', '', 'g'), 120)$$,
  $$'name', gimmi_core.file_name(coalesce(v_file ->> 'name', 'КП'), v_file ->> 'path')$$);
-- …и при выдаче — для уже сохранённых.
select pg_temp.patch('public.gimi_corp_list_v145(uuid[])',
  $$'files', c.files,$$,
  $$'files', coalesce((select jsonb_agg(jsonb_build_object('path', x.f ->> 'path', 'name', gimmi_core.file_name(x.f ->> 'name', x.f ->> 'path')) order by x.n) from jsonb_array_elements(c.files) with ordinality x(f, n)), '[]'::jsonb),$$);
select pg_temp.patch('public.gimi_corp_offers_v145(uuid)',
  $$'file', c.file)$$,
  $$'file', case when c.file ? 'path' then jsonb_build_object('path', c.file ->> 'path', 'name', gimmi_core.file_name(c.file ->> 'name', c.file ->> 'path')) else c.file end)$$);
