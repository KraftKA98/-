-- Новый аудит, п. 582: у каждой стороны спора свой запас мест для доказательств и документов.
-- Было: 40 файлов и 40 записей на сделку на двоих, 20 документов на двоих — кто первым занял места, тот закрыл дверь второму.
-- Стало: в споре до 20 файлов и до 20 записей у каждого участника, в «Чеках и документах» — до 10 у каждого.
-- Файл, к которому за час не появилась запись, места не занимает. Отказ объясняет предел понятными словами.
-- Откат: supabase/rollback/20270122020300_gimmi_evidence_per_side_rollback.sql

-- Файлы спора: счёт по папке участника (<сделка>/<участник>/…), а не по всей сделке.
CREATE OR REPLACE FUNCTION hochu_growth_private.evidence_path(p_path text, p_write boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;begin
 if auth.uid() is null or p_path!~'^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|pdf)$' then return false;end if;
 begin v_id:=split_part(p_path,'/',1)::uuid;exception when invalid_text_representation then return false;end;
 if not hochu_growth_private.can_deal(v_id) then return false;end if;
 -- п. 582: считаем файлы только этого участника; сам проверяемый файл и брошенные больше часа назад не в счёт
 if p_write then return split_part(p_path,'/',2)=auth.uid()::text and public.hochu_account_active_v10() and exists(select 1 from public.deals _sql_d where _sql_d.id=v_id and (_sql_d.buyer_id=auth.uid() or _sql_d.seller_id=auth.uid()) and (_sql_d.status='selected' or _sql_d.completed_at>now()-interval '14 days'))
  and (select count(*) from storage.objects o where o.bucket_id='hochu-deal-evidence-v26' and o.name like v_id::text||'/'||auth.uid()::text||'/%' and o.name<>p_path
        and (coalesce(o.created_at,now())>now()-interval '1 hour' or exists(select 1 from hochu_growth_private.evidence e where e.object_path=o.name)))<20;end if;
 return exists(select 1 from hochu_growth_private.evidence where object_path=p_path) or split_part(p_path,'/',2)=auth.uid()::text;
end$function$;

-- Правка одного места в большой функции: остальной текст берётся из базы как есть, чужие правки не затираются.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Записи спора: до 20 у каждого участника.
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$if (select count(*) from hochu_growth_private.evidence where deal_id=id)>=40 then raise exception 'До 40 доказательств на сделку';end if;$$,
  $$if (select count(*) from hochu_growth_private.evidence _sql_e where _sql_e.deal_id=id and _sql_e.author_id=actor)>=20 then raise exception 'Ты приложил 20 материалов — это предел. Допиши важное в споре';end if; -- п. 582: счёт по автору$$);

-- Документы сделки: загрузка — не больше 10 своих файлов в папке сделки (брошенные больше часа назад не в счёт).
CREATE OR REPLACE FUNCTION public.gimmi_demand_doc_access_v151(p_name text, p_write boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (select auth.uid()) is not null
    and p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png|heic)$'
    and exists (select 1 from public.deals d
                 where d.id = split_part(p_name, '/', 1)::uuid
                   and (select auth.uid()) in (d.buyer_id, d.seller_id)
                   and (not p_write or (d.status <> 'cancelled' and public.hochu_account_active_v10())))
    and (not p_write or (select count(*) from storage.objects o
                          where o.bucket_id = 'gimmi-docs-v151' and o.name like split_part(p_name, '/', 1) || '/%' and o.name <> p_name
                            and coalesce(o.owner_id, o.owner::text) = (select auth.uid())::text
                            and (coalesce(o.created_at, now()) > now() - interval '1 hour'
                                 or exists (select 1 from gimmi_v151_demand.documents x where x.path = o.name))) < 10);
$function$;

-- Документы сделки: запись — до 10 у каждого участника.
CREATE OR REPLACE FUNCTION public.gimmi_demand_doc_add_v151(p_deal_id uuid, p_path text, p_kind text DEFAULT 'receipt'::text, p_title text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid := auth.uid(); d public.deals; o record; v_id uuid; v_title text := btrim(coalesce(p_title, '')); v_other uuid; v_req text;
begin
  if a is null or not public.hochu_account_active_v10() then raise exception 'Нужен вход в аккаунт' using errcode = '42501'; end if;
  select * into d from public.deals where id = p_deal_id;
  if not found or a not in (d.buyer_id, d.seller_id) then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
  if d.status = 'cancelled' then raise exception 'Сделка отменена — документы добавить нельзя' using errcode = '42501'; end if;
  -- Повтор того же файла — прежний ответ, без нового счёта.
  select x.id into v_id from gimmi_v151_demand.documents x where x.path = p_path and x.uploader_id = a;
  if v_id is not null then return jsonb_build_object('id', v_id, 'repeat', true); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_deal_id::text, 151));
  -- п. 582: у каждого участника свой запас — 10 документов
  if (select count(*) from gimmi_v151_demand.documents x where x.deal_id = p_deal_id and x.uploader_id = a) >= 10 then
    raise exception 'Ты приложил 10 документов к этой сделке — это предел. Удали лишний, чтобы добавить новый' using errcode = '23514'; end if;
  if p_path is null or split_part(p_path, '/', 1) <> p_deal_id::text or not public.gimmi_demand_doc_access_v151(p_path, true) then
    raise exception 'Неверный путь файла' using errcode = '22023'; end if;
  if coalesce(p_kind, '') not in ('receipt', 'warranty', 'invoice', 'act', 'photo', 'other') then raise exception 'Неизвестный тип документа' using errcode = '22023'; end if;
  if char_length(v_title) > 120 or v_title ~ '[\r\n]' then raise exception 'Название документа — до 120 символов в одну строку' using errcode = '22023'; end if;
  select so.name, so.metadata, coalesce(so.owner_id, so.owner::text) as owner_text into o
    from storage.objects so where so.bucket_id = 'gimmi-docs-v151' and so.name = p_path;
  if not found then raise exception 'Файл не найден — загрузи его ещё раз' using errcode = 'P0002'; end if;
  if o.owner_text is distinct from a::text then raise exception 'Файл загружен другим пользователем' using errcode = '42501'; end if;
  insert into gimmi_v151_demand.documents (deal_id, uploader_id, path, kind, title, mime, size_bytes)
  values (p_deal_id, a, p_path, p_kind, v_title, left(coalesce(o.metadata->>'mimetype', ''), 100), greatest(0, coalesce((o.metadata->>'size')::bigint, 0)))
  on conflict (path) do nothing returning id into v_id;
  if v_id is null then select id into v_id from gimmi_v151_demand.documents where path = p_path and uploader_id = a; return jsonb_build_object('id', v_id, 'repeat', true); end if;
  -- Второму участнику — уведомление без имени файла и без содержимого.
  v_other := case when a = d.buyer_id then d.seller_id else d.buyer_id end;
  select r.title into v_req from public.requests r where r.id = d.request_id;
  insert into public.notifications (recipient_id, title, body, request_id)
  values (v_other, case when a = d.seller_id then 'Продавец приложил документ к покупке' else 'Покупатель приложил документ к сделке' end,
          '«' || left(coalesce(v_req, 'Сделка'), 80) || '»: ' || case p_kind when 'receipt' then 'чек' when 'warranty' then 'гарантийный талон' when 'invoice' then 'счёт или накладная' when 'act' then 'акт' when 'photo' then 'фото' else 'документ' end || '. Открыть: профиль → «Мой спрос».',
          d.request_id);
  return jsonb_build_object('id', v_id, 'repeat', false);
end $function$;
