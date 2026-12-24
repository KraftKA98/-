// ГИММИ 164.3.80 (аудит, п. 194) на закрытом стенде, Chromium: фото профиля показывается по временной ссылке —
// в шапке, в своём профиле, в профиле продавца, в «Сохранённых продавцах» и у покупателя; гостю — только с разрешения.
// Запуск: STAND_DB=gimi_ci node supabase/tests/avatars_private_v164_browser.cjs
const pw = require('playwright');
const { randomUUID } = require('crypto');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8737), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const q = t => "'" + String(t).replace(/'/g, "''") + "'";
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shown = (page, sel) => until(page, s => { const i = document.querySelector(s); return !!i && i.complete && i.naturalWidth > 0 && /\/object\/sign\/hochu-avatars\/.+token=/.test(i.src); }, sel);

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, seller = S.addUser('as' + n), buyer = S.addUser('ab' + n);
    const photo = u => u.id + '/' + randomUUID() + '.jpg', sp = photo(seller), bp = photo(buyer);
    S.admin(`set session_replication_role = replica; delete from gimi_launch_private.rate_windows;
      insert into storage.objects (id, bucket_id, name, owner) values (gen_random_uuid(), 'hochu-avatars', ${q(sp)}, ${q(seller.id)}), (gen_random_uuid(), 'hochu-avatars', ${q(bp)}, ${q(buyer.id)});
      update public.profiles set avatar_path = ${q(sp)} where id = ${q(seller.id)}; update public.profiles set avatar_path = ${q(bp)} where id = ${q(buyer.id)};`);
    const wish = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q('Стол ' + n)}, '', 'Мебель', 'Пермь', 3000) returning id`).trim();
    S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(seller.id)}, 2500, 'Новый') returning id`);

    // профиль человека открыт другим, только если он сам что-то предлагал (hochu_seller_reputation_v18): у покупателя тоже есть предложение
    const own = S.runAs(seller, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(seller.id)}, ${q('Стул ' + n)}, '', 'Мебель', 'Пермь', 1000) returning id`).trim();
    S.runAs(buyer, `insert into public.offers (request_id, seller_id, price, description) values (${q(own)}, ${q(buyer.id)}, 900, 'Есть') returning id`);

    const watch = page => { const log = { sign: [], open: [] }; page.on('request', r => { const u = r.url(); if (/object\/sign\/hochu-avatars/.test(u) && r.method() === 'POST') log.sign.push(u); if (/object\/public\/hochu-avatars/.test(u)) log.open.push(u); }); return log; };
    const B = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }), b = await B.open(''), logB = watch(b);
    await until(b, () => !!user && !!profile);
    check('шапка: своё фото', await shown(b, '#headerProfileV43 img'));
    await b.evaluate(() => navigate('profile'));
    check('свой профиль: фото', await shown(b, '#profileContent img.avatar'), await b.evaluate(() => document.querySelector('#profileContent .avatar')?.outerHTML));
    await b.evaluate(id => showSeller(id), seller.id);
    check('профиль продавца: фото', await shown(b, '#modal img.avatar'), await b.evaluate(() => document.querySelector('#modal .avatar')?.outerHTML));
    check('подпись фото для чтения с экрана', await b.evaluate(() => document.querySelector('#modal img.avatar')?.alt === 'Аватар продавца'));
    await b.evaluate(() => closeModal());
    await b.evaluate(id => showSeller(id), seller.id);
    await shown(b, '#modal img.avatar');
    check('одна ссылка на одно фото: повторно не запрашивается', new Set(logB.sign).size === logB.sign.length, logB.sign);
    await b.evaluate(() => closeModal());

    // продавец смотрит карточку желания: фото покупателя
    const A = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller }), a = await A.open(''), logA = watch(a);
    await until(a, () => !!user && !!profile);
    await a.evaluate(id => showRequest(id), wish);
    check('карточка желания: фото покупателя', await shown(a, '.buyer-avatar-v50 img'), await a.evaluate(() => document.querySelector('.buyer-avatar-v50')?.outerHTML));

    // гость: без разрешения человека адрес фото не выдаётся, а чужая ссылка не подписывается
    const G = await S.openBrowser(browser, { origin: ORIGIN }), g = await G.open(''), logG = watch(g);
    const sign = () => g.evaluate(p => db.storage.from('hochu-avatars').createSignedUrl(p, 60).then(r => !!r.data?.signedUrl), sp);
    check('гость: ссылка на фото не выдаётся', await sign() === false);
    await g.evaluate(id => showSeller(id), seller.id);
    check('гость: в профиле продавца значок вместо фото', await until(g, () => document.querySelector('#modal div.avatar') && !document.querySelector('#modal img.avatar')));
    S.admin(`insert into gimmi_v157_private.publicity (user_id, photo_guests) values (${q(seller.id)}, true) on conflict (user_id) do update set photo_guests = true`);
    check('гость: с разрешения человека ссылка выдаётся', await sign() === true);
    const G2 = await S.openBrowser(browser, { origin: ORIGIN }), g2 = await G2.open('');
    await g2.evaluate(id => showSeller(id), seller.id);
    check('гость: фото видно', await shown(g2, '#modal img.avatar'));

    const opened = [logB, logA, logG].flatMap(l => l.open);
    check('постоянный адрес фото не используется нигде', opened.length === 0, opened);
    const errors = [A, B, G, G2].flatMap(x => x.pageErrors);
    check('ошибок страницы нет', errors.length === 0, errors);
  } catch (e) { check('сценарий без исключений', false, String(e.stack || e)); }
  await browser.close(); server.close();
  console.log(`avatars_private_v164_browser: ${passed} ok, ${failed} FAIL`);
  process.exit(failed ? 1 : 0);
})();
