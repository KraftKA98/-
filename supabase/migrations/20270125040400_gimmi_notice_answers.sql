-- Новый аудит, п. 473: человек узнаёт ответ, которого ждёт.
-- Было: модератор решил заявку на проверку, владелец включил тариф, магазин позвал в команду или попросил контакты,
-- покупатель ответил на запрос, сотруднику назначили желание, появился комментарий, жалобу рассмотрели — уведомлений не было.
-- Стало: по одному уведомлению нужному человеку. Записывает его очередь (задание outbox:notice, обработчик
-- gimmi_outbox.notice), а не триггер: gimmi_outbox.tell(кому, вид, номер, заголовок, текст, желание, «не чаще чем»).
--   • проверка продавца: «Проверка пройдена» / «Проверка не пройдена» с причиной / «Знак проверки снят» — kind 'verified';
--   • тариф: «Тариф включён» до такого-то числа — kind 'plan'; владельцу площадки — «Новая заявка на тариф»;
--   • команда: «Приглашение в команду» (на сайте — «Принять» и «Отказаться») — kind 'invite'; ответ владельцу — kind 'team';
--     правила команды — public.gimmi_team (п. 592): её собственные уведомления («Роль в команде изменена», «Новый сотрудник
--     в команде», «Сотрудник вышел из команды») не повторяем, им добавлены только kind 'team' и номер магазина;
--   • контакты: «Магазин просит твои контакты» (на сайте — «Показать» и «Не показывать») — kind 'contact';
--     ответ магазину — kind 'lead'; одно и то же решение второй раз не уведомляет;
--   • «Тебе назначили желание» — kind 'task' (только при смене исполнителя); «Новый комментарий» — kind 'comment' / 'post',
--     не чаще раза в час на одно обсуждение, пока прежнее не прочитано;
--   • жалоба: «Мы проверили твою жалобу»: приняты меры или нарушений не нашли, без подробностей о наказании — kind 'reported'.
-- Повторное решение функции базы и раньше отклоняли (заявка уже решена, жалоба уже закрыта) — второго уведомления нет.
-- Совместимость: прежняя страница получает эти уведомления в колокольчик без кнопок; сами действия не менялись.
-- Откат: supabase/rollback/20270125040400_gimmi_notice_answers_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- ---------- 1. Очередь ----------
-- Уведомление о решении — заданием очереди: сбой уведомления не срывает само решение.
create or replace function gimmi_outbox.tell(p_user uuid, p_kind text, p_ref uuid, p_title text, p_body text, p_request uuid default null, p_once interval default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return; end if;
  perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user', p_user, 'title', left(p_title, 120), 'body', left(p_body, 500),
    'request', p_request, 'link', jsonb_strip_nulls(jsonb_build_object('kind', p_kind, 'ref', p_ref, 'once', p_once))));
exception when others then
  raise warning 'уведомление не поставлено в очередь: %', sqlerrm;
end $$;
revoke all on function gimmi_outbox.tell(uuid, text, uuid, text, text, uuid, interval) from public, anon, authenticated;

-- «Не чаще чем»: такое же непрочитанное уведомление о том же объекте уже есть — второе не пишем.
select pg_temp.patch('gimmi_outbox.notice(jsonb)',
  $$  insert into public.notifications (recipient_id, kind, ref, title, body, offer_id, request_id, created_at)$$,
  $$  if l ? 'once' and exists (select 1 from public.notifications x
       where x.recipient_id = (p ->> 'user')::uuid and x.title = p ->> 'title' and x.kind = l ->> 'kind' and x.read_at is null
         and x.ref is not distinct from (l ->> 'ref')::uuid and x.request_id is not distinct from (p ->> 'request')::uuid
         and x.created_at > now() - (l ->> 'once')::interval) then
    return 'такое уведомление уже ждёт прочтения';
  end if;
  insert into public.notifications (recipient_id, kind, ref, title, body, offer_id, request_id, created_at)$$);

