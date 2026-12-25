-- Новый аудит, п. 579: модератор одобряет текст, а не само срабатывание правила.
-- 1. Одобренный текст хранится в очереди (approved_text). Название или описание стали другими и правило сработало снова —
--    публикация скрыта и ждёт решения, как новая. То же для предложений.
-- 2. Мелкая правка (опечатка: до трёх слов, до двух букв в каждом, без цифр) — публикация видна, но в очереди (recheck_at).
-- 3. Модератор видит «было» и «стало»; повторные проверки — первыми. Город и категория сами по себе одобрение не снимают,
--    если в них самих правило не срабатывает. Цена, срок и фото в проверке текста не участвуют.
-- Одобрено раньше: одобренным считается текст, который стоял до первой следующей правки.
-- Прежняя страница: автор увидит «на проверке» после смены текста; у модератора — обычная строка очереди без «было» и «стало».
-- Откат: supabase/rollback/20270123010800_gimmi_recheck_text_rollback.sql
alter table gimmi_v151_safety.queue add column if not exists approved_text jsonb, add column if not exists recheck_at timestamptz;

create or replace function gimmi_v151_safety.listing_fields(p_row jsonb)
returns jsonb language sql immutable set search_path = '' as $function$
  select pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('title', p_row->>'title', 'description', p_row->>'description', 'alt_note', p_row->>'alt_note',
    'alternative_diff', p_row->>'alternative_diff', 'category', p_row->>'category', 'city', p_row->>'city'))
$function$;
create or replace function gimmi_v151_safety.fields_text(p jsonb)
returns text language sql immutable set search_path = '' as $function$
  select pg_catalog.concat_ws(E'\n', nullif(p->>'title', ''), nullif(p->>'description', ''), nullif(p->>'alt_note', ''), nullif(p->>'alternative_diff', ''))
$function$;

-- Мелкая ли правка: слов столько же, отличаются не больше трёх, в каждом — не больше двух букв; цифры и короткие слова («не») не считаются.
create or replace function gimmi_v151_safety.small_edit(p_old text, p_new text)
returns boolean language plpgsql immutable set search_path = '' as $function$
declare a text[] := pg_catalog.string_to_array(p_old, ' '); b text[] := pg_catalog.string_to_array(p_new, ' '); x text; y text; i int; j int; k int; n int := 0;
begin
  if coalesce(pg_catalog.cardinality(a), 0) <> coalesce(pg_catalog.cardinality(b), 0) then return false; end if;
  for k in 1 .. coalesce(pg_catalog.cardinality(a), 0) loop
    x := a[k]; y := b[k]; continue when x = y;
    n := n + 1;
    if n > 3 or least(pg_catalog.length(x), pg_catalog.length(y)) < 4 then return false; end if;
    i := 0; while i < least(pg_catalog.length(x), pg_catalog.length(y)) and pg_catalog.substr(x, i + 1, 1) = pg_catalog.substr(y, i + 1, 1) loop i := i + 1; end loop;
    j := 0; while j < least(pg_catalog.length(x), pg_catalog.length(y)) - i
      and pg_catalog.substr(x, pg_catalog.length(x) - j, 1) = pg_catalog.substr(y, pg_catalog.length(y) - j, 1) loop j := j + 1; end loop;
    if greatest(pg_catalog.length(x), pg_catalog.length(y)) - i - j > 2 or pg_catalog.substr(x, i + 1, pg_catalog.length(x) - i - j) || pg_catalog.substr(y, i + 1, pg_catalog.length(y) - i - j) ~ '[0-9]' then return false; end if;
  end loop;
  return true;
end $function$;

