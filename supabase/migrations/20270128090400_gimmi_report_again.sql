-- ГИММИ: аудит 116, п. 706 — о новом случае можно пожаловаться снова.
-- Было: одна жалоба на человека (желание, сообщение…) навсегда. Прежнюю рассмотрели и закрыли — новую база отклоняла.
-- Стало:
--  1) одна открытая жалоба от человека на одно и то же; после решения модератора можно подать новую;
--  2) открытую жалобу можно дополнить: gimmi_report_more (до 1000 знаков за раз, всего до 4000, не чаще 10 раз в час);
--     текст последних сообщений собеседника в ней обновляется;
--  3) подсказка «Знаю, где купить» у автора желания скрывается всегда, её текст дописывается в открытую жалобу;
--  4) модератору рядом с новой жалобой — прежние того же человека на то же самое и решения по ним.
-- Дневной предел жалоб (10 за сутки) уже есть и остаётся общим.
-- Совместимость: выложенный сайт на вторую жалобу при открытой первой получает прежний отказ 23505.

set local lock_timeout = '2s';
create unique index if not exists hochu_reports_one_open on public.hochu_reports (reporter_id, target_type, target_id) where status = 'new';
create index if not exists hochu_reports_mine on public.hochu_reports (reporter_id, target_type, target_id, created_at desc);
alter table public.hochu_reports drop constraint if exists hochu_reports_reporter_id_target_type_target_id_key;
alter table public.hochu_reports drop constraint if exists hochu_reports_details_check;
alter table public.hochu_reports add constraint hochu_reports_details_check check (char_length(details) <= 4000) not valid;
alter table public.hochu_reports validate constraint hochu_reports_details_check;

