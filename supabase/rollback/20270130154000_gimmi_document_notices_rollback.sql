-- Rollback of notice display only; never erase the legal record of what a user saw.
-- Keep added document/check values to retain the audit journal. Restore a previous frontend and
-- deactivate only the information rows added by 918, not acceptance for the existing documents.
update gimmi_v157_private.doc_revisions set required = false
where doc in ('posting-rules', 'prohibited', 'recommendations', 'paid');
