// Новый аудит, п. 525: «ответ потерян → повтор → одна запись». Сервер всё сделал, ответ до человека не дошёл (метро, лифт),
// он нажал ещё раз. Для каждой формы: тот же запрос второй раз, сверка, что запись одна и повтор получил «готово».
// Там, где защищает номер отправки (client_key), рядом проверка без номера: прежний сайт работает по-старому.
// Встречи: 12 одновременных созданий — открыто не больше 5; «Собраться снова» — одна новая встреча на прошлую.
//   STAND_DB=<стенд> node supabase/tests/once_v164_test.mjs
import { execFile } from 'node:child_process';
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_full' };
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
const id = r => r.out?.split('\n')[0];
const J = value => q(JSON.stringify(value)) + '::jsonb';
const num = sql => Number(admin(sql));
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
const key = () => admin('select gen_random_uuid()');
const as = uid => `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);`;
/* Одновременно: каждый запрос — своё соединение; pg_sleep выравнивает старт, чтобы запросы действительно пересеклись. */
const together = calls => Promise.all(calls.map(([uid, sql]) => new Promise(resolve => execFile('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', `${as(uid)} select pg_sleep(0.2); ${sql};`], { env, encoding: 'utf8' },
  (error, stdout, stderr) => resolve(error ? { ok: false, err: String(stderr || error).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] } : { ok: true, out: stdout.trim().split('\n').slice(2).join('\n') })))));
const api = (fn, action, data) => `select public.${fn}(${q(action)}, ${J(data)})`;

const A = mkUser('buyer'), B = mkUser('seller'), C = mkUser('other');
const wish = (owner, title) => { calm(); return id(run(owner, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(owner)},${q(title)},'Доставка до двери','Диваны и кресла','Екатеринбург',60000) returning id`)); };
const dealFor = title => {
  const W = wish(A, title); calm();
  const O = id(run(B, `insert into public.offers (request_id,seller_id,price,description) values (${q(W)},${q(B)},55000,'Есть в наличии, привезу') returning id`));
  run(A, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(O)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(O)}))->'version'))`);
  return admin(`select id from public.deals where request_id = ${q(W)}`);
};
const category = admin('select category from hochu_workspace_private.category_map order by 1 limit 1');

console.log('1. Регулярная покупка (hochu_social_v27 · recurring_save)');
{
  const data = { title: 'Корм для кота', category, city: 'Екатеринбург', budget: '1500', interval_days: 30, next_at: '2031-03-01', shop_id: '' };
  const rows = () => num(`select count(*) from hochu_social_private.recurring where buyer_id = ${q(A)}`);
  const k = key(), one = run(A, api('hochu_social_v27', 'recurring_save', { ...data, client_key: k })), two = run(A, api('hochu_social_v27', 'recurring_save', { ...data, client_key: k }));
  check('ответ потерян → повтор с тем же номером: регулярная покупка одна, повтор получил тот же ответ', one.ok && two.ok && one.out === two.out && rows() === 1, [one, two, rows()]);
  const other = run(A, api('hochu_social_v27', 'recurring_save', { ...data, title: 'Наполнитель', client_key: key() }));
  check('новая отправка (новый номер) создаёт вторую запись', other.ok && rows() === 2, [other, rows()]);
  const old1 = run(A, api('hochu_social_v27', 'recurring_save', data)), old2 = run(A, api('hochu_social_v27', 'recurring_save', data));
  check('без номера (уже выложенный сайт) всё работает по-прежнему: каждая отправка — запись', old1.ok && old2.ok && rows() === 4, [old1, old2, rows()]);
  const foreign = run(C, api('hochu_social_v27', 'recurring_save', { ...data, client_key: k }));
  check('чужой номер ничего не открывает: другой человек с тем же номером создаёт свою запись и видит только её',
    foreign.ok && JSON.parse(foreign.out).length === 1 && num(`select count(*) from hochu_social_private.recurring where buyer_id = ${q(C)}`) === 1 && rows() === 4, foreign);
  const k2 = key(), both = await together([1, 2, 3].map(() => [A, api('hochu_social_v27', 'recurring_save', { ...data, title: 'Вода 19 л', client_key: k2 })]));
  check('три одинаковых запроса одновременно — запись одна, отказов нет', both.every(r => r.ok) && rows() === 5 && new Set(both.map(r => r.out)).size === 1, both);
}

