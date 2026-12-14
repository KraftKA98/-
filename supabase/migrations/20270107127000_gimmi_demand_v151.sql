-- ГИММИ 151 (CL-018): личное пространство покупателя «Мой спрос».
-- Покупки (public.deals, где покупатель — я), исполненные желания, расходы по месяцам и категориям, подтверждённая экономия
-- (только при обоснованной сравнительной цене), электронные чеки и документы сделки (приватная корзина Storage),
-- гарантийные сроки и напоминания об их окончании (за 30 и 7 дней) через диспетчер gimmi_ops_v151.
-- Все таблицы — в приватной схеме с RLS; клиенту доступны только функции public.gimmi_demand_*_v151 с проверкой прав.
-- Документы видят только участники сделки (покупатель и продавец); ссылки на скачивание — подписанные, на 2 минуты (клиент).

create schema if not exists gimmi_v151_demand;
revoke all on schema gimmi_v151_demand from public, anon, authenticated;

-- ── Документы сделки: метаданные файлов из корзины gimmi-docs-v151 ──
create table if not exists gimmi_v151_demand.documents (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  uploader_id uuid not null,
  path text not null unique,
  kind text not null default 'receipt' check (kind in ('receipt', 'warranty', 'invoice', 'act', 'photo', 'other')),
  title text not null default '' check (char_length(title) <= 120),
  mime text not null default '' check (char_length(mime) <= 100),
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  created_at timestamptz not null default now()
);
create index if not exists documents_deal_v151 on gimmi_v151_demand.documents (deal_id, created_at desc);
alter table gimmi_v151_demand.documents enable row level security;

-- ── Гарантия, указанная покупателем вручную (если в условиях предложения её нет или она другая) ──
create table if not exists gimmi_v151_demand.warranties (
  deal_id uuid primary key references public.deals(id) on delete cascade,
  buyer_id uuid not null,
  ends_on date not null,
  updated_at timestamptz not null default now()
);
alter table gimmi_v151_demand.warranties enable row level security;

-- ── Отправленные напоминания: одно напоминание каждого вида на дату окончания (повтор задачи не дублирует) ──
create table if not exists gimmi_v151_demand.reminders (
  deal_id uuid not null references public.deals(id) on delete cascade,
  kind text not null check (kind in ('30', '7')),
  ends_on date not null,
  sent_at timestamptz not null default now(),
  primary key (deal_id, kind, ends_on)
);
alter table gimmi_v151_demand.reminders enable row level security;

-- ── Срок гарантии из условий предложения ──
-- offer-details.js сохраняет условия первым блоком описания: «Условия предложения:\n…\nГарантия, месяцев: 12».
-- Поддерживаем и краткую запись «Гарантия: Продавца · 12 мес.» / «гарантия 12 мес.» / «гарантия 2 года».
create or replace function gimmi_v151_demand.offer_warranty_months(p_text text)
returns integer language plpgsql immutable set search_path = '' as $$
declare m text[]; v integer;
begin
  if p_text is null or p_text = '' then return null; end if;
  m := regexp_match(p_text, '(?n)^Гарантия, месяцев:[ \t]*(\d{1,3})[ \t]*$');
  if m is null then m := regexp_match(p_text, '(?i)гаранти[яюи][^\n\d]{0,30}?(\d{1,3})[ \t]*(?:мес)'); end if;
  if m is not null then v := m[1]::integer; return case when v between 1 and 120 then v end; end if;
  m := regexp_match(p_text, '(?i)гаранти[яюи][^\n\d]{0,30}?(\d{1,2})[ \t]*(?:год|года|лет)(?![а-я])');
  if m is not null then v := m[1]::integer * 12; return case when v between 12 and 120 then v end; end if;
  return null;
end $$;
revoke all on function gimmi_v151_demand.offer_warranty_months(text) from public, anon, authenticated;

-- Дата окончания гарантии: ручная запись покупателя важнее условий предложения. Отсчёт — от завершения сделки.
create or replace function gimmi_v151_demand.warranty_end(p_deal public.deals)
returns date language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select w.ends_on from gimmi_v151_demand.warranties w where w.deal_id = p_deal.id),
    case when p_deal.status = 'completed' and p_deal.completed_at is not null
      then (p_deal.completed_at::date + make_interval(months => gimmi_v151_demand.offer_warranty_months(p_deal.offer_description)))::date end);
