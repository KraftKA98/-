// ГИММИ 151 в браузере: доверие к продавцам (CL-004) и аналитика желания (CL-024) на изолированном стенде (stand.cjs).
// Запуск: STAND_DB=gimi_trust node supabase/tests/trust_v151_browser.cjs [папка для скриншотов]
// Проверяется на телефоне 390 и компьютере 1280, в светлой и тёмной теме: нет ошибок, нет горизонтальной прокрутки, кнопки работают.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8703), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (tag, name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + tag + ': ' + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700))); };
const M = '.overlay.show .modal';
const until = (page, fn, arg, ms = 12000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false);
const noScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const view = (page, fn, arg) => page.evaluate(([f, a]) => { if (document.querySelector('.overlay.show')) closeModal(); window[f](a); }, [fn, arg]);
const replica = sql => admin(`set session_replication_role = replica; ${sql}; set session_replication_role = origin;`);

/* ---------- Данные ---------- */
const id = () => require('crypto').randomUUID();
function seed() {
  const seller = S.addUser('trust_seller'), fresh = S.addUser('trust_new'), author = S.addUser('trust_author'), viewer = S.addUser('trust_viewer');
  const buyers = [1, 2, 3, 4].map(n => S.addUser('trust_buyer' + n)), others = [1, 2, 3].map(n => S.addUser('trust_other' + n));
  admin(`update auth.users set created_at = now() - interval '420 days', phone = '+79990001510', phone_confirmed_at = now(), email_confirmed_at = now() where id = ${q(seller.id)}`);
  admin(`update auth.users set created_at = now() - interval '2 days', phone = '+79990001511', phone_confirmed_at = now() where id = ${q(fresh.id)}`);
  admin(`update auth.users set created_at = now() - interval '200 days' where id in (${[...buyers, author, viewer, ...others].map(u => q(u.id)).join(',')})`);
  // Опытный продавец: 4 покупателя, по сделке и отзыву; переписка с быстрыми ответами.
  const sql = [];
  for (const [i, b] of buyers.entries()) {
    const r = id(), o = id(), d = id();
    sql.push(`insert into public.requests (id, buyer_id, title, category, city, budget, created_at) values (${q(r)}, ${q(b.id)}, 'Прошлая покупка ${i + 1}', 'Электроника', 'Екатеринбург', 5000, now() - interval '60 days')`,
      `insert into public.offers (id, request_id, seller_id, price, description) values (${q(o)}, ${q(r)}, ${q(seller.id)}, 4800, 'Новый, с гарантией')`,
      `insert into public.deals (id, request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at) values (${q(d)}, ${q(r)}, ${q(o)}, ${q(b.id)}, ${q(seller.id)}, 'completed', now() - interval '50 days', now() - interval '48 days')`,
      `insert into public.seller_reviews (deal_id, buyer_id, seller_id, rating, comment) values (${q(d)}, ${q(b.id)}, ${q(seller.id)}, ${i === 3 ? 4 : 5}, 'Всё отлично')`,
      `insert into public.messages (offer_id, sender_id, body, created_at) values (${q(o)}, ${q(b.id)}, 'Добрый день', now() - interval '55 days'), (${q(o)}, ${q(seller.id)}, 'Здравствуйте', now() - interval '55 days' + interval '25 minutes'), (${q(o)}, ${q(b.id)}, 'Когда можно забрать?', now() - interval '54 days'), (${q(o)}, ${q(seller.id)}, 'Завтра', now() - interval '54 days' + interval '40 minutes')`);
  }
  // Желание автора с двумя предложениями (опытный и новый продавец).
  const wish = id(), wish2 = id();
  sql.push(`insert into public.requests (id, buyer_id, title, description, category, city, budget, created_at, expires_at) values (${q(wish)}, ${q(author.id)}, 'Ищу наушники с шумоподавлением', 'Новые, с чеком', 'Электроника', 'Екатеринбург', 9000, now() - interval '3 days', now() + interval '20 days')`,
    `insert into public.requests (id, buyer_id, title, description, category, city, budget, created_at, expires_at) values (${q(wish2)}, ${q(author.id)}, 'Нужен велосипед для города', 'Рама M', 'Спорт и отдых', 'Екатеринбург', 15000, now() - interval '1 days', now() + interval '20 days')`,
    `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(seller.id)}, 8900, 'Новые, гарантия год'), (${q(wish)}, ${q(fresh.id)}, 8500, 'Новые, без коробки')`);
  // Активность по желанию: показы и открытия, интерес, вопрос, две причины «бюджет ниже рыночного».
  for (const u of [...others, viewer]) sql.push(`insert into gimmi_v151_insight.events (request_id, user_id, kind) values (${q(wish)}, ${q(u.id)}, 'impression')`);
  for (const u of others) sql.push(`insert into gimmi_v151_insight.events (request_id, user_id, kind) values (${q(wish)}, ${q(u.id)}, 'open')`);
  sql.push(`insert into gimmi_v151_insight.events (request_id, user_id, kind) values (${q(wish)}, ${q(others[0].id)}, 'interest')`,
    `insert into hochu_questions_private.questions (request_id, author_id, body, question_key) values (${q(wish)}, ${q(others[0].id)}, 'Какой цвет?', 'какой цвет')`,
    `insert into gimmi_v151_insight.declines (request_id, seller_id, reason) values (${q(wish)}, ${q(others[1].id)}, 'budget'), (${q(wish)}, ${q(others[2].id)}, 'budget')`);
  replica(sql.join(';\n'));
  admin(`delete from gimmi_v151_trust.cache`);
  return { seller, fresh, author, viewer, others, wish, wish2 };
}

