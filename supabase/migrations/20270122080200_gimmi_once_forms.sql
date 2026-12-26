-- Новый аудит, п. 525: формы со своей функцией — повтор после оборванного ответа отвечает «готово», а не ошибкой и не второй записью.
--   отзыв продавцу      — та же оценка и тот же текст по той же сделке: возвращается уже созданный отзыв;
--   срок желания        — срок уже продлён этим же запросом: возвращается желание;
--   сохранённый поиск   — точно такой же поиск уже есть: вторая строка не создаётся (и предел 20 при повторе не мешает);
--   «Идём вместе»       — создание под замком на человека и с номером отправки; «Собраться снова» — одна открытая встреча на прошлую.
-- Тела функций — действующие (pg_get_functiondef со стенда) с точечными правками, отмеченными «п. 525».
-- Правило, которое увидит и уже выложенный сайт: второе «Собраться снова» по той же прошлой встрече, пока новая открыта,
-- открывает её же (раньше создавало вторую встречу и второе приглашение участникам).

CREATE OR REPLACE FUNCTION public.hochu_review_seller_v8(p_deal_id uuid, p_rating integer, p_comment text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid(); v_deal public.deals%rowtype; v_review uuid;
begin
 if v_user is null then raise exception 'Требуется авторизация'; end if;
 if p_rating not between 1 and 5 or char_length(coalesce(p_comment,''))>1000 then
  raise exception 'Недопустимая оценка или длина комментария'; end if;
 select * into v_deal from public.deals where id=p_deal_id for update;
 if not found or v_deal.buyer_id<>v_user then raise exception 'Отзыв может оставить только покупатель'; end if;
 -- 164.3.79 (п. 289): отзыв можно оставить и по сорванной сделке — по правилам gimmi_reviews.can_review, с пояснением словами.
 if v_deal.status='cancelled' then
  if not gimmi_reviews.can_review(v_deal.id,v_user) then
   raise exception 'Отзыв о несостоявшейся сделке можно оставить в течение 30 дней, если её отменил продавец или ты открывал спор' using errcode='42501'; end if;
  if char_length(btrim(coalesce(p_comment,'')))<10 then raise exception 'Напиши, что пошло не так — хотя бы 10 знаков' using errcode='22023'; end if;
 elsif v_deal.status<>'completed' then raise exception 'Сначала заверши сделку'; end if;
 -- Новый аудит, п. 525: отзыв уже опубликован, а ответ до человека не дошёл — повтор с той же оценкой и тем же текстом отвечает
 -- «готово» (без второго уведомления продавцу), а не «Такая запись уже есть». Другая оценка или текст — прежний отказ по уникальности.
 select id into v_review from public.seller_reviews where deal_id=v_deal.id and buyer_id=v_user and rating=p_rating and comment=trim(coalesce(p_comment,''));
 if found then return v_review; end if;
 insert into public.seller_reviews(deal_id,buyer_id,seller_id,rating,comment)
 values(v_deal.id,v_user,v_deal.seller_id,p_rating,trim(coalesce(p_comment,'')))
 returning id into v_review;
 insert into public.notifications(recipient_id,offer_id,title,body)
 values(v_deal.seller_id,v_deal.offer_id,'Новый отзыв',case when v_deal.status='cancelled' then 'Покупатель рассказал о сделке, которая не состоялась. Ты можешь один раз ответить в своём профиле' else 'Покупатель оставил оценку твоей сделки' end);
 return v_review;
end; $function$
;

CREATE OR REPLACE FUNCTION hochu_lifetime_private.renew(p_request_id uuid, p_days integer, p_expected_revision bigint)
 RETURNS requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.requests%rowtype; moment timestamptz:=clock_timestamp(); finish timestamptz;
begin
 if auth.uid() is null or not public.hochu_account_active_v10() then raise exception 'Требуется активный аккаунт' using errcode='42501';end if;
 if p_days is null or p_days not in (7,14,30,90) then raise exception 'Выбери 7, 14, 30 или 90 дней';end if;
 select * into r from public.requests where id=p_request_id for update;
 if not found or r.buyer_id is distinct from auth.uid() or r.is_hidden then raise exception 'Можно подтвердить только своё доступное желание' using errcode='42501';end if;
 if exists(select 1 from public.deals where request_id=r.id) then raise exception 'Для желания уже выбран продавец';end if;
 if r.status<>'open' and r.expired_at is null then raise exception 'Желание закрыто владельцем. Сначала открой его снова';end if;
 -- Новый аудит, п. 525: срок уже продлён этим же запросом (ответ не дошёл, человек нажал ещё раз) — отвечаем «готово».
 if r.revision is distinct from p_expected_revision and r.revision=p_expected_revision+1 and r.valid_for_days=p_days and r.status='open' and r.expired_at is null and r.last_confirmed_at>moment-interval '10 minutes' then return r; end if;
 if r.revision is distinct from p_expected_revision then raise exception 'Желание изменилось. Обнови страницу' using errcode='40001';end if;
 select ends_at into finish from hochu_auction_private.auctions where request_id=r.id;
 update public.requests set valid_for_days=p_days,expires_at=greatest(coalesce(r.expires_at,moment),moment+p_days*interval '1 day',finish),last_confirmed_at=moment,expired_at=null,status='open' where id=r.id returning * into r;
 return r;
end;$function$
;

CREATE OR REPLACE FUNCTION hochu_search_private.guard_saved_search()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,242));
 -- Новый аудит, п. 525: точно такой же поиск уже сохранён (повтор после оборванного ответа) — вторую строку не создаём, ошибки нет.
 if exists(select 1 from public.saved_searches s where s.user_id=new.user_id and s.name=new.name and s.category=new.category and s.categories=new.categories
   and s.query=new.query and s.query_keys=new.query_keys and s.city=new.city and s.brand=new.brand and s.brand_keys=new.brand_keys and s.model=new.model and s.model_keys=new.model_keys
   and s.min_budget is not distinct from new.min_budget and s.max_budget is not distinct from new.max_budget) then return null; end if;
 if (select count(*) from public.saved_searches where user_id=new.user_id)>=20 then
  raise exception 'Можно сохранить до 20 поисков' using errcode='23514';
 end if;
 new.created_at:=clock_timestamp();
 return new;
