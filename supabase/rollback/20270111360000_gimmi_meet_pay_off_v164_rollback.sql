-- Откат 164.2 (п. 282): возвращает право на тестовую оплату. Режим оплаты остаётся «off» —
-- включать «test» на рабочей базе нельзя, на стенде его включают сами тесты.
grant execute on function public.gimi_meet_test_pay_v102(text, uuid) to authenticated;
