-- Откат 20270111720000_gimmi_trust_steps_v164.sql: признаки снова только у новичков, ступень «телефон» убрана.
drop trigger if exists ab_phone_step_v164 on public.offers;
drop trigger if exists ab_phone_step_v164 on gimi_meet_private.meets;
drop trigger if exists ab_phone_step_v164 on public.hochu_crowd_campaigns_v200;
drop function if exists gimmi_v151_trust.phone_step();
delete from gimmi_v156_private.flags where key = 'phone_steps';
CREATE OR REPLACE FUNCTION gimmi_v151_trust.light(p jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select pg_catalog.jsonb_build_object('level', p->'level', 'label', p->'label', 'score', p->'score')
    || case when p->>'level' = 'insufficient' then pg_catalog.jsonb_build_object('facts', coalesce((
         select pg_catalog.jsonb_agg(x.fact order by x.ord)
           from (select case f->>'key'
                          when 'age' then 'На ГИММИ: ' || pg_catalog.lower(f->>'value')
                          when 'phone' then case when f->>'ok' = 'true' then 'Телефон подтверждён' end
                          when 'email' then case when f->>'ok' = 'true' then 'Почта подтверждена' end
                          when 'inn' then case when f->>'ok' = 'true' then 'ИНН проверен' end
                          when 'violations' then case when f->>'ok' = 'true' then 'Нарушений нет' end
                        end as fact,
                        case f->>'key' when 'phone' then 1 when 'inn' then 2 when 'email' then 3 when 'violations' then 4 else 5 end as ord
                   from pg_catalog.jsonb_array_elements(coalesce(p->'factors', '[]'::jsonb)) f) x
          where x.fact is not null), '[]'::jsonb))
       else '{}'::jsonb end
$function$

;
update gimmi_v151_trust.cache set light = gimmi_v151_trust.light(full_data) where full_data is not null;
