-- ГИММИ 164 (новый аудит, п. 476): просьба продавца изменить условия не висит в закрытой сделке.
-- Раньше сделку отменяли или завершали, а строка просьбы оставалась «ждущей»: покупатель видел «Продавец предлагает изменить
-- условия» с кнопками, на которые сервер отвечал отказом. Теперь:
--   • при завершении и отмене сделки неотвеченная просьба получает состояние lapsed («снято») — строка остаётся в истории;
--   • состояние условий (deal_state) не отдаёт просьбу, когда условия уже не меняются, а в истории пишет
--     «снято: сделка отменена» / «снято: сделка завершена»;
--   • накопившиеся просьбы в закрытых сделках закрываются тем же состоянием, ничего не удаляется.
-- Уже выложенный сайт: новых отказов нет; историю он печатает словами, которые прислал сервер.
alter table gimi_v122_private.term_changes drop constraint term_changes_status_check;
alter table gimi_v122_private.term_changes add constraint term_changes_status_check
  check (status = any (array['pending'::text, 'accepted'::text, 'declined'::text, 'withdrawn'::text, 'lapsed'::text])) not valid;
alter table gimi_v122_private.term_changes validate constraint term_changes_status_check;

CREATE OR REPLACE FUNCTION hochu_workspace_private.guard_deal_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f hochu_workspace_private.flow%rowtype;
begin
 if tg_op='INSERT' then
  insert into hochu_workspace_private.flow(deal_id) values(new.id);
  insert into hochu_workspace_private.events(deal_id,actor_id,stage) values(new.id,auth.uid(),'selected');return new;
 end if;
 if new.status is not distinct from old.status then return new;end if;
 select * into f from hochu_workspace_private.flow where deal_id=old.id for update;
 -- п. 451: возврат в течение часа — только покупателем и только после того, как deal_return вернул этап.
 if old.status='completed' and new.status='selected' and old.buyer_id=auth.uid() and old.completed_at>now()-interval '1 hour' and f.stage not in ('completed','cancelled') and public.hochu_account_active_v10() then return new;end if;
 if old.status<>'selected' or not public.hochu_account_active_v10() then raise exception 'Сделка уже завершена или аккаунт недоступен' using errcode='42501';end if;
 if new.status='completed' and (new.buyer_id is distinct from auth.uid() or f.stage is distinct from 'received') then raise exception 'Сначала покупатель должен подтвердить получение' using errcode='42501';end if;
 if new.status='cancelled' and (auth.uid() is null or auth.uid() not in (old.buyer_id,old.seller_id) or f.stage is distinct from 'cancelled' or char_length(coalesce(f.cancel_reason,''))<5) then raise exception 'Укажи причину отмены через этапы сделки' using errcode='42501';end if;
 if new.status='completed' then update hochu_workspace_private.flow set stage='completed',revision=revision+1,updated_at=clock_timestamp() where deal_id=old.id;
  insert into hochu_workspace_private.events(deal_id,actor_id,stage) values(old.id,auth.uid(),'completed');
 end if;
 -- Новый аудит, п. 476: сделку завершили или отменили — неотвеченная просьба изменить условия снимается (строка остаётся в истории).
 if new.status in ('completed','cancelled') then
  update gimi_v122_private.term_changes set status='lapsed',decided_at=clock_timestamp() where deal_id=old.id and status='pending';
 end if;
 return new;
end$function$;

CREATE OR REPLACE FUNCTION gimi_v122_private.deal_state(p_deal uuid, p_uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d public.deals%rowtype;
  f hochu_workspace_private.flow%rowtype;
  r public.requests%rowtype;
  c gimi_v122_private.term_changes%rowtype;
  v_role text := gimi_v122_private.deal_role(p_deal, p_uid);
  v_rev integer;
  v_open boolean;
  v_price numeric;
  v_text text;
begin
  select * into d from public.deals where id = p_deal;
  select * into f from hochu_workspace_private.flow where deal_id = p_deal;
  select * into r from public.requests where id = d.request_id;
  select revision into v_rev from gimi_v122_private.deal_terms where deal_id = p_deal;
  select * into c from gimi_v122_private.term_changes where deal_id = p_deal and status = 'pending';
  v_open := d.status = 'selected' and coalesce(f.stage, 'selected') in ('selected', 'agreed', 'ready', 'shipped', 'started', 'work_done');
  -- Новый аудит, п. 476: когда условия уже не меняются (получено, завершено, отменено), просьбу не показываем:
  -- согласиться на неё нельзя, кнопки были бы мёртвыми.
  if not v_open then c := null; end if;
  v_price := coalesce(d.offer_price, (select o.price from public.offers o where o.id = d.offer_id));
  v_text := coalesce(d.offer_description, (select o.description from public.offers o where o.id = d.offer_id), '');
  return jsonb_build_object(
    'deal_id', d.id, 'offer_id', d.offer_id, 'request_id', d.request_id, 'role', v_role,
    'title', r.title, 'category', r.category, 'city', r.city,
    'seller_name', coalesce((select p.display_name from public.profiles p where p.id = d.seller_id), 'Продавец'),
    'revision', coalesce(v_rev, 1), 'price', v_price::text, 'was', gimmi_market.deal_was(d.id)::text, 'description', v_text, 'quantity', d.quantity,
    'unit', gimi_v122_private.unit(v_price, v_text, null),
    'stage', coalesce(f.stage, 'selected'), 'flow_revision', coalesce(f.revision, 0),
    'buyer_agreed', coalesce(f.buyer_agreed, false), 'seller_agreed', coalesce(f.seller_agreed, false),
    'open', v_open,
    'can_propose', v_open and v_role = 'seller' and c.id is null,
    'can_decide', v_open and v_role = 'buyer' and c.id is not null,
    'pending', case when c.id is null then null else jsonb_build_object(
      'id', c.id, 'base_revision', c.base_revision, 'mine', c.proposed_by = p_uid, 'comment', c.comment, 'created_at', c.created_at,
      'old_price', c.old_price::text, 'old_description', c.old_description, 'old_unit', gimi_v122_private.unit(c.old_price, c.old_description, null),
      'new_price', c.new_price::text, 'new_description', c.new_description, 'new_unit', gimi_v122_private.unit(c.new_price, c.new_description, null)) end,
    'history', coalesce((select jsonb_agg(jsonb_build_object(
        'id', h.id,
        -- прежний сайт печатает неизвестное состояние как есть, поэтому «снято» приходит готовыми словами
        'status', case when h.status = 'lapsed' then 'снято: сделка ' || case when d.status = 'cancelled' then 'отменена' else 'завершена' end else h.status end, 'created_at', h.created_at, 'decided_at', h.decided_at, 'comment', h.comment,
        'old_price', h.old_price::text, 'new_price', h.new_price::text,
        'old_description', h.old_description, 'new_description', h.new_description) order by h.created_at desc)
      from (select * from gimi_v122_private.term_changes x where x.deal_id = p_deal and x.status <> 'pending' order by x.created_at desc limit 10) h), '[]'::jsonb));
end $function$;

-- Накопившиеся: сделка закрыта, а просьба всё ещё «ждёт» (таблица небольшая: одна ждущая строка на сделку).
update gimi_v122_private.term_changes t set status = 'lapsed', decided_at = clock_timestamp()
 where t.status = 'pending'
   and exists (select 1 from public.deals d where d.id = t.deal_id and d.status in ('completed', 'cancelled'));
