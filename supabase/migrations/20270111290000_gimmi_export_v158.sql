-- ГИММИ 158 (AUDIT-113): полная выгрузка «Скачать мои данные» и реквизиты проверенной компании в карточке продавца.
CREATE OR REPLACE FUNCTION public.gimi_data_export_v144()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'hochu_deletion_private.reauth_v133','gimi_v144_private.export_log',
    'gimmi_v157_private.consents','gimmi_v157_private.publicity',
    -- ГИММИ 158 (AUDIT-113): разделы ниже собраны с понятными названиями.
    'gimmi_v156_private.nps','gimmi_v156_private.user_sources','gimmi_v156_private.choice_reasons'];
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
      'встречи', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id') from gimi_meet_private.consents x where x.user_id = v), '[]'::jsonb),
      -- CL2-LAW-02, CL2-LAW-10: журнал принятия документов и запретов на распространение.
      'журнал документов', coalesce((select jsonb_agg(jsonb_build_object(
          'документ', coalesce(dr.title, c.doc), 'редакция от', c.revision, 'хеш текста', c.sha256, 'принято', c.accepted_at,
          'способ', case c.source when 'email' then 'отметка в форме регистрации по почте' when 'phone' then 'отметка в форме входа по телефону'
            when 'vk' then 'отметка в форме входа через VK ID' when 'prompt' then 'отметка в окне «Мы обновили документы»'
            else 'переключатель в настройках профиля' end,
          'выбор', c.details, 'отозвано', c.revoked_at) order by c.accepted_at)
        from gimmi_v157_private.consents c left join gimmi_v157_private.doc_revisions dr on dr.doc = c.doc where c.user_id = v), '[]'::jsonb),
      'распространение', (select jsonb_build_object('фото профиля гостям', p.photo_guests, 'желания на страницах для поисковиков', p.seo, 'изменено', p.updated_at)
          from gimmi_v157_private.publicity p where p.user_id = v)),
    'Уведомления', coalesce((select jsonb_agg(jsonb_build_object('заголовок', x.title, 'текст', x.body, 'дата', x.created_at, 'прочитано', x.read_at) order by x.created_at)
      from (select * from public.notifications n where n.recipient_id = v order by n.created_at desc limit 5000) x), '[]'::jsonb),
    -- ГИММИ 158 (AUDIT-113): разделы из Политики (разд. 2), которых не было в выгрузке.
    'Оценка сервиса', coalesce((select jsonb_agg(jsonb_build_object('сделка', x.deal_id, 'роль', x.role, 'оценка', x.score, 'комментарий', x.comment,
          'спрошено', x.created_at, 'ответ', x.answered_at) order by x.created_at) from gimmi_v156_private.nps x where x.user_id = v), '[]'::jsonb),
    'Источник перехода', (select jsonb_build_object('источник', x.source, 'канал', x.medium, 'кампания', x.campaign, 'сайт-источник', x.ref_domain,
          'первый визит', x.first_visit_at) from gimmi_v156_private.user_sources x where x.user_id = v),
    'Причины выбора продавца', coalesce((select jsonb_agg(jsonb_build_object('желание', x.request_id, 'причина', x.reason, 'указано', x.created_at, 'изменено', x.updated_at)
          order by x.created_at) from gimmi_v156_private.choice_reasons x where x.buyer_id = v), '[]'::jsonb),
    'Отпечатки моих фото', coalesce((select jsonb_agg(jsonb_build_object('хранилище', x.bucket, 'файл', x.path, 'отпечаток', x.hash, 'источник', x.source, 'создан', x.created_at)
          order by x.created_at) from (select * from gimi_v147_private.prints p where p.owner_id = v order by p.created_at desc limit 2000) x), '[]'::jsonb),
    'Проверки похожих фото', coalesce((select jsonb_agg(jsonb_build_object('файл', x.path, 'уровень', x.level, 'вид', x.kind, 'сходство', x.similarity, 'статус', x.status, 'дата', x.created_at)
          order by x.created_at) from (select * from gimi_v147_private.marks m where m.owner_id = v order by m.created_at desc limit 2000) x), '[]'::jsonb),
    'Просмотры моей карточки модераторами', coalesce((select jsonb_agg(x.at order by x.at)
          from (select c.at from gimmi_v156_private.card_views c where c.target_id = v order by c.at desc limit 2000) x), '[]'::jsonb),
    'Просмотренные желания', coalesce((select jsonb_agg(jsonb_build_object('желание', x.request_id, 'дата', x.seen_at) order by x.seen_at)
          from (select * from gimi_v143_private.wish_views w where w.viewer = v::text order by w.seen_at desc limit 5000) x), '[]'::jsonb),
    'Обращения к помощнику ИИ', coalesce((select jsonb_agg(x.created_at order by x.created_at)
          from (select a.created_at from public.hochu_ai_calls_v171 a where a.user_id = v order by a.created_at desc limit 2000) x), '[]'::jsonb),
    'Гарантии по сделкам', coalesce((select jsonb_agg(jsonb_build_object('сделка', x.deal_id, 'до', x.ends_on, 'изменено', x.updated_at))
          from gimmi_v151_demand.warranties x where x.buyer_id = v), '[]'::jsonb),
    'Обращения в поддержку по сделкам', coalesce((select jsonb_agg(to_jsonb(x) - 'owner_id' order by x.created_at)
          from gimi_v123_private.deal_tickets x where x.owner_id = v), '[]'::jsonb),
    'Прочие записи', v_other,
    '_files', coalesce((select jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'path', o.name, 'created_at', o.created_at,
          'size', (o.metadata ->> 'size')::bigint))
      from (select * from storage.objects o where o.owner_id = v::text order by o.created_at desc limit 500) o), '[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION public.hochu_seller_reputation_v18(p_seller_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_profile record;
  v_completed bigint := 0;
  v_review_count bigint := 0;
  v_unchecked bigint := 0;
  v_average numeric;
  v_reviews jsonb := '[]'::jsonb;
  v_distribution jsonb;
