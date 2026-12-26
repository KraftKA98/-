-- ГИММИ, новый аудит, п. 518: у нового продавца — проверенная строка об отзывах с другой площадки.
-- Продавец даёт ссылку на свою страницу (Авито, Юла, Озон, Wildberries, Яндекс Маркет, ВКонтакте) и получает короткий код.
-- Код он на день вставляет в описание той страницы. Модератор открывает ссылку сам, видит код и вносит вручную: с какого
-- года продавец там, оценку и число отзывов. Подтвердить можно только с кодом заявки: без кода функция отказывает.
-- Покупатель видит строку «На Авито с 2019 года: 4,8, 132 отзыва. Проверено 24 декабря». Через 90 дней без новой
-- проверки строка исчезает. В рейтинг и уровень доверия ГИММИ чужие отзывы не входят: эти расчёты не тронуты.
-- Сайт на другую площадку сам не ходит и никому ничего не передаёт.
-- Переключатель outside_reviews выключен: нужны ответ юриста (можно ли показывать оценку чужой площадки) и абзац в Политике.
-- Прежняя страница сайта о строке не знает: для неё ничего не меняется.

insert into gimmi_v156_private.flags (key, enabled, needs_edition, description) values
  ('outside_reviews', false, true, 'п. 518: строка «отзывы с другой площадки» в профиле продавца после ручной проверки модератором по коду. Включать после ответа юриста и абзаца в Политике')
on conflict (key) do nothing;

create schema if not exists gimmi_repute;
revoke all on schema gimmi_repute from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_repute', 'market', 'cascade', 'Отзывы продавца с другой площадки: заявка, код и проверенная строка')
on conflict (schema_name) do nothing;

