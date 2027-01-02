-- ГИММИ, аудит 116, п. 705: придержанное и отклонённое модератором предложение покупатель не получает ни в одном ответе сервера.
-- Стенд: сквозные миграции, без данных.
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.ok(c boolean, n text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', n; end if; raise notice 'ok %', n; end $$;
-- Ответ сервера человеку: текст ответа или текст отказа.
create or replace function pg_temp.ask(who uuid, q text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('role', 'authenticated', true);
  begin execute q into v; perform set_config('role', 'postgres', true); return v;
  exception when others then perform set_config('role', 'postgres', true); return sqlerrm; end;
end $$;
\set a '00000000-0000-4000-8000-0000000070a1'
\set b '00000000-0000-4000-8000-0000000070a2'
\set r '00000000-0000-4000-8000-0000000070b1'
\set o '00000000-0000-4000-8000-0000000070c1'
insert into auth.users(id,email) values (:'a','ha@example.test'),(:'b','hb@example.test');
insert into public.profiles(id,display_name,city) values (:'a','Анна','Пермь'),(:'b','Борис','Пермь') on conflict (id) do update set display_name=excluded.display_name;
select set_config('request.jwt.claims', json_build_object('sub',:'a','role','authenticated','aal','aal1')::text, true);
insert into public.requests(id,buyer_id,title,description,category,city,budget) values (:'r',:'a','Самокат детский','','Спорт','Пермь',9000);
select set_config('request.jwt.claims', json_build_object('sub',:'b','role','authenticated','aal','aal1')::text, true);
insert into public.offers(id,request_id,seller_id,price,description) values (:'o',:'r',:'b',7391.17,'Самокат почти новый, привезу');
insert into gimi_v145_private.corp_offers(offer_id,seller_id,vat,comment) values (:'o',:'b','without','Меткаслово: условия для компании');
select pg_temp.ask(:'a', $q$select public.gimi_offer_updates_v124('seen','{"offer_id":"00000000-0000-4000-8000-0000000070c1","revision":1}')$q$);
-- Продавец переписал уже просмотренное предложение на сомнительный текст: правило отправило его модератору.
update gimi_v124_private.revisions set created_txid = 0, created_at = now() - interval '1 hour' where offer_id = :'o';
select pg_temp.ok(pg_temp.ask(:'b', $q$select public.gimmi_offer_edit('00000000-0000-4000-8000-0000000070c1','{"price":7391.18,"description":"Меткаслово новый текст","expected_price":7391.17,"expected_description":"Самокат почти новый, привезу"}')$q$) like '%"ok": true%', 'посев: продавец изменил просмотренное предложение');
select pg_temp.ok(pg_temp.ask(:'a', $q$select public.gimi_offer_updates_v124('marks')$q$) like '%Меткаслово%', 'посев: открытое предложение — «Предложение обновлено» с новым текстом');
insert into gimmi_v151_safety.queue(kind,user_id,offer_id) values ('offer',:'b',:'o');

-- Обход: все функции, доступные вошедшему, в тексте которых есть предложения, — со всеми их действиями.
create or replace function pg_temp.sweep() returns text language plpgsql as $$
declare f record; act text; acts text[]; i int; res text; src text; args text; k int; t oid; v int; found_in text[] := '{}'; n int := 0; data text[];
 r text := '''00000000-0000-4000-8000-0000000070b1''::uuid'; o text := '''00000000-0000-4000-8000-0000000070c1''::uuid';
begin
 data := array['{"request_id":"00000000-0000-4000-8000-0000000070b1","offer_id":"00000000-0000-4000-8000-0000000070c1","id":"00000000-0000-4000-8000-0000000070b1","ids":["00000000-0000-4000-8000-0000000070c1"],"kind":"offer","context_id":"00000000-0000-4000-8000-0000000070c1","seller_id":"00000000-0000-4000-8000-0000000070a2","user_id":"00000000-0000-4000-8000-0000000070a2","limit":50}',
   '{"request_id":"00000000-0000-4000-8000-0000000070b1","id":"00000000-0000-4000-8000-0000000070c1","ids":["00000000-0000-4000-8000-0000000070b1"],"kind":"request","offers":["00000000-0000-4000-8000-0000000070c1"],"limit":50}'];
 for f in select p.oid,p.proname,p.prosrc,p.pronargs,p.pronargdefaults,p.proargtypes,p.proargnames from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f'
     and p.prorettype not in ('trigger'::regtype,'void'::regtype) and has_function_privilege('authenticated',p.oid,'execute') order by proname loop
  -- Текст функции вместе с теми, кого она зовёт (три шага вглубь): там и таблицы, и названия действий.
  src := (with recursive c(oid,body,d) as (select f.oid, f.prosrc, 0 union
     select q.oid, q.prosrc, c.d+1 from c, lateral (select distinct m[1] s, m[2] n from regexp_matches(c.body,'([a-z0-9_]+)[.]([a-z0-9_]+)[(]','g') m where m[1]<>'public') t
       join pg_proc q on q.proname=t.n join pg_namespace ns on ns.oid=q.pronamespace and ns.nspname=t.s where c.d<3)
    select string_agg(distinct body,' ') from c);
  if position('public.offers' in src)=0 and position('v124_private' in src)=0 then continue; end if;
  if f.pronargs>0 and f.proargtypes[0]='text'::regtype then acts := array(select distinct m[1] from regexp_matches(src,'action *(?:=|<>|in *[(]|not in *[(])((?:[ ,]*''[a-z_]+'')+)','g') g(m1), lateral regexp_matches(g.m1[1],'''([a-z_]+)''','g') m);
  else acts := array['x']; end if;
  foreach act in array acts loop for v in 1..2 loop
   args := '';
   for k in 0..(f.pronargs-1) loop
    t := f.proargtypes[k];
    if k>=f.pronargs-f.pronargdefaults and t not in ('jsonb'::regtype,'uuid'::regtype) then continue; end if;
    args := args||case when args<>'' then ',' else '' end||case when k>=f.pronargs-f.pronargdefaults then quote_ident(f.proargnames[k+1])||' => ' else '' end
      ||case when k=0 and t='text'::regtype then quote_literal(act) when t='uuid'::regtype then case when v=1 then r else o end
             when t='uuid[]'::regtype then 'array['||case when v=1 then r else o end||']' when t='jsonb'::regtype then quote_literal(data[v])||'::jsonb'
             when t in ('int'::regtype,'bigint'::regtype,'numeric'::regtype) then '10::'||t::regtype else 'null::'||t::regtype end;
   end loop;
   n := n+1;
   begin
    res := pg_temp.ask('00000000-0000-4000-8000-0000000070a1', 'select string_agg(x::text,'' '') from public.'||quote_ident(f.proname)||'('||args||') x');
    raise exception using errcode='ZZ001', message='назад'; -- действие не должно ничего менять для следующих
   exception when sqlstate 'ZZ001' then null; end;
   if res ~ 'Меткаслово|(?<![0-9a-f.-])7391(?![0-9a-f-])' then found_in := found_in||(f.proname||'('||act||')'); end if;
  end loop; end loop;
 end loop;
 raise notice 'вызовов: %', n;
 return (select coalesce(string_agg(distinct x,', '),'') from unnest(found_in) x);
end $$;
create temp table leak as select pg_temp.sweep() as v;
select pg_temp.ok(v = '', 'придержано: ни одна функция не отдаёт покупателю новый текст и цену. '||v) from leak;
select pg_temp.ok(pg_temp.ask(:'a', $q$select count(*) from public.offers$q$) = '0', 'придержано: прямое чтение таблицы — пусто');
select pg_temp.ok(pg_temp.ask(:'a', $q$select public.gimmi_batch('[{"fn":"gimi_offer_updates_v124","args":{"p_action":"marks"}}]')$q$) not like '%Меткаслово%', 'придержано: и пачкой запросов');
create temp table was as select (select count(*) from gimmi_market.holds) h, (select count(*) from public.notifications) n;
select pg_temp.ok(pg_temp.ask(:'a', $q$select public.gimmi_offer_hold('00000000-0000-4000-8000-0000000070c1','ask',now()+interval '1 day')$q$) = 'Предложение недоступно', 'придержано: «Придержать» отклонено');
select pg_temp.ok((select h=(select count(*) from gimmi_market.holds) and n=(select count(*) from public.notifications) from was), 'придержано: отказ ничего не записал');
-- Продавец своё видит.
select pg_temp.ok(pg_temp.ask(:'b', $q$select public.gimi_corp_offers_v145('00000000-0000-4000-8000-0000000070b1')$q$) like '%Меткаслово%' and pg_temp.ask(:'b', $q$select public.hochu_comfort_v54('history','{"offer_id":"00000000-0000-4000-8000-0000000070c1"}')$q$) like '%Меткаслово%', 'придержано: продавец видит свои условия и историю');
update gimmi_v151_safety.queue set status='rejected' where offer_id=:'o';
select pg_temp.ok(pg_temp.ask(:'a', $q$select public.gimi_offer_updates_v124('state','{"request_id":"00000000-0000-4000-8000-0000000070b1"}')->'items'$q$) = '[]' and pg_temp.ask(:'a', $q$select public.gimi_offer_updates_v124('marks')->'items'$q$) = '[]', 'отклонено: в «Предложение обновлено» пусто');
select pg_temp.ok(pg_temp.ask(:'a', $q$select public.hochu_comfort_v54('history','{"offer_id":"00000000-0000-4000-8000-0000000070c1"}')$q$) = 'Предложение недоступно' and pg_temp.ask(:'a', $q$select public.gimi_corp_offers_v145('00000000-0000-4000-8000-0000000070b1')$q$) = '[]', 'отклонено: история и условия для компании закрыты');
-- Одобрено — всё появляется как обычно.
update gimmi_v151_safety.queue set status='approved' where offer_id=:'o';
select pg_temp.ok(pg_temp.ask(:'a', $q$select public.gimi_offer_updates_v124('marks')->'items'->0->'now'->>'description'$q$) = 'Меткаслово новый текст' and pg_temp.ask(:'a', $q$select public.gimi_offer_updates_v124('state','{"request_id":"00000000-0000-4000-8000-0000000070b1"}')->'items'->0->>'updated'$q$) = 'true', 'одобрено: «Предложение обновлено» появилось');
select pg_temp.ok(pg_temp.ask(:'a', $q$select public.gimi_corp_offers_v145('00000000-0000-4000-8000-0000000070b1')$q$) like '%Меткаслово%' and pg_temp.ask(:'a', $q$select public.hochu_comfort_v54('history','{"offer_id":"00000000-0000-4000-8000-0000000070c1"}')$q$) like '%Меткаслово%', 'одобрено: условия и история видны');
select pg_temp.ok(pg_temp.ask(:'a', $q$select public.gimmi_offer_hold('00000000-0000-4000-8000-0000000070c1','ask',now()+interval '1 day')$q$) like '%"ok": true%', 'одобрено: придержать можно');
rollback;
