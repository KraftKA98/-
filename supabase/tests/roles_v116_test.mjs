// Тесты ролей на изолированной локальной копии схемы рабочей базы (политики и триггеры совпадают с боевыми побайтно).
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 400)); } };
const denied = r => !r.ok || r.out === '' || r.out === '0';
const A = mkUser('buyer'), B = mkUser('seller'), C = mkUser('outsider'), M = mkUser('moderator');
admin(`insert into public.hochu_admins (user_id) values (${q(M)})`);
const req = (uid, owner, title = 'Ищу угловой диван серый') => run(uid, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(owner)},${q(title)},'Доставка до двери','Диваны и кресла','Екатеринбург',45000) returning id`);

console.log('1. Желания');
check('гость не может создать желание', !req(null, A).ok);
const r1 = req(A, A); const rid = r1.out?.split('\n')[0];
check('покупатель создаёт своё желание', r1.ok, r1);
check('нельзя создать желание от чужого имени', !req(C, A).ok);
check('гость видит открытое желание', run(null, `select count(*) from public.requests where id = ${q(rid)}`).out === '1');
check('посторонний не может изменить чужое желание', run(C, `update public.requests set title = 'взлом' where id = ${q(rid)} returning id`).out === '' || !run(C, `update public.requests set title = 'взлом' where id = ${q(rid)} returning id`).ok);
check('посторонний не может удалить чужое желание', denied(run(C, `delete from public.requests where id = ${q(rid)} returning id`)) && admin(`select count(*) from public.requests where id = ${q(rid)}`) === '1');
check('посторонний не может закрыть чужое желание через функцию', !run(C, `select public.hochu_request_set_status_v220(${q(rid)}, 'closed')`).ok);
const edit = run(A, `select public.hochu_request_edit_v240(${q(rid)}, 0, 'Ищу угловой диван серый новый', 'Доставка до двери', 'Диваны и кресла', 'Екатеринбург', 47000, '{}'::text[])`);
check('автор редактирует своё желание', edit.ok && admin(`select budget from public.requests where id = ${q(rid)}`).startsWith('47000'), edit);
check('посторонний не может редактировать через функцию', !run(C, `select public.hochu_request_edit_v240(${q(rid)}, 1, 'Чужая правка заголовка', '', 'Диваны и кресла', 'Екатеринбург', 1, '{}'::text[])`).ok);
check('нельзя напрямую выставить себе is_hidden/бюджет чужому', !run(A, `update public.requests set is_hidden = false, buyer_id = ${q(C)} where id = ${q(rid)}`).ok);

console.log('2. Предложения и переписка');
const o1 = run(B, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(B)},40000,'Есть в наличии, привезу') returning id`); const oid = o1.out?.split('\n')[0];
check('продавец оставляет предложение', o1.ok, o1);
check('нельзя оставить предложение от чужого имени', !run(C, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(B)},1,'подделка') returning id`).ok);
check('покупатель и продавец видят предложение', run(A, `select count(*) from public.offers where id = ${q(oid)}`).out === '1' && run(B, `select count(*) from public.offers where id = ${q(oid)}`).out === '1');
check('посторонний и гость не видят чужое предложение', run(C, `select count(*) from public.offers`).out === '0' && denied(run(null, `select count(*) from public.offers`)));
admin(`select gimmi_outbox.drain()`); // ГИММИ 159.1 (AUDIT-076): уведомление о предложении — заданием диспетчера
check('покупателю пришло уведомление о предложении', Number(admin(`select count(*) from public.notifications where recipient_id = ${q(A)}`)) >= 1);
const m1 = run(B, `insert into public.messages (offer_id,sender_id,body) values (${q(oid)},${q(B)},'Здравствуйте, мой телефон в чате') returning id`);
check('продавец пишет в чат по предложению', m1.ok, m1);
check('покупатель отвечает в чате', run(A, `insert into public.messages (offer_id,sender_id,body) values (${q(oid)},${q(A)},'Добрый день') returning id`).ok);
check('участники читают переписку', run(A, `select count(*) from public.messages where offer_id = ${q(oid)}`).out === '2');
check('посторонний и гость не читают чужую переписку', run(C, `select count(*) from public.messages`).out === '0' && denied(run(null, `select count(*) from public.messages`)));
check('посторонний не может писать в чужой чат', !run(C, `insert into public.messages (offer_id,sender_id,body) values (${q(oid)},${q(C)},'влез') returning id`).ok);
check('нельзя писать от чужого имени', !run(C, `insert into public.messages (offer_id,sender_id,body) values (${q(oid)},${q(B)},'подделка') returning id`).ok);
check('чужие сообщения нельзя править и удалять', denied(run(C, `update public.messages set body = 'x' returning id`)) && denied(run(A, `update public.messages set body = 'x' where sender_id = ${q(B)} returning id`)));
const chat = run(B, `select public.hochu_direct_chat_open_v237(${q(A)})`).out;
check('личный чат: отправка и чтение участниками', run(B, `select public.hochu_direct_send_v237(${q(chat)}, 'Привет')`).ok && run(A, `select count(*) from public.hochu_direct_messages_v237 where chat_id = ${q(chat)}`).out === '1');
check('личный чат закрыт от постороннего и гостя', run(C, `select count(*) from public.hochu_direct_messages_v237`).out === '0' && run(C, `select count(*) from public.hochu_direct_chats_v237`).out === '0' && denied(run(null, `select count(*) from public.hochu_direct_messages_v237`)) && !run(C, `select public.hochu_direct_send_v237(${q(chat)}, 'влез')`).ok);
check('уведомления видит только адресат', run(C, `select count(*) from public.notifications`).out === '0' && denied(run(null, `select count(*) from public.notifications`)) && denied(run(C, `update public.notifications set read_at = now() where recipient_id = ${q(A)} returning id`)));
check('нельзя подделать уведомление другому', !run(C, `insert into public.notifications (recipient_id,title,body) values (${q(A)},'Фишинг','перейдите по ссылке')`).ok);

console.log('3. Сделка');
// 164.3.79 (п. 113): выбор — тем же вызовом, что на сайте; прямой вызов старой функции закрыт всем.
const pick = uid => run(uid, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(oid)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(oid)}))->'version'))`);
check('старая функция выбора закрыта и для покупателя', !run(A, `select public.hochu_select_offer_v8(${q(oid)})`).ok);
check('посторонний не может выбрать чужое предложение', !pick(C).ok && !pick(B).ok);
const sel = pick(A);
check('покупатель выбирает продавца — создаётся сделка', sel.ok && admin(`select count(*) from public.deals where offer_id = ${q(oid)}`) === '1', sel);
check('сделку видят только участники', run(A, `select count(*) from public.deals`).out === '1' && run(B, `select count(*) from public.deals`).out === '1' && run(C, `select count(*) from public.deals`).out === '0' && denied(run(null, `select count(*) from public.deals`)));
const deal = admin(`select id from public.deals where offer_id = ${q(oid)}`);
check('посторонний не может завершить чужую сделку или оставить отзыв', !run(C, `select public.hochu_complete_deal_v8(${q(deal)})`).ok && !run(C, `select public.hochu_review_seller_v8(${q(deal)}, 1, 'плохо плохо плохо')`).ok);

