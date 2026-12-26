-- ГИММИ, новый аудит, п. 510: «Знаю, где купить» — подсказать по чужому желанию может любой вошедший, а не только продавец.
-- Подсказка — коротко «что и где», по желанию цена; одна от человека на желание; без ссылок, телефонов и почты.
-- Видят её автор желания (блок «Люди подсказали») и сам подсказавший. Автор желания отвечает «Помогло» или «Не то»
-- и может пожаловаться: жалоба уходит модератору обычной жалобой на человека, подсказка скрывается.
-- Удаляется вместе с желанием и вместе с аккаунтом подсказавшего (внешние ключи с каскадом).
-- Прежняя страница сайта о подсказках не знает: для неё ничего не меняется.

create schema if not exists gimmi_tips;
revoke all on schema gimmi_tips from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_tips', 'market', 'cascade', 'Подсказки «Знаю, где купить» к желаниям')
on conflict (schema_name) do nothing;

create table if not exists gimmi_tips.tips (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 10 and 300),
  price numeric check (price is null or (price > 0 and price <= 1000000000)),
  verdict text check (verdict in ('helped', 'wrong')),
  verdict_at timestamptz,
  reported_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (request_id, author_id)
);
comment on table gimmi_tips.tips is 'Подсказки «Знаю, где купить» (п. 510): кто, к какому желанию, что и где, цена, ответ автора желания';
create index if not exists tips_author_idx on gimmi_tips.tips (author_id, created_at desc);
alter table gimmi_tips.tips enable row level security;
drop policy if exists deny_clients on gimmi_tips.tips;
create policy deny_clients on gimmi_tips.tips to anon, authenticated using (false) with check (false);
revoke all on gimmi_tips.tips from public, anon, authenticated;

