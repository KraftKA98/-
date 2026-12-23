-- Откат 20270111740000_gimmi_avatars_private_v164.sql: фото профиля снова открывается по постоянному адресу.
update storage.buckets set public = true where id = 'hochu-avatars';
