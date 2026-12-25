// Тесты ролей на изолированной локальной копии схемы рабочей базы (политики и триггеры совпадают с боевыми побайтно).
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 400)); } };
const denied = r => !r.ok || r.out === '' || r.out === '0';
// Новый аудит, п. 531: отказ засчитывается только с ожидаемой причиной. Раньше годилась любая ошибка — и проверка
// «закрыто» проходила на несуществующем действии ('ban'), хотя защиту владельца можно было снять незаметно.
const refused = (r, reason) => !r.ok && reason.test(r.err || '');
const NO_GRANT = /^permission denied for (table|function|schema) /, RLS = /row-level security policy/;
// Только стенд: общий ограничитель всплесков (3 действия в минуту) не должен подменять собой проверяемый лимит.
const calm = () => admin('truncate gimi_launch_private.rate_windows');
const STEP_DENIED = /Сделка недоступна/;
const A = mkUser('buyer'), B = mkUser('seller'), C = mkUser('outsider'), M = mkUser('moderator');
admin(`insert into public.hochu_admins (user_id) values (${q(M)})`);
const req = (uid, owner, title = 'Ищу угловой диван серый') => run(uid, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(owner)},${q(title)},'Доставка до двери','Диваны и кресла','Екатеринбург',45000) returning id`);

console.log('1. Желания');
check('гость не может создать желание', refused(req(null, A), NO_GRANT));
const r1 = req(A, A); const rid = r1.out?.split('\n')[0];
check('покупатель создаёт своё желание', r1.ok, r1);
check('нельзя создать желание от чужого имени', refused(req(C, A), /Account authorization required/));
check('гость видит открытое желание', run(null, `select count(*) from public.requests where id = ${q(rid)}`).out === '1');
const hack = run(C, `update public.requests set title = 'взлом' where id = ${q(rid)} returning id`);
check('посторонний не может изменить чужое желание', (hack.ok ? hack.out === '' : NO_GRANT.test(hack.err)) && admin(`select title from public.requests where id = ${q(rid)}`) === 'Ищу угловой диван серый', hack);
check('посторонний не может удалить чужое желание', denied(run(C, `delete from public.requests where id = ${q(rid)} returning id`)) && admin(`select count(*) from public.requests where id = ${q(rid)}`) === '1');
check('посторонний не может закрыть чужое желание через функцию', refused(run(C, `select public.hochu_request_set_status_v220(${q(rid)}, 'closed')`), /только свою заявку/) && admin(`select status from public.requests where id = ${q(rid)}`) === 'open');
const edit = run(A, `select public.hochu_request_edit_v240(${q(rid)}, 0, 'Ищу угловой диван серый новый', 'Доставка до двери', 'Диваны и кресла', 'Екатеринбург', 47000, '{}'::text[])`);
check('автор редактирует своё желание', edit.ok && admin(`select budget from public.requests where id = ${q(rid)}`).startsWith('47000'), edit);
check('посторонний не может редактировать через функцию', refused(run(C, `select public.hochu_request_edit_v240(${q(rid)}, 1, 'Чужая правка заголовка', '', 'Диваны и кресла', 'Екатеринбург', 1, '{}'::text[])`), /только своё желание/) && admin(`select title from public.requests where id = ${q(rid)}`) === 'Ищу угловой диван серый новый');
check('нельзя напрямую выставить себе is_hidden/бюджет чужому', refused(run(A, `update public.requests set is_hidden = false, buyer_id = ${q(C)} where id = ${q(rid)}`), NO_GRANT) && admin(`select buyer_id from public.requests where id = ${q(rid)}`) === A);

console.log('2. Предложения и переписка');
const o1 = run(B, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(B)},40000,'Есть в наличии, привезу') returning id`); const oid = o1.out?.split('\n')[0];
check('продавец оставляет предложение', o1.ok, o1);
check('нельзя оставить предложение от чужого имени', refused(run(C, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(B)},1,'подделка') returning id`), /Требуется активный аккаунт продавца|Account authorization required|row-level security/) && admin(`select count(*) from public.offers where request_id = ${q(rid)}`) === '1');
check('покупатель и продавец видят предложение', run(A, `select count(*) from public.offers where id = ${q(oid)}`).out === '1' && run(B, `select count(*) from public.offers where id = ${q(oid)}`).out === '1');
check('посторонний и гость не видят чужое предложение', run(C, `select count(*) from public.offers`).out === '0' && denied(run(null, `select count(*) from public.offers`)));
admin(`select gimmi_outbox.drain()`); // ГИММИ 159.1 (AUDIT-076): уведомление о предложении — заданием диспетчера
check('покупателю пришло уведомление о предложении', Number(admin(`select count(*) from public.notifications where recipient_id = ${q(A)}`)) >= 1);
const m1 = run(B, `insert into public.messages (offer_id,sender_id,body) values (${q(oid)},${q(B)},'Здравствуйте, мой телефон в чате') returning id`);
check('продавец пишет в чат по предложению', m1.ok, m1);
check('покупатель отвечает в чате', run(A, `insert into public.messages (offer_id,sender_id,body) values (${q(oid)},${q(A)},'Добрый день') returning id`).ok);
check('участники читают переписку', run(A, `select count(*) from public.messages where offer_id = ${q(oid)}`).out === '2');
check('посторонний и гость не читают чужую переписку', run(C, `select count(*) from public.messages`).out === '0' && denied(run(null, `select count(*) from public.messages`)));
check('посторонний не может писать в чужой чат', refused(run(C, `insert into public.messages (offer_id,sender_id,body) values (${q(oid)},${q(C)},'влез') returning id`), RLS));
check('нельзя писать от чужого имени', refused(run(C, `insert into public.messages (offer_id,sender_id,body) values (${q(oid)},${q(B)},'подделка') returning id`), /Account authorization required/) && admin(`select count(*) from public.messages where offer_id = ${q(oid)}`) === '2');
check('чужие сообщения нельзя править и удалять', denied(run(C, `update public.messages set body = 'x' returning id`)) && denied(run(A, `update public.messages set body = 'x' where sender_id = ${q(B)} returning id`)));
const chat = run(B, `select public.hochu_direct_chat_open_v237(${q(A)})`).out;
check('личный чат: отправка и чтение участниками', run(B, `select public.hochu_direct_send_v237(${q(chat)}, 'Привет')`).ok && run(A, `select count(*) from public.hochu_direct_messages_v237 where chat_id = ${q(chat)}`).out === '1');
check('личный чат закрыт от постороннего и гостя', run(C, `select count(*) from public.hochu_direct_messages_v237`).out === '0' && run(C, `select count(*) from public.hochu_direct_chats_v237`).out === '0' && denied(run(null, `select count(*) from public.hochu_direct_messages_v237`)) && refused(run(C, `select public.hochu_direct_send_v237(${q(chat)}, 'влез')`), /Диалог недоступен/) && admin(`select count(*) from public.hochu_direct_messages_v237 where chat_id = ${q(chat)}`) === '1');
check('уведомления видит только адресат', run(C, `select count(*) from public.notifications`).out === '0' && denied(run(null, `select count(*) from public.notifications`)) && denied(run(C, `update public.notifications set read_at = now() where recipient_id = ${q(A)} returning id`)));
check('нельзя подделать уведомление другому', refused(run(C, `insert into public.notifications (recipient_id,title,body) values (${q(A)},'Фишинг','перейдите по ссылке')`), NO_GRANT));

console.log('3. Сделка');
// 164.3.79 (п. 113): выбор — тем же вызовом, что на сайте; прямой вызов старой функции закрыт всем.
const pick = uid => run(uid, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(oid)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(oid)}))->'version'))`);
check('старая функция выбора закрыта и для покупателя', refused(run(A, `select public.hochu_select_offer_v8(${q(oid)})`), NO_GRANT));
check('посторонний не может выбрать чужое предложение', refused(pick(C), /Предложение недоступно/) && refused(pick(B), /только покупатель/) && admin(`select count(*) from public.deals where offer_id = ${q(oid)}`) === '0');
const sel = pick(A);
check('покупатель выбирает продавца — создаётся сделка', sel.ok && admin(`select count(*) from public.deals where offer_id = ${q(oid)}`) === '1', sel);
check('сделку видят только участники', run(A, `select count(*) from public.deals`).out === '1' && run(B, `select count(*) from public.deals`).out === '1' && run(C, `select count(*) from public.deals`).out === '0' && denied(run(null, `select count(*) from public.deals`)));
const deal = admin(`select id from public.deals where offer_id = ${q(oid)}`);
// Сделку сайт завершает шагом hochu_workspace_v25('deal_step'); прежняя функция закрыта всем.
const step = uid => run(uid, `select public.hochu_workspace_v25('deal_step', jsonb_build_object('deal_id', ${q(deal)}, 'step', 'complete', 'revision', 0))`);
check('посторонний не может завершить чужую сделку', refused(step(C), STEP_DENIED) && refused(run(C, `select public.hochu_complete_deal_v8(${q(deal)})`), NO_GRANT) && admin(`select status from public.deals where id = ${q(deal)}`) === 'selected', step(C));
check('посторонний не может оставить отзыв о чужой сделке', refused(run(C, `select public.hochu_review_seller_v8(${q(deal)}, 1, 'плохо плохо плохо')`), /только покупатель/) && admin(`select count(*) from public.seller_reviews where deal_id = ${q(deal)}`) === '0');

