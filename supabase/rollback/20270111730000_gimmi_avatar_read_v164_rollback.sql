-- Откат 20270111730000_gimmi_avatar_read_v164.sql. Сначала откатить 20270111740000 (корзина снова открытая), иначе фото профиля не покажутся.
drop policy if exists gimmi_avatars_read_v164 on storage.objects;
drop function if exists public.gimmi_avatar_readable(text);
