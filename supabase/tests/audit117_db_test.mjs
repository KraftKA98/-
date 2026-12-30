// Аудит 164.3.117: изменения базы по пп. 747, 759, 765, 770, 780, 781, 784, 791.
// На каждый отказ — запрещённое действие, точный текст, сверка, что в базе ничего не изменилось, и то же действие без нарушения.
//   STAND_DB=<стенд> node supabase/tests/audit117_db_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
const id = r => r.out?.split('\n')[0];
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
const json = r => { try { return JSON.parse(r.out.split('\n').pop()); } catch { return { bad: r.err || r.out }; } };
const A = mkUser('buyer'), B = mkUser('seller'), S2 = mkUser('seller2'), C = mkUser('outsider'), M = mkUser('moderator'), O = mkUser('owner');
admin(`insert into public.hochu_admins (user_id) values (${q(M)}); insert into public.hochu_owners (user_id) values (${q(O)})`);
const wish = (who, title, budget = 60000) => { calm(); return id(run(who, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(who)},${q(title)},'Доставка до двери','Диваны и кресла','Екатеринбург',${budget}) returning id`)); };
const offer = (who, rid, price, text = 'Есть в наличии, привезу') => { calm(); return id(run(who, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(who)},${price},${q(text)}) returning id`)); };
const pick = (who, oid) => { calm(); return run(who, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(oid)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(oid)}))->'version'))`); };
const take = (who, oid, reason) => { calm(); return run(who, `select public.gimmi_offer_withdraw(${q(oid)}, ${q(reason)})`); };
const drain = () => admin('select gimmi_outbox.drain()');
const notes = (who, title) => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(who)} and title = ${q(title)}`));

console.log('747, 780. Отзывы читают только свои');
{
  const W = wish(A, 'Ищу письменный стол белый'), oid = offer(B, W, 15000); pick(A, oid);
  const deal = admin(`select id from public.deals where request_id = ${q(W)}`);
  force(`update public.deals set status = 'completed', completed_at = now() - interval '400 days' where id = ${q(deal)}`);
  const left = run(A, `select public.hochu_review_seller_v8(${q(deal)}, 5, 'Всё привезли вовремя')`);
  force(`update public.seller_reviews set created_at = now() - interval '300 days' where deal_id = ${q(deal)}`);
  // 3000 чужих отзывов новее моего: раньше они вытесняли его из 500 последних.
  force(`insert into public.seller_reviews (deal_id, buyer_id, seller_id, rating, comment) select gen_random_uuid(), ${q(C)}, ${q(S2)}, 5, 'Чужой отзыв ' || g from generate_series(1, 3000) g`);
  const see = who => run(who, 'select count(*) from public.seller_reviews').out;
  check('(посев) отзыв принят', left.ok, left);
  check('автор и продавец видят свой отзыв, посторонний — ни одного, модератор — все', see(A) === '1' && see(B) === '1' && see(O) === '0' && see(M) === admin('select count(*) from public.seller_reviews'), [see(A), see(B), see(O), see(M)]);
  const snap = json(run(A, 'select public.gimmi_account_snapshot()'));
  check('в сводке аккаунта — свой отзыв трёхсотдневной давности и ни одного чужого', JSON.stringify(snap).includes('Всё привезли вовремя') && !JSON.stringify(snap).includes('Чужой отзыв'), Object.keys(snap));
  force(`update public.seller_reviews set hidden_at = now() where deal_id = ${q(deal)}`);
  check('скрытый модератором: автор видит, продавец — нет', see(A) === '1' && see(B) === '0', [see(A), see(B)]);
  force(`update public.seller_reviews set hidden_at = null where deal_id = ${q(deal)}; delete from public.seller_reviews where comment like 'Чужой отзыв%'`);
}

