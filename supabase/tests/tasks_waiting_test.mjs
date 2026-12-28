// Новый аудит, пп. 454, 461, 469, 476, 483, 503: «Мои дела» показывают всё, что ждёт человека, — проверки базы на стенде.
//   1) п. 454 — отметка «дочитал переписку»: отказы гостю и постороннему (точный текст, в базе ничего не изменилось),
//      участнику — отметка, погашенные уведомления и число непрочитанных; собеседнику отметка не видна;
//   2) п. 476 — просьба продавца об условиях — дело покупателя; спор — первым и без «Указать передачу»;
//      отмена и завершение сделки снимают неотвеченную просьбу, не удаляя её;
//   3) п. 503 — задача сотрудника магазина видна только ему: чужие задачи не видны, после отметки и снятия строка исчезает;
//   4) п. 469 — у строки фото и раздел желания, у даты и шага — номер версии;
//   5) п. 461 — вопрос продавца без ответа отдаётся хозяину желания; скрытые и чужие — нет;
//   6) п. 483 — архив: имя второй стороны, фото, поиск по имени.
//   STAND_DB=<стенд> node supabase/tests/tasks_waiting_test.mjs
import { readFileSync } from 'node:fs';
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
const J = v => q(JSON.stringify(v)) + '::jsonb';
const json = r => { try { return JSON.parse(r.out.split('\n').pop()); } catch { return { error: r.err || r.out }; } };
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
const api = (uid, fn, action, data = {}) => json(run(uid, `select public.${fn}(${q(action)}, ${J(data)})`));
const actions = uid => api(uid, 'hochu_outcomes_v33', 'actions', { offset: 0 });
const kinds = (uid, deal) => (actions(uid).rows || []).filter(x => !deal || x.id === deal).map(x => x.kind);
const row = (uid, kind, deal) => (actions(uid).rows || []).find(x => x.kind === kind && (!deal || x.id === deal));
const TEXT = 'Новый, гарантия год, самовывоз';
const wish = (uid, title, category = 'Диваны и кресла') => { calm(); return run(uid, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(uid)},${q(title)},'Нужен новый, с гарантией',${q(category)},'Екатеринбург',70000) returning id`).out.split('\n')[0]; };
const offer = (uid, rid, price = 38000) => { calm(); return run(uid, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(uid)},${price},${q(TEXT)}) returning id`).out.split('\n')[0]; };
const choose = (uid, oid, price = 38000) => run(uid, `select public.gimi_select_offer_v58(${q(oid)}::uuid, ${price}, ${q(TEXT)})`);
const makeDeal = (buyer, seller, title, price = 38000) => { const w = wish(buyer, title), o = offer(seller, w, price), s = choose(buyer, o, price), d = admin(`select id from public.deals where request_id = ${q(w)}`); if (!d) throw Error('сделка не создана: ' + JSON.stringify(s)); return { wish: w, offer: o, deal: d }; };
const rev = deal => Number(admin(`select revision from hochu_workspace_private.flow where deal_id = ${q(deal)}`));
const step = (uid, deal, name, extra = {}) => api(uid, 'hochu_workspace_v25', 'deal_step', { deal_id: deal, step: name, revision: rev(deal), ...extra });
const say = (uid, oid, body) => { calm(); return run(uid, `insert into public.messages (offer_id,sender_id,body) values (${q(oid)},${q(uid)},${q(body)}) returning id`); };
const uuid = () => admin('select gen_random_uuid()');

const A = mkUser('buyer'), B = mkUser('seller'), C = mkUser('outsider'), A2 = mkUser('buyer2');

