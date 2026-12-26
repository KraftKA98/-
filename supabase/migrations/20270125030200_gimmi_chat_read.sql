-- ГИММИ 164 (новый аудит, п. 454): сервер помнит, до какого сообщения человек дочитал переписку по предложению.
-- Раньше открытая и прочитанная переписка ничего не меняла: уведомление «Новое сообщение» оставалось непрочитанным,
-- дело «ответить» в «Моих делах» не гасло, а число у «Чатов» считало только личные чаты.
--   • gimmi_market.chat_reads — отметка «дочитал до» на пару человек + предложение (удаляется вместе с аккаунтом и предложением);
--   • gimmi_chat_read(предложение) — участник переписки отмечает её прочитанной: ставит отметку и гасит свои уведомления
--     «Новое сообщение» по этому предложению. Собеседнику «прочитано» не показывается;
--   • gimmi_market.chat_unread(человек) — сколько непрочитанных сообщений в каждой его переписке (для числа у «Чатов»).
-- Уже выложенный сайт новую функцию не вызывает и работает как раньше.
create table if not exists gimmi_market.chat_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  offer_id uuid not null references public.offers(id) on delete cascade,
  read_at timestamptz not null default clock_timestamp(),
  primary key (user_id, offer_id)
);
create index if not exists chat_reads_offer on gimmi_market.chat_reads (offer_id);
alter table gimmi_market.chat_reads enable row level security;
revoke all on gimmi_market.chat_reads from public, anon, authenticated;
comment on table gimmi_market.chat_reads is 'Новый аудит, п. 454: до какого времени человек дочитал переписку по предложению.';

-- Непрочитанное: сообщения второй стороны новее отметки. Покупателю пишут продавец и его сотрудники, продавцу — покупатель.
create or replace function gimmi_market.chat_unread(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select o.id as offer_id, r.buyer_id, false as buyer
      from public.offers o join public.requests r on r.id = o.request_id
     where o.seller_id = p_user
    union all
    select o.id, r.buyer_id, true
      from public.requests r join public.offers o on o.request_id = r.id
     where r.buyer_id = p_user and o.seller_id is distinct from p_user
  ), counted as (
    select t.offer_id, (select count(*) from public.messages m
                         where m.offer_id = t.offer_id
                           and case when t.buyer then m.sender_id <> p_user else m.sender_id = t.buyer_id end
                           and m.created_at > coalesce(k.read_at, '-infinity'::timestamptz)) as n
      from mine t
      left join gimmi_market.chat_reads k on k.user_id = p_user and k.offer_id = t.offer_id
  )
  select coalesce(jsonb_object_agg(c.offer_id, c.n), '{}'::jsonb) from counted c where c.n > 0
$$;
revoke all on function gimmi_market.chat_unread(uuid) from public, anon, authenticated;

create or replace function public.gimmi_chat_read(p_offer uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_at timestamptz := clock_timestamp();
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if not exists (select 1 from public.offers o join public.requests r on r.id = o.request_id
                  where o.id = p_offer and v_uid in (o.seller_id, r.buyer_id)) then
    raise exception 'Переписка недоступна' using errcode = '42501';
  end if;
  insert into gimmi_market.chat_reads as k (user_id, offer_id, read_at) values (v_uid, p_offer, v_at)
  on conflict (user_id, offer_id) do update set read_at = excluded.read_at where k.read_at < excluded.read_at;
  update public.notifications n set read_at = v_at
   where n.recipient_id = v_uid and n.offer_id = p_offer and n.read_at is null and n.title like 'Новое сообщение%'
     and n.created_at <= v_at;
  return jsonb_build_object('chats', gimmi_market.chat_unread(v_uid));
end $$;
revoke all on function public.gimmi_chat_read(uuid) from public, anon;
grant execute on function public.gimmi_chat_read(uuid) to authenticated;
comment on function public.gimmi_chat_read(uuid) is 'Новый аудит, п. 454: участник дочитал переписку по предложению — отметка и погашенные уведомления «Новое сообщение».';

-- Прежние переписки считаются прочитанными на момент включения; там, где у человека висит непрочитанное уведомление
-- «Новое сообщение», отметка ставится перед ним — число у «Чатов» совпадает с колокольчиком.
insert into gimmi_market.chat_reads (user_id, offer_id, read_at)
select x.user_id, x.offer_id,
       coalesce((select min(n.created_at) - interval '1 second' from public.notifications n
                  where n.recipient_id = x.user_id and n.offer_id = x.offer_id and n.read_at is null and n.title like 'Новое сообщение%'),
                clock_timestamp())
  from (
    select o.seller_id as user_id, o.id as offer_id from public.offers o
     where exists (select 1 from public.messages m where m.offer_id = o.id)
    union
    select r.buyer_id, o.id from public.offers o join public.requests r on r.id = o.request_id
     where exists (select 1 from public.messages m where m.offer_id = o.id)
  ) x
 where x.user_id is not null and exists (select 1 from auth.users u where u.id = x.user_id)
on conflict do nothing;
