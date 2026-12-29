// Серверные проверки v123 («Помощь по сделке») на закрытом стенде: копия структуры рабочей базы без данных пользователей.
// Запуск: STAND_DB=gimi_v123 node supabase/tests/deal_help_v123_test.mjs
// Роли: гость, покупатель, продавец (владелец магазина), назначенный сотрудник, неназначенный сотрудник, убранный сотрудник,
// менеджер с правом назначать (не назначен), оператор поддержки (администратор), посторонний, ограниченный и удаляемый аккаунты.
import { execFile, execFileSync } from 'node:child_process';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_v123' };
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
const user = name => { const id = admin(`insert into auth.users (email) values (${q('v123-' + name + '-' + stamp + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do update set display_name = excluded.display_name`); return id; };
const help = (uid, action, data = {}) => run(uid, `select public.gimi_deal_help_v123(${q(action)}, ${J(data)})`);
const helpSql = (action, data = {}) => `select public.gimi_deal_help_v123(${q(action)}, ${J(data)})`;
const support = (uid, action, data = {}) => run(uid, `select public.hochu_service_v30(${q(action)}, ${J(data)})`);
const team = (uid, action, data = {}) => run(uid, `select public.gimi_deal_team_v120(${q(action)}, ${J(data)})`);
const social = (uid, action, data = {}) => run(uid, `select public.hochu_social_v27(${q(action)}, ${J(data)})`);
const flow = (uid, action, data = {}) => run(uid, `select public.hochu_workspace_v25(${q(action)}, ${J(data)})`);
const wish = (uid, title) => { calm(); return run(uid, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(uid)}, ${q(title)}, 'Нужен новый, с гарантией и чеком', ${q('Техника v123 ' + stamp)}, 'Екатеринбург', 70000) returning to_jsonb(id)`); };
const offer = (uid, request, text = 'Новый, гарантия год, самовывоз из магазина') => run(uid, `insert into public.offers (request_id, seller_id, price, description) values (${q(request)}, ${q(uid)}, 65000, ${q(text)}) returning to_jsonb(id)`);
const choose = (uid, offerId, text = 'Новый, гарантия год, самовывоз из магазина') => run(uid, `select to_jsonb(public.stand_select_offer(${q(offerId)}::uuid, 65000, ${q(text)})::text)`);
const dealOf = request => admin(`select id from public.deals where request_id = ${q(request)}`);
const makeDeal = (buyerId, sellerId, title) => { const w = wish(buyerId, title), o = offer(sellerId, w); const s = choose(buyerId, o); const d = dealOf(w); if (!d) throw Error('сделка не создана: ' + JSON.stringify([w, o, s])); return { wish: w, offer: o, deal: d, title }; };
const license = uid => admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(uid)}, 'business', now() + interval '30 days', 'Проверка командных функций на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
const shop = (uid, name) => admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(uid)}, ${q(name)}, ${q('https://example.test/' + stamp)}, 'Екатеринбург') returning id`);
const rev = deal => Number(admin(`select revision from hochu_workspace_private.flow where deal_id = ${q(deal)}`));
const notes = (uid, title) => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(uid)} and title like ${q(title)}`));
const count = (table, where = 'true') => Number(admin(`select count(*) from ${table} where ${where}`));
const uuid = () => crypto.randomUUID();
const ref = deal => deal.replace(/-/g, '').slice(0, 8).toUpperCase();
const denied = r => /Сделка недоступна|permission denied|Войди|Обращение недоступно/.test(r?.error || '');
const TEXT = 'Продавец обещал привезти в субботу, но перенёс без объяснения.';

const [buyer, buyer2, owner, m1, m2, lead, stranger, solo, op, op2, banned, leaving] = ['buyer', 'buyer2', 'owner', 'm1', 'm2', 'lead', 'stranger', 'solo', 'op', 'op2', 'banned', 'leaving'].map(user);
admin(`insert into public.hochu_admins (user_id) values (${q(op)}), (${q(op2)}) on conflict do nothing`);

(async () => {
  // ───────────────────────── 1. Доступ ─────────────────────────
  section('1. Кто видит блок «Помощь по сделке»');
  const A = makeDeal(buyer, solo, 'Ноутбук для работы');
  check('гость не может вызвать функцию', /permission denied|Войди/.test(help(null, 'state', { deal_id: A.deal }).error || '') && /permission denied|Войди/.test(help(null, 'create', { deal_id: A.deal, id: uuid(), topic: 'other', body: TEXT }).error || ''));
  const sb = help(buyer, 'state', { deal_id: A.deal });
  check('покупатель: сервер сам подставляет номер, название, этап и роль', sb.deal?.id === A.deal && sb.deal.ref === ref(A.deal) && sb.deal.title === 'Ноутбук для работы' && sb.deal.stage === 'selected' && sb.deal.role === 'buyer' && sb.deal.shop_name === null && sb.open === null, sb);
  check('в сведениях о сделке нет цены, условий, контактов и переписки', JSON.stringify(Object.keys(sb.deal).sort()) === JSON.stringify(['id', 'ref', 'role', 'shop_name', 'stage', 'status', 'title']), Object.keys(sb.deal));
  check('темы приходят с сервера: шесть, в заданном порядке', JSON.stringify(sb.topics) === JSON.stringify([['terms', 'Проблема с условиями'], ['delivery', 'Доставка или получение'], ['mismatch', 'Товар или работа не соответствует договорённостям'], ['person', 'Проблема с участником'], ['technical', 'Техническая ошибка'], ['other', 'Другое']]), sb.topics);
  check('продавец видит ту же сделку со своей ролью', (s => s.deal?.role === 'seller' && s.deal.ref === ref(A.deal) && s.open === null)(help(solo, 'state', { deal_id: A.deal })));
  check('посторонний, оператор поддержки и несуществующая сделка — отказ', [stranger, op].every(u => /Сделка недоступна/.test(help(u, 'state', { deal_id: A.deal }).error || '')) && /Сделка недоступна/.test(help(buyer, 'state', { deal_id: uuid() }).error || '') && /Сделка недоступна/.test(help(buyer, 'state', { deal_id: 'не-идентификатор' }).error || '') && /Сделка недоступна/.test(help(buyer, 'state', {}).error || ''));
  check('неизвестное действие и неверные параметры отклоняются', /Неизвестное действие/.test(help(buyer, 'drop', {}).error || '') && /Некорректные параметры/.test(run(buyer, `select public.gimi_deal_help_v123('state', '[]'::jsonb)`).error || ''));
  check('открытие формы (чтение состояния) ничего не создаёт', count('gimi_v123_private.deal_tickets') === count('gimi_v123_private.deal_tickets', `owner_id not in (${q(buyer)}, ${q(solo)})`) && count('hochu_service_private.tickets', `owner_id in (${q(buyer)}, ${q(solo)})`) === 0);

  // ───────────────────────── 2. Создание ─────────────────────────
  section('2. Отправка обращения');
  calm();
  const n0 = Number(admin(`select coalesce(max(number), 0) from hochu_service_private.tickets`)); /* счётчик номеров общий с обычными обращениями; после отклонённых попыток номера могут идти с пропусками */
  /* Очередь уведомляет до 20 действующих администраторов; на стенде их может быть больше, поэтому считаем общее число уведомлений. */
  const opNotes = () => count('public.notifications', `title = 'Поддержка · новое обращение'`), opNotes0 = opNotes();
  const opExpected = Math.min(20, count('public.hochu_admins a', `a.user_id <> ${q(buyer)} and not exists (select 1 from public.hochu_suspensions s where s.user_id = a.user_id)`));
  const id1 = uuid();
  check('без темы, с неизвестной темой, с коротким и слишком длинным текстом, без метки — отказ', /Выбери тему/.test(help(buyer, 'create', { deal_id: A.deal, id: uuid(), body: TEXT }).error || '') && /Выбери тему/.test(help(buyer, 'create', { deal_id: A.deal, id: uuid(), topic: 'refund', body: TEXT }).error || '') && /от 10 до 4000/.test(help(buyer, 'create', { deal_id: A.deal, id: uuid(), topic: 'other', body: ' коротко ' }).error || '') && /от 10 до 4000/.test(help(buyer, 'create', { deal_id: A.deal, id: uuid(), topic: 'other', body: 'я'.repeat(4001) }).error || '') && /метки обращения/.test(help(buyer, 'create', { deal_id: A.deal, topic: 'other', body: TEXT }).error || ''));
  check('отклонённые запросы не оставили обращений', count('hochu_service_private.tickets', `owner_id = ${q(buyer)}`) === 0 && count('gimi_v123_private.deal_tickets', `owner_id = ${q(buyer)}`) === 0);
  const c1 = help(buyer, 'create', { deal_id: A.deal, id: id1, topic: 'delivery', body: '  ' + TEXT + '  ', site_version: 'gimi-v123 (20261220) <script>alert(1)</script>', title: 'Подменённое название', stage: 'completed', role: 'seller', price: 1 });
  check('покупатель создал обращение: получен номер и статус «Новое»', c1.created === true && c1.ticket?.id === id1 && c1.ticket.number > n0 && c1.ticket.status === 'new' && c1.ticket.topic === 'delivery' && c1.ticket.topic_title === 'Доставка или получение', c1);
  const t1 = JSON.parse(admin(`select to_jsonb(t) from hochu_service_private.tickets t where id = ${q(id1)}`));
  check('обращение лежит в существующей очереди: категория «сделка», в заголовке номер сделки и тема', t1.owner_id === buyer && t1.category === 'deal' && t1.status === 'new' && t1.subject === `Сделка ${ref(A.deal)} · Доставка или получение`, t1);
  check('первое сообщение — только текст пользователя; история статусов начата', admin(`select body from hochu_service_private.replies where ticket_id = ${q(id1)}`) === TEXT && count('hochu_service_private.replies', `ticket_id = ${q(id1)}`) === 1 && admin(`select status from hochu_service_private.ticket_events where ticket_id = ${q(id1)}`) === 'new');
  const x1 = JSON.parse(admin(`select to_jsonb(x) from gimi_v123_private.deal_tickets x where ticket_id = ${q(id1)}`));
  check('связь со сделкой: данные взяты из базы, подменённые клиентом название, этап и роль проигнорированы', x1.deal_id === A.deal && x1.deal_ref === ref(A.deal) && x1.title === 'Ноутбук для работы' && x1.stage === 'selected' && x1.role === 'buyer' && x1.topic === 'delivery' && x1.is_open === true, x1);
  check('версия сайта сохранена без разметки', x1.site_version === 'gimi-v123 (20261220) scriptalert(1)/script', x1.site_version);
  check('автоматически не приложены цена, условия, телефон, почта и переписка', !/65000|гарантия год|@test\.local|\+7/.test(JSON.stringify([t1, x1]) + admin(`select string_agg(body, ' ') from hochu_service_private.replies where ticket_id = ${q(id1)}`)) && JSON.stringify(Object.keys(x1).sort()) === JSON.stringify(['created_at', 'deal_id', 'deal_ref', 'is_open', 'owner_id', 'role', 'shop_name', 'site_version', 'stage', 'ticket_id', 'title', 'topic']));
  check('администрация получила обычное уведомление о новом обращении (как при обычном обращении: до 20 администраторов)', opExpected >= 2 && opNotes() === opNotes0 + opExpected && count('public.notifications', `title = 'Поддержка · новое обращение' and body = ${q('Обращение №' + c1.ticket.number + '. Открой очередь поддержки.')} and recipient_id in (select user_id from public.hochu_admins)`) === opExpected, [opNotes0, opNotes(), opExpected]);
  check('второй стороне сделки ничего не отправлено', notes(solo, 'Поддержка%') === 0);
  check('после создания состояние показывает открытое обращение', (s => s.open?.id === id1 && s.open.number === c1.ticket.number && s.open.status === 'new')(help(buyer, 'state', { deal_id: A.deal })));

  // ───────────────────────── 3. Повторы ─────────────────────────
  section('3. Повторы и дубли');
  const again = help(buyer, 'create', { deal_id: A.deal, id: id1, topic: 'delivery', body: TEXT });
  check('повтор того же запроса (двойное нажатие, потерянный ответ) возвращает то же обращение', again.created === false && again.repeat === true && again.ticket.id === id1 && again.ticket.number === c1.ticket.number, again);
  const other = help(buyer, 'create', { deal_id: A.deal, id: uuid(), topic: 'terms', body: 'Другой текст о той же сделке, новая метка.' });
  check('новая попытка при открытом обращении показывает его, новое не создаётся', other.created === false && other.existing === true && other.ticket.id === id1, other);
  check('в очереди по-прежнему одно обращение, одно сообщение, одно уведомление оператору', count('hochu_service_private.tickets', `owner_id = ${q(buyer)}`) === 1 && count('hochu_service_private.replies', `ticket_id = ${q(id1)}`) === 1 && opNotes() === opNotes0 + opExpected, [opNotes0, opNotes(), opExpected]);
  check('чужая метка обращения не раскрывает и не меняет чужое обращение', /Обращение недоступно/.test(help(solo, 'create', { deal_id: A.deal, id: id1, topic: 'other', body: TEXT }).error || '') && count('gimi_v123_private.deal_tickets', `owner_id = ${q(solo)}`) === 0);
  const B = makeDeal(buyer2, solo, 'Монитор 27 дюймов');
  calm();
  const race = await together([[solo, helpSql('create', { deal_id: B.deal, id: uuid(), topic: 'person', body: TEXT })], [solo, helpSql('create', { deal_id: B.deal, id: uuid(), topic: 'other', body: TEXT })], [solo, helpSql('create', { deal_id: B.deal, id: uuid(), topic: 'terms', body: TEXT })]]);
  check('три одновременных запроса с разными метками: создано одно обращение, остальные получили его же', race.filter(r => r.created === true).length === 1 && race.filter(r => r.created === false && r.existing === true).length === 2 && new Set(race.map(r => r.ticket?.id)).size === 1 && count('gimi_v123_private.deal_tickets', `owner_id = ${q(solo)} and deal_id = ${q(B.deal)}`) === 1 && count('hochu_service_private.tickets', `owner_id = ${q(solo)}`) === 1, race);
  const sameId = uuid();
  calm();
  const race2 = await together([[solo, helpSql('create', { deal_id: A.deal, id: sameId, topic: 'technical', body: TEXT })], [solo, helpSql('create', { deal_id: A.deal, id: sameId, topic: 'technical', body: TEXT })]]);
  check('два одновременных запроса с одной меткой: одно обращение, оба ответа о нём', race2.filter(r => r.created === true).length === 1 && race2.every(r => r.ticket?.id === sameId) && count('hochu_service_private.tickets', `id = ${q(sameId)}`) === 1 && count('hochu_service_private.replies', `ticket_id = ${q(sameId)}`) === 1, race2);
  check('покупатель и продавец одной сделки ведут каждый своё обращение', count('gimi_v123_private.deal_tickets', `deal_id = ${q(A.deal)} and is_open`) === 2 && help(solo, 'state', { deal_id: A.deal }).open.id === sameId && help(buyer, 'state', { deal_id: A.deal }).open.id === id1);

  // ───────────────────────── 4. Существующая очередь ─────────────────────────
  section('4. Номера, статусы, ответы и уведомления очереди поддержки');
  calm();
  const plain = support(buyer, 'ticket_create', { id: uuid(), subject: 'Не приходит письмо', category: 'account', body: 'Письмо с подтверждением не пришло.' });
  check('обычное обращение создаётся как раньше и получает следующий номер', plain.number === Number(admin('select max(number) from hochu_service_private.tickets')) && plain.number > c1.ticket.number, plain);
  check('метку обычного обращения нельзя превратить в обращение по сделке', /Некорректная метка обращения/.test(help(buyer2, 'create', { deal_id: B.deal, id: plain.id, topic: 'other', body: TEXT }).error || '') && count('gimi_v123_private.deal_tickets', `ticket_id = ${q(plain.id)}`) === 0);
  const mine = support(buyer, 'tickets', {});
  check('автор видит оба обращения в своём списке поддержки', mine.items.length === 2 && mine.items.some(t => t.id === id1 && t.category === 'deal') && mine.items.some(t => t.id === plain.id));
  const queue = support(op, 'support_queue', {});
  check('оператор видит обращение по сделке в общей очереди: номер, статус, тема в заголовке', queue.items.some(t => t.id === id1 && t.number === c1.ticket.number && t.status === 'new' && /Сделка .+ · Доставка или получение/.test(t.subject)), queue.items.slice(0, 3));
  check('обычный пользователь очередь поддержки не видит', /Доступ сотруднику поддержки/.test(support(stranger, 'support_queue', {}).error || ''));
  const got = support(buyer, 'ticket_get', { id: id1 });
  check('автор открывает обращение обычным способом', got.ticket?.id === id1 && got.replies.length === 1 && got.replies[0].body === TEXT && got.staff === false, got);
  check('посторонний и вторая сторона сделки обращение не открывают', [stranger, solo].every(u => /Обращение недоступно/.test(support(u, 'ticket_get', { id: id1 }).error || '')));
  support(op, 'ticket_reply', { id: id1, body: 'Здравствуйте! Уточните, пожалуйста, дату.' });
  check('ответ оператора: статус «Ждём ответа», автору пришло уведомление', admin(`select status from hochu_service_private.tickets where id = ${q(id1)}`) === 'waiting' && notes(buyer, 'Поддержка · ответ по №%') === 1 && help(buyer, 'state', { deal_id: A.deal }).open.status === 'waiting');
  support(buyer, 'ticket_reply', { id: id1, body: 'Договаривались на субботу, 14 число.' });
  check('ответ автора: статус «В работе», обращение остаётся открытым', admin(`select status from hochu_service_private.tickets where id = ${q(id1)}`) === 'in_progress' && admin(`select is_open from gimi_v123_private.deal_tickets where ticket_id = ${q(id1)}`) === 't');
  { /* Аудит 119, п. 845: человек ответил — узнаёт сотрудник, который писал последним; одно уведомление, пока не прочитано. */
    const n1 = admin(`select number from hochu_service_private.tickets where id = ${q(id1)}`), title = 'Поддержка · ответили по №' + n1;
    const told = uid => admin(`select count(*) || ':' || count(*) filter (where read_at is null) from public.notifications where recipient_id = ${q(uid)} and title = ${q(title)}`), all = () => count('public.notifications', `title = ${q(title)}`);
    check('ответ человека: у сотрудника, который писал, — одно новое уведомление, больше ни у кого', told(op) === '1:1' && all() === 1, [told(op), all()]);
    check('текста обращения в уведомлении нет', admin(`select body from public.notifications where recipient_id = ${q(op)} and title = ${q(title)}`) === `Обращение №${n1}. Открой его, чтобы прочитать ответ.`);
    support(buyer, 'ticket_reply', { id: id1, body: 'И ещё: привезли не тот цвет.' });
    check('второй ответ подряд: уведомление прежнее', told(op) === '1:1', told(op));
    const note = admin(`select id from public.notifications where recipient_id = ${q(op)} and title = ${q(title)}`);
    check('нажатие ведёт к обращению', JSON.stringify(run(op, `select public.gimi_launch_v62('notification_target', ${J({ id: note })})`)) === JSON.stringify({ id: id1, kind: 'support' }), run(op, `select public.gimi_launch_v62('notification_target', ${J({ id: note })})`));
    support(op, 'ticket_get', { id: id1 });
    check('открыл обращение — уведомление прочитано', told(op) === '1:0', told(op));
    support(buyer, 'ticket_reply', { id: id1, body: 'Фото приложу в чат сделки.' });
    check('после прочтения — новое', told(op) === '2:1', told(op));
    admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(op)}, 'Проверка')`);
    admin(`update public.notifications set read_at = now() where title = 'Поддержка · новое обращение'`);
    const free = Number(admin(`select least(20, count(*)) from public.hochu_admins a where user_id not in (${q(op)}, ${q(buyer)}) and not exists (select 1 from public.hochu_suspensions s where s.user_id = a.user_id)`)), was = all();
    support(buyer, 'ticket_reply', { id: id1, body: 'Есть кто-нибудь?' });
    check('писавший больше не может отвечать — уведомление остальным сотрудникам', free > 0 && all() - was === free && told(op) === '2:1', [free, all() - was]);
    admin(`delete from public.hochu_suspensions where user_id = ${q(op)}; update public.notifications set read_at = now() where title = ${q(title)}`);
    const fresh = support(buyer, 'ticket_create', { id: uuid(), subject: 'Второй вопрос', category: 'other', body: 'Как изменить город в профиле?' });
    support(buyer, 'ticket_reply', { id: fresh.id, body: 'Город — Тюмень.' });
    check('никто ещё не отвечал, «новое обращение» не прочитано — второго уведомления нет', count('public.notifications', `title = ${q('Поддержка · ответили по №' + fresh.number)}`) === 0);
    admin(`update public.notifications set read_at = now() where title = 'Поддержка · новое обращение'`);
    support(buyer, 'ticket_reply', { id: fresh.id, body: 'Подскажи, пожалуйста.' });
    check('прочитали, но не ответили — уведомление всем, кому пришло обращение', count('public.notifications', `title = ${q('Поддержка · ответили по №' + fresh.number)}`) === free + 1, free);
    admin(`delete from hochu_service_private.tickets where id = ${q(fresh.id)}; delete from hochu_service_private.replies where ticket_id = ${q(id1)} and body in ('И ещё: привезли не тот цвет.', 'Фото приложу в чат сделки.', 'Есть кто-нибудь?')`);
  }
  support(op, 'ticket_status', { id: id1, status: 'resolved' });
  check('оператор отметил «Решено»: открытого обращения по сделке больше нет, автор уведомлён', help(buyer, 'state', { deal_id: A.deal }).open === null && admin(`select is_open from gimi_v123_private.deal_tickets where ticket_id = ${q(id1)}`) === 'f' && notes(buyer, 'Поддержка · статус №%') === 1);
  const id2 = uuid();
  const c2 = help(buyer, 'create', { deal_id: A.deal, id: id2, topic: 'mismatch', body: 'Пришёл не тот цвет, договаривались на серый.' });
  check('после решения можно создать новое обращение по той же сделке', c2.created === true && c2.ticket.id === id2 && c2.ticket.number > plain.number, c2);
  const reopen = support(buyer, 'ticket_status', { id: id1, status: 'in_progress' });
  check('старое обращение нельзя открыть снова, пока по сделке открыто другое: понятный отказ', new RegExp('По этой сделке уже открыто обращение ГИММИ-' + String(c2.ticket.number).padStart(5, '0')).test(reopen.error || '') && admin(`select status from hochu_service_private.tickets where id = ${q(id1)}`) === 'resolved', reopen);
  check('ответ в решённое обращение (он открывает его снова) при открытом втором тоже отклоняется, сообщение не добавлено', /По этой сделке уже открыто обращение/.test(support(buyer, 'ticket_reply', { id: id1, body: 'Ещё вопрос по старому обращению.' }).error || '') && count('hochu_service_private.replies', `ticket_id = ${q(id1)}`) === 3);
  check('оператор тоже не может открыть второе обращение по той же сделке', /По этой сделке уже открыто обращение/.test(support(op, 'ticket_status', { id: id1, status: 'in_progress' }).error || ''));
  support(buyer, 'ticket_status', { id: id2, status: 'closed' });
  check('автор закрыл второе обращение — первое снова можно открыть', help(buyer, 'state', { deal_id: A.deal }).open === null && !support(buyer, 'ticket_status', { id: id1, status: 'in_progress' }).error && help(buyer, 'state', { deal_id: A.deal }).open?.id === id1);
  check('смена статуса обычного обращения работает как раньше', !support(buyer, 'ticket_status', { id: plain.id, status: 'closed' }).error && !support(buyer, 'ticket_status', { id: plain.id, status: 'in_progress' }).error && admin(`select status from hochu_service_private.tickets where id = ${q(plain.id)}`) === 'in_progress');
  check('история статусов обращения по сделке ведётся существующим журналом', admin(`select string_agg(status, ',' order by id) from hochu_service_private.ticket_events where ticket_id = ${q(id1)}`) === 'new,waiting,in_progress,resolved,in_progress');

  // ───────────────────────── 5. Что видит поддержка ─────────────────────────
  section('5. Оператор поддержки: сделка, тема, автор, статус');
  flow(buyer, 'deal_step', { deal_id: A.deal, step: 'agree', revision: rev(A.deal) }); flow(solo, 'deal_step', { deal_id: A.deal, step: 'agree', revision: rev(A.deal) });
  const forOp = help(op, 'ticket', { id: id1 });
  check('оператор видит связанную сделку, тему, автора и его роль', forOp.deal?.id === A.deal && forOp.deal.ref === ref(A.deal) && forOp.deal.title === 'Ноутбук для работы' && forOp.deal.topic_title === 'Доставка или получение' && forOp.deal.role === 'buyer' && forOp.deal.author_name === 'Тест buyer' && forOp.deal.staff === true, forOp);
  check('оператор видит этап на момент обращения и текущий, участников и версию сайта', forOp.deal.stage_then === 'selected' && forOp.deal.stage_now === 'agreed' && forOp.deal.buyer_name === 'Тест buyer' && forOp.deal.seller_name === 'Тест solo' && forOp.deal.deal_status === 'selected' && /gimi-v123/.test(forOp.deal.site_version), forOp.deal);
  check('оператору не передаются цена, условия, почта и идентификаторы участников', !/65000|гарантия|@test\.local/.test(JSON.stringify(forOp)) && !('buyer_id' in forOp.deal) && !('owner_id' in forOp.deal));
  const forOwner = help(buyer, 'ticket', { id: id1 });
  check('автор видит сведения о сделке в своём обращении, без служебных полей', forOwner.deal?.ref === ref(A.deal) && forOwner.deal.stage_then === 'selected' && forOwner.deal.stage_now === 'agreed' && forOwner.deal.accessible === true && !('author_name' in forOwner.deal) && !('buyer_name' in forOwner.deal), forOwner);
  check('посторонний и вторая сторона по чужому обращению ничего не узнают', [stranger, solo, m1].every(u => JSON.stringify(help(u, 'ticket', { id: id1 })) === '{"deal":null}'));
  check('обычное и несуществующее обращение — без сведений о сделке', JSON.stringify(help(buyer, 'ticket', { id: plain.id })) === '{"deal":null}' && JSON.stringify(help(op, 'ticket', { id: uuid() })) === '{"deal":null}' && JSON.stringify(help(op, 'ticket', {})) === '{"deal":null}');
  const lab = help(op, 'labels', { ids: [id1, id2, plain.id, sameId, uuid(), 'мусор'] });
  check('подписи для очереди: только обращения по сделкам, с автором', lab.items.length === 3 && lab.items.every(i => i.ref === ref(A.deal) && i.title === 'Ноутбук для работы') && lab.items.find(i => i.ticket_id === id1).author_name === 'Тест buyer' && lab.items.find(i => i.ticket_id === sameId).author_name === 'Тест solo' && lab.items.find(i => i.ticket_id === sameId).role === 'seller', lab);
  const labMine = help(buyer, 'labels', { ids: [id1, id2, plain.id, sameId] });
  check('подписи для автора: только свои обращения, без имени автора', labMine.items.length === 2 && labMine.items.every(i => [id1, id2].includes(i.ticket_id) && !('author_name' in i)), labMine);
  check('посторонний подписей не получает; больше 60 за запрос нельзя', help(stranger, 'labels', { ids: [id1, id2] }).items.length === 0 && /До 60 обращений/.test(help(op, 'labels', { ids: Array.from({ length: 61 }, uuid) }).error || '') && /До 60 обращений/.test(help(op, 'labels', {}).error || ''));
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(op2)}, 'Проверка ограниченного оператора')`);
  check('ограниченный оператор сведений по чужим обращениям не получает', JSON.stringify(help(op2, 'ticket', { id: id1 })) === '{"deal":null}' && help(op2, 'labels', { ids: [id1] }).items.length === 0);
  admin(`delete from public.hochu_suspensions where user_id = ${q(op2)}`);

  // ───────────────────────── 6. Сотрудники магазина ─────────────────────────
  section('6. Сотрудник магазина (v120): только своя сделка и только пока назначен');
  license(owner); const S = shop(owner, 'Магазин Проверка');
  for (const uid of [m1, m2, lead]) social(owner, 'team_invite', { shop_id: S, user_id: uid, role: 'manager' });
  for (const uid of [m1, m2, lead]) social(uid, 'team_accept', { shop_id: S, accept: true });
  team(owner, 'member', { shop_id: S, user_id: lead, can_assign: true });
  const C = makeDeal(buyer, owner, 'Холодильник двухкамерный'), D = makeDeal(buyer2, owner, 'Плита индукционная');
  team(owner, 'assign', { deal_id: C.deal, employee_id: m1, tasks: ['chat'], expected: 0 });
  calm();
  const se = help(m1, 'state', { deal_id: C.deal });
  check('назначенный сотрудник видит сделку с ролью «сотрудник» и названием магазина', se.deal?.role === 'employee' && se.deal.shop_name === 'Магазин Проверка' && se.deal.title === 'Холодильник двухкамерный' && se.open === null, se);
  check('неназначенный сотрудник, менеджер с правом назначать и сотрудник по чужой сделке — отказ', [m2, lead].every(u => /Сделка недоступна/.test(help(u, 'state', { deal_id: C.deal }).error || '') && /Сделка недоступна/.test(help(u, 'create', { deal_id: C.deal, id: uuid(), topic: 'other', body: TEXT }).error || '')) && /Сделка недоступна/.test(help(m1, 'state', { deal_id: D.deal }).error || '') && /Сделка недоступна/.test(help(m1, 'create', { deal_id: D.deal, id: uuid(), topic: 'other', body: TEXT }).error || ''));
  const idE = uuid();
  const ce = help(m1, 'create', { deal_id: C.deal, id: idE, topic: 'person', body: 'Покупатель не выходит на связь третий день.' });
  check('назначенный сотрудник создал обращение по своей сделке', ce.created === true && admin(`select role || '|' || shop_name || '|' || title from gimi_v123_private.deal_tickets where ticket_id = ${q(idE)}`) === 'employee|Магазин Проверка|Холодильник двухкамерный', ce);
  check('оператор видит, что автор — сотрудник магазина', (r => r.deal.role === 'employee' && r.deal.shop_name === 'Магазин Проверка' && r.deal.author_name === 'Тест m1')(help(op, 'ticket', { id: idE })));
  check('владелец магазина и покупатель обращение сотрудника не видят', [owner, buyer].every(u => JSON.stringify(help(u, 'ticket', { id: idE })) === '{"deal":null}' && /Обращение недоступно/.test(support(u, 'ticket_get', { id: idE }).error || '')));
  check('владелец магазина ведёт своё обращение по той же сделке отдельно', (r => r.created === true)(help(owner, 'create', { deal_id: C.deal, id: uuid(), topic: 'terms', body: 'Покупатель просит изменить условия после согласования.' })));
  const asg = Number(admin(`select id from gimi_v120_private.assignments where deal_id = ${q(C.deal)} and ended_at is null`));
  team(owner, 'unassign', { deal_id: C.deal, expected: asg });
  check('убранный сотрудник: сделка и новое обращение недоступны', /Сделка недоступна/.test(help(m1, 'state', { deal_id: C.deal }).error || '') && /Сделка недоступна/.test(help(m1, 'create', { deal_id: C.deal, id: uuid(), topic: 'other', body: TEXT }).error || '') && /Сделка недоступна/.test(help(m1, 'create', { deal_id: C.deal, id: idE, topic: 'person', body: TEXT }).error || ''));
  flow(buyer, 'deal_step', { deal_id: C.deal, step: 'agree', revision: rev(C.deal) }); flow(owner, 'deal_step', { deal_id: C.deal, step: 'agree', revision: rev(C.deal) });
  const gone = help(m1, 'ticket', { id: idE });
  check('убранный сотрудник видит своё обращение, но не новый этап сделки', gone.deal?.title === 'Холодильник двухкамерный' && gone.deal.stage_then === 'selected' && gone.deal.stage_now === null && gone.deal.accessible === false && !support(m1, 'ticket_get', { id: idE }).error, gone);
  check('оператор при этом видит текущий этап', help(op, 'ticket', { id: idE }).deal.stage_now === 'agreed');
  team(owner, 'assign', { deal_id: C.deal, employee_id: m2, tasks: [], expected: 0 });
  check('новый назначенный сотрудник (без задач) может обратиться; обращение прежнего ему не видно', help(m2, 'state', { deal_id: C.deal }).deal?.role === 'employee' && help(m2, 'state', { deal_id: C.deal }).open === null && JSON.stringify(help(m2, 'ticket', { id: idE })) === '{"deal":null}');
  social(owner, 'team_remove', { shop_id: S, user_id: m2 });
  check('сотрудник, удалённый из команды, теряет доступ сразу', /Сделка недоступна/.test(help(m2, 'state', { deal_id: C.deal }).error || ''));

  // ───────────────────────── 7. Ограничения частоты и состояния аккаунта ─────────────────────────
  section('7. Ограничения частоты, ограниченные и удаляемые аккаунты');
  const many = [];
  for (let i = 0; i < 6; i += 1) many.push(makeDeal(buyer2, solo, 'Заказ для проверки лимита ' + (i + 1)));
  admin(`delete from hochu_service_private.tickets where owner_id = ${q(buyer2)}`);
  const results = many.map(m => { calm(); return help(buyer2, 'create', { deal_id: m.deal, id: uuid(), topic: 'other', body: TEXT }); });
  check('действует прежний лимит очереди: не больше 5 обращений за сутки', results.slice(0, 5).every(r => r.created === true) && /До 5 обращений за сутки/.test(results[5].error || ''), results.map(r => r.created || r.error));
  check('отказ по лимиту не оставил «полуобращения»', count('hochu_service_private.tickets', `owner_id = ${q(buyer2)}`) === 5 && count('gimi_v123_private.deal_tickets', `owner_id = ${q(buyer2)}`) === 5 && help(buyer2, 'state', { deal_id: many[5].deal }).open === null);
  check('обычные обращения считаются в том же лимите', /До 5 обращений за сутки/.test(support(buyer2, 'ticket_create', { id: uuid(), subject: 'Ещё вопрос', category: 'other', body: 'Обычное обращение сверх лимита.' }).error || ''));
  admin(`delete from hochu_service_private.tickets where owner_id = ${q(buyer2)}`); calm();
  const burst = [0, 1, 2, 3].map(i => help(buyer2, 'create', { deal_id: many[i].deal, id: uuid(), topic: 'other', body: TEXT }));
  check('действует прежняя защита от всплеска: четвёртое обращение за минуту отклоняется целиком', burst.slice(0, 3).every(r => r.created === true) && /Слишком много действий/.test(burst[3].error || '') && count('gimi_v123_private.deal_tickets', `owner_id = ${q(buyer2)}`) === 3, burst.map(r => r.created || r.error));
  calm();
  const E = makeDeal(banned, solo, 'Сделка ограниченного покупателя'), F = makeDeal(leaving, solo, 'Сделка удаляемого аккаунта');
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(banned)}, 'Проверка ограниченного аккаунта')`);
  calm();
  check('ограниченный аккаунт может обратиться в поддержку по своей сделке — как и с обычным обращением', help(banned, 'create', { deal_id: E.deal, id: uuid(), topic: 'other', body: TEXT }).created === true && !support(banned, 'ticket_create', { id: uuid(), subject: 'Почему ограничен аккаунт', category: 'account', body: 'Прошу объяснить причину ограничения.' }).error);
  admin(`insert into hochu_deletion_private.markers (user_id) values (${q(leaving)})`);
  check('удаляемый аккаунт не может ни читать, ни создавать', /удаляется или удалён/.test(help(leaving, 'state', { deal_id: F.deal }).error || '') && /удаляется или удалён/.test(help(leaving, 'create', { deal_id: F.deal, id: uuid(), topic: 'other', body: TEXT }).error || ''));
  admin(`delete from hochu_deletion_private.markers where user_id = ${q(leaving)}`);

  // ───────────────────────── 8. Старые записи, удаление, прямой доступ ─────────────────────────
  section('8. Старые записи, удалённая сделка, прямые обращения к таблицам');
  check('обращение, созданное до обновления (без связи), открывается и отображается как раньше', (g => g.ticket?.id === plain.id && g.replies.length === 1)(support(buyer, 'ticket_get', { id: plain.id })) && help(buyer, 'labels', { ids: [plain.id] }).items.length === 0);
  check('завершённая сделка: участник по-прежнему может обратиться', (() => { flow(solo, 'deal_step', { deal_id: A.deal, step: 'shipped', revision: rev(A.deal) }); flow(buyer, 'deal_step', { deal_id: A.deal, step: 'received', revision: rev(A.deal) }); const s = help(buyer, 'state', { deal_id: A.deal }); return s.deal.stage === 'completed' && s.deal.role === 'buyer'; })());
  const G = makeDeal(stranger, solo, 'Сделка, которую удалят'); calm();
  const idG = uuid(); help(stranger, 'create', { deal_id: G.deal, id: idG, topic: 'technical', body: 'Кнопка этапа не нажимается на телефоне.' });
  admin(`delete from public.requests where id = ${q(G.wish)}`);
  const afterDelete = help(stranger, 'ticket', { id: idG });
  check('сделка удалена: обращение остаётся в очереди, сведения показаны по состоянию на момент обращения', afterDelete.deal?.id === null && afterDelete.deal.removed === true && afterDelete.deal.title === 'Сделка, которую удалят' && afterDelete.deal.stage_now === null && !support(stranger, 'ticket_get', { id: idG }).error && help(op, 'ticket', { id: idG }).deal.author_name === 'Тест stranger', afterDelete);
  check('удаление обращения удаляет и связь', (() => { admin(`delete from hochu_service_private.tickets where id = ${q(idG)}`); return count('gimi_v123_private.deal_tickets', `ticket_id = ${q(idG)}`) === 0; })());
  check('таблица связи закрыта от прямого чтения и записи', /permission denied/.test(run(buyer, 'select to_jsonb(count(*)) from gimi_v123_private.deal_tickets').error || '') && /permission denied/.test(run(op, `update gimi_v123_private.deal_tickets set is_open = false returning to_jsonb(ticket_id)`).error || '') && /permission denied/.test(run(null, 'select to_jsonb(count(*)) from gimi_v123_private.deal_tickets').error || ''));
  check('внутренние функции закрыты от прямого вызова', /permission denied/.test(run(buyer, `select gimi_v123_private.deal_view(${q(A.deal)}, ${q(solo)})`).error || '') && /permission denied/.test(run(buyer, `select gimi_v123_private.ticket_brief(${q(id1)})`).error || ''));
  check('права: функция доступна только вошедшим', admin(`select has_function_privilege('anon', 'public.gimi_deal_help_v123(text, jsonb)', 'execute')::text || has_function_privilege('authenticated', 'public.gimi_deal_help_v123(text, jsonb)', 'execute')::text`) === 'falsetrue');

  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('Сбой проверки:', e); process.exit(1); });
