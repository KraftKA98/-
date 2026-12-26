-- Новый аудит, п. 581: скрытый предел автоторга нельзя узнать по ответам сервера.
-- Было: «Совместимого варианта пока нет» (пределы не пересеклись) и «…на ценовой сетке пока нет» (пересеклись, но между
-- ними нет ступени) — два разных ответа. Меняя свой предел на копейку и сравнивая ответы, вторая сторона за минуту
-- узнавала чужое число точно; менять предел можно было сколько угодно раз.
-- Стало:
--  1) на все случаи «не сошлось» один ответ — «Пока не сошлось — попробуй позже» (в том числе когда вторая сторона
--     автоторг не включила); отдельный текст только про свой незаданный предел;
--  2) пределы сравниваются только по готовым ступеням цены (5 % цены предложения): ответ зависит от ступени, а не от числа;
--  3) свой предел можно задать или изменить три раза в сутки (покупателю — на желание, продавцу — на предложение);
--     четвёртая смена — отказ со временем следующей попытки. Предел продавца, изменённый в обход («Мой личный предел
--     цены»), учитывается при подборе: сверх трёх раз подбор отвечает «не сошлось», пока сутки не пройдут;
--  4) auto_get отдаёт, сколько смен осталось (changes_left) и когда можно снова (next_change_at).
-- Совместимость: выложенный сайт показывает текст ответа как есть; новые поля не читает.
-- Откат: supabase/rollback/20270125010200_gimmi_auto_limit_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Журнал смен предела. Людей здесь нет: сторона (покупатель или продавец), желание и предложение.
create table if not exists hochu_growth_private.auto_limit_log (
  id bigint generated always as identity primary key,
  side text not null check (side in ('buyer', 'seller')),
  request_id uuid not null references public.requests(id) on delete cascade,
  offer_id uuid references public.offers(id) on delete cascade,
  amount numeric not null,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists auto_limit_log_request_idx on hochu_growth_private.auto_limit_log (request_id, id desc) where side = 'buyer';
create index if not exists auto_limit_log_offer_idx on hochu_growth_private.auto_limit_log (offer_id, id desc) where side = 'seller';
alter table hochu_growth_private.auto_limit_log enable row level security;
revoke all on hochu_growth_private.auto_limit_log from public, anon, authenticated;
drop policy if exists deny_clients on hochu_growth_private.auto_limit_log;
create policy deny_clients on hochu_growth_private.auto_limit_log to anon, authenticated using (false) with check (false);

-- Записать смену предела. true — число прежнее или смена записана; false — за сутки уже три смены, запись не сделана.
create or replace function hochu_growth_private.auto_limit_touch(p_side text, p_request uuid, p_offer uuid, p_amount numeric) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_last numeric; v_n integer;
begin
  select l.amount into v_last from hochu_growth_private.auto_limit_log l
   where l.side = p_side and case when p_side = 'buyer' then l.request_id = p_request else l.offer_id = p_offer end
   order by l.id desc limit 1;
  if v_last is not distinct from p_amount then return true; end if;
  select count(*) into v_n from hochu_growth_private.auto_limit_log l
   where l.side = p_side and case when p_side = 'buyer' then l.request_id = p_request else l.offer_id = p_offer end
     and l.created_at > clock_timestamp() - interval '24 hours';
  if v_n >= 3 then return false; end if;
  insert into hochu_growth_private.auto_limit_log (side, request_id, offer_id, amount)
  values (p_side, p_request, case when p_side = 'seller' then p_offer end, p_amount);
  return true;
end $$;

-- Сколько смен осталось сегодня и когда можно снова.
create or replace function hochu_growth_private.auto_limit_left(p_side text, p_request uuid, p_offer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('changes_left', greatest(0, 3 - count(*)),
    'next_change_at', case when count(*) >= 3 then min(l.created_at) + interval '24 hours' end)
  from hochu_growth_private.auto_limit_log l
  where l.side = p_side and case when p_side = 'buyer' then l.request_id = p_request else l.offer_id = p_offer end
    and l.created_at > clock_timestamp() - interval '24 hours'
$$;
revoke all on function hochu_growth_private.auto_limit_touch(text, uuid, uuid, numeric), hochu_growth_private.auto_limit_left(text, uuid, uuid) from public, anon, authenticated;

select pg_temp.patch('hochu_growth_private.quote_api(text,jsonb)',
  $$ end,'own_price',o.price);$$,
  $$ end,'own_price',o.price)||hochu_growth_private.auto_limit_left(case when actor=r.buyer_id then 'buyer' else 'seller' end,r.id,o.id);$$);
select pg_temp.patch('hochu_growth_private.quote_api(text,jsonb)',
  $$  if amount is null or amount<1 or amount>1000000000 or amount<>round(amount,2) then raise exception 'Укажи предел от 1 до 1 000 000 000 ₽';end if;$$,
  $$  if amount is null or amount<1 or amount>1000000000 or amount<>round(amount,2) then raise exception 'Укажи предел от 1 до 1 000 000 000 ₽';end if;
  if not hochu_growth_private.auto_limit_touch(case when actor=r.buyer_id then 'buyer' else 'seller' end,r.id,o.id,amount) then
   raise exception 'Предел можно менять три раза в сутки. Снова — после % (МСК)',to_char((hochu_growth_private.auto_limit_left(case when actor=r.buyer_id then 'buyer' else 'seller' end,r.id,o.id)->>'next_change_at')::timestamptz at time zone 'Europe/Moscow','DD.MM HH24:MI') using errcode='55000',hint='auto_limit';
  end if;$$);
select pg_temp.patch('hochu_growth_private.quote_api(text,jsonb)',
  $$   if maximum is null or minimum is null then return jsonb_build_object('matched',false,'message','Обе стороны должны включить автоторг');end if;
   if maximum<minimum then return jsonb_build_object('matched',false,'message','Совместимого варианта пока нет');end if;
   select max(round(o.price*n/20,2)) into amount from generate_series(1,20)n where round(o.price*n/20,2) between minimum and maximum;
   if amount is null then return jsonb_build_object('matched',false,'message','Совместимого варианта на ценовой сетке пока нет');end if;$$,
  $$   if (case when actor=r.buyer_id then maximum else minimum end) is null then return jsonb_build_object('matched',false,'message','Сначала задай свой предел и включи автоторг');end if;
   -- Предел продавца, изменённый чаще трёх раз в сутки, в подборе не участвует: перебором его не использовать.
   if minimum is not null and not hochu_growth_private.auto_limit_touch('seller',r.id,o.id,minimum) then minimum:=null;end if;
   -- Сравниваются только ступени цены (5 % цены предложения): ответ один и тот же для всех чисел внутри одной ступени.
   select max(round(o.price*n/20,2)) into amount from generate_series(1,20)n where round(o.price*n/20,2) between minimum and maximum;
   if amount is null then return jsonb_build_object('matched',false,'message','Пока не сошлось — попробуй позже');end if;$$);
