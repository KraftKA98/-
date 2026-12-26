-- Новый аудит, п. 563: именем команды ГИММИ никто другой не назовётся.
-- 1. Имя профиля сравнивается со словами команды (регистр, похожие буквы, разрядка и повторы букв не помогают). Не подходит —
--    понятный отказ; при создании профиля вместо отказа ставится нейтральное имя, чтобы вход не сломался.
--    Имя, которое не меняют, не проверяется: остальные поля профиля сохраняются как раньше.
-- 2. Ложный отказ («ООО „Поддержка плюс“») снимает модератор по обращению: gimmi_names('allow'), таблица gimmi_moderation.names_allowed.
-- 3. Уже заданные имена: gimmi_names('list'), «разрешить» или «заменить на нейтральное»; владельцу — одно уведомление, если такие есть.
-- 4. Личные чаты: знак команды и дата регистрации собеседника приходят с сервера.
-- 5. Правила чата: просьба прислать цифры из приложения и просьба переслать письмо.
-- Откат: supabase/rollback/20270123010500_gimmi_team_names_rollback.sql

-- Имя в виде для сравнения: без регистра, значков над буквами, разрядки; похожие буквы других алфавитов приведены к простым.
create or replace function gimmi_moderation.name_fold(p text)
returns text language plpgsql immutable parallel safe set search_path = '' as $function$
declare t text;
begin
  t := pg_catalog.lower(normalize(pg_catalog.left(coalesce(p, ''), 200), NFKD) collate "default");
  t := pg_catalog.regexp_replace(t, '[\u0300-\u036F]', '', 'g');
  t := pg_catalog.translate(t, 'ᴀʙᴄᴅᴇɢʜɪᴋʟᴍɴᴏᴘʀᴛᴜᴠʏᴢıαβγδεηικλμνοπρτυφχіѕјһӏєґԁ', 'abcdeghiklmnoprtuvyziавгдениклмнопртуфхиsиниегд');
  t := pg_catalog.regexp_replace(t, '[^а-яa-z0-9 ]+', '.', 'g');
  return gimmi_v151_safety.norm(t);
end $function$;

-- Что не так с именем: hidden — невидимые знаки, tick — галочка проверки, team — слова команды; null — имя подходит.
create or replace function gimmi_moderation.name_problem(p text)
returns text language plpgsql immutable parallel safe set search_path = '' as $function$
declare
  -- Невидимый соединитель законен только внутри составного эмодзи.
  v_raw text := pg_catalog.regexp_replace(coalesce(p, ''), '([\u2190-\u2BFF\uFE0F\U0001F000-\U0001FAFF])\u200D(?=[\u2190-\u2BFF\U0001F000-\U0001FAFF])', '\1', 'g');
  f text; cy text; la text;
begin
  if v_raw ~ '[\u0001-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u2800\u3164\uFEFF\uFFA0\uFFF9-\uFFFB\U000E0000-\U000E007F]' then return 'hidden'; end if;
  if v_raw ~ '[\u221A\u2611\u2705\u2713\u2714\U0001F5F8\U0001F5F9]' then return 'tick'; end if;
  f := gimmi_moderation.name_fold(p);
  cy := pg_catalog.translate(f, 'abcdefghiklmnoprstuvxyz013456', 'авсдефгниклмноргстивхузоизчсб');
  la := pg_catalog.translate(f, 'авеикмнорстух013456', 'abeukmhopctyxoieasb');
  if cy ~ 'г[иу]+м{2,}[иу](?!ск([^а-я]|$))' or cy ~ '(^|[^а-я])г[иу]+[ .]?м+[ .]?м*[ .]?[иу]+([^а-я]|$)'
    or la ~ 'g[iy]+m{2,}[iy](?!ck([^a-z]|$))' or la ~ '(^|[^a-z])g[iy]+m+[iy]+([^a-z]|$)' then return 'team'; end if;
  cy := pg_catalog.regexp_replace(cy, '(.)\1+', '\1', 'g');
  la := pg_catalog.regexp_replace(la, '(.)\1+', '\1', 'g');
  if cy ~ '[прн]од[ .]?д?ержк|(^|[^а-я])админ|моде[рг]ато[рг]|моде[рг]аци|сл[уи]ж[бв][а-я]*[ .]*[бв]езо[прн]асн|(^|[^а-я])официал[ьв]н|[прн][рг]ове[рг]ен(ы[ие]|ая|ое|ого)|ве[рг]ифици[рг]ован'
    or la ~ '(^|[^a-z])admin|suport|moderator|moderation|(^|[^a-z])oficial|verified' then return 'team'; end if;
  return null;
