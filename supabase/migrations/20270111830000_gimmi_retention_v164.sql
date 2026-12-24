-- ГИММИ 164.3.88 (аудит, п. 192): сроки хранения закрытых желаний и переписки — удаление доделано, но выключено.
--  • requests_closed — желания без сделки: год после закрытия, вместе с предложениями, перепиской и фото;
--  • deal_messages — переписка по завершённым и отменённым сделкам: 3 года после последнего сообщения;
--  • direct_messages — личные чаты: 3 года без новых сообщений.
-- За 30 дней до удаления участники получают уведомление. Файлы удаляет функция удаления аккаунта (очередь file_trash).
-- Включить можно только после новой редакции Политики, где названы эти сроки (needs_edition).
alter table gimmi_ops_v151.retention_rules add column if not exists warn interval;
alter table gimmi_ops_v151.retention_rules add column if not exists needs_edition boolean not null default false;
insert into gimmi_ops_v151.retention_rules (key, label, keep, enabled, deletes)
values ('deal_messages', 'Переписка по завершённым и отменённым сделкам', interval '3 years', false, true)
on conflict (key) do nothing;
update gimmi_ops_v151.retention_rules set deletes = true, warn = interval '30 days', needs_edition = true, updated_at = now()
 where key in ('requests_closed', 'deal_messages', 'direct_messages');

-- Кого уже предупредили: только номер записи, без пользователя.
create table gimmi_ops_v151.retention_warnings (
  rule text not null references gimmi_ops_v151.retention_rules (key) on delete cascade,
  target uuid not null,
  warned_at timestamptz not null default now(),
  primary key (rule, target)
);
alter table gimmi_ops_v151.retention_warnings enable row level security;
revoke all on gimmi_ops_v151.retention_warnings from public, anon, authenticated;

-- Файлы, у которых больше нет записи в базе: удаляет функция hochu-delete-account-v31 через Storage.
create table gimmi_ops_v151.file_trash (
  bucket text not null,
  path text not null,
  queued_at timestamptz not null default now(),
  primary key (bucket, path)
);
alter table gimmi_ops_v151.file_trash enable row level security;
revoke all on gimmi_ops_v151.file_trash from public, anon, authenticated;

-- Записи старше срока. p_ahead — насколько раньше срока смотреть (для предупреждения).
create or replace function gimmi_ops_v151.retention_due(p_rule text, p_ahead interval default interval '0')
returns table (target uuid, due_at timestamptz, users uuid[], title text)
language plpgsql stable security definer set search_path = '' as $function$
declare v_keep interval := (select r.keep from gimmi_ops_v151.retention_rules r where r.key = p_rule);
begin
  if p_rule = 'requests_closed' then
    return query
      select q.id, x.at + v_keep, array[q.buyer_id], q.title
        from public.requests q
        cross join lateral (select greatest(q.created_at, q.expired_at, q.last_confirmed_at,
            (select max(c.closed_at) from gimi_v117_private.closures c where c.request_id = q.id),
            (select max(o.created_at) from public.offers o where o.request_id = q.id),
            (select max(m.created_at) from public.offers o join public.messages m on m.offer_id = o.id where o.request_id = q.id)) as at) x
       where q.status <> 'open' and q.created_at < now() - v_keep + p_ahead and x.at < now() - v_keep + p_ahead
         and not exists (select 1 from public.deals d where d.request_id = q.id)
         and not exists (select 1 from public.hochu_reports h where h.status = 'new' and h.target_type = 'request' and h.target_id = q.id)
         and not exists (select 1 from public.offers o join hochu_social_private.campaigns c on c.offer_id = o.id where o.request_id = q.id)
         and not exists (select 1 from hochu_growth_private.recommendations g join hochu_growth_private.rewards w on w.recommendation_id = g.id where g.request_id = q.id);
  elsif p_rule = 'deal_messages' then
    return query
      select d.offer_id, x.at + v_keep, array[d.buyer_id, d.seller_id], (select r.title from public.requests r where r.id = d.request_id)
        from public.deals d
        cross join lateral (select max(m.created_at) as at from public.messages m where m.offer_id = d.offer_id) x
       where d.status in ('completed', 'cancelled') and x.at < now() - v_keep + p_ahead
         and not exists (select 1 from hochu_growth_private.cases c where c.deal_id = d.id and c.status = 'open')
         and not exists (select 1 from public.hochu_reports h where h.status = 'new' and h.target_type in ('offer', 'message')
                           and (h.target_id = d.offer_id or exists (select 1 from public.messages m where m.id = h.target_id and m.offer_id = d.offer_id)));
  elsif p_rule = 'direct_messages' then
    return query
      select c.id, x.at + v_keep, array[c.user_low, c.user_high], null::text
        from public.hochu_direct_chats_v237 c
        cross join lateral (select max(m.created_at) as at from public.hochu_direct_messages_v237 m where m.chat_id = c.id) x
       where x.at < now() - v_keep + p_ahead
         and not exists (select 1 from public.hochu_reports h where h.status = 'new' and h.target_type in ('direct', 'direct_message')
                           and (h.target_id = c.id or exists (select 1 from public.hochu_direct_messages_v237 m where m.id = h.target_id and m.chat_id = c.id)));
  end if;
