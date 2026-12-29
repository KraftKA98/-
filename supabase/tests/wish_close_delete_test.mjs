// Новый аудит, пп. 464, 474, 514: закрытие и удаление желания (миграции 20270124010100, 20270124010200).
//   п. 474 · закрыл желание без выбора — ответившим продавцам по одному уведомлению (шаг очереди requests.closed);
//            «Удалить желание» — функция gimmi_wish_delete: что сотрётся, когда нельзя, служебные отметки магазинов.
//   п. 514 · после «Нашёл вне ГИММИ» — два ответа «где нашёл» и «что решило»; хранятся только варианты из списка.
//   п. 464 · желание закрылось по сроку, автор отвечает «уже купил» — закрытие становится его решением.
// На каждый новый отказ: запрещённое действие, точный текст, сверка, что в базе ничего не изменилось, и то же действие
// без нарушения (образец — deal_rules_v164_test.mjs).
//   STAND_DB=<стенд> node supabase/tests/wish_close_delete_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
const id = r => r.out?.split('\n')[0];
const made = r => { if (!r.ok) throw Error('посев не прошёл: ' + r.err); return id(r); };
const json = r => { try { return JSON.parse(r.out); } catch { return r; } };
// Только стенд: защита от всплесков не должна мешать посеву.
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
const drain = () => admin('select gimmi_outbox.drain()');

const A = mkUser('buyer'), B = mkUser('seller'), S2 = mkUser('seller2'), H = mkUser('hidden'), X = mkUser('blocked'), C = mkUser('outsider'), M = mkUser('moderator'), O = mkUser('owner');
admin(`insert into public.hochu_admins (user_id) values (${q(M)})`);
const wish = (owner, title) => { calm(); return made(run(owner, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(owner)},${q(title)},'Доставка до двери','Диваны и кресла','Екатеринбург',60000) returning id`)); };
const offer = (seller, rid, price = 55000) => { calm(); return id(run(seller, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(seller)},${price},'Есть в наличии, привезу') returning id`)); };
const close = (uid, rid, reason = null, comment = null, where = null, why = null) => { calm(); return run(uid, `select public.gimi_request_close_v117(${q(rid)}::uuid, ${reason === null ? 'null' : q(reason)}, ${comment === null ? 'null' : q(comment)}, ${where === null ? 'null' : q(where)}, ${why === null ? 'null' : q(why)})`); };
const row = rid => JSON.parse(admin(`select coalesce((select jsonb_build_object('status', status, 'expired', expired_at is not null, 'hidden', is_hidden) from public.requests where id = ${q(rid)}), 'null')`));
const closures = rid => JSON.parse(admin(`select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'reason', reason, 'comment', comment, 'where', found_where, 'why', found_why, 'reopened', reopened_at is not null) order by closed_at, id), '[]') from gimi_v117_private.closures where request_id = ${q(rid)}`));
const notes = (uid, like) => JSON.parse(admin(`select coalesce(jsonb_agg(jsonb_build_object('title', title, 'body', body, 'offer', offer_id, 'request', request_id) order by created_at), '[]') from public.notifications where recipient_id = ${q(uid)} and title like ${q(like)}`));
const hideOffer = (oid, seller) => admin(`insert into gimmi_v151_safety.queue (kind, offer_id, user_id, status) values ('offer', ${q(oid)}, ${q(seller)}, 'pending') on conflict do nothing`);
const state = rid => admin(`select (select count(*) from public.requests where id = ${q(rid)}) || '/' || (select count(*) from public.offers where request_id = ${q(rid)}) || '/' || (select count(*) from public.messages m join public.offers o on o.id = m.offer_id where o.request_id = ${q(rid)})`);
const kindOk = admin(`select string_agg(distinct kind, ',') from gimmi_v151_safety.queue`) ?? '';