end $function$;

-- Нейтральное имя: одно и то же для одного человека, из номера профиля его не узнать.
create or replace function gimmi_moderation.neutral_name(p_user uuid)
returns text language sql immutable parallel safe set search_path = '' as $function$
  select 'Покупатель ' || (1000 + pg_catalog.abs(pg_catalog.hashtextextended(p_user::text, 4821) % 9000))::text
$function$;

-- Имена, которые модератор разрешил по обращению. Удаляются вместе с аккаунтом; кто разрешил — в журнале действий администраторов.
create table if not exists gimmi_moderation.names_allowed (
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (pg_catalog.char_length(name) between 1 and 80),
  note text not null default '',
  allowed_at timestamptz not null default now(),
  primary key (user_id, name)
);
alter table gimmi_moderation.names_allowed enable row level security;
revoke all on gimmi_moderation.names_allowed from public, anon, authenticated;

create or replace function gimmi_moderation.name_refusal(p_user uuid, p_name text)
returns text language sql stable security definer set search_path = '' as $function$
  select case x.problem
    when 'hidden' then 'В имени есть невидимые знаки — набери его заново, без вставки из другого места'
    when 'tick' then 'Галочку в имени поставить нельзя: её заменяет проверка продавца на ГИММИ'
    when 'team' then 'Такое имя занято командой ГИММИ — выбери другое. Если это название твоей компании, напиши в поддержку' end
  from (select gimmi_moderation.name_problem(p_name) as problem) x
  where x.problem in ('hidden', 'tick') or x.problem = 'team'
    and not exists (select 1 from gimmi_moderation.staff() s where s = p_user)
    and not exists (select 1 from gimmi_moderation.names_allowed a where a.user_id = p_user and pg_catalog.lower(a.name) = pg_catalog.lower(pg_catalog.btrim(p_name)))
$function$;

create or replace function gimmi_moderation.name_guard()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare v_text text;
begin
  -- Правка с сайта или из серверной функции; служебные правки базы не проверяются.
  if auth.uid() is null and coalesce(auth.role(), '') <> 'service_role' then return new; end if;
  if tg_op = 'UPDATE' and new.display_name is not distinct from old.display_name then return new; end if;
  v_text := gimmi_moderation.name_refusal(new.id, new.display_name);
  if v_text is null then return new; end if;
  if tg_op = 'INSERT' then
    new.display_name := gimmi_moderation.neutral_name(new.id);
    return new;
  end if;
  raise exception using errcode = '23514', message = v_text, hint = 'name_refused';
end $function$;
drop trigger if exists a1_gimmi_name on public.profiles;
create trigger a1_gimmi_name before insert or update of display_name on public.profiles for each row execute function gimmi_moderation.name_guard();

