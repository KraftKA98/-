-- Откат 20270111270000_gimmi_newseller_v158: краткий ответ доверия снова без фактов нового продавца.
create or replace function gimmi_v151_trust.light(p jsonb)
 returns jsonb
 language sql
 immutable
 set search_path to ''
as $function$ select jsonb_build_object('level', p->'level', 'label', p->'label', 'score', p->'score') $function$;
update gimmi_v151_trust.cache set light = gimmi_v151_trust.light(full_data) where full_data is not null;