console.log('1. п. 474: закрыл желание — ответившим продавцам по одному уведомлению');
{
  const W = wish(A, 'Ищу угловой диван серый'), oB = offer(B, W), oS = offer(S2, W, 54000), oH = offer(H, W, 53000), oX = offer(X, W, 52000);
  hideOffer(oH, H);
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(X)}, 'тест: заблокирован площадкой')`);
  check('(посев) четыре предложения, одно скрыто проверкой, один продавец заблокирован', [oB, oS, oH, oX].every(x => /^[0-9a-f-]{36}$/.test(x || '')) && admin(`select public.gimmi_offer_visible_v151(${q(oH)})`) === 'f', [oB, oS, oH, oX, kindOk]);
  drain();
  const before = notes(B, 'Желание закрыто%').length;
  const r = json(close(A, W, 'found_elsewhere', null, 'marketplace', 'price'));
  check('закрытие прошло, уведомления ещё не разосланы — их шлёт очередь, а не сама запись', r.closed_now === true && notes(B, 'Желание закрыто%').length === before && admin(`select count(*) from gimmi_ops_v151.jobs where kind = 'outbox:requests' and payload->>'op' = 'CLOSE' and payload->>'id' = ${q(W)} and status = 'pending'`) === '1', r);
  drain();
  const nB = notes(B, 'Желание закрыто%'), nS = notes(S2, 'Желание закрыто%');
  check('каждому ответившему — одно уведомление «Желание закрыто: покупатель нашёл в другом месте»', nB.length === 1 && nS.length === 1 && nB[0].title === 'Желание закрыто: покупатель нашёл в другом месте' && nB[0].offer === oB && nB[0].request === W && nS[0].offer === oS, [nB, nS]);
  check('в тексте — название желания и ничего личного (ни ответов «где нашёл», ни цены)', /«Ищу угловой диван серый»/.test(nB[0].body) && !/маркетплейс|marketplace|price|цен/i.test(nB[0].title + nB[0].body), nB[0]);
  check('продавцу со скрытым предложением и заблокированному уведомление не приходит', notes(H, 'Желание закрыто%').length === 0 && notes(X, 'Желание закрыто%').length === 0, [notes(H, '%'), notes(X, '%')]);
  check('самому покупателю уведомление не приходит', notes(A, 'Желание закрыто%').length === 0);
  // Повтор запроса и повтор обработки не дублируют.
  close(A, W, 'found_elsewhere', null, 'marketplace', 'price'); drain(); drain();
  check('повтор закрытия и повтор обработки второго уведомления не создают', notes(B, 'Желание закрыто%').length === 1 && notes(S2, 'Желание закрыто%').length === 1);
  run(A, `select public.hochu_request_set_status_v220(${q(W)}::uuid, 'open')`);
  close(A, W, 'changed_mind'); drain();
  check('открыл и закрыл снова в те же сутки — продавцов не засыпаем', row(W).status === 'closed' && notes(B, 'Желание закрыто%').length === 1, notes(B, 'Желание закрыто%'));

  const W2 = wish(A, 'Ищу кресло для чтения'), o2 = offer(B, W2, 20000);
  const r2 = json(close(A, W2, 'other', 'Подарили родственники, спасибо Марине'));
  drain();
  const n2 = notes(B, 'Желание закрыто%').filter(n => n.request === W2);
  check('причина «Другое»: заголовок без причины, комментарий покупателя продавцу не показан', r2.reason === 'other' && n2.length === 1 && n2[0].title === 'Желание закрыто' && !/Марин|родственник/i.test(n2[0].body) && n2[0].offer === o2, n2);

  const W3 = wish(A, 'Ищу торшер напольный'); offer(B, W3, 7000);
  close(A, W3);
  run(A, `select public.hochu_request_set_status_v220(${q(W3)}::uuid, 'open')`);
  drain();
  check('желание открыли снова раньше, чем дошла очередь, — уведомления нет', row(W3).status === 'open' && notes(B, 'Желание закрыто%').filter(n => n.request === W3).length === 0);

  const W4 = wish(A, 'Ищу письменный стол белый'), o4 = offer(B, W4, 15000); offer(S2, W4, 16000);
  const sel = run(A, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(o4)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(o4)}))->'version'))`);
  const r4 = json(close(A, W4, 'bought_here')); drain();
  check('выбран продавец: это не «закрыто без выбора» — уведомления «Желание закрыто» нет', sel.ok && r4.closed_now === false && notes(S2, 'Желание закрыто%').filter(n => n.request === W4).length === 0 && notes(B, 'Желание закрыто%').filter(n => n.request === W4).length === 0, [sel, r4]);

  // Выложенный сайт зовёт функцию по-старому: три именованных параметра.
  const W5 = wish(A, 'Ищу настольную лампу'); calm();
  const old = json(run(A, `select public.gimi_request_close_v117(p_request_id => ${q(W5)}::uuid, p_reason => 'changed_mind', p_comment => null)`));
  check('прежний вызов с тремя параметрами работает и отвечает как раньше', old.closed === true && old.closed_now === true && old.kind === 'self' && old.reason === 'changed_mind' && old.reason_saved === true && old.deal_id === null, old);
  check('функция одна — прежней сигнатуры рядом нет', admin(`select count(*) from pg_proc where proname = 'gimi_request_close_v117'`) === '1');
  check('шаг очереди описан в gimmi_outbox.steps, нового триггера на желаниях нет', admin(`select gimmi_outbox.steps('requests', 'CLOSE')::text`) === '{requests.closed}' && admin(`select count(*) from pg_trigger where tgrelid = 'public.requests'::regclass and not tgisinternal and tgname ~ 'close|closed' and tgname <> 'zz_close_outcome_v117'`) === '0');
}

