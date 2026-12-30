-- 941: остальные пути записи при отозванном согласии
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=pg_get_functiondef(p_fn); n integer;
begin
  n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
  if n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,n;end if;
  execute replace(v_def,p_from,p_to);
end $$;
select pg_temp.patch('gimmi_v157_private.guard_revoked_write()', $old$    when 'profiles' then
      v_block := new.id = v_user;
  end case;$old$, $new$    when 'profiles' then
      v_block := new.id = v_user;
    when 'hochu_direct_chats_v237' then
      v_block := new.opened_by = v_user;
    when 'hochu_direct_messages_v237' then
      v_block := new.sender_id = v_user;
    when 'questions' then
      if tg_op = 'INSERT' then v_block := new.author_id = v_user;
      else v_block := new.answered_by = v_user and
        (new.answer is distinct from old.answer or new.answered_at is distinct from old.answered_at); end if;
    when 'posts', 'comments' then
      v_block := new.author_id = v_user;
    when 'settings' then
      -- Выключение социальной видимости не требует согласия; включение и новая публичная настройка требуют.
      v_block := new.user_id = v_user and (new.enabled or new.presence or (new.precise_presence_v41 and (tg_op='INSERT' or new.precise_presence_v41 is distinct from old.precise_presence_v41)) or not (
        exists(select 1 from hochu_social_private.settings s where s.user_id=v_user and s.topics=new.topics and s.persona=new.persona)
        or (cardinality(new.topics)=0 and new.persona='buyer')));
    when 'interests', 'follows', 'members' then
      v_block := new.user_id = v_user;
    when 'seller_subscriptions' then
      v_block := new.seller_id = v_user and (tg_op='INSERT' or new.enabled or
        (to_jsonb(new)-'enabled') is distinct from (to_jsonb(old)-'enabled'));
    when 'saved_searches' then
      v_block := new.user_id = v_user and (tg_op='INSERT' or new.enabled or
        (to_jsonb(new)-'enabled') is distinct from (to_jsonb(old)-'enabled'));
    else v_block := true; -- незнакомая таблица: запрет, пока не описан её субъект
  end case;$new$);
select pg_temp.patch('public.gimmi_publicity_save(boolean,boolean,date)', $old$  if p_photo_guests is null or p_seo is null then raise exception 'Нужны оба значения' using errcode = '22023'; end if;$old$, $new$  if p_photo_guests is null or p_seo is null then raise exception 'Нужны оба значения' using errcode = '22023'; end if;
  if (p_photo_guests or p_seo) and gimmi_v157_private.gimmi_consent_off(v) then
    raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode='42501',hint='consent_revoked';
  end if;$new$);
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)', $old$p_action in ('create','propose','change_terms','confirm','reserve','reconfirm','pay_start')
     and gimmi_v157_private.gimmi_consent_off(v_uid)$old$, $new$(p_action in ('create','propose','change_terms','confirm','reserve','reconfirm','pay_start','repeat')
     or (p_action='interest' and coalesce((p_data->>'on')::boolean,true)))
     and gimmi_v157_private.gimmi_consent_off(v_uid)$new$);
select pg_temp.patch('hochu_questions_private.answer_question(uuid,text)', $old$if actor is null or not public.hochu_account_active_v10() then raise exception 'Войди в активный аккаунт' using errcode='42501';end if;$old$, $new$if actor is null or not public.hochu_account_active_v10() then raise exception 'Войди в активный аккаунт' using errcode='42501';end if;
 if gimmi_v157_private.gimmi_consent_off(actor) then raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode='42501',hint='consent_revoked';end if;$new$);
select pg_temp.patch('hochu_questions_private.ask(uuid,text)', $old$if actor is null or not public.hochu_account_active_v10() then raise exception 'Войди в активный аккаунт' using errcode='42501';end if;$old$, $new$if actor is null or not public.hochu_account_active_v10() then raise exception 'Войди в активный аккаунт' using errcode='42501';end if;
 if gimmi_v157_private.gimmi_consent_off(actor) then raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode='42501',hint='consent_revoked';end if;$new$);
select pg_temp.patch('hochu_social_private.social(text,jsonb)', $old$ if v_offset<0 or v_offset>100000 then raise exception 'Некорректная страница';end if;$old$, $new$ if v_offset<0 or v_offset>100000 then raise exception 'Некорректная страница';end if;
 if gimmi_v157_private.gimmi_consent_off(v_actor) and (p_action in ('post_create','comment_add')
   or (p_action='settings_save' and (coalesce((p_data->>'enabled')::boolean,false) or coalesce((p_data->>'presence')::boolean,false)))
   or (p_action='follow_set' and coalesce((p_data->>'follow')::boolean,false))
   or (p_action='community_set' and coalesce((p_data->>'join')::boolean,false))) then
   raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode='42501',hint='consent_revoked';
 end if;$new$);
create trigger aa_consent_revoked_write before insert on public.hochu_direct_chats_v237 for each row execute function gimmi_v157_private.guard_revoked_write();
create trigger aa_consent_revoked_write before insert on public.hochu_direct_messages_v237 for each row execute function gimmi_v157_private.guard_revoked_write();
create trigger aa_consent_revoked_write before insert or update of answer, answered_at, answered_by on hochu_questions_private.questions for each row execute function gimmi_v157_private.guard_revoked_write();
create trigger aa_consent_revoked_write before insert or update of body on hochu_social_private.posts for each row execute function gimmi_v157_private.guard_revoked_write();
create trigger aa_consent_revoked_write before insert or update of body on hochu_social_private.comments for each row execute function gimmi_v157_private.guard_revoked_write();
create trigger aa_consent_revoked_write before insert or update of enabled, presence, topics, persona, precise_presence_v41 on hochu_social_private.settings for each row execute function gimmi_v157_private.guard_revoked_write();
create trigger aa_consent_revoked_write before insert on hochu_social_private.follows for each row execute function gimmi_v157_private.guard_revoked_write();
create trigger aa_consent_revoked_write before insert on hochu_social_private.members for each row execute function gimmi_v157_private.guard_revoked_write();
create trigger aa_consent_revoked_write before insert on gimi_meet_private.interests for each row execute function gimmi_v157_private.guard_revoked_write();
create trigger aa_consent_revoked_write before insert or update on public.seller_subscriptions for each row execute function gimmi_v157_private.guard_revoked_write();
create trigger aa_consent_revoked_write before insert or update on public.saved_searches for each row execute function gimmi_v157_private.guard_revoked_write();
