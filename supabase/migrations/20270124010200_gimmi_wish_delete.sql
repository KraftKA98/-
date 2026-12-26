-- ГИММИ (новый аудит, п. 474): «Удалить желание».
-- Политика обещает, что желание можно «закрыть или удалить», а кнопки не было. Прямой запрос DELETE при этом падал
-- с ошибкой внешнего ключа, если желание увидел «Расширенный мониторинг» магазина, его назначили сотруднику или по нему
-- запрашивали подсказку (hochu_social_private.monitor_seen, tasks, lead_access, ai_usage), а фотографии оставались
-- в хранилище навсегда.
-- Теперь удаляет одна функция. Без p_confirm она ничего не меняет и отвечает, можно ли удалить и что сотрётся
-- (сайт показывает это в вопросе перед удалением). С p_confirm — стирает желание вместе с предложениями и перепиской,
-- убирает служебные отметки магазинов, отправляет файлы в корзину хранилища (как очистка по срокам,
-- gimmi_ops_v151.retention_purge) и одним уведомлением сообщает ответившим продавцам.
-- Удалить нельзя (можно закрыть): есть сделка или идут торги (это же проверяет сторож a_wish_delete_guard, п. 556),
-- на желание подана ещё не разобранная жалоба, к предложению привязана реклама магазина (её записи хранятся по закону).

-- Что мешает удалить желание; null — ничего. Тексты первых двух отказов совпадают со сторожем wish_delete_guard.
create or replace function gimmi_market.wish_delete_block(p_request_id uuid)
returns text
language sql
stable security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.deals d where d.request_id = p_request_id)
      then 'Желание со сделкой удалить нельзя — его можно закрыть'
    when exists (select 1 from hochu_auction_private.auctions a where a.request_id = p_request_id and a.ends_at > clock_timestamp())
      then 'Пока идут торги, желание удалить нельзя — его можно закрыть'
    when exists (select 1 from public.hochu_reports h where h.status = 'new' and h.target_type = 'request' and h.target_id = p_request_id)
      then 'На желание подана жалоба — пока её не разберут, удалить нельзя. Желание можно закрыть'
    when exists (select 1 from public.offers o join hochu_social_private.campaigns c on c.offer_id = o.id where o.request_id = p_request_id)
      then 'К предложению по этому желанию привязана реклама магазина — удалить нельзя. Желание можно закрыть'
  end
$$;
revoke all on function gimmi_market.wish_delete_block(uuid) from public, anon, authenticated;

create or replace function public.gimmi_wish_delete(p_request_id uuid, p_confirm boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  r public.requests%rowtype;
  v_block text;
  v_offers uuid[];
  v_messages integer;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  select * into r from public.requests where id = p_request_id for update;
  if not found or r.buyer_id <> v_uid then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
  v_block := gimmi_market.wish_delete_block(r.id);
  select coalesce(array_agg(o.id), '{}') into v_offers from public.offers o where o.request_id = r.id;
  select count(*) into v_messages from public.messages m where m.offer_id = any (v_offers);

  if not coalesce(p_confirm, false) then
    return jsonb_build_object('can', v_block is null, 'why', v_block, 'offers', cardinality(v_offers),
      'messages', v_messages, 'photos', coalesce(cardinality(r.image_paths), 0));
  end if;
  if v_block is not null then raise exception '%', v_block using errcode = '55000', hint = 'wish_delete_blocked'; end if;

  -- Файлы: фото желания, фото и голосовые сообщения предложений, снимки, скрытые модератором.
  insert into gimmi_ops_v151.file_trash (bucket, path)
    select 'hochu-request-images', p from unnest(r.image_paths) p
    union select 'hochu-offer-images', i.path from public.offer_images i where i.offer_id = any (v_offers)
    union select h.bucket, h.path from gimmi_moderation.hidden_photos h where h.target_id = any (v_offers || r.id)
    union select 'hochu-voice-v55', v.path from hochu_trade_private.voices v where v.kind = 'offer' and v.context_id = any (v_offers)
    on conflict do nothing;
  delete from gimmi_moderation.hidden_photos h where h.target_id = any (v_offers || r.id);
  -- Служебные отметки магазинов: на них нет каскада, из-за них удаление и падало.
  delete from hochu_social_private.ai_usage x where x.request_id = r.id;
  delete from hochu_social_private.lead_access x where x.request_id = r.id;
  delete from hochu_social_private.monitor_seen x where x.request_id = r.id;
  delete from hochu_social_private.tasks x where x.request_id = r.id;

  -- Ответившим продавцам — одно уведомление: их предложение и переписка исчезают вместе с желанием.
  insert into public.notifications (recipient_id, title, body)
  select o.seller_id, 'Желание удалено',
         'Покупатель удалил желание «' || left(r.title, 80) || '». Вместе с ним удалены твоё предложение и переписка по нему.'
  from public.offers o
  where o.request_id = r.id and o.seller_id <> r.buyer_id
    and public.gimmi_offer_visible_v151(o.id)
    and not exists (select 1 from public.hochu_suspensions s where s.user_id in (o.seller_id, r.buyer_id))
    and not hochu_workspace_private.blocked(r.buyer_id, o.seller_id);

  delete from public.requests where id = r.id;
  return jsonb_build_object('deleted', true, 'offers', cardinality(v_offers), 'messages', v_messages);
end $function$;
revoke all on function public.gimmi_wish_delete(uuid, boolean) from public, anon;
grant execute on function public.gimmi_wish_delete(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
