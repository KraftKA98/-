-- ГИММИ 164.3.80 (аудит, п. 283, вариант Б): ступени доверия.
-- 1) Краткий ответ доверия (значок в карточке предложения) содержит простые признаки у каждого продавца, а не только у новичка:
--    «Телефон подтверждён», «ИНН проверен», «Сделок: N», «На ГИММИ: …». При предупреждении признаков нет — чтобы не сглаживать его.
-- 2) Ступень «телефон»: четвёртое предложение, встреча и совместная покупка — после подтверждения номера по SMS.
--    Правило ВЫКЛЮЧЕНО (флаг phone_steps): SMS не подключены. Включает владелец в CONTROL → «Функции», когда вход по телефону заработает.
create or replace function gimmi_v151_trust.light(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select pg_catalog.jsonb_build_object('level', p->'level', 'label', p->'label', 'score', p->'score')
    || case when p->>'level' = 'warning' then '{}'::jsonb else pg_catalog.jsonb_build_object('facts', coalesce((
         select pg_catalog.jsonb_agg(x.fact order by x.ord)
           from (select case f->>'key'
                          when 'phone' then case when f->>'ok' = 'true' then 'Телефон подтверждён' end
                          when 'inn' then case when f->>'ok' = 'true' then 'ИНН проверен' end
                          when 'deals' then case when f->>'ok' = 'true' then pg_catalog.split_part(f->>'value', ' · ', 1) end
                          when 'email' then case when f->>'ok' = 'true' and p->>'level' = 'insufficient' then 'Почта подтверждена' end
                          when 'violations' then case when f->>'ok' = 'true' and p->>'level' = 'insufficient' then 'Нарушений нет' end
                          when 'age' then 'На ГИММИ: ' || pg_catalog.lower(f->>'value')
                        end as fact,
                        case f->>'key' when 'phone' then 1 when 'inn' then 2 when 'deals' then 3 when 'email' then 4 when 'violations' then 5 else 6 end as ord
                   from pg_catalog.jsonb_array_elements(coalesce(p->'factors', '[]'::jsonb)) f) x
          where x.fact is not null), '[]'::jsonb)) end
$$;
revoke all on function gimmi_v151_trust.light(jsonb) from public, anon, authenticated;
update gimmi_v151_trust.cache set light = gimmi_v151_trust.light(full_data) where full_data is not null;

insert into gimmi_v156_private.flags (key, enabled, description)
values ('phone_steps', false, 'п. 283: четвёртое предложение, встреча и совместная покупка — только с подтверждённым телефоном. Включать после подключения SMS')
on conflict (key) do nothing;

-- Аргументы триггера: столбец с автором записи и сколько записей можно создать без телефона (0 — ни одной).
create or replace function gimmi_v151_trust.phone_step() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := (pg_catalog.to_jsonb(new)->>tg_argv[0])::uuid; v_free integer := tg_argv[1]::integer;
begin
  if auth.uid() is null or v_owner is null then return new; end if;
  -- Именно «включён», а не gimmi_v156_private.flag(): та считает отсутствующий флаг включённым.
  if not exists (select 1 from gimmi_v156_private.flags f where f.key = 'phone_steps' and f.enabled) then return new; end if;
  if exists (select 1 from auth.users u where u.id in (v_owner, auth.uid()) and u.phone_confirmed_at is not null and coalesce(u.phone, '') <> '')
     or exists (select 1 from public.hochu_business_verifications_v181 b where b.seller_id = v_owner and b.status = 'verified') then return new; end if;
  if v_free > 0 and (select count(*) from public.offers o where o.seller_id = v_owner) < v_free then return new; end if;
  raise exception '%', case tg_table_name
      when 'offers' then 'Первые три предложения уже отправлены. Чтобы отправить следующее, подтверди телефон в профиле — один раз'
      when 'meets' then 'Чтобы создать встречу, подтверди телефон в профиле — один раз'
      else 'Чтобы создать совместную покупку, подтверди телефон в профиле — один раз' end
    using errcode = '42501', hint = 'phone_step';
end $$;
revoke all on function gimmi_v151_trust.phone_step() from public, anon, authenticated;

drop trigger if exists ab_phone_step_v164 on public.offers;
create trigger ab_phone_step_v164 before insert on public.offers for each row execute function gimmi_v151_trust.phone_step('seller_id', '3');
drop trigger if exists ab_phone_step_v164 on gimi_meet_private.meets;
create trigger ab_phone_step_v164 before insert on gimi_meet_private.meets for each row execute function gimmi_v151_trust.phone_step('author_id', '0');
drop trigger if exists ab_phone_step_v164 on public.hochu_crowd_campaigns_v200;
create trigger ab_phone_step_v164 before insert on public.hochu_crowd_campaigns_v200 for each row execute function gimmi_v151_trust.phone_step('creator_id', '0');