end $function$;
revoke all on function gimmi_ops_v151.retention_due(text, interval) from public, anon, authenticated;

-- Предупредить тех, у кого срок подходит: одно уведомление человеку на правило за проход.
create or replace function gimmi_ops_v151.retention_warn(p_rule text, p_limit integer default 1000)
returns integer language plpgsql security definer set search_path = '' as $function$
declare v_warn interval := (select r.warn from gimmi_ops_v151.retention_rules r where r.key = p_rule); v_n integer;
begin
  -- Чат или желание ожили — прежнее предупреждение не действует.
  delete from gimmi_ops_v151.retention_warnings w where w.rule = p_rule
     and not exists (select 1 from gimmi_ops_v151.retention_due(p_rule, v_warn) d where d.target = w.target);
  with due as (
    select d.* from gimmi_ops_v151.retention_due(p_rule, v_warn) d
     where not exists (select 1 from gimmi_ops_v151.retention_warnings w where w.rule = p_rule and w.target = d.target)
     order by d.due_at limit p_limit
  ), marked as (
    insert into gimmi_ops_v151.retention_warnings (rule, target) select p_rule, due.target from due on conflict do nothing returning retention_warnings.target
  ), told as (
    insert into public.notifications (recipient_id, title, body)
    select u.id, case p_rule when 'requests_closed' then 'Скоро удалим старые желания' else 'Скоро удалим старую переписку' end,
      case p_rule
        when 'requests_closed' then 'Закрыты больше года и без сделки: ' || count(*) || ' (например, «' || pg_catalog.left(min(due.title), 80) || '»). Удалим вместе с предложениями и перепиской '
        when 'deal_messages' then 'Сделки, где три года нет сообщений: ' || count(*) || ' (например, «' || pg_catalog.left(coalesce(min(due.title), 'желание'), 80) || '»). Сама сделка останется, переписку удалим '
        else 'Личные чаты, где три года нет сообщений: ' || count(*) || '. Удалим ' end
      || pg_catalog.to_char(greatest(min(due.due_at), now() + v_warn) at time zone 'Europe/Moscow', 'DD.MM.YYYY')
      || ' или позже. Копию можно скачать в профиле: «Скачать мои данные».'
      from due join marked on marked.target = due.target cross join lateral unnest(due.users) as u(id)
     where exists (select 1 from auth.users a where a.id = u.id)
     group by u.id returning 1
  ) select count(*) into v_n from marked;
  return v_n;
end $function$;
revoke all on function gimmi_ops_v151.retention_warn(text, integer) from public, anon, authenticated;

-- Удалить то, о чём предупредили и у чего срок вышел.
create or replace function gimmi_ops_v151.retention_purge(p_rule text, p_limit integer default 200)
returns integer language plpgsql security definer set search_path = '' as $function$
declare v_warn interval := (select r.warn from gimmi_ops_v151.retention_rules r where r.key = p_rule); v_ids uuid[]; v_offers uuid[];
begin
  select array_agg(x.target) into v_ids from (
    select d.target from gimmi_ops_v151.retention_due(p_rule) d
      join gimmi_ops_v151.retention_warnings w on w.rule = p_rule and w.target = d.target
     where w.warned_at <= now() - v_warn order by d.due_at limit p_limit) x;
  if v_ids is null then return 0; end if;
  if p_rule = 'requests_closed' then
    select coalesce(array_agg(o.id), '{}') into v_offers from public.offers o where o.request_id = any (v_ids);
    insert into gimmi_ops_v151.file_trash (bucket, path)
      select 'hochu-request-images', p from public.requests q cross join lateral unnest(q.image_paths) p where q.id = any (v_ids)
      union select 'hochu-offer-images', i.path from public.offer_images i where i.offer_id = any (v_offers)
      union select h.bucket, h.path from gimmi_moderation.hidden_photos h where h.target_id = any (v_ids || v_offers)
      union select 'hochu-voice-v55', v.path from hochu_trade_private.voices v where v.kind = 'offer' and v.context_id = any (v_offers)
      on conflict do nothing;
    delete from gimmi_moderation.hidden_photos h where h.target_id = any (v_ids || v_offers);
    delete from hochu_social_private.ai_usage x where x.request_id = any (v_ids);
    delete from hochu_social_private.lead_access x where x.request_id = any (v_ids);
    delete from hochu_social_private.monitor_seen x where x.request_id = any (v_ids);
    delete from hochu_social_private.tasks x where x.request_id = any (v_ids);
    delete from public.requests q where q.id = any (v_ids);
  elsif p_rule = 'deal_messages' then
    insert into gimmi_ops_v151.file_trash (bucket, path)
      select 'hochu-voice-v55', v.path from hochu_trade_private.voices v where v.kind = 'offer' and v.context_id = any (v_ids) on conflict do nothing;
    delete from public.messages m where m.offer_id = any (v_ids);
  elsif p_rule = 'direct_messages' then
    insert into gimmi_ops_v151.file_trash (bucket, path)
      select 'hochu-chat-files-v30', f.path from hochu_service_private.chat_files f where f.chat_id = any (v_ids)
      union select 'hochu-voice-v55', v.path from hochu_trade_private.voices v where v.kind = 'direct' and v.context_id = any (v_ids)
      on conflict do nothing;
    delete from public.hochu_direct_chats_v237 c where c.id = any (v_ids);
  end if;
  delete from gimmi_ops_v151.retention_warnings w where w.rule = p_rule and w.target = any (v_ids);
  return cardinality(v_ids);
