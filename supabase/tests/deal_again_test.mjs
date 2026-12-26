// Новый аудит, п. 450: сделка сорвалась — покупатель возвращается к остальным предложениям.
//   STAND_DB=<стенд> node supabase/tests/deal_again_test.mjs
import { q, admin, run, mkUser, tally, refused, json, force, drain, elder, wish, offer, pick, pickSql, dealOf, space, growth, view, step, stage, deal, together } from './deal_lib.mjs';
const { check, done } = tally('deal_again');
const A = mkUser('buyer'), S1 = mkUser('seller1'), S2 = mkUser('seller2'), S3 = mkUser('seller3'), X = mkUser('outsider');
elder(A, S1, S2, S3, X);
const status = (uid, w, s) => run(uid, `select public.hochu_request_set_status_v220(${q(w)}, ${q(s)})`);
const req = w => admin(`select status from public.requests where id = ${q(w)}`);
const asked = (uid, w) => admin(`select count(*) from public.notifications where recipient_id = ${q(uid)} and request_id = ${q(w)} and title = 'Покупатель снова выбирает'`);
const answer = (uid, o, ok) => run(uid, `select public.gimmi_offer_price_answer(${q(o)}, ${ok})`);
const deals = w => admin(`select string_agg(status, ',' order by selected_at) from public.deals where request_id = ${q(w)}`);

console.log('1. Три предложения: выбрали первое, продавец отменил, выбрали второе');
const W = wish(A, 'Ищу кофемашину с капучинатором'), O1 = offer(S1, W, 45000), O2 = offer(S2, W, 47000), O3 = offer(S3, W, 49000);
check('(посев) первый продавец выбран', pick(A, O1).ok); drain();
const D1 = dealOf(O1);
let r = status(A, W, 'open');
check('пока сделка идёт, желание открыть нельзя', refused(r, 'Нельзя изменить статус заявки со сделкой') && req(W) === 'closed', r);
check('покупателю в идущей сделке «другой продавец» не предлагается', view(A, D1).again === null, view(A, D1));
r = step(S1, D1, 'cancel', { reason: 'Кофемашину уже продали' });
check('продавец отменил сделку', r.ok && stage(D1) === 'cancelled:cancelled', r);
let v = view(A, D1);
check('покупателю: желание закрыто, есть ещё 2 предложения, выбрать можно', v.again?.open === false && v.again.others === 2 && v.again.why === null, v.again);
check('продавцу этих данных не отдаём', view(S1, D1).again === null);
r = status(X, W, 'open');
check('чужое желание не открыть', refused(r, 'Можно изменить только свою заявку') && req(W) === 'closed', r);
r = status(A, W, 'open'); drain();
check('покупатель открыл желание снова', r.ok && req(W) === 'open', r);
check('условия прежние: название, бюджет, предложения', admin(`select r.title || ':' || r.budget::int || ':' || (select count(*) from public.offers o where o.request_id = r.id) from public.requests r where r.id = ${q(W)}`) === 'Ищу кофемашину с капучинатором:60000:3');
check('желание не просрочено: срок отсчитан заново', admin(`select expires_at > now() + interval '20 days' from public.requests where id = ${q(W)}`) === 't');
check('второму и третьему продавцу — по одному вопросу о цене', asked(S2, W) === '1' && asked(S3, W) === '1', [asked(S2, W), asked(S3, W)]);
check('продавцу сорванной сделки вопроса нет', asked(S1, W) === '0');
check('в вопросе — цена продавца', /Твоя цена 47 000 ₽ ещё в силе\?/.test(admin(`select body from public.notifications where recipient_id = ${q(S2)} and title = 'Покупатель снова выбирает'`)), admin(`select body from public.notifications where recipient_id = ${q(S2)} and title = 'Покупатель снова выбирает'`));
status(A, W, 'closed'); status(A, W, 'open'); drain();
check('закрыл и открыл ещё раз — второй раз не спрашиваем', asked(S2, W) === '1' && asked(S3, W) === '1');

