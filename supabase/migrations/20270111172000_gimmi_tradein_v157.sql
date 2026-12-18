-- ГИММИ 157.9 · CL2-NEW-04: «Сдам старый в зачёт».
-- Покупатель добавляет к своему желанию старую вещь: модель, память, состояние (3 варианта), заметку.
-- Продавец в своём предложении называет предварительную оценку старой вещи; покупатель видит доплату = цена − оценка
-- и может отсортировать предложения по доплате. Оценка предварительная, окончательная — при осмотре.
-- Описание старой вещи видно всем, кто видит желание; оценки — покупателю (все) и продавцу (своя).
-- Откат: supabase/rollback/20270111172000_gimmi_tradein_v157_rollback.sql

create schema if not exists gimmi_trade157_private;
revoke all on schema gimmi_trade157_private from public, anon, authenticated;

create table if not exists gimmi_trade157_private.wishes (
  request_id uuid primary key references public.requests(id) on delete cascade,
  model text not null check (char_length(model) between 2 and 120),
  memory text not null default '' check (char_length(memory) <= 40),
  condition text not null check (condition in ('excellent', 'good', 'fair')),
  note text not null default '' check (char_length(note) <= 300),
  updated_at timestamptz not null default now()
);
create table if not exists gimmi_trade157_private.estimates (
  offer_id uuid primary key references public.offers(id) on delete cascade,
  value numeric(12, 2) not null check (value >= 0 and value <= 100000000),
  updated_at timestamptz not null default now()
);
comment on table gimmi_trade157_private.wishes is 'CL2-NEW-04: старая вещь, которую покупатель сдаёт в зачёт.';
comment on table gimmi_trade157_private.estimates is 'CL2-NEW-04: предварительная оценка старой вещи продавцом.';

create or replace function public.gimmi_tradein_v157(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_req uuid; v_offer uuid; v_buyer uuid; v_hidden boolean; v_status text; v_seller uuid; v_value numeric;
begin
  p_data := coalesce(p_data, '{}'::jsonb);

  if p_action = 'get' then
    v_req := (p_data ->> 'request_id')::uuid;
    select r.buyer_id, r.is_hidden, r.status into v_buyer, v_hidden, v_status from public.requests r where r.id = v_req;
    if not found then return null; end if;
    -- Скрытое желание видят только автор и модераторы — как и само желание.
    if v_hidden and v_uid is distinct from v_buyer and not coalesce(public.hochu_is_admin(), false) then return null; end if;
    return (select jsonb_build_object('model', w.model, 'memory', w.memory, 'condition', w.condition, 'note', w.note, 'mine', v_uid = v_buyer,
      'estimates', coalesce((select jsonb_object_agg(e.offer_id, e.value) from gimmi_trade157_private.estimates e join public.offers o on o.id = e.offer_id
                    where o.request_id = v_req and v_uid is not null and (v_uid = v_buyer or o.seller_id = v_uid)), '{}'::jsonb))
      from gimmi_trade157_private.wishes w where w.request_id = v_req);
  end if;

  if v_uid is null or not public.hochu_account_active_v10() then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;

  if p_action in ('set', 'clear') then
    v_req := (p_data ->> 'request_id')::uuid;
    select r.buyer_id, r.status into v_buyer, v_status from public.requests r where r.id = v_req;
    if not found or v_buyer <> v_uid then raise exception 'Менять может только автор желания' using errcode = '42501'; end if;
    if p_action = 'clear' then
      delete from gimmi_trade157_private.wishes where request_id = v_req;
      return jsonb_build_object('ok', true);
    end if;
    if v_status <> 'open' then raise exception 'Желание уже не ищет предложения' using errcode = '22023'; end if;
    insert into gimmi_trade157_private.wishes (request_id, model, memory, condition, note)
    values (v_req, btrim(p_data ->> 'model'), left(btrim(coalesce(p_data ->> 'memory', '')), 40), p_data ->> 'condition', left(btrim(coalesce(p_data ->> 'note', '')), 300))
    on conflict (request_id) do update set model = excluded.model, memory = excluded.memory, condition = excluded.condition, note = excluded.note, updated_at = now();
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'estimate' then
    v_offer := (p_data ->> 'offer_id')::uuid;
    select o.seller_id, o.request_id into v_seller, v_req from public.offers o where o.id = v_offer;
    if not found or v_seller <> v_uid then raise exception 'Оценку даёт только автор предложения' using errcode = '42501'; end if;
    if not exists (select 1 from gimmi_trade157_private.wishes w where w.request_id = v_req) then raise exception 'Покупатель не сдаёт вещь в зачёт' using errcode = '22023'; end if;
    v_value := nullif(p_data ->> 'value', '')::numeric;
    if v_value is null then
      delete from gimmi_trade157_private.estimates where offer_id = v_offer;
    else
      insert into gimmi_trade157_private.estimates (offer_id, value) values (v_offer, round(v_value, 2))
      on conflict (offer_id) do update set value = excluded.value, updated_at = now();
    end if;
    return jsonb_build_object('ok', true);
  end if;

  raise exception 'Неизвестное действие' using errcode = '22023';
end $$;
revoke all on function public.gimmi_tradein_v157(text, jsonb) from public;
grant execute on function public.gimmi_tradein_v157(text, jsonb) to anon, authenticated;
comment on function public.gimmi_tradein_v157(text, jsonb) is 'CL2-NEW-04: «Сдам старый в зачёт» (get — всем, кто видит желание; set/clear — автор; estimate — продавец).';
