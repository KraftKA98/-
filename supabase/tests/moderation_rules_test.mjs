// Новый аудит, группа «Имена, проверки и модерация»: правила на стороне базы. На каждое — запрещённое действие,
// точный текст отказа, сверка, что в базе ничего не изменилось, и то же действие без нарушения.
//   STAND_DB=<стенд> node supabase/tests/moderation_rules_test.mjs
import { spawn } from 'node:child_process';
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
// Посев в обход триггеров: правило проверяем мы, а не они.
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
const uuid = () => crypto.randomUUID();
// Отдельное соединение: транзакция открыта, пока идёт pause секунд, — так два модератора действуют одновременно.
const session = (uid, sql, pause = 0) => new Promise(done => {
  const text = `begin; set local role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, true); ${sql}; select pg_sleep(${pause}); commit;`;
  const p = spawn('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', text], { env: { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_full' } });
  let err = ''; p.stderr.on('data', d => { err += d; });
  p.on('close', code => done(code ? { ok: false, err: err.replace(/^.*?ERROR:\s*/s, '').split('\n')[0] } : { ok: true }));
});
const M = mkUser('moderator'), M2 = mkUser('moderator2'), BOSS = mkUser('boss'), A = mkUser('author'), X = mkUser('visitor');
admin(`insert into public.hochu_admins (user_id) values (${q(M)}), (${q(M2)}), (${q(BOSS)}); insert into public.hochu_owners (user_id) values (${q(BOSS)})`);
const wish = title => { const id = uuid(); force(`insert into public.requests (id, buyer_id, title, description, category, city, budget, status, is_hidden) values (${q(id)}, ${q(A)}, ${q(title)}, 'Обычное описание', 'Спорт', 'Екатеринбург', 5000, 'open', false)`); return id; };

console.log('1. Ограничили модератора — права модератора тоже приостановлены (п. 580)');
{
  const W = wish('Ищу велосипед детский'), audit = () => admin(`select count(*) from public.hochu_admin_audit_v16 where admin_id = ${q(M)}`);
  const hide = `select public.gimmi_moderate('request', ${q(W)}, true, 'forbidden', 'Проверка прав модератора')`;
  const block = `select public.gimmi_moderate('user', ${q(X)}, true, 'talk', 'Проверка прав модератора')`;
  const acts = {
    'скрыть желание (окно мер)': hide, 'ограничить человека': block,
    'скрыть желание (прежняя кнопка)': `select public.hochu_admin_action_v10('hide_request', ${q(W)}, 'Проверка прав модератора')`,
    'заявки продавцов с ИНН': 'select public.hochu_verification_admin_list_v183()',
    'входящие модерации': 'select public.gimmi_moderation_inbox_v158()', 'очередь проверки текстов': `select public.gimmi_safety_admin_v151('queue')`,
    'список ограничений': 'select public.gimmi_suspensions()', 'история решений': 'select public.hochu_admin_audit_list_v161()'
  };
  check('(посев) модератор работает: список заявок и входящие открываются', run(M, acts['заявки продавцов с ИНН']).ok && run(M, acts['входящие модерации']).ok);
  const card = JSON.parse(run(BOSS, `select public.gimmi_moderation_card('seller', ${q(M)})`).out || '{}'), plain = JSON.parse(run(BOSS, `select public.gimmi_moderation_card('seller', ${q(X)})`).out || '{}');
  check('окно «Ограничить» знает, что это модератор', card.author_staff === true && plain.author_staff === false, [card.author_staff, plain.author_staff]);
  const limit = run(BOSS, `select public.gimmi_moderate('user', ${q(M)}, true, 'talk', 'Проверка ограничения модератора')`);
  check('владелец ограничил модератора; роль на месте', limit.ok && admin(`select count(*) from public.hochu_admins where user_id = ${q(M)}`) === '1', limit);
  const before = audit();
  for (const [name, sql] of Object.entries(acts)) {
    const r = run(M, sql);
    check(`ограниченному модератору отказано: ${name}`, refused(r, /^(Доступ запрещён|Admin only|Administrator access required)$/), r);
  }
  check('после отказов ничего не изменилось: желание видно, человек не ограничен, в журнале пусто', audit() === before
    && admin(`select is_hidden from public.requests where id = ${q(W)}`) === 'f' && admin(`select count(*) from public.hochu_suspensions where user_id = ${q(X)}`) === '0');
  check('чужие профили ограниченный модератор не читает', run(M, `select count(*) from public.profiles where id = ${q(X)}`).out === '0' && run(M, 'select public.hochu_is_admin()').out === 'f');
  check('другой модератор работает как раньше', run(M2, acts['заявки продавцов с ИНН']).ok);
  const free = run(BOSS, `select public.gimmi_moderate('user', ${q(M)}, false)`), again = run(M, hide), people = run(M, block);
  check('сняли ограничение — те же действия проходят', free.ok && again.ok && people.ok && admin(`select is_hidden from public.requests where id = ${q(W)}`) === 't', [free, again, people]);
  force(`insert into public.hochu_suspensions (user_id, reason) values (${q(BOSS)}, 'посев: такого быть не должно')`);
  check('владелец не запирает сам себя даже при записи об ограничении', run(BOSS, 'select public.hochu_is_admin()').out === 't' && run(BOSS, acts['входящие модерации']).ok);
  admin(`delete from public.hochu_suspensions where user_id in (${q(BOSS)}, ${q(X)})`);
}

console.log('2. Два модератора — одно решение по жалобе (п. 486)');
{
  const report = (type, target, who = X) => { const id = uuid(); force(`insert into public.hochu_reports (id, reporter_id, target_type, target_id, reason, reported_user_id) values (${q(id)}, ${q(who)}, ${q(type)}, ${q(target)}, 'fraud', ${q(A)})`); return id; };
  const status = id => admin(`select status from public.hochu_reports where id = ${q(id)}`), log = id => admin(`select coalesce(string_agg(action, ',' order by id), '') from public.hochu_admin_audit_v16 where target_id = ${q(id)}`);
  const act = (a, id, why = '') => `select public.hochu_admin_action_v10(${q(a)}, ${q(id)}, ${q(why)})`;
  const hideBy = (w, r) => `select public.gimmi_moderate('request', ${q(w)}, true, 'forbidden', 'Запрещённый товар', null, ${q(r)})`;
  const hidden = w => admin(`select is_hidden from public.requests where id = ${q(w)}`);

  const W = wish('Ищу самокат электрический'), R = report('request', W);
  const first = run(M, act('resolve_report', R)), second = run(M2, act('dismiss_report', R));
  check('второй модератор: «Уже рассмотрел другой модератор: принята, ЧЧ:ММ по Москве»', first.ok && refused(second, /^Уже рассмотрел другой модератор: принята, \d\d:\d\d по Москве$/), [first, second]);
  check('решение не переписано, в журнале одна запись', status(R) === 'resolved' && log(R) === 'resolve_report', [status(R), log(R)]);
  const own = run(M, act('dismiss_report', R));
  check('своё решение второй кнопкой тоже не меняется', refused(own, /^По этой жалобе уже есть твоё решение: принята, \d\d:\d\d по Москве$/) && log(R) === 'resolve_report', own);
  const late = run(M2, hideBy(W, R));
  check('мера по решённой жалобе не применяется: желание не скрыто, журнал без изменений', refused(late, /^Уже рассмотрел другой модератор: принята/) && hidden(W) === 'f' && log(W) === '', [late, hidden(W), log(W)]);
  const noWhy = run(M2, act('reopen_report', R, 'мало')), stranger = run(X, act('reopen_report', R, 'Хочу пересмотреть решение'));
  check('пересмотр без причины и не модератором — отказ, решение на месте', refused(noWhy, /^Укажи, почему решение пересматривается/) && refused(stranger, /^Доступ запрещён$/) && status(R) === 'resolved', [noWhy, stranger]);
  const reopen = run(M2, act('reopen_report', R, 'Продавец прислал документы'));
  check('пересмотр с причиной: жалоба открыта, причина в журнале', reopen.ok && status(R) === 'new' && admin(`select details ->> 'reason' || '/' || (details ->> 'was') from public.hochu_admin_audit_v16 where target_id = ${q(R)} and action = 'reopen_report'`) === 'Продавец прислал документы/resolved', reopen);
  check('открытую жалобу пересматривать нечего', refused(run(M, act('reopen_report', R, 'Ещё раз посмотреть')), /^Жалоба уже открыта$/));
  check('после пересмотра решение снова одно', run(M2, act('dismiss_report', R)).ok && status(R) === 'dismissed' && log(R) === 'resolve_report,reopen_report,dismiss_report', log(R));

  const W2 = wish('Ищу коньки хоккейные'), R2 = report('request', W2), R3 = report('request', W2, BOSS);
  const [a, b] = await Promise.all([session(M, act('resolve_report', R2), 1.5), new Promise(r => setTimeout(r, 500)).then(() => session(M2, act('dismiss_report', R2)))]);
  check('два нажатия одновременно: проходит одно, второй получает отказ, запись одна', a.ok && refused(b, /^Уже рассмотрел другой модератор: принята/) && status(R2) === 'resolved' && log(R2) === 'resolve_report', [a, b, log(R2)]);
  const W3 = wish('Ищу лыжи беговые'), R4 = report('request', W3), R5 = report('request', W3, BOSS);
  const both = await Promise.all([session(M, hideBy(W3, R4), 1.5), new Promise(r => setTimeout(r, 500)).then(() => session(M2, act('dismiss_report', R4)))]);
  check('один скрывает по жалобе, другой в тот же миг отклоняет: желание скрыто и жалоба принята', both[0].ok && refused(both[1], /^Уже рассмотрел другой модератор: принята/) && hidden(W3) === 't' && status(R4) === 'resolved', both);
  check('соседняя жалоба на то же желание закрыта той же мерой и записана в журнал', status(R5) === 'resolved' && log(R5) === 'resolve_report' && status(R3) === 'new', [status(R5), log(R5)]);
  check('следующая мера того же модератора по этой жалобе проходит', run(M, `select public.gimmi_moderate('user', ${q(A)}, true, 'talk', 'Повторное нарушение правил', null, ${q(R4)})`).ok);

  run(M, act('reopen_report', R4, 'Желание исправлено автором'));
  const split = run(M, act('dismiss_report', R4));
  check('отклонить жалобу, пока желание скрыто модератором, нельзя', refused(split, /^Это скрыто модератором\. Чтобы отклонить жалобу, сначала верни публикацию в окне «Материал и меры»$/) && status(R4) === 'new' && hidden(W3) === 't', split);
  const back = run(M, `select public.gimmi_moderate('request', ${q(W3)}, false, null, '', null, ${q(R4)})`);
  check('вернул желание из жалобы — жалоба отклонена тем же действием', back.ok && hidden(W3) === 'f' && status(R4) === 'dismissed' && log(R4) === 'resolve_report,reopen_report,dismiss_report', [back, log(R4)]);
  force(`update public.requests set is_hidden = true where id = ${q(W2)}`);
  check('желание скрыто проверкой текста, а не модератором, — жалобу отклонить можно', run(M, act('dismiss_report', R3)).ok && status(R3) === 'dismissed');
  const W4 = wish('Ищу ролики детские'), R6 = report('request', W4), old = run(M, `select public.stand_hide_close(${q(R6)}, 'Нарушение правил')`), again = run(M2, `select public.stand_hide_close(${q(R6)}, 'Нарушение правил')`);
  check('прежняя функция закрыта от сайта и для модератора (аудит 164.3.117, п. 780)', refused(run(M, `select public.gimmi_report_hide_close_v158(${q(R6)}, 'Нарушение правил')`), /^permission denied for function gimmi_report_hide_close_v158$/));
  check('прежняя кнопка «Скрыть и закрыть»: одно действие, второму — отказ', old.ok && hidden(W4) === 't' && status(R6) === 'resolved' && refused(again, /^Уже рассмотрел другой модератор/), [old, again]);
  force(`update public.hochu_reports set reviewed_at = now() - interval '2 days' where id = ${q(R6)}`); admin(`delete from public.hochu_admin_audit_v16 where target_id = ${q(R6)}`);
  check('решение без записи в журнале (до выпуска): дата и нейтральный текст', refused(run(M2, act('dismiss_report', R6)), /^Жалоба уже рассмотрена: принята, \d\d\.\d\d, \d\d:\d\d по Москве$/));
  check('внутренние функции закрыты от сайта', refused(run(M, `select gimmi_moderation.report_open(${q(R)})`), /permission denied/) && refused(run(M, `select gimmi_moderation.report_close('request', ${q(W)}, 'x')`), /permission denied/));
}

console.log('3. Заявка продавца — среди дел модерации (п. 405)');
const seller = (name, type = 'business') => { const id = mkUser(name); force(`update public.profiles set display_name = ${q(name)}, seller_type = ${q(type)} where id = ${q(id)}`); return id; };
const submit = (who, inn = '500100732259', legal = 'ИП Иванов Иван Иванович') => run(who, `select public.hochu_verification_submit_v181('ip', ${q(legal)}, ${q(inn)}, '304500116000157')`);
const review = (who, id, decision, note = 'Сверено с открытым реестром ФНС', repeat) => run(who, `select public.hochu_verification_review_v181(${q(id)}, ${q(decision)}, ${q(note)}${repeat === undefined ? '' : ', ' + q(repeat)})`);
const verified = id => admin(`select status from public.hochu_business_verifications_v181 where seller_id = ${q(id)}`);
const drain = () => admin('select gimmi_outbox.drain()');
const told = (who, title) => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(who)} and title = ${q(title)}`));
{
  const NEW = 'Новая заявка продавца на проверку';
  const inbox = () => Object.fromEntries(JSON.parse(run(BOSS, 'select public.gimmi_moderation_inbox_v158()').out).map(x => [x.queue, x]));
  const today = () => JSON.parse(run(BOSS, `select public.gimmi_control('today')`).out);
  const sum = o => Object.values(o).reduce((a, b) => a + Number(b), 0), total = b => sum(Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.open])));
  const S1 = seller('Мебель Урала'), i0 = inbox(), t0 = today();
  check('две панели считают одно и то же: состав и сумма очередей совпадают', Object.keys(i0).length === 10 && Object.keys(i0).sort().join() === Object.keys(t0.queues).sort().join() && total(i0) === sum(t0.queues), [Object.keys(i0), t0.queues]);
  const sent = submit(S1); drain();
  const i1 = inbox(), t1 = today();
  check('заявка отправлена: в обеих панелях на одно дело больше, видно, с какого времени ждёт', sent.ok && total(i1) === total(i0) + 1 && sum(t1.queues) === sum(t0.queues) + 1 && i1.verification.open === i0.verification.open + 1 && !!i1.verification.oldest && !!t1.queues_oldest.verification, [sent, i1.verification, t1.queues]);
  check('уведомление — по одному каждому из команды, продавцу и постороннему — нет', told(BOSS, NEW) === 1 && told(M, NEW) === 1 && told(M2, NEW) === 1 && told(S1, NEW) === 0 && told(X, NEW) === 0, [told(BOSS, NEW), told(M, NEW)]);
  check('в уведомлении — имя и вид, без ИНН', /^«Мебель Урала» · ИП\. Открой «Модерация» → «Верификация»\.$/.test(admin(`select body from public.notifications where recipient_id = ${q(BOSS)} and title = ${q(NEW)}`)));
  const mine = JSON.parse(run(S1, 'select public.hochu_verification_mine_v181()').out);
  check('продавец видит дату отправки', Math.abs(Date.now() - new Date(mine.submitted_at)) < 600000, mine);
  const ok = review(M, S1, 'approve');
  check('одобрили — число вернулось в обеих панелях', ok.ok && total(inbox()) === total(i0) && sum(today().queues) === sum(t0.queues), ok);
  force(`insert into public.hochu_suspensions (user_id, reason) values (${q(M2)}, 'посев: ограничен')`);
  const S0 = seller('Кофейня на углу'); submit(S0, '500100732259'); admin(`update public.hochu_business_verifications_v181 set inn = '772816897505' where seller_id = ${q(S0)}`); drain();
  check('ограниченному модератору уведомления не приходят', told(M, NEW) === 2 && told(M2, NEW) === 1);
  admin(`delete from public.hochu_suspensions where user_id = ${q(M2)}`);
  const S00 = seller('Лавка у дома'), quick = submit(S00, '772816897505').ok && review(M, S00, 'reject', 'Реквизиты не найдены в реестре').ok; drain();
  check('заявку решили раньше, чем ушло уведомление, — его нет', quick && told(M, NEW) === 2);
  check('очереди и список команды с сайта не вызвать', refused(run(M, 'select * from gimmi_moderation.staff()'), /permission denied/) && refused(run(M, 'select * from gimmi_moderation.queues()'), /permission denied/));
}

console.log('4. Повтор реквизитов и своя заявка (п. 569)');
{
  const list = (who, search) => JSON.parse(run(who, `select public.hochu_verification_admin_list_v183('all', ${q(search)}, 100, 0)`).out);
  const notes = id => admin(`select string_agg(action || ':' || note, ' | ' order by id) from public.hochu_business_verification_audit_v181 where seller_id = ${q(id)}`);
  const A1 = seller('Дом света'), A2 = seller('Дом света на Мира'), INN = '7707083893', OGRN = '1027700132195';
  const send = who => run(who, `select public.hochu_verification_submit_v181('company', 'ООО Дом света', ${q(INN)}, ${q(OGRN)})`);
  send(A1); review(M, A1, 'approve');
  check('первая заявка с этим ИНН одобряется как раньше, предупреждения нет', verified(A1) === 'verified' && list(M, INN).items.find(x => x.seller_id === A1).same.length === 0, verified(A1));
  send(A2);
  const row = list(M, INN).items.find(x => x.seller_id === A2);
  check('вторая заявка: видно, у кого ИНН уже подтверждён и когда', row?.same.length === 1 && row.same[0].seller_id === A1 && row.same[0].name === 'Дом света' && row.same[0].inn === true && !!row.same[0].at, row);
  check('поиск по ИНН и ОГРН (пробелы не мешают) находит обе заявки, по чужому номеру — ничего', list(M, INN).total === 2 && list(M, '1027 7001 32195').total === 2 && list(M, '9999999999').total === 0, [list(M, INN).total, list(M, '1027 7001 32195').total]);
  const no = review(M, A2, 'approve'), before = notes(A2);
  check('без пояснения повтор не одобряется, отказ называет продавца', refused(no, /Эти реквизиты уже подтверждены у «Дом света»\. Одобрить повтор можно только с пояснением \(12–500 символов\)/), no);
  check('короткое пояснение не годится', refused(review(M, A2, 'approve', 'Сверено с открытым реестром ФНС', 'второй'), /только с пояснением/));
  check('после отказа в базе ничего не изменилось', verified(A2) === 'pending' && notes(A2) === before && admin(`select reviewer_id is null from public.hochu_business_verifications_v181 where seller_id = ${q(A2)}`) === 't');
  check('с пояснением — одобрено, пояснение осталось в журнале', review(M, A2, 'approve', 'Сверено с открытым реестром ФНС', 'Второй магазин той же компании').ok && verified(A2) === 'verified' && /Повтор реквизитов, подтверждены у «Дом света»: Второй магазин той же компании/.test(notes(A2)), notes(A2));
  const A3 = seller('Тёплый пол'); run(A3, `select public.hochu_verification_submit_v181('company', 'ООО Пол', '7728168971', ${q(OGRN)})`);
  check('чужой ОГРН при своём ИНН тоже виден', list(M, '7728168971').items[0]?.same.length === 2 && list(M, '7728168971').items[0].same.every(x => x.inn === false));
  check('отклонить повтор можно без пояснения о повторе', review(M, A3, 'reject', 'ОГРН принадлежит другой компании').ok && verified(A3) === 'rejected');

  /* Два одобрения одного ИНН в один миг: второе ждёт первое и получает тот же отказ. */
  const B1 = seller('Рыба и лёд'), B2 = seller('Лёд и рыба'), inn2 = '7736050003';
  for (const b of [B1, B2]) run(b, `select public.hochu_verification_submit_v181('company', 'ООО Рыба', ${q(inn2)}, '1027700070518')`);
  const both = await Promise.all([[M, B1], [M2, B2]].map(([who, id]) => session(who, `select public.hochu_verification_review_v181(${q(id)}, 'approve', 'Сверено с открытым реестром ФНС')`, 1)));
  check('два модератора одобряют один ИНН одновременно — проходит одно', [B1, B2].filter(b => verified(b) === 'verified').length === 1, [both, verified(B1), verified(B2)]);

  /* Своя заявка. */
  force(`update public.profiles set seller_type = 'business' where id in (${q(M)}, ${q(BOSS)})`);
  submit(M, '500100732259');
  const own = review(M, M, 'approve', 'Сверено с открытым реестром ФНС', 'Повтор разрешён для проверки');
  check('свою заявку модератор одобрить не может', refused(own, /Свою заявку проверяет другой человек/) && verified(M) === 'pending', own);
  check('в списке своя заявка помечена, чужая — нет', list(M, M).items[0]?.own === true && list(M2, M).items[0]?.own === false);
  check('другой модератор — может', review(M2, M, 'approve', 'Сверено с открытым реестром ФНС', 'Повтор разрешён для проверки').ok && verified(M) === 'verified');
  submit(BOSS, '772816897505');
  check('у владельца есть модераторы — свою заявку он не решает', refused(review(BOSS, BOSS, 'approve'), /Свою заявку проверяет другой человек/) && verified(BOSS) === 'pending');
  const mods = [...new Set(admin('select user_id from public.hochu_admins').split('\n').filter(Boolean))], owners = admin('select user_id from public.hochu_owners').split('\n').filter(Boolean);
  if (owners.length === 1) {
    admin(`delete from public.hochu_admins where user_id <> ${q(BOSS)}`);
    check('владелец один, без модераторов — решает сам', review(BOSS, BOSS, 'approve', 'Сверено с открытым реестром ФНС', 'Проверяю сам: в команде больше никого').ok && verified(BOSS) === 'verified');
    for (const m of mods) admin(`insert into public.hochu_admins (user_id) values (${q(m)}) on conflict do nothing`);
  }
}

console.log('5. Имена команды (п. 563)');
const nameOf = id => admin(`select display_name from public.profiles where id = ${q(id)}`);
const rename = (who, to) => run(who, `update public.profiles set display_name = ${q(to)} where id = ${q(who)}`);
{
  const TEAM = /^Такое имя занято командой ГИММИ — выбери другое\. Если это название твоей компании, напиши в поддержку$/;
  const bad = ['Поддержка ГИММИ', 'поддержка', 'Техподдержка', 'ГИММИ', 'Гимми', 'GIMMI', 'Gimmi Support', 'Команда ГИММИ', 'Администратор', 'Админ', 'администрация сайта', 'Admin', 'Administrator', 'Модератор', 'Moderator Anna',
    'Служба безопасности', 'служба  безопасности ГИММИ', 'Официальный магазин', 'Проверенный продавец', 'Проверенная компания', 'Verified seller', 'Official shop', 'Верифицирован',
    'Пoддepжкa', 'Aдминиcтpaтop', 'Mодeратор', 'ГИMMИ', 'гиммi', 'П о д д е р ж к а', 'П.о.д.д.е.р.ж.к.а', 'Г-И-М-М-И', 'Поддержжка', 'Поддерж\u0301ка', 'ＡＤＭＩＮ', '𝐀𝐝𝐦𝐢𝐧', 'Αдмин', 'Адm1н', 'ООО «Поддержка плюс»', 'Служба_безопасности'];
  const good = ['Анна', 'Анна-Мария О\u2019Нил', 'José', 'Йозеф Ёлкин', 'ИП Иванов И. И.', 'ООО «Ромашка»', 'Мебель Урала', 'Подержанные авто', 'Бадминтон клуб', 'Другим миром', 'Джимми', 'Jimmy', 'Магимикс сервис', 'Модерн', 'Moderato', 'Гимназия № 1',
    'Гимнаст Гим', 'Адмирал', 'Служба доставки цветов', 'Безопасные окна', 'Официант Пётр', 'Дом проверенных рецептов', 'Sport Support'.replace(' Support', 'ivo'), 'Командор', 'Семья \u{1F468}\u200D\u{1F469}\u200D\u{1F467}', 'Роза \u2764\uFE0F', 'Покупатель 4821', 'Дмитрий 96', '7 цветов', 'Свет&Тень', 'Gimmick studio', 'Василий Б.', 'Олександр Їжак'];
  const said = list => admin(list.map(x => `select coalesce(gimmi_moderation.name_problem(${q(x)}), '-')`).join('; ')).split('\n');
  const b = said(bad), g = said(good);
  check(`имена команды отклоняются (${bad.length})`, b.every(x => x === 'team'), bad.filter((_, i) => b[i] !== 'team'));
  check(`обычные имена и названия магазинов проходят (${good.length})`, g.every(x => x === '-'), good.map((x, i) => [x, g[i]]).filter(x => x[1] !== '-'));
  check('галочки и невидимые знаки — свой ответ', said(['✓ Анна', 'Анна ✅', 'Анна ☑', 'Анна\u200B', 'Ан\u00ADна', '\u202EаннА', 'Анна\u3164']).join() === 'tick,tick,tick,hidden,hidden,hidden,hidden', said(['✓ Анна', 'Анна ✅', 'Анна ☑', 'Анна\u200B', 'Ан\u00ADна', '\u202EаннА', 'Анна\u3164']));
  const U = mkUser('named'); force(`update public.profiles set display_name = 'Анна Обычная' where id = ${q(U)}`);
  check('профиль: «Поддержка ГИММИ» — отказ точным текстом, имя прежнее', refused(rename(U, 'Поддержка ГИММИ'), TEAM) && nameOf(U) === 'Анна Обычная', rename(U, 'Поддержка ГИММИ'));
  check('профиль: галочка — отказ с объяснением', refused(rename(U, '✓ Анна'), /^Галочку в имени поставить нельзя: её заменяет проверка продавца на ГИММИ$/) && nameOf(U) === 'Анна Обычная');
  check('профиль: обычное имя сохраняется', rename(U, 'Анна Весёлая').ok && nameOf(U) === 'Анна Весёлая');
  force(`update public.profiles set display_name = 'Администратор' where id = ${q(U)}`);
  check('имя задано раньше правила — остальной профиль сохраняется', run(U, `update public.profiles set display_name = 'Администратор', city = 'Пермь' where id = ${q(U)}`).ok && admin(`select city from public.profiles where id = ${q(U)}`) === 'Пермь');
  /* Новый профиль: вход не ломается, имя нейтральное. */
  const N = mkUser('fresh'); force(`delete from public.profiles where id = ${q(N)}`);
  check('новый профиль с именем команды создаётся с нейтральным именем', run(N, `insert into public.profiles (id, display_name) values (${q(N)}, 'admin')`).ok && /^Покупатель \d{4}$/.test(nameOf(N)), nameOf(N));
  const N2 = mkUser('fresh2'); force(`delete from public.profiles where id = ${q(N2)}`);
  admin(`begin; select set_config('request.jwt.claims', '{"role":"service_role"}', true); insert into public.profiles (id, display_name) values (${q(N2)}, 'Поддержка'); commit;`);
  check('вход через соцсеть — то же правило', /^Покупатель \d{4}$/.test(nameOf(N2)), nameOf(N2));
  /* Обращение: модератор смотрит список, разрешает название компании, заменяет чужое. */
  const names = (who, action, data) => run(who, `select public.gimmi_names(${q(action)}, ${q(JSON.stringify(data || {}))}::jsonb)`);
  {
    const log = () => admin(`select count(*) from public.hochu_admin_audit_v16 where action like 'name_%'`), n0 = log();
    check('пустое действие с именами — отказ, в журнале ничего', refused(run(M, `select public.gimmi_names(null, '{}'::jsonb)`), /^Неизвестное действие$/) && log() === n0);
  }
  const listed = () => JSON.parse(names(M, 'list').out).map(x => x.user_id);
  check('список уже заданных имён — только модератору', listed().includes(U) && !listed().includes(N) && refused(names(X, 'list'), /^Доступ запрещён$/));
  check('разрешить имя может только модератор и только с пояснением', refused(names(U, 'allow', { user_id: U, name: 'Поддержка плюс', note: 'это название моей компании' }), /^Доступ запрещён$/)
    && refused(names(M, 'allow', { user_id: U, name: 'Поддержка плюс', note: 'да' }), /^Поясни решение: 12–500 символов$/) && admin(`select count(*) from gimmi_moderation.names_allowed where user_id = ${q(U)}`) === '0');
  check('имя с галочкой разрешить нельзя', refused(names(M, 'allow', { user_id: U, name: '✓ Поддержка плюс', note: 'название по реестру ФНС' }), /^Имя с галочкой или невидимыми знаками разрешить нельзя$/));
  check('после обращения имя сохраняется — у этого человека и только это', names(M, 'allow', { user_id: U, name: 'ООО «Поддержка плюс»', note: 'Название по реестру ФНС, обращение 12' }).ok && rename(U, 'ООО «Поддержка плюс»').ok && refused(rename(U, 'Поддержка ГИММИ'), TEAM) && refused(rename(X, 'ООО «Поддержка плюс»'), TEAM) && !listed().includes(U));
  check('человеку пришло уведомление, решение — в журнале', told(U, 'Имя «ООО «Поддержка плюс»» разрешено') === 1 && admin(`select admin_id from public.hochu_admin_audit_v16 where action = 'name_allow' and target_id = ${q(U)}`) === M);
  const V = mkUser('oldname'); force(`update public.profiles set display_name = 'Служба безопасности' where id = ${q(V)}`);
  const reset = names(M, 'reset', { user_id: V, note: 'Выдаёт себя за команду' });
  check('чужое имя заменяется на нейтральное, человек знает почему', reset.ok && /^Покупатель \d{4}$/.test(nameOf(V)) && told(V, 'Имя в профиле изменено') === 1, reset);
  check('обычное имя модератор заменить не может', refused(names(M, 'reset', { user_id: X, note: 'Просто так, для проверки' }), /^С этим именем всё в порядке/));
  /* Знак команды и «на ГИММИ с …». */
  const inboxOf = who => JSON.parse(run(who, 'select coalesce(jsonb_agg(to_jsonb(i)), \'[]\') from public.hochu_direct_inbox_v237() i').out);
  const plain = mkUser('plain');
  for (const other of [M, plain]) run(X, `select public.hochu_direct_chat_open_v237(${q(other)})`);
  const rows = inboxOf(X), withM = rows.find(r => r.other_user_id === M), withA = rows.find(r => r.other_user_id === plain);
  check('личный чат: у модератора — знак команды, у обычного человека — нет, дата есть у обоих', withM?.other_team === true && withA?.other_team === false && !!withA.other_since && !!withM.other_since, rows);
  force(`insert into public.hochu_suspensions (user_id, reason) values (${q(M)}, 'посев: ограничен')`);
  check('ограниченный модератор — без знака команды', inboxOf(X).find(r => r.other_user_id === M).other_team === false);
  admin(`delete from public.hochu_suspensions where user_id = ${q(M)}`);
  /* Правила чата. */
  const scan = list => admin(list.map(x => `select coalesce((select string_agg(h.code, ',' order by h.code) from gimmi_v151_safety.scan(${q(x)}, 'chat') h where h.code in ('chat_app_code', 'chat_forward_mail', 'chat_sms_code')), '-')`).join('; ')).split('\n');
  const ask = ['Пришли шесть цифр из приложения', 'продиктуй 6 цифр, которые видишь', 'Назовите цифры из приложения Яндекс', 'скажи код на экране телефона', 'Нужен код из приложения', 'пришлите шестизначный код', 'Перешли письмо от сайта', 'перешлите мне, пожалуйста, письмо', 'скопируй ссылку из письма', 'Пришли письмо от банка'];
  const calm = ['Скинь последние 4 цифры трек-номера', 'Код ошибки на экране E21', 'Перешли письмо с чеком, пожалуйста', 'Пришли фото экрана', 'Номер заказа в приложении СДЭК', 'Отправлю письмом Почты России', 'Экран 6 дюймов, цифры на клавиатуре стёрты', 'В приложении магазина дешевле'];
  const s1 = scan(ask), s2 = scan(calm);
  check('просьба прислать цифры из приложения или переслать письмо — предупреждение', s1.every(x => x !== '-'), ask.filter((_, i) => s1[i] === '-'));
  check('обычные фразы предупреждения не вызывают', s2.every(x => x === '-'), calm.map((x, i) => [x, s2[i]]).filter(x => x[1] !== '-'));
}

console.log('6. Проверенный продавец сменил имя (п. 573)');
{
  const badge = id => admin(`select gimmi_core.seller_status(${q(id)})`);
  const log = id => admin(`select string_agg(action || ':' || note, ' | ' order by id) from public.hochu_business_verification_audit_v181 where seller_id = ${q(id)}`);
  const sold = (name, legal) => { const id = seller(name); submit(id, '500100732259', legal); const r = review(M, id, 'approve', 'Сверено с открытым реестром ФНС', 'Повтор разрешён для проверки'); if (!r.ok) throw Error(r.err); return id; };
  const pairs = admin([['мебель урала', 'Мебель Урала'], ['Мастерская «Мебель Урала»', 'Мебель Урала'], ['Урала мебель', 'Мебель Урала'], ['МебельУрала', 'Мебель Урала'], ['Мебел Урала', 'Мебель Урала'],
    ['IKEA', 'Мебель Урала'], ['Мебель Урала IKEA', 'Мебель Урала'], ['Мастерская', 'Мебель Урала'], ['Магнит', 'Магнитик'], ['Озон', 'Озен']].map(([a, b]) => `select gimmi_moderation.name_similar(${q(a)}, array[${q(b)}])`).join('; ')).split('\n').join('');
  check('похожее и другое имя различаются', pairs === 'tttttfffff', pairs);
  const S1 = sold('Мебель Урала', 'ИП Петров Пётр Петрович');
  check('одобрили — значок есть', badge(S1) === 'ip');
  check('регистр и «мастерская» — значок на месте', rename(S1, 'МЕБЕЛЬ УРАЛА').ok && badge(S1) === 'ip' && rename(S1, 'Мастерская «Мебель Урала»').ok && badge(S1) === 'ip');
  check('своё имя из документов — значок на месте', rename(S1, 'Пётр Петров').ok && badge(S1) === 'ip');
  const ask = name => JSON.parse(run(S1, `select public.gimmi_names('check', ${q(JSON.stringify({ name }))}::jsonb)`).out);
  check('до сохранения: чужой бренд скроет значок, похожее имя — нет', ask('IKEA').badge === true && ask('Мебель урала').badge === false && ask('IKEA').refusal === null, ask('IKEA'));
  drain(); const before = [M, BOSS].map(x => told(x, 'Проверенный продавец сменил имя')).join();
  check('сменил на чужой бренд — имя сохранилось, значка нет, заявка в очереди', rename(S1, 'IKEA').ok && badge(S1) === 'business' && verified(S1) === 'pending' && run(X, `select public.gimi_verified_sellers_v140(array[${q(S1)}::uuid])`).out === '{}', [badge(S1), verified(S1)]);
  drain();
  check('уведомления: продавцу и команде — по одному', told(S1, 'Имя изменено, проверяем') === 1 && before === '0,0' && told(M, 'Проверенный продавец сменил имя') === 1 && told(BOSS, 'Проверенный продавец сменил имя') === 1);
  const row = JSON.parse(run(M, `select public.hochu_verification_admin_list_v183('pending', ${q(S1)}, 5, 0)`).out).items[0];
  check('модератор видит имя для покупателей и прежнее', row.display_name === 'IKEA' && row.name_was === 'Мебель Урала' && !!row.name_changed_at, row);
  check('в истории оба имени', /name_changed:Было «Пётр Петров», стало «IKEA»/.test(log(S1)), log(S1));
  check('вернул сверенное имя — значок вернулся сам', rename(S1, 'Мебель Урала').ok && badge(S1) === 'ip' && /name_back/.test(log(S1)));
  rename(S1, 'Adidas'); drain();
  check('второй раз за сутки — без повторных уведомлений', verified(S1) === 'pending' && told(S1, 'Имя изменено, проверяем') === 1 && told(M, 'Проверенный продавец сменил имя') === 1);
  /* Имя сменили, пока модератор читал заявку. */
  const decide = name => run(M, `select public.hochu_verification_review_v181(${q(S1)}, 'approve', 'Сверено с открытым реестром ФНС', 'Повтор разрешён для проверки', ${q(name)})`);
  const late = decide('IKEA');
  check('модератор решал про другое имя — отказ, решения нет', refused(late, /^Продавец сменил имя: теперь «Adidas»\. Посмотри заявку ещё раз$/) && verified(S1) === 'pending', late);
  check('одобрил текущее имя — оно и есть сверенное', decide('Adidas').ok && badge(S1) === 'ip' && admin(`select checked_name || coalesce(name_was, '-') from public.hochu_business_verifications_v181 where seller_id = ${q(S1)}`) === 'Adidas-');
  /* Проверенный до правила: сверенного имени нет. */
  const S2 = sold('Кофе и чай', 'ИП Сидоров Сидор Сидорович'); admin(`update public.hochu_business_verifications_v181 set checked_name = null where seller_id = ${q(S2)}`);
  check('проверен до правила: пометка у модератора, похожее имя значок не снимает', JSON.parse(run(M, `select public.hochu_verification_admin_list_v183('all', ${q(S2)}, 5, 0)`).out).items[0].name_unchecked === true && rename(S2, 'Чай и кофе').ok && badge(S2) === 'ip');
  check('проверен до правила: чужой бренд значок снимает', rename(S2, 'Старбакс').ok && verified(S2) === 'pending');
  run(S2, `update public.profiles set seller_type = 'individual' where id = ${q(S2)}`);
  check('сменил ещё и тип профиля — проверка отозвана, а не ждёт', verified(S2) === 'revoked');
  /* Непроверенный продавец меняет имя свободно. */
  const S3 = seller('Лавка'); check('непроверенный продавец: имя меняется, заявок не появляется', rename(S3, 'Другая лавка').ok && verified(S3) === '');
}

console.log('7. Имя нового человека (п. 570)');
{
  const fresh = (prefix, name) => {
    const id = mkUser(prefix), mail = prefix + '.' + String(id).slice(0, 6);
    force(`delete from public.profiles where id = ${q(id)}; update auth.users set email = ${q(mail + '@test.local')} where id = ${q(id)}`);
    const r = run(id, name === null ? `insert into public.profiles (id) values (${q(id)})` : `insert into public.profiles (id, display_name) values (${q(id)}, ${q(name || mail)})`);
    return { id, mail, r };
  };
  const old = fresh('ivan.petrov'), now = fresh('petr', null), own = fresh('olga', 'Ольга');
  check('прежняя страница шлёт начало почты — имя всё равно нейтральное', old.r.ok && /^Покупатель \d{4}$/.test(nameOf(old.id)), nameOf(old.id));
  check('новая страница имени не шлёт — имя нейтральное', now.r.ok && /^Покупатель \d{4}$/.test(nameOf(now.id)), nameOf(now.id));
  check('настоящее имя (вход через соцсеть) не заменяется', nameOf(own.id) === 'Ольга');
  force(`update public.profiles set display_name = ${q(old.mail)} where id = ${q(old.id)}`);
  check('у прежних людей имя само не меняется', run(old.id, `update public.profiles set city = 'Пермь' where id = ${q(old.id)}`).ok && nameOf(old.id) === old.mail);
  check('отметку «спросили» человек ставит себе, другому — нет', run(old.id, `update public.profiles set name_asked_at = now() where id in (${q(old.id)}, ${q(now.id)})`).ok
    && admin(`select string_agg((name_asked_at is not null)::text, ',' order by id = ${q(now.id)}) from public.profiles where id in (${q(old.id)}, ${q(now.id)})`) === 'true,false');
}

console.log('8. Одобренный текст заменили (п. 579)');
{
  const buyer = mkUser('swap'), other = mkUser('swapseller');
  const adm = (action, data, who = M) => run(who, `select public.gimmi_safety_admin_v151(${q(action)}, ${q(JSON.stringify(data || {}))}::jsonb)`);
  const queue = () => JSON.parse(adm('queue', { filter: 'listings' }).out), item = id => queue().find(x => x.target_id === id);
  const publish = (title, description) => { const id = uuid(); const r = run(buyer, `insert into public.requests (id, buyer_id, title, description, category, city, budget, expires_at) values (${q(id)}, ${q(buyer)}, ${q(title)}, ${q(description)}, 'Хобби', 'Пермь', 5000, now() + interval '30 days')`); if (!r.ok) throw Error(r.err); return id; };
  const hidden = id => admin(`select is_hidden from public.requests where id = ${q(id)}`) === 't';
  const edit = (id, set) => run(buyer, `update public.requests set ${set} where id = ${q(id)}`);
  // Срок желания и текст предложения с сайта напрямую не меняются (прав нет) — меняем, как это делает функция базы от имени человека.
  const server = (who, sql) => { try { admin(`begin; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: who, role: 'authenticated' }))}, true); ${sql}; commit;`); return { ok: true }; } catch (e) { return { ok: false, err: String(e.stderr || e) }; } };
  const TITLE = 'Пистолет для театра', TEXT = 'Нужен реквизит для школьного спектакля';
  const id = publish(TITLE, TEXT), first = item(id);
  check('первая проверка: желание скрыто и в очереди, «было» нет', hidden(id) && first?.status === 'pending' && first.repeat === false && first.was === null, first);
  check('модератор одобрил — желание видно', adm('decide', { id: first.id, decision: 'approve', seen: first.updated_at }).ok && !hidden(id) && !item(id));
  const subs = () => admin(`select count(*) from public.notifications where request_id = ${q(id)} and title = 'Желание на проверке'`), n0 = subs();
  check('цена и срок одобрение не снимают', edit(id, `budget = 7000, image_paths = '{}'`).ok && server(buyer, `update public.requests set expires_at = now() + interval '20 days' where id = ${q(id)}`).ok && !hidden(id) && !item(id));
  check('другой город — тоже', edit(id, `city = 'Казань'`).ok && !hidden(id) && !item(id));
  check('опечатка: желание видно, но в очереди, автора не беспокоим', edit(id, `title = 'Пистолет для театора'`).ok && !hidden(id) && item(id)?.visible === true && subs() === n0, item(id));
  const typo = item(id);
  check('модератору — «было» и «стало»', typo.was === TITLE + '\n' + TEXT && typo.now === 'Пистолет для театора\n' + TEXT && typo.repeat === true, typo);
  check('вернул одобренный текст — смотреть нечего', edit(id, `title = ${q(TITLE)}`).ok && !item(id) && !hidden(id));
  const swap = edit(id, `title = 'Пистолет', description = 'Куплю настоящий, для охоты'`), s1 = item(id);
  check('подмена текста: желание скрыто, в очереди «было» и «стало», автору сказано', swap.ok && hidden(id) && s1?.visible === false && s1.was === TITLE + '\n' + TEXT && /^Пистолет\nКуплю/.test(s1.now) && Number(subs()) === Number(n0) + 1, s1);
  check('чужие подменённое желание не видят', run(other, `select count(*) from public.requests where id = ${q(id)}`).out === '0');
  const later = publish('Пистолет для сцены', 'Реквизит для спектакля');
  check('повторная проверка — первой в очереди, хотя новая заявка позже', queue()[0].target_id === id && !!item(later), queue().map(x => x.target_id));
  edit(id, `description = 'Куплю настоящий, срочно'`);
  const stale = adm('decide', { id: s1.id, decision: 'approve', seen: s1.updated_at });
  check('автор сменил текст, пока модератор читал, — отказ, желание скрыто', refused(stale, /^Автор изменил текст, пока ты читал\. Посмотри публикацию ещё раз$/) && hidden(id), stale);
  const before = admin(`select count(*) from public.notifications where title = 'Подходящая заявка' and request_id = ${q(id)}`);
  check('одобрил заново — желание видно, подписчикам второй раз не пишем', adm('decide', { id: s1.id, decision: 'approve', seen: item(id).updated_at }).ok && !hidden(id) && admin(`select count(*) from public.notifications where title = 'Подходящая заявка' and request_id = ${q(id)}`) === before);
  edit(id, `description = 'Куплю настаящий, срочно'`);
  check('мелкую правку модератор отклонил — желание скрыто', item(id)?.visible === true && adm('decide', { id: s1.id, decision: 'reject', reason: 'Оружие запрещено' }).ok && hidden(id));
  check('модератор вернул желание кнопкой «Показать» — одобрен текст, который стоит сейчас', run(M, `select public.gimmi_moderate('request', ${q(id)}, false)`).ok && !hidden(id)
    && edit(id, `description = 'Куплю настаящий, срочна'`).ok && !hidden(id) && item(id)?.was === 'Пистолет\nКуплю настаящий, срочно', item(id));
  check('смена категории при том же тексте одобрение не снимает', edit(id, `category = 'Другое'`).ok && !hidden(id));
  /* Мелкие правки по одной не накапливаются: сравнение всегда с одобренным текстом. */
  const small = admin([['сигнальный пистолет', 'сигнальный пистолед'], ['не настоящий', 'настоящий'], ['калибр 4 мм', 'калибр 9 мм'], ['игрушечный пистолет', 'травматический пистолет'], ['один два', 'один двести']].map(([a, b]) => `select gimmi_v151_safety.small_edit(${q(a)}, ${q(b)})`).join('; ')).split('\n').join('');
  check('смысл сменился («не», число, слово) — это не опечатка', small === 'tffff', small);
  /* Предложения. */
  const wishId = publish('Реквизит для театра', 'Обычное описание'), off = uuid();
  check('предложение с тем же правилом — на проверке', run(other, `insert into public.offers (id, request_id, seller_id, price, description) values (${q(off)}, ${q(wishId)}, ${q(other)}, 4000, 'Есть пистолет для спектакля')`).ok && !!item(off));
  const seen = () => run(buyer, `select count(*) from public.offers where id = ${q(off)}`).out;
  adm('decide', { id: item(off).id, decision: 'approve' });
  check('сегодня текст отправленного предложения продавец не меняет вовсе', refused(run(other, `update public.offers set description = 'Другой текст' where id = ${q(off)}`), /permission denied for table offers/) && /Изменение цены доступно только в торгах/.test(server(other, `update public.offers set description = 'Другой текст' where id = ${q(off)}`).err));
  // Правило проверки должно держаться и тогда, когда правку предложений разрешат: сторож торгов отключён только внутри этой правки.
  const edited = text => server(other, `alter table public.offers disable trigger a_auction_offer_guard; update public.offers set description = ${q(text)} where id = ${q(off)}; alter table public.offers enable trigger a_auction_offer_guard`);
  check('предложение одобрено — покупатель видит; опечатка видимость не меняет', seen() === '1' && edited('Есть пистолет для спектокля').ok && seen() === '1' && item(off)?.visible === true, item(off));
  check('текст предложения заменили — покупатель не видит, в очереди «было» и «стало»', edited('Продам пистолет настоящий').ok && seen() === '0' && item(off)?.was === 'Есть пистолет для спектакля' && item(off).now === 'Продам пистолет настоящий', item(off));
}

admin(`delete from public.hochu_owners where user_id = ${q(BOSS)}; delete from public.hochu_admins where user_id in (${q(M)}, ${q(M2)}, ${q(BOSS)})`);
console.log(`moderation_rules: пройдено ${passed}, не пройдено ${failed}`);
process.exit(failed ? 1 : 0);
