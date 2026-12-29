-- Аудит 881: участники получают те же признаки отмены и учёта, по которым считается рейтинг.
do $$
declare def text:=pg_get_functiondef('hochu_workspace_private.api(text,jsonb)'::regprocedure);
  old text:=$a$'can_review',gimmi_reviews.can_review(d.id,actor),$a$;
begin
  if strpos(def,old)=0 then raise exception 'Не найдено поле can_review в deal_get'; end if;
  execute replace(def,old,$b$'can_review',gimmi_reviews.can_review(d.id,actor),'late_cancel',gimmi_reviews.late_cancel(d.id),'review_counts',gimmi_reviews.deal_counts(d.id),$b$);
end $$;