-- Что делать с текстом, в котором сработало правило: new — проверять впервые, changed — одобренный текст заменён, typo — мелкая правка, same — тот же текст.
create or replace function gimmi_v151_safety.recheck(p_q gimmi_v151_safety.queue, p_new jsonb, p_old jsonb, p_rules text[])
returns text language plpgsql stable set search_path = '' as $function$
declare v_new jsonb := gimmi_v151_safety.listing_fields(p_new); v_base jsonb; a text; b text;
begin
  if p_q.id is null or p_q.status <> 'approved' or not (p_rules <@ p_q.approved_rules) then return 'new'; end if;
  v_base := coalesce(p_q.approved_text, gimmi_v151_safety.listing_fields(coalesce(p_old, p_new)));
  if (v_new->>'city', v_new->>'category') is distinct from (v_base->>'city', v_base->>'category')
    and exists (select 1 from gimmi_v151_safety.scan(pg_catalog.concat_ws(' | ', v_new->>'category', v_new->>'city'), 'listing') h where h.severity = 'review') then return 'changed'; end if;
  a := pg_catalog.btrim(pg_catalog.regexp_replace(gimmi_v151_safety.norm(gimmi_v151_safety.fields_text(v_base)), '[^а-яa-z0-9]+', ' ', 'g'));
  b := pg_catalog.btrim(pg_catalog.regexp_replace(gimmi_v151_safety.norm(gimmi_v151_safety.fields_text(v_new)), '[^а-яa-z0-9]+', ' ', 'g'));
  return case when a = b then 'same' when gimmi_v151_safety.small_edit(a, b) then 'typo' else 'changed' end;
end $function$;
revoke all on function gimmi_v151_safety.listing_fields(jsonb), gimmi_v151_safety.fields_text(jsonb), gimmi_v151_safety.small_edit(text, text),
  gimmi_v151_safety.recheck(gimmi_v151_safety.queue, jsonb, jsonb, text[]) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION gimmi_v151_safety.listing_before()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_hits jsonb; v_block jsonb; v_review text[]; v_q gimmi_v151_safety.queue%rowtype;
