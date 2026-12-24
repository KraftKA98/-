-- Откат 20270111840000_gimmi_login_yandex_v164.sql (ГИММИ 164.3.88). Записи со способом «Яндекс ID» становятся «prompt».
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin execute replace(pg_get_functiondef(p_fn), p_from, p_to); end $function$;
select pg_temp.patch('gimmi_v157_private.record_consents(uuid,text[],text,jsonb,text)', '''vk'', ''yandex'', ''prompt''', '''vk'', ''prompt''');
select pg_temp.patch('public.gimmi_consent_accept_v157(text[],text)', '''vk'', ''yandex'', ''prompt''', '''vk'', ''prompt''');
select pg_temp.patch('public.gimi_data_export_v144()', ' when ''yandex'' then ''отметка в форме входа через Яндекс ID''', '');
alter table gimmi_v157_private.consents drop constraint consents_source_check;
update gimmi_v157_private.consents set source = 'prompt' where source = 'yandex';
alter table gimmi_v157_private.consents add constraint consents_source_check
  check (source in ('email', 'phone', 'vk', 'prompt', 'profile'));
