-- ГИММИ 164.3.79 (аудит, п. 113, шаг 2): из браузера вызывается только то, что вызывает сайт.
-- Эти шесть функций сайт сам не вызывает. Три первые нужны другим серверным функциям (те выполняются от владельца базы
-- и продолжат их вызывать), три последние не нужны никому. Удаление — отдельным шагом, когда в журнале не будет отказов 42501.
-- Постоянная проверка «права = вызовы сайта» — supabase/tests/client_rpc_v164_test.mjs.
revoke execute on function public.hochu_select_offer_v8(uuid) from public, anon, authenticated;
revoke execute on function public.hochu_complete_deal_v8(uuid) from public, anon, authenticated;
do $do$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('hochu_crowd_create_v200', 'hochu_owner_users_v12', 'hochu_verification_queue_v181', 'gimmi_publicity_set_v157') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $do$;