console.log('2. Шаблон ответа (hochu_workspace_v25 · templates_save)');
{
  const rows = () => num(`select count(*) from hochu_workspace_private.templates where user_id = ${q(B)}`);
  const data = { title: 'Приветствие', body: 'Здравствуйте! Есть в наличии, привезу завтра.', client_key: key() };
  const one = run(B, api('hochu_workspace_v25', 'templates_save', data)), two = run(B, api('hochu_workspace_v25', 'templates_save', data));
  check('ответ потерян → повтор: шаблон один, повтор вернул тот же номер шаблона', one.ok && two.ok && one.out === two.out && rows() === 1, [one, two, rows()]);
  const { client_key: _, ...plain } = data, old = run(B, api('hochu_workspace_v25', 'templates_save', plain));
  check('без номера шаблон сохраняется как раньше', old.ok && rows() === 2, [old, rows()]);
}

console.log('3. Ответ в поддержке (hochu_service_v30 · ticket_reply)');
{
  const ticket = JSON.parse(run(A, api('hochu_service_v30', 'ticket_create', { id: key(), subject: 'Не приходит код', category: 'account', body: 'Не приходит код подтверждения на почту' })).out).id;
  const rows = () => num(`select count(*) from hochu_service_private.replies where ticket_id = ${q(ticket)}`);
  const data = { id: ticket, body: 'Проверил папку «Спам» — письма нет', client_key: key() };
  const one = run(A, api('hochu_service_v30', 'ticket_reply', data)), two = run(A, api('hochu_service_v30', 'ticket_reply', data));
  check('ответ потерян → повтор: сообщение в обращении одно (вместе с первым — два)', one.ok && two.ok && one.out === two.out && rows() === 2, [one, two, rows()]);
  const next = run(A, api('hochu_service_v30', 'ticket_reply', { ...data, body: 'И ещё: код не приходит со вчера', client_key: key() }));
  check('следующее сообщение (новый номер) добавляется', next.ok && rows() === 3, [next, rows()]);
}

console.log('4. Отзыв продавцу (hochu_review_seller_v8)');
{
  const deal = dealFor('Ищу письменный стол белый');
  force(`update public.deals set status = 'completed', completed_at = now() where id = ${q(deal)}`);
  const state = () => admin(`select count(*) || ' ' || max(rating) from public.seller_reviews where deal_id = ${q(deal)}`);
  const notes = () => num(`select count(*) from public.notifications where recipient_id = ${q(B)} and title = 'Новый отзыв'`);
  const one = run(A, `select public.hochu_review_seller_v8(${q(deal)}, 5, 'Всё привезли вовремя')`), two = run(A, `select public.hochu_review_seller_v8(${q(deal)}, 5, ' Всё привезли вовремя ')`);
  check('ответ потерян → повтор с той же оценкой и текстом: «готово», отзыв один, продавцу одно уведомление', one.ok && two.ok && id(one) === id(two) && state() === '1 5' && notes() === 1, [one, two, state(), notes()]);
  const bad = run(A, `select public.hochu_review_seller_v8(${q(deal)}, 1, 'Передумал, всё плохо')`);
  check('другая оценка по той же сделке по-прежнему отклоняется, отзыв не меняется', refused(bad, /duplicate key value violates unique constraint "seller_reviews_deal_id_key"/) && state() === '1 5' && notes() === 1, [bad, state()]);
  const foreign = run(C, `select public.hochu_review_seller_v8(${q(deal)}, 5, 'Всё привезли вовремя')`);
  check('посторонний с теми же данными «готово» не получает — «Отзыв может оставить только покупатель»', refused(foreign, /^Отзыв может оставить только покупатель$/), foreign);

  const rows = () => num(`select count(*) from hochu_growth_private.buyer_reviews where deal_id = ${q(deal)}`);
  const data = { deal_id: deal, rating: 5, comment: 'Покупатель на связи, оплатил сразу', client_key: key() };
  const b1 = run(B, api('hochu_growth_v26', 'buyer_review', data)), b2 = run(B, api('hochu_growth_v26', 'buyer_review', data));
  check('отзыв покупателю (hochu_growth_v26 · buyer_review): повтор с тем же номером — «готово», отзыв один', b1.ok && b2.ok && b1.out === b2.out && rows() === 1, [b1, b2, rows()]);
}

