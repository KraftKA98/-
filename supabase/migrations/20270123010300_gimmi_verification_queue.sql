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

-- Точечная замена в живом тексте: другие выпуски меняют эту же функцию, их правки остаются на месте.
create function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $patch$
declare v_def text := pg_get_functiondef(p_fn); v_n integer := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
begin
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $patch$;
select pg_temp.patch('gimmi_core.gimmi_control_today(text,jsonb)',
$q$      'queues', jsonb_build_object(
        'reports', (select count(*) from public.hochu_reports h where h.status = 'new'),
        'support', (select count(*) from hochu_service_private.tickets t where t.status in ('new', 'in_progress')),
        'social', (select count(*) from hochu_social_private.reports x where x.status = 'new'),
        'ads', (select count(*) from hochu_social_private.campaigns c where c.status = 'pending'),
        'cases', (select count(*) from hochu_growth_private.cases c where c.status = 'open'),
        'questions', (select count(*) from hochu_questions_private.reports q where q.status = 'new')));
$q$,
$q$      -- Новый аудит, п. 405: те же очереди, что во «Входящих модерации», — числа в двух панелях не расходятся.
      'queues', (select jsonb_object_agg(q.queue, q.open) from gimmi_moderation.queues() q),
      'queues_oldest', (select jsonb_object_agg(q.queue, q.oldest) from gimmi_moderation.queues() q));
$q$);
drop function pg_temp.patch(regprocedure, text, text);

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
