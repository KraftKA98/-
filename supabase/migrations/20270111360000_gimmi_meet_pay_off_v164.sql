-- ГИММИ 164.2: тестовая оплата аванса во встречах выключена на рабочей базе (аудит, п. 282).
-- Режим оплаты переводится из «test» в «off»: сайт показывает «Оплата аванса пока не подключена»,
-- бесплатные встречи работают как раньше. Право вызывать тестовую оплату у вошедших пользователей
-- отзывается; на стенде тесты сами включают режим и выдают право.
update gimi_meet_private.config set value = 'off' where key = 'pay_mode' and value = 'test';
revoke execute on function public.gimi_meet_test_pay_v102(text, uuid) from authenticated;
