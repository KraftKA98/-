// v117: одновременные и повторные запросы, удаление аккаунта — на закрытом стенде (локальная копия структуры базы).
// Запуск: STAND_DB=gimi_v117 node supabase/tests/features_v117_concurrency.mjs
import { execFile, execFileSync } from 'node:child_process';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_v117' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const args = sql => ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql];
const admin = sql => execFileSync('psql', args(sql), { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const as = uid => `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);`;
const parse = out => { const last = out.trim().split('\n').filter(Boolean).pop(); try { return JSON.parse(last); } catch { return last; } };
const run = (uid, sql) => { try { return parse(execFileSync('psql', args(`${as(uid)} ${sql};`), { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); } catch (e) { return { error: String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] }; } };
/* Одновременно: каждый запрос — отдельное соединение; pg_sleep выравнивает старт, чтобы запросы действительно пересеклись. */
const together = calls => Promise.all(calls.map(([uid, sql]) => new Promise(resolve => execFile('psql', args(`${as(uid)} select pg_sleep(0.15); ${sql};`), { env, encoding: 'utf8' }, (error, stdout, stderr) => resolve(error ? { error: String(stderr || error).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] } : parse(stdout))))));
const J = value => q(JSON.stringify(value)) + '::jsonb';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows'); } catch {} };
const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
const user = name => { const id = admin(`insert into auth.users (email) values (${q('v117c-' + name + '-' + stamp + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do nothing`); return id; };
const CAT = 'Одновременность v117 ' + stamp;
const wish = (uid, title = 'Смартфон iPhone 15 256 ГБ') => { calm(); return run(uid, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(uid)}, ${q(title)}, 'Бренд / марка: Apple\nМодель: iPhone 15', ${q(CAT)}, 'Екатеринбург', 70000) returning to_jsonb(id)`); };
const uuid = () => admin('select gen_random_uuid()');
const count = (table, where = 'true') => Number(admin(`select count(*) from ${table} where ${where}`));
const dv = (action, data) => `select public.gimi_crowd_delivery_v117(${q(action)}, ${J(data)})`;
const mt = (action, data) => `select public.gimi_wish_match_v117(${q(action)}, ${J(data)})`;
const crowdSql = (token, title) => `select public.hochu_crowd_v43('create', ${J({ token, title, category: CAT, city: 'Екатеринбург', description: 'Бренд / марка: Apple\nМодель: iPhone 15', target: 6, days: 14, wanted_price: null, image_paths: [] })})`;

const [author, m1, m2, m3, seller, invitee] = ['author', 'm1', 'm2', 'm3', 'seller', 'invitee'].map(user);

console.log('\n— Закрытие желания: два одновременных запроса с разными причинами');
const w1 = wish(author);
let r = await together([[author, `select public.gimi_request_close_v117(${q(w1)}::uuid, 'changed_mind', null)`], [author, `select public.gimi_request_close_v117(${q(w1)}::uuid, 'found_elsewhere', null)`], [author, `select public.gimi_request_close_v117(${q(w1)}::uuid, null, null)`]]);
check('желание закрыто один раз, запись о закрытии одна', admin(`select status from public.requests where id = ${q(w1)}`) === 'closed' && count('gimi_v117_private.closures', `request_id = ${q(w1)}`) === 1 && r.filter(x => x?.closed_now === true).length === 1, r);
check('ни один из одновременных запросов не упал с ошибкой', r.every(x => !x?.error), r);
check('причина — одна из переданных, статус и причина согласованы', ['changed_mind', 'found_elsewhere'].includes(admin(`select reason from gimi_v117_private.closures where request_id = ${q(w1)}`)), admin(`select coalesce(reason, 'null') from gimi_v117_private.closures where request_id = ${q(w1)}`));

console.log('\n— Закрытие и одновременное повторное открытие');
const w2 = wish(author, 'Наушники для проверки');
r = await together([[author, `select public.gimi_request_close_v117(${q(w2)}::uuid, 'other', 'комментарий')`], [author, `select to_jsonb(public.hochu_request_set_status_v220(${q(w2)}::uuid, 'closed')::text)`]]);
check('закрытие через новую и прежнюю функцию одновременно — одна запись', count('gimi_v117_private.closures', `request_id = ${q(w2)}`) === 1 && admin(`select status from public.requests where id = ${q(w2)}`) === 'closed', r);
r = await together([[author, `select to_jsonb(public.hochu_request_set_status_v220(${q(w2)}::uuid, 'open')::text)`], [author, `select public.gimi_request_close_v117(${q(w2)}::uuid, 'changed_mind', null)`]]);
const st2 = admin(`select status from public.requests where id = ${q(w2)}`), cl2 = JSON.parse(admin(`select coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'reopened', reopened_at is not null) order by closed_at), '[]') from gimi_v117_private.closures where request_id = ${q(w2)}`));
check('открытие и указание причины одновременно — история без «висящих» закрытий', (st2 === 'open' && cl2.every(c => c.reopened)) || (st2 === 'closed' && cl2.filter(c => !c.reopened).length === 1), { st2, cl2, r });

console.log('\n— Альтернативы: одновременное изменение выбора');
const w3 = wish(author, 'Планшет для проверки');
r = await together([[author, `select public.gimi_request_alternatives_v117(${q(w3)}::uuid, array['color','used']::text[], '')`], [author, `select public.gimi_request_alternatives_v117(${q(w3)}::uuid, array['brand']::text[], '')`]]);
const alt3 = admin(`select alt_options::text from public.requests where id = ${q(w3)}`);
check('итог — один из двух вариантов целиком, без смешения', ['{color,used}', '{brand}'].includes(alt3) && r.every(x => !x?.error), { alt3, r });

console.log('\n— Группа на основе желания: два одновременных создания с одним ключом');
calm();
const pubs0 = count('gimi_buyer_private.publications', `user_id = ${q(author)}`);
const tokens = await together([[author, mt('group_token', { request_id: w3 })], [author, mt('group_token', { request_id: w3 })]]);
check('ключ создания для желания один, даже если запрошен дважды одновременно', tokens.every(t => t?.token) && tokens[0].token === tokens[1].token && count('gimi_v117_private.wish_groups', `request_id = ${q(w3)}`) === 1, tokens);
calm();
r = await together([[author, crowdSql(tokens[0].token, 'iPhone 15 256 ГБ вместе')], [author, crowdSql(tokens[0].token, 'iPhone 15 256 ГБ вместе')], [author, crowdSql(tokens[0].token, 'iPhone 15 256 ГБ вместе')]]);
const groups = count('public.hochu_crowd_campaigns_v200', `creator_id = ${q(author)}`);
check('создана одна группа, публикация списана один раз', groups === 1 && count('gimi_buyer_private.publications', `user_id = ${q(author)}`) === pubs0 + 1 && r.filter(x => x?.id).length >= 1 && new Set(r.filter(x => x?.id).map(x => x.id)).size === 1, { groups, pubs: count('gimi_buyer_private.publications', `user_id = ${q(author)}`) - pubs0, r });
const cid = admin(`select id from public.hochu_crowd_campaigns_v200 where creator_id = ${q(author)}`);
check('желание осталось открытым и у автора', admin(`select status || '|' || buyer_id from public.requests where id = ${q(w3)}`) === 'open|' + author);

console.log('\n— Приглашение и ответ: одновременные повторы');
const wInv = wish(invitee, 'Смартфон iPhone 15 256 ГБ синий');
calm();
r = await together([[author, mt('invite', { campaign_id: cid, request_id: wInv })], [author, mt('invite', { campaign_id: cid, request_id: wInv })]]);
check('приглашение одно', count('gimi_v117_private.invites', `campaign_id = ${q(cid)} and invitee_id = ${q(invitee)}`) === 1 && r.every(x => !x?.error), r);
const inv = admin(`select id from gimi_v117_private.invites where campaign_id = ${q(cid)} and invitee_id = ${q(invitee)}`);
r = await together([[invitee, mt('respond', { invite_id: inv, accept: true })], [invitee, mt('respond', { invite_id: inv, accept: true })], [invitee, `select public.hochu_crowd_membership_v200(${q(cid)}::uuid, true)`]]);
check('принятие приглашения дважды и вступление напрямую одновременно — одно участие', count('public.hochu_crowd_members_v200', `campaign_id = ${q(cid)} and buyer_id = ${q(invitee)}`) === 1 && admin(`select status from gimi_v117_private.invites where id = ${q(inv)}`) === 'accepted', r);

console.log('\n— Доставка: одновременные выборы, подтверждения и изменение условий');
for (const m of [m1, m2, m3]) run(m, `select public.hochu_crowd_membership_v200(${q(cid)}::uuid, true)`);
run(seller, `select to_jsonb(public.hochu_crowd_bid_v200(${q(cid)}::uuid, 2, 60000, 'Опт'))`);
calm();
r = await together([[author, dv('point_set', { campaign_id: cid, area: 'ТЦ Гринвич, центр', place: 'Вход №3, у стойки информации' })], [author, dv('point_set', { campaign_id: cid, area: 'ТЦ Гринвич, центр', place: 'Вход №3, у стойки информации' })]]);
check('точка сохранена один раз (версия 1) при двух одновременных одинаковых запросах', admin(`select version from gimi_v117_private.delivery_points where campaign_id = ${q(cid)}`) === '1' && r.every(x => !x?.error), r);
run(seller, dv('terms_set', { campaign_id: cid, individual_cost: '350', group_cost: '1200', split_rule: 'equal', receive_terms: 'Три дня' }));
calm();
r = await together([m1, m2, m3, author, invitee].map(u => [u, dv('choose', { campaign_id: cid, method: 'pickup' })]));
check('пятеро выбирают точку одновременно — пять выборов, без ошибок и дублей', count('gimi_v117_private.delivery_choices', `campaign_id = ${q(cid)} and method = 'pickup'`) === 5 && r.every(x => !x?.error), r.map(x => x?.error || x?.counts));
const state = u => run(u, dv('get', { campaign_id: cid }));
const fp = u => state(u).terms.find(t => t.seller_id === seller).my_state;
check('расчёт после одновременных выборов: 1200 ₽ на пятерых — по 240 ₽', fp(m1).amount === 240 && fp(m1).recipients === 5, fp(m1));
calm();
const f1 = fp(m1).fingerprint;
r = await together([[m1, dv('confirm', { campaign_id: cid, seller_id: seller, fingerprint: f1 })], [m1, dv('confirm', { campaign_id: cid, seller_id: seller, fingerprint: f1 })], [m1, dv('confirm', { campaign_id: cid, seller_id: seller, fingerprint: f1 })]]);
check('тройное одновременное подтверждение — одна запись', count('gimi_v117_private.delivery_confirmations', `campaign_id = ${q(cid)} and buyer_id = ${q(m1)}`) === 1 && r.every(x => !x?.error), r.map(x => x?.error || 'ok'));
/* гонка: участник подтверждает прежние условия, пока продавец меняет цену, а другой участник выходит */
calm();
const f2 = fp(m2).fingerprint;
r = await together([[m2, dv('confirm', { campaign_id: cid, seller_id: seller, fingerprint: f2 })], [seller, dv('terms_set', { campaign_id: cid, individual_cost: '350', group_cost: '2000', split_rule: 'equal', receive_terms: 'Три дня' })], [m3, `select public.hochu_crowd_membership_v200(${q(cid)}::uuid, false)`]]);
const s2 = fp(m2), conf2 = JSON.parse(admin(`select coalesce(jsonb_agg(jsonb_build_object('amount', amount, 'recipients', recipients, 'fingerprint', fingerprint)), '[]') from gimi_v117_private.delivery_confirmations where campaign_id = ${q(cid)} and buyer_id = ${q(m2)}`));
check('после гонки условия согласованы: 2000 ₽ на четверых — по 500 ₽', s2.amount === 500 && s2.recipients === 4, s2);
check('подтверждение участника либо отклонено, либо помечено устаревшим — «подтверждено» по старой цене не осталось', s2.confirmed === false && (conf2.length === 0 || (s2.stale === true && conf2[0].fingerprint !== s2.fingerprint)), { s2, conf2, r: r.map(x => x?.error || 'ok') });
check('подтверждение первого участника тоже требует повтора (сумма изменилась)', fp(m1).confirmed === false && fp(m1).stale === true, fp(m1));
check('вышедший участник не числится получателем', count('gimi_v117_private.delivery_choices', `campaign_id = ${q(cid)} and buyer_id = ${q(m3)} and method = 'pickup'`) === 0 || state(author).counts.pickup === 4, state(author).counts);

console.log('\n— Удаление аккаунта: существующая процедура очистки работает с новыми таблицами');
/* у участника m1: выбор способа, подтверждение; у invitee: желание, приглашение, участие; закрытие с комментарием */
const wDel = wish(invitee, 'Желание для удаления аккаунта');
run(invitee, `select public.gimi_request_close_v117(${q(wDel)}::uuid, 'other', 'личный комментарий')`);
const before = { choices: count('gimi_v117_private.delivery_choices', `buyer_id = ${q(invitee)}`), invites: count('gimi_v117_private.invites', `invitee_id = ${q(invitee)}`), closures: count('gimi_v117_private.closures', `buyer_id = ${q(invitee)}`) };
let purgeError = '';
try { admin(`begin; select hochu_deletion_private.purge(${q(invitee)}); delete from auth.users where id = ${q(invitee)}; commit;`); } catch (e) { purgeError = String(e.stderr || e).slice(0, 400); }
check('очистка аккаунта проходит без ошибок', !purgeError && before.choices === 1 && before.invites === 1 && before.closures >= 1, { purgeError, before });
check('личные записи удалённого аккаунта в новых таблицах не остались', count('gimi_v117_private.delivery_choices', `buyer_id = ${q(invitee)}`) === 0 && count('gimi_v117_private.invites', `invitee_id = ${q(invitee)}`) === 0 && count('gimi_v117_private.closures', `buyer_id = ${q(invitee)}`) === 0 && count('gimi_v117_private.delivery_confirmations', `buyer_id = ${q(invitee)}`) === 0);
check('комментарий к закрытию удалён вместе с желанием; обезличенная строка статистики осталась', count('gimi_v117_private.closures', `request_id = ${q(wDel)} and comment is not null`) === 0 && count('gimi_v117_private.closures', `request_id = ${q(wDel)}`) >= 1 && count('public.requests', `id = ${q(wDel)}`) === 0);
check('группа и остальные участники не пострадали; число получателей пересчитано', count('public.hochu_crowd_campaigns_v200', `id = ${q(cid)}`) === 1 && state(author).counts.pickup === 3, state(author).counts);
/* удаление аккаунта организатора с точкой и группой на основе желания */
purgeError = '';
try { admin(`begin; select hochu_deletion_private.purge(${q(author)}); delete from auth.users where id = ${q(author)}; commit;`); } catch (e) { purgeError = String(e.stderr || e).slice(0, 400); }
check('очистка аккаунта организатора проходит без ошибок', !purgeError, purgeError);
check('точка, условия, выборы и связь желания с группой удалены вместе с группой организатора', count('public.hochu_crowd_campaigns_v200', `id = ${q(cid)}`) === 0 && count('gimi_v117_private.delivery_points', `campaign_id = ${q(cid)}`) === 0 && count('gimi_v117_private.delivery_terms', `campaign_id = ${q(cid)}`) === 0 && count('gimi_v117_private.delivery_choices', `campaign_id = ${q(cid)}`) === 0 && count('gimi_v117_private.wish_groups', `buyer_id = ${q(author)}`) === 0 && count('gimi_v117_private.invites', `campaign_id = ${q(cid)}`) === 0);

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
process.exit(failed ? 1 : 0);