console.log('759. Продавец снимает предложение');
{
  const W = wish(A, 'Ищу угловой диван серый'), o1 = offer(B, W, 55000), o2 = offer(S2, W, 54000);
  const state = oid => admin(`select coalesce((select answer || ' ' || coalesce(reason, '-') || ' ' || taken_back from gimmi_market.price_asks where offer_id = ${q(oid)}), 'нет')`);
  check('чужое предложение снять нельзя', refused(take(S2, o1, 'sold'), /^Предложение недоступно$/) && state(o1) === 'нет');
  check('без причины нельзя', refused(take(B, o1, 'просто'), /^Выбери причину: продано или передумал$/) && state(o1) === 'нет');
  check('гостю функция закрыта', /permission denied/.test(run(null, `select public.gimmi_offer_withdraw(${q(o1)}, 'sold')`).err || ''));
  const done = take(B, o1, 'sold'); drain();
  check('«Продано» — предложение снято, покупателю одно уведомление', done.ok && state(o1) === 'false sold 1' && notes(A, 'Продавец снял предложение') === 1, [done, state(o1)]);
  check('в тексте уведомления — причина', /товар уже продан/.test(admin(`select body from public.notifications where recipient_id = ${q(A)} and title = 'Продавец снял предложение'`)));
  const no = pick(A, o1);
  check('выбрать снятое нельзя, сделки нет', refused(no, /^Продавец снял предложение\. Выбери другое или напиши ему$/) && admin(`select count(*) from public.deals where request_id = ${q(W)}`) === '0', no);
  check('само предложение и его переписка на месте', admin(`select count(*) from public.offers where id = ${q(o1)}`) === '1');
  check('повторно снять нельзя', refused(take(B, o1, 'changed'), /^Предложение уже снято$/) && state(o1) === 'false sold 1');
  calm(); const back = run(B, `select public.gimmi_offer_price_answer(${q(o1)}, true)`); drain();
  check('«Вернуть» — снова в силе, покупателю уведомление', back.ok && state(o1) === 'true - 1' && notes(A, 'Предложение снова в силе') === 1, [back, state(o1)]);
  take(B, o1, 'changed'); run(B, `select public.gimmi_offer_price_answer(${q(o1)}, true)`); take(B, o1, 'changed'); calm(); run(B, `select public.gimmi_offer_price_answer(${q(o1)}, true)`);
  check('четвёртый раз — отказ', refused(take(B, o1, 'sold'), /^Снять одно предложение можно три раза/) && state(o1) === 'true - 3', state(o1));
  const deal = pick(A, o1);
  check('вернувшееся предложение выбирается', deal.ok, deal);
  check('после выбора снять нельзя: только отмена сделки', refused(take(B, o1, 'sold'), /^Покупатель уже выбрал тебя: отменить можно в сделке$/));
  check('другому продавцу того же желания — тоже поздно', refused(take(S2, o2, 'sold'), /^Покупатель уже выбрал продавца или закрыл желание$/) && state(o2) === 'нет');
  const T = wish(A, 'Ищу холодильник двухкамерный'); run(A, `select public.hochu_auction_start_v244(${q(T)}::uuid, 24, 500)`);
  const bid = offer(B, T, 50000);
  check('во время торгов — отказ', refused(take(B, bid, 'sold'), /^Идут торги: ставку можно отозвать только в первые 10 минут$/) && state(bid) === 'нет');
  force(`update hochu_auction_private.auctions set starts_at = clock_timestamp() - interval '1 day', ends_at = clock_timestamp() - interval '2 minutes' where request_id = ${q(T)}`);
  check('после торгов — можно', take(B, bid, 'sold').ok && state(bid) === 'false sold 1', state(bid));
}

console.log('765. Организатор занимает место на своей встрече');
{
  const act = (who, action, data) => { calm(); return run(who, `select public.gimi_meet_v101(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`); };
  const soon = h => new Date(Date.now() + h * 36e5).toISOString();
  const terms = (mid, extra = {}) => ({ id: mid, starts_at: soon(72), confirm_deadline: soon(48), address: 'ул. Ленина, 5, манеж', price: 0, ...extra });
  admin(`insert into gimi_meet_private.config (key, value) values ('rules_version', '2026-12-03') on conflict (key) do nothing`);
  const rules = admin(`select gimi_meet_private.setting('rules_version')`), yes = { join: true, adult: true, rules: true, rules_version: rules };
  const make = t => json(act(A, 'create', { title: t, format: 'football', city: 'Екатеринбург', needed: 4 })).id;
  const place = mid => admin(`select count(*) from gimi_meet_private.confirmations where meet_id = ${q(mid)} and user_id = ${q(A)} and state = 'confirmed'`);
  const chosen = mid => admin(`select chosen_proposal_id is not null from gimi_meet_private.meets where id = ${q(mid)}`);
  const m1 = make('Футбол в субботу вечером');
  check('без «мне 18» — отказ, условия не назначены', refused(act(A, 'propose', terms(m1, { ...yes, adult: false })), /^Подтверди, что тебе исполнилось 18 лет$/) && chosen(m1) === 'f' && place(m1) === '0');
  check('без правил — отказ', refused(act(A, 'propose', terms(m1, { ...yes, rules: false })), /^Прими правила участия$/) && chosen(m1) === 'f');
  check('старая редакция правил — отказ', refused(act(A, 'propose', terms(m1, { ...yes, rules_version: '2020-01-01' })), /^Правила участия обновились/) && chosen(m1) === 'f');
  const ok = act(A, 'propose', terms(m1, yes)), seen = json(ok);
  check('«я тоже иду» — место занято сразу, согласие записано', ok.ok && place(m1) === '1' && Number(seen.confirmed) === 1 && admin(`select count(*) from gimi_meet_private.consents where meet_id = ${q(m1)} and user_id = ${q(A)}`) === '1', seen);
  const m2 = make('Футбол в воскресенье утром');
  check('без отметки места нет — как раньше', act(A, 'propose', terms(m2)).ok && place(m2) === '0' && chosen(m2) === 't');
  const m3 = make('Футбол на неделе вечером'), paid = act(A, 'propose', terms(m3, { ...yes, price: 500 }));
  check('встреча с авансом: место без оплаты не занимается', place(m3) === '0', paid);
}

