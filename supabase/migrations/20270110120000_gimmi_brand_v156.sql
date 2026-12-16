-- ГИММИ 156 (AUD-053) · Одно написание названия площадки — «ГИММИ».
-- Меняются только строки, которые видит человек: заголовки уведомлений («Идеи для ГИММИ · …», «Состояние ГИММИ»),
-- заголовок push по умолчанию и проверочного push, номер обращения («ГИММИ-00001»), имя автора идеи по умолчанию.
-- Логика, права, таблицы и данные не меняются; функции пересоздаются целиком из действующих определений
-- (сняты с тестовой базы, собранной из снимка рабочей базы и миграций; перед заменой сверяется md5 исходного текста).
-- Уже отправленные уведомления не трогаем: сайт узнаёт и прежние заголовки («Состояние Гимми», «Идеи для Гимми»).
-- Откат: supabase/rollback/20270110120000_gimmi_brand_v156_rollback.sql

do $guard$
declare r record; cur text;
begin
  for r in select * from (values
    ('public.gimi_ideas_v126(text,jsonb)', '7a76f8b4e65809b605e36fe9b865e8da', '6c0a26eb7db69f4472cee3bfee0d1068'),
    ('gimi_private.push_dispatch_v67(uuid,text,text,text)', '245c864c712146ed297c8049c85e36ec', 'f3e318f9b41d81f38a495ef21c0ddb6a'),
    ('public.gimi_push_v67(text,jsonb)', '7f82fd0de86090af0dddccf013eda771', '5dab8030d7bec8ab5d57afc8ad175f48'),
    ('gimi_v123_private.ticket_label(bigint)', 'b8c4bdc8230670a78a6cf409eac57bdc', '8baa2b172457cf0d081d9569b7f7eac4'),
    ('gimi_v126_private.author_name(uuid)', '21f592bda5df8ab70b8605fe23663eb5', '6ec49d04845fc83e7196febed1eaeea2'),
    ('gimmi_market.check_site()', 'a8cbef047de6c88d2e434b329e58e91f', 'b4408a48346d821849baf1a52d7940eb')
  ) as t(fn, before_md5, after_md5) loop
    select md5(prosrc) into cur from pg_proc where oid = to_regprocedure(r.fn);
    if cur is null then raise exception 'ГИММИ 156: функция % не найдена', r.fn; end if;
    if cur not in (r.before_md5, r.after_md5) then
      raise exception 'ГИММИ 156: функция % отличается от ожидаемой (до 156, md5 %) — миграцию нужно пересобрать по действующему определению', r.fn, cur;
    end if;
  end loop;
end $guard$;

