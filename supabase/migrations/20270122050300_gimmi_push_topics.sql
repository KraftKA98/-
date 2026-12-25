-- Новый аудит, п. 485: человек выбирает, о чём присылать уведомления на телефон, и может приглушить одну переписку.
--
-- Четыре переключателя: «Мои желания и сделки» (deals), «Сообщения» (chat), «Встречи и совместные покупки» (meet),
-- «Новости разделов и сводки» (news). Сначала все включены. Выключенные виды хранятся в gimmi_push.prefs.off.
-- Вид определяется по заголовку уведомления (gimmi_push.topic): отдельного поля «вид» у уведомлений пока нет.
-- Деньги, спор, проверка модератором, ограничение аккаунта и всё, что функция не узнала, — без вида: отправляются всегда.
-- Переписка по предложению приглушается на 8 часов, неделю или навсегда (gimmi_push.muted): новые сообщения этой
-- переписки на телефон не идут. Колокольчик на сайте получает всё, как раньше, — выключается только телефон.
-- Тихие часы и предел «подходящих желаний» (gimmi_push.route) не меняются: проверка стоит перед ними.
--
-- Уже выложенный сайт: вызывает gimmi_push_prefs с прежними параметрами (у нового — значение по умолчанию) и про
-- переключатели не знает — у всех они включены, поведение прежнее.
-- Настройки — данные человека: обе таблицы удаляются вместе с аккаунтом (on delete cascade).
-- Откат: supabase/rollback/20270122050300_gimmi_push_topics_rollback.sql

alter table gimmi_push.prefs add column if not exists off text[] not null default '{}';
alter table gimmi_push.prefs drop constraint if exists prefs_off_known;
alter table gimmi_push.prefs add constraint prefs_off_known check (off <@ array['deals', 'chat', 'meet', 'news']::text[]);
comment on column gimmi_push.prefs.off is 'Виды уведомлений, которые человек выключил для телефона (новый аудит, п. 485)';

create table gimmi_push.muted (
  user_id uuid not null references auth.users(id) on delete cascade,
  offer_id uuid not null references public.offers(id) on delete cascade,
  until timestamptz,                       -- null — навсегда
  created_at timestamptz not null default now(),
  primary key (user_id, offer_id)
);
comment on table gimmi_push.muted is 'Переписки, из которых человек попросил не присылать уведомления на телефон (новый аудит, п. 485)';
create index muted_offer_idx on gimmi_push.muted (offer_id);
alter table gimmi_push.muted enable row level security;
revoke all on table gimmi_push.muted from public, anon, authenticated;

-- Вид уведомления по заголовку. null — отправляется всегда: деньги, спор, безопасность и всё незнакомое.
-- Название желания или магазина в кавычках «…» из заголовка убирается: слова человека вид не меняют.
-- Первая буква каждого слова записана в обоих видах («[Сс]пор»): так сравнение не зависит от настроек сортировки базы
-- (при сортировке "C" сравнение без учёта регистра кириллицу не понимает).
create function gimmi_push.topic(p_title text)
returns text language sql immutable set search_path = '' as $function$
  select case
    when t is null then null
    when t ~ '([Сс]пор|[Пп]ретензи|[Жж]алоб|[Мм]ошеннич|[Мм]одератор|[Сс]крыт|[Пп]роверк|[Оо]бжаловани|[Сс]нова вид|[Аа]ккаунт|[Оо]граничен|[Зз]аблокирован|[Оо]плат|[Пп]лат[её]ж|[Аа]ванс|[Вв]озврат|[Вв]озвращен|[Дд]еньг|[Вв]ознаграждени|PRO подключ|PRO заверш|PRO законч|[Сс]рок PRO|[Кк] PRO|[Сс]огласи|[Уу]далим|[Бб]езопасност|[Пп]ароль|[Зз]вон|[Пп]оддержк|[Оо]бращени)' then null
    when t ~ '(^Новое сообщение|[Нн]аписала? тебе)' then 'chat'
    when t ~ '([Вв]стреч|[Ии]дём вместе|[Тт]олпой|[Сс]овместн|[Уу]частник|[Оо]свободилось место|[Тт]очк[аи] получения|[Мм]есто получения|[Уу]словия доставки|[Вв]месте дешевле|[Нн]абор в группу|[Нн]овый сбор|[Вв] закупке|[Нн]овое предложение условий)' then 'meet'
    when t ~ '([Пп]одходящ|[Нн]еделя в твоих разделах|[Сс]овпадени|[Мм]ониторинг|[Кк]орпоративный заказ|[Жж]дёт предложений|[Пп]о твоей табличке|[Ии]деи для|[Сс]водк|[Кк]омпания ищет|[Нн]овый запрос|[Вв]сё ещё ищешь|[Пп]ора повторить)' then 'news'
    when t ~ '([Пп]редложени|[Сс]делк|[Жж]елани|[Тт]орг|[Пп]еребили|[Пп]орог|[Оо]тзыв|[Зз]аказ|[Вв]опрос|[Сс]кидк|[Оо]тклик|[Гг]аранти|[Вв]ыбран|[Сс]рок|[Цц]ен[аыуе]|[Пп]окупател|[Пп]родав|[Зз]аявк|[Рр]екомендовал|[Дд]окумент|[Рр]абота выполнена|[Пп]ередач)' then 'deals'
    else null
  end
  from (select regexp_replace(p_title, '«[^»]*(»|$)', '', 'g') as t) x
