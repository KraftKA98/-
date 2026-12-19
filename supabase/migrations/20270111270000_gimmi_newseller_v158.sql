-- ГИММИ 158 (AUDIT-088): у нового продавца (уровень «недостаточно данных») в карточке предложения —
-- положительные факты вместо «Мало данных»: срок на ГИММИ, подтверждённые телефон и почта, проверенный ИНН, нет нарушений.
-- Только булевы признаки и срок; контакты наружу не уходят.
create or replace function gimmi_v151_trust.light(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $function$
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
$function$;

revoke all on function gimmi_v151_trust.light(jsonb) from public, anon, authenticated;

-- Готовые ответы в кэше пересобираются из сохранённого полного расчёта (сам расчёт не меняется).
update gimmi_v151_trust.cache set light = gimmi_v151_trust.light(full_data) where full_data is not null;
