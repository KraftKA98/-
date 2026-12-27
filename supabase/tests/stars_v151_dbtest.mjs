// ГИММИ 151 · CL-017 «Созвездия» + CL-022 групповые предложения — проверки на закрытом стенде (локальная копия структуры).
// Запуск: STAND_DB=gimi_stars node supabase/tests/stars_v151_dbtest.mjs
import { execFileSync } from 'node:child_process';
const env = { ...process.env, PGHOST: process.env.PGHOST || '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_stars' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const args = sql => ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql];
const admin = sql => execFileSync('psql', args(sql), { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const as = uid => uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);` : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
const parse = out => { const last = out.trim().split('\n').filter(Boolean).pop(); try { return JSON.parse(last); } catch { return last; } };
const run = (uid, sql) => { try { return parse(execFileSync('psql', args(`${as(uid)} ${sql};`), { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); } catch (e) { return { error: String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] }; } };
const J = value => q(JSON.stringify(value)) + '::jsonb';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows'); } catch {} };
const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
const user = (name, ageHours = 24 * 30) => {
  const id = admin(`insert into auth.users (email, created_at) values (${q('v151s-' + name + '-' + stamp + '@test.local')}, now() - make_interval(hours => ${ageHours})) returning id`);
  admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do nothing`);
  return id;
};
const CAT = 'Телефоны v151 ' + stamp;
const wish = (uid, title, description, { city = 'Екатеринбург', budget = 80000, quantity = 1, cat = CAT } = {}) => { calm(); const r = run(uid, `insert into public.requests (buyer_id, title, description, category, city, budget, quantity) values (${q(uid)}, ${q(title)}, ${q(description)}, ${q(cat)}, ${q(city)}, ${budget}, ${quantity}) returning to_jsonb(id)`);
  // ГИММИ 159.1 (AUDIT-076): поиск созвездий после публикации — заданием диспетчера (outbox), обрабатываем очередь сразу.
  const id = r; admin(`select gimmi_outbox.drain()`); return id; };
const st = (uid, action, data = {}) => run(uid, `select public.gimmi_stars_v151(${q(action)}, ${J(data)})`);
const count = (table, where = 'true') => Number(admin(`select count(*) from ${table} where ${where}`));
const notes = (uid, like) => count('public.notifications', `recipient_id = ${q(uid)} and title like ${q(like)}`);

// Служебная запись площадки (создатель кампаний-созвездий) — первый владелец. На стенде владельца может не быть.
let owner = admin(`select user_id from public.hochu_owners order by created_at, user_id limit 1`);
if (!owner) { owner = user('owner'); admin(`insert into public.hochu_owners (user_id, created_at) values (${q(owner)}, now() - interval '10 years')`); }

const [b1, b2, b3, b4, b5, s1, s2, stranger] = ['b1', 'b2', 'b3', 'b4', 'b5', 's1', 's2', 'stranger'].map(n => user(n));
const fresh = user('fresh', 2); // аккаунт моложе 48 часов
const NEW = 'Бренд / марка: Apple\nМодель: iPhone 15\nСостояние: Новое';

