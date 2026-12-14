-- Откат ГИММИ 151 (поток biz): интеграции продавцов и партнёрские комиссии. Функции v148 возвращаются к версии 148.
do $$ begin
  if to_regclass('gimmi_ops_v151.tasks') is not null then delete from gimmi_ops_v151.tasks where name = 'gimmi-biz-integrations-v151'; end if;
end $$;
drop trigger if exists gimmi_biz_offer_v151 on public.offers;
drop trigger if exists gimmi_biz_deal_v151 on public.deals;
drop function if exists public.gimmi_biz_integrations_v151();
drop function if exists public.gimmi_biz_integration_v151(text, jsonb);
drop function if exists public.gimmi_biz_stock_hint_v151(uuid);
drop function if exists public.gimmi_biz_svc_v151(text, jsonb);
drop function if exists public.gimmi_partners_postback_v151(uuid, text, jsonb);
drop function if exists public.gimmi_partners_admin_v151(text, jsonb);
-- Токены интеграций в Vault НЕ удаляются откатом (это данные продавцов). Удалить их можно отдельно, по решению владельца:
--   delete from vault.secrets where name like 'gimmi\_biz\_v151\_%';

/* ---------- v148: функции как в 20270106120000_gimmi_shops_v148.sql ---------- */
create or replace function gimi_v148_private.labelled(f gimi_v148_private.feeds) returns boolean language sql immutable set search_path = '' as $$
  select f.enabled and btrim(f.advertiser) <> '' and btrim(f.erid) <> ''
$$;

create or replace function public.gimi_shops_feeds_v148() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform gimi_v148_private.service_only();
  return jsonb_build_object('feeds', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'url', url, 'shop', shop) order by created_at) from gimi_v148_private.feeds where enabled), '[]'::jsonb));
end $$;

