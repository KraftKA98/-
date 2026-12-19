-- ГИММИ 158 (AUDIT-106): подписка продавца на раздел целиком.
-- Подписка на раздел («Электроника») теперь получает и желания его подкатегорий («Смартфоны» и т. д.);
-- подписка на подкатегорию — как раньше, только её. Дерево разделов — справочник без личных данных
-- (тот же, что categories.js на сайте). На рабочем проекте подписок пока нет, поэтому прежние подписки поведение не меняют.
create table if not exists public.gimmi_category_tree_v158 (
  child text primary key check (char_length(child) between 2 and 80),
  parent text not null check (char_length(parent) between 2 and 80)
);
alter table public.gimmi_category_tree_v158 enable row level security;
drop policy if exists gimmi_category_tree_read_v158 on public.gimmi_category_tree_v158;
create policy gimmi_category_tree_read_v158 on public.gimmi_category_tree_v158 for select to anon, authenticated using (true);
revoke all on public.gimmi_category_tree_v158 from public, anon, authenticated;
grant select on public.gimmi_category_tree_v158 to anon, authenticated;
insert into public.gimmi_category_tree_v158 (child, parent) values
  ('Телефоны и аксессуары', 'Электроника'),
  ('Планшеты и электронные книги', 'Электроника'),
  ('Аудио и видео', 'Электроника'),
  ('Фотоаппараты и объективы', 'Электроника'),
  ('Игры и приставки', 'Электроника'),
  ('Легковые автомобили', 'Авто'),
  ('Мотоциклы и мототехника', 'Авто'),
  ('Грузовики и спецтехника', 'Авто'),
  ('Водный транспорт', 'Авто'),
  ('Аренда транспорта', 'Авто'),
  ('Автозапчасти', 'Запчасти и аксессуары'),
  ('Шины и диски', 'Запчасти и аксессуары'),
  ('Автоэлектроника', 'Запчасти и аксессуары'),
  ('Масла и автохимия', 'Запчасти и аксессуары'),
  ('Аксессуары для транспорта', 'Запчасти и аксессуары'),
  ('Квартиры', 'Недвижимость'),
  ('Комнаты', 'Недвижимость'),
  ('Дома и дачи', 'Недвижимость'),
  ('Земельные участки', 'Недвижимость'),
  ('Гаражи и машиноместа', 'Недвижимость'),
  ('Коммерческая недвижимость', 'Недвижимость'),
  ('Аренда жилья на длительный срок', 'Недвижимость'),
  ('Ищу работу', 'Работа'),
  ('Ищу сотрудника', 'Работа'),
  ('Подработка', 'Работа'),
  ('Удалённая работа', 'Работа'),
  ('Ремонт и отделка', 'Услуги'),
  ('Строительство домов', 'Услуги'),
  ('Уборка', 'Услуги'),
  ('Грузоперевозки и переезды', 'Услуги'),
  ('Ремонт техники', 'Услуги'),
  ('Автосервис', 'Услуги'),
  ('Обучение и репетиторы', 'Услуги'),
  ('IT и дизайн', 'Услуги'),
  ('Деловые услуги', 'Услуги'),
  ('Красота и уход — услуги', 'Услуги'),
  ('Организация мероприятий', 'Услуги'),
  ('Бытовая помощь', 'Услуги'),
  ('Женская одежда', 'Одежда'),
  ('Мужская одежда', 'Одежда'),
  ('Обувь', 'Одежда'),
  ('Сумки и аксессуары', 'Одежда'),
  ('Часы и украшения', 'Одежда'),
  ('Детская одежда и обувь', 'Детские товары'),
  ('Игрушки', 'Детские товары'),
  ('Коляски и автокресла', 'Детские товары'),
  ('Детская мебель', 'Детские товары'),
  ('Товары для кормления и ухода', 'Детские товары'),
  ('Товары для школы', 'Детские товары'),
  ('Косметика', 'Красота'),
  ('Парфюмерия', 'Красота'),
  ('Приборы для ухода', 'Красота'),
  ('Товары для здоровья', 'Красота'),
  ('Диваны и кресла', 'Мебель'),
  ('Кровати и матрасы', 'Мебель'),
  ('Шкафы и комоды', 'Мебель'),
  ('Столы и стулья', 'Мебель'),
  ('Кухонные гарнитуры', 'Мебель'),
  ('Декор и интерьер', 'Мебель'),
  ('Холодильники', 'Бытовая техника'),
  ('Стиральные машины', 'Бытовая техника'),
  ('Техника для кухни', 'Бытовая техника'),
  ('Пылесосы и уборочная техника', 'Бытовая техника'),
  ('Климатическая техника', 'Бытовая техника'),
  ('Посуда и кухонные принадлежности', 'Для дома и дачи'),
  ('Текстиль', 'Для дома и дачи'),
  ('Освещение', 'Для дома и дачи'),
  ('Хозяйственные товары', 'Для дома и дачи'),
  ('Отделочные материалы', 'Стройматериалы'),
  ('Пиломатериалы', 'Стройматериалы'),
  ('Окна и двери', 'Стройматериалы'),
  ('Сантехника', 'Стройматериалы'),
  ('Электрика', 'Стройматериалы'),
  ('Крепёж и строительные смеси', 'Стройматериалы'),
  ('Электроинструменты', 'Инструменты'),
  ('Ручные инструменты', 'Инструменты'),
  ('Измерительные инструменты', 'Инструменты'),
  ('Станки и мастерская', 'Инструменты'),
  ('Растения и семена', 'Сад'),
  ('Садовая техника', 'Сад'),
  ('Садовый инвентарь', 'Сад'),
  ('Теплицы и парники', 'Сад'),
  ('Товары для благоустройства', 'Сад'),
  ('Ноутбуки', 'Компьютеры'),
  ('Настольные компьютеры', 'Компьютеры'),
  ('Комплектующие', 'Компьютеры'),
  ('Мониторы', 'Компьютеры'),
  ('Периферия', 'Компьютеры'),
  ('Оргтехника и расходные материалы', 'Компьютеры'),
  ('Велосипеды', 'Спорт'),
  ('Тренажёры и фитнес', 'Спорт'),
  ('Спортивная экипировка', 'Спорт'),
  ('Зимний спорт', 'Спорт'),
  ('Туризм и походы', 'Спорт'),
  ('Водный спорт', 'Спорт'),
  ('Книги и журналы', 'Хобби и отдых'),
  ('Музыкальные инструменты', 'Хобби и отдых'),
  ('Коллекционирование', 'Хобби и отдых'),
  ('Рукоделие и творчество', 'Хобби и отдых'),
  ('Настольные игры', 'Хобби и отдых'),
  ('Рыболовные принадлежности', 'Хобби и отдых'),
  ('Собаки', 'Животные'),
  ('Кошки', 'Животные'),
  ('Птицы', 'Животные'),
  ('Рыбы и аквариумы', 'Животные'),
  ('Другие питомцы', 'Животные'),
  ('Корма и товары для животных', 'Животные'),
  ('Готовый бизнес', 'Бизнес и оборудование'),
  ('Торговое оборудование', 'Бизнес и оборудование'),
  ('Оборудование для общепита', 'Бизнес и оборудование'),
  ('Производственное оборудование', 'Бизнес и оборудование'),
  ('Оборудование для салонов', 'Бизнес и оборудование'),
  ('Офисное оборудование', 'Бизнес и оборудование'),
  ('Жильё посуточно', 'Путешествия'),
  ('Отели и гостевые дома', 'Путешествия'),
  ('Экскурсии', 'Путешествия'),
  ('Туры и поездки', 'Путешествия'),
  ('Фермерские продукты', 'Продукты питания'),
  ('Овощи и фрукты', 'Продукты питания'),
  ('Кондитерские изделия', 'Продукты питания'),
  ('Бакалея', 'Продукты питания'),
  ('Напитки', 'Продукты питания')
