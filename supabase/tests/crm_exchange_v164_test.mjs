// Новый аудит, п. 540: обмен с CRM — одна сделка в ГИММИ даёт одну запись в CRM, даже если связь прерывалась.
// Настоящий код обмена (http-core, adapters, integrations-core) против поддельных МойСклад, amoCRM и Битрикс24.
// Обмен на площадке выключен; тест сторожит исправления до включения. Без базы:
//   node supabase/tests/crm_exchange_v164_test.mjs
// Очередь, «Ошибка», уведомление продавцу и предел возраста — crm_queue_v164_test.mjs (на стенде).
import { call, refused } from '../functions/gimmi-integrations-v151/http-core.mjs';
import { ADAPTERS } from '../functions/gimmi-integrations-v151/adapters.mjs';
import { createService } from '../functions/gimmi-integrations-v151/integrations-core.mjs';
import { fakeCrm, SECRETS, CONFIGS } from './crm_fake_v164.mjs';

let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 600))); } };
const REF = 'ffffffff-0000-4000-8000-000000000001', KEY = { moysklad: REF, amocrm: 'ffffffff', bitrix24: REF };
const PAY = { kind: 'deal', ref_id: REF, title: 'Диван угловой', offer_price: 25000, buyer_name: 'Анна', link: 'https://example.test/?wish=1', category: 'Диваны', city: 'Екатеринбург' };
const NAMES = { moysklad: 'МойСклад', amocrm: 'amoCRM', bitrix24: 'Битрикс24' };
const ctx = (w, sys, attempt, config = {}) => ({ secret: { ...SECRETS[sys] }, config: { ...CONFIGS[sys], ...config }, attempt, now: () => Date.now(), http: { fetch: w.fetch, sleep: async () => {}, slot: async () => {} }, saveSecret: async () => {} });
// Очередь ГИММИ в миниатюре: неудачная попытка возвращает задачу в очередь, следующая идёт с номером на единицу больше.
async function deliver(w, sys, payload = PAY, limit = 6) {
  const steps = [];
  for (let attempt = 1; attempt <= limit; attempt++) {
    const before = w.count('create');
    const r = await ADAPTERS[sys].exportItem(ctx(w, sys, attempt), payload);
    steps.push({ attempt, ok: r.ok, retry: r.retry, lost: r.lost, creates: w.count('create') - before, error: r.error, ext: r.ext_id });
    if (r.ok || r.retry === false) break;
  }
  return steps;
}

