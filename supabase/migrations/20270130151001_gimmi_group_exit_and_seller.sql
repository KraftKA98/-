-- 878/914: выход из группы до конца подтверждения и проверка доступности продавца.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.hochu_crowd_membership_v200(uuid,boolean)', $old$IF v_campaign.status <> 'open'
     OR v_campaign.ends_at <= now() THEN$old$, $new$IF (v_campaign.status <> 'open' OR v_campaign.ends_at <= now())
     AND NOT (p_join IS FALSE AND EXISTS (
       SELECT 1 FROM public.hochu_crowd_deals_v210 d
       WHERE d.campaign_id = p_campaign_id AND d.status = 'confirming'
       AND d.confirmation_deadline > now()
     )) THEN$new$);
select pg_temp.patch('public.hochu_crowd_membership_v200(uuid,boolean)', $old$IF v_campaign.hidden_at IS NOT NULL THEN$old$, $new$IF gimmi_v157_private.gimmi_consent_off(v_uid) THEN
      RAISE EXCEPTION 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' USING ERRCODE = '42501', HINT = 'consent_revoked';
    END IF;
    IF gimmi_crowd.organizer_gone(v_campaign.creator_id) THEN
      RAISE EXCEPTION 'Организатор сейчас недоступен' USING ERRCODE = '42501';
    END IF;
    IF v_campaign.hidden_at IS NOT NULL THEN$new$);
select pg_temp.patch('public.hochu_select_offer_v8(uuid)', $old$WHERE s.user_id = v_offer.seller_id
  ) THEN$old$, $new$WHERE s.user_id = v_offer.seller_id
  ) OR gimmi_v157_private.gimmi_consent_off(v_offer.seller_id) THEN$new$);
select pg_temp.patch('public.gimi_states_v121()', $old$(q.buyer_id = a and exists (select 1 from public.hochu_suspensions z where z.user_id = o.seller_id)) as seller_off$old$, $new$(q.buyer_id = a and (exists (select 1 from public.hochu_suspensions z where z.user_id = o.seller_id) or gimmi_v157_private.gimmi_consent_off(o.seller_id))) as seller_off$new$);

create function gimmi_v157_private.guard_new_deal()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if gimmi_v157_private.gimmi_consent_off(new.buyer_id) then
    raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode = '42501', hint = 'consent_revoked';
  end if;
  if gimmi_v157_private.gimmi_consent_off(new.seller_id) then
    raise exception 'Продавец сейчас недоступен. Выбери другое предложение.' using errcode = '42501';
  end if;
  return new;
end $function$;
revoke all on function gimmi_v157_private.guard_new_deal() from public, anon, authenticated;
create trigger aa_consent_new_deal before insert on public.deals for each row execute function gimmi_v157_private.guard_new_deal();