on conflict (child) do update set parent = excluded.parent;

-- Ключи совпадения для категории желания: она сама и её раздел.
create or replace function public.gimmi_category_keys_v158(p_category text)
returns text[]
language sql
stable
security definer
set search_path = ''
as $function$
  select array[p_category] || coalesce((select array[t.parent] from public.gimmi_category_tree_v158 t where t.child = p_category), '{}'::text[])
$function$;
revoke all on function public.gimmi_category_keys_v158(text) from public, anon;
grant execute on function public.gimmi_category_keys_v158(text) to authenticated;

-- Сопоставление «подписка ↔ желание» во всех местах: подборка продавца, уведомления, PRO-оповещения,
-- корпоративная лента, выпуск после проверки, CONTROL. Меняется только условие категории.
CREATE OR REPLACE FUNCTION gimmi_v151_safety.release(p_q gimmi_v151_safety.queue)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.requests%rowtype; o public.offers%rowtype;
begin
  if p_q.kind = 'request' then
    update public.requests set is_hidden = false where id = p_q.request_id and is_hidden returning * into r;
    if r.id is not null and r.status = 'open' then
      insert into public.notifications (recipient_id, request_id, title, body)
      select distinct s.seller_id, r.id, 'Подходящая заявка', 'Новый запрос: «' || left(r.title, 80) || '», ' || left(r.city, 70)
        from public.seller_subscriptions s
       where s.enabled and s.category = any(public.gimmi_category_keys_v158(r.category)) and s.seller_id <> r.buyer_id
         and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))
         and (s.min_budget is null or r.budget >= s.min_budget) and (s.max_budget is null or r.budget <= s.max_budget)
       order by s.seller_id limit 250;
    end if;
  elsif p_q.kind = 'offer' then
    select * into o from public.offers where id = p_q.offer_id;
    if o.id is not null then
      insert into public.notifications(recipient_id, title, body, offer_id, request_id)
      select r2.buyer_id, 'Новое предложение по вашему желанию', 'Продавец предложил вариант. Сравните цену, доставку и условия.', o.id, r2.id
        from public.requests r2 left join hochu_guidance_private.offer_watches w on w.request_id = r2.id and w.buyer_id = r2.buyer_id
       where coalesce(w.enabled, true) and r2.id = o.request_id and r2.status = 'open' and not r2.is_hidden
         and o.seller_id <> r2.buyer_id and not hochu_workspace_private.blocked(r2.buyer_id, o.seller_id);
    end if;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_v156_private.matching_sellers(p_request uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select distinct s.seller_id
  from public.requests r
  join public.seller_subscriptions s on s.enabled and s.category = any(public.gimmi_category_keys_v158(r.category)) and s.seller_id <> r.buyer_id
   and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))
   and (s.min_budget is null or r.budget >= s.min_budget) and (s.max_budget is null or r.budget <= s.max_budget)
  where r.id = p_request
    and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id = s.seller_id)
    and not exists (select 1 from public.hochu_suspensions x where x.user_id = s.seller_id)
    and not hochu_workspace_private.blocked(r.buyer_id, s.seller_id)
  order by s.seller_id
  limit 250
