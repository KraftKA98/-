// Новый аудит, п. 540: очередь обмена с CRM на стенде — настоящая база, настоящий код функции gimmi-integrations-v151 и
// поддельные CRM (crm_fake_v164.mjs). Обмен на площадке выключен; здесь он включается только в базе стенда.
// Сторожит: потерянный ответ — одна запись; отклики и сделки копятся при «Ошибке» и уходят после починки; временная
// недоступность при «Проверить» не останавливает обмен; о переходе в «Ошибку» продавец узнаёт один раз; очередь старше
// 14 дней снимается; «Отправить заново» не создаёт дублей; порция делится между продавцами.
//   STAND_DB=<свежий стенд> node supabase/tests/crm_queue_v164_test.mjs
import { execFileSync } from 'node:child_process';
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
import { createService } from '../functions/gimmi-integrations-v151/integrations-core.mjs';
import { fakeCrm, SECRETS } from './crm_fake_v164.mjs';

let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); } };
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_full' };
// Служебный вызов базы — как из функции: роль service_role, ошибка базы становится исключением.
const svc = async (action, data) => {
  try {
    return JSON.parse(execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c',
      `set role service_role; select set_config('request.jwt.claims', '{"role":"service_role"}', false); select public.gimmi_biz_svc_v151(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`],
      { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim().split('\n').pop());
  } catch (e) { throw new Error(String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0]); }
};
const id = r => r.out?.split('\n')[0];
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const drain = () => admin('select gimmi_outbox.drain()');
const later = () => admin(`update gimmi_v151_biz.outbox set next_at = now() where state = 'pending' and next_at > now()`); // «прошло время»: срок повтора наступил
const J = sql => JSON.parse(admin(sql) || 'null');

