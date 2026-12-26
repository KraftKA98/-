-- Откат 20270125010200_gimmi_auto_limit.sql (новый аудит, п. 581): прежние ответы автоторга, журнал смен предела удаляется.

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('hochu_growth_private.quote_api(text,jsonb)',
  $$ end,'own_price',o.price)||hochu_growth_private.auto_limit_left(case when actor=r.buyer_id then 'buyer' else 'seller' end,r.id,o.id);$$,
  $$ end,'own_price',o.price);$$);
select pg_temp.patch('hochu_growth_private.quote_api(text,jsonb)',
  $$
  if not hochu_growth_private.auto_limit_touch(case when actor=r.buyer_id then 'buyer' else 'seller' end,r.id,o.id,amount) then
   raise exception 'Предел можно менять три раза в сутки. Снова — после % (МСК)',to_char((hochu_growth_private.auto_limit_left(case when actor=r.buyer_id then 'buyer' else 'seller' end,r.id,o.id)->>'next_change_at')::timestamptz at time zone 'Europe/Moscow','DD.MM HH24:MI') using errcode='55000',hint='auto_limit';
  end if;$$,
  $$$$);
select pg_temp.patch('hochu_growth_private.quote_api(text,jsonb)',
  $$   if (case when actor=r.buyer_id then maximum else minimum end) is null then return jsonb_build_object('matched',false,'message','Сначала задай свой предел и включи автоторг');end if;
   -- Предел продавца, изменённый чаще трёх раз в сутки, в подборе не участвует: перебором его не использовать.
   if minimum is not null and not hochu_growth_private.auto_limit_touch('seller',r.id,o.id,minimum) then minimum:=null;end if;
   -- Сравниваются только ступени цены (5 % цены предложения): ответ один и тот же для всех чисел внутри одной ступени.
   select max(round(o.price*n/20,2)) into amount from generate_series(1,20)n where round(o.price*n/20,2) between minimum and maximum;
   if amount is null then return jsonb_build_object('matched',false,'message','Пока не сошлось — попробуй позже');end if;$$,
  $$   if maximum is null or minimum is null then return jsonb_build_object('matched',false,'message','Обе стороны должны включить автоторг');end if;
   if maximum<minimum then return jsonb_build_object('matched',false,'message','Совместимого варианта пока нет');end if;
   select max(round(o.price*n/20,2)) into amount from generate_series(1,20)n where round(o.price*n/20,2) between minimum and maximum;
   if amount is null then return jsonb_build_object('matched',false,'message','Совместимого варианта на ценовой сетке пока нет');end if;$$);

drop function if exists hochu_growth_private.auto_limit_left(text, uuid, uuid);
drop function if exists hochu_growth_private.auto_limit_touch(text, uuid, uuid, numeric);
drop table if exists hochu_growth_private.auto_limit_log;
