-- Откат 20270128090400_gimmi_report_again: снова одна жалоба на объект. Записи не удаляем: если успели появиться повторные жалобы,
-- прежнее ограничение не вернётся (сообщение об этом), и отбор «одна открытая» остаётся. Длинные жалобы тоже сохраняются.

CREATE OR REPLACE FUNCTION public.hochu_validate_report_v10()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  owner_id uuid;
  v_a uuid; v_b uuid;           -- участники переписки
  v_chat uuid;                  -- предложение или личный чат
  v_text text;
begin
  new.created_at := now();
  new.reported_user_id := null;
  new.evidence := null;
  if (select count(*) from public.hochu_reports
      where reporter_id = new.reporter_id and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Лимит жалоб: не более 10 за сутки';
  end if;

  if new.target_type = 'request' then
    select buyer_id into owner_id from public.requests where id = new.target_id;
  elsif new.target_type = 'seller' then
    select id into owner_id from public.profiles where id = new.target_id;
  elsif new.target_type in ('offer', 'message') then
    if new.target_type = 'message' then
      select m.offer_id, m.sender_id, pg_catalog.left(m.body, 2000) into v_chat, owner_id, v_text
        from public.messages m where m.id = new.target_id;
      if v_chat is null then raise exception 'Объект жалобы не найден'; end if;
    else
      v_chat := new.target_id;
    end if;
    select o.seller_id, r.buyer_id into v_a, v_b
      from public.offers o join public.requests r on r.id = o.request_id where o.id = v_chat;
    if v_a is null then raise exception 'Объект жалобы не найден'; end if;
    if new.reporter_id is distinct from v_a and new.reporter_id is distinct from v_b then
      raise exception 'Пожаловаться можно только на свою переписку' using errcode = '42501';
    end if;
    if new.target_type = 'offer' then
      owner_id := case when new.reporter_id = v_a then v_b else v_a end;
      select pg_catalog.left(pg_catalog.string_agg(x.body, E'\n— ' order by x.created_at), 2000) into v_text
        from (select m.body, m.created_at from public.messages m
              where m.offer_id = v_chat and m.sender_id = owner_id
              order by m.created_at desc limit 5) x;
    end if;
  elsif new.target_type in ('direct', 'direct_message') then
    if new.target_type = 'direct_message' then
      select m.chat_id, m.sender_id, pg_catalog.left(m.body, 2000) into v_chat, owner_id, v_text
        from public.hochu_direct_messages_v237 m where m.id = new.target_id;
      if v_chat is null then raise exception 'Объект жалобы не найден'; end if;
    else
      v_chat := new.target_id;
    end if;
    select c.user_low, c.user_high into v_a, v_b from public.hochu_direct_chats_v237 c where c.id = v_chat;
    if v_a is null then raise exception 'Объект жалобы не найден'; end if;
    if new.reporter_id is distinct from v_a and new.reporter_id is distinct from v_b then
      raise exception 'Пожаловаться можно только на свою переписку' using errcode = '42501';
    end if;
    if new.target_type = 'direct' then
      owner_id := case when new.reporter_id = v_a then v_b else v_a end;
      select pg_catalog.left(pg_catalog.string_agg(x.body, E'\n— ' order by x.created_at), 2000) into v_text
        from (select m.body, m.created_at from public.hochu_direct_messages_v237 m
              where m.chat_id = v_chat and m.sender_id = owner_id
              order by m.created_at desc limit 5) x;
    end if;
  end if;

  -- v164:begin (жалобы на встречу, совместную покупку, отзыв)
  if new.target_type = 'meet' then
    select m.author_id, pg_catalog.left(m.title || E'\n' || m.description, 2000) into owner_id, v_text
      from gimi_meet_private.meets m where m.id = new.target_id;
  elsif new.target_type = 'crowd' then
    select c.creator_id, pg_catalog.left(c.title || E'\n' || c.description, 2000) into owner_id, v_text
      from public.hochu_crowd_campaigns_v200 c where c.id = new.target_id;
  elsif new.target_type = 'review' then
    select s.buyer_id, pg_catalog.left(s.comment, 2000) into owner_id, v_text
      from public.seller_reviews s where s.id = new.target_id;
  end if;
  -- v164:end
  if owner_id is null then raise exception 'Объект жалобы не найден'; end if;
  if owner_id = new.reporter_id then raise exception 'Нельзя жаловаться на себя'; end if;
  new.reported_user_id := owner_id;
  new.evidence := v_text;
  -- Новый аудит, п. 419: модератор видит материал таким, каким он был в момент жалобы, даже если автор потом его исправил.
  -- Строки жалобы ещё нет (триггер — до вставки), поэтому ссылка на неё проверяется в конце транзакции. Удаление аккаунта
  -- (hochu_deletion_private.purge) включает немедленную проверку всех ссылок до конца своей транзакции — возвращаем отложенную.
  set constraints gimmi_moderation.report_material_report_id_fkey deferred;
  insert into gimmi_moderation.report_material (report_id, author_id, material)
  select new.id, owner_id, m.material from (
    select case new.target_type
      when 'request' then (select pg_catalog.jsonb_build_object('title', r.title, 'text', pg_catalog.left(r.description, 1000), 'photos', pg_catalog.to_jsonb(r.image_paths))
                             from public.requests r where r.id = new.target_id)
      when 'seller' then (select pg_catalog.jsonb_build_object('title', coalesce(p.display_name, 'Пользователь'), 'text', pg_catalog.left(coalesce(p.about, ''), 1000),
                                   'photos', case when p.avatar_path is null then '[]'::jsonb else pg_catalog.jsonb_build_array(p.avatar_path) end)
                            from public.profiles p where p.id = new.target_id)
      when 'review' then (select pg_catalog.jsonb_build_object('title', 'Отзыв: ' || s.rating || ' из 5', 'text', coalesce(s.comment, ''), 'photos', '[]'::jsonb)
                            from public.seller_reviews s where s.id = new.target_id)
      else (select pg_catalog.jsonb_build_object('title', r.title, 'text', pg_catalog.left(o.description, 1000), 'price', o.price,
                     'photos', coalesce((select pg_catalog.jsonb_agg(i.path order by i.created_at) from public.offer_images i where i.offer_id = o.id), '[]'::jsonb))
              from public.offers o join public.requests r on r.id = o.request_id
             -- жалоба из переписки: снимок предложения нужен, только когда жалуются на продавца
             where new.target_type in ('offer', 'message') and o.id = v_chat and o.seller_id = owner_id)
      end as material) m
   where m.material is not null
  on conflict (report_id) do nothing;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.hochu_admin_action_v10(p_action text, p_target uuid, p_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_admin uuid := auth.uid(); v_reason text := pg_catalog.btrim(coalesce(p_reason, '')); v_rep public.hochu_reports;
begin
  if v_admin is null or not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  if p_target is null then raise exception 'Не указана цель действия' using errcode = '22023'; end if;
  if p_action = 'hide_request' then
    if char_length(v_reason) < 8 or char_length(v_reason) > 500 then raise exception 'Укажи причину скрытия (8–500 символов)' using errcode = '22023'; end if;
    perform gimmi_moderation.apply('request', p_target, true, null, v_reason);
  elsif p_action = 'show_request' then
    perform gimmi_moderation.apply('request', p_target, false, null, pg_catalog.left(v_reason, 500));
  elsif p_action = 'suspend_user' then
    if exists (select 1 from public.hochu_admins where user_id = p_target) then raise exception 'Нельзя заблокировать администратора'; end if;
    perform gimmi_moderation.apply('user', p_target, true, null, pg_catalog.left(coalesce(nullif(v_reason, ''), 'Нарушение правил платформы'), 500));
  elsif p_action = 'unsuspend_user' then
    perform gimmi_moderation.apply('user', p_target, false, null, '');
  elsif p_action in ('resolve_report', 'dismiss_report') then
    v_rep := gimmi_moderation.report_open(p_target);
    if p_action = 'dismiss_report' and gimmi_moderation.hidden_by_staff(v_rep.target_type, v_rep.target_id) then
      raise exception 'Это скрыто модератором. Чтобы отклонить жалобу, сначала верни публикацию в окне «Материал и меры»' using hint = 'report_hidden';
    end if;
    update public.hochu_reports set status = case p_action when 'resolve_report' then 'resolved' else 'dismissed' end, reviewed_at = now() where id = p_target;
    insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details) values (v_admin, p_action, p_target, '{}'::jsonb);
    -- Новый аудит, п. 473: заявитель узнаёт итог; кого и как наказали — не раскрываем.
    if v_rep.reporter_id <> v_admin then
      perform gimmi_outbox.tell(v_rep.reporter_id, 'reported', p_target, 'Мы проверили твою жалобу',
        'Жалоба на ' || case v_rep.target_type when 'request' then 'желание' when 'seller' then 'продавца' when 'offer' then 'предложение' when 'meet' then 'встречу'
          when 'crowd' then 'совместную покупку' when 'review' then 'отзыв' else 'переписку' end || ' от ' || gimmi_market.day_text(v_rep.created_at) || ': '
        || case p_action when 'resolve_report' then 'приняты меры. Спасибо, что помогаешь держать ГИММИ честным.'
           else 'нарушений не нашли. Если есть новые подробности, напиши в поддержку.' end);
    end if;
  elsif p_action = 'reopen_report' then
    if char_length(v_reason) < 8 or char_length(v_reason) > 500 then raise exception 'Укажи, почему решение пересматривается (8–500 символов)' using errcode = '22023'; end if;
    select * into v_rep from public.hochu_reports where id = p_target for update;
    if v_rep.id is null then raise exception 'Жалоба не найдена' using errcode = 'P0002'; end if;
    if v_rep.status = 'new' then raise exception 'Жалоба уже открыта' using hint = 'report_decided'; end if;
    update public.hochu_reports set status = 'new', reviewed_at = null where id = p_target;
    insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details)
    values (v_admin, p_action, p_target, pg_catalog.jsonb_build_object('reason', v_reason, 'was', v_rep.status));
  else
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.gimmi_report_review(p_report uuid DEFAULT NULL::uuid, p_skip uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_rep public.hochu_reports; v_card jsonb; v_was jsonb; v_author uuid; v_open integer;
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  select count(*) into v_open from public.hochu_reports h where h.status = 'new';
  if p_report is not null then
    select * into v_rep from public.hochu_reports h where h.id = p_report;
    if v_rep.id is null then raise exception 'Жалоба не найдена' using errcode = 'P0002'; end if;
  else
    select * into v_rep from public.hochu_reports h
     where h.status = 'new' and h.id <> all (coalesce(p_skip, '{}'::uuid[])) order by h.created_at, h.id limit 1;
    if v_rep.id is null then return pg_catalog.jsonb_build_object('open', v_open, 'report', null); end if;
  end if;

  -- Материал сейчас. Автор мог удалить его после жалобы — тогда остаются слова жалобщика и снимок.
  if v_rep.target_type in ('request', 'offer', 'message', 'review', 'seller') then
    begin
      v_card := public.gimmi_moderation_card(v_rep.target_type, v_rep.target_id);
    exception when no_data_found then v_card := null;
    end;
    -- Жалоба из переписки на покупателя: предложение продавца — не его материал.
    if v_rep.target_type in ('offer', 'message') and v_rep.reported_user_id is distinct from (v_card ->> 'author_id')::uuid then v_card := null; end if;
  end if;
  v_author := coalesce(v_rep.reported_user_id, (v_card ->> 'author_id')::uuid);
  select m.material into v_was from gimmi_moderation.report_material m where m.report_id = v_rep.id;
  if v_was is not null and v_card is not null
     and v_was ->> 'title' is not distinct from v_card ->> 'title' and v_was ->> 'text' is not distinct from v_card ->> 'text'
     and (select count(*) from pg_catalog.jsonb_array_elements_text(coalesce(v_was -> 'photos', '[]'::jsonb)) w(path)
           where not exists (select 1 from pg_catalog.jsonb_array_elements(coalesce(v_card -> 'photos', '[]'::jsonb)) c where c ->> 'path' = w.path)) = 0 then
    v_was := null;   -- ничего не менялось: показывать «как было» незачем
  end if;

  return pg_catalog.jsonb_build_object(
    'open', v_open,
    'report', pg_catalog.jsonb_build_object('id', v_rep.id, 'status', v_rep.status, 'reason', v_rep.reason, 'details', v_rep.details,
      'created_at', v_rep.created_at, 'target_type', v_rep.target_type, 'target_id', v_rep.target_id, 'evidence', v_rep.evidence,
      'same', (select count(*) from public.hochu_reports o
                where o.target_type = v_rep.target_type and o.target_id = v_rep.target_id and o.status = 'new' and o.id <> v_rep.id)),
    'card', v_card, 'was', v_was,
    'items_on', gimmi_v156_private.flag('moderate_items'),
    'rules', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('code', r.code, 'title', r.title) order by r.ord) from gimmi_moderation.rules r),
    'author', case when v_author is null then null else pg_catalog.jsonb_build_object(
      'id', v_author,
      'name', coalesce((select p.display_name from public.profiles p where p.id = v_author), 'Пользователь'),
      'since', (select u.created_at from auth.users u where u.id = v_author),
      'limited', exists (select 1 from public.hochu_suspensions s where s.user_id = v_author),
      'staff', exists (select 1 from public.hochu_admins a where a.user_id = v_author),
      'confirmed', (select count(*) from public.hochu_reports o where o.reported_user_id = v_author and o.status = 'resolved'),
      -- Прошлые меры к автору: ограничения аккаунта и скрытые материалы (желания, предложения, отзывы, фото).
      'measures', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('action', a.action, 'at', a.created_at, 'reason', a.details ->> 'reason',
            'rule', (select r.title from gimmi_moderation.rules r where r.code = a.details ->> 'rule')) order by a.id desc)
          from (select x.* from public.hochu_admin_audit_v16 x
                 where x.action ~ '^(hide|suspend)_'
                   and (x.target_id = v_author
                     or x.target_id in (select r.id from public.requests r where r.buyer_id = v_author)
                     or x.target_id in (select o.id from public.offers o where o.seller_id = v_author)
                     or x.target_id in (select s.id from public.seller_reviews s where s.buyer_id = v_author))
                 order by x.id desc limit 10) a), '[]'::jsonb)) end);
