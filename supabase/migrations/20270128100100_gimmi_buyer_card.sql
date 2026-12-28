-- Аудит 643–741, п. 644: кто покупатель — имя, фото и оценка автора желания одной функцией.
-- Спрашивают номером ЖЕЛАНИЯ, а не человека: перебор номеров людей имён не отдаёт. Отвечает только вошедшему и только о желании,
-- которое ему и так видно: открытое и не скрытое, своё, со своим предложением или модератору. Заблокированные друг для друга,
-- удаляющие аккаунт и остановленные модератором — без ответа (null), как и на странице человека.
set local lock_timeout = '2s';
create or replace function public.gimmi_buyer_card(p_request uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare v_me uuid := (select auth.uid()); v_buyer uuid; v_out jsonb;
begin
  if v_me is null or not public.hochu_account_active_v10() then
    raise exception 'Войди в активный аккаунт' using errcode = '42501';
  end if;
  select r.buyer_id into v_buyer from public.requests r
   where r.id = p_request
     and (r.buyer_id = v_me
          or (r.status = 'open' and not r.is_hidden and (r.expires_at is null or r.expires_at > statement_timestamp()))
          or exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id = v_me)
          or public.hochu_is_admin());
  if v_buyer is null or hochu_workspace_private.blocked(v_me, v_buyer)
     or exists (select 1 from public.hochu_suspensions s where s.user_id = v_buyer) then
    return null;
  end if;
  select jsonb_build_object('name', p.display_name, 'avatar_path', p.avatar_path,
           'completed', (select count(*) from public.deals d where d.buyer_id = v_buyer and d.status = 'completed'),
           'review_count', b.n, 'rating', b.rating)
    into v_out
    from public.profiles p,
         (select count(*) n, round(avg(x.rating), 2) rating from hochu_growth_private.buyer_reviews x where x.buyer_id = v_buyer) b
   where p.id = v_buyer;
  return v_out;
end $function$;
revoke all on function public.gimmi_buyer_card(uuid) from public, anon;
grant execute on function public.gimmi_buyer_card(uuid) to authenticated;
comment on function public.gimmi_buyer_card(uuid) is 'Имя, фото и оценка автора видимого желания — только вошедшему (аудит, п. 644)';

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Фото на странице человека: у продавца оно приходит с его публичным профилем, у того, кто только покупает, — отсюда.
-- Тем же правилом: своё, у автора открытого желания или у того, кто отвечал на желания.
select pg_temp.patch('public.gimmi_person_v157(uuid)',
  E'    \'since\', v_since,\n',
  E'    \'since\', v_since,\n'
  || E'    \'avatar_path\', (select p.avatar_path from public.profiles p where p.id = p_user_id\n'
  || E'                     and not hochu_workspace_private.blocked(auth.uid(), p_user_id)\n'
  || E'                     and (p.id = auth.uid() or exists (select 1 from public.offers o where o.seller_id = p.id)\n'
  || E'                          or exists (select 1 from public.requests r where r.buyer_id = p.id and r.status = \'open\' and not r.is_hidden))),\n');
