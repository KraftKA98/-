-- ГИММИ 158 (AUDIT-140, AUDIT-148): тексты на «ты» и месячное окно публикаций.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/ux_v158_test.sql
\set QUIET on
begin;
do $$
declare u uuid; j jsonb; t text;
begin
  insert into auth.users (email) values ('q-u158@test.local') returning id into u;
  j := gimi_buyer_private.quota(u);
  if ((j ->> 'period_end')::timestamptz at time zone 'Asia/Yekaterinburg') <> date_trunc('month', (j ->> 'period_start')::timestamptz at time zone 'Asia/Yekaterinburg') + interval '1 month' then
    raise exception 'FAIL конец периода не 1-е число следующего месяца 00:00 по Екатеринбургу: %', j;
  end if;
  if extract(hour from ((j ->> 'period_end')::timestamptz at time zone 'Asia/Yekaterinburg')) <> 0
     or extract(day from ((j ->> 'period_end')::timestamptz at time zone 'Asia/Yekaterinburg')) <> 1 then
    raise exception 'FAIL окно квоты: %', j;
  end if;
  raise notice 'ok  окно квоты: с 1-го числа до 1-го числа следующего месяца, 00:00 по Екатеринбургу';
  t := gimmi_v151_safety.reject_text('тест', null);
  if t ~ '(уточните|напишите)' then raise exception 'FAIL отказ на «вы»: %', t; end if;
  raise notice 'ok  отказ в публикации — на «ты»';
end $$;
rollback;
