// Серверные проверки v117 на закрытом стенде (локальная копия структуры рабочей базы, без данных пользователей).
// Запуск: STAND_DB=gimi_v117 node supabase/tests/features_v117_test.mjs
// Роли: гость, автор, продавец, участник, посторонний, администратор, владелец площадки.
import { execFileSync } from 'node:child_process';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_v117' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const psql = sql => execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const admin = psql;
const as = uid => uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);` : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
const fail = e => ({ error: String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] });
const run = (uid, sql) => { try { const out = psql(`${as(uid)} ${sql};`).split('\n').filter(Boolean).pop(); try { return JSON.parse(out); } catch { return out; } } catch (e) { return fail(e); } };
const J = value => q(JSON.stringify(value)) + '::jsonb';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 500)); } };
const section = name => console.log('\n— ' + name);

const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
const user = name => { const id = admin(`insert into auth.users (email) values (${q('v117-' + name + '-' + stamp + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do nothing`); return id; };
const CAT = 'Смартфоны v117 ' + stamp;
const phone = (cond = 'Новое', recv = 'Самовывоз', brand = 'Apple', model = 'iPhone 15') => `Бренд / марка: ${brand}\nМодель: ${model}\nВстроенная память: 256 ГБ\nСостояние: ${cond}\nПолучение: ${recv}\n\nНужен в хорошем состоянии`;
const wish = (uid, fields = {}) => {
  const f = { title: 'Смартфон iPhone 15 256 ГБ', description: phone(), category: CAT, city: 'Екатеринбург', budget: 70000, ...fields };
  const cols = Object.keys(f), vals = cols.map(k => Array.isArray(f[k]) ? `array[${f[k].map(q).join(',')}]::text[]` : typeof f[k] === 'number' ? f[k] : q(f[k]));
  return run(uid, `insert into public.requests (buyer_id, ${cols.join(', ')}) values (${q(uid)}, ${vals.join(', ')}) returning to_jsonb(id)`);
};
const row = id => JSON.parse(admin(`select to_jsonb(r) from public.requests r where id = ${q(id)}`) || 'null');
const closures = id => JSON.parse(admin(`select coalesce(jsonb_agg(to_jsonb(c) order by c.closed_at, c.id), '[]') from gimi_v117_private.closures c where request_id = ${q(id)}`));
const denied = r => /permission denied|Войди|не найден|недоступн|42501/i.test(r?.error || '');

const [author, seller, stranger, member1, member2, member3, seller2, moder, owner, other, other2] =
  ['author', 'seller', 'stranger', 'm1', 'm2', 'm3', 'seller2', 'moder', 'owner', 'other', 'other2'].map(user);
admin(`insert into public.hochu_admins (user_id) values (${q(moder)}) on conflict do nothing; insert into public.hochu_owners (user_id) values (${q(owner)}) on conflict do nothing`);

// ───────────────────────── 1. Альтернативы ─────────────────────────
section('1. «Готов рассмотреть альтернативу»');
const wOld = wish(author);
check('желание без новых полей создаётся как раньше, альтернативы пусты', typeof wOld === 'string' && row(wOld).alt_options.length === 0 && row(wOld).alt_note === '', wOld);
const wAlt = wish(other, { alt_options: ['used', 'color', 'used'] });
check('выбор сохраняется на сервере: без повторов и в едином порядке', JSON.stringify(row(wAlt)?.alt_options) === '["color","used"]', wAlt);
check('недопустимый вариант отклоняется', /Недопустимый вариант|alt_options/.test(wish(other2, { alt_options: ['free'] }).error || ''));
check('свой вариант без текста отклоняется', /Опиши свой вариант/.test(wish(other2, { alt_options: ['custom'] }).error || ''));
const wCustom = wish(other2, { alt_options: ['custom'], alt_note: '  подойдёт   прошлогодняя модель ' });
check('свой вариант с текстом сохраняется, пробелы нормализуются', row(wCustom)?.alt_note === 'подойдёт прошлогодняя модель', wCustom);
check('прямое изменение столбца из браузера запрещено', /permission denied/.test(run(author, `update public.requests set alt_options = array['brand'] where id = ${q(wOld)} returning to_jsonb(id)`).error || ''));
const alt = (uid, id, opts, note = '') => run(uid, `select public.gimi_request_alternatives_v117(${q(id)}::uuid, array[${opts.map(q).join(',')}]::text[], ${q(note)})`);
const rev0 = row(wOld).revision;
const a1 = alt(author, wOld, ['brand', 'model']);
check('автор меняет альтернативы через сервер', a1.changed === true && JSON.stringify(row(wOld).alt_options) === '["model","brand"]', a1);
const rev1 = row(wOld).revision;
const a2 = alt(author, wOld, ['model', 'brand']);
check('повтор того же запроса ничего не меняет', a2.changed === false && row(wOld).revision === rev1 && rev1 === rev0 + 1, [a2, rev0, rev1]);
check('посторонний не может менять чужое желание', /не найдено/.test(alt(stranger, wOld, ['used']).error || ''));
check('гость не может менять альтернативы', denied(alt(null, wOld, ['used'])));
check('текст без «своего варианта» не сохраняется', alt(author, wOld, ['brand'], 'лишний текст').alt_note === '');
check('свой вариант длиннее 200 символов отклоняется', /от 3 до 200/.test(alt(author, wOld, ['custom'], 'я'.repeat(201)).error || ''));
check('гость видит разрешённые альтернативы открытого желания', JSON.stringify(run(null, `select to_jsonb(alt_options) from public.requests where id = ${q(wAlt)}`)) === '["color","used"]');

const offer = (uid, request, extra = {}) => { const f = { price: 65000, description: 'Есть в наличии, новый, гарантия год', ...extra }; const cols = Object.keys(f); return run(uid, `insert into public.offers (request_id, seller_id, ${cols.join(', ')}) values (${q(request)}, ${q(uid)}, ${cols.map(k => typeof f[k] === 'string' ? q(f[k]) : f[k]).join(', ')}) returning to_jsonb(id)`); };
const oPlain = offer(seller, wOld);
check('предложение без новых полей создаётся как раньше', typeof oPlain === 'string' && admin(`select is_alternative::text || '|' || coalesce(alternative_diff, 'null') from public.offers where id = ${q(oPlain)}`) === 'false|null', oPlain);
check('альтернатива без описания отличий отклоняется', /Опиши, чем предложение отличается|offers_alternative/.test(offer(seller2, wOld, { is_alternative: true }).error || ''));
const oAlt = offer(seller2, wOld, { is_alternative: true, alternative_diff: '  Samsung Galaxy S24 вместо iPhone 15, цвет чёрный ' });
check('альтернатива с отличиями сохраняется', typeof oAlt === 'string' && admin(`select alternative_diff from public.offers where id = ${q(oAlt)}`) === 'Samsung Galaxy S24 вместо iPhone 15, цвет чёрный', oAlt);
const seen = uid => run(uid, `select coalesce(jsonb_agg(jsonb_build_object('id', id, 'alt', is_alternative, 'diff', alternative_diff)), '[]') from public.offers where request_id = ${q(wOld)}`);
check('покупатель видит отличия во всех предложениях своего желания', seen(author).length === 2 && seen(author).some(o => o.alt && /Samsung/.test(o.diff)), seen(author));
check('продавец видит только своё предложение', seen(seller).length === 1 && seen(seller)[0].alt === false);
check('посторонний и гость не видят предложений', seen(stranger).length === 0 && (seen(null).length === 0 || denied(seen(null))), [seen(stranger), seen(null)]);
check('продавец не может переписать отметку альтернативы', /permission denied|нельзя менять/.test(run(seller2, `update public.offers set alternative_diff = 'то же самое, честно' where id = ${q(oAlt)} returning to_jsonb(id)`).error || ''));
check('альтернатива не меняет желание и не создаёт сделку', row(wOld).status === 'open' && admin(`select count(*) from public.deals where request_id = ${q(wOld)}`) === '0');
check('после отмены альтернатив у желания отметка в уже отправленном предложении остаётся', alt(author, wOld, []).changed === true && seen(author).some(o => o.alt));

// ───────────────────────── 4. Итоги закрытого желания ─────────────────────────
section('4. Итоги закрытого желания');
const close = (uid, id, reason = null, comment = null) => run(uid, `select public.gimi_request_close_v117(${q(id)}::uuid, ${reason === null ? 'null' : q(reason)}, ${comment === null ? 'null' : q(comment)})`);
const outcomes = (uid, id) => run(uid, `select public.gimi_request_outcomes_v117(${q(id)}::uuid)`);
const reviewCount = () => admin(`select (select count(*) from public.seller_reviews) + (select count(*) from hochu_growth_private.buyer_reviews)`);
const reviews0 = reviewCount(), deals0 = admin('select count(*) from public.deals');
check('посторонний не может закрыть чужое желание', /не найдено/.test(close(stranger, wAlt, 'changed_mind').error || '') && row(wAlt).status === 'open');
check('гость не может закрыть желание', denied(close(null, wAlt)) && row(wAlt).status === 'open');
check('неизвестная причина отклоняется, желание остаётся открытым', /Неизвестная причина/.test(close(other, wAlt, 'because').error || '') && row(wAlt).status === 'open');
const c1 = close(other, wAlt, 'found_elsewhere');
check('закрытие с причиной: статус и причина хранятся раздельно', c1.closed_now === true && c1.reason === 'found_elsewhere' && row(wAlt).status === 'closed' && closures(wAlt).length === 1 && closures(wAlt)[0].kind === 'self', c1);
const c1b = close(other, wAlt, 'found_elsewhere');
check('повтор запроса после «потери сети» не создаёт второй записи', c1b.closed === true && c1b.closed_now === false && closures(wAlt).length === 1, c1b);
check('автор видит историю закрытия', outcomes(other, wAlt).items?.length === 1 && outcomes(other, wAlt).items[0].reason === 'found_elsewhere');
check('посторонний историю не видит', /не найдено/.test(outcomes(stranger, wAlt).error || ''));
check('гость историю не видит', denied(outcomes(null, wAlt)));
// Повторное открытие сохраняет историю.
run(other, `select to_jsonb(public.hochu_request_set_status_v220(${q(wAlt)}::uuid, 'open')::text)`);
check('после повторного открытия прежнее закрытие осталось в истории', row(wAlt).status === 'open' && closures(wAlt).length === 1 && closures(wAlt)[0].reopened_at !== null && closures(wAlt)[0].reason === 'found_elsewhere');
const c2 = close(other, wAlt);
check('можно закрыть без ответа', c2.closed_now === true && c2.reason === null && c2.reason_saved === false && closures(wAlt).length === 2 && closures(wAlt)[1].reason === null, c2);
const c3 = close(other, wAlt, 'other', '  Решили   подождать до весны ');
check('причину можно назвать позже; комментарий к «Другое» сохраняется', c3.reason === 'other' && closures(wAlt).length === 2 && closures(wAlt)[1].comment === 'Решили подождать до весны' && closures(wAlt)[0].reason === 'found_elsewhere', c3);
check('комментарий длиннее 300 символов отклоняется', /не длиннее 300/.test(close(other, wAlt, 'other', 'я'.repeat(301)).error || ''));
check('комментарий хранится только с причиной «Другое»', close(other, wAlt, 'changed_mind', 'не должен сохраниться').reason === 'changed_mind' && closures(wAlt)[1].comment === null);
close(other, wAlt, 'other', 'Решили подождать до весны');
check('«Купил здесь» не создаёт сделку и отзыв', (() => { const w = wish(member3); const r = close(member3, w, 'bought_here'); return r.reason === 'bought_here' && r.deal_id === null && admin('select count(*) from public.deals') === deals0 && reviewCount() === reviews0; })());
// Прежний путь закрытия (старый интерфейс) — без причины, но учитывается.
const wLegacy = wish(stranger);
run(stranger, `select to_jsonb(public.hochu_request_set_status_v220(${q(wLegacy)}::uuid, 'closed')::text)`);
check('закрытие прежней кнопкой учитывается как «без ответа»', row(wLegacy).status === 'closed' && closures(wLegacy).length === 1 && closures(wLegacy)[0].kind === 'self' && closures(wLegacy)[0].reason === null, closures(wLegacy));
// Истечение срока — настоящей функцией площадки.
const wExp = wish(member1);
admin(`update public.requests set expires_at = now() - interval '1 minute' where id = ${q(wExp)}`);
admin(`select hochu_lifetime_private.expire_due(array[${q(wExp)}::uuid], clock_timestamp(), 10)`);
check('истечение срока записывается отдельно, без причины', row(wExp).status === 'closed' && closures(wExp).length === 1 && closures(wExp)[0].kind === 'expired' && closures(wExp)[0].reason === null, [row(wExp).status, closures(wExp)]);
const cExp = close(member1, wExp, 'changed_mind');
// Новый аудит, п. 464: раньше истёкшему желанию причину не приписывали вовсе. Теперь автор может ответить «уже купил» —
// тогда закрытие становится его решением (подробно — wish_close_delete_test.mjs); само истечение причины по-прежнему не несёт.
check('автор сам закрывает истёкшее желание: итог «закрыто автором», причина сохранена', cExp.kind === 'self' && cExp.reason_saved === true && closures(wExp).length === 1 && closures(wExp)[0].kind === 'self' && closures(wExp)[0].reason === 'changed_mind' && row(wExp).status === 'closed', cExp);
// Выбор продавца — настоящей функцией сделки.
const sel = run(author, `select to_jsonb(public.gimi_select_offer_v58(${q(oPlain)}::uuid, 65000, 'Есть в наличии, новый, гарантия год')::text)`);
const dealRow = () => JSON.parse(admin(`select coalesce((select to_jsonb(d) from public.deals d where request_id = ${q(wOld)}), 'null')`));
check('выбор продавца закрывает желание как сделку', row(wOld).status === 'closed' && closures(wOld).length === 1 && closures(wOld)[0].kind === 'deal' && dealRow()?.status === 'selected', [sel, closures(wOld)]);
const cDeal = close(author, wOld, 'bought_here');
check('«Купил здесь» не завершает сделку и не меняет её', cDeal.kind === 'deal' && cDeal.reason_saved === false && cDeal.deal_id === dealRow().id && dealRow().status === 'selected' && dealRow().completed_at === null && reviewCount() === reviews0, cDeal);
check('в истории автору возвращается сделка для перехода к её этапам', outcomes(author, wOld).deal_id === dealRow().id);
// Удаление.
const wDel = wish(member2);
run(member2, `delete from public.requests where id = ${q(wDel)} returning to_jsonb(id)`);
check('удаление открытого желания записывается отдельно и без автора', closures(wDel).length === 1 && closures(wDel)[0].kind === 'deleted' && closures(wDel)[0].reason === null && closures(wDel)[0].buyer_id === null, closures(wDel));
run(other, `delete from public.requests where id = ${q(wAlt)} returning to_jsonb(id)`);
check('при удалении закрытого желания причина остаётся в статистике, комментарий стирается', closures(wAlt).length === 2 && closures(wAlt)[1].reason === 'other' && closures(wAlt)[1].comment === null && !closures(wAlt).some(c => c.kind === 'deleted'), closures(wAlt));
// Сводка владельца.
const stats = (uid, from = null, to = null) => run(uid, `select public.gimi_owner_close_stats_v117(${from ? q(from) + '::date' : 'null'}, ${to ? q(to) + '::date' : 'null'})`);
const base = JSON.parse(admin(`select jsonb_build_object('total', count(*), 'none', count(*) filter (where kind = 'self' and reason is null), 'expired', count(*) filter (where kind = 'expired'), 'deal', count(*) filter (where kind = 'deal'), 'deleted', count(*) filter (where kind = 'deleted'), 'other', count(*) filter (where reason = 'other')) from gimi_v117_private.closures`));
const s = stats(owner);
check('владелец видит сводку за период, включая закрытия без ответа', s.total === base.total && s.reasons.none === base.none && s.reasons.none >= 1 && s.kinds.expired === base.expired && s.kinds.deal === base.deal && s.kinds.deleted === base.deleted && s.reasons.other === base.other && s.reasons.bought_here >= 1, [s, base]);
check('сводка не содержит имён, желаний и комментариев', !/comment|request_id|buyer|[0-9a-f]{8}-[0-9a-f]{4}/.test(JSON.stringify(s)));
check('выбранный период учитывается', stats(owner, '2020-01-01', '2020-01-31').total === 0 && /Проверь период/.test(stats(owner, '2026-02-01', '2026-01-01').error || ''));
check('сводка закрыта для обычного пользователя, администратора без прав владельца и гостя', /только владельцу/.test(stats(author).error || '') && /только владельцу/.test(stats(moder).error || '') && denied(stats(null)));
const wCom = wish(seller2); close(seller2, wCom, 'other', 'Комментарий для администрации');
const comments = uid => run(uid, `select public.gimi_close_comments_v117(null, null)`);
check('комментарии доступны владельцу и администратору, без имён авторов', comments(owner).some(c => c.comment === 'Комментарий для администрации') && comments(moder).length >= 1 && !/buyer|request/.test(JSON.stringify(comments(owner))), comments(owner));
check('комментарии закрыты для обычного пользователя и гостя', /только администрации/.test(comments(stranger).error || '') && denied(comments(null)));
check('автор видит свой комментарий, администратор — тоже', outcomes(seller2, wCom).items[0].comment === 'Комментарий для администрации' && outcomes(moder, wCom).items.length === 1);
check('таблица итогов закрыта от браузера', /permission denied/.test(run(author, 'select to_jsonb(count(*)) from gimi_v117_private.closures').error || ''));

// ───────────────────────── 2. Доставка в совместных покупках ─────────────────────────
section('2. Объединённая доставка в совместных покупках');
const uuid = () => admin('select gen_random_uuid()');
const crowd = (uid, token, fields = {}) => run(uid, `select public.hochu_crowd_v43('create', ${J({ token, title: 'iPhone 15 256 ГБ для всех', category: CAT, city: 'Екатеринбург', description: 'Бренд / марка: Apple\nМодель: iPhone 15\nВстроенная память: 256 ГБ', target: 6, days: 14, wanted_price: null, image_paths: [], ...fields })})`);
const join = (uid, cid, yes = true) => run(uid, `select public.hochu_crowd_membership_v200(${q(cid)}::uuid, ${yes})`);
const dv = (uid, action, data) => run(uid, `select public.gimi_crowd_delivery_v117(${q(action)}, ${J(data)})`);
const g = crowd(author, uuid());
const cid = g.id;
check('группа для проверок создана прежней функцией', typeof cid === 'string', g);
join(member1, cid); join(member2, cid); join(member3, cid);
const bid = run(seller, `select to_jsonb(public.hochu_crowd_bid_v200(${q(cid)}::uuid, 2, 60000, 'Опт от двух штук'))`);
run(seller2, `select to_jsonb(public.hochu_crowd_bid_v200(${q(cid)}::uuid, 3, 59000, 'Опт от трёх штук'))`);
const crowdDeals0 = admin('select count(*) from public.hochu_crowd_deals_v210');
let s0 = dv(null, 'get', { campaign_id: cid });
check('гость видит только открытую часть: точки нет, условий нет', s0.role === 'guest' && s0.point === null && s0.terms.length === 0 && s0.my === null && s0.counts.undecided === 4, s0);
check('по умолчанию способ получения — «пока не определился»', dv(member1, 'get', { campaign_id: cid }).my.method === 'undecided');
check('посторонний не может выбрать способ получения', /участники группы/.test(dv(stranger, 'choose', { campaign_id: cid, method: 'individual' }).error || ''));
check('гость не может ничего менять', denied(dv(null, 'choose', { campaign_id: cid, method: 'individual' })));
check('общую точку нельзя выбрать, пока её не предложил организатор', /ещё не предложил/.test(dv(member1, 'choose', { campaign_id: cid, method: 'pickup' }).error || ''));
check('участник не может предложить точку вместо организатора', /организатор/.test(dv(member1, 'point_set', { campaign_id: cid, area: 'ТЦ Гринвич', place: 'у входа №3' }).error || ''));
check('телефон в описании точки отклоняется', /телефоны и ссылки/.test(dv(author, 'point_set', { campaign_id: cid, area: 'ТЦ Гринвич, звоните 8 912 345-67-89', place: 'у входа №3' }).error || ''));
check('домашний адрес в открытом описании отклоняется', /без домашнего адреса/.test(dv(author, 'point_set', { campaign_id: cid, area: 'ул. Ленина 5, кв. 12', place: 'у входа' }).error || ''));
const p1 = dv(author, 'point_set', { campaign_id: cid, area: 'ТЦ Гринвич, центр', place: 'Вход №3 со стороны ул. Вайнера, у стойки информации' });
check('организатор предлагает общую точку', p1.changed === true && p1.point.version === 1 && p1.point.place_visible === true && /стойки/.test(p1.point.place), p1);
check('повтор того же предложения точки не меняет версию', (() => { const r = dv(author, 'point_set', { campaign_id: cid, area: 'ТЦ Гринвич, центр', place: 'Вход №3 со стороны ул. Вайнера, у стойки информации' }); return r.changed === false && r.point.version === 1; })());
const guestView = dv(null, 'get', { campaign_id: cid }), strangerView = dv(stranger, 'get', { campaign_id: cid }), sellerView = dv(seller, 'get', { campaign_id: cid }), undecidedView = dv(member1, 'get', { campaign_id: cid });
check('точное место скрыто от гостя, постороннего, продавца без сделки и не выбравшего участника', [guestView, strangerView, sellerView, undecidedView].every(v => v.point.area === 'ТЦ Гринвич, центр' && v.point.place === null && v.point.place_visible === false) && !/стойки/.test(JSON.stringify([guestView, strangerView, sellerView, undecidedView].map(v => v.point))), [guestView.point, strangerView.point, sellerView.point, undecidedView.point]);
const ch1 = dv(member1, 'choose', { campaign_id: cid, method: 'pickup' });
check('участник добровольно выбирает общую точку и видит точное место', ch1.my.method === 'pickup' && /стойки/.test(ch1.point.place) && ch1.counts.pickup === 1 && ch1.counts.undecided === 3, ch1);
check('никто не переведён на общую точку автоматически', dv(member2, 'get', { campaign_id: cid }).my.method === 'undecided');
check('условия доставки указывает только продавец с предложением', /продавец/.test(dv(member1, 'terms_set', { campaign_id: cid, individual_cost: '300' }).error || '') && /продавец/.test(dv(stranger, 'terms_set', { campaign_id: cid, individual_cost: '300' }).error || ''));
check('отрицательная или нечисловая стоимость отклоняется', /рубли/.test(dv(seller, 'terms_set', { campaign_id: cid, individual_cost: '-5' }).error || '') && /рубли/.test(dv(seller, 'terms_set', { campaign_id: cid, group_cost: 'много' }).error || ''));
check('телефон в условиях получения отклоняется', /телефоны и ссылки/.test(dv(seller, 'terms_set', { campaign_id: cid, individual_cost: '300', receive_terms: 'Звоните +7 (912) 345-67-89' }).error || ''));
const t1 = dv(seller, 'terms_set', { campaign_id: cid, individual_cost: '350', group_cost: '600', split_rule: 'equal', receive_terms: 'Отправка в течение 3 дней после оплаты. Хранение в точке 5 дней.' });
const mine = v => v.terms.find(t => t.mine);
check('продавец указывает обе стоимости, правило деления и условия', t1.changed === true && mine(t1).individual_cost === 350 && mine(t1).group_cost === 600 && mine(t1).split_rule === 'equal' && mine(t1).version === 1, t1);
check('повтор тех же условий не меняет версию', (() => { const r = dv(seller, 'terms_set', { campaign_id: cid, individual_cost: '350', group_cost: '600', split_rule: 'equal', receive_terms: 'Отправка в течение 3 дней после оплаты. Хранение в точке 5 дней.' }); return r.changed === false && mine(r).version === 1; })());
const t2 = dv(seller2, 'terms_set', { campaign_id: cid, individual_cost: '0' });
check('неизвестная стоимость остаётся неизвестной, а не нулём; явный ноль — это ноль', mine(t2).group_cost === null && mine(t2).per_recipient === null && mine(t2).individual_cost === 0, mine(t2));
const termOf = (view, sid) => view.terms.find(t => t.seller_id === sid);
let v1 = dv(member1, 'get', { campaign_id: cid });
check('расчёт на участника: один получатель — вся сумма', termOf(v1, seller).recipients === 1 && termOf(v1, seller).per_recipient === 600 && termOf(v1, seller).my_state.amount === 600, termOf(v1, seller));
dv(member2, 'choose', { campaign_id: cid, method: 'pickup' }); dv(author, 'choose', { campaign_id: cid, method: 'pickup' }); dv(member3, 'choose', { campaign_id: cid, method: 'individual' });
v1 = dv(member1, 'get', { campaign_id: cid });
check('расчёт учитывает число получателей: 600 ₽ на троих — по 200 ₽', termOf(v1, seller).recipients === 3 && termOf(v1, seller).per_recipient === 200 && v1.counts.pickup === 3 && v1.counts.individual === 1 && v1.counts.undecided === 0, [termOf(v1, seller), v1.counts]);
check('цена товара, доставка за участника и доставка за группу — разные поля', termOf(v1, seller).group_cost === 600 && termOf(v1, seller).per_recipient === 200 && termOf(v1, seller).individual_cost === 350);
check('подтверждение без актуального отпечатка условий отклоняется', /Условия изменились/.test(dv(member1, 'confirm', { campaign_id: cid, seller_id: seller, fingerprint: 'старый' }).error || ''));
const cf1 = dv(member1, 'confirm', { campaign_id: cid, seller_id: seller, fingerprint: termOf(v1, seller).my_state.fingerprint });
check('участник подтверждает условия доставки', termOf(cf1, seller).my_state.confirmed === true && termOf(cf1, seller).my_state.confirmed_amount === 200 && termOf(cf1, seller).my_state.confirmed_recipients === 3, termOf(cf1, seller).my_state);
check('повтор подтверждения не создаёт дубль', (() => { dv(member1, 'confirm', { campaign_id: cid, seller_id: seller, fingerprint: termOf(v1, seller).my_state.fingerprint }); return admin(`select count(*) from gimi_v117_private.delivery_confirmations where campaign_id = ${q(cid)} and buyer_id = ${q(member1)}`) === '1'; })());
const v3 = dv(member3, 'get', { campaign_id: cid });
const cf3 = dv(member3, 'confirm', { campaign_id: cid, seller_id: seller, fingerprint: termOf(v3, seller).my_state.fingerprint });
check('участник с индивидуальной доставкой подтверждает свою стоимость', termOf(cf3, seller).my_state.confirmed === true && termOf(cf3, seller).my_state.confirmed_amount === 350 && cf3.point.place === null, termOf(cf3, seller).my_state);
check('нельзя подтвердить неизвестную стоимость', /ещё не указал стоимость/.test(dv(member1, 'confirm', { campaign_id: cid, seller_id: seller2, fingerprint: 'x' }).error || ''));
check('продавец и организатор видят число действующих подтверждений', termOf(dv(seller, 'get', { campaign_id: cid }), seller).confirmed_count === 2 && termOf(dv(author, 'get', { campaign_id: cid }), seller).confirmed_count === 2 && termOf(dv(stranger, 'get', { campaign_id: cid }), seller).confirmed_count === null);
// Состав группы изменился.
join(member2, cid, false);
let v1b = dv(member1, 'get', { campaign_id: cid });
check('участник вышел — число получателей и сумма пересчитаны', termOf(v1b, seller).recipients === 2 && termOf(v1b, seller).per_recipient === 300 && v1b.members === 3, termOf(v1b, seller));
check('изменение суммы требует повторного подтверждения затронутого участника', termOf(v1b, seller).my_state.confirmed === false && termOf(v1b, seller).my_state.stale === true && termOf(v1b, seller).my_state.confirmed_amount === 200);
check('не затронутый участник (индивидуальная доставка) остаётся подтверждённым', termOf(dv(member3, 'get', { campaign_id: cid }), seller).my_state.confirmed === true);
check('вышедший участник больше не выбирает и не подтверждает', /участники группы/.test(dv(member2, 'choose', { campaign_id: cid, method: 'pickup' }).error || '') && dv(member2, 'get', { campaign_id: cid }).point.place === null);
dv(member1, 'confirm', { campaign_id: cid, seller_id: seller, fingerprint: termOf(v1b, seller).my_state.fingerprint });
// Продавец меняет цену.
const notes0 = admin(`select count(*) from public.notifications where recipient_id = ${q(member1)}`);
dv(seller, 'terms_set', { campaign_id: cid, individual_cost: '350', group_cost: '800', split_rule: 'equal', receive_terms: 'Отправка в течение 3 дней после оплаты. Хранение в точке 5 дней.' });
v1b = dv(member1, 'get', { campaign_id: cid });
check('изменение цены продавцом снимает подтверждение и уведомляет участника', termOf(v1b, seller).my_state.confirmed === false && termOf(v1b, seller).my_state.stale === true && termOf(v1b, seller).per_recipient === 400 && Number(admin(`select count(*) from public.notifications where recipient_id = ${q(member1)}`)) === Number(notes0) + 1, termOf(v1b, seller).my_state);
check('цена общей доставки не затрагивает участника с индивидуальной доставкой', termOf(dv(member3, 'get', { campaign_id: cid }), seller).my_state.confirmed === true);
dv(member1, 'confirm', { campaign_id: cid, seller_id: seller, fingerprint: termOf(v1b, seller).my_state.fingerprint });
// Организатор меняет место.
const p2 = dv(author, 'point_set', { campaign_id: cid, area: 'ТЦ Гринвич, центр', place: 'Вход №1 со стороны ул. 8 Марта' });
v1b = dv(member1, 'get', { campaign_id: cid });
check('изменение места: версия растёт, выбор и подтверждение участника требуют повтора', p2.point.version === 2 && v1b.my.point_stale === true && termOf(v1b, seller).my_state.confirmed === false && termOf(v1b, seller).my_state.stale === true && v1b.counts.pickup === 1, [v1b.my, v1b.counts, termOf(v1b, seller).my_state]);
check('после смены места стоимость в точку помечена как устаревшая, расчёт не показывается', termOf(v1b, seller).group_quote_stale === true && termOf(v1b, seller).per_recipient === null);
check('подтвердить до повторного выбора точки нельзя', /Место получения изменилось/.test(dv(member1, 'confirm', { campaign_id: cid, seller_id: seller, fingerprint: 'x' }).error || ''));
dv(member1, 'choose', { campaign_id: cid, method: 'pickup' });
check('после повторного выбора точки нужна новая стоимость продавца', /ещё не указал стоимость доставки в текущую/.test(dv(member1, 'confirm', { campaign_id: cid, seller_id: seller, fingerprint: 'x' }).error || ''));
dv(seller, 'terms_set', { campaign_id: cid, individual_cost: '350', group_cost: '800', split_rule: 'custom', split_note: 'Организатор платит половину, остальное поровну', receive_terms: 'Отправка в течение 3 дней.' });
v1b = dv(member1, 'get', { campaign_id: cid });
check('особое правило деления: сумма на участника не выдумывается', termOf(v1b, seller).split_rule === 'custom' && termOf(v1b, seller).per_recipient === null && termOf(v1b, seller).my_state.amount === null && termOf(v1b, seller).my_state.fingerprint !== null && termOf(v1b, seller).group_quote_stale === false, termOf(v1b, seller));
check('особое правило без описания отклоняется', /Опиши, как делится/.test(dv(seller, 'terms_set', { campaign_id: cid, group_cost: '800', split_rule: 'custom', split_note: '' }).error || ''));
check('подтверждение снимается самим участником', (() => { dv(member1, 'confirm', { campaign_id: cid, seller_id: seller, fingerprint: termOf(v1b, seller).my_state.fingerprint }); const r = dv(member1, 'unconfirm', { campaign_id: cid, seller_id: seller }); return termOf(r, seller).my_state.confirmed === false && termOf(r, seller).my_state.stale === false; })());
// Продавец получает точное место только с активной сделкой группы.
const deal = run(seller, `select to_jsonb(public.hochu_crowd_open_deal_v211(${q(bid)}::uuid))`);
check('продавец с открытой сделкой группы видит точное место, другой продавец — нет', typeof deal === 'string' && /Вход №1/.test(dv(seller, 'get', { campaign_id: cid }).point.place || '') && dv(seller2, 'get', { campaign_id: cid }).point.place === null, deal);
check('обсуждение доставки не создало заказов и оплат', Number(admin('select count(*) from public.hochu_crowd_deals_v210')) === Number(crowdDeals0) + 1 && admin(`select count(*) from public.hochu_crowd_deals_v210 where campaign_id = ${q(cid)} and seller_id <> ${q(seller)}`) === '0');
// Организатор убирает точку.
const pc = dv(author, 'point_clear', { campaign_id: cid });
check('организатор убирает точку: выбравшие её возвращаются к «не определился»', pc.point === null && pc.counts.pickup === 0 && dv(member1, 'get', { campaign_id: cid }).my.method === 'undecided' && /ещё не предложил/.test(dv(member1, 'choose', { campaign_id: cid, method: 'pickup' }).error || ''), pc);
check('стоимость в убранную точку не показывается как действующая', termOf(dv(member1, 'get', { campaign_id: cid }), seller).group_quote_stale === true);
check('данные о точке не удалены, а выключены', admin(`select active::text || '|' || version from gimi_v117_private.delivery_points where campaign_id = ${q(cid)}`) === 'false|3');
check('несуществующая группа и неизвестное действие отклоняются', /недоступна|не найдена/.test(dv(author, 'get', { campaign_id: uuid() }).error || '') && /Неизвестное действие/.test(dv(author, 'drop', { campaign_id: cid }).error || ''));
admin(`update public.hochu_crowd_deals_v210 set status = 'cancelled' where campaign_id = ${q(cid)}; update public.hochu_crowd_campaigns_v200 set status = 'closed' where id = ${q(cid)}`);
check('в завершённой группе условия больше не меняются, но читаются', /Сбор завершён/.test(dv(member1, 'choose', { campaign_id: cid, method: 'individual' }).error || '') && dv(member1, 'get', { campaign_id: cid }).editable === false);
check('таблицы доставки закрыты от браузера', /permission denied/.test(run(author, 'select to_jsonb(count(*)) from gimi_v117_private.delivery_points').error || '') && /permission denied/.test(run(null, 'select to_jsonb(count(*)) from gimi_v117_private.delivery_terms').error || ''));

// ───────────────────────── 3. Объединение похожих желаний ─────────────────────────
section('3. Объединение похожих желаний');
const mt = (uid, action, data) => run(uid, `select public.gimi_wish_match_v117(${q(action)}, ${J(data)})`);
const [u1, u2, u3, u4, u5, u6] = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6'].map(user);
const pubs = uid => admin(`select count(*) from gimi_buyer_private.publications where user_id = ${q(uid)}`);
const CAT3 = 'Смартфоны подбор ' + stamp;
const mine1 = wish(u1, { category: CAT3 });
const gSame = crowd(u2, uuid(), { category: CAT3 }).id;
const gCity = crowd(u3, uuid(), { category: CAT3, city: 'Москва', title: 'iPhone 15 256 ГБ в Москве' }).id;
const gBrand = crowd(u4, uuid(), { category: CAT3, title: 'Смартфон Samsung Galaxy S24', description: 'Бренд / марка: Samsung\nМодель: Galaxy S24' }).id;
const gOtherCat = crowd(u2, uuid(), { category: 'Другая категория ' + stamp }).id;
const wSame = wish(u3, { category: CAT3, title: 'Айфон iPhone 15 256 ГБ новый' });
const wUsed = wish(u4, { category: CAT3, description: phone('Б/у') });
const wHidden = wish(u5, { category: CAT3 });
const wClosed = wish(u6, { category: CAT3 });
admin(`update public.requests set is_hidden = true where id = ${q(wHidden)}`);
run(u6, `select to_jsonb(public.hochu_request_set_status_v220(${q(wClosed)}::uuid, 'closed')::text)`);
check('данные для подбора созданы', [mine1, gSame, gCity, gBrand, gOtherCat, wSame, wUsed, wHidden, wClosed].every(x => typeof x === 'string'), [mine1, gSame, gCity, gBrand, wSame, wUsed, wHidden, wClosed]);
const pubs1 = pubs(u1);
let sg = mt(u1, 'suggest', { request_id: mine1 });
const ids = list => list.map(x => x.id);
check('подходящая группа найдена и объяснена простыми словами', ids(sg.groups).includes(gSame) && sg.groups.find(x => x.id === gSame).reasons.some(r => /та же модель/.test(r)) && sg.groups.find(x => x.id === gSame).reasons.some(r => /тот же город/.test(r)), sg.groups);
check('группа в другом городе не предлагается при самовывозе', !ids(sg.groups).includes(gCity));
check('другой бренд не предлагается без разрешённой альтернативы', !ids(sg.groups).includes(gBrand));
check('другая категория не предлагается', !ids(sg.groups).includes(gOtherCat));
check('похожее открытое желание найдено', ids(sg.wishes).includes(wSame), sg.wishes);
check('б/у вместо нового не предлагается без разрешения', !ids(sg.wishes).includes(wUsed));
check('скрытые и закрытые чужие желания не показываются', !ids(sg.wishes).includes(wHidden) && !ids(sg.wishes).includes(wClosed));
check('в подборе нет данных об авторах', !/buyer_id|owner_id|display_name|email/.test(JSON.stringify(sg)));
check('подбор не расходует публикации и ничего не создаёт', pubs(u1) === pubs1 && admin(`select count(*) from public.hochu_crowd_members_v200 where buyer_id = ${q(u1)}`) === '0' && row(mine1).status === 'open');
alt(u1, mine1, ['brand', 'model', 'used']);
sg = mt(u1, 'suggest', { request_id: mine1 });
check('разрешённые альтернативы расширяют подбор и названы в объяснении', ids(sg.groups).includes(gBrand) && sg.groups.find(x => x.id === gBrand).reasons.some(r => /другой бренд — в желании отмечено/.test(r)) && ids(sg.wishes).includes(wUsed) && sg.wishes.find(x => x.id === wUsed).reasons.some(r => /б\/у вместо нового/.test(r)), [sg.groups, sg.wishes]);
check('точное совпадение стоит выше альтернативы', sg.groups[0].id === gSame);
const draft = mt(u1, 'suggest', { title: 'Смартфон iPhone 15 256 ГБ', category: CAT3, city: 'Пермь', description: phone('Новое', 'Доставка'), alt_options: [] });
check('подбор по черновику: другой город подходит, если выбрана доставка', ids(draft.groups).includes(gSame) && ids(draft.groups).includes(gCity) && draft.groups.find(x => x.id === gCity).reasons.some(r => /подойдёт доставка/.test(r)), draft.groups);
check('подбор по черновику не создаёт желание', admin(`select count(*) from public.requests where buyer_id = ${q(u1)}`) === '1' && pubs(u1) === pubs1);
check('гость не получает рекомендаций', denied(mt(null, 'suggest', { title: 'Смартфон iPhone 15', category: CAT3, city: 'Екатеринбург' })));
check('по чужому желанию подбор недоступен', /не найдено/.test(mt(u2, 'suggest', { request_id: mine1 }).error || ''));
admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(u1)}, ${q(u3)})`);
sg = mt(u1, 'suggest', { request_id: mine1 });
check('записи заблокированного пользователя не предлагаются', !ids(sg.wishes).includes(wSame) && !ids(sg.groups).includes(gCity), [sg.wishes, sg.groups]);
admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(u1)}`);
// Добровольное присоединение — прежней функцией.
check('пользователь не объединён автоматически', admin(`select count(*) from public.hochu_crowd_members_v200 where campaign_id = ${q(gSame)}`) === '1');
join(u1, gSame);
sg = mt(u1, 'suggest', { request_id: mine1 });
check('после добровольного вступления группа помечена, желание осталось открытым и своим', sg.groups.find(x => x.id === gSame).joined === true && row(mine1).status === 'open' && row(mine1).buyer_id === u1);
join(u1, gSame, false);
// Группа на основе желания.
check('ключ группы выдаётся только автору открытого желания', /не найдено/.test(mt(u2, 'group_token', { request_id: mine1 }).error || '') && denied(mt(null, 'group_token', { request_id: mine1 })) && /только на основе открытого/.test(mt(u6, 'group_token', { request_id: wClosed }).error || ''));
const tk = mt(u1, 'group_token', { request_id: mine1 });
check('подготовка группы не создаёт её и не расходует публикацию', tk.existing === false && /^[0-9a-f-]{36}$/.test(tk.token) && tk.prefill.title === row(mine1).title && pubs(u1) === pubs1 && admin(`select count(*) from public.hochu_crowd_campaigns_v200 where creator_id = ${q(u1)}`) === '0', tk);
check('повторная подготовка возвращает тот же ключ', mt(u1, 'group_token', { request_id: mine1 }).token === tk.token);
const made = crowd(u1, tk.token, { category: CAT3, title: tk.prefill.title, description: tk.prefill.description.slice(0, 1000) });
check('группа создана действующим процессом и учтена в квоте один раз', made.already_created === false && Number(pubs(u1)) === Number(pubs1) + 1, made);
const again = crowd(u1, tk.token, { category: CAT3, title: tk.prefill.title, description: tk.prefill.description.slice(0, 1000) });
check('повтор запроса после ошибки сети возвращает ту же группу без второго списания', again.already_created === true && again.id === made.id && Number(pubs(u1)) === Number(pubs1) + 1 && admin(`select count(*) from public.hochu_crowd_campaigns_v200 where creator_id = ${q(u1)}`) === '1', again);
const tk2 = mt(u1, 'group_token', { request_id: mine1 });
check('повторное открытие формы ведёт в уже созданную группу, а не создаёт вторую', tk2.existing === true && tk2.campaign_id === made.id, tk2);
check('желание не закрылось и не сменило владельца', row(mine1).status === 'open' && row(mine1).buyer_id === u1 && closures(mine1).length === 0);
sg = mt(u1, 'suggest', { request_id: mine1 });
check('в подборе видна своя группа на основе желания', sg.my_group?.id === made.id && sg.my_group.open === true && sg.my_group.members === 1, sg.my_group);
// Приглашения.
check('приглашать может только организатор', /только организатор/.test(mt(u2, 'invite', { campaign_id: made.id, request_id: wSame }).error || '') && denied(mt(null, 'invite', { campaign_id: made.id, request_id: wSame })));
check('нельзя пригласить по скрытому или закрытому желанию', /недоступно/.test(mt(u1, 'invite', { campaign_id: made.id, request_id: wHidden }).error || '') && /недоступно/.test(mt(u1, 'invite', { campaign_id: made.id, request_id: wClosed }).error || ''));
const notes3 = admin(`select count(*) from public.notifications where recipient_id = ${q(u3)}`);
const i1 = mt(u1, 'invite', { campaign_id: made.id, request_id: wSame });
check('организатор приглашает автора похожего желания; тот получает уведомление', i1.status === 'pending' && i1.already === false && Number(admin(`select count(*) from public.notifications where recipient_id = ${q(u3)}`)) === Number(notes3) + 1, i1);
const i1b = mt(u1, 'invite', { campaign_id: made.id, request_id: wSame });
check('повторное приглашение не создаёт дубль и второе уведомление', i1b.already === true && admin(`select count(*) from gimi_v117_private.invites where campaign_id = ${q(made.id)}`) === '1' && Number(admin(`select count(*) from public.notifications where recipient_id = ${q(u3)}`)) === Number(notes3) + 1, i1b);
check('приглашение само никого не добавляет в группу', admin(`select count(*) from public.hochu_crowd_members_v200 where campaign_id = ${q(made.id)}`) === '1');
const inv = mt(u3, 'invites', {});
check('приглашённый видит приглашение у своего желания', inv.items.length === 1 && inv.items[0].request_id === wSame && inv.items[0].group.id === made.id && mt(u3, 'suggest', { request_id: wSame }).invites.length === 1, inv);
check('посторонний чужих приглашений не видит и ответить не может', mt(u4, 'invites', {}).items.length === 0 && /не найдено/.test(mt(u4, 'respond', { invite_id: inv.items[0].id, accept: true }).error || '') && /не найдено/.test(mt(u1, 'respond', { invite_id: inv.items[0].id, accept: true }).error || ''));
const acc = mt(u3, 'respond', { invite_id: inv.items[0].id, accept: true });
check('приглашённый сам принимает приглашение и становится участником', acc.status === 'accepted' && admin(`select count(*) from public.hochu_crowd_members_v200 where campaign_id = ${q(made.id)} and buyer_id = ${q(u3)}`) === '1', acc);
check('повтор ответа не создаёт дубль участия', mt(u3, 'respond', { invite_id: inv.items[0].id, accept: true }).already === true && admin(`select count(*) from public.hochu_crowd_members_v200 where campaign_id = ${q(made.id)}`) === '2');
check('ответ нельзя переиграть противоположным', /Ответ на это приглашение уже есть/.test(mt(u3, 'respond', { invite_id: inv.items[0].id, accept: false }).error || ''));
check('желание приглашённого осталось открытым и его собственным', row(wSame).status === 'open' && row(wSame).buyer_id === u3);
alt(u1, mine1, ['brand', 'model', 'used']);
const i2 = mt(u1, 'invite', { campaign_id: made.id, request_id: wUsed });
const inv4 = mt(u4, 'invites', { request_id: wUsed });
const dec = mt(u4, 'respond', { invite_id: inv4.items[0].id, accept: false });
check('приглашение можно отклонить — в группу человек не попадает', i2.status === 'pending' && dec.status === 'declined' && admin(`select count(*) from public.hochu_crowd_members_v200 where campaign_id = ${q(made.id)} and buyer_id = ${q(u4)}`) === '0' && mt(u4, 'invites', {}).items.length === 0, [i2, dec]);
check('отклонённое приглашение нельзя навязать повторно', mt(u1, 'invite', { campaign_id: made.id, request_id: wUsed }).status === 'declined');
sg = mt(u1, 'suggest', { request_id: mine1 });
check('в подборе отмечено, кого уже приглашали', sg.wishes.find(x => x.id === wUsed)?.invited === true, sg.wishes);
check('таблицы подбора закрыты от браузера', /permission denied/.test(run(u1, 'select to_jsonb(count(*)) from gimi_v117_private.invites').error || '') && /permission denied/.test(run(u1, 'select to_jsonb(count(*)) from gimi_v117_private.wish_groups').error || ''));

console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`);
process.exit(failed ? 1 : 0);
