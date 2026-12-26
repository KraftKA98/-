// Серверные проверки раздела «Идём вместе» с авансом, на локальной тестовой базе (см. reset_local_db.sh).
// Провайдер оплаты имитируется: уведомления отправляет сам тест от серверной роли. Реальных денег нет.
// Запуск: bash supabase/tests/reset_local_db.sh && node supabase/tests/meet_v102_test.mjs
import { execFile, execFileSync } from 'node:child_process';

const env = { ...process.env, PGHOST: process.env.PGHOST || '127.0.0.1', PGPORT: process.env.PGPORT || '54329', PGUSER: process.env.PGUSER || 'postgres', PGDATABASE: process.env.STAND_DB || process.env.PGDATABASE || 'gimi_test' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const psql = sql => execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const admin = psql;
// Предел 20 действий в минуту на человека (новый аудит, п. 589) длинному сценарию не мешает: перед действием счётчик этого человека
// обнуляется. Сам предел проверяет meet_rules_test.mjs.
const as = uid => uid === 'service' ? 'set role service_role;' : uid ? `delete from gimi_launch_private.rate_windows where actor = ${q(uid)}; set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid }))}, false);` : 'set role anon;';
const last = out => out.split('\n').filter(Boolean).pop() || '';
const fail = error => ({ error: String(error.stderr || error.message || error).replace(/^.*ERROR:\s*/s, '').split('\n')[0] });
function run(uid, sql, json = true) { try { const out = last(psql(`${as(uid)} ${sql};`)); return json ? JSON.parse(out) : out; } catch (error) { return json ? fail(error) : 'ERROR: ' + fail(error).error; } }
function runAsync(uid, sql, hold = 0) {
  const text = hold ? `${as(uid)} begin; ${sql}; select pg_sleep(${hold}); commit;` : `${as(uid)} ${sql};`;
  return new Promise(resolve => execFile('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', text], { env, encoding: 'utf8' }, (error, stdout, stderr) => {
    try { resolve(error ? fail({ stderr }) : JSON.parse(stdout.split('\n').filter(line => line.startsWith('{')).pop())); } catch { resolve({ error: 'parse ' + stdout }); }
  }));
}
const call = (action, data) => `select public.gimi_meet_v101(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`;
// Запись, резерв и начало оплаты требуют двух подтверждений; в общих сценариях их даёт взрослый участник. Поле bare — вызов без них.
const RULES = '2026-12-03';
const withConsent = (action, data) => ['pay_start', 'reserve', 'confirm'].includes(action) && !data.bare && !('adult' in data) ? { ...data, adult: true, rules: true, rules_version: RULES } : (({ bare, ...rest }) => rest)(data);
const act = (uid, action, data = {}) => run(uid, call(action, withConsent(action, data)));
const actAsync = (uid, action, data = {}, hold = 0) => runAsync(uid, call(action, withConsent(action, data)), hold);
const get = (uid, id) => run(uid, `select public.gimi_meet_get_v101(${q(id)}::uuid)`);
const feed = (uid, args = '') => run(uid, `select public.gimi_meet_feed_v101(${args})`);
const notes = uid => admin(`select coalesce(string_agg(title, ' | ' order by created_at), '') from public.notifications where recipient_id = ${q(uid)}`);
// Уведомление провайдера приходит на сервер от серверной роли — как от обработчика вебхука.
const hook = (eventId, kind, providerId, amount) => run('service', `select public.gimi_meet_pay_webhook_v102(${q(JSON.stringify({ event_id: eventId, kind, payment_id: providerId, amount }))}::jsonb)`, false);
const provider = paymentId => admin(`select provider_payment_id from gimi_meet_private.payments where id = ${q(paymentId)}`);
const payRow = paymentId => admin(`select status from gimi_meet_private.payments where id = ${q(paymentId)}`);
const count = (table, where) => Number(admin(`select count(*) from gimi_meet_private.${table} where ${where}`));
let serial = 0;
// Полный путь участника: удержание места, затем подтверждение оплаты провайдером.
function join(uid, id) { const held = act(uid, 'pay_start', { id }); if (held.result !== 'hold') return held; const p = held.me.payment; return { hook: hook('ev-' + (++serial), 'payment.succeeded', provider(p.id), Number(p.amount)), payment: p.id, ...get(uid, id) }; }

let passed = 0, failed = 0;
function check(name, ok, detail = '') { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + (detail !== '' ? ' — ' + JSON.stringify(detail).slice(0, 500) : '')); } }

