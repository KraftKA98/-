-- П. 914: не открываем новое подтверждение и новые условия у временно недоступного организатора.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=replace(pg_get_functiondef(p_fn),E'\r',''); n integer;
begin
  n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
  if n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,n;end if;
  execute replace(v_def,p_from,p_to);
end $$;
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)',
  $old$  perform gimi_meet_private.close_due();$old$,
  $new$  if p_action in ('create','propose','change_terms','confirm','reserve','reconfirm','pay_start')
     and gimmi_v157_private.gimmi_consent_off(v_uid) then
    raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode='42501',hint='consent_revoked';
  end if;
  perform gimi_meet_private.close_due();$new$);
create function gimmi_v157_private.guard_new_group_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare a uuid:=auth.uid(); creator uuid; seller uuid;
begin
  if tg_table_name='hochu_crowd_campaigns_v200' then
    if a is not null and a=new.creator_id and gimmi_v157_private.gimmi_consent_off(a) then
      raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode='42501',hint='consent_revoked';
    end if;
    return new;
  end if;
  select c.creator_id into creator from public.hochu_crowd_campaigns_v200 c where c.id=new.campaign_id;
  seller:=new.seller_id;
  if gimmi_v157_private.gimmi_consent_off(seller) then
    if seller=a then raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode='42501',hint='consent_revoked'; end if;
    raise exception 'Продавец сейчас недоступен. Выбери другое предложение.' using errcode='42501';
  end if;
  if gimmi_v157_private.gimmi_consent_off(creator) then
    raise exception 'Организатор сейчас недоступен' using errcode='42501';
  end if;
  return new;
end $$;
revoke all on function gimmi_v157_private.guard_new_group_activity() from public,anon,authenticated;
create trigger aa_group_consent_new before insert on public.hochu_crowd_campaigns_v200 for each row execute function gimmi_v157_private.guard_new_group_activity();
create trigger aa_group_consent_new before insert on public.hochu_crowd_bids_v200 for each row execute function gimmi_v157_private.guard_new_group_activity();
create trigger aa_group_consent_new before insert on public.hochu_crowd_deals_v210 for each row execute function gimmi_v157_private.guard_new_group_activity();
