-- Гими 105 — «Идём вместе»: срок сбора строго раньше начала встречи, история отдельно от актуальной ленты,
-- переименование желания автором. Логика оплаты не меняется.
-- Старые записи со сроком сбора «в момент начала» не исправляются автоматически: время не выдумывается,
-- новые подтверждения по ним не принимаются, пока организатор не исправит условия.

-- Лента: по умолчанию только актуальные встречи; закрытые (отменённые, истёкшие, состоявшиеся) — в «Истории».
create or replace function public.gimi_meet_feed_v101(p_city text default null, p_format text default null, p_scope text default 'active', p_limit integer default 40)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_limit integer := least(greatest(coalesce(p_limit, 40), 1), 80); v_city text := nullif(btrim(coalesce(p_city, '')), '');
begin
  perform gimi_meet_private.close_due();
  if p_scope = 'mine' and v_uid is null then raise exception 'Login required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(gimi_meet_private.card(x.id, v_uid, false) order by x.ord, x.sort_at desc) from (
    select m.id, case when p_scope = 'history' then m.updated_at else m.created_at end as sort_at,
           case when m.status in ('gathering', 'terms_set') then 0 when m.status in ('group_ready', 'booked') then 1 else 2 end as ord
    from gimi_meet_private.meets m
    where (v_city is null or lower(m.city) = lower(v_city))
      and (p_format is null or p_format = '' or m.format = p_format)
      and case
        when p_scope = 'mine' then (m.author_id = v_uid
            or exists (select 1 from gimi_meet_private.interests i where i.meet_id = m.id and i.user_id = v_uid)
            or exists (select 1 from gimi_meet_private.proposals p where p.meet_id = m.id and p.proposer_id = v_uid and p.status <> 'withdrawn'))
        when p_scope = 'history' then m.status in ('done', 'cancelled', 'expired')
        else m.status in ('gathering', 'terms_set', 'group_ready', 'booked') end
    order by ord, sort_at desc limit v_limit) x), '[]'::jsonb);
end $$;
revoke all on function public.gimi_meet_feed_v101(text, text, text, integer) from public;
grant execute on function public.gimi_meet_feed_v101(text, text, text, integer) to anon, authenticated;

-- Точечные правки существующих функций: каждая замена обязана найти свой фрагмент, иначе миграция останавливается.
do $$
declare v_def text;
  procedure_missing constant text := 'Фрагмент для правки не найден: ';
begin
  -- Карточка: признак «срок сбора не раньше начала» для старых записей.
  select pg_get_functiondef('gimi_meet_private.card(uuid, uuid, boolean)'::regprocedure) into v_def;
  if position('''deadline_invalid''' in v_def) = 0 then
    if position('''confirm_deadline'', t.confirm_deadline, ''note'', t.note,' in v_def) = 0 then raise exception '%', procedure_missing || 'card'; end if;
    execute replace(v_def, '''confirm_deadline'', t.confirm_deadline, ''note'', t.note,',
      '''confirm_deadline'', t.confirm_deadline, ''deadline_invalid'', t.confirm_deadline >= t.starts_at, ''note'', t.note,');
  end if;

  select pg_get_functiondef('public.gimi_meet_v101(text, jsonb)'::regprocedure) into v_def;
  if position('p_action = ''rename''' in v_def) = 0 then
    -- 1. Новые условия: срок сбора строго раньше начала.
    if position('v_deadline <= now() or v_deadline > v_starts then raise exception ''Срок сбора — в будущем и не позже начала встречи''' in v_def) = 0 then raise exception '%', procedure_missing || 'deadline'; end if;
    v_def := replace(v_def, 'v_deadline <= now() or v_deadline > v_starts then raise exception ''Срок сбора — в будущем и не позже начала встречи''',
      'v_deadline <= now() or v_deadline >= v_starts then raise exception ''Срок сбора — в будущем и раньше начала встречи''');
    -- 2. Старые условия с неверным сроком: ни выбрать, ни занять место, пока организатор не исправит.
    if position('if pr.confirm_deadline <= now() then raise exception ''Срок сбора в этом предложении уже прошёл'' using errcode = ''55000''; end if;' in v_def) = 0 then raise exception '%', procedure_missing || 'accept'; end if;
    v_def := replace(v_def, 'if pr.confirm_deadline <= now() then raise exception ''Срок сбора в этом предложении уже прошёл'' using errcode = ''55000''; end if;',
      'if pr.confirm_deadline <= now() then raise exception ''Срок сбора в этом предложении уже прошёл'' using errcode = ''55000''; end if;
    if pr.confirm_deadline >= pr.starts_at then raise exception ''В этом предложении срок сбора не раньше начала встречи. Попросите организатора предложить условия заново'' using errcode = ''55000''; end if;');
    if position('if pr.confirm_deadline <= now() then raise exception ''Срок сбора истёк'' using errcode = ''55000''; end if;' in v_def) = 0 then raise exception '%', procedure_missing || 'join'; end if;
    v_def := replace(v_def, 'if pr.confirm_deadline <= now() then raise exception ''Срок сбора истёк'' using errcode = ''55000''; end if;',
      'if pr.confirm_deadline <= now() then raise exception ''Срок сбора истёк'' using errcode = ''55000''; end if;
    if pr.confirm_deadline >= pr.starts_at then raise exception ''Срок сбора совпадает с началом встречи. Организатор должен исправить условия — до этого занять место нельзя'' using errcode = ''55000''; end if;');
    -- 3. Автор может поправить название (например, если встречу назначили на другой день). Само название сервер не меняет.
    if position('  elsif p_action = ''mark_booked'' then' in v_def) = 0 then raise exception '%', procedure_missing || 'rename'; end if;
    v_def := replace(v_def, '  elsif p_action = ''mark_booked'' then',
      '  elsif p_action = ''rename'' then
    if m.author_id <> v_uid then raise exception ''Изменить название может только автор'' using errcode = ''42501''; end if;
    if m.status in (''done'', ''cancelled'', ''expired'') then raise exception ''Желание уже закрыто'' using errcode = ''55000''; end if;
    v_title := btrim(coalesce(p_data->>''title'', ''''));
    if char_length(v_title) < 4 or char_length(v_title) > 120 then raise exception ''Название: от 4 до 120 символов'' using errcode = ''22023''; end if;
    update gimi_meet_private.meets set title = v_title, updated_at = now() where id = m.id;

  elsif p_action = ''mark_booked'' then');
    execute v_def;
  end if;
end $$;