begin
  if tg_op = 'UPDATE' and gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)) = gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(old)) then
    return new;
  end if;
  select coalesce(jsonb_agg(to_jsonb(h)), '[]'::jsonb) into v_hits
    from gimmi_v151_safety.scan(gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)), 'listing') h;
  -- ГИММИ 158 (AUDIT-072): результат проверки — для AFTER-триггера той же записи, чтобы не сканировать текст второй раз.
  perform set_config('gimmi.scan_v158', md5(gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new))) || '|' || v_hits::text, true);
  select h into v_block from jsonb_array_elements(v_hits) h where h->>'severity' = 'block' limit 1;
  if v_block is not null then
    raise exception using errcode = '23514', message = gimmi_v151_safety.reject_text(v_block->>'message', v_block->>'section'),
      hint = 'safety_v151:' || (v_block->>'code');
  end if;
  if tg_table_name = 'requests' then
    select array_agg(h->>'code') into v_review from jsonb_array_elements(v_hits) h where h->>'severity' = 'review';
    if v_review is not null then
      -- Новый аудит, п. 579: одобрен текст, а не само правило: другой текст с тем же срабатыванием ждёт решения скрытым.
      select * into v_q from gimmi_v151_safety.queue q where q.request_id = new.id;
      if gimmi_v151_safety.recheck(v_q, to_jsonb(new), case when tg_op = 'UPDATE' then to_jsonb(old) end, v_review) in ('new', 'changed') then new.is_hidden := true; end if;
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_v151_safety.listing_after()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cache text; v_hits jsonb; v_rules text[]; v_q gimmi_v151_safety.queue%rowtype; v_author uuid; v_title text; v_new boolean := false; v_what text;
begin
  if tg_op = 'UPDATE' and gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)) = gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(old)) then
    return null;
  end if;
  v_cache := current_setting('gimmi.scan_v158', true);
  if v_cache is not null and left(v_cache, 33) = md5(gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new))) || '|' then
    -- ГИММИ 158 (AUDIT-072): тот же текст уже проверен BEFORE-триггером в этой транзакции.
    select coalesce(jsonb_agg(h), '[]'::jsonb) into v_hits from jsonb_array_elements(substr(v_cache, 34)::jsonb) h where h->>'severity' = 'review';
  else
    select coalesce(jsonb_agg(to_jsonb(h)), '[]'::jsonb) into v_hits
      from gimmi_v151_safety.scan(gimmi_v151_safety.listing_text(tg_table_name, to_jsonb(new)), 'listing') h where h.severity = 'review';
  end if;
  select array_agg(h->>'code') into v_rules from jsonb_array_elements(v_hits) h;
  -- Новый аудит, п. 579: запись в очереди одна и та же для желания и предложения.
  if tg_table_name = 'requests' then select * into v_q from gimmi_v151_safety.queue q where q.request_id = new.id;
  else select * into v_q from gimmi_v151_safety.queue q where q.offer_id = new.id; end if;
  if v_rules is not null then
    v_what := gimmi_v151_safety.recheck(v_q, to_jsonb(new), case when tg_op = 'UPDATE' then to_jsonb(old) end, v_rules);
  end if;
  if v_q.status = 'approved' and coalesce(v_what, 'same') in ('same', 'typo') then
    -- Мелкая правка: публикация видна, но модератор посмотрит. Вернули одобренный текст или убрали слово — смотреть нечего.
    if v_what = 'typo' then
      update gimmi_v151_safety.queue set recheck_at = coalesce(recheck_at, now()), rules = v_rules, hits = v_hits, updated_at = now(),
        approved_text = coalesce(approved_text, gimmi_v151_safety.listing_fields(to_jsonb(old))) where id = v_q.id;
    elsif v_q.recheck_at is not null then
      update gimmi_v151_safety.queue set recheck_at = null, updated_at = now() where id = v_q.id;
    end if;
    return null;
  end if;
  if tg_table_name = 'requests' then
    if not new.is_hidden then return null; end if;
    if v_rules is null then
      -- Автор дополнил желание на проверке: правки сохраняем в очереди, решение остаётся за модератором.
      if v_q.id is not null and v_q.status in ('pending', 'appealed') then
        update gimmi_v151_safety.queue set hits = v_hits, updated_at = now() where id = v_q.id;
      end if;
      return null;
    end if;
    v_author := new.buyer_id; v_title := new.title;
    if v_q.id is null then
      insert into gimmi_v151_safety.queue(kind, request_id, user_id, rules, hits) values ('request', new.id, v_author, v_rules, v_hits);
      v_new := true;
    else
      v_new := v_q.status = 'approved';
      update gimmi_v151_safety.queue set rules = v_rules, hits = v_hits, updated_at = now(), recheck_at = null,
        approved_text = case when v_q.status = 'approved' then coalesce(approved_text, gimmi_v151_safety.listing_fields(to_jsonb(old))) else approved_text end,
        status = case when status = 'appealed' then 'appealed' else 'pending' end where id = v_q.id;
    end if;
    if v_new then
      insert into public.notifications(recipient_id, request_id, title, body)
      values (v_author, new.id, 'Желание на проверке', 'Желание «' || pg_catalog.left(v_title, 80) || '» скрыто до проверки модератором: в тексте есть формулировки, которые нужно посмотреть вручную. Обычно это занимает до суток.');
    end if;
  else
    if v_rules is null then return null; end if;
    v_author := new.seller_id;
    if v_q.id is null then
      insert into gimmi_v151_safety.queue(kind, offer_id, user_id, rules, hits) values ('offer', new.id, v_author, v_rules, v_hits);
      v_new := true;
    else
      v_new := v_q.status = 'approved';
      update gimmi_v151_safety.queue set rules = v_rules, hits = v_hits, updated_at = now(), recheck_at = null,
        approved_text = case when v_q.status = 'approved' then coalesce(approved_text, gimmi_v151_safety.listing_fields(to_jsonb(old))) else approved_text end,
        status = case when status = 'appealed' then 'appealed' else 'pending' end where id = v_q.id;
    end if;
    if v_new then
      insert into public.notifications(recipient_id, offer_id, request_id, title, body)
      values (v_author, new.id, new.request_id, 'Предложение на проверке', 'Покупатель увидит предложение после проверки модератором: в тексте есть формулировки, которые нужно посмотреть вручную. Обычно это занимает до суток.');
    end if;
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.gimmi_safety_admin_v151(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := auth.uid(); v_owner boolean; v_q gimmi_v151_safety.queue%rowtype; v_e gimmi_v151_safety.chat_events%rowtype;
  v_reason text; v_decision text; v_filter text; v_code text; v_title text; v_r gimmi_v151_safety.rules%rowtype; v_bad text; v_now jsonb; v_seen boolean;
begin
  if v_me is null or not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  v_owner := coalesce(public.hochu_is_owner_v11(), false);
  p_data := coalesce(p_data, '{}'::jsonb);

  if p_action = 'summary' then
    return jsonb_build_object(
      'listings', (select count(*) from gimmi_v151_safety.queue where kind in ('request', 'offer') and (status = 'pending' or status = 'approved' and recheck_at is not null)),
      'appeals', (select count(*) from gimmi_v151_safety.queue where status = 'appealed'),
      'senders', (select count(*) from gimmi_v151_safety.queue where kind = 'sender' and status in ('pending', 'appealed')),
      'chat', (select count(*) from gimmi_v151_safety.chat_events where status in ('new', 'review') and level = 'high'),
      'can_edit_rules', v_owner);

  elsif p_action = 'queue' then
    v_filter := coalesce(p_data->>'filter', 'listings');
    if v_filter = 'chat' then
      return coalesce((select jsonb_agg(x order by (x->>'priority')::int desc, x->>'created_at' desc) from (
        select jsonb_build_object('id', e.id, 'source', e.source, 'level', e.level, 'status', e.status, 'fragment', e.fragment,
                 'rule', e.rule_code, 'rule_title', r.title, 'created_at', e.created_at, 'sender_id', e.sender_id,
                 'sender_name', coalesce(p.display_name, 'Пользователь'), 'recipient_ok', e.recipient_ok, 'dispute_text', e.dispute_text,
                 'sender_high_7d', (select count(distinct e2.message_id) from gimmi_v151_safety.chat_events e2 where e2.sender_id = e.sender_id and e2.level = 'high' and e2.created_at > now() - interval '7 days'),
                 'priority', (case when e.level = 'high' then 30 else 10 end) + (case when e.dispute_text is not null then 5 else 0 end)
                             - (case when e.recipient_ok then 25 else 0 end)
                             + (case when exists (select 1 from gimmi_v151_safety.queue q where q.kind = 'sender' and q.user_id = e.sender_id and q.status in ('pending', 'appealed')) then 10 else 0 end)) x
          from gimmi_v151_safety.chat_events e join gimmi_v151_safety.rules r on r.code = e.rule_code
          left join public.profiles p on p.id = e.sender_id
         where case when p_data->>'status' = 'decided' then e.status in ('confirmed', 'false_positive') else e.status in ('new', 'review') end
           and (coalesce(p_data->>'level', '') = '' or e.level = p_data->>'level')
         order by e.created_at desc limit 100) s), '[]'::jsonb);
    end if;
    -- Новый аудит, п. 579: повторные проверки одобренного — первыми; «было» и «стало» — рядом.
    return coalesce((select jsonb_agg(x order by (x->>'repeat')::boolean desc, x->>'updated_at' desc) from (
      select jsonb_build_object('id', q.id, 'kind', q.kind, 'status', case when q.status = 'approved' and q.recheck_at is not null then 'pending' else q.status end,
               'repeat', w.rep, 'visible', q.status = 'approved' and q.recheck_at is not null,
               'was', case when w.rep then pg_catalog.left(gimmi_v151_safety.fields_text(q.approved_text), 3000) end,
               'now', case when w.rep then pg_catalog.left(gimmi_v151_safety.fields_text(gimmi_v151_safety.listing_fields(coalesce(to_jsonb(rq), to_jsonb(o)))), 3000) end, 'hits', q.hits, 'rules', q.rules, 'reason', q.reason,
               'appeal_text', q.appeal_text, 'appeal_count', q.appeal_count, 'created_at', q.created_at, 'updated_at', q.updated_at,
               'user_id', q.user_id, 'user_name', coalesce(p.display_name, 'Пользователь'),
               'target_id', coalesce(q.request_id, q.offer_id),
               'title', case when q.kind = 'request' then rq.title when q.kind = 'offer' then 'Предложение к «' || coalesce(ro.title, '') || '»' else 'Отправитель: ' || coalesce(p.display_name, 'Пользователь') end,
               'excerpt', case when q.kind = 'request' then pg_catalog.left(rq.category || ' · ' || rq.description, 300) when q.kind = 'offer' then pg_catalog.left(o.description, 300) end,
               'rule_titles', (select coalesce(jsonb_agg(r.title order by r.code), '[]'::jsonb) from gimmi_v151_safety.rules r where r.code = any(q.rules))) x
        from gimmi_v151_safety.queue q
        left join public.requests rq on rq.id = q.request_id
        left join public.offers o on o.id = q.offer_id
        left join public.requests ro on ro.id = o.request_id
        left join public.profiles p on p.id = q.user_id
        cross join lateral (select q.approved_text is not null and (q.status in ('pending', 'appealed') or q.status = 'approved' and q.recheck_at is not null) as rep) w
       where case v_filter
               when 'listings' then q.kind in ('request', 'offer') and (q.status = 'pending' or q.status = 'approved' and q.recheck_at is not null)
               when 'appeals' then q.status = 'appealed'
               when 'senders' then q.kind = 'sender' and q.status in ('pending', 'appealed')
               when 'decided' then q.status in ('approved', 'rejected') and (q.status = 'rejected' or q.recheck_at is null)
               else false end
       order by w.rep desc, q.updated_at desc limit 100) s), '[]'::jsonb);

  elsif p_action = 'decide' then
    v_decision := p_data->>'decision'; v_reason := pg_catalog.btrim(coalesce(p_data->>'reason', ''));
    if v_decision not in ('approve', 'reject') then raise exception 'Неизвестное решение' using errcode = '22023'; end if;
    if v_decision = 'reject' and (char_length(v_reason) < 5 or char_length(v_reason) > 500) then
      raise exception 'Укажи причину отклонения (5–500 символов) — её увидит автор' using errcode = '22023';
    end if;
    select * into v_q from gimmi_v151_safety.queue where id = (p_data->>'id')::bigint for update;
    if v_q.id is null then raise exception 'Запись не найдена' using errcode = 'P0002'; end if;
    v_seen := v_q.status = 'approved' and v_q.recheck_at is not null; -- мелкая правка: публикация всё это время видна
    if v_q.status not in ('pending', 'appealed') and not v_seen then raise exception 'Решение уже принято' using errcode = '23505'; end if;
    if p_data ? 'seen' and (p_data->>'seen')::timestamptz is distinct from v_q.updated_at then
      raise exception 'Автор изменил текст, пока ты читал. Посмотри публикацию ещё раз' using errcode = '40001', hint = 'text_changed';
    end if;
    select gimmi_v151_safety.listing_fields(to_jsonb(r)) into v_now from public.requests r where r.id = v_q.request_id;
    if v_q.kind = 'offer' then select gimmi_v151_safety.listing_fields(to_jsonb(o)) into v_now from public.offers o where o.id = v_q.offer_id; end if;
    update gimmi_v151_safety.queue set status = case when v_decision = 'approve' then 'approved' else 'rejected' end,
           approved_rules = case when v_decision = 'approve' then (select array(select distinct unnest(approved_rules || rules))) else approved_rules end,
           approved_text = case when v_decision = 'approve' then v_now else approved_text end, recheck_at = null,
           reason = case when v_decision = 'reject' then v_reason else null end, decided_by = v_me, decided_at = now(), updated_at = now()
     where id = v_q.id;
    perform gimmi_v151_safety.log(v_q.id, null, case when v_q.status = 'appealed' then 'appeal_' else '' end || v_decision,
      case when v_q.kind = 'sender' then (case when v_decision = 'approve' then 'false_positive' else 'confirmed' end)
           else (case when v_decision = 'approve' then 'false_positive' else 'confirmed' end) end,
      v_q.rules, v_q.kind, coalesce(v_q.request_id, v_q.offer_id, v_q.user_id), v_reason);
    if v_q.kind = 'request' then
      select title into v_title from public.requests where id = v_q.request_id;
    end if;
    if v_decision = 'approve' then
      -- Повторное одобрение только возвращает публикацию: подписчики и покупатель о ней уже знают.
      if v_q.approved_text is null then perform gimmi_v151_safety.release(v_q);
      elsif v_q.kind = 'request' then update public.requests set is_hidden = false where id = v_q.request_id and is_hidden; end if;
      if v_q.kind in ('request', 'offer') and not v_seen then
        insert into public.notifications(recipient_id, request_id, offer_id, title, body)
        values (v_q.user_id, v_q.request_id, v_q.offer_id,
          case when v_q.status = 'appealed' then 'Обжалование рассмотрено: публикация одобрена' when v_q.kind = 'request' then 'Желание опубликовано' else 'Предложение отправлено покупателю' end,
          case when v_q.kind = 'request' then 'Модератор проверил «' || pg_catalog.left(coalesce(v_title, ''), 80) || '» — желание видно продавцам.'
               else 'Модератор проверил предложение — покупатель его видит.' end);
      end if;
    elsif v_q.kind in ('request', 'offer') then
      if v_seen and v_q.kind = 'request' then update public.requests set is_hidden = true where id = v_q.request_id and not is_hidden; end if;
      insert into public.notifications(recipient_id, request_id, offer_id, title, body)
      values (v_q.user_id, v_q.request_id, v_q.offer_id,
        case when v_q.status = 'appealed' then 'Обжалование рассмотрено: решение оставлено в силе' when v_q.kind = 'request' then 'Желание не прошло проверку' else 'Предложение не прошло проверку' end,
        'Причина: ' || v_reason || case when v_q.appeal_count < 2 then ' Решение можно обжаловать в карточке публикации.' else '' end);
    end if;
    return jsonb_build_object('ok', true);

  elsif p_action = 'event' then
    v_decision := p_data->>'decision';
    if v_decision not in ('confirmed', 'false_positive') then raise exception 'Неизвестное решение' using errcode = '22023'; end if;
    select * into v_e from gimmi_v151_safety.chat_events where id = (p_data->>'id')::bigint for update;
    if v_e.id is null then raise exception 'Событие не найдено' using errcode = 'P0002'; end if;
    update gimmi_v151_safety.chat_events set status = v_decision, decided_by = v_me, decided_at = now() where id = v_e.id;
    perform gimmi_v151_safety.log(null, v_e.id, 'chat_' || v_decision, v_decision, array[v_e.rule_code], v_e.source, v_e.message_id, p_data->>'note');
    return jsonb_build_object('ok', true);

  elsif p_action = 'history' then
    return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'action', d.action, 'verdict', d.verdict, 'rules', d.rules,
             'target_kind', d.target_kind, 'note', d.note, 'created_at', d.created_at, 'actor_name', coalesce(p.display_name, case when d.actor is null then 'Система' else 'Пользователь' end)) order by d.id desc)
      from (select * from gimmi_v151_safety.decisions order by id desc limit 100) d left join public.profiles p on p.id = d.actor), '[]'::jsonb);

  elsif p_action = 'rules' then
    return jsonb_build_object('can_edit', v_owner, 'rules', coalesce((select jsonb_agg(jsonb_build_object(
        'code', r.code, 'scope', r.scope, 'kind', r.kind, 'severity', r.severity, 'section', r.section, 'title', r.title,
        'message', r.message, 'advice', r.advice, 'pattern', r.pattern, 'allow_pattern', r.allow_pattern, 'enabled', r.enabled,
        'hits', (select count(*) from gimmi_v151_safety.chat_events e where e.rule_code = r.code)
              + (select count(*) from gimmi_v151_safety.queue q where q.kind <> 'sender' and r.code = any(q.rules)),
        'confirmed', (select count(*) from gimmi_v151_safety.decisions d where d.verdict = 'confirmed' and r.code = any(d.rules)),
        'false_positive', (select count(*) from gimmi_v151_safety.decisions d where d.verdict = 'false_positive' and r.code = any(d.rules)),
        'not_fraud', (select count(*) from gimmi_v151_safety.chat_events e where e.rule_code = r.code and e.recipient_ok))
      order by r.scope, r.severity, r.code) from gimmi_v151_safety.rules r), '[]'::jsonb));

  elsif p_action = 'rule_toggle' then
    update gimmi_v151_safety.rules set enabled = coalesce((p_data->>'enabled')::boolean, false), updated_by = v_me, updated_at = now()
     where code = p_data->>'code' returning * into v_r;
    if v_r.code is null then raise exception 'Правило не найдено' using errcode = 'P0002'; end if;
    perform gimmi_v151_safety.log(null, null, case when v_r.enabled then 'rule_on' else 'rule_off' end, null, array[v_r.code], 'rule', null, null);
    return jsonb_build_object('ok', true, 'enabled', v_r.enabled);

  elsif p_action = 'rule_save' then
    if not v_owner then raise exception 'Изменять выражения правил может только владелец площадки' using errcode = '42501'; end if;
    v_code := lower(pg_catalog.btrim(coalesce(p_data->>'code', '')));
    -- Новое правило не должно задевать контрольные безопасные фразы.
    select s.body into v_bad from gimmi_v151_safety.samples s
     where s.scope = p_data->>'scope' and s.expect = 'allow'
       and pg_catalog.regexp_replace(gimmi_v151_safety.norm(s.body), coalesce(nullif(p_data->>'allow_pattern', ''), '(?!)'), ' ', 'g') ~ (p_data->>'pattern')
     limit 1;
    if v_bad is not null then raise exception 'Правило задевает безопасную фразу «%». Уточни выражение или добавь исключение.', v_bad using errcode = '22023'; end if;
    insert into gimmi_v151_safety.rules(code, scope, kind, severity, section, title, message, advice, pattern, allow_pattern, enabled, updated_by)
    values (v_code, p_data->>'scope', coalesce(nullif(p_data->>'kind', ''), 'custom'), p_data->>'severity', nullif(p_data->>'section', ''),
            p_data->>'title', p_data->>'message', nullif(p_data->>'advice', ''), p_data->>'pattern', nullif(p_data->>'allow_pattern', ''),
            coalesce((p_data->>'enabled')::boolean, true), v_me)
    on conflict (code) do update set scope = excluded.scope, kind = excluded.kind, severity = excluded.severity, section = excluded.section,
      title = excluded.title, message = excluded.message, advice = excluded.advice, pattern = excluded.pattern,
      allow_pattern = excluded.allow_pattern, enabled = excluded.enabled, updated_by = v_me, updated_at = now();
    perform gimmi_v151_safety.log(null, null, 'rule_save', null, array[v_code], 'rule', null, null);
    return jsonb_build_object('ok', true);

  elsif p_action = 'test' then
    -- Проверка произвольного текста правилами (для модератора; текст никуда не сохраняется).
    return coalesce((select jsonb_agg(to_jsonb(h)) from gimmi_v151_safety.scan(pg_catalog.left(coalesce(p_data->>'text', ''), 2000), coalesce(p_data->>'scope', 'listing')) h), '[]'::jsonb);
  end if;
  raise exception 'Неизвестное действие' using errcode = '22023';