async function scenario(browser, data, { desktop, dark }) {
  const tag = (desktop ? 'компьютер 1280' : 'телефон 390') + (dark ? ', тёмная' : ', светлая');
  const pre = (desktop ? 'd' : 'm') + (dark ? '-dark' : '');
  const ctxOpts = desktop ? { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 } : { deviceScaleFactor: 2 };
  const consoleErrors = [];
  admin(`delete from gimmi_v151_insight.declines where request_id = ${q(data.wish2)}; delete from gimmi_v151_insight.events where request_id = ${q(data.wish2)}; delete from gimi_v143_private.wish_views where request_id = ${q(data.wish2)}`);
  const open = async who => {
    const st = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: who, context: ctxOpts });
    if (dark) await st.ctx.addInitScript(() => { try { localStorage.setItem('gimi-theme-v78', 'dark'); } catch {} });
    st.ctx.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR/.test(m.text())) consoleErrors.push(m.text().slice(0, 200)); });
    const page = await st.open(); return { st, page };
  };
  const shot = async (page, name, sel) => { if (!SHOTS) return; await S.settle(page, 1500, 100); if (sel) for (const ms of [800, 400]) { await page.evaluate(s => document.querySelector(s)?.scrollIntoView({ block: 'start' }), sel); await page.waitForTimeout(ms); } await page.screenshot({ path: path.join(SHOTS, `${pre}-${name}.png`) }); };

  /* 1. Гость: профиль продавца с блоком доверия и раскладкой факторов. */
  {
    const { st, page } = await open(null);
    check(tag, 'тема применена', dark === await page.evaluate(() => document.documentElement.dataset.themeV78 === 'dark'));
    await view(page, 'showSeller', data.seller.id);
    const ok = await until(page, () => !!document.querySelector('#modal .trust-v151[data-ready]'));
    check(tag, 'гость: блок доверия в профиле продавца', ok, st.errors);
    const info = await page.evaluate(() => { const b = document.querySelector('#modal .trust-v151'); return { text: b?.innerText || '', checks: b?.querySelectorAll('.trust-check-v151').length || 0, after: b?.previousElementSibling?.classList.contains('seller-hero-v46') }; });
    check(tag, 'гость: уровень и оценка из 100', /(Высокое|Хорошее|Базовое) доверие/.test(info.text) && /\/100/.test(info.text), info.text.slice(0, 200));
    check(tag, 'гость: проверки телефон/почта/ИНН — только признаки', info.checks === 3 && !/\+7999/.test(info.text) && !/@test\.local/.test(info.text), info.text.slice(0, 300));
    check(tag, 'блок стоит сразу под шапкой профиля', info.after === true);
    await page.locator('#modal .trust-more-v151 > summary').click();
    const rows = await page.locator('#modal .trust-more-v151[open] .tf-row-v151').count();
    check(tag, 'раскладка факторов раскрывается (не меньше 8)', rows >= 8, rows);
    const hints = await page.evaluate(() => [...document.querySelectorAll('#modal .tf-hint-v151')].every(n => n.textContent.trim().length > 10));
    check(tag, 'у каждого фактора есть пояснение', hints);
    check(tag, 'гость: без горизонтальной прокрутки', await noScroll(page));
    await shot(page, 'profile', '#modal .trust-v151');
    // Новый продавец: «Недостаточно данных», но телефон показан.
    await view(page, 'showSeller', data.fresh.id);
    await until(page, id => document.querySelector('#modal .trust-v151[data-ready]')?.dataset.trustV151 === id, data.fresh.id);
    const t2 = await page.evaluate(() => document.querySelector('#modal .trust-v151')?.innerText || '');
    check(tag, 'новичок: «Недостаточно данных», телефон подтверждён', /Недостаточно данных/.test(t2) && /✓ Телефон/.test(t2) && !/\/100/.test(t2), t2.slice(0, 200));
    check(tag, 'гость: нет ошибок на странице', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close();
  }

  /* 2. Автор: значки доверия на предложениях и воронка своего желания. */
  {
    const { st, page } = await open(data.author);
    await until(page, () => typeof offers !== 'undefined' && offers.length >= 2, null, 20000);
    await view(page, 'showRequest', data.wish);
    const chips = await until(page, () => document.querySelectorAll('#modal [data-trust-chip-v151]').length >= 2, null, 15000);
    check(tag, 'автор: значки уровня доверия на обоих предложениях', chips, await page.evaluate(() => document.querySelector('#requestOffers')?.innerText?.slice(0, 300)));
    // ГИММИ 161: в «комнате сделки» карточки предложений спрятаны до открытия продавца — текст значка собираем по частям.
    const chipText = await page.evaluate(() => [...document.querySelectorAll('#modal [data-trust-chip-v151]')].map(n => [...n.children].map(c => c.textContent).join(' ').replace(/\s+/g, ' ')));
    check(tag, 'значки: у нового продавца «Новый продавец» и положительные факты (AUDIT-088), у опытного — уровень с оценкой', chipText.some(t => /Новый продавец/.test(t) && /Нарушений нет/.test(t)) && chipText.some(t => /доверие \d+/.test(t)), chipText);
    // ГИММИ 161: в «комнате сделки» значок — в карточке, которая открывается листом продавца
    const roomRow = page.locator(`.g-room-row[data-offer="${await page.evaluate(id => offers.find(o => o.seller_id === id[0] && o.request_id === id[1])?.id, [data.seller.id, data.wish])}"]`);
    if (await roomRow.count()) { await roomRow.click(); await page.evaluate(() => { document.querySelector('.g-room-more').open = true; }); }
    // Новый аудит, п. 453: в строке — вещь, условия и оценка; уровень доверия — в листе продавца
    check(tag, '«комната сделки»: уровень доверия виден в листе продавца', await page.evaluate(() => !document.querySelector('.g-room-sheet') || /доверие\s*\d+|Новый продавец/.test(document.querySelector('.g-room-sheet').textContent)));
    const chip = page.locator(`#modal .g-room-card [data-trust-chip-v151="${data.seller.id}"], #modal:not(.g-room) [data-trust-chip-v151="${data.seller.id}"]`).first();
    await chip.scrollIntoViewIfNeeded();
    // 164.3.80 (п. 283): у продавца с оценкой рядом с уровнем — простые признаки
    const signs = (await chip.locator('.trust-facts-v158').textContent().catch(() => '')) || '';
    check(tag, 'значок: «Телефон подтверждён», «Сделок: N», «На ГИММИ: …»', /^Телефон подтверждён · Сделок: \d+ · На ГИММИ: /.test(signs), signs);
    check(tag, 'значок с признаками не шире карточки', await chip.evaluate(n => n.scrollWidth <= n.clientWidth + 1 && n.getBoundingClientRect().right <= n.parentElement.getBoundingClientRect().right + 1));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag.replace(/\W+/g, '_')}-chip.png` });
    await chip.click();
    const pop = await until(page, () => !!document.querySelector('#modal .trust-pop-v151:not([aria-busy]) .tf-row-v151'));
    check(tag, 'нажатие на значок раскрывает раскладку факторов', pop && (await chip.getAttribute('aria-expanded')) === 'true');
    await shot(page, 'offer-badge', '#modal .trust-pop-v151');
    await page.locator('#modal [data-trust-close-v151]').first().click();
    check(tag, 'раскладку можно свернуть', await page.locator('#modal .trust-pop-v151').count() === 0);
    if (await page.locator('#modal .g-room-x').count()) await page.locator('#modal .g-room-x').click();   // закрыть лист продавца
    const funnel = await until(page, () => !!document.querySelector('#modal .insight-v151[data-ready] .funnel-v151'));
    check(tag, 'автор: воронка активности желания', funnel, st.errors);
    check(tag, '164.3.15: «Активность желания» по умолчанию свёрнута', await page.evaluate(() => { const b = document.querySelector('#modal .insight-v151 .fold-v164'), f = document.querySelector('#modal .funnel-v151'); return b?.getAttribute('aria-expanded') === 'false' && !!f && f.getBoundingClientRect().height === 0; }));
    const nums = await page.evaluate(() => [...document.querySelectorAll('#modal .fn-num-v151')].map(n => Number(n.textContent)));
    // Увидели: 3 других + зритель; открыли: 3; интерес: 1 (+ вопрос того же), предложения: 2 продавца (тоже считаются увидевшими).
    check(tag, 'воронка: числа совпадают с базой (6 / 5 / 3 / 2)', JSON.stringify(nums) === '[6,5,3,2]', nums);
    /* 164.3.15 (п. 046): «Активность желания» свёрнута — раскрываем перед чтением */
    await page.evaluate(() => document.querySelector('#modal .insight-v151 .fold-v164[aria-expanded="false"]')?.click());
    const ftext = await page.evaluate(() => document.querySelector('#modal .insight-v151')?.innerText || '');
    check(tag, 'причины: 2 × «Бюджет ниже рыночного» и рекомендация', /Бюджет ниже рыночного/.test(ftext) && /Пересмотри бюджет/.test(ftext), ftext.slice(0, 500));
    check(tag, 'проценты конверсии показаны', /\d+% от увидевших/.test(ftext));
    check(tag, 'автор не видит имён отказавшихся', !data.others.some(u => ftext.includes('Тест ' + u.name)));
    check(tag, 'старый счётчик просмотров не дублирует воронку', await page.evaluate(() => [...document.querySelectorAll('#modal .views-v143, #modal [data-viewers-v49]')].every(n => n.offsetParent === null)));
    check(tag, 'автор: без горизонтальной прокрутки', await noScroll(page));
    await shot(page, 'funnel', '#modal .insight-v151');
    // Второе желание без активности — честное пустое состояние.
    await view(page, 'showRequest', data.wish2);
    await until(page, () => !!document.querySelector('#modal .insight-v151[data-ready]'));
    /* 164.3.15 (п. 046): «Активность желания» свёрнута — раскрываем перед чтением */
    await page.evaluate(() => document.querySelector('#modal .insight-v151 .fold-v164[aria-expanded="false"]')?.click());
    const empty = await page.evaluate(() => document.querySelector('#modal .insight-v151')?.innerText || '');
    check(tag, 'пустое желание: «Пока нет данных» без выдуманных чисел', /Пока нет данных/.test(empty) && !document_has_numbers(empty), empty.slice(0, 200));
    check(tag, 'автор: нет ошибок на странице', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close();
  }

  /* 3. Продавец: кнопка причины отсутствия отклика; учёт показа и открытия. */
  {
    const { st, page } = await open(data.viewer);
    await until(page, id => typeof requests !== 'undefined' && requests.some(r => r.id === id), data.wish2, 15000);
    await S.settle(page, 2500, 500);
    await page.evaluate(() => typeof navigate === 'function' && navigate('home'));
    await S.settle(page, 800);
    await page.evaluate(id => document.querySelector(`.wish-card[data-wish-id="${id}"]`)?.scrollIntoView({ block: 'center' }), data.wish2);
    await S.settle(page, 2500, 500);
    await view(page, 'showRequest', data.wish2);
    const has = await until(page, () => !!document.querySelector('#modal .decline-v151:not([hidden]) [data-decline-toggle-v151]'));
    check(tag, 'продавец: кнопка «Указать причину» на карточке желания', has, st.errors);
    await page.locator('#modal [data-decline-toggle-v151]').click();
    check(tag, 'выбор причины раскрывается', await page.locator('#modal .decline-pick-v151:not([hidden]) .dr-chip-v151').count() === 6);
    await shot(page, 'decline', '#modal .decline-v151');
    await page.locator('#modal [data-decline-pick-v151="info"]').click();
    await until(page, () => /Причина отмечена/.test(document.querySelector('#modal .decline-v151')?.innerText || ''));
    check(tag, 'причина сохранена в базе (одна на пару)', admin(`select string_agg(reason, ',') from gimmi_v151_insight.declines where seller_id = ${q(data.viewer.id)} and request_id = ${q(data.wish2)}`) === 'info');
    await page.locator('#modal [data-decline-toggle-v151]').click();
    await page.locator('#modal [data-decline-pick-v151="location"]').click();
    await until(page, () => /местоположение/.test(document.querySelector('#modal .decline-status-v151')?.innerText || ''));
    check(tag, 'причину можно изменить', admin(`select string_agg(reason, ',') from gimmi_v151_insight.declines where seller_id = ${q(data.viewer.id)} and request_id = ${q(data.wish2)}`) === 'location');
    await S.settle(page, 600);
    const kinds = admin(`select string_agg(kind, ',' order by kind) from gimmi_v151_insight.events where user_id = ${q(data.viewer.id)} and request_id = ${q(data.wish2)}`);
    check(tag, 'учтены показ в ленте и открытие (по одному)', kinds === 'impression,open', kinds);
    check(tag, 'продавец: без горизонтальной прокрутки', await noScroll(page));
    check(tag, 'продавец: нет ошибок на странице', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close();
  }
  check(tag, 'нет ошибок в консоли', consoleErrors.length === 0, consoleErrors);
}
function document_has_numbers(text) { return /\b\d+ (увидели|открыли)\b/.test(text); }

(async () => {
  const data = seed();
  const server = await S.serve(PORT, '/');
  const browser = await chromium.launch();
  try {
    for (const desktop of [false, true]) for (const dark of [false, true]) await scenario(browser, data, { desktop, dark });
  } catch (e) { failed++; console.log('FAIL  исключение: ' + (e.stack || e.message).slice(0, 800)); }
  finally { await browser.close(); server.close(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} с ошибкой`);
  process.exit(failed ? 1 : 0);
})();
