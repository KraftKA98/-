-- Аудит 66, п. 987: текст отсутствия не служит обходом проверки чатов; уведомление ограничено по сделке.
set local lock_timeout = '2s';
create function gimmi_absence.safe_note(p_text text) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select 1 from gimmi_v151_safety.scan(p_text,'chat'))
 and not exists(select 1 from gimmi_v151_safety.scan(p_text,'listing') s where s.code='listing_contact')
 -- В отличие от обычного чата короткая заметка в системном уведомлении не содержит даже разрешённых ссылок.
 and coalesce(gimmi_v151_safety.norm(p_text),'') !~ '(https?://|www[.]|(?:^|[^a-z0-9@.-])[a-z0-9-]{2,}[.](?:ru|com|net|org|online|site|store|shop|xyz|top|info|pro|link|click|io|su|biz|club|app|icu|live|space|website|fun|buzz|cc|ws|tk|ml|ga|cf|gq)(?:/|[^a-z0-9]|$)|(?:^|[^а-яa-z0-9@.-])[а-я0-9-]{2,}[.](?:рф|рус)(?:/|[^а-я0-9]|$))'
$$;
revoke all on function gimmi_absence.safe_note(text) from public,anon,authenticated;
alter table gimmi_absence.periods add column note_checked boolean not null default true;
update gimmi_absence.periods set note_checked=false where note<>'' and not gimmi_absence.safe_note(note);
alter table gimmi_absence.warned add column return_on date, add column warned_at timestamptz not null default now(),
 add column notification_id uuid references public.notifications(id) on delete set null;
update gimmi_absence.warned w set return_on=p.return_on,notification_id=(select n.id from public.notifications n join public.deals d on d.id=w.deal_id
  where n.recipient_id=d.buyer_id and n.offer_id=d.offer_id and n.title='Продавец временно отсутствует'
    and n.created_at>=p.started_at and n.created_at<=p.ended_at order by n.created_at desc limit 1)
 from gimmi_absence.periods p where p.id=w.period_id;
