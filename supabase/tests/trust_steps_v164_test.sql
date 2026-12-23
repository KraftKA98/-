-- ГИММИ 164.3.80 (аудит, п. 283, вариант Б): ступень «телефон» — выключена, а включённая пропускает три предложения.
\set QUIET on
begin;
do $$
declare b uuid := gen_random_uuid(); s uuid := gen_random_uuid(); r uuid[]; i integer; x uuid; h text; m text;
begin
  insert into auth.users (id, email, email_confirmed_at, created_at) select u, 'ts-' || u || '@example.test', now() - interval '40 days', now() - interval '40 days' from unnest(array[b, s]) u;
  insert into public.profiles (id, display_name) values (b, 'Покупатель'), (s, 'Продавец') on conflict (id) do nothing;
  -- желания — без ограничения частоты публикаций: проверяем не его
  perform set_config('session_replication_role', 'replica', true);
  for i in 1..6 loop
    insert into public.requests (buyer_id, title, description, category, city, budget) values (b, 'Ступени ' || i, 'Проверка', 'Мебель', 'Казань', 5000) returning id into x;
    r := r || x;
  end loop;
  perform set_config('session_replication_role', 'origin', true);
  if (select enabled from gimmi_v156_private.flags where key = 'phone_steps') is not false then raise exception 'FAIL ступень должна быть выключена'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);

  -- выключено: четвёртое предложение проходит
  for i in 1..4 loop insert into public.offers (request_id, seller_id, price, description) values (r[i], s, 4000, 'Есть'); end loop;

  -- нет строки флага — тоже выключено
  delete from gimmi_v156_private.flags where key = 'phone_steps';
  insert into public.offers (request_id, seller_id, price, description) values (r[5], s, 4000, 'Есть');
  insert into gimmi_v156_private.flags (key, enabled, description) values ('phone_steps', true, 'проверка');

  -- включено: дальше трёх — только с телефоном
  begin
    insert into public.offers (request_id, seller_id, price, description) values (r[6], s, 4000, 'Есть');
    raise exception 'FAIL предложение без телефона прошло';
  exception when insufficient_privilege then
    get stacked diagnostics m = message_text, h = pg_exception_hint;
    if h <> 'phone_step' or m !~ 'подтверди телефон' then raise exception 'FAIL отказ без пояснения: % (%)', m, h; end if;
  end;
  delete from public.offers where seller_id = s and request_id = any(r[1:3]);
  if (select count(*) from public.offers where seller_id = s) <> 2 then raise exception 'FAIL подготовка: %', (select count(*) from public.offers where seller_id = s); end if;
  insert into public.offers (request_id, seller_id, price, description) values (r[6], s, 4000, 'Третье');
  begin
    insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at) values (s, 'Вместе', 'Мебель', 'Казань', 'Проверка', 5, now() + interval '5 days');
    raise exception 'FAIL совместная покупка без телефона прошла';
  exception when insufficient_privilege then null; end;
  begin
    insert into gimi_meet_private.meets (author_id, title) values (s, 'Встреча');
    raise exception 'FAIL встреча без телефона прошла';
  exception when insufficient_privilege then null; end;
  update auth.users set phone = '79990000000', phone_confirmed_at = now() where id = s;
  insert into public.offers (request_id, seller_id, price, description) values (r[1], s, 4000, 'С телефоном');
  perform set_config('request.jwt.claims', '', true);
  if has_function_privilege('authenticated', 'gimmi_v151_trust.phone_step()', 'execute') then raise exception 'FAIL функция доступна пользователю'; end if;
  raise notice 'ok trust_steps_v164';
end $$;
rollback;
