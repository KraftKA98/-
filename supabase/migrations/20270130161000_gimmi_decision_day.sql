-- Аудит 997: добровольный «День решения». Срок не создаёт бронь и никогда не выбирает продавца.
-- Новая возможность закрыта по умолчанию. Включение только после проверок; выключатель не удаляет данные.
set local lock_timeout = '2s';
insert into gimmi_v156_private.flags (key,enabled,needs_edition,description)
values ('decision_day',false,false,'П. 997: покупатель может назначить день решения и дважды его перенести; продавцы видят срок, автор получает одно напоминание на назначение')
on conflict(key) do nothing;
create schema gimmi_decision;
revoke all on schema gimmi_decision from public,anon,authenticated,service_role;
insert into gimmi_core.modules(schema_name,domain,deletion,title)
values ('gimmi_decision','market','cascade','День решения (п. 997): необязательная дата и история переносов принадлежат желанию');
create table gimmi_decision.appointments (
  request_id uuid primary key references public.requests(id) on delete cascade,
  due_at timestamptz not null,
  zone text not null,
  active boolean not null default true,
  moves smallint not null default 0 check(moves between 0 and 2),
  revision integer not null default 1 check(revision between 1 and 4),
  notified_revision integer not null default 0 check(notified_revision between 0 and revision),
  assigned_at timestamptz not null default clock_timestamp()
);
alter table gimmi_decision.appointments enable row level security;
revoke all on gimmi_decision.appointments from public,anon,authenticated,service_role;
create index decision_due_idx on gimmi_decision.appointments(due_at,request_id) where active and notified_revision<revision;

create function gimmi_decision.enabled() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from gimmi_v156_private.flags where key='decision_day' and enabled and not needs_edition);
$$;
-- Отсутствие записи флага — выключено, в том числе в старой вкладке или на старой базе.
revoke all on function gimmi_decision.enabled() from public,anon,authenticated,service_role;

create function gimmi_decision.zone_ok(p_zone text) returns boolean language sql stable set search_path='' as $$
 select p_zone is not null and length(p_zone) between 1 and 100 and exists(select from pg_timezone_names where name=p_zone and (name='UTC' or name ~ '^[A-Za-z_]+(/[A-Za-z_0-9+\\-]+)+$'));
$$;
revoke all on function gimmi_decision.zone_ok(text) from public,anon,authenticated,service_role;

-- Показываем только открытые обычные желания. Для торгов остаётся их прежний собственный срок.
create function gimmi_decision.allowed(p_r public.requests,p_now timestamptz) returns boolean language sql stable security definer set search_path='' as $$
 select p_r.id is not null and p_r.status='open' and not p_r.is_hidden and (p_r.expires_at is null or p_r.expires_at>p_now)
  and not exists(select from public.deals d where d.request_id=p_r.id and d.status<>'cancelled')
  and not exists(select from hochu_auction_private.auctions a where a.request_id=p_r.id)
  and exists(select from auth.users u where u.id=p_r.buyer_id and u.deleted_at is null)
  and not exists(select from public.hochu_suspensions s where s.user_id=p_r.buyer_id)
  and not exists(select from hochu_deletion_private.markers m where m.user_id=p_r.buyer_id)
  and not gimmi_v157_private.gimmi_consent_off(p_r.buyer_id);
$$;
revoke all on function gimmi_decision.allowed(public.requests,timestamptz) from public,anon,authenticated,service_role;

-- Правило пригодного ответа такое же, как у уведомления о правке желания; добавляется актуальность цены.
create function gimmi_decision.offers(p_r public.requests,p_now timestamptz) returns setof public.offers
language sql stable security definer set search_path='' as $$
 select o.* from public.offers o left join hochu_trade_private.renewals n on n.offer_id=o.id
 where o.request_id=p_r.id and (coalesce(n.valid_until,o.valid_until) is null or coalesce(n.valid_until,o.valid_until)>p_now)
 and gimmi_outbox.wish_change_live(o.id,p_r.id,p_r.buyer_id)
 and exists(select from auth.users u where u.id=o.seller_id and u.deleted_at is null);
$$;
revoke all on function gimmi_decision.offers(public.requests,timestamptz) from public,anon,authenticated,service_role;

