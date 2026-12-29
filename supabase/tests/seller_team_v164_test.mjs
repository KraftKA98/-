// Новый аудит, пп. 592, 506, 612, 504, 496: команда магазина и витрина на сервере.
// На каждый отказ функции — запрещённое действие, точный текст, сверка, что в базе ничего не изменилось, и то же без нарушения.
//   STAND_DB=<стенд> node supabase/tests/seller_team_v164_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const J = v => q(JSON.stringify(v)) + '::jsonb', parse = r => r.ok ? { ok: true, data: JSON.parse(r.out || 'null') } : r;
const team = (who, action, data = {}) => parse(run(who, `select public.gimmi_team(${q(action)}, ${J(data)})`));
const social = (who, action, data = {}) => parse(run(who, `select public.hochu_social_v27(${q(action)}, ${J(data)})`));
const desk = who => parse(run(who, 'select public.gimmi_seller_desk()')).data;
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const plan = (who, name = 'business') => admin(`insert into hochu_social_private.licenses (user_id,plan,valid_until,reason) values (${q(who)},${q(name)},now()+interval '30 days','Стенд: проверка команды') on conflict (user_id) do update set plan=excluded.plan, valid_until=excluded.valid_until`);
const makeShop = (who, name, city = '') => admin(`insert into hochu_growth_private.shops (owner_id,name,url,city) values (${q(who)},${q(name)},'https://shop.example/',${q(city)}) returning id`);
const notes = (who, title) => Number(admin(`select count(*) from public.notifications where recipient_id=${q(who)} and title=${q(title)}`));
const [owner, clerk, buyer, stranger, second] = ['owner', 'clerk', 'buyer', 'stranger', 'second'].map(mkUser);
plan(owner);
const shop = makeShop(owner, 'Велосити', 'Пермь');
const snap = () => admin(`select coalesce(string_agg(user_id||role||status||coalesce(asked_role,'')||never::text||coalesce(decided_at::text,''), ';' order by user_id),'') || '#' || (select count(*) from hochu_social_private.gimmi_team_links where shop_id=${q(shop)}) from hochu_social_private.team where shop_id=${q(shop)}`);
const member = who => admin(`select status||' '||role||' '||coalesce(asked_role,'-')||' '||never from hochu_social_private.team where shop_id=${q(shop)} and user_id=${q(who)}`);
const refused = (name, who, action, data, text) => { const before = snap(), r = team(who, action, data); check(`отказ: ${name} — «${text}», в базе ничего не изменилось`, !r.ok && r.err === text && snap() === before, r); };

console.log('1. Приглашение: по профилю и по ссылке');
check('гость команду не вызывает', /permission denied/.test(team(null, 'leave', { shop_id: shop }).err || ''));
refused('действия нет', owner, 'boom', { shop_id: shop }, 'Неизвестное действие');
refused('магазина нет', owner, 'invite', { shop_id: '00000000-0000-4000-8000-000000000000', user_id: clerk, role: 'manager' }, 'Магазин недоступен');
refused('зовёт посторонний', stranger, 'invite', { shop_id: shop, user_id: clerk, role: 'manager' }, 'Приглашает только владелец');
refused('ссылку делает посторонний', stranger, 'link', { shop_id: shop, role: 'manager' }, 'Приглашает только владелец');
refused('роль не указана', owner, 'invite', { shop_id: shop, user_id: clerk, role: 'boss' }, 'Выбери роль: менеджер или наблюдатель');
refused('владелец зовёт себя', owner, 'invite', { shop_id: shop, user_id: owner, role: 'manager' }, 'До 20 сотрудников; себя приглашать не нужно');
refused('человека нет', owner, 'invite', { shop_id: shop, user_id: '00000000-0000-4000-8000-000000000000', role: 'manager' }, 'Человек не найден. Проверь ссылку на профиль');
plan(owner, 'pro'); refused('тариф владельца без команды', owner, 'link', { shop_id: shop, role: 'manager' }, 'Нужен Business-доступ владельца магазина'); plan(owner);
check('старое действие team_invite работает по тем же правилам', social(owner, 'team_invite', { shop_id: shop, user_id: clerk, role: 'manager' }).ok && member(clerk) === 'pending manager - false');
check('приглашение видно человеку: и в новом кабинете, и в прежнем списке', desk(clerk).invites.length === 1 && social(clerk, 'team_invitations').data.length === 1);
check('до согласия магазин сотруднику не открыт', desk(clerk).shops.length === 0);
refused('посторонний принимает чужое приглашение', stranger, 'accept', { shop_id: shop, accept: true }, 'Приглашение больше не действует');

