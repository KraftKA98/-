-- ГИММИ 164.3.10 (аудит, п. 113): неиспользуемые функции старых поколений не вызываются из браузера.
do $$
declare f text;
begin
  foreach f in array array['public.hochu_business_api_v27(text, text, jsonb)', 'public.hochu_kindness_v28(text, jsonb)', 'public.hochu_my_pro_v19()'] loop
    if has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute') then
      raise exception 'FAIL % доступна из браузера', f; end if;
  end loop;
  raise notice 'ok unused_rpc_v164';
end $$;
