// Серверные проверки v120 (ответственный сотрудник магазина по сделке) на закрытом стенде: копия структуры рабочей базы без данных пользователей.
// Запуск: STAND_DB=gimi_v120 node supabase/tests/deal_team_v120_test.mjs
// Роли: гость, покупатель, владелец магазина, ответственный сотрудник, неназначенный сотрудник, менеджер с правом назначать,
// наблюдатель, приглашённый без принятия, удалённый сотрудник, посторонний, частный продавец без команды.
import { execFile, execFileSync } from 'node:child_process';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_v120' };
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
const user = name => { const id = admin(`insert into auth.users (email) values (${q('v120-' + name + '-' + stamp + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do update set display_name = excluded.display_name`); return id; };
const api = (uid, action, data = {}) => run(uid, `select public.gimi_deal_team_v120(${q(action)}, ${J(data)})`);
const apiSql = (action, data = {}) => `select public.gimi_deal_team_v120(${q(action)}, ${J(data)})`;
const social = (uid, action, data = {}) => run(uid, `select public.hochu_social_v27(${q(action)}, ${J(data)})`);
const flow = (uid, action, data = {}) => run(uid, `select public.hochu_workspace_v25(${q(action)}, ${J(data)})`);
const wish = (uid, title) => { calm(); return run(uid, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(uid)}, ${q(title)}, 'Нужен новый, с гарантией и чеком', ${q('Техника v120 ' + stamp)}, 'Екатеринбург', 70000) returning to_jsonb(id)`); };
const offer = (uid, request, text = 'Новый, гарантия год, самовывоз из магазина') => run(uid, `insert into public.offers (request_id, seller_id, price, description) values (${q(request)}, ${q(uid)}, 65000, ${q(text)}) returning to_jsonb(id)`);
const choose = (uid, offerId, text = 'Новый, гарантия год, самовывоз из магазина') => run(uid, `select to_jsonb(public.gimi_select_offer_v58(${q(offerId)}::uuid, 65000, ${q(text)})::text)`);
const dealOf = request => admin(`select id from public.deals where request_id = ${q(request)}`);
const makeDeal = (buyerId, sellerId, title) => { const w = wish(buyerId, title), o = offer(sellerId, w); const s = choose(buyerId, o); const d = dealOf(w); if (!d) throw Error('сделка не создана: ' + JSON.stringify([w, o, s])); return { wish: w, offer: o, deal: d }; };
const notes = (uid, title) => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(uid)} and title = ${q(title)}`));
const unread = (uid, title) => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(uid)} and title = ${q(title)} and read_at is null`));
const license = (uid, until = "now() + interval '30 days'") => admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(uid)}, 'business', ${until}, 'Проверка командных функций на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
const shop = (uid, name) => admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(uid)}, ${q(name)}, ${q('https://example.test/' + stamp)}, 'Екатеринбург') returning id`);
const stage = deal => admin(`select stage || '|' || revision from hochu_workspace_private.flow where deal_id = ${q(deal)}`);
const rev = deal => Number(admin(`select revision from hochu_workspace_private.flow where deal_id = ${q(deal)}`));
const denied = r => /Назначение снято|недоступн|не назначена|Нет доступа|permission denied|может владелец|Войди/.test(r?.error || '');

const [buyer, buyer2, owner, m1, m2, lead, viewer, pending, stranger, solo] = ['buyer', 'buyer2', 'owner', 'm1', 'm2', 'lead', 'viewer', 'pending', 'stranger', 'solo'].map(user);

