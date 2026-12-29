// Аудит 164.3.118, пп. 839, 841, 842: кто в совместной покупке и какая у неё цена.
//   839 — вышел во время подтверждения — отказался: у продавца на одного меньше, порог не набран — «не состоялась»;
//   841 — вступил, когда подтверждение уже шло: страница говорит «без тебя», после итога — одно сообщение; сорвалось — обычный участник;
//   842 — 5 000 → 3 000 → 8 000: понятные сообщения или одно итоговое, если правки подряд; цена вернулась — тишина.
//   STAND_DB=<стенд> node supabase/tests/crowd_exit_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 800)); } };
const refused = (r, text) => !r.ok && r.err === text;
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const one = sql => admin(sql).split('\n')[0];
const drain = () => admin('select gimmi_outbox.drain(500)');
const group = (creator, title, wanted = 3000) => one(`insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at, wanted_price)
  values (${q(creator)}, ${q(title)}, 'Техника', 'Екатеринбург', 'Берём вместе', 10, now() + interval '5 days', ${wanted}) returning id`);
const join = (uid, g) => { calm(); return run(uid, `select public.hochu_crowd_membership_v200(${q(g)}::uuid, true)`); };
const bid = (uid, g, min, price) => { calm(); return run(uid, `select public.hochu_crowd_bid_v200(${q(g)}::uuid, ${min}, ${price}, 'Новые, с гарантией')`); };
const open = (uid, b) => run(uid, `select public.hochu_crowd_open_deal_v211(${q(b)}::uuid)`);
const answer = (uid, d, yes = true) => run(uid, `select public.hochu_crowd_respond_deal_v211(${q(d)}::uuid, ${q(yes ? 'confirmed' : 'declined')})`);
const status = (uid, g) => JSON.parse(run(uid, `select public.hochu_crowd_deal_status_v213(${q(g)}::uuid)`).out);
const api = (uid, action, data) => { calm(); const r = run(uid, `select public.hochu_crowd_v43(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`); return r.ok ? { ok: true, d: JSON.parse(r.out) } : r; };
const page = (uid, g) => api(uid, 'detail', { id: g });
const mine = (uid, g) => ['active', 'archive'].some(s => (api(uid, 'my', { status: s, archive: s === 'archive', offset: 0 }).d?.items || []).some(x => x.id === g));
const notes = (uid, g, stage) => admin(`select coalesce(string_agg(n.title || ' | ' || n.body, E'\\n' order by n.created_at, n.id), '') from public.notifications n
  join gimmi_crowd.notice_links l on l.notification_id = n.id where n.recipient_id = ${q(uid)} and l.campaign_id = ${q(g)} and l.stage = ${q(stage)}`).split('\n').filter(Boolean);
const finish = d => { admin(`update public.hochu_crowd_deals_v210 set created_at = now() - interval '49 hours', confirmation_deadline = now() - interval '1 hour' where id = ${q(d)}`); admin('select public.hochu_crowd_expire_batch_v215()'); return drain(); };
const exit = (uid, g) => { calm(); const r = run(uid, `select public.hochu_crowd_membership_v200(${q(g)}::uuid, false)`); drain(); return r; };
const decision = (uid, d) => admin(`select decision from public.hochu_crowd_confirmations_v210 where deal_id = ${q(d)} and buyer_id = ${q(uid)}`);
const start = (title, min, people) => { const g = group(A, title); people.forEach(u => join(u, g)); const b = bid(S, g, min, 2500).out, d = open(S, b).out; drain(); return { g, b, d }; };
const [A, B, C, D, N, S, S2] = ['org', 'b', 'c', 'd', 'late', 'seller', 'seller2'].map(mkUser);

