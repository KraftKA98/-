-- Аудит 164.3.118, п. 846: новый спор и обжалование — сразу среди дел модератора, как заявка продавца (gimmi_moderation.verify_notify).
-- Одна строка на очередь: пока её не прочитали, меняется только число. Модератору, который сам участвует в сделке (или обжалует своё), не пишем.
-- Рассылка — заданием outbox:queue общего диспетчера: отправка спора и обжалования её не ждёт.
set local lock_timeout = '2s';

-- Задание outbox:queue: {queue: cases | appeals, id}. Дело успели решить — уведомлять не о чем. Виды для сайта: kind 'cases' и kind 'appeals'.
create function gimmi_moderation.queue_notify(p jsonb) returns text
language plpgsql security definer set search_path to '' as $function$
declare v_queue text := p ->> 'queue'; v_id text := p ->> 'id'; v_user uuid; v_n integer; v_mine boolean; v_name text; v_title text; v_body text; v_sent integer := 0;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('gimmi_moderation.queue_notify:' || coalesce(v_queue, ''), 0)); -- два дела разом — одна строка
  for v_user in select s from gimmi_moderation.staff() s loop
    if v_queue = 'cases' then
      select count(*), coalesce(bool_or(c.id::text = v_id), false), max(r.title) filter (where c.id::text = v_id) into v_n, v_mine, v_name
        from hochu_growth_private.cases c join public.deals d on d.id = c.deal_id join public.requests r on r.id = d.request_id
       where c.status = 'open' and v_user not in (d.buyer_id, d.seller_id);
      v_title := 'Споры ждут разбора';
      v_body := 'Открытых споров: ' || v_n || '. Последний — «' || pg_catalog.left(coalesce(v_name, 'Сделка'), 80) || '». Открой «Претензии по сделкам».';
    elsif v_queue = 'appeals' then
      select count(*), coalesce(bool_or(q.id::text = v_id), false) into v_n, v_mine from gimmi_v151_safety.queue q where q.status = 'appealed' and q.user_id <> v_user;
      v_title := 'Обжалования ждут разбора';
      v_body := 'Обжалований в очереди: ' || v_n || '. Открой «Модерация» → «Безопасность» → «Обжалования».';
    else return 'неизвестная очередь';
    end if;
    if not v_mine then continue; end if;
    update public.notifications n set body = v_body, created_at = clock_timestamp()
     where n.id = (select x.id from public.notifications x where x.recipient_id = v_user and x.title = v_title and x.read_at is null order by x.created_at desc limit 1);
    if not found then insert into public.notifications (recipient_id, title, body, kind) values (v_user, v_title, v_body, v_queue); end if;
    v_sent := v_sent + 1;
  end loop;
  return v_queue || ': ' || v_sent;
end $function$;
revoke all on function gimmi_moderation.queue_notify(jsonb) from public, anon, authenticated;
insert into gimmi_ops_v151.handlers (kind, fn, timeout, priority, max_attempts)
values ('outbox:queue', 'gimmi_moderation.queue_notify(jsonb)', interval '30 seconds', 20, 5)
on conflict (kind) do update set fn = excluded.fn, timeout = excluded.timeout, priority = excluded.priority, max_attempts = excluded.max_attempts;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('gimmi_outbox.notice_kind(text)', $a$    when p_title ~ '^Споры без движения' then 'cases'
$a$, $a$    when p_title ~ '^Споры (без движения|ждут разбора)' then 'cases'
    when p_title ~ '^Обжалования ждут разбора' then 'appeals'
$a$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)', $a$   insert into hochu_growth_private.cases(deal_id,opened_by,reason) values(id,actor,body) on conflict(deal_id) do nothing;
   if found then insert into$a$, $a$   insert into hochu_growth_private.cases(deal_id,opened_by,reason) values(id,actor,body) on conflict(deal_id) do nothing;
   if found then
    perform gimmi_ops_v151.enqueue('outbox:queue',jsonb_build_object('queue','cases','id',_sql_c.id),now(),'queue:cases:'||_sql_c.id||':0') from hochu_growth_private.cases _sql_c where _sql_c.deal_id=id; -- аудит 119, п. 846
    insert into$a$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)', $a$opened_by=actor,reason=body,reopened=reopened+1 where cases.id=c.id;
$a$, $a$opened_by=actor,reason=body,reopened=reopened+1 where cases.id=c.id;
     perform gimmi_ops_v151.enqueue('outbox:queue',jsonb_build_object('queue','cases','id',c.id),now(),'queue:cases:'||c.id||':'||(c.reopened+1)); -- п. 846
$a$);
select pg_temp.patch('public.gimmi_safety_v151(text,jsonb)', $a$    perform gimmi_v151_safety.log(v_q.id, null, 'appeal', null, v_q.rules, v_q.kind, v_id, v_text);
$a$, $a$    perform gimmi_v151_safety.log(v_q.id, null, 'appeal', null, v_q.rules, v_q.kind, v_id, v_text);
    perform gimmi_ops_v151.enqueue('outbox:queue', pg_catalog.jsonb_build_object('queue', 'appeals', 'id', v_q.id), now(), 'queue:appeals:' || v_q.id || ':' || (v_q.appeal_count + 1)); -- аудит 119, п. 846
$a$);