console.log('\n— Обнаружение: совместимые объединяются, несовместимые — нет');
const w1 = wish(b1, 'iPhone 15 128 ГБ', NEW, { budget: 80000 });
const w2 = wish(b2, 'Айфон 15 новый', NEW, { budget: 75000 });
check('двух покупателей мало — созвездия нет', count('gimmi_v151_stars.stars', `category = ${q(CAT)}`) === 0);
const w4 = wish(b4, 'iPhone 15 б/у', 'Бренд / марка: Apple\nМодель: iPhone 15\nСостояние: Б/у', { budget: 72000 });
const w5 = wish(b5, 'iPhone 15 новый', NEW, { city: 'Москва', budget: 79000 });
const w6 = wish(b5, 'iPhone 15', NEW, { budget: 30000 });
check('б/у, другой город и бюджет вне диапазона не образуют кластер', count('gimmi_v151_stars.stars', `category = ${q(CAT)}`) === 0);
const w3 = wish(b3, 'iPhone 15', 'Модель: iPhone 15\nСостояние: Не имеет значения', { budget: 70000 });
const star = admin(`select id from gimmi_v151_stars.stars where category = ${q(CAT)}`);
check('третий совместимый покупатель — созвездие создано при публикации (лёгкая проверка)', /^[0-9a-f-]{36}$/.test(star), star);
const cands = admin(`select string_agg(request_id::text, ',' order by request_id) from gimmi_v151_stars.candidates where star_id = ${q(star)}`).split(',');
check('кандидаты — ровно три совместимых желания', cands.length === 3 && [w1, w2, w3].every(w => cands.includes(w)), cands);
check('несовместимые (б/у, Москва без доставки, бюджет 30 000) не попали', ![w4, w5, w6].some(w => cands.includes(w)));
const camp = admin(`select campaign_id from gimmi_v151_stars.stars where id = ${q(star)}`);
check('кампания «Толпой» создана служебной записью, без участников', admin(`select creator_id from public.hochu_crowd_campaigns_v200 where id = ${q(camp)}`) === owner && count('public.hochu_crowd_members_v200', `campaign_id = ${q(camp)}`) === 0);
check('лимит публикаций покупателей не тронут кампанией', count('gimi_buyer_private.publications', `item_id = ${q(camp)}`) === 0);
check('уведомление «Можно купить вместе» трём покупателям', [b1, b2, b3].every(b => notes(b, '✨ Вместе дешевле · Можно купить вместе') === 1) && notes(b4, '✨%') === 0);
check('условие созвездия — новое', admin(`select condition from gimmi_v151_stars.stars where id = ${q(star)}`) === 'new');
const again = run(null, `select 1`); void again;
admin(`select gimmi_v151_stars.detect(${q(CAT)}, false)`);
check('повторный проход не создаёт дубль', count('gimmi_v151_stars.stars', `category = ${q(CAT)}`) === 1 && count('gimmi_v151_stars.candidates', `star_id = ${q(star)}`) === 3);

console.log('\n— Регион и доставка, «Хочу то же»');
const CAT2 = 'Чайники v151 ' + stamp, D = 'Получение: Доставка';
const r1 = wish(b1, 'Чайник Bork K810', 'Бренд / марка: Bork\n' + D, { cat: CAT2, city: 'Екатеринбург', budget: 20000 });
const r2 = wish(b2, 'Чайник электрический Bork K810', 'Бренд / марка: Bork\n' + D, { cat: CAT2, city: 'Верхняя Пышма', budget: 19000 });
const r3 = wish(b3, 'Чайник Bork K810', 'Бренд / марка: Bork', { cat: CAT2, city: 'Верхняя Пышма', budget: 19000 });
check('другой город без доставки — не в кластере (двух мало)', count('gimmi_v151_stars.stars', `category = ${q(CAT2)}`) === 0);
const r4 = wish(b4, 'Bork K810 чайник', 'Бренд / марка: Bork\nПолучение: Любой вариант', { cat: CAT2, city: 'Каменск-Уральский', budget: 21000 });
const star2 = admin(`select id || ' ' || scope || ' ' || coalesce(region,'') from gimmi_v151_stars.stars where category = ${q(CAT2)}`);
check('один регион + доставка у всех → созвездие по региону', /region Свердловская область/.test(star2), star2);
check('желание без доставки из другого города не вошло', count('gimmi_v151_stars.candidates', `request_id = ${q(r3)}`) === 0);
void r1; void r2; void r4;