CREATE OR REPLACE FUNCTION public.gimi_ideas_v126(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_data jsonb := coalesce(p_data, '{}'::jsonb);
  v_admin boolean := false;
  v_active boolean := false;
  i gimi_v126_private.ideas%rowtype;
  o gimi_v126_private.ideas%rowtype;
  v_id uuid;
  v_token uuid;
  v_scope text;
  v_status text;
  v_sort text;
  v_limit integer;
  v_offset integer;
  v_query text;
  v_terms text[];
  v_tokens text[];
  v_need integer;
  v_total bigint;
  v_items jsonb;
  v_title text;
  v_description text;
  v_key text;
  v_found text;
  v_reply text;
  v_release text;
  v_reason text;
  v_details text;
  v_on boolean;
  v_n integer;
  v_status_changed boolean;
  v_reply_changed boolean;
  v_release_changed boolean;
  v_extra jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(v_data) <> 'object' then raise exception 'Некорректные параметры' using errcode = '22023'; end if;
  if p_action is null or p_action not in ('list', 'get', 'similar', 'create', 'update', 'delete', 'vote', 'report', 'notice_target',
                                          'admin_set', 'admin_hide', 'admin_dismiss') then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  if v_uid is not null then
    v_active := public.hochu_account_active_v10();
    v_admin := v_active and exists (select 1 from public.hochu_admins a where a.user_id = v_uid);
  end if;
  if p_action not in ('list', 'get', 'similar') then
    if v_uid is null then raise exception 'Войдите в аккаунт, чтобы продолжить' using errcode = '42501'; end if;
    if not v_active then raise exception 'Аккаунт недоступен для этого действия' using errcode = '42501'; end if;
  end if;
  if p_action like 'admin\_%' and not v_admin then
    raise exception 'Это действие доступно только администрации' using errcode = '42501';
  end if;
  v_id := gimi_v126_private.as_uuid(v_data->>'id');

  -- ── Список: поиск, сортировка, фильтр статуса, страницы ──
  if p_action = 'list' then
    v_scope := coalesce(nullif(v_data->>'scope', ''), 'all');
    if v_scope not in ('all', 'mine', 'hidden', 'reported') then raise exception 'Неизвестный список' using errcode = '22023'; end if;
    if v_scope = 'mine' and v_uid is null then raise exception 'Войдите в аккаунт, чтобы увидеть свои идеи' using errcode = '42501'; end if;
    if v_scope in ('hidden', 'reported') and not v_admin then raise exception 'Этот список доступен только администрации' using errcode = '42501'; end if;
    v_status := nullif(v_data->>'status', '');
    if v_status is not null and v_status not in ('new', 'reviewing', 'in_progress', 'done') then raise exception 'Неизвестный статус' using errcode = '22023'; end if;
    v_sort := coalesce(nullif(v_data->>'sort', ''), 'new');
    if v_sort not in ('new', 'votes') then raise exception 'Неизвестная сортировка' using errcode = '22023'; end if;
    v_limit := least(greatest(gimi_v126_private.as_int(v_data->>'limit', 10), 1), 30);
    v_offset := greatest(gimi_v126_private.as_int(v_data->>'offset', 0), 0);
    v_query := gimi_v126_private.clean_line(left(coalesce(v_data->>'q', ''), 100));
    v_terms := gimi_v126_private.terms(v_query);
    if v_query <> '' and cardinality(v_terms) = 0 then
      v_total := 0; v_items := '[]'::jsonb; v_extra := jsonb_build_object('short_query', true);
    else
      select coalesce(max(f.total), 0),
             coalesce(jsonb_agg(gimi_v126_private.card(f.i, v_uid, v_admin, false) order by f.rn) filter (where f.rn > v_offset and f.rn <= v_offset + v_limit), '[]'::jsonb)
        into v_total, v_items
        from (
          select x as i, count(*) over () as total,
                 row_number() over (order by case when v_sort = 'votes' then x.votes_count end desc nulls last, x.created_at desc, x.id desc) as rn
            from gimi_v126_private.ideas x
           where case v_scope
                   when 'mine' then x.author_id = v_uid
                   when 'hidden' then x.hidden_at is not null
                   when 'reported' then exists (select 1 from gimi_v126_private.reports r where r.idea_id = x.id and r.status = 'new')
                   else x.hidden_at is null and not exists (select 1 from hochu_deletion_private.markers m where m.user_id = x.author_id) end
             and (v_status is null or x.status = v_status)
             and not exists (select 1 from unnest(v_terms) t where position(t in x.search_text) = 0)) f;
    end if;
    return jsonb_build_object('items', v_items, 'total', v_total, 'offset', v_offset, 'limit', v_limit,
        'signed_in', v_uid is not null, 'can_post', v_active, 'admin', v_admin,
        'mine_total', case when v_uid is not null then (select count(*) from gimi_v126_private.ideas x where x.author_id = v_uid) end,
        'rules', jsonb_build_object('ideas_per_day', 3, 'edits_per_hour', 10, 'votes_per_hour', 60, 'reports_per_day', 5,
                                    'title_min', 5, 'title_max', 120, 'description_min', 20, 'description_max', 2000))
      || case when v_admin then jsonb_build_object(
           'reports_new', (select count(distinct r.idea_id) from gimi_v126_private.reports r where r.status = 'new'),
           'hidden_total', (select count(*) from gimi_v126_private.ideas x where x.hidden_at is not null)) else '{}'::jsonb end
      || v_extra;

  -- ── Одна идея ──
  elsif p_action = 'get' then
    select * into i from gimi_v126_private.ideas where id = v_id;
    if not found or not (v_admin or (v_uid is not null and i.author_id = v_uid) or gimi_v126_private.published(i)) then
      raise exception 'Идея недоступна: её скрыли или удалили' using errcode = 'P0001';
    end if;
    if v_admin then
      v_extra := jsonb_build_object(
        'reports', coalesce((select jsonb_agg(jsonb_build_object('reason', r.reason, 'details', r.details, 'status', r.status, 'created_at', r.created_at) order by r.created_at desc)
                               from gimi_v126_private.reports r where r.idea_id = i.id), '[]'::jsonb),
        'events', coalesce((select jsonb_agg(e.item order by e.id desc) from (
                               select ev.id, jsonb_build_object('kind', ev.kind, 'by_admin', ev.by_admin, 'from', ev.from_status, 'to', ev.to_status, 'note', ev.note, 'at', ev.created_at) as item
                                 from gimi_v126_private.events ev where ev.idea_id = i.id order by ev.id desc limit 30) e), '[]'::jsonb));
    end if;
    return jsonb_build_object('idea', gimi_v126_private.card(i, v_uid, v_admin, true), 'signed_in', v_uid is not null, 'can_post', v_active, 'admin', v_admin) || v_extra;

  -- ── Похожие идеи: показываются перед созданием ──
  elsif p_action = 'similar' then
    v_tokens := gimi_v126_private.tokens(left(coalesce(v_data->>'title', ''), 200));
    if cardinality(v_tokens) = 0 then return jsonb_build_object('items', '[]'::jsonb); end if;
    v_need := case when cardinality(v_tokens) >= 3 then 2 else 1 end;
    select coalesce(jsonb_agg(gimi_v126_private.card(s.i, v_uid, v_admin, false) order by s.rn), '[]'::jsonb) into v_items from (
      select m.i, row_number() over (order by m.shared desc, (m.i).votes_count desc, (m.i).created_at desc) as rn from (
        select x as i, (select count(*) from unnest(x.tokens) t where t = any (v_tokens)) as shared
          from gimi_v126_private.ideas x
         where x.tokens && v_tokens and x.hidden_at is null
           and not exists (select 1 from hochu_deletion_private.markers d where d.user_id = x.author_id)
           and (v_id is null or x.id <> v_id)) m
       where m.shared >= v_need
       order by rn limit 5) s;
    return jsonb_build_object('items', v_items);

  -- ── Новая идея ──
  elsif p_action = 'create' then
    v_token := gimi_v126_private.as_uuid(v_data->>'token');
    if v_token is null then raise exception 'Не хватает метки отправки. Обновите страницу и повторите' using errcode = '22023'; end if;
    -- Запросы одного автора идут по очереди: двойное нажатие и повтор не создают вторую идею.
    perform pg_advisory_xact_lock(hashtextextended('gimi_idea_author:' || v_uid::text, 126));
    select * into i from gimi_v126_private.ideas where author_id = v_uid and client_token = v_token;
    if found then
      return jsonb_build_object('created', true, 'repeated', true, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));
    end if;
    v_title := gimi_v126_private.clean_line(v_data->>'title');
    v_description := gimi_v126_private.clean_text(v_data->>'description');
    if char_length(v_title) not between 5 and 120 then raise exception 'Название — от 5 до 120 символов' using errcode = '22023'; end if;
    if char_length(v_description) not between 20 and 2000 then raise exception 'Описание — от 20 до 2000 символов' using errcode = '22023'; end if;
    v_found := gimi_v126_private.personal(v_title);
    if v_found is not null then raise exception '%', gimi_v126_private.personal_message(v_found, 'названия') using errcode = '22023'; end if;
    v_found := gimi_v126_private.personal(v_description);
    if v_found is not null then raise exception '%', gimi_v126_private.personal_message(v_found, 'описания') using errcode = '22023'; end if;
    v_found := gimi_v126_private.spam(v_title, v_description);
    if v_found is not null then raise exception '%', v_found using errcode = '22023'; end if;
    v_key := gimi_v126_private.title_key(v_title);
    -- Одинаковые названия от разных авторов тоже идут по очереди: опубликована будет одна идея.
    perform pg_advisory_xact_lock(hashtextextended('gimi_idea_title:' || v_key, 126));
    select x.* into o from gimi_v126_private.ideas x where x.title_key = v_key and (x.author_id = v_uid or gimi_v126_private.published(x))
     order by (x.author_id = v_uid) desc, x.created_at limit 1;
    if found then
      return jsonb_build_object('created', false, 'reason', 'duplicate', 'existing', gimi_v126_private.card(o, v_uid, v_admin, false));
    end if;
    perform gimi_v126_private.limit_rate(v_uid, 'idea_create_v126', 86400, 3, 'Можно предложить не больше 3 идей за сутки.');
    insert into gimi_v126_private.ideas (author_id, client_token, title, description, title_key, search_text, tokens)
    values (v_uid, v_token, v_title, v_description, v_key, gimi_v126_private.norm(v_title || ' ' || v_description), gimi_v126_private.tokens(v_title))
    returning * into i;
    insert into gimi_v126_private.events (idea_id, kind, actor_id, to_status) values (i.id, 'created', v_uid, 'new');
    return jsonb_build_object('created', true, 'repeated', false, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));

  -- ── Правка автором: пока статус «Новое», нет официального ответа и идея не скрыта ──
  elsif p_action = 'update' then
    select * into i from gimi_v126_private.ideas where id = v_id for update;
    if not found or (i.author_id <> v_uid and not gimi_v126_private.published(i)) then
      raise exception 'Идея недоступна: её скрыли или удалили' using errcode = 'P0001';
    end if;
    if i.author_id <> v_uid then raise exception 'Изменить идею может только её автор' using errcode = '42501'; end if;
    if i.hidden_at is not null then raise exception 'Идея скрыта модератором: изменить её нельзя' using errcode = 'P0001'; end if;
    if i.status <> 'new' or i.admin_reply is not null then
      raise exception 'Администрация уже рассматривает идею или ответила на неё: текст больше не меняется' using errcode = 'P0001';
    end if;
    if v_data ? 'revision' and gimi_v126_private.as_int(v_data->>'revision', -1) <> i.revision then
      raise exception 'Идея изменилась. Откройте её заново' using errcode = '40001';
    end if;
    v_title := gimi_v126_private.clean_line(v_data->>'title');
    v_description := gimi_v126_private.clean_text(v_data->>'description');
    if char_length(v_title) not between 5 and 120 then raise exception 'Название — от 5 до 120 символов' using errcode = '22023'; end if;
    if char_length(v_description) not between 20 and 2000 then raise exception 'Описание — от 20 до 2000 символов' using errcode = '22023'; end if;
    if v_title = i.title and v_description = i.description then
      return jsonb_build_object('changed', false, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));
    end if;
    v_found := gimi_v126_private.personal(v_title);
    if v_found is not null then raise exception '%', gimi_v126_private.personal_message(v_found, 'названия') using errcode = '22023'; end if;
    v_found := gimi_v126_private.personal(v_description);
    if v_found is not null then raise exception '%', gimi_v126_private.personal_message(v_found, 'описания') using errcode = '22023'; end if;
    v_found := gimi_v126_private.spam(v_title, v_description);
    if v_found is not null then raise exception '%', v_found using errcode = '22023'; end if;
    v_key := gimi_v126_private.title_key(v_title);
    if v_key <> i.title_key then
      perform pg_advisory_xact_lock(hashtextextended('gimi_idea_title:' || v_key, 126));
      select x.* into o from gimi_v126_private.ideas x where x.title_key = v_key and x.id <> i.id and (x.author_id = v_uid or gimi_v126_private.published(x))
       order by x.created_at limit 1;
      if found then
        return jsonb_build_object('changed', false, 'reason', 'duplicate', 'existing', gimi_v126_private.card(o, v_uid, v_admin, false));
      end if;
    end if;
    perform gimi_v126_private.limit_rate(v_uid, 'idea_edit_v126', 3600, 10, 'Слишком много правок идей за час.');
    update gimi_v126_private.ideas
       set title = v_title, description = v_description, title_key = v_key,
           search_text = gimi_v126_private.norm(v_title || ' ' || v_description), tokens = gimi_v126_private.tokens(v_title),
           edited_at = clock_timestamp(), revision = revision + 1
     where id = i.id returning * into i;
    insert into gimi_v126_private.events (idea_id, kind, actor_id) values (i.id, 'edited', v_uid);
    return jsonb_build_object('changed', true, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));

  -- ── Автор убирает свою идею: пока статус «Новое» и нет официального ответа ──
  elsif p_action = 'delete' then
    select * into i from gimi_v126_private.ideas where id = v_id for update;
    if not found then return jsonb_build_object('deleted', true, 'repeated', true); end if;
    if i.author_id <> v_uid then
      if gimi_v126_private.published(i) then raise exception 'Убрать идею может только её автор' using errcode = '42501'; end if;
      return jsonb_build_object('deleted', true, 'repeated', true);
    end if;
    if i.status <> 'new' or i.admin_reply is not null then
      raise exception 'Администрация уже рассматривает идею или ответила на неё: убрать её нельзя. Напишите в поддержку' using errcode = 'P0001';
    end if;
    delete from gimi_v126_private.ideas where id = i.id;
    return jsonb_build_object('deleted', true, 'repeated', false);

  -- ── Голос: клиент передаёт желаемое состояние, повтор ничего не меняет ──
  elsif p_action = 'vote' then
    if jsonb_typeof(v_data->'on') is distinct from 'boolean' then raise exception 'Не указано, поставить или снять голос' using errcode = '22023'; end if;
    v_on := (v_data->>'on')::boolean;
    select * into i from gimi_v126_private.ideas where id = v_id;
    if not found or not gimi_v126_private.published(i) then
      raise exception 'Идея недоступна: её скрыли или удалили' using errcode = 'P0001';
    end if;
    if v_on then
      insert into gimi_v126_private.votes (idea_id, user_id) values (i.id, v_uid) on conflict do nothing;
      get diagnostics v_n = row_count;
      if v_n = 1 then
        perform gimi_v126_private.limit_rate(v_uid, 'idea_vote_v126', 3600, 60, 'Слишком много голосов за час.');
      end if;
    else
      delete from gimi_v126_private.votes where idea_id = i.id and user_id = v_uid;
      get diagnostics v_n = row_count;
    end if;
    return jsonb_build_object('id', i.id, 'changed', v_n = 1,
      'voted', exists (select 1 from gimi_v126_private.votes v where v.idea_id = i.id and v.user_id = v_uid),
      'votes', (select x.votes_count from gimi_v126_private.ideas x where x.id = i.id));

  -- ── Жалоба ──
  elsif p_action = 'report' then
    v_reason := v_data->>'reason';
    v_details := gimi_v126_private.clean_text(v_data->>'details');
    if v_reason is null or v_reason not in ('spam', 'personal', 'abuse', 'other') then raise exception 'Выберите причину жалобы' using errcode = '22023'; end if;
    if char_length(v_details) > 500 then raise exception 'Пояснение — до 500 символов' using errcode = '22023'; end if;
    if v_reason = 'other' and char_length(v_details) < 5 then raise exception 'Для причины «Другое» коротко опишите, что не так' using errcode = '22023'; end if;
    select * into i from gimi_v126_private.ideas where id = v_id;
    if not found or not gimi_v126_private.published(i) then
      raise exception 'Идея недоступна: её скрыли или удалили' using errcode = 'P0001';
    end if;
    if i.author_id = v_uid then raise exception 'На свою идею пожаловаться нельзя' using errcode = '22023'; end if;
    insert into gimi_v126_private.reports (idea_id, reporter_id, reason, details) values (i.id, v_uid, v_reason, v_details)
    on conflict (idea_id, reporter_id) do nothing;
    get diagnostics v_n = row_count;
    if v_n = 1 then
      perform gimi_v126_private.limit_rate(v_uid, 'idea_report_v126', 86400, 5, 'Можно отправить не больше 5 жалоб на идеи за сутки.');
    end if;
    return jsonb_build_object('reported', true, 'repeated', v_n = 0);

  -- ── Куда ведёт уведомление ──
  elsif p_action = 'notice_target' then
    select x.idea_id into v_id from gimi_v126_private.notices x join public.notifications n on n.id = x.notification_id
     where x.notification_id = v_id and n.recipient_id = v_uid;
    return jsonb_build_object('idea_id', v_id);

  -- ── Администрация: статус, официальный ответ, версия или пояснение для «Готово» ──
  elsif p_action = 'admin_set' then
    select * into i from gimi_v126_private.ideas where id = v_id for update;
    if not found then raise exception 'Идея не найдена' using errcode = 'P0001'; end if;
    v_status := v_data->>'status';
    if v_status is null or v_status not in ('new', 'reviewing', 'in_progress', 'done') then raise exception 'Выберите статус' using errcode = '22023'; end if;
    v_reply := nullif(gimi_v126_private.clean_text(v_data->>'reply'), '');
    v_release := nullif(gimi_v126_private.clean_line(v_data->>'release_note'), '');
    if char_length(v_reply) > 2000 then raise exception 'Официальный ответ — до 2000 символов' using errcode = '22023'; end if;
    if char_length(v_release) > 300 then raise exception 'Версия сайта или пояснение — до 300 символов' using errcode = '22023'; end if;
    if v_release is not null and v_status <> 'done' then
      raise exception 'Версию сайта или пояснение о выпуске можно указать только для статуса «Готово»' using errcode = '22023';
    end if;
    v_status_changed := i.status is distinct from v_status;
    v_reply_changed := i.admin_reply is distinct from v_reply;
    v_release_changed := i.release_note is distinct from v_release;
    if not (v_status_changed or v_reply_changed or v_release_changed) then
      return jsonb_build_object('changed', false, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));
    end if;
    if v_data ? 'revision' and gimi_v126_private.as_int(v_data->>'revision', -1) <> i.revision then
      raise exception 'Идея изменилась. Обновите карточку и повторите' using errcode = '40001';
    end if;
    update gimi_v126_private.ideas
       set status = v_status, admin_reply = v_reply, release_note = v_release,
           replied_at = case when v_reply_changed then case when v_reply is null then null else clock_timestamp() end else replied_at end,
           replied_by = case when v_reply_changed then case when v_reply is null then null else v_uid end else replied_by end,
           status_changed_at = case when v_status_changed then clock_timestamp() else status_changed_at end,
           revision = revision + 1
     where id = i.id returning * into o;
    if v_status_changed then
      insert into gimi_v126_private.events (idea_id, kind, actor_id, by_admin, from_status, to_status, note) values (i.id, 'status', v_uid, true, i.status, v_status, v_release);
    end if;
    if v_reply_changed or (v_release_changed and not v_status_changed) then
      insert into gimi_v126_private.events (idea_id, kind, actor_id, by_admin, note) values (i.id, 'reply', v_uid, true, left(coalesce(v_reply, v_release, ''), 200));
    end if;
    if o.author_id <> v_uid and (v_status_changed or (v_reply_changed and v_reply is not null) or (v_release_changed and v_release is not null)) then
      perform gimi_v126_private.note(o.author_id, o.id,
        case when v_status_changed then 'Идеи для ГИММИ · статус изменён' else 'Идеи для ГИММИ · ответ администрации' end,
        'Идея «' || left(o.title, 80) || '»: статус «' || gimi_v126_private.status_name(o.status) || '».'
          || case when o.release_note is not null then ' Выпущено: ' || left(o.release_note, 120) || '.' else '' end
          || case when o.admin_reply is not null then ' Есть ответ администрации.' else '' end);
    end if;
    return jsonb_build_object('changed', true, 'idea', gimi_v126_private.card(o, v_uid, v_admin, true));

  -- ── Администрация: скрыть идею или вернуть её в список ──
  elsif p_action = 'admin_hide' then
    if jsonb_typeof(v_data->'hidden') is distinct from 'boolean' then raise exception 'Не указано, скрыть или вернуть идею' using errcode = '22023'; end if;
    v_on := (v_data->>'hidden')::boolean;
    select * into i from gimi_v126_private.ideas where id = v_id for update;
    if not found then raise exception 'Идея не найдена' using errcode = 'P0001'; end if;
    if v_on then
      v_reason := gimi_v126_private.clean_line(v_data->>'reason');
      if char_length(v_reason) not between 4 and 300 then raise exception 'Укажите причину скрытия: от 4 до 300 символов. Её увидит автор' using errcode = '22023'; end if;
      if i.hidden_at is not null then
        return jsonb_build_object('changed', false, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));
      end if;
      update gimi_v126_private.ideas set hidden_at = clock_timestamp(), hidden_by = v_uid, hidden_reason = v_reason, revision = revision + 1
       where id = i.id returning * into o;
      update gimi_v126_private.reports set status = 'hidden', reviewed_by = v_uid, reviewed_at = clock_timestamp() where idea_id = i.id and status = 'new';
      insert into gimi_v126_private.events (idea_id, kind, actor_id, by_admin, note) values (i.id, 'hidden', v_uid, true, v_reason);
      if o.author_id <> v_uid then
        perform gimi_v126_private.note(o.author_id, o.id, 'Идеи для ГИММИ · идея скрыта',
          'Идея «' || left(o.title, 80) || '» скрыта модератором. Причина: ' || v_reason);
      end if;
    else
      if i.hidden_at is null then
        return jsonb_build_object('changed', false, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));
      end if;
      update gimi_v126_private.ideas set hidden_at = null, hidden_by = null, hidden_reason = null, revision = revision + 1
       where id = i.id returning * into o;
      insert into gimi_v126_private.events (idea_id, kind, actor_id, by_admin) values (i.id, 'unhidden', v_uid, true);
      if o.author_id <> v_uid then
        perform gimi_v126_private.note(o.author_id, o.id, 'Идеи для ГИММИ · идея снова опубликована',
          'Идея «' || left(o.title, 80) || '» снова видна всем посетителям.');
      end if;
    end if;
    return jsonb_build_object('changed', true, 'idea', gimi_v126_private.card(o, v_uid, v_admin, true));

  -- ── Администрация: отклонить новые жалобы на идею ──
  elsif p_action = 'admin_dismiss' then
    select * into i from gimi_v126_private.ideas where id = v_id for update;
    if not found then raise exception 'Идея не найдена' using errcode = 'P0001'; end if;
    update gimi_v126_private.reports set status = 'dismissed', reviewed_by = v_uid, reviewed_at = clock_timestamp() where idea_id = i.id and status = 'new';
    get diagnostics v_n = row_count;
    if v_n > 0 then
      insert into gimi_v126_private.events (idea_id, kind, actor_id, by_admin, note) values (i.id, 'reports_dismissed', v_uid, true, v_n::text);
    end if;
    return jsonb_build_object('dismissed', v_n, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));
  end if;

  raise exception 'Неизвестное действие' using errcode = '22023';
