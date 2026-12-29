-- Аудит 119, п. 832: продавец узнаёт, что желание, на которое он ответил, скрыл модератор, и что его вернули.
-- • requests.seen — шаг очереди: смотрит на желание, каким оно стало, и пишет каждому ответившему один раз на перемену.
--   На проверке (решения ещё нет) — молчит. Причину и модератора продавцу не называет.
-- • gimi_states_v121 отдаёт новое поле hidden — по нему «Мои дела» переносят предложение в «Архив» с названием.
--   Прежний сайт лишнего поля не замечает.
set local lock_timeout = '2s';

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Скрыто решением модератора, а не ждёт первой проверки. Исправленное и отправленное снова остаётся скрытым решением.
create or replace function gimmi_outbox.wish_banned(p_request uuid)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.requests r where r.id = p_request and r.is_hidden)
     and not exists (select 1 from gimmi_v151_safety.queue q where q.request_id = p_request and q.status = 'pending' and q.resubmitted_at is null)
$$;
revoke all on function gimmi_outbox.wish_banned(uuid) from public, anon, authenticated;

create or replace function gimmi_outbox.request_seen(n public.requests)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_off boolean := gimmi_outbox.wish_banned(n.id);
begin
  if n.is_hidden and not v_off then return; end if;
  -- Закрытое, истёкшее и уже отданное другому продавцу: об этом продавцы знают из своих сообщений.
  if n.status <> 'open' or n.expires_at <= now() or exists (select 1 from public.deals d where d.request_id = n.id and d.status <> 'cancelled')
     or exists (select 1 from public.hochu_suspensions s where s.user_id = n.buyer_id) then
    return;
  end if;
  insert into public.notifications (recipient_id, offer_id, request_id, kind, ref, created_at, title, body)
  select o.seller_id, o.id, n.id, 'unlisted', o.id, clock_timestamp(), -- порядок записей: по последней решаем, менялось ли что-то
         case when v_off then 'Желание скрыто модератором' else 'Желание вернули — предложение снова действует' end,
         'Желание «' || left(n.title, 80) || '» ' || case when v_off then 'скрыто модератором. Твоё предложение не действует, отвечать не нужно.'
           else 'снова открыто. Твоё предложение опять в работе — ждём ответа покупателя.' end
    from public.offers o
    left join lateral (select x.title like 'Желание скрыто%' as off from public.notifications x
                        where x.recipient_id = o.seller_id and x.kind = 'unlisted' and x.ref = o.id order by x.created_at desc, x.id desc limit 1) was on true
   where o.request_id = n.id and o.seller_id <> n.buyer_id
     and coalesce(was.off, false) <> v_off
     and public.gimmi_offer_visible_v151(o.id)
     and not exists (select 1 from public.hochu_suspensions s where s.user_id = o.seller_id)
     and not exists (select 1 from public.deals c where c.offer_id = o.id)
     and not exists (select 1 from gimmi_market.price_asks k where k.offer_id = o.id and k.reason is not null)
     and not hochu_workspace_private.blocked(n.buyer_id, o.seller_id);
end $$;
revoke all on function gimmi_outbox.request_seen(public.requests) from public, anon, authenticated;

select pg_temp.patch('gimmi_outbox.steps(text, text)',
  '    when ''requests:AGAIN'' then array[''requests.again'']
',
  '    when ''requests:AGAIN'' then array[''requests.again'']
    when ''requests:SEEN'' then array[''requests.seen'']
');

select pg_temp.patch('gimmi_outbox.run(jsonb)',
  '        when ''requests.again'' then perform gimmi_outbox.request_again(r);
',
  '        when ''requests.again'' then perform gimmi_outbox.request_again(r);
        when ''requests.seen'' then perform gimmi_outbox.request_seen(r);
');

select pg_temp.patch('gimmi_moderation.apply(text, uuid, boolean, text, text, text)',
  '  perform gimmi_moderation.tell(v_user, p_kind, p_hide, v_name, p_rule, v_reason, v_request, v_offer, v_again);
',
  '  perform gimmi_moderation.tell(v_user, p_kind, p_hide, v_name, p_rule, v_reason, v_request, v_offer, v_again);
  if p_kind = ''request'' then perform gimmi_ops_v151.enqueue(''outbox:requests'', jsonb_build_object(''t'', ''requests'', ''op'', ''SEEN'', ''id'', p_target)); end if; -- п. 832
');

select pg_temp.patch('public.gimmi_safety_admin_v151(text, jsonb)',
  'else '''' end);
    end if;
    return jsonb_build_object(''ok'', true);
',
  'else '''' end);
    end if;
    if v_q.kind = ''request'' then perform gimmi_ops_v151.enqueue(''outbox:requests'', jsonb_build_object(''t'', ''requests'', ''op'', ''SEEN'', ''id'', v_q.request_id)); end if; -- п. 832
    return jsonb_build_object(''ok'', true);
');

select pg_temp.patch('hochu_social_private.social(text, jsonb)',
  'update public.requests set is_hidden=true where id=v_row.target_id;',
  'update public.requests set is_hidden=true where id=v_row.target_id;perform gimmi_ops_v151.enqueue(''outbox:requests'', jsonb_build_object(''t'', ''requests'', ''op'', ''SEEN'', ''id'', v_row.target_id));');

select pg_temp.patch('public.gimi_states_v121()',
  'where o.request_id = p.request_id and o.seller_id = a)), ''[]''::jsonb),
',
  'where o.request_id = p.request_id and o.seller_id = a)), ''[]''::jsonb),
    -- Аудит 119, п. 832: желания, скрытые модератором, — продавцу, который уже ответил: только название и раздел.
    -- check = true — желание на проверке, решения ещё нет. Причину и модератора не передаём.
    ''hidden'', coalesce((select jsonb_agg(jsonb_build_object(''request_id'', h.id, ''title'', h.title, ''category'', h.category, ''check'', not gimmi_outbox.wish_banned(h.id)))
                          from public.requests h
                         where h.is_hidden and h.buyer_id <> a and h.id in (select o.request_id from public.offers o where o.seller_id = a)), ''[]''::jsonb),
');