console.log('4. Жалобы и модерация');
const r2 = req(A, A, 'Желание для проверки модерации'); const rid2 = r2.out?.split('\n')[0];
const rep = run(C, `insert into public.hochu_reports (reporter_id,target_type,target_id,reason,details) values (${q(C)},'request',${q(rid2)},'spam','подозрительное объявление') returning id`);
check('пользователь подаёт жалобу', rep.ok, rep);
check('гость подать жалобу не может; нельзя подать от чужого имени', refused(run(null, `insert into public.hochu_reports (reporter_id,target_type,target_id,reason) values (${q(C)},'request',${q(rid2)},'spam')`), NO_GRANT) && refused(run(A, `insert into public.hochu_reports (reporter_id,target_type,target_id,reason) values (${q(C)},'request',${q(rid2)},'spam')`), RLS));
check('жалобу видят только её автор и модератор', run(C, `select count(*) from public.hochu_reports`).out === '1' && run(A, `select count(*) from public.hochu_reports`).out === '0' && Number(run(M, `select count(*) from public.hochu_reports`).out) >= 1);
check('нельзя самому отметить жалобу рассмотренной', denied(run(C, `update public.hochu_reports set status = 'resolved' returning id`)));
// Действия модератора и владельца — настоящие (п. 531: действия 'ban' у владельца нет, отказ на него приходил всегда).
// Для каждого вызова — причина отказа обычному аккаунту; гостю функция не выдана вовсе.
const O = mkUser('owner'), X = mkUser('newcomer');
admin(`insert into public.hochu_owners (user_id) values (${q(O)})`);
const isAdmin = id => admin(`select count(*) from public.hochu_admins where user_id = ${q(id)}`) === '1';
const suspended = id => admin(`select count(*) from public.hochu_suspensions where user_id = ${q(id)}`) === '1';
const ownerAct = (uid, action, target, reason = 'проверка прав доступа') => run(uid, `select public.hochu_owner_user_action_v12(${q(action)}, ${q(target)}, ${q(reason)})`);
const OWNER_ONLY = /^Owner access required$/, ADMIN_ONLY = /^(Доступ запрещён|Administrator access required|Admin only)$/;
const staff = [
  [`public.hochu_admin_action_v10('hide_request', ${q(rid2)}, 'проверка прав доступа')`, ADMIN_ONLY],
  [`public.hochu_admin_action_v10('suspend_user', ${q(A)}, 'проверка прав доступа')`, ADMIN_ONLY],
  [`public.hochu_admin_audit_list_v161()`, ADMIN_ONLY],
  [`public.hochu_admin_suspensions_v10()`, ADMIN_ONLY],
  [`public.hochu_admin_request_history_v163(${q(rid2)})`, ADMIN_ONLY],
  [`public.hochu_verification_review_v181(${q(B)}, 'approved', 'сам себе')`, ADMIN_ONLY],
  [`public.hochu_verification_queue_v181()`, NO_GRANT],
  [`public.hochu_owner_users_v12()`, NO_GRANT],
  [`public.hochu_owner_dashboard_v11()`, /^Доступ запрещён$/],
  [`public.hochu_pro_grant_test_v19(${q(C)}, 30)`, /^Owner only$/],
  [`public.hochu_owner_user_action_v12('add_admin', ${q(C)}, 'проверка прав доступа')`, OWNER_ONLY],
  [`public.hochu_owner_user_action_v12('remove_admin', ${q(M)}, 'проверка прав доступа')`, OWNER_ONLY],
  [`public.hochu_owner_user_action_v12('suspend', ${q(A)}, 'проверка прав доступа')`, OWNER_ONLY],
  [`public.hochu_owner_user_action_v12('unsuspend', ${q(A)}, 'проверка прав доступа')`, OWNER_ONLY]];