create or replace function public.gimi_shops_upsert_v148(p_feed uuid, p_run bigint, p_items jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_set gimi_v148_private.settings; v_left integer; v_new integer := 0; v_upd integer := 0; v_total integer; v_mapped integer;
begin
  perform gimi_v148_private.service_only();
  select * into v_set from gimi_v148_private.settings;
  create temp table if not exists shops_src_v148 (offer_key text, name text, price numeric, picture text, url text, gimi_category text) on commit drop;
  truncate shops_src_v148;
  insert into shops_src_v148
  select distinct on (left(i->>'id', 120)) left(i->>'id', 120), left(btrim(i->>'name'), 300), round((i->>'price')::numeric, 2),
         case when coalesce(i->>'picture', '') ~ '^https?://' then left(i->>'picture', 2000) else '' end, left(i->>'url', 2000), m.gimi_category
  from jsonb_array_elements(p_items) i
  join gimi_v148_private.cat_map(p_feed) m on m.cat_id = i->>'category'
  where coalesce(i->>'id', '') <> '' and char_length(btrim(coalesce(i->>'name', ''))) between 2 and 300
    and coalesce(i->>'url', '') ~ '^https?://' and (i->>'price') ~ '^[0-9]+(\.[0-9]+)?$' and (i->>'price')::numeric between 0.01 and 999999999
    and upper(coalesce(i->>'currency', 'RUB')) in ('RUB', 'RUR');
  get diagnostics v_mapped = row_count;
  update gimi_v148_private.items t set name = s.name, price = s.price, picture = s.picture, url = s.url, gimi_category = s.gimi_category, run_id = p_run, updated_at = now()
  from shops_src_v148 s where t.feed_id = p_feed and t.offer_key = s.offer_key;
  get diagnostics v_upd = row_count;
  select count(*) into v_total from gimi_v148_private.items;
  v_left := greatest(v_set.cap - v_total, 0);
  insert into gimi_v148_private.items(feed_id, offer_key, name, price, picture, url, gimi_category, run_id)
  select p_feed, s.offer_key, s.name, s.price, s.picture, s.url, s.gimi_category, p_run from shops_src_v148 s
  where not exists (select 1 from gimi_v148_private.items t where t.feed_id = p_feed and t.offer_key = s.offer_key)
  limit v_left;
  get diagnostics v_new = row_count;
  return jsonb_build_object('stored', v_new + v_upd, 'skipped', jsonb_array_length(p_items) - v_mapped,
    'capped', greatest((select count(*) from shops_src_v148) - v_upd - v_new, 0));
end $$;

create or replace function public.gimi_shops_finish_v148(p_feed uuid, p_run bigint, p_ok boolean, p_status text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_deleted integer := 0;
begin
  perform gimi_v148_private.service_only();
  if p_ok then
    -- Товары, которых нет в свежем фиде (или категория которых больше не сопоставлена), удаляются.
    delete from gimi_v148_private.items where feed_id = p_feed and run_id <> p_run;
    get diagnostics v_deleted = row_count;
  end if;
  update gimi_v148_private.feeds set last_import_at = now(), last_status = left(coalesce(p_status, ''), 500) || case when v_deleted > 0 then ', удалено устаревших ' || v_deleted else '' end, updated_at = now()
  where id = p_feed and run_id = p_run;
  return jsonb_build_object('ok', true, 'deleted', v_deleted);
end $$;

create or replace function gimi_v148_private.match(p_limit integer default 300) returns integer language plpgsql security definer set search_path = '' as $$
declare v_set gimi_v148_private.settings; r record; v_cats text[]; v_words text; v_and tsquery; v_or tsquery; v_stop tsquery; v_n integer; v_done integer := 0;
begin
  select * into v_set from gimi_v148_private.settings;
  delete from gimi_v148_private.clicks where created_at < now() - interval '400 days';
  delete from gimi_v148_private.views where day < current_date - 400;
  if not v_set.enabled then return 0; end if;
  select to_tsquery('russian', string_agg(w, ' | ')) into v_stop
  from (select regexp_replace(lower(s), '[^а-яёa-z0-9]+', '', 'g') w from unnest(v_set.stop_words) s) x where char_length(w) >= 2;
  for r in
    select q.id, q.title, q.category, q.budget from public.requests q
    left join gimi_v148_private.state s on s.request_id = q.id
    where q.status = 'open' and not coalesce(q.is_hidden, false)
      and q.created_at <= now() - interval '24 hours' and q.created_at > now() - interval '60 days'
      and (q.expires_at is null or q.expires_at > now())
      and not exists (select 1 from public.offers o where o.request_id = q.id)
      and not coalesce(s.dismissed, false)
      and (s.matched_at is null or s.matched_at < now() - interval '1 day')
    order by s.matched_at nulls first, q.created_at desc
    limit p_limit
  loop
    v_done := v_done + 1;
    delete from gimi_v148_private.picks where request_id = r.id;
    v_words := gimi_v148_private.words(r.title);
    v_cats := array(select k.name from gimi_v148_private.cats k where k.name = r.category or k.parent = r.category
                    or k.name = (select p.parent from gimi_v148_private.cats p where p.name = r.category));
    if v_words <> '' and cardinality(v_cats) > 0 then
      v_and := to_tsquery('russian', v_words);
      v_or := to_tsquery('russian', replace(v_words, ' & ', ' | '));
      if numnode(v_or) > 0 then
        insert into gimi_v148_private.picks(request_id, item_id, rank)
        select r.id, x.id, row_number() over (order by x.ord) from (
          select i.id, row_number() over (order by (i.tsv @@ v_and) desc, ts_rank_cd(i.tsv, v_or) desc,
                 case when coalesce(r.budget, 0) > 0 then abs(i.price - r.budget) else 0 end, i.id) ord
          from gimi_v148_private.items i join gimi_v148_private.feeds f on f.id = i.feed_id
          where gimi_v148_private.labelled(f) and i.gimi_category = any (v_cats)
            and (coalesce(r.budget, 0) <= 0 or i.price <= r.budget * 1.15)
            and i.tsv @@ v_or and (v_stop is null or not i.tsv @@ v_stop)
          order by 2 limit 6) x;
        get diagnostics v_n = row_count;
        if v_n < v_set.min_cards then delete from gimi_v148_private.picks where request_id = r.id; end if;
      end if;
    end if;
    insert into gimi_v148_private.state(request_id, matched_at) values (r.id, now())
      on conflict (request_id) do update set matched_at = now();
  end loop;
  return v_done;
end $$;

create or replace function public.gimi_shops_for_v148(p_request uuid, p_view boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_req public.requests; v_set gimi_v148_private.settings; v_items jsonb; v_n integer;
begin
  if v_uid is null then return jsonb_build_object('show', false); end if;
  select * into v_req from public.requests where id = p_request;
  if v_req.id is null or v_req.buyer_id <> v_uid or v_req.status <> 'open' then return jsonb_build_object('show', false); end if;
  select * into v_set from gimi_v148_private.settings;
  if not v_set.enabled then return jsonb_build_object('show', false); end if;
  if exists (select 1 from gimi_v148_private.state where request_id = p_request and dismissed) then return jsonb_build_object('show', false, 'dismissed', true); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'price', i.price, 'currency', i.currency, 'picture', i.picture,
           'shop', f.shop, 'advertiser', f.advertiser, 'erid', f.erid) order by p.rank), '[]'::jsonb), count(*)
    into v_items, v_n
  from gimi_v148_private.picks p join gimi_v148_private.items i on i.id = p.item_id join gimi_v148_private.feeds f on f.id = i.feed_id
  where p.request_id = p_request and gimi_v148_private.labelled(f);
  if v_n < v_set.min_cards then return jsonb_build_object('show', false); end if;
  if p_view then
    insert into gimi_v148_private.views(day, feed_id, category, n)
    select current_date, i.feed_id, i.gimi_category, 1 from gimi_v148_private.picks p join gimi_v148_private.items i on i.id = p.item_id
    where p.request_id = p_request group by i.feed_id, i.gimi_category
    on conflict (day, feed_id, category) do update set n = gimi_v148_private.views.n + 1;
  end if;
  return jsonb_build_object('show', true, 'items', v_items, 'has_offers', exists (select 1 from public.offers o where o.request_id = p_request));
