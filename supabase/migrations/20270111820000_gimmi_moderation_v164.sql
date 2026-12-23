-- ГИММИ 164.3.88 (аудит, пп. 170 и 179): меры модератора в одном месте.
--  • Скрыть и вернуть можно желание, предложение, отзыв и отдельное фото; ограничить — аккаунт.
--  • У каждой меры есть нарушенный пункт документов и пояснение; автор получает уведомление с ними.
--  • Предложение, отзыв и фото скрываются только при включённом переключателе moderate_items: действующее соглашение
--    (п. 14.3) и «Запрещённый контент» (п. 28.3) таких мер не называют. Включить — вместе с новой редакцией.
--  • Ограничение аккаунта напоминает о себе модератору через 90 дней.
create schema if not exists gimmi_moderation;
revoke all on schema gimmi_moderation from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_moderation', 'moderation', 'cascade', 'Меры модератора: пункты правил, скрытые фото')
on conflict (schema_name) do nothing;

insert into gimmi_v156_private.flags (key, enabled, description)
values ('moderate_items', false, 'п. 170: модератор может скрыть отдельное предложение, отзыв или фото. Включать вместе с новой редакцией соглашения (п. 14.3) и «Запрещённого контента» (п. 28.3)')
on conflict (key) do nothing;

create table gimmi_moderation.rules (
  code text primary key check (code ~ '^[a-z0-9_]{2,30}$'),
  title text not null check (char_length(title) between 5 and 160),
  url text not null,
  ord smallint not null
);
alter table gimmi_moderation.rules enable row level security;
revoke all on gimmi_moderation.rules from public, anon, authenticated;
insert into gimmi_moderation.rules (code, title, url, ord) values
  ('wish_offer', 'Правила площадки, раздел 1 «Какими должны быть желания и предложения»', 'rules.html', 1),
  ('forbidden', 'Правила площадки, раздел 2 «Что запрещено размещать и запрашивать»', 'prohibited.html', 2),
  ('talk', 'Правила площадки, раздел 3 «Общение»', 'rules.html', 3),
  ('safety', 'Правила площадки, раздел 4 «Безопасность сделок»', 'rules.html', 4),
  ('reviews', 'Правила площадки, раздел 5 «Отзывы»', 'rules.html', 5),
  ('crowd', 'Правила площадки, раздел 6 «Совместные покупки»', 'rules.html', 6),
  ('meets', 'Правила площадки, раздел 7 «Идём вместе»', 'rules.html', 7),
  ('photos', 'Правила размещения, раздел 4 «Размер, модель, фото и другие характеристики»', 'posting-rules.html', 8),
  ('personal', '«Запрещённый контент», п. 3.4: чужие персональные данные', 'prohibited.html', 9),
  ('rights', 'Пользовательское соглашение, п. 9.10: заявление правообладателя', 'terms.html', 10);

-- Скрытое фото: откуда снято и куда вернуть.
create table gimmi_moderation.hidden_photos (
  bucket text not null check (bucket in ('hochu-request-images', 'hochu-offer-images', 'hochu-avatars')),
  path text not null,
  author_id uuid not null references auth.users (id) on delete cascade,
  target_id uuid not null,
  place smallint not null default 1,
  rule text references gimmi_moderation.rules (code),
  reason text not null default '',
  hidden_by uuid references auth.users (id) on delete set null,
  hidden_at timestamptz not null default now(),
  primary key (bucket, path)
);
create index hidden_photos_author on gimmi_moderation.hidden_photos (author_id);
create index hidden_photos_target on gimmi_moderation.hidden_photos (target_id);
create index hidden_photos_by on gimmi_moderation.hidden_photos (hidden_by);
create index hidden_photos_rule on gimmi_moderation.hidden_photos (rule);
alter table gimmi_moderation.hidden_photos enable row level security;
revoke all on gimmi_moderation.hidden_photos from public, anon, authenticated;

