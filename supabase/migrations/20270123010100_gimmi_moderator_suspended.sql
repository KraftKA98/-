-- Новый аудит, п. 580: ограничение аккаунта приостанавливает и права модератора.
-- hochu_is_admin() — общая проверка для всех действий модерации, правил чтения таблиц и файлов, поэтому закрываются сразу все.
-- Владельца правило не касается (ограничить его и нельзя). Сняли ограничение — права вернулись, роль при этом не удаляется.
-- gimmi_moderation_card: признак author_staff — окно «Ограничить» предупреждает, что права модератора тоже приостановятся.
-- Права на функции не меняются. Откат: supabase/rollback/20270123010100_gimmi_moderator_suspended_rollback.sql
CREATE OR REPLACE FUNCTION public.hochu_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.hochu_admins a where a.user_id = (select auth.uid())
                  and (not exists (select 1 from public.hochu_suspensions s where s.user_id = a.user_id)
                       or exists (select 1 from public.hochu_owners o where o.user_id = a.user_id)))
     and (not coalesce((select f.enabled from gimmi_v156_private.flags f where f.key = 'admin_mfa_required'), false)
          or coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2');
$function$;

CREATE OR REPLACE FUNCTION public.gimmi_moderation_card(p_kind text, p_target uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_kind text := p_kind; v_id uuid := p_target; v jsonb; v_photos jsonb := '[]'::jsonb; v_bucket text;
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  if v_kind = 'message' then
    select m.offer_id into v_id from public.messages m where m.id = p_target; v_kind := 'offer';
  end if;
  if v_kind = 'request' then
    v_bucket := 'hochu-request-images';
    select jsonb_build_object('author_id', r.buyer_id, 'title', r.title, 'text', pg_catalog.left(r.description, 1000), 'hidden', r.is_hidden) into v from public.requests r where r.id = v_id;
    select coalesce(jsonb_agg(jsonb_build_object('path', p, 'hidden', false) order by n), '[]'::jsonb) into v_photos
      from public.requests r, unnest(r.image_paths) with ordinality u(p, n) where r.id = v_id;
  elsif v_kind = 'offer' then
    v_bucket := 'hochu-offer-images';
    select jsonb_build_object('author_id', o.seller_id, 'title', r.title, 'text', pg_catalog.left(o.description, 1000), 'price', o.price,
             'hidden', not public.gimmi_offer_visible_v151(o.id), 'deal', exists (select 1 from public.deals d where d.offer_id = o.id)) into v
      from public.offers o join public.requests r on r.id = o.request_id where o.id = v_id;
    select coalesce(jsonb_agg(jsonb_build_object('path', i.path, 'hidden', false) order by i.created_at), '[]'::jsonb) into v_photos from public.offer_images i where i.offer_id = v_id;
  elsif v_kind = 'review' then
    select jsonb_build_object('author_id', s.buyer_id, 'title', 'Отзыв: ' || s.rating || ' из 5', 'text', coalesce(s.comment, ''), 'hidden', s.hidden_at is not null) into v
      from public.seller_reviews s where s.id = v_id;
  elsif v_kind = 'seller' then
    v_bucket := 'hochu-avatars';
    select jsonb_build_object('author_id', p.id, 'title', coalesce(p.display_name, 'Пользователь'), 'text', pg_catalog.left(coalesce(p.about, ''), 1000),
             'hidden', exists (select 1 from public.hochu_suspensions s where s.user_id = p.id)) into v from public.profiles p where p.id = v_id;
    select coalesce(jsonb_agg(jsonb_build_object('path', p.avatar_path, 'hidden', false)), '[]'::jsonb) into v_photos from public.profiles p where p.id = v_id and p.avatar_path is not null;
  else
    raise exception 'Неизвестный вид материала' using errcode = '22023';
  end if;
  if v is null then raise exception 'Материал не найден: возможно, автор уже удалил его' using errcode = 'P0002'; end if;
  return v || jsonb_build_object('kind', v_kind, 'id', v_id, 'bucket', v_bucket, 'items_on', gimmi_v156_private.flag('moderate_items'),
    'author_name', coalesce((select p.display_name from public.profiles p where p.id = (v ->> 'author_id')::uuid), 'Пользователь'),
    'author_limited', exists (select 1 from public.hochu_suspensions s where s.user_id = (v ->> 'author_id')::uuid),
    'author_staff', exists (select 1 from public.hochu_admins a where a.user_id = (v ->> 'author_id')::uuid),
    'photos', v_photos || coalesce((select jsonb_agg(jsonb_build_object('path', h.path, 'hidden', true) order by h.hidden_at)
      from gimmi_moderation.hidden_photos h where h.target_id = v_id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('action', a.action, 'at', a.created_at, 'reason', a.details ->> 'reason',
        'rule', (select r.title from gimmi_moderation.rules r where r.code = a.details ->> 'rule')) order by a.id desc)
      from (select * from public.hochu_admin_audit_v16 x where x.target_id = v_id and x.action ~ '^(hide|show|suspend|unsuspend)_' order by x.id desc limit 20) a), '[]'::jsonb),
    'rules', (select jsonb_agg(jsonb_build_object('code', r.code, 'title', r.title) order by r.ord) from gimmi_moderation.rules r));
end $function$;
