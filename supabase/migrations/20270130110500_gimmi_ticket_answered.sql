-- Аудит 119, п. 845: человек ответил в обращении — сотрудник поддержки узнаёт об этом.
-- Кому: тому, кто писал в обращении последним; если он больше не сотрудник или никто ещё не отвечал — тем же, кому пришло
-- новое обращение. Пока уведомление не прочитано, второго нет; открыл обращение или ответил в нём — прочитано.
-- Текста обращения в уведомлении нет. Нажатие открывает обращение: сайт и так узнаёт его по номеру в заголовке.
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

create or replace function gimmi_market.ticket_answered(p_ticket uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare t hochu_service_private.tickets%rowtype; v_title text; v_last uuid;
begin
  select * into t from hochu_service_private.tickets where id = p_ticket;
  if t.id is null then return; end if;
  v_title := 'Поддержка · ответили по №' || t.number;
  select r.author_id into v_last from hochu_service_private.replies r
   where r.ticket_id = t.id and r.staff order by r.created_at desc, r.id desc limit 1;
  if not exists (select 1 from public.hochu_admins a where a.user_id = v_last)
     or exists (select 1 from public.hochu_suspensions s where s.user_id = v_last) then
    v_last := null;
  end if;
  insert into public.notifications (recipient_id, title, body)
  select a.user_id, v_title, 'Обращение №' || t.number || '. Открой его, чтобы прочитать ответ.'
    from public.hochu_admins a
   where a.user_id <> t.owner_id and (v_last is null or a.user_id = v_last)
     and not exists (select 1 from public.hochu_suspensions s where s.user_id = a.user_id)
     and not exists (select 1 from public.notifications n where n.recipient_id = a.user_id and n.read_at is null
                        and (n.title = v_title or v_last is null and n.title = 'Поддержка · новое обращение' and n.body ~ ('^Обращение №' || t.number || '[^0-9]')))
   limit 20;
end $$;
revoke all on function gimmi_market.ticket_answered(uuid) from public, anon, authenticated;

select pg_temp.patch('hochu_service_private.api(text, jsonb)',
  '  if p_action=''ticket_get'' then return jsonb_build_object(''ticket''',
  '  if v_ticket.owner_id<>v_actor then update public.notifications set read_at=now() where recipient_id=v_actor and read_at is null and title=''Поддержка · ответили по №''||v_ticket.number;end if; -- п. 845
  if p_action=''ticket_get'' then return jsonb_build_object(''ticket''');

select pg_temp.patch('hochu_service_private.api(text, jsonb)',
  '''Открой поддержку в профиле, чтобы прочитать ответ.'');end if;
  else
',
  '''Открой поддержку в профиле, чтобы прочитать ответ.'');end if;
   if v_ticket.owner_id=v_actor then perform gimmi_market.ticket_answered(v_ticket.id);end if; -- п. 845
  else
');