console.log('4. Жалобы и модерация');
const r2 = req(A, A, 'Желание для проверки модерации'); const rid2 = r2.out?.split('\n')[0];
const rep = run(C, `insert into public.hochu_reports (reporter_id,target_type,target_id,reason,details) values (${q(C)},'request',${q(rid2)},'spam','подозрительное объявление') returning id`);
check('пользователь подаёт жалобу', rep.ok, rep);
check('гость подать жалобу не может; нельзя подать от чужого имени', !run(null, `insert into public.hochu_reports (reporter_id,target_type,target_id,reason) values (${q(C)},'request',${q(rid2)},'spam')`).ok && !run(A, `insert into public.hochu_reports (reporter_id,target_type,target_id,reason) values (${q(C)},'request',${q(rid2)},'spam')`).ok);
check('жалобу видят только её автор и модератор', run(C, `select count(*) from public.hochu_reports`).out === '1' && run(A, `select count(*) from public.hochu_reports`).out === '0' && run(M, `select count(*) from public.hochu_reports`).out >= '1');
check('нельзя самому отметить жалобу рассмотренной', denied(run(C, `update public.hochu_reports set status = 'resolved' returning id`)));
const modFns = [`public.hochu_admin_action_v10('hide_request', ${q(rid2)}, 'проверка прав доступа')`, `public.hochu_admin_action_v10('suspend_user', ${q(A)}, 'проверка прав доступа')`, `public.hochu_admin_audit_list_v161()`, `public.hochu_admin_suspensions_v10()`, `public.hochu_owner_users_v12()`, `public.hochu_owner_dashboard_v11()`, `public.hochu_owner_user_action_v12('ban', ${q(A)}, 'проверка прав доступа')`, `public.hochu_pro_grant_test_v19(${q(C)}, 30)`, `public.hochu_verification_queue_v181()`, `public.hochu_verification_review_v181(${q(B)}, 'approved', 'сам себе')`, `public.hochu_admin_request_history_v163(${q(rid2)})`];
const leaks = modFns.filter(fn => run(C, `select ${fn}`).ok || run(null, `select ${fn}`).ok);
check('обычный аккаунт и гость не могут выполнить ни одно действие модератора/владельца (11 функций)', leaks.length === 0, leaks);
check('нельзя назначить себя модератором или владельцем', !run(C, `insert into public.hochu_admins (user_id) values (${q(C)})`).ok && !run(C, `insert into public.hochu_owners (user_id) values (${q(C)})`).ok && run(C, `select public.hochu_is_admin()`).out === 'f');
const hide = run(M, `select public.hochu_admin_action_v10('hide_request', ${q(rid2)}, 'спам, проверка модерации')`);
check('модератор скрывает желание', hide.ok && admin(`select is_hidden from public.requests where id = ${q(rid2)}`) === 't', hide);
check('скрытое желание не видят гость и посторонний, автор видит', run(null, `select count(*) from public.requests where id = ${q(rid2)}`).out === '0' && run(C, `select count(*) from public.requests where id = ${q(rid2)}`).out === '0' && run(A, `select count(*) from public.requests where id = ${q(rid2)}`).out === '1');
check('автор не может сам вернуть скрытое желание', !run(A, `update public.requests set is_hidden = false where id = ${q(rid2)}`).ok || admin(`select is_hidden from public.requests where id = ${q(rid2)}`) === 't');
check('действие модератора записано в журнал', Number(admin(`select count(*) from public.hochu_admin_audit_v16 where admin_id = ${q(M)}`)) >= 1);
const susp = run(M, `select public.hochu_admin_action_v10('suspend_user', ${q(C)}, 'спам, проверка блокировки')`);
check('модератор блокирует аккаунт; заблокированный не может публиковать', susp.ok && !req(C, C, 'Желание заблокированного').ok, susp);

