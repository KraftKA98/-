-- Новый аудит, п. 458: участник удалил аккаунт посреди сделки — вторая сторона узнаёт об этом и не теряет сумму и дату.
-- Было: сделка, переписка и открытый спор исчезали молча, желание оставалось закрытым.
-- Стало: 1) gimmi_leaving — незаконченные сделки и споры для окна «Удаление аккаунта» (удалить можно всё равно);
-- 2) перед стиранием — запись второй стороне (что, сумма, дата; без имени и контактов ушедшего), после — уведомление,
-- желание снова открыто, остальным продавцам — «Цена ещё в силе?»;
-- 3) открытый спор до стирания становится обращением в поддержку от оставшейся стороны: только её собственные слова.
-- Запись и обращение принадлежат оставшейся стороне и стираются вместе с её аккаунтом. Сбой записи удаление не останавливает.
-- Совместимость: новое поле departed в архиве выложенный сайт не читает.
-- Откат: supabase/rollback/20270123020700_gimmi_deal_leave_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- ---------- 1. Запись у оставшейся стороны ----------
create table if not exists gimmi_market.departed (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('buyer', 'seller')),
  request_id uuid references public.requests(id) on delete set null,
  title text not null,
  price numeric,
  selected_at timestamptz not null,
  closed_at timestamptz not null default now(),
  ticket bigint,
  reopen boolean not null default false,
  told boolean not null default false
);
comment on table gimmi_market.departed is 'Сделки, закрытые удалением аккаунта второй стороны: что, сумма, дата — без имени и контактов ушедшего (п. 458)';
comment on column gimmi_market.departed.role is 'Кем в сделке был хозяин записи';
create index if not exists departed_owner_idx on gimmi_market.departed (owner_id, selected_at desc);
create index if not exists departed_request_idx on gimmi_market.departed (request_id);
alter table gimmi_market.departed enable row level security;
revoke all on gimmi_market.departed from public, anon, authenticated;

