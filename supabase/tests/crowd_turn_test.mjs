// Аудит 116, пп. 668, 671, 674, 675, 678: чей ход в совместной покупке и чем она заканчивается.
//   668 — «Мои группы»: созданные и те, куда вступил; первыми — где ждут ответа; вышел — группы нет; чужих групп и имён нет;
//   671 — дело «подтверди» — по состоянию покупки: ответ, отмена и вышедший срок убирают и дело, и уведомление;
//   674 — порог набран: продавцу одно уведомление и одно дело; повторное вступление второго не создаёт; автозапуск — без уведомления;
//   675 — срок вышел: каждому один итог, сколько ни запускай задачу; продлить может только организатор, не больше трёх раз;
//         продавец предлагает цену на собравшихся; закончившиеся до выпуска группы не рассылаются;
//   678 — в текстах для людей нет «ТОЛПОЙ» и «закупки».
//   STAND_DB=<стенд> node supabase/tests/crowd_turn_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 800)); } };
const refused = (r, text) => !r.ok && r.err === text;
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const one = sql => admin(sql).split('\n')[0];
const drain = () => admin('select gimmi_outbox.drain(500)');
const json = r => { try { return JSON.parse(r.out.split('\n').pop()); } catch { return { error: r.err || r.out }; } };

const group = (creator, title, target = 10) => { const g = one(`insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at, wanted_price)
  values (${q(creator)}, ${q(title)}, 'Техника', 'Екатеринбург', 'Берём вместе', ${target}, now() + interval '5 days', 3000) returning id`); join(creator, g); return g; };
const member = (uid, g, yes) => { calm(); return run(uid, `select public.hochu_crowd_membership_v200(${q(g)}::uuid, ${yes})`); };
const join = (uid, g) => member(uid, g, true);
const bid = (uid, g, min, price) => { calm(); return run(uid, `select public.hochu_crowd_bid_v200(${q(g)}::uuid, ${min}, ${price}, 'Новые, с гарантией')`); };
const auto = (uid, b, on = true) => run(uid, `select public.hochu_crowd_set_auto_open_v212(${q(b)}::uuid, ${on})`);
const open = (uid, b) => run(uid, `select public.hochu_crowd_open_deal_v211(${q(b)}::uuid)`);
const answer = (uid, d, yes) => run(uid, `select public.hochu_crowd_respond_deal_v211(${q(d)}::uuid, ${q(yes ? 'confirmed' : 'declined')})`);
const extend = (uid, g) => run(uid, `select public.gimmi_crowd_extend(${q(g)}::uuid)`);
const crowd = (uid, action, data = {}) => json(run(uid, `select public.hochu_crowd_v43(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`));
const tasks = uid => (json(run(uid, `select public.hochu_outcomes_v33('actions', '{"offset":0}'::jsonb)`)).rows || []).filter(x => /^crowd/.test(x.kind));
const notes = (uid, g, stage) => admin(`select coalesce(string_agg(n.title || ' | ' || n.body, E'\\n' order by n.created_at, n.id), '') from public.notifications n
  join gimmi_crowd.notice_links l on l.notification_id = n.id where n.recipient_id = ${q(uid)} and l.campaign_id = ${q(g)} and l.stage = ${q(stage)}`).split('\n').filter(Boolean);
const unread = (uid, g, stage) => Number(admin(`select count(*) from public.notifications n join gimmi_crowd.notice_links l on l.notification_id = n.id
  where n.recipient_id = ${q(uid)} and l.campaign_id = ${q(g)} and l.stage = ${q(stage)} and n.read_at is null`));
const finish = g => admin(`update public.hochu_crowd_campaigns_v200 set ends_at = now() - interval '1 minute' where id = ${q(g)}`);
const tick = () => { const n = admin('select gimmi_crowd.end_due()'); drain(); return n; };
const ends = g => admin(`select ends_at from public.hochu_crowd_campaigns_v200 where id = ${q(g)}`);

const A = mkUser('org'), B = mkUser('b'), C = mkUser('c'), D = mkUser('d'), S = mkUser('seller'), S2 = mkUser('seller2');