console.log('1. П. 839: подтвердил и вышел');
{
  const x = start('Обогреватели', 2, [A, B, C, D]);
  [A, B, C].forEach(u => answer(u, x.d));
  const r = exit(B, x.g);
  check('вышел: ответ стал отказом, покупка продолжается без него', r.ok && JSON.parse(r.out).joined === false && decision(B, x.d) === 'declined' && status(S, x.g).status === 'confirming' && status(B, x.g).my_decision === 'declined', [r, status(B, x.g)]);
  answer(D, x.d);
  check('состоялась: у продавца на одного покупателя меньше, вышедшего среди них нет', status(S, x.g).status === 'completed' && status(S, x.g).buyers.length === 3 && !status(S, x.g).buyers.some(b => b.id === B), status(S, x.g));
  drain();
  check('продавцу — настоящее число; вышедшего к продавцу не зовут', /Состоялась: 3 покупателя/.test(notes(S, x.g, 'done')[0]) && /Ты участие не подтверждал/.test(notes(B, x.g, 'done')[0]) && !/Напиши ему/.test(notes(B, x.g, 'done')[0]), [notes(S, x.g, 'done'), notes(B, x.g, 'done')]);
}
{
  const x = start('Утюги', 3, [A, B, C]);
  answer(A, x.d); answer(B, x.d);
  exit(B, x.g);
  check('людей больше не хватает — «не состоялась» сразу, стороны узнали', status(S, x.g).status === 'cancelled' && /^Совместная покупка не состоялась: Утюги \| Не хватило 2 человек: подтвердили 1 из 3 нужных/.test(notes(S, x.g, 'done')[0]) && notes(C, x.g, 'done').length === 1, [status(S, x.g), notes(S, x.g, 'done')]);
}
{
  const x = start('Чайники', 2, [A, B, C, D]);
  const r = exit(C, x.g);
  check('не отвечал и вышел — тоже отказ, а не «не ответил»; напоминание погашено', r.ok && decision(C, x.d) === 'declined' && Number(status(S, x.g).declined_count ?? status(S, x.g).declined) === 1 && admin(`select count(*) from public.notifications n join gimmi_crowd.notice_links l on l.notification_id = n.id where n.recipient_id = ${q(C)} and l.deal_id = ${q(x.d)} and n.read_at is null`) === '0', status(S, x.g));
  exit(D, x.g); answer(A, x.d);
  check('кто уже отказался — выход ничего не меняет', (answer(B, x.d, false), status(S, x.g).status === 'cancelled'));
  const direct = f => { try { admin(f); return ''; } catch (e) { return String(e.stderr); } };
  const row = () => admin(`select md5(string_agg(k::text, '|' order by id)) from public.hochu_crowd_confirmations_v210 k where deal_id = ${q(x.d)}`), was = row();
  check('ответ по-прежнему окончательный: мимо выхода его не меняют', /Buyer decision is final and cannot be changed/.test(direct(`update public.hochu_crowd_confirmations_v210 set decision = 'declined' where deal_id = ${q(x.d)} and buyer_id = ${q(A)}`))
    && /cannot be changed/.test(direct(`select set_config('gimmi.crowd_step_out', ${q(x.d + ':' + A)}, false); update public.hochu_crowd_confirmations_v210 set decision = 'confirmed' where deal_id = ${q(x.d)} and buyer_id = ${q(B)}`)) && row() === was);
}
{
  const x = start('Фены для волос', 2, [A, B, C]);
  answer(A, x.d); answer(B, x.d);
  admin(`update public.hochu_crowd_deals_v210 set created_at = now() - interval '49 hours', confirmation_deadline = now() - interval '1 minute' where id = ${q(x.d)}`);
  exit(B, x.g);
  check('срок ответов вышел раньше выхода: засчитан ответ, данный в срок', status(S, x.g).status === 'completed' && decision(B, x.d) === 'confirmed', status(S, x.g));
  const plain = group(A, 'Без сделки'); join(B, plain);
  check('без подтверждения выход прежний', exit(B, plain).ok && !page(B, plain).d.joined);
}