$$;
revoke all on function gimmi_v151_demand.warranty_end(public.deals) from public, anon, authenticated;

-- ── Проверка доступа к файлу корзины: путь <deal_id>/<uuid>.<ext>, только участники сделки ──
create or replace function public.gimmi_demand_doc_access_v151(p_name text, p_write boolean default false)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png|heic)$'
    and exists (select 1 from public.deals d
                 where d.id = split_part(p_name, '/', 1)::uuid
                   and (select auth.uid()) in (d.buyer_id, d.seller_id)
                   and (not p_write or (d.status <> 'cancelled' and public.hochu_account_active_v10())));
$$;
revoke all on function public.gimmi_demand_doc_access_v151(text, boolean) from public, anon;
grant execute on function public.gimmi_demand_doc_access_v151(text, boolean) to authenticated;

-- ── Приватная корзина: pdf/jpg/png/heic до 10 МБ ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gimmi-docs-v151', 'gimmi-docs-v151', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists gimmi_docs_read_v151 on storage.objects;
drop policy if exists gimmi_docs_insert_v151 on storage.objects;
drop policy if exists gimmi_docs_delete_v151 on storage.objects;
create policy gimmi_docs_read_v151 on storage.objects for select to authenticated
  using (bucket_id = 'gimmi-docs-v151' and public.gimmi_demand_doc_access_v151(name, false));
create policy gimmi_docs_insert_v151 on storage.objects for insert to authenticated
  with check (bucket_id = 'gimmi-docs-v151' and public.gimmi_demand_doc_access_v151(name, true));
-- Удалить файл может только тот, кто его загрузил (и только пока он участник сделки).
create policy gimmi_docs_delete_v151 on storage.objects for delete to authenticated
  using (bucket_id = 'gimmi-docs-v151' and coalesce(owner_id, owner::text) = (select auth.uid())::text and public.gimmi_demand_doc_access_v151(name, false));

-- ── Документы: добавить (после загрузки файла), удалить, список для окна сделки ──
create or replace function public.gimmi_demand_doc_add_v151(p_deal_id uuid, p_path text, p_kind text default 'receipt', p_title text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a uuid := auth.uid(); d public.deals; o record; v_id uuid; v_title text := btrim(coalesce(p_title, '')); v_other uuid; v_req text;
begin
  if a is null or not public.hochu_account_active_v10() then raise exception 'Нужен вход в аккаунт' using errcode = '42501'; end if;
  select * into d from public.deals where id = p_deal_id;
  if not found or a not in (d.buyer_id, d.seller_id) then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
  if d.status = 'cancelled' then raise exception 'Сделка отменена — документы добавить нельзя' using errcode = '42501'; end if;
  if p_path is null or split_part(p_path, '/', 1) <> p_deal_id::text or not public.gimmi_demand_doc_access_v151(p_path, true) then
    raise exception 'Неверный путь файла' using errcode = '22023'; end if;
  if coalesce(p_kind, '') not in ('receipt', 'warranty', 'invoice', 'act', 'photo', 'other') then raise exception 'Неизвестный тип документа' using errcode = '22023'; end if;
  if char_length(v_title) > 120 or v_title ~ '[\r\n]' then raise exception 'Название документа — до 120 символов в одну строку' using errcode = '22023'; end if;
  select so.name, so.metadata, coalesce(so.owner_id, so.owner::text) as owner_text into o
    from storage.objects so where so.bucket_id = 'gimmi-docs-v151' and so.name = p_path;
  if not found then raise exception 'Файл не найден — загрузите его ещё раз' using errcode = 'P0002'; end if;
  if o.owner_text is distinct from a::text then raise exception 'Файл загружен другим пользователем' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_deal_id::text, 151));
  if (select count(*) from gimmi_v151_demand.documents where deal_id = p_deal_id) >= 20 then
    raise exception 'К одной сделке можно приложить до 20 документов' using errcode = '23514'; end if;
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
end $$;
revoke all on function public.gimmi_demand_doc_add_v151(uuid, text, text, text) from public, anon;
grant execute on function public.gimmi_demand_doc_add_v151(uuid, text, text, text) to authenticated;