alter table public.seller_reviews add column if not exists hidden_at timestamptz;
alter table public.hochu_suspensions add column if not exists rule text references gimmi_moderation.rules (code);
alter table public.hochu_suspensions add column if not exists reviewed_at timestamptz;
create index if not exists hochu_suspensions_rule on public.hochu_suspensions (rule);

-- Скрытый отзыв видят только его автор и модератор.
drop policy if exists seller_reviews_read_v8 on public.seller_reviews;
create policy seller_reviews_read_v8 on public.seller_reviews for select to authenticated
  using (hidden_at is null or buyer_id = (select auth.uid()) or (select public.hochu_is_admin()));

create or replace function public.gimmi_photo_hidden(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path = '' as $function$
  select exists (select 1 from gimmi_moderation.hidden_photos h where h.bucket = p_bucket and h.path = p_path)
$function$;
revoke all on function public.gimmi_photo_hidden(text, text) from public, anon;
grant execute on function public.gimmi_photo_hidden(text, text) to authenticated;

-- Фото предложения: покупателю скрытое не отдаётся даже по прямому адресу файла.
alter policy hochu_offer_files_read on storage.objects using (
  bucket_id = 'hochu-offer-images' and exists (
    select 1 from public.offers o join public.requests r on r.id = o.request_id
     where o.id = case when split_part(objects.name, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                       then split_part(objects.name, '/', 2)::uuid end
       and o.seller_id = case when split_part(objects.name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                              then split_part(objects.name, '/', 1)::uuid end
       and (o.seller_id = (select auth.uid())
            or (r.buyer_id = (select auth.uid()) and not public.gimmi_photo_hidden('hochu-offer-images', objects.name)))));

-- Модератор видит фото только того, на что пожаловались, и то, что сам скрыл.
create or replace function public.gimmi_moderation_photo(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path = '' as $function$
  select (select auth.uid()) is not null and coalesce(public.hochu_is_admin(), false) and (
    exists (select 1 from gimmi_moderation.hidden_photos h where h.bucket = p_bucket and h.path = p_path)
    or exists (select 1 from public.hochu_reports t
                where t.reported_user_id::text = split_part(p_path, '/', 1)
                  and case p_bucket
                        when 'hochu-avatars' then t.target_type = 'seller'
                        when 'hochu-request-images' then t.target_type = 'request' and t.target_id::text = split_part(p_path, '/', 2)
                        when 'hochu-offer-images' then (t.target_type = 'offer' and t.target_id::text = split_part(p_path, '/', 2))
                          or (t.target_type = 'message' and exists (select 1 from public.messages m where m.id = t.target_id and m.offer_id::text = split_part(p_path, '/', 2)))
                        else false end))
$function$;
revoke all on function public.gimmi_moderation_photo(text, text) from public, anon;
grant execute on function public.gimmi_moderation_photo(text, text) to authenticated;
drop policy if exists gimmi_moderation_photo_read on storage.objects;
create policy gimmi_moderation_photo_read on storage.objects for select to authenticated
  using (bucket_id in ('hochu-request-images', 'hochu-offer-images', 'hochu-avatars')
         and (select public.hochu_is_admin()) and public.gimmi_moderation_photo(bucket_id, name));

-- Уведомление автору о мере или о её отмене.
create or replace function gimmi_moderation.tell(p_user uuid, p_kind text, p_hide boolean, p_name text, p_rule text, p_reason text,
  p_request uuid default null, p_offer uuid default null, p_again boolean default false)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_title text; v_body text; v_rule text;
begin
  if p_user is null then return; end if;
  v_title := case p_kind
    when 'request' then case when p_hide then 'Желание скрыто модератором' else 'Желание снова видно' end
    when 'offer' then case when p_hide then 'Предложение скрыто модератором' else 'Предложение снова видно' end
    when 'review' then case when p_hide then 'Отзыв скрыт модератором' else 'Отзыв снова виден' end
    when 'photo' then case when p_hide then 'Фото скрыто модератором' else 'Фото снова видно' end
    else case when not p_hide then 'Ограничение аккаунта снято' when p_again then 'Ограничение аккаунта оставлено' else 'Аккаунт ограничен' end end;
  v_body := case when coalesce(p_name, '') <> '' then '«' || pg_catalog.left(p_name, 80) || '». ' else '' end;
  if p_hide then
    select r.title into v_rule from gimmi_moderation.rules r where r.code = p_rule;
    v_body := v_body || case when v_rule is not null then 'Нарушен пункт: ' || v_rule || '. ' else '' end
      || case when coalesce(p_reason, '') <> '' then 'Пояснение модератора: ' || p_reason || case when p_reason ~ '[.!?…]$' then ' ' else '. ' end else '' end
      || case when p_kind = 'user' then 'Пока ограничение действует, публиковать и писать нельзя. ' else '' end
      || case when p_kind in ('request', 'offer') then 'Возразить можно в карточке или в разделе «Поддержка».' else 'Возразить можно в разделе «Поддержка».' end;
  else
    v_body := v_body || 'Модератор отменил прежнее решение.';
  end if;
  insert into public.notifications (recipient_id, request_id, offer_id, title, body) values (p_user, p_request, p_offer, v_title, v_body);
end $function$;
revoke all on function gimmi_moderation.tell(uuid, text, boolean, text, text, text, uuid, uuid, boolean) from public, anon, authenticated;

-- Сама мера: проверка, запись, журнал, уведомление. Права проверяет вызывающая функция.
create or replace function gimmi_moderation.apply(p_kind text, p_target uuid, p_hide boolean, p_rule text, p_reason text, p_path text default null)
returns void language plpgsql security definer set search_path = '' as $function$
declare
  v_me uuid := auth.uid(); v_reason text := pg_catalog.btrim(coalesce(p_reason, '')); v_again boolean := false; v_n integer;
  v_req public.requests%rowtype; v_off public.offers%rowtype; v_rev public.seller_reviews%rowtype; v_ph gimmi_moderation.hidden_photos%rowtype;
  v_user uuid; v_name text; v_request uuid; v_offer uuid; v_bucket text; v_paths text[]; v_details jsonb;
begin
  if p_target is null or p_hide is null then raise exception 'Не указана цель действия' using errcode = '22023'; end if;
  if char_length(v_reason) > 500 then raise exception 'Пояснение — не длиннее 500 символов' using errcode = '22023'; end if;
  if p_hide and p_kind in ('offer', 'review', 'photo') and not gimmi_v156_private.flag('moderate_items') then
    raise exception 'Скрывать отдельное предложение, отзыв или фото можно после новой редакции соглашения: включи переключатель «moderate_items»' using errcode = '55000';
  end if;
  -- Изменение фото модератором не считается правкой условий (торги) и не требует повторной проверки файла.
  perform pg_catalog.set_config('gimmi.moderation', 'on', true);

  if p_kind = 'request' then
    select * into v_req from public.requests where id = p_target for update;
    if v_req.id is null then raise exception 'Заявка не найдена'; end if;
    if v_req.is_hidden is not distinct from p_hide then raise exception '%', case when p_hide then 'Заявка уже скрыта' else 'Заявка уже видима' end; end if;
    update public.requests set is_hidden = p_hide where id = p_target;
    -- Решение видно автору в карточке, оттуда же его можно обжаловать.
    update gimmi_v151_safety.queue set status = case when p_hide then 'rejected' else 'approved' end, reason = case when p_hide then nullif(v_reason, '') end,
           decided_by = v_me, decided_at = now(), updated_at = now() where request_id = p_target;
    if not found and p_hide then
      insert into gimmi_v151_safety.queue (kind, request_id, user_id, status, reason, decided_by, decided_at)
      values ('request', p_target, v_req.buyer_id, 'rejected', nullif(v_reason, ''), v_me, now());
    end if;
    v_user := v_req.buyer_id; v_name := v_req.title; v_request := p_target;

  elsif p_kind = 'offer' then
    select * into v_off from public.offers where id = p_target for update;
    if v_off.id is null then raise exception 'Предложение не найдено'; end if;
    if p_hide and exists (select 1 from public.deals d where d.offer_id = p_target) then
      raise exception 'По этому предложению уже есть сделка: скрыть его нельзя. Разбери претензию или ограничь аккаунт' using errcode = '55000';
    end if;
    if p_hide = not public.gimmi_offer_visible_v151(p_target) then raise exception '%', case when p_hide then 'Предложение уже скрыто' else 'Предложение уже видно' end; end if;
    update gimmi_v151_safety.queue set status = case when p_hide then 'rejected' else 'approved' end, reason = case when p_hide then nullif(v_reason, '') end,
           decided_by = v_me, decided_at = now(), updated_at = now() where offer_id = p_target;
    if not found then
      insert into gimmi_v151_safety.queue (kind, offer_id, user_id, status, reason, decided_by, decided_at)
      values ('offer', p_target, v_off.seller_id, 'rejected', nullif(v_reason, ''), v_me, now());
    end if;
    v_user := v_off.seller_id; v_offer := p_target; v_request := v_off.request_id;
    select r.title into v_name from public.requests r where r.id = v_off.request_id;

  elsif p_kind = 'review' then
    select * into v_rev from public.seller_reviews where id = p_target for update;
    if v_rev.id is null then raise exception 'Отзыв не найден'; end if;
    if (v_rev.hidden_at is not null) = p_hide then raise exception '%', case when p_hide then 'Отзыв уже скрыт' else 'Отзыв уже виден' end; end if;
    update public.seller_reviews set hidden_at = case when p_hide then now() end where id = p_target;
    v_user := v_rev.buyer_id;
    select r.title into v_name from public.deals d join public.requests r on r.id = d.request_id where d.id = v_rev.deal_id;

  elsif p_kind = 'photo' then
    if coalesce(p_path, '') = '' then raise exception 'Не указано фото' using errcode = '22023'; end if;
    if p_hide then
      if exists (select 1 from gimmi_moderation.hidden_photos h where h.path = p_path and h.target_id = p_target) then raise exception 'Фото уже скрыто'; end if;
      select * into v_req from public.requests where id = p_target and p_path = any (image_paths) for update;
      if v_req.id is not null then
        v_bucket := 'hochu-request-images'; v_user := v_req.buyer_id; v_name := v_req.title; v_request := p_target;
        v_n := array_position(v_req.image_paths, p_path);
        update public.requests set image_paths = array_remove(image_paths, p_path) where id = p_target;
      elsif exists (select 1 from public.offer_images i where i.offer_id = p_target and i.path = p_path) then
        select o.seller_id, r.title, r.id into v_user, v_name, v_request from public.offers o join public.requests r on r.id = o.request_id where o.id = p_target;
        v_bucket := 'hochu-offer-images'; v_offer := p_target; v_n := 1;
        delete from public.offer_images where offer_id = p_target and path = p_path;
      elsif exists (select 1 from public.profiles p where p.id = p_target and p.avatar_path = p_path) then
        v_bucket := 'hochu-avatars'; v_user := p_target; v_name := 'Фото профиля'; v_n := 1;
        update public.profiles set avatar_path = null where id = p_target;
      else
        raise exception 'Фото не найдено' using errcode = 'P0002';
      end if;
      insert into gimmi_moderation.hidden_photos (bucket, path, author_id, target_id, place, rule, reason, hidden_by)
      values (v_bucket, p_path, v_user, p_target, v_n, p_rule, v_reason, v_me);
    else
      delete from gimmi_moderation.hidden_photos where path = p_path and target_id = p_target returning * into v_ph;
      if v_ph.path is null then raise exception 'Фото не скрыто'; end if;
      v_user := v_ph.author_id; v_bucket := v_ph.bucket;
      if v_bucket = 'hochu-request-images' then
        select * into v_req from public.requests where id = p_target for update;
        if v_req.id is null then raise exception 'Желание не найдено'; end if;
        if cardinality(v_req.image_paths) >= 5 then raise exception 'У желания уже пять фото — вернуть это некуда'; end if;
        v_paths := v_req.image_paths[1 : v_ph.place - 1] || p_path || v_req.image_paths[v_ph.place :];
        update public.requests set image_paths = v_paths where id = p_target;
        v_name := v_req.title; v_request := p_target;
      elsif v_bucket = 'hochu-offer-images' then
        select r.title, r.id into v_name, v_request from public.offers o join public.requests r on r.id = o.request_id where o.id = p_target;
        if v_request is null then raise exception 'Предложение не найдено'; end if;
        insert into public.offer_images (offer_id, path) values (p_target, p_path);
        v_offer := p_target;
      else
        update public.profiles set avatar_path = p_path where id = p_target and avatar_path is null;
        v_name := 'Фото профиля';
      end if;
    end if;

  elsif p_kind = 'user' then
    if p_target = v_me then raise exception 'Нельзя заблокировать себя'; end if;
    if exists (select 1 from public.hochu_owners where user_id = p_target) then raise exception 'Нельзя заблокировать владельца'; end if;
    if exists (select 1 from public.hochu_admins where user_id = p_target) and not coalesce(public.hochu_is_owner_v11(), false) then
      raise exception 'Нельзя заблокировать администратора';
    end if;
    if not exists (select 1 from auth.users where id = p_target) then raise exception 'Пользователь не найден'; end if;
    if p_hide then
      v_again := exists (select 1 from public.hochu_suspensions where user_id = p_target);
      insert into public.hochu_suspensions (user_id, reason, rule) values (p_target, v_reason, p_rule)
      on conflict (user_id) do update set reason = excluded.reason, rule = excluded.rule, reviewed_at = now();
    else
      delete from public.hochu_suspensions where user_id = p_target;
      if not found then raise exception 'Аккаунт уже не ограничен'; end if;
    end if;
    v_user := p_target;
  else
    raise exception 'Неизвестный вид материала' using errcode = '22023';
  end if;
  perform pg_catalog.set_config('gimmi.moderation', '', true);

  v_details := pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('reason', nullif(v_reason, ''), 'rule', p_rule, 'path', p_path, 'again', case when v_again then true end));
  insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details)
  values (v_me, case when p_kind = 'user' then case when p_hide then 'suspend_user' else 'unsuspend_user' end
                     else case when p_hide then 'hide_' else 'show_' end || p_kind end, p_target, v_details);
  perform gimmi_moderation.tell(v_user, p_kind, p_hide, v_name, p_rule, v_reason, v_request, v_offer, v_again);
end $function$;
revoke all on function gimmi_moderation.apply(text, uuid, boolean, text, text, text) from public, anon, authenticated;

-- Единственный вход для панели модератора.
create or replace function public.gimmi_moderate(p_kind text, p_target uuid, p_hide boolean, p_rule text default null, p_reason text default '',
  p_path text default null, p_report uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_reason text := pg_catalog.btrim(coalesce(p_reason, '')); v_closed integer := 0;
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  if p_hide then
    if not exists (select 1 from gimmi_moderation.rules r where r.code = p_rule) then raise exception 'Выбери нарушенный пункт правил' using errcode = '22023'; end if;
    if char_length(v_reason) < 8 then raise exception 'Поясни решение (8–500 символов) — пояснение увидит автор' using errcode = '22023'; end if;
  end if;
  perform gimmi_moderation.apply(p_kind, p_target, p_hide, case when p_hide then p_rule end, v_reason, p_path);
  if p_hide and p_report is not null then
    -- Жалоба и другие открытые жалобы на то же самое решены этой мерой.
    update public.hochu_reports t set status = 'resolved', reviewed_at = now()
      from public.hochu_reports s where s.id = p_report and t.target_type = s.target_type and t.target_id = s.target_id and t.status = 'new';
    get diagnostics v_closed = row_count;
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'closed', v_closed);
end $function$;
revoke all on function public.gimmi_moderate(text, uuid, boolean, text, text, text, uuid) from public, anon;
grant execute on function public.gimmi_moderate(text, uuid, boolean, text, text, text, uuid) to authenticated;

-- Материал глазами модератора: текст, фото, прежние меры и список пунктов.
create or replace function public.gimmi_moderation_card(p_kind text, p_target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare v_kind text := p_kind; v_id uuid := p_target; v jsonb; v_photos jsonb := '[]'::jsonb; v_bucket text;
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  if v_kind = 'message' then
    select m.offer_id into v_id from public.messages m where m.id = p_target; v_kind := 'offer';
  end if;
  if v_kind = 'request' then
    v_bucket := 'hochu-request-images';
    select jsonb_build_object('author_id', r.buyer_id, 'title', r.title, 'text', pg_catalog.left(r.description, 1000), 'hidden', r.is_hidden) into v from public.requests r where r.id = v_id;
    select coalesce(jsonb_agg(jsonb_build_object('path', p, 'hidden', false) order by n), '[]'::jsonb) into v_photos
      from public.requests r, unnest(r.image_paths) with ordinality u(p, n) where r.id = v_id;
  elsif v_kind = 'offer' then
    v_bucket := 'hochu-offer-images';
    select jsonb_build_object('author_id', o.seller_id, 'title', r.title, 'text', pg_catalog.left(o.description, 1000), 'price', o.price,
             'hidden', not public.gimmi_offer_visible_v151(o.id), 'deal', exists (select 1 from public.deals d where d.offer_id = o.id)) into v
      from public.offers o join public.requests r on r.id = o.request_id where o.id = v_id;
    select coalesce(jsonb_agg(jsonb_build_object('path', i.path, 'hidden', false) order by i.created_at), '[]'::jsonb) into v_photos from public.offer_images i where i.offer_id = v_id;
  elsif v_kind = 'review' then
    select jsonb_build_object('author_id', s.buyer_id, 'title', 'Отзыв: ' || s.rating || ' из 5', 'text', coalesce(s.comment, ''), 'hidden', s.hidden_at is not null) into v
      from public.seller_reviews s where s.id = v_id;
  elsif v_kind = 'seller' then
    v_bucket := 'hochu-avatars';
    select jsonb_build_object('author_id', p.id, 'title', coalesce(p.display_name, 'Пользователь'), 'text', pg_catalog.left(coalesce(p.about, ''), 1000),
             'hidden', exists (select 1 from public.hochu_suspensions s where s.user_id = p.id)) into v from public.profiles p where p.id = v_id;
    select coalesce(jsonb_agg(jsonb_build_object('path', p.avatar_path, 'hidden', false)), '[]'::jsonb) into v_photos from public.profiles p where p.id = v_id and p.avatar_path is not null;
  else
    raise exception 'Неизвестный вид материала' using errcode = '22023';
  end if;
  if v is null then raise exception 'Материал не найден: возможно, автор уже удалил его' using errcode = 'P0002'; end if;
  return v || jsonb_build_object('kind', v_kind, 'id', v_id, 'bucket', v_bucket, 'items_on', gimmi_v156_private.flag('moderate_items'),
    'author_name', coalesce((select p.display_name from public.profiles p where p.id = (v ->> 'author_id')::uuid), 'Пользователь'),
    'author_limited', exists (select 1 from public.hochu_suspensions s where s.user_id = (v ->> 'author_id')::uuid),
    'photos', v_photos || coalesce((select jsonb_agg(jsonb_build_object('path', h.path, 'hidden', true) order by h.hidden_at)
      from gimmi_moderation.hidden_photos h where h.target_id = v_id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('action', a.action, 'at', a.created_at, 'reason', a.details ->> 'reason',
        'rule', (select r.title from gimmi_moderation.rules r where r.code = a.details ->> 'rule')) order by a.id desc)
      from (select * from public.hochu_admin_audit_v16 x where x.target_id = v_id and x.action ~ '^(hide|show|suspend|unsuspend)_' order by x.id desc limit 20) a), '[]'::jsonb),
    'rules', (select jsonb_agg(jsonb_build_object('code', r.code, 'title', r.title) order by r.ord) from gimmi_moderation.rules r));
end $function$;
revoke all on function public.gimmi_moderation_card(text, uuid) from public, anon;
grant execute on function public.gimmi_moderation_card(text, uuid) to authenticated;

-- Ограниченные аккаунты: кто, за что, с какого дня и пора ли пересмотреть (90 дней).
create or replace function public.gimmi_suspensions()
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'name', coalesce(p.display_name, 'Пользователь'), 'reason', s.reason, 'rule', s.rule,
      'rule_title', r.title, 'created_at', s.created_at, 'reviewed_at', s.reviewed_at,
      'due', coalesce(s.reviewed_at, s.created_at) < now() - interval '90 days') order by coalesce(s.reviewed_at, s.created_at))
    from (select * from public.hochu_suspensions order by created_at desc limit 200) s
    left join public.profiles p on p.id = s.user_id left join gimmi_moderation.rules r on r.code = s.rule), '[]'::jsonb);