update gimmi_absence.warned w set warned_at=n.created_at from public.notifications n where n.id=w.notification_id;
alter table gimmi_absence.warned alter column return_on set not null;
create index absence_warned_deal on gimmi_absence.warned(deal_id,warned_at desc);
create index absence_warned_notice on gimmi_absence.warned(notification_id) where notification_id is not null;
create or replace function gimmi_absence.active(p_seller uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('return_on',p.return_on,'note',case when p.note_checked then p.note else '' end,'wait_token',p.id::text||':'||p.return_on::text)
 from gimmi_absence.periods p where p.seller_id=p_seller and p.ended_at>now() and p.started_at<=now() order by p.started_at desc limit 1
$$;
create or replace function public.gimmi_seller_absence(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); d date; today date:=(now() at time zone 'Europe/Moscow')::date;
  p gimmi_absence.periods%rowtype; v_note text; result jsonb; deals jsonb; target record; previous gimmi_absence.warned%rowtype; notice uuid; sent timestamptz; v_body text;
begin
 if a is null or not public.hochu_account_active_v10() then raise exception 'Войди в доступный аккаунт' using errcode='42501'; end if;
 if p_action='offers' then
   if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>100 then return '{}'::jsonb; end if;
   select coalesce(jsonb_object_agg(o.id,gimmi_absence.active(o.seller_id)) filter(where gimmi_absence.active(o.seller_id) is not null),'{}') into result
     from public.offers o join public.requests r on r.id=o.request_id
     where o.id in(select gimi_v122_private.as_uuid(x) from jsonb_array_elements_text(p_data->'ids') x)
       and (o.seller_id=a or (r.buyer_id=a and gimmi_market.offer_open(o.id)));
   return result;
 end if;
 if p_action='direct' then
   select gimmi_absence.active(case when c.user_low=a then c.user_high else c.user_low end) into result
     from public.hochu_direct_chats_v237 c
     where c.id=gimi_v122_private.as_uuid(p_data->>'id') and a in(c.user_low,c.user_high);
   return coalesce(result,'null'::jsonb);
 end if;
 if p_action not in('get','set','end','warn') or p_action is null then raise exception 'Неизвестное действие отсутствия' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('gimmi-absence:'||a::text,0));
 perform gimmi_absence.finish_due(a);
 select * into p from gimmi_absence.periods where seller_id=a and ended_at>now() order by started_at desc limit 1 for update;
 if p_action='set' then
   begin d:=(p_data->>'return_on')::date; exception when others then d:=null; end;
   if d is null or d<=today or d>today+30 then raise exception 'Дата возвращения должна быть в ближайшие 30 дней' using errcode='22023'; end if;
   v_note:=btrim(coalesce(p_data->>'note',''));
   if char_length(v_note)>160 then raise exception 'Сообщение покупателю — до 160 символов' using errcode='22023'; end if;
   if not gimmi_absence.safe_note(v_note) then raise exception 'Убери ссылки и контакты: покупатель ответит тебе в чате' using errcode='22023'; end if;
   if p.id is null or p.return_on<>d or p.note<>v_note then
     perform gimi_v126_private.limit_rate(a,'seller_absence_set',3600,10,'Можно менять отсутствие не больше 10 раз в час.');
   end if;
   if p.id is null then
     insert into gimmi_absence.periods(seller_id,ended_at,return_on,note) values(a,d::timestamp at time zone 'Europe/Moscow',d,v_note) returning * into p;
   else
     update gimmi_absence.periods set ended_at=d::timestamp at time zone 'Europe/Moscow',return_on=d,note=v_note,note_checked=true where id=p.id returning * into p;
   end if;
   delete from gimmi_mail157_private.outbox where recipient=a and kind='wishes' and sent_at is null;
   update gimmi_v151_trust.cache set dirty=true where seller_id=a;
   delete from gimmi_v156_private.response_cache where seller_id=a;
 elsif p_action='end' and p.id is not null then
   update gimmi_absence.periods set ended_at=now() where id=p.id;
   perform gimmi_absence.finish_due(a);
 elsif p_action='warn' and p.id is not null then
   v_body := 'Ответит '||to_char(p.return_on,'DD.MM.YYYY')||'. Сделка остаётся в работе.'||
             case when p.note<>'' and p.note_checked then ' Продавец пишет: '||p.note else '' end;
   for target in select d0.id,d0.buyer_id,d0.request_id,d0.offer_id from public.deals d0
     where d0.seller_id=a and d0.status='selected' and not exists(
       select 1 from gimmi_absence.warned x where x.period_id=p.id and x.deal_id=d0.id and x.return_on=p.return_on)
   loop
     previous:=null; notice:=null; sent:=clock_timestamp();
     select * into previous from gimmi_absence.warned w where w.deal_id=target.id
       and w.warned_at>clock_timestamp()-interval '24 hours' order by w.warned_at desc limit 1;
     if previous.period_id is not null then
       sent:=previous.warned_at;
       if previous.return_on=p.return_on then
         notice:=previous.notification_id;
       else
         -- Новая дата в пределах суток меняет лишь непрочитанную строку, не отправляет второй push.
         update public.notifications n set body=v_body where n.id=previous.notification_id and n.recipient_id=target.buyer_id
           and n.read_at is null and n.title='Продавец временно отсутствует' returning n.id into notice;
         if notice is null then continue; end if;
       end if;
     else
       insert into public.notifications(recipient_id,request_id,offer_id,title,body)
       values(target.buyer_id,target.request_id,target.offer_id,'Продавец временно отсутствует',v_body) returning id into notice;
     end if;
     insert into gimmi_absence.warned(period_id,deal_id,return_on,warned_at,notification_id)
     values(p.id,target.id,p.return_on,sent,notice)
     on conflict(period_id,deal_id) do update set return_on=excluded.return_on,warned_at=excluded.warned_at,notification_id=excluded.notification_id;
   end loop;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',d0.id,'title',r.title,'warned',exists(select 1 from gimmi_absence.warned x where x.period_id=p.id and x.deal_id=d0.id and x.return_on=p.return_on)) order by d0.selected_at),'[]') into deals
   from public.deals d0 join public.requests r on r.id=d0.request_id where d0.seller_id=a and d0.status='selected';
 return jsonb_build_object('active',gimmi_absence.active(a),'today',today,'max_date',today+30,'deals',deals);
end $$;
