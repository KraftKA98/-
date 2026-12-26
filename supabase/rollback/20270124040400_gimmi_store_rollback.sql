-- Откат 20270124040400_gimmi_store
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %: %', p_fn, v_n, left(p_from, 60); end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('hochu_social_private.extra(text,jsonb)',
  $$jsonb_build_object('shop_id',s.id,'name',s.name,'url',s.url,'city',s.city,'about',sf.about,'color',sf.color,'own',coalesce(s.owner_id=v_actor,false),'items',$$,
  $$jsonb_build_object('shop_id',s.id,'name',s.name,'url',s.url,'city',s.city,'about',sf.about,'color',sf.color,'items',$$);
drop function if exists public.gimmi_store_chat(text);
