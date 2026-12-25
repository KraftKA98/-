-- Новый аудит, п. 405: заявка продавца на проверку — среди дел модерации.
-- 1. Состав очередей — одна функция gimmi_moderation.queues(): из неё берут числа и «Входящие модерации», и «Сегодня» владельца.
--    Добавлена очередь verification («Проверка продавцов»). Прежняя страница показывает её в общей сумме «Открыто».
-- 2. Новая заявка — уведомление владельцу и модераторам (кроме самого заявителя и тех, чей аккаунт ограничен): задание outbox:verify.
-- 3. Продавец видит дату отправки заявки (submitted_at).
-- Права на прежние функции не меняются. Откат: supabase/rollback/20270123010300_gimmi_verification_queue_rollback.sql
create or replace function gimmi_moderation.queues()
returns table (ord integer, queue text, open bigint, oldest timestamptz) language sql stable security definer set search_path = '' as $function$
  select 1, 'reports', count(*), min(created_at) from public.hochu_reports where status = 'new'
  union all select 2, 'safety', count(*), min(created_at) from gimmi_v151_safety.queue where status in ('pending', 'appealed')
  union all select 3, 'chat_safety', count(*), min(created_at) from gimmi_v151_safety.chat_events where status in ('new', 'review')
  union all select 4, 'verification', count(*), min(updated_at) from public.hochu_business_verifications_v181 where status = 'pending'
  union all select 5, 'support', count(*), min(created_at) from hochu_service_private.tickets where status in ('new', 'in_progress')
  union all select 6, 'cases', count(*), min(created_at) from hochu_growth_private.cases where status = 'open'
  union all select 7, 'social', count(*), min(created_at) from hochu_social_private.reports where status = 'new'
  union all select 8, 'questions', count(*), min(created_at) from hochu_questions_private.reports where status = 'new'
  union all select 9, 'ads', count(*), min(created_at) from hochu_social_private.campaigns where status = 'pending'
  union all select 10, 'suspensions', count(*), min(coalesce(reviewed_at, created_at)) from public.hochu_suspensions where coalesce(reviewed_at, created_at) < now() - interval '90 days'
$function$;

-- Команда: владелец и модераторы, чей аккаунт не ограничен.
create or replace function gimmi_moderation.staff()
returns setof uuid language sql stable security definer set search_path = '' as $function$
  select o.user_id from public.hochu_owners o
  union select a.user_id from public.hochu_admins a where not exists (select 1 from public.hochu_suspensions s where s.user_id = a.user_id)
$function$;

-- Задание outbox:verify: {user, why}. Заявку успели решить — уведомлять не о чем.
create or replace function gimmi_moderation.verify_notify(p jsonb)
returns text language plpgsql security definer set search_path = '' as $function$
declare v public.hochu_business_verifications_v181; v_name text;
begin
  select * into v from public.hochu_business_verifications_v181 b where b.seller_id = (p ->> 'user')::uuid and b.status = 'pending';
  if v.seller_id is null then return 'заявка уже рассмотрена'; end if;
  select pg_catalog.left(coalesce(pr.display_name, 'Продавец'), 80) into v_name from public.profiles pr where pr.id = v.seller_id;
  insert into public.notifications (recipient_id, title, body)
  select s, 'Новая заявка продавца на проверку',
         '«' || v_name || '» · ' || case v.kind when 'ip' then 'ИП' when 'self' then 'самозанятый' else 'юридическое лицо' end || '. Открой «Модерация» → «Верификация».'
    from gimmi_moderation.staff() s where s <> v.seller_id;
  return p ->> 'why';
end $function$;
revoke all on function gimmi_moderation.queues(), gimmi_moderation.staff(), gimmi_moderation.verify_notify(jsonb) from public, anon, authenticated;
insert into gimmi_ops_v151.handlers (kind, fn, timeout, priority, max_attempts)
values ('outbox:verify', 'gimmi_moderation.verify_notify(jsonb)', interval '30 seconds', 20, 5)
on conflict (kind) do update set fn = excluded.fn, timeout = excluded.timeout, priority = excluded.priority, max_attempts = excluded.max_attempts;