-- Имена: check — подходит ли имя (для себя); list, allow, reset — модератору.
create or replace function public.gimmi_names(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v uuid := auth.uid(); v_id uuid; v_name text := pg_catalog.btrim(coalesce(p_data ->> 'name', '')); v_note text := pg_catalog.btrim(coalesce(p_data ->> 'note', '')); v_old text; v_new text;
begin
  if v is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if p_action = 'check' then
    return pg_catalog.jsonb_build_object('refusal', gimmi_moderation.name_refusal(v, v_name));
  end if;
  if not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  if p_action = 'list' then
    return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('user_id', x.id, 'name', x.display_name, 'created_at', x.created_at) order by x.created_at desc), '[]'::jsonb)
      from (select p.id, p.display_name, p.created_at from public.profiles p
             where gimmi_moderation.name_problem(p.display_name) is not null and gimmi_moderation.name_refusal(p.id, p.display_name) is not null
             order by p.created_at desc limit 200) x);
  end if;
  if p_action is null or p_action not in ('allow', 'reset') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if pg_catalog.char_length(v_note) not between 12 and 500 then raise exception 'Поясни решение: 12–500 символов' using errcode = '22023'; end if;
  begin v_id := (p_data ->> 'user_id')::uuid; exception when invalid_text_representation then raise exception 'Проверь номер профиля (UID)' using errcode = '22023'; end;
  select p.display_name into v_old from public.profiles p where p.id = v_id for update;
  if not found then raise exception 'Профиль не найден' using errcode = 'P0002'; end if;
  if v_id = v then raise exception 'Своё имя проверяет другой человек' using errcode = '42501'; end if;
  if p_action = 'allow' then
    if v_name = '' or pg_catalog.char_length(v_name) > 80 then raise exception 'Укажи имя: 1–80 символов' using errcode = '22023'; end if;
    if gimmi_moderation.name_problem(v_name) in ('hidden', 'tick') then raise exception 'Имя с галочкой или невидимыми знаками разрешить нельзя' using errcode = '22023'; end if;
    insert into gimmi_moderation.names_allowed (user_id, name, note) values (v_id, v_name, v_note) on conflict (user_id, name) do update set note = excluded.note, allowed_at = now();
    insert into public.notifications (recipient_id, title, body) values (v_id, 'Имя «' || v_name || '» разрешено',
      case when pg_catalog.lower(v_old) = pg_catalog.lower(v_name) then 'Мы посмотрели имя — его можно оставить.' else 'Поставь его в «Редактировать профиль» — теперь оно сохранится.' end);
  else
    if gimmi_moderation.name_refusal(v_id, v_old) is null then raise exception 'С этим именем всё в порядке: его уже сменили или разрешили' using errcode = '22023'; end if;
    v_new := gimmi_moderation.neutral_name(v_id);
    update public.profiles set display_name = v_new where id = v_id;
    insert into public.notifications (recipient_id, title, body) values (v_id, 'Имя в профиле изменено',
      'Имя «' || v_old || '» похоже на имя команды ГИММИ, поэтому сейчас ты — «' || v_new || '». Выбери другое имя в «Редактировать профиль». Если это название твоей компании, напиши в поддержку.');
  end if;
  insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details) values (v, 'name_' || p_action, v_id, pg_catalog.jsonb_build_object('note', v_note));
  return pg_catalog.jsonb_build_object('ok', true, 'name', coalesce(v_new, v_name));
end $function$;

revoke all on function gimmi_moderation.name_fold(text), gimmi_moderation.name_problem(text), gimmi_moderation.neutral_name(uuid),
  gimmi_moderation.name_refusal(uuid, text), gimmi_moderation.name_guard() from public, anon, authenticated;
revoke all on function public.gimmi_names(text, jsonb) from public, anon;
grant execute on function public.gimmi_names(text, jsonb) to authenticated;

