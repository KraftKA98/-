-- ГИММИ 157.7 · CL2-UX-12: «Купить снова у продавца».
-- Покупатель повторяет желание по завершённой сделке, и продавец этой сделки получает
-- уведомление первым. Только своё открытое желание, только продавец своей завершённой
-- сделки, не чаще одного раза на пару «желание — продавец», с учётом блокировок.
create or replace function public.gimmi_rebuy_v157(p_deal uuid, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  d public.deals;
  r public.requests;
  t constant text := 'Покупатель снова зовёт тебя';
begin
  if me is null then raise exception 'Нужно войти' using errcode = '42501'; end if;
  select * into d from public.deals where id = p_deal and buyer_id = me and status = 'completed';
  if not found then raise exception 'Завершённая сделка не найдена' using errcode = 'P0002'; end if;
  select * into r from public.requests where id = p_request and buyer_id = me and status = 'open';
  if not found then raise exception 'Открытое желание не найдено' using errcode = 'P0002'; end if;
  if d.seller_id = me then raise exception 'Нельзя позвать себя' using errcode = '22023'; end if;
  if exists (select 1 from hochu_workspace_private.blocks b
             where (b.owner_id = d.seller_id and b.other_id = me) or (b.owner_id = me and b.other_id = d.seller_id)) then
    return jsonb_build_object('ok', false, 'reason', 'blocked');
  end if;
  if exists (select 1 from public.notifications n where n.recipient_id = d.seller_id and n.request_id = p_request and n.title = t) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  insert into public.notifications (recipient_id, request_id, title, body)
  values (d.seller_id, p_request, t, '«' || left(r.title, 80) || '» — покупатель уже покупал у тебя и ждёт твоё предложение первым.');
  return jsonb_build_object('ok', true);
end
$$;
revoke all on function public.gimmi_rebuy_v157(uuid, uuid) from public, anon;
grant execute on function public.gimmi_rebuy_v157(uuid, uuid) to authenticated;
