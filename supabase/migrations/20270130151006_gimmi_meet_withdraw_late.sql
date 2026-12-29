-- 904: отзыв выбранных условий перед встречей — отмена в день встречи.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)', $old$      update gimi_meet_private.meets set chosen_proposal_id = null, terms_version = terms_version + 1, status = 'gathering', updated_at = now() where id = m.id;
      perform gimi_meet_private.refund_all(m.id, 'Организатор отозвал условия встречи.');
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия отозваны', '«' || m.title || '»: организатор отозвал условия.' || gimi_meet_private.paid_words(m.id) || ' Автор выберет другой вариант.', 'quiet');$old$, $new$      if pr.starts_at < now() + interval '2 hours' and exists (
        select 1 from gimi_meet_private.confirmations c where c.meet_id=m.id and c.terms_version=m.terms_version and c.state='confirmed'
      ) then
        update gimi_meet_private.meets set status='cancelled', finish='day_cancel', closed_reason='Организатор отказался', updated_at=now() where id=m.id;
        perform gimi_meet_private.refund_all(m.id, 'Организатор отказался перед началом встречи.');
        perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Встреча сегодня не состоится', '«' || m.title || '»: встреча сегодня не состоится: организатор отказался.' || gimi_meet_private.paid_words(m.id));
      else
        update gimi_meet_private.meets set chosen_proposal_id = null, terms_version = terms_version + 1, status = 'gathering',
          expires_at = greatest(expires_at, now()+interval '3 days'), updated_at = now() where id = m.id;
        perform gimi_meet_private.refund_all(m.id, 'Организатор отозвал условия встречи.');
        perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия отозваны', '«' || m.title || '»: организатор отозвал условия.' || gimi_meet_private.paid_words(m.id) || ' Автор выберет другой вариант.', 'quiet');
      end if;$new$);
select pg_temp.patch('gimi_meet_private.close_due()', $old$select m.id, m.title from gimi_meet_private.meets m
    where m.status = 'gathering'$old$, $new$select m.id, m.title, m.terms_version from gimi_meet_private.meets m
    where m.status = 'gathering'$new$);
select pg_temp.patch('gimi_meet_private.close_due()', $old$closed_reason = 'Срок сбора истёк, условия не были выбраны'$old$, $new$closed_reason = case when r.terms_version > 0 then 'Организатор отказался, новых условий не нашлось' else 'Срок сбора истёк, условия не были выбраны' end$new$);
select pg_temp.patch('gimi_meet_private.close_due()', $old$'Желание «' || r.title || '» закрыто: условия не были выбраны вовремя.'$old$, $new$'Желание «' || r.title || '» закрыто: ' || case when r.terms_version > 0 then 'организатор отказался, новых условий не нашлось.' else 'условия не были выбраны вовремя.' end$new$);