admin(`truncate gimi_meet_private.consents, gimi_meet_private.age_blocks; insert into gimi_meet_private.config (key, value) values ('rules_version', '${RULES}') on conflict (key) do update set value = excluded.value`);
admin('truncate gimi_meet_private.payments, gimi_meet_private.provider_events; truncate gimi_meet_private.meets cascade; delete from public.notifications; delete from auth.users;');
admin(`insert into gimi_meet_private.config (key, value) values ('pay_mode', 'test') on conflict (key) do update set value = excluded.value`);
admin(`grant execute on function public.gimi_meet_test_pay_v102(text, uuid) to authenticated`); // на рабочей базе право отозвано (164.2), стенд выдаёт его сам
const people = {};
for (const name of ['author', 'org', 'p1', 'p2', 'p3', 'p4', 'p5', 'outsider']) {
  people[name] = admin(`with u as (insert into auth.users (email) values (${q(name + '@test.local')}) returning id) insert into public.profiles (id, display_name, city) select id, ${q('Тест ' + name)}, 'Екатеринбург' from u returning id`).split('\n')[0];
}
const { author, org, p1, p2, p3, p4, p5, outsider } = people;
const soon = hours => new Date(Date.now() + hours * 3600e3).toISOString();
const terms = (id, price, extra = {}) => ({ id, starts_at: soon(72), confirm_deadline: soon(48), address: 'ул. Ленина, 5, манеж', price, ...extra });
const newMeet = (title, needed, uid = author) => act(uid, 'create', { title, format: 'football', city: 'Екатеринбург', needed, budget: 600 });

console.log('1. «Мне интересно» — бесплатно и без места');
check('гость видит пустую ленту и не может создавать', feed(null).length === 0 && /permission denied/.test(act(null, 'create', { title: 'Футбол', city: 'Екб', needed: 4 }).error || ''));
const meet = newMeet('Футбол в субботу вечером', 3); const id = meet.id;
for (const p of [p1, p2, p3, p4, p5]) act(p, 'interest', { id });
check('счётчик интереса 6, повтор не удваивает', act(p1, 'interest', { id }).interested === 6);
check('интерес можно снять и вернуть', act(p5, 'interest', { id, on: false }).interested === 5 && act(p5, 'interest', { id }).interested === 6);
check('до выбора условий оплатить нельзя', /Условия ещё не выбраны/.test(act(p1, 'pay_start', { id }).error || ''));
const offered = act(org, 'propose', terms(id, 500));
check('предложение ещё не условия: оплата закрыта', /Условия ещё не выбраны/.test(act(p1, 'pay_start', { id }).error || ''));
const chosen = act(author, 'accept', { id, proposal_id: offered.proposals[0].id });
check('аванс и остаток считает сервер: 30% от 500 = 150 и 350', Number(chosen.terms.deposit) === 150 && Number(chosen.terms.rest) === 350, chosen.terms);
check('округление аванса до рубля: 333 → 100', admin('select gimi_meet_private.deposit(333)') === '100');
const idle = get(null, id);
check('интерес не занимает место и не создаёт платёж', idle.interested === 6 && idle.confirmed === 0 && idle.free === 3 && count('payments', 'true') === 0, idle);

console.log('2. Удержание места и подтверждение провайдером');
const held = act(p1, 'pay_start', { id, amount: 1, price: 1 });
check('удержание создано, сумма взята с сервера, а не из запроса', held.result === 'hold' && held.me.state === 'paying' && Number(held.me.payment.amount) === 150 && Number(held.me.payment.rest) === 350, held.me);
check('до ответа провайдера место не считается оплаченным', get(null, id).confirmed === 0 && get(null, id).holding === 1 && get(null, id).free === 2);
check('повторный старт оплаты возвращает то же удержание', act(p1, 'pay_start', { id }).me.payment.id === held.me.payment.id && count('payments', `user_id = ${q(p1)}`) === 1);
const prov1 = provider(held.me.payment.id);
check('уведомление провайдера из браузера отклоняется', /permission denied/.test(run(p1, `select public.gimi_meet_pay_webhook_v102('{}'::jsonb)`, false)) && /permission denied/.test(run(null, `select public.gimi_meet_pay_webhook_v102('{}'::jsonb)`, false)));
check('чужой платёж через тестового провайдера недоступен', /Платёж не найден/.test(run(p2, `select public.gimi_meet_test_pay_v102('succeed', ${q(held.me.payment.id)}::uuid)`, false)));
check('провайдер подтвердил оплату — место оплачено', hook('pay-1', 'payment.succeeded', prov1, 150) === 'paid' && get(p1, id).me.state === 'confirmed' && get(null, id).confirmed === 1);
check('то же уведомление повторно ничего не меняет', hook('pay-1', 'payment.succeeded', prov1, 150) === 'duplicate');
check('другое уведомление о той же оплате не дублирует место', hook('pay-1b', 'payment.succeeded', prov1, 150) === 'already_processed' && count('confirmations', `meet_id = ${q(id)}`) === 1 && count('payments', `status = 'paid'`) === 1);
check('участник уведомлён об оплате места', /Место оплачено/.test(notes(p1)));