console.log('1. Потерянный ответ на создание: в CRM ровно одна запись');
for (const sys of Object.keys(ADAPTERS)) {
  for (const how of ['timeout', 'net', 500, 502, 503, 504]) {
    const w = fakeCrm(); w.faults.create.push({ how, made: true });
    const s = await deliver(w, sys);
    check(`${NAMES[sys]}: ответ потерян (${how}) — одна запись; сразу не повторяем, перед второй попыткой нашли её по номеру ГИММИ`,
      w.of(KEY[sys]).length === 1 && s.length === 2 && s[0].creates === 1 && s[0].retry === true && s[0].lost === true && s[1].ok && s[1].creates === 0 && s[1].ext === w.of(KEY[sys])[0].id && w.count('search') === 1, s);
  }
  { // Ответ потерян дважды подряд: на создание и на поиск при второй попытке (поиск — чтение, внутри попытки он повторяется трижды).
    const w = fakeCrm(); w.faults.create.push({ how: 'timeout', made: true }); w.faults.search.push(...Array(3).fill({ how: 'timeout', made: true }));
    const s = await deliver(w, sys);
    check(`${NAMES[sys]}: потерян ответ на создание, затем на поиск — новая запись не создаётся, пока не узнаем; итог — одна`,
      w.of(KEY[sys]).length === 1 && s.length === 3 && s[1].ok === false && s[1].retry === true && s[1].creates === 0 && /Не удалось узнать, создана ли уже/.test(s[1].error) && s[2].ok, s);
  }
  { // Первый запрос не дошёл вовсе, второй дошёл, но ответ потерян.
    const w = fakeCrm(); w.faults.create.push({ how: 'net', made: false }, { how: 504, made: true });
    const s = await deliver(w, sys);
    check(`${NAMES[sys]}: запрос не дошёл, потом ответ потерян — три попытки, одна запись`, w.of(KEY[sys]).length === 1 && s.length === 3 && s.map(x => x.creates).join() === '1,1,0' && s[2].ok, s);
  }
  { // Сервис лежит при повторной попытке: поиск отвечает 503 — создавать вслепую нельзя.
    const w = fakeCrm(); w.faults.create.push({ how: 'timeout', made: true }); w.faults.search.push(...Array(3).fill({ how: 503, made: false }), ...Array(3).fill({ how: 'net', made: false }));
    const s = await deliver(w, sys);
    check(`${NAMES[sys]}: поиск не ответил две попытки подряд — запись всё равно одна`, w.of(KEY[sys]).length === 1 && s.length === 4 && s[3].ok && s.slice(1).every(x => x.creates === 0), s);
  }
  { // Сервис отказал до начала работы (ограничение частоты): запись не создана, повтор сразу безопасен.
    const w = fakeCrm(); w.faults.create.push({ how: 'limit', made: false });
    const s = await deliver(w, sys);
    check(`${NAMES[sys]}: ограничение частоты — повтор в той же попытке, одна запись`, w.of(KEY[sys]).length === 1 && s.length === 1 && s[0].ok && s[0].creates === 2, s);
  }
  { // Без сбоев: одна попытка, один запрос на создание, поиска нет.
    const w = fakeCrm(); const s = await deliver(w, sys);
    check(`${NAMES[sys]}: без сбоев — одна попытка, одна запись, лишних запросов нет`, w.of(KEY[sys]).length === 1 && s.length === 1 && s[0].ok && w.count('search') === 0, s);
  }
  { // Отозванный токен на повторной попытке: поиск отвечает 401 — это не «временно», запись не создаём.
    const w = fakeCrm(); w.faults.create.push({ how: 'timeout', made: true }); const first = await ADAPTERS[sys].exportItem(ctx(w, sys, 1), PAY);
    w.auth = false; const second = await ADAPTERS[sys].exportItem(ctx(w, sys, 2), PAY);
    check(`${NAMES[sys]}: токен отозван перед повтором — отказ без новой записи, причина «Токен не принят»`, first.lost === true && second.ok === false && second.retry === false && /Токен не принят/.test(second.error) && w.of(KEY[sys]).length === 1, [first, second]);
  }
}
{ // Отклик (лид) — те же правила, что у сделки.
  for (const sys of ['amocrm', 'bitrix24']) {
    const w = fakeCrm(); w.faults.create.push({ how: 'timeout', made: true }, { how: 504, made: true });
    const s = await deliver(w, sys, { ...PAY, kind: 'offer' });
    check(`${NAMES[sys]}: отклик, ответ потерян — один лид`, w.of(KEY[sys]).length === 1 && s.length === 2 && s[1].ok, s);
  }
}

console.log('2. Сопутствующие записи тоже не дублируются');
{
  const w = fakeCrm(); w.faults.extra.push({ how: 'timeout', made: true });
  const r = await ADAPTERS.amocrm.exportItem(ctx(w, 'amocrm', 1), { ...PAY, kind: 'offer' });
  check('amoCRM: ответ на примечание потерян — примечание одно, сделка создана', r.ok && w.notes.length === 1 && w.of('ffffffff').length === 1, [r, w.notes.length]);
  const w2 = fakeCrm(); w2.faults.extra.push({ how: 502, made: true });
  const r2 = await ADAPTERS.bitrix24.exportItem(ctx(w2, 'bitrix24', 1, { tasks: true, responsible_id: 7 }), PAY);
  check('Битрикс24: ответ на задачу потерян — задача одна, сделка создана, в журнале пометка', r2.ok && w2.tasks.length === 1 && /задачу поставить не удалось/.test(r2.message), [r2, w2.tasks.length]);
  const w3 = fakeCrm(); w3.faults.extra.push({ how: 'timeout', made: true });
  const c1 = await ADAPTERS.moysklad.check(ctx(w3, 'moysklad', 1, { agent: '' }));
  const c2 = await ADAPTERS.moysklad.check(ctx(w3, 'moysklad', 1, { agent: '' }));
  check('МойСклад: ответ на создание контрагента потерян — проверка не прошла, повторная находит его, контрагент один', c1.ok === false && c2.ok === true && w3.agents.length === 1 && /counterparty\/a1$/.test(c2.config.agent), [c1, c2]);
  // Юрлицо ответило (1 запрос), а поиск контрагента — нет (3 запроса подряд): создавать второго вслепую нельзя.
  const w4 = fakeCrm(); w4.agents.push({ name: 'Покупатель ГИММИ' }); w4.faults.check.push(null, ...Array(3).fill({ how: 503, made: false }));
  const c4 = await ADAPTERS.moysklad.check(ctx(w4, 'moysklad', 1, { agent: '' }));
  check('МойСклад: не удалось узнать, есть ли контрагент, — второго не создаём', c4.ok === false && c4.status === 503 && w4.agents.length === 1 && w4.count('extra') === 0, c4);
}

