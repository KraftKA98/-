-- Откат 20270129100400_gimmi_consent_pause.sql. Желания, поставленные на паузу отзывом согласия, остаются на паузе (на виду
-- у гостей не появятся); список «отозвали согласие» удаляется, сами записи отзыва — в журнале согласий.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('gimmi_market.resume_author(uuid,boolean)', '; v_off boolean := gimmi_v157_private.gimmi_consent_off(p_user);', ';');
select pg_temp.back('gimmi_market.resume_author(uuid,boolean)', 'r.buyer_id = p_user and not v_off', 'r.buyer_id = p_user');
select pg_temp.back('gimmi_v157_private.record_consents(uuid,text[],text,jsonb,text)',
  E'  if v_n > 0 and p_kind = ''accepted'' and ''consent'' = any (coalesce(p_docs, ''{}''::text[])) then\n    perform gimmi_v157_private.gimmi_consent_back(p_user);  -- п. 791: согласие принято снова — желания возвращаются\n  end if;\n', '');
select pg_temp.back('public.gimmi_consent_revoke()', E'    perform gimmi_v157_private.gimmi_consent_stop(v);  -- п. 791: открытые желания — на паузу, владельцу — срок\n', '');
select pg_temp.back('public.gimmi_consent_revoke()',
  'Его желания на паузе. Реши, что делать с данными, до '' || to_char((now() + interval ''30 days'') at time zone ''Europe/Moscow'', ''DD.MM.YYYY'') || ''.',
  'Проверь основания обработки в течение 30 дней.');
delete from gimmi_ops_v151.tasks where name = 'gimmi-consent-remind';
drop function gimmi_v157_private.gimmi_consent_remind();
drop function public.gimmi_consent_cases(uuid, text);
drop function gimmi_v157_private.gimmi_consent_back(uuid);
drop function gimmi_v157_private.gimmi_consent_stop(uuid);
drop function gimmi_v157_private.gimmi_consent_off(uuid);
drop table gimmi_v157_private.revoke_cases;
