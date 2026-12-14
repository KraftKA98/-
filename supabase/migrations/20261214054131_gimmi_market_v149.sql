-- This upgrade preserves existing records. User pages no longer depend on the retired feature.
create schema if not exists gimmi_market;
revoke all on schema gimmi_market from public,anon,authenticated;
grant usage on schema gimmi_market to authenticated,anon;
create or replace function public.gimmi_due_v149(description text) returns date
language plpgsql immutable strict security invoker set search_path='' as $$
declare m text[]; d date;
begin
 m:=regexp_match(description,'^Срок покупки: (Сегодня|На этой неделе)\r?\nДата выбора срока: (\d{4}-\d\d-\d\d)(\r?\n|$)');
 if m is null then return null; end if;
 d:=m[2]::date;
 return d+case when m[1]='Сегодня' then 0 else 7-extract(isodow from d)::int end;
exception when invalid_datetime_format or datetime_field_overflow then return null;
end $$;

create or replace function public.gimmi_words_v149(t text) returns text
language plpgsql immutable strict security invoker set search_path='' as $$
declare s text:=replace(lower(pg_catalog.normalize(t,'NFKC')),'ё','е');
begin
 s:=regexp_replace(regexp_replace(regexp_replace(regexp_replace(s,'айфон(ы|а|ов)?','iphone','g'),'самсун[гк]','samsung','g'),'к?сяоми','xiaomi','g'),'эпп?л','apple','g');
 s:=regexp_replace(regexp_replace(s,'([а-яa-z])([0-9])','\1 \2','g'),'([0-9])([а-яa-z])','\1 \2','g');
 s:=regexp_replace(s,'[^[:alnum:]]+',' ','g');
 s:=regexp_replace(regexp_replace(regexp_replace(s,'\m(промакс|promax)\M','pro max','g'),'\mпро\M','pro','g'),'\mмакс\M','max','g');
 return trim(regexp_replace(regexp_replace(regexp_replace(s,'\mплюс\M','plus','g'),'\mмини\M','mini','g'),'\mультра\M','ultra','g'));
end $$;
create or replace function public.gimmi_match_v149(s text,q text[]) returns boolean
language plpgsql immutable strict security invoker set search_path='' as $$
declare term text; w text; pos int; ok boolean; ws text[]; clean text:=public.gimmi_words_v149(s);
begin
 if cardinality(q)=0 then return true; end if;
 if cardinality(q)>256 or length(s)>20000 then return false;end if;
 if strpos(replace(clean,' ',''),array_to_string(q,''))>0 then return true; end if;
 foreach term in array q loop
   if strpos(clean,term)>0 then continue; end if;
   if term!~'^[a-zа-я]{5,40}$' then return false; end if;
   ok:=false; ws:=coalesce(ws,string_to_array(clean,' '));
   foreach w in array ws loop
     if abs(length(w)-length(term))>1 or w!~'^[a-zа-я]{4,41}$' then continue; end if;
     pos:=1;
     while pos<=least(length(w),length(term)) and substr(term,pos,1)=substr(w,pos,1) loop pos:=pos+1; end loop;
     if substr(term,pos+(length(term)>=length(w))::int)=substr(w,pos+(length(w)>=length(term))::int) then ok:=true;exit;end if;
   end loop;
   if not ok then return false; end if;
 end loop;
 return true;
end $$;
revoke all on function public.gimmi_words_v149(text),public.gimmi_due_v149(text),public.gimmi_match_v149(text,text[]) from public;
grant execute on function public.gimmi_words_v149(text),public.gimmi_due_v149(text),public.gimmi_match_v149(text,text[]) to anon,authenticated;

