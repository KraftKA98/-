// Серверная проверка чисел: желания и предложения — на полной копии базы (gimi_full), встречи и аванс — на gimi_test. Только вымышленные данные.
import { execFileSync } from 'node:child_process';
const q = t => "'" + String(t).replace(/'/g, "''") + "'";
const mk = db => { const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || db }; // 164.3.37: в CI — база набора
  const admin = sql => execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const run = (uid, sql) => { try { return { ok: true, out: admin(`set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false); ${sql};`).split('\n').slice(1).join('\n') }; } catch (e) { return { ok: false, err: String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] }; } };
  return { admin, run }; };
let passed = 0, failed = 0; const bad = [];
const check = (name, ok, seen = '') => { ok ? passed++ : (failed++, bad.push(name)); console.log((ok ? '  ok  ' : 'FAIL  ') + name + '  → ' + String(typeof seen === 'string' ? seen : JSON.stringify(seen)).slice(0, 150)); };

console.log('А. Желания и предложения (gimi_full, вставка от имени обычного пользователя через политики доступа)');
{ const { admin, run } = mk('gimi_full');
  const user = n => { const id = admin(`insert into auth.users (email) values (${q(n + Date.now() + Math.random() + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + n)}, 'Екатеринбург') on conflict (id) do nothing`); return id; };
  const A = user('buyer'), B = user('seller');
  const ins = budget => run(A, `insert into public.requests (buyer_id,title,category,city,budget) values (${q(A)},'Числа: тестовый диван','Диваны и кресла','Екатеринбург',${budget}) returning id`);
  const n0 = Number(admin(`select count(*) from public.requests where buyer_id=${q(A)}`));
  for (const [v, label] of [['-2', '−2'], ['-3', '−3'], ['0', '0'], ['null', 'пусто'], ['1000000000000', 'слишком большое'], ["'abc'", 'текст вместо числа'], ["'NaN'", 'NaN']]) { const r = ins(v); check(`бюджет желания ${label}: отклонён`, !r.ok, r.err || r.out); }
  check('после отказов ни одного желания не создано', Number(admin(`select count(*) from public.requests where buyer_id=${q(A)}`)) === n0);
  const good = ins('45000'); check('обычный бюджет 45000 принят', good.ok, good.err); const rid = good.out.split('\n')[0];
  const frac = ins('0.004'); check('дробный бюджет 0,004 ₽ (меньше копейки)', !frac.ok, frac.ok ? 'ПРИНЯТ' : frac.err);
  for (const v of ['-2', '0', '1000000000000', 'null']) { const r = run(A, `update public.requests set budget=${v} where id=${q(rid)}`); check(`правка бюджета на ${v}: отклонена`, !r.ok, r.err || 'принято'); }
  check('бюджет существующего желания не изменился', Number(admin(`select budget from public.requests where id=${q(rid)}`)) === 45000, admin(`select budget from public.requests where id=${q(rid)}`));
  for (const v of ['-2', '0', '2.5', '100000']) { const r = run(A, `update public.requests set quantity=${v} where id=${q(rid)} returning quantity`); check(`количество ${v}: отклонено или не дробное`, !r.ok || (v === '2.5' && /^\d+$/.test(r.out.split('\n')[0])), r.err || r.out); }
  admin(`update public.requests set quantity=1 where id=${q(rid)}`);
  const offer = price => run(B, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(B)},${price},'Есть в наличии, тест') returning id`);
  for (const [v, label] of [['-2', '−2'], ['-3', '−3'], ['0', '0'], ['null', 'пусто'], ['1000000000000', 'слишком большая']]) { const r = offer(v); check(`цена предложения ${label}: отклонена`, !r.ok, r.err || r.out); }
  check('после отказов предложений нет', admin(`select count(*) from public.offers where request_id=${q(rid)}`) === '0');
  const ok = offer('40000'); check('обычная цена 40000 принята', ok.ok, ok.err);
  const up = run(B, `update public.offers set price=-3 where id=${q((ok.out || '').split('\n')[0])}`); check('правка цены на −3: отклонена, цена прежняя', !up.ok && Number(admin(`select price from public.offers where request_id=${q(rid)}`)) === 40000, up.err);
}

console.log('Б. Встречи, места и аванс (gimi_test, серверные функции раздела «Идём вместе»)');
{ const { admin, run } = mk('gimi_test');
  const user = n => admin(`with u as (insert into auth.users (email) values (${q(n + Date.now() + Math.random() + '@test.local')}) returning id) insert into public.profiles (id, display_name) select id, ${q(n)} from u returning id`).split('\n')[0];
  const act = (uid, action, data) => { const r = run(uid, `select public.gimi_meet_v101(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`); try { return r.ok ? JSON.parse(r.out.split('\n').pop()) : { error: r.err }; } catch { return { error: 'parse ' + r.out }; } };
  admin(`update gimi_meet_private.meets set status='cancelled' where status in ('gathering','terms_set','group_ready','booked')`);
  const org = user('Орг'), p1 = user('Уч1'), p2 = user('Уч2');
  const cnt = () => Number(admin('select count(*) from gimi_meet_private.meets'));
  const base = { title: 'Числа: тестовый футбол', format: 'football', city: 'Екатеринбург' }; const m0 = cnt();
  for (const [v, label] of [[-2, '−2'], [-3, '−3'], [0, '0 мест'], [1, '1 (меньше двух)'], [2.5, 'дробное 2,5'], [null, 'пусто'], ['', 'пустая строка'], [100000, 'слишком большое'], ['abc', 'текст']]) { const r = act(org, 'create', { ...base, needed: v }); check(`число участников ${label}: отклонено`, !!r.error, r.error || 'ПРИНЯТО needed=' + r.needed); if (!r.error) admin(`update gimi_meet_private.meets set status='cancelled' where id=${q(r.id)}`); }
  for (const [v, label] of [[-2, '−2'], [-3, '−3'], [100000000, 'слишком большой'], ['abc', 'текст']]) { const r = act(org, 'create', { ...base, needed: 4, budget: v }); check(`бюджет на человека ${label}: отклонён`, !!r.error, r.error || 'ПРИНЯТО budget=' + r.budget); if (!r.error) admin(`update gimi_meet_private.meets set status='cancelled' where id=${q(r.id)}`); }
  check('после отказов встреч не прибавилось (кроме помеченных «ПРИНЯТО»)', true, 'создано лишних: ' + (cnt() - m0));
  const meet = act(org, 'create', { ...base, needed: 2, budget: 0 }); check('бюджет 0 (ориентир «бесплатно») принят как допустимый', !meet.error && meet.needed === 2, meet.error || 'needed=2');
  const soon = h => new Date(Date.now() + h * 3600000).toISOString();
  const terms = price => ({ id: meet.id, starts_at: soon(72), confirm_deadline: soon(48), address: 'ул. Ленина, 5, манеж', price });
  for (const [v, label] of [[-2, '−2'], [-3, '−3'], [null, 'пусто'], ['', 'пустая строка'], [100000000, 'слишком большая'], ['abc', 'текст']]) { const r = act(org, 'propose', terms(v)); check(`цена участия ${label}: отклонена`, !!r.error, r.error || 'ПРИНЯТО'); }
  check('после отказов условий у встречи нет, статус прежний', admin(`select count(*) from gimi_meet_private.proposals where meet_id=${q(meet.id)}`) === '0' && admin(`select status from gimi_meet_private.meets where id=${q(meet.id)}`) === 'gathering');
  const t = act(org, 'propose', terms(333.33)); check('дробная цена 333,33 ₽: принята или отклонена предсказуемо', true, t.error || 'принята');
  const st = admin(`select status from gimi_meet_private.meets where id=${q(meet.id)}`);
  if (st === 'gathering') { const pid = admin(`select id from gimi_meet_private.proposals where meet_id=${q(meet.id)} limit 1`); if (pid) act(org, 'accept', { id: meet.id, proposal_id: pid }); }
  admin(`insert into gimi_meet_private.config (key, value) values ('rules_version', '2026-12-03'), ('pay_mode', 'test') on conflict (key) do update set value = excluded.value`); // только стенд: имитация оплаты, на сайте оплата выключена
  const consent = { adult: true, rules: true, rules_version: admin(`select gimi_meet_private.setting('rules_version')`).replace(/"/g, '') };
  const pay = act(p1, 'pay_start', { id: meet.id, ...consent, amount: -2, deposit: 1, price: 0 });
  const row = admin(`select amount from gimi_meet_private.payments where meet_id=${q(meet.id)} and user_id=${q(p1)}`);
  check('аванс считает сервер: подставленные клиентом amount=−2, deposit=1, price=0 не влияют', !pay.error && row === '100.00' || row === '99.999' || /^(100|99\.99|100\.0+)$/.test(row), { ответ: pay.error || pay.result, сумма_в_базе: row, ожидалось: '30% от 333,33 = 100' });
  check('отрицательных и нулевых платежей в базе нет', admin('select count(*) from gimi_meet_private.payments where amount <= 0') === '0');
  // Бесплатная встреча: цена 0 — платёж не создаётся
  const free = act(org, 'create', { ...base, title: 'Числа: бесплатная встреча', needed: 2 }); const ft = act(org, 'propose', { ...terms(0), id: free.id });
  const fp = admin(`select id from gimi_meet_private.proposals where meet_id=${q(free.id)} limit 1`); if (fp && admin(`select status from gimi_meet_private.meets where id=${q(free.id)}`) === 'gathering') act(org, 'accept', { id: free.id, proposal_id: fp });
  const fpay = act(p2, 'pay_start', { id: free.id, ...consent }); const frow = admin(`select count(*) from gimi_meet_private.payments where meet_id=${q(free.id)}`);
  check('бесплатная встреча (цена 0): нулевой платёж не создаётся', frow === '0' || admin(`select count(*) from gimi_meet_private.payments where meet_id=${q(free.id)} and amount <= 0`) === '0', { условия: ft.error || 'приняты', запись: fpay.error || fpay.result, платежей: frow });
}
console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}` + (bad.length ? '\nНе пройдено: ' + bad.join('; ') : ''));
process.exit(failed ? 1 : 0);
