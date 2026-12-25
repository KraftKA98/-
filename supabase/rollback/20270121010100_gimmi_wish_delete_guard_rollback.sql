-- Откат 20270121010100_gimmi_wish_delete_guard.sql (новый аудит, п. 556): автор снова может удалить желание со сделкой.
drop trigger if exists a_wish_delete_guard on public.requests;
drop function if exists gimmi_market.wish_delete_guard();
