-- ГИММИ 157.10 · CL2-BIZ-02 (часть 2): настройки писем, ссылка «Отписаться», письма о вопросах.
-- Пользователь сам выбирает, о чём писать на почту: предложения по желанию, выбор его предложения, вопросы и ответы.
-- По умолчанию всё включено (как в 157.9). Если вид писем выключен, строка в очередь не попадает.
-- В каждое письмо добавляется ссылка отписки с одноразово выданным случайным токеном — без почты и id пользователя.
-- Отправки по-прежнему нет: почтовый сервис подключает владелец (CL2-BIZ-03).
-- Откат: supabase/rollback/20270111180000_gimmi_mail_prefs_v157_rollback.sql

create schema if not exists gimmi_mailpref157_private;
revoke all on schema gimmi_mailpref157_private from public, anon, authenticated;

create table if not exists gimmi_mailpref157_private.prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  offers boolean not null default true,
  chosen boolean not null default true,
  questions boolean not null default true,
  token uuid not null unique default gen_random_uuid(),
  updated_at timestamptz not null default now()
);
comment on table gimmi_mailpref157_private.prefs is 'CL2-BIZ-02: какие письма присылать. token — для ссылки «Отписаться» без входа.';

-- Вопросы и ответы — новые виды писем.
alter table gimmi_mail157_private.outbox drop constraint if exists outbox_kind_check;
alter table gimmi_mail157_private.outbox add constraint outbox_kind_check check (kind in ('offers', 'chosen', 'question', 'answer'));

-- Перед постановкой в очередь: проверить настройку и дописать ссылку отписки.
create or replace function gimmi_mailpref157_private.before_outbox() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p gimmi_mailpref157_private.prefs; v_pref text;
begin
  insert into gimmi_mailpref157_private.prefs (user_id) values (new.recipient) on conflict (user_id) do nothing;
  select * into p from gimmi_mailpref157_private.prefs where user_id = new.recipient;
  v_pref := case new.kind when 'offers' then 'offers' when 'chosen' then 'chosen' else 'questions' end;
  if (v_pref = 'offers' and not p.offers) or (v_pref = 'chosen' and not p.chosen) or (v_pref = 'questions' and not p.questions) then
    return null;
  end if;
  new.body := new.body || E'\n\nНе хочешь такие письма? Отпишись: https://kraftka98.github.io/-/?unsubscribe=' || p.token || '&kind=' || v_pref;
  return new;
end $$;
revoke all on function gimmi_mailpref157_private.before_outbox() from public, anon, authenticated;
drop trigger if exists aa_mail_prefs_v157 on gimmi_mail157_private.outbox;
create trigger aa_mail_prefs_v157 before insert on gimmi_mail157_private.outbox for each row execute function gimmi_mailpref157_private.before_outbox();

-- Вопрос продавца → письмо покупателю; ответ покупателя → письмо автору вопроса. Не чаще раза в час по желанию.
create or replace function gimmi_mailpref157_private.on_question() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; v_to uuid; v_kind text;
begin
  if new.is_hidden then return null; end if;
  select q.id, q.buyer_id, q.title into r from public.requests q where q.id = new.request_id;
  if not found then return null; end if;
  if tg_op = 'INSERT' then
    v_to := r.buyer_id; v_kind := 'question';
  elsif new.answer is not null and old.answer is null then
    v_to := new.author_id; v_kind := 'answer';
  else
    return null;
  end if;
  if v_to = coalesce(new.answered_by, new.author_id) and v_kind = 'answer' then return null; end if;
  if v_kind = 'question' and v_to = new.author_id then return null; end if;
  if exists (select 1 from gimmi_mail157_private.outbox o where o.recipient = v_to and o.request_id = r.id and o.kind = v_kind
             and o.created_at > now() - interval '1 hour') then return null; end if;
  insert into gimmi_mail157_private.outbox (recipient, kind, request_id, subject, body, link)
  values (v_to, v_kind, r.id,
    left(case v_kind when 'question' then 'Новый вопрос по желанию «' else 'Покупатель ответил на твой вопрос: «' end || r.title || '»', 200),
    case v_kind when 'question' then 'Продавец уточняет детали твоего желания «' || left(r.title, 120) || '». Ответь — так предложения будут точнее.'
                else 'Покупатель ответил на твой вопрос по желанию «' || left(r.title, 120) || '». Теперь можно отправить предложение.' end,
    'https://kraftka98.github.io/-/?wish=' || r.id || '&utm_source=email&utm_medium=' || v_kind);
  return null;
end $$;
revoke all on function gimmi_mailpref157_private.on_question() from public, anon, authenticated;
drop trigger if exists zz_mail_question_v157 on hochu_questions_private.questions;
create trigger zz_mail_question_v157 after insert or update of answer on hochu_questions_private.questions
  for each row execute function gimmi_mailpref157_private.on_question();

-- Настройки: get/set — для вошедшего; unsubscribe — по токену из письма, без входа.
create or replace function public.gimmi_mail_v157(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); p gimmi_mailpref157_private.prefs; v_token uuid; v_kind text;
begin
  p_data := coalesce(p_data, '{}'::jsonb);
  if p_action = 'unsubscribe' then
    begin v_token := (p_data->>'token')::uuid; exception when others then v_token := null; end;
    v_kind := coalesce(p_data->>'kind', 'all');
    if v_token is null or v_kind not in ('offers', 'chosen', 'questions', 'all') then
      raise exception 'Ссылка отписки повреждена' using errcode = '22023';
    end if;
    update gimmi_mailpref157_private.prefs set
      offers = case when v_kind in ('offers', 'all') then false else offers end,
      chosen = case when v_kind in ('chosen', 'all') then false else chosen end,
      questions = case when v_kind in ('questions', 'all') then false else questions end,
      updated_at = now()
    where token = v_token;
    if not found then raise exception 'Ссылка отписки устарела' using errcode = 'P0002'; end if;
    return jsonb_build_object('ok', true, 'kind', v_kind);
  end if;

  if v_uid is null or not public.hochu_account_active_v10() then
    raise exception 'Войдите в доступный аккаунт' using errcode = '42501';
  end if;
  insert into gimmi_mailpref157_private.prefs (user_id) values (v_uid) on conflict (user_id) do nothing;
  if p_action = 'set' then
    update gimmi_mailpref157_private.prefs set
      offers = coalesce((p_data->>'offers')::boolean, offers),
      chosen = coalesce((p_data->>'chosen')::boolean, chosen),
      questions = coalesce((p_data->>'questions')::boolean, questions),
      updated_at = now()
    where user_id = v_uid;
  elsif p_action <> 'get' then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  select * into p from gimmi_mailpref157_private.prefs where user_id = v_uid;
  return jsonb_build_object('offers', p.offers, 'chosen', p.chosen, 'questions', p.questions,
    'has_email', exists (select 1 from auth.users u where u.id = v_uid and coalesce(u.email, '') <> ''));
end $$;
revoke all on function public.gimmi_mail_v157(text, jsonb) from public, anon, authenticated;
grant execute on function public.gimmi_mail_v157(text, jsonb) to anon, authenticated;
comment on function public.gimmi_mail_v157(text, jsonb) is 'CL2-BIZ-02: настройки писем (get/set) и отписка по токену (unsubscribe).';
