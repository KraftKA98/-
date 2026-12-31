// ГИММИ v148: «Похожее в магазинах» — проверки без сети и без базы. Запуск: node supabase/tests/shops_v148_test.mjs
// Разбор YML (обычный, windows-1251, повреждённый, огромный — потоком), отбор товаров, импорт с поддельной базой,
// клиентская логика блока и защита переадресации.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createParser, parseOffer, decodeText } from '../../scripts/yml-v148.mjs';
import { importFeed } from '../../scripts/shops-import-v148.mjs';
import { goTarget } from '../functions/gimi-go-v148/go-core.mjs';
const here = dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('НЕ ПРОЙДЕНО: ' + name + (extra ? ' — ' + extra : '')); } };
const parseAll = (bytes, chunk = 4096) => { const cats = [], offers = []; const p = createParser({ onCategory: c => cats.push(c), onOffer: o => offers.push(o) }); for (let i = 0; i < bytes.length; i += chunk) p.push(bytes.subarray(i, i + chunk)); return { cats, offers, stats: p.end() }; };

const feed = readFileSync(join(here, 'fixtures/shops-v148/test-feed.xml'));
{
  const { cats, offers, stats } = parseAll(feed);
  const ids = offers.map(o => o.id).sort();
  ok('категории фида прочитаны с родителями', cats.length === 5 && cats.find(c => c.id === '10').parent === '1' && cats.find(c => c.id === '11').name === 'Телефоны и аксессуары');
  ok('в наличии и полные: p1–p5, p9, p12, p13', JSON.stringify(ids) === JSON.stringify(['p1', 'p12', 'p13', 'p2', 'p3', 'p4', 'p5', 'p9']), ids.join(','));
  ok('нет в наличии (available=false и count=0) — пропущены', !ids.includes('p6') && !ids.includes('p7'));
  ok('цена в долларах, без цены и со ссылкой javascript: — пропущены', !ids.includes('p8') && !ids.includes('p10') && !ids.includes('p11'));
  ok('CDATA и спецсимволы раскодированы', offers.find(o => o.id === 'p3').name === 'Смартфон Apple iPhone 12 & чехол в подарок' && offers.find(o => o.id === 'p4').name === 'Чехол для iPhone 13 силиконовый "Soft"');
  ok('тип vendor.model: название собрано из typePrefix, vendor и model', offers.find(o => o.id === 'p5').name === 'Смартфон Apple iPhone 13 mini 128 ГБ');
  ok('картинка — только адрес, цена — число, валюта RUB', offers.find(o => o.id === 'p1').picture === 'https://shop.example.com/img/p1.jpg' && offers.find(o => o.id === 'p1').price === 27990 && offers.every(o => o.currency === 'RUB'));
  ok('статистика разбора', stats.offers === 13 && stats.skipped === 5 && stats.categories === 5);
  const tiny = parseAll(feed, 1);
  ok('тот же результат при чтении по одному байту (границы кусков)', JSON.stringify(tiny.offers) === JSON.stringify(offers) && tiny.cats.length === 5);
}
{
  const xml = '<?xml version="1.0" encoding="windows-1251"?><yml_catalog><shop><categories><category id="1">Телефоны</category></categories><offers><offer id="w1"><url>https://a.example.ru/1</url><price>100</price><currencyId>RUR</currencyId><categoryId>1</categoryId><name>Чайник электрический</name></offer></offers></shop></yml_catalog>';
  const enc = new Uint8Array([...xml].map(ch => { const c = ch.charCodeAt(0); if (c < 128) return c; if (c >= 0x410 && c <= 0x44f) return c - 0x410 + 0xc0; if (c === 0x401) return 0xa8; if (c === 0x451) return 0xb8; return 63; }));
  const { offers, cats } = parseAll(enc, 7);
  ok('фид в windows-1251 читается правильно', offers[0]?.name === 'Чайник электрический' && cats[0]?.name === 'Телефоны');
}
{
  const broken = Buffer.from('<yml_catalog><offers><offer id="a"><url>https://x.example.com/a</url><price>10</price><categoryId>1</categoryId><name>Норм</name></offer>' +
    '<offer id="b"><url>https://x.example.com/b</url><price>abc</price><name>Плохая цена</name></offer><offer id="c"><name>Обрыв без конца');
  const { offers } = parseAll(broken, 13);
  ok('повреждённый фид: целые записи прочитаны, битые пропущены, без падения', offers.length === 1 && offers[0].id === 'a');
  let threw = false; try { parseAll(Buffer.from('\u0000ÿ<<<>>> мусор </offer>'), 3); } catch { threw = true; }
  ok('мусор вместо фида не роняет разбор', !threw);
  const p = createParser({ maxRecord: 2000 }); p.push(Buffer.from('<offers><offer id="x"><name>' + 'а'.repeat(5000))); p.push(Buffer.from('<offer id="y"><url>https://x.example.com/y</url><price>5</price><categoryId>1</categoryId><name>После</name></offer>'));
  ok('запись без закрывающего тега длиннее предела пропускается, разбор идёт дальше', p.end().broken >= 1);
}
{
  // Огромный фид: 300 000 товаров (~100 МБ) потоком, память не растёт пропорционально размеру.
  const N = 300000, row = i => `<offer id="g${i}" available="true"><url>https://big.example.com/item/${i}?ref=feed</url><price>${1000 + (i % 5000)}</price><currencyId>RUR</currencyId><categoryId>${i % 7}</categoryId><picture>https://big.example.com/img/${i}.jpg</picture><name>Товар номер ${i} для проверки большого фида, цвет ${i % 9}</name><description>${'Описание товара. '.repeat(8)}</description></offer>\n`;
  let n = 0, bytes = 0, peak = 0; const t0 = Date.now(), base = process.memoryUsage().heapUsed;
  const p = createParser({ onOffer: () => n++ });
  p.push(Buffer.from('<?xml version="1.0" encoding="UTF-8"?><yml_catalog><shop><offers>'));
  let chunk = '';
  for (let i = 0; i < N; i++) { chunk += row(i); if (chunk.length > 65536) { const b = Buffer.from(chunk); bytes += b.length; p.push(b); chunk = ''; if (i % 20000 === 0) peak = Math.max(peak, process.memoryUsage().heapUsed - base); } }
  p.push(Buffer.from(chunk + '</offers></shop></yml_catalog>')); p.end();
  const sec = (Date.now() - t0) / 1000;
  ok(`огромный фид: ${N} товаров, ${(bytes / 1e6).toFixed(0)} МБ за ${sec.toFixed(1)} с, прирост памяти ${(peak / 1e6).toFixed(0)} МБ`, n === N && sec < 60 && peak < 200e6);
}
ok('раскодирование числовых ссылок', decodeText('A&#38;B &#x41; &lt;b&gt;') === 'A&B A <b>');
ok('цена с пробелами и запятой', parseOffer('id="q"', '<url>https://e.example.com/q</url><price>1 299,50</price><name>Тест</name>').price === 1299.5);