console.log('2. п. 514: «Где нашёл?» и «Что решило?»');
{
  const A = mkUser('buyer2');
  const W = wish(A, 'Ищу велосипед горный');
  const bad = close(A, W, 'found_elsewhere', null, 'на рынке у дома', 'price');
  check('ответ не из списка отклоняется — «Неизвестный ответ о покупке»', refused(bad, /^Неизвестный ответ о покупке$/) && row(W).status === 'open' && closures(W).length === 0, [bad, row(W), closures(W)]);
  const bad2 = close(A, W, 'found_elsewhere', null, 'shop', 'дёшево, 3500 рублей');
  check('свой текст и цена во втором ответе тоже отклоняются, желание не закрыто', refused(bad2, /^Неизвестный ответ о покупке$/) && row(W).status === 'open' && closures(W).length === 0, bad2);
  const ok = json(close(A, W, 'found_elsewhere', null, 'shop', 'see'));
  check('то же закрытие с ответами из списка проходит, оба ответа сохранены', ok.closed_now === true && ok.found_where === 'shop' && ok.found_why === 'see' && closures(W)[0].where === 'shop' && closures(W)[0].why === 'see' && closures(W)[0].reason === 'found_elsewhere', [ok, closures(W)]);
  const out = json(run(A, `select public.gimi_request_outcomes_v117(${q(W)}::uuid)`));
  check('автор видит свои ответы в итогах желания', out.items?.[0]?.found_where === 'shop' && out.items[0].found_why === 'see', out);
  const part = json(close(A, W, 'found_elsewhere', null, null, 'faster'));
  check('можно ответить только на один вопрос', part.found_where === null && part.found_why === 'faster' && closures(W)[0].where === null && closures(W)[0].why === 'faster', part);
  const other = json(close(A, W, 'changed_mind', null, 'ads', 'price'));
  check('с другой причиной ответы не хранятся (и прежние стираются)', other.reason === 'changed_mind' && closures(W)[0].where === null && closures(W)[0].why === null, [other, closures(W)]);

  const W2 = wish(A, 'Ищу палатку трёхместную');
  const skip = json(close(A, W2, 'found_elsewhere'));
  check('оба вопроса можно пропустить', skip.reason === 'found_elsewhere' && skip.found_where === null && skip.found_why === null && closures(W2)[0].reason === 'found_elsewhere', skip);
  json(close(A, W2, 'found_elsewhere', null, 'friends', 'no_answer'));
  check('ответить можно и позже', closures(W2)[0].where === 'friends' && closures(W2)[0].why === 'no_answer', closures(W2));
  check('ответ с другой причиной запрещает и сама таблица', (() => { try { admin(`update gimi_v117_private.closures set reason = 'other' where request_id = ${q(W2)}`); return false; } catch (e) { return /closures_found_reason_check/.test(String(e.stderr || e)); } })());

  admin(`insert into public.hochu_owners (user_id) values (${q(O)}) on conflict do nothing`);
  const base = JSON.parse(admin(`select jsonb_build_object('asked', count(*) filter (where kind = 'self' and reason = 'found_elsewhere'), 'answered', count(*) filter (where found_where is not null or found_why is not null), 'friends', count(*) filter (where found_where = 'friends'), 'no_answer', count(*) filter (where found_why = 'no_answer')) from gimi_v117_private.closures`));
  const stats = json(run(O, `select public.gimi_owner_close_stats_v117(null, null)`));
  check('владелец площадки видит счётчики: спросили, ответили, где и почему', stats.found?.asked === base.asked && stats.found.answered === base.answered && stats.found.answered >= 1 && stats.found.where.friends === base.friends && stats.found.why.no_answer === base.no_answer && stats.reasons.found_elsewhere >= 1 && stats.kinds.self >= 1, [stats.found, base]);
  check('посторонний сводку не видит', refused(run(C, `select public.gimi_owner_close_stats_v117(null, null)`), /Доступно только владельцу площадки/));

  // Данные человека: попадают в «Скачать мои данные» и стираются вместе с желанием и аккаунтом.
  check('строка итога с ответами входит в «Скачать мои данные» (прочие записи по buyer_id)', admin(`select count(*) from gimi_v144_private.other_columns() where s = 'gimi_v117_private' and t = 'closures' and col = 'buyer_id'`) === '1' && admin(`select (to_jsonb(c) ? 'found_where')::text from gimi_v117_private.closures c limit 1`) === 'true');
  check('проверка удаления данных вместе с аккаунтом пуста', admin('select count(*) from gimmi_core.deletion_gaps()') === '0', admin('select * from gimmi_core.deletion_gaps()'));
  const U = mkUser('leaver'), WU = wish(U, 'Ищу коляску прогулочную');
  json(close(U, WU, 'found_elsewhere', null, 'ads', 'price'));
  admin(`delete from public.requests where id = ${q(WU)}`);
  check('желание удалено — ответы стёрты, остался только безымянный факт закрытия', closures(WU).length === 1 && closures(WU)[0].where === null && closures(WU)[0].why === null && closures(WU)[0].reason === 'found_elsewhere', closures(WU));
  const U2 = mkUser('leaver2'), WU2 = wish(U2, 'Ищу самокат детский');
  json(close(U2, WU2, 'found_elsewhere', null, 'marketplace', 'faster'));
  const gone = (() => { try { admin(`delete from auth.users where id = ${q(U2)}`); return true; } catch (e) { return String(e.stderr || e); } })();
  check('аккаунт удалён — ответов и ссылки на человека не осталось', gone === true && closures(WU2).every(c => c.where === null && c.why === null) && admin(`select count(*) from gimi_v117_private.closures where buyer_id = ${q(U2)}`) === '0', [gone, closures(WU2)]);
}