$function$;

CREATE OR REPLACE FUNCTION public.gimi_corp_feed_v145()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(x.j), '[]'::jsonb) from (
    select jsonb_build_object('id', r.id, 'title', r.title, 'category', r.category, 'city', r.city, 'budget', r.budget, 'created_at', r.created_at,
      'status', r.status, 'quantity', c.quantity, 'need_by', c.need_by, 'vat', c.vat, 'need_logo', c.need_logo, 'need_pack', c.need_pack,
      'match', exists(select 1 from public.seller_subscriptions s where s.seller_id = (select auth.uid()) and s.enabled and s.category = any(public.gimmi_category_keys_v158(r.category))
                      and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))),
      'offer', (select jsonb_build_object('id', o.id, 'price', o.price, 'chosen', exists(select 1 from public.deals d where d.offer_id = o.id),
                  'lost', exists(select 1 from public.deals d where d.request_id = r.id and d.offer_id <> o.id))
                from public.offers o where o.request_id = r.id and o.seller_id = (select auth.uid()) limit 1)) j
    from gimi_v145_private.corp_requests c join public.requests r on r.id = c.request_id
    where (select auth.uid()) is not null and not r.is_hidden and r.buyer_id <> (select auth.uid())
      and ((r.status = 'open' and (r.expires_at is null or r.expires_at > now()))
           or exists(select 1 from public.offers o where o.request_id = r.id and o.seller_id = (select auth.uid())))
    order by r.created_at desc limit 200) x;
$function$;