CREATE OR REPLACE FUNCTION public.gimi_catalog_v138(p_filter jsonb DEFAULT '{}'::jsonb, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  q text[] := array(select jsonb_array_elements_text(p_filter->'terms'));
  aliases text[] := array(select jsonb_array_elements_text(p_filter->'aliases'));
  cats text[] := array(select jsonb_array_elements_text(p_filter->'categories'));
  blocked uuid[] := array(select value::uuid from jsonb_array_elements_text(p_filter->'blocked'));
  hidden uuid[] := array(select value::uuid from jsonb_array_elements_text(p_filter->'hidden'));
  city_filter text := coalesce(p_filter->>'city','');
  floor_price numeric := nullif(p_filter->>'min','')::numeric;
  ceiling_price numeric := nullif(p_filter->>'max','')::numeric;
  sort_by text := p_filter->>'sort';
  with_auctions boolean := coalesce((p_filter->>'auction')::boolean,false);
  soon boolean := coalesce((p_filter->>'soon')::boolean,false);
  with_counts boolean := coalesce((p_filter->>'counts')::boolean,false);
  for_map boolean := coalesce((p_filter->>'map')::boolean,false);
  for_seller boolean := coalesce((p_filter->>'seller')::boolean,false);
  band integer := (p_filter->>'band')::integer;
  competition integer := (p_filter->>'comp')::integer;
  zero_only boolean := coalesce(p_filter->'smart' ? 'zero',false);
  result jsonb;
begin
  if pg_column_size(p_filter)>131072 or cardinality(q)>256 or cardinality(aliases)>100 or p_offset<0 then
    raise exception 'Слишком много условий поиска' using errcode='22023';
  end if;
  with candidates as materialized (
    select r.id, r.budget, r.created_at, r.category, r.city,
      case when r.budget>=150000 then 4 when r.budget>=70000 then 3 when r.budget>=30000 then 2 when r.budget>=10000 then 1 else 0 end price_band
    from public.requests r
    where r.status='open' and not r.is_hidden and r.expired_at is null
      and (r.expires_at is null or r.expires_at>statement_timestamp())
      and (not for_seller or r.buyer_id is distinct from auth.uid())
      and r.id<>all(hidden) and r.buyer_id<>all(blocked)
      and (cardinality(cats)=0 or r.category=any(cats))
      and (floor_price is null or r.budget>=floor_price)
      and (p_filter->>'since' is null or r.created_at>=(p_filter->>'since')::timestamptz)
      and (p_filter->'product' is null or public.gimi_product_match_v138(r.title,r.description,p_filter->'product'))
      and (ceiling_price is null or r.budget<=ceiling_price)
      and (not (p_filter->'smart' ? 'big') or r.budget>=100000 or p_filter->'smart' is null)
      and (not (p_filter->'smart' ? 'day') or r.created_at>statement_timestamp()-interval '24 hours' or p_filter->'smart' is null)
      and (not (p_filter->'smart' ? 'urgent') or public.gimmi_due_v149(r.description) >= (statement_timestamp() at time zone 'Asia/Yekaterinburg')::date or p_filter->'smart' is null)
      and (city_filter='' or strpos(replace(lower(pg_catalog.normalize(r.city,'NFKC')),'ё','е'),city_filter)>0)
      and (cardinality(q)=0 or public.gimmi_match_v149(concat_ws(' ',r.title,r.description,r.category,r.city),q)
        or exists(select 1 from unnest(aliases) alt where strpos(lower(concat_ws(' ',r.title,r.description,r.category,r.city)),alt)>0))
  ), batches as (
    select array_agg(id) ids from (
      select id,(row_number() over()-1)/100 grp from candidates where with_counts or with_auctions
    ) z group by grp
  ), activity as materialized (
    select (a->>'request_id')::uuid id, (a->>'offer_count')::int n, a
    from batches b cross join lateral jsonb_array_elements(
      case when with_counts then public.hochu_guidance_v32('activity',jsonb_build_object('ids',b.ids)) else '[]'::jsonb end
    ) a
  ), auctions as materialized (
    select (u->>'request_id')::uuid id, u
    from batches b cross join lateral jsonb_array_elements(
      case when with_auctions then public.hochu_auction_feed_v245(b.ids) else '[]'::jsonb end
    ) u
    where u->>'status'='active' and (not soon or (u->>'ends_at')::timestamptz<=statement_timestamp()+interval '24 hours')
  ), filtered as materialized (
    select c.*,a.a,u.u,case when a.n=0 then 0 when a.n<5 then 1 when a.n>=5 then 2 end as comp
    from candidates c left join activity a on a.id=c.id left join auctions u on u.id=c.id
    where (not with_auctions or u.id is not null) and (not zero_only or a.n=0)
      and (band is null or c.price_band=band)
      and (competition is null or competition=case when a.n=0 then 0 when a.n<5 then 1 when a.n>=5 then 2 end)
  ), pending as materialized (
    select * from filtered f
    where p_filter->'after' is null or
      (case when sort_by='cheap' then f.budget when sort_by='expensive' then -f.budget else 0 end,
       -extract(epoch from f.created_at)) >
      (case when sort_by='cheap' then (p_filter#>>'{after,budget}')::numeric when sort_by='expensive' then -(p_filter#>>'{after,budget}')::numeric else 0 end,
       -extract(epoch from (p_filter#>>'{after,created_at}')::timestamptz))
      or ((coalesce(sort_by,'new') not in ('cheap','expensive') or f.budget=(p_filter#>>'{after,budget}')::numeric)
       and f.created_at=(p_filter#>>'{after,created_at}')::timestamptz and f.id<(p_filter#>>'{after,id}')::uuid)
  ), slice as (
    select f.id, f.a, f.u, f.created_at, f.budget from pending f
    order by case when sort_by='cheap' then f.budget end asc nulls last,
      case when sort_by='expensive' then f.budget end desc nulls last, f.created_at desc, f.id desc
    limit 40 offset case when p_filter ? 'after' then 0 else p_offset end
  ), items as (
    select r.id,r.buyer_id,r.title,r.description,r.category,r.city,r.budget,r.status,r.created_at,r.is_hidden,
      r.image_paths,r.revision,r.valid_for_days,r.expires_at,r.last_confirmed_at,r.expired_at,r.quantity
    from slice s join public.requests r on r.id=s.id
  )
  select jsonb_build_object(
    'total',(select count(*) from filtered),
    'remaining',greatest(0,(select count(*) from pending)-40-case when p_filter ? 'after' then 0 else p_offset end),
    'items',coalesce((select jsonb_agg(i order by case when sort_by='cheap' then i.budget end asc nulls last,
       case when sort_by='expensive' then i.budget end desc nulls last,i.created_at desc,i.id desc) from items i),'[]'),
    'activity',coalesce((select jsonb_agg(a) from slice where a is not null),'[]'),
    'auctions',coalesce((select jsonb_agg(u) from slice where u is not null),'[]'),
    'cells',case when for_map then (select jsonb_agg(g) from (
       select price_band,comp,count(*) n from filtered group by price_band,comp
    ) g) end,
    'summary',case when for_seller then (select jsonb_build_object('cities',count(distinct city),
       'budget',sum(budget),'categories',(select jsonb_object_agg(category,n) from (
        select category,count(*) n from filtered where category is not null group by category
       ) g)) from filtered) end
  ) into result;
  return result;
end;
$function$;

create table gimmi_market.watches(
 id uuid primary key default gen_random_uuid(), actor uuid not null references auth.users on delete cascade,
 term text not null, city text not null, created_at timestamptz not null default now(),unique(actor,term,city));
create table gimmi_market.later(
 actor uuid not null references auth.users on delete cascade, wish uuid not null references public.requests on delete cascade,
 due timestamptz not null,primary key(actor,wish));
create index later_due149 on gimmi_market.later(due);
create index later_wish149 on gimmi_market.later(wish);
create table gimmi_market.links(notice uuid primary key references public.notifications on delete cascade, campaign uuid not null);
create table gimmi_market.samples(hour_at timestamptz,device text,task text, n integer not null,failed integer not null,ms bigint not null, primary key(hour_at,device,task));
create table gimmi_market.health(component text primary key,url text,job bigint,started timestamptz,checked timestamptz,ok boolean,failures integer default 0);
alter table gimmi_market.watches enable row level security;
alter table gimmi_market.later enable row level security;
alter table gimmi_market.links enable row level security;
alter table gimmi_market.samples enable row level security;
alter table gimmi_market.health enable row level security;
revoke all on all tables in schema gimmi_market from public,anon,authenticated;

-- Only aggregate operational data is returned. Called from the guarded admin branch below.
create function gimmi_market.dashboard() returns jsonb language sql stable security invoker set search_path='' as $$
 with cohort as materialized (
  select r.id,r.category,r.status,r.created_at, first_at,extract(epoch from (first_at-r.created_at))/60 mins,
    exists(select from public.deals d where d.request_id=r.id and d.status='completed')
    or exists(select from gimi_v117_private.closures c where c.request_id=r.id and c.reason='bought_here' and c.reopened_at is null) bought
  from public.requests r left join lateral (select min(o.created_at) first_at from public.offers o where o.request_id=r.id) s on true
  where not r.is_hidden and r.created_at>=now()-interval '30 days'
 )
 select jsonb_build_object(
 'total',count(*),'mature',count(*) filter(where created_at<=now()-interval '24 hours'),
 'fast',count(*) filter(where created_at<=now()-interval '24 hours' and mins<=1440),
 'mean',round(avg(mins)),'median',round(percentile_cont(.5) within group(order by mins)),
 'zero',count(*) filter(where first_at is null),'completed',count(*) filter(where bought),
 'gaps',(select jsonb_agg(z) from (select category,count(*) n from cohort where first_at is null and status='open' and created_at<=now()-interval '24 hours' group by category order by count(*) desc limit 8) z),
 'health',(select jsonb_agg(jsonb_build_object('component',component,'checked',checked,'ok',ok) order by component) from gimmi_market.health),
 'perf',(select jsonb_agg(z) from (select device,task,sum(n) n,sum(failed) failed,round(sum(ms)/nullif(sum(n-failed),0)) ms from gimmi_market.samples where hour_at>now()-interval '24 hours' group by device,task order by device,task) z)
 ) from cohort
$$;
create function gimmi_market.account(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); i uuid; t text; c text; d timestamptz; result jsonb; f integer; duration int;
begin
 if pg_column_size(p_data)>4096 then raise exception 'Слишком большой запрос';end if;
 if p_action='sample' then
  t:=p_data->>'task'; c:=p_data->>'device'; f:=case when p_data->>'error'='true' then 1 else 0 end;
  duration:=least(120000,greatest(0,(p_data->>'ms')::int))*(1-f);
  if t in ('catalog','photo','message','app') and c in ('ios','android','desktop','other') then
    insert into gimmi_market.samples as s values(date_trunc('hour',now()),c,t,1,f,duration)
    on conflict(hour_at,device,task) do update set n=s.n+1,failed=s.failed+f,ms=s.ms+duration where s.n<2500;
  end if;
  return '{}'::jsonb;
 end if;
 if a is null or not public.hochu_account_active_v10() then raise exception 'Войди в активный аккаунт' using errcode='42501';end if;
 if p_action='profile' then
  i:=(p_data->>'user_id')::uuid;
  if hochu_workspace_private.blocked(a,i) or exists(select 1 from public.hochu_suspensions where user_id=i) then raise exception 'Профиль недоступен' using errcode='42501';end if;
  select jsonb_build_object('id',p.id,'name',p.display_name,'city',p.city,'about',p.about,'social_enabled',exists(select 1 from hochu_social_private.settings s where s.user_id=p.id and s.enabled)) into result from public.profiles p where p.id=i;
  if result is null then raise exception 'Профиль недоступен';end if;
  return result;
 elsif p_action='dashboard' and public.hochu_is_admin() then return gimmi_market.dashboard();
 elsif p_action='target' then
  select jsonb_build_object('id',l.campaign) into result from gimmi_market.links l join public.notifications n on n.id=l.notice where n.recipient_id=a and n.id=(p_data->>'id')::uuid;
  return result;
 elsif p_action in ('watch','unwatch','later','cancel','list') then
  perform pg_advisory_xact_lock(hashtextextended(a::text,149));
  i:=(p_data->>'id')::uuid;
  if p_action='watch' then
    t:=public.gimmi_words_v149(trim(p_data->>'term')); c:=public.gimmi_words_v149(trim(coalesce(p_data->>'city','')));
    if coalesce(length(t),0) not between 2 and 80 or length(c)>90 then raise exception 'Уточни название или город';end if;
    if (select count(*) from gimmi_market.watches where actor=a)>=20 then raise exception 'Можно следить за 20 товарами';end if;
    insert into gimmi_market.watches(actor,term,city) values(a,t,c) on conflict do nothing;
  elsif p_action='unwatch' then delete from gimmi_market.watches where id=i and actor=a;
  elsif p_action='later' then
    d:=(p_data->>'at')::timestamptz;
    if not exists(select from public.requests r where r.id=i and r.status='open' and not r.is_hidden and r.buyer_id<>a and r.expired_at is null and (r.expires_at is null or r.expires_at>d) and not hochu_workspace_private.blocked(a,r.buyer_id)) then raise exception 'К этому времени желание будет недоступно';end if;
    if d is null or d<=now() or d>now()+interval '90 days' or (select count(*) from gimmi_market.later where actor=a)>=100 then raise exception 'Проверь дату и число напоминаний';end if;
    insert into gimmi_market.later values(a,i,d) on conflict(actor,wish) do update set due=excluded.due;
  elsif p_action='cancel' then delete from gimmi_market.later where actor=a and wish=i;end if;
  return jsonb_build_object('watches',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'term',term,'city',city) order by created_at),'[]') from gimmi_market.watches where actor=a),
   'later',(select coalesce(jsonb_agg(jsonb_build_object('id',wish,'at',due,'title',r.title) order by due),'[]') from gimmi_market.later join public.requests r on r.id=wish where actor=a and r.status='open' and not r.is_hidden and r.expired_at is null and not hochu_workspace_private.blocked(a,r.buyer_id)));
 end if;
 raise exception 'Недоступно' using errcode='42501';
end $$;
revoke all on function gimmi_market.dashboard(),gimmi_market.account(text,jsonb) from public,anon,authenticated;
grant execute on function gimmi_market.account(text,jsonb) to authenticated,anon;
create function public.gimi_account_v149(p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select gimmi_market.account(p_action,p_data)$$;
revoke all on function public.gimi_account_v149(text,jsonb) from public;
grant execute on function public.gimi_account_v149(text,jsonb) to authenticated,anon;
-- Keep already opened tabs able to display profiles during the rollout.
create or replace function public.hochu_kindness_v28(p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select gimmi_market.account(case when p_action='profile' then 'profile' else 'retired' end,p_data)$$;
revoke execute on function hochu_kindness_private.api(text,jsonb) from public,authenticated,anon;


-- Process notifications outside the write transaction. A delayed job can catch up.
create function gimmi_market.tick() returns void language plpgsql security invoker set search_path='' as $$
declare x record; nid uuid;
begin
 if not pg_try_advisory_xact_lock(149,1) then return;end if;
 with due as (delete from gimmi_market.later where due<=now() returning *)
 insert into public.notifications(recipient_id,request_id,title,body)
 select l.actor,r.id,'Напоминание об отклике',left(r.title,95) from due l join public.requests r on r.id=l.wish
 where r.status='open' and not r.is_hidden and r.expired_at is null and (r.expires_at is null or r.expires_at>now())
 and not exists(select from public.offers o where o.request_id=r.id and o.seller_id=l.actor)
 and not hochu_workspace_private.blocked(l.actor,r.buyer_id);
 delete from gimmi_market.watches where created_at<now()-interval '90 days';
 for x in select w.actor,c.id,c.title,c.city,array_agg(w.id) ids from gimmi_market.watches w join public.hochu_crowd_campaigns_v200 c on c.created_at>=w.created_at
 where c.creator_id<>w.actor and c.status='open' and c.ends_at>now() and not hochu_workspace_private.blocked(w.actor,c.creator_id)
 and (w.city='' or w.city=public.gimmi_words_v149(c.city))
 and public.gimmi_match_v149(concat_ws(' ',c.title,c.description),string_to_array(w.term,' '))
 and (select count(*) from public.hochu_crowd_members_v200 m where m.campaign_id=c.id)<c.target_size
 group by w.actor,c.id,c.title,c.city order by min(c.created_at) limit 150 loop
   delete from gimmi_market.watches where id=any(x.ids);
   if found then
    insert into public.notifications(recipient_id,title,body) values(x.actor,'Открыт набор в группу',left(x.title,90)||' · '||left(x.city,80)) returning id into nid;
    insert into gimmi_market.links values(nid,x.id);
   end if;
 end loop;
end $$;
insert into gimmi_market.health(component,url) values
 ('Сайт','https://kraftka98.github.io/-/'),('Хранилище','https://vpgzqrwjttyasympoxjm.supabase.co/storage/v1/status'),('Каталог',null);
create function gimmi_market.check_site() returns void language plpgsql security invoker set search_path='' as $$
declare h record; success boolean; next_job bigint;
begin
 if not pg_try_advisory_xact_lock(149,2) then return;end if;
 delete from gimmi_market.samples where hour_at<now()-interval '7 days';
 for h in select * from gimmi_market.health for update loop
  success:=null; next_job:=null;
  if h.url is null then
    begin
     perform id from public.requests where status='open' and not is_hidden limit 1;
     success:=true;
    exception when others then success:=false; end;
  else
    if h.job is not null then
      select coalesce(status_code=200 and (h.component<>'Сайт' or strpos(content,'id="home"')>0),false) into success from net._http_response where id=h.job;
      success:=coalesce(success,false);
    end if;
    begin
      next_job:=net.http_get(url:=h.url,timeout_milliseconds:=10000);
    exception when others then success:=false;end;
  end if;
  if (success is false and h.failures=1) or (success and h.failures>=2) then
   insert into public.notifications(recipient_id,title,body) select user_id,'Состояние Гимми',h.component||case when success then ' · работа восстановлена' else ' · две проверки подряд завершились ошибкой' end from public.hochu_admins;
  end if;
  update gimmi_market.health set job=next_job,started=now(),checked=case when success is not null then now() end,ok=success,failures=case when success is false then failures+1 else 0 end where component=h.component;
 end loop;
end $$;
revoke all on function gimmi_market.tick(),gimmi_market.check_site() from public,anon,authenticated;
select cron.schedule('gimmi-watch-v149','* * * * *','select gimmi_market.tick()');
select cron.schedule('gimmi-health-v149','*/5 * * * *','select gimmi_market.check_site()');
select gimmi_market.check_site();
