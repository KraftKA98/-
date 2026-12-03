-- Откат миграции 108 («Хочу такое же»). Удаляет только связи и счётчик; сами желания, предложения и чаты не затрагиваются.
drop function if exists public.gimi_same_counts_v108(uuid[]);
drop function if exists public.gimi_same_link_v108(uuid, uuid);
drop schema if exists gimi_same_private cascade;