create or replace function public.gimmi_tips(p_action text, p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $fn$
declare
  a uuid := auth.uid();
  r public.requests%rowtype;
  t gimmi_tips.tips%rowtype;
  v_body text := btrim(regexp_replace(coalesce(p_data->>'body', ''), '[[:space:]]+', ' ', 'g'));
  v_price numeric;
  v_open boolean;
begin
  if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Войди в активный аккаунт' using errcode = '42501';
  end if;

  if p_action in ('list', 'add') then
    -- Порядок замков: сначала желание. Запись подсказки — под замком строки желания: пределы считаются без гонок.
    if p_action = 'add' then
      select * into r from public.requests where id = (p_data->>'request_id')::uuid for update;
    else
      select * into r from public.requests where id = (p_data->>'request_id')::uuid;
    end if;
    v_open := r.id is not null and r.status = 'open' and not r.is_hidden and (r.expires_at is null or r.expires_at > clock_timestamp())
      and not exists (select 1 from public.deals d where d.request_id = r.id and d.status <> 'cancelled');
  end if;

  if p_action = 'list' then
    -- Чужое скрытое или несуществующее желание отвечает пустым списком: по нему ничего не узнать.
    if r.id is null or (r.is_hidden and r.buyer_id <> a) then return jsonb_build_object('mine', false, 'can_add', false, 'items', '[]'::jsonb); end if;
    return jsonb_build_object('mine', r.buyer_id = a,
      'can_add', r.buyer_id <> a and v_open and not exists (select 1 from gimmi_tips.tips x where x.request_id = r.id and x.author_id = a),
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'body', x.body, 'price', x.price, 'verdict', x.verdict, 'own', x.author_id = a,
          'name', coalesce(nullif(btrim(p.display_name), ''), 'Пользователь'), 'created_at', x.created_at) order by x.created_at)
        from gimmi_tips.tips x left join public.profiles p on p.id = x.author_id
        where x.request_id = r.id and (x.author_id = a or (r.buyer_id = a and x.reported_at is null and not hochu_workspace_private.blocked(a, x.author_id)))), '[]'::jsonb));

  elsif p_action = 'add' then
    if r.id is not null and r.buyer_id = a then raise exception 'Это твоё желание: подсказку пишут другие' using errcode = '42501'; end if;
    if not coalesce(v_open, false) or hochu_workspace_private.blocked(a, r.buyer_id) then raise exception 'К этому желанию подсказки уже не нужны' using errcode = '42501'; end if;
    if char_length(v_body) < 10 or char_length(v_body) > 300 then raise exception 'Подсказка — от 10 до 300 знаков: что и где продаётся'; end if;
    if p_data->>'price' is not null and btrim(p_data->>'price') <> '' then
      begin
        v_price := (p_data->>'price')::numeric;
      exception when others then
        raise exception 'Цена — число больше нуля';
      end;
      if v_price <= 0 or v_price > 1000000000 then raise exception 'Цена — число больше нуля'; end if;
    end if;
    -- Ссылки, телефоны, почта и ники — теми же правилами, что в переписке и в объявлениях.
    if exists (select 1 from gimmi_v151_safety.scan(v_body, 'chat') s where s.kind in ('link', 'phish_url', 'phish_domain', 'card_number'))
       or exists (select 1 from gimmi_v151_safety.scan(v_body, 'listing') s where s.code = 'listing_contact')
       or v_body ~ '@' then
      raise exception 'Без ссылок, телефонов и почты: напиши название места и улицу';
    end if;
    if exists (select 1 from gimmi_tips.tips x where x.request_id = r.id and x.author_id = a) then raise exception 'Ты уже подсказал по этому желанию'; end if;
    if (select count(*) from gimmi_tips.tips x where x.author_id = a and x.reported_at > clock_timestamp() - interval '30 days') >= 2 then
      raise exception 'На твои подсказки пожаловались дважды. Новые можно писать через 30 дней' using errcode = '42501';
    end if;
    if (select count(*) from gimmi_tips.tips x where x.author_id = a and x.created_at > clock_timestamp() - interval '24 hours') >= 10 then
      raise exception 'Не больше 10 подсказок за сутки';
    end if;
    if (select count(*) from gimmi_tips.tips x where x.request_id = r.id) >= 20 then raise exception 'У этого желания уже достаточно подсказок'; end if;
    insert into gimmi_tips.tips (request_id, author_id, body, price) values (r.id, a, v_body, v_price) returning * into t;
    insert into public.notifications (recipient_id, request_id, title, body)
    values (r.buyer_id, r.id, 'Тебе подсказали, где купить', 'По желанию «' || left(r.title, 80) || '»: ' || left(v_body, 140));
    return jsonb_build_object('id', t.id, 'body', t.body, 'price', t.price, 'verdict', null, 'own', true, 'created_at', t.created_at);

  elsif p_action in ('mark', 'report') then
    select x.* into t from gimmi_tips.tips x where x.id = (p_data->>'id')::uuid;
    select * into r from public.requests where id = t.request_id for update;
    if t.id is null or r.buyer_id is distinct from a then raise exception 'Ответить на подсказку может только автор желания' using errcode = '42501'; end if;
    if p_action = 'mark' then
      if p_data->>'verdict' is null or p_data->>'verdict' not in ('helped', 'wrong') then raise exception 'Неизвестная отметка'; end if;
      update gimmi_tips.tips set verdict = p_data->>'verdict', verdict_at = clock_timestamp() where id = t.id and verdict is distinct from p_data->>'verdict' returning * into t;
      if found and t.verdict = 'helped' then
        insert into public.notifications (recipient_id, request_id, title, body)
        values (t.author_id, r.id, 'Твоя подсказка помогла', 'Автор желания «' || left(r.title, 80) || '» сказал спасибо.');
      end if;
      return jsonb_build_object('id', (p_data->>'id')::uuid, 'verdict', p_data->>'verdict');
    end if;
    if t.reported_at is null then
      -- Модератор получает обычную жалобу на человека с текстом подсказки (предел жалоб — общий, 10 за сутки).
      insert into public.hochu_reports (reporter_id, target_type, target_id, reason, details)
      values (a, 'seller', t.author_id, 'spam', left('Подсказка «Знаю, где купить» к желанию «' || left(r.title, 80) || '»: ' || t.body, 1000));
      update gimmi_tips.tips set reported_at = clock_timestamp() where id = t.id;
    end if;
    return jsonb_build_object('id', t.id, 'reported', true);

  elsif p_action = 'remove' then
    delete from gimmi_tips.tips x where x.id = (p_data->>'id')::uuid and x.author_id = a;
    if not found then raise exception 'Удалить подсказку может только её автор' using errcode = '42501'; end if;
    return jsonb_build_object('removed', true);
  end if;
  raise exception 'Неизвестное действие';
end $fn$;
revoke all on function public.gimmi_tips(text, jsonb) from public, anon;
grant execute on function public.gimmi_tips(text, jsonb) to authenticated;