console.log('5. Отмена сделки (hochu_workspace_v25 · deal_step cancel)');
{
  const deal = dealFor('Ищу кресло для чтения');
  const revision = JSON.parse(run(A, api('hochu_workspace_v25', 'deal_get', { deal_id: deal })).out).revision;
  const data = { deal_id: deal, step: 'cancel', revision, reason: 'Нашёл ближе к дому', client_key: key() };
  const events = () => num(`select count(*) from hochu_workspace_private.events where deal_id = ${q(deal)}`);
  const one = run(A, api('hochu_workspace_v25', 'deal_step', data)), after = events(), two = run(A, api('hochu_workspace_v25', 'deal_step', data));
  check('ответ потерян → повтор: «готово» с тем же ответом, сделка отменена один раз', one.ok && two.ok && one.out === two.out && events() === after && admin(`select status from public.deals where id = ${q(deal)}`) === 'cancelled', [one, two, after, events()]);
  const { client_key: _, ...plain } = data, old = run(A, api('hochu_workspace_v25', 'deal_step', plain));
  check('без номера повтор отмены, как и раньше, получает отказ, а не вторую отмену', !old.ok && events() === after, [old, events()]);
}

console.log('6. Дата передачи (hochu_guidance_v32 · propose)');
{
  const deal = dealFor('Ищу диван угловой серый');
  const got = JSON.parse(run(A, api('hochu_guidance_v32', 'get', { deal_id: deal })).out);
  const data = { deal_id: deal, revision: got.revision, at: new Date(Date.now() + 5 * 86400e3).toISOString(), note: 'После обеда', client_key: key() };
  const events = () => num(`select count(*) from hochu_guidance_private.events where deal_id = ${q(deal)}`);
  const one = run(A, api('hochu_guidance_v32', 'propose', data)), after = events(), two = run(A, api('hochu_guidance_v32', 'propose', data));
  check('ответ потерян → повтор: дата предложена один раз, повтор получил тот же ответ', one.ok && two.ok && one.out === two.out && after >= 1 && events() === after, [one, two, after, events()]);
  const guest = run(null, api('hochu_guidance_v32', 'activity', { ids: [], client_key: key() }));
  check('гость с номером в запросе получает обычный ответ, номер не запоминается', guest.ok && num('select count(*) from gimmi_once.sent where user_id is null') === 0, guest);
}

console.log('7. Срок желания (hochu_request_renew_v248)');
{
  const W = wish(A, 'Ищу торшер напольный'), rev = num(`select revision from public.requests where id = ${q(W)}`);
  const one = run(A, `select (public.hochu_request_renew_v248(${q(W)}, 30, ${rev})).revision`), two = run(A, `select (public.hochu_request_renew_v248(${q(W)}, 30, ${rev})).revision`);
  const now = num(`select revision from public.requests where id = ${q(W)}`);
  check('ответ потерян → повтор с теми же данными: «готово», срок продлён один раз', one.ok && two.ok && id(one) === id(two) && now === rev + 1 && admin(`select valid_for_days from public.requests where id = ${q(W)}`) === '30', [one, two, rev, now]);
  const other = run(A, `select (public.hochu_request_renew_v248(${q(W)}, 90, ${rev})).revision`);
  check('другой срок по устаревшей странице по-прежнему отклоняется — «Желание изменилось. Обнови страницу»', refused(other, /^Желание изменилось\. Обнови страницу$/) && num(`select revision from public.requests where id = ${q(W)}`) === now, other);
  const fresh = run(A, `select (public.hochu_request_renew_v248(${q(W)}, 90, ${now})).revision`);
  check('с актуальной страницы срок меняется', fresh.ok && admin(`select valid_for_days from public.requests where id = ${q(W)}`) === '90', fresh);
  const foreign = run(C, `select (public.hochu_request_renew_v248(${q(W)}, 90, ${now})).revision`);
  check('чужое желание «готово» не получает — «Можно подтвердить только своё доступное желание»', refused(foreign, /^Можно подтвердить только своё доступное желание$/), foreign);
}

