-- 971: уведомление о значимых правках через существующую очередь; отметка относится к конкретному предложению.
set local lock_timeout = '2s';
create table gimmi_market.wish_changes (
 offer_id uuid primary key references public.offers(id) on delete cascade,
 fields text[] not null,
 offer_revision int not null,
 changed_at timestamptz not null default clock_timestamp(),
 wave_at timestamptz not null,
 old_budget numeric,
 new_budget numeric,
 pending boolean not null default false,
 notice_id uuid references public.notifications(id) on delete set null
);
alter table gimmi_market.wish_changes enable row level security;
revoke all on gimmi_market.wish_changes from public,anon,authenticated;

create or replace function gimmi_outbox.wish_change_live(p_offer uuid,p_request uuid,p_buyer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
 select exists (select 1 from public.offers o where o.id=p_offer and o.request_id=p_request
  and o.seller_id<>p_buyer and public.gimmi_offer_visible_v151(o.id)
  and not gimmi_market.removed(o.id)
  and not exists(select 1 from public.hochu_suspensions s where s.user_id=o.seller_id)
  and not exists(select 1 from hochu_trade_private.feedback f where f.offer_id=o.id and f.active)
  and not exists(select 1 from public.deals d where d.offer_id=o.id)
  and not hochu_workspace_private.blocked(p_buyer,o.seller_id));
$$;
revoke all on function gimmi_outbox.wish_change_live(uuid,uuid,uuid) from public,anon,authenticated;

create or replace function gimmi_outbox.wish_change_record(a public.requests,b public.requests)
returns void language plpgsql security definer set search_path = '' as $$
declare fields text[] := '{}'; important boolean := false; o record; at timestamptz := clock_timestamp();
begin
 if auth.uid() is distinct from b.buyer_id or b.status<>'open' or b.is_hidden or b.expires_at<=now() then return; end if;
 if a.title is distinct from b.title then fields:=array_append(fields,'название'); important:=true; end if;
 if a.category is distinct from b.category then fields:=array_append(fields,'раздел'); important:=true; end if;
 if a.city is distinct from b.city then fields:=array_append(fields,'город'); important:=true; end if;
 if a.budget is distinct from b.budget then fields:=array_append(fields,'бюджет'); important:=true; end if;
 if a.description is distinct from b.description then
   if substring(a.description from '(Бюджет указан за [^\n]+|Зарплата указана за [^\n]+)') is distinct from substring(b.description from '(Бюджет указан за [^\n]+|Зарплата указана за [^\n]+)') then
     fields:=array_append(fields,'единица бюджета'); important:=true;
   else
     fields:=array_append(fields,'описание');
     -- Пунктуация, пробелы, регистр — отметка без новой рассылки; изменение букв/чисел считаем существенным.
     if regexp_replace(lower(coalesce(a.description,'')),'[[:punct:][:space:]]','','g') is distinct from regexp_replace(lower(coalesce(b.description,'')),'[[:punct:][:space:]]','','g') then important:=true; end if;
   end if;
 end if;
 if cardinality(fields)=0 then return; end if;
 for o in select x.id,coalesce(v.revision,1) revision from public.offers x left join gimi_v124_private.revisions v on v.offer_id=x.id
       where x.request_id=b.id and gimmi_outbox.wish_change_live(x.id,b.id,b.buyer_id) loop
   insert into gimmi_market.wish_changes as w(offer_id,fields,offer_revision,changed_at,wave_at,old_budget,new_budget,pending)
   values(o.id,fields,o.revision,at,at,a.budget,b.budget,important)
   on conflict(offer_id) do update set
     fields=case when w.offer_revision=excluded.offer_revision then array(select distinct f from unnest(w.fields||excluded.fields) f) else excluded.fields end,
     offer_revision=excluded.offer_revision,changed_at=at,
     wave_at=case when w.wave_at>at-interval '15 minutes' and w.offer_revision=excluded.offer_revision then w.wave_at else at end,
     old_budget=case when w.wave_at>at-interval '15 minutes' and w.offer_revision=excluded.offer_revision then w.old_budget else excluded.old_budget end,
     new_budget=excluded.new_budget,
     notice_id=case when w.wave_at>at-interval '15 minutes' and w.offer_revision=excluded.offer_revision then w.notice_id else null end,
     pending=w.pending or excluded.pending;
 end loop;
 if important then
   perform gimmi_ops_v151.enqueue('outbox:requests',jsonb_build_object('t','requests','op','CHANGED','id',b.id));
 end if;
end $$;
revoke all on function gimmi_outbox.wish_change_record(public.requests,public.requests) from public,anon,authenticated;

create or replace function gimmi_outbox.request_changed(n public.requests)
returns void language plpgsql security definer set search_path = '' as $$
declare w record; msg text; nid uuid;
begin
 for w in select c.*,o.seller_id from gimmi_market.wish_changes c join public.offers o on o.id=c.offer_id
     where o.request_id=n.id and c.pending for update of c loop
   if n.status='open' and not n.is_hidden and n.expires_at>now() and gimmi_outbox.wish_change_live(w.offer_id,n.id,n.buyer_id) then
     msg:='Изменилось: '||array_to_string(w.fields,', ')||'. '||
       case when w.old_budget is distinct from w.new_budget then 'Бюджет был '||coalesce(w.old_budget::text,'не указан')||' ₽, стал '||coalesce(w.new_budget::text,'не указан')||' ₽. ' else '' end||
       'Проверь своё предложение.';
     msg:=gimmi_outbox.money_text(msg);
     nid:=null;
     if w.notice_id is not null then
       update public.notifications set body=left(msg,500) where id=w.notice_id and recipient_id=w.seller_id returning id into nid;
     end if;
     if nid is null then
       insert into public.notifications(recipient_id,offer_id,request_id,title,body) values(w.seller_id,w.offer_id,n.id,'Покупатель изменил желание',left(msg,500)) returning id into nid;
     end if;
     update gimmi_market.wish_changes set notice_id=nid,pending=false where offer_id=w.offer_id;
   else
     update gimmi_market.wish_changes set pending=false where offer_id=w.offer_id;
   end if;
 end loop;
end $$;
revoke all on function gimmi_outbox.request_changed(public.requests) from public,anon,authenticated;

create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=replace(pg_get_functiondef(p_fn),E'\r',''); v_n int;
begin v_n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
 if v_n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,v_n; end if;
 execute replace(v_def,p_from,p_to);
end $$;
select pg_temp.patch('gimmi_outbox.capture()',
  '  -- Тесты и массовая загрузка',
  E'  if tg_table_name = \'requests\' and tg_op = \'UPDATE\' then\n    perform gimmi_outbox.wish_change_record(old,new);\n    return null;\n  end if;\n  -- Тесты и массовая загрузка');
drop trigger zz_outbox_v159 on public.requests;
create trigger zz_outbox_v159 after insert or update of title,description,category,city,budget on public.requests for each row execute function gimmi_outbox.capture();
select pg_temp.patch('gimmi_outbox.steps(text,text)',
 '    when ''requests:SEEN'' then array[''requests.seen'']',
 E'    when \'requests:SEEN\' then array[\'requests.seen\']\n    when \'requests:CHANGED\' then array[\'requests.changed\']');
select pg_temp.patch('gimmi_outbox.run(jsonb)',
 '        when ''requests.seen'' then perform gimmi_outbox.request_seen(r);',
 E'        when \'requests.seen\' then perform gimmi_outbox.request_seen(r);\n        when \'requests.changed\' then perform gimmi_outbox.request_changed(r);');
-- Только продавец получает отметку через прежний ответ состояний; другая сторона не видит лишних данных.
select pg_temp.patch('public.gimi_states_v121()',
 'select o.id as offer_id, o.request_id,',
 E'select o.id as offer_id, o.request_id,\n             case when o.seller_id=a then (select c.fields from gimmi_market.wish_changes c where c.offer_id=o.id and c.offer_revision=coalesce((select v.revision from gimi_v124_private.revisions v where v.offer_id=o.id),1)) end as wish_changed,');
-- Новая прикладная таблица должна быть ограждена сразу, а не только при следующем включении обслуживания.
select gimmi_maintenance.install();
