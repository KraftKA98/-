-- Disable new automation and review rules. Copies already removed after their published retention period cannot be restored by rollback.
update gimmi_ops_v151.tasks set enabled=false where name='report_material_cleanup_v164';
update gimmi_v151_safety.rules set enabled=false where code in ('review_foreign_satellite','review_n2o');