console.log('770, 781. Слова и неиспользуемые функции');
{
  const W = wish(A, 'Ищу кресло для чтения'), oid = offer(B, W, 20000);
  run(A, `select public.hochu_request_set_status_v220(${q(W)}, 'closed')`);
  check('закрытое желание: «Желание уже закрыто»', refused(pick(A, oid), /^Желание уже закрыто$/) && admin(`select count(*) from public.deals where request_id = ${q(W)}`) === '0');
  check('слова «заявка» в выборе продавца нет', admin(`select position('аявк' in prosrc) from pg_proc where oid = 'public.hochu_select_offer_v8'::regproc`) === '0');
  for (const f of ['gimi_select_offer_v58(uuid,numeric,text)', 'gimmi_report_hide_close_v158(uuid,text)', 'hochu_admin_suspensions_v10()'])
    check(`${f.split('(')[0]}: ни гостю, ни вошедшему`, admin(`select has_function_privilege('anon', 'public.${f}', 'execute') or has_function_privilege('authenticated', 'public.${f}', 'execute')`) === 'f');
}

console.log('784. Поиск: прежние результаты');
{
  const words = [['Горный велосипед Stels', 'велосипет'], ['Смартфон Айфон 15', 'iphone'], ['Чёрная куртка', 'черная'], ['Кофе-машина', 'кофемашина'], ['Шины R17', 'r17'], ['Шины R17', '17'], ['Диван', 'кресло'], ['Самокат', 'амокат'], ['Самокат', 'самокатт'], ['Самокат', 'сомокат'], ['Самокат', 'смкат'], ['Ремонт квартир', 'ремон квартира']];
  const bad = words.filter(([text, ask]) => { const terms = `array(select unnest(string_to_array(public.gimmi_words_v149(${q(ask)}), ' ')))`; return admin(`select public.gimmi_match_v149(${q(text)}, ${terms}) is distinct from public.gimmi_match_ready(public.gimmi_words_v149(${q(text)}), ${terms})`) !== 'f'; });
  check('новая проверка совпадения отвечает так же, как прежняя', bad.length === 0, bad);
  // Слова с одной правкой в любом месте: вставка, пропуск, замена каждой буквы.
  const same = admin(`with w as (select unnest(array['велосипед','диван','холодильник','кресло']) t), e as (
      select t, overlay(t placing 'щ' from i for 1) x from w, generate_series(1, length(t)) i union all select t, overlay(t placing '' from i for 1) from w, generate_series(1, length(t)) i
      union all select t, overlay(t placing 'щ' from i for 0) from w, generate_series(1, length(t) + 1) i union all select t, overlay(t placing 'щщ' from i for 1) from w, generate_series(1, length(t)) i)
    select count(*) || ' ' || count(*) filter (where public.gimmi_match_v149('Ищу ' || t || ' недорого', array[x])) || ' ' || count(*) filter (where public.gimmi_match_v149('Ищу ' || t || ' недорого', array[x]) is distinct from public.gimmi_match_ready(public.gimmi_words_v149('Ищу ' || t || ' недорого'), array[x])) from e`);
  check('все опечатки в одну правку находятся как раньше', / 0$/.test(same) && Number(same.split(' ')[1]) > 80, same);
  const W = wish(A, 'Ищу самокат электрический'), found = who => run(who, `select public.gimi_catalog_v138('{"terms":["самокатт"]}')->>'total'`);
  check('гость и вошедший находят желание с опечаткой', found(null).out === '1' && found(C).out === '1', [found(null), found(C)]);
  force(`update public.requests set title = 'Ищу беговую дорожку' where id = ${q(W)}`);
  check('название поменяли — поиск знает новое', found(null).out === '0');
}

