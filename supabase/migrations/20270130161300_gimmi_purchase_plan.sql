-- П. 1000. Личный план покупок: отдельное хранение, не часть публичного желания.
set local lock_timeout = '2s';
create schema gimmi_purchaseplans;
revoke all on schema gimmi_purchaseplans from public, anon, authenticated, service_role;
insert into gimmi_core.modules(schema_name,domain,deletion,title)
values ('gimmi_purchaseplans','market','cascade','Личные планы покупок');
insert into gimmi_v156_private.flags(key,enabled,needs_edition,description)
values ('purchase_plan',false,false,'Личные планы покупок (п. 1000)');
create table gimmi_purchaseplans.plans (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  total_budget numeric(12,2) not null check (total_budget > 0 and total_budget <= 1000000000),
  created_at timestamptz not null default now()
);
create index purchase_plans_owner_idx on gimmi_purchaseplans.plans(owner_id,created_at desc);
create table gimmi_purchaseplans.items(
  request_id uuid primary key references public.requests(id) on delete cascade,
  plan_id uuid not null references gimmi_purchaseplans.plans(id) on delete cascade
);
create index purchase_plan_items_idx on gimmi_purchaseplans.items(plan_id);
alter table gimmi_purchaseplans.plans enable row level security;
alter table gimmi_purchaseplans.items enable row level security;
revoke all on all tables in schema gimmi_purchaseplans from public,anon,authenticated,service_role;

-- Только фиксированная сопоставимая цена. Не подменяем итог часовой ставкой, ценой другого комплекта
-- или альтернативного товара. Цена из действующего предложения без доставки/дополнительных услуг.
create function gimmi_purchaseplans.best_price(p_request public.requests)
returns numeric language sql stable security definer set search_path = '' as $$
  select min(o.price) from public.offers o
  cross join lateral (select gimi_v122_private.unit(o.price,o.description,p_request.quantity) u) t
  where o.request_id=p_request.id and o.seller_id<>p_request.buyer_id
    and p_request.status='open' and not p_request.is_hidden and p_request.expires_at>now()
    and not exists(select 1 from hochu_auction_private.auctions a where a.request_id=p_request.id)
    and public.gimmi_offer_visible_v151(o.id) and not gimmi_market.removed(o.id)
    and not o.is_alternative
    and coalesce((select valid_until from hochu_trade_private.renewals where offer_id=o.id),o.valid_until)>now()
    and not gimmi_v157_private.gimmi_consent_off(o.seller_id)
    and not exists(select 1 from hochu_deletion_private.markers m where m.user_id=o.seller_id)
    and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id)
    and not exists(select 1 from hochu_trade_private.feedback f where f.offer_id=o.id and f.active)
    and not exists(select 1 from public.deals d where d.offer_id=o.id)
    and not hochu_workspace_private.blocked(p_request.buyer_id,o.seller_id)
    and not(t.u ? 'error')
    and (t.u->>'unit'='piece' or (t.u->>'unit'='job' and p_request.quantity=1))
$$;
revoke all on function gimmi_purchaseplans.best_price(public.requests) from public,anon,authenticated,service_role;