const leaks = [];
for (const [fn, reason] of staff) {
  const user = run(C, `select ${fn}`), guest = run(null, `select ${fn}`);
  if (!refused(user, reason)) leaks.push(`${fn} — обычный аккаунт: ${user.ok ? 'выполнено' : 'другая причина: ' + user.err}`);
  if (!refused(guest, NO_GRANT)) leaks.push(`${fn} — гость: ${guest.ok ? 'выполнено' : 'другая причина: ' + guest.err}`);
}
check(`обычный аккаунт и гость не могут выполнить ни одно действие модератора/владельца (${staff.length} вызовов), каждый отказ — «нет доступа»`, leaks.length === 0, leaks);
check('после этих попыток ничего не изменилось: посторонний не администратор, модератор на месте, покупатель не ограничен, желание не скрыто', !isAdmin(C) && isAdmin(M) && !suspended(A) && admin(`select is_hidden from public.requests where id = ${q(rid2)}`) === 'f' && run(C, `select public.hochu_is_admin()`).out === 'f');
const byModerator = ['add_admin', 'remove_admin', 'suspend', 'unsuspend'].map(action => [action, ownerAct(M, action, action === 'add_admin' ? X : action === 'remove_admin' ? M : A)]).filter(([, r]) => !refused(r, OWNER_ONLY));
check('модератор не может действовать как владелец: назначать и снимать администраторов, ограничивать аккаунты', byModerator.length === 0 && !isAdmin(X) && isAdmin(M) && !suspended(A), byModerator);
// Обратная сторона: у владельца те же действия проходят — значит, отказы выше дала именно проверка владельца.
check('владелец назначает администратора', ownerAct(O, 'add_admin', X).ok && isAdmin(X));
check('владелец снимает администратора', ownerAct(O, 'remove_admin', X).ok && !isAdmin(X));
check('владелец ограничивает аккаунт и снимает ограничение', ownerAct(O, 'suspend', X).ok && suspended(X) && ownerAct(O, 'unsuspend', X).ok && !suspended(X));
check('неизвестное действие отклоняется как неизвестное, а владельца изменить нельзя', refused(ownerAct(O, 'ban', X), /^Unsupported action$/) && refused(ownerAct(O, 'suspend', O), /^Cannot modify an owner$/) && !suspended(X) && !suspended(O));
check('нельзя назначить себя модератором или владельцем', refused(run(C, `insert into public.hochu_admins (user_id) values (${q(C)})`), NO_GRANT) && refused(run(C, `insert into public.hochu_owners (user_id) values (${q(C)})`), NO_GRANT) && run(C, `select public.hochu_is_admin()`).out === 'f' && !isAdmin(C));
const hide = run(M, `select public.hochu_admin_action_v10('hide_request', ${q(rid2)}, 'спам, проверка модерации')`);
check('модератор скрывает желание', hide.ok && admin(`select is_hidden from public.requests where id = ${q(rid2)}`) === 't', hide);
check('скрытое желание не видят гость и посторонний, автор видит', run(null, `select count(*) from public.requests where id = ${q(rid2)}`).out === '0' && run(C, `select count(*) from public.requests where id = ${q(rid2)}`).out === '0' && run(A, `select count(*) from public.requests where id = ${q(rid2)}`).out === '1');
check('автор не может сам вернуть скрытое желание', refused(run(A, `update public.requests set is_hidden = false where id = ${q(rid2)}`), NO_GRANT) && admin(`select is_hidden from public.requests where id = ${q(rid2)}`) === 't');
check('действие модератора записано в журнал', Number(admin(`select count(*) from public.hochu_admin_audit_v16 where admin_id = ${q(M)}`)) >= 1);
const susp = run(M, `select public.hochu_admin_action_v10('suspend_user', ${q(C)}, 'спам, проверка блокировки')`);
check('модератор блокирует аккаунт; заблокированный не может публиковать', susp.ok && suspended(C) && refused(req(C, C, 'Желание заблокированного'), /^Account is restricted$/), susp);