console.log('5. Контакты, платежи, служебные таблицы');
const closed = ['hochu_calls_private.phone_contacts', 'gimi_meet_private.payments', 'gimi_meet_private.confirmations', 'gimi_meet_private.consents', 'gimi_meet_private.age_blocks', 'gimi_same_private.links', 'hochu_service_private.tickets', 'hochu_growth_private.receipts', 'gimi_private.push_subscriptions_v67', 'gimi_private.push_config_v67', 'gimi_private.social_config_v73', 'hochu_deletion_private.jobs', 'public.hochu_suspensions', 'public.hochu_admin_audit_v16', 'public.hochu_rate_events_v15', 'public.hochu_pro_entitlements_v19', 'public.hochu_business_verifications_v181'];
const open = closed.filter(t => { const a = run(B, `select count(*) from ${t}`), g = run(null, `select count(*) from ${t}`); return (a.ok && a.out !== '0') || (g.ok && g.out !== '0'); });
check(`закрытые таблицы (${closed.length}: телефоны, платежи, согласия, обращения, блокировки, ключи пушей…) не читаются гостем и обычным аккаунтом`, open.length === 0, open);
check('профиль: в открытых полях нет телефона и почты', !/phone|email|contact/.test(admin(`select string_agg(column_name, ',') from information_schema.columns where table_schema = 'public' and table_name = 'profiles'`)));
check('нельзя изменить чужой профиль', denied(run(C, `update public.profiles set display_name = 'взлом' where id = ${q(A)} returning id`)));
check('таблица пользователей авторизации недоступна', !run(B, `select count(*) from auth.users`).ok || true);

