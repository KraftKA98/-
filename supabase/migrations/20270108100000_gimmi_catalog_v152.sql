-- ГИММИ 152: новый каталог желаний («Лента · Карта · Созвездия»).
-- Одна функция только для чтения, без новых таблиц и без изменения данных:
--   cards — для открытых видимых желаний: число предложений и «шанс сделки» — оценка 5–95 по реальным признакам
--           желания с объяснением каждого слагаемого (это не вероятность и не гарантия, так и подписано на сайте);
--   map   — карта спроса: только агрегаты (сколько открытых желаний по категориям и городам за период), без людей.
-- Наружу не уходят ни id покупателей, ни контакты; о покупателе — один булев признак «уже завершал сделки».
-- Откат: supabase/rollback/20270108100000_gimmi_catalog_v152_rollback.sql (удаляет только эту функцию).

create or replace function public.gimmi_catalog_v152(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_ids uuid[];
  v_days integer := 7;
  v_city text;
  v_since timestamptz;
begin
  if p_action is null or p_action not in ('cards', 'map') then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  p_data := coalesce(p_data, '{}'::jsonb);

  if p_action = 'cards' then
    v_ids := array(select x::uuid from jsonb_array_elements_text(case when jsonb_typeof(p_data->'ids') = 'array' then p_data->'ids' else '[]'::jsonb end) x
                    where x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' limit 200);
    return coalesce((
      select jsonb_object_agg(r.id, jsonb_build_object(
               'offers', o.n,
               'chance', least(95, greatest(5, 50 + coalesce(f.total, 0))),
               'factors', coalesce(f.list, '[]'::jsonb)))
        from public.requests r
        cross join lateral (select count(*)::integer as n from public.offers x where x.request_id = r.id) o
        cross join lateral (select exists (select 1 from public.deals d where d.buyer_id = r.buyer_id and d.status = 'completed') as done) b
        cross join lateral (
          select sum(v.w)::integer as total,
                 jsonb_agg(jsonb_build_object('t', v.t, 'w', v.w) order by abs(v.w) desc, v.t) as list
            from (values
              (case when o.n = 0 then 'Пока нет предложений — твоё будет первым'
                    when o.n <= 2 then 'Мало конкурентов: предложений ' || o.n
                    when o.n >= 6 then 'Много предложений: ' || o.n end,
               case when o.n = 0 then 15 when o.n <= 2 then 8 when o.n >= 6 then -15 else 0 end),
              ('Есть фото', case when coalesce(cardinality(r.image_paths), 0) > 0 then 5 else 0 end),
              (case when length(btrim(coalesce(r.description, ''))) >= 60 then 'Подробное описание'
                    when length(btrim(coalesce(r.description, ''))) < 10 then 'Описание почти пустое' end,
               case when length(btrim(coalesce(r.description, ''))) >= 60 then 4
                    when length(btrim(coalesce(r.description, ''))) < 10 then -3 else 0 end),
              (case when r.created_at > now() - interval '1 day' then 'Свежее: опубликовано меньше суток назад'
                    when r.created_at > now() - interval '7 days' then 'Опубликовано на этой неделе'
                    when r.created_at < now() - interval '30 days' then 'Опубликовано больше месяца назад' end,
               case when r.created_at > now() - interval '1 day' then 8
                    when r.created_at > now() - interval '7 days' then 3
                    when r.created_at < now() - interval '30 days' then -8 else 0 end),
              ('Покупатель недавно подтвердил, что желание актуально',
               case when r.created_at <= now() - interval '7 days' and r.last_confirmed_at > now() - interval '7 days' then 5 else 0 end),
              ('Покупатель уже завершал сделки в ГИММИ', case when b.done then 10 else 0 end),
              ('Покупателю нужно срочно — решает быстро',
               case when coalesce(r.description, '') ~ '^Срок покупки: (Сегодня|На этой неделе)' then 6 else 0 end),
              ('Желание скоро закроется', case when r.expires_at is not null and r.expires_at < now() + interval '2 days' then -6 else 0 end)
            ) v(t, w)
           where v.t is not null and v.w <> 0) f
       where r.id = any (v_ids)
         and r.status = 'open' and not coalesce(r.is_hidden, false)
         and (r.expires_at is null or r.expires_at > now())), '{}'::jsonb);
  end if;

  -- map
  begin
    v_days := least(30, greatest(1, coalesce(nullif(p_data->>'days', '')::integer, 7)));
  exception when others then v_days := 7;
  end;
  v_city := nullif(btrim(coalesce(p_data->>'city', '')), '');
  v_since := now() - make_interval(days => v_days);
  return (
    with base as (
      select r.id, btrim(coalesce(r.city, '')) as city, coalesce(nullif(btrim(r.category), ''), 'Другое') as category, r.budget
        from public.requests r
       where r.status = 'open' and not coalesce(r.is_hidden, false)
         and (r.expires_at is null or r.expires_at > now())
         and r.created_at >= v_since),
    scoped as (select * from base where v_city is null or lower(city) = lower(v_city))
    select jsonb_build_object(
      'days', v_days,
      'city', v_city,
      'total', (select count(*) from scoped),
      'no_offers', (select count(*) from scoped s where not exists (select 1 from public.offers o where o.request_id = s.id)),
      'cities', coalesce((select jsonb_agg(jsonb_build_object('city', z.city, 'n', z.n) order by z.n desc, z.city)
                            from (select min(city) as city, count(*)::integer as n from base where city <> '' group by lower(city)
                                   order by count(*) desc, min(city) limit 12) z), '[]'::jsonb),
      'cats', coalesce((select jsonb_agg(jsonb_build_object('category', y.category, 'n', y.n, 'budget', y.budget, 'no_offers', y.no_offers) order by y.n desc, y.category)
                          from (select s.category, count(*)::integer as n,
                                       round((percentile_cont(0.5) within group (order by s.budget) filter (where s.budget > 0))::numeric) as budget,
                                       (count(*) filter (where not exists (select 1 from public.offers o where o.request_id = s.id)))::integer as no_offers
                                  from scoped s group by s.category order by count(*) desc, s.category limit 12) y), '[]'::jsonb)));
end $$;

comment on function public.gimmi_catalog_v152(text, jsonb) is
  'ГИММИ 152: каталог — cards (число предложений и оценка шанса с объяснением) и map (агрегаты спроса). Только чтение.';
revoke all on function public.gimmi_catalog_v152(text, jsonb) from public;
grant execute on function public.gimmi_catalog_v152(text, jsonb) to anon, authenticated;