create table if not exists gimmi_repute.claims (
  user_id uuid primary key references auth.users(id) on delete cascade,
  url text not null check (char_length(url) between 12 and 300),
  platform text not null,
  code text not null,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  since_year integer,
  rating numeric(2,1),
  reviews integer,
  note text,
  checked_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
comment on table gimmi_repute.claims is 'Отзывы с другой площадки (п. 518): ссылка продавца, код для проверки и то, что внёс модератор';
create index if not exists claims_pending_idx on gimmi_repute.claims (created_at) where status = 'pending';
alter table gimmi_repute.claims enable row level security;
drop policy if exists deny_clients on gimmi_repute.claims;
create policy deny_clients on gimmi_repute.claims to anon, authenticated using (false) with check (false);
revoke all on gimmi_repute.claims from public, anon, authenticated;

-- Площадка по адресу страницы (null — не из списка).
create or replace function gimmi_repute.platform(p_url text) returns text
language sql immutable set search_path = '' as $fn$
  select case
    when p_url ~* '^https://([a-z0-9-]+\.)*avito\.ru/' then 'Авито'
    when p_url ~* '^https://([a-z0-9-]+\.)*youla\.ru/' then 'Юла'
    when p_url ~* '^https://([a-z0-9-]+\.)*ozon\.ru/' then 'Озон'
    when p_url ~* '^https://([a-z0-9-]+\.)*wildberries\.ru/' then 'Wildberries'
    when p_url ~* '^https://market\.yandex\.ru/' then 'Яндекс Маркет'
    when p_url ~* '^https://(m\.)?vk\.com/' then 'ВКонтакте'
  end
$fn$;
revoke all on function gimmi_repute.platform(text) from public, anon, authenticated;

create or replace function public.gimmi_repute(p_action text, p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $fn$
declare
  a uuid := auth.uid();
  c gimmi_repute.claims%rowtype;
  v_url text := btrim(coalesce(p_data->>'url', ''));
  v_platform text;
  v_who uuid;
  v_year integer; v_rating numeric; v_reviews integer;
begin
  if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Войди в активный аккаунт' using errcode = '42501';
  end if;
  if not gimmi_v156_private.flag('outside_reviews') then
    if p_action in ('mine', 'lines', 'queue') then return jsonb_build_object('off', true); end if;
    if p_action <> 'drop' then raise exception 'Отзывы с другой площадки пока выключены' using errcode = '55000'; end if;
  end if;

  if p_action = 'mine' then
    select * into c from gimmi_repute.claims where user_id = a;
    if c.user_id is null then return jsonb_build_object('status', 'none'); end if;
    return jsonb_build_object('status', case when c.status = 'verified' and c.checked_at < clock_timestamp() - interval '90 days' then 'expired' else c.status end,
      'url', c.url, 'platform', c.platform, 'code', case when c.status = 'pending' then c.code end, 'since_year', c.since_year,
      'rating', c.rating, 'reviews', c.reviews, 'note', c.note, 'checked_at', c.checked_at, 'until', c.checked_at + interval '90 days');

  elsif p_action = 'claim' then
    v_platform := gimmi_repute.platform(v_url);
    if v_platform is null or char_length(v_url) > 300 or v_url ~ '[[:space:]<>"]' then
      raise exception 'Нужна ссылка на твою страницу продавца: Авито, Юла, Озон, Wildberries, Яндекс Маркет или ВКонтакте';
    end if;
    -- Новая заявка заменяет прежнюю: проверенная строка пропадает до новой проверки.
    insert into gimmi_repute.claims (user_id, url, platform, code)
    values (a, v_url, v_platform, 'ГИММИ-' || lpad((floor(random() * 1000000))::integer::text, 6, '0'))
    on conflict (user_id) do update set url = excluded.url, platform = excluded.platform, code = excluded.code, status = 'pending',
      since_year = null, rating = null, reviews = null, note = null, checked_at = null, created_at = clock_timestamp()
    returning * into c;
    return jsonb_build_object('status', 'pending', 'url', c.url, 'platform', c.platform, 'code', c.code);

  elsif p_action = 'drop' then
    delete from gimmi_repute.claims where user_id = a;
    return jsonb_build_object('status', 'none');

  elsif p_action = 'lines' then
    -- Проверенные строки для показа: только свежие (90 дней). Ссылки и кода в ответе нет.
    return jsonb_build_object('items', coalesce((select jsonb_object_agg(x.user_id, jsonb_build_object('platform', x.platform, 'since_year', x.since_year,
        'rating', x.rating, 'reviews', x.reviews, 'checked_at', x.checked_at))
      from gimmi_repute.claims x
      where x.status = 'verified' and x.checked_at >= clock_timestamp() - interval '90 days'
        and x.user_id in (select (jsonb_array_elements_text(coalesce(p_data->'ids', '[]'::jsonb)))::uuid limit 100)), '{}'::jsonb));
  end if;

  -- Дальше — только модератор.
  if p_action is null or p_action not in ('queue', 'verify', 'reject') then raise exception 'Неизвестное действие'; end if;
  if not public.hochu_is_admin() then raise exception 'Проверять отзывы с другой площадки может только модератор' using errcode = '42501'; end if;

  if p_action = 'queue' then
    return jsonb_build_object('items', coalesce((select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'name', coalesce(nullif(btrim(p.display_name), ''), 'Пользователь'),
        'url', x.url, 'platform', x.platform, 'created_at', x.created_at) order by x.created_at)
      from gimmi_repute.claims x left join public.profiles p on p.id = x.user_id where x.status = 'pending'), '[]'::jsonb));
  end if;

  v_who := (p_data->>'user_id')::uuid;
  select * into c from gimmi_repute.claims where user_id = v_who for update;
  if c.user_id is null or c.status <> 'pending' then raise exception 'Заявки на проверку у этого продавца нет' using errcode = '55000'; end if;

  if p_action = 'reject' then
    update gimmi_repute.claims set status = 'rejected', note = left(nullif(btrim(coalesce(p_data->>'note', '')), ''), 200), checked_at = clock_timestamp() where user_id = v_who;
    -- вид для кнопки «Открыть профиль»: kind 'repute'
    insert into public.notifications (recipient_id, kind, title, body)
    values (v_who, 'repute', 'Отзывы с другой площадки не подтверждены', coalesce(nullif(btrim(coalesce(p_data->>'note', '')), ''), 'Модератор не нашёл код на твоей странице') || '. Заявку можно подать снова в профиле.');
    return jsonb_build_object('status', 'rejected');
  end if;

  -- Подтверждение: только с кодом, который модератор увидел на странице продавца.
  if upper(btrim(coalesce(p_data->>'code', ''))) <> c.code then
    raise exception 'Код не совпадает. Подтвердить можно только код, который виден на странице продавца' using errcode = '42501';
  end if;
  begin
    v_year := (p_data->>'since_year')::integer; v_rating := replace(p_data->>'rating', ',', '.')::numeric; v_reviews := (p_data->>'reviews')::integer;
  exception when others then
    raise exception 'Год, оценка и число отзывов — числа';
  end;
  if v_year is null or v_year < 2000 or v_year > extract(year from clock_timestamp())::integer then raise exception 'Год — от 2000 до текущего'; end if;
  if v_rating is null or v_rating < 1 or v_rating > 5 then raise exception 'Оценка — от 1 до 5'; end if;
  if v_reviews is null or v_reviews < 1 or v_reviews > 1000000 then raise exception 'Число отзывов — целое больше нуля'; end if;
  update gimmi_repute.claims set status = 'verified', since_year = v_year, rating = round(v_rating, 1), reviews = v_reviews, note = null, checked_at = clock_timestamp()
   where user_id = v_who;
  insert into public.notifications (recipient_id, kind, title, body)
  values (v_who, 'repute', 'Отзывы с другой площадки подтверждены', 'Строка о них видна в твоём профиле 90 дней. Код со страницы можно убрать.');
  return jsonb_build_object('status', 'verified');
end
$fn$;
revoke all on function public.gimmi_repute(text, jsonb) from public, anon;
grant execute on function public.gimmi_repute(text, jsonb) to authenticated;
comment on function public.gimmi_repute(text, jsonb) is 'Отзывы продавца с другой площадки (п. 518): mine, claim, drop, lines; модератору — queue, verify, reject';
