-- Гимми 147: права доступа к проверке фото. Запуск в транзакции с откатом (SQL Editor или execute_sql); ничего не сохраняет.
-- Ожидается одна строка: failed = 0.
begin;
create temp table t147(name text, ok boolean) on commit drop;
grant all on t147 to authenticated, anon;
-- Пути всех помеченных фото берём заранее, с правами администратора базы.
create temp table p147 on commit drop as select path from gimi_v147_private.marks;
grant select on p147 to authenticated, anon;
-- Посторонний вошедший пользователь
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin perform 1 from gimi_v147_private.prints limit 1; insert into t147 values ('отпечатки закрыты для пользователя', false);
  exception when insufficient_privilege then insert into t147 values ('отпечатки закрыты для пользователя', true); end;
  begin perform 1 from gimi_v147_private.marks limit 1; insert into t147 values ('пометки и найденные ссылки закрыты', false);
  exception when insufficient_privilege then insert into t147 values ('пометки и найденные ссылки закрыты', true); end;
  begin perform public.gimi_photo_print_v147('hochu-offer-images', 'x', '0000000000000000', repeat('0', 256)); insert into t147 values ('сохранение отпечатка — только сервер', false);
  exception when insufficient_privilege then insert into t147 values ('сохранение отпечатка — только сервер', true); end;
  begin perform public.gimi_photo_admin_v147('list', '{}'); insert into t147 values ('админка закрыта', false);
  exception when insufficient_privilege then insert into t147 values ('админка закрыта', true); end;
  insert into t147 values ('посторонний не видит чужие пометки', public.gimi_photo_marks_v147(array(select path from p147)) = '[]'::jsonb);
  insert into t147 values ('посторонний не может прочитать чужие фото откликов', not exists (select 1 from storage.objects o join p147 on p147.path = o.name where o.bucket_id = 'hochu-offer-images'));
end $$;
insert into t147 values ('замена чужого фото отклоняется', (public.gimi_photo_replace_v147(gen_random_uuid()::text || '/' || gen_random_uuid()::text || '/a.jpg', gen_random_uuid()::text || '/' || gen_random_uuid()::text || '/b.jpg'))->>'ok' = 'false');
reset role;
-- Гость
set local role anon;
do $$ begin
  begin perform public.gimi_photo_marks_v147(array['a']); insert into t147 values ('гостю функция пометок недоступна', false);
  exception when insufficient_privilege then insert into t147 values ('гостю функция пометок недоступна', true); end;
end $$;
reset role;
select count(*) filter (where not ok) failed, count(*) total, string_agg(case when ok then null else name end, '; ') failed_names from t147;
rollback;
