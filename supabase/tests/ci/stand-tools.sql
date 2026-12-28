-- Только для тестового стенда (make-stand.sh), в рабочей базе этого нет.
-- Прежний прямой выбор продавца закрыт для вошедших (аудит 164.3.117, п. 780); тестам нужна готовая сделка одним вызовом.
create function public.stand_select_offer(p_offer_id uuid, p_expected_price numeric, p_expected_description text)
returns jsonb language sql security definer set search_path = '' as
$$ select public.gimi_select_offer_v58(p_offer_id, p_expected_price, p_expected_description) $$;
revoke all on function public.stand_select_offer(uuid, numeric, text) from public, anon;
grant execute on function public.stand_select_offer(uuid, numeric, text) to authenticated;