/* Импорт с поддельной базой: пачки, категории раньше товаров, ошибка не удаляет старое. */
{
  const calls = [];
  const rpc = async (fn, body) => { calls.push([fn, body]); if (fn === 'gimi_shops_begin_v148') return { run: 7 }; if (fn === 'gimi_shops_upsert_v148') return { stored: body.p_items.length, capped: 0 }; return { ok: true }; };
  async function* src() { for (let i = 0; i < feed.length; i += 100) yield feed.subarray(i, i + 100); }
  const r = await importFeed({ feed: { id: 'f1', shop: 'Тест' }, source: src(), rpc, log: () => {} });
  const names = calls.map(c => c[0]);
  ok('импорт: начало → категории → товары → завершение с удалением устаревших', r.ok && names[0] === 'gimi_shops_begin_v148' && names.indexOf('gimi_shops_cats_v148') < names.indexOf('gimi_shops_upsert_v148') && names.at(-1) === 'gimi_shops_finish_v148' && calls.at(-1)[1].p_ok === true && calls.at(-1)[1].p_run === 7);
  ok('импорт: отправлены только товары в наличии (8)', calls.filter(c => c[0] === 'gimi_shops_upsert_v148').reduce((n, c) => n + c[1].p_items.length, 0) === 8);
  const calls2 = [];
  const rpc2 = async (fn, body) => { calls2.push([fn, body]); if (fn === 'gimi_shops_begin_v148') return { run: 8 }; return { stored: 0 }; };
  async function* bad() { yield feed.subarray(0, 500); throw new Error('обрыв связи'); }
  const r2 = await importFeed({ feed: { id: 'f1', shop: 'Тест' }, source: bad(), rpc: rpc2, log: () => {} });
  ok('сбой посреди фида: завершение с p_ok=false (старые товары не удаляются)', !r2.ok && calls2.at(-1)[0] === 'gimi_shops_finish_v148' && calls2.at(-1)[1].p_ok === false && /обрыв связи/.test(calls2.at(-1)[1].p_status));
}

