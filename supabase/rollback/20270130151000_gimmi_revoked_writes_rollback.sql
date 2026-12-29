set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('gimmi_market.pause_author(uuid,boolean)', $new$where d.request_id = r.id and d.status is distinct from 'cancelled')$new$, $old$where d.request_id = r.id)$old$);
select pg_temp.patch('gimmi_market.resume_author(uuid,boolean)', $new$where d.request_id = w.request_id and d.status is distinct from 'cancelled')$new$, $old$where d.request_id = w.request_id)$old$);
select pg_temp.patch('public.gimmi_consent_status_v157()', $new$'pending', v_pending,
    'revoked', gimmi_v157_private.gimmi_consent_off(v),$new$, $old$'pending', v_pending,$old$);
select pg_temp.patch('gimi_meet_private.gimmi_paused(uuid)', $new$or gimmi_v157_private.gimmi_consent_off(m.author_id) or gimmi_v157_private.gimmi_consent_off(p.proposer_id) then 'organizer' end$new$, $old$then 'organizer' end$old$);
select pg_temp.patch('gimmi_crowd.organizer_gone(uuid)', $new$where m.user_id = p_creator)
      or gimmi_v157_private.gimmi_consent_off(p_creator)$new$, $old$where m.user_id = p_creator)$old$);
select pg_temp.patch('hochu_crowd_media_private.visible(public.hochu_crowd_campaigns_v200)', $new$and not gimmi_crowd.organizer_gone(c.creator_id)$new$, $old$and not exists(select 1 from public.hochu_suspensions where user_id=c.creator_id) and not exists(select 1 from hochu_deletion_private.markers where user_id=c.creator_id)$old$);
select pg_temp.patch('gimmi_v157_private.gimmi_consent_stop(uuid)', $new$perform gimmi_market.pause_author(p_user, false);
  perform gimi_meet_private.gimmi_organizer_out(p_user, true);
  perform gimmi_crowd.organizer_out(p_user);$new$, $old$perform gimmi_market.pause_author(p_user, false);$old$);
select pg_temp.patch('gimmi_v157_private.gimmi_consent_back(uuid)', $new$perform gimmi_market.resume_author(p_user, false);
    perform gimi_meet_private.gimmi_organizer_out(p_user, false);$new$, $old$perform gimmi_market.resume_author(p_user, false);$old$);
select pg_temp.patch('public.gimmi_consent_revoke()', $new$Его желания, встречи, группы и предложения на паузе.$new$, $old$Его желания на паузе.$old$);

delete from gimmi_ops_v151.tasks where name = 'gimmi-restricted-open-requests';
drop function gimmi_market.check_restricted_open();
drop trigger aa_consent_revoked_write on public.requests;
drop trigger aa_consent_revoked_write on public.offers;
drop trigger aa_consent_revoked_write on public.messages;
drop trigger aa_consent_revoked_write on public.profiles;
drop function gimmi_v157_private.guard_revoked_write();
-- Не открываем снова желания ограниченных авторов: отложенные записи сохраняются для последующего возврата.