console.log('1. п. 454: переписка прочитана — отметка, уведомления, число непрочитанных');
{
  const w = wish(A, 'Ищу диван угловой'), o = offer(B, w);
  const m1 = say(B, o, 'Здравствуйте, диван есть'), m2 = say(B, o, 'Привезу завтра');
  const unread = uid => JSON.parse(admin(`select gimmi_market.chat_unread(${q(uid)})`));
  const fresh = uid => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(uid)} and offer_id = ${q(o)} and read_at is null and title like 'Новое сообщение%'`));
  const marks = () => admin(`select count(*) from gimmi_market.chat_reads where offer_id = ${q(o)}`);
  check('(посев) продавец написал два сообщения, покупателю пришло уведомление', m1.ok && m2.ok && fresh(A) >= 1, [m1, m2, fresh(A)]);
  check('покупателю — два непрочитанных, продавцу — ни одного', unread(A)[o] === 2 && !(o in unread(B)), [unread(A), unread(B)]);
  check('в «Моих делах» покупателя есть число непрочитанных по переписке', actions(A).chats?.[o] === 2, actions(A).chats);
  const before = [marks(), fresh(A)];
  const guest = run(null, `select public.gimmi_chat_read(${q(o)})`);
  check('гостю функция закрыта', !guest.ok && /permission denied|Войди в аккаунт/.test(guest.err) && marks() === before[0] && fresh(A) === before[1], guest);
  const stranger = run(C, `select public.gimmi_chat_read(${q(o)})`);
  check('отказ: посторонний не может отметить чужую переписку — «Переписка недоступна», в базе ничего не изменилось', refused(stranger, /^Переписка недоступна$/) && marks() === before[0] && fresh(A) === before[1] && unread(A)[o] === 2, stranger);
  const none = run(A, `select public.gimmi_chat_read(${q(uuid())})`);
  check('отказ: переписки нет — тот же текст, отметка не появилась', refused(none, /^Переписка недоступна$/) && marks() === before[0], none);
  const noUser = run(null, `set role postgres; select set_config('request.jwt.claims', '{}', false); select public.gimmi_chat_read(${q(o)})`);
  check('отказ: без аккаунта — «Войди в аккаунт»', refused(noUser, /^Войди в аккаунт$/) && marks() === before[0], noUser);
  const read = json(run(A, `select public.gimmi_chat_read(${q(o)})`));
  check('то же действие участника: отметка стоит, уведомления погашены, непрочитанных нет', marks() === '1' && fresh(A) === 0 && !(o in (read.chats || { [o]: 1 })) && !(o in unread(A)), read);
  check('собеседнику отметка не видна: таблица и подсчёт клиенту закрыты', ['anon', 'authenticated'].every(r => admin(`select has_table_privilege('${r}', 'gimmi_market.chat_reads', 'select')::text || has_function_privilege('${r}', 'gimmi_market.chat_unread(uuid)', 'execute')::text`) === 'falsefalse')
    && admin(`select has_function_privilege('anon', 'public.gimmi_chat_read(uuid)', 'execute')::text || has_function_privilege('authenticated', 'public.gimmi_chat_read(uuid)', 'execute')::text`) === 'falsetrue');
  admin('select pg_sleep(0.05)');
  say(B, o, 'Ещё вопрос: этаж какой?'); say(A, o, 'Третий, лифт есть');
  check('новое сообщение после отметки — снова одно непрочитанное; свои сообщения не считаются', unread(A)[o] === 1 && unread(B)[o] === 1, [unread(A), unread(B)]);
  check('продавец читает свою сторону — у покупателя ничего не меняется', json(run(B, `select public.gimmi_chat_read(${q(o)})`)).chats && unread(A)[o] === 1 && !(o in unread(B)));
  check('отметки удаляются вместе с аккаунтом (нет пропусков в правилах удаления)', admin('select count(*) from gimmi_core.deletion_gaps()') === '0');
}

console.log('2. п. 476: просьба об условиях и спор');
{
  const D = makeDeal(A, B, 'Ищу кресло для чтения');
  check('(посев) обе стороны должны подтвердить условия', kinds(A, D.deal).join() === 'agree' && kinds(B, D.deal).join() === 'agree', [kinds(A, D.deal), kinds(B, D.deal)]);
  const p = api(B, 'gimi_deal_terms_v122', 'propose', { deal_id: D.deal, revision: 1, key: uuid(), terms: { unit: 'piece', unit_price: '41000', count: '1' }, comment: 'Подорожала доставка' });
  const t = row(A, 'terms', D.deal);
  check('просьба продавца — дело покупателя с «было → стало»', !p.error && t && Number(t.info.old) === 38000 && Number(t.info.new) === 41000 && !!t.info.change && t.priority === 0, [p, t]);
  check('одно ожидание — одна строка: «Подтвердить условия» покупателю не показывается, пока он не ответил', kinds(A, D.deal).join() === 'terms', kinds(A, D.deal));
  check('продавцу своя просьба делом не становится', !kinds(B, D.deal).includes('terms'), kinds(B, D.deal));
  check('посторонний просьбу не видит', !kinds(C).includes('terms'));
  force(`update public.notifications set read_at = now() where recipient_id = ${q(A)}`);
  check('прочитал уведомление — дело осталось (исчезает от ответа)', kinds(A, D.deal).join() === 'terms');
  const no = api(A, 'gimi_deal_terms_v122', 'decline', { deal_id: D.deal, change_id: t?.info.change, revision: 1 });
  const asks = () => admin(`select count(*) from public.notifications where recipient_id = ${q(A)} and title = 'Продавец предложил изменить условия сделки' and read_at is null`);
  check('ответил — дело исчезло, вернулось «Подтвердить условия»', !no.error && kinds(A, D.deal).join() === 'agree', [no, kinds(A, D.deal)]);

  /* сделку отменили — просьба снимается, а не удаляется */
  const w = api(B, 'gimi_deal_terms_v122', 'propose', { deal_id: D.deal, revision: 1, key: uuid(), terms: { unit: 'piece', unit_price: '41500', count: '1' } }), one = asks();
  const no2 = api(A, 'gimi_deal_terms_v122', 'decline', { deal_id: D.deal, change_id: w.change_id, revision: 1 });
  check('аудит 116, п. 650: ответил в сделке — уведомление о новых условиях погашено', !w.error && one === '1' && !no2.error && asks() === '0', [w, one, no2, asks()]);
  const p2 = api(B, 'gimi_deal_terms_v122', 'propose', { deal_id: D.deal, revision: 1, key: uuid(), terms: { unit: 'piece', unit_price: '42000', count: '1' } });
  const cancel = step(A, D.deal, 'cancel', { reason: 'Не договорились о цене' });
  const st = () => admin(`select string_agg(status, ',' order by created_at) from gimi_v122_private.term_changes where deal_id = ${q(D.deal)}`);
  check('отмена сделки снимает неотвеченную просьбу: запись сохранена со статусом «снята»', !p2.error && !cancel.error && st() === 'declined,declined,lapsed', [p2, cancel, st()]);
  const g = api(A, 'gimi_deal_terms_v122', 'get', { deal_id: D.deal });
  check('в сделке: ждущей просьбы нет, в истории — «снято: сделка отменена»', g.pending === null && g.history?.[0]?.status === 'снято: сделка отменена', g);
  check('дела по отменённой сделке нет', !kinds(A, D.deal).length && !kinds(B, D.deal).length);

  const E = makeDeal(A, B, 'Ищу торшер напольный');
  step(A, E.deal, 'agree'); step(B, E.deal, 'agree');
  api(B, 'gimi_deal_terms_v122', 'propose', { deal_id: E.deal, revision: 1, key: uuid(), terms: { unit: 'piece', unit_price: '39000', count: '1' } });
  check('(посев) просьба ждёт ответа в согласованной сделке', kinds(A, E.deal).includes('terms'), kinds(A, E.deal));
  const done = [step(B, E.deal, 'shipped'), step(A, E.deal, 'received'), step(A, E.deal, 'complete')];
  check('(посев) сделка завершена при неотвеченной просьбе', admin(`select status from public.deals where id = ${q(E.deal)}`) === 'completed', done);
  check('завершение сделки тоже снимает просьбу — «снято: сделка завершена»', admin(`select status from gimi_v122_private.term_changes where deal_id = ${q(E.deal)}`) === 'lapsed' && api(A, 'gimi_deal_terms_v122', 'get', { deal_id: E.deal }).history?.[0]?.status === 'снято: сделка завершена');

  /* накопившиеся просьбы в давно закрытых сделках закрывает сама миграция */
  force(`update gimi_v122_private.term_changes set status = 'pending', decided_at = null where deal_id = ${q(E.deal)}`);
  admin(readFileSync(new URL('../migrations/20270125030100_gimmi_terms_lapse.sql', import.meta.url), 'utf8'));
  check('миграция закрывает старые неотвеченные просьбы в закрытых сделках, не удаляя их', admin(`select status || ' ' || (decided_at is not null) from gimi_v122_private.term_changes where deal_id = ${q(E.deal)}`) === 'lapsed true');

  /* спор */
  const F = makeDeal(A2, B, 'Ищу письменный стол');
  step(A2, F.deal, 'agree'); step(B, F.deal, 'agree');
  check('(посев) продавцу пора указать передачу', kinds(B, F.deal).join() === 'handover', kinds(B, F.deal));
  const c = api(A2, 'hochu_growth_v26', 'case_open', { deal_id: F.deal, reason: 'Продавец не выходит на связь третий день' });
  const all = actions(B).rows, mine = all.filter(x => x.id === F.deal);
  check('покупатель открыл спор: у продавца одна строка «спор», она первая, «Указать передачу» скрыта', !c.error && mine.length === 1 && mine[0].kind === 'case' && mine[0].info.by === 'buyer' && mine[0].info.mine === false && all[0].id === F.deal, [c, all.map(x => x.kind)]);
  check('у покупателя спор — тоже одна строка, с пометкой «мой»', (r => r.length === 1 && r[0].kind === 'case' && r[0].info.mine === true)(actions(A2).rows.filter(x => x.id === F.deal)));
}

console.log('3. п. 503: задачи сотрудника магазина');
{
  const owner = mkUser('owner'), m1 = mkUser('m1'), m2 = mkUser('m2');
  admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(owner)}, 'business', now() + interval '30 days', 'Проверка на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
  const S = admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(owner)}, 'Магазин Проверка', ${q('https://example.test/' + Date.now())}, 'Екатеринбург') returning id`);
  for (const u of [m1, m2]) { api(owner, 'hochu_social_v27', 'team_invite', { shop_id: S, user_id: u, role: 'manager' }); api(u, 'hochu_social_v27', 'team_accept', { shop_id: S, accept: true }); }
  const D = makeDeal(A, owner, 'Ищу ноутбук для работы'), X = makeDeal(A2, owner, 'Ищу монитор 27 дюймов');
  for (const d of [D, X]) { step(d === D ? A : A2, d.deal, 'agree'); step(owner, d.deal, 'agree'); }
  const a1 = api(owner, 'gimi_deal_team_v120', 'assign', { deal_id: D.deal, employee_id: m1, tasks: ['prepare', 'handout'], expected: 0 });
  const a2 = api(owner, 'gimi_deal_team_v120', 'assign', { deal_id: X.deal, employee_id: m2, tasks: ['handout'], expected: 0 });
  const r1 = row(m1, 'staff'), r2 = row(m2, 'staff');
  check('сотрудник видит свою задачу: что сделать, товар, магазин', a1.changed && r1 && r1.id === D.deal && r1.title === 'Ищу ноутбук для работы' && r1.info.shop === 'Магазин Проверка' && r1.info.step === 'ready', [a1, r1]);
  check('у второго сотрудника — своя задача по своей сделке', a2.changed && r2 && r2.id === X.deal && r2.info.step === 'shipped', [a2, r2]);
  check('чужие задачи не видны: у каждого сотрудника только своя сделка', kinds(m1).join() === 'staff' && kinds(m2).join() === 'staff' && !actions(m1).rows.some(x => x.id === X.deal) && !actions(m2).rows.some(x => x.id === D.deal), [actions(m1).rows, actions(m2).rows]);
  check('посторонний и покупатель задач сотрудника не видят', !kinds(C).includes('staff') && !kinds(A).includes('staff') && !kinds(owner).includes('staff'));
  check('кнопки владельца сотруднику не приходят: в его делах нет шагов продавца', !actions(m1).rows.some(x => ['handover', 'agree', 'terms', 'work_done'].includes(x.kind)));
  const done = api(m1, 'gimi_deal_team_v120', 'step', { deal_id: D.deal, step: 'ready', revision: rev(D.deal) });
  check('сотрудник отметил «подготовлено» — следующая его задача «выдать»', !done.error && row(m1, 'staff')?.info.step === 'shipped', [done, row(m1, 'staff')]);
  const out = api(m1, 'gimi_deal_team_v120', 'step', { deal_id: D.deal, step: 'shipped', revision: rev(D.deal) });
  check('отметил выдачу — строка исчезла', !out.error && !kinds(m1).length, [out, kinds(m1)]);
  const bId = Number(admin(`select id from gimi_v120_private.assignments where deal_id = ${q(X.deal)} and ended_at is null`));
  const off = api(owner, 'gimi_deal_team_v120', 'unassign', { deal_id: X.deal, expected: bId });
  check('назначение сняли — строка исчезла', off.changed === true && !kinds(m2).length, [off, kinds(m2)]);
  api(owner, 'gimi_deal_team_v120', 'assign', { deal_id: X.deal, employee_id: m2, tasks: ['handout'] });
  check('(посев) назначили снова — задача вернулась', kinds(m2).join() === 'staff');
  api(owner, 'hochu_social_v27', 'team_remove', { shop_id: S, user_id: m2 });
  check('сотрудника убрали из команды — задач нет', !kinds(m2).length, kinds(m2));
}

