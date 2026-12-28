-- ГИММИ: аудит 116, п. 650 — ответил на дату или новые условия в самой сделке, значит, дело закрыто везде.
-- Было: уведомление «Срок сделки · предложена дата» оставалось непрочитанным после «Подходит» в сделке, и «Нужно сделать» считало его
-- делом даже у завершённой сделки. То же — с «Продавец предложил изменить условия сделки».
-- Стало: согласие, отказ, отзыв и встречное предложение даты гасят прежние уведомления о дате по этой сделке; ответ на новые условия и их
-- отзыв — уведомление о них. Новое предложение приходит новым непрочитанным уведомлением. Права и ответы функций прежние.
set local lock_timeout = '2s';
create or replace function gimmi_market.notice_done(p_users uuid[], p_offer uuid, p_title text)
returns void language sql security definer set search_path = '' as $function$
  update public.notifications set read_at = clock_timestamp()
   where offer_id = p_offer and recipient_id = any(p_users) and title = p_title and read_at is null
$function$;
comment on function gimmi_market.notice_done(uuid[], uuid, text) is 'Аудит 116, п. 650: на предложение ответили — непрочитанные уведомления о нём погашены.';
revoke all on function gimmi_market.notice_done(uuid[], uuid, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION hochu_guidance_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid();v_deal public.deals%rowtype;v_row hochu_guidance_private.schedule%rowtype;v_id uuid;v_other uuid;v_at timestamptz;v_note text:=btrim(coalesce(p_data->>'note',''));v_revision integer;v_result jsonb;
begin
 -- Новый аудит, п. 558: пустое действие отклоняется сразу.
 if p_action is null then raise exception 'Неизвестное действие' using errcode='22023';end if;
 if v_actor is not null and not public.hochu_account_active_v10() then raise exception 'Аккаунт недоступен' using errcode='42501';end if;
 if p_action='activity' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>100 then raise exception 'До 100 желаний за запрос';end if;
  return coalesce((select jsonb_agg(x) from(select r.id as request_id,count(o.id)::integer as offer_count,
   greatest(max(o.created_at),case when r.buyer_id=v_actor then (select max(m.created_at) from public.messages m join public.offers mo on mo.id=m.offer_id where mo.request_id=r.id and m.sender_id=mo.seller_id and not exists(select 1 from public.hochu_suspensions where user_id=m.sender_id) and gimmi_market.offer_open(mo.id)) else null end) as last_at,
   r.buyer_id=v_actor as own from public.requests r left join public.offers o on o.request_id=r.id and not exists(select 1 from public.hochu_suspensions where user_id=o.seller_id)
    and (not exists (select 1 from gimmi_v151_safety.queue q where q.offer_id = o.id and q.status <> 'approved') or exists (select 1 from public.deals od where od.offer_id = o.id and od.status <> 'cancelled')) -- новый аудит, п. 564: без предложений на проверке
   where r.id in(select value::uuid from jsonb_array_elements_text(p_data->'ids')) and not r.is_hidden and (r.buyer_id=v_actor or (r.status='open' and (r.expires_at is null or r.expires_at>now()))) and not hochu_workspace_private.blocked(v_actor,r.buyer_id) and not exists(select 1 from public.hochu_suspensions where user_id=r.buyer_id) group by r.id,r.buyer_id)x),'[]'::jsonb);
 end if;
 if v_actor is null or not public.hochu_account_active_v10() then raise exception 'Войди в активный аккаунт' using errcode='42501';end if;
 v_id:=(p_data->>'deal_id')::uuid;select * into v_deal from public.deals where id=v_id and v_actor in(buyer_id,seller_id) for update;
 if v_deal.id is null or v_actor not in(v_deal.buyer_id,v_deal.seller_id) then raise exception 'Сделка недоступна' using errcode='42501';end if;
 v_other:=case when v_actor=v_deal.buyer_id then v_deal.seller_id else v_deal.buyer_id end;
 if p_action='get' then
  select * into v_row from hochu_guidance_private.schedule where deal_id=v_id;
  return jsonb_build_object('deal_id',v_id,'agreed_at',v_row.agreed_at,'proposal_at',v_row.proposal_at,'proposed_by',v_row.proposed_by,'revision',coalesce(v_row.revision,0),'delay_note',coalesce(v_row.delay_note,''),'own_proposal',v_row.proposed_by=v_actor,'active',v_deal.status not in ('completed','cancelled') and not hochu_workspace_private.blocked(v_actor,v_other) and not exists(select 1 from hochu_workspace_private.flow f where f.deal_id=v_id and f.stage in ('received','completed','cancelled')),'events',coalesce((select jsonb_agg(x) from(select e.kind,e.at,e.note,e.created_at,e.actor_id=v_actor as own from hochu_guidance_private.events e where e.deal_id=v_id order by e.created_at,e.id)x),'[]'::jsonb));
 end if;
 if v_deal.status in ('completed','cancelled') or exists(select 1 from hochu_workspace_private.flow f where f.deal_id=v_id and f.stage in ('received','completed','cancelled')) then raise exception 'Передача завершена или сделка закрыта';end if;
 if hochu_workspace_private.blocked(v_actor,v_other) or exists(select 1 from public.hochu_suspensions where user_id=v_other) then raise exception 'Согласование недоступно' using errcode='42501';end if;
 if p_action is null or p_action not in ('propose','accept','decline','withdraw','delay') then raise exception 'Неизвестное действие';end if;
 insert into hochu_guidance_private.schedule(deal_id) values(v_id) on conflict do nothing;
 select * into v_row from hochu_guidance_private.schedule where deal_id=v_id for update;
 if coalesce((p_data->>'revision')::integer,-1)<>v_row.revision then raise exception 'Условия изменились. Обнови окно и проверь дату.' using errcode='40001';end if;
 if (select count(*) from hochu_guidance_private.events where actor_id=v_actor and created_at>now()-interval '24 hours')>=30 then raise exception 'До 30 изменений сроков за сутки';end if;
 if char_length(v_note)>500 then raise exception 'Комментарий — до 500 символов';end if;
 if p_action='propose' then
  if coalesce(p_data->>'at','')!~'(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'Дата должна содержать часовой пояс';end if;
  v_at:=(p_data->>'at')::timestamptz;if v_at<=now()+interval '1 minute' or v_at>now()+interval '365 days' then raise exception 'Выбери будущую дату в пределах года';end if;
  if v_row.agreed_at is not null and char_length(v_note)<4 then raise exception 'Укажи причину переноса — от 4 символов';end if;
  update hochu_guidance_private.schedule set proposal_at=v_at,proposed_by=v_actor,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 elsif p_action='accept' then
  if v_row.proposal_at is null or v_row.proposed_by=v_actor or v_row.proposal_at<=now() then raise exception 'Подтвердить можно актуальную дату второй стороны' using errcode='42501';end if;
  v_at:=v_row.proposal_at;
  update hochu_guidance_private.schedule set agreed_at=v_at,agreed_revision=agreed_revision+1,proposal_at=null,proposed_by=null,delay_note='',delayed_by=null,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 elsif p_action in ('decline','withdraw') then
  if v_row.proposal_at is null or (p_action='withdraw' and v_row.proposed_by<>v_actor) or (p_action='decline' and v_row.proposed_by=v_actor) then raise exception 'Предложение недоступно' using errcode='42501';end if;
  v_at:=v_row.proposal_at;
  update hochu_guidance_private.schedule set proposal_at=null,proposed_by=null,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 elsif p_action='delay' then
  if v_row.agreed_at is null or char_length(v_note)<4 then raise exception 'Сначала согласуй дату и укажи причину задержки';end if;
  v_at:=v_row.agreed_at;
  update hochu_guidance_private.schedule set delay_note=v_note,delayed_by=v_actor,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 end if;
 -- Аудит 116, п. 650: на прежнее предложение даты уже ответили (или его заменили) — уведомление о нём больше не дело.
 -- Строка сделки заблокирована, версия сверена, поэтому более нового предложения здесь быть не может: своё уведомление добавит вставка ниже.
 if p_action<>'delay' then perform gimmi_market.notice_done(array[v_actor,v_other],v_deal.offer_id,'Срок сделки · предложена дата');end if;
 insert into hochu_guidance_private.events(deal_id,actor_id,kind,at,note) values(v_id,v_actor,p_action,v_at,v_note);
 insert into public.notifications(recipient_id,title,body,offer_id,request_id) values(v_other,'Срок сделки · '||case p_action when 'propose' then 'предложена дата' when 'accept' then 'дата согласована' when 'delay' then 'сообщение о задержке' else 'предложение даты изменено' end,gimmi_market.date_notice(p_action,v_at,v_note,p_data->>'tz'),v_deal.offer_id,v_deal.request_id);
 return '{}'::jsonb;
end$function$;
-- Гостю нужно действие activity (число предложений у открытых желаний), права прежние.
revoke all on function hochu_guidance_private.api(text, jsonb) from public;
grant execute on function hochu_guidance_private.api(text, jsonb) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.gimi_deal_terms_v122(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_deal uuid := gimi_v122_private.as_uuid(p_data ->> 'deal_id');
  v_change uuid := gimi_v122_private.as_uuid(p_data ->> 'change_id');
  v_key uuid := gimi_v122_private.as_uuid(p_data ->> 'key');
  v_role text;
  d public.deals%rowtype;
  f hochu_workspace_private.flow%rowtype;
  c gimi_v122_private.term_changes%rowtype;
  v_rev integer;
  v_open boolean;
  t jsonb := coalesce(p_data -> 'terms', '{}'::jsonb);
  v_set jsonb := '{}'::jsonb;
  v_old jsonb; v_new jsonb;
  v_price numeric; v_text text; v_new_text text; v_new_price numeric;
  v_unit text; v_label text; k_rate bigint; n_count integer; n_hours numeric; k_total bigint;
  v_comment text := btrim(coalesce(p_data ->> 'comment', ''));
  v_delivery text; v_shipping text;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  -- Новый аудит, п. 558: пустое действие отклоняется сразу («null not in (…)» не даёт «да», и проверка молчала).
  if p_action is null or p_action not in ('get', 'propose', 'accept', 'decline', 'withdraw', 'agree') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if p_action <> 'get' and not public.hochu_account_active_v10() then raise exception 'Аккаунт ограничен' using errcode = '42501'; end if;
  if p_action = 'get' then select * into d from public.deals where id = v_deal;
  else select * into d from public.deals where id = v_deal for update; end if;
  v_role := case when d.id is null then null else gimi_v122_private.deal_role(v_deal, v_uid) end;
  if v_role is null then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
  if p_action = 'get' then return gimi_v122_private.deal_state(v_deal, v_uid); end if;
  if v_role = 'staff' then raise exception 'Условия сделки согласуют покупатель и продавец' using errcode = '42501'; end if;

  select * into f from hochu_workspace_private.flow where deal_id = v_deal;
  select revision into v_rev from gimi_v122_private.deal_terms where deal_id = v_deal;
  v_rev := coalesce(v_rev, 1);
  v_open := d.status = 'selected' and coalesce(f.stage, 'selected') in ('selected', 'agreed', 'ready', 'shipped', 'started', 'work_done');
  v_price := coalesce(d.offer_price, (select o.price from public.offers o where o.id = d.offer_id));
  v_text := coalesce(d.offer_description, (select o.description from public.offers o where o.id = d.offer_id), '');

  -- ── Подтверждение согласованных условий (прежний шаг сделки) со сверкой версии условий ──
  if p_action = 'agree' then
    if (v_role = 'buyer' and coalesce(f.buyer_agreed, false)) or (v_role = 'seller' and coalesce(f.seller_agreed, false)) then
      return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true);   -- повтор после потерянного ответа
    end if;
    if exists (select 1 from gimi_v122_private.term_changes where deal_id = v_deal and status = 'pending') then
      raise exception 'Сначала ответь на предложенное изменение условий' using errcode = '40001';
    end if;
    if (p_data ->> 'revision') is null or (p_data ->> 'revision') !~ '^[0-9]{1,9}$' or (p_data ->> 'revision')::integer <> v_rev then
      raise exception 'Условия сделки изменились. Проверь их заново.' using errcode = '40001';
    end if;
    perform public.hochu_workspace_v25('deal_step', jsonb_build_object('deal_id', v_deal, 'step', 'agree', 'revision', p_data -> 'flow_revision'));
    return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false);
  end if;

  -- ── Предложение новых условий ──
  if p_action = 'propose' then
    if v_role <> 'seller' then raise exception 'Изменить условия предлагает продавец' using errcode = '42501'; end if;
    if v_key is null then raise exception 'Нет ключа запроса' using errcode = '22023'; end if;
    select * into c from gimi_v122_private.term_changes where deal_id = v_deal and client_key = v_key;
    if found then return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true, 'change_id', c.id); end if;
    if not v_open then raise exception 'На этом этапе условия уже не меняются' using errcode = '42501'; end if;
    if hochu_workspace_private.blocked(d.buyer_id, d.seller_id) then raise exception 'Взаимодействие с этим пользователем ограничено' using errcode = '42501'; end if;
    if (p_data ->> 'revision') is null or (p_data ->> 'revision') !~ '^[0-9]{1,9}$' or (p_data ->> 'revision')::integer <> v_rev then
      raise exception 'Условия сделки уже изменились. Открой их заново.' using errcode = '40001';
    end if;
    if exists (select 1 from gimi_v122_private.term_changes where deal_id = v_deal and status = 'pending') then
      raise exception 'Покупатель ещё не ответил на прежнее предложение. Отзови его, чтобы отправить новое.' using errcode = '23505';
    end if;
    if (select count(*) from gimi_v122_private.term_changes where proposed_by = v_uid and created_at > clock_timestamp() - interval '1 hour') >= 20 then
      raise exception 'Слишком много изменений условий за час. Попробуй позже' using errcode = '42501';
    end if;
    if jsonb_typeof(t) <> 'object' then raise exception 'Проверь условия' using errcode = '22023'; end if;
    if char_length(v_comment) > 300 or v_comment ~ E'[\r\n]' then raise exception 'Комментарий — одна строка до 300 символов' using errcode = '22023'; end if;

    v_old := gimi_v122_private.unit(v_price, v_text, null);
    v_new_price := v_price;
    -- Единица и состав цены: сумму считает сервер.
    if t ? 'unit' then
      v_unit := t ->> 'unit';
      v_label := case v_unit when 'piece' then 'за штуку' when 'kit' then 'за комплект' when 'hour' then 'за час' when 'job' then 'за всю работу' end;
      if v_label is null then raise exception 'Единица цены — за штуку, за комплект, за час или за всю работу' using errcode = '22023'; end if;
      v_set := jsonb_build_object('Единица цены', v_label, 'Цена за единицу, ₽', null, 'Количество единиц', null, 'Согласовано часов', null, 'Состав комплекта', null);
      if v_unit = 'job' then
        k_total := gimi_v122_private.kop(t ->> 'total');
        if k_total is null or k_total < 1 or k_total > 100000000000 then raise exception 'Сумма за всю работу — больше нуля и не больше 1 000 000 000 ₽, копейки — не больше двух знаков' using errcode = '22023'; end if;
      else
        k_rate := gimi_v122_private.kop(t ->> 'unit_price');
        if k_rate is null then raise exception 'Цена за единицу — число, копейки — не больше двух знаков' using errcode = '22023'; end if;
        if k_rate < 1 then raise exception 'Цена за единицу должна быть больше нуля' using errcode = '22023'; end if;
        if k_rate > 100000000000 then raise exception 'Цена за единицу — не больше 1 000 000 000 ₽' using errcode = '22023'; end if;
        v_set := v_set || jsonb_build_object('Цена за единицу, ₽', gimi_v122_private.money_text(k_rate));
        if v_unit = 'piece' then
          n_count := d.quantity;                                            -- количество штук берётся из сделки, а не от клиента
          v_set := v_set || jsonb_build_object('Количество единиц', n_count::text);
          k_total := k_rate * n_count;
        elsif v_unit = 'kit' then
          if coalesce(t ->> 'count', '') !~ '^[0-9]{1,5}$' or (t ->> 'count')::integer not between 1 and 10000 then raise exception 'Количество комплектов — целое число от 1 до 10 000' using errcode = '22023'; end if;
          n_count := (t ->> 'count')::integer;
          if char_length(btrim(coalesce(t ->> 'kit', ''))) not between 3 and 300 or (t ->> 'kit') ~ E'[\r\n]' then raise exception 'Опиши состав комплекта — одна строка от 3 до 300 символов' using errcode = '22023'; end if;
          v_set := v_set || jsonb_build_object('Количество единиц', n_count::text, 'Состав комплекта', btrim(t ->> 'kit'));
          k_total := k_rate * n_count;
        else
          if t ->> 'hours' is null or t ->> 'hours' = '' then k_total := k_rate;                 -- часы не согласованы: сумма = ставка
          elsif (t ->> 'hours') !~ '^[0-9]{1,5}(\.[05])?$' or (t ->> 'hours')::numeric < 0.5 or (t ->> 'hours')::numeric > 10000 then
            raise exception 'Часы — от 0,5 до 10 000 с шагом 0,5' using errcode = '22023';
          else
            n_hours := (t ->> 'hours')::numeric;
            if (k_rate * (n_hours * 2)::bigint) % 2 <> 0 then raise exception 'Ставка × часы должна давать сумму в целых копейках' using errcode = '22023'; end if;
            k_total := k_rate * (n_hours * 2)::bigint / 2;
            v_set := v_set || jsonb_build_object('Согласовано часов', trim(trailing '.' from trim(trailing '0' from to_char(n_hours, 'FM99990.0'))));
          end if;
        end if;
      end if;
      if k_total > 100000000000 then raise exception 'Итоговая сумма — не больше 1 000 000 000 ₽' using errcode = '22023'; end if;
      v_new_price := k_total / 100.0;
    end if;
    -- Дополнительные услуги.
    if t ? 'extras' then
      if jsonb_typeof(t -> 'extras') = 'null' or btrim(coalesce(t ->> 'extras', '')) = '' then
        v_set := v_set || jsonb_build_object('Дополнительные услуги', null, 'Стоимость дополнительных услуг, ₽', null);
      else
        if char_length(btrim(t ->> 'extras')) not between 3 and 200 or (t ->> 'extras') ~ E'[\r\n]' then raise exception 'Дополнительные услуги — одна строка от 3 до 200 символов' using errcode = '22023'; end if;
        v_set := v_set || jsonb_build_object('Дополнительные услуги', btrim(t ->> 'extras'), 'Стоимость дополнительных услуг, ₽', null);
        if coalesce(t ->> 'extras_cost', '') <> '' then
          if gimi_v122_private.kop(t ->> 'extras_cost') is null or gimi_v122_private.kop(t ->> 'extras_cost') > 100000000000 then raise exception 'Стоимость дополнительных услуг — от 0 до 1 000 000 000 ₽, копейки — не больше двух знаков' using errcode = '22023'; end if;
          v_set := v_set || jsonb_build_object('Стоимость дополнительных услуг, ₽', gimi_v122_private.money_text(gimi_v122_private.kop(t ->> 'extras_cost')));
        end if;
      end if;
    end if;
    -- Получение и доставка: те же значения, что в форме предложения.
    if t ? 'delivery' then
      v_delivery := t ->> 'delivery';
      if v_delivery not in ('Самовывоз', 'Доставка', 'Самовывоз и доставка') then raise exception 'Проверь способ получения' using errcode = '22023'; end if;
      v_set := v_set || jsonb_build_object('Получение товара', v_delivery, 'Оплата доставки', null, 'Стоимость доставки, ₽', null);
      if v_delivery <> 'Самовывоз' then
        v_shipping := coalesce(t ->> 'shipping', 'unknown');
        if v_shipping = 'free' then v_set := v_set || jsonb_build_object('Оплата доставки', 'Бесплатно');
        elsif v_shipping = 'fixed' then
          if coalesce(t ->> 'shipping_cost', '') !~ '^[0-9]{1,10}$' or (t ->> 'shipping_cost')::bigint > 1000000000 then raise exception 'Стоимость доставки — целое число рублей от 0 до 1 000 000 000' using errcode = '22023'; end if;
          v_set := v_set || jsonb_build_object('Оплата доставки', 'Фиксированная стоимость', 'Стоимость доставки, ₽', ((t ->> 'shipping_cost')::bigint)::text);
        elsif v_shipping = 'unknown' then v_set := v_set || jsonb_build_object('Оплата доставки', 'По договорённости');
        else raise exception 'Проверь оплату доставки' using errcode = '22023';
        end if;
      end if;
    end if;

    v_new_text := gimi_v122_private.set_lines(v_text, v_set);
    if char_length(v_new_text) > 2000 then raise exception 'Условия получились слишком длинными: вместе с описанием допускается 2000 символов' using errcode = '22023'; end if;
    v_new := gimi_v122_private.unit(v_new_price, v_new_text, case when coalesce(v_unit, v_old ->> 'unit') = 'piece' then d.quantity end);
    if (v_new ->> 'error') is not null then raise exception '%', v_new ->> 'error' using errcode = '22023'; end if;
    if v_new_price = v_price and v_new_text = v_text then raise exception 'Новые условия совпадают с действующими' using errcode = '22023'; end if;

    insert into gimi_v122_private.term_changes (deal_id, base_revision, proposed_by, old_price, old_description, new_price, new_description, comment, client_key)
    values (v_deal, v_rev, v_uid, v_price, v_text, v_new_price, v_new_text, v_comment, v_key) returning * into c;
    perform gimi_v122_private.note(d.buyer_id, v_deal, 'Продавец предложил изменить условия сделки', 'Проверь новые условия: они начнут действовать только после твоего согласия.');
    return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false, 'change_id', c.id);
  end if;

  -- ── Ответ на предложение ──
  select * into c from gimi_v122_private.term_changes where id = v_change and deal_id = v_deal for update;
  if not found then raise exception 'Предложение об изменении условий не найдено' using errcode = '42501'; end if;

  if p_action = 'withdraw' then
    if v_role <> 'seller' then raise exception 'Отозвать предложение может продавец' using errcode = '42501'; end if;
    if c.status = 'withdrawn' then return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true); end if;
    if c.status <> 'pending' then raise exception 'Покупатель уже ответил на это предложение' using errcode = '40001'; end if;
    update gimi_v122_private.term_changes set status = 'withdrawn', decided_at = clock_timestamp(), decided_by = v_uid where id = c.id;
    perform gimmi_market.notice_done(array[d.buyer_id], d.offer_id, 'Продавец предложил изменить условия сделки'); -- аудит 116, п. 650
    return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false);
  end if;

  if v_role <> 'buyer' then raise exception 'Ответить на изменение условий может покупатель' using errcode = '42501'; end if;
  if p_action = 'decline' then
    if c.status = 'declined' then return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true); end if;
    if c.status <> 'pending' then raise exception 'Это предложение уже неактуально. Обнови условия сделки.' using errcode = '40001'; end if;
    update gimi_v122_private.term_changes set status = 'declined', decided_at = clock_timestamp(), decided_by = v_uid where id = c.id;
    perform gimmi_market.notice_done(array[d.buyer_id], d.offer_id, 'Продавец предложил изменить условия сделки');
    perform gimi_v122_private.note(d.seller_id, v_deal, 'Покупатель отклонил изменение условий', 'Действуют прежние условия сделки.');
    return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false);
  end if;

  -- accept
  if c.status = 'accepted' then return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true); end if;
  if c.status <> 'pending' then raise exception 'Это предложение уже неактуально. Обнови условия сделки.' using errcode = '40001'; end if;
  if not v_open then raise exception 'На этом этапе условия уже не меняются' using errcode = '42501'; end if;
  if c.base_revision <> v_rev or (p_data ->> 'revision') is null or (p_data ->> 'revision') !~ '^[0-9]{1,9}$' or (p_data ->> 'revision')::integer <> v_rev
     or c.old_price is distinct from v_price or c.old_description is distinct from v_text then
    raise exception 'Условия сделки изменились. Проверь их заново.' using errcode = '40001';
  end if;
  update public.deals set offer_price = c.new_price, offer_description = c.new_description where id = v_deal;
  -- Чек сделки («согласованная сумма») показывает действующие условия.
  if to_regclass('hochu_growth_private.receipts') is not null then
    execute 'update hochu_growth_private.receipts set price = $1, offer_description = $2 where deal_id = $3' using c.new_price, c.new_description, v_deal;
  end if;
  insert into gimi_v122_private.deal_terms (deal_id, revision) values (v_deal, v_rev + 1)
  on conflict (deal_id) do update set revision = excluded.revision, changed_at = clock_timestamp();
  update gimi_v122_private.term_changes set status = 'accepted', decided_at = clock_timestamp(), decided_by = v_uid where id = c.id;
  perform gimmi_market.notice_done(array[d.buyer_id], d.offer_id, 'Продавец предложил изменить условия сделки');
  perform gimi_v122_private.note(d.seller_id, v_deal, 'Покупатель принял новые условия', 'Условия сделки обновлены.');
  return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false);
end $function$;
revoke all on function public.gimi_deal_terms_v122(text, jsonb) from public, anon;
grant execute on function public.gimi_deal_terms_v122(text, jsonb) to authenticated;