-- ---------- 2. До стирания ----------
create or replace function gimmi_market.leave(p_user uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  d record; v_n integer := 0; v_ticket hochu_service_private.tickets; v_sum text; v_own text;
begin
  -- Уведомления этому человеку, ждущие в очереди, больше не нужны (п. 487).
  delete from gimmi_ops_v151.jobs j where j.kind = 'outbox:notice' and j.payload ->> 'user' = p_user::text;
  for d in
    select x.id, x.request_id, x.status, x.selected_at, case when x.buyer_id = p_user then x.seller_id else x.buyer_id end as other,
           case when x.buyer_id = p_user then 'seller' else 'buyer' end as role,
           left(coalesce(rc.title, r.title), 200) as title, coalesce(x.offer_price, rc.price) as price,
           c.id as case_id, c.opened_by, c.reason, c.created_at as case_at
      from public.deals x join public.requests r on r.id = x.request_id
      left join hochu_growth_private.receipts rc on rc.deal_id = x.id
      left join hochu_growth_private.cases c on c.deal_id = x.id and c.status = 'open'
     where p_user in (x.buyer_id, x.seller_id) and (x.status = 'selected' or c.id is not null)
     order by x.selected_at
  loop
    begin
      v_ticket := null;
      v_sum := coalesce(' на ' || replace(to_char(d.price, 'FM999G999G999G990'), ',', ' ') || ' ₽', '');
      if d.case_id is not null then
        select string_agg('— ' || m.body, E'\n' order by m.id) into v_own
          from hochu_growth_private.case_messages m where m.case_id = d.case_id and m.author_id = d.other;
        insert into hochu_service_private.tickets (owner_id, subject, category)
        values (d.other, 'Спор по сделке: вторая сторона удалила аккаунт', 'deal') returning * into v_ticket;
        insert into hochu_service_private.replies (ticket_id, author_id, body)
        values (v_ticket.id, d.other, left('Записано сайтом. ' || case when d.role = 'buyer' then 'Продавец' else 'Покупатель' end
          || ' удалил аккаунт, пока шёл спор.' || E'\nСделка: «' || d.title || '»' || v_sum || ', выбор ' || gimmi_market.day_text(d.selected_at) || '.'
          || E'\nСпор открыт ' || gimmi_market.day_text(d.case_at) || case when d.opened_by = d.other then ' мной: «' || d.reason || '»' else ' второй стороной.' end
          || coalesce(E'\nМои ответы в споре:\n' || v_own, ''), 4000));
        insert into hochu_service_private.ticket_events (ticket_id, actor_id, status) values (v_ticket.id, d.other, 'new');
        insert into public.notifications (recipient_id, title, body)
        select a.user_id, 'Поддержка · новое обращение', 'Обращение №' || v_ticket.number || ': участник спора удалил аккаунт. Открой очередь поддержки.'
          from public.hochu_admins a where a.user_id not in (p_user, d.other)
           and not exists (select 1 from public.hochu_suspensions s where s.user_id = a.user_id) limit 20;
      end if;
      insert into gimmi_market.departed (owner_id, role, request_id, title, price, selected_at, ticket, reopen)
      values (d.other, d.role, case when d.role = 'buyer' then d.request_id end, d.title, d.price, d.selected_at, v_ticket.number,
              d.role = 'buyer' and d.status = 'selected' and not gimmi_market.deal_received(d.id));
      v_n := v_n + 1;
    exception when others then
      perform gimmi_ops_v151.alert('deal_leave', 'Запись о сделке ушедшего не сохранилась', 'Удаление аккаунта продолжено. Ошибка: ' || left(sqlerrm, 200));
    end;
  end loop;
  return v_n;
end $$;

-- ---------- 3. После стирания: желание снова открыто, второй стороне — уведомление ----------
create or replace function gimmi_market.leave_done() returns integer
language plpgsql security definer set search_path = '' as $$
declare d gimmi_market.departed; v_open boolean; v_n integer := 0;
begin
  for d in select * from gimmi_market.departed x where not x.told order by x.closed_at, x.id for update loop
    begin
      v_open := false;
      if d.reopen then
        begin
          update public.requests r set status = 'open' where r.id = d.request_id and r.status = 'closed' and not r.is_hidden
             and not exists (select 1 from public.deals x where x.request_id = r.id and x.status <> 'cancelled');
          v_open := found;
        exception when others then
          raise warning 'желание не открылось снова: %', sqlerrm; -- в уведомлении не обещаем, хозяин откроет сам
        end;
        if v_open then
          perform gimmi_ops_v151.enqueue('outbox:requests', jsonb_build_object('t', 'requests', 'op', 'AGAIN', 'id', d.request_id));
        end if;
      end if;
      insert into public.notifications (recipient_id, title, body, request_id)
      values (d.owner_id, case when d.role = 'buyer' then 'Продавец удалил аккаунт' else 'Покупатель удалил аккаунт' end,
        'Сделка «' || left(d.title, 80) || '»' || coalesce(' на ' || replace(to_char(d.price, 'FM999G999G999G990'), ',', ' ') || ' ₽', '') || ' закрыта. '
        || case when d.ticket is not null then 'Спор передан в поддержку: обращение №' || d.ticket || '. '
                when d.role = 'buyer' then 'Если ты уже заплатил — напиши в поддержку. ' else 'Если ты уже отправил товар — напиши в поддержку. ' end
        || case when v_open then 'Желание снова открыто, можно выбрать другого. ' else '' end || 'Сумма и дата — в архиве сделок.', d.request_id);
      update gimmi_market.departed x set told = true where x.id = d.id;
      v_n := v_n + 1;
    exception when others then
      perform gimmi_ops_v151.alert('deal_leave', 'Уведомление о закрытой сделке не записано', 'Ошибка: ' || left(sqlerrm, 200));
    end;
  end loop;
  return v_n;
end $$;
revoke all on function gimmi_market.leave(uuid), gimmi_market.leave_done() from public, anon, authenticated;

select pg_temp.patch('hochu_deletion_private.purge(uuid)',
  $$begin
 perform hochu_deletion_private.graph(p_user);$$,
  $$begin
 perform gimmi_market.leave(p_user);
 perform hochu_deletion_private.graph(p_user);$$);
select pg_temp.patch('hochu_deletion_private.purge(uuid)',
  $$ delete from hochu_deletion_private.context where backend=pg_backend_pid() and transaction_id=txid_current();
$$,
  $$ delete from hochu_deletion_private.context where backend=pg_backend_pid() and transaction_id=txid_current();
 perform gimmi_market.leave_done();
$$);

-- ---------- 4. Архив сделок и окно удаления ----------
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;return result;
 elsif p_action='deal_context'$$,
  $$select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'departed',case when off=0 and filter in ('archive','all','cancelled') then coalesce((
    select jsonb_agg(jsonb_build_object('title',_sql_g.title,'price',_sql_g.price,'selected_at',_sql_g.selected_at,'closed_at',_sql_g.closed_at,'ticket',_sql_g.ticket) order by _sql_g.selected_at desc)
      from gimmi_market.departed _sql_g where _sql_g.owner_id=actor and _sql_g.role=p->>'role'
       and (coalesce(p->>'search','')='' or position(lower(p->>'search') in lower(_sql_g.title))>0)),'[]'::jsonb) else '[]'::jsonb end) into result;return result;
 elsif p_action='deal_context'$$);

create or replace function public.gimmi_leaving() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a uuid := auth.uid();
begin
  if a is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  return (with x as (
    select d.id, left(r.title, 200) as title, d.offer_price as price, d.status = 'selected' as live, c.id is not null as claim, f.revision, d.selected_at
      from public.deals d join public.requests r on r.id = d.request_id
      left join hochu_workspace_private.flow f on f.deal_id = d.id
      left join hochu_growth_private.cases c on c.deal_id = d.id and c.status = 'open'
     where a in (d.buyer_id, d.seller_id) and (d.status = 'selected' or c.id is not null))
    select jsonb_build_object('deals', count(*) filter (where x.live), 'claims', count(*) filter (where x.claim),
      'items', coalesce((select jsonb_agg(to_jsonb(y) - 'selected_at' order by y.selected_at desc) from (select * from x order by x.selected_at desc limit 20) y), '[]'::jsonb)) from x);
end $$;
revoke all on function public.gimmi_leaving() from public, anon;
grant execute on function public.gimmi_leaving() to authenticated;
