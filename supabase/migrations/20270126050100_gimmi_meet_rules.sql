-- ГИММИ 164 (новый аудит, пп. 589, 479, 480): правила встреч «Идём вместе».
-- п. 589: чёрный список (участник — автор — организатор) при предложении условий, интересе, записи и резерве; общий предел
--   20 действий в минуту и 100 в час на человека; о той же встрече обновляется прежнее непрочитанное уведомление
--   («Предложений: 3»); три отзыва подряд — новое предложение по этой встрече через сутки. «Встреча отменена»,
--   «Не состоится», «Не собралась» и «Забронировано» всегда приходят новой записью.
-- п. 479: бесплатная встреча — перенос времени и новый адрес не снимают людей. Время: место остаётся, у человека вопрос
--   «Ты идёшь?» (confirmations.asked_from — время, на которое он соглашался), ответ — действие stay («Иду») или decline.
--   Адрес: только сообщение. Слова об авансе — лишь там, где аванс был (paid_words). Встречи с авансом — как раньше.
-- п. 480: освободившееся место предлагают по очереди резерва: каждому 12 часов (с 23 до 9 по его часам время не идёт), но не
--   дольше срока сбора (confirmations.offered_until). Промолчал — зовём следующего, человек остаётся в резерве; звать некого —
--   место открыто всем. Мест столько же, сколько приглашений. Очередь двигают действия людей и задача gimmi-meet-queue.
-- Уже выложенный сайт: у перенёсшейся встречи человек видит «Ты участвуешь» и «Отказаться» (вопроса с кнопками нет — он в
-- уведомлении словами); новые отказы — «Слишком много действий…», «Взаимодействие…», «Ты три раза подряд…» — он показывает
-- всплывающей строкой. Если место открыто всем, а в резерве остались промолчавшие, старая страница новому человеку
-- предлагает резерв, сервер отвечает «Места ещё есть — резерв не нужен»; после обновления сайта этого нет.

alter table gimi_meet_private.confirmations add column if not exists offered_until timestamptz, add column if not exists asked_from timestamptz;
comment on column gimi_meet_private.confirmations.offered_until is 'п. 480: место предложено человеку из резерва до этого времени; прошло — предложено следующему';
comment on column gimi_meet_private.confirmations.asked_from is 'п. 479: встречу перенесли, ответа ещё нет; здесь время, на которое человек соглашался';

-- ---------- Время словами ----------
-- Часовой пояс человека из настроек уведомлений; не задан — Москва.
create or replace function gimi_meet_private.zone(p_user uuid)
returns text language sql stable security definer set search_path = '' as $function$
  select coalesce((select p.tz from gimmi_push.prefs p where p.user_id = p_user), 'Europe/Moscow')
$function$;
revoke all on function gimi_meet_private.zone(uuid) from public, anon, authenticated;

-- «сб, 26 декабря, 18:00 (МСК+2)». Незнакомый пояс — по Москве (как gimmi_market.date_text).
create or replace function gimi_meet_private.when_text(p_at timestamptz, p_tz text)
returns text language plpgsql stable set search_path = '' as $function$
declare v_words text := gimmi_market.date_text(p_at, p_tz); v_local timestamp := p_at at time zone 'Europe/Moscow';
begin
  if v_words !~ 'по Москве$' then v_local := p_at at time zone p_tz; end if;
  return (array['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'])[extract(isodow from v_local)::integer] || ', ' || v_words;
end $function$;
revoke all on function gimi_meet_private.when_text(timestamptz, text) from public, anon, authenticated;

-- п. 479: про аванс — только если его кто-то вносил.
create or replace function gimi_meet_private.paid_words(p_meet uuid)
returns text language sql stable security definer set search_path = '' as $function$
  select case when exists (select 1 from gimi_meet_private.payments p where p.meet_id = p_meet and p.status in ('paid', 'refund_pending', 'refunded'))
    then ' Авансы возвращаются полностью.' else '' end
$function$;
revoke all on function gimi_meet_private.paid_words(uuid) from public, anon, authenticated;

-- ---------- Уведомления ----------
-- p_merge: null — всегда новая запись; 'quiet' — непрочитанная запись с тем же заголовком о той же встрече обновляется (телефон
-- не беспокоим); 'again' — прежняя непрочитанная заменяется новой, она уходит и на телефон.
drop function if exists gimi_meet_private.say(uuid, text, text, uuid);
create or replace function gimi_meet_private.say(p_user uuid, p_title text, p_body text, p_meet uuid default null, p_merge text default null, p_kind text default null)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_kind text := coalesce(p_kind, case when p_title = 'Освободилось место' then 'seat' else 'meet' end);
begin
  if p_user is null then return; end if;
  begin
    if p_merge = 'quiet' then
      update public.notifications n set title = left(p_title, 120), body = left(p_body, 500), created_at = now()
       where n.id = (select x.id from public.notifications x
                      where x.recipient_id = p_user and x.read_at is null and x.kind = v_kind and x.ref = p_meet
                        and (x.title = left(p_title, 120) or v_kind <> 'meet')
                      order by x.created_at desc limit 1);
      if found then return; end if;
    elsif p_merge = 'again' then
      delete from public.notifications n where n.recipient_id = p_user and n.read_at is null and n.kind = v_kind and n.ref = p_meet
        and (n.title = left(p_title, 120) or v_kind <> 'meet');
    end if;
    insert into public.notifications (recipient_id, title, body, kind, ref) values (p_user, left(p_title, 120), left(p_body, 500), v_kind, p_meet);
  exception when others then
    perform gimmi_outbox.notice_later(p_user, p_title, p_body, null, null, sqlerrm, jsonb_build_object('kind', v_kind, 'ref', p_meet)); -- уведомление не должно срывать действие
  end;
end $function$;
revoke all on function gimi_meet_private.say(uuid, text, text, uuid, text, text) from public, anon, authenticated;

drop function if exists gimi_meet_private.tell(uuid, uuid, text, text, text);
create or replace function gimi_meet_private.tell(p_meet uuid, p_except uuid, p_audience text, p_title text, p_body text, p_merge text default null)
returns void language plpgsql security definer set search_path = '' as $function$
declare r record; m gimi_meet_private.meets;
begin
  select * into m from gimi_meet_private.meets where id = p_meet;
  if not found then return; end if;
  for r in
    select distinct u.user_id from (
      select m.author_id as user_id
      union all select i.user_id from gimi_meet_private.interests i where i.meet_id = p_meet and p_audience = 'interested'
      union all select c.user_id from gimi_meet_private.confirmations c where c.meet_id = p_meet and (p_audience = 'interested' or (c.terms_version = m.terms_version and c.state = 'confirmed'))
    ) u where u.user_id is distinct from p_except
  loop
    perform gimi_meet_private.say(r.user_id, p_title, p_body, p_meet, p_merge);
  end loop;
end $function$;
revoke all on function gimi_meet_private.tell(uuid, uuid, text, text, text, text) from public, anon, authenticated;

-- п. 479: перенос времени. У кого есть место и нет ответа — вопрос с двумя кнопками (kind 'moved'), остальным — просто новость.
create or replace function gimi_meet_private.tell_moved(p_meet uuid, p_except uuid, p_words text, p_merge text)
returns void language plpgsql security definer set search_path = '' as $function$
declare r record;
begin
  for r in
    select u.user_id, bool_or(u.asked) as asked from (
      select m.author_id as user_id, false as asked from gimi_meet_private.meets m where m.id = p_meet
      union all select i.user_id, false from gimi_meet_private.interests i where i.meet_id = p_meet
      union all select c.user_id, c.asked_from is not null and c.state = 'confirmed' and c.terms_version = m.terms_version
        from gimi_meet_private.confirmations c join gimi_meet_private.meets m on m.id = c.meet_id where c.meet_id = p_meet
    ) u where u.user_id is distinct from p_except group by u.user_id
  loop
    if r.asked then
      perform gimi_meet_private.say(r.user_id, 'Встречу перенесли — ты идёшь?', p_words || ' Место пока за тобой.', p_meet, p_merge, 'moved');
    else
      update public.notifications n set read_at = now() where n.recipient_id = r.user_id and n.read_at is null and n.kind = 'moved' and n.ref = p_meet; -- время вернули прежнее: вопроса больше нет
      perform gimi_meet_private.say(r.user_id, 'Встречу перенесли', p_words, p_meet, p_merge);
    end if;
  end loop;