console.log('2. П. 841: вступил, когда подтверждение уже шло');
{
  const x = start('Кофемолки', 2, [A, B, C]);
  check('до вступления: признак «без тебя» виден и гостю, и вошедшему; у тех, кто внутри, его нет', page(null, x.g).d.aside === true && page(N, x.g).d.aside === true && [A, B, S].every(u => page(u, x.g).d.aside === false), [page(null, x.g).d, page(N, x.g).d]);
  join(N, x.g);
  check('вступил — признак остался, ответа от него не ждут', page(N, x.g).d.joined && page(N, x.g).d.aside === true && page(N, x.g).d.needs_reply === false);
  [A, B, C].forEach(u => answer(u, x.d, u !== C)); drain();
  check('после итога — одно сообщение', status(S, x.g).status === 'completed' && notes(N, x.g, 'done').join() === 'Совместная покупка прошла без тебя: Кофемолки | Её подтвердили те, кто был в группе раньше. Собрать ещё одну? Кнопка — на странице группы.', notes(N, x.g, 'done'));
  admin(`select gimmi_crowd.notify(${q(JSON.stringify({ deal: x.d, event: 'done' }))}::jsonb)`);
  check('повтор итога второго сообщения не даёт', notes(N, x.g, 'done').length === 1);
  check('кто купил — bought, остальные нет', page(A, x.g).d.bought === true && page(C, x.g).d.bought === false && page(N, x.g).d.bought === false && page(N, x.g).d.aside === true);
}
{
  const x = start('Миксеры', 3, [A, B, C]);
  join(N, x.g); answer(B, x.d, false); drain();
  check('сорвалось — новичок обычный участник, лишних сообщений нет', status(S, x.g).status === 'cancelled' && page(N, x.g).d.joined && page(N, x.g).d.aside === false && !notes(N, x.g, 'done').length, page(N, x.g).d);
  const again = open(S, x.b);
  drain();
  check('в следующее подтверждение он уже входит', again.ok && page(N, x.g).d.aside === false && page(N, x.g).d.needs_reply === true && notes(N, x.g, 'opened').length === 1, again);
}