-- Даты вычисляет сервер по локальному календарю выбранного пояса, а не произвольное число клиента.
create function gimmi_decision.choice_times(p_zone text,p_now timestamptz,p_expires timestamptz)
returns jsonb language sql stable security definer set search_path='' as $$
 with calendar_here as (select p_now at time zone p_zone as at), dates as (
 select x.choice,x.local_at,x.ord from calendar_here l cross join lateral (values
  ('today',l.at::date+time '19:00',1),('tomorrow',l.at::date+1+time '19:00',2),
  ('weekend', l.at::date + case when extract(isodow from l.at)<>7 then (6-extract(isodow from l.at)::int+7)%7 when l.at::time<time '19:00' then 0 else 6 end + time '19:00',3)) x(choice,local_at,ord)
 ), candidates as (select choice,ord,case when choice='weekend' and local_at at time zone p_zone<=p_now then
   (local_at + case when extract(isodow from local_at)=6 then interval '1 day' else interval '7 days' end) at time zone p_zone
   else local_at at time zone p_zone end as due from dates)
 select coalesce(jsonb_agg(jsonb_build_object('choice',choice,'due_at',due) order by ord),'[]'::jsonb) from candidates
 where due>p_now and (p_expires is null or due<p_expires);
$$;
revoke all on function gimmi_decision.choice_times(text,timestamptz,timestamptz) from public,anon,authenticated,service_role;

create function gimmi_decision.move_due(p_due timestamptz,p_zone text,p_now timestamptz) returns timestamptz
language sql stable security definer set search_path='' as $$
 select (greatest((p_due at time zone p_zone)::date,(p_now at time zone p_zone)::date)+1+time '19:00') at time zone p_zone;
$$;
revoke all on function gimmi_decision.move_due(timestamptz,text,timestamptz) from public,anon,authenticated,service_role;

create function gimmi_decision.view_state(p_r public.requests,p_w gimmi_decision.appointments,p_zone text,p_mine boolean,p_now timestamptz)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare z text:=coalesce(p_w.zone,case when gimmi_decision.zone_ok(p_zone) then p_zone else 'UTC' end);
 move_at timestamptz;
begin
 if not gimmi_decision.allowed(p_r,p_now) then return jsonb_build_object('available',false); end if;
 -- Не показываем приглашение назначить срок, пока нет хотя бы одного действующего ответа.
 if not exists(select from gimmi_decision.offers(p_r,p_now)) then return jsonb_build_object('available',false); end if;
 if not p_mine then
   return case when p_w.active and p_w.due_at>p_now and (p_r.expires_at is null or p_w.due_at<p_r.expires_at)
     then jsonb_build_object('available',true,'due_at',p_w.due_at,'zone',z) else jsonb_build_object('available',false) end;
 end if;
 if p_w.request_id is null then return jsonb_build_object('available',true,'mine',true,'revision',0,'zone',z,'choices',gimmi_decision.choice_times(z,p_now,p_r.expires_at)); end if;
 if p_w.active and p_w.moves<2 then move_at:=gimmi_decision.move_due(p_w.due_at,z,p_now); end if;
 return jsonb_build_object('available',true,'mine',true,'revision',p_w.revision,'zone',z,'due_at',p_w.due_at,
   'active',p_w.active,'moves',p_w.moves,'past',p_w.due_at<=p_now,
   'can_move',move_at is not null and (p_r.expires_at is null or move_at<p_r.expires_at));
end $$;
revoke all on function gimmi_decision.view_state(public.requests,gimmi_decision.appointments,text,boolean,timestamptz) from public,anon,authenticated,service_role;

create function public.gimmi_decision(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); rid uuid:=gimi_v123_private.as_uuid(p_data->>'request_id');
 r public.requests%rowtype; w gimmi_decision.appointments%rowtype;
 now_at timestamptz:=clock_timestamp(); next_at timestamptz; z text:=p_data->>'zone';
