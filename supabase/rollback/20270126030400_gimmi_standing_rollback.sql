-- Откат 20270126030400_gimmi_standing (новый аудит, п. 520): отметки «Беру постоянно» убираются.
-- Желания, опубликованные повтором, остаются обычными желаниями; уведомления остаются обычными записями.
delete from gimmi_ops_v151.tasks where name = 'gimmi-standing-remind';
drop function if exists gimmi_standing.remind();
drop function if exists public.gimmi_standing_marks(uuid[]);
drop function if exists public.gimmi_standing(text, jsonb);
drop function if exists gimmi_standing.why_not(uuid, public.requests);
drop function if exists gimmi_standing.bought(uuid);
drop function if exists gimmi_standing.fresh_at(timestamptz, timestamptz, timestamptz);
drop table if exists gimmi_standing.wishes;
delete from gimmi_core.modules where schema_name = 'gimmi_standing';
drop schema if exists gimmi_standing;
delete from gimmi_v156_private.flags where key = 'standing_wishes';
