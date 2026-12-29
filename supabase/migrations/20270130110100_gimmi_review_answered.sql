-- Аудит 119, п. 827: продавец ответил на отзыв — автор отзыва узнаёт об этом один раз (ответить можно только однажды).
-- kind 'replied': сайт открывает этот отзыв (notice-go-v164.js). Текста ответа в уведомлении нет, на телефон и в мессенджер оно
-- не уходит. Не пишем, если отзыв скрыт модератором или один из двоих закрыл другому общение (чёрный список).
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('public.gimmi_review_reply(uuid,text)',
  '  return jsonb_build_object(''review_id'', p_review,',
  '  perform gimmi_outbox.tell(s.buyer_id, ''replied'', p_review, ''Продавец ответил на твой отзыв'', ''Ответ виден под отзывом. Открой, чтобы прочитать.'')
     from public.seller_reviews s where s.id = p_review and s.hidden_at is null and not hochu_workspace_private.blocked(s.buyer_id, v_uid);
  return jsonb_build_object(''review_id'', p_review,');

select pg_temp.patch('gimi_private.push_on_notification_v67()',
  '  begin
    -- 164.3.74:',
  '  if new.kind = ''replied'' then return new; end if; -- п. 827: только в колокольчике
  begin
    -- 164.3.74:');
