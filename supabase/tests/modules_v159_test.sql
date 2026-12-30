-- ГИММИ 159.2 (AUDIT-022): реестр модулей базы, покрытие удаления аккаунта, отпечатки фото уходят с аккаунтом.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/modules_v159_test.sql
\set QUIET on
begin;
do $$ declare n int; t text; u uuid; begin
  /* 1. Каждая прикладная схема — в реестре, каждый столбец с id пользователя покрыт удалением или объяснён. */
  select string_agg(kind || ' ' || object, '; ') into t from gimmi_core.deletion_gaps();
  if t is not null then raise exception 'FAIL пробелы в реестре или удалении: %', t; end if;
  raise notice 'ok  все схемы в реестре, все столбцы с id пользователя покрыты удалением';

  /* 2. app_table по реестру — тот же набор: девять схем purge и таблицы public. */
  if not hochu_deletion_private.app_table('public.requests'::regclass) or not hochu_deletion_private.app_table('hochu_social_private.rules'::regclass)
     or hochu_deletion_private.app_table('gimmi_v151_stars.stars'::regclass) or hochu_deletion_private.app_table('gimmi_ops_v151.jobs'::regclass) then
    raise exception 'FAIL набор таблиц удаления изменился';
  end if;
  select count(distinct n.nspname) into n from pg_class c join pg_namespace n on n.oid = c.relnamespace where hochu_deletion_private.app_table(c.oid) and n.nspname <> 'public';
  if n <> 9 then raise exception 'FAIL схем с удалением по столбцам: %, ожидалось 9', n; end if;
  raise notice 'ok  таблицы удаления — по реестру, набор прежний';

  /* Аудит 933: повторные предложения привязаны к предложениям и желаниям, без отдельных пользовательских полей. */
  if not exists (select 1 from gimmi_core.modules where schema_name='gimmi_reoffer' and deletion='cascade')
     or (select count(*) from pg_constraint con join pg_class c on c.oid=con.conrelid
           where c.relnamespace='gimmi_reoffer'::regnamespace and con.contype='f' and con.confdeltype='c'
             and con.confrelid in ('public.offers'::regclass,'public.requests'::regclass,'gimmi_reoffer.stock'::regclass)) <> 5
     or exists (select 1 from pg_constraint con join pg_class c on c.oid=con.conrelid
           where c.relnamespace='gimmi_reoffer'::regnamespace and con.contype='f' and con.confdeltype<>'c') then
    raise exception 'FAIL повторные предложения не покрыты каскадным удалением';
  end if;
  raise notice 'ok  повторные предложения внесены в реестр и все пять внешних ключей каскадные';

  /* 3. Новая схема без строки в реестре и новый столбец пользователя без удаления — видны как пробелы. */
  create schema gimmi_probe;
  create table gimmi_probe.items (id uuid primary key, user_id uuid);
  select count(*) into n from gimmi_core.deletion_gaps() where object in ('gimmi_probe', 'gimmi_probe.items.user_id');
  if n <> 2 then raise exception 'FAIL проверка не заметила новую схему или столбец (%)', n; end if;
  alter table gimmi_probe.items add foreign key (user_id) references auth.users(id) on delete cascade;
  insert into gimmi_core.modules (schema_name, domain, deletion) values ('gimmi_probe', 'market', 'cascade');
  select count(*) into n from gimmi_core.deletion_gaps();
  if n <> 0 then raise exception 'FAIL после регистрации и внешнего ключа пробелы остались'; end if;
  drop schema gimmi_probe cascade;
  delete from gimmi_core.modules where schema_name = 'gimmi_probe';
  raise notice 'ok  новая схема без реестра и столбец без удаления ловятся проверкой';

  /* 4. Отпечаток фото удаляется вместе с аккаунтом владельца. */
  insert into auth.users (email) values ('photo-v159@test.local') returning id into u;
  insert into gimi_v147_private.prints (bucket, path, owner_id, hash, bands, sig)
  values ('hochu-offer-images', u::text || '/' || repeat('a', 20) || '.jpg', u, '0123456789abcdef', array[1, 2, 3], repeat('ab', 128));
  delete from auth.users where id = u;
  if exists (select 1 from gimi_v147_private.prints where owner_id = u) then raise exception 'FAIL отпечаток фото остался после удаления аккаунта'; end if;
  raise notice 'ok  отпечатки фото уходят вместе с аккаунтом';
end $$;

/* 5. Права: реестр и проверка закрыты от клиентов. */
do $$ declare e text; begin
  set local role authenticated;
  begin perform 1 from gimmi_core.modules; e := 'прочитано'; exception when others then e := sqlstate; end;
  reset role;
  if e <> '42501' then raise exception 'FAIL authenticated читает реестр: %', e; end if;
  set local role anon;
  begin perform gimmi_core.deletion_gaps(); e := 'выполнено'; exception when others then e := sqlstate; end;
  reset role;
  if e <> '42501' then raise exception 'FAIL anon вызвал проверку: %', e; end if;
  raise notice 'ok  права: реестр и проверка недоступны anon и authenticated';
end $$;
rollback;