end $function$;
revoke all on function public.gimmi_suspensions() from public, anon;
grant execute on function public.gimmi_suspensions() to authenticated;

-- Прежние входы делают то же самое через общую меру: автор получает уведомление, откуда бы ни действовал модератор.
create or replace function public.hochu_admin_action_v10(p_action text, p_target uuid, p_reason text default ''::text)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_admin uuid := auth.uid(); v_reason text := pg_catalog.btrim(coalesce(p_reason, ''));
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
    update public.hochu_reports set status = case p_action when 'resolve_report' then 'resolved' else 'dismissed' end, reviewed_at = now()
     where id = p_target and status is distinct from case p_action when 'resolve_report' then 'resolved' else 'dismissed' end;
    if not found then raise exception '%', case p_action when 'resolve_report' then 'Жалоба не найдена или уже рассмотрена' else 'Жалоба не найдена или уже отклонена' end; end if;
    insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details) values (v_admin, p_action, p_target, '{}'::jsonb);
  else
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
end $function$;

create or replace function public.hochu_owner_user_action_v12(p_action text, p_user_id uuid, p_reason text default ''::text)
returns void language plpgsql security definer set search_path = '' as $function$
begin
  if auth.uid() is null or not public.hochu_is_owner_v11() then raise exception 'Owner access required'; end if;
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then raise exception 'User not found'; end if;
  if exists (select 1 from public.hochu_owners where user_id = p_user_id) then raise exception 'Cannot modify an owner'; end if;
  case p_action
  when 'add_admin' then insert into public.hochu_admins (user_id) values (p_user_id) on conflict (user_id) do nothing;
  when 'remove_admin' then delete from public.hochu_admins where user_id = p_user_id;
  when 'suspend' then
    if length(trim(coalesce(p_reason, ''))) < 4 then raise exception 'Reason is too short'; end if;
    perform gimmi_moderation.apply('user', p_user_id, true, null, trim(p_reason));
  when 'unsuspend' then
    if exists (select 1 from public.hochu_suspensions where user_id = p_user_id) then perform gimmi_moderation.apply('user', p_user_id, false, null, ''); end if;
  else raise exception 'Unsupported action';
  end case;