end $function$;

-- Человек ответил: вопрос о переносе и приглашение из резерва больше ничего не ждут.
create or replace function gimi_meet_private.answered(p_meet uuid, p_user uuid)
returns void language sql security definer set search_path = '' as $function$
  update public.notifications n set read_at = now() where n.recipient_id = p_user and n.read_at is null and n.kind in ('moved', 'seat') and n.ref = p_meet
$function$;
revoke all on function gimi_meet_private.answered(uuid, uuid) from public, anon, authenticated;
revoke all on function gimi_meet_private.tell_moved(uuid, uuid, text, text) from public, anon, authenticated;

-- ---------- Очередь резерва ----------
-- До какого времени место ждёт человека: 12 часов без ночи (с 23 до 9 по его часам), но не дольше срока сбора.
create or replace function gimi_meet_private.seat_until(p_user uuid, p_deadline timestamptz, p_from timestamptz default now())
returns timestamptz language plpgsql stable security definer set search_path = '' as $function$
declare v_tz text := gimi_meet_private.zone(p_user); t timestamp; v_left interval := interval '12 hours'; v_day interval;
begin
  begin t := p_from at time zone v_tz; exception when others then v_tz := 'Europe/Moscow'; t := p_from at time zone v_tz; end;
  if t::time < time '09:00' then t := date_trunc('day', t) + interval '9 hours';
  elsif t::time >= time '23:00' then t := date_trunc('day', t) + interval '33 hours'; end if;
  v_day := date_trunc('day', t) + interval '23 hours' - t;
  if v_day < v_left then t := date_trunc('day', t) + interval '33 hours' + (v_left - v_day); else t := t + v_left; end if;
  return least(t at time zone v_tz, p_deadline);