console.log('1. п. 674: порог набран — продавцу одно уведомление и одно дело');
const G = group(A, 'Наушники для школы', 5);
const b1 = bid(S, G, 2, 1900);
drain();
check('(посев) цена от 2 человек есть, людей не хватает: ни уведомления, ни дела', b1.ok && notes(S, G, 'ready').length === 0 && tasks(S).length === 0, [b1, tasks(S)]);
const j1 = join(B, G);
check('уведомление — шагом очереди, а не триггером: до обработки его нет', j1.ok && notes(S, G, 'ready').length === 0);
drain();
{
  const n = notes(S, G, 'ready'), t = tasks(S);
  check('продавцу: «набралось 2 из 2 — открой подтверждение» с товаром и ценой', n.length === 1 && n[0] === 'Совместная покупка: набралось 2 из 2 — открой подтверждение | «Наушники для школы»: людей для твоей цены 1 900 ₽ за штуку хватает. Открой подтверждение на странице группы — участники ответят за 48 часов.', n);
  check('продавцу — одно дело crowdopen: предложение, группа, цена, сколько набралось', t.length === 1 && t[0].kind === 'crowdopen' && t[0].id === b1.out && t[0].title === 'Наушники для школы' && t[0].info.campaign === G && Number(t[0].info.price) === 1900 && t[0].info.min === 2 && t[0].info.have === 2, t);
  check('участникам, организатору и другому продавцу такого дела нет', [A, B, S2].every(u => !tasks(u).length));
  check('у уведомления есть кнопка группы и своя тема на телефоне', run(S, `select public.gimmi_crowd_notice_target((select n.id from public.notifications n where n.recipient_id = ${q(S)} and n.title like '%набралось%'))`).out === G
    && admin(`select gimmi_push.topic('Совместная покупка: набралось 2 из 2 — открой подтверждение')`) === 'meet');
}
member(B, G, false); drain();
check('человек вышел — дела у продавца нет', !tasks(S).length);
join(B, G); join(C, G); drain();
check('повторное вступление и ещё один участник: уведомление по-прежнему одно, дело одно', notes(S, G, 'ready').length === 1 && tasks(S).length === 1 && tasks(S)[0].info.have === 3, [notes(S, G, 'ready'), tasks(S)]);

console.log('2. п. 671: дело «подтверди» — по состоянию покупки');
{
  const o = open(S, b1.out), d = o.out;
  drain();
  check('продавец открыл подтверждение: его дело исчезло, уведомление погашено', o.ok && !tasks(S).length && unread(S, G, 'ready') === 0, [o, tasks(S)]);
  const t = tasks(B);
  check('участнику — одно дело crowd: покупка, группа, цена, порог, срок', t.length === 1 && t[0].kind === 'crowd' && t[0].id === d && t[0].info.campaign === G && Number(t[0].info.price) === 1900 && t[0].info.min === 2 && Date.parse(t[0].at) > Date.now(), t);
  check('ответ сервера говорит сайту, что такие дела он знает', json(run(B, `select public.hochu_outcomes_v33('actions', '{}'::jsonb)`)).crowd === true);
  const r = answer(B, d, true);
  check('ответил — дела нет, уведомление о подтверждении прочитано; у остальных осталось', r.ok && !tasks(B).length && unread(B, G, 'opened') === 0 && tasks(C).length === 1 && unread(C, G, 'opened') === 1, [r, tasks(B)]);
  answer(C, d, false); answer(A, d, false); drain();
  check('покупка отменена — дел и непрочитанных просьб нет ни у кого', admin(`select status from public.hochu_crowd_deals_v210 where id = ${q(d)}`) === 'cancelled' && [A, B, C].every(u => !tasks(u).length && unread(u, G, 'opened') === 0), [tasks(A), tasks(C)]);
  check('по этой же цене продавца больше не торопим', !tasks(S).length && notes(S, G, 'ready').length === 1, tasks(S));
  const b2 = bid(S, G, 2, 1850), t2 = tasks(S);
  check('исправил цену — дело «открой подтверждение» снова есть', b2.ok && t2.length === 1 && Number(t2[0].info.price) === 1850, [b2, t2]);
  const o2 = open(S, b2.out);
  drain();
  admin(`update public.hochu_crowd_deals_v210 set created_at = now() - interval '49 hours', confirmation_deadline = now() - interval '1 hour' where id = ${q(o2.out)}`);
  check('срок ответа вышел — дела нет ещё до итога', o2.ok && !tasks(A).length, tasks(A));
  admin('select public.hochu_crowd_expire_batch_v215()'); drain();
  check('итог подведён — просьбы погашены', [A, B, C].every(u => unread(u, G, 'opened') === 0));
}
{
  const g = group(A, 'Быстрый ответ до уведомления'), b = bid(S, g, 2, 1500);
  join(B, g);
  const o = open(S, b.out);
  answer(B, o.out, true);
  drain();
  check('ответил раньше, чем очередь дошла: «Подтверди…» ему уже не приходит', notes(B, g, 'opened').length === 0 && notes(A, g, 'opened').length === 1, [notes(B, g, 'opened')]);
}

