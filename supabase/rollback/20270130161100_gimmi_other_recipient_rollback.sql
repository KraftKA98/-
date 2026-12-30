-- Откат только до первого использования: данные пользователей не удаляем.
set local lock_timeout = '2s';
do $$begin
 if exists(select 1 from gimmi_recipient.settings) then
  raise exception 'Откат требует сохранения условий получения' using errcode='55000';
 end if;
end$$;
delete from gimmi_v156_private.flags where key='other_recipient';
drop function public.gimmi_other_recipient(text,jsonb);
do $patch$declare f text:=pg_get_functiondef('public.gimi_data_export_v144()'::regprocedure);begin
 if length(f)-length(replace(f,$from$    'Получение другим человеком', coalesce((select jsonb_agg(jsonb_build_object('желание',req.id,'город',req.city,'время',s.time_slot,'ответ',s.answerer))
      from gimmi_recipient.settings s join public.requests req on req.id=s.request_id where req.buyer_id=v),'[]'::jsonb),
$from$,''))<>length($from$    'Получение другим человеком', coalesce((select jsonb_agg(jsonb_build_object('желание',req.id,'город',req.city,'время',s.time_slot,'ответ',s.answerer))
      from gimmi_recipient.settings s join public.requests req on req.id=s.request_id where req.buyer_id=v),'[]'::jsonb),
$from$) then raise exception 'Экспорт: ожидаемый фрагмент не найден';end if;
 execute replace(f,$from$    'Получение другим человеком', coalesce((select jsonb_agg(jsonb_build_object('желание',req.id,'город',req.city,'время',s.time_slot,'ответ',s.answerer))
      from gimmi_recipient.settings s join public.requests req on req.id=s.request_id where req.buyer_id=v),'[]'::jsonb),
$from$,$to$$to$);
end $patch$;
drop schema gimmi_recipient cascade;
delete from gimmi_core.modules where schema_name='gimmi_recipient';
select gimmi_maintenance.install();
