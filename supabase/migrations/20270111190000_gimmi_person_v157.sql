-- ГИММИ 157.11 · CL2-DES-10: сводка на странице человека — время ответа, категории, активные предложения и желания.
-- Только агрегаты: ни цен, ни названий чужих желаний. Время ответа — медиана минут от публикации желания до предложения
-- этого продавца за 180 дней, если предложений не меньше трёх (иначе не показываем, чтобы не вводить в заблуждение).
-- Откат: supabase/rollback/20270111190000_gimmi_person_v157_rollback.sql

create or replace function public.gimmi_person_v157(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_since timestamptz;
begin
  if auth.uid() is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  select p.created_at into v_since from public.profiles p where p.id = p_user_id;
  if not found then return null; end if;
  return jsonb_build_object(
    'since', v_since,
    'response_min', (select case when count(*) >= 3 then round(percentile_cont(0.5) within group (order by extract(epoch from (o.created_at - r.created_at)) / 60)) end
                     from public.offers o join public.requests r on r.id = o.request_id
                     where o.seller_id = p_user_id and o.created_at > now() - interval '180 days' and o.created_at >= r.created_at),
    'categories', coalesce((select jsonb_agg(c.category order by c.n desc, c.category) from (
                     select r.category, count(*) n from public.offers o join public.requests r on r.id = o.request_id
                     where o.seller_id = p_user_id and coalesce(r.category, '') <> '' group by r.category order by count(*) desc, r.category limit 5) c), '[]'::jsonb),
    'active_offers', (select count(*) from public.offers o join public.requests r on r.id = o.request_id
                      where o.seller_id = p_user_id and r.status = 'open' and not r.is_hidden),
    'open_wishes', (select count(*) from public.requests r where r.buyer_id = p_user_id and r.status = 'open' and not r.is_hidden));
end $$;
revoke all on function public.gimmi_person_v157(uuid) from public, anon, authenticated;
grant execute on function public.gimmi_person_v157(uuid) to authenticated;
comment on function public.gimmi_person_v157(uuid) is 'CL2-DES-10: агрегаты для страницы человека (время ответа, категории, активные предложения и желания).';