console.log('4. п. 469: фото, раздел и версии в строке дела');
{
  const D = makeDeal(A, B, 'Ищу велосипед городской');
  force(`update public.requests set image_paths = array['u/one.jpg','u/two.jpg'] where id = ${q(D.wish)}`);
  const a = row(A, 'agree', D.deal);
  check('у строки — раздел и первое фото желания', a && a.category === 'Диваны и кресла' && a.photo === 'u/one.jpg' && a.title === 'Ищу велосипед городской', a);
  const pr = api(B, 'hochu_guidance_v32', 'propose', { deal_id: D.deal, at: new Date(Date.now() + 864e5).toISOString(), revision: 0, note: '' });
  const d = row(A, 'date', D.deal);
  check('предложенная дата — с номером версии, по которому сервер примет согласие', !pr.error && d && d.info.rev === Number(admin(`select revision from hochu_guidance_private.schedule where deal_id = ${q(D.deal)}`)), [pr, d]);
  const old = api(A, 'hochu_guidance_v32', 'accept', { deal_id: D.deal, revision: d.info.rev + 5 });
  check('согласие с устаревшей версией сервер отклоняет', !!old.error && !admin(`select agreed_at from hochu_guidance_private.schedule where deal_id = ${q(D.deal)}`), old);
  const ok = api(A, 'hochu_guidance_v32', 'accept', { deal_id: D.deal, revision: d.info.rev });
  check('согласие с версией из строки проходит, дело «дата» исчезает', !ok.error && !kinds(A, D.deal).includes('date'), [ok, kinds(A, D.deal)]);
  step(A, D.deal, 'agree'); step(B, D.deal, 'agree'); step(B, D.deal, 'shipped');
  const rc = row(A, 'receive', D.deal);
  check('«Заказ получен?» — с версией этапов сделки', rc && rc.info.rev === rev(D.deal), [rc, rev(D.deal)]);
}