console.log('3. п. 674: автозапуск');
{
  const g = group(A, 'Термосы стальные'), b = bid(S, g, 2, 2000);
  check('(посев) новая цена без отметки — автозапуск выключен, как и раньше', admin(`select auto_open_enabled from public.hochu_crowd_bids_v200 where id = ${q(b.out)}`) === 'f');
  const s = auto(S, b.out);
  join(B, g); drain();
  check('автозапуск включён: подтверждение открылось само, «набралось» продавцу не приходит', s.ok && admin(`select status from public.hochu_crowd_deals_v210 where campaign_id = ${q(g)}`) === 'confirming' && notes(S, g, 'ready').length === 0 && notes(S, g, 'opened_seller').length === 1 && !tasks(S).some(x => x.info.campaign === g), [s, notes(S, g, 'ready')]);
}

console.log('4. п. 668: «Мои группы» — все группы человека');
{
  const mine = (uid, archive = false) => crowd(uid, 'my', { archive, offset: 0 }).items || [];
  const g = group(A, 'Кофе вскладчину');
  check('не вступал — группы нет', !mine(D).length);
  join(D, g);
  const own = group(D, 'Своя группа участника');
  const m = mine(D);
  check('вступил — группа сразу в списке, с отметкой «участник»; своя — раньше чужой', m.map(x => x.id).join() === [own, g].join() && m[0].creator === true && m[1].creator === false && m[1].joined === true, m);
  const wait = group(B, 'Ждут ответа'), wb = bid(S2, wait, 2, 1700);
  join(D, wait); const wo = open(S2, wb.out);
  check('где ждут его ответа — первой, с полем needs_reply', wo.ok && mine(D)[0].id === wait && mine(D)[0].needs_reply === true && mine(D)[1].needs_reply === false, mine(D).map(x => [x.title, x.needs_reply]));
  answer(D, wo.out, true);
  check('ответил — порядок обычный; у группы видно, что подтверждение ещё идёт', mine(D)[0].id === own && mine(D).find(x => x.id === wait).confirming === true && mine(D)[0].confirming === false);
  check('продавец видит группы со своей ценой — после созданных и тех, где участвует', mine(S2).map(x => x.id).join() === wait && mine(S2)[0].joined === false && mine(S2)[0].creator === false, mine(S2).map(x => x.title));
  check('имён участников в ответе нет', !/buyer_id|display_name|participants/.test(JSON.stringify(mine(D))), Object.keys(mine(D)[0]));
  member(D, g, false);
  check('вышел — исчезла', !mine(D).some(x => x.id === g));
  finish(own);
  check('закончилась — в архиве, а не в текущих', !mine(D).some(x => x.id === own) && mine(D, true).some(x => x.id === own));
  const anon = run(null, `select public.hochu_crowd_v43('my', '{}'::jsonb)`);
  check('гостю «Мои» закрыты — «Войди в аккаунт»', refused(anon, 'Войди в аккаунт'), anon);
  check('лента гостя работает и личных полей не несёт', (crowd(null, 'feed').items || []).length > 0 && !('needs_reply' in crowd(null, 'feed').items[0]), crowd(null, 'feed').items?.[0]);
  const plain = group(B, 'Без подтверждения'); join(D, plain);
  admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(B)}, ${q(D)})`);
  check('чёрный список организатора действует и здесь', !mine(D).some(x => x.id === plain));
  check('аудит 118, п. 838: сторона подтверждения группу не теряет — организатор помечен недоступным', mine(D).find(x => x.id === wait)?.organizer_out === true);
  admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(B)}`);
}

