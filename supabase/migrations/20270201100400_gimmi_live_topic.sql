-- Аудит 164.3.136. DB-001: живые обновления через личную закрытую тему «user:<id>» вместо подписок на таблицы.
-- База сама шлёт получателю короткое событие: таблица, вид, номера строк. Содержимое сайт берёт обычным запросом под RLS,
-- поэтому в теме нет ни текстов сообщений, ни цен. realtime.send — строка в той же транзакции: отменилась запись — нет и события;
-- своя очередь (gimmi_outbox) здесь дала бы задержку. Выключатель live_topic выключен; публикация таблиц остаётся — это путь назад.
set local lock_timeout = '2s';

create schema gimmi_live;
revoke all on schema gimmi_live from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title) values ('gimmi_live', 'chat', 'none', 'Живые обновления: личная тема человека, строк не хранит');

-- После выключения события идут ещё сутки: открытые вкладки успевают перейти на прежний способ.
create or replace function gimmi_live.active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from gimmi_v156_private.flags f where f.key = 'live_topic'
    and (f.enabled or f.updated_by is not null and f.updated_at > now() - interval '1 day')) $$;
revoke all on function gimmi_live.active() from public, anon, authenticated;

create or replace function gimmi_live.tell() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_to uuid[]; v_more jsonb := '{}'; v uuid;
begin
  if not gimmi_live.active() or (tg_op = 'UPDATE' and new is not distinct from old) then return null; end if;
  case tg_table_name
    when 'notifications' then
      v_to := array[new.recipient_id];
      v_more := jsonb_build_object('offer_id', new.offer_id, 'request_id', new.request_id)
        || case when new.title = 'Входящий звонок' then jsonb_build_object('title', new.title) else '{}'::jsonb end;  -- звонок ждёт ответа сразу
    when 'messages' then
      select array[o.seller_id, r.buyer_id] into v_to from public.offers o join public.requests r on r.id = o.request_id where o.id = new.offer_id;
      v_more := jsonb_build_object('offer_id', new.offer_id);
    when 'hochu_direct_messages_v237' then
      select array[c.user_low, c.user_high] into v_to from public.hochu_direct_chats_v237 c where c.id = new.chat_id;
      v_more := jsonb_build_object('chat_id', new.chat_id);
    when 'hochu_direct_chats_v237' then
      v_to := array[new.user_low, new.user_high];
      v_more := jsonb_build_object('user_low', new.user_low, 'user_high', new.user_high);
    when 'offers' then
      select array[new.seller_id, r.buyer_id] into v_to from public.requests r where r.id = new.request_id;
    when 'deals' then v_to := array[new.buyer_id, new.seller_id];
    when 'requests' then v_to := array[new.buyer_id];
  end case;
  for v in select distinct x from unnest(v_to) x where x is not null loop
    perform realtime.send(jsonb_build_object('table', tg_table_name, 'type', tg_op, 'at', clock_timestamp(), 'row', jsonb_build_object('id', new.id) || v_more),
      'row', 'user:' || v, true);
  end loop;
  return null;
exception when others then
  raise warning 'gimmi_live: %', sqlerrm;  -- событие — удобство: запись человека из-за него не отменяется
  return null;
end $$;
revoke all on function gimmi_live.tell() from public, anon, authenticated;

create trigger zz_live after insert or update on public.notifications for each row execute function gimmi_live.tell();
create trigger zz_live after insert on public.messages for each row execute function gimmi_live.tell();
create trigger zz_live after insert on public.hochu_direct_messages_v237 for each row execute function gimmi_live.tell();
create trigger zz_live after insert on public.hochu_direct_chats_v237 for each row execute function gimmi_live.tell();
create trigger zz_live after insert or update on public.offers for each row execute function gimmi_live.tell();
create trigger zz_live after insert or update on public.deals for each row execute function gimmi_live.tell();
create trigger zz_live after insert or update on public.requests for each row execute function gimmi_live.tell();

-- Слушать можно только свою тему и только с пройденным вторым шагом. Правила на запись нет: с сайта в тему никто не пишет.
create policy gimmi_live_own on realtime.messages for select to authenticated using (
  extension = 'broadcast' and (select realtime.topic()) = 'user:' || (select auth.uid())::text
  and (select hochu_deletion_private.allowed()) and (select gimmi_access.allowed()));

insert into gimmi_v156_private.flags (key, enabled, description) values
  ('live_topic', false, 'Живые обновления через личную тему человека вместо подписок на таблицы')
on conflict (key) do nothing;
