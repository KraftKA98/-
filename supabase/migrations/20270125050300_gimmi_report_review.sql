-- ГИММИ · новый аудит, п. 419: жалобы разбираются по одной — сам материал и два решения.
--
-- Экран «Разбор жалоб» (report-review-v164.js) показывает одну жалобу: причину и сколько она ждёт, слова жалобщика,
-- сам материал с фото, автора и его прошлые меры. Решения принимают прежние функции с прежними отказами:
-- «Нарушения нет» — hochu_admin_action_v10('dismiss_report'), мера — gimmi_moderate(…, p_report) (одна жалоба — одно
-- решение, п. 486). Уведомление автору уходит только после пяти секунд на отмену: экран не вызывает функцию раньше.
-- Здесь — то, чего серверу не хватало:
--   1) снимок материала в момент жалобы (gimmi_moderation.report_material): автор может исправить текст после жалобы,
--      а модератор должен видеть то, на что жаловались. Снимок делает прежняя проверка жалобы (BEFORE INSERT), новых
--      триггеров нет. Таблица закрыта от сайта; удаляется вместе с жалобой и вместе с аккаунтом автора;
--   2) gimmi_report_review — одна жалоба целиком: материал сейчас и «как было», автор, его прошлые меры, число других
--      открытых жалоб на то же. Без p_report отдаёт самую старую открытую, кроме перечисленных в p_skip.
-- Совместимость: выложенный сайт новую функцию не вызывает, прежние работают как раньше; жалоба подаётся так же.

create table gimmi_moderation.report_material (
  report_id uuid primary key references public.hochu_reports (id) on delete cascade deferrable initially deferred,
  author_id uuid references auth.users (id) on delete cascade,
  material jsonb not null,
  created_at timestamptz not null default now()
);
comment on table gimmi_moderation.report_material is
  'п. 419: материал (название, текст, пути фото) таким, каким он был в момент жалобы. Видит только модератор через gimmi_report_review';
create index report_material_author on gimmi_moderation.report_material (author_id);
alter table gimmi_moderation.report_material enable row level security;
revoke all on gimmi_moderation.report_material from public, anon, authenticated;

create or replace function public.hochu_validate_report_v10()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
revoke all on function public.hochu_validate_report_v10() from public, anon, authenticated;

create function public.gimmi_report_review(p_report uuid default null, p_skip uuid[] default '{}'::uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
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
comment on function public.gimmi_report_review(uuid, uuid[]) is
  'п. 419: одна жалоба для разбора — материал сейчас и в момент жалобы, автор и его прошлые меры. Только модератору';
revoke all on function public.gimmi_report_review(uuid, uuid[]) from public, anon;
grant execute on function public.gimmi_report_review(uuid, uuid[]) to authenticated;