begin
  if p_seller_id is null then
    raise exception 'Seller id is required' using errcode = '22023';
  end if;
  -- Не даём использовать RPC как каталог всех учётных записей.
  if not exists (select 1 from public.offers o where o.seller_id = p_seller_id) then
    raise exception 'Public seller profile not found' using errcode = 'P0002';
  end if;
  select p.display_name, p.city, p.about, p.seller_type, p.avatar_path into v_profile from public.profiles p where p.id = p_seller_id;
  if not found then
    raise exception 'Public seller profile not found' using errcode = 'P0002';
  end if;
  select count(*) into v_completed from public.deals d where d.seller_id = p_seller_id and d.status = 'completed';

  -- CL2-SEC-04: в числе отзывов, средней и распределении — только учтённые отзывы.
  with r as (
    select sr.id, sr.rating, sr.comment, sr.created_at, gimmi_v157_private.review_counted(sr.id) as counted
    from public.seller_reviews sr join public.deals d on d.id = sr.deal_id
    where sr.seller_id = p_seller_id and d.seller_id = p_seller_id and d.status = 'completed' and sr.rating between 1 and 5)
  select count(*) filter (where counted), round(avg(rating) filter (where counted)::numeric, 1), count(*) filter (where not counted),
         jsonb_build_object('5', count(*) filter (where counted and rating = 5), '4', count(*) filter (where counted and rating = 4),
           '3', count(*) filter (where counted and rating = 3), '2', count(*) filter (where counted and rating = 2), '1', count(*) filter (where counted and rating = 1)),
         coalesce((select jsonb_agg(jsonb_build_object('rating', q.rating, 'comment', q.comment, 'created_at', q.created_at, 'counted', q.counted) order by q.created_at desc)
                   from (select x.rating, left(coalesce(x.comment, ''), 1000) as comment, x.created_at, x.counted from r x order by x.created_at desc limit 10) q), '[]'::jsonb)
    into v_review_count, v_average, v_unchecked, v_distribution, v_reviews
  from r;

  return pg_catalog.jsonb_build_object(
    'seller_id', p_seller_id,
    'display_name', v_profile.display_name,
    'city', v_profile.city,
    'about', v_profile.about,
    'seller_type', v_profile.seller_type,
    -- CL2-LAW-10: гостю фото профиля показывается, только если человек это разрешил.
    'avatar_path', case when auth.uid() is not null
        or exists (select 1 from gimmi_v157_private.publicity pb where pb.user_id = p_seller_id and pb.photo_guests)
      then v_profile.avatar_path end,
    'business_verified', exists (select 1 from public.hochu_business_verifications_v181 bv where bv.seller_id = p_seller_id and bv.status = 'verified' and v_profile.seller_type = 'business'),
    -- ГИММИ 158 (AUDIT-113, ст. 9 ЗоЗПП): у проверенной компании — наименование, ИНН и ОГРН (открытые сведения ЕГРЮЛ).
    -- У ИП реквизиты содержат персональные данные и без отдельного согласия на распространение не показываются.
    'business', (select pg_catalog.jsonb_build_object('kind', bv.kind, 'legal_name', bv.legal_name, 'inn', bv.inn, 'ogrn', bv.ogrn)
                 from public.hochu_business_verifications_v181 bv
                 where bv.seller_id = p_seller_id and bv.status = 'verified' and bv.kind = 'company' and v_profile.seller_type = 'business'),
    'completed_deals', v_completed,
    'review_count', v_review_count,
    'unchecked_review_count', v_unchecked,
    'average_rating', v_average,
    'rating_distribution', coalesce(v_distribution, '{}'::jsonb),
    'recent_reviews', v_reviews
  );
end;
$function$;

-- Политика, разд. 7: перечислены новые разделы выгрузки (редакция та же, повторного согласия не требуется).
insert into gimmi_v157_private.doc_revisions (doc, title, revision, sha256, required) values
  ('terms', 'Пользовательское соглашение', '2026-12-19', '6cebb7e0cd4feb53a1f753b7be1023f6b7d833363411cde1ef3306a1942b03f6', true),
  ('rules', 'Правила площадки', '2026-12-19', 'f105b58e1030e70f18acae2d37a5426da729d74c833581028aaa64304602f7bf', true),
  ('consent', 'Согласие на обработку персональных данных', '2026-12-17', '4be4f4e6ca309317f5103d6004ce16acbcbb5c5aabc83bf2d6c2ac177aa81034', true),
  ('privacy', 'Политика обработки персональных данных', '2026-12-19', '4daa9591c3a872ce1d6835010dda8bb376966b1b4df63cbc7ce2016c03814d95', true),
  ('publicity', 'Согласие на распространение персональных данных', '2026-12-17', '4be4f4e6ca309317f5103d6004ce16acbcbb5c5aabc83bf2d6c2ac177aa81034', false)
on conflict (doc) do update set title = excluded.title, revision = excluded.revision, sha256 = excluded.sha256,
  required = excluded.required, updated_at = now();