console.log('5. п. 461: вопрос продавца без ответа');
{
  const w = wish(A, 'Ищу холодильник двухкамерный'), other = wish(A2, 'Ищу плиту газовую');
  calm(); const q1 = run(B, `select public.hochu_question_ask_v249(${q(w)}, 'Какая высота ниши под холодильник?')`).out;
  calm(); const q2 = run(C, `select public.hochu_question_ask_v249(${q(w)}, 'Нужна ли доставка на этаж?')`).out;
  calm(); run(B, `select public.hochu_question_ask_v249(${q(other)}, 'Какой газ: магистральный или баллон?')`);
  const asked = uid => (json(run(uid, 'select public.gimi_states_v121()')).asked || []);
  const mine = asked(A).filter(x => x.request_id === w);
  check('хозяину желания — один, самый ранний вопрос и «ещё 1»', mine.length === 1 && mine[0].id === q1 && mine[0].body === 'Какая высота ниши под холодильник?' && mine[0].more === 1, asked(A));
  check('чужие вопросы и вопросы к чужим желаниям не приходят', !asked(B).length && !asked(C).length && !asked(A).some(x => x.request_id === other) && asked(A2).length === 1);
  calm(); const ans = run(A, `select public.hochu_question_answer_v249(${q(q1)}, 'Высота ниши 190 см')`);
  check('ответил — следующий вопрос, «ещё» нет', ans.ok && (m => m.length === 1 && m[0].id === q2 && m[0].more === 0)(asked(A).filter(x => x.request_id === w)), [ans, asked(A)]);
  force(`update hochu_questions_private.questions set is_hidden = true where id = ${q(q2)}`);
  check('скрытый вопрос «твоим шагом» не становится', !asked(A).some(x => x.request_id === w), asked(A));
  force(`update hochu_questions_private.questions set is_hidden = false where id = ${q(q2)}`);
  force(`update public.requests set status = 'closed' where id = ${q(w)}`);
  check('закрытое желание вопросов не ждёт', !asked(A).some(x => x.request_id === w));
}

