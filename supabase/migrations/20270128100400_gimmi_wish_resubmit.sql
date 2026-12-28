-- Аудит 643–741, п. 673: отклонённое желание автор исправляет и отправляет на повторную проверку.
--   • Правка отклонённого желания доступна только автору с активным аккаунтом и только вместе с повторной проверкой: триггер
--     в той же записи переводит решение в «на проверке». Желание остаётся скрытым, пока модератор не решит.
--   • Модератор видит текст, который отклонил, текст сейчас, прошлую причину и какая это попытка.
--   • Предел — 5 повторных отправок за сутки на человека.
-- Действия модератора (gimmi_moderation.apply, decide) не меняются. Уже выложенный сайт новых полей не читает.
set local lock_timeout = '2s';
alter table gimmi_v151_safety.queue
  add column if not exists rejected_text jsonb,             -- что модератор отклонил: поля текста, бюджет и фото до исправления
  add column if not exists resubmitted_at timestamptz,      -- когда автор прислал исправленное; новее decided_at — ждёт решения
  add column if not exists resubmits integer not null default 0;
comment on column gimmi_v151_safety.queue.rejected_text is 'Отклонённый текст желания до исправления автором (аудит, п. 673)';
create index if not exists admin_audit_hide_request on public.hochu_admin_audit_v16 (target_id, id desc) where action = 'hide_request';

create or replace function gimmi_moderation.resubmit() returns trigger
language plpgsql security definer set search_path = '' as $function$
declare v_me uuid := (select auth.uid()); v_q gimmi_v151_safety.queue%rowtype;
begin
  -- Только сам автор: правки модератора и служебные правки проверку не запускают. Остальные запреты — у сторожа правок
  -- (hochu_guard_request_edit_v240): он сработает после и примет желание, которое уже стоит на проверке.
  if v_me is null or old.buyer_id is distinct from v_me or not old.is_hidden or old.status <> 'open'
     or coalesce(current_setting('gimmi.moderation', true), '') = 'on'
     or row(new.title, new.description, new.category, new.city, new.budget, new.image_paths)
        is not distinct from row(old.title, old.description, old.category, old.city, old.budget, old.image_paths) then
    return new;
  end if;
  select * into v_q from gimmi_v151_safety.queue q where q.request_id = old.id for update;
  if v_q.status is distinct from 'rejected' then return new; end if;
  if not public.hochu_account_active_v10() then raise exception 'Требуется активный аккаунт' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('gimmi_resubmit:' || v_me, 0));
  if (select count(*) from gimmi_v151_safety.decisions d where d.actor = v_me and d.action = 'resubmit' and d.created_at > now() - interval '1 day') >= 5 then
    raise exception 'За сутки на повторную проверку можно отправить не больше 5 исправленных желаний. Попробуй завтра.' using errcode = 'P0001';
  end if;
  update gimmi_v151_safety.queue
     set status = 'pending', resubmitted_at = now(), resubmits = resubmits + 1, updated_at = now(),
         rejected_text = gimmi_v151_safety.listing_fields(to_jsonb(old)) || jsonb_build_object('budget', old.budget, 'photos', to_jsonb(old.image_paths))
   where id = v_q.id;
  perform gimmi_v151_safety.log(v_q.id, null, 'resubmit', null, v_q.rules, 'request', old.id, null);
  new.is_hidden := true;
  return new;
end $function$;
revoke all on function gimmi_moderation.resubmit() from public, anon, authenticated;
-- Имя — между проверкой текста (a0_…) и сторожем правок (hochu_…): триггеры BEFORE идут по алфавиту.
drop trigger if exists a1_gimmi_resubmit on public.requests;
create trigger a1_gimmi_resubmit before update of title, description, category, city, budget, image_paths on public.requests
  for each row when (old.is_hidden) execute function gimmi_moderation.resubmit();

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Правка: скрытое желание проверяет сторож (он знает, отклонено оно или скрыто иначе). Ничего не изменилось — говорим об этом.
select pg_temp.patch('public.hochu_request_edit_v240(uuid,bigint,text,text,text,text,numeric,text[])',
  '(v_request.is_hidden and not public.gimmi_request_on_review_v151(p_request_id)) or ', '');