const CAT4 = 'Кофемашины v151 ' + stamp;
const k1 = wish(b1, 'Кофемашина DeLonghi Magnifica S ECAM22', 'Состояние: Новое', { cat: CAT4, budget: 40000 });
const k2 = wish(b2, 'Кофемашина Philips 2200', 'Состояние: Новое', { cat: CAT4, budget: 40000 });
const k3 = wish(b3, 'Delonghi Magnifica S кофемашина', '', { cat: CAT4, budget: 38000 });
const k4 = wish(b4, 'Хочу кофемашину Delonghi Magnifica', '', { cat: CAT4, budget: 42000 });
const kc = admin(`select string_agg(c.request_id::text, ',') from gimmi_v151_stars.candidates c join gimmi_v151_stars.stars s on s.id = c.star_id where s.category = ${q(CAT4)}`).split(',');
check('без модели: похожие названия (основы слов) объединяются, другой бренд в названии — нет', kc.length === 3 && [k1, k3, k4].every(x => kc.includes(x)) && !kc.includes(k2), kc);
const CAT5 = 'Пылесосы v151 ' + stamp;
const p1 = wish(b1, 'Робот-пылесос Dreame L10', '', { cat: CAT5, budget: 30000 });
const p2 = wish(b2, 'Пылесос для дома', '', { cat: CAT5, budget: 28000 });
const p3 = wish(b3, 'Хороший пылесос', '', { cat: CAT5, budget: 29000 });
check('разные названия без связи — не объединяются', count('gimmi_v151_stars.stars', `category = ${q(CAT5)}`) === 0);
admin(`insert into gimi_same_private.links (request_id, source_request_id, buyer_id) values (${q(p2)}, ${q(p1)}, ${q(b2)}), (${q(p3)}, ${q(p1)}, ${q(b3)})`);
// Новый аудит, п. 551: связь добавлена уже после публикации — такие изменения подхватывает полная сверка раздела.
// Она идёт ночью (здесь — принудительно); дневной проход задачи новый круг по разделу не начинает.
admin(`select gimmi_v151_stars.tick()`);
const dayTick = count('gimmi_v151_stars.stars', `category = ${q(CAT5)}`);
const isNight = admin(`select gimmi_v151_stars.night()`) === 't';
admin(`select gimmi_v151_stars.sweep(interval '60 seconds', true)`);
check('связь «Хочу то же» с одной карточкой — объединяет (полная сверка раздела)', count('gimmi_v151_stars.stars', `category = ${q(CAT5)}`) === 1 && (isNight || dayTick === 0), dayTick);

console.log('\n— Видимость: созвездие не попадает в публичные списки «Толпой»');
const feed = run(stranger, `select public.hochu_crowd_v43('feed', '{}'::jsonb)`);
check('лента «Толпой» не содержит созвездие', Array.isArray(feed.items) && !feed.items.some(x => x.id === camp), feed);
const list = run(null, `select public.hochu_crowd_list_v200()`);
// 164.3.9 (аудит, п. 142): функция закрыта для гостя; допустим и отказ, и список без созвездия.
check('публичный список v200 (гость) закрыт или не содержит созвездие', /permission denied/.test(list?.error || '') || (Array.isArray(list) && !list.some(x => x.id === camp)), list);
const det = run(stranger, `select public.hochu_crowd_v43('detail', ${J({ id: camp })})`);
check('карточка кампании закрыта постороннему', !!det.error, det);
check('гость не может вызвать gimmi_stars_v151', !!run(null, `select public.gimmi_stars_v151('detail', ${J({ id: star })})`).error);
const sd = st(stranger, 'detail', { id: star });
check('посторонний видит обезличенный спрос, но не цены', sd.stats?.participants === 0 && sd.stats?.interested === 3 && sd.offers_visible === false && sd.me?.role === 'none' && sd.me?.can_offer === true, sd);