console.log('3. HTTP-слой: признаки «потерян» и «временно»');
{
  const hit = async (spec, faults) => { let n = 0; const f = async () => { const x = faults[n++]; if (x === 'timeout') { const e = new Error('t'); e.name = 'TimeoutError'; throw e; } if (x === 'net') throw new TypeError('fetch failed'); return new Response(JSON.stringify(x?.body ?? {}), { status: x?.status ?? 200 }); }; const r = await call({ url: 'https://x.test/a', method: 'POST', json: {}, ...spec }, { fetch: f, sleep: async () => {} }); return { ...r, sent: n }; };
  const a = await hit({ once: true }, ['timeout', { status: 200 }]);
  check('создание: тайм-аут — один запрос, lost и temporary', a.sent === 1 && a.lost === true && a.temporary === true && a.ok === false, a);
  const b = await hit({ once: true }, [{ status: 504 }, { status: 200 }]);
  check('создание: 504 — один запрос, lost', b.sent === 1 && b.lost === true && b.status === 504, b);
  const c = await hit({ once: true }, [{ status: 429 }, { status: 200 }]);
  check('создание: 429 — сервис запрос не принял, повтор сразу', c.sent === 2 && c.ok === true && !c.lost, c);
  const d = await hit({ once: true }, [{ status: 503, body: { error: 'QUERY_LIMIT_EXCEEDED' } }, { status: 200 }]);
  check('создание: Битрикс24 QUERY_LIMIT_EXCEEDED (503) — отказ до начала работы, повтор сразу', d.sent === 2 && d.ok === true, d);
  const e = await hit({}, ['timeout', { status: 504 }, { status: 200 }]);
  check('чтение: тайм-аут и 504 повторяются как раньше (до трёх запросов)', e.sent === 3 && e.ok === true, e);
  const f = await hit({ once: true }, [{ status: 400, body: { detail: 'bad' } }]);
  check('создание: отказ 400 — не «потерян» и не «временно»', f.sent === 1 && !f.lost && !f.temporary && f.status === 400, f);
  check('refused: только ограничение частоты', refused(429, null) && refused(503, { error: 'QUERY_LIMIT_EXCEEDED' }) && refused(429, { errors: [{ code: 1049 }] }) && refused(200, { errors: [{ code: 1073 }] }) && !refused(503, {}) && !refused(504, null) && !refused(0, null) && !refused(500, { error: 'INTERNAL' }));
}

