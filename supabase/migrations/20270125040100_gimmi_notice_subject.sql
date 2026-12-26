-- Новый аудит, п. 609: в уведомлении назван товар, суммы записаны одинаково, вопрос показан целиком.
-- Было: «Заказ отправлен», «Условия сделки согласованы» — без товара; «26900.00 ₽» в торгах и «6,490 ₽» в «Вместе дешевле»;
-- о вопросе продавца — «уточнил условия желания», самого вопроса нет.
-- Стало: 1) у уведомления три новых поля: subject — название желания (товара), kind и ref — о чём оно (вид объекта и его
--    номер, п. 475). Заголовок (title) остаётся прежним: по нему сайт и база узнают событие, а телефон — вид уведомления;
-- 2) одна общая функция gimmi_outbox.notice_shape() срабатывает при любой записи уведомления: сама подставляет название
--    по желанию или предложению и приводит все суммы к виду «55 900 ₽»;
-- 3) на телефон уходит «Заказ отправлен: городской велосипед» (название добавляется к заголовку при доставке, если его нет
--    в тексте). Переключатель «Называть товар на экране блокировки» — gimmi_push_prefs(p_names): выключен — названия в «…»
--    закрыты, текст вопроса не показан;
-- 4) вопрос продавца и ответ покупателя — целиком в тексте уведомления; «Твою цену перебили» — лучшая цена и твоя,
--    и только когда цену действительно перебили (раньше приходило и при более дорогом предложении).
-- Совместимость: прежняя страница новых полей не читает и работает как раньше; заголовки не менялись.
-- Откат: supabase/rollback/20270125040100_gimmi_notice_subject_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- ---------- 1. Поля ----------
alter table public.notifications add column if not exists subject text, add column if not exists kind text, add column if not exists ref uuid;
comment on column public.notifications.subject is 'Название желания или товара, о котором уведомление (п. 609). Ставит gimmi_outbox.notice_shape().';
comment on column public.notifications.kind is 'О чём уведомление, если это не желание и не предложение: meet, group, kindness, report… (п. 475).';
comment on column public.notifications.ref is 'Номер объекта вида kind (встречи, группы, жалобы…), если он есть.';
alter table public.notifications drop constraint if exists notifications_kind_shape;
alter table public.notifications add constraint notifications_kind_shape check (kind is null or kind ~ '^[a-z]{2,16}$') not valid;
alter table public.notifications validate constraint notifications_kind_shape;

