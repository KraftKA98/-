-- ГИММИ: новый аудит, п. 535 — навык Алисы не удваивает желание при повторном «да».
-- Было: база записала желание, но ответила позже предела ожидания навыка (3 с). Навык сказал «попробуй ещё раз»,
-- второе «да» создало копию. Отказ «слишком часто» (четвёртая публикация за минуту) возвращался как «другое».
-- Стало:
--  1) у черновика в навыке есть номер; gimi_alice_publish_v146 получает его новым параметром p_draft (по умолчанию null):
--     повтор с тем же номером возвращает уже созданное желание (repeat = true), второй записи нет. Одновременный
--     повтор ждёт первую попытку (строка gimi_v146_private.drafts) и получает её итог;
--  2) отказ «слишком часто» получает свою причину too_fast — навык сохраняет черновик;
--  3) номера старше двух суток убирает задача диспетчера gimmi-alice-drafts-clean (раз в сутки).
-- Совместимость: выложенная функция gimi-alice-v146 зовёт с семью параметрами — работает как раньше (номера нет,
-- причина too_fast для неё звучит как прежнее «не получилось»). Новая функция со старой базой повторяет вызов без номера.

create table if not exists gimi_v146_private.drafts (
  link_id uuid not null references gimi_v146_private.links(id) on delete cascade,
  draft text not null check (draft ~ '^[A-Za-z0-9_-]{8,40}$'),
  request_id uuid references public.requests(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (link_id, draft)
);
create index if not exists drafts_request on gimi_v146_private.drafts (request_id) where request_id is not null;
create index if not exists drafts_created on gimi_v146_private.drafts (created_at);
alter table gimi_v146_private.drafts enable row level security;
revoke all on table gimi_v146_private.drafts from public, anon, authenticated;

drop function if exists public.gimi_alice_publish_v146(text, text, text, text, text, text, numeric);
create or replace function public.gimi_alice_publish_v146(p_user_id text, p_app_id text, p_title text, p_description text, p_category text, p_city text, p_budget numeric, p_draft text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_link gimi_v146_private.links; v_id uuid; v_old text := current_setting('request.jwt.claims', true); v_msg text; v_reason text;
  v_draft text := case when p_draft ~ '^[A-Za-z0-9_-]{8,40}$' then p_draft end;
begin
  perform gimi_v146_private.service_only();
  v_link := gimi_v146_private.find_link(p_user_id, p_app_id);
  if v_link.id is null then return jsonb_build_object('ok', false, 'reason', 'not_linked'); end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 4 and 120 then return jsonb_build_object('ok', false, 'reason', 'title'); end if;
  if char_length(btrim(coalesce(p_city, ''))) not between 2 and 100 then return jsonb_build_object('ok', false, 'reason', 'city'); end if;
  if p_budget is null or p_budget < 1 or p_budget > 1000000000 then return jsonb_build_object('ok', false, 'reason', 'budget'); end if;
  if char_length(coalesce(p_category, '')) not between 2 and 80 then return jsonb_build_object('ok', false, 'reason', 'category'); end if;
  -- Новый аудит, п. 535: номер черновика. Повтор с тем же номером возвращает уже созданное желание.
  -- Вставка ждёт, если первая попытка с этим номером ещё не закончилась.
  if v_draft is not null then
    insert into gimi_v146_private.drafts (link_id, draft) values (v_link.id, v_draft) on conflict (link_id, draft) do nothing;
    if not found then
      select d.request_id into v_id from gimi_v146_private.drafts d where d.link_id = v_link.id and d.draft = v_draft for update;
      if v_id is not null then return jsonb_build_object('ok', true, 'id', v_id, 'repeat', true); end if;
    end if;
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_link.user_id, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  begin
    if auth.uid() is distinct from v_link.user_id then raise exception 'Account authorization required'; end if;
    -- Те же условия, что в политиках вставки requests для вошедшего пользователя.
    if not hochu_deletion_private.allowed() then v_reason := 'account';
    elsif not public.hochu_can_post_v10('request') then
      v_reason := case when exists (select 1 from public.hochu_suspensions where user_id = v_link.user_id) then 'account' else 'limit_day' end;
    else
      insert into public.requests(buyer_id, title, description, category, city, budget, image_paths, valid_for_days, quantity)
      values (v_link.user_id, btrim(p_title), left(coalesce(p_description, ''), 2000), p_category, btrim(p_city), round(p_budget), '{}', 30, 1)
      returning id into v_id;
    end if;
  exception when others then
    get stacked diagnostics v_msg = message_text;
    v_reason := case
      when v_msg ilike 'Publication limit exceeded%' then 'limit_day'
      when v_msg like 'Лимит публикаций исчерпан%' then 'quota'
      when v_msg like 'Слишком много действий%' then 'too_fast'
      when v_msg ilike 'Account%' or v_msg like '%аккаунт%' then 'account'
      else 'other' end;
    if v_reason = 'other' then raise warning 'gimi_alice_publish_v146: %', v_msg; end if;
  end;
  perform set_config('request.jwt.claims', coalesce(v_old, ''), true);
  if v_id is null then
    if v_draft is not null then delete from gimi_v146_private.drafts d where d.link_id = v_link.id and d.draft = v_draft; end if;
    return jsonb_build_object('ok', false, 'reason', coalesce(v_reason, 'other'));
  end if;
  if v_draft is not null then update gimi_v146_private.drafts d set request_id = v_id where d.link_id = v_link.id and d.draft = v_draft; end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $function$;
revoke all on function public.gimi_alice_publish_v146(text, text, text, text, text, text, numeric, text) from public, anon, authenticated;
grant execute on function public.gimi_alice_publish_v146(text, text, text, text, text, text, numeric, text) to service_role;

create or replace function gimi_v146_private.drafts_clean()
returns integer language plpgsql security definer set search_path = '' as $function$
declare n integer;
begin
  delete from gimi_v146_private.drafts where created_at < now() - interval '2 days';
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function gimi_v146_private.drafts_clean() from public, anon, authenticated;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, guard, description)
values ('gimmi-alice-drafts-clean', 'gimi_v146_private.drafts_clean()', interval '1 day', 80, true,
  'exists (select 1 from gimi_v146_private.drafts where created_at < now() - interval ''2 days'')',
  'новый аудит, п. 535: очистка номеров черновиков навыка Алисы старше двух суток')
on conflict (name) do nothing;
