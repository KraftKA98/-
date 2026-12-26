-- Откат 20270124040100_gimmi_guest_demand: гостю снова «0 желаний» в запросе «для продавца».
do $rollback$
begin
  execute replace(pg_get_functiondef('public.gimi_catalog_v138(jsonb,integer)'::regprocedure),
    '(not for_seller or (select auth.uid()) is null or public.gimmi_request_owner(r.id) is distinct from auth.uid())',
    '(not for_seller or public.gimmi_request_owner(r.id) is distinct from auth.uid())');
end $rollback$;
