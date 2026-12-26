// ГИММИ (новый аудит, пп. 450–487): общие шаги тестов сделки на стенде — желание, предложение, выбор, этапы, спор.
// Всё идёт тем же путём, что на сайте (функции базы от имени участника); force — только чтобы поставить базу в нужное состояние.
import { spawn } from 'node:child_process';
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
export { q, admin, run, mkUser };
export function tally(name) {
  let passed = 0; const fails = [];
  const check = (what, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + what); } else { fails.push(what); console.log('FAIL  ' + what + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
  const done = () => { console.log(`\n${name}: пройдено ${passed}, не пройдено ${fails.length}${fails.length ? ' — ' + fails.join(' | ') : ''}`); process.exit(fails.length ? 1 : 0); };
  return { check, done };
}
/* Отказ засчитывается только с точным текстом. */
export const refused = (r, text) => !r.ok && r.err === text;
export const one = r => r.out?.split('\n')[0];
export const json = r => (r.ok && r.out ? JSON.parse(r.out) : r);
export const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
/* Правка от имени службы в обход триггеров. */
export const force = sql => admin(`set session_replication_role = replica; ${sql}`);
export const drain = () => admin('select gimmi_outbox.drain()');
export const elder = (...ids) => admin(`update auth.users set created_at = now() - interval '90 days' where id in (${ids.map(q).join(',')})`);
export const wish = (buyer, title, category = 'Электроника', budget = 60000) => { calm(); return one(run(buyer, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(buyer)},${q(title)},'Для дома',${q(category)},'Екатеринбург',${budget}) returning id`)); };
export const offer = (seller, rid, price, text = 'Новый, есть в наличии') => { calm(); return one(run(seller, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(seller)},${price},${q(text)}) returning id`)); };
export const pickSql = oid => `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(oid)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(oid)}))->'version'))`;
export const pick = (buyer, oid) => { calm(); return run(buyer, pickSql(oid)); };
export const dealOf = oid => admin(`select id from public.deals where offer_id = ${q(oid)}`);
export const space = (uid, action, data) => { calm(); return run(uid, `select public.hochu_workspace_v25(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`); };
export const growth = (uid, action, data) => { calm(); return run(uid, `select public.hochu_growth_v26(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`); };
export const view = (uid, deal) => json(space(uid, 'deal_get', { deal_id: deal }));
export const step = (uid, deal, name, extra = {}) => space(uid, 'deal_step', { deal_id: deal, step: name, revision: Number(admin(`select revision from hochu_workspace_private.flow where deal_id = ${q(deal)}`)), ...extra });
export const stage = deal => admin(`select f.stage || ':' || d.status from public.deals d join hochu_workspace_private.flow f on f.deal_id = d.id where d.id = ${q(deal)}`);
/* Всё, что могло измениться по сделке: отказ не должен оставить следа. */
export const trace = deal => admin(`select md5(concat_ws('|', (select d::text from public.deals d where d.id = ${q(deal)}), (select f::text from hochu_workspace_private.flow f where f.deal_id = ${q(deal)}),
  (select string_agg(e::text, ';' order by e.id) from hochu_workspace_private.events e where e.deal_id = ${q(deal)}), (select c::text from hochu_growth_private.cases c where c.deal_id = ${q(deal)}),
  (select r::text from public.requests r join public.deals d on d.request_id = r.id where d.id = ${q(deal)}), (select count(*) from public.notifications)))`);
/* Сделка от желания до выбора; to: 'agreed' — обе стороны согласовали условия, 'shipped' — продавец отправил. */
export function deal(buyer, seller, title, { price = 4680, to = 'selected', text, category } = {}) {
  const w = wish(buyer, title, category), o = offer(seller, w, price, text), r = pick(buyer, o);
  if (!r.ok) throw Error('выбор не прошёл: ' + r.err);
  const d = dealOf(o);
  if (to !== 'selected') { step(buyer, d, 'agree'); step(seller, d, 'agree'); }
  if (to === 'shipped') step(seller, d, 'shipped');
  return { w, o, d };
}
/* Две команды одновременно, каждая своим соединением: [{ok, out, err}, …]. */
export function together(...jobs) {
  const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_full' };
  return Promise.all(jobs.map(([uid, sql]) => new Promise(resolve => {
    const role = uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);` : '';
    const p = spawn('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', role + sql], { env });
    let out = '', err = '';
    p.stdout.on('data', x => { out += x; }); p.stderr.on('data', x => { err += x; });
    p.on('close', code => resolve({ ok: code === 0, out: out.trim(), err: err.replace(/^.*?ERROR:\s*/s, '').split('\n')[0] }));
  })));
}
