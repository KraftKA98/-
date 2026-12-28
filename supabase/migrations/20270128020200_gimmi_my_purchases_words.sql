-- ГИММИ 164 (аудит 116, п. 655): раздел покупателя везде называется «Мои покупки» — и в уведомлениях о документе и о гарантии.
-- Меняется только это название в тексте; отправленные раньше уведомления остаются как были.
set local lock_timeout = '2s';
CREATE OR REPLACE FUNCTION public.gimmi_demand_doc_add_v151(p_deal_id uuid, p_path text, p_kind text DEFAULT 'receipt'::text, p_title text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid := auth.uid(); d public.deals; o record; v_id uuid; v_title text := btrim(coalesce(p_title, '')); v_other uuid; v_req text;
begin
  if a is null or not public.hochu_account_active_v10() then raise exception 'Нужен вход в аккаунт' using errcode = '42501'; end if;
  select * into d from public.deals where id = p_deal_id;
  if not found or a not in (d.buyer_id, d.seller_id) then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
  if d.status = 'cancelled' then raise exception 'Сделка отменена — документы добавить нельзя' using errcode = '42501'; end if;
  -- Повтор того же файла — прежний ответ, без нового счёта.
  select x.id into v_id from gimmi_v151_demand.documents x where x.path = p_path and x.uploader_id = a;
  if v_id is not null then return jsonb_build_object('id', v_id, 'repeat', true); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_deal_id::text, 151));
  -- п. 582: у каждого участника свой запас — 10 документов
  if (select count(*) from gimmi_v151_demand.documents x where x.deal_id = p_deal_id and x.uploader_id = a) >= 10 then
    raise exception 'Ты приложил 10 документов к этой сделке — это предел. Удали лишний, чтобы добавить новый' using errcode = '23514'; end if;
  if p_path is null or split_part(p_path, '/', 1) <> p_deal_id::text or not public.gimmi_demand_doc_access_v151(p_path, true) then
    raise exception 'Неверный путь файла' using errcode = '22023'; end if;
  if coalesce(p_kind, '') not in ('receipt', 'warranty', 'invoice', 'act', 'photo', 'other') then raise exception 'Неизвестный тип документа' using errcode = '22023'; end if;
  if char_length(v_title) > 120 or v_title ~ '[\r\n]' then raise exception 'Название документа — до 120 символов в одну строку' using errcode = '22023'; end if;
  select so.name, so.metadata, coalesce(so.owner_id, so.owner::text) as owner_text into o
    from storage.objects so where so.bucket_id = 'gimmi-docs-v151' and so.name = p_path;
  if not found then raise exception 'Файл не найден — загрузи его ещё раз' using errcode = 'P0002'; end if;
  if o.owner_text is distinct from a::text then raise exception 'Файл загружен другим пользователем' using errcode = '42501'; end if;
  insert into gimmi_v151_demand.documents (deal_id, uploader_id, path, kind, title, mime, size_bytes)
  values (p_deal_id, a, p_path, p_kind, v_title, left(coalesce(o.metadata->>'mimetype', ''), 100), greatest(0, coalesce((o.metadata->>'size')::bigint, 0)))
  on conflict (path) do nothing returning id into v_id;
  if v_id is null then select id into v_id from gimmi_v151_demand.documents where path = p_path and uploader_id = a; return jsonb_build_object('id', v_id, 'repeat', true); end if;
  -- Второму участнику — уведомление без имени файла и без содержимого.
  v_other := case when a = d.buyer_id then d.seller_id else d.buyer_id end;
  select r.title into v_req from public.requests r where r.id = d.request_id;
  insert into public.notifications (recipient_id, title, body, request_id)
  values (v_other, case when a = d.seller_id then 'Продавец приложил документ к покупке' else 'Покупатель приложил документ к сделке' end,
          '«' || left(coalesce(v_req, 'Сделка'), 80) || '»: ' || case p_kind when 'receipt' then 'чек' when 'warranty' then 'гарантийный талон' when 'invoice' then 'счёт или накладная' when 'act' then 'акт' when 'photo' then 'фото' else 'документ' end || '. Открыть: профиль → «Мои покупки».',
          d.request_id);
  return jsonb_build_object('id', v_id, 'repeat', false);
end $function$;
CREATE OR REPLACE FUNCTION gimmi_v151_demand.warranty_reminders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record; v_kind text; v_sent integer := 0; v_inserted boolean;
begin
  for r in
    select d.id, d.buyer_id, d.request_id, q.title, gimmi_v151_demand.warranty_end(d) as ends_on
      from public.deals d join public.requests q on q.id = d.request_id
     where d.status <> 'cancelled'
       and gimmi_v151_demand.warranty_end(d) between current_date and current_date + 30
  loop
    v_kind := case when r.ends_on - current_date <= 7 then '7' else '30' end;
    insert into gimmi_v151_demand.reminders (deal_id, kind, ends_on) values (r.id, v_kind, r.ends_on)
    on conflict do nothing returning true into v_inserted;
    if v_inserted then
      insert into public.notifications (recipient_id, title, body, request_id)
      values (r.buyer_id,
              case when v_kind = '7' then 'Гарантия заканчивается через ' || (r.ends_on - current_date) || ' дн.' else 'Гарантия заканчивается через месяц' end,
              '«' || left(r.title, 80) || '»: гарантия до ' || to_char(r.ends_on, 'DD.MM.YYYY') || '. Проверь товар и держи чек под рукой — он в разделе «Мои покупки».',
              r.request_id);
      v_sent := v_sent + 1;
    end if;
    v_inserted := null;
  end loop;
  return v_sent;
end $function$;
revoke all on function public.gimmi_demand_doc_add_v151(uuid,text,text,text) from public,anon;
grant execute on function public.gimmi_demand_doc_add_v151(uuid,text,text,text) to authenticated;
revoke all on function gimmi_v151_demand.warranty_reminders() from public,anon,authenticated;
