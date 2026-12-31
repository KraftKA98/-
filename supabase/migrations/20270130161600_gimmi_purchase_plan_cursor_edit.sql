-- N03/#11. Стабильная пагинация и редактирование личного плана, без изменения структуры и записей при установке.
set local lock_timeout = '2s';
create or replace function public.gimmi_purchase_plan(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a uuid:=auth.uid(); pid uuid; rid uuid; plan gimmi_purchaseplans.plans;
  plan_title text:=btrim(coalesce(p_data->>'title','')); amount bigint;
  wanted uuid[]:='{}'; n integer; offs integer:=0; out jsonb;
  cursor_at timestamptz; cursor_id uuid; next_cursor jsonb;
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
  if p_action not in ('get','choices','create','add','remove','delete','update') or p_action is null then
    raise exception 'Неизвестное действие плана' using errcode='22023';
  end if;
  if p_action<>'choices' or p_data ? 'plan_id' then
    pid:=gimi_v122_private.as_uuid(p_data->>'plan_id');
    if pid is null then raise exception 'План недоступен' using errcode='42501'; end if;
  end if;
  -- Все изменения одного владельца сериализуем, чтобы два плана не заняли одно желание.
  -- Внешний ключ и уникальность request_id дополнительно гарантируют это при удалениях и гонках.
  if p_action in ('create','add','update') and gimmi_v157_private.gimmi_consent_off(a) then
    raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode='42501',hint='consent_revoked';
  end if;
  if p_action in ('create','add','remove','delete','update') then
    perform pg_advisory_xact_lock(hashtextextended('gimmi_purchaseplans:'||a::text,0));
    perform gimmi_maintenance.deny();
  end if;
  if pid is not null then
    select * into plan from gimmi_purchaseplans.plans p where p.id=pid and p.owner_id=a;
    if plan.id is null and p_action<>'create' then raise exception 'План недоступен' using errcode='42501'; end if;
  end if;
  if p_action='get' then return gimmi_purchaseplans.detail(pid,a); end if;
  if p_action='choices' then
    -- Старый клиент по-прежнему может передавать offset; новый передаёт курсор последней показанной строки.
    -- Сортировка (дата DESC, id ASC) не сдвигается, когда другое окно забирает уже показанное желание.
    if p_data ? 'cursor' then
      if p_data ? 'offset' then raise exception 'Неверная страница желаний' using errcode='22023'; end if;
      if p_data->'cursor' <> 'null'::jsonb then
        if jsonb_typeof(p_data->'cursor') is distinct from 'object' then
          raise exception 'Неверная страница желаний' using errcode='22023';
        end if;
        cursor_id:=gimi_v122_private.as_uuid(p_data->'cursor'->>'id');
        if cursor_id is null or coalesce(p_data->'cursor'->>'created_at','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?([+-][0-9]{2}:[0-9]{2}|Z)$' then
          raise exception 'Неверная страница желаний' using errcode='22023';
        end if;
        begin
          cursor_at:=(p_data->'cursor'->>'created_at')::timestamptz;
        exception when invalid_datetime_format or datetime_field_overflow or invalid_time_zone_displacement_value then
          raise exception 'Неверная страница желаний' using errcode='22023';
        end;
      end if;
    else
      if coalesce(p_data->>'offset','0') !~ '^[0-9]{1,6}$' then raise exception 'Неверная страница желаний' using errcode='22023'; end if;
      offs:=coalesce((p_data->>'offset')::integer,0);
    end if;
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id),'[]'::jsonb) into out from
      (select r.id,r.title,r.city,r.budget,r.created_at
       from public.requests r where r.buyer_id=a and not exists(select 1 from gimmi_purchaseplans.items i where i.request_id=r.id)
         and (cursor_at is null or r.created_at<cursor_at or (r.created_at=cursor_at and r.id>cursor_id))
       order by r.created_at desc,r.id offset offs limit 61) x;
    if jsonb_array_length(out)>60 then
      next_cursor:=jsonb_build_object('id',out->59->'id','created_at',out->59->'created_at');
    end if;
    return jsonb_build_object('items',case when jsonb_array_length(out)>60 then out-60 else out end,
      'more',jsonb_array_length(out)>60,'next_cursor',next_cursor);
  end if;
  if p_action='update' then
    amount:=gimi_v122_private.kop(p_data->>'budget');
    if char_length(plan_title) not between 1 and 100 or amount is null or amount not between 1 and 100000000000 then
      raise exception 'Укажи название (до 100 знаков) и бюджет от 0,01 до 1 000 000 000 ₽' using errcode='22023';
    end if;
    -- Только реквизиты личного плана. Не меняем желания, их бюджеты, предложения или сделки.
    update gimmi_purchaseplans.plans set title=plan_title, total_budget=amount::numeric/100 where id=pid and owner_id=a;
    return gimmi_purchaseplans.detail(pid,a);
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
    if char_length(plan_title) not between 1 and 100 or amount is null or amount not between 1 and 100000000000 then
      raise exception 'Укажи название (до 100 знаков) и бюджет от 0,01 до 1 000 000 000 ₽' using errcode='22023';
    end if;
    if plan.id is not null then
      -- Повтор после потери ответа — не второй план и не изменение прежнего названия/бюджета.
      if plan.title<>plan_title or plan.total_budget<>amount::numeric/100 then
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
    insert into gimmi_purchaseplans.plans(id,owner_id,title,total_budget) values(pid,a,plan_title,amount::numeric/100);
  end if;
  insert into gimmi_purchaseplans.items(request_id,plan_id) select w,pid from unnest(wanted) t(w) on conflict(request_id) do nothing;
  return gimmi_purchaseplans.detail(pid,a);
end $$;
revoke all on function public.gimmi_purchase_plan(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.gimmi_purchase_plan(text,jsonb) to authenticated;
