-- Новый аудит, п. 456: в сделку попадает согласованная цена, а не прежняя цена предложения.
-- Было: скидку или вариант автоторга согласовали обе стороны, покупатель выбрал его, а в сделке, условиях и передаче стояла
-- цена предложения; согласованная сумма оставалась только в чеке.
-- Стало: сделка берёт цену выбранного варианта, пока он действует; строки «цена за единицу» в условиях пересчитаны;
-- чек повторяет сделку. Рядом с ценой отдаётся прежняя (was). Обычный выбор и истёкший вариант дают цену предложения.
-- Прежние сделки не меняются: расхождение показано модератору в «Претензиях по сделкам», новое находит ежедневная сверка.
-- Совместимость: к ответам добавлены поля was и price_gaps, выложенный сайт их не читает.
-- Откат: supabase/rollback/20270123020200_gimmi_deal_price_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- ── 1. Условия предложения под согласованную сумму ──
-- Цена за единицу считается из новой суммы. Не делится нацело — строки о единице уходят в текст: условие «штука × количество»
-- с неверной суммой хуже, чем его отсутствие. Состав комплекта и остальные условия сохраняются.
create or replace function gimmi_market.agreed_terms(p_text text, p_was numeric, p_price numeric) returns text
language plpgsql stable set search_path = '' as $$
declare
  u jsonb := gimi_v122_private.unit(p_was, p_text, null);
  k_price bigint := round(p_price * 100)::bigint;
  k_rate numeric;
begin
  if p_was is null or p_was = p_price or not (u ->> 'declared')::boolean or u ? 'error' or not u ? 'rate_kop' then return p_text; end if;
  k_rate := case when (u ->> 'open')::boolean then k_price
                 else k_price / coalesce((u ->> 'count')::numeric, (u ->> 'hours')::numeric) end;
  if k_rate = trunc(k_rate) and k_rate >= 1
     and not gimi_v122_private.unit(p_price, gimi_v122_private.set_lines(p_text, jsonb_build_object('Цена за единицу, ₽', gimi_v122_private.money_text(k_rate::bigint))), null) ? 'error' then
    return gimi_v122_private.set_lines(p_text, jsonb_build_object('Цена за единицу, ₽', gimi_v122_private.money_text(k_rate::bigint)));
  end if;
  return btrim(gimi_v122_private.set_lines(p_text, jsonb_build_object('Единица цены', null, 'Цена за единицу, ₽', null, 'Количество единиц', null, 'Согласовано часов', null, 'Состав комплекта', null))
    || E'\n\nСогласована общая сумма: ' || gimi_v122_private.money_text(k_price) || ' ₽. '
    || case u ->> 'unit' when 'piece' then 'Штук: ' || (u ->> 'count') when 'kit' then 'Комплектов: ' || (u ->> 'count') || '. Состав комплекта: ' || (u ->> 'kit')
         else 'Часов работы: ' || replace(u ->> 'hours', '.', ',') end, E'\n');
end $$;
revoke all on function gimmi_market.agreed_terms(text, numeric, numeric) from public, anon, authenticated;

-- ── 2. Сделка: цена выбранного варианта ──
create or replace function hochu_trade_private.deal_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare q public.requests; o public.offers; v_price numeric;
begin
  select * into q from public.requests where id = new.request_id for update;
  select * into o from public.offers where id = new.offer_id and request_id = q.id;
  if o.id is null then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  if coalesce((select valid_until from hochu_trade_private.renewals where offer_id = o.id), o.valid_until) <= clock_timestamp() then raise exception 'Срок действия предложения истёк. Уточни новую цену в чате'; end if;
  if exists (select 1 from hochu_trade_private.feedback where offer_id = o.id and active) then raise exception 'Сначала верни предложение на рассмотрение'; end if;
  -- п. 456: выбор согласованного варианта (hochu_growth_private.quote_api помечает его selecting) — его цена, если он не истёк.
  select x.price into v_price from hochu_growth_private.quotes x
   where x.offer_id = o.id and x.status = 'selecting' and x.expires_at > clock_timestamp() order by x.created_at desc limit 1;
  new.quantity := q.quantity;
  new.offer_price := coalesce(v_price, o.price);
  new.offer_description := gimmi_market.agreed_terms(o.description, o.price, new.offer_price);
  return new;