create or replace function public.gimmi_moderation_inbox_v158()
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then
    raise exception 'Доступ запрещён' using errcode = '42501';
  end if;
  return (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('queue', q.queue, 'open', q.open, 'oldest', q.oldest) order by q.ord) from gimmi_moderation.queues() q);
end $function$;

CREATE OR REPLACE FUNCTION gimmi_core.gimmi_control_today(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_level text := gimmi_v156_private.admin_level();
  v_tz constant text := 'Asia/Yekaterinburg';
  v_req uuid; v_kind text; v jsonb;
begin
  p_data := coalesce(p_data, '{}'::jsonb);

  if p_action = 'today' then
    return jsonb_build_object(
      'users_today', (select count(*) from auth.users u where (u.created_at at time zone v_tz)::date = (now() at time zone v_tz)::date),
      'users_7d', (select count(*) from auth.users u where u.created_at > now() - interval '7 days'),
      'wishes_today', (select count(*) from public.requests r where (r.created_at at time zone v_tz)::date = (now() at time zone v_tz)::date),
      'wishes_7d', (select count(*) from public.requests r where r.created_at > now() - interval '7 days'),
      'no_offer_24h', (select count(*) from public.requests r where r.status = 'open' and not r.is_hidden and r.created_at < now() - interval '24 hours'
                         and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id)),
      'errors_24h', (select coalesce(sum(d.hits), 0) from gimi_launch_private.diagnostics d where d.minute_at > now() - interval '24 hours'),
      'db_percent', round(pg_catalog.pg_database_size(pg_catalog.current_database()) / (500.0 * 1024 * 1024) * 100),
      -- Новый аудит, п. 405: те же очереди, что во «Входящих модерации», — числа в двух панелях не расходятся.
      'queues', (select jsonb_object_agg(q.queue, q.open) from gimmi_moderation.queues() q),
      'queues_oldest', (select jsonb_object_agg(q.queue, q.oldest) from gimmi_moderation.queues() q));
  end if;

  if p_action = 'concierge' then
    return jsonb_build_object('items', coalesce((select jsonb_agg(x order by x.created_at) from (
      select r.id, r.title, r.category, r.city, r.budget, r.created_at,
             (select count(*) from gimi_v143_private.wish_views w where w.request_id = r.id) views,
             (select count(*) from public.seller_subscriptions s where s.enabled and s.category = any(public.gimmi_category_keys_v158(r.category))) subscribed,
             (select coalesce(sum(l.sellers), 0) from gimmi_ctl157_private.concierge_log l where l.request_id = r.id and l.kind = 'invited') invited,
             (select max(l.at) from gimmi_ctl157_private.concierge_log l where l.request_id = r.id) last_at
        from public.requests r
       where r.status = 'open' and not r.is_hidden
         and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id)
       order by r.created_at limit 50) x), '[]'::jsonb));
  end if;

  if p_action = 'concierge_log' then
    v_req := (p_data ->> 'request_id')::uuid; v_kind := p_data ->> 'kind';
    if v_kind not in ('invited', 'hinted') then raise exception 'Неверная отметка' using errcode = '22023'; end if;
    if not exists (select 1 from public.requests r where r.id = v_req) then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
    insert into gimmi_ctl157_private.concierge_log (request_id, actor, kind, sellers, channel)
    values (v_req, auth.uid(), v_kind, least(greatest(coalesce((p_data ->> 'sellers')::int, 0), 0), 100), coalesce(nullif(p_data ->> 'channel', ''), 'other'));
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'sellers' then
    with o30 as (
      select o.seller_id, o.created_at, r.created_at req_at, o.id, o.request_id
        from public.offers o join public.requests r on r.id = o.request_id
       where o.created_at > now() - interval '30 days' and o.seller_id <> r.buyer_id
    ), last_offer as (
      select o.seller_id, max(o.created_at) last_at from public.offers o group by o.seller_id
    )
    select jsonb_build_object(
      'active_7d', (select count(distinct seller_id) from o30 where created_at > now() - interval '7 days'),
      'active_30d', (select count(distinct seller_id) from o30),
      'subscribed', (select count(distinct s.seller_id) from public.seller_subscriptions s where s.enabled),
      'offers_7d', (select count(*) from o30 where created_at > now() - interval '7 days'),
      'median_minutes', (select round(percentile_cont(0.5) within group (order by extract(epoch from created_at - req_at) / 60)::numeric) from o30),
      'answered_2h', (select round(100.0 * count(*) filter (where created_at - req_at <= interval '2 hours') / nullif(count(*), 0)) from o30),
      'win_share', (select round(100.0 * count(*) filter (where exists (select 1 from public.deals d where d.offer_id = o30.id)) / nullif(count(*), 0)) from o30),
      'silent', coalesce((select jsonb_agg(jsonb_build_object('id', l.seller_id, 'name', coalesce(p.display_name, 'Продавец'), 'last_at', l.last_at) order by l.last_at desc)
                  from (select * from last_offer where last_at < now() - interval '7 days' and last_at > now() - interval '60 days' order by last_at desc limit 20) l
                  left join public.profiles p on p.id = l.seller_id), '[]'::jsonb)
    ) into v;
    return v;
  end if;

  if p_action = 'retention' then
    with u as (
      select x.id, date_trunc('week', x.created_at at time zone v_tz)::date wk, x.created_at
        from auth.users x where x.created_at > now() - interval '10 weeks'
    ), act as (
      select buyer_id uid, created_at at_ from public.requests
      union all select seller_id, created_at from public.offers
      union all select sender_id, created_at from public.messages
    ), c as (
      select u.wk, u.id,
        exists (select 1 from act a where a.uid = u.id and a.at_ >= u.created_at + interval '7 days' and a.at_ < u.created_at + interval '14 days') w1,
        exists (select 1 from act a where a.uid = u.id and a.at_ >= u.created_at + interval '14 days' and a.at_ < u.created_at + interval '21 days') w2,
        exists (select 1 from act a where a.uid = u.id and a.at_ >= u.created_at + interval '28 days' and a.at_ < u.created_at + interval '35 days') w4,
        exists (select 1 from public.offers o where o.seller_id = u.id) seller
      from u
    )
    select coalesce(jsonb_agg(jsonb_build_object('week', wk, 'users', n, 'sellers', s, 'w1', w1, 'w2', w2, 'w4', w4, 's_w1', s_w1, 's_w4', s_w4) order by wk desc), '[]'::jsonb) into v from (
      select wk, count(*) n, count(*) filter (where seller) s,
             round(100.0 * count(*) filter (where w1) / count(*)) w1, round(100.0 * count(*) filter (where w2) / count(*)) w2,
             round(100.0 * count(*) filter (where w4) / count(*)) w4,
             round(100.0 * count(*) filter (where seller and w1) / nullif(count(*) filter (where seller), 0)) s_w1,
             round(100.0 * count(*) filter (where seller and w4) / nullif(count(*) filter (where seller), 0)) s_w4
        from c group by wk) g;
    return jsonb_build_object('cohorts', v);
  end if;

  raise exception 'Неизвестное действие' using errcode = '22023';