console.log('3. Отказ от оплаты, сбой и истёкшее время освобождают место');
let h = act(p2, 'pay_start', { id });
check('отказ от оплаты освобождает место', act(p2, 'pay_cancel', { id }).me.state === null && get(null, id).free === 2 && payRow(h.me.payment.id) === 'cancelled');
h = act(p2, 'pay_start', { id });
check('сбой оплаты освобождает место', hook('fail-1', 'payment.failed', provider(h.me.payment.id), 150) === 'failed' && get(null, id).free === 2 && get(p2, id).me.state === null);
h = act(p2, 'pay_start', { id });
admin(`update gimi_meet_private.payments set hold_until = now() - interval '1 second' where id = ${q(h.me.payment.id)}`);
check('истёкшее удержание освобождает место', get(null, id).free === 2 && get(p2, id).me.state === null && get(p2, id).me.payment.status === 'expired' && payRow(h.me.payment.id) === 'expired');
check('после истечения можно начать оплату заново', join(p2, id).me.state === 'confirmed' && get(null, id).confirmed === 2);

console.log('4. Последнее место');
const first = actAsync(p3, 'pay_start', { id }, 1.2);
await new Promise(resolve => setTimeout(resolve, 400));
const [a, b] = await Promise.all([first, actAsync(p4, 'pay_start', { id })]);
check('двое одновременно на последнее место: удержание получил один', a.result === 'hold' && b.result === 'full', [a.result || a.error, b.result || b.error]);
check('второму предложен резерв без оплаты', act(p4, 'reserve', { id }).me.state === 'reserve' && count('payments', `user_id = ${q(p4)}`) === 0);
// Оплата пришла после истечения удержания, а место уже занято другим.
admin(`update gimi_meet_private.payments set hold_until = now() - interval '1 second' where id = ${q(a.me.payment.id)}`);
check('место освободилось — первый из резерва оплатил его', join(p4, id).me.state === 'confirmed' && get(null, id).confirmed === 3 && get(null, id).status === 'group_ready');
check('поздняя оплата не перезаписывает чужое место: запущен возврат', hook('late-1', 'payment.succeeded', provider(a.me.payment.id), 150) === 'refund_started' && payRow(a.me.payment.id) === 'refund_pending' && get(null, id).confirmed === 3 && get(p4, id).me.state === 'confirmed' && get(p3, id).me.state === null);
check('до подтверждения провайдера возврат не считается завершённым', get(p3, id).me.payment.status === 'refund_pending' && /Возврат аванса оформляется/.test(notes(p3)) && !/Аванс возвращён/.test(notes(p3)));
check('провайдер подтвердил возврат — «Возвращено»', hook('ref-1', 'refund.succeeded', provider(a.me.payment.id), 150) === 'refunded' && get(p3, id).me.payment.status === 'refunded' && /Аванс возвращён/.test(notes(p3)));
check('повторное уведомление о возврате не дублирует его', hook('ref-1', 'refund.succeeded', provider(a.me.payment.id), 150) === 'duplicate' && hook('ref-1b', 'refund.succeeded', provider(a.me.payment.id), 150) === 'ignored' && (notes(p3).match(/Аванс возвращён/g) || []).length === 1);
// Массовая гонка: 12 человек на 3 места.
const crowd = newMeet('Картинг в воскресенье', 3);
act(author, 'propose', terms(crowd.id, 1500));
const racers = [];
for (let i = 0; i < 12; i += 1) racers.push(admin(`insert into auth.users (email) values ('racer${i}@test.local') returning id`).split('\n')[0]);
const race = await Promise.all(racers.map(uid => actAsync(uid, 'pay_start', { id: crowd.id })));
check('12 одновременных стартов оплаты на 3 места: удержаний ровно 3', race.filter(item => item.result === 'hold').length === 3 && race.filter(item => item.result === 'full').length === 9, race.map(item => item.result || item.error));
const winners = racers.filter((uid, index) => race[index].result === 'hold');
const paidAll = await Promise.all(winners.map((uid, index) => runAsync('service', `select to_jsonb(public.gimi_meet_pay_webhook_v102(${q(JSON.stringify({ event_id: 'race-' + index, kind: 'payment.succeeded', payment_id: provider(race[racers.indexOf(uid)].me.payment.id), amount: 450 }))}::jsonb))`)));
check('одновременные подтверждения оплат: мест ровно 3, группа собрана', count('confirmations', `meet_id = ${q(crowd.id)} and state = 'confirmed'`) === 3 && get(null, crowd.id).status === 'group_ready', paidAll);
check('поздняя оплата при свободном месте засчитывается', (() => {
  const w = newMeet('Поздняя оплата со свободным местом', 3); act(author, 'propose', terms(w.id, 500));
  const x = act(p1, 'pay_start', { id: w.id }); admin(`update gimi_meet_private.payments set hold_until = now() - interval '1 second' where id = ${q(x.me.payment.id)}`);
  return hook('late-free', 'payment.succeeded', provider(x.me.payment.id), 150) === 'paid' && get(p1, w.id).me.state === 'confirmed';
})());
check('сумма не совпала с авансом — возврат, место не выдано', (() => {
  const w = newMeet('Неверная сумма', 3); act(author, 'propose', terms(w.id, 500));
  const x = act(p1, 'pay_start', { id: w.id });
  return hook('bad-sum', 'payment.succeeded', provider(x.me.payment.id), 15) === 'refund_started' && get(null, w.id).confirmed === 0;
})());