$function$;

-- Не присылать на телефон: вид выключен или переписка приглушена.
create function gimmi_push.skip(p_user uuid, p_title text, p_offer uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select coalesce((select gimmi_push.topic(p_title) = any(p.off) from gimmi_push.prefs p where p.user_id = p_user), false)
      or (p_offer is not null and p_title ~ '^Новое сообщение' and exists (
            select 1 from gimmi_push.muted m where m.user_id = p_user and m.offer_id = p_offer and (m.until is null or m.until > now())))
$function$;
revoke all on function gimmi_push.topic(text) from public, anon, authenticated;
revoke all on function gimmi_push.skip(uuid, text, uuid) from public, anon, authenticated;

-- Уведомление из таблицы: перед отправкой — проверка вида и приглушённой переписки (остальное без изменений).
CREATE OR REPLACE FUNCTION gimi_private.push_on_notification_v67()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_title text := new.title;
  v_body text := new.body;
  v_price numeric; v_budget numeric; v_wish text;
begin
  begin
    -- 164.3.74: вызов нужен сразу или не нужен вовсе — в тихие часы он не ждёт утра (в колокольчике останется «Пропущенный звонок»).
    if new.title = 'Входящий звонок' and gimmi_push.quiet_now(new.recipient_id) then return new; end if;
    -- Новый аудит, п. 485: человек выключил этот вид уведомлений на телефон или приглушил переписку. Событие остаётся
    -- в колокольчике, на устройство (и в мессенджер) не уходит. Деньги, спор, безопасность и незнакомые виды идут всегда.
    if gimmi_push.skip(new.recipient_id, new.title, new.offer_id) then return new; end if;
    if new.offer_id is not null and new.title = 'Новое предложение по твоему желанию' then
      select o.price, r.budget, r.title into v_price, v_budget, v_wish
      from public.offers o join public.requests r on r.id = o.request_id where o.id = new.offer_id;
      if v_price is not null and v_price > 0 then
        v_title := 'Новое предложение: ' || replace(to_char(round(v_price), 'FM999,999,999,990'), ',', ' ') || ' ₽';
        v_body := left(coalesce(v_wish, ''), 80) || case
          when v_budget is null or v_budget <= 0 then ''
          when v_price < v_budget then ' — на ' || greatest(1, round((1 - v_price / v_budget) * 100))::text || '% ниже бюджета'
          when v_price > v_budget then ' — выше бюджета'
          else ' — в пределах бюджета' end;
      end if;
    end if;
    perform gimmi_push.route(new.recipient_id, v_title, v_body, new.id::text, new.offer_id is not null and new.title = 'Новое сообщение' and exists (select 1 from public.deals d where d.offer_id = new.offer_id and d.status = 'selected'), new.title = 'Подходящая заявка');
  exception when others then
    null; -- доставка на телефон никогда не должна мешать записи уведомления
  end;
  return new;
end $function$;

-- Настройка: четвёртый параметр — переключатели видов, например {"meet": false}. Незнакомые ключи пропускаются.
drop function public.gimmi_push_prefs(text, boolean, boolean);
create function public.gimmi_push_prefs(p_tz text default null, p_quiet boolean default null, p_weekly boolean default null, p_topics jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_uid uuid := auth.uid(); v_tz text; r gimmi_push.prefs; v_off text[]; v_on text[];
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if p_tz is not null and char_length(p_tz) <= 64 then
    select name into v_tz from pg_catalog.pg_timezone_names where name = p_tz;
  end if;
  if jsonb_typeof(p_topics) = 'object' then
    select coalesce(array_agg(t.key) filter (where t.value = 'false'::jsonb), '{}'), coalesce(array_agg(t.key) filter (where t.value = 'true'::jsonb), '{}')
      into v_off, v_on
      from jsonb_each(p_topics) t where t.key in ('deals', 'chat', 'meet', 'news');
  end if;
  insert into gimmi_push.prefs (user_id, tz, quiet, weekly, off) values (v_uid, coalesce(v_tz, 'Europe/Moscow'), coalesce(p_quiet, true), coalesce(p_weekly, true), coalesce(v_off, '{}'))
  on conflict (user_id) do update set tz = coalesce(v_tz, gimmi_push.prefs.tz), quiet = coalesce(p_quiet, gimmi_push.prefs.quiet),
    weekly = coalesce(p_weekly, gimmi_push.prefs.weekly),
    off = array(select x from unnest(gimmi_push.prefs.off || coalesce(v_off, '{}')) x where x <> all (coalesce(v_on, '{}')) group by x order by x),
    updated_at = now()
  returning * into r;
  -- sections: сводка касается только тех, кто выбрал разделы продавца; остальным настройку не показываем.
  return jsonb_build_object('tz', r.tz, 'quiet', r.quiet, 'weekly', r.weekly,
    'sections', exists (select 1 from public.seller_subscriptions s where s.seller_id = v_uid and s.enabled),
    'topics', jsonb_build_object('deals', 'deals' <> all (r.off), 'chat', 'chat' <> all (r.off), 'meet', 'meet' <> all (r.off), 'news', 'news' <> all (r.off)));
end $function$;
revoke all on function public.gimmi_push_prefs(text, boolean, boolean, jsonb) from public, anon;
grant execute on function public.gimmi_push_prefs(text, boolean, boolean, jsonb) to authenticated;

-- Приглушить переписку по предложению: '8h', 'week', 'forever', 'off'; без срока — только узнать состояние.
-- Доступно участникам переписки: покупателю, продавцу и тому, кто получает уведомления по этому предложению (команда).
create function public.gimmi_push_mute(p_offer uuid, p_mode text default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_uid uuid := auth.uid(); m gimmi_push.muted;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if not exists (select 1 from public.offers o join public.requests r on r.id = o.request_id
                  where o.id = p_offer and (o.seller_id = v_uid or r.buyer_id = v_uid))
     and not exists (select 1 from public.notifications n where n.offer_id = p_offer and n.recipient_id = v_uid) then
    raise exception 'Приглушить можно только свою переписку' using errcode = '42501';
  end if;
  if p_mode = 'off' then
    delete from gimmi_push.muted where user_id = v_uid and offer_id = p_offer;
  elsif p_mode in ('8h', 'week', 'forever') then
    insert into gimmi_push.muted (user_id, offer_id, until)
    values (v_uid, p_offer, case p_mode when '8h' then now() + interval '8 hours' when 'week' then now() + interval '7 days' end)
    on conflict (user_id, offer_id) do update set until = excluded.until, created_at = now();
  end if;
  delete from gimmi_push.muted where user_id = v_uid and until <= now();
  select * into m from gimmi_push.muted where user_id = v_uid and offer_id = p_offer;
  return jsonb_build_object('muted', m.user_id is not null, 'until', m.until, 'forever', m.user_id is not null and m.until is null);
end $function$;
revoke all on function public.gimmi_push_mute(uuid, text) from public, anon;
grant execute on function public.gimmi_push_mute(uuid, text) to authenticated;
