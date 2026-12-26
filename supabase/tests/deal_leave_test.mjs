// Новый аудит, п. 458: участник удалил аккаунт посреди сделки — вторая сторона узнаёт, желание открыто, сумма и дата остаются.
//   STAND_DB=<стенд> node supabase/tests/deal_leave_test.mjs
import { q, admin, run, mkUser, tally, refused, json, elder, growth, step, view, deal, wish, offer, pick, calm, drain, dealOf } from './deal_lib.mjs';
const { check, done } = tally('deal_leave');
const [A, B, C, X, M] = ['buyer', 'seller', 'second', 'outsider', 'moderator'].map(mkUser);
elder(A, B, C, X, M);
admin(`insert into public.hochu_admins (user_id) values (${q(M)})`);
admin(`update public.profiles set display_name = 'Имя Ушедшего' where id = ${q(B)}`);
/* Те же шаги, что у серверной функции удаления: начало → список файлов → стирание → аккаунт → завершение. */
const work = (action, data) => admin(`select hochu_deletion_private.worker(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`);
function leave(id) {
  const job = JSON.parse(work('begin', { user_id: id, token: 'a'.repeat(64) })).id;
  work('prepare', { id: job }); work('ack', { id: job, files: JSON.parse(work('files', { id: job })) }); work('purge', { id: job });
  admin(`delete from auth.users where id = ${q(id)}`); work('finish', { id: job });
}
const note = (id, title) => admin(`select body from public.notifications where recipient_id = ${q(id)} and title = ${q(title)} order by created_at desc limit 1`);
const archive = (id, role, more = {}) => json(growth(id, 'archive', { role, status: 'archive', offset: 0, ...more }));
const leaving = id => run(id, 'select public.gimmi_leaving()');

console.log('1. Перед удалением');
const x = { w: wish(A, 'Ищу усилитель') }, other = offer(C, x.w, 5100); x.o = offer(B, x.w, 4680);
pick(A, x.o); x.d = dealOf(x.o); step(A, x.d, 'agree'); step(B, x.d, 'agree');
const y = deal(A, B, 'Ищу проигрыватель', { price: 9000, to: 'shipped' });
const z = deal(A, B, 'Ищу колонки', { price: 700, to: 'shipped' }); step(A, z.d, 'received');
growth(A, 'case_open', { deal_id: y.d, reason: 'Перевёл предоплату 2 000 рублей, продавец молчит' });
y.c = admin(`select id from hochu_growth_private.cases where deal_id = ${q(y.d)}`);
growth(B, 'case_message', { case_id: y.c, body: 'СЛОВА-УШЕДШЕГО отправлю завтра' }); growth(A, 'case_message', { case_id: y.c, body: 'Жду уже неделю' });
let l = json(leaving(B));
check('уходящему: две незаконченные сделки и один спор, завершённой нет', l.deals === 2 && l.claims === 1 && l.items.length === 2 && l.items.some(i => i.title === 'Ищу усилитель' && i.price === 4680 && i.live && !i.claim), l);
check('без сделок — нули', json(leaving(X)).deals === 0 && json(leaving(X)).claims === 0);
let r = run(null, 'select public.gimmi_leaving()'); check('гостю закрыто', refused(r, 'permission denied for function gimmi_leaving'), r);

console.log('2. Продавец удалил аккаунт');
const tickets = () => admin(`select count(*) from hochu_service_private.tickets where owner_id = ${q(A)}`);
leave(B); drain();
check('аккаунт стёрт, сделок с ним нет', admin(`select (select count(*) from auth.users where id = ${q(B)}) + (select count(*) from public.deals where buyer_id = ${q(A)})`) === '0');
const told = admin(`select string_agg(body, ' | ' order by body) from public.notifications where recipient_id = ${q(A)} and title = 'Продавец удалил аккаунт'`);
check('покупателю: сделка закрыта, что делать, желание открыто', told.includes('Сделка «Ищу усилитель» на 4 680 ₽ закрыта. Если ты уже заплатил — напиши в поддержку. Желание снова открыто, можно выбрать другого.'), told);
check('о завершённой сделке не пишем', !told.includes('колонки') && told.split(' | ').length === 2, told);
check('уведомление ведёт к желанию', admin(`select count(*) from public.notifications where recipient_id = ${q(A)} and title = 'Продавец удалил аккаунт' and request_id = ${q(x.w)}`) === '1');
const a = archive(A, 'buyer');
check('в архиве — что, сумма, дата', a.departed.length === 2 && a.departed.some(i => i.title === 'Ищу усилитель' && i.price === 4680 && i.selected_at && !i.ticket), a.departed);
check('имени, номера и слов ушедшего нет нигде', !JSON.stringify(a).includes(B) && !JSON.stringify(a).includes('Имя Ушедшего')
  && admin(`select count(*) from gimmi_market.departed d where d::text like '%' || ${q(B)} || '%'`) === '0' && admin(`select count(*) from hochu_service_private.replies where body like '%СЛОВА-УШЕДШЕГО%' or body like '%Имя Ушедшего%'`) === '0');
