-- Откат 20270128090600_gimmi_tips_count: пределы снова по самим подсказкам. Подсказки не меняются, теряется только счёт.

CREATE OR REPLACE FUNCTION public.gimmi_tips(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a uuid := auth.uid();
  r public.requests%rowtype;
  t gimmi_tips.tips%rowtype;
  v_body text := btrim(regexp_replace(coalesce(p_data->>'body', ''), '[[:space:]]+', ' ', 'g'));
  v_price numeric;
  v_open boolean;
  v_report uuid; v_words text; v_sent boolean := true;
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
      -- П. 706: жалоба на этого человека уже ждёт проверки — текст дописываем в неё. Предел исчерпан — подсказка скрывается всё равно.
      v_words := left('Подсказка «Знаю, где купить» к желанию «' || left(r.title, 80) || '»: ' || t.body, 1000);
      begin
        select h.id into v_report from public.hochu_reports h
         where h.reporter_id = a and h.target_type = 'seller' and h.target_id = t.author_id and h.status = 'new' for update;
        if v_report is null then
          insert into public.hochu_reports (reporter_id, target_type, target_id, reason, details) values (a, 'seller', t.author_id, 'spam', v_words);
        else perform gimmi_moderation.report_add(v_report, v_words, null);
        end if;
      exception when raise_exception or program_limit_exceeded or unique_violation then v_sent := false;
      end;
      update gimmi_tips.tips set reported_at = clock_timestamp() where id = t.id;
    end if;
    return jsonb_build_object('id', t.id, 'reported', true, 'sent', v_sent);

  elsif p_action = 'remove' then
    delete from gimmi_tips.tips x where x.id = (p_data->>'id')::uuid and x.author_id = a;
    if not found then raise exception 'Удалить подсказку может только её автор' using errcode = '42501'; end if;
    return jsonb_build_object('removed', true);
  end if;
  raise exception 'Неизвестное действие';
end $function$;

drop table if exists gimmi_tips.sent;