console.log('2. Отказ: 30 дней и «Не приглашать меня»');
check('человек отказался', team(clerk, 'accept', { shop_id: shop, accept: false }).ok && member(clerk) === 'declined manager - false');
const again = admin(`select to_char(decided_at + interval '30 days','DD.MM.YYYY') from hochu_social_private.team where shop_id=${q(shop)} and user_id=${q(clerk)}`);
admin(`update hochu_social_private.team set decided_at=decided_at-interval '1 day' where shop_id=${q(shop)} and user_id=${q(clerk)}`);
const nextDay = admin(`select to_char(decided_at + interval '30 days','DD.MM.YYYY') from hochu_social_private.team where shop_id=${q(shop)} and user_id=${q(clerk)}`);
refused('приглашение на следующий день', owner, 'invite', { shop_id: shop, user_id: clerk, role: 'manager' }, 'Человек отказался или вышел из команды. Позвать снова можно с ' + nextDay);
{ const before = snap(), r = social(owner, 'team_invite', { shop_id: shop, user_id: clerk, role: 'manager' }); check('и через прежнее действие сайта — тот же отказ', !r.ok && /^Человек отказался или вышел/.test(r.err) && snap() === before && again !== nextDay, r); }
admin(`update hochu_social_private.team set decided_at=now()-interval '31 days' where shop_id=${q(shop)} and user_id=${q(clerk)}`);
check('через 30 дней позвать можно', team(owner, 'invite', { shop_id: shop, user_id: clerk, role: 'viewer' }).ok && member(clerk) === 'pending viewer - false');
check('«Не приглашать меня» запоминается', team(clerk, 'accept', { shop_id: shop, accept: false, never: true }).ok && member(clerk) === 'declined viewer - true');
admin(`update hochu_social_private.team set decided_at=now()-interval '400 days' where shop_id=${q(shop)} and user_id=${q(clerk)}`);
refused('«Не приглашать меня» действует и через год', owner, 'invite', { shop_id: shop, user_id: clerk, role: 'viewer' }, 'Этот человек попросил не приглашать его в магазин');

console.log('3. Ссылка-приглашение');
const link = team(owner, 'link', { shop_id: shop, role: 'viewer' }).data;
check('в базе лежит только отпечаток ссылки', link.token.length === 64 && admin(`select count(*) from hochu_social_private.gimmi_team_links where token_hash=${q(link.token)}`) === '0' && admin(`select count(*) from hochu_social_private.gimmi_team_links where shop_id=${q(shop)}`) === '1');
const seen = team(clerk, 'link_view', { token: link.token }).data;
check('по ссылке видно магазин и роль, состав команды не виден', seen.name === 'Велосити' && seen.role === 'viewer' && !seen.member && Object.keys(seen).sort().join() === 'member,name,own,role,shop_id', seen);
const DEAD = 'Ссылка больше не действует. Попроси владельца магазина прислать новую';
refused('чужой код', clerk, 'link_accept', { token: 'x'.repeat(64) }, DEAD);
refused('владелец по своей ссылке', owner, 'link_accept', { token: link.token }, 'Это твой магазин: отправь ссылку сотруднику');
check('человек сам вступил по ссылке — прежний запрет приглашать снят его же решением', team(clerk, 'link_accept', { token: link.token }).ok && member(clerk) === 'active viewer - false' && notes(owner, 'Новый сотрудник в команде') === 1);
refused('ссылка второй раз', stranger, 'link_accept', { token: link.token }, DEAD);
const same = team(owner, 'link', { shop_id: shop, role: 'viewer' }).data;
refused('вступить второй раз', clerk, 'link_accept', { token: same.token }, 'Ты уже в этой команде');
admin(`update hochu_social_private.gimmi_team_links set expires_at=now()-interval '1 minute' where shop_id=${q(shop)}`);
refused('просроченная ссылка', stranger, 'link_accept', { token: same.token }, DEAD);
calm(); for (let i = 0; i < 20; i++) team(owner, 'link', { shop_id: shop, role: 'viewer' });
refused('двадцать первая действующая ссылка', owner, 'link', { shop_id: shop, role: 'viewer' }, 'У магазина уже 20 действующих ссылок. Отзови лишние или подожди неделю');
admin(`delete from hochu_social_private.gimmi_team_links where shop_id=${q(shop)}`);
{ const spare = team(owner, 'link', { shop_id: shop, role: 'viewer' }).data, crowd = Array.from({ length: 19 }, (_, i) => mkUser('crowd' + i));
  admin(`insert into hochu_social_private.team (shop_id,user_id,role,status) values ${crowd.map(u => `(${q(shop)},${q(u)},'viewer','active')`).join(',')}`);
  refused('двадцать первый в команде — по ссылке', second, 'link_accept', { token: spare.token }, 'В команде уже 20 человек');
  refused('двадцать первый в команде — по приглашению', owner, 'invite', { shop_id: shop, user_id: second, role: 'viewer' }, 'До 20 сотрудников; себя приглашать не нужно');
  admin(`delete from hochu_social_private.team where shop_id=${q(shop)} and user_id<>${q(clerk)}`);
  check('когда место есть, та же ссылка работает', team(second, 'link_accept', { token: spare.token }).ok && member(second) === 'active viewer - false'); }