/* Переадресация: только адрес из базы; случайный номер перехода вместо ID желания. */
{
  const W = '0b6ad0a4-6a43-4c39-9a4e-3cbd1b84c5a1', S = 'bbbbbbbb-0000-4000-8000-000000000001', SITE = 'https://kraftka98.github.io/-/';
  ok('переадресация: адрес товара + случайный номер перехода в subid', goTarget({ ok: true, url: 'https://ad.example.net/g/abc?ulp=https%3A%2F%2Fshop.ru%2Fp1', param: 'subid', subid: S }, W, SITE) === 'https://ad.example.net/g/abc?ulp=https%3A%2F%2Fshop.ru%2Fp1&subid=' + S);
  ok('переадресация: своё имя параметра (sub1)', goTarget({ ok: true, url: 'https://ad.example.net/x', param: 'sub1', subid: S }, W, SITE) === 'https://ad.example.net/x?sub1=' + S);
  ok('переадресация: нет такой карточки — на сайт', goTarget({ ok: false }, W, SITE) === SITE && goTarget(null, W, SITE) === SITE);
  ok('переадресация: javascript:, data: и мусор — на сайт', goTarget({ ok: true, url: 'javascript:alert(1)', subid: S }, W, SITE) === SITE && goTarget({ ok: true, url: 'data:text/html,x', subid: S }, W, SITE) === SITE && goTarget({ ok: true, url: 'не адрес', subid: S }, W, SITE) === SITE);
  ok('переадресация: плохое имя параметра не используется', goTarget({ ok: true, url: 'https://ad.example.net/x', param: 'a b&c=1', subid: S }, W, SITE) === 'https://ad.example.net/x?subid=' + S);
  ok('нет/плохой/равный ID желания номер перехода — отказ, включая шаблон', [undefined, '', '-', '-'.repeat(36), W, W.toUpperCase()].every(subid => goTarget({ ok: true, url: 'https://ad.example.net/x', template: 'https://ad.example.net/?s={subid}', subid }, W, SITE) === SITE));
}

/* Реальная точка входа Edge с подменённым Deno и сетевым RPC: никакой сети и рабочей БД. */
{
  const W = 'aaaaaaaa-0000-4000-8000-000000000001', S = 'bbbbbbbb-0000-4000-8000-000000000001';
  const SITE = 'https://xn--c1akap.xn--p1ai/';
  const edge = 'https://local-test.invalid/functions/v1/gimi-go-v148?i=1&w=' + W;
  let handler, hits = 0, answer = { ok: true, url: 'https://shop.example.com/test', subid: S, param: 'subid' }, validRpc = true;
  const oldFetch = globalThis.fetch, oldDeno = globalThis.Deno;
  try {
    globalThis.Deno = { env: { get: key => key === 'SUPABASE_URL' ? 'https://local-test.invalid' : 'synthetic-key' }, serve: f => { handler = f; } };
    globalThis.fetch = async (url, opts) => {
      hits++;
      validRpc &&= url === 'https://local-test.invalid/rest/v1/rpc/gimi_shops_click_v148' && opts.method === 'POST' && JSON.parse(opts.body).p_request === W;
      return new Response(JSON.stringify(answer), { status: 200 });
    };
    await import('../functions/gimi-go-v148/index.ts');
    const head = await handler(new Request(edge, { method: 'HEAD' }));
    ok('HEAD не вызывает учёт перехода и не переадресует', head.status === 405 && hits === 0 && !head.headers.has('location'));
    const post = await handler(new Request(edge, { method: 'POST' }));
    ok('не GET — без учёта', post.status === 405 && hits === 0);
    for (const [name, value] of [['Sec-Purpose','prefetch;prerender'], ['Purpose','prefetch'], ['X-Purpose','preview'], ['X-Moz','prefetch']]) {
      const prefetch = await handler(new Request(edge, { headers: { [name]: value } }));
      ok('явная предварительная загрузка ' + name + ' — без учёта/редиректа', prefetch.status === 204 && hits === 0 && !prefetch.headers.has('location'));
    }
    const get = await handler(new Request(edge));
    ok('GET учитывается ровно один раз, наружу только токен', get.status === 302 && hits === 1 && validRpc && get.headers.get('location') === 'https://shop.example.com/test?subid=' + S && get.headers.get('referrer-policy') === 'no-referrer');
    answer = { ok: false };
    const off = await handler(new Request(edge));
    ok('выключенная реклама — редирект только на сайт', off.headers.get('location') === SITE);
    answer = { ok: true, url: 'https://shop.example.com/test' };
    const missing = await handler(new Request(edge));
    ok('неполный ответ БД — никакого адреса партнёра/ID желания', missing.headers.get('location') === SITE);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldDeno === undefined) delete globalThis.Deno; else globalThis.Deno = oldDeno;
  }
}

/* Клиентская логика блока */
{
  const src = readFileSync(join(here, '../../shops-v148.js'), 'utf8'); const mod = { exports: {} }; new Function('module', src)(mod); const c = mod.exports;
  ok('цена: 27 990 ₽', c.price(27990) === '27 990 ₽' && c.price(1299.5) === '1 299,50 ₽');
  ok('ссылка перехода — только номер товара и номер желания', c.goUrl('https://p.supabase.co', 15, 'abc') === 'https://p.supabase.co/functions/v1/gimi-go-v148?i=15&w=abc');
  ok('пометка «Реклама» и сведения о рекламодателе', c.adInfo({ advertiser: 'ООО «Магазин»', erid: '2VtzqvXYZ' }) === 'Реклама. ООО «Магазин». erid: 2VtzqvXYZ');
  ok('в ссылках нет данных пользователя', !/user|email|phone|profile/i.test(c.goUrl('https://p.supabase.co', 1, 'w')));
}
console.log(`\nИтого: ${pass} пройдено, ${fail} не пройдено`);
process.exit(fail ? 1 : 0);
