-- П. 1000: реальные RPC и PostgreSQL, только синтетические данные.
begin;
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); seller uuid:=gen_random_uuid(); s2 uuid:=gen_random_uuid(); s3 uuid:=gen_random_uuid();
  r1 uuid:=gen_random_uuid(); r2 uuid:=gen_random_uuid(); r3 uuid:=gen_random_uuid(); foreignwish uuid:=gen_random_uuid();
  o1 uuid:=gen_random_uuid(); o2 uuid:=gen_random_uuid(); o3 uuid:=gen_random_uuid(); o4 uuid:=gen_random_uuid(); o5 uuid:=gen_random_uuid();
  rid uuid; d1 uuid:=gen_random_uuid(); d2 uuid:=gen_random_uuid(); p1 uuid:=gen_random_uuid(); p2 uuid:=gen_random_uuid();
  payload jsonb; j jsonb; state text; denied boolean; msg text;
begin
  insert into auth.users(id,email) values(a,a||'@plan.test'),(b,b||'@plan.test'),(seller,seller||'@plan.test'),(s2,s2||'@plan.test'),(s3,s3||'@plan.test');
  set local session_replication_role=replica;
  insert into public.requests(id,buyer_id,title,description,city,category,budget,status,expires_at,created_at)
  values(r1,a,'Кресло','Обычное','Екатеринбург','Мебель',40000,'open',now()+interval '10 days',now()),
    (r2,a,'Стол','Обычный','Екатеринбург','Мебель',50000,'open',now()+interval '10 days',now()),
    (r3,a,'Лампа','Обычная','Казань','Мебель',5000,'open',now()+interval '10 days',now()),
    (foreignwish,b,'Чужое желание','Тест','Казань','Мебель',5000,'open',now()+interval '10 days',now());
  insert into public.offers(id,request_id,seller_id,price,description,valid_until)
  values(o1,r1,seller,28000,E'Условия предложения:\nЕдиница цены: за штуку\nЦена за единицу, ₽: 28000\nКоличество единиц: 1',now()+interval '1 day'),
    (o2,r1,s2,1,E'Условия предложения:\nЕдиница цены: за час\nЦена за единицу, ₽: 1',now()+interval '1 day'),
    (o3,r1,s3,2,E'Условия предложения:\nЕдиница цены: за штуку\nЦена за единицу, ₽: 2\nКоличество единиц: 1',now()-interval '1 day'),
    (o4,r2,seller,40000,'Выбрано до изменения цены',now()+interval '1 day'),
    (o5,r2,s2,10000,'Отменено',now()+interval '1 day');
  insert into public.deals(id,request_id,offer_id,buyer_id,seller_id,status,offer_price) values(d1,r2,o4,a,seller,'selected',48000.50),(d2,r2,o5,a,s2,'cancelled',10000);
  set local session_replication_role=origin;
  payload:=jsonb_build_object('plan_id',p1,'title','План кабинета','budget','120000','items',jsonb_build_array(r1,r2));
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  update gimmi_v156_private.flags set enabled=false where key='purchase_plan'; -- Явно проверяем выключенное состояние.
  set local role authenticated;
  denied:=false;
  begin perform public.gimmi_purchase_plan('create',payload);
  exception when sqlstate '55000' then denied:=sqlerrm='Планы покупок пока отключены'; end;
  if not denied then raise exception 'Не сработал выключатель'; end if;
  reset role;
  if exists(select from gimmi_purchaseplans.plans) then raise exception 'Отключённый флаг записал план'; end if;
  update gimmi_v156_private.flags set enabled=true where key='purchase_plan';
  set local role authenticated;
  j:=public.gimmi_purchase_plan('create',payload);
  if (j->>'selected')::numeric<>48000.50 or j->>'unknown'<>'0' or jsonb_array_length(j->'items')<>2 then raise exception 'Сумма по снимку сделки/отмена: %',j; end if;
  if not exists(select from jsonb_array_elements(j->'items') l where l->>'id'=r1::text and (l->>'best')::numeric=28000 and l->>'state'='open')
    or not exists(select from jsonb_array_elements(j->'items') l where l->>'id'=r2::text and (l->>'selected')::numeric=48000.50 and l->>'state'='selected') then
    raise exception 'Сопоставимая цена/состояние: %',j;
  end if;
  if public.gimmi_purchase_plan('create',payload) is distinct from j then raise exception 'Повтор сохранения создал второй план'; end if;
  -- N11: изменение только двух реквизитов, сумма сделок и привязки сохраняются.
  j:=public.gimmi_purchase_plan('update',jsonb_build_object('plan_id',p1,'title','  План <новый>  ','budget','110001.23'));
  if j->>'title'<>'План <новый>' or (j->>'budget')::numeric<>110001.23 or (j->>'selected')::numeric<>48000.50
    or jsonb_array_length(j->'items')<>2 then raise exception 'Редактирование реквизитов изменило состав/сумму: %',j; end if;
  foreach msg in array array['0','-1','1000000000.01','NaN','1.111'] loop
    denied:=false;
    begin perform public.gimmi_purchase_plan('update',jsonb_build_object('plan_id',p1,'title','Не должно обновиться','budget',msg));
    exception when invalid_parameter_value then denied:=sqlerrm='Укажи название (до 100 знаков) и бюджет от 0,01 до 1 000 000 000 ₽'; end;
    if not denied then raise exception 'Редактирование приняло некорректный бюджет %',msg; end if;
  end loop;
  foreach msg in array array['   ',repeat('а',101)] loop
    denied:=false;
    begin perform public.gimmi_purchase_plan('update',jsonb_build_object('plan_id',p1,'title',msg,'budget','1'));
    exception when invalid_parameter_value then denied:=sqlerrm='Укажи название (до 100 знаков) и бюджет от 0,01 до 1 000 000 000 ₽'; end;
    if not denied then raise exception 'Редактирование приняло некорректное название'; end if;
  end loop;
  if public.gimmi_purchase_plan('get',jsonb_build_object('plan_id',p1)) is distinct from j then raise exception 'Редактирование записало данные при отказе'; end if;
  j:=public.gimmi_purchase_plan('update',jsonb_build_object('plan_id',p1,'title','План кабинета','budget','120000'));
  if (j->>'budget')::numeric<>120000 or j->>'title'<>'План кабинета' then raise exception 'Повторное изменение реквизитов'; end if;

  reset role;
  -- Отозвавший согласие или удаляемый продавец не влияет на лучшую цену.
  insert into hochu_deletion_private.markers(user_id) values(seller);
  set local role authenticated;
  j:=public.gimmi_purchase_plan('get',jsonb_build_object('plan_id',p1));
  if exists(select from jsonb_array_elements(j->'items') l where l->>'id'=r1::text and l->>'best' is not null) then raise exception 'Удаляемый продавец виден'; end if;
  reset role;
  delete from hochu_deletion_private.markers where user_id=seller;
  -- Старый снимок почасовой ставки не является определённой суммой покупки.
  set local session_replication_role=replica;
  update public.deals set offer_price=48000.50,offer_description=E'Условия предложения:\nЕдиница цены: за час\nЦена за единицу, ₽: 48000.50' where id=d1;
  set local session_replication_role=origin;
  set local role authenticated;
  j:=public.gimmi_purchase_plan('get',jsonb_build_object('plan_id',p1));
  if j->>'unknown'<>'1' or (j->>'selected')::numeric<>0 then raise exception 'Почасовая ставка посчитана покупкой: %',j; end if;
  reset role;
  set local session_replication_role=replica;
  update public.deals set offer_description=null where id=d1;
  set local session_replication_role=origin;
  set local role authenticated;
  if jsonb_array_length(public.gimmi_purchase_plan('list')->'plans')<>1 then raise exception 'Список владельца'; end if;
  if jsonb_array_length(public.gimmi_purchase_plan('choices')->'items')<>1 then raise exception 'Выбор не занятых своих желаний'; end if;
  denied:=false;
  begin perform public.gimmi_purchase_plan('create',payload||jsonb_build_object('plan_id',p2,'items',jsonb_build_array(r1)));
  exception when sqlstate '55000' then denied:=sqlerrm='Желание уже входит в другой план'; end;
  if not denied then raise exception 'Двойной учёт'; end if;
  denied:=false;
  begin perform public.gimmi_purchase_plan('add',jsonb_build_object('plan_id',p1,'request_id',foreignwish));
  exception when insufficient_privilege then denied:=sqlerrm='Добавлять можно только свои желания'; end;
  if not denied then raise exception 'Чужое желание добавлено'; end if;
  denied:=false;
  begin perform public.gimmi_purchase_plan('create',payload||jsonb_build_object('plan_id',p2,'items',jsonb_build_array(r3,r3)));
  exception when invalid_parameter_value then denied:=sqlerrm='Выбери каждое желание только один раз'; end;
  if not denied then raise exception 'Дубль в списке'; end if;
  foreach msg in array array['0','-1','1000000000.01','NaN','1.111'] loop
    denied:=false;
    begin perform public.gimmi_purchase_plan('create',payload||jsonb_build_object('plan_id',p2,'budget',msg,'items','[]'::jsonb));
    exception when invalid_parameter_value then denied:=sqlerrm='Укажи название (до 100 знаков) и бюджет от 0,01 до 1 000 000 000 ₽'; end;
    if not denied then raise exception 'Некорректный бюджет %',msg; end if;
  end loop;
  if jsonb_array_length(public.gimmi_purchase_plan('list')->'plans')<>1 or jsonb_array_length(public.gimmi_purchase_plan('get',jsonb_build_object('plan_id',p1))->'items')<>2 then raise exception 'Данные изменились при отказе'; end if;
  j:=public.gimmi_purchase_plan('create',payload||jsonb_build_object('plan_id',p2,'items','[]'::jsonb));
  if jsonb_array_length(j->'items')<>0 then raise exception 'Пустой план'; end if;
  denied:=false;
  begin perform public.gimmi_purchase_plan('add',jsonb_build_object('plan_id',p2,'items',jsonb_build_array(r3,foreignwish)));
  exception when insufficient_privilege then denied:=sqlerrm='Добавлять можно только свои желания'; end;
  if not denied or jsonb_array_length(public.gimmi_purchase_plan('get',jsonb_build_object('plan_id',p2))->'items')<>0 then raise exception 'Пачка записана частично'; end if;
  j:=public.gimmi_purchase_plan('add',jsonb_build_object('plan_id',p2,'items',jsonb_build_array(r3)));
  if jsonb_array_length(j->'items')<>1 then raise exception 'Допустимая привязка'; end if;
  if public.gimmi_purchase_plan('add',jsonb_build_object('plan_id',p2,'request_id',r3)) is distinct from j then raise exception 'Идемпотентность привязки'; end if;
  perform public.gimmi_consent_accept_v157(array['terms','consent'],'prompt');
  perform public.gimmi_consent_revoke();
  foreach state in array array['create','add','update'] loop
    denied:=false;
    begin perform public.gimmi_purchase_plan(state,payload);
    exception when insufficient_privilege then denied:=sqlerrm='Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт'; end;
    if not denied then raise exception 'Отозванное согласие: %',state; end if;
  end loop;
  j:=public.gimmi_purchase_plan('remove',jsonb_build_object('plan_id',p2,'request_id',r3));
  if jsonb_array_length(j->'items')<>0 then raise exception 'Удаление для отозвавшего согласие запрещено'; end if;
  perform public.gimmi_consent_accept_v157(array['terms','consent'],'prompt');
  j:=public.gimmi_purchase_plan('add',jsonb_build_object('plan_id',p2,'request_id',r3));
  if jsonb_array_length(j->'items')<>1 then raise exception 'После согласия привязка не вернулась'; end if;
  reset role;

  -- Посторонний покупатель, продавец, модератор и гость не читают план.
  insert into public.hochu_admins(user_id) values(s3);
  foreach rid in array array[b,seller,s3] loop
    perform set_config('request.jwt.claims',jsonb_build_object('sub',rid,'role','authenticated')::text,true);
    set local role authenticated;
    if jsonb_array_length(public.gimmi_purchase_plan('list')->'plans')<>0 then raise exception 'Чужой список'; end if;
    foreach state in array array['get','add','remove','delete','update'] loop
      denied:=false;
      begin perform public.gimmi_purchase_plan(state,jsonb_build_object('plan_id',p1,'request_id',r1));
      exception when insufficient_privilege then denied:=sqlerrm='План недоступен'; end;
      if not denied then raise exception 'Чужой доступ %',state; end if;
    end loop;
    reset role;
  end loop;
  perform set_config('request.jwt.claims','{}',true);
  set local role anon;
  denied:=false;
  begin perform public.gimmi_purchase_plan('list'); exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'Роль anon имеет доступ'; end if;
  reset role;
  if has_table_privilege('authenticated','gimmi_purchaseplans.plans','select') or has_schema_privilege('authenticated','gimmi_purchaseplans','usage')
    or exists(select from gimmi_core.deletion_gaps()) then raise exception 'ACL/удаление'; end if;
  if (select count(*) from pg_trigger where tgrelid in('gimmi_purchaseplans.plans'::regclass,'gimmi_purchaseplans.items'::regclass) and tgname='gimmi_maintenance_guard')<>2 then raise exception 'Нет ограждения работ'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  set local role authenticated;
  reset role;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','aal','aal2')::text,true);
  set local role authenticated;
  perform public.gimmi_purchase_plan('create',jsonb_build_object('plan_id',gen_random_uuid(),'title','Другой','budget','10','items',jsonb_build_array(foreignwish)));
  reset role;
  update gimmi_v156_private.flags set enabled=false where key='purchase_plan';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','aal','aal2')::text,true);
  set local role authenticated;
  j:=public.gimi_data_export_v144()->'Планы покупок';
  if jsonb_array_length(j)<>2 or not exists(select from jsonb_array_elements(j) p where p->>'id'=p1::text
    and (p->>'бюджет')::numeric=120000 and p->'желания' @> jsonb_build_array(r1,r2))
    or j::text like '%'||foreignwish::text||'%' or j::text like '%'||seller::text||'%' or j::text like '%Другой%' then
    raise exception 'Неполная или чужая выгрузка при отключённой функции: %',j; end if;
  reset role;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','aal','aal2')::text,true);
  set local role authenticated;
  j:=public.gimi_data_export_v144()->'Планы покупок';
  if jsonb_array_length(j)<>1 or j->0->>'название'<>'Другой' or j->0->'желания'<>jsonb_build_array(foreignwish)
    or j::text like '%'||p1::text||'%' then raise exception 'Чужая выгрузка: %',j; end if;
  reset role;
  update gimmi_v156_private.flags set enabled=true where key='purchase_plan';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  set local role authenticated;
  perform public.gimmi_purchase_plan('delete',jsonb_build_object('plan_id',p1));
  reset role;
  if (select count(*) from public.requests where id in(r1,r2))<>2 or (select count(*) from public.deals where request_id=r2)<>2 or (select count(*) from public.offers where request_id in(r1,r2))<>5 then
    raise exception 'Удаление плана удалило желания/сделки/предложения'; end if;
  delete from public.requests where id=r3;
  if exists(select from gimmi_purchaseplans.items where plan_id=p2) then raise exception 'Привязка удалённого желания осталась'; end if;
  -- Отдельный аккаунт без сделок: удаление учётной записи каскадно чистит планы.
  perform set_config('request.jwt.claims','{}',true);
  delete from auth.users where id=b;
  if exists(select from gimmi_purchaseplans.plans where owner_id=b) or exists(select from gimmi_purchaseplans.items where request_id=foreignwish) then
    raise exception 'Удаление аккаунта не очистило планы'; end if;
  raise notice 'ok 1000: флаг, суммы, сравнение, приватность, отказы, повторы, каскад, ограждение';