create or replace function public.gimmi_demand_doc_delete_v151(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare a uuid := auth.uid(); v_path text;
begin
  if a is null then raise exception 'Нужен вход в аккаунт' using errcode = '42501'; end if;
  delete from gimmi_v151_demand.documents where id = p_id and uploader_id = a returning path into v_path;
  if v_path is null then raise exception 'Удалить документ может только тот, кто его загрузил' using errcode = '42501'; end if;
  return v_path; -- клиент удаляет сам файл из корзины (политика delete — только загрузившему)
end $$;
revoke all on function public.gimmi_demand_doc_delete_v151(uuid) from public, anon;
grant execute on function public.gimmi_demand_doc_delete_v151(uuid) to authenticated;

create or replace function gimmi_v151_demand.docs_json(p_deal_id uuid, p_actor uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'path', x.path, 'kind', x.kind, 'title', x.title, 'mime', x.mime, 'size', x.size_bytes,
           'created_at', x.created_at, 'mine', x.uploader_id = p_actor, 'by', case when x.uploader_id = d.buyer_id then 'buyer' else 'seller' end) order by x.created_at desc), '[]'::jsonb)
    from gimmi_v151_demand.documents x join public.deals d on d.id = x.deal_id where x.deal_id = p_deal_id;
$$;
revoke all on function gimmi_v151_demand.docs_json(uuid, uuid) from public, anon, authenticated;

