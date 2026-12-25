-- ГИММИ · новый аудит, п. 551: «Вместе дешевле» — пара новому желанию ищется сверкой только этого желания.
--
-- Было: после каждой публикации gimmi_v151_stars.detect(раздел) заново считал признаки ВСЕХ открытых желаний раздела
-- (≈2 мс на желание) и сравнивал каждое с каждым (до 400 × 400 вызовов fits по ≈0,3 мс). На разделе в 5000 желаний —
-- десятки секунд на одно новое желание; то же самое каждые 20 минут по всем разделам сразу.
--
-- Стало (выбор владельца — «Сверять только новое»):
--   1) признаки желания считаются один раз и хранятся (gimmi_v151_stars.features, сверка по отпечатку полей);
--      после публикации с остальными сравнивается только новое желание (detect_one);
--   2) полная сверка — раз в сутки ночью, по одному разделу за раз (sweep), с местом остановки;
--   3) «Сообщить продавцам» — отдельное задание, первым и с повторами (сделано в 20270122010100: шаг requests.stars
--      выполняется заданием outbox:requests.after);
--   4) подбор сам останавливается через 10 секунд и продолжает со следующего прохода.
-- Правила объединения (fits/absorb, пороги, тексты уведомлений) не меняются. Прежняя detect() оставлена как есть —
-- ею можно пересчитать раздел вручную и сверить результат.

-- 1. Хранимые признаки желания. Личных столбцов нет; строка уходит вместе с желанием.
create table gimmi_v151_stars.features (
  request_id uuid primary key references public.requests(id) on delete cascade,
  src text not null,
  f gimmi_v151_stars.feat not null,
  updated_at timestamptz not null default now()
);
comment on table gimmi_v151_stars.features is
  'Признаки желания для «Вместе дешевле» (gimmi_v151_stars.feat), посчитанные один раз. src — отпечаток полей желания: изменились — пересчёт';
alter table gimmi_v151_stars.features enable row level security;
revoke all on gimmi_v151_stars.features from public, anon, authenticated;

-- 2. Ход полной сверки по разделам: когда закончена последняя, где остановилась начатая.
create table gimmi_v151_stars.sweeps (
  cat text primary key,
  started_at timestamptz,
  phase integer not null default 1,
  after_at timestamptz,
  after_id uuid,
  swept_at timestamptz,
  created integer not null default 0,
  attached integer not null default 0
);
comment on table gimmi_v151_stars.sweeps is
  'Полная сверка «Вместе дешевле» по разделам: started_at — сверка начата или отложена и ждёт продолжения (phase, after_* — место остановки), swept_at — когда закончена последняя';
alter table gimmi_v151_stars.sweeps enable row level security;
revoke all on gimmi_v151_stars.sweeps from public, anon, authenticated;

-- 3. Отпечаток полей, от которых зависят признаки (включая связь «Хочу то же»).
create function gimmi_v151_stars.feat_src(r public.requests)
returns text language sql stable security definer set search_path = '' as $function$
  select md5(row(r.title, r.category, r.city, r.quantity, r.budget, r.description, r.attributes,
                 (select l.source_request_id from gimi_same_private.links l where l.request_id = r.id))::text)
$function$;
revoke all on function gimmi_v151_stars.feat_src(public.requests) from public, anon, authenticated;

-- 4. Желания раздела, годные для объединения, — те же условия и тот же предел, что в eligible(), но признаки берутся
-- из хранилища. Недостающие и устаревшие досчитываются здесь же (не больше 1000 за вызов, свежие первыми).
-- Раздел читается один раз; отпечаток — то же выражение, что в feat_src() (здесь записано прямо, чтобы не вызывать
-- функцию на каждую строку).
create function gimmi_v151_stars.pool(p_cat text, p_must uuid default null)
returns gimmi_v151_stars.feat[] language plpgsql security definer set search_path = '' as $function$
declare
  v_limit integer := gimmi_v151_stars.setting('scan_limit', 400)::integer;
  v_all gimmi_v151_stars.feat[];
