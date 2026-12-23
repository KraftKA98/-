-- ГИММИ 164.3.75 (аудит, п. 040): похожие желания для старой ссылки. Стенд: сквозные миграции, без данных.
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.ok(c boolean, n text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', n; end if; raise notice 'ok %', n; end $$;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000004001','sa@example.test'),('00000000-0000-4000-8000-000000004002','sb@example.test'),('00000000-0000-4000-8000-000000004003','sc@example.test') on conflict do nothing;
insert into public.profiles(id,display_name,city) values ('00000000-0000-4000-8000-000000004001','Анна','Пермь'),('00000000-0000-4000-8000-000000004002','Борис','Пермь'),('00000000-0000-4000-8000-000000004003','Вера','Пермь') on conflict (id) do nothing;
set local session_replication_role = replica;
insert into public.requests(id,buyer_id,title,description,category,city,budget,status,is_hidden,expires_at,created_at) values
  ('00000000-0000-4000-8000-000000004011','00000000-0000-4000-8000-000000004001','Закрытое','','Мебель','Пермь',1,'closed',false,null,now()),
  ('00000000-0000-4000-8000-000000004012','00000000-0000-4000-8000-000000004001','Просроченное','','Мебель','Пермь',1,'open',false,now()-interval '1 day',now()),
  ('00000000-0000-4000-8000-000000004013','00000000-0000-4000-8000-000000004001','Скрытое','','Мебель','Пермь',1,'open',true,null,now()),
  ('00000000-0000-4000-8000-000000004021','00000000-0000-4000-8000-000000004002','Рядом старое','','Мебель','пермь',1,'open',false,null,now()-interval '5 days'),
  ('00000000-0000-4000-8000-000000004022','00000000-0000-4000-8000-000000004002','Далеко новое','','Мебель','Казань',1,'open',false,null,now()),
  ('00000000-0000-4000-8000-000000004023','00000000-0000-4000-8000-000000004002','Другая категория','','Электроника','Пермь',1,'open',false,null,now()),
  ('00000000-0000-4000-8000-000000004024','00000000-0000-4000-8000-000000004003','Автор ограничен','','Мебель','Пермь',1,'open',false,null,now());
insert into public.hochu_suspensions(user_id,reason) values ('00000000-0000-4000-8000-000000004003','проверка');
set local session_replication_role = origin;
set local role anon;
select pg_temp.ok(public.gimmi_similar_wishes('00000000-0000-4000-8000-000000004011') = '{"state":"closed","ids":["00000000-0000-4000-8000-000000004021","00000000-0000-4000-8000-000000004022"]}'::jsonb, 'закрытое: та же категория, свой город первым; без скрытых, просроченных и ограниченных авторов');
select pg_temp.ok(public.gimmi_similar_wishes('00000000-0000-4000-8000-000000004012')->>'state' = 'expired', 'просроченное');
select pg_temp.ok(public.gimmi_similar_wishes('00000000-0000-4000-8000-000000004013') = '{"state":"gone","ids":[]}'::jsonb and public.gimmi_similar_wishes('00000000-0000-4000-8000-0000000040ff') = '{"state":"gone","ids":[]}'::jsonb, 'скрытое и несуществующее неразличимы');
reset role;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000004002","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.ok(public.gimmi_similar_wishes('00000000-0000-4000-8000-000000004011')->'ids' = '[]'::jsonb, 'свои желания себе не предлагаются');
rollback;
