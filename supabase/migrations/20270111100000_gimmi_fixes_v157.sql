-- ГИММИ 157 (CL2, исправления B1). Только изменение функций; данные и таблицы не трогаются.
-- CL2-FIX-09: профиль покупателя без ошибки 400 в консоли, если у автора нет публичного профиля продавца.
-- CL2-FIX-13: в CONTROL → «Функции» у переключателя видны связанные фоновые задачи и их состояние.

create or replace function public.gimmi_public_profile_v157(p_user_id uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  return public.hochu_seller_reputation_v18(p_user_id);
exception when no_data_found then
  return null;
end $$;
comment on function public.gimmi_public_profile_v157(uuid) is 'CL2-FIX-09: то же, что hochu_seller_reputation_v18, но null вместо ошибки P0002, если профиля нет.';
revoke all on function public.gimmi_public_profile_v157(uuid) from public;
grant execute on function public.gimmi_public_profile_v157(uuid) to anon, authenticated, service_role;

create or replace function public.gimmi_flags_admin_v156(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_level text := gimmi_v156_private.admin_level(); v_uid uuid := auth.uid();
  v_key text := p_data ->> 'key'; v_on boolean; v_note text; f gimmi_v156_private.flags;
begin
  if p_action = 'list' then
    return jsonb_build_object(
      'can_manage', v_level = 'owner',
      'flags', coalesce((select jsonb_agg(jsonb_build_object('key', x.key, 'enabled', x.enabled, 'description', x.description,
          'updated_at', x.updated_at, 'updated_by', x.updated_by, 'updated_by_name', p.display_name,
          -- CL2-FIX-13: связанные фоновые задачи (имя задачи содержит ключ флага через дефисы).
          'tasks', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'enabled', t.enabled, 'runs', t.runs,
              'last_status', t.last_status, 'last_finished_at', t.last_finished_at) order by t.name)
            from gimmi_ops_v151.tasks t where t.name like '%' || replace(x.key, '_', '-') || '%'), '[]'::jsonb)) order by x.key)
        from gimmi_v156_private.flags x left join public.profiles p on p.id = x.updated_by), '[]'::jsonb),
      'log', coalesce((select jsonb_agg(jsonb_build_object('key', l.key, 'enabled', l.enabled, 'at', l.at, 'note', l.note,
          'actor', l.actor, 'actor_name', p.display_name) order by l.at desc)
        from (select * from gimmi_v156_private.flag_log order by at desc limit 50) l left join public.profiles p on p.id = l.actor), '[]'::jsonb),
      'legacy', gimmi_v156_private.legacy_switches());
  end if;
  if p_action <> 'set' then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if v_level <> 'owner' then raise exception 'Менять переключатели может только владелец площадки' using errcode = '42501'; end if;
  v_on := (p_data ->> 'enabled')::boolean;
  if v_on is null then raise exception 'Не указано состояние' using errcode = '22023'; end if;
  v_note := nullif(left(btrim(coalesce(p_data ->> 'note', '')), 200), '');
  select * into f from gimmi_v156_private.flags where key = v_key for update;
  if not found then raise exception 'Переключатель не найден' using errcode = 'P0002'; end if;
  if f.enabled = v_on then return jsonb_build_object('ok', true, 'enabled', v_on, 'changed', false); end if;
  update gimmi_v156_private.flags set enabled = v_on, updated_by = v_uid, updated_at = now() where key = v_key;
  insert into gimmi_v156_private.flag_log (key, enabled, actor, note) values (v_key, v_on, v_uid, v_note);
  return jsonb_build_object('ok', true, 'enabled', v_on, 'changed', true);
end $$;
revoke all on function public.gimmi_flags_admin_v156(text, jsonb) from public, anon;
grant execute on function public.gimmi_flags_admin_v156(text, jsonb) to authenticated;