begin
  with base as materialized (
    select r.id, r.created_at, r.buyer_id, r.category, r.expires_at,
           md5(row(r.title, r.category, r.city, r.quantity, r.budget, r.description, r.attributes,
                   (select l.source_request_id from gimi_same_private.links l where l.request_id = r.id))::text) as src
      from public.requests r
     where r.status = 'open' and not r.is_hidden and r.expired_at is null and r.budget > 0
       and gimi_v117_private.norm(r.category) = p_cat
  ), fresh as (
    insert into gimmi_v151_stars.features (request_id, src, f)
    select b.id, b.src, gimmi_v151_stars.feat(r)
      from (select b.id, b.src from base b
              left join gimmi_v151_stars.features x on x.request_id = b.id
             where x.request_id is null or x.src <> b.src
             order by (b.id = p_must) desc nulls last, b.created_at desc
             limit 1000) b
      join public.requests r on r.id = b.id
    on conflict (request_id) do update set src = excluded.src, f = excluded.f, updated_at = now()
    returning request_id, f
  )
  select array(
    select h.f
      from (select b.*, case when n.request_id is not null then n.f else x.f end as f,
                   (n.request_id is not null or x.request_id is not null) as known
              from base b
              left join fresh n on n.request_id = b.id
              left join gimmi_v151_stars.features x on x.request_id = b.id and x.src = b.src) h
     where h.known  -- «f is not null» для составного значения истинно, только когда заполнены все поля
       and (h.expires_at is null or h.expires_at > now())
       and not exists (select 1 from public.deals d where d.request_id = h.id)
       and not exists (select 1 from public.hochu_suspensions s where s.user_id = h.buyer_id)
       and not exists (select 1 from hochu_deletion_private.markers k where k.user_id = h.buyer_id)
       and not exists (select 1 from gimmi_v151_stars.excluded_categories e where e.category = h.category)
       and ((h.f).deadline is null or (h.f).deadline >= current_date + 2)
     order by h.created_at desc
     limit v_limit) into v_all;
  return v_all;
end $function$;
revoke all on function gimmi_v151_stars.pool(text, uuid) from public, anon, authenticated;