end $function$
;

CREATE OR REPLACE FUNCTION gimi_private.push_dispatch_v67(p_user uuid, p_title text, p_body text, p_tag text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_subs jsonb; v_secret text; v_priv text; v_pub text;
begin
  select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) into v_subs
  from (select endpoint, p256dh, auth from gimi_private.push_subscriptions_v67 where user_id = p_user order by created_at desc limit 10) s;
  if v_subs is null then return; end if;
  select value into v_secret from gimi_private.push_config_v67 where key = 'hook_secret';
  select value into v_priv from gimi_private.push_config_v67 where key = 'vapid_private';
  select value into v_pub from gimi_private.push_config_v67 where key = 'vapid_public';
  if v_secret is null or v_priv is null or v_pub is null then return; end if;
  perform net.http_post(
    url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimi-push-v67',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('secret', v_secret, 'vapid', jsonb_build_object('public', v_pub, 'private', v_priv),
      'subs', v_subs, 'title', left(coalesce(p_title, 'ГИММИ'), 120), 'body', left(coalesce(p_body, ''), 300), 'tag', p_tag),
    timeout_milliseconds := 8000);
end $function$
;

CREATE OR REPLACE FUNCTION public.gimi_push_v67(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_endpoint text := p_data->>'endpoint';
  v_last timestamptz;
begin
  if v_uid is null then raise exception 'Login required' using errcode = '42501'; end if;
  if p_action = 'subscribe' then
    if v_endpoint is null or char_length(v_endpoint) not between 20 and 2000 or v_endpoint !~ '^https://\S+$'
       or coalesce(p_data->>'p256dh', '') = '' or coalesce(p_data->>'auth', '') = '' then
      raise exception 'Invalid subscription' using errcode = '22023';
    end if;
    delete from gimi_private.push_subscriptions_v67 where id in (
      select id from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint <> v_endpoint
      order by created_at desc offset 9);
    insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth, user_agent)
    values (v_uid, v_endpoint, p_data->>'p256dh', p_data->>'auth', left(coalesce(p_data->>'user_agent', ''), 300))
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
    return jsonb_build_object('subscribed', true);
  elsif p_action = 'unsubscribe' then
    delete from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint = v_endpoint;
    return jsonb_build_object('subscribed', false);
  elsif p_action = 'status' then
    return jsonb_build_object(
      'devices', (select count(*) from gimi_private.push_subscriptions_v67 where user_id = v_uid),
      'this_device', exists(select 1 from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint = v_endpoint));
  elsif p_action = 'test' then
    select max(last_test_at) into v_last from gimi_private.push_subscriptions_v67 where user_id = v_uid;
    if v_last is not null and v_last > now() - interval '20 seconds' then
      raise exception 'Too many test notifications' using errcode = '54000';
    end if;
    update gimi_private.push_subscriptions_v67 set last_test_at = now() where user_id = v_uid;
    if not found then raise exception 'No devices' using errcode = 'P0002'; end if;
    perform gimi_private.push_dispatch_v67(v_uid, 'ГИММИ', 'Уведомления работают. Так придёт новое предложение продавца.', 'test');
    return jsonb_build_object('sent', true);
  end if;
  raise exception 'Unknown action' using errcode = '22023';