end $function$;

CREATE OR REPLACE FUNCTION gimmi_moderation.queues()
 RETURNS TABLE(ord integer, queue text, open bigint, oldest timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select 1, 'reports', count(*), min(created_at) from public.hochu_reports where status = 'new'
  union all select 2, 'safety', count(*), min(case when approved_text is null then created_at else coalesce(recheck_at, updated_at) end) from gimmi_v151_safety.queue
    where status in ('pending', 'appealed') or status = 'approved' and recheck_at is not null
  union all select 3, 'chat_safety', count(*), min(created_at) from gimmi_v151_safety.chat_events where status in ('new', 'review')
  union all select 4, 'verification', count(*), min(updated_at) from public.hochu_business_verifications_v181 where status = 'pending'
  union all select 5, 'support', count(*), min(created_at) from hochu_service_private.tickets where status in ('new', 'in_progress')
  union all select 6, 'cases', count(*), min(created_at) from hochu_growth_private.cases where status = 'open'
  union all select 7, 'social', count(*), min(created_at) from hochu_social_private.reports where status = 'new'
  union all select 8, 'questions', count(*), min(created_at) from hochu_questions_private.reports where status = 'new'
  union all select 9, 'ads', count(*), min(created_at) from hochu_social_private.campaigns where status = 'pending'
  union all select 10, 'suspensions', count(*), min(coalesce(reviewed_at, created_at)) from public.hochu_suspensions where coalesce(reviewed_at, created_at) < now() - interval '90 days'
$function$;

CREATE OR REPLACE FUNCTION gimmi_moderation.apply(p_kind text, p_target uuid, p_hide boolean, p_rule text, p_reason text, p_path text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
           decided_by = v_me, decided_at = now(), updated_at = now(), recheck_at = null, -- вернул — одобрил текст, который стоит сейчас
           approved_text = case when p_hide then approved_text else gimmi_v151_safety.listing_fields(to_jsonb(v_req)) end where request_id = p_target;
    if not found and p_hide then
      insert into gimmi_v151_safety.queue (kind, request_id, user_id, status, reason, decided_by, decided_at)
      values ('request', p_target, v_req.buyer_id, 'rejected', nullif(v_reason, ''), v_me, now());
    end if;
    v_user := v_req.buyer_id; v_name := v_req.title; v_request := p_target;

  elsif p_kind = 'offer' then
    select * into v_off from public.offers where id = p_target for update;
    if v_off.id is null then raise exception 'Предложение не найдено'; end if;
    -- Новый аудит, п. 564: скрыть можно и при начатой сделке. Сделку это не отменяет: её стороны по-прежнему видят предложение
    -- и переписку и получают предупреждение (ниже). Отменят сделку — предложение пропадёт у покупателя и выбрать его снова нельзя.
    if p_hide = not public.gimmi_offer_visible_v151(p_target) then raise exception '%', case when p_hide then 'Предложение уже скрыто' else 'Предложение уже видно' end; end if;
    update gimmi_v151_safety.queue set status = case when p_hide then 'rejected' else 'approved' end, reason = case when p_hide then nullif(v_reason, '') end,
           decided_by = v_me, decided_at = now(), updated_at = now(), recheck_at = null,
           approved_text = case when p_hide then approved_text else gimmi_v151_safety.listing_fields(to_jsonb(v_off)) end where offer_id = p_target;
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
  -- Новый аудит, п. 564: по предложению есть сделка — предупреждаем обе стороны, что она не отменена.
  if p_kind = 'offer' then
    insert into public.notifications (recipient_id, request_id, offer_id, title, body)
    select d.buyer_id, d.request_id, d.offer_id,
           case when p_hide then 'Модератор скрыл предложение по твоей сделке' else 'Предложение по твоей сделке снова видно' end,
           '«' || pg_catalog.left(coalesce(v_name, ''), 80) || '». ' || case when p_hide
             then 'Предложение нарушает правила ГИММИ. Сделка не отменена: если уже заплатил или что-то идёт не так — открой спор в сделке или напиши в «Поддержку».'
             else 'Модератор отменил прежнее решение.' end
      from public.deals d where d.offer_id = p_target and d.status <> 'cancelled';
    if p_hide then
      insert into public.notifications (recipient_id, request_id, offer_id, title, body)
      select d.seller_id, d.request_id, d.offer_id, 'Сделка по скрытому предложению не отменена',
             '«' || pg_catalog.left(coalesce(v_name, ''), 80) || '». Доведи сделку до конца или отмени её сам. Покупатель предупреждён.'
        from public.deals d where d.offer_id = p_target and d.status = 'selected';
    end if;
  end if;
end $function$;