console.log('\n— Присоединение и защита от фиктивных участников');
const c1 = st(b1, 'detail', { id: star });
check('кандидат видит своё подходящее желание', c1.me?.role === 'candidate' && c1.me.fit.some(x => x.id === w1) && c1.me.can_join, c1.me);
let j = st(b1, 'join', { id: star, request_id: w1 });
check('кандидат присоединился', j.me?.role === 'member' && count('public.hochu_crowd_members_v200', `campaign_id = ${q(camp)}`) === 1, j);
j = st(b1, 'join', { id: star, request_id: w1 });
check('повтор не создаёт второе участие', count('gimmi_v151_stars.members', `star_id = ${q(star)} and buyer_id = ${q(b1)}`) === 1 && count('public.hochu_crowd_members_v200', `campaign_id = ${q(camp)}`) === 1);
const direct = run(b4, `select public.hochu_crowd_membership_v200(${q(camp)}, true)`);
check('прямое вступление через «Толпой» без желания отклонено', /группе «Вместе дешевле»/.test(direct.error || ''), direct);
check('без подходящего желания — отказ', /желание/i.test(st(b4, 'join', { id: star }).error || ''));
check('чужое/неподходящее желание (б/у) — отказ', !!st(b4, 'join', { id: star, request_id: w4 }).error);
check('чужое желание другого покупателя — отказ', !!st(b4, 'join', { id: star, request_id: w2 }).error);
const nf = st(fresh, 'join', { id: star, new_wish: { budget: 77000, quantity: 1 } });
check('новый аккаунт: желание создано при присоединении, участие в ожидании', nf.me?.role === 'pending' && nf.stats?.pending === 1, nf.me || nf);
check('новый аккаунт не двигает ступень (нет в участниках «Толпой»)', count('public.hochu_crowd_members_v200', `campaign_id = ${q(camp)} and buyer_id = ${q(fresh)}`) === 0);
check('созданное желание — со своим бюджетом за штуку', admin(`select budget || '|' || (description like '%Бюджет указан за штуку%') from public.requests where buyer_id = ${q(fresh)}`) === '77000.00|true');
check('бюджет вне диапазона при создании — понятный отказ', /рассчитывают/.test(st(stranger, 'join', { id: star, new_wish: { budget: 20000 } }).error || ''));
admin(`update gimmi_v151_stars.settings set value = 1 where key = 'join_per_hour'`); calm();
st(b2, 'join', { id: star, request_id: w2 }); st(b2, 'leave', { id: star });
const third = st(b2, 'join', { id: star, request_id: w2 });
check('лимит частоты присоединений (1 в час на стенде)', /Слишком много/.test(third.error || ''), third);
admin(`update gimmi_v151_stars.settings set value = 6 where key = 'join_per_hour'`); calm();
check('выход до подтверждения — без последствий', count('gimmi_v151_stars.members', `buyer_id = ${q(b2)}`) === 0 && count('public.hochu_crowd_members_v200', `campaign_id = ${q(camp)} and buyer_id = ${q(b2)}`) === 0);
st(b2, 'join', { id: star, request_id: w2 }); calm();
st(b3, 'join', { id: star }); calm();
check('три активных участника + один в ожидании', count('public.hochu_crowd_members_v200', `campaign_id = ${q(camp)}`) === 3 && count('gimmi_v151_stars.members', `star_id = ${q(star)}`) === 4);
check('выход через прежнюю функцию «Толпой» снимает и участие в созвездии', (() => { run(b3, `select public.hochu_crowd_membership_v200(${q(camp)}, false)`); const ok = count('gimmi_v151_stars.members', `star_id = ${q(star)} and buyer_id = ${q(b3)}`) === 0; calm(); st(b3, 'join', { id: star }); return ok; })());