end $function$
;

CREATE OR REPLACE FUNCTION gimi_v123_private.ticket_label(p_number bigint)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select 'ГИММИ-' || lpad(p_number::text, 5, '0')
$function$
;

CREATE OR REPLACE FUNCTION gimi_v126_private.author_name(p_user uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((
    select case when btrim(p.display_name) = '' or lower(btrim(p.display_name)) = 'пользователь'
                  or gimi_v126_private.personal(p.display_name) is not null then null
                else left(btrim(p.display_name), 80) end
      from public.profiles p where p.id = p_user), 'Пользователь ГИММИ')
$function$
;

CREATE OR REPLACE FUNCTION gimmi_market.check_site()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare h record; success boolean; next_job bigint;
begin
 if not pg_try_advisory_xact_lock(149,2) then return;end if;
 delete from gimmi_market.samples where hour_at<now()-interval '7 days';
 for h in select * from gimmi_market.health for update loop
  success:=null; next_job:=null;
  if h.url is null then
    begin
     perform id from public.requests where status='open' and not is_hidden limit 1;
     success:=true;
    exception when others then success:=false; end;
  else
    if h.job is not null then
      select coalesce(status_code=200 and (h.component<>'Сайт' or strpos(content,'id="home"')>0),false) into success from net._http_response where id=h.job;
      success:=coalesce(success,false);
    end if;
    begin
      next_job:=net.http_get(url:=h.url,timeout_milliseconds:=10000);
    exception when others then success:=false;end;
  end if;
  if (success is false and h.failures=1) or (success and h.failures>=2) then
   insert into public.notifications(recipient_id,title,body) select user_id,'Состояние ГИММИ',h.component||case when success then ' · работа восстановлена' else ' · две проверки подряд завершились ошибкой' end from public.hochu_admins;
  end if;
  update gimmi_market.health set job=next_job,started=now(),checked=case when success is not null then now() end,ok=success,failures=case when success is false then failures+1 else 0 end where component=h.component;
 end loop;
end $function$
;