console.log('5. п. 675: срок вышел — каждому один итог');
const E = group(A, 'Детские лыжные комплекты', 10);
{
  [B, C].forEach(u => join(u, E));
  bid(S, E, 5, 4290); drain();
  finish(E);
  tick(); const second = tick();
  const text = 'Совместная покупка не набралась: Детские лыжные комплекты | Не набралось: 3 из 10. Никто никому не должен.';
  check('участникам — по одному сообщению, повтор задачи ничего не добавляет', second === '0' && [B, C].every(u => notes(u, E, 'ended').join() === text), [second, notes(B, E, 'ended')]);
  check('организатору — то же и что можно сделать', notes(A, E, 'ended').join() === text + ' На странице группы можно продлить сбор на неделю или собрать заново.', notes(A, E, 'ended'));
  check('продавцу — сколько собралось и что можно предложить', notes(S, E, 'ended').join() === 'Набор в совместную покупку закончился: Детские лыжные комплекты | Собралось 3 из 10. На странице группы можно предложить цену на 3 — тогда организатор решит, продлить ли сбор.', notes(S, E, 'ended'));
  const card = u => crowd(u, 'detail', { id: E });
  check('«Продлить» — только организатору; «Предложить цену» — не участникам', card(A).can_extend === true && card(B).can_extend === false && card(S).can_extend === false && card(S).can_offer === true && card(A).can_offer === false && card(B).can_offer === false && card(A).members === 3, [card(A), card(S)]);
  const before = ends(E);
  const r1 = extend(B, E), r2 = extend(S, E);
  check('отказ: участник и продавец — «Продлить сбор может только организатор группы», срок прежний', [r1, r2].every(r => refused(r, 'Продлить сбор может только организатор группы')) && ends(E) === before, [r1, r2]);
  const guest = run(null, `select public.gimmi_crowd_extend(${q(E)}::uuid)`);
  check('гостю функция закрыта', !guest.ok && /permission denied/.test(guest.err) && ends(E) === before, guest);
  const live = group(B, 'Сбор ещё идёт'), liveEnds = ends(live), r3 = extend(B, live);
  check('отказ: сбор ещё идёт', refused(r3, 'Сбор ещё идёт: продлить можно, когда срок выйдет') && ends(live) === liveEnds, r3);
  // продавец предлагает цену на собравшихся
  const n0 = admin(`select count(*) from public.hochu_crowd_bids_v200 where campaign_id = ${q(E)}`);
  const many = bid(S2, E, 4, 4000);
  check('отказ: после срока нельзя назвать порог больше собравшихся', refused(many, 'Group not open') && admin(`select count(*) from public.hochu_crowd_bids_v200 where campaign_id = ${q(E)}`) === n0, many);
  const late = bid(S, E, 3, 4500); drain();
  check('цену на троих принять можно; организатору — «есть цена на 3 человека»', late.ok && notes(A, E, 'late').join() === 'Совместная покупка: есть цена на 3 человек — Детские лыжные комплекты | Продавец даёт 4 500 ₽ за штуку, людей для неё уже хватает. Продли сбор на неделю на странице группы — тогда покупку можно будет подтвердить.', [late, notes(A, E, 'late')]);
  const early = open(S, late.out);
  check('отказ: до продления подтверждение не открыть — «Набор в группу закрыт»', refused(early, 'Набор в группу закрыт') && !Number(admin(`select count(*) from public.hochu_crowd_deals_v210 where campaign_id = ${q(E)}`)), early);
  const x = extend(A, E); drain();
  check('организатор продлил: ещё неделя, продавцу — «набралось 3 из 3», дело у него', x.ok && Math.abs(Date.parse(json(x).ends_at) - Date.now() - 7 * 864e5) < 60000 && /набралось 3 из 3/.test(notes(S, E, 'ready').join()) && tasks(S).some(t => t.info.campaign === E) && card(A).can_extend === false, [x, notes(S, E, 'ready')]);
  join(D, E);
  check('после продления снова можно вступить', card(D).joined === true);
  admin(`update public.notifications n set created_at = n.created_at - interval '8 days' from gimmi_crowd.notice_links l where l.notification_id = n.id and l.campaign_id = ${q(E)}`); // неделя прошла
  finish(E); tick(); tick();
  check('людей хватало, а подтверждение не открыли — так и сказано; второе окончание — одно новое сообщение',
    notes(B, E, 'ended').length === 2 && notes(B, E, 'ended')[1] === 'Срок совместной покупки вышел: Детские лыжные комплекты | Собралось 4 из 10. Для цены 4 500 ₽ за штуку людей хватало, но подтверждение продавец не открыл. Никто никому не должен.' && notes(D, E, 'ended').length === 1, notes(B, E, 'ended'));
  extend(A, E); finish(E); const e3 = extend(A, E); finish(E);
  const was = ends(E), e4 = extend(A, E);
  check('отказ: четвёртый раз — «Сбор уже продлевали три раза — собери группу заново»', e3.ok && refused(e4, 'Сбор уже продлевали три раза — собери группу заново') && ends(E) === was && card(A).can_extend === false, [e3, e4]);
}
{
  const g = group(A, 'Старая группа'), old = () => admin(`update public.hochu_crowd_campaigns_v200 set ends_at = now() - interval '31 days' where id = ${q(g)}`);
  old(); const was = ends(g), r = extend(A, g);
  check('отказ: прошло больше месяца', refused(r, 'Прошло больше месяца — собери группу заново') && ends(g) === was, r);
}
{
  const g = group(A, 'Подтверждение дольше срока'), b = bid(S, g, 2, 1600);
  join(B, g); const o = open(S, b.out); drain();
  finish(g);
  tick(); const r = extend(A, g);
  check('идёт подтверждение — итога сбора пока нет, продлить нельзя', notes(B, g, 'ended').length === 0 && refused(r, 'Продлить нельзя: идёт подтверждение или покупка уже состоялась'), r);
  answer(B, o.out, true); answer(A, o.out, false); drain(); tick();
  check('не состоялась после срока: один итог подтверждения, без «набирает дальше» и без второго сообщения', notes(B, g, 'ended').length === 0 && notes(B, g, 'done').length === 1 && /Срок набора вышел: организатор может продлить его на странице группы\.$/.test(notes(B, g, 'done')[0]) && crowd(A, 'detail', { id: g }).can_extend === true, notes(B, g, 'done'));
  const w = group(A, 'Состоялась'), wb = bid(S, w, 2, 1600);
  join(B, w); const wo = open(S, wb.out); answer(A, wo.out, true); answer(B, wo.out, true); finish(w); drain(); tick();
  check('покупка состоялась — «не набралось» не приходит, продлить нельзя', notes(B, w, 'ended').length === 0 && crowd(A, 'detail', { id: w }).can_extend === false);
}
check('задача стоит в диспетчере, условие её запуска исполнимо', admin(`select enabled from gimmi_ops_v151.tasks where name = 'gimmi-crowd-ended'`) === 't' && /^[tf]$/.test(admin('select ' + admin(`select guard from gimmi_ops_v151.tasks where name = 'gimmi-crowd-ended'`))));

