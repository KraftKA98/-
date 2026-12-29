-- Аудит 164.3.117, пп. 747 и 780: отзывы читают только свои.
-- Было: любой вошедший мог прочитать таблицу отзывов целиком — с номерами покупателя, продавца и сделки, а сводка аккаунта
-- присылала 500 последних отзывов всего сайта. Свой старый отзыв в эти 500 не попадал — и сайт просил оставить его ещё раз.
-- Стало: видны отзывы, где я автор, где я продавец (кроме скрытых модератором), и все — модератору. В сводке те же строки
-- без предела. Публичные отзывы на странице продавца отдаёт готовая функция, без автора: она не меняется.
set local lock_timeout = '2s';

drop policy seller_reviews_read_v8 on public.seller_reviews;
create policy seller_reviews_read_v8 on public.seller_reviews for select to authenticated
  using (buyer_id = (select auth.uid()) or (seller_id = (select auth.uid()) and hidden_at is null) or (select public.hochu_is_admin()));

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimmi_account_snapshot()',
  'from public.seller_reviews s where s.hidden_at is null or s.buyer_id = v_uid order by s.created_at desc limit 500) x)',
  'from public.seller_reviews s where s.buyer_id = v_uid or (s.seller_id = v_uid and s.hidden_at is null)) x)');