end $function$;

-- Точечные правки прежних функций: одна замена в тексте, иначе — остановка.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Фото, которое снял модератор: торги не мешают, автор не вернёт тот же файл сам.
select pg_temp.patch('hochu_auction_private.guard_request_terms()', 'exists(select 1 from hochu_auction_private.auctions where request_id=old.id) then',
  'exists(select 1 from hochu_auction_private.auctions where request_id=old.id) and coalesce(current_setting(''gimmi.moderation'',true),'''')<>''on'' then');
select pg_temp.patch('gimi_private.require_request_images_v116()', 'begin
  if not coalesce(', 'begin
  if coalesce(current_setting(''gimmi.moderation'', true), '''') = ''on'' then return new; end if;
  if exists (select 1 from gimmi_moderation.hidden_photos h where h.bucket = ''hochu-request-images'' and h.path = any (new.image_paths)) then
    raise exception ''Это фото скрыл модератор. Добавь другое'' using errcode = ''22023'';
  end if;
  if not coalesce(');
select pg_temp.patch('gimi_private.require_offer_image_v116()', 'begin
  if not coalesce(', 'begin
  if coalesce(current_setting(''gimmi.moderation'', true), '''') = ''on'' then return new; end if;
  if exists (select 1 from gimmi_moderation.hidden_photos h where h.bucket = ''hochu-offer-images'' and h.path = new.path) then
    raise exception ''Это фото скрыл модератор. Добавь другое'' using errcode = ''22023'';
  end if;
  if not coalesce(');
select pg_temp.patch('gimi_private.require_profile_image_v133()', 'begin
  if not coalesce(', 'begin
  if coalesce(current_setting(''gimmi.moderation'', true), '''') = ''on'' then return new; end if;
  if new.avatar_path is not null and exists (select 1 from gimmi_moderation.hidden_photos h where h.bucket = ''hochu-avatars'' and h.path = new.avatar_path) then
    raise exception ''Это фото скрыл модератор. Добавь другое'' using errcode = ''22023'';
  end if;
  if not coalesce(');

-- Скрытый отзыв не попадает ни в списки, ни в оценки, ни в доверие продавца.
select pg_temp.patch('public.hochu_seller_reputation_v18(uuid)', 'and sr.rating between 1 and 5)', 'and sr.rating between 1 and 5 and sr.hidden_at is null)');
select pg_temp.patch('gimmi_v157_private.review_counted(uuid)', 'where sr.id = p_review_id)', 'where sr.id = p_review_id and sr.hidden_at is null)');
select pg_temp.patch('gimmi_v151_trust.compute(uuid)', 'and sr.buyer_id = dl.buyer_id and sr.rating between 1 and 5', 'and sr.buyer_id = dl.buyer_id and sr.rating between 1 and 5 and sr.hidden_at is null');
select pg_temp.patch('hochu_saved_seller_private.mine()', 'where sr.rating between 1 and 5 group by', 'where sr.rating between 1 and 5 and sr.hidden_at is null group by');
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)', 'and sr.seller_id=id and dd.seller_id=id', 'and sr.seller_id=id and dd.seller_id=id and sr.hidden_at is null');
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)', 'dr.status=''completed'' where sr.seller_id=actor)', 'dr.status=''completed'' where sr.seller_id=actor and sr.hidden_at is null)', 2);
select pg_temp.patch('public.gimmi_account_snapshot()', 'from public.seller_reviews s order by', 'from public.seller_reviews s where s.hidden_at is null or s.buyer_id = v_uid order by');
select pg_temp.patch('public.gimmi_review_extras(uuid)', 'where a.seller_id = p_seller)', 'where a.seller_id = p_seller and exists (select 1 from public.seller_reviews s where s.id = a.review_id and s.hidden_at is null))');
-- Во входящих модератора — ограничения, которые пора пересмотреть.
select pg_temp.patch('public.gimmi_moderation_inbox_v158()', 'from hochu_social_private.campaigns where status = ''pending''', 'from hochu_social_private.campaigns where status = ''pending''
      union all select 9, ''suspensions'', count(*), min(coalesce(reviewed_at, created_at)) from public.hochu_suspensions where coalesce(reviewed_at, created_at) < now() - interval ''90 days''');