console.log('6. п. 678: слова и права');
check('«Совместная покупка: новая цена» — товар, цена и порог', notes(B, G, 'price')[0] === 'Совместная покупка: новая цена | Наушники для школы — 1 900 ₽ за штуку от 2 человек', notes(B, G, 'price'));
check('вид и тема узнают новый заголовок', admin(`select gimmi_outbox.notice_kind('Совместная покупка: новая цена') || gimmi_push.topic('Совместная покупка: новая цена')`) === 'crowdmeet');
check('в строках функций базы нет «толпой» и «закупки»', admin(`select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname not in ('pg_catalog', 'information_schema') and regexp_replace(p.prosrc, '--[^\\n]*', '', 'g') ~ '[Тт]олпой|ТОЛПОЙ|[Зз]акуп'`) === '0');
{
  const closed = ['ends'].every(t => ['anon', 'authenticated'].every(r => admin(`select has_table_privilege('${r}', 'gimmi_crowd.${t}', 'select')`) === 'f'));
  check('таблица сроков и внутренние функции клиенту закрыты', closed && admin(`select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'gimmi_crowd' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`) === '0');
  check('пробелов удаления данных нет', admin('select count(*) from gimmi_core.deletion_gaps()') === '0');
  check('в очереди нет заданий с ошибкой', admin(`select count(*) from gimmi_ops_v151.jobs where kind = 'outbox:crowd' and (status in ('failed', 'dead') or last_error is not null)`) === '0');
}

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
if (failed) { console.log('Не пройдено: ' + fails.join('; ')); process.exit(1); }