console.log('8. Сохранённый поиск (вставка в saved_searches)');
{
  const rows = () => num(`select count(*) from public.saved_searches where user_id = ${q(A)}`);
  const ins = (name, city = 'Екатеринбург') => run(A, `insert into public.saved_searches (user_id, name, category, categories, query, query_keys, city, max_budget) values (${q(A)}, ${q(name)}, 'Диваны и кресла', '{Диваны и кресла}', 'диван', '{диван}', ${q(city)}, 50000)`);
  const one = ins('Диваны до 50'), two = ins('Диваны до 50');
  check('ответ потерян → повтор: поиск один, повтор без ошибки', one.ok && two.ok && rows() === 1, [one, two, rows()]);
  const near = ins('Диваны до 50', 'Москва');
  check('поиск с другим условием сохраняется отдельно', near.ok && rows() === 2, [near, rows()]);
  for (let i = 3; i <= 20; i++) ins('Поиск ' + i);
  const last = ins('Поиск 20'), over = ins('Поиск 21');
  check('повтор двадцатого поиска — без ошибки; двадцать первый — «Можно сохранить до 20 поисков»', rows() === 20 && last.ok && refused(over, /^Можно сохранить до 20 поисков$/), [rows(), last, over]);
}

console.log('9. «Идём вместе»: создание и «Собраться снова» (gimi_meet_v101)');
{
  const M = mkUser('meet'), P = mkUser('guest');
  const open = () => num(`select count(*) from gimi_meet_private.meets where author_id = ${q(M)} and status in ('gathering','terms_set','group_ready','booked')`);
  const meet = (title, extra = {}) => api('gimi_meet_v101', 'create', { title, format: 'boardgames', city: 'Екатеринбург', time_hint: '6 марта', needed: 4, budget: '', description: '', ...extra });
  const k = key(), one = run(M, meet('Настолки в субботу', { client_key: k })), two = run(M, meet('Настолки в субботу', { client_key: k }));
  check('ответ потерян → повтор с тем же номером: встреча одна, повтор вернул её же', one.ok && two.ok && JSON.parse(one.out).id === JSON.parse(two.out).id && open() === 1, [one, two, open()]);
  const first = JSON.parse(one.out).id;
  const many = await together(Array.from({ length: 12 }, (_, i) => [M, meet('Встреча номер ' + (i + 1), { client_key: key() })]));
  const made = many.filter(r => r.ok).length, said = many.filter(r => refused(r, /^Одновременно можно вести до 5 желаний$/)).length;
  check('12 одновременных созданий: открыто 5, остальные получили «Одновременно можно вести до 5 желаний»', open() === 5 && made === 4 && said === 8, { open: open(), made, said, sample: many.find(r => !r.ok) });
  const sixth = run(M, meet('Шестая встреча'));
  check('шестая встреча по-прежнему отклоняется, седьмой записи нет', refused(sixth, /^Одновременно можно вести до 5 желаний$/) && open() === 5, sixth);

  force(`update gimi_meet_private.meets set status = 'cancelled' where author_id = ${q(M)} and id <> ${q(first)}`);
  // участник с подтверждённым местом на прошлой встрече — его зовут «собраться снова»
  force(`update gimi_meet_private.meets set status = 'done' where id = ${q(first)};
    insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) select id, ${q(P)}, terms_version, 'confirmed' from gimi_meet_private.meets where id = ${q(first)}`);
  const notes = () => num(`select count(*) from public.notifications where recipient_id = ${q(P)}`), before = notes();
  const again = () => num(`select count(*) from gimi_meet_private.meets where repeat_of = ${q(first)}`);
  const r1 = run(M, api('gimi_meet_v101', 'repeat', { id: first })), told = notes() - before, r2 = run(M, api('gimi_meet_v101', 'repeat', { id: first }));
  check('«Собраться снова», ответ потерян → повтор: новая встреча одна, участников позвали один раз', r1.ok && r2.ok && JSON.parse(r1.out).id === JSON.parse(r2.out).id && again() === 1 && told >= 1 && notes() - before === told, [r1, r2, again(), told, notes() - before]);
  const pair = await together([[M, api('gimi_meet_v101', 'repeat', { id: first })], [M, api('gimi_meet_v101', 'repeat', { id: first })], [M, api('gimi_meet_v101', 'repeat', { id: first })]]);
  check('три «Собраться снова» одновременно — всё та же одна новая встреча', pair.every(r => r.ok) && again() === 1 && notes() - before === told, [pair, again()]);
  const foreign = run(P, api('gimi_meet_v101', 'repeat', { id: first }));
  check('не автор «Собраться снова» не получает ни встречи, ни «готово»', !foreign.ok && again() === 1, foreign);
  force(`update gimi_meet_private.meets set status = 'done' where repeat_of = ${q(first)}`);
  const next = run(M, api('gimi_meet_v101', 'repeat', { id: first }));
  check('когда новая встреча состоялась, «Собраться снова» по той же прошлой создаёт следующую', next.ok && again() === 2, [next, again()]);
}

