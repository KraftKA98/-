// Серверные проверки раздела «Кто со мной?» на локальной тестовой базе.
// Запуск: PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres PGDATABASE=gimi_test node supabase/tests/meet_v101_test.mjs
import { execFile, execFileSync } from 'node:child_process';

const env = { ...process.env, PGHOST: process.env.PGHOST || '127.0.0.1', PGPORT: process.env.PGPORT || '54329', PGUSER: process.env.PGUSER || 'postgres', PGDATABASE: process.env.PGDATABASE || 'gimi_test' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const admin = sql => execFileSync('psql', ['-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', sql], { env, encoding: 'utf8' }).trim();
function script(uid, sql, hold = 0) {
  const who = uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid }))}, false);` : 'set role anon;';
  return hold ? `${who} begin; ${sql}; select pg_sleep(${hold}); commit;` : `${who} ${sql};`;
}
function parse(out) { const lines = out.trim().split('\n').filter(line => line.startsWith('{') || line.startsWith('[')); return JSON.parse(lines[lines.length - 1]); }
function run(uid, sql) {
  try { return parse(execFileSync('psql', ['-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', script(uid, sql)], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); }
  catch (error) { return { error: String(error.stderr || error.message).replace(/^ERROR:\s*/m, '').split('\n').find(line => line.trim()) }; }
}
function runAsync(uid, sql, hold = 0) {
  return new Promise(resolve => execFile('psql', ['-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', script(uid, sql, hold)], { env, encoding: 'utf8' },
    (error, stdout, stderr) => { try { resolve(error ? { error: String(stderr).split('\n')[0] } : parse(stdout)); } catch { resolve({ error: 'parse: ' + stdout }); } }));
}
const act = (uid, action, data = {}) => run(uid, `select public.gimi_meet_v101(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`);
const actAsync = (uid, action, data = {}, hold = 0) => runAsync(uid, `select public.gimi_meet_v101(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`, hold);
const get = (uid, id) => run(uid, `select public.gimi_meet_get_v101(${q(id)}::uuid)`);
const feed = (uid, args = '') => run(uid, `select public.gimi_meet_feed_v101(${args})`);
const notes = uid => admin(`select coalesce(string_agg(title, ' | ' order by created_at), '') from public.notifications where recipient_id = ${q(uid)}`);

let passed = 0, failed = 0;
function check(name, ok, detail = '') { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + (detail ? ' — ' + JSON.stringify(detail) : '')); } }

// ---------- Подготовка ----------
admin('truncate gimi_meet_private.meets cascade; truncate public.notifications; delete from auth.users;');
const people = {};
for (const name of ['author', 'org', 'org2', 'p1', 'p2', 'p3', 'p4', 'p5', 'outsider']) {
  people[name] = admin(`with u as (insert into auth.users (email) values (${q(name + '@test.local')}) returning id) insert into public.profiles (id, display_name, phone) select id, ${q('Тест ' + name)}, '+79990000000' from u returning id`).split('\n')[0];
}
const { author, org, org2, p1, p2, p3, p4, p5, outsider } = people;
const soon = hours => new Date(Date.now() + hours * 3600e3).toISOString();

console.log('1. Гость и создание');
check('гость видит пустую ленту', Array.isArray(feed(null)) && feed(null).length === 0);
check('гость не может создавать', /permission denied/.test(act(null, 'create', { title: 'Футбол', city: 'Екатеринбург', needed: 4 }).error || ''));
check('проверка полей при создании', /Название/.test(act(author, 'create', { title: 'Фу', city: 'Екатеринбург', needed: 4 }).error || ''));
const meet = act(author, 'create', { title: 'Футбол в субботу вечером', format: 'football', city: 'Екатеринбург', time_hint: 'суббота, вечер', budget: 600, needed: 3, description: 'Играем на искусственном поле' });
check('автор создал желание', meet.status === 'gathering' && meet.interested === 1 && meet.is_author === true, meet);
const id = meet.id;
check('гость видит желание в ленте', feed(null).some(item => item.id === id && item.interested === 1 && item.me === null));
check('фильтр по городу и формату', feed(null, `'екатеринбург', 'football'`).length === 1 && feed(null, `'Москва'`).length === 0 && feed(null, `null, 'cinema'`).length === 0);
check('города для фильтра', JSON.stringify(run(null, 'select public.gimi_meet_cities_v101()')) === '["Екатеринбург"]');

console.log('2. Интерес');
check('участник выразил интерес', act(p1, 'interest', { id }).interested === 2);
check('повторный интерес не удваивает счётчик', act(p1, 'interest', { id }).interested === 2);
for (const p of [p2, p3, p4, p5]) act(p, 'interest', { id });
check('счётчик интереса 6', get(null, id).interested === 6);
check('интерес можно снять', act(p5, 'interest', { id, on: false }).interested === 5 && act(p5, 'interest', { id }).interested === 6);
check('подтвердить до выбора условий нельзя', /Условия ещё не выбраны/.test(act(p1, 'confirm', { id }).error || ''));

console.log('3. Предложения и выбор условий');
const terms = { id, starts_at: soon(72), confirm_deadline: soon(48), address: 'ул. Ленина, 5, манеж', price: 550, note: 'Манишки есть' };
check('срок подтверждения позже начала отклоняется', /Срок подтверждения/.test(act(org, 'propose', { ...terms, confirm_deadline: soon(80) }).error || ''));
const withOffer = act(org, 'propose', terms);
check('организатор предложил условия', withOffer.proposals?.length === 1 && withOffer.status === 'gathering', withOffer);
check('второе предложение от того же организатора запрещено', /уже есть предложение/.test(act(org, 'propose', terms).error || ''));
act(org2, 'propose', { ...terms, address: 'пр. Космонавтов, 12', price: 700 });
const two = get(author, id);
check('автор видит два предложения', two.proposals.length === 2);
check('автор получил уведомления о предложениях', (notes(author).match(/Новое предложение условий/g) || []).length === 2);
const offerId = two.proposals.find(item => Number(item.price) === 550).id;
check('чужой не может выбрать условия', /только автор/.test(act(p1, 'accept', { id, proposal_id: offerId }).error || ''));
const accepted = act(author, 'accept', { id, proposal_id: offerId });
check('автор принял предложение', accepted.status === 'terms_set' && accepted.terms?.address === terms.address && accepted.terms.version === 1, accepted);
check('участники уведомлены о выборе условий', /Условия выбраны/.test(notes(p1)));
check('после выбора видны интерес и подтверждения раздельно', get(null, id).interested === 6 && get(null, id).confirmed === 0);

console.log('4. Подтверждения, резерв и гонка за последнее место');
check('p1 подтвердил', act(p1, 'confirm', { id }).result === 'confirmed');
check('повторное подтверждение не занимает второе место', act(p1, 'confirm', { id }).confirmed === 1);
check('p2 подтвердил', act(p2, 'confirm', { id }).confirmed === 2);
// Последнее место: первый запрос удерживает транзакцию открытой, второй приходит в это время.
const first = actAsync(p3, 'confirm', { id }, 1.2);
await new Promise(resolve => setTimeout(resolve, 400));
const second = actAsync(p4, 'confirm', { id });
const [a, b] = await Promise.all([first, second]);
check('последнее место получил один из двоих', a.result === 'confirmed' && b.result === 'full', { a: a.result || a.error, b: b.result || b.error });
const full = get(null, id);
check('подтверждённых ровно столько, сколько мест', full.confirmed === 3 && full.free === 0, full);
check('статус «Группа собрана»', full.status === 'group_ready');
check('подтвердившие уведомлены о сборе группы', /Группа собрана/.test(notes(p1)) && /Группа собрана/.test(notes(author)));
check('опоздавший встал в резерв', act(p4, 'confirm', { id, reserve: true }).me.state === 'reserve');
const r5 = act(p5, 'confirm', { id, reserve: true });
check('второй в резерве видит свою очередь', r5.me.state === 'reserve' && r5.me.reserve_rank === 2 && r5.reserve === 2, r5.me);

// Массовая гонка: 12 человек одновременно на 3 места.
const crowd = act(author, 'create', { title: 'Картинг в воскресенье', format: 'karting', city: 'Екатеринбург', needed: 3, budget: 1500 });
act(author, 'propose', { id: crowd.id, starts_at: soon(72), confirm_deadline: soon(48), address: 'Картинг-центр, трасса 1', price: 1500 });
const racers = [];
for (let i = 0; i < 12; i += 1) racers.push(admin(`insert into auth.users (email) values ('racer${i}@test.local') returning id`).split('\n')[0]);
const race = await Promise.all(racers.map(uid => actAsync(uid, 'confirm', { id: crowd.id })));
const won = race.filter(item => item.result === 'confirmed').length;
check('12 одновременных подтверждений на 3 места: прошло ровно 3', won === 3 && race.filter(item => item.result === 'full').length === 9, race.map(item => item.result || item.error));
check('в базе ровно 3 подтверждения', admin(`select count(*) from gimi_meet_private.confirmations where meet_id = ${q(crowd.id)} and state = 'confirmed'`) === '3');
check('автор организовал сам — условия приняты сразу', get(null, crowd.id).terms.by_author === true);

console.log('5. Отказ освобождает место для резерва');
const afterDecline = act(p1, 'decline', { id });
check('отказ уменьшил число подтверждённых', afterDecline.confirmed === 2 && afterDecline.status === 'terms_set' && afterDecline.me.state === null, afterDecline);
check('первый из резерва уведомлён', /Освободилось место/.test(notes(p4)) && !/Освободилось место/.test(notes(p5)));
check('первый из резерва видит открытое место', get(p4, id).me.spot_open === true && get(p5, id).me.spot_open === false);
check('новичок не может обойти резерв', act(outsider, 'confirm', { id }).result === 'full');
check('второй в резерве не может обойти первого', act(p5, 'confirm', { id }).result === 'reserve');
const promoted = act(p4, 'confirm', { id });
check('первый из резерва подтвердил участие', promoted.result === 'confirmed' && promoted.status === 'group_ready' && promoted.reserve === 1, promoted);

console.log('6. Права и приватность');
const publicJson = JSON.stringify(get(null, id)) + JSON.stringify(feed(null)) + JSON.stringify(get(outsider, id));
check('в публичной карточке нет контактов и списка участников', !/79990000000|test\.local|people/.test(publicJson));
check('автор и организатор видят имена, но не контакты', get(author, id).people.length === 4 && get(org, id).people.length === 4 && !/79990000000|test\.local/.test(JSON.stringify(get(author, id))));
check('чат: автор видит, кому написать; организатор — автора; остальные — никого', get(author, id).proposals.every(item => item.chat_user) && get(org, id).author_chat_user === author
  && !/chat_user/.test(JSON.stringify(get(p2, id)) + JSON.stringify(get(null, id))));
check('участник не может изменить условия', /только организатор/.test(act(p2, 'change_terms', { id, price: 1 }).error || ''));
check('автор не может менять чужие условия', /только организатор/.test(act(author, 'change_terms', { id, price: 1 }).error || ''));
check('посторонний не может отметить бронь', /автор или организатор/.test(act(outsider, 'mark_booked', { id }).error || ''));
check('посторонний не может отменить', /только автор/.test(act(outsider, 'cancel', { id }).error || ''));
check('таблицы закрыты от прямого чтения', /permission denied/.test(run(p1, 'select count(*) from gimi_meet_private.meets').error || ''));
check('служебные функции закрыты', /permission denied/.test(run(p1, `select gimi_meet_private.card(${q(id)}::uuid, null, true)`).error || ''));

console.log('7. Изменение цены сбрасывает подтверждения');
const changed = act(org, 'change_terms', { id, price: 650 });
check('цена изменена, подтверждения сброшены', Number(changed.terms.price) === 650 && changed.confirmed === 0 && changed.reserve === 0 && changed.status === 'terms_set' && changed.terms.version === 2, changed);
check('участник видит просьбу подтвердить заново', get(p2, id).me.state === 'stale' && /Условия изменились/.test(notes(p2)));
check('изменение только примечания ничего не сбрасывает', act(org, 'change_terms', { id, note: 'Вход со двора' }).terms.version === 2);
for (const p of [p2, p3, p4]) act(p, 'confirm', { id });
check('группа собрана заново', get(null, id).status === 'group_ready' && get(null, id).confirmed === 3);

console.log('8. Бронь, завершение, «Собраться снова»');
check('«Собраться снова» недоступно до встречи', /после состоявшейся/.test(act(author, 'repeat', { id }).error || ''));
const booked = act(org, 'mark_booked', { id });
check('организатор отметил бронь вручную', booked.status === 'booked' && /Забронировано/.test(notes(p2)), booked);
check('отметить встречу раньше начала нельзя', /после начала/.test(act(author, 'mark_done', { id }).error || ''));
admin(`update gimi_meet_private.proposals set starts_at = now() - interval '1 hour', confirm_deadline = now() - interval '2 hours' where meet_id = ${q(id)} and status = 'accepted'`);
check('автор отметил, что встреча состоялась', act(author, 'mark_done', { id }).status === 'done');
const again = act(author, 'repeat', { id });
check('«Собраться снова» создало новое желание', again.id !== id && again.status === 'gathering' && again.repeat_of === id && again.title === meet.title, again);
check('подтверждения и интерес не перенесены', again.confirmed === 0 && again.interested === 1 && again.terms === null);
check('прежние участники приглашены', /Собираемся снова/.test(notes(p2)));

console.log('9. Отмена и истечение срока');
const cancelled = act(author, 'cancel', { id: again.id, reason: 'Поле закрыто на ремонт' });
check('автор отменил желание', cancelled.status === 'cancelled' && cancelled.closed_reason === 'Поле закрыто на ремонт');
check('отменённое видно в ленте со статусом', feed(null).some(item => item.id === again.id && item.status === 'cancelled'));
check('в отменённом нельзя выразить интерес', /закрыт/.test(act(p1, 'interest', { id: again.id }).error || ''));
const stale = act(author, 'create', { title: 'Кино в пятницу', format: 'cinema', city: 'Тюмень', needed: 4 });
act(p1, 'interest', { id: stale.id });
admin(`update gimi_meet_private.meets set expires_at = now() - interval '1 minute' where id = ${q(stale.id)}`);
check('сбор без условий истекает', get(null, stale.id).status === 'expired' && /Срок сбора истёк/.test(notes(p1)));
const late = act(author, 'create', { title: 'Настолки в четверг', format: 'boardgames', city: 'Тюмень', needed: 4 });
act(author, 'propose', { id: late.id, starts_at: soon(72), confirm_deadline: soon(48), address: 'Антикафе на Республики', price: 300 });
act(p1, 'confirm', { id: late.id });
admin(`update gimi_meet_private.proposals set confirm_deadline = now() - interval '1 minute' where meet_id = ${q(late.id)}`);
const lateNow = get(p1, late.id);
check('не набралось подтверждений к сроку — истекло', lateNow.status === 'expired' && /не набралось/.test(lateNow.closed_reason), lateNow);
check('после истечения подтвердить нельзя', /Условия ещё не выбраны|истёк/.test(act(p2, 'confirm', { id: late.id }).error || ''));
check('организатор отзывает принятые условия — сбор возвращается', (() => {
  const w = act(author, 'create', { title: 'Поход на Бажовские места', format: 'hike', city: 'Екатеринбург', needed: 5 });
  const offered = act(org, 'propose', { id: w.id, starts_at: soon(72), confirm_deadline: soon(48), address: 'Сбор у станции Сысерть', price: 0 });
  act(author, 'accept', { id: w.id, proposal_id: offered.proposals[0].id });
  act(p1, 'confirm', { id: w.id });
  const back = act(org, 'withdraw', { id: w.id, proposal_id: offered.proposals[0].id });
  return back.status === 'gathering' && back.terms === null && back.confirmed === 0;
})());
check('лимит активных желаний автора', (() => { let last; for (let i = 0; i < 6; i += 1) last = act(outsider, 'create', { title: 'Проверка лимита ' + i, city: 'Пермь', needed: 2 }); return /до 5 желаний/.test(last.error || ''); })());
check('раздел «Мои» показывает свои и те, где участвую', feed(p2, `null, null, 'mine'`).some(item => item.id === id) && !feed(outsider, `null, null, 'mine'`).some(item => item.id === id));

console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`);
process.exit(failed ? 1 : 0);
