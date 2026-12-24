-- ГИММИ 164.3.88 (аудит, п. 261): письмо продавцу о новом подходящем желании — кому, частота, одно письмо на несколько
-- желаний, отписка. Всё в транзакции, откатывается; письма только ставятся в очередь.
begin;
do $$
declare
  b uuid := gen_random_uuid(); s uuid := gen_random_uuid(); d uuid := gen_random_uuid(); f uuid := gen_random_uuid(); m uuid := gen_random_uuid();
  r uuid[] := '{}'; v uuid; o record; t text; i integer; msk timestamp;
begin
  insert into auth.users (id, email, created_at) values (b, 'wm-b@example.test', now() - interval '90 days'), (s, 'wm-s@example.test', now()), (d, 'wm-d@example.test', now()),
    (f, 'wm-f@example.test', now());
  insert into auth.users (id, email, raw_app_meta_data, created_at) values (m, 'vk77@login.xn--c1akap.xn--p1ai', '{"social_key":"vk77"}', now()); -- вход через сервис: почты нет
  insert into public.profiles (id, display_name, city) values (b, 'Покупатель', 'Екатеринбург'), (s, 'Сразу', 'Екатеринбург'), (d, 'Раз в день', 'Екатеринбург'),
    (f, 'Не нужно', 'Екатеринбург'), (m, 'Без почты', 'Екатеринбург') on conflict (id) do nothing;
  insert into public.seller_subscriptions (seller_id, category, city, enabled) select x, 'Электроника', 'Екатеринбург', true from unnest(array[b, s, d, f, m]) x;
  insert into gimmi_mailpref157_private.prefs (user_id, wishes) values (d, 'day'), (f, 'off');

  for i in 1..2 loop
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    insert into public.requests (buyer_id, title, description, category, city, budget)
      values (b, 'Наушники проверка ' || i, 'Описание желания для проверки', 'Электроника', 'Екатеринбург', 12000 * i) returning id into v;
    r := r || v;
    perform set_config('request.jwt.claims', '', true);
    perform gimmi_outbox.drain();
    if i = 1 then
      select * into o from gimmi_mail157_private.outbox where recipient = s and kind = 'wishes';
      if o.items is distinct from array[v] or o.send_after > now() or o.subject <> 'Новое желание: «Наушники проверка 1»' or o.link not like '%?wish=' || v || '%'
         or o.body not like '%бюджет 12 000 ₽. Открой желание%' or o.body not like '%?unsubscribe=%&kind=wishes' then raise exception 'FAIL первое письмо: %', to_jsonb(o); end if;
      raise notice 'ok  первое желание — письмо сразу, со ссылкой на него и отпиской';
      -- Отправлено: следующее письмо — не раньше чем через час.
      update gimmi_mail157_private.outbox set sent_at = now() where id = o.id;
    end if;
  end loop;
  if (select count(*) from gimmi_mail157_private.outbox where recipient in (b, f, m) and kind = 'wishes') <> 0 then raise exception 'FAIL письмо автору, отписавшемуся или без почты'; end if;
  if (select count(*) from public.notifications where recipient_id in (s, d, f, m) and title = 'Подходящая заявка') <> 8 then raise exception 'FAIL уведомления на сайте изменились'; end if;
  raise notice 'ok  автору, отписавшемуся и входу без почты писем нет; уведомления на сайте — всем, как раньше';

  select * into o from gimmi_mail157_private.outbox where recipient = s and kind = 'wishes' and sent_at is null;
  if o.items is distinct from r[2:2] or o.send_after <> now() + interval '1 hour' then raise exception 'FAIL пауза в час: %', to_jsonb(o); end if;
  select * into o from gimmi_mail157_private.outbox where recipient = d and kind = 'wishes';
  msk := o.send_after at time zone 'Europe/Moscow';
  if o.items is distinct from r or o.subject <> 'Новые желания по твоим подпискам: 2' or o.body not like '%Наушники проверка 1%Наушники проверка 2%' or msk::time <> time '10:00' or o.send_after < now()
     or o.send_after > now() + interval '25 hours' or o.link not like '%?go=catalog%' or (length(o.body) - length(replace(o.body, 'unsubscribe=', ''))) <> length('unsubscribe=') then raise exception 'FAIL письмо раз в день: %', to_jsonb(o); end if;
  raise notice 'ok  раз в день — одно письмо на оба желания в 10 утра; «сразу» — не чаще раза в час';

  -- Закрытое желание в следующее письмо не попадает; повтор шага ничего не добавляет.
  perform gimmi_outbox.run(jsonb_build_object('t', 'requests', 'op', 'INSERT', 'id', r[2], 'steps', jsonb_build_array('requests.mail')));
  if (select items from gimmi_mail157_private.outbox where recipient = d and kind = 'wishes') is distinct from r then raise exception 'FAIL повтор шага'; end if;
  update public.requests set status = 'closed' where id = r[1];
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  insert into public.requests (buyer_id, title, description, category, city, budget) values (b, 'Колонка проверка', 'Описание желания для проверки', 'Электроника', 'Екатеринбург', 5000) returning id into v;
  perform set_config('request.jwt.claims', '', true);
  perform gimmi_outbox.drain();
  select body into t from gimmi_mail157_private.outbox where recipient = d and kind = 'wishes';
  if t like '%проверка 1%' or t not like '%проверка 2%Колонка%' then raise exception 'FAIL закрытое желание в письме: %', t; end if;
  delete from public.requests where id = r[2];
  if not exists (select 1 from gimmi_mail157_private.outbox where recipient = d and kind = 'wishes') then raise exception 'FAIL удаление желания стёрло письмо об остальных'; end if;
  raise notice 'ok  закрытых желаний в письме нет, повтор шага не дублирует';

  -- Настройка и отписка по ссылке.
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  if public.gimmi_mail_v157('get') ->> 'wishes' <> 'day' or public.gimmi_mail_v157('set', '{"wishes":"hour"}') ->> 'wishes' <> 'hour' or public.gimmi_mail_v157('set', '{"wishes":"часто"}') ->> 'wishes' <> 'hour' then raise exception 'FAIL настройка частоты'; end if;
  perform set_config('request.jwt.claims', '', true);
  perform public.gimmi_mail_v157('unsubscribe', jsonb_build_object('token', (select token from gimmi_mailpref157_private.prefs where user_id = d), 'kind', 'wishes'));
  if (select wishes || offers::text from gimmi_mailpref157_private.prefs where user_id = d) <> 'offtrue' then raise exception 'FAIL отписка только от желаний'; end if;
  raise notice 'ok  частота меняется в настройках, отписка по ссылке — только от этого вида';
end $$;
rollback;