console.log('3. п. 464: срок вышел, автор отвечает «уже купил»');
{
  const A = mkUser('buyer3');
  const expire = rid => { force(`update public.requests set expires_at = now() - interval '1 minute' where id = ${q(rid)}`); admin(`select hochu_lifetime_private.expire_due(array[${q(rid)}::uuid], clock_timestamp(), 10)`); };
  const W = wish(A, 'Ищу санки-коляску'), o = offer(B, W, 4200);
  expire(W);
  check('(посев) желание закрылось по сроку: итог «истёк срок», причины нет', row(W).status === 'closed' && row(W).expired === true && closures(W).length === 1 && closures(W)[0].kind === 'expired', [row(W), closures(W)]);
  const foreign = close(C, W, 'found_elsewhere');
  check('посторонний истёкшее желание закрыть не может — «Желание не найдено»', refused(foreign, /^Желание не найдено$/) && row(W).expired === true && closures(W)[0].kind === 'expired', foreign);
  const r = json(close(A, W, 'found_elsewhere', null, 'marketplace', null));
  check('автор отвечает «уже купил»: закрытие становится его решением, причина и ответ сохранены', r.kind === 'self' && r.reason_saved === true && r.closed_now === false && row(W).status === 'closed' && row(W).expired === false && closures(W).length === 1 && closures(W)[0].kind === 'self' && closures(W)[0].reason === 'found_elsewhere' && closures(W)[0].where === 'marketplace', [r, row(W), closures(W)]);
  drain();
  check('ответивший продавец узнаёт, что желание закрыто', notes(B, 'Желание закрыто%').filter(n => n.request === W && n.offer === o).length === 1, notes(B, 'Желание закрыто%'));
  const renew = run(A, `select (public.hochu_request_renew_v248(${q(W)}::uuid, 30, (select revision from public.requests where id = ${q(W)}))).id`);
  check('после этого продлить нельзя — желание закрыто владельцем', refused(renew, /Желание закрыто владельцем/), renew);
  const reopen = run(A, `select public.hochu_request_set_status_v220(${q(W)}::uuid, 'open')`);
  check('но его можно открыть снова, срок считается заново', reopen.ok && row(W).status === 'open' && admin(`select (expires_at > now() + interval '6 days')::text from public.requests where id = ${q(W)}`) === 'true' && closures(W)[0].reopened === true, [reopen, row(W)]);

  const W2 = wish(A, 'Ищу коньки хоккейные');
  expire(W2);
  const none = json(close(A, W2));
  check('«уже купил» без причины: закрыто автором, причина не указана', none.kind === 'self' && none.reason === null && row(W2).expired === false && closures(W2)[0].kind === 'self', [none, closures(W2)]);

  const W3 = wish(A, 'Ищу лыжи беговые');
  expire(W3);
  const yes = run(A, `select (public.hochu_request_renew_v248(${q(W3)}::uuid, 30, (select revision from public.requests where id = ${q(W3)}))).status`);
  check('«да, ищу»: истёкшее желание продлевается прежней функцией и снова открыто', yes.ok && yes.out === 'open' && row(W3).status === 'open' && row(W3).expired === false, yes);

  const W4 = wish(A, 'Ищу сноуборд');
  expire(W4);
  force(`update public.requests set is_hidden = true where id = ${q(W4)}`);
  const hid = json(close(A, W4, 'found_elsewhere'));
  check('скрытое модератором истёкшее желание автор так не закрывает — итог остаётся «истёк срок»', hid.kind === 'expired' && hid.reason_saved === false && row(W4).expired === true && closures(W4)[0].kind === 'expired', [hid, closures(W4)]);
}