end $function$;

CREATE OR REPLACE FUNCTION public.gimmi_tips(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a uuid := auth.uid();
  r public.requests%rowtype;
  t gimmi_tips.tips%rowtype;
  v_body text := btrim(regexp_replace(coalesce(p_data->>'body', ''), '[[:space:]]+', ' ', 'g'));
  v_price numeric;
  v_open boolean;
begin
  if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Войди в активный аккаунт' using errcode = '42501';
  end if;

  if p_action in ('list', 'add') then
    -- Порядок замков: сначала желание. Запись подсказки — под замком строки желания: пределы считаются без гонок.
    if p_action = 'add' then
      select * into r from public.requests where id = (p_data->>'request_id')::uuid for update;
    else
      select * into r from public.requests where id = (p_data->>'request_id')::uuid;
    end if;
    v_open := r.id is not null and r.status = 'open' and not r.is_hidden and (r.expires_at is null or r.expires_at > clock_timestamp())
      and not exists (select 1 from public.deals d where d.request_id = r.id and d.status <> 'cancelled');
  end if;

  if p_action = 'list' then
    -- Чужое скрытое или несуществующее желание отвечает пустым списком: по нему ничего не узнать.
    if r.id is null or (r.is_hidden and r.buyer_id <> a) then return jsonb_build_object('mine', false, 'can_add', false, 'items', '[]'::jsonb); end if;
    return jsonb_build_object('mine', r.buyer_id = a,
      'can_add', r.buyer_id <> a and v_open and not exists (select 1 from gimmi_tips.tips x where x.request_id = r.id and x.author_id = a),
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'body', x.body, 'price', x.price, 'verdict', x.verdict, 'own', x.author_id = a,
          'name', coalesce(nullif(btrim(p.display_name), ''), 'Пользователь'), 'created_at', x.created_at) order by x.created_at)
        from gimmi_tips.tips x left join public.profiles p on p.id = x.author_id
        where x.request_id = r.id and (x.author_id = a or (r.buyer_id = a and x.reported_at is null and not hochu_workspace_private.blocked(a, x.author_id)))), '[]'::jsonb));

  elsif p_action = 'add' then
    if r.id is not null and r.buyer_id = a then raise exception 'Это твоё желание: подсказку пишут другие' using errcode = '42501'; end if;
    if not coalesce(v_open, false) or hochu_workspace_private.blocked(a, r.buyer_id) then raise exception 'К этому желанию подсказки уже не нужны' using errcode = '42501'; end if;
    if char_length(v_body) < 10 or char_length(v_body) > 300 then raise exception 'Подсказка — от 10 до 300 знаков: что и где продаётся'; end if;
    if p_data->>'price' is not null and btrim(p_data->>'price') <> '' then
      begin
        v_price := (p_data->>'price')::numeric;
      exception when others then
        raise exception 'Цена — число больше нуля';
      end;
      if v_price <= 0 or v_price > 1000000000 then raise exception 'Цена — число больше нуля'; end if;
    end if;
    -- Ссылки, телефоны, почта и ники — теми же правилами, что в переписке и в объявлениях.
    if exists (select 1 from gimmi_v151_safety.scan(v_body, 'chat') s where s.kind in ('link', 'phish_url', 'phish_domain', 'card_number'))
       or exists (select 1 from gimmi_v151_safety.scan(v_body, 'listing') s where s.code = 'listing_contact')
       or v_body ~ '@' then
      raise exception 'Без ссылок, телефонов и почты: напиши название места и улицу';
    end if;
    if exists (select 1 from gimmi_tips.tips x where x.request_id = r.id and x.author_id = a) then raise exception 'Ты уже подсказал по этому желанию'; end if;
    if (select count(*) from gimmi_tips.tips x where x.author_id = a and x.reported_at > clock_timestamp() - interval '30 days') >= 2 then
      raise exception 'На твои подсказки пожаловались дважды. Новые можно писать через 30 дней' using errcode = '42501';
    end if;
    if (select count(*) from gimmi_tips.tips x where x.author_id = a and x.created_at > clock_timestamp() - interval '24 hours') >= 10 then
      raise exception 'Не больше 10 подсказок за сутки';
    end if;
    if (select count(*) from gimmi_tips.tips x where x.request_id = r.id) >= 20 then raise exception 'У этого желания уже достаточно подсказок'; end if;
    insert into gimmi_tips.tips (request_id, author_id, body, price) values (r.id, a, v_body, v_price) returning * into t;
    insert into public.notifications (recipient_id, request_id, title, body)
    values (r.buyer_id, r.id, 'Тебе подсказали, где купить', 'По желанию «' || left(r.title, 80) || '»: ' || left(v_body, 140));
    return jsonb_build_object('id', t.id, 'body', t.body, 'price', t.price, 'verdict', null, 'own', true, 'created_at', t.created_at);

  elsif p_action in ('mark', 'report') then
    select x.* into t from gimmi_tips.tips x where x.id = (p_data->>'id')::uuid;
    select * into r from public.requests where id = t.request_id for update;
    if t.id is null or r.buyer_id is distinct from a then raise exception 'Ответить на подсказку может только автор желания' using errcode = '42501'; end if;
    if p_action = 'mark' then
      if p_data->>'verdict' is null or p_data->>'verdict' not in ('helped', 'wrong') then raise exception 'Неизвестная отметка'; end if;
      update gimmi_tips.tips set verdict = p_data->>'verdict', verdict_at = clock_timestamp() where id = t.id and verdict is distinct from p_data->>'verdict' returning * into t;
      if found and t.verdict = 'helped' then
        insert into public.notifications (recipient_id, request_id, title, body)
        values (t.author_id, r.id, 'Твоя подсказка помогла', 'Автор желания «' || left(r.title, 80) || '» сказал спасибо.');
      end if;
      return jsonb_build_object('id', (p_data->>'id')::uuid, 'verdict', p_data->>'verdict');
    end if;
    if t.reported_at is null then
      -- Модератор получает обычную жалобу на человека с текстом подсказки (предел жалоб — общий, 10 за сутки).
      insert into public.hochu_reports (reporter_id, target_type, target_id, reason, details)
      values (a, 'seller', t.author_id, 'spam', left('Подсказка «Знаю, где купить» к желанию «' || left(r.title, 80) || '»: ' || t.body, 1000));
      update gimmi_tips.tips set reported_at = clock_timestamp() where id = t.id;
    end if;
    return jsonb_build_object('id', t.id, 'reported', true);

  elsif p_action = 'remove' then
    delete from gimmi_tips.tips x where x.id = (p_data->>'id')::uuid and x.author_id = a;
    if not found then raise exception 'Удалить подсказку может только её автор' using errcode = '42501'; end if;
    return jsonb_build_object('removed', true);
  end if;
  raise exception 'Неизвестное действие';
end $function$;

drop function if exists public.gimmi_report_more(uuid, text, text);
drop function if exists gimmi_moderation.report_add(uuid, text, text);
do $$
begin
  if exists (select 1 from public.hochu_reports group by reporter_id, target_type, target_id having count(*) > 1) then
    raise notice 'есть повторные жалобы: прежнее ограничение не возвращается, остаётся «одна открытая»';
  else
    alter table public.hochu_reports add constraint hochu_reports_reporter_id_target_type_target_id_key unique (reporter_id, target_type, target_id);
    drop index if exists public.hochu_reports_one_open;
    drop index if exists public.hochu_reports_mine;
  end if;
  if not exists (select 1 from public.hochu_reports where char_length(details) > 1000) then
    alter table public.hochu_reports drop constraint hochu_reports_details_check;
    alter table public.hochu_reports add constraint hochu_reports_details_check check (char_length(details) <= 1000);
  end if;
end $$;
