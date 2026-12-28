-- Откат 20270128100100_gimmi_buyer_card: сайт без функции берёт имя и оценку прежними двумя запросами.
drop function if exists public.gimmi_buyer_card(uuid);
do $do$
declare v_def text := replace(pg_get_functiondef('public.gimmi_person_v157(uuid)'::regprocedure), E'\r', '');
begin
  execute regexp_replace(v_def, E'    \'avatar_path\', \\(select p\\.avatar_path.*?not r\\.is_hidden\\)\\)\\),\n', '');
end $do$;
