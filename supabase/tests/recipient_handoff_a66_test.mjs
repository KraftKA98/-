// Серверные проверки v120 (ответственный сотрудник магазина по сделке) на закрытом стенде: копия структуры рабочей базы без данных пользователей.
// Запуск: STAND_DB=gimi_v120 node supabase/tests/deal_team_v120_test.mjs
// Роли: гость, покупатель, владелец магазина, ответственный сотрудник, неназначенный сотрудник, менеджер с правом назначать,
// наблюдатель, приглашённый без принятия, удалённый сотрудник, посторонний, частный продавец без команды.
import { execFile, execFileSync } from 'node:child_process';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_full' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const args = sql => ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql];
const admin = sql => execFileSync('psql', args(sql), { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const as = uid => uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);` : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
const fail = e => ({ error: String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] });
const parse = out => { const last = out.split('\n').filter(Boolean).pop(); try { return JSON.parse(last); } catch { return last; } };
const run = (uid, sql) => { try { return parse(admin(`${as(uid)} ${sql};`)); } catch (e) { return fail(e); } };
const together = calls => Promise.all(calls.map(([uid, sql]) => new Promise(resolve => execFile('psql', args(`${as(uid)} select pg_sleep(0.15); ${sql};`), { env, encoding: 'utf8' }, (error, stdout, stderr) => resolve(error ? fail({ stderr }) : parse(stdout.trim()))))));
const J = value => q(JSON.stringify(value)) + '::jsonb';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const section = name => console.log('\n— ' + name);
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); /* только стенд: посев не должен упираться в ограничение частоты */

const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
const user = name => { const id = admin(`insert into auth.users (email) values (${q('a66-g-' + name + '-' + stamp + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do update set display_name = excluded.display_name`); return id; };
const api = (uid, action, data = {}) => run(uid, `select public.gimi_deal_team_v120(${q(action)}, ${J(data)})`);
const apiSql = (action, data = {}) => `select public.gimi_deal_team_v120(${q(action)}, ${J(data)})`;
const social = (uid, action, data = {}) => run(uid, `select public.hochu_social_v27(${q(action)}, ${J(data)})`);
const flow = (uid, action, data = {}) => run(uid, `select public.hochu_workspace_v25(${q(action)}, ${J(data)})`);
const wish = (uid, title) => { calm(); return run(uid, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(uid)}, ${q(title)}, 'Нужен новый, с гарантией и чеком', ${q('Техника v120 ' + stamp)}, 'Екатеринбург', 70000) returning to_jsonb(id)`); };
const offer = (uid, request, text = 'Новый, гарантия год, самовывоз из магазина') => run(uid, `insert into public.offers (request_id, seller_id, price, description) values (${q(request)}, ${q(uid)}, 65000, ${q(text)}) returning to_jsonb(id)`);
const choose = (uid, offerId, text = 'Новый, гарантия год, самовывоз из магазина') => run(uid, `select to_jsonb(public.stand_select_offer(${q(offerId)}::uuid, 65000, ${q(text)})::text)`);
const dealOf = request => admin(`select id from public.deals where request_id = ${q(request)}`);
const makeDeal = (buyerId, sellerId, title) => { const w = wish(buyerId, title), o = offer(sellerId, w); const s = choose(buyerId, o); const d = dealOf(w); if (!d) throw Error('сделка не создана: ' + JSON.stringify([w, o, s])); return { wish: w, offer: o, deal: d }; };
const notes = (uid, title) => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(uid)} and title = ${q(title)}`));
const unread = (uid, title) => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(uid)} and title = ${q(title)} and read_at is null`));
const license = (uid, until = "now() + interval '30 days'") => admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(uid)}, 'business', ${until}, 'Проверка командных функций на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
const shop = (uid, name) => admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(uid)}, ${q(name)}, ${q('https://example.test/' + stamp)}, 'Екатеринбург') returning id`);
const stage = deal => admin(`select stage || '|' || revision from hochu_workspace_private.flow where deal_id = ${q(deal)}`);
const rev = deal => Number(admin(`select revision from hochu_workspace_private.flow where deal_id = ${q(deal)}`));
const denied = r => /Назначение снято|недоступн|не назначена|Нет доступа|permission denied|может владелец|Войди/.test(r?.error || '');

const [buyer,buyer2,owner,m1,m2,viewer,pending,stranger] = ['buyer','buyer2','owner','manager','manager2','viewer','pending','stranger'].map(user);
const recipient=(u,a,d={})=>run(u,`select public.gimmi_other_recipient(${q(a)},${J(d)})`);
const handoff=(u,a,d={})=>run(u,`select public.gimmi_shop_handoff(${q(a)},${J(d)})`);
const absence=(u,a,d={})=>run(u,`select public.gimmi_seller_absence(${q(a)},${J(d)})`);
const flag=(name,on,needs)=>admin(`update gimmi_v156_private.flags set enabled=${on},needs_edition=${needs} where key=${q(name)}`);
const wr=wish(buyer,'Другой получатель'), data={request_id:wr,city:'Екатеринбург',time_slot:'evening',answerer:'recipient'};
try {
  check('998 выключен по умолчанию',recipient(buyer,'status').enabled===false);
  check('999 выключен по умолчанию',handoff(owner,'status').enabled===false);
  check('подделанный вызов RPC закрыт',recipient(buyer,'set',data).error?.includes('недоступно') && handoff(owner,'set',{}).error?.includes('недоступна'));
  check('гость не может обратиться к RPC',recipient(null,'status').error?.includes('permission denied')&&handoff(null,'status').error?.includes('permission denied'));
  check('прямая таблица закрыта',Boolean(run(buyer,'select * from gimmi_recipient.settings').error)&&Boolean(run(owner,'select * from gimmi_handoff.delegations').error));
  check('служебный ключ не получает новые клиентские RPC и приватные схемы',admin(`select not has_schema_privilege('service_role','gimmi_recipient','usage') and not has_schema_privilege('service_role','gimmi_handoff','usage') and not has_function_privilege('service_role','public.gimmi_other_recipient(text,jsonb)','execute') and not has_function_privilege('service_role','public.gimmi_shop_handoff(text,jsonb)','execute')`)==='t');

  flag('other_recipient',true,true);flag('shop_handoff',true,true);
  check('одного enabled без действующей редакции недостаточно',recipient(buyer,'status').enabled===false&&handoff(owner,'status').enabled===false);
  // Гипотетическое юридическое разрешение ТОЛЬКО стенд; реальные флаги остаются закрыты.
  flag('other_recipient',true,false);flag('shop_handoff',true,false);
  check('при mock-разрешении владелец выбирает только условные значения',recipient(buyer,'set',data).answerer==='recipient');
  const r=recipient(owner,'get',{request_id:wr});
  check('до выбора продавцу только отметка и существующий город',r.other===true&&r.city===data.city&&!('time_slot'in r)&&!('answerer'in r),r);
  check('лишние контактные поля отвергаются',Boolean(recipient(buyer,'set',{...data,phone:'private'}).error));
  check('не совпадающий город отвергается',Boolean(recipient(buyer,'set',{...data,city:'Казань'}).error));
  check('посторонний не может изменить настройку',Boolean(recipient(stranger,'clear',{request_id:wr}).error));
  check('владелец получает условные значения',recipient(buyer,'get',{request_id:wr}).time_slot==='evening');
  const o=offer(owner,wr);choose(buyer,o);
  check('выбранный продавец получает оба условных значения',recipient(owner,'get',{request_id:wr}).answerer==='recipient');
  check('после выбора посторонний не получает отметку',Boolean(recipient(stranger,'get',{request_id:wr}).error));
  check('после выбора изменение закрыто',Boolean(recipient(buyer,'clear',{request_id:wr}).error));
  license(owner);const S=shop(owner,'Магазин Замена');
  for(const [u,role] of [[m1,'manager'],[m2,'manager'],[viewer,'viewer'],[pending,'manager']])social(owner,'team_invite',{shop_id:S,user_id:u,role});
  for(const u of [m1,m2,viewer])social(u,'team_accept',{shop_id:S,accept:true});
  const A=makeDeal(buyer,owner,'Магазинная сделка'), B=makeDeal(buyer2,owner,'Личная сделка'),M=makeDeal(buyer2,owner,'Уже назначенная сделка');
  const prod=admin(`insert into hochu_growth_private.products(shop_id,sku,title,category,price,stock,url) values(${q(S)},'test-1','Товар','Электроника',65000,5,'https://example.test/1') returning id`);
  for(const v of [A,M])admin(`insert into hochu_growth_private.catalog_quotes(shop_id,request_id,product_id,price,terms,offer_id)values(${q(S)},${q(v.wish)},${q(prod)},65000,'Тест',${q(v.offer)})`);
  const ordinary=api(owner,'assign',{deal_id:M.deal,shop_id:S,employee_id:m2,tasks:['chat'],expected:0});
  check('постоянное назначение подготовлено',ordinary.changed===true,ordinary);
  const due=admin("select ((now() at time zone 'Europe/Moscow')::date + 5)::text");
  check('период создан',absence(owner,'set',{return_on:due}).active?.return_on===due);
  check('наблюдатель, pending, посторонний не делегаты',[viewer,pending,stranger].every(employee_id=>Boolean(handoff(owner,'set',{shop_id:S,employee_id}).error)));
  check('не владелец не делегирует',Boolean(handoff(m2,'set',{shop_id:S,employee_id:m1}).error));
  let selected=handoff(owner,'set',{shop_id:S,employee_id:m1});
  check('действующий менеджер выбран, прочих прав нет',selected.active?.employee_id===m1 && selected.managers.length===2,selected);
  const W=wish(buyer,'Общая заявка'), X=wish(buyer2,'Без согласия'), N=wish(buyer2,'Новая совпавшая заявка');
  admin(`insert into hochu_growth_private.sharing(request_id,enabled)values(${q(W)},true),(${q(X)},false),(${q(N)},true) on conflict(request_id) do update set enabled=excluded.enabled`);
  const cat=admin(`select category from public.requests where id=${q(N)}`);
  admin(`insert into public.seller_subscriptions(seller_id,category,city,enabled) values(${q(owner)},${q(cat)},'Екатеринбург',true)`);
  const tw=admin(`insert into hochu_social_private.tasks(shop_id,request_id)values(${q(S)},${q(W)}) returning id`),tx=admin(`insert into hochu_social_private.tasks(shop_id,request_id)values(${q(S)},${q(X)}) returning id`);
  const result=JSON.parse(admin('select gimmi_handoff.run()'));
  check('worker выдал только магазинную сделку',result.deals===1,result);
  check('личная сделка не назначена',admin(`select count(*) from gimi_v120_private.assignments where deal_id=${q(B.deal)}`)==='0');
  check('постоянное назначение не переписано',api(buyer2,'get',{deal_id:M.deal}).assignment?.name===ordinary.assignment.name);
  check('согласованная задача назначена, несогласованная нет',admin(`select assignee_id from hochu_social_private.tasks where id=${q(tw)}`)===m1&&admin(`select assignee_id from hochu_social_private.tasks where id=${q(tx)}`)==='');
  check('новая совпавшая заявка направлена менеджеру',admin(`select assignee_id from hochu_social_private.tasks where request_id=${q(N)} and shop_id=${q(S)}`)===m1);
  check('менеджер видит назначенную сделку старым RPC',api(m1,'get',{deal_id:A.deal}).role==='employee',api(m1,'get',{deal_id:A.deal}));
  check('неназначенный сотрудник не видит сделки',Boolean(api(m2,'get',{deal_id:A.deal}).error));
  const buyerBadge=absence(buyer,'offers',{ids:[A.offer]});
  check('выбранный покупатель видит только имя менеджера',Boolean(buyerBadge[A.offer]?.manager_name)&&!('employee_id' in (buyerBadge[A.offer]||{})),buyerBadge);
  check('посторонний не видит мою отметку',!absence(stranger,'offers',{ids:[A.offer]})[A.offer]);
  const ownExport=run(buyer,'select public.gimi_data_export_v144()'),staffExport=run(m1,'select public.gimi_data_export_v144()'),otherExport=run(stranger,'select public.gimi_data_export_v144()');
  check('выгрузка автора содержит его настройки',ownExport['Получение другим человеком']?.some(x=>x.желание===wr&&x.время==='evening'));
  check('выгрузка менеджера: только свои назначения, без чужих реквизитов',staffExport['Мои временные назначения']?.сделки?.length===1 && !JSON.stringify(staffExport['Временная замена магазина']).includes(owner));
  check('выгрузка постороннего пустая в новых разделах',otherExport['Получение другим человеком']?.length===0&&otherExport['Временная замена магазина']?.length===0);

  const again=JSON.parse(admin('select gimmi_handoff.run()'));
  check('повтор worker идемпотентен',again.deals===0&&again.tasks===0,again);
  handoff(owner,'clear');
  check('отзыв действует до worker: старая RPC назначения закрыта',Boolean(api(m1,'get',{deal_id:A.deal}).error));
  check('отзыв действует до worker: задача недоступна старому RPC',admin(`select gimmi_handoff.task_valid(${q(tw)})`)==='f');
  const end=JSON.parse(admin('select gimmi_handoff.run()'));
  check('worker вернул сделку и задачи',end.returned>=2,end);
  check('задача вернулась владельцу',admin(`select assignee_id from hochu_social_private.tasks where id=${q(tw)}`)==='');
  check('архивное назначение не возрождается',admin(`select count(*) from gimi_v120_private.assignments where deal_id=${q(A.deal)} and ended_at is null`)==='0');
  check('обычное назначение на месте',admin(`select count(*) from gimi_v120_private.assignments where deal_id=${q(M.deal)} and employee_id=${q(m2)} and ended_at is null`)==='1');
  // Новый период делегирования и искусственное истечение исходного срока, без задержки теста.
  handoff(owner,'set',{shop_id:S,employee_id:m1});
  admin('select gimmi_handoff.run()');
  check('новая явная замена после отзыва действует',api(m1,'get',{deal_id:A.deal}).role==='employee');
  const tasksNow=social(m1,'tasks',{shop_id:S});
  check('действующий менеджер видит разрешённую временную задачу прежним RPC',Array.isArray(tasksNow)&&tasksNow.some(t=>t.id===tw),tasksNow);
  const aID=Number(admin(`select id from gimi_v120_private.assignments where deal_id=${q(A.deal)} and ended_at is null`));
  api(owner,'assign',{deal_id:A.deal,shop_id:S,employee_id:m1,tasks:['chat','prepare','handout'],expected:aID});
  social(owner,'task_save',{shop_id:S,request_id:W,assignee_id:m1});
  check('явное ручное назначение сохраняет обычные полномочия',admin(`select manual from gimmi_handoff.deal_links where assignment_id=${aID}`)==='t'&&admin(`select manual from gimmi_handoff.task_links where task_id=${q(tw)}`)==='t');
  const nt=admin(`select id from hochu_social_private.tasks where shop_id=${q(S)} and request_id=${q(N)}`);
  admin(`update gimmi_handoff.delegations set until_at=now()-interval '1 second' where shop_id=${q(S)} and revoked_at is null`);
  const afterExpiry=social(m1,'tasks',{shop_id:S});
  check('исходный срок прекращает временное право до фоновой очистки',Array.isArray(afterExpiry)&&!afterExpiry.some(t=>t.id===nt)&&afterExpiry.some(t=>t.id===tw),afterExpiry);
  check('прежний RPC task_update не позволяет изменить истёкшую задачу',Boolean(social(m1,'task_update',{shop_id:S,id:nt,status:'sent',note:'Запрещено'}).error));
  admin('select gimmi_handoff.run()');
  check('фон не снимает подтверждённые вручную назначения',admin(`select count(*) from gimi_v120_private.assignments where id=${aID} and ended_at is null`)==='1'&&admin(`select assignee_id from hochu_social_private.tasks where id=${q(tw)}`)===m1);
  check('истёкшая временная задача возвращена',admin(`select assignee_id from hochu_social_private.tasks where id=${q(nt)}`)==='');

} finally {flag('other_recipient',false,true);flag('shop_handoff',false,true);}
console.log(`\nИтого: ${passed} OK, ${failed} FAIL`);if(failed)process.exit(1);