console.log('2. Ответы продавцов');
r = answer(X, O2, true);
check('чужой не ответит за продавца', refused(r, 'Предложение недоступно'), r);
r = answer(S1, O1, true);
check('кого не спрашивали, тот не отвечает', refused(r, 'Покупатель не спрашивал о цене'), r);
r = run(S2, `select public.gimmi_offer_price_answer(${q(O2)}, null)`);
check('пустой ответ отклоняется', refused(r, 'Ответь: цена в силе или уже нет') && admin(`select answer is null from gimmi_market.price_asks where offer_id = ${q(O2)}`) === 't', r);
check('третий ответил «уже нет»', answer(S3, O3, false).ok);
r = pick(A, O3);
check('выбрать его нельзя', refused(r, 'Продавец ответил, что предложение уже не в силе. Выбери другое или напиши ему') && deals(W) === 'cancelled' && req(W) === 'open', r);
check('в проверке перед выбором — та же причина', json(run(A, `select public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(O3)}))`)).blockers?.some(b => b.code === 'gone' && /уже не в силе/.test(b.text)));
r = pick(A, O1);
check('продавца сорванной сделки второй раз не выбрать', refused(r, 'Сделка с этим продавцом уже отменена. Выбери другое предложение') && deals(W) === 'cancelled', r);
force(`update public.offers set valid_until = now() - interval '1 hour' where id = ${q(O2)}`);
r = answer(S2, O2, true);
check('второй ответил «да»: просроченная цена продлена на неделю', r.ok && admin(`select valid_until between now() + interval '6 days' and now() + interval '8 days' from hochu_trade_private.renewals where offer_id = ${q(O2)}`) === 't', r);
const meta = json(run(A, `select public.hochu_trade_v55('meta', jsonb_build_object('ids', jsonb_build_array(${q(O2)}, ${q(O3)}, ${q(O1)})))`));
const said = o => meta.find?.(m => m.id === o)?.again?.answer;
check('покупатель видит ответы рядом с ценами', said(O2) === true && said(O3) === false && said(O1) === undefined, meta);
check('у предложения сорванной сделки нет своего шага в «Моих делах»', (() => { const s = json(run(A, 'select public.gimi_states_v121()')); return s.offers.length === 2 && !s.offers.some(x => x.offer_id === O1); })());

console.log('3. Два выбора одновременно — проходит один');
check('третий передумал: цена снова в силе', answer(S3, O3, true).ok);
const both = await together([A, pickSql(O2)], [A, pickSql(O3)]);
check('одна сделка, второй выбор отклонён', both.filter(x => x.ok).length === 1 && admin(`select count(*) from public.deals where request_id = ${q(W)} and status <> 'cancelled'`) === '1', both);
check('прежняя сделка в истории: этап, причина, событие', deals(W) === 'cancelled,selected' && stage(D1) === 'cancelled:cancelled' && admin(`select cancel_reason from hochu_workspace_private.flow where deal_id = ${q(D1)}`) === 'Кофемашину уже продали', deals(W));
drain();
const win = admin(`select offer_id from public.deals where request_id = ${q(W)} and status = 'selected'`), D2 = dealOf(win), lost = win === O2 ? S3 : S2, chosen = win === O2 ? S2 : S3;
const lostN = uid => admin(`select count(*) from public.notifications where recipient_id = ${q(uid)} and title = 'Покупатель выбрал другое предложение' and created_at >= (select selected_at from public.deals where id = ${q(D2)})`);
check('проигравшему — новое уведомление, выбранному и продавцу сорванной сделки — нет', lostN(lost) === '1' && lostN(chosen) === '0' && lostN(S1) === '0', [lostN(lost), lostN(chosen), lostN(S1)]);
r = answer(lost, win === O2 ? O3 : O2, true);
check('после выбора отвечать о цене поздно', refused(r, 'Покупатель уже выбрал продавца или закрыл желание'), r);
r = run(A, `select public.hochu_review_seller_v8(${q(D1)}, 2, 'Отменил без предупреждения')`);
check('отзыв о сорванной сделке можно оставить и после выбора другого', r.ok && admin(`select count(*) from public.seller_reviews where deal_id = ${q(D1)}`) === '1', r);
const arch = json(growth(A, 'archive', { role: 'buyer', status: 'archive', offset: 0, search: '' }));
check('сорванная сделка — в архиве, новая — в работе', arch.items?.some(x => x.id === D1) && json(growth(A, 'archive', { role: 'buyer', status: 'selected', offset: 0, search: '' })).items?.some(x => x.id === D2), arch);

