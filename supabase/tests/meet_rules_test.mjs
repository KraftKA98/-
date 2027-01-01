// Новый аудит, пп. 589, 479, 480: правила встреч «Идём вместе» на базе.
//   589 — чёрный список, предел 20 в минуту и 100 в час, одно обновляемое уведомление о встрече, три отзыва подряд;
//   479 — бесплатная встреча: перенос и новый адрес не снимают людей, вопрос «Ты идёшь?», слова об авансе только где он был;
//   480 — место из резерва: приглашение со сроком, переход к следующему, открытое место.
// На каждый новый отказ — запрещённое действие, точный текст, сверка, что ничего не изменилось, и то же действие без нарушения.
//   STAND_DB=<стенд> node supabase/tests/meet_rules_test.mjs
import { execFile } from 'node:child_process';
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
const calm = () => admin('truncate gimi_launch_private.rate_windows');
const RULES = '2026-12-03';
admin(`insert into gimi_meet_private.config (key, value) values ('rules_version', ${q(RULES)}) on conflict (key) do update set value = excluded.value`);
const sqlOf = (action, data) => `select public.gimi_meet_v101(${q(action)}, ${q(JSON.stringify(['confirm', 'reserve', 'pay_start'].includes(action) ? { adult: true, rules: true, rules_version: RULES, ...data } : data))}::jsonb)`;
// Действие сайта: ответ — карточка встречи. Предел действий посеву не мешает (его проверяет раздел 2).
const act = (uid, action, data, quietly = true) => { if (quietly) calm(); const r = run(uid, sqlOf(action, data)); return r.ok ? { ok: true, d: JSON.parse(r.out) } : r; };
const get = (uid, id) => JSON.parse(run(uid, `select public.gimi_meet_get_v101(${q(id)})`).out);
const notes = (uid, id, where = 'true') => JSON.parse(admin(`select coalesce(json_agg(json_build_object('title', title, 'body', body, 'kind', kind, 'read', read_at is not null) order by created_at), '[]') from public.notifications where recipient_id = ${q(uid)} and ref = ${q(id)} and ${where}`));
const soon = hours => new Date(Date.now() + hours * 3600e3).toISOString();
const terms = (id, extra = {}) => ({ id, starts_at: soon(96), confirm_deadline: soon(72), address: 'Поле 3', price: 0, tz: 'Asia/Yekaterinburg', ...extra });
const snap = id => admin(`select (select row(m.status, m.terms_version, m.chosen_proposal_id)::text from gimi_meet_private.meets m where m.id = ${q(id)}) || (select count(*) from gimi_meet_private.interests where meet_id = ${q(id)}) || '/' || (select count(*) from gimi_meet_private.confirmations where meet_id = ${q(id)}) || '/' || (select count(*) from gimi_meet_private.proposals where meet_id = ${q(id)}) || '/' || (select count(*) from gimi_meet_private.consents where meet_id = ${q(id)}) || '/' || (select count(*) from public.notifications where ref = ${q(id)})`);
const block = (a, b) => admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(a)}, ${q(b)})`);
const unblock = () => admin('delete from hochu_workspace_private.blocks');
// Открытых встреч у автора не больше пяти: лишние прошлые сценарии закрываем.
const meet = (uid, title, needed) => admin(`update gimi_meet_private.meets set status = 'cancelled' where id in (select id from gimi_meet_private.meets where author_id = ${q(uid)} and status not in ('done', 'cancelled', 'expired') order by created_at desc offset 3)`) || act(uid, 'create', { title, format: 'football', city: 'Екатеринбург', needed }).d.id;

const A = mkUser('author'), O = mkUser('organizer'), P = [1, 2, 3, 4, 5, 6].map(i => mkUser('p' + i)), X = mkUser('blocked');

console.log('1. П. 589: чёрный список');
{
  const M = meet(A, 'Футбол во дворе', 5), limited = /^Взаимодействие с этим пользователем ограничено$/;
  block(A, X);
  let was = snap(M);
  const propose = act(X, 'propose', terms(M)), interest = act(X, 'interest', { id: M });
  check('кого заблокировал автор, не может предложить условия', refused(propose, limited) && snap(M) === was, propose);
  check('и отметить интерес', refused(interest, limited) && snap(M) === was, interest);
  act(A, 'propose', terms(M)); was = snap(M);
  const confirm = act(X, 'confirm', { id: M }), reserve = act(X, 'reserve', { id: M }), pay = act(X, 'pay_start', { id: M });
  check('и занять место или встать в резерв', [confirm, reserve, pay].every(r => refused(r, limited)) && snap(M) === was, [confirm, reserve, pay]);
  unblock();
  const free = act(X, 'confirm', { id: M });
  check('без блокировки то же действие проходит', free.ok && free.d.result === 'confirmed' && free.d.confirmed === 1, free);
  block(X, A);
  const out = act(X, 'decline', { id: M }), off = act(X, 'interest', { id: M, on: false });
  check('отказаться и снять отметку можно и при блокировке', out.ok && off.ok && off.d.confirmed === 0, [out, off]);
  unblock();
  // организатор — не автор
  const M2 = meet(A, 'Настолки у окна', 3), offer = act(O, 'propose', terms(M2)).d.proposals[0].id;
  act(A, 'accept', { id: M2, proposal_id: offer }); block(O, X); was = snap(M2);
  const org = act(X, 'confirm', { id: M2 });
  check('кого заблокировал организатор, тоже не занимает место', refused(org, limited) && snap(M2) === was, org);
  unblock();
}

console.log('2. П. 589: предел действий');
{
  const M = meet(A, 'Предел действий во встрече', 5), many = /^Слишком много действий\. Подожди и повтори попытку\.$/;
  const used = (seconds, n) => { calm(); admin(`insert into gimi_launch_private.rate_windows (actor, kind, window_at, seconds, used) select ${q(P[0])}, 'meet', to_timestamp(floor(extract(epoch from clock_timestamp()) / ${seconds}) * ${seconds} + k * ${seconds}), ${seconds}, ${n} from generate_series(0, 1) k`); };
  used(60, 20); let was = snap(M);
  const over = act(P[0], 'interest', { id: M }, false);
  check('21-е действие за минуту — «Слишком много действий»', refused(over, many) && snap(M) === was, over);
  used(3600, 100);
  const hour = act(P[0], 'interest', { id: M }, false);
  check('101-е действие за час — тот же отказ', refused(hour, many) && snap(M) === was, hour);
  used(60, 19);
  const last = act(P[0], 'interest', { id: M }, false);
  check('20-е проходит', last.ok && last.d.me.interested, last);
}

console.log('3. П. 589: одно уведомление о встрече, три отзыва подряд');
{
  const M = meet(A, 'Книжный клуб в парке', 5), mine = {};
  for (const p of P.slice(0, 3)) mine[p] = act(p, 'propose', terms(M)).d.proposals.find(x => x.is_mine).id;
  let n = notes(A, M);
  check('три предложения — одна запись «Предложений: 3»', n.length === 1 && n[0].title === 'Предложили условия встречи' && /Предложений: 3\./.test(n[0].body), n);
  act(P[2], 'withdraw', { id: M, proposal_id: mine[P[2]] });
  n = notes(A, M);
  check('отозвали одно — в той же записи 2', n.length === 1 && /Предложений: 2\./.test(n[0].body), n);
  const M2 = meet(A, 'Кино в пятницу вечером', 5);
  const round = uid => { const r = act(uid, 'propose', terms(M2)); return r.ok ? act(uid, 'withdraw', { id: M2, proposal_id: r.d.proposals.find(x => x.is_mine).id }) : r; };
  const three = [round(X), round(X), round(X)];
  n = notes(A, M2, `read_at is null`);
  check('три круга «предложил — отозвал»: у автора нет зависших уведомлений', three.every(r => r.ok) && n.length === 0, [three.map(r => r.err), n]);
  const was = snap(M2), fourth = act(X, 'propose', terms(M2));
  check('четвёртое предложение — через сутки, срок назван', refused(fourth, /^Ты три раза подряд отозвал предложение\. Новое можно отправить после (пн|вт|ср|чт|пт|сб|вс), \d+ [а-я]+, \d\d:\d\d \(МСК\+2\)$/) && snap(M2) === was, fourth);
  check('другой человек предлагает свободно', act(P[4], 'propose', terms(M2)).ok);
  admin(`update gimi_meet_private.proposals set updated_at = now() - interval '25 hours' where meet_id = ${q(M2)} and proposer_id = ${q(X)}`);
  check('через сутки снова можно', act(X, 'propose', terms(M2)).ok);
  // «занял место — отказался» по кругу
  const M3 = meet(A, 'Волейбол на песке', 3);
  act(A, 'propose', terms(M3));
  for (let i = 0; i < 5; i++) { act(P[0], 'confirm', { id: M3 }); act(P[0], 'decline', { id: M3 }); }
  n = notes(A, M3);
  check('пять кругов «занял — отказался» — одна запись с числом занятых мест', n.length === 1 && n[0].title === 'Участник отказался' && /занято 0 из 3/.test(n[0].body), n);
  for (const p of P.slice(0, 3)) act(p, 'confirm', { id: M3 });
  const ready = P.slice(0, 3).map(p => notes(p, M3, `title = 'Группа собрана'`).length);
  act(A, 'cancel', { id: M3, reason: 'Дождь' });
  const gone = P.slice(0, 3).map(p => notes(p, M3, `title = 'Встреча отменена'`));
  check('«Группа собрана» и «Встреча отменена» пришли каждому', ready.join() === '1,1,1' && gone.every(x => x.length === 1 && /Причина: Дождь/.test(x[0].body)), [ready, gone]);
  check('у бесплатной встречи в отмене нет слов об авансе', gone.every(x => !/аванс/i.test(x[0].body)), gone[0]);
}

console.log('4. П. 479: бесплатная встреча — место остаётся');
{
  const M = meet(A, 'Футбол во дворе школы', 3);
  act(O, 'interest', { id: M });
  const first = terms(M); act(A, 'propose', first);
  for (const p of P.slice(0, 3)) act(p, 'confirm', { id: M });
  act(P[3], 'reserve', { id: M });
  const place = act(A, 'change_terms', { id: M, address: 'Поле 5' });
  check('новый адрес: занято по-прежнему 3, группа собрана, вопроса нет', place.d.confirmed === 3 && place.d.status === 'group_ready' && place.d.people.every(x => !x.asked) && place.d.terms.address === 'Поле 5', place);
  let n = notes(P[0], M, `title = 'Уточнили адрес встречи'`);
  check('об адресе сообщили, ответа не ждём', n.length === 1 && /Поле 5/.test(n[0].body) && /отвечать не нужно/.test(n[0].body) && !/аванс/i.test(n[0].body), n);
  check('резерв остался в очереди', get(P[3], M).me.reserve_rank === 1);
  const moved = soon(120), move = act(A, 'change_terms', { id: M, starts_at: moved, tz: 'Asia/Yekaterinburg' });
  check('перенос: занято 3, у каждого участника вопрос', move.d.confirmed === 3 && move.d.people.filter(x => x.asked).length === 3, move);
  n = notes(P[0], M, `kind = 'moved'`);
  check('сообщение о переносе: было — стало — «ты идёшь?», без слов об авансе', n.length === 1 && n[0].title === 'Встречу перенесли — ты идёшь?' && /было (пн|вт|ср|чт|пт|сб|вс), \d+ [а-я]+, \d\d:\d\d, стало (пн|вт|ср|чт|пт|сб|вс), \d+ [а-я]+, \d\d:\d\d \(МСК\+2\)\./.test(n[0].body) && !/аванс/i.test(n[0].body), n);
  check('кто только интересовался и резерв — узнают о переносе без вопроса', [O, P[3]].every(p => notes(p, M, `title = 'Встречу перенесли'`).length === 1 && notes(p, M, `kind = 'moved'`).length === 0));
  check('прежнее время — в карточке участника', Math.abs(new Date(get(P[0], M).me.asked_from) - new Date(first.starts_at)) < 1000, get(P[0], M).me);
  const todo = uid => JSON.parse(run(uid, `select public.hochu_outcomes_v33('actions', '{"offset":0}')`).out).rows.filter(x => x.id === M);
  check('вопрос стоит в «Нужно сделать»', todo(P[0]).length === 1 && todo(P[0])[0].kind === 'moved' && todo(O).length === 0, todo(P[0]));
  const yes = act(P[0], 'stay', { id: M });
  check('«Иду»: вопрос снят, место за человеком, дело и уведомление погашены', yes.ok && yes.d.me.state === 'confirmed' && !yes.d.me.asked_from && todo(P[0]).length === 0 && notes(P[0], M, `kind = 'moved' and read_at is null`).length === 0, yes);
  const no = act(P[1], 'decline', { id: M });
  check('«Не смогу»: место свободно и сразу предложено резерву', no.ok && no.d.confirmed === 2 && notes(P[3], M, `kind = 'seat'`).length === 1, no);
  const was = snap(M), alien = act(O, 'stay', { id: M });
  check('«Иду» без места — отказ', refused(alien, /^У тебя нет занятого места$/) && snap(M) === was, alien);
  act(A, 'change_terms', { id: M, starts_at: first.starts_at });
  check('вернули прежнее время — вопрос снят у того, кто не ответил', !get(P[2], M).me.asked_from && notes(P[2], M, `kind = 'moved' and read_at is null`).length === 0, get(P[2], M).me);
  check('а у ответившего «Иду» на новое время — вопрос снова', !!get(P[0], M).me.asked_from);
  // частые переносы: телефон беспокоим не больше трёх раз в час, запись одна
  const ids = new Set(); calm();
  for (let i = 0; i < 5; i++) { act(A, 'change_terms', { id: M, starts_at: soon(121 + i) }, false); ids.add(admin(`select id from public.notifications where recipient_id = ${q(P[0])} and ref = ${q(M)} and kind = 'moved' and read_at is null`)); }
  check('пять переносов подряд — непрочитанная запись одна, новых (они уходят на телефон) не больше трёх за час', notes(P[0], M, `kind = 'moved' and read_at is null`).length === 1 && ids.size === 3, [...ids]);
  act(A, 'cancel', { id: M });
  const closed = act(P[0], 'stay', { id: M });
  check('«Иду» в закрытой встрече — отказ', refused(closed, /^Встреча уже закрыта$/), closed);
  // не собралась
  const M2 = meet(A, 'Поход на выходных', 3); act(A, 'propose', terms(M2)); act(P[0], 'confirm', { id: M2 });
  admin(`update gimi_meet_private.proposals set confirm_deadline = now() - interval '1 minute' where meet_id = ${q(M2)}`);
  const over = get(P[0], M2); n = notes(P[0], M2, `title = 'Группа не собралась'`);
  check('бесплатная не собралась: сообщение без слов об авансе', over.status === 'expired' && n.length === 1 && !/аванс/i.test(n[0].body), n);
  // цена появилась: порядок прежний, но сказано, что место снято
  const M3 = meet(A, 'Каток в субботу', 2); act(A, 'propose', terms(M3)); act(P[0], 'confirm', { id: M3 });
  const priced = act(A, 'change_terms', { id: M3, price: 500 }); n = notes(P[0], M3, `title like 'Условия изменились%'`);
  check('встреча стала платной: место снято, об этом сказано прямо', priced.d.confirmed === 0 && n.length === 1 && /Прежние места сняты/.test(n[0].body) && !/аванс/i.test(n[0].body), n);
}

console.log('5. П. 480: очередь резерва со сроком');
{
  const until = (from, deadline = '2026-12-31T00:00:00+03') => admin(`select to_char(gimi_meet_private.seat_until(${q(A)}, ${q(deadline)}, ${q(from)}) at time zone 'Europe/Moscow', 'DD.MM HH24:MI')`);
  check('12 часов днём; ночь (23–9) не считается; не дольше срока сбора', until('2026-12-25T10:00:00+03') === '25.12 22:00' && until('2026-12-25T20:00:00+03') === '26.12 18:00' && until('2026-12-25T23:30:00+03') === '26.12 21:00' && until('2026-12-25T03:00:00+03') === '25.12 21:00' && until('2026-12-25T10:00:00+03', '2026-12-25T15:00:00+03') === '25.12 15:00',
    ['2026-12-25T10:00:00+03', '2026-12-25T20:00:00+03', '2026-12-25T23:30:00+03', '2026-12-25T03:00:00+03'].map(x => until(x)));
  const full = (title, needed, reserve) => { const M = meet(A, title, needed); act(A, 'propose', terms(M)); for (const p of P.slice(0, needed)) act(p, 'confirm', { id: M }); for (const p of P.slice(needed, needed + reserve)) act(p, 'reserve', { id: M }); return M; };
  const calls = (uid, M) => notes(uid, M, `kind = 'seat'`).length;
  const pass = (uid, M) => admin(`update gimi_meet_private.confirmations set offered_until = now() - interval '1 minute' where meet_id = ${q(M)} and user_id = ${q(uid)}`);

  const M = full('Резерв: первый молчит', 3, 2), [, , , R1, R2, N1] = P;
  act(P[0], 'decline', { id: M });
  let n = notes(R1, M, `kind = 'seat'`);
  check('место освободилось: зовём первого, срок назван', n.length === 1 && /место за тобой до (пн|вт|ср|чт|пт|сб|вс), \d+ [а-я]+, \d\d:\d\d по Москве, потом предложим следующему/.test(n[0].body) && calls(R2, M) === 0 && get(R1, M).me.seat_until && get(R1, M).me.spot_open, n);
  check('пока срок идёт, второй и новый человек место не занимают', act(R2, 'confirm', { id: M }).d.result === 'reserve' && act(N1, 'confirm', { id: M }).d.result === 'full' && get(R2, M).me.spot_open === false && get(N1, M).open === 0);
  const todo = JSON.parse(run(R1, `select public.hochu_outcomes_v33('actions', '{"offset":0}')`).out).rows.filter(x => x.id === M);
  check('приглашение стоит в «Нужно сделать»', todo.length === 1 && todo[0].kind === 'seat', todo);
  pass(R1, M);
  admin(`select gimmi_ops_v151.run_task('gimmi-meet-queue', now())`);
  check('первый промолчал: фоновая задача предложила место второму', calls(R2, M) === 1 && calls(R1, M) === 1 && admin(`select last_status from gimmi_ops_v151.tasks where name = 'gimmi-meet-queue'`) === 'ok');
  check('первый остался в резерве', get(R1, M).me.state === 'reserve' && get(R1, M).me.seat_missed === true && get(R1, M).me.spot_open === false, get(R1, M).me);
  const took = act(R2, 'confirm', { id: M });
  check('второй занял место, группа собрана', took.d.result === 'confirmed' && took.d.status === 'group_ready' && took.d.confirmed === 3, took);
  act(P[1], 'decline', { id: M });
  check('новое свободное место — промолчавшего зовём снова', calls(R1, M) >= 1 && !!get(R1, M).me.seat_until && notes(R1, M, `kind = 'seat' and read_at is null`).length === 1, get(R1, M).me);
  pass(R1, M);
  check('звать некого: место открыто всем', get(N1, M).open === 1 && get(R1, M).me.spot_open === true && act(N1, 'confirm', { id: M }).d.result === 'confirmed', get(N1, M));

  const M2 = full('Резерв: два места сразу', 3, 2);
  act(P[0], 'decline', { id: M2 }); act(P[1], 'decline', { id: M2 });
  check('освободились два места — приглашения обоим', calls(R1, M2) === 1 && calls(R2, M2) === 1, [notes(R1, M2), notes(R2, M2)]);

  const M3 = full('Резерв: первый вышел', 3, 2);
  act(P[0], 'decline', { id: M3 }); act(R1, 'decline', { id: M3 });
  check('первый вышел из резерва — сразу зовём второго', calls(R2, M3) === 1 && act(R2, 'confirm', { id: M3 }).d.result === 'confirmed');

  const M4 = full('Резерв: заблокированный', 3, 2);
  block(A, R1); act(P[0], 'decline', { id: M4 });
  check('заблокированного не зовём, место — следующему', calls(R1, M4) === 0 && calls(R2, M4) === 1);
  unblock();

  // трое одновременно на два открытых места
  const M5 = meet(A, 'Трое сразу на два места', 3); act(A, 'propose', terms(M5)); act(P[0], 'confirm', { id: M5 }); calm();
  const racers = [P[1], P[2], P[3]];
  const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_full' };
  const race = await Promise.all(racers.map(uid => new Promise(done => execFile('psql', ['-X', '-At', '-q', '-c', `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false); ${sqlOf('confirm', { id: M5 })}`], { env, encoding: 'utf8' }, (e, out, err) => done(e ? err : JSON.parse(out.trim().split('\n').pop()).result)))));
  check('трое сразу на два места — проходят двое', race.filter(x => x === 'confirmed').length === 2 && race.filter(x => x === 'full').length === 1 && get(A, M5).confirmed === 3, race);

  const M6 = meet(A, 'Резерв при свободных местах', 3); act(A, 'propose', terms(M6));
  const was = snap(M6), early = act(P[0], 'reserve', { id: M6 });
  check('места ещё есть — резерв не нужен (прежний отказ)', refused(early, /^Места ещё есть — резерв не нужен$/) && snap(M6) === was, early);
  // после срока сбора один отказ не закрывает встречу остальным
  const M7 = full('Отказ после срока сбора', 3, 0);
  admin(`update gimi_meet_private.proposals set confirm_deadline = now() - interval '1 minute' where meet_id = ${q(M7)}`);
  act(P[0], 'decline', { id: M7 });
  check('отказ после срока сбора не закрывает встречу остальным', get(A, M7).status === 'group_ready' && get(A, M7).confirmed === 2, get(A, M7));
}
console.log(`\nИтог: пройдено ${passed}, не прошло ${failed}`);
if (failed) { console.log(fails.map(f => ' - ' + f).join('\n')); process.exit(1); }