drop function public.hochu_direct_inbox_v237();
CREATE OR REPLACE FUNCTION public.hochu_direct_inbox_v237()
 RETURNS TABLE(chat_id uuid, other_user_id uuid, other_name text, last_message_at timestamp with time zone, last_message text, unread_count bigint, other_team boolean, other_since timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT
  c.id,
  CASE
   WHEN c.user_low = auth.uid() THEN c.user_high
   ELSE c.user_low
  END,
  p.display_name,
  c.last_message_at,
  (
   SELECT m.body
   FROM public.hochu_direct_messages_v237 m
   WHERE m.chat_id = c.id
   ORDER BY m.created_at DESC,m.id DESC
   LIMIT 1
  ),
  (
   SELECT count(*)
   FROM public.hochu_direct_messages_v237 m
   WHERE m.chat_id = c.id
    AND m.sender_id <> auth.uid()
    AND m.read_at IS NULL
  ),
  -- Новый аудит, п. 563: знак команды и дата регистрации — с сервера, в имени их не напишешь.
  p.id IN (SELECT s FROM gimmi_moderation.staff() s),
  (SELECT u.created_at FROM auth.users u WHERE u.id = p.id)
 FROM public.hochu_direct_chats_v237 c
 JOIN public.profiles p ON p.id = (
  CASE
   WHEN c.user_low = auth.uid() THEN c.user_high
   ELSE c.user_low
  END
 )
 WHERE auth.uid() IS NOT NULL
  AND (c.user_low = auth.uid() OR c.user_high = auth.uid())
 ORDER BY c.last_message_at DESC NULLS LAST,c.created_at DESC
 LIMIT 200;
$function$;
revoke all on function public.hochu_direct_inbox_v237() from public, anon;
grant execute on function public.hochu_direct_inbox_v237() to authenticated;

insert into gimmi_v151_safety.rules (code, scope, kind, severity, section, title, message, advice, pattern, allow_pattern, builtin) values
('chat_app_code', 'chat', 'sms_code', 'high', 'deception', 'Просьба прислать цифры из приложения', 'Собеседник просит цифры или код из приложения либо с экрана.',
 'Никому не сообщай цифры из приложения и с экрана телефона: это код входа, по нему забирают аккаунт. Команда ГИММИ их не спрашивает.',
 $re$(?:назови|назовите|продиктуй|продиктуйте|скажи|скажите|сообщи|сообщите|пришли|пришлите|скинь|скиньте|отправь|отправьте|напиши|напишите|введи|введите|дай|дайте)(?:,? [а-я]+,?){0,4} (?:4|6|8|четыре|шесть|восемь)(?: [а-я]+){0,2} цифр(?:[^а-яa-z0-9]|$)|(?:цифр[а-я]*|код[а-я]*|числ[оа])(?: [а-я]+,?){0,4} (?:из|в|с|на) (?:[а-я]+ ){0,2}(?:приложени[а-я]*|аутентификатор[а-я]*|authenticator|экран[а-я]*)(?:[^а-яa-z0-9]|$)|(?:четырех|шести|восьми|4|6|8)[ -]?значн[а-я]* (?:код|числ|цифр)[а-я]*$re$,
 $re$цифр[а-я]*(?: [а-я]+){0,3} (?:номера?|артикула?|индекса|модели|vin|вин|трек[а-я-]*|заказа|серии|штрих-?кода|штрихкода)|(?:номер|артикул|индекс|модел[а-я]*|штрих-?код[а-я]*|трек-?номер|код товара)(?: [а-я]+){0,3} (?:на экране|в приложении|из приложения)|код[а-я]* (?:ошибки|товара|модели|заказа|подъезда|домофона)[^.!?]{0,40}$re$, true),
('chat_forward_mail', 'chat', 'sms_code', 'high', 'deception', 'Просьба переслать письмо', 'Собеседник просит переслать письмо или уведомление.',
 'Не пересылай письма от сайтов и банков: в них бывают коды и ссылки для входа. Команда ГИММИ не просит пересылать письма.',
 $re$(?:перешли|перешлите|перешлешь|перешлете|переслать|перекинь|перекиньте)(?: [а-я]+,?){0,4} (?:письм[а-я]*|емейл|имейл|e-?mail|смс|sms|пуш[а-я]*|push)(?:[^а-яa-z0-9]|$)|(?:скопируй|скопируйте|скинь|скиньте|пришли|пришлите|отправь|отправьте|скажи|скажите|прочитай|прочитайте|продиктуй|продиктуйте)(?: [а-я]+,?){0,4} (?:из письма|(?:письмо|письма) (?:от|из|с) (?:гимми|гими|банк[а-я]*|почты|сайта|госуслуг|поддержки))$re$,
 $re$письм[а-я]* (?:с|со) (?:чек[а-я]*|накладн[а-я]*|договор[а-я]*|счет[а-я]*|трек[а-я-]*|гаранти[а-я]*|инструкци[а-я]*|каталог[а-я]*|прайс[а-я]*|размерами|фото|фотографи[а-я]*)|письм[а-я]* (?:от|из) (?:магазина|продавца|производителя|сдэк[а-я]*|курьера|транспортной|доставки|почты росси[а-я]*)$re$, true)
on conflict (code) do nothing;
insert into gimmi_v151_safety.samples (scope, expect, body)
select 'chat', 'allow', x from pg_catalog.unnest(array['Скинь последние 4 цифры трек-номера', 'Код ошибки на экране E21', 'Перешли письмо с чеком, пожалуйста', 'Номер заказа в приложении СДЭК', 'На экране есть царапина', 'Пришли фото экрана']) x
where not exists (select 1 from gimmi_v151_safety.samples s where s.body = x);

-- Один раз просмотреть уже заданные имена: сами они не меняются, владелец получает уведомление со счётом.
do $do$
declare n bigint;
begin
  select count(*) into n from public.profiles p where gimmi_moderation.name_problem(p.display_name) is not null and gimmi_moderation.name_refusal(p.id, p.display_name) is not null;
  if n > 0 then
    insert into public.notifications (recipient_id, title, body)
    select o.user_id, 'Просмотри имена пользователей', 'Похожи на имя команды или с галочкой: ' || n || '. Открой «Модерация» → «Верификация» → «Имена».' from public.hochu_owners o;
  end if;
end $do$;