console.log('\n— Групповое предложение со ступенями');
const before = notes(b1, '👥 ТОЛПОЙ · Новая доступная цена');
check('цена ступени выше предыдущей — отказ', !!st(s1, 'offer', { id: star, base_price: 90000, tiers: [{ min: 3, price: 80000 }, { min: 5, price: 85000 }] }).error);
check('ступень дороже цены при одном покупателе — отказ', !!st(s1, 'offer', { id: star, base_price: 70000, tiers: [{ min: 3, price: 80000 }] }).error);
check('порог 1 — отказ (ступени от 2 участников)', !!st(s1, 'offer', { id: star, base_price: 90000, tiers: [{ min: 1, price: 80000 }] }).error);
check('участник не может сделать предложение', /желание/.test(st(b1, 'offer', { id: star, base_price: 90000, tiers: [{ min: 3, price: 80000 }] }).error || ''));
// Новый аудит, п. 591: участник b3 занёс продавца в чёрный список — уведомлений о его групповом предложении не получает.
admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(b3)}, ${q(s1)})`);
const before3 = notes(b3, '👥 ТОЛПОЙ · Новая доступная цена');
const of = st(s1, 'offer', { id: star, base_price: 90000, tiers: [{ min: 3, price: 80000 }, { min: 5, price: 76000 }], max_buyers: 10, stock: 10, days: 7, details: 'Официальная гарантия' });
check('п. 591: участнику, заблокировавшему продавца, уведомления о его групповом предложении не приходят', !of.error && notes(b3, '✨ Вместе дешевле · Групповое предложение') === 0 && notes(b3, '👥 ТОЛПОЙ · Новая доступная цена') === before3, [notes(b3, '✨ Вместе дешевле · Групповое предложение'), notes(b3, '👥%')]);
admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(b3)}`);
check('предложение создано: две ступени = две заявки «Толпой»', !of.error && count('public.hochu_crowd_bids_v200', `campaign_id = ${q(camp)} and seller_id = ${q(s1)}`) === 2, of);
check('сработало прежнее уведомление «Новая доступная цена» (один раз)', notes(b1, '👥 ТОЛПОЙ · Новая доступная цена') === before + 1, notes(b1, '👥%'));
check('уведомление о групповом предложении — участникам и кандидатам', notes(b2, '✨ Вместе дешевле · Групповое предложение') === 1 && notes(fresh, '✨ Вместе дешевле · Групповое предложение') === 1);
const bd = st(b1, 'detail', { id: star });
const o1 = bd.offers?.[0] || {};
check('участник видит лестницу цен', bd.offers_visible === true && o1.tiers?.length === 2 && o1.tiers[0].reached === true && o1.tiers[1].reached === false, bd.offers);
check('экономия — из реальных ступеней: 90 000 − 80 000', Number(o1.current_price) === 80000 && Number(o1.current_saving) === 10000, o1);
check('следующая ступень: ещё 2 участника, экономия 14 000', o1.next?.need === 2 && Number(o1.next?.saving) === 14000, o1.next);
check('статус — порог достигнут', bd.status === 'threshold');
const sd2 = st(s2, 'detail', { id: star });
check('другой продавец не видит чужие цены', sd2.offers_visible === false && sd2.offers.length === 0 && sd2.offers_count === 1, sd2);
const dem = run(s2, `select public.gimmi_stars_v151('demand', '{}'::jsonb)`);
const drow = (Array.isArray(dem) ? dem : []).find(x => x.id === star);
const dtext = JSON.stringify(drow || {});
check('продавец видит спрос: участники, объём, диапазон бюджета', drow && drow.stats.participants === 4 && drow.stats.units === 4 && Number(drow.stats.budget_min) > 0 && Number(drow.stats.demand_sum) > 0, drow);
check('в спросе нет ни имён, ни ссылок на желания и покупателей', ![w1, w2, w3, b1, b2, b3, fresh].some(x => dtext.includes(x)) && !/Тест b/.test(dtext));
check('прямая заявка в «Толпой» к созвездию отклонена', /групповым предложением/.test(run(s2, `select public.hochu_crowd_bid_v200(${q(camp)}, 3, 70000, '')`).error || ''));
check('продавец с предложением не может вступить', !!st(s1, 'join', { id: star }).error);
// Новый аудит, п. 409: что видит гость по точной ссылке. Ответ сверяем целиком: лишнего поля в нём быть не должно.
const look = id => run(null, `select coalesce(public.gimmi_star_preview(${q(id)})::text, 'пусто')`);
const pv = look(star);
check('п. 409: гость видит товар, категорию, город, 3 человека, порог 5 и дни; продавец не проверен', Object.keys(pv).sort().join() === 'category,city,days,goal,people,title,verified'
  && /iPhone 15/i.test(pv.title) && pv.category === CAT && pv.city === 'Екатеринбург' && pv.people === 3 && pv.goal === 5 && pv.days > 0 && pv.verified === false, pv);
check('п. 409: в ответе нет цен, бюджетов, имён и номеров людей', !/80000|76000|90000|75000|70000|77000|Тест|гаранти/.test(JSON.stringify(pv)) && ![b1, b2, b3, s1, w1, w2, w3, camp].some(x => JSON.stringify(pv).includes(x)), pv);
admin(`insert into public.hochu_business_verifications_v181 (seller_id, status, kind, legal_name, inn, ogrn) select ${q(s1)}, 'verified', 'self', 'Проверка', '500100732259', '' where not exists (select 1 from public.hochu_business_verifications_v181 where seller_id = ${q(s1)})`);
check('п. 409: проверенный продавец отмечен', look(star).verified === true, look(star));
admin(`delete from public.hochu_business_verifications_v181 where seller_id = ${q(s1)}`);
const few = look(admin(`select id from gimmi_v151_stars.stars where category = ${q(CAT2)}`));
check('п. 409: меньше трёх участников — без числа, без предложений — без порога и отметки о продавце', few.title && few.people === null && few.goal === null && few.verified === null, few);
check('п. 409: неизвестная группа — пусто', look('00000000-0000-4000-8000-000000000000') === 'пусто', look('00000000-0000-4000-8000-000000000000'));
admin(`update public.hochu_crowd_campaigns_v200 set status = 'closed' where id = ${q(camp)}`);
const shut = look(star);
admin(`update public.hochu_crowd_campaigns_v200 set status = 'open' where id = ${q(camp)}`);
check('п. 409: закрытая группа — пусто', shut === 'пусто', shut);
admin(`update gimmi_v151_stars.stars set title = 'iPhone до 50 000 ₽', profile.model = null where id = ${q(star)}`);
const priced = look(star);
admin(`update gimmi_v151_stars.stars set title = ${q('Apple iPhone 15')}, profile.model = 'iPhone 15' where id = ${q(star)}`);
check('п. 409: сумма из названия желания гостю не показана', priced.title === CAT, priced);
const none = st(b1, 'for_requests', { ids: [w1] });
check('плашка в карточке своего желания', none[w1]?.star_id === star && none[w1]?.role === 'member' && Number(none[w1]?.best_price) === 80000, none);
check('чужие желания в for_requests не раскрываются', Object.keys(st(b1, 'for_requests', { ids: [w2] })).length === 0);

