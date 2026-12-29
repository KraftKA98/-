-- Аудит 164.3.117, п. 765: организатор не остаётся без места на собственной встрече.
-- Пока условий нет, сайт считает автора участником («ещё 1 человек»), а после «Назначить время и место» его места не было,
-- и счёт вырастал. Теперь вместе с условиями можно прислать «я тоже иду» (join) — с теми же подтверждениями возраста и правил,
-- что у остальных, — и место занято сразу. Без join всё работает по-прежнему. Для встречи с авансом место, как и раньше,
-- занимает только сам аванс.
set local lock_timeout = '2s';

create function gimi_meet_private.gimmi_author_place(p_meet uuid, p_user uuid, p_action text, p_data jsonb)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_terms integer; v_price numeric;
begin
  if coalesce((p_data->>'join')::boolean, false) is not true then return; end if;
  select m.terms_version, p.price_per_person into v_terms, v_price
    from gimi_meet_private.meets m join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id
   where m.id = p_meet and m.author_id = p_user;
  if v_terms is null or gimi_meet_private.deposit(v_price) > 0 then return; end if;
  if exists (select 1 from gimi_meet_private.age_blocks b where b.user_id = p_user) then
    raise exception 'Участие во встречах доступно только с 18 лет' using errcode = '42501';
  end if;
  if coalesce((p_data->>'adult')::boolean, false) is not true then raise exception 'Подтверди, что тебе исполнилось 18 лет' using errcode = '22023'; end if;
  if coalesce((p_data->>'rules')::boolean, false) is not true then raise exception 'Прими правила участия' using errcode = '22023'; end if;
  if coalesce(p_data->>'rules_version', '') is distinct from gimi_meet_private.setting('rules_version') then
    raise exception 'Правила участия обновились — прочитай и прими новую редакцию' using errcode = '22023';
  end if;
  insert into gimi_meet_private.consents (user_id, meet_id, action, rules_version, adult_confirmed)
  values (p_user, p_meet, p_action, gimi_meet_private.setting('rules_version'), true);
  insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) values (p_meet, p_user, v_terms, 'confirmed')
  on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'confirmed', created_at = now(), offered_until = null, asked_from = null;
  insert into gimi_meet_private.interests (meet_id, user_id) values (p_meet, p_user) on conflict do nothing;
end $function$;
revoke all on function gimi_meet_private.gimmi_author_place(uuid, uuid, text, jsonb) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)',
  E'автор назначил время, место и цену. Открой встречу, чтобы занять место.'', ''quiet'');\n',
  E'автор назначил время, место и цену. Открой встречу, чтобы занять место.'', ''quiet'');\n      perform gimi_meet_private.gimmi_author_place(m.id, v_uid, p_action, p_data);  -- п. 765\n');
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)',
  E'их можно принять или отказаться с полным возвратом.'' end, ''quiet'');\n',
  E'их можно принять или отказаться с полным возвратом.'' end, ''quiet'');\n      perform gimi_meet_private.gimmi_author_place(m.id, v_uid, p_action, p_data);  -- п. 765\n');