console.log('4. Смена роли: понижение сразу, повышение — после согласия');
check('повышение: прежняя роль сохраняется', team(owner, 'invite', { shop_id: shop, user_id: clerk, role: 'manager' }).ok && member(clerk) === 'active viewer manager false' && desk(clerk).shops[0].role === 1 && desk(clerk).invites[0].change === true);
check('отказ от повышения оставляет в команде', team(clerk, 'accept', { shop_id: shop, accept: false }).ok && member(clerk) === 'active viewer - false');
check('согласие меняет роль', team(owner, 'invite', { shop_id: shop, user_id: clerk, role: 'manager' }).ok && team(clerk, 'accept', { shop_id: shop, accept: true }).ok && member(clerk) === 'active manager - false' && desk(clerk).shops[0].role === 2);

console.log('5. Выход из команды: сделки — владельцу, покупателю — уведомление');
const makeDeal = title => { calm();
  const wish = run(buyer, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(buyer)},${q(title)},'Нужен новый, с гарантией','Велосипеды','Пермь',70000) returning id`).out.split('\n')[0];
  const offer = run(owner, `insert into public.offers (request_id,seller_id,price,description) values (${q(wish)},${q(owner)},65000,'Новый, гарантия год') returning id`).out.split('\n')[0];
  run(buyer, `select public.stand_select_offer(${q(offer)}::uuid, 65000, 'Новый, гарантия год')`);
  return admin(`select id from public.deals where request_id=${q(wish)}`); };
const dealTeam = (who, action, data) => parse(run(who, `select public.gimi_deal_team_v120(${q(action)}, ${J(data)})`));
const assign = deal => dealTeam(owner, 'assign', { deal_id: deal, employee_id: clerk, tasks: ['chat', 'handout'] });
const holder = deal => admin(`select coalesce((select employee_id::text from gimi_v120_private.assignments where deal_id=${q(deal)} and ended_at is null),'владелец')`);
const first = makeDeal('Горный велосипед первый');
admin(`insert into hochu_social_private.tasks (shop_id,request_id,assignee_id) select ${q(shop)}, request_id, ${q(clerk)} from public.deals where id=${q(first)}`);
check('(посев) сделка у сотрудника, он её видит', assign(first).ok && holder(first) === clerk && dealTeam(clerk, 'get', { deal_id: first }).data?.role === 'employee', dealTeam(clerk, 'get', { deal_id: first }));
refused('владелец выходит из своей команды', owner, 'leave', { shop_id: shop }, 'Владелец не может выйти из своей команды: магазин останется без хозяина');
refused('выходит тот, кто не в команде', stranger, 'leave', { shop_id: shop }, 'Ты не в этой команде');
check('после отказов магазин и сделка на месте', holder(first) === clerk && admin(`select owner_id from hochu_growth_private.shops where id=${q(shop)}`) === owner);
check('сотрудник вышел', team(clerk, 'leave', { shop_id: shop }).ok && member(clerk) === 'declined manager - false');
const after = dealTeam(clerk, 'get', { deal_id: first });
check('доступа к сделке и магазину больше нет', !after.ok && desk(clerk).shops.length === 0 && !social(clerk, 'team_get', { shop_id: shop }).ok, after);
check('ответственный — владелец, заявка с сотрудника снята', holder(first) === 'владелец' && admin(`select count(*) from hochu_social_private.tasks where shop_id=${q(shop)} and assignee_id is not null`) === '0' && admin(`select status from public.deals where id=${q(first)}`) === 'selected');
check('владелец и покупатель уведомлены', notes(owner, 'Сотрудник вышел из команды') === 1 && notes(owner, 'Сделка вернулась к тебе') === 1 && notes(buyer, 'Твою сделку ведёт владелец магазина') === 1);
refused('позвать вышедшего на следующий день', owner, 'invite', { shop_id: shop, user_id: clerk, role: 'manager' }, 'Человек отказался или вышел из команды. Позвать снова можно с ' + admin(`select to_char(now()+interval '30 days','DD.MM.YYYY')`));
const back = team(owner, 'link', { shop_id: shop, role: 'manager' }).data; team(clerk, 'link_accept', { token: back.token });
const next = makeDeal('Горный велосипед второй');
check('(посев) вернулся по ссылке, снова ведёт сделку', assign(next).ok && holder(next) === clerk);
check('понижение действует сразу: сделка вернулась владельцу, человек остался наблюдателем и знает об этом', team(owner, 'invite', { shop_id: shop, user_id: clerk, role: 'viewer' }).ok && member(clerk) === 'active viewer - false' && holder(next) === 'владелец' && notes(clerk, 'Роль в команде изменена') === 1 && admin(`select body from public.notifications where recipient_id=${q(owner)} and title='Сделка вернулась к тебе' order by created_at desc limit 1`).includes('теперь наблюдатель'));
admin(`insert into public.hochu_suspensions (user_id,reason) values (${q(second)},'Стенд: ограничение') on conflict do nothing`);
refused('ограниченный аккаунт меняет команду', second, 'accept', { shop_id: shop, accept: true }, 'Аккаунт ограничен');
check('но выйти из команды ограниченный может', team(second, 'leave', { shop_id: shop }).ok && /^declined/.test(member(second)));
admin(`delete from public.hochu_suspensions where user_id=${q(second)}`);
check('сотруднику не видны отказы и приглашения других', social(clerk, 'team_get', { shop_id: shop }).data.length === 1 && social(owner, 'team_get', { shop_id: shop }).data.length === 2);

console.log('5а. Убрали из команды — человек узнаёт (аудит 119, п. 833)');
{
  const fired = mkUser('Убранный'), asked = mkUser('Позванный'), gone = mkUser('Ушедший');
  const said = u => { admin('select gimmi_outbox.drain(500)'); return admin(`select coalesce(string_agg(title || ' | ' || body, E'\\n' order by created_at, id), '') from public.notifications where recipient_id = ${q(u)} and (title ~ 'команд' or kind = 'invite')`).split('\n').filter(Boolean); };
  const enter = u => { team(owner, 'invite', { shop_id: shop, user_id: u, role: 'manager' }); said(u); team(u, 'accept', { shop_id: shop, accept: true }); };
  enter(fired); const had = said(fired).length;
  const name = admin(`select name from hochu_growth_private.shops where id = ${q(shop)}`);
  check('убрали: одна строка', social(owner, 'team_remove', { shop_id: shop, user_id: fired }).ok && said(fired).length === had + 1 && said(fired).at(-1) === `Ты больше не в команде магазина «${name}» | Сделки ведёт владелец. Переписка по ним осталась у него.`, said(fired));
  social(owner, 'team_remove', { shop_id: shop, user_id: fired });
  check('повтор второго сообщения не даёт', said(fired).length === had + 1);
  enter(gone); const was = said(gone).length;
  check('вышел сам — ни одной', team(gone, 'leave', { shop_id: shop }).ok && said(gone).length === was && !said(gone).some(x => /больше не в команде/.test(x)), said(gone));
  team(owner, 'invite', { shop_id: shop, user_id: asked, role: 'manager' });
  check('(посев) приглашение пришло', said(asked).length === 1, said(asked));
  check('отозвали до ответа — уведомление о приглашении убрано, нового нет', social(owner, 'team_remove', { shop_id: shop, user_id: asked }).ok && said(asked).length === 0, said(asked));
  team(owner, 'invite', { shop_id: shop, user_id: asked, role: 'manager' }); social(owner, 'team_remove', { shop_id: shop, user_id: asked });
  check('отозвали раньше, чем оно ушло, — тоже тишина', said(asked).length === 0, said(asked));
}

console.log('6. Витрина гостю (п. 612)');
const items = Array.from({ length: 130 }, (_, i) => `(${q(shop)},'S${i}','Товар ${String(i).padStart(3, '0')}','Велосипеды','Stels',${100 + i},1,'https://shop.example/${i}',true)`).join(',');
admin(`insert into hochu_growth_private.products (shop_id,sku,title,category,brand,price,stock,url,active) values ${items}`);
const slug = 'velo-' + Date.now().toString(36), store = who => social(who, 'public_store', { slug });
const chat = who => run(who, `select public.gimmi_store_chat(${q(slug)})`), chats = () => admin('select count(*) from public.hochu_direct_chats_v237');
check('витрины ещё нет — гостю пусто', store(null).data === null);
social(owner, 'storefront_save', { shop_id: shop, slug, about: 'Велосипеды и ремонт', color: '#526f5b', enabled: false });
check('закрытая витрина гостю не отдаётся', store(null).ok && store(null).data === null);
{ const before = chats(), r = chat(buyer); check('отказ: написать в закрытую витрину — «Витрина выключена», диалога нет', !r.ok && r.err === 'Витрина выключена' && chats() === before, r); }
social(owner, 'storefront_save', { shop_id: shop, slug, about: 'Велосипеды и ремонт', color: '#526f5b', enabled: true });
const open = store(null), text = JSON.stringify(open.data);
check('открытая витрина: гость видит название, город, описание и товары', open.data?.name === 'Велосити' && open.data.city === 'Пермь' && open.data.about === 'Велосипеды и ремонт' && open.data.items.length === 100 && open.data.own === false);
check('лишних полей нет: только витрина и карточки товаров', Object.keys(open.data).sort().join() === 'about,city,color,items,name,own,shop_id,url' && Object.keys(open.data.items[0]).sort().join() === 'brand,category,in_stock,price,title,url');
const people = [owner, clerk, second], mails = people.map(u => admin(`select email from auth.users where id=${q(u)}`)), names = people.map(u => admin(`select display_name from public.profiles where id=${q(u)}`));
check('людей, почты и имён сотрудников в ответе нет', ![...people, ...mails, ...names].some(x => text.includes(x)) && !/phone|email|owner|token|user_id/.test(text));
check('размер ответа ограничен: не больше 100 товаров из 130', text.length < 100 * 900 && open.data.items.length === 100, text.length);
check('владелец узнаёт свою витрину', store(owner).data.own === true && store(buyer).data.own === false);
console.log('6а. Витрина целиком (аудит 119, п. 835)');
{
  const part = (offset, more = {}) => social(null, 'public_store', { slug, offset, ...more }).data;
  const first = part(0), pages = [0, 40, 80, 120].map(o => part(o).items);
  check('настоящее число и порция в 40', first.total === 130 && first.found === 130 && first.items.length === 40 && Object.keys(first).sort().join() === 'about,city,color,found,items,name,own,shop_id,total,url', [first.total, first.items.length]);
  check('порции не повторяются и доходят до последнего товара', pages.map(x => x.length).join() === '40,40,40,10' && new Set(pages.flat().map(x => x.title)).size === 130 && pages[3].at(-1).title === 'Товар 129' && part(160).items.length === 0, pages.map(x => x.length));
  const found = part(0, { q: ' товар 12 ' });
  check('поиск по названию: регистр не важен, число найденного отдельно от общего', found.found === 10 && found.total === 130 && found.items.every(x => /^Товар 12/.test(x.title)), [found.found, found.total]);
  check('знаки поиска — просто знаки', part(0, { q: '%' }).found === 0 && part(0, { q: "'; --" }).found === 0 && part('1; drop').items.length === 40);
  admin(`update hochu_growth_private.products set stock = 0 where shop_id = ${q(shop)} and sku = 'S5'`);
  check('закончился товар — в число не входит', part(0).total === 129);
}
check('гость написать не может', /permission denied/.test(chat(null).err || ''));
{ const before = chats(), r = chat(owner); check('отказ: владелец пишет себе', !r.ok && r.err === 'Это твоя витрина: покупатели пишут тебе отсюда' && chats() === before, r); }
const talk = chat(buyer);
check('вошедший открывает переписку именно с владельцем магазина, повтор — та же', talk.ok && chat(buyer).out === talk.out && admin(`select count(*) from public.hochu_direct_chats_v237 where id=${q(talk.out)} and ${q(owner)} in (user_low,user_high) and ${q(buyer)} in (user_low,user_high)`) === '1', talk);
{ const other = social(clerk, 'storefront_save', { shop_id: shop, slug, about: '', color: '#526f5b', enabled: false }); check('сотрудник закрыть витрину не может', !other.ok && other.err === 'Настройки меняет владелец' && store(null).data !== null, other); }
admin(`update hochu_growth_private.shops set active=false where id=${q(shop)}`); check('магазин отключён — витрины нет', store(null).data === null); admin(`update hochu_growth_private.shops set active=true where id=${q(shop)}`);
admin(`update hochu_social_private.licenses set valid_until=now()-interval '1 day' where user_id=${q(owner)}`); check('тариф закончился — витрины нет', store(null).data === null); plan(owner);
social(owner, 'storefront_save', { shop_id: shop, slug, about: '', color: '#526f5b', enabled: false });
check('владелец закрыл витрину — гость её больше не видит', store(null).data === null);

console.log('7. Сводка кабинета (п. 504) и спрос гостю (п. 496)');
check('гость сводку не получает', /permission denied/.test(run(null, 'select public.gimmi_seller_desk()').err || ''));
const d = desk(owner);
check('владелец видит магазин, товары и команду; ключ — только начало', d.shops[0].products === 130 && d.shops[0].team === 1 && d.shops[0].role === 3 && !JSON.stringify(d).includes('token_hash'), d);
check('посторонний чужой магазин не видит', desk(stranger).shops.length === 0);
const helper = desk(clerk).shops[0];
check('сотрудник не видит начало ключа и число сотрудников', helper.role === 1 && !('token_prefix' in helper) && !('team' in helper), helper);
calm(); run(buyer, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(buyer)},'Детский велосипед','Нужен новый','Велосипеды','Пермь',9000)`);
const wishes = run(null, `select public.gimi_catalog_v138(${J({ seller: true, limit: 5 })})`);
check('гость-продавец видит открытые желания', wishes.ok && (JSON.parse(wishes.out).rows || JSON.parse(wishes.out).items || []).length > 0, wishes);
console.log('Аудит 116, п. 704. Ссылки-приглашения: список, отзыв и удалённый сотрудник');
{
  calm(); const lead = mkUser('lead'), gone = mkUser('gone'), fresh = mkUser('fresh'), S = (plan(lead), makeShop(lead, 'Лавка ссылок'));
  const at = () => admin(`select coalesce(string_agg(user_id||role||status, ';' order by user_id),'') || '#' || (select count(*) from hochu_social_private.gimmi_team_links where shop_id=${q(S)}) from hochu_social_private.team where shop_id=${q(S)}`);
  const no = (name, who, action, data, text) => { const before = at(), r = team(who, action, data); check(`отказ: ${name} — «${text}», в базе ничего не изменилось`, !r.ok && r.err === text && at() === before, r); };
  const role = who => admin(`select status||' '||role from hochu_social_private.team where shop_id=${q(S)} and user_id=${q(who)}`);
  const one = team(lead, 'link', { shop_id: S, role: 'manager' }).data, two = team(lead, 'link', { shop_id: S, role: 'manager' }).data;
  const list = team(lead, 'links', { shop_id: S }).data;
  check('владелец видит обе ссылки: роль и срок, самого кода в ответе нет', list.length === 2 && list.every(x => x.role === 'manager' && x.expires_at) && !JSON.stringify(list).includes(one.token) && !JSON.stringify(list).includes(two.token), list);
  check('вступил по первой', team(gone, 'link_accept', { token: one.token }).ok && role(gone) === 'active manager' && team(lead, 'links', { shop_id: S }).data.length === 1);
  no('список смотрит сотрудник', gone, 'links', { shop_id: S }, 'Ссылками управляет владелец магазина');
  no('отзывает сотрудник', gone, 'link_revoke', { shop_id: S, all: true }, 'Ссылками управляет владелец магазина');
  check('владелец удалил сотрудника (прежнее действие сайта)', social(lead, 'team_remove', { shop_id: S, user_id: gone }).ok && role(gone) === 'removed manager');
  no('удалённый по второй, старой ссылке', gone, 'link_accept', { token: two.token }, DEAD);
  no('…и её карточку он не видит', gone, 'link_view', { token: two.token }, DEAD);
  check('другому человеку та же ссылка служит', team(fresh, 'link_accept', { token: two.token }).ok && role(fresh) === 'active manager');
  const three = team(lead, 'link', { shop_id: S, role: 'viewer' }).data;
  check('ссылка, созданная после удаления, удалённого принимает', team(gone, 'link_accept', { token: three.token }).ok && role(gone) === 'active viewer');
  const a = team(lead, 'link', { shop_id: S, role: 'viewer' }).data, b = team(lead, 'link', { shop_id: S, role: 'manager' }).data, c = team(lead, 'link', { shop_id: S, role: 'viewer' }).data;
  const rest = team(lead, 'link_revoke', { shop_id: S, id: team(lead, 'links', { shop_id: S }).data.find(x => x.role === 'manager').id });
  check('отозвана одна, две остались', rest.ok && rest.data.length === 2 && rest.data.every(x => x.role === 'viewer'), rest);
  no('отозванная ссылка', stranger, 'link_accept', { token: b.token }, DEAD);
  check('неотозванная работает', team(stranger, 'link_accept', { token: a.token }).ok);
  check('«отозвать все»: ссылок нет', team(lead, 'link_revoke', { shop_id: S, all: true }).data.length === 0);
  no('последняя тоже не действует', buyer, 'link_accept', { token: c.token }, DEAD);
  const other = team(owner, 'link', { shop_id: shop, role: 'viewer' }).data;
  team(lead, 'link_revoke', { shop_id: S, id: admin(`select token_hash from hochu_social_private.gimmi_team_links where shop_id=${q(shop)} limit 1`) });
  check('чужую ссылку своим магазином не отозвать', team(mkUser('peek'), 'link_view', { token: other.token }).ok);
  admin(`delete from hochu_social_private.gimmi_team_links where shop_id=${q(shop)}`);
}