console.log('\n— Без предложений экономия не выдумывается');
const tea = admin(`select id from gimmi_v151_stars.stars where category = ${q(CAT2)}`);
const td = st(b1, 'detail', { id: tea });
check('нет предложений → нет цены и экономии', td.offers?.length === 0 && td.status === 'collecting' && st(b1, 'for_requests', { ids: [r1] })[r1]?.best_price == null, td);

console.log('\n— Подтверждение (прежние сделки «Толпой») и правила отмены');
calm(); const b4j = st(b4, 'join', { id: star, new_wish: { budget: 76000 } });
check('покупатель без желания создаёт его при присоединении (старый аккаунт — сразу активен)', b4j.me?.role === 'member', b4j.me || b4j);
check('максимум участников меньше текущего — открыть нельзя', (() => { const x = st(s1, 'offer', { id: star, base_price: 90000, tiers: [{ min: 3, price: 80000 }], max_buyers: 3, stock: 3 }); const e = st(s1, 'open_deal', { offer_id: x.offers?.[0]?.id }); return /больше|Нужно/.test(e.error || ''); })());
const of2 = st(s1, 'offer', { id: star, base_price: 90000, tiers: [{ min: 3, price: 80000 }, { min: 5, price: 76000 }], max_buyers: 10, stock: 10 });
const offerId = of2.offers?.find(x => x.mine)?.id;
const od = st(s1, 'open_deal', { offer_id: offerId });
check('продавец открыл подтверждение', od.status === 'confirming' && count('public.hochu_crowd_deals_v210', `campaign_id = ${q(camp)} and status = 'confirming'`) === 1, od);
check('зафиксированы только активные участники (новый аккаунт — нет)', count('public.hochu_crowd_deal_buyers_v214 b join public.hochu_crowd_deals_v210 d on d.id = b.deal_id', `d.campaign_id = ${q(camp)}`) === 4);
check('участникам пришло «Подтверди покупку»', [b1, b2, b3, b4].every(b => notes(b, '✨ Вместе дешевле · Подтверди покупку') === 1) && notes(fresh, '✨ Вместе дешевле · Подтверди покупку') === 0);
check('выйти во время подтверждения нельзя (только «Отказаться»)', /Отказаться/.test(st(b1, 'leave', { id: star }).error || ''));
check('отозвать предложение во время подтверждения нельзя', !!st(s1, 'withdraw', { offer_id: offerId }).error);
const dealId = admin(`select id from public.hochu_crowd_deals_v210 where campaign_id = ${q(camp)} and status = 'confirming'`);
for (const b of [b1, b2, b3, b4]) run(b, `select public.hochu_crowd_respond_deal_v211(${q(dealId)}, 'confirmed')`);
check('все подтвердили → сделка завершена (прежний механизм)', admin(`select status from public.hochu_crowd_deals_v210 where id = ${q(dealId)}`) === 'completed');
check('статус созвездия — завершено', st(b1, 'detail', { id: star }).status === 'completed');
admin(`select gimmi_v151_stars.maintain()`);
check('обслуживание закрывает завершённое созвездие', admin(`select status || ':' || closed_reason from gimmi_v151_stars.stars where id = ${q(star)}`) === 'closed:completed');

