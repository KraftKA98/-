-- ГИММИ (новый аудит, п. 560): время сообщения и предложения ставит только сервер.
-- Вставка в public.messages и public.offers принимала created_at от отправителя: в переписку перед спором вписывалась
-- «договорённость» задним числом, а несколько сообщений с подставленной датой меняли подпись «Обычно отвечает за …».
-- У желаний защита уже есть (aa_request_created_at_v157); здесь то же для сообщений, предложений, фото предложений,
-- жалоб и подписок продавца — всех таблиц, куда клиент сам пишет created_at.
--   • Присланная дата молча заменяется серверной (не ошибка): выложенный сайт её не шлёт, старые клиенты не ломаются.
--   • Менять created_at потом клиент тоже не может.
--   • Служебные роли и функции базы (security definer) пишут как раньше: импорт, перенос, внутренние вставки.
-- Функция выполняется с правами вызывающего (не security definer): ей нужно видеть, что пишет именно клиентская роль.
create or replace function gimmi_market.server_created_at()
returns trigger language plpgsql set search_path = '' as $function$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.created_at := now();
    elsif new.created_at is distinct from old.created_at then new.created_at := old.created_at;
    end if;
  end if;
  return new;
end $function$;
revoke all on function gimmi_market.server_created_at() from public, anon, authenticated;

-- Имя «a00_…» — первым среди BEFORE-триггеров: проверки частоты и сроков видят уже серверное время.
drop trigger if exists a00_server_created_at on public.messages;
create trigger a00_server_created_at before insert or update of created_at on public.messages
  for each row execute function gimmi_market.server_created_at();
drop trigger if exists a00_server_created_at on public.offers;
create trigger a00_server_created_at before insert or update of created_at on public.offers
  for each row execute function gimmi_market.server_created_at();
drop trigger if exists a00_server_created_at on public.offer_images;
create trigger a00_server_created_at before insert or update of created_at on public.offer_images
  for each row execute function gimmi_market.server_created_at();
drop trigger if exists a00_server_created_at on public.hochu_reports;
create trigger a00_server_created_at before insert or update of created_at on public.hochu_reports
  for each row execute function gimmi_market.server_created_at();
drop trigger if exists a00_server_created_at on public.seller_subscriptions;
create trigger a00_server_created_at before insert or update of created_at on public.seller_subscriptions
  for each row execute function gimmi_market.server_created_at();

-- Скорость ответа продавца не считает сообщения и предложения с невозможным временем.

CREATE OR REPLACE FUNCTION gimmi_v156_private.response_compute(p_seller uuid, OUT answers integer, OUT median_minutes integer)
 RETURNS record
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with t as (
    select m.offer_id, m.sender_id, m.created_at, r.buyer_id,
           lag(m.sender_id) over (partition by m.offer_id order by m.created_at, m.id) prev
    from public.offers o
    join public.requests r on r.id = o.request_id
    join public.messages m on m.offer_id = o.id
    where o.seller_id = p_seller and r.buyer_id <> p_seller and m.created_at > now() - interval '30 days'
      -- Новый аудит, п. 560: сообщения с невозможным временем (из будущего или раньше самого предложения) остались
      -- от времён, когда дату присылал отправитель; в расчёт скорости они не идут.
      and m.created_at <= now() and m.created_at >= o.created_at
  ), chat as (
    select t.created_at asked,
           extract(epoch from (select min(m2.created_at) from public.messages m2
                               where m2.offer_id = t.offer_id and m2.sender_id = p_seller and m2.created_at > t.created_at
                                 and m2.created_at <= now()) - t.created_at) secs
    from t where t.sender_id = t.buyer_id and t.prev is distinct from t.buyer_id
  ), firsts as (
    select distinct on (o.request_id) o.request_id, o.created_at
    from public.offers o where o.seller_id = p_seller and o.created_at > now() - interval '30 days' and o.created_at <= now()
    order by o.request_id, o.created_at
  ), notified as (
    select extract(epoch from f.created_at - n.at) secs
    from firsts f
    cross join lateral (select min(n.created_at) at from public.notifications n
                        where n.recipient_id = p_seller and n.request_id = f.request_id and n.offer_id is null
                          and n.created_at <= f.created_at) n
    where n.at is not null
  ), s as (
    select c.secs, true answered from chat c where c.secs is not null
    union all select 1e9, false from chat c where c.secs is null and c.asked < now() - interval '48 hours'
    union all select x.secs, true from notified x
  )
  select (count(*) filter (where s.answered))::int,
         case when count(*) > 0 then (percentile_disc(0.5) within group (order by s.secs) / 60)::bigint end::int
  from s
