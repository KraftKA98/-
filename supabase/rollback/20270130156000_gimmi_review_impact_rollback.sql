do $$
declare def text:=pg_get_functiondef('hochu_workspace_private.api(text,jsonb)'::regprocedure);
begin
 execute replace(def,$a$'late_cancel',gimmi_reviews.late_cancel(d.id),'review_counts',gimmi_reviews.deal_counts(d.id),$a$,'');
end $$;
