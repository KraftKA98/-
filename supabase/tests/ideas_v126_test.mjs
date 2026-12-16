// Серверные проверки v126 (раздел «Идеи для ГИММИ») на закрытом стенде: копия структуры рабочей базы без данных пользователей.
// Запуск: STAND_DB=gimi_v126 node supabase/tests/ideas_v126_test.mjs
// Роли: гость, автор идеи, другой пользователь, посторонний, администрация, ограниченный аккаунт, удаляемые аккаунты.
// Все вызовы — напрямую к функции public.gimi_ideas_v126 от имени роли, как это делает PostgREST; гонки — параллельными соединениями.
import { execFile, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_v126' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const args = sql => ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-c', sql];
const admin = sql => execFileSync('psql', args(sql), { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const as = uid => uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);` : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
const fail = e => { const m = String(e.stderr || e).match(/ERROR:\s+([0-9A-Z]{5}):\s*([^\n]*)/); return { error: m ? m[2] : String(e.stderr || e).slice(0, 300), code: m ? m[1] : 'XX000' }; };
const parse = out => { const last = out.split('\n').filter(Boolean).pop(); try { return JSON.parse(last); } catch { return last; } };
const run = (uid, sql) => { try { return parse(admin(`${as(uid)} ${sql};`)); } catch (e) { return fail(e); } };
const together = calls => Promise.all(calls.map(([uid, sql]) => new Promise(resolve => execFile('psql', args(`${as(uid)} select pg_sleep(0.15); ${sql};`), { env, encoding: 'utf8' }, (error, stdout, stderr) => resolve(error ? fail({ stderr }) : parse(stdout.trim()))))));
const J = value => q(JSON.stringify(value)) + '::jsonb';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 900)); } };
const section = name => console.log('\n— ' + name);
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); /* только стенд: посев не должен упираться в ограничение частоты */

const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
const mark = stamp.replace(/[^a-z0-9]/g, '').slice(-9); /* уникальное слово прогона: проверки не зависят от прежних данных стенда */
const user = (name, display = 'Тест ' + name) => { const id = admin(`insert into auth.users (email) values (${q('v126-' + name + '-' + stamp + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q(display)}, 'Екатеринбург') on conflict (id) do update set display_name = excluded.display_name`); return id; };
const sqlOf = (action, data = {}) => `select public.gimi_ideas_v126(${q(action)}, ${J(data)})`;
const api = (uid, action, data = {}) => run(uid, sqlOf(action, data));
const DESC = 'Подробное описание идеи: что изменить на площадке и чем это поможет покупателям и продавцам.';
const make = (uid, title, description = DESC) => api(uid, 'create', { token: randomUUID(), title, description });
const seed = (uid, title, description = DESC) => { calm(); const r = make(uid, title, description); if (!r.created) throw Error('посев идеи не удался: ' + JSON.stringify(r)); return r.idea; };
const one = sql => admin(sql);
const num = sql => Number(admin(sql));
const row = id => JSON.parse(admin(`select to_jsonb(i) from gimi_v126_private.ideas i where id = ${q(id)}`) || 'null');
const votesOf = id => num(`select count(*) from gimi_v126_private.votes where idea_id = ${q(id)}`);
const counter = id => num(`select votes_count from gimi_v126_private.ideas where id = ${q(id)}`);
const consistent = () => num(`select count(*) from gimi_v126_private.ideas i where i.votes_count <> (select count(*) from gimi_v126_private.votes v where v.idea_id = i.id)`) === 0;
const used = (uid, kind) => num(`select coalesce(sum(used), 0) from gimi_launch_private.rate_windows where actor = ${q(uid)} and kind = ${q(kind)}`);
const fill = (uid, kind, seconds, cap) => admin(`insert into gimi_launch_private.rate_windows (actor, kind, window_at, seconds, used) values (${q(uid)}, ${q(kind)}, to_timestamp(floor(extract(epoch from clock_timestamp()) / ${seconds}) * ${seconds}), ${seconds}, ${cap}) on conflict (actor, kind, seconds, window_at) do update set used = excluded.used`);
const notes = (uid, like = 'Идеи для ГИММИ%') => JSON.parse(admin(`select coalesce(jsonb_agg(to_jsonb(n) order by n.created_at), '[]'::jsonb) from public.notifications n where recipient_id = ${q(uid)} and title like ${q(like)}`));
const needLogin = r => r?.code === '42501' && /Войдите/.test(r.error || '');
const forbidden = r => r?.code === '42501';
const gone = r => /Идея недоступна/.test(r?.error || '');
const invalid = (r, text) => r?.code === '22023' && (!text || text.test(r.error || ''));
const quota = uid => run(uid, `select public.gimi_journey_v59('quota', '{}'::jsonb)`);

const [author, other, third, outsider, mod, mod2, limited, leaving, voter, nameless] = ['author', 'other', 'third', 'outsider', 'mod', 'mod2', 'limited', 'leaving', 'voter', 'nameless'].map(name => user(name));
for (const id of [mod, mod2]) admin(`insert into public.hochu_admins (user_id) values (${q(id)}) on conflict do nothing`);
const crowd = Array.from({ length: 8 }, (_, n) => user('crowd' + n));

(async () => {
  calm();
  // ───────────────────────── 1. Закрытые данные и права вызова ─────────────────────────
  section('1. Прямой доступ к данным и права вызова');
  for (const table of ['ideas', 'votes', 'reports', 'events', 'notices']) {
    check(`таблица ${table}: гость и вошедший не читают и не пишут напрямую`, [null, author].every(uid => /permission denied/.test(run(uid, `select count(*) from gimi_v126_private.${table}`).error || ''))
      && /permission denied/.test(run(author, `delete from gimi_v126_private.${table}`).error || ''));
  }
  check('на всех таблицах раздела включена защита строк, политик и прав для гостя и вошедшего нет',
    num(`select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'gimi_v126_private' and c.relkind = 'r' and c.relrowsecurity`) === 5
    && num(`select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'gimi_v126_private'`) === 0
    && num(`select count(*) from information_schema.role_table_grants where table_schema = 'gimi_v126_private' and grantee in ('anon', 'authenticated', 'PUBLIC')`) === 0);
  check('служебные функции закрытой схемы гостю и вошедшему недоступны', [null, author].every(uid => /permission denied/.test(run(uid, `select gimi_v126_private.author_name(${q(author)})`).error || ''))
    && /permission denied/.test(run(author, `select gimi_v126_private.note(${q(other)}, ${q(randomUUID())}, 'x', 'y')`).error || '')
    && num(`select count(*) from pg_proc p where p.pronamespace = 'gimi_v126_private'::regnamespace and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`) === 0);
  check('функция раздела: вызов разрешён гостю и вошедшему, определение с пустым путём поиска',
    one(`select has_function_privilege('anon', 'public.gimi_ideas_v126(text, jsonb)', 'execute') and has_function_privilege('authenticated', 'public.gimi_ideas_v126(text, jsonb)', 'execute')`) === 't'
    && one(`select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid = 'public.gimi_ideas_v126(text, jsonb)'::regprocedure`) === 't'
    && num(`select count(*) from pg_proc p where (p.pronamespace = 'gimi_v126_private'::regnamespace or p.oid = 'public.gimi_ideas_v126(text, jsonb)'::regprocedure) and not coalesce(p.proconfig @> array['search_path=""'], false)`) === 0);
  const guestEmpty = api(null, 'list');
  check('гость читает список без входа', Array.isArray(guestEmpty.items) && guestEmpty.signed_in === false && guestEmpty.can_post === false && guestEmpty.admin === false && guestEmpty.mine_total === null, guestEmpty);
  for (const [action, data] of [['create', { token: randomUUID(), title: 'Идея гостя без входа', description: DESC }], ['vote', { id: randomUUID(), on: true }], ['report', { id: randomUUID(), reason: 'spam' }],
    ['update', { id: randomUUID(), title: 'Новое название идеи', description: DESC }], ['delete', { id: randomUUID() }], ['notice_target', { id: randomUUID() }],
    ['admin_set', { id: randomUUID(), status: 'done' }], ['admin_hide', { id: randomUUID(), hidden: true, reason: 'Причина' }], ['admin_dismiss', { id: randomUUID() }]]) {
    check(`гость: действие ${action} требует входа`, needLogin(api(null, action, data)));
  }
  check('гость: «мои идеи» и служебные списки закрыты', needLogin(api(null, 'list', { scope: 'mine' })) && forbidden(api(null, 'list', { scope: 'hidden' })) && forbidden(api(null, 'list', { scope: 'reported' })));
  check('неизвестное действие и некорректные параметры отклоняются', invalid(api(author, 'drop_all')) && invalid(run(author, `select public.gimi_ideas_v126(null, '{}'::jsonb)`)) && invalid(run(author, `select public.gimi_ideas_v126('list', '[1,2]'::jsonb)`))
    && invalid(api(author, 'list', { scope: 'everything' })) && invalid(api(author, 'list', { sort: 'random' })) && invalid(api(author, 'list', { status: 'closed' })));
  check('пользователь не открывает служебные списки и действия администрации', forbidden(api(author, 'list', { scope: 'hidden' })) && forbidden(api(author, 'list', { scope: 'reported' }))
    && [['admin_set', { id: randomUUID(), status: 'done' }], ['admin_hide', { id: randomUUID(), hidden: true, reason: 'Причина' }], ['admin_dismiss', { id: randomUUID() }]].every(([a, d]) => /только администрации/.test(api(outsider, a, d).error || '')));

  // ───────────────────────── 2. Создание идеи ─────────────────────────
  section('2. Создание идеи: проверки, повтор запроса, одинаковые названия');
  const quotaBefore = quota(author), wishesBefore = num(`select count(*) from public.requests where buyer_id = ${q(author)}`);
  const T1 = `Тёмная тема оформления ${mark}`, token1 = randomUUID();
  const first = api(author, 'create', { token: token1, title: '  ' + T1 + '  ', description: 'Хочется тёмную тему для вечернего просмотра ленты.\r\n\r\n\r\n\r\nИ чтобы она включалась по расписанию.  ' });
  check('автор создаёт идею: статус «Новое», голосов нет, текст приведён в порядок', first.created === true && first.repeated === false && first.idea.status === 'new' && first.idea.votes === 0 && first.idea.mine === true
    && first.idea.can_edit === true && first.idea.can_delete === true && first.idea.title === T1 && first.idea.description === 'Хочется тёмную тему для вечернего просмотра ленты.\n\nИ чтобы она включалась по расписанию.' && first.idea.voted === false && first.idea.reply === null, first);
  const I1 = first.idea.id;
  const again = api(author, 'create', { token: token1, title: T1, description: 'Хочется тёмную тему для вечернего просмотра ленты.\n\nИ чтобы она включалась по расписанию.' });
  check('повтор запроса с той же меткой возвращает ту же идею и не создаёт вторую', again.created === true && again.repeated === true && again.idea.id === I1 && num(`select count(*) from gimi_v126_private.ideas where author_id = ${q(author)}`) === 1, again);
  check('повтор не расходует суточный лимит идей', used(author, 'idea_create_v126') === 1);
  const token2 = randomUUID(), T2 = `Поиск желаний по нескольким городам ${mark}`;
  const burst = await together(Array.from({ length: 6 }, () => [author, sqlOf('create', { token: token2, title: T2, description: DESC })]));
  check('шесть одновременных запросов с одной меткой (двойное нажатие) создают одну идею', burst.every(r => r.created === true) && new Set(burst.map(r => r.idea?.id)).size === 1 && burst.filter(r => r.repeated === false).length === 1
    && num(`select count(*) from gimi_v126_private.ideas where author_id = ${q(author)} and title = ${q(T2)}`) === 1 && used(author, 'idea_create_v126') === 2, burst.map(r => r.error || [r.created, r.repeated]));
  const I2 = burst[0].idea.id;
  check('без метки отправки идея не создаётся', invalid(api(author, 'create', { title: 'Идея без метки отправки', description: DESC }), /метки отправки/) && invalid(api(author, 'create', { token: 'не метка', title: 'Идея без метки отправки', description: DESC })));
  check('границы длины названия и описания', invalid(make(author, 'Мало'), /Название — от 5 до 120/) && invalid(make(author, 'Д'.repeat(60) + ' ' + 'л'.repeat(60)), /Название — от 5 до 120/)
    && invalid(make(author, 'Нормальное название идеи', 'Коротко'), /Описание — от 20 до 2000/) && invalid(make(author, 'Нормальное название идеи', 'слово и ещё слово '.repeat(120)), /Описание — от 20 до 2000/));
  const dup = make(other, `  тёмная ТЕМА, оформления! ${mark}`);
  check('то же название от другого автора (регистр, знаки) не публикуется: предлагается существующая идея', dup.created === false && dup.reason === 'duplicate' && dup.existing?.id === I1 && dup.existing.mine === false && used(other, 'idea_create_v126') === 0, dup);
  const dupOwn = make(author, T1.replace('Тёмная', 'Темная'));
  check('автор не создаёт вторую идею с тем же названием («ё» и «е» равны)', dupOwn.created === false && dupOwn.reason === 'duplicate' && dupOwn.existing?.id === I1 && dupOwn.existing.mine === true, dupOwn);
  const T3 = `Одновременная идея двух авторов ${mark}`;
  const race = await together([[other, sqlOf('create', { token: randomUUID(), title: T3, description: DESC })], [third, sqlOf('create', { token: randomUUID(), title: '  ' + T3.replace('Одновременная', 'одновременная').replace(' двух', ',  двух'), description: DESC + ' Вторая формулировка.' })],
    [outsider, sqlOf('create', { token: randomUUID(), title: T3 + '!', description: DESC })]]);
  check('одинаковое название одновременно от трёх авторов: опубликована одна идея, остальным показана она же',
    race.filter(r => r.created === true).length === 1 && race.filter(r => r.created === false && r.reason === 'duplicate').length === 2
    && num(`select count(*) from gimi_v126_private.ideas where title_key = gimi_v126_private.title_key(${q(T3)})`) === 1, race.map(r => r.error || [r.created, r.reason]));
  const third3 = make(author, `Третья идея автора за сутки ${mark}`);
  const fourth = make(author, `Четвёртая идея автора за сутки ${mark}`);
  check('четвёртая идея за сутки отклоняется с понятным текстом и сроком', third3.created === true && fourth.code === 'P0001' && /не больше 3 идей за сутки\. Повторите (примерно через \d+ (ч|мин)\.|через минуту\.)/.test(fourth.error || '')
    && num(`select count(*) from gimi_v126_private.ideas where author_id = ${q(author)}`) === 3, fourth);
  const quotaAfter = quota(author);
  check('идеи не расходуют лимит желаний и не создают желаний', Number.isFinite(Number(quotaBefore.used)) && Number(quotaAfter.used) === Number(quotaBefore.used) && Number(quotaAfter.remaining) === Number(quotaBefore.remaining)
    && num(`select count(*) from public.requests where buyer_id = ${q(author)}`) === wishesBefore, { quotaBefore, quotaAfter });

  // ───────────────────────── 3. Автоматическая проверка текста ─────────────────────────
  section('3. Спам и личные данные: понятный отказ до публикации');
  calm();
  const before3 = num('select count(*) from gimi_v126_private.ideas');
  const refuse = (name, title, description, pattern) => { const r = make(third, title, description); check(name, r.code === '22023' && pattern.test(r.error || ''), r); };
  refuse('телефон в описании', `Связь с автором идеи ${mark}`, 'Позвоните мне, расскажу подробнее: +7 (912) 345-67-89, после шести вечера.', /Уберите номер телефона из описания/);
  refuse('телефон в названии', '8 912 345 67 89 звоните по идее', DESC, /Уберите номер телефона из названия/);
  refuse('телефон, разбитый невидимыми символами', `Связь с автором идеи ${mark}`, 'Пишите на номер 8912​345​6789 в любое время, расскажу про идею.', /номер телефона/);
  refuse('адрес почты', `Связь с автором идеи ${mark}`, 'Подробности пришлю письмом, пишите: ivan.petrov@example.ru — отвечу сразу.', /адрес электронной почты из описания/);
  refuse('адрес почты, записанный через (at)', `Связь с автором идеи ${mark}`, 'Подробности пришлю письмом, пишите: ivan (at) example.ru — отвечу сразу.', /адрес электронной почты/);
  refuse('ссылка', `Сделайте как на другом сайте ${mark}`, 'Посмотрите, как сделано тут: https://example.com/page — хочется так же.', /Уберите ссылку из описания/);
  refuse('ссылка на мессенджер', `Сделайте канал с новостями ${mark}`, 'Подписывайтесь и обсуждайте идею: https://outside.example/news — там все подробности.', /Уберите ссылку/);
  refuse('ник в мессенджере', `Связь с автором идеи ${mark}`, 'Напишите мне в мессенджер @ivan_petrov, расскажу про идею подробнее.', /ник в мессенджере/);
  refuse('название заглавными буквами', 'СРОЧНО СДЕЛАЙТЕ СКИДКИ ВСЕМ', DESC, /заглавными буквами/);
  refuse('повторяющиеся символы', 'Сделайте ааааааааа скидки', DESC, /повторяющиеся подряд символы/);
  refuse('название без слов', '12345 !!! 67', DESC, /Напишите название словами/);
  refuse('описание повторяет название', `Сделайте удобный поиск по сайту ${mark}`, `Сделайте удобный поиск по сайту ${mark}`, /Опишите идею подробнее/);
  refuse('описание из одного слова', `Сделайте удобный поиск ${mark}`, 'поиск поиск поиск поиск поиск', /Опишите идею подробнее/);
  check('отклонённые тексты не сохранены и не расходуют лимит', num('select count(*) from gimi_v126_private.ideas') === before3 && used(third, 'idea_create_v126') === 0);
  const plainText = make(third, `Фильтр по цене и году выпуска ${mark}`, 'Моя собака гуляет. Но хочется фильтр по цене от 1000 до 50000 рублей и по году, например с 2020 по 2026, версия v126.');
  check('обычный текст с числами и словами «собака», «точка» принимается', plainText.created === true, plainText);

  // ───────────────────────── 4. Чтение без входа и данные автора ─────────────────────────
  section('4. Гость и другой пользователь: только отображаемое имя автора');
  const guestList = api(null, 'list', { q: mark, limit: 30 });
  const guestText = JSON.stringify(guestList) + JSON.stringify(api(null, 'get', { id: I1 })) + JSON.stringify(api(null, 'similar', { title: T1 }));
  const authorMail = one(`select email from auth.users where id = ${q(author)}`);
  check('гость видит опубликованные идеи', guestList.total >= 5 && guestList.items.some(x => x.id === I1), guestList.total);
  check('в ответах гостю нет идентификаторов и почты авторов, служебных полей', ![author, other, third, outsider].some(id => guestText.includes(id)) && !guestText.includes(authorMail) && !/author_id|reports_new|hidden_at|hidden_reason|client_token|"reports"|"events"/.test(guestText));
  const g1 = api(null, 'get', { id: I1 }).idea;
  check('гость: автор показан отображаемым именем, своих отметок нет', g1.author === 'Тест author' && g1.mine === false && g1.voted === false && g1.reported === false && g1.can_edit === false && g1.can_delete === false && g1.hidden === false, g1);
  const userText = JSON.stringify(api(other, 'get', { id: I1 })) + JSON.stringify(api(other, 'list', { q: mark, limit: 30 }));
  check('другому пользователю тоже не отдаются идентификатор автора, жалобы и журнал', !userText.includes(author) && !/author_id|reports_new|"reports"|"events"/.test(userText));
  admin(`update public.profiles set display_name = 'Пользователь' where id = ${q(nameless)}`);
  const N1 = seed(nameless, `Идея автора без имени ${mark}`);
  check('имя по умолчанию заменяется на «Пользователь ГИММИ»', api(null, 'get', { id: N1.id }).idea.author === 'Пользователь ГИММИ');
  admin(`update public.profiles set display_name = '+7 912 345-67-89' where id = ${q(nameless)}`);
  check('имя, похожее на телефон, не показывается', api(null, 'get', { id: N1.id }).idea.author === 'Пользователь ГИММИ');
  admin(`update public.profiles set display_name = 'ivan@example.ru' where id = ${q(nameless)}`);
  check('имя, похожее на почту, не показывается', api(other, 'get', { id: N1.id }).idea.author === 'Пользователь ГИММИ');
  admin(`update public.profiles set display_name = '   ' where id = ${q(nameless)}`);
  check('пустое имя заменяется на «Пользователь ГИММИ»', api(null, 'list', { q: 'без имени ' + mark }).items[0]?.author === 'Пользователь ГИММИ');
  check('несуществующая идея и некорректный идентификатор: «недоступна»', gone(api(null, 'get', { id: randomUUID() })) && gone(api(other, 'get', { id: 'abc' })) && gone(api(other, 'get', {})));

  // ───────────────────────── 5. Голоса ─────────────────────────
  section('5. Голоса: один аккаунт — один голос, повтор и гонки');
  calm();
  const v1 = api(other, 'vote', { id: I1, on: true });
  check('пользователь поддерживает идею', v1.voted === true && v1.votes === 1 && v1.changed === true && counter(I1) === 1, v1);
  const v2 = api(other, 'vote', { id: I1, on: true });
  check('повторная поддержка ничего не меняет и не расходует лимит', v2.voted === true && v2.votes === 1 && v2.changed === false && votesOf(I1) === 1 && used(other, 'idea_vote_v126') === 1, v2);
  check('«мой голос» виден только самому голосовавшему', api(other, 'get', { id: I1 }).idea.voted === true && api(third, 'get', { id: I1 }).idea.voted === false && api(null, 'get', { id: I1 }).idea.voted === false
    && api(other, 'list', { q: mark, limit: 30 }).items.find(x => x.id === I1).voted === true && api(third, 'list', { q: mark, limit: 30 }).items.find(x => x.id === I1).voted === false);
  const v3 = api(other, 'vote', { id: I1, on: false });
  const v4 = api(other, 'vote', { id: I1, on: false });
  check('снятие голоса и повторное снятие', v3.voted === false && v3.votes === 0 && v3.changed === true && v4.voted === false && v4.votes === 0 && v4.changed === false && counter(I1) === 0, [v3, v4]);
  check('без явного «поставить или снять» запрос отклоняется', invalid(api(other, 'vote', { id: I1 })) && invalid(api(other, 'vote', { id: I1, on: 'yes' })) && votesOf(I1) === 0);
  check('голос за несуществующую идею: «недоступна»', gone(api(other, 'vote', { id: randomUUID(), on: true })));
  const own = api(author, 'vote', { id: I1, on: true });
  check('автор может поддержать свою идею — это обычный голос', own.voted === true && own.votes === 1, own);
  api(author, 'vote', { id: I1, on: false });
  const same = await together(Array.from({ length: 8 }, () => [other, sqlOf('vote', { id: I1, on: true })]));
  check('восемь одновременных «Поддержать» от одного аккаунта дают один голос', same.every(r => r.voted === true) && same.filter(r => r.changed === true).length === 1 && votesOf(I1) === 1 && counter(I1) === 1 && used(other, 'idea_vote_v126') === 2, same.map(r => r.error || [r.changed, r.votes]));
  const many = await together(crowd.map(uid => [uid, sqlOf('vote', { id: I1, on: true })]));
  check('восемь разных аккаунтов голосуют одновременно: счётчик равен числу голосов', many.every(r => r.voted === true && r.changed === true) && votesOf(I1) === 9 && counter(I1) === 9, many.map(r => r.error || r.votes));
  const mixed = await together([...crowd.slice(0, 4).map(uid => [uid, sqlOf('vote', { id: I1, on: false })]), ...[third, outsider, mod].map(uid => [uid, sqlOf('vote', { id: I1, on: true })]), [other, sqlOf('vote', { id: I1, on: false })], [other, sqlOf('vote', { id: I1, on: true })], [other, sqlOf('vote', { id: I1, on: false })]]);
  check('одновременные голоса и снятия: ошибок нет, счётчик равен числу строк голосов', mixed.every(r => !r.error) && counter(I1) === votesOf(I1) && [7, 8].includes(counter(I1)), { errors: mixed.filter(r => r.error), counter: counter(I1), rows: votesOf(I1) });
  const flip = await together(Array.from({ length: 10 }, (_, n) => [voter, sqlOf('vote', { id: I2, on: n % 2 === 0 })]));
  const flipState = api(voter, 'get', { id: I2 }).idea;
  check('десять одновременных переключений одного аккаунта: итог согласован', flip.every(r => !r.error) && counter(I2) === votesOf(I2) && counter(I2) === (flipState.voted ? 1 : 0), { counter: counter(I2), rows: votesOf(I2), voted: flipState.voted });
  api(voter, 'vote', { id: I2, on: true });
  calm(); fill(voter, 'idea_vote_v126', 3600, 60);
  const capped = api(voter, 'vote', { id: I1, on: true });
  check('лимит голосов за час: новый голос отклонён с понятным текстом, счётчик не изменился', capped.code === 'P0001' && /Слишком много голосов за час\. Повторите/.test(capped.error || '') && api(voter, 'get', { id: I1 }).idea.voted === false && counter(I1) === votesOf(I1), capped);
  check('при исчерпанном лимите снять голос и повторить уже отданный голос можно', api(voter, 'vote', { id: I2, on: true }).changed === false && api(voter, 'vote', { id: I2, on: false }).voted === false && counter(I2) === votesOf(I2));
  calm();
  check('голоса не расходуют лимит желаний', Number(quota(other).used) === 0 && num(`select count(*) from public.requests where buyer_id = ${q(other)}`) === 0);
  check('счётчики голосов всех идей равны числу строк голосов', consistent());

  // ───────────────────────── 6. Поиск, сортировка, фильтр, страницы ─────────────────────────
  section('6. Поиск, сортировка, фильтр по статусу, страницы');
  const word = 'лента' + mark;
  const many6 = [];
  for (let n = 0; n < 12; n += 1) many6.push(seed(crowd[n % crowd.length], `Улучшение номер ${n + 1} для раздела ${word}`, n === 4 ? 'В описании встречается редкое слово квазимодо' + mark + ', больше нигде его нет, это проверка поиска.' : DESC));
  calm();
  for (const [n, count] of [[2, 3], [7, 5], [9, 1]]) for (const uid of crowd.slice(0, count)) api(uid, 'vote', { id: many6[n].id, on: true });
  calm();
  api(mod, 'admin_set', { id: many6[0].id, status: 'reviewing' }); api(mod, 'admin_set', { id: many6[1].id, status: 'in_progress' }); api(mod, 'admin_set', { id: many6[3].id, status: 'done', release_note: 'v126' });
  const all6 = api(null, 'list', { q: word, limit: 30 });
  check('поиск по слову находит все двенадцать идей', all6.total === 12 && all6.items.length === 12, all6.total);
  check('сортировка «сначала новые»', all6.items.map(x => x.id).join() === [...many6].reverse().map(x => x.id).join());
  const byVotes = api(null, 'list', { q: word, sort: 'votes', limit: 30 });
  check('сортировка «по числу голосов», при равенстве — новые выше', byVotes.items.slice(0, 3).map(x => x.id).join() === [many6[7].id, many6[2].id, many6[9].id].join() && byVotes.items.slice(0, 3).map(x => x.votes).join() === '5,3,1'
    && byVotes.items.slice(3).map(x => x.id).join() === [...many6].reverse().filter((x, n) => ![7, 2, 9].includes(11 - n)).map(x => x.id).join(), byVotes.items.map(x => x.votes));
  check('фильтр по статусу', ['reviewing', 'in_progress', 'done'].every((status, n) => { const r = api(null, 'list', { q: word, status }); return r.total === 1 && r.items[0].id === many6[[0, 1, 3][n]].id && r.items[0].status === status; })
    && api(null, 'list', { q: word, status: 'new' }).total === 9);
  const pages = [0, 5, 10].map(offset => api(null, 'list', { q: word, offset, limit: 5 }));
  check('страницы по пять: без повторов и пропусков, общее число верное', pages.every(p => p.total === 12 && p.limit === 5) && pages.map(p => p.items.length).join() === '5,5,2'
    && new Set(pages.flatMap(p => p.items.map(x => x.id))).size === 12 && pages.flatMap(p => p.items.map(x => x.id)).join() === all6.items.map(x => x.id).join());
  const beyond = api(null, 'list', { q: word, offset: 500, limit: 5 });
  check('страница за пределами списка пуста, общее число сохраняется', beyond.items.length === 0 && beyond.total === 12);
  check('размер страницы ограничен сервером', api(null, 'list', { limit: 100000 }).limit === 30 && api(null, 'list', { limit: 0 }).limit === 1 && api(null, 'list', { limit: 'много' }).limit === 10 && api(null, 'list', { offset: -5 }).offset === 0);
  check('поиск по слову из описания', (r => r.total === 1 && r.items[0].id === many6[4].id)(api(null, 'list', { q: 'квазимодо' + mark })));
  check('поиск не зависит от регистра, «ё» и окончания слова', (r => r.items.some(x => x.id === I1))(api(null, 'list', { q: `ТЕМНУЮ тему ${mark}`, limit: 30 })) && (r => r.items.some(x => x.id === I1))(api(null, 'list', { q: `оформление тёмной ${mark}`, limit: 30 })));
  check('все слова запроса должны встретиться', api(null, 'list', { q: `${word} квазимодо${mark}` }).total === 1 && api(null, 'list', { q: `${word} несуществующееслово` }).total === 0);
  check('слишком короткий запрос не ищется и помечается', (r => r.total === 0 && r.short_query === true)(api(null, 'list', { q: 'я' })) && (r => r.total === 0 && r.short_query === true)(api(null, 'list', { q: '!!!' })));
  check('знаки шаблонов и кавычки в запросе — обычный текст', api(null, 'list', { q: '%' }).short_query === true && api(null, 'list', { q: '_____' }).short_query === true && api(null, 'list', { q: `100% ${word}` }).total === 0
    && (r => !r.error && r.total === 0)(api(null, 'list', { q: `'; drop table x; -- ${word}` })) && api(null, 'list', { q: word }).total === 12);
  check('длинное описание в списке сокращено, в карточке — целиком', (() => { calm(); const long = seed(other, `Идея с длинным описанием ${mark}`, 'Очень подробное описание идеи. '.repeat(20)); const inList = api(null, 'list', { q: 'длинным описанием ' + mark }).items[0]; const full = api(null, 'get', { id: long.id }).idea;
    return inList.long === true && inList.description.length <= 280 && inList.description.endsWith('…') && full.long === false && full.description.length > 500; })());
  const mine6 = api(crowd[0], 'list', { scope: 'mine', limit: 30 });
  check('«мои идеи»: только свои, счётчик совпадает', mine6.items.length === 2 && mine6.items.every(x => x.mine === true) && mine6.mine_total === 2 && mine6.total === 2, mine6.total);

  // ───────────────────────── 7. Похожие идеи ─────────────────────────
  section('7. Похожие идеи перед созданием');
  const sim = api(third, 'similar', { title: `Добавьте тёмную тему ${mark}` });
  check('похожая идея находится по словам названия с другим окончанием', sim.items.some(x => x.id === I1), sim.items.map(x => x.title));
  check('в похожих не больше пяти идей, самые близкие и популярные — выше', (r => r.items.length === 5 && r.items[0].id === many6[7].id)(api(third, 'similar', { title: `Улучшение раздела ${word}` })));
  check('несвязанное название и служебные слова ничего не находят', api(third, 'similar', { title: 'Абсолютно постороннее предложение ' + randomUUID().slice(0, 8) }).items.length === 0 && api(third, 'similar', { title: 'сделайте пожалуйста для сайта' }).items.length === 0 && api(third, 'similar', {}).items.length === 0);
  check('при правке собственная идея из похожих исключается', !api(author, 'similar', { title: T1, id: I1 }).items.some(x => x.id === I1) && api(author, 'similar', { title: T1 }).items.some(x => x.id === I1));
  check('похожие идеи доступны гостю без данных автора', (r => r.items.length > 0 && !JSON.stringify(r).includes(author) && !/author_id/.test(JSON.stringify(r)))(api(null, 'similar', { title: T1 })));

  // ───────────────────────── 8. Правка и удаление автором ─────────────────────────
  section('8. Автор: правка и удаление в разумных пределах');
  calm();
  const E = seed(other, `Идея для правки автором ${mark}`);
  const edited = api(other, 'update', { id: E.id, title: `Идея после правки автором ${mark}`, description: DESC + ' Добавлено уточнение про мобильную версию.', revision: E.revision });
  check('автор меняет название и описание: версия растёт, отметка «изменено» есть', edited.changed === true && edited.idea.title === `Идея после правки автором ${mark}` && edited.idea.revision === E.revision + 1 && !!edited.idea.edited_at, edited);
  check('поиск и подбор похожих видят новый текст', api(null, 'list', { q: 'уточнение мобильную ' + mark }).total === 1 && api(null, 'list', { q: 'для правки автором ' + mark }).total === 0);
  const sameText = api(other, 'update', { id: E.id, title: `Идея после правки автором ${mark}`, description: DESC + ' Добавлено уточнение про мобильную версию.', revision: edited.idea.revision });
  check('сохранение без изменений ничего не меняет', sameText.changed === false && row(E.id).revision === edited.idea.revision && used(other, 'idea_edit_v126') === 1, sameText);
  const stale = api(other, 'update', { id: E.id, title: `Устаревшая правка идеи ${mark}`, description: DESC, revision: E.revision });
  check('правка по устаревшей версии отклоняется', stale.code === '40001' && /Идея изменилась/.test(stale.error || '') && row(E.id).title === `Идея после правки автором ${mark}`, stale);
  check('чужую идею нельзя изменить и убрать', [third, outsider, mod].every(uid => forbidden(api(uid, 'update', { id: E.id, title: `Чужая правка идеи ${mark}`, description: DESC })) && /только её автор/.test(api(uid, 'delete', { id: E.id }).error || '')) && !!row(E.id));
  check('правка проходит ту же проверку личных данных и спама', invalid(api(other, 'update', { id: E.id, title: `Идея после правки автором ${mark}`, description: 'Звоните, расскажу подробнее: 8 (912) 345-67-89, жду звонка.' }), /номер телефона/)
    && invalid(api(other, 'update', { id: E.id, title: 'КРИЧАЩЕЕ НАЗВАНИЕ ИДЕИ', description: DESC }), /заглавными/) && invalid(api(other, 'update', { id: E.id, title: 'Мало', description: DESC }), /Название/));
  const toDup = api(other, 'update', { id: E.id, title: T1, description: DESC });
  check('название нельзя сменить на уже существующее', toDup.changed === false && toDup.reason === 'duplicate' && toDup.existing?.id === I1 && row(E.id).title !== T1, toDup);
  fill(other, 'idea_edit_v126', 3600, 10);
  const editCap = api(other, 'update', { id: E.id, title: `Ещё одна правка идеи ${mark}`, description: DESC });
  check('лимит правок за час', editCap.code === 'P0001' && /Слишком много правок идей за час/.test(editCap.error || ''), editCap);
  calm();
  api(third, 'vote', { id: E.id, on: true }); api(third, 'report', { id: E.id, reason: 'spam' });
  api(mod, 'admin_set', { id: E.id, status: 'reviewing' });
  const lockedEdit = api(other, 'update', { id: E.id, title: `Правка после рассмотрения ${mark}`, description: DESC }), lockedDelete = api(other, 'delete', { id: E.id });
  check('после смены статуса автор не меняет и не убирает идею', /уже рассматривает идею/.test(lockedEdit.error || '') && /уже рассматривает идею/.test(lockedDelete.error || '') && api(other, 'get', { id: E.id }).idea.can_edit === false && api(other, 'get', { id: E.id }).idea.can_delete === false);
  api(mod, 'admin_set', { id: E.id, status: 'new', reply: 'Спасибо, обсудим на ближайшей встрече.' });
  check('после официального ответа текст тоже не меняется, даже при статусе «Новое»', /уже рассматривает идею или ответила/.test(api(other, 'update', { id: E.id, title: `Правка после ответа ${mark}`, description: DESC }).error || ''));
  const R = seed(other, `Идея, которую автор уберёт ${mark}`);
  api(third, 'vote', { id: R.id, on: true }); api(third, 'report', { id: R.id, reason: 'abuse' });
  const removed = api(other, 'delete', { id: R.id }), removedAgain = api(other, 'delete', { id: R.id });
  check('автор убирает свою новую идею вместе с голосами и жалобами; повтор безопасен', removed.deleted === true && removed.repeated === false && removedAgain.deleted === true && removedAgain.repeated === true && row(R.id) === null
    && num(`select count(*) from gimi_v126_private.votes where idea_id = ${q(R.id)}`) + num(`select count(*) from gimi_v126_private.reports where idea_id = ${q(R.id)}`) + num(`select count(*) from gimi_v126_private.events where idea_id = ${q(R.id)}`) === 0 && gone(api(null, 'get', { id: R.id })), [removed, removedAgain]);

  // ───────────────────────── 9. Администрация: статус и ответ ─────────────────────────
  section('9. Статус и официальный ответ: только администрация, уведомление автору');
  calm();
  admin(`delete from public.notifications where recipient_id = ${q(author)}`);
  for (const uid of [author, other, outsider]) check(`пользователь не меняет статус и ответ (${uid === author ? 'автор' : uid === other ? 'другой пользователь' : 'посторонний'})`, /только администрации/.test(api(uid, 'admin_set', { id: I1, status: 'done', reply: 'Сам себе ответил' }).error || '') && row(I1).status === 'new' && row(I1).admin_reply === null);
  const s1 = api(mod, 'admin_set', { id: I1, status: 'reviewing', revision: row(I1).revision });
  const n1 = notes(author);
  check('администрация переводит идею в «Рассматриваем»; автор получает уведомление', s1.changed === true && s1.idea.status === 'reviewing' && !!s1.idea.status_changed_at && n1.length === 1 && n1[0].title === 'Идеи для ГИММИ · статус изменён' && n1[0].body.includes(T1) && n1[0].body.includes('«Рассматриваем»') && n1[0].read_at === null && n1[0].offer_id === null && n1[0].request_id === null, [s1, n1]);
  const target = api(author, 'notice_target', { id: n1[0].id });
  check('уведомление ведёт к идее только получателя', target.idea_id === I1 && api(other, 'notice_target', { id: n1[0].id }).idea_id === null && api(author, 'notice_target', { id: randomUUID() }).idea_id === null, target);
  const s2 = api(mod, 'admin_set', { id: I1, status: 'reviewing', reply: 'Идея интересная, изучаем.\n\nВернёмся с ответом.' });
  const n2 = notes(author);
  check('официальный ответ сохранён и виден всем; непрочитанное уведомление обновлено, а не продублировано', s2.changed === true && s2.idea.reply === 'Идея интересная, изучаем.\n\nВернёмся с ответом.' && !!s2.idea.replied_at && api(null, 'get', { id: I1 }).idea.reply === s2.idea.reply
    && n2.length === 1 && n2[0].id === n1[0].id && n2[0].title === 'Идеи для ГИММИ · ответ администрации' && n2[0].body.includes('Есть ответ администрации'), n2);
  const s3 = api(mod, 'admin_set', { id: I1, status: 'reviewing', reply: 'Идея интересная, изучаем.\n\nВернёмся с ответом.' });
  check('повтор без изменений ничего не меняет и не шлёт уведомление', s3.changed === false && row(I1).revision === s2.idea.revision && notes(author).length === 1 && notes(author)[0].created_at === n2[0].created_at);
  admin(`update public.notifications set read_at = now() where id = ${q(n1[0].id)}`);
  check('версию или пояснение о выпуске нельзя указать не для «Готово»', invalid(api(mod, 'admin_set', { id: I1, status: 'in_progress', reply: s2.idea.reply, release_note: 'v126' }), /только для статуса «Готово»/) && row(I1).status === 'reviewing');
  const s4 = api(mod, 'admin_set', { id: I1, status: 'in_progress', reply: s2.idea.reply });
  const s5 = api(mod2, 'admin_set', { id: I1, status: 'done', reply: 'Сделали: тёмная тема включается в настройках.', release_note: '  v126, раздел «Настройки»  ', revision: s4.idea.revision });
  const n5 = notes(author);
  check('«В работе» → «Готово» с версией сайта; после прочтения приходит новое уведомление', s4.idea.status === 'in_progress' && s5.idea.status === 'done' && s5.idea.release_note === 'v126, раздел «Настройки»' && api(null, 'get', { id: I1 }).idea.release_note === 'v126, раздел «Настройки»'
    && n5.length === 2 && n5[1].read_at === null && n5[1].title === 'Идеи для ГИММИ · статус изменён' && n5[1].body.includes('«Готово»') && n5[1].body.includes('Выпущено: v126, раздел «Настройки».') && api(author, 'notice_target', { id: n5[1].id }).idea_id === I1, [s5, n5]);
  const staleSet = api(mod, 'admin_set', { id: I1, status: 'new', revision: s4.idea.revision });
  check('изменение по устаревшей версии карточки отклоняется', staleSet.code === '40001' && row(I1).status === 'done', staleSet);
  const s6 = api(mod, 'admin_set', { id: I1, status: 'in_progress', reply: s5.idea.reply });
  check('при уходе из «Готово» пояснение о выпуске снимается', s6.idea.status === 'in_progress' && s6.idea.release_note === null && row(I1).release_note === null, s6);
  check('некорректные значения статуса и длины отклоняются', invalid(api(mod, 'admin_set', { id: I1, status: 'closed' }), /Выберите статус/) && invalid(api(mod, 'admin_set', { id: I1 })) && invalid(api(mod, 'admin_set', { id: I1, status: 'done', reply: 'о'.repeat(2001) }), /до 2000/)
    && invalid(api(mod, 'admin_set', { id: I1, status: 'done', release_note: 'в'.repeat(301) }), /до 300/) && /Идея не найдена/.test(api(mod, 'admin_set', { id: randomUUID(), status: 'done' }).error || ''));
  const adminView = api(mod, 'get', { id: I1 });
  check('администрация видит журнал изменений и автора; пользователь — нет', adminView.admin === true && adminView.idea.author_id === author && Array.isArray(adminView.reports) && adminView.events.some(e => e.kind === 'status' && e.from === 'in_progress' && e.to === 'done' && e.by_admin === true)
    && adminView.events.some(e => e.kind === 'reply') && adminView.events.some(e => e.kind === 'created') && api(author, 'get', { id: I1 }).events === undefined && api(author, 'get', { id: I1 }).idea.author_id === undefined);
  calm();
  const M = seed(mod, `Идея самой администрации ${mark}`);
  api(mod, 'admin_set', { id: M.id, status: 'done', reply: 'Сделано.' });
  check('администратор не получает уведомление о собственной идее', notes(mod).length === 0);
  api(mod2, 'admin_set', { id: M.id, status: 'done', reply: 'Сделано и выпущено.', release_note: 'v126' });
  check('а об изменении другим администратором — получает', notes(mod).length === 1 && notes(mod)[0].title === 'Идеи для ГИММИ · ответ администрации');
  admin(`delete from public.hochu_admins where user_id = ${q(mod2)}`);
  check('снятые права администратора перестают действовать сразу', forbidden(api(mod2, 'admin_set', { id: I1, status: 'new' })) && api(mod2, 'get', { id: I1 }).admin === false && api(mod2, 'get', { id: I1 }).idea.author_id === undefined);
  admin(`insert into public.hochu_admins (user_id) values (${q(mod2)}) on conflict do nothing`);

  // ───────────────────────── 10. Жалобы и скрытие ─────────────────────────
  section('10. Жалобы и скрытие идеи модератором');
  calm();
  admin(`delete from public.notifications where recipient_id = ${q(author)}`);
  const H = api(author, 'get', { id: I2 }).idea;
  const r1 = api(other, 'report', { id: I2, reason: 'spam', details: '  Похоже на рекламу  ' }), r2 = api(other, 'report', { id: I2, reason: 'abuse' });
  check('жалоба принимается один раз от аккаунта; повтор безопасен', r1.reported === true && r1.repeated === false && r2.reported === true && r2.repeated === true && num(`select count(*) from gimi_v126_private.reports where idea_id = ${q(I2)}`) === 1
    && one(`select reason || '|' || details from gimi_v126_private.reports where idea_id = ${q(I2)}`) === 'spam|Похоже на рекламу' && used(other, 'idea_report_v126') === 1, [r1, r2]);
  const manyReports = await together(Array.from({ length: 5 }, () => [third, sqlOf('report', { id: I2, reason: 'personal' })]));
  check('пять одновременных жалоб от одного аккаунта — одна запись', manyReports.every(r => r.reported === true) && manyReports.filter(r => r.repeated === false).length === 1 && num(`select count(*) from gimi_v126_private.reports where idea_id = ${q(I2)} and reporter_id = ${q(third)}`) === 1, manyReports);
  check('жалоба: причина обязательна, «Другое» — с пояснением, на свою идею нельзя', invalid(api(outsider, 'report', { id: I2 }), /причину/) && invalid(api(outsider, 'report', { id: I2, reason: 'because' })) && invalid(api(outsider, 'report', { id: I2, reason: 'other', details: 'ой' }), /опишите/)
    && invalid(api(outsider, 'report', { id: I2, reason: 'spam', details: 'д'.repeat(501) }), /до 500/) && invalid(api(author, 'report', { id: I2, reason: 'spam' }), /На свою идею/) && gone(api(outsider, 'report', { id: randomUUID(), reason: 'spam' })));
  check('отметка «вы пожаловались» видна только пожаловавшемуся; число жалоб — только администрации', api(other, 'get', { id: I2 }).idea.reported === true && api(outsider, 'get', { id: I2 }).idea.reported === false && api(author, 'get', { id: I2 }).idea.reports_new === undefined && api(mod, 'get', { id: I2 }).idea.reports_new === 2);
  fill(outsider, 'idea_report_v126', 86400, 5);
  const reportCap = api(outsider, 'report', { id: I2, reason: 'spam' });
  check('лимит жалоб за сутки', reportCap.code === 'P0001' && /не больше 5 жалоб на идеи за сутки/.test(reportCap.error || '') && num(`select count(*) from gimi_v126_private.reports where reporter_id = ${q(outsider)}`) === 0, reportCap);
  calm();
  const queue = api(mod, 'list', { scope: 'reported', limit: 30 });
  check('администрация видит очередь жалоб', queue.items.some(x => x.id === I2 && x.reports_new === 2) && queue.reports_new >= 1 && api(mod, 'get', { id: I2 }).reports.length === 2 && api(mod, 'get', { id: I2 }).reports.every(r => r.reporter_id === undefined), queue.total);
  check('скрыть идею без причины нельзя', invalid(api(mod, 'admin_hide', { id: I2, hidden: true }), /причину скрытия/) && invalid(api(mod, 'admin_hide', { id: I2, hidden: true, reason: 'да' })) && invalid(api(mod, 'admin_hide', { id: I2, reason: 'Причина есть' })) && row(I2).hidden_at === null);
  api(third, 'vote', { id: I2, on: true });
  const hid = api(mod, 'admin_hide', { id: I2, hidden: true, reason: 'Реклама стороннего сервиса' });
  const nh = notes(author);
  check('модератор скрывает идею: жалобы закрыты, автору пришло уведомление с причиной', hid.changed === true && hid.idea.hidden === true && num(`select count(*) from gimi_v126_private.reports where idea_id = ${q(I2)} and status = 'hidden'`) === 2
    && nh.length === 1 && nh[0].title === 'Идеи для ГИММИ · идея скрыта' && nh[0].body.includes('Реклама стороннего сервиса') && api(author, 'notice_target', { id: nh[0].id }).idea_id === I2, [hid, nh]);
  check('скрытая идея не видна гостю и другим пользователям: список, карточка, поиск, похожие', gone(api(null, 'get', { id: I2 })) && gone(api(other, 'get', { id: I2 })) && !api(null, 'list', { q: mark, limit: 30 }).items.some(x => x.id === I2)
    && !api(other, 'list', { q: mark, limit: 30 }).items.some(x => x.id === I2) && !api(other, 'similar', { title: T2 }).items.some(x => x.id === I2));
  check('за скрытую идею нельзя голосовать, снять голос и пожаловаться', gone(api(outsider, 'vote', { id: I2, on: true })) && gone(api(third, 'vote', { id: I2, on: false })) && gone(api(outsider, 'report', { id: I2, reason: 'spam' })) && counter(I2) === votesOf(I2));
  const ownHidden = api(author, 'get', { id: I2 }).idea;
  check('автор видит свою скрытую идею с причиной, но не может её менять', ownHidden.hidden === true && ownHidden.hidden_reason === 'Реклама стороннего сервиса' && ownHidden.can_edit === false && ownHidden.author_id === undefined
    && api(author, 'list', { scope: 'mine', limit: 30 }).items.some(x => x.id === I2 && x.hidden === true) && /скрыта модератором/.test(api(author, 'update', { id: I2, title: `Правка скрытой идеи ${mark}`, description: DESC }).error || ''));
  check('чужую скрытую идею нельзя ни изменить, ни убрать, ни узнать о ней', gone(api(outsider, 'update', { id: I2, title: `Правка скрытой идеи ${mark}`, description: DESC })) && api(outsider, 'delete', { id: I2 }).repeated === true && !!row(I2));
  check('администрация видит скрытые идеи в служебном списке', api(mod, 'list', { scope: 'hidden', limit: 30 }).items.some(x => x.id === I2 && x.hidden === true && !!x.hidden_at) && api(mod, 'list').hidden_total >= 1 && api(mod, 'get', { id: I2 }).idea.hidden_reason === 'Реклама стороннего сервиса');
  check('повторное скрытие ничего не меняет', api(mod, 'admin_hide', { id: I2, hidden: true, reason: 'Другая причина скрытия' }).changed === false && row(I2).hidden_reason === 'Реклама стороннего сервиса' && notes(author).length === 1);
  admin(`update public.notifications set read_at = now() where recipient_id = ${q(author)}`);
  const shown = api(mod, 'admin_hide', { id: I2, hidden: false });
  check('модератор возвращает идею: она снова видна, автор уведомлён, голоса на месте', shown.changed === true && shown.idea.hidden === false && api(null, 'get', { id: I2 }).idea.id === I2 && api(null, 'get', { id: I2 }).idea.votes === votesOf(I2)
    && notes(author).some(n => n.title === 'Идеи для ГИММИ · идея снова опубликована' && n.read_at === null) && api(mod, 'admin_hide', { id: I2, hidden: false }).changed === false, shown);
  check('версия идеи выросла при скрытии и возврате', row(I2).revision === H.revision + 2);
  calm();
  const D = seed(third, `Идея с отклоняемой жалобой ${mark}`);
  api(other, 'report', { id: D.id, reason: 'other', details: 'Не по теме площадки' });
  const dismissed = api(mod, 'admin_dismiss', { id: D.id });
  check('модератор отклоняет жалобы: идея остаётся, очередь пуста, повтор безопасен', dismissed.dismissed === 1 && api(null, 'get', { id: D.id }).idea.id === D.id && !api(mod, 'list', { scope: 'reported', limit: 30 }).items.some(x => x.id === D.id)
    && one(`select status from gimi_v126_private.reports where idea_id = ${q(D.id)}`) === 'dismissed' && api(mod, 'admin_dismiss', { id: D.id }).dismissed === 0 && api(mod, 'get', { id: D.id }).events.filter(e => e.kind === 'reports_dismissed').length === 1, dismissed);
  check('пользователи не скрывают идеи и не отклоняют жалобы', [author, other, outsider].every(uid => forbidden(api(uid, 'admin_hide', { id: D.id, hidden: true, reason: 'Мне не нравится' })) && forbidden(api(uid, 'admin_dismiss', { id: D.id }))) && row(D.id).hidden_at === null);
  api(mod, 'admin_hide', { id: D.id, hidden: true, reason: 'Проверка названия скрытой идеи' });
  const afterHidden = make(outsider, `Идея с отклоняемой жалобой ${mark}`);
  check('название скрытой чужой идеи не раскрывается отказом «такая уже есть»', afterHidden.created === true, afterHidden);

  // ───────────────────────── 11. Ограниченный аккаунт ─────────────────────────
  section('11. Ограниченный аккаунт');
  calm();
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(limited)}, 'Проверка ограничения на стенде')`);
  check('ограниченный аккаунт читает идеи, но не публикует, не голосует и не жалуется', api(limited, 'list').can_post === false && api(limited, 'get', { id: I1 }).idea.id === I1
    && [['create', { token: randomUUID(), title: `Идея ограниченного аккаунта ${mark}`, description: DESC }], ['vote', { id: I1, on: true }], ['report', { id: I1, reason: 'spam' }]].every(([a, d]) => /Аккаунт недоступен/.test(api(limited, a, d).error || ''))
    && num(`select count(*) from gimi_v126_private.ideas where author_id = ${q(limited)}`) + num(`select count(*) from gimi_v126_private.votes where user_id = ${q(limited)}`) === 0);
  admin(`insert into public.hochu_admins (user_id) values (${q(limited)}) on conflict do nothing`);
  check('ограниченный аккаунт не действует как администрация', forbidden(api(limited, 'admin_set', { id: I1, status: 'new' })) && api(limited, 'list').admin === false && forbidden(api(limited, 'list', { scope: 'hidden' })));
  admin(`delete from public.hochu_admins where user_id = ${q(limited)}; delete from public.hochu_suspensions where user_id = ${q(limited)}`);

  // ───────────────────────── 12. Удаление аккаунта ─────────────────────────
  section('12. Удаление аккаунта автора, голосовавшего и администратора');
  calm();
  const X = seed(leaving, `Идея удаляемого автора ${mark}`);
  for (const uid of [other, third, voter]) api(uid, 'vote', { id: X.id, on: true });
  api(third, 'report', { id: X.id, reason: 'spam' });
  api(mod, 'admin_set', { id: X.id, status: 'reviewing', reply: 'Рассмотрим.' });
  api(leaving, 'vote', { id: I1, on: true }); api(leaving, 'report', { id: I1, reason: 'spam' });
  const I1before = counter(I1);
  check('до удаления: идея опубликована, у автора есть уведомление, его голос и жалоба учтены', api(null, 'get', { id: X.id }).idea.votes === 3 && notes(leaving).length === 1
    && num(`select count(*) from gimi_v126_private.votes where user_id = ${q(leaving)}`) === 1 && num(`select count(*) from gimi_v126_private.reports where reporter_id = ${q(leaving)}`) === 1);
  admin(`insert into hochu_deletion_private.markers (user_id) values (${q(leaving)})`);
  check('пока аккаунт удаляется, его идея уже не показывается и не принимает голоса', gone(api(null, 'get', { id: X.id })) && gone(api(other, 'get', { id: X.id })) && !api(null, 'list', { q: mark, limit: 30 }).items.some(x => x.id === X.id)
    && !api(null, 'similar', { title: `Идея удаляемого автора ${mark}` }).items.some(x => x.id === X.id) && gone(api(outsider, 'vote', { id: X.id, on: true })) && gone(api(outsider, 'report', { id: X.id, reason: 'spam' })));
  check('удаляемый аккаунт не публикует и не голосует', /Аккаунт недоступен/.test(make(leaving, `Последняя идея перед удалением ${mark}`).error || '') && /Аккаунт недоступен/.test(api(leaving, 'vote', { id: I2, on: true }).error || ''));
  let purgeError = '';
  try { admin(`begin; select hochu_deletion_private.purge(${q(leaving)}); delete from auth.users where id = ${q(leaving)}; delete from hochu_deletion_private.markers where user_id = ${q(leaving)}; commit;`); } catch (e) { purgeError = String(e.stderr || e).slice(0, 400); }
  check('очистка аккаунта автора проходит без ошибок', !purgeError, purgeError);
  check('идея удалённого автора, её голоса, жалобы, журнал и связи уведомлений удалены', row(X.id) === null && ['votes', 'reports', 'events', 'notices'].every(t => num(`select count(*) from gimi_v126_private.${t} where idea_id = ${q(X.id)}`) === 0) && gone(api(null, 'get', { id: X.id })) && gone(api(mod, 'get', { id: X.id })));
  check('голос и жалоба удалённого аккаунта сняты с чужих идей, счётчик пересчитан', counter(I1) === I1before - 1 && counter(I1) === votesOf(I1) && num(`select count(*) from gimi_v126_private.votes where user_id = ${q(leaving)}`) + num(`select count(*) from gimi_v126_private.reports where reporter_id = ${q(leaving)}`) === 0);
  check('название удалённой идеи снова свободно', (() => { calm(); return make(outsider, `Идея удаляемого автора ${mark}`).created === true; })());
  calm();
  const Y = seed(other, `Идея с ответом удаляемого администратора ${mark}`);
  api(voter, 'vote', { id: Y.id, on: true }); api(voter, 'report', { id: Y.id, reason: 'abuse' });
  api(mod2, 'admin_set', { id: Y.id, status: 'in_progress', reply: 'Взяли в работу.' }); api(mod2, 'admin_hide', { id: Y.id, hidden: true, reason: 'Временное скрытие для проверки' });
  purgeError = '';
  try { admin(`begin; select hochu_deletion_private.purge(${q(voter)}); delete from auth.users where id = ${q(voter)}; commit; begin; select hochu_deletion_private.purge(${q(mod2)}); delete from auth.users where id = ${q(mod2)}; commit;`); } catch (e) { purgeError = String(e.stderr || e).slice(0, 400); }
  const yRow = row(Y.id);
  check('удаление голосовавшего и администратора: идея, статус и ответ остаются, ссылки на удалённых сняты', !purgeError && yRow && yRow.status === 'in_progress' && yRow.admin_reply === 'Взяли в работу.' && yRow.replied_by === null && yRow.hidden_by === null && yRow.hidden_reason === 'Временное скрытие для проверки'
    && yRow.votes_count === 0 && votesOf(Y.id) === 0 && num(`select count(*) from gimi_v126_private.reports where idea_id = ${q(Y.id)}`) === 0 && num(`select count(*) from gimi_v126_private.events where idea_id = ${q(Y.id)} and actor_id is not null and actor_id not in (select id from auth.users)`) === 0, { purgeError, yRow });
  check('после удалений счётчики голосов всех идей равны числу строк голосов', consistent());
  check('в таблицах раздела не осталось строк удалённых аккаунтов', [leaving, voter, mod2].every(uid => num(`select (select count(*) from gimi_v126_private.ideas where author_id = ${q(uid)}) + (select count(*) from gimi_v126_private.votes where user_id = ${q(uid)}) + (select count(*) from gimi_v126_private.reports where reporter_id = ${q(uid)} or reviewed_by = ${q(uid)}) + (select count(*) from gimi_v126_private.events where actor_id = ${q(uid)})`) === 0));

  // ───────────────────────── 13. Существующие механизмы не затронуты ─────────────────────────
  section('13. Квота желаний и существующие объекты');
  check('лимит желаний автора после всех действий не изменился', Number(quota(author).used) === Number(quotaBefore.used) && Number(quota(author).limit) === Number(quotaBefore.limit));
  check('раздел не создаёт желаний, предложений и сообщений', [author, other, third, outsider, mod].every(uid => num(`select (select count(*) from public.requests where buyer_id = ${q(uid)}) + (select count(*) from public.offers where seller_id = ${q(uid)}) + (select count(*) from public.messages where sender_id = ${q(uid)})`) === 0));
  check('уведомления раздела — обычные уведомления без привязки к желанию и предложению', num(`select count(*) from public.notifications where title like 'Идеи для ГИММИ%' and (offer_id is not null or request_id is not null)`) === 0
    && num(`select count(*) from gimi_v126_private.notices x where not exists (select 1 from public.notifications n where n.id = x.notification_id)`) === 0);
  calm();

  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error('Тест прерван:', error); process.exit(1); });