end $function$;
revoke all on function gimmi_ops_v151.retention_purge(text, integer) from public, anon, authenticated;

create or replace function gimmi_ops_v151.task_gimmi_retention_v157()
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare r gimmi_ops_v151.retention_rules; v_n bigint; v_del bigint; v_warned integer; v_out jsonb := '{}'::jsonb;
begin
  for r in select * from gimmi_ops_v151.retention_rules order by key loop
    v_del := 0; v_warned := 0;
    if r.key = 'notifications_read' then
      if r.enabled and r.deletes then
        with d as (select n.id from public.notifications n where n.read_at is not null and n.read_at < now() - r.keep limit 5000)
        delete from public.notifications n using d where n.id = d.id;
        get diagnostics v_del = row_count;
      end if;
      select count(*) into v_n from public.notifications n where n.read_at is not null and n.read_at < now() - r.keep;
    elsif r.key = 'wish_views' then
      if r.enabled and r.deletes then
        with d as (select w.request_id, w.viewer from gimi_v143_private.wish_views w where w.seen_at < now() - r.keep limit 5000)
        delete from gimi_v143_private.wish_views w using d where w.request_id = d.request_id and w.viewer = d.viewer;
        get diagnostics v_del = row_count;
      end if;
      select count(*) into v_n from gimi_v143_private.wish_views w where w.seen_at < now() - r.keep;
    elsif r.key in ('requests_closed', 'deal_messages', 'direct_messages') then
      if r.enabled and r.deletes and not r.needs_edition then
        v_del := gimmi_ops_v151.retention_purge(r.key);
        v_warned := gimmi_ops_v151.retention_warn(r.key);
      end if;
      select count(*) into v_n from gimmi_ops_v151.retention_due(r.key);
    else
      v_n := null;
    end if;
    update gimmi_ops_v151.retention_rules set candidates = v_n, counted_at = now(), deleted_total = deleted_total + v_del where key = r.key;
    v_out := v_out || jsonb_build_object(r.key, jsonb_build_object('candidates', v_n, 'deleted', v_del, 'warned', v_warned));
  end loop;
  return v_out;
end $function$;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Панель владельца: правило, которому нужна новая редакция Политики, включить нельзя.
select pg_temp.patch('gimmi_core.gimmi_ops_rules(text,jsonb)', '''enabled'', r.enabled, ''deletes'', r.deletes,', '''enabled'', r.enabled, ''deletes'', r.deletes, ''needs_edition'', r.needs_edition,');
select pg_temp.patch('gimmi_core.gimmi_ops_rules(text,jsonb)', '  update gimmi_ops_v151.retention_rules set enabled = v_on', '  if v_on and coalesce((select r.needs_edition from gimmi_ops_v151.retention_rules r where r.key = v_key), false) then
    raise exception ''Сначала новая редакция Политики: в ней должны быть названы эти сроки'' using errcode = ''55000'';
  end if;
  update gimmi_ops_v151.retention_rules set enabled = v_on');
-- Функция удаления аккаунта заодно убирает файлы из очереди.
select pg_temp.patch('hochu_deletion_private.worker(text,jsonb)', ' select * into j from hochu_deletion_private.jobs where id=(p_data->>''id'')::uuid for update;', ' if p_action=''trash'' then return coalesce((select jsonb_agg(x) from(select bucket,path from gimmi_ops_v151.file_trash order by queued_at limit 100)x),''[]''::jsonb);
 elsif p_action=''trash_ack'' then delete from gimmi_ops_v151.file_trash f using jsonb_to_recordset(p_data->''files'') x(bucket text,path text) where f.bucket=x.bucket and f.path=x.path;return ''{}''::jsonb;end if;
 select * into j from hochu_deletion_private.jobs where id=(p_data->>''id'')::uuid for update;');
select pg_temp.patch('gimmi_ops_v151.task_hochu_account_deletion_v31()', 'where stage <> ''done'')', 'where stage <> ''done'') or exists (select 1 from gimmi_ops_v151.file_trash)');
update gimmi_ops_v151.tasks set guard = 'exists (select 1 from hochu_deletion_private.jobs where stage <> ''done'') or exists (select 1 from gimmi_ops_v151.file_trash)'
 where name = 'hochu-account-deletion-v31';