console.log('\n— Новые аккаунты подтверждаются задачей, истечение срока');
const CAT3 = 'Наушники v151 ' + stamp, H = 'Бренд / марка: Sony\nМодель: WH-1000XM5\nСостояние: Новое';
const h = [b1, b2, b3].map((b, i) => wish(b, 'Наушники Sony WH-1000XM5', H, { cat: CAT3, budget: 30000 + i * 500 }));
const star3 = admin(`select id from gimmi_v151_stars.stars where category = ${q(CAT3)}`);
const hf = st(fresh, 'join', { id: star3, new_wish: { budget: 30000, quantity: 4 } });
check('новый аккаунт в ожидании', hf.me?.role === 'pending', hf.me || hf);
/* аудит 116, п. 656: 30 000 ₽ за штуку × 4 — в желании общий бюджет, без спорной пометки; группа считает за штуку */
const four = admin(`select budget || '|' || quantity || '|' || (description like '%Бюджет указан%') || '|' || (gimmi_v151_stars.feat(r)).unit_budget from public.requests r where buyer_id = ${q(fresh)} and category = ${q(CAT3)}`);
check('желание на 4 штуки создано с бюджетом за всё', four === '120000.00|4|false|30000.00', four);
admin(`update auth.users set created_at = now() - interval '3 days' where id = ${q(fresh)}`);
admin(`select gimmi_v151_stars.maintain()`);
const camp3 = admin(`select campaign_id from gimmi_v151_stars.stars where id = ${q(star3)}`);
check('после 48 часов задача переводит участие в активное', count('public.hochu_crowd_members_v200', `campaign_id = ${q(camp3)} and buyer_id = ${q(fresh)}`) === 1 && notes(fresh, '✨ Вместе дешевле · Участие подтверждено') === 1);
calm(); st(b1, 'join', { id: star3, request_id: h[0] });
admin(`update public.requests set status = 'closed' where id = ${q(h[0])}`);
admin(`select gimmi_v151_stars.maintain()`);
check('желание закрыто → участник выходит автоматически', count('gimmi_v151_stars.members', `star_id = ${q(star3)} and buyer_id = ${q(b1)}`) === 0 && count('public.hochu_crowd_members_v200', `campaign_id = ${q(camp3)} and buyer_id = ${q(b1)}`) === 0);
admin(`update public.hochu_crowd_campaigns_v200 set ends_at = now() - interval '1 minute' where id = ${q(camp3)}`);
admin(`select gimmi_v151_stars.maintain()`);
check('срок истёк → созвездие закрыто, статус «истекло»', admin(`select status from gimmi_v151_stars.stars where id = ${q(star3)}`) === 'closed' && st(fresh, 'detail', { id: star3 }).status === 'expired');
check('участникам — уведомление об истечении', notes(fresh, '✨ Вместе дешевле · Группа закрыта') === 1);
admin(`select gimmi_v151_stars.detect(${q(CAT3)}, false)`);
check('пауза: истёкшие желания не собираются сразу в новое созвездие', count('gimmi_v151_stars.stars', `category = ${q(CAT3)} and status = 'open'`) === 0);

console.log('\n— Прежние сценарии «Толпой» не сломаны');
calm();
const token = admin('select gen_random_uuid()');
const cc = run(b4, `select public.hochu_crowd_v43('create', ${J({ token, title: 'Закупка кофе зерно 1 кг', category: CAT, city: 'Екатеринбург', description: 'Обычная группа', target: 6, days: 14, wanted_price: null, image_paths: [] })})`);
check('обычная группа создаётся', !!cc.id, cc);
const f2 = run(stranger, `select public.hochu_crowd_v43('feed', '{}'::jsonb)`);
check('обычная группа видна в ленте', f2.items?.some(x => x.id === cc.id));
check('вступление в обычную группу работает', run(b5, `select public.hochu_crowd_membership_v200(${q(cc.id)}, true)`).members === 2);
check('заявка продавца в обычную группу работает', /^[0-9a-f-]{36}$/.test(String(run(s2, `select public.hochu_crowd_bid_v200(${q(cc.id)}, 2, 900, '')`))));
check('публикация обычной группы расходует лимит как раньше', count('gimi_buyer_private.publications', `item_id = ${q(cc.id)}`) === 1);

console.log('\n— Права');
check('anon: нет доступа к функции', /permission denied/.test(run(null, `select public.gimmi_stars_v151('mine', '{}'::jsonb)`).error || ''));
check('authenticated: нет доступа к закрытой схеме', /permission denied/.test(run(stranger, `select count(*) from gimmi_v151_stars.stars`).error || ''));
check('authenticated: нельзя вызвать обнаружение напрямую', /permission denied/.test(run(stranger, `select gimmi_v151_stars.detect(null, false)`).error || ''));
check('чужое предложение нельзя отозвать', !!st(s2, 'withdraw', { offer_id: offerId }).error);
check('неизвестное действие отклонено', !!st(b1, 'drop', {}).error);

console.log(`\nИтого: ${passed} ok, ${failed} fail`);
process.exit(failed ? 1 : 0);
