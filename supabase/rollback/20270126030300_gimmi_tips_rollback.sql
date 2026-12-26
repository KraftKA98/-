-- Откат 20270126030300_gimmi_tips (новый аудит, п. 510): подсказки «Знаю, где купить» убираются вместе с написанными подсказками.
-- Уведомления «Тебе подсказали, где купить» остаются обычными записями.
drop function if exists public.gimmi_tips(text, jsonb);
drop table if exists gimmi_tips.tips;
delete from gimmi_core.modules where schema_name = 'gimmi_tips';
drop schema if exists gimmi_tips;