end;$function$
;

CREATE OR REPLACE FUNCTION public.gimi_meet_v101(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_id uuid; m gimi_meet_private.meets; pr gimi_meet_private.proposals; mine gimi_meet_private.confirmations; pay gimi_meet_private.payments;
  n_confirmed integer; n_reserve integer; free integer; rank integer; v_first uuid; v_dep numeric; v_mode text;
  v_title text; v_city text; v_format text; v_needed integer; v_budget numeric; v_starts timestamptz; v_deadline timestamptz;
  v_address text; v_price numeric; v_note text; v_changed boolean; v_reason text; v_on boolean; v_was_seated boolean;
  v_key uuid; v_once jsonb;
begin
  if v_uid is null then raise exception 'Войди, чтобы продолжить' using errcode = '42501'; end if;
  if not coalesce(public.hochu_account_active_v10(), false) then raise exception 'Аккаунт ограничен' using errcode = '42501'; end if;
  perform gimi_meet_private.close_due();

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
    insert into gimi_meet_private.proposals (meet_id, proposer_id, starts_at, address, price_per_person, confirm_deadline, note)
    values (m.id, v_uid, v_starts, v_address, v_price, v_deadline, v_note) returning * into pr;
    if v_uid = m.author_id then
      update gimi_meet_private.proposals set status = 'offered', updated_at = now() where meet_id = m.id and status = 'accepted';
      update gimi_meet_private.proposals set status = 'accepted', updated_at = now() where id = pr.id;
      update gimi_meet_private.meets set chosen_proposal_id = pr.id, terms_version = terms_version + 1, status = 'terms_set', updated_at = now() where id = m.id;
      update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where meet_id = m.id and status = 'pending';
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия выбраны — можно участвовать', '«' || m.title || '»: автор назначил время, место и цену. Открой желание, чтобы занять место.');
    else
      perform gimi_meet_private.say(m.author_id, 'Новое предложение условий', 'По желанию «' || m.title || '» предложили время, место и цену. Выбери подходящий вариант.');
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
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия выбраны — можно участвовать', '«' || m.title || '»: выбраны время, место и цена. Кто уже внёс аванс — посмотри новые условия: их можно принять или отказаться с полным возвратом.');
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
    if v_changed then
      -- Существенные условия изменились: оплаченные места не переносятся молча. Каждый оплативший сам
      -- принимает новые условия или отказывается с полным возвратом; незавершённые оплаты снимаются.
      update gimi_meet_private.meets set terms_version = terms_version + 1, status = 'terms_set', updated_at = now() where id = m.id;
      update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where meet_id = m.id and status = 'pending';
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия изменились — нужно твоё решение', '«' || m.title || '»: организатор изменил время, адрес или цену. Если аванс уже внесён, открой желание: новые условия можно принять или отказаться с полным возвратом.');
    end if;

  elsif p_action = 'withdraw' then
    select * into pr from gimi_meet_private.proposals where id = (p_data->>'proposal_id')::uuid and meet_id = m.id and proposer_id = v_uid;
    if not found or pr.status not in ('offered', 'accepted') then raise exception 'Предложение недоступно' using errcode = 'P0002'; end if;
    if m.status in ('done', 'cancelled', 'expired') then raise exception 'Желание уже закрыто' using errcode = '55000'; end if;
    update gimi_meet_private.proposals set status = 'withdrawn', updated_at = now() where id = pr.id;
    if m.chosen_proposal_id = pr.id then
      update gimi_meet_private.meets set chosen_proposal_id = null, terms_version = terms_version + 1, status = 'gathering', updated_at = now() where id = m.id;
      perform gimi_meet_private.refund_all(m.id, 'Организатор отозвал условия встречи.');
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия отозваны', '«' || m.title || '»: организатор отозвал условия. Авансы возвращаются полностью, автор выберет другой вариант.');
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
    if mine.user_id is not null and mine.terms_version = m.terms_version and mine.state = 'reserve' then
      -- Человек из резерва занимает место, только если до него дошла очередь.
      select count(*) + 1 into rank from gimi_meet_private.confirmations c
      where c.meet_id = m.id and c.terms_version = m.terms_version and c.state = 'reserve' and (c.created_at, c.user_id) < (mine.created_at, mine.user_id);
      if free < rank or p_action = 'reserve' then return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'reserve'); end if;
    elsif free <= n_reserve or p_action = 'reserve' then
      if p_action = 'reserve' or coalesce((p_data->>'reserve')::boolean, false) then
        if free > n_reserve then raise exception 'Места ещё есть — резерв не нужен' using errcode = '55000'; end if;
        -- Резерв бесплатный: оплата потребуется, только когда освободится место.
        insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) values (m.id, v_uid, m.terms_version, 'reserve')
        on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'reserve', created_at = now();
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
    on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'confirmed', created_at = now();
    insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, v_uid) on conflict do nothing;
    if n_confirmed + 1 >= m.needed and m.status = 'terms_set' then
      update gimi_meet_private.meets set status = 'group_ready', updated_at = now() where id = m.id;
      perform gimi_meet_private.tell(m.id, null, 'confirmed', 'Группа собрана', '«' || m.title || '»: нужное число участников подтвердило участие. Бронь организатор отметит отдельно.');
    end if;
    return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'confirmed');

  elsif p_action = 'pay_cancel' then
    -- Отказ от оплаты освобождает удержанное место.
    update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where meet_id = m.id and user_id = v_uid and status = 'pending';

  elsif p_action = 'reconfirm' then
    -- Оплативший прежние условия принимает новые: место остаётся за ним, аванс засчитывается.
    if pay.id is null or pay.status <> 'paid' or pay.terms_version = m.terms_version then raise exception 'Нечего подтверждать' using errcode = '55000'; end if;
    if m.status not in ('terms_set', 'group_ready', 'booked') or pr.id is null then raise exception 'Условия ещё не выбраны' using errcode = '55000'; end if;
    if pr.confirm_deadline <= now() then raise exception 'Срок сбора истёк' using errcode = '55000'; end if;
    if pr.confirm_deadline >= pr.starts_at then raise exception 'Срок сбора совпадает с началом встречи. Организатор должен исправить условия — до этого занять место нельзя' using errcode = '55000'; end if;
    update gimi_meet_private.payments set terms_version = m.terms_version, price = pr.price_per_person, updated_at = now() where id = pay.id;
    insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) values (m.id, v_uid, m.terms_version, 'confirmed')
    on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'confirmed', created_at = now();
    select count(*) into n_confirmed from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version and state = 'confirmed';
    if n_confirmed >= m.needed and m.status = 'terms_set' then
      update gimi_meet_private.meets set status = 'group_ready', updated_at = now() where id = m.id;
      perform gimi_meet_private.tell(m.id, null, 'confirmed', 'Группа собрана', '«' || m.title || '»: нужное число участников подтвердило участие. Бронь организатор отметит отдельно.');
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
      if m.status = 'group_ready' and (select count(*) from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version and state = 'confirmed') < m.needed then
        update gimi_meet_private.meets set status = 'terms_set', updated_at = now() where id = m.id;
      end if;
      perform gimi_meet_private.say(m.author_id, 'Участник отказался', '«' || m.title || '»: освободилось одно место.');
      if pr.id is not null and pr.proposer_id <> m.author_id then
        perform gimi_meet_private.say(pr.proposer_id, 'Участник отказался', '«' || m.title || '»: освободилось одно место.');
      end if;
      select c.user_id into v_first from gimi_meet_private.confirmations c
      where c.meet_id = m.id and c.terms_version = m.terms_version and c.state = 'reserve' order by c.created_at, c.user_id limit 1;
      perform gimi_meet_private.say(v_first, 'Освободилось место', '«' || m.title || '»: освободилось место, и твоя очередь в резерве первая. Открой желание и займи место.');
    end if;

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
    perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Встреча не состоится', '«' || m.title || '»: площадка не подтвердила бронь. Авансы возвращаются полностью.');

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
    perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Встреча отменена', '«' || m.title || '»: автор отменил встречу. Авансы возвращаются полностью.' || case when v_reason = '' then '' else ' Причина: ' || v_reason end);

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
end $function$
;
