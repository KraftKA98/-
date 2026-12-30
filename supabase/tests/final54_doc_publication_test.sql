-- Only an isolated synthetic stand. Simulate deployment rollback/staging/activation.
\set ON_ERROR_STOP on
begin;
create temporary table expected_final as select doc, revision, sha256, required, accept_from, effective from gimmi_v157_private.doc_revisions;
\ir ../rollback/20270130159100_gimmi_final_document_revisions_rollback.sql
create temporary table previous_edition as select doc, revision, sha256, required, accept_from, effective from gimmi_v157_private.doc_revisions;
\ir ../migrations/20270130159100_gimmi_final_document_revisions.sql
do $$ begin
  if exists (select * from previous_edition except select doc, revision, sha256, required, accept_from, effective from gimmi_v157_private.doc_revisions) then raise exception 'staging has changed published editions'; end if;
  if has_function_privilege('anon','gimmi_v157_private.publish_final_document_revisions()', 'EXECUTE') or has_function_privilege('authenticated','gimmi_v157_private.publish_final_document_revisions()', 'EXECUTE') or has_function_privilege('service_role','gimmi_v157_private.publish_final_document_revisions()', 'EXECUTE') then raise exception 'unexpected activation permission'; end if;
end $$;
select gimmi_v157_private.publish_final_document_revisions();
select gimmi_v157_private.publish_final_document_revisions(); -- idempotent
do $$ begin
  if exists (select * from expected_final except select doc, revision, sha256, required, accept_from, effective from gimmi_v157_private.doc_revisions) then raise exception 'activation differs from published edition'; end if;
  raise notice 'ok staged document revisions unchanged until owner activation; exact final metadata';
end $$;
rollback;