begin
 if actor is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
   raise exception 'Войди в активный аккаунт' using errcode='42501'; end if;
 if p_action not in ('state','set','move','undecided') or p_action is null then raise exception 'Неизвестное действие' using errcode='22023'; end if;
 if not gimmi_decision.enabled() then
   if p_action='state' then return jsonb_build_object('available',false,'off',true); end if;
   raise exception 'День решения пока выключен' using errcode='55000'; end if;
 if p_action='state' then select * into r from public.requests where id=rid;
 else select * into r from public.requests where id=rid for update; end if;
 if p_action='state' and (r.id is null or (r.buyer_id<>actor and (not gimmi_decision.allowed(r,now_at) or hochu_workspace_private.blocked(r.buyer_id,actor)))) then
   return jsonb_build_object('available',false); end if;
 if p_action<>'state' and (r.id is null or r.buyer_id<>actor) then raise exception 'День решения назначает только автор желания' using errcode='42501'; end if;
 if p_action in ('set','move') and gimmi_v157_private.gimmi_consent_off(actor) then
   raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode='42501',hint='consent_revoked'; end if;
 if p_action='state' then
   if r.buyer_id<>actor and not public.hochu_can_post_v10('offer') and not exists(select from gimmi_decision.offers(r,now_at) o where o.seller_id=actor) then
     return jsonb_build_object('available',false); end if;
   -- Покупателю только свой срок; любой активный участник, которому не запрещено видеть открытое желание,
   -- получает только действующую дату (без ревизии, переносов и других сведений).
   select * into w from gimmi_decision.appointments where request_id=rid;
   return gimmi_decision.view_state(r,w,z,r.buyer_id=actor,now_at);
 end if;
 -- Сначала замок на желание, затем отметка: фоновая задача придерживается такого же порядка.
 select * into w from gimmi_decision.appointments where request_id=rid for update;
 if (p_data->>'revision') is distinct from coalesce(w.revision,0)::text then
   raise exception 'Дата решения уже изменилась. Обнови желание' using errcode='55000'; end if;
 if p_action<>'undecided' and (not gimmi_decision.allowed(r,now_at) or not exists(select from gimmi_decision.offers(r,now_at))) then
   raise exception 'День решения доступен у открытого желания с действующим предложением' using errcode='55000'; end if;
 if p_action='set' then
   if w.request_id is not null then raise exception 'У желания уже назначался день решения' using errcode='55000'; end if;
   if not gimmi_decision.zone_ok(z) then raise exception 'Укажи часовой пояс' using errcode='22023'; end if;
   select (x->>'due_at')::timestamptz into next_at from jsonb_array_elements(gimmi_decision.choice_times(z,now_at,r.expires_at)) x where x->>'choice'=p_data->>'choice';
   if next_at is null then raise exception 'Выбери будущий день до окончания желания' using errcode='22023'; end if;
   insert into gimmi_decision.appointments(request_id,due_at,zone) values(rid,next_at,z) returning * into w;
 elsif p_action='move' then
   if w.request_id is null or not w.active then raise exception 'Сначала назначь день решения' using errcode='55000'; end if;
   if w.moves>=2 then raise exception 'День решения можно перенести только два раза' using errcode='55000'; end if;
   next_at:=gimmi_decision.move_due(w.due_at,w.zone,now_at);
   if r.expires_at is not null and next_at>=r.expires_at then raise exception 'Новый день позже окончания желания' using errcode='22023'; end if;
   update gimmi_decision.appointments set due_at=next_at,moves=moves+1,revision=revision+1,assigned_at=clock_timestamp() where request_id=rid returning * into w;
 else
   if w.request_id is null or not w.active then raise exception 'Сначала назначь день решения' using errcode='55000'; end if;
   update gimmi_decision.appointments set active=false,revision=revision+1 where request_id=rid returning * into w;
 end if;
 return gimmi_decision.view_state(r,w,z,true,clock_timestamp());