console.log('4. Когда открывать нельзя');
{
  const x = deal(A, S1, 'Ищу тостер на две порции', { to: 'shipped' });
  offer(S2, x.w, 5000);
  growth(A, 'case_open', { deal_id: x.d, reason: 'Тостер пришёл с трещиной на корпусе' });
  force(`update public.deals set status = 'cancelled' where id = ${q(x.d)}; update hochu_workspace_private.flow set stage = 'cancelled' where deal_id = ${q(x.d)}`);
  r = status(A, x.w, 'open');
  check('по отменённой сделке идёт спор — отказ, желание закрыто', refused(r, 'По отменённой сделке идёт спор. Выбрать другого продавца можно, когда он закрыт') && req(x.w) === 'closed', r);
  check('и причина видна в окне сделки', /идёт спор/.test(view(A, x.d).again?.why || ''), view(A, x.d).again);
  growth(A, 'case_withdraw', { case_id: admin(`select id from hochu_growth_private.cases where deal_id = ${q(x.d)}`) });
  check('спор закрыт — желание открывается', status(A, x.w, 'open').ok && req(x.w) === 'open');
  const y = deal(A, S1, 'Ищу чайник электрический', { to: 'shipped' });
  force(`insert into hochu_workspace_private.events (deal_id, actor_id, stage) values (${q(y.d)}, ${q(A)}, 'received'); update public.deals set status = 'cancelled' where id = ${q(y.d)}; update hochu_workspace_private.flow set stage = 'cancelled' where deal_id = ${q(y.d)}`);
  r = status(A, y.w, 'open');
  check('товар уже получен — отказ', refused(r, 'Товар по этой сделке уже получен. Для новой покупки создай новое желание') && req(y.w) === 'closed', r);
}

console.log('5. Снова открытое желание работает как обычное');
{
  const x = deal(A, S1, 'Ищу настольную лампу'); step(A, x.d, 'cancel', { reason: 'Не договорились о доставке' });
  check('покупатель отменил сам и открыл желание', status(A, x.w, 'open').ok);
  check('новый продавец может предложить', !!offer(S2, x.w, 1500));
  r = run(A, `select public.hochu_request_renew_v248(${q(x.w)}, 30, (select revision from public.requests where id = ${q(x.w)}))`);
  check('срок продлевается', r.ok, r);
  force(`update public.requests set expires_at = now() - interval '1 minute' where id = ${q(x.w)}`);
  admin(`select hochu_lifetime_private.expire_due(array[${q(x.w)}]::uuid[])`);
  check('просроченное желание закрывается по сроку, хотя старая сделка есть', req(x.w) === 'closed' && admin(`select expired_at is not null from public.requests where id = ${q(x.w)}`) === 't');
}
check('на желание — одна действующая сделка (сторож базы)', (() => { try { force(`insert into public.deals (request_id, offer_id, buyer_id, seller_id) values (${q(W)}, ${q(win === O2 ? O3 : O2)}, ${q(A)}, ${q(lost)})`); return false; } catch (e) { return /deals_live_request_key/.test(String(e.stderr || e)); } })());
done();