create or replace function public.gimmi_demand_deal_docs_v151(p_deal_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare a uuid := auth.uid(); d public.deals;
begin
  select * into d from public.deals where id = p_deal_id;
  if a is null or not found or a not in (d.buyer_id, d.seller_id) then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
  return jsonb_build_object('deal_id', d.id, 'status', d.status, 'role', case when a = d.buyer_id then 'buyer' else 'seller' end,
                            'can_upload', d.status <> 'cancelled', 'documents', gimmi_v151_demand.docs_json(d.id, a));
end $$;
revoke all on function public.gimmi_demand_deal_docs_v151(uuid) from public, anon;
grant execute on function public.gimmi_demand_deal_docs_v151(uuid) to authenticated;

-- ── Гарантия вручную: только покупатель; null — убрать ручную дату и вернуться к условиям предложения ──
create or replace function public.gimmi_demand_warranty_set_v151(p_deal_id uuid, p_ends_on date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a uuid := auth.uid(); d public.deals; v_start date;
begin
  if a is null or not public.hochu_account_active_v10() then raise exception 'Нужен вход в аккаунт' using errcode = '42501'; end if;
  select * into d from public.deals where id = p_deal_id;
  if not found or d.buyer_id <> a then raise exception 'Гарантию указывает покупатель этой сделки' using errcode = '42501'; end if;
  if d.status = 'cancelled' then raise exception 'Сделка отменена' using errcode = '42501'; end if;
  if p_ends_on is null then delete from gimmi_v151_demand.warranties where deal_id = d.id;
  else
    v_start := coalesce(d.completed_at, d.selected_at)::date;
    if p_ends_on < v_start or p_ends_on > v_start + interval '30 years' then raise exception 'Проверьте дату окончания гарантии' using errcode = '22023'; end if;
    insert into gimmi_v151_demand.warranties (deal_id, buyer_id, ends_on) values (d.id, a, p_ends_on)
    on conflict (deal_id) do update set ends_on = excluded.ends_on, updated_at = now();
  end if;
  return jsonb_build_object('deal_id', d.id, 'ends_on', gimmi_v151_demand.warranty_end(d));
end $$;
revoke all on function public.gimmi_demand_warranty_set_v151(uuid, date) from public, anon;
grant execute on function public.gimmi_demand_warranty_set_v151(uuid, date) to authenticated;

-- ── «Мой спрос»: всё о покупках текущего пользователя одним запросом ──
-- Подтверждённая экономия: только по завершённым сделкам и только если по тому же желанию пришло не меньше двух других
-- предложений от других продавцов. Экономия = медиана их цен − цена выбранного предложения (если > 0). Иначе — причина.
create or replace function public.gimmi_demand_overview_v151()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare a uuid := auth.uid(); v_purchases jsonb; v_fulfilled jsonb; v_months jsonb; v_cats jsonb; v_stats jsonb;
begin
  if a is null then raise exception 'Нужен вход в аккаунт' using errcode = '42501'; end if;
  with my as (
    select d.*, r.title, r.category, r.city, r.budget, r.description as request_description, r.quantity as request_quantity,
           p.display_name as seller_name, gimmi_v151_demand.warranty_end(d) as w_end,
           gimmi_v151_demand.offer_warranty_months(d.offer_description) as w_months,
           exists (select 1 from gimmi_v151_demand.warranties w where w.deal_id = d.id) as w_manual
      from public.deals d
      join public.requests r on r.id = d.request_id
      left join public.profiles p on p.id = d.seller_id
     where d.buyer_id = a
  ), cmp as (
    select m.id, count(o.id) as n,
           percentile_cont(0.5) within group (order by o.price) as med
      from my m left join public.offers o on o.request_id = m.request_id and o.id <> m.offer_id and o.seller_id <> m.seller_id and o.price > 0
     group by m.id
  ), rws as (
    select m.*, c.n as cmp_n, c.med as cmp_med,
           case when m.status = 'completed' and c.n >= 2 and m.offer_price is not null and c.med - m.offer_price > 0
                then round(c.med - m.offer_price) end as saved
      from my m join cmp c on c.id = m.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'deal_id', x.id, 'request_id', x.request_id, 'offer_id', x.offer_id, 'title', x.title, 'category', x.category, 'city', x.city,
           'budget', x.budget, 'request_description', x.request_description, 'quantity', x.quantity, 'status', x.status,
           'offer_price', x.offer_price, 'offer_description', x.offer_description, 'selected_at', x.selected_at, 'completed_at', x.completed_at,
           'seller_id', x.seller_id, 'seller_name', coalesce(x.seller_name, 'Продавец'),
           'warranty', jsonb_build_object('ends_on', x.w_end, 'months', x.w_months, 'source', case when x.w_manual then 'manual' when x.w_end is not null then 'offer' end,
                                          'days_left', case when x.w_end is not null then x.w_end - current_date end,
                                          'start', coalesce(x.completed_at, x.selected_at)::date),
           'savings', case when x.saved is not null then jsonb_build_object('amount', x.saved, 'median', round(x.cmp_med), 'compared', x.cmp_n, 'method', 'median_other_offers')
                           else jsonb_build_object('reason', case when x.status <> 'completed' then 'not_completed' when x.cmp_n < 2 then 'few_offers' else 'not_cheaper' end, 'compared', x.cmp_n) end,
           'documents', gimmi_v151_demand.docs_json(x.id, a)
         ) order by coalesce(x.completed_at, x.selected_at) desc), '[]'::jsonb)
    into v_purchases from rws x;

  -- Исполненные желания: закрытые желания с завершённой сделкой или с отметкой «купил здесь / нашёл в другом месте» (выбранная, но не завершённая сделка — ещё не исполнено).
  select coalesce(jsonb_agg(jsonb_build_object('request_id', f.id, 'title', f.title, 'category', f.category, 'city', f.city, 'budget', f.budget,
           'description', f.description, 'quantity', f.quantity, 'closed_at', f.closed_at, 'how', f.how) order by f.closed_at desc nulls last), '[]'::jsonb)
    into v_fulfilled
    from (
      select r.id, r.title, r.category, r.city, r.budget, r.description, r.quantity,
             coalesce(c.closed_at, dd.completed_at, r.created_at) as closed_at,
             case when dd.id is not null or c.kind = 'deal' then 'deal' when c.reason = 'bought_here' then 'bought_here' else 'elsewhere' end as how
        from public.requests r
        left join lateral (select x.kind, x.reason, x.closed_at from gimi_v117_private.closures x
                            where x.request_id = r.id and x.reopened_at is null order by x.closed_at desc limit 1) c on true
        left join lateral (select d.id, d.completed_at from public.deals d where d.request_id = r.id and d.buyer_id = a and d.status = 'completed'
                            order by d.completed_at desc nulls last limit 1) dd on true
       where r.buyer_id = a and r.status = 'closed'
         and (dd.id is not null or c.reason in ('bought_here', 'found_elsewhere'))
       limit 200
    ) f;

  -- Расходы: только завершённые сделки (реальные суммы сделок, без доставки).
  select coalesce(jsonb_agg(jsonb_build_object('month', t.month, 'total', t.total, 'count', t.n) order by t.month), '[]'::jsonb) into v_months
    from (select to_char(date_trunc('month', d.completed_at), 'YYYY-MM') as month, sum(d.offer_price) as total, count(*) as n
            from public.deals d where d.buyer_id = a and d.status = 'completed' and d.completed_at > now() - interval '12 months' and d.offer_price is not null
           group by 1) t;
  select coalesce(jsonb_agg(jsonb_build_object('category', t.category, 'total', t.total, 'count', t.n) order by t.total desc), '[]'::jsonb) into v_cats
    from (select r.category, sum(d.offer_price) as total, count(*) as n
            from public.deals d join public.requests r on r.id = d.request_id
           where d.buyer_id = a and d.status = 'completed' and d.offer_price is not null group by r.category) t;
  select jsonb_build_object(
           'spent_total', coalesce(sum(case when (p->>'status') = 'completed' then (p->>'offer_price')::numeric end), 0),
           'completed_count', count(*) filter (where (p->>'status') = 'completed'),
           'active_count', count(*) filter (where (p->>'status') = 'selected'),
           'savings_total', coalesce(sum((p->'savings'->>'amount')::numeric), 0),
           'savings_count', count(*) filter (where p->'savings' ? 'amount'),
           'warranties_active', count(*) filter (where (p->'warranty'->>'days_left')::integer >= 0),
           'warranties_soon', count(*) filter (where (p->'warranty'->>'days_left')::integer between 0 and 30),
           'documents_count', coalesce(sum(jsonb_array_length(p->'documents')), 0))
    into v_stats from jsonb_array_elements(v_purchases) p;
  return jsonb_build_object('purchases', v_purchases, 'fulfilled', v_fulfilled, 'months', v_months, 'categories', v_cats, 'stats', v_stats, 'today', current_date);
