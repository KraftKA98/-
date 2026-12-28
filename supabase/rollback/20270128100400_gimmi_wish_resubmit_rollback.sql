-- Откат 20270128100400_gimmi_wish_resubmit: отклонённое желание снова нельзя править. Отправленные исправления остаются в очереди
-- «на проверке»; столбцы удаляются вместе с прежним (отклонённым) текстом.
drop trigger if exists a1_gimmi_resubmit on public.requests;
drop function if exists gimmi_moderation.resubmit();
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('public.gimmi_safety_admin_v151(text,jsonb)',
  E'\'user_id\', q.user_id, \'user_name\', coalesce(p.display_name, \'Пользователь\'),\n'
  || E'               \'fixed\', case when q.status in (\'pending\', \'appealed\') and q.resubmitted_at > q.decided_at then jsonb_build_object(\n'
  || E'                  \'was\', pg_catalog.left(pg_catalog.concat_ws(E\'\\n\', gimmi_v151_safety.fields_text(q.rejected_text), pg_catalog.concat_ws(\' · \', q.rejected_text->>\'category\', q.rejected_text->>\'city\')), 3000),\n'
  || E'                  \'now\', pg_catalog.left(pg_catalog.concat_ws(E\'\\n\', gimmi_v151_safety.fields_text(gimmi_v151_safety.listing_fields(to_jsonb(rq))), pg_catalog.concat_ws(\' · \', rq.category, rq.city)), 3000),\n'
  || E'                  \'budget_was\', q.rejected_text->\'budget\', \'budget_now\', rq.budget,\n'
  || E'                  \'photos_added\', (select count(*) from unnest(rq.image_paths) f where not coalesce(q.rejected_text->\'photos\', \'[]\'::jsonb) ? f),\n'
  || E'                  \'photos_removed\', (select count(*) from jsonb_array_elements_text(coalesce(q.rejected_text->\'photos\', \'[]\'::jsonb)) f where f <> all (rq.image_paths)),\n'
  || E'                  \'decided_at\', q.decided_at, \'times\', q.resubmits) end,\n'
  || E'               \'target_id\'',
  E'\'user_id\', q.user_id, \'user_name\', coalesce(p.display_name, \'Пользователь\'),\n               \'target_id\'');
select pg_temp.patch('public.gimmi_safety_v151(text,jsonb)',
  E'               \'updated_at\', q.updated_at, \'resent\', q.status = \'pending\' and q.resubmitted_at > q.decided_at,\n'
  || E'               \'can_fix\', q.status = \'rejected\' and exists (select 1 from public.requests w where w.id = q.request_id and w.status = \'open\' and w.is_hidden\n'
  || E'                            and (w.expires_at is null or w.expires_at > now())\n'
  || E'                            and not exists (select 1 from public.deals d where d.request_id = w.id and d.status <> \'cancelled\')),\n'
  || E'               \'rule\', case when q.status = \'rejected\' then (select jsonb_build_object(\'title\', m.title, \'url\', m.url)\n'
  || E'                          from (select x.details->>\'rule\' code from public.hochu_admin_audit_v16 x\n'
  || E'                                 where x.target_id = q.request_id and x.action = \'hide_request\' order by x.id desc limit 1) a\n'
  || E'                          join gimmi_moderation.rules m on m.code = a.code) end,\n'
  || E'               \'reasons\'',
  E'               \'updated_at\', q.updated_at,\n               \'reasons\'');
select pg_temp.patch('public.hochu_request_edit_v240(uuid,bigint,text,text,text,text,numeric,text[])',
  E'  if v_request.is_hidden and not public.gimmi_request_on_review_v151(p_request_id) then\n'
  || E'    raise exception \'Желание скрыто модератором. Измени его, чтобы отправить на проверку\';\n'
  || E'  end if;\n'
  || E'  return to_jsonb(v_request);\n',
  E'  return to_jsonb(v_request);\n');
select pg_temp.patch('public.hochu_request_edit_v240(uuid,bigint,text,text,text,text,numeric,text[])',
  '  if v_request.status<>''open'' or exists(',
  '  if v_request.status<>''open'' or (v_request.is_hidden and not public.gimmi_request_on_review_v151(p_request_id)) or exists(');
drop index if exists public.admin_audit_hide_request;
alter table gimmi_v151_safety.queue drop column if exists rejected_text, drop column if exists resubmitted_at, drop column if exists resubmits;