console.log('5. Контакты, платежи, служебные таблицы');
const closed = ['hochu_calls_private.phone_contacts', 'gimi_meet_private.payments', 'gimi_meet_private.confirmations', 'gimi_meet_private.consents', 'gimi_meet_private.age_blocks', 'gimi_same_private.links', 'hochu_service_private.tickets', 'hochu_growth_private.receipts', 'gimi_private.push_subscriptions_v67', 'gimi_private.push_config_v67', 'gimi_private.social_config_v73', 'hochu_deletion_private.jobs', 'public.hochu_suspensions', 'public.hochu_admin_audit_v16', 'public.hochu_rate_events_v15', 'public.hochu_pro_entitlements_v19', 'public.hochu_business_verifications_v181'];
const open = closed.filter(t => { const a = run(B, `select count(*) from ${t}`), g = run(null, `select count(*) from ${t}`); return (a.ok && a.out !== '0') || (g.ok && g.out !== '0'); });
check(`закрытые таблицы (${closed.length}: телефоны, платежи, согласия, обращения, блокировки, ключи пушей…) не читаются гостем и обычным аккаунтом`, open.length === 0, open);
check('профиль: в открытых полях нет телефона и почты', !/phone|email|contact/.test(admin(`select string_agg(column_name, ',') from information_schema.columns where table_schema = 'public' and table_name = 'profiles'`)));
check('нельзя изменить чужой профиль', denied(run(C, `update public.profiles set display_name = 'взлом' where id = ${q(A)} returning id`)));
// п. 531: здесь стояло «|| true» — строка не могла не пройти.
check('таблица пользователей авторизации недоступна ни вошедшему, ни гостю', refused(run(B, `select count(*) from auth.users`), NO_GRANT) && refused(run(null, `select count(*) from auth.users`), NO_GRANT) && refused(run(B, `select email from auth.users limit 1`), NO_GRANT));