-- Данные для одного владельца; сумма фактически выбранных сделок по их снимку цены.
-- Отменённые сделки и неподтверждённые предложения не считаем. Несколько сделок складываются без повторения строк.
create function gimmi_purchaseplans.detail(p_id uuid,p_actor uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with lines as (
    select r.id,r.title,r.budget,r.city,
      case when d.active>0 then 'selected' when d.completed>0 then 'completed'
        when r.is_hidden then 'hidden' when r.status<>'open' then 'closed'
        when r.expires_at<=now() then 'expired' else 'open' end as state,
      case when d.active+d.completed=0 then gimmi_purchaseplans.best_price(r) end as best,
      d.selected,d.unknown
    from gimmi_purchaseplans.items i join public.requests r on r.id=i.request_id and r.buyer_id=p_actor
    join gimmi_purchaseplans.plans p on p.id=i.plan_id and p.owner_id=p_actor
    cross join lateral (
      select count(*) filter(where d.status='selected') active,
        count(*) filter(where d.status='completed') completed,
        coalesce(sum(v.amount),0) selected,
        count(*) filter(where v.amount is null) unknown
      from public.deals d left join hochu_growth_private.receipts x on x.deal_id=d.id
      cross join lateral (select coalesce(d.offer_price,x.price) price,
        gimi_v122_private.unit(coalesce(d.offer_price,x.price),coalesce(d.offer_description,x.offer_description),d.quantity) u) t
      cross join lateral (select case when not(t.u ? 'error') and not(t.u ? 'open') then t.price end amount) v
      where d.request_id=r.id and d.buyer_id=p_actor and d.status in ('selected','completed')
    ) d
    where p.id=p_id
  )
  select jsonb_build_object('id',p.id,'title',p.title,'budget',p.total_budget,
    'selected',coalesce((select sum(l.selected) from lines l),0),
    'unknown',coalesce((select sum(l.unknown) from lines l),0),
    'items',coalesce((select jsonb_agg(to_jsonb(l) order by l.title,l.id) from lines l),'[]'::jsonb))
  from gimmi_purchaseplans.plans p where p.id=p_id and p.owner_id=p_actor
$$;
revoke all on function gimmi_purchaseplans.detail(uuid,uuid) from public,anon,authenticated,service_role;

create function public.gimmi_purchase_plan(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a uuid:=auth.uid(); pid uuid; rid uuid; plan gimmi_purchaseplans.plans;
  title text:=btrim(coalesce(p_data->>'title','')); amount bigint;
  wanted uuid[]:='{}'; n integer; offs integer:=0; out jsonb;
begin
  if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Войди в активный аккаунт' using errcode='42501';
  end if;
  -- Отсутствие флага (например, на старой базе) тоже означает «выключено».
  if not exists(select 1 from gimmi_v156_private.flags where key='purchase_plan' and enabled and not needs_edition) then
    raise exception 'Планы покупок пока отключены' using errcode='55000';
  end if;
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Неверные данные плана' using errcode='22023'; end if;
  if p_action='list' then
    return jsonb_build_object('plans',coalesce((select jsonb_agg(
      jsonb_build_object('id',p.id,'title',p.title,'budget',p.total_budget,
        'count',(select count(*) from gimmi_purchaseplans.items i where i.plan_id=p.id))
      order by p.created_at desc,p.id) from gimmi_purchaseplans.plans p where p.owner_id=a),'[]'::jsonb));
  end if;
  if p_action not in ('get','choices','create','add','remove','delete') or p_action is null then
    raise exception 'Неизвестное действие плана' using errcode='22023';
  end if;
  if p_action<>'choices' or p_data ? 'plan_id' then
    pid:=gimi_v122_private.as_uuid(p_data->>'plan_id');
    if pid is null then raise exception 'План недоступен' using errcode='42501'; end if;
  end if;
  -- Все изменения одного владельца сериализуем, чтобы два плана не заняли одно желание.
  -- Внешний ключ и уникальность request_id дополнительно гарантируют это при удалениях и гонках.
  if p_action in ('create','add') and gimmi_v157_private.gimmi_consent_off(a) then
    raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode='42501',hint='consent_revoked';
  end if;
  if p_action in ('create','add','remove','delete') then
    perform pg_advisory_xact_lock(hashtextextended('gimmi_purchaseplans:'||a::text,0));
    perform gimmi_maintenance.deny();
  end if;
  if pid is not null then
    select * into plan from gimmi_purchaseplans.plans p where p.id=pid and p.owner_id=a;
    if plan.id is null and p_action<>'create' then raise exception 'План недоступен' using errcode='42501'; end if;
  end if;
  if p_action='get' then return gimmi_purchaseplans.detail(pid,a); end if;
  if p_action='choices' then
    if coalesce(p_data->>'offset','0') !~ '^[0-9]{1,6}$' then raise exception 'Неверная страница желаний' using errcode='22023'; end if;
    offs:=coalesce((p_data->>'offset')::integer,0);
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id),'[]'::jsonb) into out from
      (select r.id,r.title,r.city,r.budget,r.created_at
       from public.requests r where r.buyer_id=a and not exists(select 1 from gimmi_purchaseplans.items i where i.request_id=r.id)
       order by r.created_at desc,r.id offset offs limit 61) x;
    return jsonb_build_object('items',case when jsonb_array_length(out)>60 then out-60 else out end,
      'more',jsonb_array_length(out)>60);
  end if;
  if p_action='delete' then
    delete from gimmi_purchaseplans.plans where id=pid and owner_id=a;
    return jsonb_build_object('ok',true);
  end if;
  if p_action='remove' or (p_action='add' and not(p_data ? 'items')) then
    rid:=gimi_v122_private.as_uuid(p_data->>'request_id');
    if rid is null or not exists(select 1 from public.requests r where r.id=rid and r.buyer_id=a) then
      raise exception 'Добавлять можно только свои желания' using errcode='42501';
    end if;
    wanted:=array[rid];
    if p_action='remove' then
      delete from gimmi_purchaseplans.items where plan_id=pid and request_id=rid;
      return gimmi_purchaseplans.detail(pid,a);
    end if;
  end if;
  if p_action='create' or p_data ? 'items' then
    if jsonb_typeof(p_data->'items') is distinct from 'array' then
      raise exception 'Выбери свои желания' using errcode='22023';
    end if;
    if jsonb_array_length(p_data->'items')>60 then
      raise exception 'В плане не больше 60 желаний' using errcode='22023';
    end if;
    select coalesce(array_agg(gimi_v122_private.as_uuid(t.v)),'{}') into wanted from jsonb_array_elements_text(p_data->'items') t(v);
    if array_position(wanted,null) is not null or cardinality(wanted)<>(select count(distinct w) from unnest(wanted) t(w)) then
      raise exception 'Выбери каждое желание только один раз' using errcode='22023';
    end if;
  end if;
  if p_action='create' then
    amount:=gimi_v122_private.kop(p_data->>'budget');
    if char_length(title) not between 1 and 100 or amount is null or amount not between 1 and 100000000000 then
      raise exception 'Укажи название (до 100 знаков) и бюджет от 0,01 до 1 000 000 000 ₽' using errcode='22023';
    end if;
    if plan.id is not null then
      -- Повтор после потери ответа — не второй план и не изменение прежнего названия/бюджета.
      if plan.title<>title or plan.total_budget<>amount::numeric/100 then
        raise exception 'План уже существует' using errcode='55000';
      end if;
      return gimmi_purchaseplans.detail(pid,a);
    end if;
    if exists(select from gimmi_purchaseplans.plans p where p.id=pid) then raise exception 'План недоступен' using errcode='42501'; end if;
    if (select count(*) from gimmi_purchaseplans.plans p where p.owner_id=a)>=30 then
      raise exception 'Не больше 30 планов покупок' using errcode='54000';
    end if;
  end if;
  -- Сначала фиксируем желания (в одном порядке). Удаление или смена владельца не может обогнать привязку.
  perform 1 from public.requests r where r.id=any(wanted) and r.buyer_id=a order by r.id for update;
  get diagnostics n=row_count;
  if n<>cardinality(wanted) then raise exception 'Добавлять можно только свои желания' using errcode='42501'; end if;
  if exists(select from gimmi_purchaseplans.items i where i.request_id=any(wanted) and i.plan_id<>pid) then
    raise exception 'Желание уже входит в другой план' using errcode='55000';
  end if;
  if (select count(*) from gimmi_purchaseplans.items i where i.plan_id=pid and not(i.request_id=any(wanted)))+cardinality(wanted)>60 then
    raise exception 'В плане не больше 60 желаний' using errcode='54000';
  end if;
  if p_action='create' then
    insert into gimmi_purchaseplans.plans(id,owner_id,title,total_budget) values(pid,a,title,amount::numeric/100);
  end if;
  insert into gimmi_purchaseplans.items(request_id,plan_id) select w,pid from unnest(wanted) t(w) on conflict(request_id) do nothing;
  return gimmi_purchaseplans.detail(pid,a);
end $$;
revoke all on function public.gimmi_purchase_plan(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.gimmi_purchase_plan(text,jsonb) to authenticated;
-- Выгрузка своих данных включает планы даже при выключенном флаге. Не выдаём продавцов или чужие желания.
do $export$
declare
  body text:=pg_get_functiondef('public.gimi_data_export_v144()'::regprocedure);
  anchor constant text:=$a$    'Прочие записи', v_other,$a$;
  fragment constant text:=$f$    'Планы покупок', coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'название',p.title,'бюджет',p.total_budget,'создан',p.created_at,'желания',coalesce((select jsonb_agg(i.request_id order by i.request_id) from gimmi_purchaseplans.items i join public.requests prq on prq.id=i.request_id and prq.buyer_id=v where i.plan_id=p.id),'[]'::jsonb)) order by p.created_at,p.id) from gimmi_purchaseplans.plans p where p.owner_id=v),'[]'::jsonb),
$f$;
begin
  if (length(body)-length(replace(body,anchor,'')))/length(anchor)<>1 or strpos(body,fragment)>0 then
    raise exception 'Неожиданная форма экспорта данных (1000)';
  end if;
  execute replace(body,anchor,fragment||anchor);
end $export$;
select gimmi_maintenance.install();