end $function$;
revoke all on function gimi_meet_private.seat_until(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- Сколько свободных мест ждут приглашённых. Приглашённый, который уже оплачивает место, посчитан среди занятых (taken).
create or replace function gimi_meet_private.held(p_meet uuid, p_except uuid)
returns integer language sql stable security definer set search_path = '' as $function$
  select count(*)::integer from gimi_meet_private.confirmations c join gimi_meet_private.meets m on m.id = c.meet_id
   where c.meet_id = p_meet and c.state = 'reserve' and c.terms_version = m.terms_version and c.offered_until > now() and c.user_id is distinct from p_except
     and not exists (select 1 from gimi_meet_private.payments p where p.meet_id = p_meet and p.user_id = c.user_id and p.status = 'pending' and p.hold_until > now())
$function$;
revoke all on function gimi_meet_private.held(uuid, uuid) from public, anon, authenticated;

-- Раздать свободные места резерву. Строку встречи блокирует вызывающий.
create or replace function gimi_meet_private.queue(p_meet uuid)
returns integer language plpgsql security definer set search_path = '' as $function$
declare m gimi_meet_private.meets; pr gimi_meet_private.proposals; v_free integer; v_user uuid; v_until timestamptz; n integer := 0;
begin
  select * into m from gimi_meet_private.meets where id = p_meet;
  if m.status is null or m.status not in ('terms_set', 'group_ready', 'booked') then return 0; end if;
  if not exists (select 1 from gimi_meet_private.confirmations c where c.meet_id = m.id and c.state = 'reserve' and c.terms_version = m.terms_version) then return 0; end if;
  select * into pr from gimi_meet_private.proposals where id = m.chosen_proposal_id;
  if pr.id is null or pr.confirm_deadline <= now() or pr.confirm_deadline >= pr.starts_at then return 0; end if;
  v_free := m.needed - gimi_meet_private.taken(m.id, null);
  if v_free <= 0 then
    -- Мест снова нет: промолчавших в прошлый раз при следующем свободном месте позовём опять.
    update gimi_meet_private.confirmations set offered_until = null where meet_id = m.id and state = 'reserve' and offered_until <= now();
    return 0;
  end if;
  while v_free > gimi_meet_private.held(m.id, null) loop
    select c.user_id into v_user from gimi_meet_private.confirmations c
     where c.meet_id = m.id and c.terms_version = m.terms_version and c.state = 'reserve' and c.offered_until is null
       and not hochu_workspace_private.blocked(c.user_id, m.author_id) and not hochu_workspace_private.blocked(c.user_id, pr.proposer_id)
       and not exists (select 1 from gimi_meet_private.age_blocks b where b.user_id = c.user_id)
     order by c.created_at, c.user_id limit 1;
    exit when not found;
    v_until := gimi_meet_private.seat_until(v_user, pr.confirm_deadline);
    update gimi_meet_private.confirmations set offered_until = v_until where meet_id = m.id and user_id = v_user;
    perform gimi_meet_private.say(v_user, 'Освободилось место', '«' || m.title || '»: место за тобой до ' || gimi_meet_private.when_text(v_until, gimi_meet_private.zone(v_user))
      || ', потом предложим следующему.', m.id, 'again', 'seat');
    n := n + 1;
  end loop;
  return n;
end $function$;
revoke all on function gimi_meet_private.queue(uuid) from public, anon, authenticated;

-- Встречи, где есть кого позвать: одна (при открытии карточки) или все (фоновая задача). Занятые другим действием пропускаем.
create or replace function gimi_meet_private.queue_due(p_meet uuid)
returns integer language plpgsql security definer set search_path = '' as $function$
declare r record; n integer := 0;
begin
  for r in
    select m.id from gimi_meet_private.meets m
     where (p_meet is null or m.id = p_meet) and m.status in ('terms_set', 'group_ready', 'booked')
       and exists (select 1 from gimi_meet_private.confirmations c where c.meet_id = m.id and c.state = 'reserve' and c.terms_version = m.terms_version and c.offered_until is null)
       and m.needed - gimi_meet_private.taken(m.id, null) > gimi_meet_private.held(m.id, null)
     order by m.id for update of m skip locked
  loop
    n := n + gimi_meet_private.queue(r.id);
  end loop;
  return n;
end $function$;
create or replace function gimi_meet_private.queue_due()
returns integer language sql security definer set search_path = '' as $function$ select gimi_meet_private.queue_due(null::uuid) $function$;
revoke all on function gimi_meet_private.queue_due(uuid) from public, anon, authenticated;
revoke all on function gimi_meet_private.queue_due() from public, anon, authenticated;

-- ---------- Действия ----------
CREATE OR REPLACE FUNCTION public.gimi_meet_v101(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_id uuid; m gimi_meet_private.meets; pr gimi_meet_private.proposals; mine gimi_meet_private.confirmations; pay gimi_meet_private.payments;
  n_confirmed integer; n_reserve integer; free integer; v_dep numeric; v_mode text;
  v_title text; v_city text; v_format text; v_needed integer; v_budget numeric; v_starts timestamptz; v_deadline timestamptz;
  v_address text; v_price numeric; v_note text; v_changed boolean; v_reason text; v_on boolean; v_was_seated boolean;
  v_key uuid; v_once jsonb; v_free boolean; v_moved boolean; v_words text; v_push boolean; n_held integer; v_tz text; n integer; v_at timestamptz;
begin
  if v_uid is null then raise exception 'Войди, чтобы продолжить' using errcode = '42501'; end if;
  if not coalesce(public.hochu_account_active_v10(), false) then raise exception 'Аккаунт ограничен' using errcode = '42501'; end if;
  perform gimi_meet_private.close_due();
  -- Новый аудит, п. 589: общий предел действий во встречах на человека.
  perform gimi_launch_private.consume(v_uid, 'meet', 60, 20);
  perform gimi_launch_private.consume(v_uid, 'meet', 3600, 100);

  if p_action = 'create' then
    v_title := btrim(coalesce(p_data->>'title', '')); v_city := btrim(coalesce(p_data->>'city', '')); v_format := coalesce(nullif(p_data->>'format', ''), 'other');
    v_needed := (p_data->>'needed')::integer; v_budget := nullif(p_data->>'budget', '')::numeric;
    if char_length(v_title) < 4 or char_length(v_title) > 120 then raise exception 'Название: от 4 до 120 символов' using errcode = '22023'; end if;
    if char_length(v_city) < 2 then raise exception 'Укажи город' using errcode = '22023'; end if;
    if v_needed is null or v_needed < 2 or v_needed > 200 then raise exception 'Число участников: от 2 до 200' using errcode = '22023'; end if;
    if v_budget is not null and (v_budget < 0 or v_budget > 1000000) then raise exception 'Проверь бюджет на человека' using errcode = '22023'; end if;
    -- Новый аудит, п. 525: счёт открытых встреч и создание — под замком на человека (12 одновременных запросов раньше создавали
    -- 12 встреч при пределе 5); повтор с тем же номером отправки возвращает уже созданную встречу.
    perform pg_advisory_xact_lock(hashtextextended('gimi_meet:' || v_uid::text, 525));
    v_key := nullif(p_data->>'client_key', '')::uuid;
    v_once := gimmi_once.find('meet:create', v_key);
    if v_once is not null then return gimi_meet_private.card((v_once->'r'->>'id')::uuid, v_uid, true); end if;
    if (select count(*) from gimi_meet_private.meets where author_id = v_uid and status in ('gathering', 'terms_set', 'group_ready', 'booked')) >= 5 then
      raise exception 'Одновременно можно вести до 5 желаний' using errcode = '54000';
    end if;
    insert into gimi_meet_private.meets (author_id, title, format, city, time_hint, budget_per_person, needed, description)
    values (v_uid, v_title, v_format, v_city, left(btrim(coalesce(p_data->>'time_hint', '')), 120), v_budget, v_needed, left(btrim(coalesce(p_data->>'description', '')), 1500))
    returning id into v_id;
    insert into gimi_meet_private.interests (meet_id, user_id) values (v_id, v_uid);
    perform gimmi_once.keep('meet:create', v_key, jsonb_build_object('id', v_id));
    return gimi_meet_private.card(v_id, v_uid, true);
  end if;

  v_id := (p_data->>'id')::uuid;
  if v_id is null then raise exception 'Не указано желание' using errcode = '22023'; end if;
  -- Блокировка строки желания выстраивает все изменения по нему в очередь: удержания, оплаты и отказы
  -- по одному желанию выполняются строго по одному, поэтому последнее место нельзя занять дважды.
  select * into m from gimi_meet_private.meets where id = v_id for update;
  if not found then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
  if m.chosen_proposal_id is not null then select * into pr from gimi_meet_private.proposals where id = m.chosen_proposal_id; end if;
  -- п. 589: чёрный список действует и здесь — между участником, автором и организатором. Отказаться, отозвать и снять отметку
  -- можно всегда.
  if (p_action in ('propose', 'pay_start', 'confirm', 'reserve') or (p_action = 'interest' and coalesce((p_data->>'on')::boolean, true)))
     and (hochu_workspace_private.blocked(v_uid, m.author_id) or (pr.id is not null and hochu_workspace_private.blocked(v_uid, pr.proposer_id))) then
    raise exception 'Взаимодействие с этим пользователем ограничено' using errcode = '42501';
  end if;
  -- п. 480: сначала раздаём свободные места резерву — тогда и ответ этому человеку считается по свежей очереди.
  perform gimi_meet_private.queue(m.id);
  select * into mine from gimi_meet_private.confirmations where meet_id = m.id and user_id = v_uid;
  select * into pay from gimi_meet_private.payments where meet_id = m.id and user_id = v_uid and status in ('pending', 'paid') order by created_at desc limit 1;

  if p_action = 'interest' then
    v_on := coalesce((p_data->>'on')::boolean, true);
    if v_on then
      if m.status not in ('gathering', 'terms_set', 'group_ready') then raise exception 'Сбор участников уже закрыт' using errcode = '55000'; end if;
      insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, v_uid) on conflict do nothing;
    else
      if m.author_id = v_uid then raise exception 'Автор не может выйти из своего желания — его можно отменить' using errcode = '55000'; end if;
      if pay.id is not null or (mine.user_id is not null and mine.terms_version = m.terms_version) then
        raise exception 'Сначала откажись от участия' using errcode = '55000';
      end if;
      delete from gimi_meet_private.confirmations where meet_id = m.id and user_id = v_uid;
      delete from gimi_meet_private.interests where meet_id = m.id and user_id = v_uid;
    end if;

  elsif p_action = 'propose' then
    if m.status not in ('gathering', 'terms_set') then raise exception 'Условия уже выбраны или сбор закрыт' using errcode = '55000'; end if;
    v_starts := (p_data->>'starts_at')::timestamptz; v_deadline := (p_data->>'confirm_deadline')::timestamptz;
    v_address := btrim(coalesce(p_data->>'address', '')); v_price := (p_data->>'price')::numeric; v_note := left(btrim(coalesce(p_data->>'note', '')), 500);
    if v_starts is null or v_starts <= now() then raise exception 'Дата и время встречи должны быть в будущем' using errcode = '22023'; end if;
    if v_deadline is null or v_deadline <= now() or v_deadline >= v_starts then raise exception 'Срок сбора — в будущем и раньше начала встречи' using errcode = '22023'; end if;
    if char_length(v_address) < 4 then raise exception 'Укажи адрес' using errcode = '22023'; end if;
    if v_price is null or v_price < 0 or v_price > 1000000 then raise exception 'Проверь цену с человека' using errcode = '22023'; end if;
    if exists (select 1 from gimi_meet_private.proposals where meet_id = m.id and proposer_id = v_uid and status in ('offered', 'accepted')) then
      raise exception 'У тебя уже есть предложение по этому желанию — измени его или отзови' using errcode = '23505';
    end if;
    if (select count(*) from gimi_meet_private.proposals where meet_id = m.id and status in ('offered', 'accepted')) >= 10 then
      raise exception 'По этому желанию уже достаточно предложений' using errcode = '54000';
    end if;
    -- п. 589: три отзыва подряд — новое предложение по этой встрече через сутки после последнего.
    select count(*) filter (where x.status = 'withdrawn'), max(x.updated_at) into n, v_at
      from (select p.status, p.updated_at from gimi_meet_private.proposals p where p.meet_id = m.id and p.proposer_id = v_uid order by p.created_at desc, p.id limit 3) x;
    if n = 3 and v_at > now() - interval '1 day' then
      raise exception 'Ты три раза подряд отозвал предложение. Новое можно отправить после %', gimi_meet_private.when_text(v_at + interval '1 day', coalesce(p_data->>'tz', gimi_meet_private.zone(v_uid))) using errcode = '54000';
    end if;
    insert into gimi_meet_private.proposals (meet_id, proposer_id, starts_at, address, price_per_person, confirm_deadline, note)
    values (m.id, v_uid, v_starts, v_address, v_price, v_deadline, v_note) returning * into pr;
    if v_uid = m.author_id then
      update gimi_meet_private.proposals set status = 'offered', updated_at = now() where meet_id = m.id and status = 'accepted';
      update gimi_meet_private.proposals set status = 'accepted', updated_at = now() where id = pr.id;
      update gimi_meet_private.meets set chosen_proposal_id = pr.id, terms_version = terms_version + 1, status = 'terms_set', updated_at = now() where id = m.id;
      update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where meet_id = m.id and status = 'pending';
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия выбраны — можно участвовать', '«' || m.title || '»: автор назначил время, место и цену. Открой встречу, чтобы занять место.', 'quiet');
    else
      -- п. 589: по одной встрече — одно непрочитанное уведомление, в нём растёт число.
      select count(*) into n from gimi_meet_private.proposals p where p.meet_id = m.id and p.status = 'offered';
      perform gimi_meet_private.say(m.author_id, 'Новое предложение условий', case when n > 1
        then 'Встреча «' || m.title || '». Предложений: ' || n || '. Выбери подходящий вариант.'
        else 'По встрече «' || m.title || '» предложили время, место и цену. Выбери подходящий вариант.' end, m.id, 'quiet');
    end if;

  elsif p_action = 'accept' then
    if m.author_id <> v_uid then raise exception 'Выбрать условия может только автор' using errcode = '42501'; end if;
    if m.status not in ('gathering', 'terms_set', 'group_ready') then raise exception 'Сейчас условия выбрать нельзя' using errcode = '55000'; end if;
    select * into pr from gimi_meet_private.proposals where id = (p_data->>'proposal_id')::uuid and meet_id = m.id;
    if not found or pr.status not in ('offered', 'accepted') then raise exception 'Предложение недоступно' using errcode = 'P0002'; end if;
    if pr.confirm_deadline <= now() then raise exception 'Срок сбора в этом предложении уже прошёл' using errcode = '55000'; end if;
    if pr.confirm_deadline >= pr.starts_at then raise exception 'В этом предложении срок сбора не раньше начала встречи. Попроси организатора предложить условия заново' using errcode = '55000'; end if;
    if m.chosen_proposal_id is distinct from pr.id then
      update gimi_meet_private.proposals set status = 'offered', updated_at = now() where meet_id = m.id and status = 'accepted';
      update gimi_meet_private.proposals set status = 'accepted', updated_at = now() where id = pr.id;
      update gimi_meet_private.meets set chosen_proposal_id = pr.id, terms_version = terms_version + 1, status = 'terms_set', updated_at = now() where id = m.id;
      update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where meet_id = m.id and status = 'pending';
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия выбраны — можно участвовать', '«' || m.title || '»: выбраны время, место и цена. Открой встречу, чтобы занять место.'
        || case when gimi_meet_private.paid_words(m.id) = '' then '' else ' Кто уже внёс аванс — посмотри новые условия: их можно принять или отказаться с полным возвратом.' end, 'quiet');
    end if;

  elsif p_action = 'change_terms' then
    if pr.id is null or pr.proposer_id <> v_uid then raise exception 'Изменить условия может только организатор' using errcode = '42501'; end if;
    if m.status not in ('terms_set', 'group_ready', 'booked') then raise exception 'Сейчас условия изменить нельзя' using errcode = '55000'; end if;
    v_starts := coalesce((p_data->>'starts_at')::timestamptz, pr.starts_at); v_deadline := coalesce((p_data->>'confirm_deadline')::timestamptz, pr.confirm_deadline);
    v_address := coalesce(nullif(btrim(p_data->>'address'), ''), pr.address); v_price := coalesce((p_data->>'price')::numeric, pr.price_per_person);
    v_note := case when p_data ? 'note' then left(btrim(coalesce(p_data->>'note', '')), 500) else pr.note end;
    if v_starts <= now() then raise exception 'Дата и время встречи должны быть в будущем' using errcode = '22023'; end if;
    if v_deadline <= now() or v_deadline >= v_starts then raise exception 'Срок сбора — в будущем и раньше начала встречи' using errcode = '22023'; end if;
    if char_length(v_address) < 4 or v_price < 0 or v_price > 1000000 then raise exception 'Проверь адрес и цену' using errcode = '22023'; end if;
    v_changed := v_starts <> pr.starts_at or v_address <> pr.address or v_price <> pr.price_per_person;
    update gimi_meet_private.proposals set starts_at = v_starts, address = v_address, price_per_person = v_price, confirm_deadline = v_deadline, note = v_note, updated_at = now() where id = pr.id;
    v_moved := v_starts <> pr.starts_at;
    -- Новый аудит, п. 479: бесплатная встреча (аванса нет ни по прежней, ни по новой цене, платежей не было) — места остаются
    -- за людьми. Перенесли время — у каждого вопрос «Ты идёшь?»; уточнили адрес — просто сообщаем.
    v_free := gimi_meet_private.deposit(pr.price_per_person) = 0 and gimi_meet_private.deposit(v_price) = 0
      and not exists (select 1 from gimi_meet_private.payments p where p.meet_id = m.id and p.status in ('pending', 'paid'));
    if v_changed and v_free then
      v_tz := coalesce(p_data->>'tz', gimi_meet_private.zone(v_uid));
      update gimi_meet_private.meets set status = case when v_moved and status = 'booked' then 'group_ready' else status end, updated_at = now() where id = m.id;
      if v_moved then
        -- Вернули время, на которое человек уже согласился, — вопрос снимается.
        update gimi_meet_private.confirmations c set asked_from = nullif(coalesce(c.asked_from, pr.starts_at), v_starts)
         where c.meet_id = m.id and c.terms_version = m.terms_version and c.state = 'confirmed' and c.user_id <> v_uid;
        v_words := '«' || m.title || '»: было ' || regexp_replace(gimi_meet_private.when_text(pr.starts_at, v_tz), ' (по Москве|\(МСК[^)]*\))$', '')
          || ', стало ' || gimi_meet_private.when_text(v_starts, v_tz) || '.' || case when v_address <> pr.address then ' Адрес: ' || left(v_address, 120) || '.' else '' end;
        -- О переносе — и на телефон, но не чаще трёх раз в час по одной встрече; дальше обновляется прежняя запись.
        begin
          perform gimi_launch_private.consume(v_uid, 'meet_moved:' || m.id, 3600, 3);
          v_push := true;
        exception when raise_exception then v_push := false;
        end;
        perform gimi_meet_private.tell_moved(m.id, v_uid, v_words, case when v_push then 'again' else 'quiet' end);
      else
        perform gimi_meet_private.tell(m.id, v_uid, 'interested', case when v_address <> pr.address then 'Уточнили адрес встречи' else 'Уточнили условия встречи' end,
          '«' || m.title || '»: ' || case when v_address <> pr.address then 'теперь адрес — ' || left(v_address, 200) else 'цена с человека — ' || round(v_price) || ' ₽' end
          || '. Время прежнее, занятые места сохраняются — отвечать не нужно.', 'quiet');
      end if;
    elsif v_changed then
      -- Существенные условия изменились: оплаченные места не переносятся молча. Каждый оплативший сам
      -- принимает новые условия или отказывается с полным возвратом; незавершённые оплаты снимаются.
      update gimi_meet_private.meets set terms_version = terms_version + 1, status = 'terms_set', updated_at = now() where id = m.id;
      update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where meet_id = m.id and status = 'pending';
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия изменились — нужно твоё решение', '«' || m.title || '»: организатор изменил время, адрес или цену. '
        || case when gimi_meet_private.paid_words(m.id) = '' then 'Прежние места сняты: открой встречу и займи место снова, если новые условия подходят.'
           else 'Если аванс уже внесён, открой встречу: новые условия можно принять или отказаться с полным возвратом.' end, 'quiet');
    end if;

  elsif p_action = 'withdraw' then
    select * into pr from gimi_meet_private.proposals where id = (p_data->>'proposal_id')::uuid and meet_id = m.id and proposer_id = v_uid;
    if not found or pr.status not in ('offered', 'accepted') then raise exception 'Предложение недоступно' using errcode = 'P0002'; end if;
    if m.status in ('done', 'cancelled', 'expired') then raise exception 'Желание уже закрыто' using errcode = '55000'; end if;
    update gimi_meet_private.proposals set status = 'withdrawn', updated_at = now() where id = pr.id;
    if m.chosen_proposal_id = pr.id then
      update gimi_meet_private.meets set chosen_proposal_id = null, terms_version = terms_version + 1, status = 'gathering', updated_at = now() where id = m.id;
      perform gimi_meet_private.refund_all(m.id, 'Организатор отозвал условия встречи.');
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия отозваны', '«' || m.title || '»: организатор отозвал условия.' || gimi_meet_private.paid_words(m.id) || ' Автор выберет другой вариант.', 'quiet');
    else
      -- п. 589: прежнее уведомление автора говорит, сколько предложений осталось; не осталось — оно больше ничего не ждёт.
      select count(*) into n from gimi_meet_private.proposals p where p.meet_id = m.id and p.status = 'offered';
      update public.notifications x set read_at = case when n = 0 then now() end,
             body = case when n = 0 then x.body else 'Встреча «' || m.title || '». Предложений: ' || n || '. Выбери подходящий вариант.' end
       where x.recipient_id = m.author_id and x.kind = 'meet' and x.ref = m.id and x.title = 'Новое предложение условий' and x.read_at is null;
    end if;

  elsif p_action in ('pay_start', 'confirm', 'reserve') then
    if m.status not in ('terms_set', 'group_ready', 'booked') or pr.id is null then raise exception 'Условия ещё не выбраны' using errcode = '55000'; end if;
    if pr.confirm_deadline <= now() then raise exception 'Срок сбора истёк' using errcode = '55000'; end if;
    if pr.confirm_deadline >= pr.starts_at then raise exception 'Срок сбора совпадает с началом встречи. Организатор должен исправить условия — до этого занять место нельзя' using errcode = '55000'; end if;
    if mine.user_id is not null and mine.terms_version = m.terms_version and mine.state = 'confirmed' then
      return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'confirmed');
    end if;
    if pay.id is not null and pay.status = 'paid' then raise exception 'Аванс уже внесён: прими новые условия или откажись с возвратом' using errcode = '55000'; end if;
    if pay.id is not null and pay.status = 'pending' and p_action = 'pay_start' then
      -- Удержание уже есть: возвращаем его же, второй платёж не создаётся.
      return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'hold');
    end if;
    if exists (select 1 from gimi_meet_private.age_blocks b where b.user_id = v_uid) then
      raise exception 'Участие во встречах доступно только с 18 лет' using errcode = '42501';
    end if;
    if coalesce((p_data->>'adult')::boolean, false) is not true then raise exception 'Подтверди, что тебе исполнилось 18 лет' using errcode = '22023'; end if;
    if coalesce((p_data->>'rules')::boolean, false) is not true then raise exception 'Прими правила участия' using errcode = '22023'; end if;
    if coalesce(p_data->>'rules_version', '') is distinct from gimi_meet_private.setting('rules_version') then
      raise exception 'Правила участия обновились — прочитай и прими новую редакцию' using errcode = '22023';
    end if;
    insert into gimi_meet_private.consents (user_id, meet_id, action, rules_version, adult_confirmed)
    values (v_uid, m.id, p_action, gimi_meet_private.setting('rules_version'), true);
    v_dep := gimi_meet_private.deposit(pr.price_per_person);
    v_mode := gimi_meet_private.setting('pay_mode');
    select count(*) filter (where state = 'confirmed'), count(*) filter (where state = 'reserve') into n_confirmed, n_reserve
    from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version;
    free := m.needed - gimi_meet_private.taken(m.id, v_uid);
    -- Новый аудит, п. 480: место, предложенное человеку из резерва, ждёт его до срока; остальные места открыты всем.
    n_held := gimi_meet_private.held(m.id, v_uid);
    if mine.user_id is not null and mine.terms_version = m.terms_version and mine.state = 'reserve' then
      if p_action = 'reserve' or free <= n_held then return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'reserve'); end if;
    elsif free <= n_held or p_action = 'reserve' then
      if p_action = 'reserve' or coalesce((p_data->>'reserve')::boolean, false) then
        if free > n_held then raise exception 'Места ещё есть — резерв не нужен' using errcode = '55000'; end if;
        -- Резерв бесплатный: оплата потребуется, только когда освободится место.
        insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) values (m.id, v_uid, m.terms_version, 'reserve')
        on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'reserve', created_at = now(), offered_until = null, asked_from = null;
        insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, v_uid) on conflict do nothing;
        return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'reserve');
      end if;
      return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'full');
    end if;
    if v_dep > 0 then
      if p_action = 'confirm' then raise exception 'Место теперь занимается авансом — обнови страницу' using errcode = '55000'; end if;
      if v_mode is distinct from 'test' then raise exception 'Оплата аванса пока не подключена' using errcode = '55000'; end if;
      -- Удерживаем место на время оплаты. Оплаченным оно станет только после уведомления провайдера.
      insert into gimi_meet_private.payments (meet_id, user_id, meet_title, terms_version, price, amount, provider, provider_payment_id, hold_until)
      values (m.id, v_uid, m.title, m.terms_version, pr.price_per_person, v_dep, 'test', 'test_' || gen_random_uuid()::text,
              least(now() + make_interval(mins => coalesce(gimi_meet_private.setting('hold_minutes')::integer, 10)), pr.confirm_deadline));
      insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, v_uid) on conflict do nothing;
      return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'hold');
    end if;
    -- Бесплатная встреча: аванса нет, место занимается сразу.
    insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) values (m.id, v_uid, m.terms_version, 'confirmed')
    on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'confirmed', created_at = now(), offered_until = null, asked_from = null;
    insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, v_uid) on conflict do nothing;
    perform gimi_meet_private.queue(m.id);
    perform gimi_meet_private.answered(m.id, v_uid);
    if n_confirmed + 1 >= m.needed and m.status = 'terms_set' then
      update gimi_meet_private.meets set status = 'group_ready', updated_at = now() where id = m.id;
      perform gimi_meet_private.tell(m.id, null, 'confirmed', 'Группа собрана', '«' || m.title || '»: нужное число участников подтвердило участие. Бронь организатор отметит отдельно.', 'quiet');
    end if;
    return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'confirmed');

  elsif p_action = 'pay_cancel' then
    -- Отказ от оплаты освобождает удержанное место.
    update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where meet_id = m.id and user_id = v_uid and status = 'pending';
    perform gimi_meet_private.queue(m.id);

  elsif p_action = 'stay' then
    -- Новый аудит, п. 479: «Иду» после переноса бесплатной встречи.
    if m.status not in ('terms_set', 'group_ready', 'booked') then raise exception 'Встреча уже закрыта' using errcode = '55000'; end if;
    if mine.user_id is null or mine.terms_version <> m.terms_version or mine.state <> 'confirmed' then raise exception 'У тебя нет занятого места' using errcode = 'P0002'; end if;
    update gimi_meet_private.confirmations set asked_from = null where meet_id = m.id and user_id = v_uid;
    perform gimi_meet_private.answered(m.id, v_uid);

  elsif p_action = 'reconfirm' then
    -- Оплативший прежние условия принимает новые: место остаётся за ним, аванс засчитывается.
    if pay.id is null or pay.status <> 'paid' or pay.terms_version = m.terms_version then raise exception 'Нечего подтверждать' using errcode = '55000'; end if;
    if m.status not in ('terms_set', 'group_ready', 'booked') or pr.id is null then raise exception 'Условия ещё не выбраны' using errcode = '55000'; end if;
    if pr.confirm_deadline <= now() then raise exception 'Срок сбора истёк' using errcode = '55000'; end if;
    if pr.confirm_deadline >= pr.starts_at then raise exception 'Срок сбора совпадает с началом встречи. Организатор должен исправить условия — до этого занять место нельзя' using errcode = '55000'; end if;
    update gimi_meet_private.payments set terms_version = m.terms_version, price = pr.price_per_person, updated_at = now() where id = pay.id;
    insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) values (m.id, v_uid, m.terms_version, 'confirmed')
    on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'confirmed', created_at = now(), offered_until = null, asked_from = null;
    select count(*) into n_confirmed from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version and state = 'confirmed';
    if n_confirmed >= m.needed and m.status = 'terms_set' then
      update gimi_meet_private.meets set status = 'group_ready', updated_at = now() where id = m.id;
      perform gimi_meet_private.tell(m.id, null, 'confirmed', 'Группа собрана', '«' || m.title || '»: нужное число участников подтвердило участие. Бронь организатор отметит отдельно.', 'quiet');
    end if;
    return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'confirmed');

  elsif p_action = 'decline' then
    if m.status in ('done', 'cancelled', 'expired') then raise exception 'Желание уже закрыто' using errcode = '55000'; end if;
    if pay.id is null and mine.user_id is null then raise exception 'У тебя нет занятого места' using errcode = 'P0002'; end if;
    v_was_seated := (mine.user_id is not null and mine.terms_version = m.terms_version and mine.state = 'confirmed')
                    or (pay.id is not null and pay.status = 'paid');
    if pay.id is not null and pay.status = 'pending' then
      update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where id = pay.id;
    elsif pay.id is not null and pay.status = 'paid' then
      -- Условия изменились после оплаты — возврат полный всегда. Иначе полный возврат до срока сбора.
      if pay.terms_version = m.terms_version and pr.id is not null and pr.confirm_deadline <= now() then
        raise exception 'Срок сбора прошёл: отказ с возвратом аванса уже недоступен. Напиши организатору' using errcode = '55000';
      end if;
      perform gimi_meet_private.refund(pay.id, case when pay.terms_version <> m.terms_version then 'Отказ после изменения условий.' else 'Отказ от участия до срока сбора.' end);
    end if;
    delete from gimi_meet_private.confirmations where meet_id = m.id and user_id = v_uid;
    if v_was_seated then
      -- После срока сбора группа уже собрана: один отказ не закрывает встречу остальным.
      if m.status = 'group_ready' and pr.confirm_deadline > now() and (select count(*) from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version and state = 'confirmed') < m.needed then
        update gimi_meet_private.meets set status = 'terms_set', updated_at = now() where id = m.id;
      end if;
      -- п. 589: о той же встрече обновляется прежнее непрочитанное уведомление.
      select count(*) into n_confirmed from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version and state = 'confirmed';
      v_words := '«' || m.title || '»: освободилось место. Сейчас занято ' || n_confirmed || ' из ' || m.needed || '.';
      perform gimi_meet_private.say(nullif(m.author_id, v_uid), 'Участник отказался', v_words, m.id, 'quiet');
      if pr.id is not null and pr.proposer_id <> m.author_id then
        perform gimi_meet_private.say(nullif(pr.proposer_id, v_uid), 'Участник отказался', v_words, m.id, 'quiet');
      end if;
    end if;
    perform gimi_meet_private.answered(m.id, v_uid);
    -- п. 480: освободилось место или приглашённый вышел из резерва — сразу зовём следующего.
    perform gimi_meet_private.queue(m.id);

  elsif p_action = 'rename' then
    if m.author_id <> v_uid then raise exception 'Изменить название может только автор' using errcode = '42501'; end if;
    if m.status in ('done', 'cancelled', 'expired') then raise exception 'Желание уже закрыто' using errcode = '55000'; end if;
    v_title := btrim(coalesce(p_data->>'title', ''));
    if char_length(v_title) < 4 or char_length(v_title) > 120 then raise exception 'Название: от 4 до 120 символов' using errcode = '22023'; end if;
    update gimi_meet_private.meets set title = v_title, updated_at = now() where id = m.id;

  elsif p_action = 'mark_booked' then
    if not (v_uid = m.author_id or (pr.id is not null and v_uid = pr.proposer_id)) then raise exception 'Отметить бронь может автор или организатор' using errcode = '42501'; end if;
    if m.status <> 'group_ready' then raise exception 'Бронь отмечается, когда группа собрана' using errcode = '55000'; end if;
    update gimi_meet_private.meets set status = 'booked', updated_at = now() where id = m.id;
    perform gimi_meet_private.tell(m.id, v_uid, 'confirmed', 'Забронировано', '«' || m.title || '»: организатор подтвердил бронь. До встречи!');

  elsif p_action = 'no_booking' then
    -- Площадка не подтвердила бронь: встреча закрывается, авансы возвращаются полностью.
    if not (v_uid = m.author_id or (pr.id is not null and v_uid = pr.proposer_id)) then raise exception 'Сообщить об этом может автор или организатор' using errcode = '42501'; end if;
    if m.status not in ('terms_set', 'group_ready') then raise exception 'Сейчас это действие недоступно' using errcode = '55000'; end if;
    update gimi_meet_private.meets set status = 'cancelled', closed_reason = 'Площадка не подтвердила бронь', updated_at = now() where id = m.id;
    perform gimi_meet_private.refund_all(m.id, 'Площадка не подтвердила бронь.');
    perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Встреча не состоится', '«' || m.title || '»: площадка не подтвердила бронь.' || gimi_meet_private.paid_words(m.id));

  elsif p_action = 'mark_done' then
    if m.author_id <> v_uid then raise exception 'Отметить встречу может только автор' using errcode = '42501'; end if;
    if m.status not in ('group_ready', 'booked') or pr.id is null or pr.starts_at > now() then raise exception 'Отметить можно после начала встречи' using errcode = '55000'; end if;
    update gimi_meet_private.meets set status = 'done', updated_at = now() where id = m.id;
    perform gimi_meet_private.ask_outcome(m.id);

  elsif p_action = 'cancel' then
    if m.author_id <> v_uid then raise exception 'Отменить желание может только автор' using errcode = '42501'; end if;
    if m.status in ('done', 'cancelled', 'expired') then raise exception 'Желание уже закрыто' using errcode = '55000'; end if;
    v_reason := left(btrim(coalesce(p_data->>'reason', '')), 300);
    update gimi_meet_private.meets set status = 'cancelled', closed_reason = case when v_reason = '' then 'Автор отменил встречу' else v_reason end, updated_at = now() where id = m.id;
    perform gimi_meet_private.refund_all(m.id, 'Автор отменил встречу.');
    perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Встреча отменена', '«' || m.title || '»: автор отменил встречу.' || gimi_meet_private.paid_words(m.id) || case when v_reason = '' then '' else ' Причина: ' || v_reason end);

  elsif p_action = 'repeat' then
    if m.author_id <> v_uid then raise exception 'Собраться снова может автор' using errcode = '42501'; end if;
    if m.status <> 'done' then raise exception 'Собраться снова можно после состоявшейся встречи' using errcode = '55000'; end if;
    -- Новый аудит, п. 525: на одну прошлую встречу — одна новая. Пока она открыта, повтор «Собраться снова» возвращает её же,
    -- и участников зовут один раз. Проверка и создание — под тем же замком на человека, что и у создания.
    perform pg_advisory_xact_lock(hashtextextended('gimi_meet:' || v_uid::text, 525));
    select id into v_id from gimi_meet_private.meets where repeat_of = m.id and author_id = v_uid and status in ('gathering', 'terms_set', 'group_ready', 'booked') order by created_at limit 1;
    if found then return gimi_meet_private.card(v_id, v_uid, true); end if;
    if (select count(*) from gimi_meet_private.meets where author_id = v_uid and status in ('gathering', 'terms_set', 'group_ready', 'booked')) >= 5 then
      raise exception 'Одновременно можно вести до 5 желаний' using errcode = '54000';
    end if;
    insert into gimi_meet_private.meets (author_id, title, format, city, time_hint, budget_per_person, needed, description, repeat_of)
    values (v_uid, m.title, m.format, m.city, m.time_hint, m.budget_per_person, m.needed, m.description, m.id) returning id into v_id;
    insert into gimi_meet_private.interests (meet_id, user_id) values (v_id, v_uid);
    perform gimi_meet_private.tell(m.id, v_uid, 'confirmed', 'Собираемся снова', '«' || m.title || '»: автор зовёт собраться ещё раз. Открой раздел «Идём вместе» и отметь интерес.');
    return gimi_meet_private.card(v_id, v_uid, true);

  else
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;

  return gimi_meet_private.card(m.id, v_uid, true);