-- ---------- 2. Проверка продавца ----------
select pg_temp.patch('public.hochu_verification_review_v181(uuid,text,text,text,text)',
  $$ VALUES(p_seller_id,v_admin,p_decision,v_note||CASE WHEN v_same IS NOT NULL THEN ' Повтор реквизитов, подтверждены у '||v_same||': '||v_repeat ELSE '' END);
$$,
  $$ VALUES(p_seller_id,v_admin,p_decision,v_note||CASE WHEN v_same IS NOT NULL THEN ' Повтор реквизитов, подтверждены у '||v_same||': '||v_repeat ELSE '' END);
 -- Новый аудит, п. 473: продавец узнаёт решение сразу.
 PERFORM gimmi_outbox.tell(p_seller_id,'verified',NULL,
  CASE p_decision WHEN 'approve' THEN 'Проверка пройдена' WHEN 'reject' THEN 'Проверка не пройдена' ELSE 'Знак проверки снят' END,
  CASE p_decision WHEN 'approve' THEN 'На твоей карточке появился знак проверенного продавца. Покупатели видят его в предложениях.'
   WHEN 'reject' THEN 'Причина: '||pg_catalog.rtrim(v_note,'. ')||'. Исправь данные и отправь заявку ещё раз.'
   ELSE 'Причина: '||pg_catalog.rtrim(v_note,'. ')||'. Чтобы вернуть знак, отправь заявку ещё раз.' END);
$$);

-- ---------- 3. Тариф, команда, контакты, задачи ----------
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$insert into hochu_social_private.plan_requests(user_id,plan,note) values(v_actor,p_data->>'plan',coalesce(p_data->>'note',''));return '{}'::jsonb;$$,
  $$insert into hochu_social_private.plan_requests(user_id,plan,note) values(v_actor,p_data->>'plan',coalesce(p_data->>'note',''));
  perform gimmi_outbox.tell(o.user_id,'owner',null,'Новая заявка на тариф','Продавец просит тариф '||case p_data->>'plan' when 'pro' then 'PRO' else 'Business' end||'. Открой «Заявки на тариф» в панели владельца.') from public.hochu_owners o where o.user_id<>v_actor;
  return '{}'::jsonb;$$);
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$update hochu_social_private.plan_requests set status='approved' where user_id=v_user and status='pending';return '{}'::jsonb;$$,
  $$update hochu_social_private.plan_requests set status='approved' where user_id=v_user and status='pending';
   perform gimmi_outbox.tell(v_user,'plan',null,'Тариф включён','Тариф «'||case p_data->>'plan' when 'pro' then 'PRO' when 'business' then 'Business' else 'Бесплатный' end||'» действует до '||gimmi_market.day_text(clock_timestamp()+make_interval(days=>(p_data->>'days')::integer))||'. Инструменты — в кабинете продавца.');
   return '{}'::jsonb;$$);
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$update hochu_social_private.lead_access set contact_status=case when coalesce((p_data->>'approve')::boolean,false) then 'approved' else 'declined' end where shop_id=v_shop and request_id=v_id;return '{}'::jsonb;$$,
  $$update hochu_social_private.lead_access set contact_status=case when coalesce((p_data->>'approve')::boolean,false) then 'approved' else 'declined' end where shop_id=v_shop and request_id=v_id
   and contact_status is distinct from case when coalesce((p_data->>'approve')::boolean,false) then 'approved' else 'declined' end;
  if found then perform gimmi_outbox.tell(s.owner_id,'lead',v_shop,case when coalesce((p_data->>'approve')::boolean,false) then 'Покупатель открыл контакты' else 'Покупатель не стал показывать контакты' end,
   case when coalesce((p_data->>'approve')::boolean,false) then 'Контакты — в «Квалифицированных заявках» магазина «'||left(s.name,80)||'».' else 'Запрос магазина «'||left(s.name,80)||'» отклонён. Написать покупателю можно через предложение.' end,v_id)
   from hochu_growth_private.shops s where s.id=v_shop;end if;
  return '{}'::jsonb;$$);