end $$;
-- N03: 61 желание с общей датой (проверяем стабильный UUID tie-break).
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); pid uuid:=gen_random_uuid();
  first_page jsonb; second_page jsonb; last_id uuid; rejected boolean; bad jsonb; before_edit jsonb;
begin
  insert into auth.users(id,email) values(a,a||'@cursor.test'),(b,b||'@cursor.test');
  set local session_replication_role=replica;
  insert into public.requests(buyer_id,title,description,city,category,budget,status,expires_at,created_at)
  select a,'Желание '||g,'Тест','Казань','Мебель',1000,'open',now()+interval '10 days',now() from generate_series(1,61) g;
  insert into public.requests(buyer_id,title,description,city,category,budget,status,expires_at,created_at)
  values(b,'Чужое','Тест','Казань','Мебель',1000,'open',now()+interval '10 days',now());
  set local session_replication_role=origin;
  select r.id into last_id from public.requests r where r.buyer_id=a order by r.created_at asc,r.id desc limit 1;
  update gimmi_v156_private.flags set enabled=true where key='purchase_plan';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  set local role authenticated;
  first_page:=public.gimmi_purchase_plan('choices','{"cursor":null}'::jsonb);
  if jsonb_array_length(first_page->'items')<>60 or first_page->>'more'<>'true'
    or first_page->'next_cursor'->>'id'<>first_page->'items'->59->>'id'
    or exists(select from jsonb_array_elements(first_page->'items') i where i->>'id'=last_id::text) then
    raise exception 'Неверная первая страница: %',first_page;
  end if;
  -- Прежний интерфейс с offset всё ещё совместим.
  if public.gimmi_purchase_plan('choices','{"offset":0}'::jsonb)->'items' is distinct from first_page->'items' then
    raise exception 'Несовместима первая страница старого клиента';
  end if;
  -- В другом окне одновременно забрали самый первый элемент; оставшийся не должен пропасть.
  perform public.gimmi_purchase_plan('create',jsonb_build_object('plan_id',pid,'title','Другой план','budget','1000','items',jsonb_build_array(first_page->'items'->0->'id')));
  second_page:=public.gimmi_purchase_plan('choices',jsonb_build_object('cursor',first_page->'next_cursor'));
  if jsonb_array_length(second_page->'items')<>1 or second_page->'items'->0->>'id'<>last_id::text
    or second_page->>'more'<>'false' or second_page->'next_cursor'<>'null'::jsonb then
    raise exception 'Курсор пропустил последнее свободное желание: %',second_page;
  end if;
  -- Старый клиент по offset всё ещё получает свою прежнюю (смещённую) страницу.
  if jsonb_array_length(public.gimmi_purchase_plan('choices','{"offset":60}'::jsonb)->'items')<>0 then
    raise exception 'Изменена прежняя семантика offset';
  end if;
  before_edit:=public.gimmi_purchase_plan('get',jsonb_build_object('plan_id',pid));
  foreach bad in array array[
    '{"cursor":"bad"}'::jsonb, '{"cursor":{}}'::jsonb, '{"cursor":null,"offset":0}'::jsonb,
    jsonb_build_object('cursor',jsonb_build_object('id',last_id,'created_at','2026-99-31T12:00:00+00:00')),
    jsonb_build_object('cursor',jsonb_build_object('id','bad','created_at',now()))
  ] loop
    rejected:=false;
    begin perform public.gimmi_purchase_plan('choices',bad);
    exception when invalid_parameter_value then rejected:=sqlerrm='Неверная страница желаний'; end;
    if not rejected then raise exception 'Некорректный курсор принят: %',bad; end if;
  end loop;
  if public.gimmi_purchase_plan('get',jsonb_build_object('plan_id',pid)) is distinct from before_edit then raise exception 'Запрос страницы записал данные'; end if;
  reset role;
  raise notice 'ok N03: UUID tie-break, изменение состава между страницами, старый offset и корректный отказ';
end $$;
rollback;