end $$;
revoke all on function public.gimmi_demand_overview_v151() from public, anon;
grant execute on function public.gimmi_demand_overview_v151() to authenticated;

-- ── Напоминания об окончании гарантии: раз в сутки (диспетчер), за 30 и за 7 дней ──
create or replace function gimmi_v151_demand.warranty_reminders()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_kind text; v_sent integer := 0; v_inserted boolean;
begin
  for r in
    select d.id, d.buyer_id, d.request_id, q.title, gimmi_v151_demand.warranty_end(d) as ends_on
      from public.deals d join public.requests q on q.id = d.request_id
     where d.status <> 'cancelled'
       and gimmi_v151_demand.warranty_end(d) between current_date and current_date + 30
  loop
    v_kind := case when r.ends_on - current_date <= 7 then '7' else '30' end;
    insert into gimmi_v151_demand.reminders (deal_id, kind, ends_on) values (r.id, v_kind, r.ends_on)
    on conflict do nothing returning true into v_inserted;
    if v_inserted then
      insert into public.notifications (recipient_id, title, body, request_id)
      values (r.buyer_id,
              case when v_kind = '7' then 'Гарантия заканчивается через ' || (r.ends_on - current_date) || ' дн.' else 'Гарантия заканчивается через месяц' end,
              '«' || left(r.title, 80) || '»: гарантия до ' || to_char(r.ends_on, 'DD.MM.YYYY') || '. Проверьте товар и держите чек под рукой — он в разделе «Мой спрос».',
              r.request_id);
      v_sent := v_sent + 1;
    end if;
    v_inserted := null;
  end loop;
  return v_sent;
end $$;
revoke all on function gimmi_v151_demand.warranty_reminders() from public, anon, authenticated;

do $$ begin
  if to_regclass('gimmi_ops_v151.tasks') is not null then
    insert into gimmi_ops_v151.tasks(name, fn, every, priority) values ('demand_warranty_reminders_v151', 'gimmi_v151_demand.warranty_reminders()', interval '1 day', 50)
    on conflict (name) do update set fn = excluded.fn, every = excluded.every;
  end if; end $$;
