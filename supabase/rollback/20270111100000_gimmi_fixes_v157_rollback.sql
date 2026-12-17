-- Откат 157 (B1): вернуть функцию флагов из 20270110110000_gimmi_flags_v156.sql и удалить обёртку профиля.
drop function if exists public.gimmi_public_profile_v157(uuid);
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
          'updated_at', x.updated_at, 'updated_by', x.updated_by, 'updated_by_name', p.display_name) order by x.key)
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
