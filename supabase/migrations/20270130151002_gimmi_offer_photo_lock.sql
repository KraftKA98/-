-- П. 912: те же условия проверки для добавления и замены, фото выбранного предложения сохраняется как свидетельство.
set local lock_timeout = '2s';
create function gimmi_market.offer_photo_mutable(p_offer uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_request uuid;
begin
  select o.request_id into v_request from public.offers o where o.id = p_offer;
  if v_request is null then return; end if;
  -- Общая с выбором продавца блокировка: фотография не может измениться между фиксацией условий и созданием сделки.
  perform 1 from public.requests r where r.id = v_request for update;
  if exists (select 1 from public.deals d where d.request_id = v_request and d.status is distinct from 'cancelled') then
    raise exception 'После выбора продавца фотографии предложения менять нельзя' using errcode = '55000';
  end if;
end $$;
revoke all on function gimmi_market.offer_photo_mutable(uuid) from public, anon, authenticated;

create function gimmi_market.guard_offer_photo()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Внутреннее удаление аккаунта и модерация сохраняют свой отдельный путь.
  if auth.uid() is not null and coalesce(current_setting('gimmi.moderation', true),'') <> 'on' then
    if tg_op <> 'INSERT' then perform gimmi_market.offer_photo_mutable(old.offer_id); end if;
    if tg_op <> 'DELETE' then perform gimmi_market.offer_photo_mutable(new.offer_id); end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function gimmi_market.guard_offer_photo() from public, anon, authenticated;
create trigger aa_offer_photo_lock before insert or update or delete on public.offer_images for each row execute function gimmi_market.guard_offer_photo();
-- Повторно используем существующую проверку проверенного и не скрытого файла, включая замену через RPC.
create trigger zz_image_check_replace_912 before update of path on public.offer_images
for each row when (old.path is distinct from new.path)
execute function gimi_private.require_offer_image_v116();

create function gimmi_market.guard_offer_file_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_offer uuid;
begin
  if old.bucket_id = 'hochu-offer-images' and auth.uid() is not null and coalesce(current_setting('gimmi.moderation',true),'') <> 'on' then
    for v_offer in select i.offer_id from public.offer_images i where i.path = old.name loop
      perform gimmi_market.offer_photo_mutable(v_offer);
    end loop;
  end if;
  return old;
end $$;
revoke all on function gimmi_market.guard_offer_file_delete() from public, anon, authenticated;
create trigger aa_offer_file_delete_912 before delete on storage.objects for each row execute function gimmi_market.guard_offer_file_delete();