console.log('4. п. 474: «Удалить желание» (gimmi_wish_delete)');
{
  const A = mkUser('buyer4');
  const del = (uid, rid, confirm = true) => { calm(); return run(uid, `select public.gimmi_wish_delete(${q(rid)}::uuid${confirm ? ', true' : ''})`); };
  const shop = admin(`insert into hochu_growth_private.shops (owner_id, name, url) values (${q(S2)}, 'Тестовый магазин', 'https://shop.example.test') returning id`);
  const W = wish(A, 'Ищу комод с ящиками'), oB = offer(B, W, 9000), oS = offer(S2, W, 9500), oH = offer(H, W, 9900);
  const PHOTO = A + '/komod-1.jpg';
  force(`update public.requests set image_paths = array[${q(PHOTO)}] where id = ${q(W)}`); // мимо проверки файла в хранилище
  hideOffer(oH, H);
  calm(); run(A, `insert into public.messages (offer_id, sender_id, body) values (${q(oB)}, ${q(A)}, 'Здравствуйте, комод ещё есть?')`);
  admin(`insert into hochu_social_private.monitor_seen (shop_id, request_id) values (${q(shop)}, ${q(W)});
         insert into hochu_social_private.tasks (shop_id, request_id, assignee_id, note) values (${q(shop)}, ${q(W)}, ${q(S2)}, 'перезвонить');
         insert into hochu_social_private.lead_access (shop_id, request_id) values (${q(shop)}, ${q(W)});
         insert into hochu_social_private.ai_usage (user_id, shop_id, request_id) values (${q(S2)}, ${q(shop)}, ${q(W)})`);
  const marks = () => admin(`select (select count(*) from hochu_social_private.monitor_seen where request_id = ${q(W)}) + (select count(*) from hochu_social_private.tasks where request_id = ${q(W)}) + (select count(*) from hochu_social_private.lead_access where request_id = ${q(W)}) + (select count(*) from hochu_social_private.ai_usage where request_id = ${q(W)})`);
  const s0 = state(W);
  check('(посев) желание с фото, тремя предложениями, перепиской и четырьмя служебными отметками магазина', /^1\/3\/[1-9]/.test(s0) && marks() === '4', [s0, marks()]);
  const direct = run(A, `delete from public.requests where id = ${q(W)}`);
  check('прямое удаление по-прежнему упирается в отметки магазина — поэтому нужна функция', refused(direct, /violates foreign key constraint/) && state(W) === s0, direct);

  const ask = json(del(A, W, false));
  check('без подтверждения функция ничего не стирает и отвечает, что сотрётся', ask.can === true && ask.why === null && ask.offers === 3 && ask.messages >= 1 && ask.photos === 1 && state(W) === s0 && marks() === '4', ask);
  const foreign = del(C, W), guest = del(null, W);
  check('посторонний удалить не может — «Желание не найдено»; гость — нет доступа', refused(foreign, /^Желание не найдено$/) && refused(guest, /permission denied|Войди в аккаунт/) && state(W) === s0, [foreign, guest]);

  // Жалоба на рассмотрении.
  admin(`insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (${q(C)}, 'request', ${q(W)}, 'spam')`);
  const rep = del(A, W), repAsk = json(del(A, W, false));
  check('отказ: жалоба ещё не разобрана — точный текст, ничего не стёрто', refused(rep, /^На желание подана жалоба — пока её не разберут, удалить нельзя\. Желание можно закрыть$/) && state(W) === s0 && marks() === '4' && repAsk.can === false && /жалоба/.test(repAsk.why), [rep, repAsk]);
  admin(`update public.hochu_reports set status = 'dismissed', reviewed_at = now() where target_id = ${q(W)}`);

  // Реклама магазина, привязанная к предложению.
  const camp = admin(`insert into hochu_social_private.campaigns (shop_id, offer_id, title, body, advertiser, inn, erid, ends_at) values (${q(shop)}, ${q(oS)}, 'Комоды со скидкой', 'Комоды из массива в наличии', 'ООО Тестовый магазин', '6671000000', 'erid-test-12345', now() + interval '7 days') returning id`);
  const ad = del(A, W);
  check('отказ: к предложению привязана реклама магазина — точный текст, ничего не стёрто', refused(ad, /^К предложению по этому желанию привязана реклама магазина — удалить нельзя\. Желание можно закрыть$/) && state(W) === s0 && marks() === '4', ad);
  admin(`delete from hochu_social_private.campaigns where id = ${q(camp)}`);

  drain();
  const trash0 = admin(`select count(*) from gimmi_ops_v151.file_trash where path = ${q(PHOTO)}`);
  const ok = json(del(A, W));
  check('то же удаление без помех проходит: желание, предложения и переписка стёрты', ok.deleted === true && ok.offers === 3 && state(W) === '0/0/0', [ok, state(W)]);
  check('служебные отметки магазина убраны, фото отправлено в корзину хранилища', marks() === '0' && trash0 === '0' && admin(`select count(*) from gimmi_ops_v151.file_trash where bucket = 'hochu-request-images' and path = ${q(PHOTO)}`) === '1');
  const nB = notes(B, 'Желание удалено'), nS = notes(S2, 'Желание удалено');
  check('ответившим продавцам — по одному уведомлению «Желание удалено», скрытому предложению — нет', nB.length === 1 && nS.length === 1 && /«Ищу комод с ящиками»/.test(nB[0].body) && notes(H, 'Желание удалено').length === 0, [nB, nS, notes(H, 'Желание удалено')]);
  check('удалённое открытым желание учтено в итогах как «удалено»', closures(W).some(c => c.kind === 'deleted'), closures(W));
  check('повторное удаление — «Желание не найдено»', refused(del(A, W), /^Желание не найдено$/));

  // Сделка и торги: тексты совпадают со сторожем a_wish_delete_guard (п. 556).
  const WD = wish(A, 'Ищу шкаф-купе'), oD = offer(B, WD, 30000);
  const sel = run(A, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(oD)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(oD)}))->'version'))`);
  const sD = state(WD), dealAsk = json(del(A, WD, false)), deal = del(A, WD);
  check('отказ: желание со сделкой удалить нельзя — точный текст, сделка и предложение на месте', sel.ok && refused(deal, /^Желание со сделкой удалить нельзя — его можно закрыть$/) && state(WD) === sD && admin(`select count(*) from public.deals where request_id = ${q(WD)}`) === '1' && dealAsk.can === false && dealAsk.why === 'Желание со сделкой удалить нельзя — его можно закрыть', [sel, deal, dealAsk]);
  // 164.3.99: сделку отменили, желание снова открыто. Закрытие без нового выбора — снова «закрыто без выбора продавца»:
  // ответившим приходит уведомление (действующей сделки нет), а удалить такое желание по-прежнему нельзя — сделка в истории.
  force(`update public.deals set status = 'cancelled' where request_id = ${q(WD)}; update hochu_workspace_private.flow set stage = 'cancelled' where deal_id in (select id from public.deals where request_id = ${q(WD)})`);
  const reopened = run(A, `select public.hochu_request_set_status_v220(${q(WD)}, 'open')`), oD2 = offer(S2, WD, 31000);
  const againClose = json(close(A, WD, 'changed_mind')); drain();
  const nD = notes(S2, 'Желание закрыто%').filter(n => n.request === WD);
  check('после отменённой сделки желание снова открыли и закрыли без выбора — ответившему приходит «Желание закрыто», продавцу сорванной сделки — нет', reopened.ok && !!oD2 && againClose.closed_now === true && nD.length === 1 && nD[0].offer === oD2 && !notes(B, 'Желание закрыто%').some(n => n.request === WD), [reopened, againClose, nD]);
  check('отказ: желание с отменённой сделкой тоже не удаляется — тот же текст', refused(del(A, WD), /^Желание со сделкой удалить нельзя — его можно закрыть$/) && state(WD).startsWith('1/2/'), state(WD));
  const WA = wish(A, 'Ищу холодильник двухкамерный');
  const started = run(A, `select public.hochu_auction_start_v244(${q(WA)}::uuid, 24, 500)`);
  const auc = del(A, WA);
  check('отказ: пока идут торги, желание удалить нельзя — точный текст, желание на месте', started.ok && refused(auc, /^Пока идут торги, желание удалить нельзя — его можно закрыть$/) && state(WA).startsWith('1/'), [started, auc]);
  force(`update hochu_auction_private.auctions set starts_at = clock_timestamp() - interval '2 days', ends_at = clock_timestamp() - interval '1 day' where request_id = ${q(WA)}`);
  const after = json(del(A, WA));
  check('торги закончились — то же желание удаляется', after.deleted === true && state(WA) === '0/0/0', after);

  const WC = wish(A, 'Ищу зеркало в прихожую'); offer(B, WC, 3000);
  close(A, WC, 'changed_mind'); drain();
  const closedDel = json(del(A, WC));
  check('закрытое желание без сделки удаляется', closedDel.deleted === true && state(WC) === '0/0/0', closedDel);
  check('права: функцию удаления зовёт только вошедший, служебные — никто из клиентов', admin(`select has_function_privilege('authenticated', 'public.gimmi_wish_delete(uuid, boolean)', 'execute')::text || has_function_privilege('anon', 'public.gimmi_wish_delete(uuid, boolean)', 'execute')::text || has_function_privilege('authenticated', 'gimmi_market.wish_delete_block(uuid)', 'execute')::text || has_function_privilege('authenticated', 'gimmi_outbox.request_closed(public.requests)', 'execute')::text`) === 'truefalsefalsefalse');
}

console.log('5. Аудит 118, п. 856: файлы «Заказа для компании» стираются вместе с желанием, при замене и уборкой');
{
  const BUCKET = 'gimi-corp-files-v145';
  let k = 0;
  const file = (user, rid, ext = 'pdf', size = 1000) => { const name = `${user}/${rid}/23000000-0000-4000-8000-${String(++k).padStart(12, '0')}.${ext}`; admin(`insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values ('${BUCKET}', ${q(name)}, ${q(user)}, ${q(user)}, '{"size":${size}}')`); return name; };
  const need = admin(`select current_date + 20`);
  const save = (rid, files) => run(A, `select public.gimi_corp_save_v145(${q(rid)}, ${q(JSON.stringify({ quantity: 50, need_by: need, company_name: 'ООО Пример', inn: '7707083893', contact_name: 'Имя Фамилия', files: files.map(path => ({ path, name: 'Файл' })) }))}::jsonb)`);
  const kp = (oid, path) => run(B, `select public.gimi_corp_offer_save_v145(${q(oid)}, ${q(JSON.stringify({ vat: 'with', file: path ? { path, name: 'КП.pdf' } : null }))}::jsonb)`);
  const corp = () => { calm(); return made(run(A, `insert into public.requests (buyer_id,title,description,category,city,budget,quantity) values (${q(A)},'Кружки с логотипом','Нужны к юбилею','Сувениры и подарки','Казань',90000,50) returning id`)); };
  const trash = () => JSON.parse(admin(`select coalesce(jsonb_agg(path order by path), '[]') from gimmi_ops_v151.file_trash where bucket = '${BUCKET}'`));
  const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  // Живой заказ: два файла покупателя и предложение продавца — их не должно быть в очереди ни на одном шаге.
  const L = corp(), l1 = file(A, L), l2 = file(A, L, 'svg'), lo = offer(B, L), l3 = file(B, L), live = [l1, l2, l3];
  check('(посев) живой заказ с тремя файлами', save(L, [l1, l2]).ok && kp(lo, l3).ok && trash().length === 0, trash());

  const W = corp(), f1 = file(A, W), f2 = file(A, W, 'png'), f3 = file(A, W), off = offer(B, W), k1 = file(B, W), k2 = file(B, W);
  check('заказ сохранён повторно с теми же файлами — в очереди ничего', save(W, [f1, f2]).ok && save(W, [f1, f2]).ok && trash().length === 0, trash());
  check('замена: снятый файл покупателя — в очереди, оставшийся — нет', save(W, [f1, f3]).ok && same(trash(), [f2]), trash());
  check('предложение без нового файла сохраняет прежний, с новым — ставит прежний в очередь', kp(off, k1).ok && kp(off, null).ok && same(trash(), [f2]) && kp(off, k2).ok && same(trash(), [f2, k1]), trash());
  // Файл вернули в заказ, пока очередь не дошла: перед стиранием сервер убирает его из очереди.
  save(W, [f1, f2]);
  const left = JSON.parse(admin(`set role service_role; select coalesce(jsonb_agg(x ->> 'path'), '[]') from jsonb_array_elements(public.hochu_delete_worker_v31('trash', '{}'::jsonb)) x`));
  check('возвращённый файл из очереди уходит, стирать отдают только ничьи', !left.includes(f2) && left.includes(f3) && left.includes(k1) && !live.some(x => left.includes(x)), left);
  admin('delete from gimmi_ops_v151.file_trash');
  calm(); const gone = json(run(A, `select public.gimmi_wish_delete(${q(W)}::uuid, true)`));
  check('удаление желания: файлы покупателя и продавца — в очереди, живого заказа — нет', gone.deleted === true && same(trash(), [f1, f2, k2]), trash());
  admin('delete from gimmi_ops_v151.file_trash');

  // Очистка старых желаний по сроку (на рабочей базе выключена).
  const E = corp(), e1 = file(A, E), eo = offer(B, E), e2 = file(B, E);
  save(E, [e1]); kp(eo, e2);
  close(A, E, 'changed_mind'); drain();
  force(`update public.requests set created_at = now() - interval '3 years', expires_at = now() - interval '2 years', expired_at = null, last_confirmed_at = null where id = ${q(E)};
    update gimi_v117_private.closures set closed_at = now() - interval '2 years' where request_id = ${q(E)}; update public.offers set created_at = now() - interval '2 years' where request_id = ${q(E)}`);
  admin(`insert into gimmi_ops_v151.retention_warnings (rule, target, warned_at) values ('requests_closed', ${q(E)}, now() - interval '40 days') on conflict (rule, target) do update set warned_at = excluded.warned_at`);
  admin(`select gimmi_ops_v151.retention_purge('requests_closed')`);
  check('очистка по сроку: желания нет, оба файла в очереди, живого заказа — нет', state(E) === '0/0/0' && same(trash(), [e1, e2]), [state(E), trash()]);
  admin('delete from gimmi_ops_v151.file_trash');

  // Ежедневная уборка: правило выключено — только число и объём; сутки запаса; включил владелец — в очередь.
  admin(`delete from storage.objects where bucket_id = '${BUCKET}' and name <> all (array[${live.map(q).join()}])`);
  const lost = file(A, L, 'pdf', 3000), lost2 = file(B, W, 'pdf', 2000), fresh = file(A, L);
  admin(`update storage.objects set created_at = now() - interval '2 years' where bucket_id = '${BUCKET}' and name <> ${q(fresh)}`);
  const daily = () => json({ out: admin('select gimmi_ops_v151.task_gimmi_retention_v157()') }).corp_files;
  const rule = () => admin(`select enabled || '|' || candidates || '|' || bytes from gimmi_ops_v151.retention_rules where key = 'corp_files'`);
  const off1 = daily();
  check('уборка до включения: сосчитаны 2 файла и 5000 байт, в очереди ничего', off1.candidates === 2 && off1.deleted === 0 && rule() === 'false|2|5000' && trash().length === 0, [off1, rule(), trash()]);
  admin(`insert into public.hochu_owners (user_id) values (${q(O)}) on conflict do nothing; insert into public.hochu_admins (user_id) values (${q(O)}) on conflict do nothing`);
  const seen = json(run(O, `select public.gimmi_ops_admin('state')`));
  const shown = (seen.rules || []).find(x => x.key === 'corp_files');
  check('владелец видит число и объём до первого прохода', shown?.candidates === 2 && shown?.bytes === 5000 && shown?.enabled === false, seen);
  check('модератор правило не включит, владелец — включит', !run(M, `select public.gimmi_ops_admin('rule', '{"key":"corp_files","enabled":true}')`).ok && rule().startsWith('false') && run(O, `select public.gimmi_ops_admin('rule', '{"key":"corp_files","enabled":true}')`).ok, rule());
  const on = daily();
  check('после включения ничьи файлы старше суток — в очереди; свежий и файлы живого заказа — нет', on.deleted === 2 && on.candidates === 0 && same(trash(), [lost, lost2]) && !trash().includes(fresh) && !live.some(x => trash().includes(x)), [on, trash()]);
  check('список файлов заказа закрыт от сайта', admin(`select has_function_privilege('authenticated', 'gimmi_ops_v151.corp_files(uuid[])', 'execute') or has_function_privilege('anon', 'gimmi_ops_v151.corp_files(uuid[])', 'execute')`) === 'f');
}

console.log('6. Аудит 119, п. 814: предмета нет — ответа больше не ждём');
{
  const A = mkUser('gonebuyer'), B1 = mkUser('goneseller'), say = (who, oid, text) => { calm(); return made(run(who, `insert into public.messages (offer_id, sender_id, body) values (${q(oid)}, ${q(who)}, ${q(text)}) returning id`)); };
  const unread = uid => JSON.parse(admin(`select coalesce(jsonb_agg(title order by created_at, title), '[]') from public.notifications where recipient_id = ${q(uid)} and read_at is null`));
  const all = uid => admin(`select count(*) from public.notifications where recipient_id = ${q(uid)}`);
  const W = wish(A, 'Ищу диван угловой новый'), o = offer(B1, W), W2 = wish(A, 'Ищу пуф'), o2 = offer(B1, W2, 4000);
  say(A, o, 'Привет, ещё есть?'); say(A, o2, 'А доставка?'); drain();
  check('(посев) продавец должен ответить в двух переписках', unread(B1).filter(t => t === 'Новое сообщение').length === 2, unread(B1));
  const del = json((calm(), run(A, `select public.gimmi_wish_delete(${q(W)}::uuid, true)`))); drain();
  check('удалили желание — ждёт ответа только второе, «Желание удалено» не прочитано', del.deleted === true && unread(B1).sort().join() === 'Желание удалено,Новое сообщение', unread(B1));
  check('само уведомление не удалено и помнит, о чём оно', admin(`select count(*) from public.notifications where recipient_id = ${q(B1)} and title = 'Новое сообщение' and read_at is not null and offer_id is null and subject = 'Ищу диван угловой новый'`) === '1');
  say(B1, o2, 'Привезу сам'); drain();
  const n = all(A);
  admin(`delete from auth.users where id = ${q(B1)}`);
  check('продавец удалил аккаунт — у покупателя непрочитанных «Новое предложение» и «Новое сообщение» о нём нет, записи на месте', !unread(A).some(t => /^Новое (сообщение|предложение)/.test(t)) && all(A) === n, [unread(A), n, all(A)]);
  const W3 = wish(A, 'Ищу полку'), S3 = mkUser('goneseller3'); say(A, offer(S3, W3, 900), 'Есть?'); drain();
  admin(`delete from auth.users where id = ${q(A)}`);
  check('покупатель удалил аккаунт — у продавца дело погашено', !unread(S3).includes('Новое сообщение'), unread(S3));
  check('функции очереди клиентам не выданы', admin(`select has_function_privilege('authenticated', 'gimmi_outbox.notice_gone()', 'execute')::text || has_function_privilege('anon', 'gimmi_outbox.notice_waits(public.notifications)', 'execute')::text`) === 'falsefalse');
}

console.log(`\nзакрытие и удаление желания: ${passed} пройдено, ${failed} не пройдено`);
if (failed) { console.log('Не прошли: ' + fails.join('; ')); process.exit(1); }