select pg_temp.patch('public.hochu_request_edit_v240(uuid,bigint,text,text,text,text,numeric,text[])',
  E'  return to_jsonb(v_request);\n',
  E'  if v_request.is_hidden and not public.gimmi_request_on_review_v151(p_request_id) then\n'
  || E'    raise exception \'Желание скрыто модератором. Измени его, чтобы отправить на проверку\';\n'
  || E'  end if;\n'
  || E'  return to_jsonb(v_request);\n');

-- Автору: можно ли исправить, ждёт ли исправленное решения и пункт правил из решения модератора.
select pg_temp.patch('public.gimmi_safety_v151(text,jsonb)',
  E'               \'updated_at\', q.updated_at,\n               \'reasons\'',
  E'               \'updated_at\', q.updated_at, \'resent\', q.status = \'pending\' and q.resubmitted_at > q.decided_at,\n'
  || E'               \'can_fix\', q.status = \'rejected\' and exists (select 1 from public.requests w where w.id = q.request_id and w.status = \'open\' and w.is_hidden\n'
  || E'                            and (w.expires_at is null or w.expires_at > now())\n'
  || E'                            and not exists (select 1 from public.deals d where d.request_id = w.id and d.status <> \'cancelled\')),\n'
  || E'               \'rule\', case when q.status = \'rejected\' then (select jsonb_build_object(\'title\', m.title, \'url\', m.url)\n'
  || E'                          from (select x.details->>\'rule\' code from public.hochu_admin_audit_v16 x\n'
  || E'                                 where x.target_id = q.request_id and x.action = \'hide_request\' order by x.id desc limit 1) a\n'
  || E'                          join gimmi_moderation.rules m on m.code = a.code) end,\n'
  || E'               \'reasons\'');

-- Модератору: что отклонили, что прислали и прошлое решение.
select pg_temp.patch('public.gimmi_safety_admin_v151(text,jsonb)',
  E'\'user_id\', q.user_id, \'user_name\', coalesce(p.display_name, \'Пользователь\'),\n               \'target_id\'',
  E'\'user_id\', q.user_id, \'user_name\', coalesce(p.display_name, \'Пользователь\'),\n'
  || E'               \'fixed\', case when q.status in (\'pending\', \'appealed\') and q.resubmitted_at > q.decided_at then jsonb_build_object(\n'
  || E'                  \'was\', pg_catalog.left(pg_catalog.concat_ws(E\'\\n\', gimmi_v151_safety.fields_text(q.rejected_text), pg_catalog.concat_ws(\' · \', q.rejected_text->>\'category\', q.rejected_text->>\'city\')), 3000),\n'
  || E'                  \'now\', pg_catalog.left(pg_catalog.concat_ws(E\'\\n\', gimmi_v151_safety.fields_text(gimmi_v151_safety.listing_fields(to_jsonb(rq))), pg_catalog.concat_ws(\' · \', rq.category, rq.city)), 3000),\n'
  || E'                  \'budget_was\', q.rejected_text->\'budget\', \'budget_now\', rq.budget,\n'
  || E'                  \'photos_added\', (select count(*) from unnest(rq.image_paths) f where not coalesce(q.rejected_text->\'photos\', \'[]\'::jsonb) ? f),\n'
  || E'                  \'photos_removed\', (select count(*) from jsonb_array_elements_text(coalesce(q.rejected_text->\'photos\', \'[]\'::jsonb)) f where f <> all (rq.image_paths)),\n'
  || E'                  \'decided_at\', q.decided_at, \'times\', q.resubmits) end,\n'
  || E'               \'target_id\'');
