// Новый аудит, п. 614: страница «Как подключить магазин» не расходится с базой.
// Каждый пример из docs-src/shop-api.json выполняется на стенде ровно так, как написан; ответ сверяется с обещанным;
// список ошибок — с текстами функции hochu_growth_private.merchant; на странице нет ключей, в окнах продавца — слов об архиве.
//   STAND_DB=<стенд> node supabase/tests/shop_api_guide_v164_test.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const api = JSON.parse(readFileSync('docs-src/shop-api.json', 'utf8')), page = readFileSync('guide/shop-api/index.html', 'utf8');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const owner = mkUser('seller'), buyer = mkUser('buyer');
const shop = admin(`insert into hochu_growth_private.shops(owner_id,name,url,city) values (${q(owner)},'Магазин по инструкции','https://shop.example/','Пермь') returning id`);
const key = JSON.parse(run(owner, `select public.hochu_growth_v26('shop_key', jsonb_build_object('id', ${q(shop)}))`).out).token;
const wish = run(buyer, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(buyer)},'Горный велосипед','Для подростка','Велосипеды','Пермь',35000) returning id`).out.split('\n')[0];
admin(`insert into hochu_growth_private.sharing(request_id,enabled) values (${q(wish)},true) on conflict (request_id) do update set enabled=true`);
const fill = data => JSON.parse(JSON.stringify(data).replaceAll('ГГГГ-ММ-ДД', new Date(Date.now() - 864e5).toISOString().slice(0, 10)).replaceAll('ID_ЖЕЛАНИЯ', wish));
// Внешний сайт входит как гость: у него только публичный ключ и ключ магазина.
const call = (action, data, token = key) => { const r = run(null, `select public.hochu_shop_v26(${q(token)}, ${q(action)}, ${q(JSON.stringify(data))}::jsonb)`); return r.ok ? { ok: true, data: JSON.parse(r.out) } : r; };
const shape = v => Array.isArray(v) ? [shape(v[0])] : v && typeof v === 'object' ? Object.keys(v).sort() : typeof v;

for (const a of api.actions) {
  const r = call(a.action, fill(a.data));
  check(`«${a.title}»: пример из инструкции выполняется, ответ — как на странице`, r.ok && JSON.stringify(shape(r.data)) === JSON.stringify(shape(a.answer)) && (!('processed' in Object(a.answer)) || r.data.processed === a.answer.processed), r);
  check(`«${a.title}»: пример и ответ стоят на странице`, page.includes(esc(JSON.stringify({ p_token: 'КЛЮЧ_МАГАЗИНА', p_action: a.action, p_data: a.data }, null, 2))) && page.includes(esc(JSON.stringify(a.answer, null, 2))));
}
const seen = JSON.parse(run(owner, `select public.hochu_growth_v26('shop_catalog', jsonb_build_object('id', ${q(shop)}, 'offset', 0))`).out).items;
check('отправленный по инструкции товар виден продавцу в каталоге', seen.length === 1 && seen[0].sku === api.actions[0].data.items[0].sku && Number(seen[0].stock) === 4, seen);
check('черновик виден продавцу, покупателю предложение не ушло', admin(`select count(*) from hochu_growth_private.catalog_quotes where shop_id=${q(shop)} and offer_id is null`) === '1' && admin(`select count(*) from public.offers where request_id=${q(wish)}`) === '0');

const source = admin(`select prosrc from pg_proc where oid = 'hochu_growth_private.merchant(text,text,jsonb)'::regprocedure`);
const raised = [...new Set([...source.matchAll(/raise exception '([^']+)'/g)].map(m => m[1]))], listed = api.errors.map(e => e[0]);
check('список ошибок на странице совпадает с отказами базы', raised.every(t => listed.includes(t)) && listed.every(t => raised.includes(t)) && listed.every(t => page.includes(esc(t))), { raised, listed });
for (const [name, r, text] of [
  ['чужой ключ', call('wishes', {}, 'hk_' + '0'.repeat(64)), 'Неверный ключ магазина'],
  ['пустой пакет', call('catalog_upsert', { items: [] }), 'В пакете 1–100 товаров'],
  ['раздела нет', call('catalog_upsert', { items: [{ ...api.actions[0].data.items[0], sku: 'X', category: 'Нет такого' }] }), 'Неизвестная категория'],
  ['сегодняшние продажи', call('sales_upsert', { items: [{ sku: 'BIKE-26', day: new Date(Date.now() + 864e5).toISOString().slice(0, 10), units: 1 }] }), 'Передай SKU и завершённый день за последние 90 дней'],
  ['заказы по ключу', call('orders', {}), 'Для заказов нужен JWT владельца'],
  ['отправка предложения по ключу', call('publish', { quote_id: admin(`select id from hochu_growth_private.catalog_quotes where shop_id=${q(shop)}`) }), 'Публикует только владелец магазина'],
  ['неизвестное действие', call('nope', {}), 'Неизвестное действие API']
]) check(`отказ: ${name} — «${text}»`, !r.ok && r.err === text, r);
check('после отказов в каталоге по-прежнему один товар', admin(`select count(*) from hochu_growth_private.products where shop_id=${q(shop)}`) === '1');
// Карточка просила ограничить частоту до публикации описания: предел в базе уже есть — закрепляем его.
admin(`insert into hochu_growth_private.api_windows(shop_id,minute,calls) select ${q(shop)}, date_trunc('minute', clock_timestamp()) + g * interval '1 minute', 60 from generate_series(0,1) g on conflict (shop_id,minute) do update set calls=60`);
const busy = call('wishes', {});
admin(`delete from hochu_growth_private.api_windows where shop_id=${q(shop)}`);
check('61-й запрос за минуту — отказ, в следующую минуту — снова ответ', !busy.ok && busy.err === 'Лимит API — 60 запросов в минуту' && call('wishes', {}).ok, busy);

check('на странице нет ключей: ни магазина, ни служебных, ни публичного', !/hk_[0-9a-f]{20}|sb_(secret|publishable)_|eyJ[\w-]{20}|service_role/.test(page + JSON.stringify(api)));
const windows = readdirSync('.').filter(f => /^(seller-|shop-team|store-|merchant-|business-tools|catalog-import).*\.js$/.test(f));
check('в окнах продавца нет слов об архиве и HOCHU_API', windows.length > 5 && windows.every(f => !/HOCHU_API|архиве|внутри архива/.test(readFileSync(f, 'utf8'))), windows);
console.log(`Инструкция подключения магазина: ${passed} пройдено, ${failed} не пройдено`);
process.exit(failed ? 1 : 0);
