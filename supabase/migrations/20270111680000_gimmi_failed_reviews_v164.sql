-- ГИММИ 164.3.79 (аудит, п. 289, шаг 2): отзыв о сделке, которая не состоялась.
-- 1) Покупатель может рассказать о сорванной сделке, если её отменил продавец или покупатель открывал спор, —
--    в течение 30 дней и с пояснением словами. Отзыв виден с пометкой; средняя оценка и число оценок не меняются.
-- 2) Оценка доверия учитывает долю срывов по вине продавца (за год, по разным покупателям; один срыв не влияет).
-- 3) Отзыв от пары аккаунтов со встречными сделками ждёт проверки и среднюю оценку не меняет.
-- Новых таблиц и столбцов нет: признак берётся из статуса и истории сделки.

-- Сделку сорвал продавец: отменил сам или спор решён в пользу покупателя.
create or replace function gimmi_reviews.broken_by_seller(p_deal uuid, p_within interval default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.deals d
     where d.id = p_deal and d.status = 'cancelled'
       and (exists (select 1 from hochu_workspace_private.events e
                     where e.deal_id = d.id and e.stage = 'cancelled' and e.actor_id = d.seller_id
                       and (p_within is null or e.created_at > now() - p_within))
         or exists (select 1 from hochu_growth_private.cases c
                     where c.deal_id = d.id and c.status = 'resolved' and c.decision = 'buyer'
                       and (p_within is null or coalesce(c.resolved_at, c.created_at) > now() - p_within))))
$$;
revoke all on function gimmi_reviews.broken_by_seller(uuid, interval) from public, anon, authenticated;

-- Можно ли этому покупателю сейчас оставить отзыв о несостоявшейся сделке.
create or replace function gimmi_reviews.can_review(p_deal uuid, p_buyer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.deals d
     where d.id = p_deal and d.buyer_id = p_buyer and d.status = 'cancelled' and d.seller_id <> p_buyer
       and not exists (select 1 from public.seller_reviews r where r.deal_id = d.id)
       and exists (select 1 from hochu_workspace_private.events e
                    where e.deal_id = d.id and e.stage = 'cancelled' and e.created_at > now() - interval '30 days')
       and (gimmi_reviews.broken_by_seller(d.id)
         or exists (select 1 from hochu_growth_private.cases c where c.deal_id = d.id and c.opened_by = p_buyer)))
$$;
revoke all on function gimmi_reviews.can_review(uuid, uuid) from public, anon, authenticated;

-- Прежняя защита вставки: завершённая сделка или разрешённый отзыв о сорванной.
CREATE OR REPLACE FUNCTION hochu_workspace_private.guard_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not public.hochu_account_active_v10() or not exists(select 1 from public.deals d where d.id=new.deal_id and d.buyer_id=auth.uid() and new.buyer_id=d.buyer_id and new.seller_id=d.seller_id and (d.status='completed' or gimmi_reviews.can_review(d.id,auth.uid()))) then raise exception 'Отзыв доступен покупателю после завершения сделки' using errcode='42501';end if;return new;
end$function$;

