-- Аудит 119, п. 829: утром на телефон уходит только нужное и ещё актуальное.
-- Отложенное с ночи (и «не чаще раза в час») перед отправкой проверяется по самому уведомлению: прочитано на сайте или
-- потеряло смысл (торги кончились или цена снова лучшая, желание закрыто, предложение снято, подтверждение покупки
-- закрылось) — не присылаем. Не осталось ничего — отправки нет. Деньги, споры, безопасность, решения модератора и
-- незнакомые виды (gimmi_push.topic пусто) уходят всегда. Уведомления в колокольчике не меняются.
-- Новая настройка night_trades, по умолчанию выключена: «цену перебили» в торгах, которые кончатся до 8 утра, — сразу.
set local lock_timeout = '2s';

alter table gimmi_push.prefs add column if not exists night_trades boolean not null default false;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

create or replace function gimmi_push.stale(p_tag text)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select coalesce((select case
      when gimmi_push.topic(n.title) is null then false
      when n.read_at is not null then true
      when n.title = 'Твою цену перебили' then a.ends_at is null or a.ends_at <= now() or r.status is distinct from 'open' or r.is_hidden
        or exists (select 1 from public.deals d where d.request_id = r.id and d.status <> 'cancelled')
        or not exists (select 1 from public.offers c where c.request_id = r.id and c.price < o.price and hochu_auction_private.counts(c.id, c.seller_id, r.buyer_id))
      when n.title ~ '^Новое предложение($| по твоему желанию$)' then o.id is null or r.status is distinct from 'open' or r.is_hidden
        or exists (select 1 from public.deals d where d.request_id = r.id and d.status <> 'cancelled')
        or exists (select 1 from gimmi_market.price_asks k where k.offer_id = o.id and k.reason is not null)
        or exists (select 1 from hochu_auction_private.withdrawn w where w.offer_id = o.id)
        or not public.gimmi_offer_visible_v151(o.id)
      when n.title = 'Покупатель снова выбирает' then r.status is distinct from 'open' or r.is_hidden
      when gimmi_push.topic(n.title) = 'news' and r.buyer_id <> n.recipient_id then r.status <> 'open' or r.is_hidden or r.expires_at <= now()
      when n.kind = 'crowd' and n.title ~ '^(Подтверди совместную|Совместная покупка ждёт|Открыто подтверждение)' then not exists (
        select 1 from gimmi_crowd.notice_links l join public.hochu_crowd_deals_v210 d on d.id = l.deal_id where l.notification_id = n.id and d.status = 'confirming')
      when n.kind = 'crowd' and n.title ~ '^Совместная покупка: (набралось|есть цена)' then not exists (
        select 1 from public.hochu_crowd_campaigns_v200 c where c.id = n.ref and c.status = 'open')
      else false end
    from public.notifications n
    left join public.offers o on o.id = n.offer_id
    left join public.requests r on r.id = coalesce(n.request_id, o.request_id)
    left join hochu_auction_private.auctions a on a.request_id = r.id
    where n.id = case when p_tag ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then p_tag::uuid end), false)
$$;
revoke all on function gimmi_push.stale(text) from public, anon, authenticated;

-- Торги кончатся раньше, чем пройдут тихие часы человека (8 утра по его поясу), и он просил об этом сразу.
create or replace function gimmi_push.night_trade(p_user uuid, p_title text, p_offer uuid)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select p_title = 'Твою цену перебили' and exists (
    select 1 from gimmi_push.prefs p join public.offers o on o.id = p_offer join hochu_auction_private.auctions a on a.request_id = o.request_id
     where p.user_id = p_user and p.night_trades and a.ends_at > now()
       and a.ends_at at time zone p.tz <= pg_catalog.date_trunc('day', now() at time zone p.tz + interval '2 hours') + interval '8 hours')