(async () => {
  // ───────────────────────── 1. Без команды всё по-прежнему ─────────────────────────
  section('1. Частный продавец без команды');
  const P = makeDeal(buyer, solo, 'Сделка частного продавца');
  check('гость не может вызвать функцию', /permission denied|Войди/.test(api(null, 'get', { deal_id: P.deal }).error || ''));
  const soloState = api(solo, 'get', { deal_id: P.deal });
  check('частный продавец видит сделку без командных функций', soloState.role === 'owner' && soloState.team_available === false && soloState.can_manage === false && soloState.assignment === null && soloState.candidates === null, soloState);
  check('у покупателя в такой сделке блока ответственного нет', (s => s.role === 'buyer' && s.assignment === null && s.history.length === 0)(api(buyer, 'get', { deal_id: P.deal })));
  check('частный продавец не может назначить ответственного', /может владелец магазина с командой/.test(api(solo, 'assign', { deal_id: P.deal, employee_id: m1, tasks: ['chat'] }).error || ''));
  check('этапы сделки частного продавца работают как раньше', (() => { flow(buyer, 'deal_step', { deal_id: P.deal, step: 'agree', revision: rev(P.deal) }); const r = flow(solo, 'deal_step', { deal_id: P.deal, step: 'agree', revision: rev(P.deal) }); return r.stage === 'agreed'; })());
  check('посторонний не получает данные сделки', /Сделка недоступна/.test(api(stranger, 'get', { deal_id: P.deal }).error || '') && /Сделка недоступна/.test(api(stranger, 'get', { deal_id: '00000000-0000-0000-0000-000000000000' }).error || ''));

  // ───────────────────────── 2. Команда магазина ─────────────────────────
  section('2. Команда: приглашение принимает сам приглашённый');
  license(owner); const S = shop(owner, 'Магазин Проверка');
  for (const [uid, role] of [[m1, 'manager'], [m2, 'manager'], [lead, 'manager'], [viewer, 'viewer'], [pending, 'manager']]) social(owner, 'team_invite', { shop_id: S, user_id: uid, role });
  for (const uid of [m1, m2, lead, viewer]) social(uid, 'team_accept', { shop_id: S, accept: true });
  check('владелец не может принять приглашение за сотрудника', (() => { social(owner, 'team_accept', { shop_id: S, accept: true }); return admin(`select status from hochu_social_private.team where shop_id = ${q(S)} and user_id = ${q(pending)}`) === 'pending'; })());
  const A = makeDeal(buyer, owner, 'Ноутбук для работы'), B = makeDeal(buyer2, owner, 'Монитор 27 дюймов');
  const s0 = api(owner, 'get', { deal_id: A.deal });
  check('владелец магазина видит управление назначением и кандидатов', s0.role === 'owner' && s0.can_manage === true && s0.team_available === true && s0.assignment === null, s0);
  check('кандидаты — только принявшие приглашение менеджеры', (ids => ids.length === 3 && [m1, m2, lead].every(x => ids.includes(x)) && !ids.includes(viewer) && !ids.includes(pending))(s0.candidates.map(c => c.user_id)), s0.candidates);

  // ───────────────────────── 3. Назначение ─────────────────────────
  section('3. Назначение, повтор, одновременные действия');
  check('не принявшего приглашение назначить нельзя', /приглашение в команду должно быть принято/.test(api(owner, 'assign', { deal_id: A.deal, employee_id: pending, tasks: ['chat'] }).error || ''));
  check('наблюдателя назначить нельзя', /действующего менеджера/.test(api(owner, 'assign', { deal_id: A.deal, employee_id: viewer, tasks: [] }).error || ''));
  check('постороннего назначить нельзя', /действующего менеджера/.test(api(owner, 'assign', { deal_id: A.deal, employee_id: stranger, tasks: [] }).error || ''));
  check('покупателя этой сделки назначить нельзя', (() => { social(owner, 'team_invite', { shop_id: S, user_id: buyer, role: 'manager' }); social(buyer, 'team_accept', { shop_id: S, accept: true }); const r = api(owner, 'assign', { deal_id: A.deal, employee_id: buyer, tasks: ['chat'] }); social(owner, 'team_remove', { shop_id: S, user_id: buyer }); return /действующего менеджера/.test(r.error || ''); })());
  check('неизвестная задача отклоняется', /Проверь задачи/.test(api(owner, 'assign', { deal_id: A.deal, employee_id: m1, tasks: ['refund'] }).error || '') && /Проверь задачи/.test(api(owner, 'assign', { deal_id: A.deal, employee_id: m1, tasks: 'chat' }).error || ''));
  check('сотрудник, посторонний и покупатель не могут назначать', [m1, stranger, buyer, viewer].every(u => /может владелец магазина с командой/.test(api(u, 'assign', { deal_id: A.deal, employee_id: m1, tasks: ['chat'] }).error || '')));
  const a1 = api(owner, 'assign', { deal_id: A.deal, employee_id: m1, tasks: ['handout', 'chat', 'chat'], expected: 0 });
  check('владелец назначил сотрудника с задачами «переписка» и «выдача»', a1.changed === true && a1.assignment?.employee_id === m1 && JSON.stringify(a1.assignment.tasks) === '["chat","handout"]' && a1.assignment.active === true, a1);
  check('сотрудник получил одно уведомление о назначении', notes(m1, 'Тебе назначена сделка') === 1 && /переписка, выдача заказа/.test(admin(`select body from public.notifications where recipient_id = ${q(m1)} and title = 'Тебе назначена сделка'`)));
  check('уведомление сотруднику ведёт к сделке (в нём есть предложение и желание)', admin(`select (offer_id = ${q(A.offer)})::text || (request_id = ${q(A.wish)})::text from public.notifications where recipient_id = ${q(m1)} and title = 'Тебе назначена сделка'`) === 'truetrue');
  const again = api(owner, 'assign', { deal_id: A.deal, employee_id: m1, tasks: ['chat', 'handout'] });
  check('повтор того же назначения ничего не меняет и не шлёт второе уведомление', again.changed === false && notes(m1, 'Тебе назначена сделка') === 1 && Number(admin(`select count(*) from gimi_v120_private.history where deal_id = ${q(A.deal)}`)) === 1, again);
  check('назначение с устаревшим состоянием отклоняется', /Назначение уже изменено/.test(api(owner, 'assign', { deal_id: A.deal, employee_id: m2, tasks: [], expected: 0 }).error || ''));
  const race = await together([[owner, apiSql('assign', { deal_id: B.deal, employee_id: m1, tasks: ['prepare'], expected: 0 })], [owner, apiSql('assign', { deal_id: B.deal, employee_id: m2, tasks: ['prepare'], expected: 0 })]]);
  check('два одновременных назначения: действует одно, второе получает понятный отказ', race.filter(r => r.changed === true).length === 1 && race.filter(r => /Назначение уже изменено/.test(r.error || '')).length === 1 && admin(`select count(*) from gimi_v120_private.assignments where deal_id = ${q(B.deal)} and ended_at is null`) === '1', race);
  check('повтор уже выполненного назначения после потери ответа (клиент прислал прежнее состояние) — тихий успех без дублей', (r => r.changed === false && r.assignment?.employee_id === m1)(api(owner, 'assign', { deal_id: A.deal, employee_id: m1, tasks: ['chat', 'handout'], expected: 0 })) && Number(admin(`select count(*) from public.notifications where recipient_id = ${q(m1)} and title = 'Тебе назначена сделка' and offer_id = ${q(A.offer)}`)) === 1 && Number(admin(`select count(*) from gimi_v120_private.history where deal_id = ${q(A.deal)}`)) === 1);
  const bId = Number(admin(`select id from gimi_v120_private.assignments where deal_id = ${q(B.deal)} and ended_at is null`));
  check('снятие с устаревшим состоянием отклоняется, пока ответственный другой', /Назначение уже изменено/.test(api(owner, 'unassign', { deal_id: B.deal, expected: bId + 1000 }).error || ''));
  check('снятие ответственного', api(owner, 'unassign', { deal_id: B.deal, expected: bId }).changed === true);
  check('повтор снятия после потери ответа — тихий успех, второй записи в истории нет', api(owner, 'unassign', { deal_id: B.deal, expected: bId }).changed === false && Number(admin(`select count(*) from gimi_v120_private.history where deal_id = ${q(B.deal)} and kind = 'removed'`)) === 1);

  // ───────────────────────── 4. Что видит покупатель ─────────────────────────
  section('4. Покупатель: «Ваш заказ ведёт …»');
  const bView = api(buyer, 'get', { deal_id: A.deal });
  check('покупатель видит имя, роль, магазин и задачи ответственного', bView.role === 'buyer' && bView.assignment?.name === 'Тест m1' && bView.assignment.role_title === 'менеджер магазина' && bView.assignment.shop_name === 'Магазин Проверка' && JSON.stringify(bView.assignment.tasks) === '["chat","handout"]', bView);
  check('покупателю не передаются идентификатор сотрудника, кандидаты и имя назначившего', !('employee_id' in bView.assignment) && bView.candidates === null && bView.can_manage === false && bView.history.every(h => !('actor_name' in h)), bView);
  check('в истории назначение с временем и ролью автора', bView.history.length === 1 && bView.history[0].kind === 'assigned' && bView.history[0].actor_role === 'owner' && !!bView.history[0].at && bView.history[0].name === 'Тест m1', bView.history);
  check('рабочее имя: ссылки, почта и телефоны отклоняются', ['https://x.ru', 'anna@mail.ru', 'Анна 89221234567', 'А'].every(n => /Рабочее имя/.test(api(owner, 'member', { shop_id: S, user_id: m1, work_name: n }).error || '')));
  const wn = api(owner, 'member', { shop_id: S, user_id: m1, work_name: '  Анна   К. ' });
  check('владелец задал рабочее имя — покупатель видит его', wn.work_name === 'Анна К.' && api(buyer, 'get', { deal_id: A.deal }).assignment.name === 'Анна К.', wn);
  check('сотрудник может изменить своё рабочее имя, но не чужое и не своё право назначать', api(m1, 'member', { shop_id: S, work_name: 'Анна' }).work_name === 'Анна' && /не найден/.test(api(m1, 'member', { shop_id: S, user_id: m2, work_name: 'Пётр' }).error || '') && /только владелец/.test(api(m1, 'member', { shop_id: S, can_assign: true }).error || '') && admin(`select can_assign from gimi_v120_private.member_settings where shop_id = ${q(S)} and user_id = ${q(m1)}`) === 'f');
  check('посторонний не может менять настройки команды', /не найден/.test(api(stranger, 'member', { shop_id: S, user_id: m1, work_name: 'Взлом' }).error || ''));

  // ───────────────────────── 5. Доступ сотрудника ─────────────────────────
  section('5. Сотрудник: свои задачи и только своя сделка');
  const mine = api(m1, 'my');
  check('сотрудник видит назначенную сделку в своих задачах', mine.items.length === 1 && mine.items[0].deal_id === A.deal && mine.items[0].title === 'Ноутбук для работы' && mine.can_board === false, mine);
  const view = api(m1, 'view', { deal_id: A.deal });
  check('карточка сделки для сотрудника: товар, количество, условия, этап, имя покупателя', view.title === 'Ноутбук для работы' && view.quantity === 1 && Number(view.price) === 65000 && view.stage === 'selected' && view.buyer_name === 'Тест buyer' && JSON.stringify(view.steps) === '[]', view);
  check('в карточке нет контактов и идентификатора покупателя', !/buyer_id|phone|email|@test\.local/.test(JSON.stringify(view)), Object.keys(view));
  check('неназначенный сотрудник, наблюдатель и посторонний карточку не получают', [m2, viewer, stranger, lead].every(u => denied(api(u, 'view', { deal_id: A.deal }))));
  check('назначенный сотрудник не видит другую сделку магазина', denied(api(m1, 'view', { deal_id: B.deal })) && denied(api(m1, 'chat_list', { deal_id: B.deal })) && /Сделка недоступна/.test(api(m1, 'get', { deal_id: B.deal }).error || ''));
  check('у неназначенных задач нет', api(m2, 'my').items.length === 0 && api(stranger, 'my').items.length === 0);
  check('сотрудник не получает доступа к таблицам напрямую: чужие сообщения, сделки и назначения не читаются', run(m1, `select to_jsonb(count(*)) from public.messages where offer_id = ${q(A.offer)}`) === 0 && run(m1, `select to_jsonb(count(*)) from public.deals where id = ${q(A.deal)}`) === 0 && /permission denied/.test(run(m1, 'select to_jsonb(count(*)) from gimi_v120_private.assignments').error || ''));

  // ───────────────────────── 6. Переписка ─────────────────────────
  section('6. Переписка от имени магазина');
  calm();
  run(buyer, `insert into public.messages (offer_id, sender_id, body) values (${q(A.offer)}, ${q(buyer)}, 'Здравствуйте! Когда можно забрать?') returning to_jsonb(id)`);
  run(owner, `insert into public.messages (offer_id, sender_id, body) values (${q(A.offer)}, ${q(owner)}, 'Добрый день! Уточним и напишем.') returning to_jsonb(id)`);
  check('ответственный за переписку получил уведомление о сообщении покупателя', notes(m1, 'Новое сообщение по сделке') === 1);
  run(buyer, `insert into public.messages (offer_id, sender_id, body) values (${q(A.offer)}, ${q(buyer)}, 'И есть ли чехол в комплекте?') returning to_jsonb(id)`);
  check('пока уведомление не прочитано, новые сообщения его обновляют, а не множат', notes(m1, 'Новое сообщение по сделке') === 1);
  const list = api(m1, 'chat_list', { deal_id: A.deal });
  check('сотрудник читает диалог сделки: стороны и авторы подписаны', list.messages.length === 3 && list.messages[0].side === 'buyer' && list.messages[0].author === null && list.messages[1].side === 'store' && list.messages[1].author === 'Владелец магазина' && list.messages.every(m => m.mine === false), list);
  const cid = '11111111-2222-4333-8444-' + String(Date.now()).slice(-12).padStart(12, '0');
  const buyerNotes0 = notes(buyer, 'Новое сообщение');
  const sent = api(m1, 'chat_send', { deal_id: A.deal, body: '  Забрать можно завтра с 10 до 19.  ', client_id: cid });
  check('сотрудник отправил сообщение; настоящий автор сохранён', !!sent.message_id && sent.duplicate === false && admin(`select sender_id || '|' || body from public.messages where id = ${q(sent.message_id)}`) === `${m1}|Забрать можно завтра с 10 до 19.`, sent);
  check('покупатель получил обычное уведомление о сообщении продавца', notes(buyer, 'Новое сообщение') === buyerNotes0 + 1);
  const dup = api(m1, 'chat_send', { deal_id: A.deal, body: 'Забрать можно завтра с 10 до 19.', client_id: cid });
  check('повторная отправка того же сообщения не создаёт второе и не шлёт уведомление', dup.duplicate === true && dup.message_id === sent.message_id && admin(`select count(*) from public.messages where offer_id = ${q(A.offer)}`) === '4' && notes(buyer, 'Новое сообщение') === buyerNotes0 + 1, dup);
  check('пустое и слишком длинное сообщение отклоняются', /от 1 до 2000/.test(api(m1, 'chat_send', { deal_id: A.deal, body: '   ', client_id: cid.replace(/^1/, '2') }).error || '') && /от 1 до 2000/.test(api(m1, 'chat_send', { deal_id: A.deal, body: 'я'.repeat(2001), client_id: cid.replace(/^1/, '3') }).error || '') && /метки сообщения/.test(api(m1, 'chat_send', { deal_id: A.deal, body: 'Без метки' }).error || ''));
  check('покупатель видит сообщение сотрудника в своём диалоге', run(buyer, `select to_jsonb(count(*)) from public.messages where offer_id = ${q(A.offer)} and sender_id = ${q(m1)}`) === 1 && run(owner, `select to_jsonb(count(*)) from public.messages where offer_id = ${q(A.offer)} and sender_id = ${q(m1)}`) === 1);
  const authors = api(buyer, 'authors', { offer_id: A.offer });
  check('покупателю и владельцу показано, какой сотрудник писал от имени магазина', authors.authors.length === 1 && authors.authors[0].user_id === m1 && authors.authors[0].name === 'Анна' && api(owner, 'authors', { offer_id: A.offer }).authors[0].name === 'Анна', authors);
  check('посторонний и неназначенный сотрудник не узнают авторов диалога', [stranger, m2].every(u => /Диалог недоступен/.test(api(u, 'authors', { offer_id: A.offer }).error || '')));
  check('чужое сообщение отправить от имени магазина нельзя: неназначенные и посторонние получают отказ', [m2, viewer, stranger, buyer].every(u => denied(api(u, 'chat_send', { deal_id: A.deal, body: 'Чужое', client_id: cid.replace(/^1/, '4') }))) && admin(`select count(*) from public.messages where offer_id = ${q(A.offer)}`) === '4');
  check('сотрудник не может написать в диалог напрямую в обход функции', /row-level security|permission denied|violates/.test(run(m1, `insert into public.messages (offer_id, sender_id, body) values (${q(A.offer)}, ${q(m1)}, 'В обход') returning to_jsonb(id)`).error || ''));
  api(owner, 'assign', { deal_id: B.deal, employee_id: m2, tasks: ['prepare'] });
  check('сотрудник без задачи «переписка» диалог не читает и не пишет', /Переписка по этой сделке тебе не назначена/.test(api(m2, 'chat_list', { deal_id: B.deal }).error || '') && /Переписка по этой сделке тебе не назначена/.test(api(m2, 'chat_send', { deal_id: B.deal, body: 'Нельзя', client_id: cid.replace(/^1/, '5') }).error || ''));
  admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(buyer)}, ${q(owner)})`);
  check('если покупатель ограничил общение с магазином, сотрудник тоже не пишет', /ограничена|ограничено/.test(api(m1, 'chat_send', { deal_id: A.deal, body: 'После блокировки', client_id: cid.replace(/^1/, '6') }).error || '') && admin(`select count(*) from public.messages where offer_id = ${q(A.offer)}`) === '4');
  admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(buyer)}`);

  // ───────────────────────── 7. Этапы ─────────────────────────
  section('7. Подготовка и выдача: только назначенные действия');
  for (const step of ['agree', 'cancel', 'received', 'complete', 'refund']) check(`действие «${step}» сотруднику недоступно`, /сотруднику недоступно/.test(api(m1, 'step', { deal_id: A.deal, step, revision: rev(A.deal), reason: 'Причина отмены сделки' }).error || '') && stage(A.deal).startsWith('selected|'));
  check('до согласования условий выдать заказ нельзя', /недоступен на текущем этапе/.test(api(m1, 'step', { deal_id: A.deal, step: 'shipped', revision: rev(A.deal) }).error || ''));
  flow(buyer, 'deal_step', { deal_id: A.deal, step: 'agree', revision: rev(A.deal) }); flow(owner, 'deal_step', { deal_id: A.deal, step: 'agree', revision: rev(A.deal) });
  check('условия согласуют только покупатель и владелец', stage(A.deal).startsWith('agreed|'), stage(A.deal));
  check('сотруднику с задачей «выдача» отметка «готов к передаче» не назначена', /Эта задача тебе не назначена/.test(api(m1, 'step', { deal_id: A.deal, step: 'ready', revision: rev(A.deal) }).error || ''));
  check('карточка подсказывает доступное действие', JSON.stringify(api(m1, 'view', { deal_id: A.deal }).steps) === '["shipped"]');
  check('устаревшая версия этапа отклоняется', /Этап изменился/.test(api(m1, 'step', { deal_id: A.deal, step: 'shipped', revision: rev(A.deal) - 1 }).error || '') && stage(A.deal).startsWith('agreed|'));
  const r0 = rev(A.deal), bn0 = notes(buyer, 'Магазин отметил передачу заказа');
  const two = await together([[m1, apiSql('step', { deal_id: A.deal, step: 'shipped', revision: r0 })], [m1, apiSql('step', { deal_id: A.deal, step: 'shipped', revision: r0 })]]);
  check('двойное нажатие «передан»: этап меняется один раз', two.filter(r => r.stage === 'shipped').length === 1 && two.filter(r => /Этап изменился|недоступен на текущем/.test(r.error || '')).length === 1 && stage(A.deal) === `shipped|${r0 + 1}` && notes(buyer, 'Магазин отметил передачу заказа') === bn0 + 1, two);
  check('в истории сделки отметка сделана стороной магазина, автор — сам сотрудник', admin(`select actor_id || '|' || stage from hochu_workspace_private.events where deal_id = ${q(A.deal)} order by id desc limit 1`) === `${m1}|shipped` && (e => e.stage === 'shipped' && e.actor === 'seller')(flow(buyer, 'deal_get', { deal_id: A.deal }).events.slice(-1)[0]));
  check('владелец получил уведомление об отметке сотрудника', notes(owner, 'Сотрудник обновил этап сделки') === 1 && /Анна: заказ передан или отправлен/.test(admin(`select body from public.notifications where recipient_id = ${q(owner)} and title = 'Сотрудник обновил этап сделки'`)));
  check('подтвердить получение за покупателя сотрудник и владелец не могут', /сотруднику недоступно/.test(api(m1, 'step', { deal_id: A.deal, step: 'received', revision: rev(A.deal) }).error || '') && /недоступен твоей роли/.test(flow(owner, 'deal_step', { deal_id: A.deal, step: 'received', revision: rev(A.deal) }).error || '') && stage(A.deal).startsWith('shipped|'));
  flow(buyer2, 'deal_step', { deal_id: B.deal, step: 'agree', revision: rev(B.deal) }); flow(owner, 'deal_step', { deal_id: B.deal, step: 'agree', revision: rev(B.deal) });
  check('сотрудник с задачей «подготовка» отмечает «готов к передаче», но не «передан»', api(m2, 'step', { deal_id: B.deal, step: 'ready', revision: rev(B.deal) }).stage === 'ready' && /Эта задача тебе не назначена/.test(api(m2, 'step', { deal_id: B.deal, step: 'shipped', revision: rev(B.deal) }).error || '') && stage(B.deal).startsWith('ready|'));
  check('отметки сотрудников записаны в историю назначений', admin(`select string_agg(kind, ',' order by id) from gimi_v120_private.history where deal_id = ${q(B.deal)} and kind in ('prepared', 'handed')`) === 'prepared' && !!api(owner, 'get', { deal_id: B.deal }).assignment.prepared_at);

  // ───────────────────────── 8. Замена и снятие ─────────────────────────
  section('8. Замена ответственного: доступ прежнего прекращается сразу');
  const off0 = notes(m1, 'Назначение по сделке снято');
  const rep = api(owner, 'assign', { deal_id: A.deal, employee_id: m2, tasks: ['chat'], expected: a1.assignment.id });
  check('владелец заменил ответственного', rep.changed === true && rep.assignment.employee_id === m2 && admin(`select end_reason from gimi_v120_private.assignments where id = ${a1.assignment.id}`) === 'replaced', rep);
  check('прежний сотрудник получил уведомление и потерял доступ: карточка, диалог, отправка, этапы', notes(m1, 'Назначение по сделке снято') === off0 + 1 && [api(m1, 'view', { deal_id: A.deal }), api(m1, 'chat_list', { deal_id: A.deal }), api(m1, 'chat_send', { deal_id: A.deal, body: 'После снятия', client_id: cid.replace(/^1/, '7') }), api(m1, 'step', { deal_id: A.deal, step: 'shipped', revision: rev(A.deal) }), api(m1, 'authors', { offer_id: A.offer })].every(r => denied(r) || /Диалог недоступен/.test(r.error || '')) && api(m1, 'my').items.length === 0);
  check('сообщение прежнего сотрудника осталось в диалоге с его подписью', api(buyer, 'authors', { offer_id: A.offer }).authors.some(x => x.user_id === m1 && x.name === 'Анна'));
  const hist = api(owner, 'get', { deal_id: A.deal }).history;
  check('замена видна в истории: кто был, кто стал, когда и кто назначил', hist.length >= 3 && (h => h.kind === 'replaced' && h.previous_name === 'Анна' && h.name === 'Тест m2' && h.actor_role === 'owner' && h.actor_name === 'Владелец магазина' && !!h.at)(hist.find(h => h.kind === 'replaced')), hist);
  check('покупатель видит нового ответственного и замену в истории', (s => s.assignment.name === 'Тест m2' && s.history.some(h => h.kind === 'replaced' && h.previous_name === 'Анна'))(api(buyer, 'get', { deal_id: A.deal })));
  const tasksOnly = api(owner, 'assign', { deal_id: A.deal, employee_id: m2, tasks: ['chat', 'prepare'] });
  check('изменение задач того же сотрудника — отдельная запись, без повторного «назначена»', tasksOnly.changed === true && notes(m2, 'Назначение по сделке изменено') === 1 && tasksOnly.history.slice(-1)[0].kind === 'tasks', tasksOnly.history);
  const off2 = notes(m2, 'Назначение по сделке снято');
  const un = api(owner, 'unassign', { deal_id: A.deal });
  check('снятие ответственного: доступ закрыт, покупатель блока не видит', un.changed === true && un.assignment === null && denied(api(m2, 'view', { deal_id: A.deal })) && api(buyer, 'get', { deal_id: A.deal }).assignment === null && notes(m2, 'Назначение по сделке снято') === off2 + 1, un);
  check('повторное снятие ничего не меняет', api(owner, 'unassign', { deal_id: A.deal }).changed === false && notes(m2, 'Назначение по сделке снято') === off2 + 1);
  check('после снятия владелец ведёт сделку сам: переписка и этапы работают как раньше', !run(owner, `insert into public.messages (offer_id, sender_id, body) values (${q(A.offer)}, ${q(owner)}, 'Пишу сам') returning to_jsonb(id)`)?.error && flow(owner, 'deal_get', { deal_id: A.deal }).stage === 'shipped');

  // ───────────────────────── 9. Менеджер с правом назначать ─────────────────────────
  section('9. Право назначать ответственных');
  check('менеджер без права не видит сделки магазина и не назначает', /Нет доступа к назначениям/.test(api(lead, 'board', { shop_id: S }).error || '') && /может владелец магазина с командой/.test(api(lead, 'assign', { deal_id: A.deal, employee_id: m1, tasks: [] }).error || ''));
  check('право выдаёт только владелец', api(owner, 'member', { shop_id: S, user_id: lead, can_assign: true }).can_assign === true && /только владелец/.test(api(lead, 'member', { shop_id: S, user_id: lead, can_assign: true }).error || ''));
  const board = api(lead, 'board', { shop_id: S });
  check('менеджер с правом видит активные сделки магазина и действующих участников', board.deals.length === 2 && board.deals.every(x => ['Ноутбук для работы', 'Монитор 27 дюймов'].includes(x.title)) && board.team.every(t => t.status === 'active') && !JSON.stringify(board).includes(buyer), board);
  check('в списке сделок нет цен, контактов и переписки', !/price|phone|email|body|description/.test(JSON.stringify(board.deals)));
  const byLead = api(lead, 'assign', { deal_id: A.deal, employee_id: m1, tasks: ['handout'] });
  check('менеджер с правом назначил ответственного; владелец получил уведомление; в истории автор — менеджер', byLead.changed === true && byLead.role === 'manager' && notes(owner, 'Назначен ответственный по сделке') === 1 && (h => h.actor_role === 'manager' && h.actor_name === 'Тест lead')(byLead.history.slice(-1)[0]), byLead.history);
  check('право назначать не даёт переписки, этапов и карточки сделки', [api(lead, 'view', { deal_id: A.deal }), api(lead, 'chat_list', { deal_id: A.deal }), api(lead, 'step', { deal_id: A.deal, step: 'shipped', revision: rev(A.deal) })].every(denied));
  check('владелец видит всю команду, включая не принявших приглашение', api(owner, 'board', { shop_id: S }).team.some(t => t.user_id === pending && t.status === 'pending' && t.assignable === false));
  check('посторонний и наблюдатель не видят список сделок', [stranger, viewer, buyer].every(u => /Нет доступа к назначениям/.test(api(u, 'board', { shop_id: S }).error || '')));
  api(owner, 'member', { shop_id: S, user_id: lead, can_assign: false });
  check('после отзыва права менеджер снова ничего не назначает', /Нет доступа к назначениям/.test(api(lead, 'board', { shop_id: S }).error || '') && /может владелец магазина с командой/.test(api(lead, 'unassign', { deal_id: A.deal }).error || ''));

  // ───────────────────────── 10. Удаление из команды и окончание доступа владельца ─────────────────────────
  section('10. Удаление из команды, окончание командного доступа');
  api(owner, 'assign', { deal_id: B.deal, employee_id: m1, tasks: ['chat', 'prepare', 'handout'] });
  check('перед удалением сотрудник ведёт две сделки', api(m1, 'my').items.length === 2);
  const back0 = notes(owner, 'Сделка вернулась к тебе');
  social(owner, 'team_remove', { shop_id: S, user_id: m1 });
  check('после удаления из команды доступ закрыт во всех сделках', api(m1, 'my').items.length === 0 && [A.deal, B.deal].every(dl => denied(api(m1, 'view', { deal_id: dl })) && denied(api(m1, 'chat_list', { deal_id: dl })) && denied(api(m1, 'chat_send', { deal_id: dl, body: 'Удалён', client_id: cid.replace(/^1/, '8') }))));
  check('незавершённые сделки вернулись владельцу: назначения закрыты, владелец уведомлён, запись в истории', admin(`select count(*) from gimi_v120_private.assignments where employee_id = ${q(m1)} and ended_at is null`) === '0' && notes(owner, 'Сделка вернулась к тебе') === back0 + 2 && api(owner, 'get', { deal_id: B.deal }).history.slice(-1)[0].kind === 'returned' && api(owner, 'get', { deal_id: B.deal }).assignment === null);
  check('покупатель больше не видит удалённого сотрудника ответственным', api(buyer2, 'get', { deal_id: B.deal }).assignment === null);
  check('удалённого сотрудника нельзя назначить снова без нового приглашения', /приглашение в команду должно быть принято/.test(api(owner, 'assign', { deal_id: B.deal, employee_id: m1, tasks: [] }).error || ''));
  api(owner, 'assign', { deal_id: B.deal, employee_id: m2, tasks: ['chat'] });
  license(owner, "now() - interval '1 minute'");
  check('когда у владельца закончился командный доступ, сотрудник теряет доступ, покупатель блока не видит', denied(api(m2, 'view', { deal_id: B.deal })) && api(m2, 'my').items.length === 0 && api(buyer2, 'get', { deal_id: B.deal }).assignment === null && api(owner, 'get', { deal_id: B.deal }).team_available === false);
  check('без командного доступа владелец назначать не может, но сделку ведёт сам', /может владелец магазина с командой/.test(api(owner, 'assign', { deal_id: B.deal, employee_id: m2, tasks: [] }).error || '') && flow(owner, 'deal_get', { deal_id: B.deal }).stage === 'ready');
  license(owner);
  check('после возобновления доступа назначение снова действует', api(m2, 'view', { deal_id: B.deal }).title === 'Монитор 27 дюймов' && api(buyer2, 'get', { deal_id: B.deal }).assignment?.name === 'Тест m2');
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(m2)}, 'Проверка ограничения на стенде')`);
  check('ограниченный аккаунт сотрудника теряет доступ и не показывается покупателю', denied(api(m2, 'view', { deal_id: B.deal })) && api(buyer2, 'get', { deal_id: B.deal }).assignment === null);
  admin(`delete from public.hochu_suspensions where user_id = ${q(m2)}`);

  // ───────────────────────── 11. Завершение сделки, удаление данных, ограничения ─────────────────────────
  section('11. Завершение сделки, удаление, ограничение частоты');
  flow(m2, 'deal_step', { deal_id: B.deal, step: 'received', revision: rev(B.deal) });
  check('сотрудник не может действовать через обычную функцию этапов', stage(B.deal).startsWith('ready|'));
  flow(buyer2, 'deal_step', { deal_id: B.deal, step: 'received', revision: rev(B.deal) }); flow(buyer2, 'deal_step', { deal_id: B.deal, step: 'complete', revision: rev(B.deal) });
  check('покупатель сам подтвердил получение и завершил сделку', admin(`select status from public.deals where id = ${q(B.deal)}`) === 'completed');
  check('после завершения сделки доступ сотрудника закрыт, назначение не меняется', denied(api(m2, 'view', { deal_id: B.deal })) && api(m2, 'my').items.length === 0 && /Сделка уже завершена/.test(api(owner, 'assign', { deal_id: B.deal, employee_id: lead, tasks: [] }).error || ''));
  check('политики доступа к сообщениям и сделкам не изменены', admin(`select count(*) from pg_policy where polrelid = 'public.messages'::regclass and polname <> 'gimmi_access_gate'`) === '4' /* gimmi_access_gate — общее ограничение «сеанс жив и код введён» (новый аудит, пп. 567, 587), прав не расширяет */ && admin(`select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'gimi_v120_private'`) === '0');
  calm();
  const C = makeDeal(buyer, owner, 'Сделка для ограничения частоты');
  admin(`insert into gimi_launch_private.rate_windows (actor, kind, window_at, seconds, used) values (${q(owner)}, 'team_assign_v120', to_timestamp(floor(extract(epoch from now()) / 3600) * 3600), 3600, 120) on conflict do nothing`);
  const limited = api(owner, 'assign', { deal_id: C.deal, employee_id: m2, tasks: [] });
  check('ограничение частоты назначений действует', !!limited.error && admin(`select count(*) from gimi_v120_private.assignments where deal_id = ${q(C.deal)}`) === '0', limited);
  calm();
  api(owner, 'assign', { deal_id: C.deal, employee_id: m2, tasks: ['chat'] });
  admin(`delete from public.deals where id = ${q(P.deal)}`);
  admin(`delete from hochu_social_private.team where shop_id = ${q(S)} and user_id = ${q(m2)}`);
  check('удаление записи участника команды тоже закрывает назначения', admin(`select end_reason from gimi_v120_private.assignments where deal_id = ${q(C.deal)} order by id desc limit 1`) === 'left_team' && denied(api(m2, 'view', { deal_id: C.deal })));

  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error('Тест прерван:', error); process.exit(1); });