CREATE OR REPLACE FUNCTION public.hochu_review_seller_v8(p_deal_id uuid, p_rating integer, p_comment text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid(); v_deal public.deals%rowtype; v_review uuid;
begin
 if v_user is null then raise exception 'Требуется авторизация'; end if;
 if p_rating not between 1 and 5 or char_length(coalesce(p_comment,''))>1000 then
  raise exception 'Недопустимая оценка или длина комментария'; end if;
 select * into v_deal from public.deals where id=p_deal_id for update;
 if not found or v_deal.buyer_id<>v_user then raise exception 'Отзыв может оставить только покупатель'; end if;
 -- 164.3.79 (п. 289): отзыв можно оставить и по сорванной сделке — по правилам gimmi_reviews.can_review, с пояснением словами.
 if v_deal.status='cancelled' then
  if not gimmi_reviews.can_review(v_deal.id,v_user) then
   raise exception 'Отзыв о несостоявшейся сделке можно оставить в течение 30 дней, если её отменил продавец или ты открывал спор' using errcode='42501'; end if;
  if char_length(btrim(coalesce(p_comment,'')))<10 then raise exception 'Напиши, что пошло не так — хотя бы 10 знаков' using errcode='22023'; end if;
 elsif v_deal.status<>'completed' then raise exception 'Сначала заверши сделку'; end if;
 insert into public.seller_reviews(deal_id,buyer_id,seller_id,rating,comment)
 values(v_deal.id,v_user,v_deal.seller_id,p_rating,trim(coalesce(p_comment,'')))
 returning id into v_review;
 insert into public.notifications(recipient_id,offer_id,title,body)
 values(v_deal.seller_id,v_deal.offer_id,'Новый отзыв',case when v_deal.status='cancelled' then 'Покупатель рассказал о сделке, которая не состоялась. Ты можешь один раз ответить в своём профиле' else 'Покупатель оставил оценку твоей сделки' end);
 return v_review;
end; $function$;

CREATE OR REPLACE FUNCTION gimmi_v157_private.review_counted(p_review_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((
    select d.status = 'completed' and d.completed_at is not null
       and d.completed_at - coalesce(d.selected_at, d.completed_at) >= interval '1 hour'
       and coalesce((select u.created_at from auth.users u where u.id = d.buyer_id), '-infinity'::timestamptz) <= coalesce(d.selected_at, d.completed_at) - interval '24 hours'
       and not exists (select 1 from public.seller_reviews s2 where s2.seller_id = sr.seller_id and s2.buyer_id = sr.buyer_id
                         and s2.id <> sr.id and s2.created_at < sr.created_at and s2.created_at > sr.created_at - interval '30 days')
       -- 164.3.79 (п. 289): встречные сделки — признак связанных аккаунтов, такой отзыв ждёт проверки и среднюю не меняет
       and not exists (select 1 from public.deals m where m.buyer_id = d.seller_id and m.seller_id = d.buyer_id and m.status = 'completed')
    from public.seller_reviews sr join public.deals d on d.id = sr.deal_id
    where sr.id = p_review_id), false)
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
           d.status = 'completed' and gimmi_v157_private.review_counted(sr.id) as counted
    from public.seller_reviews sr join public.deals d on d.id = sr.deal_id
    where sr.seller_id = p_seller_id and d.seller_id = p_seller_id and d.status in ('completed', 'cancelled') and sr.rating between 1 and 5)
  select count(*) filter (where counted), round(avg(rating) filter (where counted)::numeric, 1), count(*) filter (where not counted and not failed),
         jsonb_build_object('5', count(*) filter (where counted and rating = 5), '4', count(*) filter (where counted and rating = 4),
           '3', count(*) filter (where counted and rating = 3), '2', count(*) filter (where counted and rating = 2), '1', count(*) filter (where counted and rating = 1)),
         coalesce((select jsonb_agg(jsonb_build_object('id', case when auth.uid() is not null then q.id end, 'rating', q.rating, 'comment', q.comment, 'created_at', q.created_at, 'counted', q.counted, 'failed', q.failed) order by q.created_at desc)
                   from (select x.id, x.rating, left(coalesce(x.comment, ''), 1000) as comment, x.created_at, x.counted, x.failed from r x order by x.created_at desc limit 10) q), '[]'::jsonb)
    into v_review_count, v_average, v_unchecked, v_distribution, v_reviews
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
    'business_verified', exists (select 1 from public.hochu_business_verifications_v181 bv where bv.seller_id = p_seller_id and bv.status = 'verified' and v_profile.seller_type = 'business'),
    -- ГИММИ 158 (AUDIT-113, ст. 9 ЗоЗПП): у проверенной компании — наименование, ИНН и ОГРН (открытые сведения ЕГРЮЛ).
    -- У ИП реквизиты содержат персональные данные и без отдельного согласия на распространение не показываются.
    'business', (select pg_catalog.jsonb_build_object('kind', bv.kind, 'legal_name', bv.legal_name, 'inn', bv.inn, 'ogrn', bv.ogrn)
                 from public.hochu_business_verifications_v181 bv
                 where bv.seller_id = p_seller_id and bv.status = 'verified' and bv.kind = 'company' and v_profile.seller_type = 'business'),
    'completed_deals', v_completed,
    'review_count', v_review_count,
    'unchecked_review_count', v_unchecked,
    'average_rating', v_average,
    'rating_distribution', coalesce(v_distribution, '{}'::jsonb),
    'recent_reviews', v_reviews
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.gimmi_review_extras(p_seller uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when auth.uid() is null then null else jsonb_build_object(
    'replies', coalesce((select jsonb_agg(jsonb_build_object('review_id', a.review_id, 'body', a.body, 'created_at', a.created_at) order by a.created_at desc)
                           from gimmi_reviews.replies a where a.seller_id = p_seller), '[]'::jsonb),
    'completed', (select count(*) from public.deals d where d.seller_id = p_seller and d.status = 'completed'),
    'cancelled', (select count(*) from public.deals d where d.seller_id = p_seller and d.status = 'cancelled'),
    'broken', (select count(*) from public.deals d where d.seller_id = p_seller and gimmi_reviews.broken_by_seller(d.id))) end
$function$;

-- Доверие: срывы по вине продавца; кабинет: средняя только по завершённым; воронка: отзыв — после завершения.
do $do$
declare def text;
begin
  select pg_get_functiondef('gimmi_v151_trust.compute(uuid)'::regprocedure) into def;
  if position($a0$v_reports integer := 0; v_suspended boolean;$a0$ in def) = 0 then raise exception 'gimmi_v151_trust.compute: ожидаемый фрагмент не найден'; end if;
  def := replace(def, $a0$v_reports integer := 0; v_suspended boolean;$a0$, $b0$v_reports integer := 0; v_suspended boolean; v_broken integer := 0; v_broken_pts integer := 0;$b0$);
  if position($a1$  /* ---------- Уровень ---------- */
$a1$ in def) = 0 then raise exception 'gimmi_v151_trust.compute: ожидаемый фрагмент не найден'; end if;
  def := replace(def, $a1$  /* ---------- Уровень ---------- */
$a1$, $b1$  -- Срывы сделок по вине продавца (164.3.79, п. 289): за год, по разным покупателям; один срыв оценку не меняет.
  select count(distinct dl.buyer_id) into v_broken from public.deals dl
   where dl.seller_id = p_seller and dl.buyer_id <> p_seller and gimmi_reviews.broken_by_seller(dl.id, interval '365 days');
  if v_broken >= 2 and v_broken::numeric / (v_broken + v_buyers) >= 0.2 then
    v_broken_pts := least(20, round(40 * v_broken::numeric / (v_broken + v_buyers)));
    v_penalty := v_penalty + v_broken_pts;
  end if;
  v_factors := v_factors || jsonb_build_object('key', 'broken', 'group', 'risk', 'label', 'Срывы сделок',
    'ok', case when v_broken_pts > 0 then false when v_broken > 0 or v_buyers = 0 then null else true end, 'weight', 0, 'points', -v_broken_pts, 'counted', true,
    'value', case when v_broken = 0 then 'Не было' else 'Отменено продавцом: ' || v_broken || ' из ' || (v_broken + v_buyers) end,
    'hint', 'Сделки, которые за год отменил сам продавец или спор по которым решён в пользу покупателя. Считаются разные покупатели; один срыв оценку не меняет.');

  /* ---------- Уровень ---------- */
$b1$);
  execute def;
end $do$;

do $do$
declare def text;
begin
  select pg_get_functiondef('hochu_workspace_private.api(text,jsonb)'::regprocedure) into def;
  if position($a0$'cancel_reason',f.cancel_reason,$a0$ in def) = 0 then raise exception 'hochu_workspace_private.api: ожидаемый фрагмент не найден'; end if;
  def := replace(def, $a0$'cancel_reason',f.cancel_reason,$a0$, $b0$'cancel_reason',f.cancel_reason,'can_review',gimmi_reviews.can_review(d.id,actor),$b0$);
  if position($a1$'average_rating',(select round(avg(rating),2) from public.seller_reviews where seller_id=actor),'reviews',(select count(*) from public.seller_reviews where seller_id=actor)$a1$ in def) = 0 then raise exception 'hochu_workspace_private.api: ожидаемый фрагмент не найден'; end if;
  def := replace(def, $a1$'average_rating',(select round(avg(rating),2) from public.seller_reviews where seller_id=actor),'reviews',(select count(*) from public.seller_reviews where seller_id=actor)$a1$, $b1$'average_rating',(select round(avg(sr.rating),2) from public.seller_reviews sr join public.deals dr on dr.id=sr.deal_id and dr.status='completed' where sr.seller_id=actor),'reviews',(select count(*) from public.seller_reviews sr join public.deals dr on dr.id=sr.deal_id and dr.status='completed' where sr.seller_id=actor)$b1$);
  execute def;
end $do$;

do $do$
declare def text;
begin
  select pg_get_functiondef('gimmi_v156_private.funnel(integer)'::regprocedure) into def;
  if position($a0$on sr.deal_id = d.id where d.request_id = q.id) reviewed$a0$ in def) = 0 then raise exception 'gimmi_v156_private.funnel: ожидаемый фрагмент не найден'; end if;
  def := replace(def, $a0$on sr.deal_id = d.id where d.request_id = q.id) reviewed$a0$, $b0$on sr.deal_id = d.id where d.request_id = q.id and d.status = 'completed') reviewed$b0$);
  execute def;
end $do$;

-- Сохранённые оценки доверия пересчитаются с новым показателем.
update gimmi_v151_trust.cache set dirty = true where not dirty;
