-- ГИММИ 164.3.115: «Скрыть» для групп совместной покупки и встреч «Идём вместе» (просьба владельца 27.12.2026).
-- Скрытые желания остаются в hochu_workspace_private.hidden; здесь — такая же личная отметка для групп и встреч.
-- Ничего не удаляется и никому не сообщается: карточка просто не показывается этому человеку в общей ленте.
-- Удаляется вместе с аккаунтом, группой или встречей (каскад).

create table hochu_workspace_private.hidden_cards (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  campaign_id uuid references public.hochu_crowd_campaigns_v200(id) on delete cascade,
  meet_id uuid references gimi_meet_private.meets(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint hidden_cards_one check (num_nonnulls(campaign_id, meet_id) = 1),
  constraint hidden_cards_campaign unique (user_id, campaign_id),
  constraint hidden_cards_meet unique (user_id, meet_id)
);
create index hidden_cards_campaign_idx on hochu_workspace_private.hidden_cards (campaign_id) where campaign_id is not null;
create index hidden_cards_meet_idx on hochu_workspace_private.hidden_cards (meet_id) where meet_id is not null;
alter table hochu_workspace_private.hidden_cards enable row level security;
create policy deny_client on hochu_workspace_private.hidden_cards to anon, authenticated using (false) with check (false);
revoke all on table hochu_workspace_private.hidden_cards from public, anon, authenticated;
comment on table hochu_workspace_private.hidden_cards is 'Группы и встречи, которые человек скрыл из своей ленты. Видит и меняет только он сам: gimmi_hidden, gimmi_hide';

-- Скрыть (p_hidden = true) или вернуть группу (crowd) либо встречу (meet).
create function public.gimmi_hide(p_kind text, p_id uuid, p_hidden boolean default true)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v uuid := (select auth.uid());
  v_owner uuid;
begin
  if v is null or not public.hochu_account_active_v10() then
    raise exception 'Нужен вход в аккаунт' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('crowd', 'meet') then
    raise exception 'Скрыть можно группу или встречу' using errcode = '22023';
  end if;
  if not coalesce(p_hidden, true) then
    delete from hochu_workspace_private.hidden_cards h where h.user_id = v and case p_kind when 'crowd' then h.campaign_id else h.meet_id end = p_id;
    return false;
  end if;
  if p_kind = 'crowd' then
    select c.creator_id into v_owner from public.hochu_crowd_campaigns_v200 c where c.id = p_id;
  else
    select m.author_id into v_owner from gimi_meet_private.meets m where m.id = p_id;
  end if;
  if not found then
    raise exception '%', case p_kind when 'crowd' then 'Группа недоступна' else 'Встреча недоступна' end using errcode = 'P0001';
  end if;
  if v_owner = v then
    raise exception '%', case p_kind when 'crowd' then 'Свою группу скрыть нельзя' else 'Свою встречу скрыть нельзя' end using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v::text || ':hidden_cards', 0));
  if (select count(*) from hochu_workspace_private.hidden_cards h where h.user_id = v) >= 500 then
    raise exception 'До 500 скрытых групп и встреч' using errcode = 'P0001';
  end if;
  insert into hochu_workspace_private.hidden_cards (user_id, campaign_id, meet_id)
    values (v, case p_kind when 'crowd' then p_id end, case p_kind when 'meet' then p_id end)
    on conflict do nothing;
  return true;
end;
$$;
comment on function public.gimmi_hide(text, uuid, boolean) is '164.3.115: скрыть чужую группу или встречу из своей ленты либо вернуть. Только вошедшему и только для себя.';
revoke all on function public.gimmi_hide(text, uuid, boolean) from public, anon;
grant execute on function public.gimmi_hide(text, uuid, boolean) to authenticated, service_role;

-- Что человек скрыл: [{kind, id, title}], новые сверху.
create function public.gimmi_hidden()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', case when h.meet_id is null then 'crowd' else 'meet' end,
                                               'id', coalesce(h.campaign_id, h.meet_id), 'title', coalesce(c.title, m.title)) order by h.id desc), '[]'::jsonb)
    from hochu_workspace_private.hidden_cards h
    left join public.hochu_crowd_campaigns_v200 c on c.id = h.campaign_id
    left join gimi_meet_private.meets m on m.id = h.meet_id
   where h.user_id = (select auth.uid());
$$;
comment on function public.gimmi_hidden() is '164.3.115: свои скрытые группы и встречи.';
revoke all on function public.gimmi_hidden() from public, anon;
grant execute on function public.gimmi_hidden() to authenticated, service_role;
