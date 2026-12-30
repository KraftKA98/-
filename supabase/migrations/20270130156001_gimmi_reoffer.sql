-- Аудит 933: повторное предложение только по воле продавца. Старые фото и тексты не дублирует сервер.
-- irreversible: откат интерфейса сохраняет выбор продавца, подписки и историю повторных предложений; автоматически удалять их нельзя.
create schema if not exists gimmi_reoffer;
revoke all on schema gimmi_reoffer from public, anon, authenticated;
-- Все три таблицы привязаны к удаляемым желаниям и предложениям каскадными внешними ключами.
insert into gimmi_core.modules(schema_name,domain,deletion,title)
values ('gimmi_reoffer','market','cascade','Повторные предложения продавца')
on conflict (schema_name) do update set domain=excluded.domain,deletion=excluded.deletion,title=excluded.title;
create table if not exists gimmi_reoffer.stock (
 source uuid primary key references public.offers(id) on delete cascade,
 state text not null check(state in ('available','watch','sold')),
 watch_until timestamptz,
 changed_at timestamptz not null default now()
);
create table if not exists gimmi_reoffer.seen (
 source uuid not null references gimmi_reoffer.stock(source) on delete cascade,
 request_id uuid not null references public.requests(id) on delete cascade,
 primary key(source,request_id)
);
create table if not exists gimmi_reoffer.sent (
 offer_id uuid primary key references public.offers(id) on delete cascade,
 source uuid not null references public.offers(id) on delete cascade,
 created_at timestamptz not null default now()
);
revoke all on all tables in schema gimmi_reoffer from public, anon, authenticated;
create index if not exists reoffer_watch_idx on gimmi_reoffer.stock(watch_until) where state='watch';
create index if not exists reoffer_sent_idx on gimmi_reoffer.sent(created_at);

create or replace function gimmi_reoffer.eligible(p_source uuid,p_seller uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.offers o join public.requests r on r.id=o.request_id
  join hochu_workspace_private.category_map cm on cm.category=r.category
  where o.id=p_source and o.seller_id=p_seller and not r.is_hidden
   and cm.parent not in ('Услуги','Работа','Другое')
   and not exists(select 1 from public.deals d where d.offer_id=o.id and d.status<>'cancelled')
   and (exists(select 1 from public.deals d where d.request_id=o.request_id and d.offer_id<>o.id)
     or exists(select 1 from public.deals d join hochu_workspace_private.events e on e.deal_id=d.id
         and e.stage='cancelled' and e.actor_id=d.buyer_id where d.offer_id=o.id and d.status='cancelled'))
   and public.gimmi_offer_visible_v151(o.id))
$$;
revoke all on function gimmi_reoffer.eligible(uuid,uuid) from public,anon,authenticated;

create or replace function gimmi_reoffer.matches(p_source uuid,n public.requests,p_allow_existing boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.offers o join public.requests r on r.id=o.request_id
  where o.id=p_source and n.id<>r.id and n.buyer_id<>o.seller_id
   and gimmi_reoffer.eligible(o.id,o.seller_id)
   and n.status='open' and not n.is_hidden and n.expired_at is null and (n.expires_at is null or n.expires_at>now())
   and n.category=r.category and lower(btrim(n.city))=lower(btrim(r.city))
   and n.budget>=o.price and coalesce(n.quantity,1)=coalesce(r.quantity,1)
   and (lower(btrim(n.title))=lower(btrim(r.title))
     or (length(btrim(r.title))>=5 and strpos(lower(n.title),lower(btrim(r.title)))>0)
     or (length(btrim(n.title))>=5 and strpos(lower(r.title),lower(btrim(n.title)))>0))
   and not hochu_workspace_private.blocked(o.seller_id,n.buyer_id)
   and not exists(select 1 from public.hochu_suspensions s where s.user_id=n.buyer_id or s.user_id=o.seller_id)
   and not exists(select 1 from public.deals d where d.request_id=n.id and d.status<>'cancelled')
   and (p_allow_existing or not exists(select 1 from public.offers x where x.request_id=n.id and x.seller_id=o.seller_id)))
$$;
revoke all on function gimmi_reoffer.matches(uuid,public.requests,boolean) from public,anon,authenticated;

