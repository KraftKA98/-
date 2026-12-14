-- Гимми 147: замена фото продавцом и просмотр спорных фото модератором.
-- 1) Продавец может заменить своё фото в отклике (кнопка «Заменить фото» в подсказке). Старая пометка остаётся в админке со статусом «заменено».
alter table gimi_v147_private.marks drop constraint if exists marks_status_check;
alter table gimi_v147_private.marks add constraint marks_status_check check (status in ('new', 'false_positive', 'confirmed', 'replaced'));

create function public.gimi_photo_replace_v147(p_old text, p_new text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_offer uuid;
begin
  if v_uid is null then raise exception 'Нет доступа' using errcode = '42501'; end if;
  if p_old is null or p_new is null or p_old = p_new or char_length(p_new) not between 40 and 300
     or split_part(p_old, '/', 1) <> v_uid::text or split_part(p_new, '/', 1) <> v_uid::text or split_part(p_old, '/', 2) <> split_part(p_new, '/', 2) then
    return jsonb_build_object('ok', false, 'reason', 'bad_input');
  end if;
  begin v_offer := split_part(p_old, '/', 2)::uuid; exception when others then return jsonb_build_object('ok', false, 'reason', 'bad_input'); end;
  if not exists (select 1 from public.offers o where o.id = v_offer and o.seller_id = v_uid) then return jsonb_build_object('ok', false, 'reason', 'not_owner'); end if;
  if not exists (select 1 from storage.objects where bucket_id = 'hochu-offer-images' and name = p_new) then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  update public.offer_images set path = p_new where offer_id = v_offer and path = p_old;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_photo'); end if;
  delete from gimi_v147_private.prints where bucket = 'hochu-offer-images' and path = p_old;
  update gimi_v147_private.marks set status = 'replaced', updated_at = now() where bucket = 'hochu-offer-images' and path = p_old;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.gimi_photo_replace_v147(text, text) from public, anon;
grant execute on function public.gimi_photo_replace_v147(text, text) to authenticated;

-- Покупателю и продавцу заменённая пометка не показывается.
create or replace function public.gimi_photo_marks_v147(p_paths text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('path', m.path, 'level', m.level, 'kind', m.kind, 'offer', m.offer_id, 'mine', m.owner_id = (select auth.uid()))), '[]'::jsonb)
  from gimi_v147_private.marks m
  join public.offers o on o.id = m.offer_id
  join public.requests r on r.id = o.request_id
  where (select auth.uid()) is not null and m.bucket = 'hochu-offer-images' and m.path = any (p_paths[1:200])
    and m.status not in ('false_positive', 'replaced') and not m.silent
    and (o.seller_id = (select auth.uid()) or r.buyer_id = (select auth.uid()) or public.hochu_is_admin())
$$;

-- 2) Модератор видит только те фото, по которым есть пометка (само фото и то, с которым оно совпало). Остальные фото ему по-прежнему недоступны.
create function public.gimi_photo_marked_v147(p_bucket text, p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and public.hochu_is_admin() and exists (
    select 1 from gimi_v147_private.marks m where (m.bucket = p_bucket and m.path = p_path) or (m.match_bucket = p_bucket and m.match_path = p_path))
$$;
revoke all on function public.gimi_photo_marked_v147(text, text) from public, anon;
grant execute on function public.gimi_photo_marked_v147(text, text) to authenticated;
create policy gimi_photo_admin_read_v147 on storage.objects for select to authenticated
  using (bucket_id in ('hochu-offer-images', 'hochu-request-images') and (select public.hochu_is_admin()) and public.gimi_photo_marked_v147(bucket_id, name));
