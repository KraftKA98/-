-- Откат 20270201100500_gimmi_maintenance_address: режим работ без нового адреса.
set local lock_timeout = '2s';
drop function if exists public.gimmi_maintenance_address(text);
drop trigger if exists forget_address on gimmi_maintenance.state;
drop function if exists gimmi_maintenance.forget_address();
CREATE OR REPLACE FUNCTION public.gimmi_maintenance_status()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('enabled',enabled,'until_at',until_at,'changed_at',changed_at,'overdue',enabled and until_at < now()) from gimmi_maintenance.state where singleton
$function$;

alter table gimmi_maintenance.state drop column if exists moved_to;