$$;
revoke all on function gimmi_push.night_trade(uuid, text, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION gimmi_push.flush()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p record; u record; sent integer := 0;
begin
  delete from gimmi_push.held where created_at < now() - interval '3 days';
  for p in select h.user_id, bool_or(h.why = 'quiet') as has_quiet from gimmi_push.held h group by h.user_id loop
    if gimmi_push.quiet_now(p.user_id) then continue; end if;
    if not p.has_quiet and exists (select 1 from gimmi_push.prefs s where s.user_id = p.user_id and s.match_sent_at > now() - interval '1 hour') then continue; end if;
    -- Аудит 119, п. 829: прочитанное на сайте и потерявшее смысл не присылаем; не осталось ничего — не присылаем вовсе.
    delete from gimmi_push.held h where h.user_id = p.user_id and gimmi_push.stale(h.tag);
    select h.user_id, count(*) as n, max(h.id) as last_id, min(h.id) as first_id,
           (array_agg(h.title order by h.id))[1] as title, (array_agg(h.body order by h.id))[1] as body,
           (array_agg(h.tag order by h.id))[1] as tag, bool_or(h.why = 'hour') as has_hour,
           (select string_agg(t, '; ') from (select distinct x.title as t from gimmi_push.held x where x.user_id = h.user_id limit 3) d) as titles
      into u from gimmi_push.held h where h.user_id = p.user_id group by h.user_id;
    if not found then continue; end if;
    begin
      if u.n = 1 then
        perform gimmi_push.deliver(u.user_id, u.title, u.body, coalesce(u.tag, 'held-' || u.first_id));
      else
        perform gimmi_push.deliver(u.user_id, 'ГИММИ: новых уведомлений — ' || u.n, left(u.titles, 300), 'digest-' || u.last_id);
      end if;
    exception when others then
      raise warning 'gimmi_push.flush: %', sqlerrm;
    end;
    if u.has_hour then
      insert into gimmi_push.prefs (user_id, match_sent_at) values (u.user_id, now())
      on conflict (user_id) do update set match_sent_at = excluded.match_sent_at;
    end if;
    delete from gimmi_push.held where user_id = u.user_id and id <= u.last_id;
    sent := sent + 1;
  end loop;
  return sent;
end $function$;

select pg_temp.patch('gimi_private.push_on_notification_v67()',
  'new.id::text, new.offer_id is not null and new.title = ''Новое сообщение'' and exists',
  'new.id::text, gimmi_push.night_trade(new.recipient_id, new.title, new.offer_id) or new.offer_id is not null and new.title = ''Новое сообщение'' and exists');

-- Новый параметр со значением по умолчанию: выложенный сайт зовёт функцию по-старому, именованными параметрами.
drop function if exists public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean);
CREATE OR REPLACE FUNCTION public.gimmi_push_prefs(p_tz text DEFAULT NULL::text, p_quiet boolean DEFAULT NULL::boolean, p_weekly boolean DEFAULT NULL::boolean, p_topics jsonb DEFAULT NULL::jsonb, p_names boolean DEFAULT NULL::boolean, p_night_trades boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_tz text; r gimmi_push.prefs; v_off text[]; v_on text[];
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if p_tz is not null and char_length(p_tz) <= 64 then
    select name into v_tz from pg_catalog.pg_timezone_names where name = p_tz;
  end if;
  if jsonb_typeof(p_topics) = 'object' then
    select coalesce(array_agg(t.key) filter (where t.value = 'false'::jsonb), '{}'), coalesce(array_agg(t.key) filter (where t.value = 'true'::jsonb), '{}')
      into v_off, v_on
      from jsonb_each(p_topics) t where t.key in ('deals', 'chat', 'meet', 'news');
  end if;
  insert into gimmi_push.prefs (user_id, tz, quiet, weekly, off, names, night_trades)
  values (v_uid, coalesce(v_tz, 'Europe/Moscow'), coalesce(p_quiet, true), coalesce(p_weekly, true), coalesce(v_off, '{}'), coalesce(p_names, true), coalesce(p_night_trades, false))
  on conflict (user_id) do update set tz = coalesce(v_tz, gimmi_push.prefs.tz), quiet = coalesce(p_quiet, gimmi_push.prefs.quiet),
    weekly = coalesce(p_weekly, gimmi_push.prefs.weekly),
    off = array(select x from unnest(gimmi_push.prefs.off || coalesce(v_off, '{}')) x where x <> all (coalesce(v_on, '{}')) group by x order by x),
    names = coalesce(p_names, gimmi_push.prefs.names),
    night_trades = coalesce(p_night_trades, gimmi_push.prefs.night_trades),
    updated_at = now()
  returning * into r;
  -- sections: сводка касается только тех, кто выбрал разделы продавца; остальным настройку не показываем.
  return jsonb_build_object('tz', r.tz, 'quiet', r.quiet, 'weekly', r.weekly, 'names', r.names, 'night_trades', r.night_trades,
    'sections', exists (select 1 from public.seller_subscriptions s where s.seller_id = v_uid and s.enabled),
    'topics', jsonb_build_object('deals', 'deals' <> all (r.off), 'chat', 'chat' <> all (r.off), 'meet', 'meet' <> all (r.off), 'news', 'news' <> all (r.off)));
end $function$;
revoke all on function public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean, boolean) from public, anon;
grant execute on function public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean, boolean) to authenticated;

notify pgrst, 'reload schema';
