-- П. 998. Получение другим человеком. До вступления редакции и отдельного решения владельца выключено.
-- Город по-прежнему requests.city (город получения), дополнительных контактных полей нет.
set local lock_timeout = '2s';
create schema gimmi_recipient;
revoke all on schema gimmi_recipient from public, anon, authenticated, service_role;
insert into gimmi_core.modules(schema_name,domain,deletion,title)
values ('gimmi_recipient','market','cascade','Дополнительные условия получения желания');
insert into gimmi_v156_private.flags(key,enabled,needs_edition,description)
values ('other_recipient',false,true,'Получение другим человеком: город желания и условные варианты времени и ответа');
create table gimmi_recipient.settings (
 request_id uuid primary key references public.requests(id) on delete cascade,
 time_slot text not null check (time_slot in ('any','morning','day','evening')),
 answerer text not null check (answerer in ('buyer','recipient'))
);
alter table gimmi_recipient.settings enable row level security;
revoke all on all tables in schema gimmi_recipient from public,anon,authenticated,service_role;
create function gimmi_recipient.enabled() returns boolean language sql stable security definer set search_path='' as $$
 select exists (select 1 from gimmi_v156_private.flags f where f.key='other_recipient' and f.enabled and not f.needs_edition)
$$;
create function public.gimmi_other_recipient(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); rid uuid; r public.requests%rowtype; chosen boolean; selected_seller boolean;
        v_time text; v_answer text; out jsonb;
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
   raise exception 'Войди в доступный аккаунт' using errcode='42501';
 end if;
 if p_action='status' then return jsonb_build_object('enabled',gimmi_recipient.enabled()); end if;
 if not gimmi_recipient.enabled() then
   raise exception 'Получение другим человеком пока недоступно' using errcode='55000';
 end if;
 if p_action is null or p_action not in ('get','set','clear') or jsonb_typeof(p_data) is distinct from 'object' then
   raise exception 'Неизвестное действие получения' using errcode='22023';
 end if;
 -- Не принимать даже лишние поля: имя, телефон, адрес и произвольный текст не относятся к этой функции.
 if exists(select 1 from jsonb_object_keys(p_data) k where k <> all(
      case when p_action='set' then array['request_id','city','time_slot','answerer'] else array['request_id'] end)) then
   raise exception 'Укажи только город получения и варианты времени и ответа' using errcode='22023';
 end if;
 rid:=gimi_v122_private.as_uuid(p_data->>'request_id');
 if p_action='get' then select * into r from public.requests where id=rid;
 else select * into r from public.requests where id=rid for update; end if;
 if r.id is null then raise exception 'Желание недоступно' using errcode='42501';end if;
 select exists(select 1 from public.deals d where d.request_id=rid and d.status in ('selected','completed')),
        exists(select 1 from public.deals d where d.request_id=rid and d.status='selected' and d.seller_id=a)
 into chosen, selected_seller;
 if p_action='get' then
  if r.buyer_id<>a and (r.is_hidden or not selected_seller and
      (chosen or r.status<>'open' or r.expires_at<=now()) or
      exists(select 1 from public.hochu_suspensions s where s.user_id=r.buyer_id) or
      exists(select 1 from hochu_deletion_private.markers m where m.user_id=r.buyer_id) or
      exists(select 1 from hochu_workspace_private.blocks b where (b.owner_id=a and b.other_id=r.buyer_id) or (b.owner_id=r.buyer_id and b.other_id=a))) then
    raise exception 'Желание недоступно' using errcode='42501';
  end if;
  select jsonb_build_object('other',true,'city',r.city) ||
     case when r.buyer_id=a or selected_seller then jsonb_build_object('time_slot',s.time_slot,'answerer',s.answerer) else '{}'::jsonb end
   into out from gimmi_recipient.settings s where s.request_id=rid;
  return coalesce(out,jsonb_build_object('other',false));
 end if;
 if p_action='set' and gimmi_v157_private.gimmi_consent_off(a) then raise exception 'Нет действующего согласия' using errcode='42501';end if;
 if r.buyer_id<>a then raise exception 'Меняет только автор желания' using errcode='42501';end if;
 if chosen or r.status<>'open' or r.expires_at<=now() then
   raise exception 'Изменить получение можно до выбора продавца' using errcode='55000';
 end if;
 if p_action='clear' then delete from gimmi_recipient.settings where request_id=rid;
   return jsonb_build_object('other',false);
 end if;
 v_time:=p_data->>'time_slot'; v_answer:=p_data->>'answerer';
 if p_data->>'city' is distinct from r.city then raise exception 'Город получения изменился. Обнови желание' using errcode='22023';end if;
 if v_time is null or v_time not in ('any','morning','day','evening') or v_answer is null or v_answer not in ('buyer','recipient') then
   raise exception 'Выбери вариант времени и ответа' using errcode='22023';
 end if;
 insert into gimmi_recipient.settings(request_id,time_slot,answerer) values(rid,v_time,v_answer)
 on conflict (request_id) do update set time_slot=excluded.time_slot,answerer=excluded.answerer;
 return jsonb_build_object('other',true,'city',r.city,'time_slot',v_time,'answerer',v_answer);
end $$;
revoke all on all functions in schema gimmi_recipient from public,anon,authenticated,service_role;
revoke all on function public.gimmi_other_recipient(text,jsonb) from public,anon,service_role;
grant execute on function public.gimmi_other_recipient(text,jsonb) to authenticated;
do $patch$declare f text:=pg_get_functiondef('public.gimi_data_export_v144()'::regprocedure);begin
 if length(f)-length(replace(f,$from$    'Прочие записи', v_other,$from$,''))<>length($from$    'Прочие записи', v_other,$from$) then raise exception 'Экспорт: ожидаемый фрагмент не найден';end if;
 execute replace(f,$from$    'Прочие записи', v_other,$from$,$to$    'Получение другим человеком', coalesce((select jsonb_agg(jsonb_build_object('желание',req.id,'город',req.city,'время',s.time_slot,'ответ',s.answerer))
      from gimmi_recipient.settings s join public.requests req on req.id=s.request_id where req.buyer_id=v),'[]'::jsonb),
    'Прочие записи', v_other,$to$);
end $patch$;
select gimmi_maintenance.install();