console.log('4. «Проверить»: временная недоступность — не ошибка подключения');
function world(sys, status = 'ok', step = 'ok') {
  const w = fakeCrm(), db = { integ: { id: 'i1', provider: sys, user: 'u1', config: { ...CONFIGS[sys] }, status }, states: [], fails: [], done: [], outbox: new Map() };
  const svc = async (action, d) => {
    if (action === 'prepare') { db.integ.config = { ...db.integ.config, ...d.config }; return { id: 'i1', config: db.integ.config }; }
    if (action === 'get') return { ok: true, ...db.integ, enabled: true };
    if (action === 'secret_get') return { secret: JSON.stringify(SECRETS[sys]) };
    if (action === 'secret_put') return { mode: 'vault' };
    if (action === 'state') { db.states.push(d); if (d.status) db.integ.status = d.status; return { ok: true, item: { status: db.integ.status } }; }
    if (action === 'tick_auth') return { ok: true };
    if (action === 'due') return { outbox: [...db.outbox.keys()], imports: [] };
    if (action === 'outbox_take') { const o = db.outbox.get(d.outbox); o.attempt++; return { ok: true, id: 'i1', user: 'u1', provider: sys, config: db.integ.config, attempt: o.attempt, payload: o.payload }; }
    if (action === 'outbox_fail') { db.fails.push(d); return { ok: true }; }
    if (action === 'outbox_done') { db.done.push(d); db.outbox.delete(d.outbox); return { ok: true }; }
    throw new Error('svc ' + action);
  };
  const service = createService({ fetch: (...a) => w.fetch(...a), svc, userFromToken: async () => ({ id: 'u1' }), secondStep: async () => step, origins: ['https://site.test'], sleep: async () => {} });
  const post = async body => { const r = await service.handle(new Request('https://fn.test/', { method: 'POST', headers: { authorization: 'Bearer t', 'content-type': 'application/json' }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
  const tick = async () => (await service.handle(new Request('https://fn.test/', { method: 'POST', headers: { 'x-gimmi-tick': 'x'.repeat(48) }, body: '{}' }))).json();
  return { w, db, post, tick };
}
for (const sys of Object.keys(ADAPTERS)) {
  for (const how of [503, 500, 502, 504, 429, 'timeout', 'net']) {
    const t = world(sys); t.w.down = how;
    const r = await t.post({ action: 'check', provider: sys });
    check(`${NAMES[sys]}: «Проверить» при сбое ${how} — «Сервис сейчас не отвечает», состояние не тронуто`,
      r.status === 200 && r.body.ok === false && r.body.temporary === true && r.body.error === 'Сервис сейчас не отвечает' && t.db.integ.status === 'ok' && t.db.states.length === 1 && !('status' in t.db.states[0]) && !('error' in t.db.states[0]) && !('checked' in t.db.states[0]) && t.db.states[0].level === 'warn', [r, t.db.states]);
  }
  { const t = world(sys); t.w.auth = false; const r = await t.post({ action: 'check', provider: sys });
    check(`${NAMES[sys]}: «Проверить» с отозванным токеном — «Ошибка» (это не временный сбой)`, r.body.ok === false && !r.body.temporary && t.db.integ.status === 'error' && /Токен не принят/.test(r.body.error), [r, t.db.states]); }
  { const t = world(sys, 'error'); t.w.down = 503; const r = await t.post({ action: 'check', provider: sys });
    check(`${NAMES[sys]}: подключение в «Ошибке», сервис временно лежит — остаётся «Ошибка», не «Подключено»`, r.body.temporary === true && t.db.integ.status === 'error', r); }
  { const t = world(sys, 'error'); const r = await t.post({ action: 'check', provider: sys });
    check(`${NAMES[sys]}: сервис ответил — подключение снова «Подключено»`, r.body.ok === true && t.db.integ.status === 'ok', r); }
  { const t = world(sys, 'off'); t.w.down = 'timeout';
    const r = await t.post({ action: 'save', provider: sys, config: sys === 'amocrm' ? { subdomain: 'demo' } : {}, secret: SECRETS[sys] });
    check(`${NAMES[sys]}: токен сохранён при лежащем сервисе — «Не проверено» (кнопка «Проверить» остаётся), а не «Ошибка»`, r.status === 200 && r.body.temporary === true && t.db.integ.status === 'new', [r, t.db.states]); }
  { const t = world(sys, 'ok'); t.w.down = 503;
    const r = await t.post({ action: 'save', provider: sys, config: sys === 'amocrm' ? { subdomain: 'demo' } : {}, secret: SECRETS[sys] });
    check(`${NAMES[sys]}: токен заменён при лежащем сервисе — работающее подключение не останавливается`, r.body.temporary === true && t.db.integ.status === 'ok', [r, t.db.states]); }
}
{ // amoCRM OAuth: обмен кода при лежащем сервисе.
  const t = world('amocrm', 'new'); t.w.down = 502;
  const r = await t.post({ action: 'save', provider: 'amocrm', config: { subdomain: 'demo', auth_mode: 'oauth' }, secret: { client_id: '11111111-1111-4111-8111-111111111111', client_secret: 's'.repeat(40), code: 'c'.repeat(40) } });
  check('amoCRM OAuth: сервис не отвечает при обмене кода — 503 с понятным текстом, подключение не «Ошибка»', r.status === 503 && /сейчас не отвечает/.test(r.body.error) && t.db.integ.status === 'new' && t.db.states.length === 0, [r, t.db.states]);
}
{ // amoCRM OAuth: доступ пора продлить, а сервис временно не отвечает на продление — это не «токен не принят».
  const oauth = { mode: 'oauth', client_id: '11111111-1111-4111-8111-111111111111', client_secret: 's'.repeat(40), access_token: '', refresh_token: 'r'.repeat(40) };
  const w = fakeCrm(); w.faults.token = Array(4).fill({ how: 503, made: false });
  const r = await ADAPTERS.amocrm.exportItem({ ...ctx(w, 'amocrm', 1), secret: { ...oauth } }, { ...PAY, kind: 'offer' });
  const c = await ADAPTERS.amocrm.check({ ...ctx(w, 'amocrm', 1), secret: { ...oauth } });
  check('amoCRM OAuth: продление доступа временно не удалось — задача повторится позже, проверка «временно», записей нет', r.ok === false && r.retry === true && c.ok === false && c.status === 503 && w.of('ffffffff').length === 0, [r, c]);
  const w2 = fakeCrm(); w2.faults.token = [{ how: 400, made: false }];
  const r2 = await ADAPTERS.amocrm.exportItem({ ...ctx(w2, 'amocrm', 1), secret: { ...oauth } }, { ...PAY, kind: 'offer' });
  check('amoCRM OAuth: продление отклонено — это отказ (401), без повторов', r2.ok === false && r2.retry === false, r2);
}

console.log('5. Фоновая выгрузка: что уходит в очередь базы');
{
  const t = world('bitrix24'); t.db.outbox.set(1, { attempt: 0, payload: { ...PAY, kind: 'offer' } }); t.w.faults.create.push({ how: 'timeout', made: true });
  const r1 = await t.tick();
  check('ответ потерян: задача возвращается в очередь с пометкой для журнала', r1.sent === 0 && r1.failed === 1 && t.db.fails.length === 1 && t.db.fails[0].retry === true && !t.db.fails[0].hold && /сервис не подтвердил запись.*Перед повтором проверим/.test(t.db.fails[0].message) && t.db.integ.status === 'ok', t.db.fails);
  const r2 = await t.tick();
  check('следующий запуск: запись найдена, задача закрыта, в CRM один лид', r2.sent === 1 && t.db.done.length === 1 && /уже была создана/.test(t.db.done[0].message) && t.w.of(REF).length === 1, [r2, t.db.done]);
  const u = world('amocrm'); u.db.outbox.set(1, { attempt: 0, payload: { ...PAY, kind: 'offer' } }); u.w.auth = false;
  await u.tick();
  check('токен не принят: задача остаётся в очереди (hold), подключение — «Ошибка», текст на «ты»', u.db.fails.length === 1 && u.db.fails[0].hold === true && u.db.fails[0].retry === true && u.db.integ.status === 'error' && /обнови его в настройках.*уйдут после починки/.test(u.db.states.at(-1).log), [u.db.fails, u.db.states]);
  const v = world('moysklad'); v.db.outbox.set(1, { attempt: 0, payload: PAY }); v.w.faults.create.push({ how: 400, made: false });
  await v.tick();
  check('сервис отклонил данные: задача снимается без повторов, подключение не трогаем', v.db.fails.length === 1 && v.db.fails[0].retry === false && !v.db.fails[0].hold && v.db.integ.status === 'ok' && v.db.states.length === 0, v.db.fails);
}

console.log('6. Аудит 118, п. 858: включён второй шаг, вошли без кода — обмен не открывается');
for (const sys of Object.keys(ADAPTERS)) {
  const save = { action: 'save', provider: sys, config: sys === 'amocrm' ? { subdomain: 'demo' } : {}, secret: SECRETS[sys] };
  const t = world(sys, 'ok', 'need'); let out = 0; const was = t.w.fetch; t.w.fetch = (...a) => { out++; return was(...a); };
  const r = await t.post(save), c = await t.post({ action: 'check', provider: sys });
  check(`${NAMES[sys]}: 403 «Нужен код…» и на подключение, и на проверку; база и сервис не тронуты`, [r, c].every(x => x.status === 403 && x.body.mfa_required === true && /^Нужен код двухфакторной защиты/.test(x.body.error)) && !t.db.states.length && !out && t.db.integ.status === 'ok', [r, c, t.db.states, out]);
  const b = await world(sys, 'ok', 'busy').post(save);
  check(`${NAMES[sys]}: база не ответила про второй шаг — 503 «повтори», а не пропуск`, b.status === 503 && /Повтори/.test(b.body.error), b);
}

console.log(`\ncrm_exchange_v164: пройдено ${passed}, не пройдено ${failed}`);
if (failed) process.exit(1);
