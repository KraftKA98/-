-- 876/877/914: отзыв согласия и ограничения — единое правило доступа.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('gimmi_market.pause_author(uuid,boolean)', $old$where d.request_id = r.id)$old$, $new$where d.request_id = r.id and d.status is distinct from 'cancelled')$new$);
select pg_temp.patch('gimmi_market.resume_author(uuid,boolean)', $old$where d.request_id = w.request_id)$old$, $new$where d.request_id = w.request_id and d.status is distinct from 'cancelled')$new$);
select pg_temp.patch('public.gimmi_consent_status_v157()', $old$'pending', v_pending,$old$, $new$'pending', v_pending,
    'revoked', gimmi_v157_private.gimmi_consent_off(v),$new$);
select pg_temp.patch('gimi_meet_private.gimmi_paused(uuid)', $old$then 'organizer' end$old$, $new$or gimmi_v157_private.gimmi_consent_off(m.author_id) or gimmi_v157_private.gimmi_consent_off(p.proposer_id) then 'organizer' end$new$);
select pg_temp.patch('gimmi_crowd.organizer_gone(uuid)', $old$where m.user_id = p_creator)$old$, $new$where m.user_id = p_creator)
      or gimmi_v157_private.gimmi_consent_off(p_creator)$new$);
select pg_temp.patch('hochu_crowd_media_private.visible(public.hochu_crowd_campaigns_v200)', $old$and not exists(select 1 from public.hochu_suspensions where user_id=c.creator_id) and not exists(select 1 from hochu_deletion_private.markers where user_id=c.creator_id)$old$, $new$and not gimmi_crowd.organizer_gone(c.creator_id)$new$);
select pg_temp.patch('gimmi_v157_private.gimmi_consent_stop(uuid)', $old$perform gimmi_market.pause_author(p_user, false);$old$, $new$perform gimmi_market.pause_author(p_user, false);
  perform gimi_meet_private.gimmi_organizer_out(p_user, true);
  perform gimmi_crowd.organizer_out(p_user);$new$);
select pg_temp.patch('gimmi_v157_private.gimmi_consent_back(uuid)', $old$perform gimmi_market.resume_author(p_user, false);$old$, $new$perform gimmi_market.resume_author(p_user, false);
    perform gimi_meet_private.gimmi_organizer_out(p_user, false);$new$);
select pg_temp.patch('public.gimmi_consent_revoke()', $old$Его желания на паузе.$old$, $new$Его желания, встречи, группы и предложения на паузе.$new$);

-- Guard applies to the actual subject, not a background task acting for another subject.
-- The same guard protects direct table writes and RPCs. Existing transaction and support flows remain available.
create function gimmi_v157_private.guard_revoked_write()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare v_user uuid := auth.uid(); v_block boolean := false;
begin
  if v_user is null or not gimmi_v157_private.gimmi_consent_off(v_user) then return new; end if;
  case tg_table_name
    when 'requests' then
      v_block := new.buyer_id = v_user and new.status = 'open' and
        (tg_op = 'INSERT' or old.status is distinct from 'open');
    when 'offers' then
      v_block := new.seller_id = v_user and (tg_op = 'INSERT' or
        not exists (select 1 from public.deals d where d.offer_id = new.id and d.status = 'selected'));
    when 'messages' then
      v_block := new.sender_id = v_user and not exists (select 1 from public.deals d
        where d.offer_id = new.offer_id and d.status = 'selected' and v_user in (d.buyer_id, d.seller_id));
    when 'profiles' then
      v_block := new.id = v_user;
  end case;
  if v_block then
    raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode = '42501', hint = 'consent_revoked';
  end if;
  return new;
end $function$;
revoke all on function gimmi_v157_private.guard_revoked_write() from public, anon, authenticated;
create trigger aa_consent_revoked_write before insert or update on public.requests for each row execute function gimmi_v157_private.guard_revoked_write();
create trigger aa_consent_revoked_write before insert or update on public.offers for each row execute function gimmi_v157_private.guard_revoked_write();
create trigger aa_consent_revoked_write before insert on public.messages for each row execute function gimmi_v157_private.guard_revoked_write();
create trigger aa_consent_revoked_write before insert or update on public.profiles for each row execute function gimmi_v157_private.guard_revoked_write();

-- Historical records may be paused, never deleted. Re-running is safe.
do $$
declare u uuid;
begin
  for u in select distinct r.buyer_id from public.requests r
    where r.status = 'open' and (r.expires_at is null or r.expires_at > now())
      and (exists(select 1 from public.hochu_suspensions s where s.user_id = r.buyer_id)
        or gimmi_v157_private.gimmi_consent_off(r.buyer_id))
  loop
    perform gimmi_market.pause_author(u, false);
  end loop;
end $$;

create function gimmi_market.check_restricted_open()
returns integer language plpgsql security definer set search_path = '' as $function$
declare n integer;
begin
  select count(*) into n from public.requests r where r.status = 'open' and (r.expires_at is null or r.expires_at > now())
    and not exists(select 1 from public.deals d where d.request_id = r.id and d.status is distinct from 'cancelled')
    and (exists(select 1 from public.hochu_suspensions s where s.user_id = r.buyer_id)
      or gimmi_v157_private.gimmi_consent_off(r.buyer_id));
  if n > 0 then
    perform gimmi_ops_v151.alert('restricted-open-requests', 'Открытые желания недоступных авторов: ' || n, 'Проверь паузу в CONTROL; автоматическая проверка ничего не удаляет.');
  end if;
  return n;
end $function$;
revoke all on function gimmi_market.check_restricted_open() from public, anon, authenticated;
insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, description)
values ('gimmi-restricted-open-requests', 'gimmi_market.check_restricted_open()', interval '1 day', 60, true, date_trunc('day',now()) + interval '6 hours 30 minutes', 'П. 876: контроль открытых желаний недоступных авторов')
on conflict (name) do nothing;
