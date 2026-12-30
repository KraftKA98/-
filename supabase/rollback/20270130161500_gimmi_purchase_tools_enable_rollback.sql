-- Выключение сохраняет планы и сроки; не меняет документы или два юридически зависимых флага.
set local lock_timeout = '2s';
update gimmi_v156_private.flags set enabled=false,updated_at=now()
where key in ('decision_day','purchase_plan') and not needs_edition;