create or replace function public.gimmi_reoffer(p_action text,p_offer uuid,p_target uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); o public.offers%rowtype; r public.requests%rowtype; st text; result jsonb;
begin
 if p_action is null or p_action not in ('sold','watch','record','state','find','draft') then
  raise exception 'Неизвестное действие' using errcode='22023';
 end if;
 if actor is null or not public.hochu_account_active_v10() or not gimmi_reoffer.eligible(p_offer,actor) then
  raise exception 'Предложение недоступно для повторной отправки' using errcode='42501';
 end if;
 select * into o from public.offers where id=p_offer;
 select state into st from gimmi_reoffer.stock where source=p_offer;
 if p_action='sold' then
  insert into gimmi_reoffer.stock(source,state) values(p_offer,'sold') on conflict(source) do update set state='sold',watch_until=null,changed_at=now();
  return jsonb_build_object('state','sold');
 end if;
 if st='sold' then return jsonb_build_object('state','sold'); end if;
 if p_action='watch' then
  insert into gimmi_reoffer.stock(source,state,watch_until) values(p_offer,'watch',now()+interval '60 days')
   on conflict(source) do update set state='watch',watch_until=case when gimmi_reoffer.stock.watch_until>now() then gimmi_reoffer.stock.watch_until else excluded.watch_until end,changed_at=now();
  return jsonb_build_object('state','watch','days',60);
 elsif p_action='record' then
  if not exists(select 1 from public.offers n join public.requests w on w.id=n.request_id where n.id=p_target and n.seller_id=actor and n.request_id<>o.request_id and n.created_at>now()-interval '10 minutes' and gimmi_reoffer.matches(p_offer,w,true)) then
   raise exception 'Новое предложение недоступно' using errcode='42501';
  end if;
  insert into gimmi_reoffer.sent(offer_id,source) values(p_target,p_offer) on conflict do nothing;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='state' then return jsonb_build_object('state',coalesce(st,'available')); end if;
 if p_action='draft' then
  select * into r from public.requests where id=p_target;
  if r.id is null or not gimmi_reoffer.matches(p_offer,r,false) then raise exception 'Желание уже недоступно'; end if;
  return jsonb_build_object('request_id', r.id,'price',o.price,'description',o.description,
   'photos',coalesce((select jsonb_agg(i.path order by i.path) from public.offer_images i where i.offer_id=o.id and i.path like actor::text||'/'||o.id::text||'/%'),'[]'::jsonb));
 end if;
 if st is null then insert into gimmi_reoffer.stock(source,state) values(p_offer,'available') on conflict do nothing; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'budget',x.budget,'city',x.city)),'[]'::jsonb)
 into result from (select n.id,n.title,n.budget,n.city from public.requests n
  join public.requests origin on origin.id=o.request_id
  where n.category=origin.category and n.status='open' and not n.is_hidden and gimmi_reoffer.matches(p_offer,n)
  order by n.created_at desc,n.id limit 3) x;
 return jsonb_build_object('state',coalesce(st,'available'),'items',result);
end $$;
revoke all on function public.gimmi_reoffer(text,uuid,uuid) from public,anon;
grant execute on function public.gimmi_reoffer(text,uuid,uuid) to authenticated;

create or replace function gimmi_reoffer.notify(n public.requests) returns void
language plpgsql security definer set search_path='' as $$
begin
 with matched as (
  insert into gimmi_reoffer.seen(source,request_id)
   select s.source,n.id from gimmi_reoffer.stock s where s.state='watch' and s.watch_until>now() and gimmi_reoffer.matches(s.source,n)
   order by s.source limit 250 on conflict do nothing returning source
 )
 insert into public.notifications(recipient_id,request_id,offer_id,title,body)
  select o.seller_id,n.id,o.id,'Появилось желание для твоей вещи','Подходящее желание: «'||left(n.title,80)||'». Проверь условия перед ответом.'
  from matched m join public.offers o on o.id=m.source;
end $$;
revoke all on function gimmi_reoffer.notify(public.requests) from public,anon,authenticated;

do $$ declare def text:=pg_get_functiondef('gimmi_outbox.request_match(public.requests,jsonb)'::regprocedure);
 old text:=$a$  -- Следующие волны — только пока на желание никто не ответил.$a$;
 begin
  if strpos(def,old)=0 then raise exception 'Не найден шаг подбора'; end if;
  execute replace(def,old,$b$  if v_wave=1 then perform gimmi_reoffer.notify(n); end if;
  -- Следующие волны — только пока на желание никто не ответил.$b$);
 end $$;

do $$ declare def text:=pg_get_functiondef('gimmi_core.gimmi_control_retention()'::regprocedure);
 old text:=$a$select jsonb_build_object('cohorts',$a$;
 begin
  if strpos(def,old)=0 then raise exception 'Не найден блок удержания'; end if;
  execute replace(def,old,$b$select jsonb_build_object('reoffers_7d',(select count(*) from gimmi_reoffer.sent where created_at>now()-interval '7 days'),'cohorts',$b$);
 end $$;

create or replace function public.gimmi_reoffer_ready(p_offers uuid[]) returns uuid[]
language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(x.id),'{}'::uuid[]) from (
  select distinct id from unnest(p_offers[1:100]) as q(id)
  where auth.uid() is not null and public.hochu_account_active_v10() and gimmi_reoffer.eligible(id,auth.uid())
    and not exists(select 1 from gimmi_reoffer.stock s where s.source=id and s.state='sold')) x
$$;
revoke all on function public.gimmi_reoffer_ready(uuid[]) from public,anon;
grant execute on function public.gimmi_reoffer_ready(uuid[]) to authenticated;
