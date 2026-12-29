-- Откат 20270130110100_gimmi_review_answered.sql: ответ на отзыв снова только сохраняется.
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('public.gimmi_review_reply(uuid,text)',
  '  perform gimmi_outbox.tell(s.buyer_id, ''replied'', p_review, ''Продавец ответил на твой отзыв'', ''Ответ виден под отзывом. Открой, чтобы прочитать.'')
     from public.seller_reviews s where s.id = p_review and s.hidden_at is null and not hochu_workspace_private.blocked(s.buyer_id, v_uid);
', '');
select pg_temp.back('gimi_private.push_on_notification_v67()',
  '  if new.kind = ''replied'' then return new; end if; -- п. 827: только в колокольчике
', '');