end $function$;

CREATE OR REPLACE FUNCTION public.gimi_meet_get_v101(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  perform gimi_meet_private.close_due();
  perform gimi_meet_private.queue_due(p_id);
  result := gimi_meet_private.card(p_id, auth.uid(), true);
  if result is null then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
  return result;
end $function$;

-- ---------- Карточка ----------
CREATE OR REPLACE FUNCTION gimi_meet_private.card(p_meet uuid, p_viewer uuid, p_full boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m gimi_meet_private.meets; t gimi_meet_private.proposals; mine gimi_meet_private.confirmations; pay gimi_meet_private.payments;
  n_interested integer; n_confirmed integer; n_reserve integer; n_holding integer; rank integer; free integer; n_held integer; v_dep numeric; v_state text;
  result jsonb; is_author boolean; is_organizer boolean;
begin
  select * into m from gimi_meet_private.meets where id = p_meet;
  if not found then return null; end if;
  select count(*) into n_interested from gimi_meet_private.interests where meet_id = m.id;
  select count(*) filter (where state = 'confirmed'), count(*) filter (where state = 'reserve') into n_confirmed, n_reserve
  from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version;
  select count(*) into n_holding from gimi_meet_private.payments where meet_id = m.id and status = 'pending' and hold_until > now();
  if m.chosen_proposal_id is not null then select * into t from gimi_meet_private.proposals where id = m.chosen_proposal_id; end if;
  is_author := p_viewer is not null and p_viewer = m.author_id;
  is_organizer := p_viewer is not null and t.id is not null and p_viewer = t.proposer_id;
  free := greatest(m.needed - gimi_meet_private.taken(m.id, p_viewer), 0);
  n_held := gimi_meet_private.held(m.id, p_viewer);
  v_dep := case when t.id is null then null else gimi_meet_private.deposit(t.price_per_person) end;
  if p_viewer is not null then
    select * into mine from gimi_meet_private.confirmations where meet_id = m.id and user_id = p_viewer;
    select * into pay from gimi_meet_private.payments where meet_id = m.id and user_id = p_viewer order by created_at desc limit 1;
    if mine.user_id is not null and mine.state = 'reserve' and mine.terms_version = m.terms_version then
      select count(*) + 1 into rank from gimi_meet_private.confirmations c
      where c.meet_id = m.id and c.terms_version = m.terms_version and c.state = 'reserve' and (c.created_at, c.user_id) < (mine.created_at, mine.user_id);
    end if;
    v_state := case
      when pay.id is not null and pay.status = 'pending' and pay.hold_until > now() then 'paying'
      when pay.id is not null and pay.status = 'paid' and pay.terms_version <> m.terms_version then 'stale_paid'
      when mine.user_id is null then null
      when mine.terms_version <> m.terms_version then 'stale'
      else mine.state end;
  end if;
  result := jsonb_build_object(
    'id', m.id, 'title', m.title, 'format', m.format, 'city', m.city, 'time_hint', m.time_hint,
    'budget', m.budget_per_person, 'needed', m.needed, 'status', m.status, 'closed_reason', m.closed_reason,
    'created_at', m.created_at, 'expires_at', m.expires_at, 'repeat_of', m.repeat_of,
    'author_name', gimi_meet_private.person(m.author_id),
    'interested', n_interested, 'confirmed', n_confirmed, 'reserve', n_reserve, 'holding', n_holding, 'free', free,
    -- п. 480: места, которые может занять любой; остальные свободные ждут приглашённых из резерва
    'open', greatest(free - n_held, 0),
    'is_author', is_author, 'is_organizer', is_organizer, 'pay_mode', gimi_meet_private.setting('pay_mode'), 'rules_version', gimi_meet_private.setting('rules_version'),
    'terms', case when t.id is null then null else jsonb_build_object(
      'proposal_id', t.id, 'starts_at', t.starts_at, 'address', t.address, 'price', t.price_per_person,
      'deposit', v_dep, 'rest', t.price_per_person - v_dep,
      'confirm_deadline', t.confirm_deadline, 'deadline_invalid', t.confirm_deadline >= t.starts_at, 'note', t.note, 'version', m.terms_version,
      'organizer_name', gimi_meet_private.person(t.proposer_id), 'by_author', t.proposer_id = m.author_id) end,
    'me', case when p_viewer is null then null else jsonb_build_object(
      'interested', exists (select 1 from gimi_meet_private.interests i where i.meet_id = m.id and i.user_id = p_viewer),
      'state', v_state, 'minor', exists (select 1 from gimi_meet_private.age_blocks b where b.user_id = p_viewer), 'next', exists (select 1 from gimi_meet_private.next_subs ns where ns.user_id = p_viewer and ns.status = 'active' and ns.city_key = lower(btrim(m.city)) and ns.format = m.format),
      'reserve_rank', rank,
      'spot_open', v_state = 'reserve' and free > n_held,
      'seat_until', case when v_state = 'reserve' and mine.offered_until > now() then mine.offered_until end,
      'seat_missed', v_state = 'reserve' and mine.offered_until <= now(),
      -- п. 479: встречу перенесли, ответа ещё нет; здесь — время, на которое человек соглашался
      'asked_from', case when v_state = 'confirmed' then mine.asked_from end,
      -- Свой последний платёж: сумма, статус, срок удержания. Чужие платежи не видны никому.
      'payment', case when pay.id is null then null else jsonb_build_object(
        'id', pay.id, 'status', case when pay.status = 'pending' and pay.hold_until <= now() then 'expired' else pay.status end,
        'amount', pay.amount, 'rest', pay.price - pay.amount, 'price', pay.price, 'hold_until', pay.hold_until,
        'reason', pay.refund_reason, 'test', pay.provider = 'test') end) end);
  if not p_full then return result; end if;
  -- 164.3.81: сколько встреч провёл организатор, ответы участников и мой ответ
  if t.id is not null then result := jsonb_set(result, '{terms,organizer}', gimi_meet_private.organizer_stats(t.proposer_id)); end if;
  if m.status = 'done' then
    result := result || jsonb_build_object('missed', coalesce(gimi_meet_private.missed(m.id), false), 'outcome',
      (select jsonb_build_object('answer', o.happened, 'open', o.asked_at > now() - interval '14 days')
         from gimi_meet_private.outcomes o where o.meet_id = m.id and o.user_id = p_viewer));
  end if;
  result := result || jsonb_build_object(
    'description', m.description,
    'proposals', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', p.id, 'starts_at', p.starts_at, 'address', p.address, 'price', p.price_per_person,
        'confirm_deadline', p.confirm_deadline, 'note', p.note, 'status', p.status,
        'by_name', gimi_meet_private.person(p.proposer_id), 'by_author', p.proposer_id = m.author_id,
        'is_mine', p_viewer is not null and p.proposer_id = p_viewer,
        'chat_user', case when is_author and p.proposer_id <> m.author_id then p.proposer_id end)) order by (p.status = 'accepted') desc, p.created_at)
      from gimi_meet_private.proposals p where p.meet_id = m.id and p.status in ('offered', 'accepted')), '[]'::jsonb));
  if p_viewer is not null and not is_author and exists (select 1 from gimi_meet_private.proposals p
      where p.meet_id = m.id and p.proposer_id = p_viewer and p.status in ('offered', 'accepted')) then
    result := result || jsonb_build_object('author_chat_user', m.author_id);
  end if;
  -- Список имён видят только автор и организатор; суммы платежей в него не входят.
  if is_author or is_organizer then
    result := result || jsonb_build_object('people', coalesce((select jsonb_agg(jsonb_build_object(
        'name', gimi_meet_private.person(c.user_id), 'state', c.state, 'asked', c.asked_from is not null) order by c.state, c.created_at)
      from gimi_meet_private.confirmations c where c.meet_id = m.id and c.terms_version = m.terms_version), '[]'::jsonb));
  end if;
  return result;
