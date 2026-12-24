-- ГИММИ 158 (AUDIT-088): краткий ответ доверия содержит положительные факты; у продавца с предупреждением — нет.
-- Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/newseller_v158_test.sql
\set QUIET on
begin;
do $$
declare l jsonb;
begin
  l := gimmi_v151_trust.light('{"level":"insufficient","label":"Недостаточно данных","score":null,"factors":[
    {"key":"phone","ok":true,"value":"Подтверждён"},{"key":"email","ok":false,"value":"Не подтверждена"},
    {"key":"age","ok":false,"value":"3 мес."},{"key":"violations","ok":true,"value":"Не подтверждались"}]}');
  if l->'facts' <> '["Телефон подтверждён","Нарушений нет","На ГИММИ: 3 мес."]'::jsonb then raise exception 'FAIL факты нового продавца: %', l; end if;
  -- 164.3.80 (п. 283): признаки есть у каждого продавца; при предупреждении — нет
  l := gimmi_v151_trust.light('{"level":"good","label":"Хорошее доверие","score":72,"factors":[{"key":"phone","ok":true},{"key":"email","ok":true},
    {"key":"inn","ok":true},{"key":"deals","ok":true,"value":"Сделок: 12 · покупателей: 9"},{"key":"age","ok":true,"value":"7 мес."},{"key":"violations","ok":true}]}');
  if l->'facts' <> '["Телефон подтверждён","ИНН проверен","Сделок: 12","На ГИММИ: 7 мес."]'::jsonb or (l->>'score')::int <> 72 then raise exception 'FAIL признаки продавца с оценкой: %', l; end if;
  l := gimmi_v151_trust.light('{"level":"warning","label":"Есть предупреждения","score":50,"factors":[{"key":"phone","ok":true}]}');
  if l ? 'facts' then raise exception 'FAIL признаки рядом с предупреждением: %', l; end if;
  if exists (select 1 from gimmi_v151_trust.cache where full_data is not null and light is distinct from gimmi_v151_trust.light(full_data)) then
    raise exception 'FAIL кэш не пересобран';
  end if;
  raise notice 'ok  новый продавец: положительные факты вместо «Мало данных»';
end $$;
rollback;
