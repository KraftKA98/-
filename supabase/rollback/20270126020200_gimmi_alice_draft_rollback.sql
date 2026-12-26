-- Откат 20270126020200_gimmi_alice_draft: прежняя функция публикации с семью параметрами, таблица номеров и задача убираются.
drop function if exists public.gimi_alice_publish_v146(text, text, text, text, text, text, numeric, text);
CREATE OR REPLACE FUNCTION public.gimi_alice_publish_v146(p_user_id text, p_app_id text, p_title text, p_description text, p_category text, p_city text, p_budget numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_link gimi_v146_private.links; v_id uuid; v_old text := current_setting('request.jwt.claims', true); v_msg text; v_reason text;
begin
  perform gimi_v146_private.service_only();
  v_link := gimi_v146_private.find_link(p_user_id, p_app_id);
  if v_link.id is null then return jsonb_build_object('ok', false, 'reason', 'not_linked'); end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 4 and 120 then return jsonb_build_object('ok', false, 'reason', 'title'); end if;
  if char_length(btrim(coalesce(p_city, ''))) not between 2 and 100 then return jsonb_build_object('ok', false, 'reason', 'city'); end if;
  if p_budget is null or p_budget < 1 or p_budget > 1000000000 then return jsonb_build_object('ok', false, 'reason', 'budget'); end if;
  if char_length(coalesce(p_category, '')) not between 2 and 80 then return jsonb_build_object('ok', false, 'reason', 'category'); end if;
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
      when v_msg ilike 'Account%' or v_msg like '%аккаунт%' then 'account'
      else 'other' end;
    if v_reason = 'other' then raise warning 'gimi_alice_publish_v146: %', v_msg; end if;
  end;
  perform set_config('request.jwt.claims', coalesce(v_old, ''), true);
  if v_id is null then return jsonb_build_object('ok', false, 'reason', coalesce(v_reason, 'other')); end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $function$;

revoke all on function public.gimi_alice_publish_v146(text, text, text, text, text, text, numeric) from public, anon, authenticated;
grant execute on function public.gimi_alice_publish_v146(text, text, text, text, text, text, numeric) to service_role;
delete from gimmi_ops_v151.tasks where name = 'gimmi-alice-drafts-clean';
drop function if exists gimi_v146_private.drafts_clean();
drop table if exists gimi_v146_private.drafts;