CREATE OR REPLACE FUNCTION public.gimmi_control_v157(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_level text := gimmi_v156_private.admin_level();
  v_tz constant text := 'Asia/Yekaterinburg';
  v_req uuid; v_kind text; v jsonb;
begin
  p_data := coalesce(p_data, '{}'::jsonb);

  if p_action = 'today' then
    return jsonb_build_object(
      'users_today', (select count(*) from auth.users u where (u.created_at at time zone v_tz)::date = (now() at time zone v_tz)::date),
      'users_7d', (select count(*) from auth.users u where u.created_at > now() - interval '7 days'),
      'wishes_today', (select count(*) from public.requests r where (r.created_at at time zone v_tz)::date = (now() at time zone v_tz)::date),
      'wishes_7d', (select count(*) from public.requests r where r.created_at > now() - interval '7 days'),
      'no_offer_24h', (select count(*) from public.requests r where r.status = 'open' and not r.is_hidden and r.created_at < now() - interval '24 hours'
                         and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id)),
      'errors_24h', (select coalesce(sum(d.hits), 0) from gimi_launch_private.diagnostics d where d.minute_at > now() - interval '24 hours'),
      'db_percent', round(pg_catalog.pg_database_size(pg_catalog.current_database()) / (500.0 * 1024 * 1024) * 100),
      'queues', jsonb_build_object(
        'reports', (select count(*) from public.hochu_reports h where h.status = 'new'),
        'support', (select count(*) from hochu_service_private.tickets t where t.status in ('new', 'in_progress')),
        'social', (select count(*) from hochu_social_private.reports x where x.status = 'new'),
        'ads', (select count(*) from hochu_social_private.campaigns c where c.status = 'pending'),
        'cases', (select count(*) from hochu_growth_private.cases c where c.status = 'open'),
        'questions', (select count(*) from hochu_questions_private.reports q where q.status = 'new')));
  end if;

  if p_action = 'concierge' then
    return jsonb_build_object('items', coalesce((select jsonb_agg(x order by x.created_at) from (
      select r.id, r.title, r.category, r.city, r.budget, r.created_at,
             (select count(*) from gimi_v143_private.wish_views w where w.request_id = r.id) views,
             (select count(*) from public.seller_subscriptions s where s.enabled and s.category = any(public.gimmi_category_keys_v158(r.category))) subscribed,
             (select coalesce(sum(l.sellers), 0) from gimmi_ctl157_private.concierge_log l where l.request_id = r.id and l.kind = 'invited') invited,
             (select max(l.at) from gimmi_ctl157_private.concierge_log l where l.request_id = r.id) last_at
        from public.requests r
       where r.status = 'open' and not r.is_hidden
         and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id)
       order by r.created_at limit 50) x), '[]'::jsonb));
  end if;

  if p_action = 'concierge_log' then
    v_req := (p_data ->> 'request_id')::uuid; v_kind := p_data ->> 'kind';
    if v_kind not in ('invited', 'hinted') then raise exception 'Неверная отметка' using errcode = '22023'; end if;
    if not exists (select 1 from public.requests r where r.id = v_req) then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
    insert into gimmi_ctl157_private.concierge_log (request_id, actor, kind, sellers, channel)
    values (v_req, auth.uid(), v_kind, least(greatest(coalesce((p_data ->> 'sellers')::int, 0), 0), 100), coalesce(nullif(p_data ->> 'channel', ''), 'other'));
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'sellers' then
    with o30 as (
      select o.seller_id, o.created_at, r.created_at req_at, o.id, o.request_id
        from public.offers o join public.requests r on r.id = o.request_id
       where o.created_at > now() - interval '30 days' and o.seller_id <> r.buyer_id
    ), last_offer as (
      select o.seller_id, max(o.created_at) last_at from public.offers o group by o.seller_id
    )
    select jsonb_build_object(
      'active_7d', (select count(distinct seller_id) from o30 where created_at > now() - interval '7 days'),
      'active_30d', (select count(distinct seller_id) from o30),
      'subscribed', (select count(distinct s.seller_id) from public.seller_subscriptions s where s.enabled),
      'offers_7d', (select count(*) from o30 where created_at > now() - interval '7 days'),
      'median_minutes', (select round(percentile_cont(0.5) within group (order by extract(epoch from created_at - req_at) / 60)::numeric) from o30),
      'answered_2h', (select round(100.0 * count(*) filter (where created_at - req_at <= interval '2 hours') / nullif(count(*), 0)) from o30),
      'win_share', (select round(100.0 * count(*) filter (where exists (select 1 from public.deals d where d.offer_id = o30.id)) / nullif(count(*), 0)) from o30),
      'silent', coalesce((select jsonb_agg(jsonb_build_object('id', l.seller_id, 'name', coalesce(p.display_name, 'Продавец'), 'last_at', l.last_at) order by l.last_at desc)
                  from (select * from last_offer where last_at < now() - interval '7 days' and last_at > now() - interval '60 days' order by last_at desc limit 20) l
                  left join public.profiles p on p.id = l.seller_id), '[]'::jsonb)
    ) into v;
    return v;
  end if;

  if p_action = 'retention' then
    with u as (
      select x.id, date_trunc('week', x.created_at at time zone v_tz)::date wk, x.created_at
        from auth.users x where x.created_at > now() - interval '10 weeks'
    ), act as (
      select buyer_id uid, created_at at_ from public.requests
      union all select seller_id, created_at from public.offers
      union all select sender_id, created_at from public.messages
    ), c as (
      select u.wk, u.id,
        exists (select 1 from act a where a.uid = u.id and a.at_ >= u.created_at + interval '7 days' and a.at_ < u.created_at + interval '14 days') w1,
        exists (select 1 from act a where a.uid = u.id and a.at_ >= u.created_at + interval '14 days' and a.at_ < u.created_at + interval '21 days') w2,
        exists (select 1 from act a where a.uid = u.id and a.at_ >= u.created_at + interval '28 days' and a.at_ < u.created_at + interval '35 days') w4,
        exists (select 1 from public.offers o where o.seller_id = u.id) seller
      from u
    )
    select coalesce(jsonb_agg(jsonb_build_object('week', wk, 'users', n, 'sellers', s, 'w1', w1, 'w2', w2, 'w4', w4, 's_w1', s_w1, 's_w4', s_w4) order by wk desc), '[]'::jsonb) into v from (
      select wk, count(*) n, count(*) filter (where seller) s,
             round(100.0 * count(*) filter (where w1) / count(*)) w1, round(100.0 * count(*) filter (where w2) / count(*)) w2,
             round(100.0 * count(*) filter (where w4) / count(*)) w4,
             round(100.0 * count(*) filter (where seller and w1) / nullif(count(*) filter (where seller), 0)) s_w1,
             round(100.0 * count(*) filter (where seller and w4) / nullif(count(*) filter (where seller), 0)) s_w4
        from c group by wk) g;
    return jsonb_build_object('cohorts', v);
  end if;

  raise exception 'Неизвестное действие' using errcode = '22023';