end $function$;

-- ---------- Сроки и оплата ----------
CREATE OR REPLACE FUNCTION gimi_meet_private.close_due()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record;
begin
  -- Истёкшие удержания освобождают место.
  update gimi_meet_private.payments set status = 'expired', updated_at = now() where status = 'pending' and hold_until <= now();
  for r in
    select m.id, m.title from gimi_meet_private.meets m
    where m.status = 'gathering' and m.expires_at < now()
    for update skip locked
  loop
    update gimi_meet_private.meets set status = 'expired', closed_reason = 'Срок сбора истёк, условия не были выбраны', updated_at = now() where id = r.id;
    perform gimi_meet_private.tell(r.id, null, 'interested', 'Срок сбора истёк', 'Желание «' || r.title || '» закрыто: условия не были выбраны вовремя.');
  end loop;
  for r in
    select m.id, m.title from gimi_meet_private.meets m join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id
    where m.status = 'terms_set' and p.confirm_deadline < now()
    for update of m skip locked
  loop
    update gimi_meet_private.meets set status = 'expired', closed_reason = 'К сроку не набралось нужное число участников', updated_at = now() where id = r.id;
    perform gimi_meet_private.tell(r.id, null, 'interested', 'Группа не собралась', 'По желанию «' || r.title || '» не хватило участников к сроку. Встреча не состоится.' || gimi_meet_private.paid_words(r.id));
    perform gimi_meet_private.refund_all(r.id, 'Группа не набралась к сроку.');
  end loop;
  -- Группа собралась, срок прошёл: кто оплатил прежние условия и не принял новые, получает аванс назад.
  for r in
    select pay.id from gimi_meet_private.payments pay
    join gimi_meet_private.meets m on m.id = pay.meet_id join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id
    where pay.status = 'paid' and pay.terms_version <> m.terms_version and m.status in ('group_ready', 'booked') and p.confirm_deadline < now()
  loop
    perform gimi_meet_private.refund(r.id, 'Условия встречи изменились, новые условия не были приняты к сроку.');
  end loop;
  for r in
    update gimi_meet_private.meets m set status = 'done', updated_at = now()
    from gimi_meet_private.proposals p
    where p.id = m.chosen_proposal_id and m.status in ('group_ready', 'booked') and p.starts_at < now() - interval '6 hours'
    returning m.id
  loop
    perform gimi_meet_private.ask_outcome(r.id);
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION gimi_meet_private.provider_event(p_event_id text, p_kind text, p_provider_payment_id text, p_amount numeric)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  pay gimi_meet_private.payments; m gimi_meet_private.meets; pr gimi_meet_private.proposals;
  v_meet uuid; v_result text; v_ok boolean; n_confirmed integer; v_reason text;
