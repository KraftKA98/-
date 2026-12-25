-- Откат 20270122070200_gimmi_wish_delete.sql (новый аудит, п. 474): функции удаления желания больше нет.
-- Сайт без неё кнопку «Удалить желание» не показывает удалённым; прямое удаление работает как до миграции.
drop function if exists public.gimmi_wish_delete(uuid, boolean);
drop function if exists gimmi_market.wish_delete_block(uuid);
notify pgrst, 'reload schema';