end $$;

create or replace function public.gimi_shops_click_v148(p_item bigint, p_request uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_url text; v_param text; v_feed uuid; v_cat text;
begin
  perform gimi_v148_private.service_only();
  select i.url, f.subid_param, f.id, i.gimi_category into v_url, v_param, v_feed, v_cat
  from gimi_v148_private.picks p join gimi_v148_private.items i on i.id = p.item_id join gimi_v148_private.feeds f on f.id = i.feed_id
  where p.item_id = p_item and p.request_id = p_request and gimi_v148_private.labelled(f) and i.url ~ '^https?://';
  if v_url is null then return jsonb_build_object('ok', false); end if;
  insert into gimi_v148_private.clicks(item_id, request_id, feed_id, category) values (p_item, p_request, v_feed, v_cat);
  return jsonb_build_object('ok', true, 'url', v_url, 'param', v_param);
end $$;

revoke all on function gimi_v148_private.labelled(gimi_v148_private.feeds), gimi_v148_private.match(integer) from public, anon, authenticated;
revoke all on function public.gimi_shops_feeds_v148(), public.gimi_shops_upsert_v148(uuid, bigint, jsonb), public.gimi_shops_finish_v148(uuid, bigint, boolean, text), public.gimi_shops_click_v148(bigint, uuid) from public, anon, authenticated;
grant execute on function public.gimi_shops_feeds_v148(), public.gimi_shops_upsert_v148(uuid, bigint, jsonb), public.gimi_shops_finish_v148(uuid, bigint, boolean, text), public.gimi_shops_click_v148(bigint, uuid) to service_role;
revoke all on function public.gimi_shops_for_v148(uuid, boolean) from public, anon;
grant execute on function public.gimi_shops_for_v148(uuid, boolean) to authenticated;
drop function if exists gimi_v148_private.fresh(gimi_v148_private.feeds);

drop index if exists gimi_v148_private.clicks_token_v151;
drop index if exists gimi_v148_private.feeds_program_v151;
alter table gimi_v148_private.clicks drop column if exists token, drop column if exists program_id;
alter table gimi_v148_private.items drop column if exists stock;
alter table gimi_v148_private.feeds drop column if exists program_id, drop column if exists format, drop column if exists csv_map, drop column if exists cities, drop column if exists last_ok_at;
alter table gimi_v148_private.settings drop column if exists wait_hours, drop column if exists stale_days;
-- Данные не удаляются: схема gimmi_v151_biz переименовывается в архивную (gimmi_v151_biz_archive_<дата>), доступ клиентов к ней закрыт.
-- Повторное применение миграции создаст новую пустую схему; данные остаются в архиве до решения владельца.
do $$ declare a text := 'gimmi_v151_biz_archive_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS'); begin
  if exists (select 1 from pg_namespace where nspname = 'gimmi_v151_biz') then
    execute pg_catalog.format('alter schema %I rename to %I', 'gimmi_v151_biz', a);
    execute pg_catalog.format('revoke all on schema %I from public, anon, authenticated', a);
  end if;
end $$;
