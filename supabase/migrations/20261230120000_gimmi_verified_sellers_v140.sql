-- Гимми 140 — значок «Проверенная компания» возле имени продавца в предложениях.
-- Функция отвечает только «да/нет» для переданных продавцов: возвращает тех из них, у кого проверка бизнеса
-- (ИНН и ОГРН, ручная проверка, таблица hochu_business_verifications_v181) в статусе verified и тип профиля — компания.
-- То же самое уже показывает открытый профиль продавца (hochu_seller_reputation_v18 → business_verified),
-- поэтому новых сведений функция не раскрывает: ни ИНН, ни название юрлица не возвращаются.
-- Как и открытый профиль, отвечает только про продавцов, у которых есть хотя бы одно предложение.
-- Откат: supabase/rollback/20261230120000_gimmi_verified_sellers_v140_rollback.sql
create or replace function public.gimi_verified_sellers_v140(p_ids uuid[])
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(bv.seller_id), '{}'::uuid[])
  from public.hochu_business_verifications_v181 bv
  join public.profiles p on p.id = bv.seller_id
  where bv.seller_id = any ((coalesce(p_ids, '{}'::uuid[]))[1:200])
    and bv.status = 'verified'
    and p.seller_type = 'business'
    and exists (select 1 from public.offers o where o.seller_id = bv.seller_id)
$$;
revoke all on function public.gimi_verified_sellers_v140(uuid[]) from public;
grant execute on function public.gimi_verified_sellers_v140(uuid[]) to anon, authenticated;