console.log('791. Отзыв согласия: пауза и срок');
{
  const U = mkUser('revoker'), docs = `array['terms','rules','consent','privacy']`;
  admin(`select gimmi_v157_private.record_consents(${q(U)}, ${docs}, 'email', null)`);
  const W = wish(U, 'Ищу беспроводные наушники'), state = () => admin(`select status || ' ' || (select count(*) from gimmi_market.paused_wishes where request_id = ${q(W)}) from public.requests where id = ${q(W)}`);
  check('(посев) желание открыто', state() === 'open 0', state());
  calm(); const off = run(U, 'select public.gimmi_consent_revoke()');
  check('отозвал — желание сразу на паузе', off.ok && state() === 'closed 1', [off, state()]);
  check('гость желание не находит', run(null, `select count(*) from public.requests where id = ${q(W)} and status = 'open'`).out === '0');
  const note = admin(`select body from public.notifications where recipient_id = ${q(O)} and title = 'Отзыв согласия на обработку данных' order by created_at desc limit 1`);
  check('владельцу — уведомление с датой', /Его желания, встречи, группы и предложения на паузе\. Реши, что делать с данными, до \d\d\.\d\d\.\d{4}\./.test(note), note);
  const cases = (who, args = '') => run(who, `select public.gimmi_consent_cases(${args})`);
  check('список видит только владелец', refused(cases(M), /^Список видит только владелец$/) && refused(cases(U), /^Список видит только владелец$/));
  const row = json(cases(O)).find?.(x => x.user_id === U);
  check('в списке: 30 дней и одно желание на паузе', row && row.days === 30 && row.paused === 1 && !row.closed_at, row);
  check('снятие ограничения модератором паузу не снимает', admin(`select gimmi_market.resume_author(${q(U)}, false)`) === '0' && state() === 'closed 1', state());
  check('«решено» без пояснения — отказ', refused(cases(O, `${q(U)}, 'ок'`), /^Напиши, что решено$/) && json(cases(O)).find(x => x.user_id === U).closed_at === null);
  // Напоминания: за 7 дней один раз, после срока — каждый день.
  const remind = () => admin('select gimmi_v157_private.gimmi_consent_remind()');
  check('до срока далеко — не напоминаем', remind() === '0');
  admin(`update gimmi_v157_private.revoke_cases set decide_by = now() + interval '6 days' where user_id = ${q(U)}`);
  check('за неделю — одно напоминание, повтор молчит', remind() === '1' && remind() === '0' && notes(O, 'Отзыв согласия: нужно решение') === 1);
  admin(`update gimmi_v157_private.revoke_cases set decide_by = now() - interval '1 hour', reminded_at = now() - interval '1 day' where user_id = ${q(U)}`);
  check('срок вышел — напоминаем снова, данные на месте', remind() === '1' && notes(O, 'Отзыв согласия: нужно решение') === 2 && state() === 'closed 1');
  calm(); const again = run(U, `select public.gimmi_consent_accept_v157(${docs}, 'reconsent')`);
  check('принял снова — желание вернулось, запись закрыта', state() === 'open 0' && json(cases(O)).find(x => x.user_id === U).note === 'Согласие принято снова', [state(), again]);
  calm(); admin(`delete from gimi_launch_private.rate_windows`); run(U, 'select public.gimmi_consent_revoke()');
  const closed = cases(O, `${q(U)}, 'Данные удалены по письму'`);
  check('владелец отметил «решено»', closed.ok && !!json(closed).find(x => x.user_id === U).closed_at, closed);
  check('второй раз — «уже закрыта»', refused(cases(O, `${q(U)}, 'Ещё раз решено'`), /^Эта запись уже закрыта$/));
  calm(); run(U, 'select public.gimmi_consent_revoke()');
  check('повторное нажатие «Отозвать» закрытую запись не открывает', !!json(cases(O)).find(x => x.user_id === U).closed_at);
  const old = mkUser('old'), OW = wish(old, 'Ищу настольную лампу');
  check('аккаунт без записи согласия не затронут', admin(`select gimmi_v157_private.gimmi_consent_off(${q(old)})`) === 'f' && admin(`select status from public.requests where id = ${q(OW)}`) === 'open');
  admin(`delete from auth.users where id = ${q(U)}`);
  check('аккаунт удалён — записи о нём нет', admin(`select count(*) from gimmi_v157_private.revoke_cases where user_id = ${q(U)}`) === '0');
}

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
process.exit(failed ? 1 : 0);