-- Дописать в открытую жалобу. Зовут gimmi_report_more и gimmi_tips; владельца проверяют они.
create or replace function gimmi_moderation.report_add(p_report uuid, p_text text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $function$
declare h public.hochu_reports; v_text text := btrim(coalesce(p_text, '')); v_was text; v_chat text;
begin
  select * into h from public.hochu_reports where id = p_report for update;
  if h.id is null or h.status <> 'new' then
    raise exception 'Эту жалобу уже рассмотрели. Отправь новую' using errcode = '55000', hint = 'report_decided';
  end if;
  if h.details = v_text or right(h.details, char_length(v_text) + 1) = E'\n' || v_text then return; end if; -- повтор после обрыва
  if p_reason is not null and p_reason <> h.reason then
    v_was := case h.reason when 'spam' then 'Спам' when 'fraud' then 'Мошенничество' when 'prohibited' then 'Запрещённый товар' when 'abuse' then 'Оскорбления'
      when 'prepay' then 'Просит предоплату' when 'offsite' then 'Уводит с площадки' when 'underage' then 'Нет 18 лет' else 'Другое' end;
  end if;
  v_text := h.details || case when h.details = '' then '' else E'\n\n' end || 'Дополнение ' || to_char(now() at time zone 'Europe/Moscow', 'DD.MM, HH24:MI') || ' по Москве'
    || coalesce(' (причина была: ' || v_was || ')', '') || E':\n' || v_text;
  if char_length(v_text) > 4000 then
    raise exception 'Больше дополнить нельзя: жалоба уже длинная. Модератор её увидит' using errcode = '54000', hint = 'report_long';
  end if;
  -- Жалоба на переписку хранит последние слова собеседника: к дополнению берём новые, прежние остаются ниже.
  if h.target_type = 'offer' then
    select string_agg(x.body, E'\n— ' order by x.created_at) into v_chat from (select m.body, m.created_at from public.messages m
      where m.offer_id = h.target_id and m.sender_id = h.reported_user_id order by m.created_at desc limit 5) x;
  elsif h.target_type = 'direct' then
    select string_agg(x.body, E'\n— ' order by x.created_at) into v_chat from (select m.body, m.created_at from public.hochu_direct_messages_v237 m
      where m.chat_id = h.target_id and m.sender_id = h.reported_user_id order by m.created_at desc limit 5) x;
  end if;
  update public.hochu_reports set details = v_text, reason = coalesce(p_reason, reason),
    evidence = case when v_chat is null or left(v_chat, 2000) = evidence or left(evidence, char_length(v_chat)) = v_chat then evidence
                    else left(v_chat || coalesce(E'\n\nРаньше:\n' || evidence, ''), 2000) end
   where id = h.id;
end $function$;
revoke all on function gimmi_moderation.report_add(uuid, text, text) from public, anon, authenticated;

create or replace function public.gimmi_report_more(p_report uuid, p_details text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare a uuid := auth.uid(); v_text text := btrim(coalesce(p_details, ''));
begin
  if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Войди в доступный аккаунт' using errcode = '42501';
  end if;
  if char_length(v_text) not between 3 and 1000 then raise exception 'Напиши, что случилось: от 3 до 1000 знаков' using errcode = '22023'; end if;
  if p_reason is not null and p_reason not in ('spam', 'fraud', 'prohibited', 'abuse', 'other', 'prepay', 'offsite', 'underage') then
    raise exception 'Неизвестная причина' using errcode = '22023';
  end if;
  if not exists (select 1 from public.hochu_reports h where h.id = p_report and h.reporter_id = a) then
    raise exception 'Жалоба не найдена' using errcode = 'P0002';
  end if;
  perform gimi_v126_private.limit_rate(a, 'report_more', 3600, 10, 'Слишком часто дополняешь жалобы.');
  perform gimmi_moderation.report_add(p_report, v_text, p_reason);
  return jsonb_build_object('ok', true);
end $function$;
revoke all on function public.gimmi_report_more(uuid, text, text) from public, anon;
grant execute on function public.gimmi_report_more(uuid, text, text) to authenticated;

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
  if char_length(new.details) > 1000 then raise exception 'Описание жалобы — до 1000 знаков' using errcode = '22023'; end if;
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
    -- П. 706: открытая жалоба от одного человека на одно и то же бывает только одна.
    if exists (select 1 from public.hochu_reports h where h.reporter_id = v_rep.reporter_id and h.target_type = v_rep.target_type and h.target_id = v_rep.target_id and h.status = 'new') then
      raise exception 'Этот человек уже подал новую жалобу на то же самое. Рассмотри её: прежняя показана рядом' using errcode = '55000';
    end if;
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
                where o.target_type = v_rep.target_type and o.target_id = v_rep.target_id and o.status = 'new' and o.id <> v_rep.id),
      -- П. 706: прежние жалобы этого же человека на это же самое и решения по ним (кто жаловался — не раскрываем).
      'prev', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('created_at', o.created_at, 'reason', o.reason, 'details', pg_catalog.left(o.details, 1000),
            'status', o.status, 'reviewed_at', o.reviewed_at) order by o.created_at desc)
          from (select h.* from public.hochu_reports h where h.reporter_id = v_rep.reporter_id and h.target_type = v_rep.target_type
                   and h.target_id = v_rep.target_id and h.id <> v_rep.id and h.status <> 'new' order by h.created_at desc limit 3) o), '[]'::jsonb)),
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
  v_report uuid; v_words text; v_sent boolean := true;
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
      -- П. 706: жалоба на этого человека уже ждёт проверки — текст дописываем в неё. Предел исчерпан — подсказка скрывается всё равно.
      v_words := left('Подсказка «Знаю, где купить» к желанию «' || left(r.title, 80) || '»: ' || t.body, 1000);
      begin
        select h.id into v_report from public.hochu_reports h
         where h.reporter_id = a and h.target_type = 'seller' and h.target_id = t.author_id and h.status = 'new' for update;
        if v_report is null then
          insert into public.hochu_reports (reporter_id, target_type, target_id, reason, details) values (a, 'seller', t.author_id, 'spam', v_words);
        else perform gimmi_moderation.report_add(v_report, v_words, null);
        end if;
      exception when raise_exception or program_limit_exceeded or unique_violation then v_sent := false;
      end;
      update gimmi_tips.tips set reported_at = clock_timestamp() where id = t.id;
    end if;
    return jsonb_build_object('id', t.id, 'reported', true, 'sent', v_sent);

  elsif p_action = 'remove' then
    delete from gimmi_tips.tips x where x.id = (p_data->>'id')::uuid and x.author_id = a;
    if not found then raise exception 'Удалить подсказку может только её автор' using errcode = '42501'; end if;
    return jsonb_build_object('removed', true);
  end if;
  raise exception 'Неизвестное действие';
end $function$;