end $function$;

CREATE OR REPLACE FUNCTION public.hochu_verification_submit_v181(p_kind text, p_legal_name text, p_inn text, p_ogrn text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 v_id uuid:=auth.uid();
 v_name text:=pg_catalog.btrim(COALESCE(p_legal_name,''));
 v_inn text:=pg_catalog.btrim(COALESCE(p_inn,''));
 v_ogrn text:=pg_catalog.btrim(COALESCE(p_ogrn,''));
 v_last timestamptz; v_month_count bigint;
BEGIN
 IF v_id IS NULL THEN RAISE EXCEPTION 'Войди в аккаунт' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.hochu_suspensions s WHERE s.user_id=v_id) THEN
  RAISE EXCEPTION 'Аккаунт ограничен' USING ERRCODE='42501'; END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('ip','company','self') OR pg_catalog.char_length(v_name) NOT BETWEEN 3 AND 200 THEN
  RAISE EXCEPTION 'Выбери статус и впиши имя или наименование — от 3 до 200 знаков' USING ERRCODE='22023'; END IF;
 -- Самозанятый — физическое лицо: тип профиля «Магазин» ему не нужен, ОГРН у него нет.
 IF p_kind<>'self' AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=v_id AND p.seller_type='business') THEN
  RAISE EXCEPTION 'Сначала выбери в профиле «Магазин / компания» — для ИП и юридического лица' USING ERRCODE='22023'; END IF;
 IF p_kind='self' THEN v_ogrn:=''; END IF;
 IF (p_kind='ip' AND (v_inn !~ '^[0-9]{12}$' OR v_ogrn !~ '^[0-9]{15}$'))
 OR (p_kind='company' AND (v_inn !~ '^[0-9]{10}$' OR v_ogrn !~ '^[0-9]{13}$'))
 OR (p_kind='self' AND v_inn !~ '^[0-9]{12}$') THEN
  RAISE EXCEPTION 'Проверь длину ИНН и ОГРН' USING ERRCODE='22023'; END IF;
 IF NOT public.hochu_inn_valid_v182(v_inn) OR (p_kind<>'self' AND NOT public.hochu_ogrn_valid_v182(v_ogrn)) THEN
  RAISE EXCEPTION 'Проверь ИНН и ОГРН: контрольная цифра неверна' USING ERRCODE='22023'; END IF;

 -- Не допускаем одновременную отправку в параллельных транзакциях.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_id::text||':verification',0));
 IF EXISTS(SELECT 1 FROM public.hochu_business_verifications_v181 WHERE seller_id=v_id AND status IN ('pending','verified')) THEN
  RAISE EXCEPTION 'Заявка уже на проверке или одобрена' USING ERRCODE='P0001'; END IF;
 SELECT max(submitted_at),count(*) FILTER (WHERE submitted_at>now()-interval '30 days')
 INTO v_last,v_month_count FROM public.hochu_verification_submissions_v182 WHERE seller_id=v_id;
 IF v_last>now()-interval '24 hours' THEN
  RAISE EXCEPTION 'Повторно подать заявку можно через 24 часа после прошлой' USING ERRCODE='P0001'; END IF;
 IF v_month_count>=3 THEN
  RAISE EXCEPTION 'За 30 дней можно подать не больше трёх заявок' USING ERRCODE='P0001'; END IF;

 INSERT INTO public.hochu_business_verifications_v181(seller_id,kind,legal_name,inn,ogrn,status)
 VALUES(v_id,p_kind,v_name,v_inn,v_ogrn,'pending')
 ON CONFLICT(seller_id) DO UPDATE SET kind=EXCLUDED.kind, legal_name=EXCLUDED.legal_name,
 inn=EXCLUDED.inn,ogrn=EXCLUDED.ogrn,status='pending',review_note=NULL,reviewer_id=NULL,
 reviewed_at=NULL,updated_at=now()
 WHERE public.hochu_business_verifications_v181.status IN ('rejected','revoked');
 IF NOT FOUND THEN RAISE EXCEPTION 'Заявка уже на проверке или одобрена' USING ERRCODE='P0001'; END IF;
 INSERT INTO public.hochu_verification_submissions_v182(seller_id) VALUES(v_id);
 -- Новый аудит, п. 405: владелец и модераторы узнают о заявке сразу (задание диспетчера, см. gimmi_moderation.verify_notify).
 PERFORM gimmi_ops_v151.enqueue('outbox:verify',pg_catalog.jsonb_build_object('user',v_id,'why','new'),now(),'verify:'||v_id||':new');
 RETURN pg_catalog.jsonb_build_object('status','pending');
END;$function$;

CREATE OR REPLACE FUNCTION public.hochu_verification_mine_v181()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_id uuid := auth.uid(); v_row jsonb;
BEGIN
 IF v_id IS NULL THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 SELECT pg_catalog.jsonb_build_object('status',v.status,'kind',v.kind,'legal_name',v.legal_name,'review_note',v.review_note,'updated_at',v.updated_at,
  'submitted_at',COALESCE((SELECT max(s.submitted_at) FROM public.hochu_verification_submissions_v182 s WHERE s.seller_id=v_id),v.created_at)) INTO v_row
 FROM public.hochu_business_verifications_v181 v WHERE v.seller_id=v_id;
 RETURN COALESCE(v_row,'{"status":"none"}'::jsonb);
END;$function$;
