-- Гимми 144: двухфакторная защита (проверка уровня входа на сервере), выгрузка своих данных, способ оплаты в заказе.
-- Откат: supabase/rollback/20270102120000_gimmi_security_export_sbp_v144.sql

create schema if not exists gimi_v144_private;
revoke all on schema gimi_v144_private from public;
grant usage on schema gimi_v144_private to anon, authenticated, service_role;

-- ── 1. Двухфакторная защита ───────────────────────────────────────────────
create or replace function gimi_v144_private.mfa_enabled(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified');
$$;
revoke all on function gimi_v144_private.mfa_enabled(uuid) from public, anon, authenticated;

-- Если у пользователя включена защита, а вход подтверждён только паролем — действие запрещено.
-- Серверные вызовы без пользователя (service_role, cron) не затрагиваются.
create or replace function gimi_v144_private.require_aal2()
returns void language plpgsql stable security definer set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if v is null then return; end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' and gimi_v144_private.mfa_enabled(v) then
    raise exception 'Нужен код двухфакторной защиты. Выйдите и войдите заново, введя код из приложения.'
      using errcode = '42501', hint = 'mfa_required';
  end if;
end $$;
revoke all on function gimi_v144_private.require_aal2() from public;
grant execute on function gimi_v144_private.require_aal2() to anon, authenticated, service_role;

-- Состояние защиты для интерфейса и серверных функций (оплата, удаление аккаунта, выгрузка данных).
create or replace function public.gimi_mfa_status_v144()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v uuid := auth.uid(); v_on boolean; v_aal text := coalesce(auth.jwt() ->> 'aal', 'aal1'); v_rec boolean := false;
begin
  if v is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  v_on := gimi_v144_private.mfa_enabled(v);
  if not v_on then
    v_rec := exists(select 1 from public.hochu_business_verifications_v181 b where b.seller_id = v and b.status = 'verified')
      or exists(select 1 from public.hochu_pro_entitlements_v19 e where e.seller_id = v and e.valid_until > now())
      or exists(select 1 from hochu_social_private.licenses l where l.user_id = v and l.valid_until > now())
      or exists(select 1 from hochu_guidance_private.tariff_orders o where o.user_id = v and o.status in ('paid', 'fulfilled'));
  end if;
  return jsonb_build_object('enabled', v_on, 'aal', v_aal, 'ok', (not v_on) or v_aal = 'aal2', 'recommend', v_rec);
end $$;
revoke all on function public.gimi_mfa_status_v144() from public, anon;
grant execute on function public.gimi_mfa_status_v144() to authenticated;

-- Тарифы и деньги: чтение и черновик открыты, всё остальное — только с подтверждённым кодом (если защита включена).
create or replace function public.hochu_tariff_v35(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql set search_path = '' as $$
begin
  if p_action is null or p_action not in ('load', 'get', 'quote', 'save', 'owner') then
    perform gimi_v144_private.require_aal2();
  end if;
  return hochu_guidance_private.tariff_api(p_action, p_data);
end $$;

-- Контакты: изменить свой номер телефона или его видимость — только с подтверждённым кодом.
create or replace function public.hochu_phone_v39(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql set search_path = '' as $$
begin
  if p_action = 'save' then perform gimi_v144_private.require_aal2(); end if;
  return hochu_calls_private.phone_api_v39(p_action, p_data);
end $$;

-- Способ оплаты хранится в заказе: он выбирается до первой попытки и дальше не меняется (у заказа один платёж).
alter table hochu_guidance_private.tariff_orders add column if not exists pay_method_v144 text
  check (pay_method_v144 is null or pay_method_v144 in ('sbp', 'bank_card'));

create or replace function public.gimi_pay_method_v144(p_order uuid, p_method text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_method text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service only' using errcode = '42501'; end if;
  if p_method is null then
    -- ЮKassa однозначно отклонила создание платежа (он не создан): попытку можно начать заново, в том числе другим способом.
    update hochu_guidance_private.tariff_orders o set pay_method_v144 = null, attempt_started_at = null
      where o.id = p_order and o.provider_id is null;
    return null;
  end if;
  if p_method not in ('sbp', 'bank_card') then raise exception 'Unknown method' using errcode = '22023'; end if;
  update hochu_guidance_private.tariff_orders o set pay_method_v144 = p_method
    where o.id = p_order and o.provider_id is null and o.attempt_started_at is null;
  -- После первой попытки способ не меняется: у заказа один платёж. Пусто — попытка начата до появления выбора.
  select o.pay_method_v144 into v_method from hochu_guidance_private.tariff_orders o where o.id = p_order;
  return v_method;
end $$;
revoke all on function public.gimi_pay_method_v144(uuid, text) from public, anon, authenticated;
grant execute on function public.gimi_pay_method_v144(uuid, text) to service_role;

-- ── 2. Выгрузка своих данных ──────────────────────────────────────────────
create table if not exists gimi_v144_private.export_log (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_at timestamptz not null default now(),
  total integer not null default 1
);
alter table gimi_v144_private.export_log enable row level security;
drop policy if exists export_log_own_v144 on gimi_v144_private.export_log;
create policy export_log_own_v144 on gimi_v144_private.export_log for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on gimi_v144_private.export_log from public, anon, authenticated;
grant select on gimi_v144_private.export_log to authenticated;

-- Убирает из записи служебные и чужие контактные поля: ключи, отпечатки, данные платёжной системы, телефоны и почты.
create or replace function gimi_v144_private.clean(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(p) e
  where e.key !~* '(token|hash|secret|provider|endpoint|p256dh|agent|phone|email|password|confirmation_url|pay_method|(^|_)ip($|_)|^inn$|^ogrn$|legal_name|^auth$|reviewer_id|reviewed_by|granted_by|hidden_by)';
$$;
revoke all on function gimi_v144_private.clean(jsonb) from public, anon, authenticated;

create or replace function public.gimi_data_export_v144()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v uuid := auth.uid();
  v_ok boolean;
  v_other jsonb := '{}'::jsonb;
  v_rows jsonb;
  r record;
  -- Таблицы, которые собраны в именованные разделы ниже либо не содержат данных пользователя (служебные счётчики и отпечатки).
  v_skip_tables text[] := array[
    'public.profiles','public.requests','public.offers','public.deals','public.messages','public.notifications',
    'public.seller_reviews','public.saved_searches','public.saved_sellers','public.seller_subscriptions',
    'public.hochu_direct_chats_v237','public.hochu_direct_messages_v237','public.hochu_business_verifications_v181',
    'public.hochu_rate_events_v15','hochu_guidance_private.tariff_orders','hochu_guidance_private.tariff_drafts',
    'hochu_calls_private.phone_contacts','hochu_social_private.favorites','hochu_crowd_media_private.favorites',
    'hochu_growth_private.buyer_reviews','gimi_meet_private.consents','gimi_launch_private.rate_windows',
    'hochu_deletion_private.reauth_v133','gimi_v144_private.export_log'];
  -- Столбцы, где пользователь указан не как владелец записи: чужие заметки, блокировки, подписки на него, решения модерации.
  v_skip_cols text[] := array[
    'hochu_workspace_private.blocks.other_id','hochu_social_private.follows.target_id','hochu_trade_private.notes.seller_id',
    'public.hochu_pro_audit_v19.actor_id','hochu_questions_private.questions.answered_by','gimi_v126_private.ideas.replied_by',
    'gimi_v122_private.term_changes.decided_by','hochu_guidance_private.schedule.delayed_by'];
begin
  if v is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  perform gimi_v144_private.require_aal2();

  -- Не чаще одного раза в 10 минут.
  insert into gimi_v144_private.export_log as l (user_id) values (v)
  on conflict (user_id) do update set last_at = now(), total = l.total + 1
    where l.last_at < now() - interval '10 minutes'
  returning true into v_ok;
  if v_ok is not true then
    raise exception 'Выгрузку можно запрашивать не чаще одного раза в 10 минут. Попробуйте чуть позже.'
      using errcode = 'P0001', hint = 'rate_limited';
  end if;

  for r in
    select n.nspname s, c.relname t, a.attname col
    from pg_catalog.pg_constraint k
    join pg_catalog.pg_class c on c.oid = k.conrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum = k.conkey[1]
    where k.contype = 'f' and pg_catalog.array_length(k.conkey, 1) = 1
      and k.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)
      and n.nspname not in ('auth', 'storage')
      and not (n.nspname || '.' || c.relname = any (v_skip_tables))
      and not (n.nspname || '.' || c.relname || '.' || a.attname = any (v_skip_cols))
      and a.attname !~ '(reviewer_id|reviewed_by|granted_by|hidden_by)'
    order by 1, 2, 3
  loop
    execute pg_catalog.format(
      'select coalesce(jsonb_agg(x), ''[]''::jsonb) from (select gimi_v144_private.clean(to_jsonb(t)) x from %I.%I t where t.%I = $1 limit 2000) q',
      r.s, r.t, r.col) using v into v_rows;
    if pg_catalog.jsonb_array_length(v_rows) > 0 then
      v_other := v_other || jsonb_build_object(r.t || ' · ' || r.col, v_rows);
    end if;
  end loop;

  return jsonb_build_object(
    'Профиль', (select jsonb_build_object(
        'идентификатор', u.id, 'электронная почта', u.email, 'телефон для входа', nullif(u.phone, ''),
        'дата регистрации', u.created_at, 'почта подтверждена', u.email_confirmed_at, 'последний вход', u.last_sign_in_at,
        'двухфакторная защита', gimi_v144_private.mfa_enabled(v),
        'анкета', (select to_jsonb(p) from public.profiles p where p.id = v),
        'телефон для связи', (select jsonb_build_object('номер', c.phone, 'скрыт от других', c.hidden, 'изменён', c.updated_at)
                              from hochu_calls_private.phone_contacts c where c.user_id = v),
        'проверка компании', (select jsonb_build_object('вид', b.kind, 'наименование', b.legal_name, 'ИНН', b.inn, 'ОГРН', b.ogrn,
                                'статус', b.status, 'комментарий проверки', b.review_note, 'подана', b.created_at, 'рассмотрена', b.reviewed_at)
                              from public.hochu_business_verifications_v181 b where b.seller_id = v))
      from auth.users u where u.id = v),
    'Желания', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.requests x where x.buyer_id = v), '[]'::jsonb),
    'Предложения', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.offers x where x.seller_id = v), '[]'::jsonb),
    'Сделки', coalesce((select jsonb_agg(to_jsonb(x) - 'buyer_id' - 'seller_id'
        || jsonb_build_object('моя роль', case when x.buyer_id = v then 'покупатель' else 'продавец' end) order by x.selected_at)
      from public.deals x where x.buyer_id = v or x.seller_id = v), '[]'::jsonb),
    'Сообщения в чатах', jsonb_build_object(
      'по предложениям', coalesce((select jsonb_agg(jsonb_build_object('предложение', m.offer_id, 'автор',
            case when m.sender_id = v then 'я' else 'собеседник' end, 'текст', m.body, 'дата', m.created_at) order by m.created_at)
          from (select m.* from public.messages m join public.offers o on o.id = m.offer_id join public.requests q on q.id = o.request_id
                where o.seller_id = v or q.buyer_id = v or m.sender_id = v order by m.created_at desc limit 20000) m), '[]'::jsonb),
      'личные', coalesce((select jsonb_agg(jsonb_build_object('чат', m.chat_id, 'автор',
            case when m.sender_id = v then 'я' else 'собеседник' end, 'текст', m.body, 'дата', m.created_at, 'прочитано', m.read_at) order by m.created_at)
          from (select m.* from public.hochu_direct_messages_v237 m join public.hochu_direct_chats_v237 c on c.id = m.chat_id
                where c.user_low = v or c.user_high = v order by m.created_at desc limit 20000) m), '[]'::jsonb)),
    'Отзывы', jsonb_build_object(
      'мои отзывы о продавцах', coalesce((select jsonb_agg(to_jsonb(x) - 'buyer_id') from public.seller_reviews x where x.buyer_id = v), '[]'::jsonb),
      'отзывы обо мне как о продавце', coalesce((select jsonb_agg(to_jsonb(x) - 'buyer_id' - 'seller_id') from public.seller_reviews x where x.seller_id = v), '[]'::jsonb),
      'мои отзывы о покупателях', coalesce((select jsonb_agg(to_jsonb(x) - 'seller_id') from hochu_growth_private.buyer_reviews x where x.seller_id = v), '[]'::jsonb),
      'отзывы обо мне как о покупателе', coalesce((select jsonb_agg(to_jsonb(x) - 'buyer_id' - 'seller_id') from hochu_growth_private.buyer_reviews x where x.buyer_id = v), '[]'::jsonb)),
    'Избранное', jsonb_build_object(
      'желания', coalesce((select jsonb_agg(jsonb_build_object('желание', f.request_id, 'название', q.title))
          from hochu_social_private.favorites f left join public.requests q on q.id = f.request_id where f.user_id = v), '[]'::jsonb),
      'совместные покупки', coalesce((select jsonb_agg(jsonb_build_object('кампания', f.campaign_id, 'добавлено', f.created_at))
          from hochu_crowd_media_private.favorites f where f.user_id = v), '[]'::jsonb)),
    'Сохранённые поиски', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' - 'brand_keys' - 'model_keys' - 'query_keys' order by x.created_at)
      from public.saved_searches x where x.user_id = v), '[]'::jsonb),
    'Сохранённые продавцы', coalesce((select jsonb_agg(jsonb_build_object('продавец', s.seller_id, 'имя', p.display_name, 'сохранён', s.created_at))
      from public.saved_sellers s left join public.profiles p on p.id = s.seller_id where s.user_id = v), '[]'::jsonb),
    'Подписки на желания', coalesce((select jsonb_agg(to_jsonb(x) - 'seller_id' order by x.created_at)
      from public.seller_subscriptions x where x.seller_id = v), '[]'::jsonb),
    'Заказы тарифов', jsonb_build_object(
      'заказы', coalesce((select jsonb_agg(jsonb_build_object('номер', o.id, 'состав', o.snapshot, 'выбор', o.items, 'пожелания', o.note,
          'статус', o.status, 'сумма, коп.', o.amount_minor, 'валюта', o.currency, 'условия', o.terms, 'действует до', o.expires_at,
          'оплачен', o.paid_at, 'подключён', o.fulfilled_at, 'комментарий о подключении', o.fulfillment_note,
          'возвращено, коп.', o.refunded_minor, 'создан', o.created_at, 'изменён', o.updated_at) order by o.created_at)
        from hochu_guidance_private.tariff_orders o where o.user_id = v), '[]'::jsonb),
      'черновик набора', (select to_jsonb(d) - 'user_id' from hochu_guidance_private.tariff_drafts d where d.user_id = v)),
    'Согласия', jsonb_build_object(
      'регистрация', (select jsonb_build_object('что', 'Принятие пользовательского соглашения и согласие на обработку персональных данных при регистрации',
          'дата', u.created_at) from auth.users u where u.id = v),
      'оплата тарифов', coalesce((select jsonb_agg(jsonb_build_object('что', 'Принятие суммы и условий заказа, согласие на передачу email в ЮKassa для платежа и чека',
          'заказ', o.id, 'дата', o.attempt_started_at)) from hochu_guidance_private.tariff_orders o where o.user_id = v and o.attempt_started_at is not null), '[]'::jsonb),
      'показ телефона', (select jsonb_build_object('что', 'Разрешение показывать номер телефона собеседникам', 'разрешено', not c.hidden, 'дата', c.updated_at)
          from hochu_calls_private.phone_contacts c where c.user_id = v),
      'встречи', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id') from gimi_meet_private.consents x where x.user_id = v), '[]'::jsonb)),
    'Уведомления', coalesce((select jsonb_agg(jsonb_build_object('заголовок', x.title, 'текст', x.body, 'дата', x.created_at, 'прочитано', x.read_at) order by x.created_at)
      from (select * from public.notifications n where n.recipient_id = v order by n.created_at desc limit 5000) x), '[]'::jsonb),
    'Прочие записи', v_other,
    '_files', coalesce((select jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'path', o.name, 'created_at', o.created_at,
          'size', (o.metadata ->> 'size')::bigint))
      from (select * from storage.objects o where o.owner_id = v::text order by o.created_at desc limit 500) o), '[]'::jsonb));
end $$;
revoke all on function public.gimi_data_export_v144() from public, anon;
grant execute on function public.gimi_data_export_v144() to authenticated;
