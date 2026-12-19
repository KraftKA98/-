-- ГИММИ 158 (AUDIT-049): при удалении аккаунта согласия и оплаченные заказы остаются в обезличенном архиве.
do $$
declare u uuid := gen_random_uuid(); n integer; s text; st jsonb;
begin
  insert into auth.users (id, email, created_at) values (u, 'legal-v158-' || u || '@example.test', now());
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  st := public.gimmi_consent_status_v157();
  if not coalesce((st->>'never')::boolean, false) then raise exception 'нет отметки never у аккаунта без согласий'; end if;
  insert into gimmi_v157_private.consents (user_id, doc, revision, sha256, source)
  values (u, 'terms', '2026-12-19', 'x', 'prompt'), (u, 'consent', '2026-12-17', 'y', 'prompt');
  st := public.gimmi_consent_status_v157();
  if (st->>'never')::boolean then raise exception 'never после принятия'; end if;
  insert into hochu_guidance_private.tariff_orders (id, user_id, items, snapshot, note, status, amount_minor, currency, paid_at)
  values (gen_random_uuid(), u, '[]'::jsonb, '{}'::jsonb, '', 'paid', 49000, 'RUB', now());
  insert into hochu_guidance_private.tariff_orders (id, user_id, items, snapshot, note, status, amount_minor, currency)
  values (gen_random_uuid(), u, '[]'::jsonb, '{}'::jsonb, '', 'requested', 1000, 'RUB');
  delete from auth.users where id = u;
  s := gimmi_v158_private.subject(u);
  select count(*) into n from gimmi_v158_private.legal_archive where subject = s and kind = 'consent';
  if n <> 2 then raise exception 'согласий в архиве: %', n; end if;
  select count(*) into n from gimmi_v158_private.legal_archive where subject = s and kind = 'tariff_order';
  if n <> 1 then raise exception 'оплаченных заказов в архиве: %', n; end if;
  if exists (select 1 from gimmi_v158_private.legal_archive where subject = s and record ? 'user_id') then raise exception 'в архиве остался user_id'; end if;
  if s = u::text or s ~ u::text then raise exception 'идентификатор обратим'; end if;
  raise notice 'ok legal_v158: архив согласий и заказов, never';
end $$;