-- 5. Подбор по одному разделу. Тот же порядок действий, что в detect(): сначала свободные желания — к открытым
-- группам, потом новые группы из свободных желаний (от старых к новым, ближайшие бюджеты первыми).
--   p_only  — сверить только это желание: к группам примеряется оно одно, а новую группу пробуем собрать лишь вокруг
--             тех желаний, с которыми оно совместимо (остальные сочетания уже проверены раньше);
--   p_until — до какого времени работать: дальше подбор останавливается и возвращает место остановки
--             (одна группа или одно желание-основа за вызов проверяются всегда — подбор не стоит на месте);
--   p_phase, p_after_at, p_after_id — с какого места продолжать.
-- Перед fits() стоит дешёвый отсев по тем же правилам для исходного профиля: профиль группы при добавлении желаний
-- только сужается (absorb), поэтому отсеянное желание не подошло бы и позже. Отсев отбрасывает строку, только когда
-- условие отказа истинно, — как сама fits() (неизвестное отказом не считается).
create function gimmi_v151_stars.detect_core(
  p_cat text, p_only uuid default null, p_until timestamptz default null,
  p_phase integer default 1, p_after_at timestamptz default null, p_after_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_min integer := gimmi_v151_stars.setting('min_buyers', 3)::integer;
  k numeric := gimmi_v151_stars.setting('budget_spread', 0.6);
  v_cool integer := gimmi_v151_stars.setting('cooldown_days', 7)::integer;
  v_owner uuid;
  w gimmi_v151_stars.feat;
  seed gimmi_v151_stars.feat;
  prof gimmi_v151_stars.feat;
  me gimmi_v151_stars.feat;
  s gimmi_v151_stars.stars;
  c public.hochu_crowd_campaigns_v200;
  v_all gimmi_v151_stars.feat[];
  v_ids uuid[];
  v_taken uuid[];
  v_cluster gimmi_v151_stars.feat[];
  v_buyers uuid[];
  lo numeric; hi numeric;
  v_attached integer := 0; v_created integer := 0;
  v_phase integer := coalesce(p_phase, 1);
  v_at timestamptz := p_after_at; v_id uuid := p_after_id;
  v_worked boolean := false;  -- хотя бы один шаг за вызов делается всегда: подбор не может стоять на месте
  v_sid uuid; v_cid uuid; v_title text; v_scope text; v_ends timestamptz; v_deadline date; v_desc text;
begin
  -- Кампанию создаёт служебная запись площадки (первый владелец), а не покупатель — как в detect().
  v_owner := (select o.user_id from public.hochu_owners o join auth.users u on u.id = o.user_id
               where not exists (select 1 from public.hochu_suspensions x where x.user_id = o.user_id)
               order by o.created_at, o.user_id limit 1);

  v_all := gimmi_v151_stars.pool(p_cat, p_only);
  if p_only is not null then
    select x.* into me from unnest(v_all) x where x.id = p_only;
    if me.id is null then
      -- Желание старше самых свежих scan_limit — сверяем его всё равно, если оно годится для объединения.
      select f.* into me from gimmi_v151_stars.eligible(p_cat, p_only) f;
      if me.id is null then
        return jsonb_build_object('created', 0, 'attached', 0, 'done', true, 'skipped', 'not_eligible');
      end if;
      v_all := v_all || me;
    end if;
  end if;
  if coalesce(cardinality(v_all), 0) = 0 then
    return jsonb_build_object('created', 0, 'attached', 0, 'done', true, 'empty', true);
  end if;
  v_ids := array(select x.id from unnest(v_all) x);
  v_taken := array(
    select x.request_id from gimmi_v151_stars.candidates x join gimmi_v151_stars.stars t on t.id = x.star_id
     where x.request_id = any (v_ids)
       and (t.status = 'open' or (coalesce(t.closed_reason, '') <> 'completed'
            and t.updated_at > now() - make_interval(days => v_cool)))
    union
    select m.request_id from gimmi_v151_stars.members m join gimmi_v151_stars.stars t on t.id = m.star_id
     where t.status = 'open' and m.request_id = any (v_ids));

  -- 1. Свободные совместимые желания — к уже открытым группам.
  if v_phase = 1 then
    for s in select t.* from gimmi_v151_stars.stars t
              where t.status = 'open' and (t.profile).cat = p_cat
                and (v_at is null or (t.created_at, t.id) > (v_at, v_id))
              order by t.created_at, t.id loop
      if v_worked and p_until is not null and clock_timestamp() >= p_until then
        return jsonb_build_object('created', v_created, 'attached', v_attached, 'done', false,
                                  'phase', 1, 'after_at', v_at, 'after_id', v_id);
      end if;
      v_at := s.created_at; v_id := s.id; v_worked := true;
      select * into c from public.hochu_crowd_campaigns_v200 where id = s.campaign_id;
      continue when not found or c.status <> 'open' or c.ends_at <= now();
      lo := s.budget_lo; hi := s.budget_hi; prof := s.profile;
      for w in select x.* from unnest(v_all) x
                where (p_only is null or x.id = p_only)
                  and (x.unit_budget is null or x.unit_budget <= 0) is not true
                  and ((s.profile).brand_key is not null and x.brand_key is not null and (s.profile).brand_key <> x.brand_key) is not true
                  and ((s.profile).model_key is not null and x.model_key is not null and (s.profile).model_key <> x.model_key
                       and not (((s.profile).source_id is not null and ((s.profile).source_id = x.source_id or (s.profile).source_id = x.id))
                                or (x.source_id is not null and x.source_id = (s.profile).id))) is not true
                  and ((s.profile).mem_key is not null and x.mem_key is not null and (s.profile).mem_key <> x.mem_key) is not true
                  and ((s.profile).size_key is not null and x.size_key is not null and (s.profile).size_key <> x.size_key) is not true
                  and ((s.profile).cond <> 'any' and x.cond <> 'any' and (s.profile).cond <> x.cond) is not true
                  and (not (((s.profile).city_key is not null and (s.profile).city_key = x.city_key)
                            or ((s.profile).delivery and x.delivery and (s.profile).region is not null and (s.profile).region = x.region))) is not true
                  and (greatest(s.budget_lo, k * x.unit_budget) > least(s.budget_hi, x.unit_budget)) is not true
                order by x.created_at desc, x.id desc loop
        continue when w.id = any (v_taken) or w.buyer_id = c.creator_id;
        continue when exists (select 1 from gimmi_v151_stars.candidates x where x.star_id = s.id and x.buyer_id = w.buyer_id)
                   or exists (select 1 from gimmi_v151_stars.members x where x.star_id = s.id and x.buyer_id = w.buyer_id)
                   or exists (select 1 from gimmi_v151_stars.offers x where x.star_id = s.id and x.seller_id = w.buyer_id and x.status = 'active');
        continue when not gimmi_v151_stars.fits(prof, w, lo, hi);
        insert into gimmi_v151_stars.candidates (star_id, request_id, buyer_id, notified_at) values (s.id, w.id, w.buyer_id, now())
          on conflict do nothing;
        lo := greatest(lo, k * w.unit_budget); hi := least(hi, w.unit_budget);
        prof := gimmi_v151_stars.absorb(prof, w);
        v_taken := v_taken || w.id; v_attached := v_attached + 1;
        perform gimmi_v151_stars.notify(w.buyer_id, '✨ Вместе дешевле · Можно купить вместе',
          'Другие покупатели ищут то же: «' || s.title || '». Объединитесь добровольно — продавцы смогут сделать групповое предложение со ступенями цены. Открой своё желание, чтобы присоединиться.', w.id);
      end loop;
      update gimmi_v151_stars.stars t set budget_lo = lo, budget_hi = hi, profile = prof, condition = prof.cond,
             scope = case when prof.city_key is null then 'region' else 'city' end, updated_at = now()
       where t.id = s.id and t.profile is distinct from prof;
    end loop;
    v_phase := 2; v_at := null; v_id := null;
  end if;

  -- 2. Новые группы из свободных желаний: от старых к новым, ближайшие бюджеты — первыми.
  if v_owner is null or (p_only is not null and p_only = any (v_taken)) then
    return jsonb_build_object('created', v_created, 'attached', v_attached, 'done', true, 'owner', v_owner is not null);
  end if;
  for seed in select x.* from unnest(v_all) x
               where (v_at is null or (x.created_at, x.id) > (v_at, v_id))
                 and (p_only is null or x.id = p_only or (
                       (me.unit_budget is null or me.unit_budget <= 0) is not true
                   and (x.brand_key is not null and me.brand_key is not null and x.brand_key <> me.brand_key) is not true
                   and (x.model_key is not null and me.model_key is not null and x.model_key <> me.model_key
                        and not ((x.source_id is not null and (x.source_id = me.source_id or x.source_id = me.id))
                                 or (me.source_id is not null and me.source_id = x.id))) is not true
                   and (x.mem_key is not null and me.mem_key is not null and x.mem_key <> me.mem_key) is not true
                   and (x.size_key is not null and me.size_key is not null and x.size_key <> me.size_key) is not true
                   and (x.cond <> 'any' and me.cond <> 'any' and x.cond <> me.cond) is not true
                   and (not ((x.city_key is not null and x.city_key = me.city_key)
                             or (x.delivery and me.delivery and x.region is not null and x.region = me.region))) is not true
                   and (greatest(k * x.unit_budget, k * me.unit_budget) > least(x.unit_budget, me.unit_budget)) is not true))
               order by x.created_at, x.id loop
    if v_worked and p_until is not null and clock_timestamp() >= p_until then
      return jsonb_build_object('created', v_created, 'attached', v_attached, 'done', false,
                                'phase', 2, 'after_at', v_at, 'after_id', v_id);
    end if;
    v_at := seed.created_at; v_id := seed.id; v_worked := true;
    continue when seed.id = any (v_taken) or seed.buyer_id = v_owner;
    -- Сверка одного желания: группа без него уже проверялась — пропускаем желания, с которыми оно не совместимо.
    continue when p_only is not null and seed.id <> p_only
              and not gimmi_v151_stars.fits(seed, me, k * seed.unit_budget, seed.unit_budget);
    prof := seed; lo := k * seed.unit_budget; hi := seed.unit_budget;
    v_cluster := array[seed]; v_buyers := array[seed.buyer_id];
    for w in select x.* from unnest(v_all) x
              where x.id <> seed.id
                and (x.unit_budget is null or x.unit_budget <= 0) is not true
                and (seed.brand_key is not null and x.brand_key is not null and seed.brand_key <> x.brand_key) is not true
                and (seed.model_key is not null and x.model_key is not null and seed.model_key <> x.model_key
                     and not ((seed.source_id is not null and (seed.source_id = x.source_id or seed.source_id = x.id))
                              or (x.source_id is not null and x.source_id = seed.id))) is not true
                and (seed.mem_key is not null and x.mem_key is not null and seed.mem_key <> x.mem_key) is not true
                and (seed.size_key is not null and x.size_key is not null and seed.size_key <> x.size_key) is not true
                and (seed.cond <> 'any' and x.cond <> 'any' and seed.cond <> x.cond) is not true
                and (not ((seed.city_key is not null and seed.city_key = x.city_key)
                          or (seed.delivery and x.delivery and seed.region is not null and seed.region = x.region))) is not true
                and (greatest(k * seed.unit_budget, k * x.unit_budget) > least(seed.unit_budget, x.unit_budget)) is not true
              order by abs(x.unit_budget - seed.unit_budget), x.created_at, x.id loop
      continue when w.id = any (v_taken) or w.buyer_id = any (v_buyers) or w.buyer_id = v_owner;
      continue when not gimmi_v151_stars.fits(prof, w, lo, hi);
      v_cluster := v_cluster || w; v_buyers := v_buyers || w.buyer_id;
      lo := greatest(lo, k * w.unit_budget); hi := least(hi, w.unit_budget);
      prof := gimmi_v151_stars.absorb(prof, w);
    end loop;
    continue when cardinality(v_buyers) < v_min;

    v_sid := gen_random_uuid(); v_cid := gen_random_uuid();
    v_title := gimmi_v151_stars.star_title(prof);
    v_scope := case when prof.city_key is null then 'region' else 'city' end;
    v_deadline := (select min((x).deadline) from unnest(v_cluster) x);
    v_ends := greatest(least(now() + make_interval(days => gimmi_v151_stars.setting('star_days', 14)::integer),
                             coalesce(v_deadline::timestamptz, 'infinity'::timestamptz)), now() + interval '3 days');
    v_desc := left('ГИММИ · Вместе дешевле: покупатели с похожими желаниями объединяются добровольно, чтобы продавцы сделали групповое предложение.'
      || coalesce(E'\nБренд / марка: ' || prof.brand, '') || coalesce(E'\nМодель: ' || prof.model, '')
      || case prof.cond when 'new' then E'\nСостояние: Новое' when 'used' then E'\nСостояние: Б/у' else '' end, 1000);
    -- created_at — по часам, а не по началу транзакции: группы одного прохода сохраняют порядок создания.
    insert into gimmi_v151_stars.stars (id, campaign_id, signature, profile, title, category, city, region, scope, condition, budget_lo, budget_hi, created_at)
    values (v_sid, v_cid,
      concat_ws('|', prof.cat, coalesce(prof.brand_key, ''), coalesce(prof.model_key, array_to_string(array(select t from unnest(prof.tokens) t order by t), ' ')),
                prof.cond, case when v_scope = 'region' then 'r:' || coalesce(prof.region, '') else 'c:' || coalesce(prof.city_key, '') end),
      prof, v_title, seed.category, seed.city, seed.region, v_scope, prof.cond, round(lo, 2), round(hi, 2), clock_timestamp());
    insert into public.hochu_crowd_campaigns_v200 (id, creator_id, title, category, city, description, target_size, ends_at)
    values (v_cid, v_owner, v_title, seed.category, seed.city, v_desc, 100, v_ends);
    foreach w in array v_cluster loop
      insert into gimmi_v151_stars.candidates (star_id, request_id, buyer_id, notified_at) values (v_sid, w.id, w.buyer_id, now());
      perform gimmi_v151_stars.notify(w.buyer_id, '✨ Вместе дешевле · Можно купить вместе',
        'Ещё ' || gimmi_v151_stars.word_buyers(cardinality(v_buyers) - 1) || ' ищут то же: «' || v_title
        || '». Объединитесь добровольно — продавцы смогут сделать групповое предложение со ступенями цены. Открой своё желание, чтобы присоединиться.', w.id);
      v_taken := v_taken || w.id;
    end loop;
    v_created := v_created + 1;
    exit when p_only is not null and p_only = any (v_taken);
  end loop;
  return jsonb_build_object('created', v_created, 'attached', v_attached, 'done', true, 'owner', v_owner is not null);
end $function$;
revoke all on function gimmi_v151_stars.detect_core(text, uuid, timestamptz, integer, timestamptz, uuid) from public, anon, authenticated;

-- 6. Сверка одного нового желания (шаг requests.stars после публикации). Не уложилась в отведённое время —
-- раздел помечается, и полная сверка продолжит в ближайший проход, не дожидаясь ночи.
create function gimmi_v151_stars.detect_one(p_request uuid, p_budget interval default interval '10 seconds')
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  r public.requests;
  v_cat text;
  v jsonb;
begin
  select * into r from public.requests where id = p_request;
  if not found or r.status <> 'open' or r.is_hidden then return jsonb_build_object('skipped', true); end if;
  v_cat := gimi_v117_private.norm(r.category);
  if v_cat is null then return jsonb_build_object('skipped', true); end if;
  perform pg_advisory_xact_lock(hashtextextended('gimmi_v151_stars.detect', 151));
  v := gimmi_v151_stars.detect_core(v_cat, r.id, clock_timestamp() + coalesce(p_budget, interval '10 seconds'));
  if not (v->>'done')::boolean then
    insert into gimmi_v151_stars.sweeps (cat, started_at) values (v_cat, now())
    on conflict (cat) do update set started_at = coalesce(gimmi_v151_stars.sweeps.started_at, now());
  end if;
  return v;
end $function$;
revoke all on function gimmi_v151_stars.detect_one(uuid, interval) from public, anon, authenticated;

-- 7. Ночь для полной сверки: с 0 до 6 часов по времени Екатеринбурга.
create function gimmi_v151_stars.night(p_at timestamptz default now())
returns boolean language sql stable security definer set search_path = '' as $function$
  select extract(hour from p_at at time zone 'Asia/Yekaterinburg') < 6
$function$;
revoke all on function gimmi_v151_stars.night(timestamptz) from public, anon, authenticated;

-- 8. Полная сверка: по одному разделу за раз, не дольше p_budget за проход. Начатый или отложенный раздел
-- продолжается в любое время суток с места остановки; новый круг раздел начинает только ночью и не чаще раза в 20 часов.
create function gimmi_v151_stars.sweep(p_budget interval default interval '10 seconds', p_force boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_until timestamptz := clock_timestamp() + coalesce(p_budget, interval '10 seconds');
  v_night boolean := coalesce(p_force, false) or gimmi_v151_stars.night();
  z gimmi_v151_stars.sweeps;
  v jsonb;
  v_swept integer := 0; v_created integer := 0; v_attached integer := 0; v_partial boolean := false;
begin
  perform pg_advisory_xact_lock(hashtextextended('gimmi_v151_stars.detect', 151));
  if v_night then
    insert into gimmi_v151_stars.sweeps (cat)
    select distinct gimi_v117_private.norm(r.category) from public.requests r
     where r.status = 'open' and not r.is_hidden and gimi_v117_private.norm(r.category) is not null
    on conflict do nothing;
  end if;
  loop
    select t.* into z from gimmi_v151_stars.sweeps t
     where t.started_at is not null
        or (v_night and (t.swept_at is null or t.swept_at < now() - interval '20 hours'))
     order by (t.started_at is null), t.started_at, t.swept_at nulls first, t.cat
     limit 1;
    exit when not found;
    if z.started_at is null then
      update gimmi_v151_stars.sweeps set started_at = now(), phase = 1, after_at = null, after_id = null, created = 0, attached = 0
       where cat = z.cat returning * into z;
    end if;
    v := gimmi_v151_stars.detect_core(z.cat, null, v_until, z.phase, z.after_at, z.after_id);
    v_created := v_created + (v->>'created')::integer; v_attached := v_attached + (v->>'attached')::integer;
    if (v->>'done')::boolean then
      if coalesce((v->>'empty')::boolean, false) then
        delete from gimmi_v151_stars.sweeps where cat = z.cat;  -- в разделе не осталось открытых желаний
      else
        update gimmi_v151_stars.sweeps
           set started_at = null, swept_at = now(), phase = 1, after_at = null, after_id = null,
               created = created + (v->>'created')::integer, attached = attached + (v->>'attached')::integer
         where cat = z.cat;
      end if;
      v_swept := v_swept + 1;
    else
      update gimmi_v151_stars.sweeps
         set phase = (v->>'phase')::integer, after_at = (v->>'after_at')::timestamptz, after_id = (v->>'after_id')::uuid,
             created = created + (v->>'created')::integer, attached = attached + (v->>'attached')::integer
       where cat = z.cat;
      v_partial := true;
      exit;
    end if;
    exit when clock_timestamp() >= v_until;
  end loop;
  -- Уборка: признаки закрытых желаний больше не нужны (порцией).
  delete from gimmi_v151_stars.features x
   where x.request_id in (select y.request_id from gimmi_v151_stars.features y join public.requests r on r.id = y.request_id
                           where r.status <> 'open' limit 2000);
  return jsonb_build_object('swept', v_swept, 'created', v_created, 'attached', v_attached, 'partial', v_partial, 'night', v_night);
end $function$;
revoke all on function gimmi_v151_stars.sweep(interval, boolean) from public, anon, authenticated;

-- 9. Шаг после публикации: только новое желание.
create or replace function gimmi_outbox.request_stars(n public.requests, p_ctx jsonb)
returns void language plpgsql security definer set search_path = '' as $function$
begin
  if n.status <> 'open' or n.is_hidden or coalesce((p_ctx->>'skip_stars')::boolean, false) then return; end if;
  perform gimmi_v151_stars.detect_one(n.id);
end $function$;
revoke all on function gimmi_outbox.request_stars(public.requests, jsonb) from public, anon, authenticated;

-- 10. Задача раз в 20 минут: обслуживание групп, как раньше, и очередной кусок полной сверки вместо «все разделы сразу».
create or replace function gimmi_v151_stars.tick()
returns jsonb language plpgsql security definer set search_path = '' as $function$
begin
  return gimmi_v151_stars.maintain() || gimmi_v151_stars.sweep();
end $function$;
revoke all on function gimmi_v151_stars.tick() from public, anon, authenticated;

update gimmi_ops_v151.tasks
   set description = 'Вместе дешевле: обслуживание групп и полная сверка разделов (ночью, по одному разделу, не дольше 10 секунд за проход)'
 where name = 'stars_detect_v151' and coalesce(description, '') = '';

-- 11. Признаки уже открытых желаний — заранее, чтобы первая же публикация не считала их за весь раздел.
insert into gimmi_v151_stars.features (request_id, src, f)
select r.id, gimmi_v151_stars.feat_src(r), gimmi_v151_stars.feat(r)
  from public.requests r
 where r.status = 'open' and not r.is_hidden and r.expired_at is null and r.budget > 0
 order by r.created_at desc
 limit 3000
on conflict (request_id) do nothing;