-- Команда (правила — public.gimmi_team, п. 592): приглашение и ответ на него уведомлений не давали — добавляем;
-- три уведомления, которые команда уже пишет сама («Роль в команде изменена», «Новый сотрудник в команде»,
-- «Сотрудник вышел из команды»), не повторяем — им только вид и номер магазина, чтобы кнопка вела в команду.
select pg_temp.patch('public.gimmi_team(text,jsonb)',
  $$    on conflict (shop_id, user_id) do update set role = excluded.role, status = 'pending', asked_role = null, decided_at = null;
    return jsonb_build_object('status', 'pending');$$,
  $$    on conflict (shop_id, user_id) do update set role = excluded.role, status = 'pending', asked_role = null, decided_at = null;
    perform gimmi_outbox.tell(v_user, 'invite', v_shop, 'Приглашение в команду', '«' || left(s.name, 80) || '» приглашает тебя в команду магазина: роль — ' || case v_role when 'manager' then 'менеджер' else 'наблюдатель' end || '. Прими приглашение или откажись.');
    return jsonb_build_object('status', 'pending');$$);
select pg_temp.patch('public.gimmi_team(text,jsonb)',
  $$        update hochu_social_private.team x set asked_role = v_role where x.shop_id = v_shop and x.user_id = v_user;
$$,
  $$        update hochu_social_private.team x set asked_role = v_role where x.shop_id = v_shop and x.user_id = v_user;
        perform gimmi_outbox.tell(v_user, 'invite', v_shop, 'Приглашение в команду', '«' || left(s.name, 80) || '» предлагает тебе новую роль в команде: менеджер. Прими приглашение или откажись — до ответа ты остаёшься наблюдателем.');
$$);
select pg_temp.patch('public.gimmi_team(text,jsonb)',
  $$       where x.shop_id = v_shop and x.user_id = v_me;
    end if;
    return '{}'::jsonb;
  end if;
$$,
  $$       where x.shop_id = v_shop and x.user_id = v_me;
    end if;
    perform gimmi_outbox.tell(s.owner_id, 'team', v_shop, case when coalesce((v_data->>'accept')::boolean, false) then 'Приглашение в команду принято' else 'Приглашение в команду отклонено' end,
      '«' || left(gimi_v120_private.shown_name(v_shop, v_me), 80) || '» ' || case when coalesce((v_data->>'accept')::boolean, false) then 'теперь в команде' else 'не будет работать в команде' end || ' магазина «' || left(s.name, 80) || '».');
    return '{}'::jsonb;
  end if;
$$);
select pg_temp.patch('public.gimmi_team(text,jsonb)',
  $$        insert into public.notifications (recipient_id, title, body)
        values (v_user, 'Роль в команде изменена',$$,
  $$        insert into public.notifications (recipient_id, kind, ref, title, body)
        values (v_user, 'team', v_shop, 'Роль в команде изменена',$$);
select pg_temp.patch('public.gimmi_team(text,jsonb)',
  $$    insert into public.notifications (recipient_id, title, body)
    values (s.owner_id, 'Новый сотрудник в команде',$$,
  $$    insert into public.notifications (recipient_id, kind, ref, title, body)
    values (s.owner_id, 'team', v_shop, 'Новый сотрудник в команде',$$);
select pg_temp.patch('public.gimmi_team(text,jsonb)',
  $$  insert into public.notifications (recipient_id, title, body)
  values (s.owner_id, 'Сотрудник вышел из команды',$$,
  $$  insert into public.notifications (recipient_id, kind, ref, title, body)
  values (s.owner_id, 'team', v_shop, 'Сотрудник вышел из команды',$$);
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$   insert into hochu_social_private.tasks(shop_id,request_id,assignee_id,due_at) values(v_shop,v_id,v_user,nullif(p_data->>'due_at','')::timestamptz) on conflict(shop_id,request_id) do update set assignee_id=excluded.assignee_id,due_at=excluded.due_at;return '{}'::jsonb;$$,
  $$   select t.assignee_id as was into v_row from hochu_social_private.tasks t where t.shop_id=v_shop and t.request_id=v_id;
   insert into hochu_social_private.tasks(shop_id,request_id,assignee_id,due_at) values(v_shop,v_id,v_user,nullif(p_data->>'due_at','')::timestamptz) on conflict(shop_id,request_id) do update set assignee_id=excluded.assignee_id,due_at=excluded.due_at;
   if v_user is not null and v_user is distinct from v_row.was then
    perform gimmi_outbox.tell(v_user,'task',v_shop,'Тебе назначили желание','Оно ждёт в задачах магазина «'||left(s.name,80)||'»'||coalesce('. Срок — '||gimmi_market.day_text(nullif(p_data->>'due_at','')::timestamptz),'')||'.',v_id)
    from hochu_growth_private.shops s where s.id=v_shop;
   end if;
   return '{}'::jsonb;$$);
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  $$   insert into hochu_social_private.lead_access(shop_id,request_id) values(v_shop,v_id) on conflict do nothing;return '{}'::jsonb;$$,
  $$   insert into hochu_social_private.lead_access(shop_id,request_id) values(v_shop,v_id) on conflict do nothing;
   if found then perform gimmi_outbox.tell(r.buyer_id,'contact',v_shop,'Магазин просит твои контакты','«'||left(s.name,80)||'» хочет связаться с тобой по этому желанию. Без твоего согласия магазин контакты не увидит.',v_id)
    from public.requests r, hochu_growth_private.shops s where r.id=v_id and s.id=v_shop;end if;
   return '{}'::jsonb;$$);

-- ---------- 4. Комментарий ----------
select pg_temp.patch('hochu_social_private.social(text,jsonb)',
  $$  insert into hochu_social_private.comments(author_id,target_kind,target_id,body) values(v_actor,v_kind,v_id,v_body);return '{}'::jsonb;$$,
  $$  insert into hochu_social_private.comments(author_id,target_kind,target_id,body) values(v_actor,v_kind,v_id,v_body);
  if v_owner<>v_actor and not hochu_workspace_private.blocked(v_owner,v_actor) then
   perform gimmi_outbox.tell(v_owner,case v_kind when 'wish' then 'comment' else 'post' end,case v_kind when 'wish' then null else v_id end,'Новый комментарий',
    '«'||left(coalesce((select p.display_name from public.profiles p where p.id=v_actor),'Участник'),60)||'»: '||left(v_body,300),case v_kind when 'wish' then v_id end,interval '1 hour');
  end if;
  return '{}'::jsonb;$$);

-- ---------- 5. Жалоба ----------
select pg_temp.patch('public.hochu_admin_action_v10(text,uuid,text)',
  $$    insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details) values (v_admin, p_action, p_target, '{}'::jsonb);
$$,
  $$    insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details) values (v_admin, p_action, p_target, '{}'::jsonb);
    -- Новый аудит, п. 473: заявитель узнаёт итог; кого и как наказали — не раскрываем.
    if v_rep.reporter_id <> v_admin then
      perform gimmi_outbox.tell(v_rep.reporter_id, 'reported', p_target, 'Мы проверили твою жалобу',
        'Жалоба на ' || case v_rep.target_type when 'request' then 'желание' when 'seller' then 'продавца' when 'offer' then 'предложение' when 'meet' then 'встречу'
          when 'crowd' then 'совместную покупку' when 'review' then 'отзыв' else 'переписку' end || ' от ' || gimmi_market.day_text(v_rep.created_at) || ': '
        || case p_action when 'resolve_report' then 'приняты меры. Спасибо, что помогаешь держать ГИММИ честным.'
           else 'нарушений не нашли. Если есть новые подробности, напиши в поддержку.' end);
    end if;
$$);