console.log('10. Хранение номеров отправки (gimmi_once.sent)');
{
  const mine = () => num(`select count(*) from gimmi_once.sent where user_id = ${q(A)}`);
  check('номера записаны только для вошедших и только у своего человека', mine() >= 4 && num('select count(*) from gimmi_once.sent where user_id is null') === 0, mine());
  const read = run(A, 'select count(*) from gimmi_once.sent'), write = run(A, `insert into gimmi_once.sent (user_id, key, kind) values (${q(A)}, gen_random_uuid(), 'x')`);
  check('напрямую таблицу номеров человек не читает и не пишет', refused(read, /permission denied/) && refused(write, /permission denied/), [read, write]);
  force(`update gimmi_once.sent set created_at = now() - interval '3 days' where user_id = ${q(A)}`);
  const data = { title: 'Ещё шаблон', body: 'Здравствуйте! Привезу в выходные.', client_key: key() };
  run(A, api('hochu_workspace_v25', 'templates_save', data));
  check('номера старше двух суток убираются при следующей отправке', mine() === 1, mine());
  const failedKey = key(), bad = run(A, api('hochu_social_v27', 'recurring_save', { title: 'Без даты', category: 'нет такой', city: '', budget: '1', interval_days: 30, next_at: '2031-03-01', shop_id: '', client_key: failedKey }));
  check('отказ не запоминается: после исправления тот же номер выполняется заново', refused(bad, /^Выбери категорию и будущую дату$/) && num(`select count(*) from gimmi_once.sent where key = ${q(failedKey)}`) === 0, bad);
  const T = admin(`insert into auth.users (email) values (${q('once-' + Date.now() + '@test.local')}) returning id`);
  admin(`insert into gimmi_once.sent (user_id, key, kind, result) values (${q(T)}, gen_random_uuid(), 'social:x', '1')`);
  admin(`delete from auth.users where id = ${q(T)}`);
  check('с аккаунтом номера удаляются; пробелов в правилах удаления нет', num(`select count(*) from gimmi_once.sent where user_id = ${q(T)}`) === 0 && admin('select count(*) from gimmi_core.deletion_gaps()') === '0');
  check('в «Скачать мои данные» номера отправки не идут (в ответах бывают чужие номера)', admin("select count(*) from gimi_v144_private.other_columns() where s = 'gimmi_once'") === '0');
}

console.log(`\nИтог: ${passed} из ${passed + failed}` + (failed ? ' · не прошли: ' + fails.join('; ') : ''));
process.exit(failed ? 1 : 0);
