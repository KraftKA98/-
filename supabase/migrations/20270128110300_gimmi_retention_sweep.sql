-- Аудит 116, п. 727. Уборка по срокам: порциями по 5 000, пока есть работа или не вышло время, а не одна порция в сутки.
-- Новое правило notifications_unread (видно и выключается в CONTROL → «Сроки хранения»): непрочитанные уведомления —
-- 180 дней, кроме сделок, споров, решений модерации и всего, о чём надо узнать и через год.
-- Служебные журналы без срока получили его здесь же: лимиты отправки и гостевые просмотры — 2 дня (сверяются с последней
-- минутой, часом или сутками), отметки «об этом желании уже сообщали» — 30 дней после закрытия желания.
-- Политика не меняется: «данные аккаунта — до удаления аккаунта или достижения цели обработки»; срок записан в docs/data-registry.md.

set local lock_timeout = '2s';
insert into gimmi_ops_v151.retention_rules (key, label, keep, enabled, deletes) values
  ('notifications_unread', 'Непрочитанные уведомления, кроме сделок, споров, модерации и сообщений', interval '180 days', true, true)
on conflict (key) do nothing;

-- Непрочитанные уведомления, которые можно убрать по сроку. Остаётся всё, о чём человеку надо узнать и через год:
-- сделка (по ссылке или по словам), спор, жалоба, решение модератора, сообщение, звонок, гарантия, документы, безопасность.
-- Уведомление без ссылки на желание, предложение или вопрос убирается только из короткого списка: незнакомое не трогаем.
create or replace function gimmi_ops_v151.gimmi_notices_stale(p_keep interval, p_limit integer default null)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select n.id from public.notifications n
   where n.read_at is null and n.created_at < now() - p_keep
     and n.title !~* '(сделк|сделок|спор|претензи|жалоб|модерат|провер|скрыт|нарушен|ограничен|снова вид|опубликован|не прош|гаранти|документ|поддержк|обращени|безопасност|сообщени|звон|удал|услови|заказ|работ|выбрано|отзыв|соглас|владел|скидк)'
     and case when n.kind in ('crowd', 'meet', 'seat', 'moved', 'repeat') then true
              when n.kind is not null then false
              else n.request_id is not null or n.offer_id is not null or n.question_id is not null or n.title = 'Неделя в твоих разделах' end
     and not exists (select 1 from public.deals d where d.offer_id = n.offer_id)
     and not exists (select 1 from public.deals d where d.request_id = n.request_id and d.buyer_id = n.recipient_id)
     and not exists (select 1 from public.deals d where d.request_id = n.request_id and d.seller_id = n.recipient_id)
   limit p_limit
$$;
comment on function gimmi_ops_v151.gimmi_notices_stale(interval, integer) is 'Аудит 116, п. 727: непрочитанные уведомления старше срока, которые можно убрать.';
revoke all on function gimmi_ops_v151.gimmi_notices_stale(interval, integer) from public, anon, authenticated;

