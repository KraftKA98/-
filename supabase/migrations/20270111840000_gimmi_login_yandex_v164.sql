-- ГИММИ 164.3.88 (аудит, п. 251): журнал согласий знает способ «Яндекс ID». Сам вход выключен: нет ключей и абзаца в Политике.
alter table gimmi_v157_private.consents drop constraint consents_source_check;
alter table gimmi_v157_private.consents add constraint consents_source_check
  check (source in ('email', 'phone', 'vk', 'yandex', 'prompt', 'profile'));

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('gimmi_v157_private.record_consents(uuid,text[],text,jsonb,text)', '''vk'', ''prompt''', '''vk'', ''yandex'', ''prompt''');
select pg_temp.patch('public.gimmi_consent_accept_v157(text[],text)', '''vk'', ''prompt''', '''vk'', ''yandex'', ''prompt''');
select pg_temp.patch('public.gimi_data_export_v144()', 'when ''vk'' then ''отметка в форме входа через VK ID''', 'when ''vk'' then ''отметка в форме входа через VK ID'' when ''yandex'' then ''отметка в форме входа через Яндекс ID''');
