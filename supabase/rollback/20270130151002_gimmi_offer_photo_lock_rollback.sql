set local lock_timeout = '2s';
drop trigger aa_offer_file_delete_912 on storage.objects;
drop trigger zz_image_check_replace_912 on public.offer_images;
drop trigger aa_offer_photo_lock on public.offer_images;
drop function gimmi_market.guard_offer_file_delete();
drop function gimmi_market.guard_offer_photo();
drop function gimmi_market.offer_photo_mutable(uuid);