-- Одна порция по правилу или журналу: сколько строк удалено.
create or replace function gimmi_ops_v151.gimmi_retention_batch(p_key text, p_keep interval, p_limit integer default 5000)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_n bigint := 0;
begin
  if p_key = 'notifications_read' then
    with d as (select n.id from public.notifications n where n.read_at < now() - p_keep limit p_limit)
    delete from public.notifications n using d where n.id = d.id;
  elsif p_key = 'notifications_unread' then
    delete from public.notifications n using gimmi_ops_v151.gimmi_notices_stale(p_keep, p_limit) d where n.id = d and n.read_at is null;
  elsif p_key = 'wish_views' then
    with d as (select w.request_id, w.viewer from gimi_v143_private.wish_views w where w.seen_at < now() - p_keep limit p_limit)
    delete from gimi_v143_private.wish_views w using d where w.request_id = d.request_id and w.viewer = d.viewer;
  elsif p_key = 'send_limits' then
    with d as (select e.id from public.hochu_rate_events_v15 e where e.created_at < now() - p_keep limit p_limit)
    delete from public.hochu_rate_events_v15 e using d where e.id = d.id;
  elsif p_key = 'guest_views' then
    -- Отпечатки берутся с замком и без ожидания: счётчик, который меняется прямо сейчас, останется.
    with d as (select g.k from gimmi_v157_private.guest_view_rate g where g.window_start < now() - p_keep limit p_limit for update skip locked)
    delete from gimmi_v157_private.guest_view_rate g using d where g.k = d.k;
  elsif p_key = 'search_told' then
    with d as (select t.user_id, t.request_id from hochu_search_private.notified_requests t join public.requests r on r.id = t.request_id
                where r.status <> 'open' and greatest(r.created_at, r.expired_at, r.last_confirmed_at) < now() - p_keep
                  and not exists (select 1 from gimi_v117_private.closures c where c.request_id = r.id and c.closed_at >= now() - p_keep) limit p_limit)
    delete from hochu_search_private.notified_requests t using d where t.user_id = d.user_id and t.request_id = d.request_id;
  else
    raise exception 'Неизвестное правило уборки: %', p_key using errcode = '22023';
  end if;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
comment on function gimmi_ops_v151.gimmi_retention_batch(text, interval, integer) is 'Аудит 116, п. 727: одна порция уборки по сроку хранения.';
revoke all on function gimmi_ops_v151.gimmi_retention_batch(text, interval, integer) from public, anon, authenticated;

create or replace function gimmi_ops_v151.task_gimmi_retention_v157()
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare r record; v_n bigint; v_del bigint; v_part bigint; v_warned integer; v_out jsonb := '{}'::jsonb;
  v_until constant timestamptz := clock_timestamp() + interval '20 seconds';  -- у прохода диспетчера 50 секунд на все задачи
begin
  for r in select q.* from (
    select x.key, x.keep, x.enabled and x.deletes as active, x.needs_edition from gimmi_ops_v151.retention_rules x
    union all select j.key, j.keep, true, false from (values ('send_limits', interval '2 days'), ('guest_views', interval '2 days'), ('search_told', interval '30 days')) j(key, keep)) q
    order by q.key = 'guest_views', q.key  -- счётчики гостей — последними: их строки не должны ждать конца всей уборки
  loop
    v_del := 0; v_warned := 0; v_n := null;
    if r.key in ('requests_closed', 'deal_messages', 'direct_messages') then
      if r.active and not r.needs_edition then
        v_del := gimmi_ops_v151.retention_purge(r.key);
        v_warned := gimmi_ops_v151.retention_warn(r.key);
      end if;
      select count(*) into v_n from gimmi_ops_v151.retention_due(r.key);
    elsif r.key in ('notifications_read', 'notifications_unread', 'wish_views', 'send_limits', 'guest_views', 'search_told') then
      -- Хотя бы одна порция — каждому, даже когда время вышло: иначе последние по списку не дождались бы очереди.
      while r.active loop
        v_part := gimmi_ops_v151.gimmi_retention_batch(r.key, r.keep);
        v_del := v_del + v_part;
        exit when v_part < 5000 or clock_timestamp() > v_until;
      end loop;
      if r.key = 'notifications_read' then
        select count(*) into v_n from public.notifications n where n.read_at < now() - r.keep;
      elsif r.key = 'notifications_unread' then
        select count(*) into v_n from gimmi_ops_v151.gimmi_notices_stale(r.keep);
      elsif r.key = 'wish_views' then
        select count(*) into v_n from gimi_v143_private.wish_views w where w.seen_at < now() - r.keep;
      end if;
    end if;
    update gimmi_ops_v151.retention_rules set candidates = v_n, counted_at = now(), deleted_total = deleted_total + v_del where key = r.key;
    v_out := v_out || jsonb_build_object(r.key, jsonb_build_object('candidates', v_n, 'deleted', v_del, 'warned', v_warned));
  end loop;
  return v_out;
end $function$;
revoke all on function gimmi_ops_v151.task_gimmi_retention_v157() from public, anon, authenticated;