console.log('Аудит 116, п. 709. Чёрный список и одно уведомление на приглашение');
{
  calm(); const lead = mkUser('lead2'), man = mkUser('man'), S = (plan(lead), makeShop(lead, 'Лавка приглашений'));
  const bell = () => (admin('select gimmi_outbox.drain()'), notes(man, 'Приглашение в команду')), text = () => admin(`select string_agg(body, '|') from public.notifications where recipient_id=${q(man)} and title='Приглашение в команду'`);
  const call = role => team(lead, 'invite', { shop_id: S, user_id: man, role }), at = () => admin(`select coalesce(string_agg(t::text, ';'),'') from hochu_social_private.team t where shop_id=${q(S)}`);
  const block = (a, b) => admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(a)}, ${q(b)})`), free = () => admin(`delete from hochu_workspace_private.blocks where ${q(man)} in (owner_id, other_id)`);
  const NO = 'Пригласить этого человека нельзя';
  for (const [who, a, b] of [['человек заблокировал владельца', man, lead], ['владелец заблокировал человека', lead, man]]) {
    block(a, b); let bad = null; for (let i = 0; i < 5; i++) { const r = call('manager'); if (r.ok || r.err !== NO) bad = r; }
    check(`отказ: ${who} — «${NO}», записей и уведомлений нет`, !bad && at() === '' && bell() === 0, bad); free();
  }
  const five = Array.from({ length: 5 }, () => call('manager'));
  check('без блокировки: первое — приглашение, остальные четыре — «уже», уведомление одно', five[0].data?.status === 'pending' && !five[0].data.already && five.slice(1).every(r => r.data?.already === true) && bell() === 1, [five, bell()]);
  check('та же просьба с другой ролью: приглашение исправлено, второго уведомления нет', call('viewer').ok && /viewer,pending/.test(at()) && bell() === 1 && /роль — наблюдатель/.test(text()), [at(), text()]);
  social(lead, 'team_remove', { shop_id: S, user_id: man });
  check('отменил и позвал снова: уведомление по-прежнему одно', call('viewer').ok && !call('viewer').data?.never && bell() === 1, text());
  check('принял', team(man, 'accept', { shop_id: S, accept: true }).ok);
  block(man, lead);
  check('роль того, кто уже в команде, чёрный список не держит', call('manager').ok && call('manager').data?.already === true && /viewer,active/.test(at()) && team(man, 'accept', { shop_id: S, accept: true }).ok && call('viewer').ok && /viewer,active/.test(at()), at());
}

console.log(`Команда и витрина: ${passed} пройдено, ${failed} не пройдено`);
process.exit(failed ? 1 : 0);
