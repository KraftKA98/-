// Новый аудит, п. 539: сторож на правила сделки, торгов, закупок, вопросов и отзывов. Каждое правило держится на одной
// строке внутри большой функции базы; её пропажу раньше не замечал ни один тест. Здесь на каждое правило —
// запрещённое действие, точный текст отказа, сверка, что в базе ничего не изменилось, и то же действие без нарушения
// (чтобы отказ давало именно правило, а не сломанный сценарий).
// Правило для новых функций: появился новый отказ (raise exception) — рядом появилась проверка на него, в этом файле
// или в тесте модуля.
//   STAND_DB=<стенд> node supabase/tests/deal_rules_v164_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 500)); } };
// Отказ засчитывается только с ожидаемым текстом.
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
const id = r => r.out?.split('\n')[0];
// Только стенд: защита от всплесков (3 действия в минуту) не должна мешать посеву.
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
// Правка от имени службы, в обход триггеров: так сценарий ставит базу в нужное состояние (конец торгов, завершённая сделка).
const force = sql => admin(`set session_replication_role = replica; ${sql}`);

const A = mkUser('buyer'), B = mkUser('seller'), S2 = mkUser('seller2'), C = mkUser('outsider'), M = mkUser('moderator');
admin(`insert into public.hochu_admins (user_id) values (${q(M)})`);
const wish = (owner, title, budget = 60000) => { calm(); return id(run(owner, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(owner)},${q(title)},'Доставка до двери','Диваны и кресла','Екатеринбург',${budget}) returning id`)); };
const offer = (seller, rid, price, text = 'Есть в наличии, привезу') => { calm(); return run(seller, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(seller)},${price},${q(text)}) returning id`); };
const pick = (uid, oid) => run(uid, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(oid)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(oid)}))->'version'))`);
const deals = rid => admin(`select count(*) from public.deals where request_id = ${q(rid)}`);

console.log('1. Выбор продавца в закрытом желании (hochu_select_offer_v8)');
{
  const W = wish(A, 'Ищу угловой диван серый'), O = id(offer(B, W, 55000));
  const closed = run(A, `select public.hochu_request_set_status_v220(${q(W)}, 'closed')`);
  const r = pick(A, O);
  check('правило 1: в закрытом желании продавца выбрать нельзя — «Желание уже закрыто»', closed.ok && refused(r, /^Желание уже закрыто$/) && deals(W) === '0', [closed, r]);
  const W2 = wish(A, 'Ищу кресло для чтения'), O2 = id(offer(B, W2, 20000)), ok = pick(A, O2);
  check('в открытом желании тот же выбор создаёт сделку', ok.ok && deals(W2) === '1', ok);
}

console.log('2–3. Торги: шаг ставки и конец торгов (hochu_auction_private.guard_offer)');
{
  const W = wish(A, 'Ищу холодильник двухкамерный', 60000);
  const started = run(A, `select public.hochu_auction_start_v244(${q(W)}::uuid, 24, 500)`);
  const first = offer(B, W, 50000);
  check('(посев) торги запущены, первая ставка принята', started.ok && first.ok, [started, first]);
  const small = offer(S2, W, 49999);
  check('правило 2: ставка меньше шага отклоняется — «Цена должна быть не выше 49 500 ₽» (аудит 116, п. 660)', refused(small, /^Цена должна быть не выше 49\s500 ₽$/) && admin(`select count(*) from public.offers where request_id = ${q(W)}`) === '1', small);
  const step = offer(S2, W, 49500);
  check('ставка ровно на шаг ниже принимается', step.ok && admin(`select min(price) from public.offers where request_id = ${q(W)}`) === '49500.00', step);
  force(`update hochu_auction_private.auctions set starts_at = clock_timestamp() - interval '1 day', ends_at = clock_timestamp() - interval '2 minutes' where request_id = ${q(W)}`);
  const late = offer(C, W, 40000);
  check('правило 3: ставка после конца торгов отклоняется — «Торги завершены»', refused(late, /^Торги завершены\. Новые ставки не принимаются$/) && admin(`select count(*) from public.offers where request_id = ${q(W)}`) === '2', late);
}

console.log('4. Один отзыв на сделку (уникальность seller_reviews.deal_id)');
{
  const W = wish(A, 'Ищу письменный стол белый'), O = id(offer(B, W, 15000)), sel = pick(A, O);
  const deal = admin(`select id from public.deals where request_id = ${q(W)}`);
  force(`update public.deals set status = 'completed', completed_at = now() where id = ${q(deal)}`);
  const one = run(A, `select public.hochu_review_seller_v8(${q(deal)}, 5, 'Всё привезли вовремя')`);
  const two = run(A, `select public.hochu_review_seller_v8(${q(deal)}, 1, 'Ещё один отзыв на ту же сделку')`);
  check('(посев) сделка завершена, первый отзыв принят', sel.ok && one.ok, [sel, one]);
  check('правило 4: второй отзыв о той же сделке отклоняется', refused(two, /duplicate key value violates unique constraint "seller_reviews_deal_id_key"/) && admin(`select count(*) || ' ' || max(rating) from public.seller_reviews where deal_id = ${q(deal)}`) === '1 5', two);
  check('ограничение «один отзыв на сделку» на месте', admin(`select count(*) from pg_constraint where conrelid = 'public.seller_reviews'::regclass and contype = 'u' and pg_get_constraintdef(oid) = 'UNIQUE (deal_id)'`) === '1');
}

console.log('5. Полная совместная закупка (hochu_crowd_membership_v200)');
{
  calm();
  const G = admin(`insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at) values (${q(A)}, 'Берём вместе кофемашину', 'Техника', 'Екатеринбург', 'Проверка предела', 2, now() + interval '5 days') returning id`).split('\n')[0];
  const members = () => Number(admin(`select count(*) from public.hochu_crowd_members_v200 where campaign_id = ${q(G)}`));
  const join = uid => run(uid, `select public.hochu_crowd_membership_v200(${q(G)}::uuid, true)`);
  const before = members(), fill = [];
  for (const who of [A, C].slice(0, 2 - before)) fill.push(join(who));
  check('(посев) закупка на двоих набрана', members() === 2 && fill.every(r => r.ok), [before, fill]);
  const extra = join(S2);
  check('правило 5: в полную закупку вступить нельзя — «Group full»', refused(extra, /^Group full$/) && members() === 2, extra);
  const again = join(C);
  check('участник полной закупки остаётся в ней, повторное вступление не ошибка', again.ok && members() === 2, again);
}

console.log('6. Фото скрытого желания (gimmi_request_file_readable)');
{
  const W = wish(A, 'Ищу велосипед горный'), path = `${A}/${W}/11111111-2222-4333-8444-555555555555.jpg`;
  admin(`insert into storage.objects (bucket_id, name, owner) values ('hochu-request-images', ${q(path)}, ${q(A)})`);
  // Фото привязывается в обход проверки изображения (на стенде её сервера нет); само правило чтения от этого не зависит.
  force(`update public.requests set image_paths = array[${q(path)}] where id = ${q(W)}`);
  const put = { ok: admin(`select image_paths[1] from public.requests where id = ${q(W)}`) === path };
  const sees = uid => run(uid, `select count(*) from storage.objects where bucket_id = 'hochu-request-images' and name = ${q(path)}`).out;
  const can = uid => run(uid, `select public.gimmi_request_file_readable(${q(path)})`).out;
  check('(посев) фото открытого желания видят все', put.ok && sees(C) === '1' && sees(null) === '1' && can(C) === 't', [put, sees(C), sees(null)]);
  const hide = run(M, `select public.hochu_admin_action_v10('hide_request', ${q(W)}, 'проверка скрытого фото')`);
  check('правило 6: фото скрытого желания посторонний и гость не видят', hide.ok && sees(C) === '0' && sees(null) === '0' && can(C) === 'f' && can(null) === 'f', [hide, sees(C), sees(null), can(C)]);
  check('автор своё фото видит и после скрытия', sees(A) === '1' && can(A) === 't', sees(A));
}

console.log('7. Правка желания после выбора продавца (hochu_guard_request_edit_v240)');
{
  const W = wish(A, 'Ищу стиральную машину узкую', 40000), O = id(offer(B, W, 35000));
  const before = run(A, `update public.requests set budget = 41000 where id = ${q(W)} returning id`);
  check('до выбора продавца автор меняет бюджет', before.ok && admin(`select budget from public.requests where id = ${q(W)}`) === '41000.00', before);
  const sel = pick(A, O), budget = () => admin(`select budget from public.requests where id = ${q(W)}`);
  const after = run(A, `update public.requests set budget = budget + 100 where id = ${q(W)} returning id`);
  const WHY = /^Нельзя редактировать закрытое желание или желание с выбранным продавцом$/;
  check('правило 7: после выбора продавца желание изменить нельзя', sel.ok && refused(after, WHY) && budget() === '41000.00', [sel, after]);
  // Отдельно — часть правила про сделку: желание снова открыто, но продавец по нему уже выбран.
  force(`update public.requests set status = 'open' where id = ${q(W)}`);
  const reopened = run(A, `update public.requests set title = 'Ищу стиральную машину любую' where id = ${q(W)} returning id`);
  check('правило 7: и в открытом желании с выбранным продавцом — тоже', refused(reopened, WHY) && budget() === '41000.00' && admin(`select title from public.requests where id = ${q(W)}`) === 'Ищу стиральную машину узкую', reopened);
}

console.log('8–9. Условия для компаний (gimi_corp_offers_v145, gimi_corp_offer_save_v145)');
{
  const W = wish(A, 'Футболки с логотипом для команды', 90000);
  admin(`insert into gimi_v145_private.corp_requests (request_id, buyer_id, quantity, budget_mode, need_by, company_name, inn, contact_name) values (${q(W)}, ${q(A)}, 50, 'total', current_date + 30, 'ООО Проверка', '7707083893', 'Анна Петрова')`);
  const O = id(offer(B, W, 80000)), O2 = id(offer(S2, W, 85000));
  const save = (uid, oid, days) => run(uid, `select public.gimi_corp_offer_save_v145(${q(oid)}, ${q(JSON.stringify({ vat: 'with', make_days: days, delivery_days: 3 }))}::jsonb)`);
  const s1 = save(B, O, 7), s2 = save(S2, O2, 9);
  const terms = uid => JSON.parse(run(uid, `select public.gimi_corp_offers_v145(${q(W)})`).out || 'null');
  check('(посев) оба продавца записали условия, покупатель видит оба', s1.ok && s2.ok && terms(A)?.length === 2, [s1, s2, terms(A)]);
  const mine = terms(B), other = terms(C), guest = terms(null);
  check('правило 8: чужие условия не читаются — посторонний и гость видят пусто, продавец только свои', other?.length === 0 && (guest === null || guest.length === 0) && mine?.length === 1 && mine[0].offer_id === O && mine[0].make_days === 7, [other, guest, mine]);
  const hack = save(S2, O, 99), hack2 = save(C, O, 99);
  check('правило 9: чужие условия переписать нельзя — «Предложение не найдено»', refused(hack, /^Предложение не найдено$/) && refused(hack2, /^Предложение не найдено$/) && admin(`select make_days from gimi_v145_private.corp_offers where offer_id = ${q(O)}`) === '7', [hack, hack2]);
  const own = save(B, O, 6);
  check('свои условия продавец меняет', own.ok && admin(`select make_days from gimi_v145_private.corp_offers where offer_id = ${q(O)}`) === '6', own);
}

console.log('10–11. Вопросы к желанию (hochu_questions_private.answer_question, hide_question)');
{
  const W = wish(A, 'Ищу детскую коляску прогулочную');
  const ask = (uid, text) => { calm(); return run(uid, `select public.hochu_question_ask_v249(${q(W)}, ${q(text)})`); };
  const a1 = ask(B, 'Какой цвет предпочитаете?'), a2 = ask(S2, 'Нужна ли доставка до двери?');
  const Q1 = admin(`select id from hochu_questions_private.questions where request_id = ${q(W)} and author_id = ${q(B)}`), Q2 = admin(`select id from hochu_questions_private.questions where request_id = ${q(W)} and author_id = ${q(S2)}`);
  check('(посев) два продавца задали вопросы', a1.ok && a2.ok && Q1 !== '' && Q2 !== '', [a1, a2]);
  const state = qid => admin(`select coalesce(answer, '—') || '|' || case when is_hidden then 't' else 'f' end from hochu_questions_private.questions where id = ${q(qid)}`);
  const alien = run(C, `select public.hochu_question_answer_v249(${q(Q1)}, 'Ответ чужого человека')`), asker = run(B, `select public.hochu_question_answer_v249(${q(Q1)}, 'Отвечу сам себе')`);
  check('правило 10: на чужой вопрос ответить нельзя — «Ответить может владелец активного желания»', refused(alien, /^Ответить может владелец активного желания$/) && refused(asker, /^Ответить может владелец активного желания$/) && state(Q1) === '—|f', [alien, asker]);
  const owner = run(A, `select public.hochu_question_answer_v249(${q(Q1)}, 'Любой светлый')`);
  check('автор желания отвечает на вопрос', owner.ok && state(Q1) === 'Любой светлый|f', owner);
  const hideAlien = run(C, `select public.hochu_question_hide_v249(${q(Q2)})`), hideOther = run(B, `select public.hochu_question_hide_v249(${q(Q2)})`);
  check('правило 11: чужой вопрос скрыть нельзя — «Скрыть этот вопрос нельзя»', refused(hideAlien, /^Скрыть этот вопрос нельзя$/) && refused(hideOther, /^Скрыть этот вопрос нельзя$/) && state(Q2) === '—|f', [hideAlien, hideOther]);
  const hideOwn = run(S2, `select public.hochu_question_hide_v249(${q(Q2)})`);
  check('свой вопрос автор скрывает', hideOwn.ok && state(Q2) === '—|t', hideOwn);
}

console.log(`\ndeal_rules_v164: пройдено ${passed}, не пройдено ${failed}`);
if (fails.length) { console.log('Не прошли: ' + fails.join(' | ')); process.exitCode = 1; }