end $$;
revoke all on function hochu_trade_private.deal_guard() from public, anon, authenticated;

-- Чек повторяет сделку: второй раз цену не ищем.
select pg_temp.patch('hochu_growth_private.receipt_and_reward()',
  $$coalesce((select price from hochu_growth_private.quotes _sql_q where _sql_q.offer_id=new.offer_id and _sql_q.status='selecting' and _sql_q.expires_at>clock_timestamp() order by created_at desc limit 1),_sql_o.price),_sql_r.description,_sql_o.description,$$,
  $$coalesce(new.offer_price,_sql_o.price),_sql_r.description,coalesce(new.offer_description,_sql_o.description),$$);

-- ── 3. Прежняя цена рядом с согласованной ──
create or replace function gimmi_market.deal_was(p_deal uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select q.base_price from public.deals d join hochu_growth_private.quotes q on q.deal_id = d.id
   where d.id = p_deal and q.price = d.offer_price and q.base_price > q.price order by q.created_at desc limit 1
$$;
revoke all on function gimmi_market.deal_was(uuid) from public, anon, authenticated;
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$'receipt',(select to_jsonb(_sql_r)-'deal_id' from$$, $$'was',gimmi_market.deal_was(id),'receipt',(select to_jsonb(_sql_r)-'deal_id' from$$);
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$'price',coalesce(d.offer_price,o.price),'description',$$, $$'price',coalesce(d.offer_price,o.price),'was',gimmi_market.deal_was(d.id),'description',$$);
select pg_temp.patch('gimi_v122_private.deal_state(uuid,uuid)',
  $$'price', v_price::text, 'description', v_text,$$, $$'price', v_price::text, 'was', gimmi_market.deal_was(d.id)::text, 'description', v_text,$$);

-- ── 4. Сверка: цена сделки равна цене чека ──
create or replace function gimmi_market.deal_price_gaps() returns table (deal_id uuid, title text, status text, deal_price numeric, receipt_price numeric, selected_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.id, r.title, d.status, d.offer_price, r.price, d.selected_at
    from public.deals d join hochu_growth_private.receipts r on r.deal_id = d.id
   where d.offer_price is not null and d.offer_price <> r.price order by d.selected_at desc
$$;
create or replace function gimmi_market.deal_price_check() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_all integer; v_new integer;
begin
  select count(*), count(*) filter (where g.selected_at > now() - interval '25 hours') into v_all, v_new from gimmi_market.deal_price_gaps() g;
  if v_new > 0 then
    perform gimmi_ops_v151.alert('deal_price', 'Цена сделки не равна цене чека',
      'Новых сделок с расхождением: ' || v_new || '. Список — «Претензии по сделкам». Сумму в сделках сайт сам не меняет.');
  elsif v_all > 0 and not exists (select 1 from gimmi_ops_v151.alerts a where a.key = 'deal_price_old') then
    perform gimmi_ops_v151.alert('deal_price_old', 'Прежние сделки с другой ценой в чеке',
      'Сделок: ' || v_all || '. Скидку согласовали, а в условиях осталась прежняя цена. Список — «Претензии по сделкам». Сами суммы не менялись.');
  end if;
  return v_all;
end $$;
revoke all on function gimmi_market.deal_price_gaps(), gimmi_market.deal_price_check() from public, anon, authenticated;
insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, guard, description)
values ('gimmi-deal-prices', 'gimmi_market.deal_price_check()', interval '1 day', 86, true, '2026-01-01 08:23:00+00',
        'exists (select 1 from hochu_growth_private.receipts)', 'новый аудит, п. 456: цена сделки равна цене чека')
on conflict (name) do nothing;
-- Модератору — список в «Претензиях по сделкам».
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$  select jsonb_build_object('total',(select count(*) from rows),'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;return result;
 elsif p_action='buyer_review' then$$,
  $$  select jsonb_build_object('total',(select count(*) from rows),'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;
  if off=0 and filter='open' then result:=result||jsonb_build_object('price_gaps',coalesce((select jsonb_agg(to_jsonb(g)) from(select * from gimmi_market.deal_price_gaps() limit 30) g),'[]'::jsonb));end if;return result;
 elsif p_action='buyer_review' then$$);
