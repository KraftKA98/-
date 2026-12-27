-- Откат 20270127010100_gimmi_hide_cards: «Скрыть» для групп и встреч убирается вместе с отметками людей.
-- Группы, встречи и скрытые желания не затрагиваются.
drop function if exists public.gimmi_hide(text, uuid, boolean);
drop function if exists public.gimmi_hidden();
drop table if exists hochu_workspace_private.hidden_cards;