console.log('6. п. 483: архив — вторая сторона, фото, поиск');
{
  const seller = mkUser('Мебельщик'), D = makeDeal(A, seller, 'Ищу комод белый');
  force(`update public.requests set image_paths = array['u/komod.jpg'] where id = ${q(D.wish)}`);
  force(`update public.deals set status = 'completed', completed_at = now() where id = ${q(D.deal)}`);
  const arch = (uid, role, search = '') => api(uid, 'hochu_growth_v26', 'archive', { role, status: 'archive', offset: 0, search });
  const b = arch(A, 'buyer').items?.find(x => x.id === D.deal), s = arch(seller, 'seller').items?.find(x => x.id === D.deal);
  check('покупателю — имя продавца и фото, продавцу — имя покупателя', b && b.peer === 'Тест Мебельщик' && b.photo === 'u/komod.jpg' && s && s.peer === 'Тест buyer', [b, s]);
  check('поиск по имени второй стороны и по вещи', arch(A, 'buyer', 'мебельщик').items?.some(x => x.id === D.deal) && arch(A, 'buyer', 'комод').items?.some(x => x.id === D.deal) && !arch(A, 'buyer', 'самокат').items?.length, arch(A, 'buyer', 'мебельщик'));
  check('чужой архив по-прежнему пуст', !arch(C, 'buyer').items?.some(x => x.id === D.deal) && !arch(C, 'seller').items?.length);
}

console.log(`\nИтог: пройдено ${passed}, не пройдено ${failed}`);
process.exit(failed ? 1 : 0);
