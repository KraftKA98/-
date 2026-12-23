-- Откат 20270111700000_gimmi_client_rpc_v164.sql: вошедшему возвращаются прежние права.
do $do$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('hochu_select_offer_v8', 'hochu_complete_deal_v8', 'hochu_crowd_create_v200',
              'hochu_owner_users_v12', 'hochu_verification_queue_v181', 'gimmi_publicity_set_v157') loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $do$;
