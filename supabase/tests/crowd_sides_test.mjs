// Аудит 164.3.118, п. 838: участники и продавец совместной покупки видят её, что бы ни случилось с организатором.
//   ограничен, в чёрном списке, удалил аккаунт — сторонам страница открыта, посторонним нет; одно сообщение каждой стороне;
//   «Скрыть группу» — отдельная мера модератора: закрыто всем, кроме автора, подтверждение отменено, возврат открывает снова.
// На каждый новый отказ — запрещённое действие, точный текст, сверка базы и то же действие без нарушения.
//   STAND_DB=<стенд> node supabase/tests/crowd_sides_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 800)); } };
const refused = (r, text) => !r.ok && r.err === text;
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const one = sql => admin(sql).split('\n')[0];
const drain = () => admin('select gimmi_outbox.drain(500)');
const group = (creator, title, wanted = 3000) => one(`insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at, wanted_price)
  values (${q(creator)}, ${q(title)}, 'Техника', 'Екатеринбург', 'СЛОВА-ОРГАНИЗАТОРА', 10, now() + interval '5 days', ${wanted}) returning id`);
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
const measure = (kind, id, hide) => { const r = run(M, `select public.gimmi_moderate(p_kind => ${q(kind)}, p_target => ${q(id)}::uuid, p_hide => ${hide}, p_rule => ${hide ? q(RULE) : 'null'}, p_reason => ${q(hide ? 'Проверяем группу' : 'Разобрались')})`); drain(); return r; };
const block = (a, b) => admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(a)}, ${q(b)})`);
const work = (action, data) => admin(`select hochu_deletion_private.worker(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`);
function leave(id) {
  const job = JSON.parse(work('begin', { user_id: id, token: 'a'.repeat(64) })).id;
  work('prepare', { id: job }); work('ack', { id: job, files: JSON.parse(work('files', { id: job })) }); work('purge', { id: job });
  admin(`delete from auth.users where id = ${q(id)}`); work('finish', { id: job }); drain();
}
const RULE = one(`select code from gimmi_moderation.rules order by code limit 1`);
const [A, A2, A3, B, C, S, X, M] = ['org', 'org2', 'org3', 'b', 'c', 'seller', 'outsider', 'moder'].map(mkUser);
admin(`insert into public.hochu_admins (user_id) values (${q(M)}); update public.profiles set display_name = 'Имя Организатора' where id in (${q(A)}, ${q(A2)}, ${q(A3)})`);
const bought = (org, title) => { // состоявшаяся покупка: организатор и двое, все трое согласны
  const g = group(org, title); [org, B, C].forEach(u => join(u, g));
  const d = open(S, bid(S, g, 2, 2500).out).out; drain(); [org, B, C].forEach(u => answer(u, d)); finish(d);
  return { g, d };
};

console.log('1. Организатора ограничили: покупка состоялась');
const x = bought(A, 'Обогреватели');
check('(посев) состоялась, страница открыта сторонам и постороннему', status(B, x.g).status === 'completed' && [A, B, C, S, X].every(u => page(u, x.g).ok), status(B, x.g));
check('пока организатор на месте, пометки нет', page(B, x.g).d.organizer_out === false && page(X, x.g).d.organizer_out === false, page(B, x.g).d);
{
  const r = measure('user', A, true);
  check('участники и продавец открывают страницу, посторонний и гость — нет', r.ok && [B, C, S].every(u => page(u, x.g).ok) && !page(X, x.g).ok && !page(null, x.g).ok, [r, page(X, x.g)]);
  check('в «Моих группах» она на месте', mine(B, x.g) && mine(S, x.g) && !mine(X, x.g));
  const n = one(`select n.id from public.notifications n join gimmi_crowd.notice_links l on l.notification_id = n.id where n.recipient_id = ${q(B)} and l.stage = 'organizer'`);
  check('группу открывает уведомление', run(B, `select public.gimmi_crowd_notice_target(${q(n)}::uuid)`).out === x.g);
  check('на странице — «организатор недоступен», имени нет', page(B, x.g).d.organizer_out === true && page(S, x.g).d.organizer_out === true && !/Имя Организатора/.test(JSON.stringify([page(B, x.g), page(S, x.g), status(B, x.g), status(S, x.g)])), page(S, x.g).d);
  check('продавец видит двоих покупателей и строку «Организатор недоступен» без номера (писать некому)', JSON.stringify(status(S, x.g).buyers.filter(b => b.out)) === '[{"out": true, "name": "Организатор недоступен"}]'.replace(/": /g, '":').replace(', ', ',') && status(S, x.g).buyers.filter(b => b.id).length === 2, status(S, x.g).buyers);
  check('участнику и продавцу — по одному сообщению, что покупка в силе', notes(B, x.g, 'organizer').join() === 'Организатор группы недоступен | «Обогреватели»: покупка остаётся в силе — договаривайся с продавцом.'
    && notes(S, x.g, 'organizer').join() === 'Организатор группы недоступен | «Обогреватели»: покупка остаётся в силе — договаривайся с покупателями.' && !notes(A, x.g, 'organizer').length && !notes(X, x.g, 'organizer').length, [notes(B, x.g, 'organizer'), notes(S, x.g, 'organizer')]);
  measure('user', A, false); measure('user', A, true);
  check('повторное ограничение второго сообщения не даёт', notes(B, x.g, 'organizer').length === 1);
  measure('user', A, false);
  check('ограничение сняли — всё как было', page(X, x.g).ok && page(B, x.g).d.organizer_out === false);
}

console.log('2. Чёрный список');
{
  block(B, A);
  check('участник занёс организатора в чёрный список — покупка осталась у него', page(B, x.g).ok && mine(B, x.g) && page(B, x.g).d.organizer_out === true && page(C, x.g).d.organizer_out === false, page(B, x.g));
  block(X, A);
  check('посторонний с тем же чёрным списком её не видит', !page(X, x.g).ok);
  const g = group(A, 'Группа без сделки'); join(C, g); block(C, A);
  check('без подтверждения участник сторону не образует — как раньше', !page(C, g).ok);
  admin('delete from hochu_workspace_private.blocks');
}

console.log('3. Идущее подтверждение и ограниченный организатор');
{
  const g = group(A, 'Утюги'); [A, B, C].forEach(u => join(u, g));
  const d = open(S, bid(S, g, 2, 2000).out).out; drain();
  measure('user', A, true);
  check('сторонам — срок и «условия прежние», дело «Подтверди» на месте', page(B, g).ok && page(B, g).d.needs_reply === true && /^Организатор группы недоступен \| «Утюги»: подтверждение продолжается до .+ \(МСК\), условия прежние\.$/.test(notes(B, g, 'organizer')[0]), [page(B, g), notes(B, g, 'organizer')]);
  answer(B, d); finish(d);
  check('не набралось — в итоге «Организатор недоступен, поэтому группа закрыта»', notes(B, g, 'done')[0]?.endsWith('Организатор недоступен, поэтому группа закрыта.') && notes(S, g, 'done')[0]?.endsWith('Организатор недоступен, поэтому группа закрыта.'), [notes(B, g, 'done'), notes(S, g, 'done')]);
  measure('user', A, false);
}

console.log('4. Организатор удалил аккаунт');
{
  const y = bought(A2, 'Кофемашины');
  const lone = group(A2, 'Никто не купил'); join(B, lone);
  admin(`insert into gimi_v117_private.delivery_points (campaign_id, area, place) values (${q(y.g)}, 'Центр', 'Квартира организатора, 5')`);
  leave(A2);
  check('покупка осталась: участник и продавец её открывают, посторонний — нет', [B, C, S].every(u => page(u, y.g).ok) && !page(X, y.g).ok && !page(null, y.g).ok, page(B, y.g));
  check('его слов, фото и адреса точки в ней нет', admin(`select description = '' and image_paths = '{}' and creator_id is null and status = 'closed' from public.hochu_crowd_campaigns_v200 where id = ${q(y.g)}`) === 't' && admin(`select count(*) from gimi_v117_private.delivery_points where campaign_id = ${q(y.g)}`) === '0');
  check('цена и связь на месте', status(B, y.g).status === 'completed' && Number(status(B, y.g).locked_price) === 2500 && !!status(B, y.g).seller && status(S, y.g).buyers.length === 2, status(S, y.g));
  check('сообщение — одно каждой стороне', notes(B, y.g, 'organizer').length === 1 && notes(S, y.g, 'organizer').length === 1);
  check('группа без покупки удалилась вместе с ним', admin(`select count(*) from public.hochu_crowd_campaigns_v200 where id = ${q(lone)}`) === '0');
  const A4 = mkUser('org4'), g = group(A4, 'Пылесосы'); [A4, B, C].forEach(u => join(u, g));
  const d = open(S, bid(S, g, 2, 2000).out).out; drain(); leave(A4);
  calm();
  const point = run(B, `select public.gimi_crowd_delivery_v117('point_set', ${q(JSON.stringify({ campaign_id: g, area: 'Центр', place: 'Чужая квартира, 7' }))}::jsonb)`);
  check('без организатора его прав не получает никто: точку участник не ставит', refused(point, 'Общую точку предлагает организатор группы') && admin(`select count(*) from gimi_v117_private.delivery_points where campaign_id = ${q(g)}`) === '0' && !run(B, `select public.gimmi_crowd_extend(${q(g)}::uuid)`).ok, point);
  check('идущее подтверждение живёт дальше: двое ответили — покупка состоялась', answer(B, d).ok && answer(C, d).ok && (finish(d), status(B, g).status === 'completed' && page(B, g).ok), status(B, g));
  check('покупатель и продавец могут удалить аккаунт следом', (leave(C), status(S, y.g).buyers.length === 1));
  check('пробелов удаления данных нет', admin('select count(*) from gimmi_core.deletion_gaps()') === '0');
}

console.log('5. «Скрыть группу» — мера модератора');
{
  const D = mkUser('d'), N = mkUser('new');
  const g = group(A3, 'Наушники'); [A3, B, D].forEach(u => join(u, g));
  const b = bid(S, g, 2, 2000).out, d = open(S, b).out; drain();
  const no = run(B, `select public.gimmi_moderate(p_kind => 'crowd', p_target => ${q(g)}::uuid, p_hide => true, p_rule => ${q(RULE)}, p_reason => 'Хочу')`);
  check('не модератору мера недоступна', !no.ok && page(B, g).ok, no);
  const card = run(M, `select public.gimmi_moderation_card('crowd', ${q(g)}::uuid)`);
  check('карточка модератора: название, автор, описание, цена продавца, идёт сделка', card.ok && JSON.parse(card.out).title === 'Наушники' && JSON.parse(card.out).deal === true && /СЛОВА-ОРГАНИЗАТОРА/.test(card.out) && /2 000 ₽ за штуку/.test(card.out), card);
  const r = measure('crowd', g, true);
  check('скрыта всем: участнику, продавцу, постороннему, гостю', r.ok && [B, D, S, X, null].every(u => !page(u, g).ok), r);
  const own = page(A3, g);
  check('автор видит страницу и причину', own.ok && own.d.hidden === true && own.d.hold?.reason === 'Проверяем группу' && !!own.d.hold.rule, own);
  check('модератор её открывает', page(M, g).ok && page(M, g).d.hold === null);
  check('подтверждение отменено', admin(`select status from public.hochu_crowd_deals_v210 where id = ${q(d)}`) === 'cancelled');
  check('сторонам — «Не переводи деньги», автору — причина', notes(B, g, 'hidden').join() === 'Совместная покупка приостановлена | «Наушники»: модератор скрыл группу. Подтверждение отменено. Не переводи деньги. Если уже перевёл или договорился — напиши в «Поддержку».' && notes(S, g, 'hidden').length === 1
    && notes(A3, g, 'hidden').length === 1 && /Пояснение модератора: Проверяем группу\. Возразить можно на странице группы\.$/.test(notes(A3, g, 'hidden')[0]), [notes(B, g, 'hidden'), notes(A3, g, 'hidden')]);
  check('автору — одно уведомление о решении, не два', admin(`select count(*) from public.notifications where recipient_id = ${q(A3)} and created_at > now() - interval '1 minute' and (title ~ 'скрыт' or body ~ 'Проверяем группу')`) === '1', admin(`select title || ' | ' || body from public.notifications where recipient_id = ${q(A3)}`));
  const snap = () => admin(`select md5(coalesce(string_agg(t, '|' order by t), '')) from (select m::text t from public.hochu_crowd_members_v200 m where campaign_id = ${q(g)} union all select x::text from public.hochu_crowd_bids_v200 x where campaign_id = ${q(g)} union all select x::text from public.hochu_crowd_deals_v210 x where campaign_id = ${q(g)}) z`);
  const was = snap(), deny = 'Группа скрыта модератором';
  const j = join(N, g), p = bid(S, g, 2, 1900), o = open(S, b);
  check('отказ «Группа скрыта модератором»: вступить, предложить цену, открыть подтверждение; база не изменилась', [j, p, o].every(z => refused(z, deny)) && snap() === was, [j, p, o]);
  check('автозапуск скрытую группу не трогает', (admin(`select public.hochu_crowd_auto_open_internal_v212(${q(g)}::uuid)`), snap() === was));
  const twice = run(M, `select gimmi_crowd.hide_group(${q(g)}::uuid, true, null, '')`);
  check('внутренняя функция меры клиенту закрыта', !twice.ok && /permission denied/.test(twice.err), twice);
  const back = measure('crowd', g, false);
  check('вернули: снова видна, вступить можно, участникам и автору сообщили', back.ok && page(X, g).ok && join(N, g).ok && notes(B, g, 'hidden').length === 2 && notes(A3, g, 'hidden').length === 2, [back, notes(B, g, 'hidden')]);
  check('то же без нарушения: цена и подтверждение проходят', bid(S, g, 2, 1900).ok && open(S, b).ok);
  let raw = ''; try { admin(`select gimmi_crowd.hide_group(${q(g)}::uuid, false, null, '')`); } catch (e) { raw = String(e.stderr); }
  let gone = ''; try { admin(`select gimmi_crowd.hide_group(gen_random_uuid(), true, null, '')`); } catch (e) { gone = String(e.stderr); }
  check('внутри: «Группа уже видна» и «Группа не найдена»', /Группа уже видна/.test(raw) && /Группа не найдена/.test(gone), [raw, gone]);
}

console.log('6. Права');
for (const f of ['gimmi_crowd.side(uuid,uuid)', 'gimmi_crowd.organizer_gone(uuid)', 'gimmi_crowd.organizer_out(uuid)', 'gimmi_crowd.departed(uuid)', 'gimmi_crowd.hide_group(uuid,boolean,text,text)'])
  check(`${f} — клиенту закрыта`, admin(`select has_function_privilege('anon', ${q(f)}, 'execute') or has_function_privilege('authenticated', ${q(f)}, 'execute')`) === 'f');
check('в очереди и сторожах нет ошибок', admin(`select count(*) from gimmi_ops_v151.jobs where status in ('failed', 'dead')`) === '0' && admin(`select count(*) from gimmi_ops_v151.jobs where payload::text ~ 'crowd_leave'`) === '0');

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
if (failed) { console.log('Не пройдено: ' + fails.join('; ')); process.exit(1); }