admin('update gimmi_v151_biz.providers set enabled = true'); // только в базе стенда
const S = mkUser('crm-seller'), S2 = mkUser('crm-seller2'), X = mkUser('crm-outsider');
// У каждого желания свой покупатель: защита от спама не даёт одному человеку завести много желаний подряд.
const buyers = new Map();
const wish = title => { const B = mkUser('crm-buyer'); calm(); const r = run(B, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(B)},${q(title)},'Доставка до двери','Диваны и кресла','Екатеринбург',60000) returning id`); if (!r.ok) throw new Error('посев желания: ' + r.err); return [id(r), B]; };
const offer = (seller, title, price = 30000) => { const [W, B] = wish(title); calm(); const r = run(seller, `insert into public.offers (request_id,seller_id,price,description) values (${q(W)},${q(seller)},${price},'Есть в наличии, привезу') returning id`); if (!r.ok) throw new Error('посев отклика: ' + r.err); drain(); buyers.set(id(r), B); return id(r); };
const pick = oid => { const r = run(buyers.get(oid), `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(oid)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(oid)}))->'version'))`); if (!r.ok) throw new Error('посев сделки: ' + r.err); drain(); return admin(`select id from public.deals where offer_id = ${q(oid)}`); };
const integ = (seller, provider) => J(`select row_to_json(i) from (select id, status, active, last_error, last_check_at from gimmi_v151_biz.integrations where seller_id = ${q(seller)} and provider = ${q(provider)}) i`);
const row = (seller, provider, ref) => J(`select row_to_json(o) from gimmi_v151_biz.outbox o join gimmi_v151_biz.integrations i on i.id = o.integration_id where i.seller_id = ${q(seller)} and i.provider = ${q(provider)} and o.ref_id = ${q(ref)}`);
const pending = (seller, provider) => Number(admin(`select count(*) from gimmi_v151_biz.outbox o join gimmi_v151_biz.integrations i on i.id = o.integration_id where i.seller_id = ${q(seller)} and i.provider = ${q(provider)} and o.state = 'pending'`));
const notices = seller => J(`select coalesce(json_agg(json_build_object('title', title, 'body', body) order by created_at), '[]') from public.notifications where recipient_id = ${q(seller)} and title like 'Обмен с %'`);
const events = (seller, provider) => admin(`select coalesce(string_agg(e.message, ' | ' order by e.id), '') from gimmi_v151_biz.events e join gimmi_v151_biz.integrations i on i.id = e.integration_id where i.seller_id = ${q(seller)} and i.provider = ${q(provider)}`);

const w = fakeCrm();
const service = createService({ fetch: w.fetch, svc, userFromToken: async t => (/^[0-9a-f-]{36}$/.test(t) ? { id: t } : null), secondStep: async () => 'ok', origins: ['https://site.test'], key: 'k'.repeat(40), sleep: async () => {} });
const post = async (user, body) => { const r = await service.handle(new Request('https://fn.test/', { method: 'POST', headers: { authorization: 'Bearer ' + user, 'content-type': 'application/json' }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
const TICK = admin('select tick_token from gimmi_v151_biz.settings');
const tick = async () => (await service.handle(new Request('https://fn.test/', { method: 'POST', headers: { 'x-gimmi-tick': TICK }, body: '{}' }))).json();
const B24 = 'bitrix24';

console.log('0. Подключение');
{
  const r = await post(S, { action: 'save', provider: B24, config: { export: true }, secret: SECRETS.bitrix24 });
  check('Битрикс24 подключён и проверен', r.status === 200 && r.body.ok === true && integ(S, B24).status === 'ok', r);
  const m = await post(S2, { action: 'save', provider: 'moysklad', config: { orders: true, import: false }, secret: SECRETS.moysklad });
  const a = await post(S2, { action: 'save', provider: 'amocrm', config: { subdomain: 'demo', export: true }, secret: SECRETS.amocrm });
  check('второй продавец: МойСклад и amoCRM подключены', m.body.ok === true && a.body.ok === true && integ(S2, 'moysklad').status === 'ok' && integ(S2, 'amocrm').status === 'ok', [m, a]);
}

console.log('1. Потерянный ответ: в CRM ровно одна запись');
{
  const O1 = offer(S, 'Ищу диван угловой серый');
  check('отклик встал в очередь выгрузки', row(S, B24, O1)?.state === 'pending' && row(S, B24, O1).attempts === 0, row(S, B24, O1));
  const t1 = await tick();
  check('без сбоев: один лид, задача закрыта', t1.sent === 1 && w.of(O1).length === 1 && row(S, B24, O1).state === 'done' && row(S, B24, O1).ext_id === w.of(O1)[0].id, [t1, row(S, B24, O1)]);

  const O2 = offer(S, 'Ищу кресло для чтения'); w.faults.create.push({ how: 'timeout', made: true });
  const t2 = await tick(), r2 = row(S, B24, O2);
  check('ответ потерян один раз: лид в CRM есть, задача вернулась в очередь на потом (не повторена сразу)', t2.sent === 0 && t2.failed === 1 && w.of(O2).length === 1 && r2.state === 'pending' && r2.attempts === 1 && new Date(r2.next_at) > new Date(), [t2, r2]);
  check('подключение при потерянном ответе не уходит в «Ошибку», продавцу уведомлений нет', integ(S, B24).status === 'ok' && notices(S).length === 0);
  const t2b = await tick();
  check('пока срок повтора не настал, задача не трогается', t2b.sent === 0 && t2b.failed === 0 && w.of(O2).length === 1, t2b);
  later(); const t2c = await tick(), r2c = row(S, B24, O2);
  check('повтор: запись найдена по номеру ГИММИ — задача закрыта тем же номером, лид один', t2c.sent === 1 && r2c.state === 'done' && r2c.ext_id === w.of(O2)[0].id && w.of(O2).length === 1 && r2c.attempts === 2, [t2c, r2c]);
  check('в журнале продавца — что случилось и что сделаем', /сервис не подтвердил запись.*Перед повтором проверим, нет ли её уже — повторим позже/.test(events(S, B24)) && /запись уже была создана/.test(events(S, B24)), events(S, B24));

  const O3 = offer(S, 'Ищу стол письменный белый'); w.faults.create.push({ how: 'net', made: false }, { how: 504, made: true });
  await tick(); later(); await tick(); later(); const t3 = await tick(), r3 = row(S, B24, O3);
  check('ответ потерян два раза подряд: три попытки, лид один', w.of(O3).length === 1 && r3.state === 'done' && r3.attempts === 3 && t3.sent === 1, [t3, r3]);

  // Сделка у второго продавца: заказ МойСклад и сделка amoCRM, ответы на создание потеряны.
  const O4 = offer(S2, 'Ищу шкаф-купе двухдверный'); await tick();
  const short = x => x.replace(/-/g, '').slice(0, 8);
  check('amoCRM: отклик ушёл одной сделкой', w.of(short(O4)).length === 1 && row(S2, 'amocrm', O4).state === 'done', row(S2, 'amocrm', O4));
  const O5 = offer(S2, 'Ищу комод с ящиками'); w.faults.create.push({ how: 502, made: true });
  await tick(); later(); await tick();
  check('amoCRM: ответ на создание потерян — сделка одна', w.of(short(O5)).length === 1 && row(S2, 'amocrm', O5).state === 'done' && row(S2, 'amocrm', O5).attempts === 2, row(S2, 'amocrm', O5));
  const D4 = pick(O4); w.faults.create.push({ how: 'timeout', made: true });
  const t4 = await tick(), m4 = row(S2, 'moysklad', D4);
  check('МойСклад: ответ на создание заказа потерян — заказ один, задача ждёт повтора', w.of(D4).length === 1 && m4.state === 'pending' && m4.attempts === 1, [t4, m4]);
  later(); await tick();
  check('МойСклад: повтор нашёл заказ по номеру ГИММИ — заказ один', w.of(D4).length === 1 && row(S2, 'moysklad', D4).state === 'done' && row(S2, 'moysklad', D4).ext_id === w.of(D4)[0].id, row(S2, 'moysklad', D4));
  check('amoCRM: выбор покупателя обновил ту же сделку, второй не появилось', w.of(short(O4)).length === 1 && row(S2, 'amocrm', D4).state === 'done' && w.count('patch') === 0 && w.notes.length >= 2, row(S2, 'amocrm', D4));
}

console.log('2. «Ошибка»: очередь копится, продавец узнаёт один раз');
const made = () => w.count('create');
{
  const O6 = offer(S, 'Ищу тумбу под телевизор'); w.revoked.add(B24);
  const t = await tick(), r6 = row(S, B24, O6), i = integ(S, B24);
  check('сервис не принял токен: подключение — «Ошибка», причина записана', i.status === 'error' && /Токен не принят/.test(i.last_error) && t.failed === 1, [t, i]);
  check('запись, на которой это выяснилось, осталась в очереди и попытку не потратила', r6.state === 'pending' && r6.attempts === 0 && /Токен не принят/.test(r6.last_error), r6);
  const n = notices(S);
  check('продавцу пришло одно уведомление: что случилось и что нажать', n.length === 1 && n[0].title === 'Обмен с Битрикс24 остановился' && /«Ошибку»: Токен не принят/.test(n[0].body) && /Открой «Интеграции».*нажми «Проверить»/.test(n[0].body) && /до 14 дней и уйдут сами/.test(n[0].body), n);
  check('в журнале: запись ждёт починки', /отправим, когда подключение заработает/.test(events(S, B24)) && /обнови его в настройках/.test(events(S, B24)), events(S, B24));

  const before = made(), O7 = offer(S, 'Ищу полку книжную'), O8 = offer(S, 'Ищу зеркало в прихожую');
  check('новые отклики во время «Ошибки» встают в очередь', row(S, B24, O7)?.state === 'pending' && row(S, B24, O8)?.state === 'pending' && pending(S, B24) === 3, pending(S, B24));
  const D7 = pick(O7);
  check('сделка во время «Ошибки» тоже встаёт в очередь', row(S, B24, D7)?.state === 'pending' && row(S, B24, D7).kind === 'deal' && pending(S, B24) === 4, row(S, B24, D7));
  const calls = w.calls.length, t2 = await tick();
  check('пока подключение в «Ошибке», в CRM ничего не отправляется', t2.sent === 0 && t2.failed === 0 && w.calls.length === calls && made() === before, t2);

  const c1 = await post(S, { action: 'check', provider: B24 });
  check('«Проверить» при том же отказе: по-прежнему «Ошибка», второго уведомления нет', c1.body.ok === false && !c1.body.temporary && integ(S, B24).status === 'error' && notices(S).length === 1, [c1, notices(S).length]);
  w.revoked.delete(B24); w.down = 503;
  const c2 = await post(S, { action: 'check', provider: B24 });
  check('«Проверить», когда CRM временно лежит: «Сервис сейчас не отвечает», состояние и причина прежние', c2.body.temporary === true && c2.body.error === 'Сервис сейчас не отвечает' && integ(S, B24).status === 'error' && /Токен не принят/.test(integ(S, B24).last_error) && notices(S).length === 1, c2);
  w.down = null;
  const c3 = await post(S, { action: 'check', provider: B24 });
  check('починили и проверили: «Подключено», в журнале — сколько ждёт отправки', c3.body.ok === true && integ(S, B24).status === 'ok' && integ(S, B24).last_error === '' && /Подключение снова работает\. В очереди записей: 4 — отправим по порядку/.test(events(S, B24)), [c3, events(S, B24)]);
  const t3 = await tick();
  check('после починки накопленное ушло само: три отклика и сделка', t3.sent === 4 && t3.failed === 0 && pending(S, B24) === 0 && [O6, O7, O8, D7].every(ref => row(S, B24, ref).state === 'done'), t3);
  check('каждая запись в CRM — ровно одна', [O6, O7, O8].every(ref => w.of(ref).filter(r => r.type === 'lead').length === 1) && w.of(D7).filter(r => r.type === 'deal').length === 1 && made() === before + 4, [made(), before]);
  check('сделка привязана к лиду своего отклика', w.of(D7)[0].body.LEAD_ID === Number(w.of(O7)[0].id), w.of(D7)[0].body);
  check('за весь сбой продавец получил одно уведомление, второй продавец — ни одного', notices(S).length === 1 && notices(S2).length === 0 && notices(X).length === 0, [notices(S), notices(S2)]);
}

console.log('3. Временная недоступность при «Проверить» не останавливает обмен');
{
  w.down = 503;
  const c = await post(S, { action: 'check', provider: B24 }), i = integ(S, B24);
  check('CRM отвечает 503: «Сервис сейчас не отвечает», подключение остаётся «Подключено»', c.status === 200 && c.body.ok === false && c.body.temporary === true && i.status === 'ok' && i.last_error === '', [c, i]);
  w.down = 'timeout';
  const c2 = await post(S, { action: 'check', provider: B24 });
  check('CRM не отвечает вовсе: то же самое', c2.body.temporary === true && integ(S, B24).status === 'ok', c2);
  check('уведомлений о сбое нет, в журнале — предупреждение, а не ошибка', notices(S).length === 1 && admin(`select level from gimmi_v151_biz.events e join gimmi_v151_biz.integrations i on i.id = e.integration_id where i.seller_id = ${q(S)} and i.provider = ${q(B24)} order by e.id desc limit 1`) === 'warn');
  w.down = null;
  const O9 = offer(S, 'Ищу вешалку напольную'), t = await tick();
  check('обмен продолжается: следующий отклик ушёл', t.sent === 1 && row(S, B24, O9).state === 'done' && w.of(O9).length === 1, [t, row(S, B24, O9)]);
  // Второй сбой — новый переход в «Ошибку», о нём продавец узнаёт снова (один раз на каждый переход).
  w.revoked.add(B24); const c3 = await post(S, { action: 'check', provider: B24 }); await post(S, { action: 'check', provider: B24 });
  check('новый переход в «Ошибку» — одно новое уведомление, сколько бы раз ни нажимали «Проверить»', c3.body.ok === false && integ(S, B24).status === 'error' && notices(S).length === 2, notices(S).length);
  w.revoked.delete(B24); await post(S, { action: 'check', provider: B24 });
  check('(восстановление) подключение снова работает', integ(S, B24).status === 'ok');
}

console.log('4. Предел возраста очереди и «Отправить заново»');
{
  w.revoked.add(B24); await post(S, { action: 'check', provider: B24 }); // подключение в «Ошибке»
  const O10 = offer(S, 'Ищу пуф мягкий'), O11 = offer(S, 'Ищу банкетку в прихожую');
  admin(`update gimmi_v151_biz.outbox set created_at = now() - interval '15 days', next_at = now() - interval '15 days' where ref_id = ${q(O10)};
         update gimmi_v151_biz.outbox set created_at = now() - interval '13 days', next_at = now() - interval '13 days' where ref_id = ${q(O11)}`);
  // Заказ для 1С: 1С забирает сама, срок на него не действует.
  const onec = admin(`insert into gimmi_v151_biz.integrations (seller_id, provider, status, config) values (${q(X)}, 'onec', 'ok', '{"orders":true}') returning id`);
  admin(`insert into gimmi_v151_biz.outbox (integration_id, kind, ref_id, created_at, next_at) values (${q(onec)}, 'deal', gen_random_uuid(), now() - interval '40 days', now() - interval '40 days')`);
  admin('select gimmi_v151_biz.kick()');
  const r10 = row(S, B24, O10), r11 = row(S, B24, O11);
  check('запись, ждавшая больше 14 дней, снята с очереди («не ушло»)', r10.state === 'failed' && r10.last_error === 'ждала отправки больше 14 дней', r10);
  check('запись моложе 14 дней остаётся в очереди', r11.state === 'pending', r11);
  check('заказ для 1С срок не затрагивает', admin(`select state from gimmi_v151_biz.outbox where integration_id = ${q(onec)}`) === 'pending');
  check('в журнале продавца — сколько не ушло и что нажать', /Не отправлено записей: 1 — ждали в очереди больше 14 дней\. Отправить их можно кнопкой «Отправить заново»/.test(events(S, B24)), events(S, B24));
  const mine = run(S, `select public.gimmi_biz_integrations_v151()`), item = mine.ok ? JSON.parse(mine.out).items.find(x => x.provider === B24) : null;
  check('в кабинете продавца: «в очереди 1», «не ушло 1»', item && Number(item.pending) === 1 && Number(item.failed) === 1 && item.status === 'error', mine);
  w.revoked.delete(B24); await post(S, { action: 'check', provider: B24 });
  const again = run(S, `select public.gimmi_biz_integration_v151('retry', '{"provider":"bitrix24"}')`), r10b = row(S, B24, O10);
  check('«Отправить заново»: запись снова в очереди, срок отсчитывается заново', again.ok && r10b.state === 'pending' && Date.now() - new Date(r10b.created_at) < 600000, [again, r10b]);
  admin('select gimmi_v151_biz.kick()');
  check('после «Отправить заново» запись не снимается сразу же', row(S, B24, O10).state === 'pending');
  const t = await tick();
  check('обе записи ушли, каждая одним лидом', t.sent === 2 && w.of(O10).length === 1 && w.of(O11).length === 1, t);

  // Ответы терялись, попытки кончились, продавец жмёт «Отправить заново»: запись в CRM уже есть — второй не должно быть.
  const O12 = offer(S, 'Ищу кресло-мешок'); w.faults.create.push({ how: 'timeout', made: true }); await tick();
  admin(`update gimmi_v151_biz.outbox set state = 'failed', attempts = 6 where ref_id = ${q(O12)}`);
  const re = run(S, `select public.gimmi_biz_integration_v151('retry', '{"provider":"bitrix24"}')`), r12 = row(S, B24, O12);
  check('«Отправить заново» не обнуляет попытки: следующая попытка — вторая, с поиском', re.ok && r12.state === 'pending' && r12.attempts === 1, r12);
  const t2 = await tick();
  check('запись найдена в CRM, второй лид не создан', t2.sent === 1 && w.of(O12).length === 1 && row(S, B24, O12).state === 'done' && row(S, B24, O12).ext_id === w.of(O12)[0].id, [t2, w.of(O12).length]);
}

console.log('5. Порция делится между продавцами');
{
  const iS = integ(S, B24).id, iA = integ(S2, 'amocrm').id;
  admin(`insert into gimmi_v151_biz.outbox (integration_id, kind, ref_id, next_at) select ${q(iS)}, 'offer', gen_random_uuid(), now() - interval '2 days' + g * interval '1 second' from generate_series(1, 40) g;
         insert into gimmi_v151_biz.outbox (integration_id, kind, ref_id, next_at) select ${q(iA)}, 'offer', gen_random_uuid(), now() - interval '1 minute' + g * interval '1 second' from generate_series(1, 2) g`);
  const due = (await svc('due', { limit: 30 })).outbox, whose = J(`select json_object_agg(id, integration_id) from gimmi_v151_biz.outbox where id in (${due.join(',')})`);
  const pos = due.map((x, n) => (whose[x] === iA ? n : -1)).filter(n => n >= 0);
  check('накопленные 40 записей одного продавца не оттесняют двух свежих записей другого: они в первой четвёрке', due.length === 30 && pos.length === 2 && pos[1] <= 3, [pos, due.length]);
  check('внутри подключения — старые раньше', (() => { const mine = due.filter(x => whose[x] === iS); return mine.length === 28 && mine.every((x, n) => n === 0 || x > mine[n - 1]); })());
  await svc('state', { id: iS, status: 'error', error: 'тест' });
  const due2 = (await svc('due', { limit: 30 })).outbox;
  check('очередь подключения в «Ошибке» в порцию не попадает', due2.length === 2 && due2.every(x => whose[x] === iA), due2);
  admin(`delete from gimmi_v151_biz.outbox where state = 'pending'`);
}

console.log('6. Права');
{
  const a = run(S, `select public.gimmi_biz_svc_v151('due', '{}')`), g = run(null, `select public.gimmi_biz_svc_v151('due', '{}')`), k = run(S, `select gimmi_v151_biz.kick()`), o = run(S, `select gimmi_outbox.offer_biz(null)`);
  check('служебные функции обмена не вызываются ни гостем, ни вошедшим', [a, g, k, o].every(r => !r.ok && /permission denied/.test(r.err)), [a, g, k, o]);
  const acl = admin(`select string_agg(p.oid::regprocedure || ' ' || coalesce(p.proacl::text, 'по умолчанию'), '; ' order by 1) from pg_proc p where p.oid in ('gimmi_outbox.offer_biz'::regproc, 'gimmi_outbox.deal_biz'::regproc, 'gimmi_v151_biz.kick'::regproc, 'public.gimmi_biz_svc_v151'::regproc)`);
  check('права функций: только владелец (и service_role у служебной)', !/anon|authenticated|=X\/postgres,=|\{=/.test(acl) && /service_role=X/.test(acl), acl);
  check('все изменённые функции — security definer с пустым search_path', admin(`select bool_and(prosecdef and proconfig::text like '%search_path=%') from pg_proc p where p.oid in ('gimmi_outbox.offer_biz'::regproc, 'gimmi_outbox.deal_biz'::regproc, 'gimmi_v151_biz.kick'::regproc, 'public.gimmi_biz_svc_v151'::regproc, 'public.gimmi_biz_integration_v151'::regproc, 'gimmi_v151_biz.enqueue_offer'::regproc, 'gimmi_v151_biz.enqueue_deal'::regproc)`) === 't');
}

console.log(`\ncrm_queue_v164: пройдено ${passed}, не пройдено ${failed}`);
if (failed) process.exit(1);
