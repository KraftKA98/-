-- ГИММИ (новый аудит, п. 577): плохой отзыв не пропадает из-за поздней отмены или второй покупки за месяц.
-- Было: отзыв об отменённой сделке в оценку не входил никогда — даже если продавец отменил её после отправки;
-- от одной пары за 30 дней считался первый отзыв — пятёрка за мелочь закрывала единицу за дорогую покупку.
-- Стало (вариант владельца «Считать худший отзыв пары»):
--   1. Сделку отменил продавец после «Отправлено» / «Получено» (у услуг — после «Работа выполнена») — отзыв считается
--      наравне с завершёнными. Отмена до отправки и отмена покупателем — как раньше, без влияния на оценку.
--   2. От одной пары за 30 дней считается один отзыв, но худший, а не первый.
--   3. hochu_seller_reputation_v18 отдаёт late_cancel_count и пометку late_cancel у отзыва — для подписи под рейтингом.

-- Продавец отменил сделку после отправки или получения (в журнале этапов отмена продавца идёт после такого этапа).
create or replace function gimmi_reviews.late_cancel(p_deal uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select exists (
    select 1 from public.deals d
      join hochu_workspace_private.events c on c.deal_id = d.id and c.stage = 'cancelled' and c.actor_id = d.seller_id
     where d.id = p_deal and d.status = 'cancelled'
       and exists (select 1 from hochu_workspace_private.events e
                    where e.deal_id = d.id and e.stage in ('shipped', 'received', 'work_done') and e.id < c.id))
$function$;
revoke all on function gimmi_reviews.late_cancel(uuid) from public, anon, authenticated;

-- Сделка, отзыв о которой может входить в оценку (условия против накрутки — прежние).
create or replace function gimmi_reviews.deal_counts(p_deal uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select coalesce((
    select ((d.status = 'completed' and d.completed_at is not null
              and d.completed_at - coalesce(d.selected_at, d.completed_at) >= interval '1 hour')
            or gimmi_reviews.late_cancel(d.id))
       and coalesce((select u.created_at from auth.users u where u.id = d.buyer_id), '-infinity'::timestamptz)
             <= coalesce(d.selected_at, d.completed_at) - interval '24 hours'
       -- 164.3.79 (п. 289): встречные сделки — признак связанных аккаунтов, такой отзыв ждёт проверки и среднюю не меняет
       and not exists (select 1 from public.deals m where m.buyer_id = d.seller_id and m.seller_id = d.buyer_id and m.status = 'completed')
    from public.deals d where d.id = p_deal), false)
$function$;
revoke all on function gimmi_reviews.deal_counts(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION gimmi_v157_private.review_counted(p_review_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  -- Новый аудит, п. 577. Отзыв входит в оценку, если:
  --   • сделка «считается» (gimmi_reviews.deal_counts): завершена не раньше чем через час после выбора либо отменена
  --     продавцом после «Отправлено»/«Получено»; покупатель зарегистрирован за сутки до выбора; нет встречных сделок;
  --   • от одной пары «покупатель — продавец» за 30 дней считается один отзыв — худший (при равных оценках — самый ранний):
  --     пять пятёрок подряд дают одну, а единица за вторую покупку не теряется.
  select coalesce((
    select gimmi_reviews.deal_counts(sr.deal_id)
       and not exists (select 1 from public.seller_reviews s2
                        where s2.seller_id = sr.seller_id and s2.buyer_id = sr.buyer_id and s2.id <> sr.id and s2.hidden_at is null
                          and s2.created_at > sr.created_at - interval '30 days' and s2.created_at < sr.created_at + interval '30 days'
                          and (s2.rating < sr.rating or (s2.rating = sr.rating and (s2.created_at, s2.id) < (sr.created_at, sr.id)))
                          and gimmi_reviews.deal_counts(s2.deal_id))
    from public.seller_reviews sr
    where sr.id = p_review_id and sr.hidden_at is null), false)
$function$;

CREATE OR REPLACE FUNCTION public.hochu_seller_reputation_v18(p_seller_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_profile record;
  v_completed bigint := 0;
  v_review_count bigint := 0;
  v_unchecked bigint := 0;
  v_late bigint := 0;
  v_average numeric;
  v_reviews jsonb := '[]'::jsonb;
  v_distribution jsonb;
begin
  if p_seller_id is null then
    raise exception 'Seller id is required' using errcode = '22023';
  end if;
  -- Не даём использовать RPC как каталог всех учётных записей.
  if not exists (select 1 from public.offers o where o.seller_id = p_seller_id) then
    raise exception 'Public seller profile not found' using errcode = 'P0002';
  end if;
  select p.display_name, p.city, p.about, p.seller_type, p.avatar_path into v_profile from public.profiles p where p.id = p_seller_id;
  if not found then
    raise exception 'Public seller profile not found' using errcode = 'P0002';
  end if;
  select count(*) into v_completed from public.deals d where d.seller_id = p_seller_id and d.status = 'completed';

  -- 164.3.79 (п. 289): отзывы о несостоявшихся сделках видны с пометкой, в среднюю и в число оценок не входят.
  -- CL2-SEC-04: в числе отзывов, средней и распределении — только учтённые отзывы.
  with r as (
    select sr.id, sr.rating, sr.comment, sr.created_at, d.status = 'cancelled' as failed,
           -- Новый аудит, п. 577: отзыв о сделке, отменённой продавцом после отправки, считается наравне с завершёнными.
           gimmi_v157_private.review_counted(sr.id) as counted
    from public.seller_reviews sr join public.deals d on d.id = sr.deal_id
    where sr.seller_id = p_seller_id and d.seller_id = p_seller_id and d.status in ('completed', 'cancelled') and sr.rating between 1 and 5 and sr.hidden_at is null)
  select count(*) filter (where counted), round(avg(rating) filter (where counted)::numeric, 1), count(*) filter (where not counted and not failed),
         count(*) filter (where counted and failed),
         jsonb_build_object('5', count(*) filter (where counted and rating = 5), '4', count(*) filter (where counted and rating = 4),
           '3', count(*) filter (where counted and rating = 3), '2', count(*) filter (where counted and rating = 2), '1', count(*) filter (where counted and rating = 1)),
         coalesce((select jsonb_agg(jsonb_build_object('id', case when auth.uid() is not null then q.id end, 'rating', q.rating, 'comment', q.comment, 'created_at', q.created_at, 'counted', q.counted, 'failed', q.failed, 'late_cancel', q.counted and q.failed) order by q.created_at desc)
                   from (select x.id, x.rating, left(coalesce(x.comment, ''), 1000) as comment, x.created_at, x.counted, x.failed from r x order by x.created_at desc limit 10) q), '[]'::jsonb)
    into v_review_count, v_average, v_unchecked, v_late, v_distribution, v_reviews
  from r;

  return pg_catalog.jsonb_build_object(
    'seller_id', p_seller_id,
    'display_name', v_profile.display_name,
    'city', v_profile.city,
    'about', v_profile.about,
    'seller_type', v_profile.seller_type,
    -- CL2-LAW-10: гостю фото профиля показывается, только если человек это разрешил.
    'avatar_path', case when auth.uid() is not null
        or exists (select 1 from gimmi_v157_private.publicity pb where pb.user_id = p_seller_id and pb.photo_guests)
      then v_profile.avatar_path end,
    'business_verified', exists (select 1 from public.hochu_business_verifications_v181 bv where bv.seller_id = p_seller_id and bv.status = 'verified' and bv.kind <> 'self' and v_profile.seller_type = 'business'),
    'seller_status', gimmi_core.seller_status(p_seller_id),
    -- ГИММИ 158 (AUDIT-113, ст. 9 ЗоЗПП): у проверенной компании — наименование, ИНН и ОГРН (открытые сведения ЕГРЮЛ).
    -- У ИП реквизиты содержат персональные данные и без отдельного согласия на распространение не показываются.
    'business', (select pg_catalog.jsonb_build_object('kind', bv.kind, 'legal_name', bv.legal_name, 'inn', bv.inn, 'ogrn', bv.ogrn)
                 from public.hochu_business_verifications_v181 bv
                 where bv.seller_id = p_seller_id and bv.status = 'verified' and bv.kind = 'company' and v_profile.seller_type = 'business'),
    'completed_deals', v_completed,
    'review_count', v_review_count,
    'unchecked_review_count', v_unchecked,
    -- сколько учтённых отзывов — о сделках, отменённых продавцом после отправки (подпись под рейтингом)
    'late_cancel_count', v_late,
    'average_rating', v_average,
    'rating_distribution', coalesce(v_distribution, '{}'::jsonb),
    'recent_reviews', v_reviews
  );
end;
$function$;