begin
  if coalesce(p_event_id, '') = '' or coalesce(p_provider_payment_id, '') = '' then raise exception 'Некорректное уведомление' using errcode = '22023'; end if;
  insert into gimi_meet_private.provider_events (event_id, provider_payment_id, kind, amount) values (p_event_id, p_provider_payment_id, p_kind, p_amount)
  on conflict (event_id) do nothing;
  if not found then return 'duplicate'; end if;
  select meet_id into v_meet from gimi_meet_private.payments where provider_payment_id = p_provider_payment_id;
  if not found then
    update gimi_meet_private.provider_events set result = 'unknown_payment' where event_id = p_event_id;
    return 'unknown_payment';
  end if;
  -- Сначала строка желания, затем платёж: тот же порядок блокировок, что и в действиях участников.
  if v_meet is not null then select * into m from gimi_meet_private.meets where id = v_meet for update; end if;
  select * into pay from gimi_meet_private.payments where provider_payment_id = p_provider_payment_id for update;
  if m.chosen_proposal_id is not null then select * into pr from gimi_meet_private.proposals where id = m.chosen_proposal_id; end if;

  if m.id is not null then perform gimi_meet_private.queue(m.id); end if; -- п. 480: места резерву — раньше опоздавшей оплаты

  if p_kind = 'payment.succeeded' then
    if pay.status in ('paid', 'refund_pending', 'refunded') then
      v_result := 'already_processed';
    elsif p_amount is distinct from pay.amount then
      update gimi_meet_private.payments set status = 'refund_pending', paid_at = now(), refund_reason = 'Сумма оплаты не совпала с авансом.', refund_requested_at = now(), updated_at = now() where id = pay.id;
      perform gimi_meet_private.say(pay.user_id, 'Возврат аванса оформляется', '«' || pay.meet_title || '»: сумма оплаты не совпала с авансом. Деньги вернутся полностью.', pay.meet_id);
      v_result := 'refund_started';
    else
      select count(*) filter (where state = 'confirmed') into n_confirmed
      from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version;
      v_reason := case
        when m.id is null or m.status not in ('terms_set', 'group_ready', 'booked') then 'Встреча уже закрыта.'
        when pay.terms_version <> m.terms_version then 'Условия встречи изменились, пока шла оплата.'
        when pay.status in ('cancelled', 'failed') then 'Оплата была отменена до поступления денег.'
        when exists (select 1 from gimi_meet_private.payments o where o.meet_id = pay.meet_id and o.user_id = pay.user_id and o.id <> pay.id and o.status in ('pending', 'paid'))
          then 'Место уже оформлено другим платежом.'
        when pay.status = 'pending' and pay.hold_until > now() then null
        -- Оплата пришла после истечения удержания: место отдаём, только если оно всё ещё свободно и никто не ждёт в резерве.
        when m.needed - gimi_meet_private.taken(m.id, pay.user_id) > gimi_meet_private.held(m.id, pay.user_id) then null
        else 'Оплата пришла после истечения времени удержания, и место уже занято.' end;
      if v_reason is null then
        update gimi_meet_private.payments set status = 'paid', paid_at = now(), updated_at = now() where id = pay.id;
        insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) values (m.id, pay.user_id, m.terms_version, 'confirmed')
        on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'confirmed', created_at = now(), offered_until = null, asked_from = null;
        insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, pay.user_id) on conflict do nothing;
        perform gimi_meet_private.say(pay.user_id, 'Место оплачено', '«' || m.title || '»: аванс ' || pay.amount::bigint || ' ₽ получен, место за тобой. Остаток ' || (pay.price - pay.amount)::bigint || ' ₽ — на месте.', pay.meet_id);
        if n_confirmed + 1 >= m.needed and m.status = 'terms_set' then
          update gimi_meet_private.meets set status = 'group_ready', updated_at = now() where id = m.id;
          perform gimi_meet_private.tell(m.id, null, 'confirmed', 'Группа собрана', '«' || m.title || '»: нужное число участников внесло аванс. Бронь организатор отметит отдельно.');
        end if;
        v_result := 'paid';
      else
        update gimi_meet_private.payments set status = 'refund_pending', paid_at = now(), refund_reason = v_reason, refund_requested_at = now(), updated_at = now() where id = pay.id;
        perform gimi_meet_private.say(pay.user_id, 'Возврат аванса оформляется', '«' || pay.meet_title || '»: ' || v_reason || ' Аванс ' || pay.amount::bigint || ' ₽ вернётся полностью.', pay.meet_id);
        v_result := 'refund_started';
      end if;
    end if;
  elsif p_kind = 'payment.failed' then
    if pay.status = 'pending' then
      update gimi_meet_private.payments set status = 'failed', updated_at = now() where id = pay.id;
      v_result := 'failed';
    else v_result := 'ignored'; end if;
  elsif p_kind = 'refund.succeeded' then
    if pay.status = 'refund_pending' then
      update gimi_meet_private.payments set status = 'refunded', refunded_at = now(), updated_at = now() where id = pay.id;
      perform gimi_meet_private.say(pay.user_id, 'Аванс возвращён', '«' || pay.meet_title || '»: возврат ' || pay.amount::bigint || ' ₽ подтверждён.', pay.meet_id);
      v_result := 'refunded';
    else v_result := 'ignored'; end if;
  else
    v_result := 'unknown_kind';
  end if;
  update gimi_meet_private.provider_events set result = v_result where event_id = p_event_id;
  return v_result;
end $function$;

-- ---------- Фоновая задача ----------
insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, guard, description)
values ('gimmi-meet-queue', 'gimi_meet_private.queue_due()', interval '10 minutes', 80, true,
  'exists (select 1 from gimi_meet_private.confirmations where state = ''reserve'')',
  'п. 480: место, на которое не ответил первый в резерве, предложить следующему')
on conflict (name) do update set fn = excluded.fn, every = excluded.every, guard = excluded.guard, description = excluded.description, enabled = true;
