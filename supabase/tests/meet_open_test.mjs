// Аудит 164.3.118, пп. 836, 837, 840: кому открыт адрес встречи, что делает модератор и что можно после начала.
//   836 — пять ролей и все ответы сервера: адрес, примечание и имя — только автору, организатору и тем, у кого есть место;
//   840 — после начала встречу не отменяют и не переносят: отмечают, как она прошла, участники получают вопрос;
//   837 — «Скрыть встречу» и ограниченный организатор: ленты нет, записаться нельзя, записавшиеся предупреждены, потом всё вернулось.
// На каждый новый отказ — запрещённое действие, точный текст, сверка базы и то же действие без нарушения.
//   STAND_DB=<стенд> node supabase/tests/meet_open_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const refused = (r, text) => !r.ok && r.err === text;
const calm = () => admin('truncate gimi_launch_private.rate_windows');
const RULES = '2026-12-03';
admin(`insert into gimi_meet_private.config (key, value) values ('rules_version', ${q(RULES)}) on conflict (key) do update set value = excluded.value`);
const json = r => (r.ok ? { ok: true, d: JSON.parse(r.out || 'null') } : r);
const act = (uid, action, data) => { calm(); return json(run(uid, `select public.gimi_meet_v101(${q(action)}, ${q(JSON.stringify(['confirm', 'reserve'].includes(action) ? { adult: true, rules: true, rules_version: RULES, ...data } : data))}::jsonb)`)); };
const get = (uid, id) => json(run(uid, `select public.gimi_meet_get_v101(${q(id)})`));
const feed = (uid, scope = 'active') => json(run(uid, `select public.gimi_meet_feed_v101(null, null, ${q(scope)}, 80)`)).d;
const next = (uid, action, id) => { calm(); return json(run(uid, `select public.gimi_meet_next_v107(${q(action)}, ${q(id)})`)); };
const notes = (uid, id, where = 'true') => JSON.parse(admin(`select coalesce(json_agg(json_build_object('title', title, 'body', body, 'kind', kind) order by created_at, id), '[]') from public.notifications where recipient_id = ${q(uid)} and ref = ${q(id)} and ${where}`));
const asked = (uid, id) => Number(admin(`select count(*) from gimi_meet_private.outcomes o join public.notifications n on n.id = o.notice_id where o.meet_id = ${q(id)} and o.user_id = ${q(uid)} and n.title = 'Как прошла встреча?'`));
const soon = hours => new Date(Date.now() + hours * 3600e3).toISOString();
const snap = id => admin(`select md5(string_agg(x, '|')) from (select m::text x from gimi_meet_private.meets m where id = ${q(id)} union all select p::text from gimi_meet_private.proposals p where meet_id = ${q(id)} union all select c::text from gimi_meet_private.confirmations c where meet_id = ${q(id)} union all select i::text from gimi_meet_private.interests i where meet_id = ${q(id)} union all select n::text from public.notifications n where ref = ${q(id)} order by 1) t`);
const block = (a, b) => admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(a)}, ${q(b)})`);
const unblock = () => admin('delete from hochu_workspace_private.blocks');
const terms = (id, extra = {}) => ({ id, starts_at: soon(96), confirm_deadline: soon(72), address: 'ул. Примерная, 1, кв. 5', note: 'Скидываемся по 400 ₽ на месте. Домофон 5', area: 'Парк Маяковского', price: 0, ...extra });
const meet = (uid, title, needed = 5) => { const r = act(uid, 'create', { title, format: 'hike', city: 'Казань', needed }); if (!r.ok) throw new Error(title + ': ' + r.err); return r.d.id; };
const start = (id, hoursAgo) => admin(`update gimi_meet_private.proposals set confirm_deadline = now() - interval '1 hour' * ${hoursAgo + 1}, starts_at = now() - interval '1 hour' * ${hoursAgo} where id = (select chosen_proposal_id from gimi_meet_private.meets where id = ${q(id)})`);

const A = mkUser('Автор'), O = mkUser('Организатор'), P = mkUser('Участник'), P2 = mkUser('Второй'), S = mkUser('Посторонний'), X = mkUser('Чёрный'), M = mkUser('Модератор'), Z = mkUser('Прохожий'), B = mkUser('Второй автор');
admin(`insert into public.hochu_admins (user_id) values (${q(M)})`);
const SECRET = /Примерная|кв\. 5|Домофон|Тест Автор|Тест Организатор/;
const leak = d => SECRET.test(JSON.stringify(d ?? null));

console.log('1. П. 836: до выбора условий');
const id = meet(A, 'Поход выходного дня');
act(O, 'propose', terms(id));
check('гость и посторонний не видят предложений с адресом и имён', !leak(get(null, id).d) && !leak(get(S, id).d) && get(S, id).d.proposals.length === 0 && get(S, id).d.offers === 1, get(S, id));
check('автор видит предложение целиком', get(A, id).d.proposals.length === 1 && /кв\. 5/.test(get(A, id).d.proposals[0].address) && get(A, id).d.proposals[0].by_name === 'Тест Организатор', get(A, id).d);
check('кто предложил — своё предложение и имя автора', get(O, id).d.proposals[0].is_mine && get(O, id).d.author_name === 'Тест Автор', get(O, id).d);

console.log('2. П. 836: после выбора, пять ролей');
act(A, 'accept', { id, proposal_id: get(A, id).d.proposals[0].id });
act(P, 'confirm', { id });
act(S, 'interest', { id });
for (const [who, uid] of [['гость', null], ['посторонний с отметкой «интересно»', S], ['без отметки', P2]]) {
  const one = get(uid, id).d, row = feed(uid).find(x => x.id === id);
  check(`${who}: адреса, примечания и имени нет ни в карточке, ни в ленте`, !leak(one) && !leak(row) && one.terms.place_open === false, one);
  check(`${who}: видно город, район, время, цену и сумму вскладчину`, one.city === 'Казань' && one.terms.area === 'Парк Маяковского' && !!one.terms.starts_at && one.terms.price === 0 && one.terms.note === 'Скидываемся по 400 ₽'
    && one.terms.address === 'Парк Маяковского. Точный адрес откроется, когда займёшь место', one.terms);
}
check('«Позови на следующую» и снятая отметка тоже не выдают адрес', !leak(next(S, 'on', id).d) && !leak(next(S, 'off', id).d) && !leak(act(S, 'interest', { id, on: false }).d));
for (const [who, uid] of [['участник', P], ['автор', A], ['организатор', O]]) {
  const one = get(uid, id).d;
  check(`${who}: адрес, примечание и имя открыты`, one.terms.place_open && one.terms.address === 'ул. Примерная, 1, кв. 5' && /Домофон 5/.test(one.terms.note) && one.terms.organizer_name === 'Тест Организатор' && one.author_name === 'Тест Автор', one.terms);
}
check('ответ на запись сразу открывает адрес', act(P2, 'confirm', { id }).d.terms.address === 'ул. Примерная, 1, кв. 5');
check('отказался — адрес снова закрыт', act(P2, 'decline', { id }).ok && !leak(get(P2, id).d), get(P2, id).d);

console.log('3. П. 836: резерв');
{
  const r = meet(A, 'Резерв без адреса', 2); act(A, 'propose', terms(r)); act(P, 'confirm', { id: r }); act(P2, 'confirm', { id: r });
  const wait = act(S, 'reserve', { id: r });
  check('в резерве адрес закрыт', wait.d.result === 'reserve' && !leak(wait.d), wait.d);
  act(P2, 'decline', { id: r });
  check('место предложено, но не занято — ещё закрыт', get(S, r).d.me.spot_open && !leak(get(S, r).d));
  check('занял место — открыт', act(S, 'confirm', { id: r }).d.terms.address === 'ул. Примерная, 1, кв. 5');
  // новый адрес и перенос
  act(X, 'interest', { id: r });
  act(A, 'change_terms', { id: r, address: 'ул. Тайная, 7' });
  const seat = notes(S, r, `title = 'Уточнили адрес встречи'`), only = notes(X, r, `title = 'Уточнили адрес встречи'`);
  check('новый адрес: участнику — сам адрес, интересующемуся — только «адрес уточнили»', seat.length === 1 && /ул\. Тайная, 7/.test(seat[0].body) && only.length === 1 && !/Тайная/.test(only[0].body) && /видят те, у кого есть место/.test(only[0].body), [seat, only]);
  act(A, 'change_terms', { id: r, address: 'ул. Скрытая, 9', starts_at: soon(120) });
  check('перенос с новым адресом — так же', /Скрытая, 9/.test(notes(S, r, `kind = 'moved'`)[0].body) && notes(X, r, `title = 'Встречу перенесли'`).length === 1 && !/Скрытая/.test(notes(X, r, `title = 'Встречу перенесли'`)[0].body), notes(X, r));
}

console.log('4. П. 836: «Район или площадка» — видно всем');
{
  const m2 = meet(A, 'Строка для всех'), bad = (area, text) => { const was = snap(m2), r = act(A, 'propose', terms(m2, { area })); return refused(r, text) && snap(m2) === was; };
  check('квартира в открытой строке — отказ, ничего не записано', bad('Ленина 5, кв. 7', 'В строке «Район или площадка» — только район или название места: её видят все'));
  check('телефон — отказ', bad('Звони 8 912 345-67-89', 'В строке «Район или площадка» не нужны телефоны и ссылки: её видят все'));
  check('длиннее 120 — отказ', bad('п'.repeat(121), 'Район или площадка — не длиннее 120 символов'));
  check('обычный район проходит', act(A, 'propose', terms(m2, { area: ' Стадион  «Динамо» ' })).d.terms.area === 'Стадион «Динамо»');
  const old = act(A, 'change_terms', { id: m2, note: 'как пройти' });
  check('старый сайт строку не присылает — она остаётся', old.d.terms.area === 'Стадион «Динамо»', old);
  const m3 = meet(A, 'Без строки'); const { area, ...plain } = terms(m3); act(A, 'propose', plain);
  check('строки нет — посторонний видит только город', get(S, m3).d.terms.area === '' && get(S, m3).d.terms.address === 'Точный адрес откроется, когда займёшь место', get(S, m3).d.terms);
  for (const m of [m2, m3]) act(A, 'cancel', { id: m });
}

console.log('5. П. 836: чёрный список');
{
  const inFeed = uid => feed(uid).some(x => x.id === id);
  for (const [who, a, b] of [['автор внёс человека', A, X], ['человек внёс автора', X, A], ['организатор внёс человека', O, X]]) {
    block(a, b);
    const was = snap(id);
    check(`${who}: в ленте встречи нет, по ссылке — «Встреча недоступна»`, !inFeed(X) && refused(get(X, id), 'Встреча недоступна') && refused(next(X, 'on', id), 'Встреча недоступна') && snap(id) === was, get(X, id));
    unblock();
    check('сняли — всё на месте', inFeed(X) && get(X, id).ok && next(X, 'on', id).ok);
    next(X, 'off', id);
  }
  act(X, 'confirm', { id }); block(A, X);
  const mine = get(X, id);
  check('у кого место уже есть: встреча открывается, адреса и имён нет, отказаться можно', mine.ok && !leak(mine.d) && mine.d.me.state === 'confirmed' && feed(X, 'mine').some(x => x.id === id) && act(X, 'decline', { id }).ok, mine);
  unblock();
}

console.log('6. П. 840: встреча началась');
{
  const m = meet(A, 'Уже началась', 2); act(O, 'propose', terms(m)); act(A, 'accept', { id: m, proposal_id: get(A, m).d.proposals[0].id });
  const pid = get(A, m).d.terms.proposal_id;
  act(P2, 'propose', terms(m)); const other = get(A, m).d.proposals.find(x => x.id !== pid).id;
  act(P, 'confirm', { id: m }); act(P2, 'confirm', { id: m });
  const early = snap(m), r0 = act(A, 'mark_missed', { id: m });
  check('до начала «Не состоялась» — отказ', refused(r0, 'Отметить можно после начала встречи') && snap(m) === early && get(A, m).d.can_finish === false, r0);
  start(m, 3); const was = snap(m), text = 'Встреча уже началась. Отметь, как она прошла';
  const tries = [act(A, 'cancel', { id: m }), act(O, 'change_terms', { id: m, starts_at: soon(48), confirm_deadline: soon(24) }), act(A, 'no_booking', { id: m }), act(O, 'withdraw', { id: m, proposal_id: pid }), act(A, 'accept', { id: m, proposal_id: other })];
  check('отмена, перенос, «площадка не подтвердила», отзыв и смена условий — отказ, статус прежний', tries.every(r => refused(r, text)) && snap(m) === was && get(A, m).d.status === 'group_ready', tries);
  const alien = act(P, 'mark_missed', { id: m });
  check('участник отметить не может', refused(alien, 'Отметить встречу может автор или организатор') && snap(m) === was, alien);
  check('автору и организатору — кнопки «как прошла»', get(A, m).d.can_finish && get(O, m).d.can_finish && !get(P, m).d.can_finish);
  const done = act(O, 'mark_missed', { id: m, reason: 'Заболел' });
  check('«Не состоялась»: завершена, участники получили вопрос', done.ok && done.d.status === 'done' && done.d.finish === 'not_held' && asked(P, m) === 1 && asked(P2, m) === 1, done);
  check('объяснение видят участники, посторонний — нет', get(P, m).d.closed_reason === 'Заболел' && get(S, m).d.closed_reason === '' && get(S, m).d.finish === 'not_held');
  const answer = uid => json(run(uid, `select public.gimmi_meet_outcome(${q(m)}, false)`));
  check('ответы «не пришёл» принимаются, отметка у организатора — есть, встреча проведённой не считается', answer(P).ok && answer(P2).ok && get(A, m).d.missed && get(A, m).d.terms.organizer.missed === 1 && get(A, m).d.terms.organizer.held === 0, get(A, m).d.terms);

  const m2 = meet(A, 'Организатор отметил сам', 2); act(A, 'propose', terms(m2)); act(P, 'confirm', { id: m2 }); act(P2, 'confirm', { id: m2 }); start(m2, 1);
  check('«Встреча состоялась» — вопрос обоим', act(A, 'mark_done', { id: m2 }).d.finish == null && asked(P, m2) === 1 && asked(P2, m2) === 1);
  const m3 = meet(A, 'За час до начала', 2); act(A, 'propose', terms(m3)); act(P, 'confirm', { id: m3 }); act(P2, 'confirm', { id: m3 }); start(m3, -1);
  const late = act(A, 'cancel', { id: m3, reason: 'Дождь' });
  check('отмена меньше чем за два часа — можно, на странице остаётся «в день встречи»', late.ok && late.d.status === 'cancelled' && late.d.finish === 'day_cancel' && get(P, m3).d.finish === 'day_cancel', late);
  const m4 = meet(A, 'Отмена заранее', 2); act(A, 'propose', terms(m4));
  check('отмена заранее — без пометки', act(A, 'cancel', { id: m4 }).d.finish === null);
}

console.log('7. П. 837: модератор и ограниченный организатор');
{
  const mod = (kind, target, hide, rule = 'meets', reason = 'Просит деньги заранее') => json(run(M, `select public.gimmi_moderate(${q(kind)}, ${q(target)}, ${hide}, ${hide ? q(rule) : 'null'}, ${q(hide ? reason : '')})`));
  const inFeed = (uid, scope) => feed(uid, scope).some(x => x.id === id), stop = 'Встреча приостановлена — записаться нельзя';
  act(S, 'interest', { id });
  check('до меры: встреча в ленте, запись открыта', inFeed(P2) && get(P2, id).d.open > 0);
  // ограничили автора
  check('ограничили автора', mod('user', A, true).ok);
  let was = snap(id);
  check('в ленте у других и у гостя её нет, по ссылке — «Встреча недоступна»', !inFeed(P2) && !inFeed(null) && refused(get(Z, id), 'Встреча недоступна') && refused(get(null, id), 'Встреча недоступна'), [inFeed(P2), inFeed(null), get(Z, id), get(null, id)]);
  const tries = [act(P2, 'confirm', { id }), act(P2, 'reserve', { id }), act(P2, 'interest', { id }), act(P2, 'propose', terms(id))];
  check('вступить, отметить интерес и предложить условия нельзя', tries.every(r => refused(r, stop)) && snap(id) === was, tries);
  let n = notes(P, id, `title = 'Встреча приостановлена'`);
  check('участнику — одно сообщение «Не переводи деньги»', n.length === 1 && /организатор недоступен, встреча приостановлена\. Не переводи деньги/.test(n[0].body), n);
  check('участник встречу открывает, видит, что она стоит, и может отказаться', get(P, id).d.paused === 'organizer' && inFeed(P, 'mine') && feed(P, 'mine').find(x => x.id === id).paused === 'organizer');
  check('повторное решение по тому же аккаунту второго сообщения не шлёт', mod('user', A, true).ok && notes(P, id, `title = 'Встреча приостановлена'`).length === 1);
  check('сняли ограничение — встреча вернулась, участник узнал, запись открыта', mod('user', A, false).ok && inFeed(P2) && notes(P, id, `title = 'Встреча снова открыта'`).length === 1 && act(P2, 'confirm', { id }).d.result === 'confirmed', notes(P, id));
  act(P2, 'decline', { id });
  // ограничили организатора, который не автор
  mod('user', O, true);
  check('ограничили организатора — то же самое', !inFeed(P2) && refused(act(P2, 'confirm', { id }), stop));
  mod('user', O, false);
  // собственная мера
  const card = json(run(M, `select public.gimmi_moderation_card('meet', ${q(id)})`)).d;
  check('карточка модератора: текст, адрес и организатор', card.title === 'Поход выходного дня' && /Примерная/.test(card.text) && card.hidden === false && card.organizer.name === 'Тест Организатор' && card.author_id === A, card);
  was = snap(id);
  check('мера без пояснения — отказ', refused(mod('meet', id, true, 'meets', 'кор'), 'Поясни решение (8–500 символов) — пояснение увидит автор') && snap(id) === was);
  const alien = json(run(S, `select public.gimmi_moderate('meet', ${q(id)}, true, 'meets', 'Просто не нравится')`));
  check('не модератор скрыть не может', refused(alien, 'Доступ запрещён') && snap(id) === was, alien);
  check('жалоба участника', run(P, `insert into public.hochu_reports (reporter_id, target_type, target_id, reason, details) values (${q(P)}, 'meet', ${q(id)}, 'prepay', 'Просит перевести заранее')`).ok);
  const review = json(run(M, 'select public.gimmi_report_review(null)')).d;
  check('в разборе жалоб встреча показана как материал', review.report.target_id === id && review.card.kind === 'meet', review.card);
  check('«Скрыть встречу» по жалобе', json(run(M, `select public.gimmi_moderate('meet', ${q(id)}, true, 'meets', 'Просит деньги заранее', null, ${q(review.report.id)})`)).d.closed === 1);
  was = snap(id);
  check('скрыта: ленты нет, вступить нельзя, посторонний не открывает', !inFeed(P2) && refused(act(P2, 'confirm', { id }), stop) && refused(get(Z, id), 'Встреча недоступна') && snap(id) === was);
  const own = get(A, id).d; n = notes(A, id, `title = 'Встреча скрыта модератором'`);
  check('автору — причина и пункт правил: в сообщении и на странице', n.length === 1 && /Нарушен пункт: Правила площадки, раздел 7.*Просит деньги заранее\. Возразить можно на странице встречи\./.test(n[0].body) && own.paused === 'hidden' && own.hold.reason === 'Просит деньги заранее' && /раздел 7/.test(own.hold.rule), [n, own.hold]);
  check('участнику — предупреждение, причины он не видит', notes(P, id, `title = 'Встреча приостановлена' and body like '%модератор скрыл встречу%'`).length === 1 && !get(P, id).d.hold && get(P, id).d.paused === 'hidden');
  check('второй раз скрыть нельзя', refused(mod('meet', id, true), 'Встреча уже скрыта') && snap(id) === was);
  check('скрытую жалобу так просто не отклонить', admin(`select gimmi_moderation.hidden_by_staff('meet', ${q(id)})`) === 't');
  check('«Вернуть»: снова в ленте, запись открыта', mod('meet', id, false).ok && inFeed(P2) && act(P2, 'confirm', { id }).d.result === 'confirmed' && notes(A, id, `title = 'Встреча снова видна'`).length === 1);
  was = snap(id);
  check('вернуть видимую — отказ', refused(mod('meet', id, false), 'Встреча уже видна') && snap(id) === was);
  // срок сбора не сгорает, пока организатор ограничен
  const g = meet(B, 'Срок на паузе'); mod('user', B, true);
  admin(`update gimi_meet_private.meets set expires_at = now() - interval '1 hour' where id = ${q(g)}`); feed(null);
  mod('user', B, false);
  check('пока организатор ограничен, сбор не закрывается по сроку; вернули — есть ещё три дня', get(B, g).d.status === 'gathering' && admin(`select expires_at > now() + interval '2 days' from gimi_meet_private.meets where id = ${q(g)}`) === 't', get(B, g).d);
  // завершённую скрытую встречу не повторяют
  const done = meet(B, 'Скрытая прошедшая', 2); act(B, 'propose', terms(done)); act(P, 'confirm', { id: done }); act(P2, 'confirm', { id: done }); start(done, 1); act(B, 'mark_done', { id: done });
  mod('meet', done, true); was = admin(`select count(*) from gimi_meet_private.meets`);
  check('«Собраться снова» по скрытой — отказ', refused(act(B, 'repeat', { id: done }), 'Встреча скрыта модератором — собраться по ней снова нельзя') && admin(`select count(*) from gimi_meet_private.meets`) === was);
  mod('meet', done, false);
  check('вернули — повторить можно', act(B, 'repeat', { id: done }).ok);
}
console.log(`\nИтог: пройдено ${passed}, не прошло ${failed}`);
if (failed) { console.log(fails.map(f => ' - ' + f).join('\n')); process.exit(1); }