console.log('5. Резерв и отказ с возвратом');
check('мест нет: новичку резерв, оплаты нет', act(p5, 'pay_start', { id }).result === 'full' && act(p5, 'reserve', { id }).me.reserve_rank === 1 && count('payments', `user_id = ${q(p5)}`) === 0);
const p1pay = get(p1, id).me.payment.id;
const left = act(p1, 'decline', { id });
check('отказ до срока сбора: место свободно, запущен полный возврат', left.me.state === null && left.me.payment.status === 'refund_pending' && Number(left.me.payment.amount) === 150 && left.confirmed === 2 && left.status === 'terms_set', left.me);
check('первый из резерва уведомлён и видит место', /Освободилось место/.test(notes(p5)) && get(p5, id).me.spot_open === true);
check('новичок не обходит резерв', act(outsider, 'pay_start', { id }).result === 'full');
check('резерв оплатил место — группа снова собрана', join(p5, id).me.state === 'confirmed' && get(null, id).status === 'group_ready');
check('«Возвращено» только после подтверждения возврата', payRow(p1pay) === 'refund_pending' && run(p1, `select public.gimi_meet_test_pay_v102('refund_done', ${q(p1pay)}::uuid)`, false) === 'refunded' && get(p1, id).me.payment.status === 'refunded');