-- ---------- 2. Суммы одним видом ----------
-- «26900.00 ₽» → «26 900 ₽», «6,490 ₽» → «6 490 ₽», «1234.5 ₽» → «1 234,50 ₽». Уже записанное по-русски не меняется.
create or replace function gimmi_outbox.money_text(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare m text; v text; i text; f text; t text := p;
begin
  if p is null or position('₽' in p) = 0 then return p; end if;
  for m in select distinct x[1] from regexp_matches(p, '((?<![\d.,])\d+(?:,\d{3})*(?:\.\d{1,2})?(?=\s?₽))', 'g') x order by 1 desc loop
    i := replace(split_part(m, '.', 1), ',', ''); f := split_part(m, '.', 2);
    if length(i) > 3 then i := regexp_replace(i, '(\d)(?=(\d{3})+$)', '\1 ', 'g'); end if;
    v := i || case when f ~ '^0*$' then '' else ',' || rpad(f, 2, '0') end;
    if v <> m then t := regexp_replace(t, '(?<![\d.,])' || replace(m, '.', '\.') || '(?=\s?₽)', v, 'g'); end if;
  end loop;
  return t;
end $$;
revoke all on function gimmi_outbox.money_text(text) from public, anon, authenticated;

-- ---------- 3. Общая функция записи ----------
-- Срабатывает до записи строки: читает название без блокировки строк (порядок блокировок п. 487 не меняется).
create or replace function gimmi_outbox.notice_shape() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.subject is null then
    if new.request_id is not null then
      select r.title into new.subject from public.requests r where r.id = new.request_id;
    elsif new.offer_id is not null then
      select r.title into new.subject from public.offers o join public.requests r on r.id = o.request_id where o.id = new.offer_id;
    end if;
  end if;
  new.subject := nullif(left(btrim(regexp_replace(new.subject, '\s+', ' ', 'g')), 80), '');
  new.title := gimmi_outbox.money_text(new.title);
  new.body := gimmi_outbox.money_text(new.body);
  return new;
end $$;
revoke all on function gimmi_outbox.notice_shape() from public, anon, authenticated;
drop trigger if exists gimmi_notice_shape on public.notifications;
create trigger gimmi_notice_shape before insert on public.notifications for each row execute function gimmi_outbox.notice_shape();

-- ---------- 4. Телефон: название в заголовке и переключатель ----------
alter table gimmi_push.prefs add column if not exists names boolean not null default true;
comment on column gimmi_push.prefs.names is 'Называть товар в уведомлении на телефон (п. 609). Выключено — названия в «…» закрыты.';

select pg_temp.patch('gimi_private.push_on_notification_v67()',
  $$  v_price numeric; v_budget numeric; v_wish text;
$$,
  $$  v_price numeric; v_budget numeric; v_wish text; v_names boolean;
$$);
select pg_temp.patch('gimi_private.push_on_notification_v67()',
  $$    perform gimmi_push.route(new.recipient_id, v_title, v_body, new.id::text,$$,
  $$    -- Новый аудит, п. 609: на экране блокировки видно, о какой покупке речь. Вызов узнают по точному заголовку — его не трогаем.
    if new.title <> 'Входящий звонок' then
      select p.names into v_names from gimmi_push.prefs p where p.user_id = new.recipient_id;
      if coalesce(v_names, true) then
        if new.subject is not null and v_title = new.title and position(new.subject in v_body) = 0 then
          v_title := left(new.title, 70) || ': ' || new.subject;
        end if;
      else
        v_body := regexp_replace(case when new.qa_event is not null then 'Открой ГИММИ, чтобы прочитать.' when v_title <> new.title then new.body else v_body end,
                                 '«[^»]*»', '«…»', 'g');
      end if;
    end if;
    perform gimmi_push.route(new.recipient_id, v_title, v_body, new.id::text,$$);

drop function if exists public.gimmi_push_prefs(text, boolean, boolean, jsonb);
create function public.gimmi_push_prefs(p_tz text default null, p_quiet boolean default null, p_weekly boolean default null, p_topics jsonb default null, p_names boolean default null)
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
  insert into gimmi_push.prefs (user_id, tz, quiet, weekly, off, names)
  values (v_uid, coalesce(v_tz, 'Europe/Moscow'), coalesce(p_quiet, true), coalesce(p_weekly, true), coalesce(v_off, '{}'), coalesce(p_names, true))
  on conflict (user_id) do update set tz = coalesce(v_tz, gimmi_push.prefs.tz), quiet = coalesce(p_quiet, gimmi_push.prefs.quiet),
    weekly = coalesce(p_weekly, gimmi_push.prefs.weekly),
    off = array(select x from unnest(gimmi_push.prefs.off || coalesce(v_off, '{}')) x where x <> all (coalesce(v_on, '{}')) group by x order by x),
    names = coalesce(p_names, gimmi_push.prefs.names),
    updated_at = now()
  returning * into r;
  -- sections: сводка касается только тех, кто выбрал разделы продавца; остальным настройку не показываем.
  return jsonb_build_object('tz', r.tz, 'quiet', r.quiet, 'weekly', r.weekly, 'names', r.names,
    'sections', exists (select 1 from public.seller_subscriptions s where s.seller_id = v_uid and s.enabled),
    'topics', jsonb_build_object('deals', 'deals' <> all (r.off), 'chat', 'chat' <> all (r.off), 'meet', 'meet' <> all (r.off), 'news', 'news' <> all (r.off)));
end $function$;
revoke all on function public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean) from public, anon;
grant execute on function public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean) to authenticated;

-- ---------- 5. Вопрос и ответ — целиком ----------
select pg_temp.patch('hochu_questions_private.ask(uuid,text)',
  $$'Новый вопрос к желанию','Продавец уточнил условия желания «'||left(r.title,80)||'».');$$,
  $$'Новый вопрос к желанию',body);$$);
select pg_temp.patch('hochu_questions_private.answer_question(uuid,text)',
  $$'Покупатель ответил на вопрос','Ответ опубликован в желании «'||left(r.title,80)||'».');$$,
  $$'Покупатель ответил на вопрос',left(answer_body,500));$$);

-- ---------- 6. Торги: лучшая цена и твоя ----------
select pg_temp.patch('hochu_auction_private.record_bid()',
  $$ if previous_offer is not null and (tg_op='INSERT' or old.price>best_other) then
  insert into public.notifications(recipient_id,offer_id,title,body)
  values(previous_seller,previous_offer,'Твою цену перебили','В торгах появилась цена '||new.price||' ₽. Можно снизить свою ставку до окончания торгов.');$$,
  $$ if previous_offer is not null and new.price<best_other and (tg_op='INSERT' or old.price>best_other) then
  insert into public.notifications(recipient_id,offer_id,title,body)
  values(previous_seller,previous_offer,'Твою цену перебили','Лучшая цена теперь '||new.price||' ₽, твоя — '||best_other||' ₽. Можно снизить свою ставку до окончания торгов.');$$);

-- ---------- 7. Сайт получает новые поля вместе со снимком аккаунта ----------
select pg_temp.patch('public.gimmi_account_snapshot()',
  $$n.auction_event, n.request_event, n.question_id, n.qa_event
$$,
  $$n.auction_event, n.request_event, n.question_id, n.qa_event, n.subject, n.kind, n.ref
$$);