end $function$;

CREATE OR REPLACE FUNCTION public.hochu_matching_requests_v9()
 RETURNS SETOF requests
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select r.* from public.requests r
  where r.status = 'open'
    and r.buyer_id <> (select auth.uid())
    and exists (
      select 1 from public.seller_subscriptions s
      where s.seller_id = (select auth.uid()) and s.enabled
        and s.category = any(public.gimmi_category_keys_v158(r.category))
        and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))
        and (s.min_budget is null or r.budget >= s.min_budget)
        and (s.max_budget is null or r.budget <= s.max_budget)
    )
  order by r.created_at desc
  limit 100;
$function$;

CREATE OR REPLACE FUNCTION public.hochu_notify_matching_sellers_v9()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status <> 'open' or new.is_hidden then return new; end if;
  insert into public.notifications (recipient_id,request_id,title,body)
  select distinct s.seller_id, new.id, 'Подходящая заявка',
         'Новый запрос: «' || left(new.title,80) || '», ' || left(new.city,70)
  from public.seller_subscriptions s
  where s.enabled and s.category = any(public.gimmi_category_keys_v158(new.category))
    and s.seller_id <> new.buyer_id
    and (s.city = '' or lower(btrim(s.city)) = lower(btrim(new.city)))
    and (s.min_budget is null or new.budget >= s.min_budget)
    and (s.max_budget is null or new.budget <= s.max_budget)
  order by s.seller_id limit 250;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hochu_pro_alert_batch_v192(p_limit integer DEFAULT 250)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_max integer := LEAST(GREATEST(COALESCE(p_limit, 250), 1), 500);
  v_row record;
  v_notification_id uuid;
  v_inserted integer;
  v_processed integer := 0;
  v_enriched integer := 0;
  v_created integer := 0;
  v_text text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required'
      USING ERRCODE = '42501';
  END IF;

  -- Защита от параллельных запусков расписания.
  IF NOT pg_catalog.pg_try_advisory_xact_lock(192, 192) THEN
    RETURN pg_catalog.jsonb_build_object(
      'busy', true,
      'processed', 0
    );
  END IF;

  FOR v_row IN
    SELECT
      r.id AS request_id,
      r.title,
      r.city,
      r.budget,
      r.created_at,
      s.seller_id,

      LEAST(
        100,
        MAX(
          70
          + CASE
              WHEN pg_catalog.btrim(s.city) <> '' THEN 15
              ELSE 0
            END
          + CASE
              WHEN s.min_budget IS NOT NULL
                OR s.max_budget IS NOT NULL
              THEN 10
              ELSE 0
            END
          + CASE
              WHEN r.created_at >= now() - interval '1 hour'
              THEN 5
              ELSE 0
            END
        )
      )::integer AS score

    FROM public.requests r

    JOIN public.seller_subscriptions s
      ON s.enabled = true
      AND s.category = any(public.gimmi_category_keys_v158(r.category))
      AND s.seller_id <> r.buyer_id
      AND (
        pg_catalog.btrim(s.city) = ''
        OR pg_catalog.lower(pg_catalog.btrim(s.city))
          = pg_catalog.lower(pg_catalog.btrim(r.city))
      )
      AND (
        s.min_budget IS NULL
        OR r.budget >= s.min_budget
      )
      AND (
        s.max_budget IS NULL
        OR r.budget <= s.max_budget
      )

    JOIN public.hochu_pro_entitlements_v19 e
      ON e.seller_id = s.seller_id
      AND e.valid_until > now()

    WHERE r.status = 'open'
      AND r.is_hidden IS NOT TRUE
      AND r.created_at >= now() - interval '48 hours'
      AND r.created_at <= now()

      AND NOT EXISTS (
        SELECT 1
        FROM public.hochu_pro_alert_deliveries_v192 d
        WHERE d.seller_id = s.seller_id
          AND d.request_id = r.id
      )

    GROUP BY
      r.id,
      r.title,
      r.city,
      r.budget,
      r.created_at,
      s.seller_id

    ORDER BY
      r.created_at ASC,
      r.id,
      s.seller_id

    LIMIT v_max

  LOOP
    INSERT INTO public.hochu_pro_alert_deliveries_v192
      (seller_id, request_id, score)
    VALUES (
      v_row.seller_id,
      v_row.request_id,
      v_row.score
    )
    ON CONFLICT (seller_id, request_id) DO NOTHING;

    GET DIAGNOSTICS v_inserted = ROW_COUNT;

    IF v_inserted = 0 THEN
      CONTINUE;
    END IF;

    v_text :=
      'Совпадение ' || v_row.score::text
      || '/100 · «'
      || pg_catalog.left(v_row.title, 80)
      || '» · '
      || pg_catalog.left(v_row.city, 65)
      || ' · бюджет '
      || pg_catalog.to_char(v_row.budget, 'FM999999999990')
      || ' ₽';

    -- Старый триггер v9 присылает ровно такую тему.
    SELECT n.id INTO v_notification_id
    FROM public.notifications n
    WHERE n.recipient_id = v_row.seller_id
      AND n.request_id = v_row.request_id
      AND n.title = 'Подходящая заявка'
    ORDER BY n.created_at DESC
    LIMIT 1;

    IF v_notification_id IS NOT NULL THEN
      UPDATE public.notifications
      SET
        title = '⭐ PRO · Умное совпадение',
        body = v_text,
        read_at = NULL
      WHERE id = v_notification_id;

      v_enriched := v_enriched + 1;

    ELSE
      INSERT INTO public.notifications (
        recipient_id,
        request_id,
        title,
        body
      )
      VALUES (
        v_row.seller_id,
        v_row.request_id,
        '⭐ PRO · Умное совпадение',
        v_text
      )
      RETURNING id INTO v_notification_id;

      v_created := v_created + 1;
    END IF;

    UPDATE public.hochu_pro_alert_deliveries_v192
    SET notification_id = v_notification_id
    WHERE seller_id = v_row.seller_id
      AND request_id = v_row.request_id;

    v_notification_id := NULL;
    v_processed := v_processed + 1;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'busy', false,
    'processed', v_processed,
    'enriched_existing', v_enriched,
    'created_missing', v_created,
    'window_hours', 48
  );
END;
$function$;