console.log('6. Ограничения на спам');
// п. 531: раньше цикл из 14 желаний останавливал общий ограничитель всплесков (3 действия в минуту), и суточный лимит
// можно было убрать незаметно. Теперь журнал публикаций заполнен заранее, а ограничитель всплесков сброшен:
// девять записей за сутки — десятое желание проходит, одиннадцатое отклоняет именно суточный лимит.
const U = mkUser('spammer');
const journal = (uid, kind, n) => admin(`insert into public.hochu_rate_events_v15 (user_id, kind, source_id) select ${q(uid)}, ${q(kind)}, gen_random_uuid() from generate_series(1, ${n})`);
const used = (uid, kind, window) => Number(admin(`select count(*) from public.hochu_rate_events_v15 where user_id = ${q(uid)} and kind = ${q(kind)} and created_at > clock_timestamp() - interval ${q(window)}`));
journal(U, 'request', 9); calm();
const tenth = req(U, U, 'Десятое желание за сутки');
check('десятое желание за сутки ещё публикуется', tenth.ok && used(U, 'request', '24 hours') === 10, tenth);
calm(); const eleventh = req(U, U, 'Одиннадцатое желание за сутки');
check('одиннадцатое отклоняет суточный лимит желаний (10 за 24 часа), а не другой ограничитель', refused(eleventh, /^Publication limit exceeded \(10 per 24:00:00\)$/) && used(U, 'request', '24 hours') === 10, eleventh);
const stop = eleventh.err || '';
check('текст отказа понятен и без служебных данных', stop !== '' && !/uuid|select|relation|column|[0-9a-f]{8}-[0-9a-f]{4}/i.test(stop), stop);
admin(`update public.hochu_rate_events_v15 set created_at = clock_timestamp() - interval '25 hours' where user_id = ${q(U)} and kind = 'request'`); calm();
check('через сутки лимит желаний освобождается', req(U, U, 'Желание на следующий день').ok);
// Лимит сообщений — так же: 59 записей за час, 60-е сообщение проходит, 61-е отклоняет часовой лимит.
journal(A, 'message', 59 - used(A, 'message', '1 hour')); calm();
const say = text => run(A, `insert into public.messages (offer_id,sender_id,body) values (${q(oid)},${q(A)},${q(text)}) returning id`);
const m60 = say('Шестидесятое сообщение за час');
check('шестидесятое сообщение за час ещё отправляется', m60.ok && used(A, 'message', '1 hour') === 60, m60);
calm(); const m61 = say('Шестьдесят первое сообщение за час');
check('шестьдесят первое отклоняет часовой лимит сообщений (60 за час), а не другой ограничитель', refused(m61, /^Publication limit exceeded \(60 per 01:00:00\)$/) && used(A, 'message', '1 hour') === 60, m61);
// Ограничитель всплесков — отдельная защита: без сброса четвёртое действие за минуту отклоняет он.
const V = mkUser('hasty'); calm(); let burst = 0, burstStop = '';
for (let i = 0; i < 6; i++) { const r = req(V, V, 'Желание в спешке номер ' + i); if (r.ok) burst++; else { burstStop = r.err; break; } }
check('всплеск: не больше трёх желаний в минуту', burst === 3 && /^Слишком много действий\. Подожди и повтори попытку\.$/.test(burstStop), { burst, burstStop });