$function$;

-- То же в оценке доверия (раздел «Скорость ответа»).
CREATE OR REPLACE FUNCTION gimmi_v151_trust.compute(p_seller uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c_fast constant interval := interval '30 minutes';   -- сделка закрыта быстрее — вес снижен
  c_fresh constant interval := interval '24 hours';    -- аккаунт покупателя создан незадолго до сделки — вес снижен
  c_buyer_cap constant numeric := 1.5;                 -- предельный вклад одного покупателя в «сделки»
  c_min_signals constant integer := 3;                 -- меньше — «Недостаточно данных»
  v_user record; v_type text; v_phone boolean; v_email boolean; v_inn boolean; v_business boolean;
  v_age_days integer; v_age_pts numeric;
  v_deals_raw integer := 0; v_buyers integer := 0; v_buyers_sig integer := 0; v_rev_weight numeric := 0; v_eff numeric := 0; v_reduced integer := 0;
  v_rev_buyers integer := 0; v_rev_avg numeric; v_rev_bayes numeric; v_rev_raw integer := 0;
  v_turns integer := 0; v_turn_buyers integer := 0; v_median numeric; v_resp_pts numeric;
  v_photo_checked integer := 0; v_photo_foreign integer := 0; v_share numeric;
  v_reports integer := 0; v_suspended boolean; v_broken integer := 0; v_broken_pts integer := 0;
  v_factors jsonb := '[]'::jsonb; v_warnings jsonb := '[]'::jsonb;
  v_earned numeric := 0; v_possible numeric := 0; v_signals integer := 0; v_penalty numeric := 0;
  v_score integer; v_level text; v_label text; v_explain text;
  f_pts numeric;
begin
  select u.created_at, u.phone, u.phone_confirmed_at, u.email, u.email_confirmed_at into v_user from auth.users u where u.id = p_seller;
  if not found then return null; end if;
  select p.seller_type into v_type from public.profiles p where p.id = p_seller;
  v_business := coalesce(v_type, '') = 'business';
  v_phone := v_user.phone_confirmed_at is not null and coalesce(v_user.phone, '') <> '';
  v_email := v_user.email_confirmed_at is not null and coalesce(v_user.email, '') <> '';
  v_inn := exists (select 1 from public.hochu_business_verifications_v181 bv
                   where bv.seller_id = p_seller and bv.status = 'verified' and public.hochu_inn_valid_v182(bv.inn));
  v_suspended := exists (select 1 from public.hochu_suspensions s where s.user_id = p_seller);

  /* Сделки: только завершённые, по уникальным покупателям. Повторные сделки одной пары затухают (1, ½, ¼ …),
     вклад одного покупателя ограничен; быстрые, «свежие» и взаимные сделки учитываются с пониженным весом.
     Покупатели с приостановленным аккаунтом не учитываются. */
  with d as (
    select dl.id, dl.buyer_id,
           row_number() over (partition by dl.buyer_id order by dl.completed_at nulls last, dl.id) rn,
           (case when dl.selected_at is not null and dl.completed_at is not null and dl.completed_at - dl.selected_at < c_fast then 0.3 else 1 end)
           * (case when bu.created_at > coalesce(dl.selected_at, dl.completed_at, now()) - c_fresh then 0.5 else 1 end)
           * (case when exists (select 1 from public.deals x where x.seller_id = dl.buyer_id and x.buyer_id = p_seller and x.status = 'completed') then 0.5 else 1 end) w
    from public.deals dl
    join auth.users bu on bu.id = dl.buyer_id
    where dl.seller_id = p_seller and dl.status = 'completed' and dl.buyer_id <> p_seller
      and not exists (select 1 from public.hochu_suspensions s where s.user_id = dl.buyer_id)
  ), b as (
    select buyer_id, least(c_buyer_cap, sum(power(0.5, rn - 1) * w)) bw, count(*) n, count(*) filter (where w < 1) red
    from d group by buyer_id
  )
  select coalesce((select count(*) from d), 0), count(*), count(*) filter (where bw >= 0.5), coalesce(sum(bw), 0), coalesce(sum(red), 0)
    into v_deals_raw, v_buyers, v_buyers_sig, v_eff, v_reduced
  from b;

  /* Отзывы: только по завершённым сделкам этого продавца, автор отзыва — покупатель этой сделки.
     Один покупатель — один голос (среднее его оценок), вес голоса = вес его сделок (не больше 1).
     Итог сглажен к 4,0 (как будто есть 2 средних отзыва), чтобы 1–2 оценки не решали всё. */
  with r as (
    select sr.buyer_id, avg(sr.rating)::numeric rating, count(*) n
    from public.seller_reviews sr
    join public.deals dl on dl.id = sr.deal_id
    where sr.seller_id = p_seller and dl.seller_id = p_seller and dl.status = 'completed'
      and sr.buyer_id = dl.buyer_id and sr.rating between 1 and 5 and sr.hidden_at is null
      and not exists (select 1 from public.hochu_suspensions s where s.user_id = sr.buyer_id)
    group by sr.buyer_id
  ), w as (
    select r.buyer_id, r.rating, r.n,
      least(1, coalesce((
        select sum(power(0.5, x.rn - 1) * x.w) from (
          select row_number() over (order by dl.completed_at nulls last, dl.id) rn,
                 (case when dl.selected_at is not null and dl.completed_at is not null and dl.completed_at - dl.selected_at < c_fast then 0.3 else 1 end)
                 * (case when bu.created_at > coalesce(dl.selected_at, dl.completed_at, now()) - c_fresh then 0.5 else 1 end) w
          from public.deals dl join auth.users bu on bu.id = dl.buyer_id
          where dl.seller_id = p_seller and dl.buyer_id = r.buyer_id and dl.status = 'completed') x), 0)) bw
    from r
  )
  select count(*), round(avg(rating), 1), sum(n), coalesce(sum(bw), 0),
         case when count(*) > 0 then (sum(bw * rating) + 2 * 4.0) / (sum(bw) + 2) end
    into v_rev_buyers, v_rev_avg, v_rev_raw, v_rev_weight, v_rev_bayes
  from w;

  /* Скорость ответа: медиана времени от сообщения покупателя (начала его «хода» в переписке по предложению)
     до следующего сообщения продавца, за 180 дней. Не больше 5 последних ходов на покупателя.
     Ход без ответа старше 48 часов считается очень долгим; моложе — ещё не учитывается. */
  with t as (
    select m.offer_id, m.sender_id, m.created_at, r.buyer_id,
           lag(m.sender_id) over (partition by m.offer_id order by m.created_at, m.id) prev
    from public.offers o
    join public.requests r on r.id = o.request_id
    join public.messages m on m.offer_id = o.id
    where o.seller_id = p_seller and m.created_at > now() - interval '180 days'
      -- Новый аудит, п. 560: сообщения с невозможным временем (из будущего или раньше самого предложения) не считаются.
      and m.created_at <= now() and m.created_at >= o.created_at
  ), turns as (
    select t.buyer_id, t.created_at asked,
           (select min(m2.created_at) from public.messages m2 where m2.offer_id = t.offer_id and m2.sender_id = p_seller and m2.created_at > t.created_at
              and m2.created_at <= now()) answered
    from t where t.sender_id = t.buyer_id and t.prev is distinct from t.buyer_id and t.buyer_id <> p_seller
  ), ranked as (
    select buyer_id, coalesce(extract(epoch from answered - asked), 1e9) secs,
           row_number() over (partition by buyer_id order by asked desc) rn
    from turns where answered is not null or asked < now() - interval '48 hours'
  )
  select count(*), count(distinct buyer_id), percentile_disc(0.5) within group (order by secs)
    into v_turns, v_turn_buyers, v_median
  from ranked where rn <= 5;

  /* Подлинность фото: доля проверенных фото предложений без отметок «копия чужого фото» / «из объявлений». */
  select count(*),
         count(*) filter (where exists (select 1 from gimi_v147_private.marks m
            where m.bucket = 'hochu-offer-images' and m.path = i.path and m.status in ('new', 'confirmed') and not m.silent
              and (m.level in ('dup', 'ads') or (m.level = 'web' and m.kind = 'ad'))))
    into v_photo_checked, v_photo_foreign
  from public.offer_images i
  join public.offers o on o.id = i.offer_id
  where o.seller_id = p_seller
    and exists (select 1 from gimi_v147_private.prints p where p.bucket = 'hochu-offer-images' and p.path = i.path);

  /* Нарушения: только подтверждённые модератором жалобы на мошенничество/запрещённое за год, по разным заявителям. */
  select count(distinct hr.reporter_id) into v_reports
  from public.hochu_reports hr
  where hr.target_type = 'seller' and hr.target_id = p_seller and hr.status = 'resolved'
    and hr.reason in ('fraud', 'prohibited') and coalesce(hr.reviewed_at, hr.created_at) > now() - interval '365 days';

  /* ---------- Факторы ---------- */
  -- Проверки (показываются всегда, к сигналам истории не относятся)
  v_possible := v_possible + 10; v_earned := v_earned + case when v_phone then 10 else 0 end;
  v_factors := v_factors || jsonb_build_object('key', 'phone', 'group', 'verify', 'label', 'Телефон', 'ok', v_phone, 'weight', 10,
    'points', case when v_phone then 10 else 0 end, 'counted', true,
    'value', case when v_phone then 'Подтверждён по SMS' else 'Не подтверждён' end,
    'hint', case when v_phone then 'Номер не публикуется — виден только факт проверки.' else 'Подтверди телефон в профиле: это +10 к оценке.' end);
  v_possible := v_possible + 5; v_earned := v_earned + case when v_email then 5 else 0 end;
  v_factors := v_factors || jsonb_build_object('key', 'email', 'group', 'verify', 'label', 'Почта', 'ok', v_email, 'weight', 5,
    'points', case when v_email then 5 else 0 end, 'counted', true,
    'value', case when v_email then 'Подтверждена' else 'Не подтверждена' end,
    'hint', case when v_email then 'Адрес не публикуется.' else 'Подтверди почту по ссылке из письма: это +5 к оценке.' end);
  if v_business or v_inn then
    v_possible := v_possible + 15; v_earned := v_earned + case when v_inn then 15 else 0 end;
  end if;
  v_factors := v_factors || jsonb_build_object('key', 'inn', 'group', 'verify', 'label', 'ИНН и реквизиты', 'ok', case when v_inn then true when v_business then false else null end,
    'weight', 15, 'points', case when v_inn then 15 else 0 end, 'counted', v_business or v_inn,
    'value', case when v_inn then 'Проверены модератором' when v_business then 'Не проверены' else 'Не требуется частному продавцу' end,
    'hint', case when v_inn then 'ИНН сверен с реестром; номер не показывается.' when v_business then 'Отправь ИНН и ОГРН на проверку в кабинете продавца: +15 к оценке.' else 'Частные продавцы ничего не теряют без этой проверки.' end);

  -- Возраст аккаунта
  v_age_days := greatest(0, extract(day from now() - v_user.created_at)::integer);
  v_age_pts := case when v_age_days >= 365 then 10 when v_age_days >= 180 then 7 when v_age_days >= 90 then 5 when v_age_days >= 30 then 2.5 else 0 end;
  v_possible := v_possible + 10; v_earned := v_earned + v_age_pts;
  if v_age_days >= 90 then v_signals := v_signals + 1; end if;
  v_factors := v_factors || jsonb_build_object('key', 'age', 'group', 'history', 'label', 'Возраст аккаунта', 'ok', v_age_days >= 90, 'weight', 10, 'points', v_age_pts, 'counted', true,
    'value', case when v_age_days < 1 then 'Меньше суток' when v_age_days < 30 then v_age_days || ' дн.' when v_age_days < 365 then (v_age_days / 30) || ' мес.' else (v_age_days / 365) || ' г.' end,
    'hint', case when v_age_days >= 365 then 'Аккаунт давно на ГИММИ.' else 'Растёт само со временем: полный вклад — через год.' end);

  -- Завершённые сделки
  f_pts := round(25 * least(1, v_eff / 8), 1);
  v_possible := v_possible + 25; v_earned := v_earned + f_pts;
  -- Сигнал истории — покупатель с весом сделок не меньше 0,5 (накрученные сделки сигналом не считаются).
  v_signals := v_signals + least(2, v_buyers_sig);
  v_factors := v_factors || jsonb_build_object('key', 'deals', 'group', 'history', 'label', 'Завершённые сделки', 'ok', case when v_buyers > 0 then true else null end,
    'weight', 25, 'points', f_pts, 'counted', true,
    'value', case when v_deals_raw = 0 then 'Пока нет' else 'Сделок: ' || v_deals_raw || ' · покупателей: ' || v_buyers end,
    'effective', round(v_eff, 1), 'reduced', v_reduced,
    'hint', case when v_deals_raw = 0 then 'Сделки появятся после первых продаж. Новичков это не наказывает: до 3 сигналов истории оценка не ставится.'
                 else 'Считаются разные покупатели: повторные сделки одной пары затухают, быстрые (меньше 30 мин после выбора) и сделки с только что созданными аккаунтами весят меньше.'
                   || case when v_reduced > 0 then ' Со сниженным весом: ' || v_reduced || '.' else '' end end);

  -- Отзывы
  if v_rev_buyers > 0 then
    f_pts := round(20 * (v_rev_bayes - 1) / 4, 1);
    v_possible := v_possible + 20; v_earned := v_earned + f_pts;
    if v_rev_weight >= 0.5 then v_signals := v_signals + 1; end if;
  else f_pts := 0; end if;
  v_factors := v_factors || jsonb_build_object('key', 'reviews', 'group', 'history', 'label', 'Отзывы покупателей',
    'ok', case when v_rev_buyers = 0 then null else v_rev_bayes >= 4 end, 'weight', 20, 'points', f_pts, 'counted', v_rev_buyers > 0,
    'value', case when v_rev_buyers = 0 then 'Нет данных' else replace(v_rev_avg::text, '.', ',') || ' из 5 · ' || v_rev_buyers || ' покуп.' end,
    'hint', case when v_rev_buyers = 0 then 'Отзыв можно оставить только после завершённой сделки — без сделки он не учитывается.'
                 else 'Один покупатель — один голос; итог сглажен, чтобы одна оценка не решала всё.' end);

  -- Скорость ответа
  if v_turns >= 5 and v_turn_buyers >= 2 then
    v_resp_pts := case when v_median <= 3600 then 10 when v_median <= 3 * 3600 then 8 when v_median <= 12 * 3600 then 6 when v_median <= 24 * 3600 then 4 when v_median <= 72 * 3600 then 2 else 0 end;
    v_possible := v_possible + 10; v_earned := v_earned + v_resp_pts; v_signals := v_signals + 1;
  end if;
  v_factors := v_factors || jsonb_build_object('key', 'response', 'group', 'history', 'label', 'Скорость ответа',
    'ok', case when v_resp_pts is null then null else v_resp_pts >= 6 end, 'weight', 10, 'points', coalesce(v_resp_pts, 0), 'counted', v_resp_pts is not null,
    'value', case when v_resp_pts is null then 'Нет данных'
                  when v_median < 3600 then 'Обычно в течение часа'
                  when v_median < 86400 then 'Обычно за ' || ceil(v_median / 3600)::integer || ' ч'
                  when v_median < 1e9 then 'Обычно за ' || ceil(v_median / 86400)::integer || ' дн.'
                  else 'Часто без ответа' end,
    'hint', case when v_resp_pts is null then 'Нужно хотя бы 5 сообщений покупателей от двух разных людей за полгода.'
                 else 'Медиана времени от сообщения покупателя до ответа продавца в переписке за 180 дней.' end);

  -- Подлинность фото
  if v_photo_checked >= 3 then
    v_share := (v_photo_checked - v_photo_foreign)::numeric / v_photo_checked;
    f_pts := round(10 * v_share, 1);
    v_possible := v_possible + 10; v_earned := v_earned + f_pts; v_signals := v_signals + 1;
    if v_share < 0.5 then
      v_warnings := v_warnings || jsonb_build_object('key', 'photos', 'text', 'Больше половины проверенных фото найдены у других продавцов или в объявлениях.');
    end if;
  else f_pts := 0; end if;
  v_factors := v_factors || jsonb_build_object('key', 'photos', 'group', 'history', 'label', 'Свои фото',
    'ok', case when v_share is null then null else v_share >= 0.8 end, 'weight', 10, 'points', f_pts, 'counted', v_share is not null,
    'value', case when v_share is null then 'Нет данных' else round(v_share * 100) || '% из ' || v_photo_checked end,
    'hint', case when v_share is null then 'Проверяется автоматически, когда в предложениях наберётся 3 фото.'
                 when v_share >= 0.8 then 'Фото не найдены у других продавцов и в объявлениях.'
                 else 'Снимай товар сам: копии чужих фото снижают оценку.' end);

  -- Нарушения
  if v_reports > 0 then
    v_penalty := least(45, 15 * v_reports);
    v_warnings := v_warnings || jsonb_build_object('key', 'reports', 'text', 'Подтверждённые модератором жалобы за год: ' || v_reports || '.');
  end if;
  if v_suspended then
    v_warnings := v_warnings || jsonb_build_object('key', 'suspended', 'text', 'Аккаунт приостановлен модератором.');
  end if;
  v_factors := v_factors || jsonb_build_object('key', 'violations', 'group', 'risk', 'label', 'Нарушения',
    'ok', not v_suspended and v_reports = 0, 'weight', 0, 'points', -v_penalty, 'counted', true,
    'value', case when v_suspended then 'Аккаунт приостановлен' when v_reports > 0 then 'Подтверждено: ' || v_reports else 'Не подтверждались' end,
    'hint', 'Учитываются только жалобы на мошенничество и запрещённые товары, которые подтвердил модератор. Неподтверждённые жалобы не влияют.');

  -- Срывы сделок по вине продавца (164.3.79, п. 289): за год, по разным покупателям; один срыв оценку не меняет.
  select count(distinct dl.buyer_id) into v_broken from public.deals dl
   where dl.seller_id = p_seller and dl.buyer_id <> p_seller and gimmi_reviews.broken_by_seller(dl.id, interval '365 days');
  if v_broken >= 2 and v_broken::numeric / (v_broken + v_buyers) >= 0.2 then
    v_broken_pts := least(20, round(40 * v_broken::numeric / (v_broken + v_buyers)));
    v_penalty := v_penalty + v_broken_pts;
  end if;
  v_factors := v_factors || jsonb_build_object('key', 'broken', 'group', 'risk', 'label', 'Срывы сделок',
    'ok', case when v_broken_pts > 0 then false when v_broken > 0 or v_buyers = 0 then null else true end, 'weight', 0, 'points', -v_broken_pts, 'counted', true,
    'value', case when v_broken = 0 then 'Не было' else 'Отменено продавцом: ' || v_broken || ' из ' || (v_broken + v_buyers) end,
    'hint', 'Сделки, которые за год отменил сам продавец или спор по которым решён в пользу покупателя. Считаются разные покупатели; один срыв оценку не меняет.');

  /* ---------- Уровень ---------- */
  if v_signals >= c_min_signals and v_possible > 0 then
    v_score := greatest(0, least(100, round(100 * v_earned / v_possible - v_penalty)))::integer;
  end if;
  if jsonb_array_length(v_warnings) > 0 then
    v_level := 'warning'; v_label := 'Есть предупреждения';
    v_explain := 'Есть подтверждённые сигналы риска — прочитай пояснения ниже перед сделкой.';
  elsif v_score is null then
    v_level := 'insufficient'; v_label := 'Недостаточно данных';
    v_explain := 'История пока короткая (' || v_signals || ' из ' || c_min_signals || ' сигналов), поэтому оценка не ставится. Это не плохой знак — проверки ниже уже видны.';
  elsif v_score >= 80 then
    v_level := 'high'; v_label := 'Высокое доверие'; v_explain := 'Подтверждённые данные и устойчивая история сделок.';
  elsif v_score >= 60 then
    v_level := 'good'; v_label := 'Хорошее доверие'; v_explain := 'Основные проверки пройдены, история сделок положительная.';
  else
    v_level := 'basic'; v_label := 'Базовое доверие'; v_explain := 'История есть, но сигналов пока немного — смотри факторы ниже.';
  end if;

  return jsonb_build_object('seller_id', p_seller, 'level', v_level, 'label', v_label, 'score', v_score, 'explain', v_explain,
    'signals', v_signals, 'signals_needed', c_min_signals, 'factors', v_factors, 'warnings', v_warnings, 'computed_at', now());
end $function$;

-- Разовый просмотр: сообщения и предложения с датой из будущего или раньше своего «родителя».
-- Сами записи не трогаем (это переписка людей). Продавцам с такими записями скорость ответа и оценка доверия
-- пересчитываются уже без них, владелец получает уведомление со счётом.
do $$
declare v_msgs integer; v_offers integer; v_sellers uuid[];
begin
  select count(*) into v_msgs from public.messages m join public.offers o on o.id = m.offer_id
   where m.created_at > now() + interval '5 minutes' or m.created_at < o.created_at;
  select count(*) into v_offers from public.offers o join public.requests r on r.id = o.request_id
   where o.created_at > now() + interval '5 minutes' or o.created_at < r.created_at;
  if v_msgs + v_offers = 0 then return; end if;
  select array_agg(distinct x.seller_id) into v_sellers from (
    select o.seller_id from public.messages m join public.offers o on o.id = m.offer_id
     where m.created_at > now() + interval '5 minutes' or m.created_at < o.created_at
    union select o.seller_id from public.offers o join public.requests r on r.id = o.request_id
     where o.created_at > now() + interval '5 minutes' or o.created_at < r.created_at) x;
  delete from gimmi_v156_private.response_cache c where c.seller_id = any (v_sellers);
  update gimmi_v151_trust.cache c set dirty = true where c.seller_id = any (v_sellers);
  raise warning 'ГИММИ, п. 560: записи с невозможным временем — сообщений %, предложений %, продавцов %', v_msgs, v_offers, cardinality(v_sellers);
  perform gimmi_alerts.tell('Найдены записи с подставленной датой',
    'Сообщений: ' || v_msgs || ', предложений: ' || v_offers || ', продавцов: ' || cardinality(v_sellers)
    || '. Теперь время ставит сервер. Скорость ответа этим продавцам пересчитана без таких записей; в спорах сверяй переписку с этой оговоркой.');
end $$;