check('в чужом архиве, в продажах и при другом поиске записи нет', !archive(X, 'buyer').departed.length && !archive(A, 'seller').departed.length && !archive(A, 'buyer', { search: 'холодильник' }).departed.length && archive(A, 'buyer', { search: 'усилит' }).departed.length === 1);
check('остальному продавцу — «Цена ещё в силе?»', /ещё в силе\?/.test(note(C, 'Покупатель снова выбирает')), note(C, 'Покупатель снова выбирает'));
r = pick(A, other); check('второй продавец выбирается', r.ok && view(A, dealOf(other)).stage === 'selected', r);

console.log('3. Открытый спор — в поддержку');
const reply = admin(`select r.body from hochu_service_private.replies r join hochu_service_private.tickets t on t.id = r.ticket_id where t.owner_id = ${q(A)}`);
check('обращение от покупателя: сделка, сумма, его слова', tickets() === '1' && /Ищу проигрыватель» на 9 000 ₽.*Перевёл предоплату 2 000 рублей.*Жду уже неделю/s.test(reply), reply);
check('модератору — уведомление, номер обращения — у покупателя', /участник спора удалил аккаунт/.test(note(M, 'Поддержка · новое обращение')) && /Спор передан в поддержку: обращение №\d+/.test(told) && a.departed.some(i => i.ticket), told);

console.log('4. Уходит покупатель');
const v = deal(X, C, 'Ищу торшер', { price: 1500, to: 'agreed' });
leave(X); drain();
check('продавцу: сделка закрыта, про желание не обещаем', note(C, 'Покупатель удалил аккаунт') === 'Сделка «Ищу торшер» на 1 500 ₽ закрыта. Если ты уже отправил товар — напиши в поддержку. Сумма и дата — в архиве сделок.', note(C, 'Покупатель удалил аккаунт'));
check('запись — в архиве продаж', archive(C, 'seller').departed.length === 1 && archive(C, 'seller').departed[0].title === 'Ищу торшер' && v.d);

console.log('5. Остатков нет, сбой записи удаление не останавливает');
check('проверка остатков пуста', admin('select count(*) from gimmi_core.deletion_gaps()') === '0', admin('select * from gimmi_core.deletion_gaps()'));
const D = mkUser('fifth'); elder(D); const w = deal(D, C, 'Ищу стул', { to: 'agreed' });
admin(`create function public.leave_test_fail() returns trigger language plpgsql as $$ begin raise exception 'сбой'; end $$; create trigger leave_test_fail before insert on gimmi_market.departed for each row execute function public.leave_test_fail()`);
leave(C);
admin('drop trigger leave_test_fail on gimmi_market.departed; drop function public.leave_test_fail()');
check('аккаунт удалён, владельцу — сигнал', admin(`select count(*) from auth.users where id = ${q(C)}`) === '0' && /Удаление аккаунта продолжено/.test(note(M, 'Запись о сделке ушедшего не сохранилась')) && w.d);
calm(); leave(A);
check('записи и обращения стираются вместе с аккаунтом хозяина', admin(`select (select count(*) from gimmi_market.departed) + (select count(*) from hochu_service_private.tickets)`) === '0');
check('клиенту таблица и внутренние функции закрыты', ['anon', 'authenticated'].every(x => admin(`select has_table_privilege('${x}', 'gimmi_market.departed', 'select') or has_function_privilege('${x}', 'gimmi_market.leave(uuid)', 'execute') or has_function_privilege('${x}', 'gimmi_market.leave_done()', 'execute')`) === 'f'));
done();
