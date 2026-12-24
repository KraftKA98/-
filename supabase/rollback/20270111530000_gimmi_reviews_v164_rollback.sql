-- Откат п. 289 (шаг 1): ответы продавцов на отзывы убираются вместе с таблицей.
drop function if exists public.gimmi_review_extras(uuid);
drop function if exists public.gimmi_review_reply(uuid, text);
drop table if exists gimmi_reviews.replies;
delete from gimmi_core.modules where schema_name = 'gimmi_reviews';
drop schema if exists gimmi_reviews;
do $do$
declare def text;
  a_old constant text := $s$jsonb_build_object('rating', q.rating,$s$;
  a_new constant text := $s$jsonb_build_object('id', case when auth.uid() is not null then q.id end, 'rating', q.rating,$s$;
  b_old constant text := $s$from (select x.rating, left($s$;
  b_new constant text := $s$from (select x.id, x.rating, left($s$;
begin
  select pg_get_functiondef('public.hochu_seller_reputation_v18(uuid)'::regprocedure) into def;
  if position(a_new in def) > 0 then execute replace(replace(def, a_new, a_old), b_new, b_old); end if;
end $do$;
