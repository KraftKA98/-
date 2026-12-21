-- ГИММИ 164.3.11 (аудит, п. 289, шаг 1): продавец может один раз публично ответить на отзыв;
-- рядом с рейтингом — сколько сделок завершено и сколько не состоялось.
create schema if not exists gimmi_reviews;
revoke all on schema gimmi_reviews from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_reviews', 'deal', 'cascade', 'Ответы продавцов на отзывы')
on conflict (schema_name) do nothing;

create table if not exists gimmi_reviews.replies (
  review_id uuid primary key references public.seller_reviews(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 2 and 600),
  created_at timestamptz not null default now()
);
create index if not exists replies_seller on gimmi_reviews.replies (seller_id);
alter table gimmi_reviews.replies enable row level security;
revoke all on gimmi_reviews.replies from public, anon, authenticated;

-- Ответ продавца: только на отзыв о себе, один раз, без ссылок и телефонов.
create or replace function public.gimmi_review_reply(p_review uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_body text := btrim(coalesce(p_body, '')); v_at timestamptz;
begin
  if v_uid is null then raise exception 'Войди, чтобы ответить на отзыв' using errcode = '42501'; end if;
  if not public.hochu_account_active_v10() then raise exception 'Аккаунт ограничен — ответ недоступен' using errcode = '42501'; end if;
  if not exists (select 1 from public.seller_reviews r where r.id = p_review and r.seller_id = v_uid) then
    raise exception 'Ответить может только продавец, которому оставлен отзыв' using errcode = '42501';
  end if;
  if char_length(v_body) < 2 or char_length(v_body) > 600 then
    raise exception 'Ответ — от 2 до 600 знаков' using errcode = '22023';
  end if;
  if v_body ~* '(https?://|www\.|@[a-z0-9_]{3,}|[a-z0-9-]+\.(ru|com|рф|org|net)\M)' or v_body ~ '(\d[\s()+-]{0,2}){9,}' then
    raise exception 'В ответе нельзя оставлять ссылки и телефоны' using errcode = '22023';
  end if;
  insert into gimmi_reviews.replies (review_id, seller_id, body) values (p_review, v_uid, v_body)
  on conflict (review_id) do nothing returning created_at into v_at;
  if v_at is null then raise exception 'Ответ уже оставлен — изменить его нельзя' using errcode = '23505'; end if;
  return jsonb_build_object('review_id', p_review, 'body', v_body, 'created_at', v_at);
end $$;
revoke all on function public.gimmi_review_reply(uuid, text) from public, anon;
grant execute on function public.gimmi_review_reply(uuid, text) to authenticated;

-- Ответы продавца и счёт его сделок — для страницы «Профиль и отзывы» (как и сами отзывы, только вошедшим).
create or replace function public.gimmi_review_extras(p_seller uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then null else jsonb_build_object(
    'replies', coalesce((select jsonb_agg(jsonb_build_object('review_id', a.review_id, 'body', a.body, 'created_at', a.created_at) order by a.created_at desc)
                           from gimmi_reviews.replies a where a.seller_id = p_seller), '[]'::jsonb),
    'completed', (select count(*) from public.deals d where d.seller_id = p_seller and d.status = 'completed'),
    'cancelled', (select count(*) from public.deals d where d.seller_id = p_seller and d.status = 'cancelled')) end
$$;
revoke all on function public.gimmi_review_extras(uuid) from public, anon;
grant execute on function public.gimmi_review_extras(uuid) to authenticated;

-- В списке отзывов профиля продавца появляется id отзыва (только вошедшим): он нужен для ответа и для жалобы на отзыв.
do $do$
declare def text;
  a_old constant text := $s$jsonb_build_object('rating', q.rating,$s$;
  a_new constant text := $s$jsonb_build_object('id', case when auth.uid() is not null then q.id end, 'rating', q.rating,$s$;
  b_old constant text := $s$from (select x.rating, left($s$;
  b_new constant text := $s$from (select x.id, x.rating, left($s$;
begin
  select pg_get_functiondef('public.hochu_seller_reputation_v18(uuid)'::regprocedure) into def;
  if position(a_new in def) > 0 then return; end if;
  if position(a_old in def) = 0 or position(b_old in def) = 0 then raise exception 'hochu_seller_reputation_v18: ожидаемый фрагмент не найден'; end if;
  execute replace(replace(def, a_old, a_new), b_old, b_new);
end $do$;