console.log('3. П. 842: цена изменилась');
{
  const g = group(A, 'Увлажнители', null); [A, B, C].forEach(u => join(u, g));
  const set = (price, who = S, min = 3) => { const r = bid(who, g, min, price); if (!r.ok) throw Error(r.err); return r.out; };
  const wait = () => { admin(`update gimmi_ops_v151.jobs set run_at = now() - interval '1 minute' where dedupe_key = ${q('crowd-price:' + g)} and status = 'pending'`); return drain(); };
  const due = () => Number(admin(`select coalesce(round(extract(epoch from run_at - now()) / 60), -1) from gimmi_ops_v151.jobs where dedupe_key = ${q('crowd-price:' + g)} and status = 'pending'`) || -1);
  const said = u => notes(u, g, 'price').slice(1); // первое — «новая цена»
  const b = set(5000); drain();
  check('(посев) о цене 5 000 ₽ сказано прежним путём', notes(B, g, 'price').length === 1 && /5 000 ₽/.test(notes(B, g, 'price')[0]), notes(B, g, 'price'));
  set(3000); drain();
  check('сразу не пишем: ждём 10 минут, не последняя ли это правка', said(B).length === 0 && due() >= 9 && due() <= 10, due());
  wait();
  check('снизил: «Цена снизилась: 3 000 ₽ вместо 5 000 ₽»', said(B).join() === 'Совместная покупка: цена снизилась | Цена снизилась: 3 000 ₽ вместо 5 000 ₽. «Увлажнители», за штуку от 3 человек.' && said(A).length === 1 && said(C).length === 1 && !notes(S, g, 'price').length, said(B));
  set(8000); drain();
  check('следующее — не раньше трёх часов после прошлого', said(B).length === 1 && due() >= 179 && due() <= 180, due());
  wait();
  check('поднял: «Цена выросла: 8 000 ₽ вместо 3 000 ₽. Можно остаться или выйти»', said(B)[1] === 'Совместная покупка: цена выросла | Цена выросла: 8 000 ₽ вместо 3 000 ₽. Можно остаться или выйти. «Увлажнители», за штуку от 3 человек.', said(B));
  set(4000); set(6000); set(7000); drain(); wait();
  check('правки подряд — одно итоговое', said(B).length === 3 && /снизилась: 7 000 ₽ вместо 8 000 ₽/.test(said(B)[2]), said(B));
  set(2000); set(7000); drain(); wait();
  check('цена вернулась — не пишем', said(B).length === 3, said(B));
  const moves = page(B, g).d.price_moves;
  check('на странице «было → стало» с датой — последняя правка', moves.length === 1 && moves[0].bid === b && Number(moves[0].was) === 2000 && Number(moves[0].price) === 7000 && !!moves[0].at, moves);
  check('в списке групп истории нет', JSON.stringify((api(null, 'feed', {}).d.items || []).find(i => i.id === g)?.price_moves) === '[]');
  bid(S, g, 3, 7000); drain();
  check('та же цена — не правка', due() === -1 && page(B, g).d.price_moves[0].at === moves[0].at);
  // чужая цена, которая группе не лучшая, и новое предложение
  set(9000, S2); set(8500, S2); drain();
  check('дороже лучшей — участникам не пишем', due() === -1 && said(B).length === 3, [due(), said(B)]);
  set(6500); drain(); set(6000, S2, 2); drain(); wait();
  check('пока ждали, пришла новая цена ниже — сказано о ней, второй раз не пишем', said(B).length === 4 && /новая цена/.test(said(B)[3]) && /6 000 ₽/.test(said(B)[3]), said(B));
  // вступил после правки; чёрный список; идёт подтверждение
  set(5500, S2, 2); join(N, g); admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(C)}, ${q(S2)})`); drain(); wait();
  check('вступившему после правки и заблокировавшему продавца не пишем, остальным — да', /5 500 ₽ вместо 6 000 ₽/.test(said(B)[4]) && !notes(N, g, 'price').length && said(C).length === 4, [said(B), said(C), notes(N, g, 'price')]);
  admin('delete from hochu_workspace_private.blocks');
  for (let i = 0; i < 24; i++) set(5000 + i, S2, 2);
  check('история не растёт без конца: 20 последних на предложение', admin(`select max(n) from (select count(*) n from gimmi_crowd.price_moves where campaign_id = ${q(g)} group by bid_id) z`) === '20');
  const done = said(B).length; open(S, b); drain(); wait();
  check('идёт подтверждение — о цене не пишем', said(B).length === done, said(B));
}

console.log('4. Права');
for (const f of ['gimmi_crowd.step_out(uuid,uuid)', 'gimmi_crowd.price_tell(uuid)', 'gimmi_crowd.price_moved(public.hochu_crowd_campaigns_v200,uuid,numeric)', 'gimmi_crowd.best_price(public.hochu_crowd_campaigns_v200,uuid,numeric)'])
  check(`${f} — клиенту закрыта`, admin(`select has_function_privilege('anon', ${q(f)}, 'execute') or has_function_privilege('authenticated', ${q(f)}, 'execute')`) === 'f');
for (const t of ['price_moves', 'price_news']) check(`таблица ${t} клиенту закрыта`, admin(`select has_table_privilege('authenticated', 'gimmi_crowd.${t}', 'select') or has_table_privilege('anon', 'gimmi_crowd.${t}', 'select')`) === 'f');
check('пробелов удаления нет, в очереди нет ошибок', admin('select count(*) from gimmi_core.deletion_gaps()') === '0' && admin(`select count(*) from gimmi_ops_v151.jobs where status in ('failed', 'dead')`) === '0', admin(`select payload::text || last_error from gimmi_ops_v151.jobs where status in ('failed','dead')`));

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
if (failed) { console.log('Не пройдено: ' + fails.join('; ')); process.exit(1); }