console.log('7. Хранилище файлов');
const put = (uid, bucket, name) => run(uid, `insert into storage.objects (bucket_id, name, owner) values (${q(bucket)}, ${q(name)}, ${uid ? q(uid) : 'null'}) returning id`);
check('гость не может загружать файлы', refused(put(null, 'hochu-request-images', `${A}/${rid}/a.jpg`), RLS) && refused(put(null, 'hochu-avatars', `${A}/a.jpg`), RLS));
// п. 531: эта строка не могла не пройти (оба исхода считались верными). По желанию rid продавец уже выбран —
// правило загрузки требует открытое желание без сделки, поэтому здесь ожидаем именно отказ.
check('фото желания: после выбора продавца добавить фото нельзя', admin(`select count(*) from public.deals where request_id = ${q(rid)}`) === '1' && refused(put(A, 'hochu-request-images', `${A}/${rid}/one.jpg`), RLS) && admin(`select count(*) from storage.objects where name = ${q(`${A}/${rid}/one.jpg`)}`) === '0');
const r3 = req(B, B, 'Желание продавца для фото'); const rid3 = r3.out?.split('\n')[0];
// Новый аудит, п. 566: в папки фото принимаются только имена, которые создаёт сайт, — случайный код и .jpg/.png/.webp.
const UID_NAME = '0f0f0f0f-1111-4222-8333-444444444444', own3 = `${B}/${rid3}/${UID_NAME}.jpg`;
check('фото желания: автор загружает в папку своего открытого желания', put(B, 'hochu-request-images', own3).ok);
check('фото желания: чужая папка и чужое желание — нельзя', refused(put(A, 'hochu-request-images', `${B}/${rid3}/5${UID_NAME.slice(1)}.jpg`), RLS) && refused(put(A, 'hochu-request-images', `${A}/${rid3}/5${UID_NAME.slice(1)}.jpg`), RLS));
check('фото желания: имя не от сайта (программа, архив, вложенная папка) — нельзя (п. 566)', refused(put(B, 'hochu-request-images', `${B}/${rid3}/one.jpg`), RLS) && refused(put(B, 'hochu-request-images', `${B}/${rid3}/setup.exe`), RLS)
  && refused(put(B, 'hochu-request-images', `${B}/${rid3}/6${UID_NAME.slice(1)}.zip`), RLS) && refused(put(B, 'hochu-request-images', `${B}/${rid3}/sub/7${UID_NAME.slice(1)}.jpg`), RLS));
check('аватар: только в свою папку', put(A, 'hochu-avatars', `${A}/${UID_NAME}.jpg`).ok && refused(put(A, 'hochu-avatars', `${B}/${UID_NAME}.jpg`), RLS) && refused(put(A, 'hochu-avatars', `${A}/me.html`), RLS));
check('чужой файл нельзя удалить или заменить', denied(run(A, `delete from storage.objects where name = ${q(own3)} returning id`)) && denied(run(A, `update storage.objects set name = 'x' where name = ${q(own3)} returning id`)));
admin(`insert into storage.objects (bucket_id, name, owner) values ('hochu-chat-files-v30', 'chat/private-file.pdf', ${q(A)}), ('hochu-offer-images', ${q(`${B}/${oid}/offer.jpg`)}, ${q(B)}), ('hochu-voice-v55', 'v/voice.webm', ${q(A)}), ('hochu-deal-evidence-v26', 'e/evidence.pdf', ${q(A)})`);
check('закрытые бакеты (чат, фото предложений, голос, доказательства) не читаются посторонним и гостем', run(C, `select count(*) from storage.objects where bucket_id in ('hochu-chat-files-v30','hochu-offer-images','hochu-voice-v55','hochu-deal-evidence-v26')`).out === '0' && denied(run(null, `select count(*) from storage.objects where bucket_id in ('hochu-chat-files-v30','hochu-offer-images','hochu-voice-v55','hochu-deal-evidence-v26')`)));
check('фото предложения видят только покупатель и продавец', run(A, `select count(*) from storage.objects where bucket_id = 'hochu-offer-images'`).out === '1' && run(B, `select count(*) from storage.objects where bucket_id = 'hochu-offer-images'`).out === '1');
console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`); if (fails.length) { console.log('Не прошли: ' + fails.join(' | ')); process.exitCode = 1; }
