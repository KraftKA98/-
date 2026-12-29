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
  $new$  if p_action in ('create','propose','change_terms','confirm','reserve','reconfirm','pay_start')
     and gimmi_v157_private.gimmi_consent_off(v_uid) then
    raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode='42501',hint='consent_revoked';
  end if;
  perform gimi_meet_private.close_due();$new$,
  $old$  perform gimi_meet_private.close_due();$old$);
drop trigger aa_group_consent_new on public.hochu_crowd_deals_v210;
drop trigger aa_group_consent_new on public.hochu_crowd_bids_v200;
drop trigger aa_group_consent_new on public.hochu_crowd_campaigns_v200;
drop function gimmi_v157_private.guard_new_group_activity();