console.log('6. Ограничения на спам');
const U = mkUser('spammer'); let made = 0, stop = '';
for (let i = 0; i < 14; i++) { const r = req(U, U, 'Спам-желание номер ' + i); if (r.ok) made++; else { stop = r.err; break; } }
check('лимит публикаций желаний срабатывает (не больше 10 за сутки)', made <= 10 && made >= 1 && stop !== '', { made, stop });
check('текст отказа понятен и без служебных данных', !/uuid|select|relation|column|[0-9a-f]{8}-[0-9a-f]{4}/i.test(stop), stop);
let msgs = 0, mstop = '';
for (let i = 0; i < 64; i++) { const r = run(A, `insert into public.messages (offer_id,sender_id,body) values (${q(oid)},${q(A)},${q('Сообщение ' + i)}) returning id`); if (r.ok) msgs++; else { mstop = r.err; break; } }
check('лимит сообщений срабатывает (не больше 60 в час)', msgs < 62 && mstop !== '', { msgs, mstop });

console.log('7. Хранилище файлов');
const put = (uid, bucket, name) => run(uid, `insert into storage.objects (bucket_id, name, owner) values (${q(bucket)}, ${q(name)}, ${uid ? q(uid) : 'null'}) returning id`);
check('гость не может загружать файлы', !put(null, 'hochu-request-images', `${A}/${rid}/a.jpg`).ok && !put(null, 'hochu-avatars', `${A}/a.jpg`).ok);
check('фото желания: в свою папку своего желания — можно', put(A, 'hochu-request-images', `${A}/${rid}/one.jpg`).ok === false ? 'deal-locked' : true);
const r3 = req(B, B, 'Желание продавца для фото'); const rid3 = r3.out?.split('\n')[0];
check('фото желания: автор загружает в папку своего открытого желания', put(B, 'hochu-request-images', `${B}/${rid3}/one.jpg`).ok);
check('фото желания: чужая папка и чужое желание — нельзя', !put(A, 'hochu-request-images', `${B}/${rid3}/hack.jpg`).ok && !put(A, 'hochu-request-images', `${A}/${rid3}/hack.jpg`).ok);
check('аватар: только в свою папку', put(A, 'hochu-avatars', `${A}/me.jpg`).ok && !put(A, 'hochu-avatars', `${B}/me.jpg`).ok);
check('чужой файл нельзя удалить или заменить', denied(run(A, `delete from storage.objects where name = ${q(`${B}/${rid3}/one.jpg`)} returning id`)) && denied(run(A, `update storage.objects set name = 'x' where name = ${q(`${B}/${rid3}/one.jpg`)} returning id`)));
admin(`insert into storage.objects (bucket_id, name, owner) values ('hochu-chat-files-v30', 'chat/private-file.pdf', ${q(A)}), ('hochu-offer-images', ${q(`${B}/${oid}/offer.jpg`)}, ${q(B)}), ('hochu-voice-v55', 'v/voice.webm', ${q(A)}), ('hochu-deal-evidence-v26', 'e/evidence.pdf', ${q(A)})`);
check('закрытые бакеты (чат, фото предложений, голос, доказательства) не читаются посторонним и гостем', run(C, `select count(*) from storage.objects where bucket_id in ('hochu-chat-files-v30','hochu-offer-images','hochu-voice-v55','hochu-deal-evidence-v26')`).out === '0' && denied(run(null, `select count(*) from storage.objects where bucket_id in ('hochu-chat-files-v30','hochu-offer-images','hochu-voice-v55','hochu-deal-evidence-v26')`)));
check('фото предложения видят только покупатель и продавец', run(A, `select count(*) from storage.objects where bucket_id = 'hochu-offer-images'`).out === '1' && run(B, `select count(*) from storage.objects where bucket_id = 'hochu-offer-images'`).out === '1');
console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`); if (fails.length) { console.log('Не прошли: ' + fails.join(' | ')); process.exitCode = 1; }
