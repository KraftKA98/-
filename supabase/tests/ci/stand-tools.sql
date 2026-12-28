-- Только для тестового стенда (make-stand.sh), в рабочей базе этого нет.
-- Прежний прямой выбор продавца закрыт для вошедших (аудит 164.3.117, п. 780); тестам нужна готовая сделка одним вызовом.
create function public.stand_select_offer(p_offer_id uuid, p_expected_price numeric, p_expected_description text)
returns jsonb language sql security definer set search_path = '' as
$$ select public.gimi_select_offer_v58(p_offer_id, p_expected_price, p_expected_description) $$;
revoke all on function public.stand_select_offer(uuid, numeric, text) from public, anon;
grant execute on function public.stand_select_offer(uuid, numeric, text) to authenticated;

-- Прежнее «Скрыть и закрыть» жалобу одним вызовом: сайту закрыто тем же пунктом, само действие проверяет moderation_rules_test.mjs.
create function public.stand_hide_close(p_report_id uuid, p_reason text)
returns void language sql security definer set search_path = '' as
$$ select public.gimmi_report_hide_close_v158(p_report_id, p_reason) $$;
revoke all on function public.stand_hide_close(uuid, text) from public, anon;
grant execute on function public.stand_hide_close(uuid, text) to authenticated;