end $$;
revoke all on function public.gimmi_decision(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.gimmi_decision(text,jsonb) to authenticated;
comment on function public.gimmi_decision(text,jsonb) is 'День решения (п. 997): состояние, выбор из дат, два переноса, отказ; доступ по текущей роли';

-- Фоновая работа: один вызов существующего обработчика уведомлений в той же транзакции, что отметка
-- ревизии. Если обработчик не отработал, диспетчер повторит задачу; отметка тоже откатывается. Никаких
-- триггеров/выбора продавца. Цена отдельно от доставки и доп. услуг, часы без суммы не сравниваются.
create function gimmi_decision.remind() returns integer language plpgsql security definer set search_path='' as $$
declare r public.requests%rowtype; w gimmi_decision.appointments%rowtype; n integer:=0;
 at timestamptz:=clock_timestamp(); summary record; body text; result text;
begin
 if not gimmi_decision.enabled() or exists(select from gimmi_maintenance.state where enabled) then return 0; end if;
 for r in select q.* from gimmi_decision.appointments x join public.requests q on q.id=x.request_id
   where x.active and x.notified_revision<x.revision and x.due_at<=at
   order by x.due_at,x.request_id limit 100 for update of q skip locked loop
   select * into w from gimmi_decision.appointments where request_id=r.id for update;
   if not w.active or w.notified_revision>=w.revision or w.due_at>at then continue; end if;
   if not gimmi_decision.allowed(r,at) then
     update gimmi_decision.appointments set notified_revision=revision where request_id=r.id;
     continue;
   end if;
   with candidates as (
     select o.id,o.price,o.created_at,coalesce(v.changed_at,o.created_at) changed_at,
       coalesce(nullif(btrim(p.display_name),''),'Продавец') seller,
       gimi_v122_private.unit(o.price,o.description,r.quantity) u,
       case when a.status='in_stock' then (at at time zone w.zone)::date
            when a.expected_from>=(at at time zone w.zone)::date then a.expected_from end earliest
     from gimmi_decision.offers(r,at) o left join public.profiles p on p.id=o.seller_id
     left join gimi_v119_private.availability a on a.offer_id=o.id
     left join gimi_v124_private.revisions v on v.offer_id=o.id
     where not o.is_alternative
   ), cheapest as (select seller,price from candidates where coalesce(u->>'unit','job')<>'hour' and u->>'error' is null order by price,id limit 1),
   fastest as (select seller,earliest from candidates where earliest is not null order by earliest,id limit 1)
   select (select count(*) from candidates) total,
     (select count(*) from candidates where created_at>=w.assigned_at) new_count,
     (select count(*) from candidates where created_at<w.assigned_at and changed_at>=w.assigned_at) changed_count,
     (select left(seller,40)||' — '||price::text||' ₽' from cheapest) low,
     (select left(seller,40)||' — '||to_char(earliest,'DD.MM.YYYY') from fastest) fast into summary;
   body:='Пора сравнить предложения. Действующих основных: '||summary.total||', новых: '||summary.new_count||', изменённых: '||summary.changed_count||'. '||
       case when summary.low is not null then 'Ниже указанная цена: '||summary.low||' (без доставки и доп. услуг). ' else '' end||
       case when summary.fast is not null then 'Раньше по указанному наличию: '||summary.fast||'. ' else '' end||'Открой желание: сравни условия или перенеси день.';
   result:=gimmi_outbox.notice(jsonb_build_object('user',r.buyer_id,'request',r.id,'title','Время выбирать','body',left(body,500)));
   if result<>'уведомление записано' then raise exception 'Не удалось сохранить напоминание: %',result; end if;
   update gimmi_decision.appointments set notified_revision=revision where request_id=r.id;
   n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function gimmi_decision.remind() from public,anon,authenticated,service_role;
insert into gimmi_ops_v151.tasks(name,fn,every,priority,enabled,guard,description)
values('gimmi-decision-remind','gimmi_decision.remind()',interval '1 minute',82,true,'gimmi_decision.enabled()','П. 997: одно напоминание покупателю в назначенный день')
on conflict(name) do nothing;
-- День решения привязан к желанию, поэтому обычный поиск таблиц с user_id в выгрузке
-- его не видит. Выгружаем явно только владельцу того желания, не продавцу и не модератору.
do $$
declare def text:=pg_get_functiondef('public.gimi_data_export_v144()'::regprocedure);
 old text:=$old$    'Прочие записи', v_other,$old$;
 new text:=$new$    'Мои дни решения', coalesce((select jsonb_agg(jsonb_build_object('желание', x.request_id, 'срок', x.due_at, 'пояс', x.zone,
        'переносы', x.moves, 'активно', x.active, 'назначено', x.assigned_at) order by x.assigned_at)
      from gimmi_decision.appointments x join public.requests req_export on req_export.id=x.request_id where req_export.buyer_id=v), '[]'::jsonb),
    'Прочие записи', v_other,$new$;
begin
 if (length(def)-length(replace(def,old,'')))/length(old)<>1 then raise exception 'Не найдена точка выгрузки дня решения'; end if;
 execute replace(def,old,new);
end $$;
select gimmi_maintenance.install();