console.log('6. Права и приватность');
const publicJson = JSON.stringify(get(null, id)) + JSON.stringify(feed(null)) + JSON.stringify(get(outsider, id));
check('в публичной карточке нет контактов, имён и чужих платежей', !/79990000000|test\.local|people|"payment":\{/.test(publicJson));
check('автор и организатор видят имена без контактов и сумм', get(author, id).people.length === 3 && get(org, id).people.length === 3 && !/79990000000|test\.local|amount/.test(JSON.stringify(get(author, id).people)));
check('таблицы платежей закрыты от клиентов', /permission denied/.test(run(p1, 'select count(*) from gimi_meet_private.payments', false)) && /permission denied/.test(run(p1, `select gimi_meet_private.provider_event('x','payment.succeeded','y',1)`, false)));
check('участник не меняет условия, посторонний не отмечает бронь и не отменяет', /только организатор/.test(act(p2, 'change_terms', { id, price: 1 }).error || '') && /автор или организатор/.test(act(outsider, 'mark_booked', { id }).error || '') && /только автор/.test(act(outsider, 'cancel', { id }).error || ''));
check('старое подтверждение без аванса отклоняется', /авансом/.test(act(outsider, 'confirm', { id: crowd.id }).error || '') || act(outsider, 'confirm', { id: crowd.id }).result === 'full');

console.log('7. Изменение условий после оплаты');
const changed = act(org, 'change_terms', { id, price: 600 });
check('цена изменена: оплаченные места не перенесены молча', Number(changed.terms.price) === 600 && Number(changed.terms.deposit) === 180 && changed.confirmed === 0 && changed.status === 'terms_set', changed.terms);
check('оплативший видит новые условия и ждёт своего решения', get(p2, id).me.state === 'stale_paid' && /Условия изменились/.test(notes(p2)));
check('места оплативших придержаны до их решения', get(null, id).free === 0 && act(outsider, 'pay_start', { id }).result === 'full');
const again = act(p2, 'reconfirm', { id });
check('согласие с новыми условиями: аванс засчитан, остаток пересчитан', again.me.state === 'confirmed' && Number(again.me.payment.amount) === 150 && Number(again.me.payment.rest) === 450, again.me);
const refused = act(p4, 'decline', { id });
check('отказ после изменения условий — полный возврат', refused.me.payment.status === 'refund_pending' && /изменения условий/.test(refused.me.payment.reason) && get(null, id).free === 1);
check('изменение только примечания ничего не сбрасывает', act(org, 'change_terms', { id, note: 'Вход со двора' }).terms.version === changed.terms.version);
h = act(p3, 'pay_start', { id });
act(org, 'change_terms', { id, price: 650 });
check('условия изменились во время оплаты: удержание снято, деньги вернутся', payRow(h.me.payment.id) === 'cancelled' && hook('mid-change', 'payment.succeeded', provider(h.me.payment.id), 180) === 'refund_started' && get(p3, id).me.state === null);
act(p2, 'reconfirm', { id });

console.log('8. Срок сбора, отмена, площадка не подтвердила');
admin(`update gimi_meet_private.proposals set confirm_deadline = now() - interval '1 minute' where meet_id = ${q(id)} and status = 'accepted'`);
const expired = get(p2, id);
check('группа не набралась к сроку: встреча закрыта, запущен полный возврат всем', expired.status === 'expired' && expired.me.payment.status === 'refund_pending' && count('payments', `meet_id = ${q(id)} and status = 'paid'`) === 0 && count('payments', `meet_id = ${q(id)} and status = 'refund_pending'`) >= 3, expired.me);
check('оплативший прежние условия и не ответивший тоже получает возврат', get(p5, id).me.payment.status === 'refund_pending');
const c1 = newMeet('Отмена с авансами', 2); act(author, 'propose', terms(c1.id, 400)); join(p1, c1.id); const c1hold = act(p2, 'pay_start', { id: c1.id });
const cancelled = act(author, 'cancel', { id: c1.id, reason: 'Поле закрыто' });
check('автор отменил: оплатившим возврат, удержания сняты', cancelled.status === 'cancelled' && get(p1, c1.id).me.payment.status === 'refund_pending' && payRow(c1hold.me.payment.id) === 'cancelled' && /Встреча отменена/.test(notes(p1)));
check('оплата, пришедшая после отмены, возвращается', hook('after-cancel', 'payment.succeeded', provider(c1hold.me.payment.id), 120) === 'refund_started');
const c2 = newMeet('Зал не подтвердился', 2); const c2offer = act(org, 'propose', terms(c2.id, 400)); act(author, 'accept', { id: c2.id, proposal_id: c2offer.proposals[0].id });
join(p1, c2.id); join(p2, c2.id);
check('группа собрана, но «Забронировано» ещё нет', get(null, c2.id).status === 'group_ready');
check('участник не может объявить, что площадка отказала', /автор или организатор/.test(act(p1, 'no_booking', { id: c2.id }).error || ''));
const noHall = act(org, 'no_booking', { id: c2.id });
check('площадка не подтвердила бронь: закрыто, всем полный возврат', noHall.status === 'cancelled' && /не подтвердила/.test(noHall.closed_reason) && count('payments', `meet_id = ${q(c2.id)} and status = 'refund_pending'`) === 2);
const c3 = newMeet('Отзыв условий', 2); const c3offer = act(org, 'propose', terms(c3.id, 400)); act(author, 'accept', { id: c3.id, proposal_id: c3offer.proposals[0].id }); join(p1, c3.id);
const back = act(org, 'withdraw', { id: c3.id, proposal_id: c3offer.proposals[0].id });
check('организатор отозвал условия: сбор возвращается, аванс возвращается', back.status === 'gathering' && back.terms === null && get(p1, c3.id).me.payment.status === 'refund_pending');

console.log('9. Бронь, завершение, «Собраться снова», бесплатная встреча, выключенная оплата');
const d = newMeet('Доиграем до конца', 2); act(author, 'propose', terms(d.id, 500)); join(p1, d.id); join(p2, d.id);
check('бронь отмечается только вручную', get(null, d.id).status === 'group_ready' && act(author, 'mark_booked', { id: d.id }).status === 'booked' && /Забронировано/.test(notes(p1)));
admin(`update gimi_meet_private.proposals set confirm_deadline = now() - interval '1 minute' where meet_id = ${q(d.id)}`);
check('после срока сбора отказ с возвратом недоступен, аванс не возвращается сам', /уже недоступен/.test(act(p1, 'decline', { id: d.id }).error || '') && get(p1, d.id).me.payment.status === 'paid' && get(null, d.id).status === 'booked');
admin(`update gimi_meet_private.proposals set starts_at = now() - interval '1 hour', confirm_deadline = now() - interval '2 hours' where meet_id = ${q(d.id)}`);
check('автор отметил, что встреча состоялась', act(author, 'mark_done', { id: d.id }).status === 'done');
const rep = act(author, 'repeat', { id: d.id });
check('«Собраться снова»: новое желание без подтверждений и платежей', rep.id !== d.id && rep.confirmed === 0 && rep.interested === 1 && rep.terms === null && count('payments', `meet_id = ${q(rep.id)}`) === 0);
const freeMeet = newMeet('Бесплатная прогулка', 2, outsider); act(outsider, 'propose', terms(freeMeet.id, 0));
const freeJoin = act(p1, 'pay_start', { id: freeMeet.id });
check('бесплатная встреча: место без оплаты', freeJoin.result === 'confirmed' && Number(freeJoin.terms.deposit) === 0 && count('payments', `meet_id = ${q(freeMeet.id)}`) === 0);
admin(`update gimi_meet_private.config set value = 'off' where key = 'pay_mode'`);
const offMeet = newMeet('Оплата выключена', 2, outsider); act(outsider, 'propose', terms(offMeet.id, 500));
check('оплата выключена: место не выдаётся, платёж не создаётся', /пока не подключена/.test(act(p1, 'pay_start', { id: offMeet.id }).error || '') && count('payments', `meet_id = ${q(offMeet.id)}`) === 0 && get(null, offMeet.id).pay_mode === 'off');
check('тестовый провайдер при выключенной оплате не работает', /выключена/.test(run(p1, `select public.gimi_meet_test_pay_v102('succeed', ${q(p1pay)}::uuid)`, false)));
admin(`insert into gimi_meet_private.config (key, value) values ('pay_mode', 'test') on conflict (key) do update set value = excluded.value`);
check('фильтры ленты и «Мои» работают', feed(null, `'екатеринбург', 'football'`).length > 0 && feed(null, `'Москва'`).length === 0 && feed(p2, `null, null, 'mine'`).some(item => item.id === id) && !feed(outsider, `null, null, 'mine'`).some(item => item.id === id));
check('ни один платёж не оказался в двух действующих статусах сразу', admin(`select count(*) from (select meet_id, user_id from gimi_meet_private.payments where status in ('pending', 'paid') group by 1, 2 having count(*) > 1) x`) === '0');
check('подтверждённых мест нигде не больше, чем нужно', admin(`select count(*) from gimi_meet_private.meets m where (select count(*) from gimi_meet_private.confirmations c where c.meet_id = m.id and c.state = 'confirmed' and c.terms_version = m.terms_version) > m.needed`) === '0');

console.log('Срок сбора, история и название (105)');
const strict = newMeet('Срок сбора строго раньше начала', 3, p5);
const sameTime = soon(72);
check('срок сбора на время начала отклоняется', /раньше начала встречи/.test(act(org, 'propose', { id: strict.id, starts_at: sameTime, confirm_deadline: sameTime, address: 'ул. Ленина, 5', price: 500 }).error || ''));
check('срок сбора позже начала отклоняется', /раньше начала встречи/.test(act(org, 'propose', terms(strict.id, 500, { confirm_deadline: soon(80) })).error || ''));
const strictTerms = act(p5, 'propose', terms(strict.id, 500));
check('срок раньше начала принимается, признака ошибки нет', strictTerms.status === 'terms_set' && strictTerms.terms.deadline_invalid === false, strictTerms.error || strictTerms.terms);
const seated = join(p1, strict.id);
admin(`update gimi_meet_private.proposals set confirm_deadline = starts_at where meet_id = ${q(strict.id)}`);
const broken = get(p2, strict.id);
check('старая запись помечена: срок нужно исправить', broken.terms.deadline_invalid === true);
check('по старой записи новые места не выдаются', /исправить условия/.test(act(p2, 'pay_start', { id: strict.id }).error || '') && /исправить условия/.test(act(p2, 'reserve', { id: strict.id }).error || '') && count('payments', `meet_id = ${q(strict.id)} and user_id = ${q(p2)}`) === 0);
check('время за организатора не подставляется', admin(`select confirm_deadline = starts_at from gimi_meet_private.proposals where meet_id = ${q(strict.id)}`) === 't');
const fixedTerms = act(p5, 'change_terms', { id: strict.id, confirm_deadline: soon(40) });
check('исправление одного срока не сбрасывает оплаченное место', fixedTerms.terms.deadline_invalid === false && fixedTerms.confirmed === 1 && get(p1, strict.id).me.state === 'confirmed' && payRow(seated.payment) === 'paid', fixedTerms.error || fixedTerms.confirmed);
check('после исправления место снова можно занять', act(p2, 'pay_start', { id: strict.id }).result === 'hold');
check('название меняет только автор, сервер сам его не трогает', /только автор/.test(act(p1, 'rename', { id: strict.id, title: 'Чужое название' }).error || '') && act(p5, 'rename', { id: strict.id, title: 'Футбол в воскресенье' }).title === 'Футбол в воскресенье' && /от 4 до 120/.test(act(p5, 'rename', { id: strict.id, title: 'А' }).error || ''));
const gone = newMeet('Отменённая для истории', 2, p5); act(p5, 'cancel', { id: gone.id, reason: 'Проверка истории' });
check('в общей ленте только актуальные встречи', !feed(null).some(item => ['done', 'cancelled', 'expired'].includes(item.status)) && !feed(null).some(item => item.id === gone.id) && feed(null).some(item => item.id === strict.id));
check('отменённая встреча есть в истории и открывается по ссылке', feed(null, `null, null, 'history'`).some(item => item.id === gone.id) && feed(null, `null, null, 'history'`).every(item => ['done', 'cancelled', 'expired'].includes(item.status)) && get(null, gone.id).status === 'cancelled');

console.log('18+, правила участия и книжный клуб (106)');
const club = act(outsider, 'create', { title: 'Книжный клуб: обсуждаем роман', format: 'book', city: 'Екатеринбург', needed: 3 });
check('формат «Книжный клуб» принимается', club.format === 'book', club.error || club.format);
check('старый формат «Картинг» по-прежнему хранится и читается', act(outsider, 'create', { title: 'Старый картинг', format: 'karting', city: 'Екатеринбург', needed: 3 }).format === 'karting');
check('фильтр «Книжный клуб» не показывает картинг', feed(null, `null, 'book'`).length === 1 && feed(null, `null, 'book'`)[0].id === club.id && feed(null, `null, 'karting'`).some(item => item.title === 'Старый картинг'));
act(outsider, 'propose', terms(club.id, 600));
const before = count('consents', '1=1');
check('без подтверждения возраста место не выдаётся', /исполнилось 18 лет/.test(act(p3, 'pay_start', { id: club.id, bare: true }).error || '') && /исполнилось 18 лет/.test(act(p3, 'pay_start', { id: club.id, rules: true, rules_version: RULES, adult: false }).error || ''));
check('без принятия правил место не выдаётся', /Прими правила участия/.test(act(p3, 'pay_start', { id: club.id, adult: true, rules: false, rules_version: RULES }).error || ''));
check('со старой версией правил место не выдаётся', /обновились/.test(act(p3, 'pay_start', { id: club.id, adult: true, rules: true, rules_version: '2020-01-01' }).error || ''));
check('резерв тоже требует оба подтверждения', /исполнилось 18 лет/.test(act(p3, 'reserve', { id: club.id, bare: true }).error || ''));
check('отказы ничего не записали: ни платежа, ни согласия', count('payments', `meet_id = ${q(club.id)}`) === 0 && count('consents', '1=1') === before);
const adultHold = act(p3, 'pay_start', { id: club.id });
check('взрослый с обеими галочками получает удержание; версия правил и время сохранены', adultHold.result === 'hold' && adultHold.rules_version === RULES && admin(`select rules_version || '|' || (accepted_at > now() - interval '1 minute') from gimi_meet_private.consents where user_id = ${q(p3)} and meet_id = ${q(club.id)}`) === RULES + '|true');
admin(`update gimi_meet_private.config set value = '2027-01-10' where key = 'rules_version'`);
check('после обновления правил прежнее согласие не действует для новой записи', /обновились/.test(act(p4, 'pay_start', { id: club.id }).error || '') && get(p4, club.id).rules_version === '2027-01-10' && act(p4, 'pay_start', { id: club.id, adult: true, rules: true, rules_version: '2027-01-10' }).result === 'hold');
admin(`insert into gimi_meet_private.age_blocks (user_id, note) values (${q(p5)}, 'тест')`);
check('подтверждённо младше 18: не допускается даже с галочками', /только с 18 лет/.test(act(p5, 'pay_start', { id: club.id, adult: true, rules: true, rules_version: '2027-01-10' }).error || '') && /только с 18 лет/.test(act(p5, 'reserve', { id: club.id, adult: true, rules: true, rules_version: '2027-01-10' }).error || '') && get(p5, club.id).me.minor === true && get(p4, club.id).me.minor === false);
check('ему доступны просмотр и «Мне интересно»', act(p5, 'interest', { id: club.id }).me.interested === true);
check('признак возраста не виден другим и гостю', get(null, club.id).me == null && !JSON.stringify(get(p4, club.id)).includes(p5));
check('таблицы согласий и отметок возраста закрыты от браузера', /permission denied/.test(run(p1, 'select count(*) from gimi_meet_private.consents', false)) && /permission denied/.test(run(p1, 'select count(*) from gimi_meet_private.age_blocks', false)));

console.log('«Позовите на следующую» (107)');
const nx = (uid, action, id) => run(uid, `select public.gimi_meet_next_v107(${q(action)}, ${q(id)}::uuid)`);
const nNotes = uid => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(uid)} and title = 'Идём вместе: новый сбор'`));
admin(`truncate gimi_meet_private.next_subs; update gimi_meet_private.meets set status = 'cancelled' where status in ('gathering', 'terms_set', 'group_ready', 'booked')`);
const base = act(outsider, 'create', { title: 'Поход на Каменные палатки', format: 'hike', city: 'Екатеринбург', needed: 4 });
check('гость подписаться не может', /Login required|permission denied/.test(nx(null, 'on', base.id).error || ''));
const subCard = nx(p1, 'on', base.id);
check('подписка видна только самому человеку', subCard.me.next === true && get(p2, base.id).me.next === false && get(null, base.id).me == null && subCard.interested === base.interested && subCard.confirmed === 0);
nx(p1, 'on', base.id); nx(p1, 'on', base.id);
const nextRace = await Promise.all([1, 2, 3, 4].map(() => runAsync(p2, `select public.gimi_meet_next_v107('on', ${q(base.id)}::uuid)`)));
check('повторные и одновременные нажатия дают одну активную подписку', count('next_subs', `user_id = ${q(p1)}`) === 1 && count('next_subs', `user_id = ${q(p2)}`) === 1, JSON.stringify(nextRace).slice(0, 300));
check('отмена до отправки', nx(p2, 'off', base.id).me.next === false && count('next_subs', `user_id = ${q(p2)} and status = 'cancelled'`) === 1);
act(outsider, 'rename', { id: base.id, title: 'Поход на Каменные палатки утром' });
act(outsider, 'create', { title: 'Поход в другом городе', format: 'hike', city: 'Пермь', needed: 4 });
act(outsider, 'create', { title: 'Кино в том же городе', format: 'cinema', city: 'Екатеринбург', needed: 4 });
check('правка текущей встречи, другой город и другой формат не уведомляют', nNotes(p1) === 0);
const nextMeet = act(outsider, 'create', { title: 'Поход на Чёртово городище', format: 'hike', city: ' ЕКАТЕРИНБУРГ ', needed: 4 });
check('новая встреча того же формата и города: одно уведомление со ссылкой на неё', nNotes(p1) === 1 && nNotes(p2) === 0 && nNotes(outsider) === 0 && nx(p1, 'target', admin(`select notification_id from gimi_meet_private.next_subs where user_id = ${q(p1)} and status = 'sent'`)).meet_id === nextMeet.id, nextMeet.error);
check('чужое уведомление не раскрывает встречу', nx(p2, 'target', admin(`select notification_id from gimi_meet_private.next_subs where user_id = ${q(p1)} and status = 'sent'`)).meet_id == null);
act(p5, 'create', { title: 'Поход ещё один', format: 'hike', city: 'Екатеринбург', needed: 4 });
check('после отправки подписка завершена: новых уведомлений нет, можно подписаться снова', nNotes(p1) === 1 && get(p1, base.id).me.next === false && nx(p1, 'on', nextMeet.id).me.next === true);
check('таблица подписок закрыта от браузера', /permission denied/.test(run(p1, 'select count(*) from gimi_meet_private.next_subs', false)));

console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`);
process.exit(failed ? 1 : 0);
