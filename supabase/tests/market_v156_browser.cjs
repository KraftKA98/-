// ГИММИ 156 в браузере: пользовательские экраны и CONTROL на стенде (stand.cjs).
//   Покупатель: оценка ГИММИ после сделки (AUD-063), причина выбора (AUD-066), «Пока нет предложений» и три действия (AUD-060),
//               значок времени ответа продавца (AUD-056), уведомление с действиями, учёт источника визита (AUD-080).
//   Продавцы: обезличенный итог выбора (AUD-066), положительные признаки покупателя (AUD-067).
//   CONTROL: владелец — разделы, поиск и карточка пользователя с журналом (AUD-077), переключатели (AUD-079), здоровье (AUD-078),
//            воронка (AUD-076), источники (AUD-080), оценки (AUD-063); модератор — без смены переключателей; обычный пользователь — отказ.
// Телефон 390 и компьютер 1280: нет ошибок страницы и консоли, нет горизонтальной прокрутки.
// Запуск: STAND_DB=gimi_v156 PORT=8946 node supabase/tests/market_v156_browser.cjs [папка для скриншотов]
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8946), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (tag, name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + tag + ' · ' + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600))); };
const one = sql => admin(sql).split('\n').pop();
const RESTORE_NOTE = 'после восстановления пусты: public.requests'; // пояснение к пробному восстановлению (п. 524)
const id = () => crypto.randomUUID();
const replica = sql => admin(`set session_replication_role = replica;\n${sql};\nset session_replication_role = origin`);
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows'); } catch {} };

const SIZES = [
  { tag: 'телефон 390', key: 'm390', context: { ...devices['iPhone 13'], deviceScaleFactor: 2 } },
  { tag: 'компьютер 1280', key: 'd1280', desktop: true, context: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 } },
];

/* Данные одного прогона: покупатель с завершённой сделкой и желанием без предложений, два продавца, подписчик категории. */
function seed(n) {
  const buyer = S.addUser('v156b' + n), s1 = S.addUser('v156s' + n), s2 = S.addUser('v156t' + n), sub = S.addUser('v156p' + n);
  admin(`update auth.users set created_at = now() - interval '2 hours', phone = '+7999000${String(n).slice(-4).padStart(4, '0')}', phone_confirmed_at = now() where id = ${q(buyer.id)}`);
  admin(`update auth.users set created_at = now() - interval '300 days' where id in (${[s1, s2, sub].map(u => q(u.id)).join(',')})`);
  const empty = id(), chosen = id(), o1 = id(), o2 = id(), deal = id();
  replica([
    `insert into public.requests (id, buyer_id, title, description, category, city, budget, created_at, expires_at) values (${q(empty)}, ${q(buyer.id)}, 'Велосипед для города ${n}', 'Рама M, можно б/у', 'Спорт и отдых', 'Екатеринбург', 15000, now() - interval '30 hours', now() + interval '20 days')`,
    `insert into public.requests (id, buyer_id, title, description, category, city, budget, created_at, expires_at, status) values (${q(chosen)}, ${q(buyer.id)}, 'Наушники с шумоподавлением ${n}', 'Новые, с чеком', 'Электроника', 'Екатеринбург', 9000, now() - interval '5 days', now() + interval '20 days', 'closed')`,
    `insert into public.offers (id, request_id, seller_id, price, description) values (${q(o1)}, ${q(chosen)}, ${q(s1.id)}, 8900, 'Новые, гарантия год'), (${q(o2)}, ${q(chosen)}, ${q(s2.id)}, 8500, 'Новые, без коробки')`,
    `insert into public.deals (id, request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at, offer_price) values (${q(deal)}, ${q(chosen)}, ${q(o1)}, ${q(buyer.id)}, ${q(s1.id)}, 'completed', now() - interval '2 days', now() - interval '1 hour', 8900)`,
    `insert into public.seller_subscriptions (seller_id, category, city) values (${q(sub.id)}, 'Спорт и отдых', '')`,
    `insert into gimmi_v156_private.response_cache (seller_id, answers, median_minutes, computed_at) values (${q(s1.id)}, 7, 125, now()) on conflict (seller_id) do update set answers = 7, median_minutes = 125, computed_at = now()`,
    `insert into gimmi_v156_private.response_cache (seller_id, answers, median_minutes, computed_at) values (${q(s2.id)}, 3, 20, now()) on conflict (seller_id) do update set answers = 3, median_minutes = 20, computed_at = now()`,
  ].join(';\n'));
  return { buyer, s1, s2, sub, empty, chosen, o1, o2, deal };
}

async function open(browser, who, size, opts = {}) {
  const st = await S.openBrowser(browser, { desktop: !!size.desktop, origin: ORIGIN, startAs: who, context: size.context, cookieChoice: opts.priorVisit ? 'analytics' : 'necessary' });
  // Сценарий атрибуции: в этом браузере уже было разрешённое первое посещение до регистрации.
  // Аккаунт и его сделки заранее создаются стендом, поэтому время визита дано как фикстура, а не подменяется код сайта.
  if (opts.priorVisit) await st.ctx.addInitScript(({ site, first }) => {
    if (location.origin === site && !localStorage.getItem('gimmi_first_visit_v156'))
      localStorage.setItem('gimmi_first_visit_v156', JSON.stringify(first));
  }, { site: new URL(ORIGIN).origin, first: opts.priorVisit });
  const consoleErrors = [];
  st.ctx.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR/.test(m.text())) consoleErrors.push(m.text().slice(0, 300)); });
  const page = await st.open(opts.suffix || '');
  return { st, page, consoleErrors };
}
const noScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const openWish = async (page, wish, wait = 2600) => { await page.evaluate(w => { if (document.querySelector('.overlay.show')) closeModal(); showRequest(w); }, wish); await page.waitForTimeout(wait); };
const text = (page, sel) => page.evaluate(s => document.querySelector(s)?.innerText.replace(/ /g, ' ') || '', sel);
/* Тёмный экран: у каждой надписи блока считаем контраст с её настоящим фоном (WCAG 4,5; у недоступных кнопок не проверяем). */
const darkRead = async (page, sel) => {
  await page.evaluate(() => { document.documentElement.dataset.themeV78 = 'dark'; document.querySelector('link[data-dark-v164]').media = 'all'; });
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--g-paper').trim() !== '#fffdf8', null, { timeout: 8000 });
  await S.settle(page, 900);
  const out = await page.evaluate(sel => {
    const rgb = c => (c.match(/[\d.]+/g) || []).map(Number), lum = c => { const [r, g, b] = c.slice(0, 3).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const back = e => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] > 0.9) return c; } return [15, 21, 18]; };
    const box = document.querySelector(sel), rows = [];
    for (const e of [box, ...box.querySelectorAll('*')]) {
      const own = [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || e.tagName === 'TEXTAREA';
      if (!own || !e.offsetHeight || e.closest(':disabled')) continue;
      const a = lum(rgb(getComputedStyle(e).color)), b = lum(back(e));
      rows.push([(e.textContent || e.placeholder).trim().slice(0, 24), +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(1)]);
    }
    return { back: lum(back(box)), low: rows.filter(x => x[1] < 4.5), n: rows.length };
  }, sel);
  return { ...out, ok: out.back < 0.05 && out.n > 0 && !out.low.length };
};
const lightAgain = page => page.evaluate(() => { delete document.documentElement.dataset.themeV78; });
const shot = async (page, name, sel) => { if (!SHOTS) return; const el = sel ? page.locator(sel).first() : null; if (el && await el.count()) { await el.scrollIntoViewIfNeeded().catch(() => {}); await S.settle(page, 1500, 100); } await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
/* AUD-064: один и тот же снимок у двух продавцов. Сам файл кладём в хранилище стенда напрямую (проверка фото v147 на стенде
   не подключена), отпечаток считает браузер тем же кодом, что вызывается после загрузки (gimmiMarketV156.hashPhoto). */
const uploadPhoto = (page, file, owner) => { admin(`insert into storage.objects (id, bucket_id, name, owner) values (gen_random_uuid(), 'hochu-offer-images', ${q(file)}, ${q(owner)}) on conflict do nothing`); return page.evaluate(async p => {
  const c = document.createElement('canvas'); c.width = 320; c.height = 240; const x = c.getContext('2d');
  for (let i = 0; i < 320; i += 8) for (let j = 0; j < 240; j += 8) { const v = Math.round(128 + 100 * Math.sin(i / 23) * Math.cos(j / 31)); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, j, 8, 8); }
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const m = await gimmiV156.market();
  await m.hashPhoto(p, new File([blob], 'photo.png', { type: 'image/png' }));
  return 'ok';
}, file); };
const hashed = path => one(`select count(*) from gimmi_v156_private.photo_hashes where path = ${q(path)}`) === '1';
/* Ошибки стенда по своим RPC (чужие давние ошибки стенда не относятся к этой версии). */
const ownErr = st => st.errors.filter(e => /_v156/.test(e));
const errsOf = o => [...o.st.pageErrors, ...o.consoleErrors];

async function userScreens(browser, size) {
  const tag = size.tag, n = Date.now() % 1e7, d = seed(n);
  console.log(`\n=== ${tag.toUpperCase()} · ПОЛЬЗОВАТЕЛИ ===`);
  calm();
  /* ---------- покупатель ---------- */
  d.buyer.created_at = new Date(one(`select created_at from auth.users where id = ${q(d.buyer.id)}`)).toISOString();
  const priorVisit = { s: 'telegram', m: 'post', c: 'zima', r: null, at: new Date(Date.parse(d.buyer.created_at) - 1000).toISOString(), sent: 0 };
  const b = await open(browser, d.buyer, size, { suffix: '?utm_source=telegram&utm_medium=post&utm_campaign=zima', priorVisit }), p = b.page;
  const first = await p.evaluate(() => JSON.parse(localStorage.getItem('gimmi_first_visit_v156') || 'null'));
  check(tag, 'метки первого визита сохранены на устройстве', first && first.s === 'telegram' && first.m === 'post' && first.c === 'zima', first);
  check(tag, 'адрес страницы без личных данных (метки только читаются)', !/phone|email|uid/i.test(p.url()));
  /* Аудит 116, п. 686: опрос — строка в «Моих делах», а не окно; на главной и поверх окон его нет. */
  await p.waitForFunction(() => window.gimmiMarketV156 && performance.now() > 9000, null, { timeout: 20000 }).catch(() => {});
  check(tag, 'на главной оценки ГИММИ нет', !(await p.locator('.v156-nps').count()));
  await p.evaluate(() => navigate('activity'));
  const npsShown = await p.waitForSelector('.v156-nps', { timeout: 15000 }).then(() => true).catch(() => false);
  check(tag, 'после сделки в «Моих делах» — строка с «Оценить», без шкалы', npsShown && await p.locator('.v156-nps [data-nps-open]').isVisible() && !(await p.locator('[data-nps-score]').count()));
  check(tag, 'источник визита передан на сервер после входа', one(`select coalesce(source, '') || '|' || coalesce(campaign, '') from gimmi_v156_private.user_sources where user_id = ${q(d.buyer.id)}`) === 'telegram|zima');
  check(tag, 'визит учтён в агрегатах', Number(one(`select coalesce(sum(n), 0) from gimmi_v156_private.visits where source = 'telegram' and campaign = 'zima'`)) >= 1);
  if (npsShown) {
    await p.click('.v156-nps [data-nps-open]');
    check(tag, '«Оценить» раскрывает шкалу 0–10', await p.locator('.v156-nps [data-nps-score]').count() === 11);
    check(tag, 'карточка оценки помещается в экран', await noScroll(p) && await p.evaluate(() => { const r = document.querySelector('.v156-nps').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; }));
    await shot(p, `${size.key}-nps`);
    check(tag, '«Отправить» недоступна до выбора оценки', await p.locator('.v156-nps [data-nps-send]').isDisabled());
    await p.click('.v156-nps [data-nps-score="7"]');
    const npsDark = await darkRead(p, '.v156-nps');
    check(tag, 'опрос в тёмной теме: фон тёмный, все надписи и выбранная оценка читаются', npsDark.ok, npsDark);
    await shot(p, `${size.key}-nps-dark`); await lightAgain(p);
    if (size.desktop) {
      await p.click('.v156-nps [data-nps-later]'); await S.settle(p, 900);
      check(tag, '«Не сейчас» закрывает и записывает отказ', !(await p.locator('.v156-nps').count()) && one(`select coalesce(score::text, 'null') from gimmi_v156_private.nps where user_id = ${q(d.buyer.id)}`) === 'null');
    } else {
      await p.click('.v156-nps [data-nps-score="9"]');
      await p.fill('.v156-nps [data-nps-text]', 'Добавьте фильтр по району');
      await p.click('.v156-nps [data-nps-send]'); await S.settle(p, 900);
      check(tag, 'оценка 9 и комментарий сохранены', !(await p.locator('.v156-nps').count()) && one(`select score || '|' || comment from gimmi_v156_private.nps where user_id = ${q(d.buyer.id)}`) === '9|Добавьте фильтр по району');
    }
  }
  /* Причина выбора и значок времени ответа. */
  await openWish(p, d.chosen);
  const choice = '#modal [data-choice-v156]';
  check(tag, 'покупатель видит вопрос о причине выбора (5 вариантов)', await p.locator(`${choice} [data-choice-reason]`).count() === 5, await text(p, '#modal'));
  const chip = await text(p, `#modal [data-rt156="${d.s1.id}"]`);
  check(tag, 'у продавца с ≥5 ответами — «Обычно отвечает за ~2 ч»', chip.includes('Обычно отвечает за ~2 ч'), chip);
  check(tag, 'у продавца с <5 ответами значка нет', !(await p.locator(`#modal [data-rt156="${d.s2.id}"].v156-chip`).count()));
  check(tag, 'карточка желания без горизонтальной прокрутки', await noScroll(p));
  await shot(p, `${size.key}-choice`, choice);
  if (await p.locator(`${choice} [data-choice-reason="cheaper"]`).count()) {
    await p.click(`${choice} [data-choice-reason="cheaper"]`); await S.settle(p, 900);
    check(tag, 'причина «Дешевле» сохранена одним нажатием', one(`select reason from gimmi_v156_private.choice_reasons where request_id = ${q(d.chosen)}`) === 'cheaper');
    check(tag, 'после выбора показана причина', (await text(p, choice)).includes('Дешевле'));
  }
  /* Нет предложений 24 ч: три действия. */
  await openWish(p, d.empty);
  const box = '#modal [data-nudge-box-v156]';
  check(tag, 'блок «Нет предложений» с тремя действиями', (await text(p, box)).includes('Нет предложений') && await p.locator(`${box} [data-nudge-act]`).count() === 3, await text(p, '#modal'));
  const boxSize = await p.evaluate(sel => { const e = document.querySelector(sel); return { h: e.offsetHeight, low: [...e.querySelectorAll('button')].some(b => b.offsetHeight < 44) }; }, box);
  check(tag, 'блок компактный (не выше 140 px), кнопки не ниже 44 px', boxSize.h <= 140 && !boxSize.low, boxSize);
  await shot(p, `${size.key}-nudge`, box);
  const boxDark = await darkRead(p, box);
  check(tag, 'блок «Нет предложений» в тёмной теме читается', boxDark.ok, boxDark);
  await shot(p, `${size.key}-nudge-dark`, box); await lightAgain(p);
  if (await p.locator(`${box} [data-nudge-act="call"]`).count()) {
    await p.click(`${box} [data-nudge-act="call"]`); await S.settle(p, 1200);
    check(tag, '«Позвать продавцов» уведомляет подписчиков категории', Number(one(`select count(*) from public.notifications where recipient_id = ${q(d.sub.id)} and request_id = ${q(d.empty)}`)) === 1);
    check(tag, 'повторно позвать нельзя', await p.locator(`${box} [data-nudge-act="call"]`).isDisabled() && one(`select called_at is not null from gimmi_v156_private.nudges where request_id = ${q(d.empty)}`) === 't');
    await p.click(`${box} [data-nudge-act="budget"]`); await S.settle(p, 1200);
    check(tag, '«Поднять бюджет» открывает редактор желания', await p.locator('#modal form [name="budget"]').count() === 1);
  }
  /* Торги без ставок: условия менять нельзя — кнопок бюджета и города нет; строка о предложениях не висит на «Загружаем…». */
  const lot = one(`set session_replication_role = replica; insert into public.requests (buyer_id, title, description, category, city, budget, created_at, expires_at, status) values (${q(d.buyer.id)}, 'Лампа в торгах', 'Для дома', 'Электроника', 'Екатеринбург', 5000, now() - interval '3 days', now() + interval '10 days', 'open') returning id`).split('\n').pop();
  S.admin(`set session_replication_role = replica; insert into hochu_auction_private.auctions (request_id, buyer_id, ends_at, min_step) values (${q(lot)}, ${q(d.buyer.id)}, now() + interval '2 days', 100)`);
  await p.evaluate(async () => { closeModal(); await refreshAll(); }); await S.settle(p, 1200);
  await openWish(p, lot); await p.waitForSelector(box, { timeout: 15000 });
  await p.waitForFunction(id => auctionFeedSummaries.has(id), lot, { timeout: 15000 });
  await p.evaluate(() => closeModal()); await p.evaluate(() => wishActivityV32.clear());
  await openWish(p, lot); await p.waitForSelector(box, { timeout: 15000 });
  check(tag, 'в торгах блок без «Поднять бюджет» и «Расширить город»', await p.waitForFunction(sel => [...document.querySelectorAll(sel + ' [data-nudge-act]')].map(b => b.dataset.nudgeAct).join() === 'call', box, { timeout: 8000 }).then(() => true, () => false), await text(p, box));
  check(tag, 'торги без ставок: «Загружаем сведения о предложениях…» не остаётся', await p.waitForFunction(id => wishActivityV32.has(id) && !document.querySelector('#modal').innerText.includes('Загружаем сведения'), lot, { timeout: 8000 }).then(() => true, () => false), await text(p, '#modal'));
  const markup = await p.evaluate(w => notificationActionMarkup({ id: 'n1', title: 'Пока нет предложений', request_id: w, offer_id: null }), d.empty);
  check(tag, 'уведомление «Пока нет предложений» с тремя действиями', (markup.match(/data-nudge-act=/g) || []).length === 3 && markup.includes('Открыть желание'));
  check(tag, 'нет ошибок страницы и консоли (покупатель)', !errsOf(b).length && !ownErr(b.st).length, [errsOf(b), ownErr(b.st)]);
  await b.st.ctx.close();

  /* ---------- невыбранный продавец ---------- */
  const o = await open(browser, d.s2, size), po = o.page;
  await openWish(po, d.chosen);
  await po.waitForSelector('#modal [data-choice-v156]', { timeout: 20000 }).catch(() => {});
  const res = await text(po, '#modal [data-choice-v156]');
  check(tag, 'невыбранный продавец видит обезличенный итог', res.includes('Покупатель выбрал другое предложение') && res.includes('дешевле'), res || await text(po, '#modal'));
  check(tag, 'итог без имени и цены конкурента', !res.includes('8900') && !res.includes('8 900') && !res.includes('v156s'));
  await shot(po, `${size.key}-seller-result`, '#modal [data-choice-v156]');
  d.photoA = `${d.s2.id}/${d.o2}/v156-a.png`;
  const upA = await uploadPhoto(po, d.photoA, d.s2.id); await S.settle(po, 2500);
  check(tag, 'фото предложения загружено, отпечаток сохранён', upA === 'ok' && hashed(d.photoA), upA);
  check(tag, 'нет ошибок (продавец)', !errsOf(o).length && !ownErr(o.st).length, [errsOf(o), ownErr(o.st)]);
  await o.st.ctx.close();

  /* ---------- продавец смотрит желание покупателя ---------- */
  const s = await open(browser, d.s1, size), ps = s.page;
  await openWish(ps, d.empty);
  await ps.waitForSelector('#modal [data-buyer-badges-v156]', { timeout: 20000 }).catch(() => {});
  const badges = await text(ps, '#modal [data-buyer-badges-v156]');
  check(tag, 'признаки покупателя: телефон подтверждён и 1 завершённая сделка', badges.includes('Телефон подтверждён') && badges.includes('1 завершённая сделка'), badges || await text(ps, '#modal'));
  check(tag, 'признаков «отвечает на сообщения» нет без переписки (только положительные)', !badges.includes('Отвечает на сообщения'));
  check(tag, 'карточка без горизонтальной прокрутки (продавец)', await noScroll(ps));
  await shot(ps, `${size.key}-badges`, '#modal [data-buyer-badges-v156]');
  check(tag, 'давний аккаунт не получает источник нового визита', Number(one(`select count(*) from gimmi_v156_private.user_sources where user_id in (${q(d.s1.id)}, ${q(d.s2.id)})`)) === 0);
  d.photoB = `${d.s1.id}/${d.o1}/v156-b.png`;
  const upB = await uploadPhoto(ps, d.photoB, d.s1.id); await S.settle(ps, 2500);
  check(tag, 'то же фото у другого продавца помечено для модерации', upB === 'ok' && hashed(d.photoB)
    && one(`select count(*) from gimmi_v156_private.photo_flags where path = ${q(d.photoB)} and match_path = ${q(d.photoA)} and status = 'new'`) === '1', upB);
  check(tag, 'загрузка не заблокирована и продавцу пометка не показана', !(await text(ps, 'body')).includes('копи'));
  check(tag, 'нет ошибок (продавец 2)', !errsOf(s).length && !ownErr(s.st).length, [errsOf(s), ownErr(s.st)]);
  await s.st.ctx.close();
  return d;
}

async function control(browser, size, people, d) {
  const tag = size.tag + ' · CONTROL';
  console.log(`\n=== ${tag.toUpperCase()} ===`);
  const o = await open(browser, people.owner, size), p = o.page;
  await p.evaluate(() => navigate('admin'));
  await p.waitForSelector('#adminContent', { timeout: 15000 });
  await S.settle(p, 800);
  const tab = p.locator('#adminContent button', { hasText: 'Метрики и система' }).first();
  check(tag, 'у владельца есть вкладка «Метрики и система»', await tab.count() === 1);
  await S.adminTab(p, 'control156');
  await p.waitForSelector('#adminControlV156 [data-c156-pick]', { timeout: 15000 });
  // 157.9: + «Без предложений», «Продавцы», «Удержание» (CL2-ADM-02, ADM-05).
  check(tag, 'двенадцать разделов (158: «Рынок», AUDIT-110; 164.3.76: «Рост») и «Доход и затраты» только владельцу (164.3.13)', await p.evaluate(() => document.querySelectorAll('#adminControlV156 .c156-tabs [data-c156-tab]').length === (isOwner ? 13 : 12) && !!document.querySelector('#adminControlV156 [data-c156-tab=market]') && !!document.querySelector('#adminControlV156 [data-c156-tab=growth]') && !!document.querySelector('#adminControlV156 [data-c156-tab=money]') === !!isOwner));
  const wait = sel => p.waitForSelector(sel, { timeout: 12000 }).then(() => true).catch(() => false);
  // Новый аудит, п. 418: раздел выбирается в заголовке (на телефоне вкладок нет).
  const go = async k => { await p.selectOption('#adminControlV156 [data-c156-pick]', k); await p.waitForFunction(() => !document.querySelector('#adminControlV156 [data-c156-body] .loader'), null, { timeout: 12000 }).catch(() => {}); await S.settle(p, 1500, 100); };
  await go('funnel');
  check(tag, 'воронка: этапы и когорты', (await text(p, '#adminControlV156')).includes('От желания до отзыва') && (await text(p, '#adminControlV156')).includes('По неделям публикации желания'));
  check(tag, 'воронка без горизонтальной прокрутки', await noScroll(p));
  await shot(p, `${size.key}-control-funnel`);
  await go('sources');
  check(tag, 'источники: telegram в таблице', (await text(p, '#adminControlV156 table')).includes('telegram'));
  await go('nps');
  const npsText = await text(p, '#adminControlV156');
  check(tag, 'оценки: индекс и комментарий без автора', npsText.includes('Индекс NPS') && npsText.includes('Добавьте фильтр по району') && !npsText.includes('v156b'), npsText.slice(0, 300));
  await go('photos');
  const flagId = one(`select id from gimmi_v156_private.photo_flags where path = ${q(d.photoB)}`);
  const flagCard = p.locator(`#adminControlV156 [data-c156-flag="${flagId}"]`);
  check(tag, 'совпадения фото: пара снимков и расстояние', await flagCard.count() === 1 && /Отличие: \d+ из 64/.test(await flagCard.innerText()) && await flagCard.locator('img').count() === 2);
  await shot(p, `${size.key}-control-photos`, `#adminControlV156 [data-c156-flag="${flagId}"]`);
  if (await flagCard.count()) {
    await flagCard.locator('[data-c156-act="review"][data-status="ok"]').click(); await S.settle(p, 900);
    check(tag, '«Не копия» сохраняет решение и пишет журнал модерации', one(`select status || '|' || (reviewed_by = ${q(people.owner.id)}) from gimmi_v156_private.photo_flags where id = ${flagId}`) === 'ok|true'
      && Number(one(`select count(*) from public.hochu_admin_audit_v16 where action = 'photo_copy_review_v156' and admin_id = ${q(people.owner.id)}`)) >= 1);
  }
  // Новый аудит, п. 526: в «Здоровье» строка на каждую серверную функцию — последний успех или причина отказа.
  admin(`update gimmi_ops_v151.call_health set fails = 3, last_code = 403, last_why = 'код 403', last_fail_at = now() where fn = 'gimi-push-v67';
       update gimmi_ops_v151.call_health set fails = 0, last_ok_at = now() where fn = 'hochu-delete-account-v31';
       delete from hochu_deletion_private.jobs;
       insert into hochu_deletion_private.jobs (token_hash, stage, fails, last_error, created_at) values ('t1', 'files', 7, 'storage_503', now() - interval '3 hours'), ('t2', 'prepare', 0, null, now())`);
  await go('health');
  const h = await text(p, '#adminControlV156');
  const fnRow = fn => p.locator(`#adminControlV156 [data-c164-fn="${fn}"]`);
  check(tag, 'здоровье: сломанная функция названа, видна причина', /Уведомления на устройства\s*не отвечает: код 403 · подряд 3/.test(await fnRow('gimi-push-v67').innerText()) && await fnRow('gimi-push-v67').locator('.c156-chip.err').count() === 1);
  // Новый аудит, п. 537: очередь удаления аккаунтов — сколько ждёт, сколько с ошибкой и причина.
  check(tag, 'здоровье: «Удаление аккаунтов: в очереди 2, с ошибкой 1» и причина', /Удаление аккаунтов: в очереди 2, с ошибкой 1\s*причина storage_503 · самая старая с /.test(await p.locator('#adminControlV156 [data-c164-deletion]').innerText().catch(() => '')));
  check(tag, 'здоровье: работающая функция без пометки ошибки, без вызовов — «ещё не было»', /Удаление аккаунтов\s*работает/.test(await fnRow('hochu-delete-account-v31').innerText())
    && await fnRow('hochu-delete-account-v31').locator('.c156-chip.err').count() === 0 && /Проверка фото\s*вызовов ещё не было/.test(await fnRow('gimi-photo-auth-v147').innerText()));
  check(tag, 'здоровье: лимиты с пометкой о бесплатном тарифе', h.includes('Лимиты бесплатного тарифа, проверь свой тариф') && h.includes('База данных') && h.includes('10 крупнейших таблиц'));
  check(tag, 'здоровье: задания по расписанию и ошибки приложения', h.includes('Задания по расписанию') && h.includes('Ошибки в приложении'));
  // Новый аудит, п. 524: владелец видит не только «совпало / не совпало», но и что именно показало пробное восстановление.
  check(tag, 'резервные копии: итог пробного восстановления с пояснением', h.includes('Пробное восстановление') && h.includes('НЕ совпало') && h.includes(RESTORE_NOTE), h.slice(h.indexOf('Резервные копии'), h.indexOf('Резервные копии') + 500));
  check(tag, 'здоровье без горизонтальной прокрутки', await noScroll(p));
  await shot(p, `${size.key}-control-health`);
  await go('flags');
  // Каждая функция проверяется по имени: новые переключатели не ломают число строк, а юридическая блокировка не исчезает.
  const legal = ['moderate_items','seller_pro_sale','match_feed','match_meaning','messenger_notify','photo_draft','outside_reviews','other_recipient','shop_handoff'];
  const keys = where => one(`select coalesce(string_agg(key, ',' order by key), '') from gimmi_v156_private.flags where ${where}`).split(',').filter(Boolean);
  const buttons = keys('not needs_edition'), blocked = keys('needs_edition and not enabled');
  const actual = await p.evaluate(() => ({
    buttons: [...document.querySelectorAll('#adminControlV156 [data-c156-act="flag"]')].map(e=>e.dataset.id).sort(),
    blocked: [...document.querySelectorAll('#adminControlV156 article.c156-user')].filter(e=>[...e.querySelectorAll('.c156-note')].some(n=>n.textContent.includes('Включить можно после новой редакции документов'))).map(e=>e.querySelector('p.small.muted')?.textContent.split(' · ')[0]).sort()
  }));
  check(tag, `переключатели: ${buttons.length} доступны, ${blocked.length} ждут документов; все ключи совпадают`,
    buttons.length >= 10 && ['decision_day','purchase_plan'].every(k=>buttons.includes(k)) && legal.every(k=>blocked.includes(k)) &&
    JSON.stringify(actual.buttons) === JSON.stringify(buttons) && JSON.stringify(actual.blocked) === JSON.stringify(blocked), {actual,buttons,blocked});
  check(tag, 'защита входа команды: сводка и «Выйти на всех устройствах»', (await text(p, '#adminControlV156')).includes('Защита входа команды') && await p.locator('#adminControlV156 [data-c156-act="signout-all"]').count() === 1);
  const flagBtn = p.locator('#adminControlV156 [data-c156-act="flag"][data-id="buyer_badges"]');
  await flagBtn.click();
  // ADM-004: вопрос называет функцию и последствия.
  check(tag, 'вопрос перед выключением называет функцию', /Выключить «Признаки надёжного покупателя»\?/.test(await p.locator('dialog.g-ask[open]').innerText()));
  await p.locator('dialog.g-ask[open] button[value="ok"]').click();
  await p.waitForFunction(() => document.querySelector('#adminControlV156 [data-c156-act="flag"][data-id="buyer_badges"]')?.dataset.on === '0', null, { timeout: 8000 }).catch(() => {});
  check(tag, '«Выключить» выключает функцию и пишет журнал', one(`select enabled from gimmi_v156_private.flags where key = 'buyer_badges'`) === 'f'
    && Number(one(`select count(*) from gimmi_v156_private.flag_log where key = 'buyer_badges' and actor = ${q(people.owner.id)}`)) >= 1);
  const pub = await p.evaluate(async () => (await db.rpc('gimmi_flags_v156')).data);
  check(tag, 'публичный список — только включённые ключи', Array.isArray(pub) && !pub.includes('buyer_badges') && pub.includes('choice_reason'), pub);
  await p.locator('#adminControlV156 [data-c156-act="flag"][data-id="buyer_badges"]').click();
  await p.locator('dialog.g-ask[open] button[value="ok"]').click();
  await p.waitForFunction(() => document.querySelector('#adminControlV156 [data-c156-act="flag"][data-id="buyer_badges"]')?.dataset.on === '1', null, { timeout: 8000 }).catch(() => {});
  check(tag, '«Включить» возвращает функцию', one(`select enabled from gimmi_v156_private.flags where key = 'buyer_badges'`) === 't');
  check(tag, 'журнал изменений и прежние настройки (просмотр)', (await text(p, '#adminControlV156')).includes('Журнал изменений') && (await text(p, '#adminControlV156')).includes('Другие настройки (только просмотр)'));
  await shot(p, `${size.key}-control-flags`);
  await go('users');
  await wait('#adminControlV156 [data-c156-users] [data-c156-user], #adminControlV156 [data-c156-users] .empty');
  await p.fill('#adminControlV156 [data-c156-form] [name=q]', 'Тест ' + d.buyer.name);
  await p.click('#adminControlV156 [data-c156-form] button[type=submit]');
  await p.waitForFunction(id => !!document.querySelector(`#adminControlV156 [data-c156-user="${id}"]`), d.buyer.id, { timeout: 10000 }).catch(() => {});
  const found = p.locator(`#adminControlV156 [data-c156-user="${d.buyer.id}"]`);
  check(tag, 'серверный поиск по имени находит пользователя', await found.count() === 1 && await p.locator('#adminControlV156 [data-c156-user]').count() === 1);
  check(tag, 'телефон показан частично', /•••/.test(await found.innerText()) && !(await found.innerText()).includes('+7999000'));
  const before = Number(one(`select count(*) from gimmi_v156_private.card_views where target_id = ${q(d.buyer.id)} and admin_id = ${q(people.owner.id)}`));
  await found.locator('[data-c156-act="card"]').click();
  await p.waitForFunction(id => (document.querySelector(`#adminControlV156 [data-c156-user="${id}"] [data-c156-card]`)?.innerText || '').includes('Желаний'), d.buyer.id, { timeout: 10000 }).catch(() => {});
  const card = await found.innerText();
  check(tag, 'карточка: желания, предложения, сделки, жалобы, блокировки', ['Желания', 'Предложения', 'Сделки', 'Жалобы', 'Блокировки'].every(x => card.includes(x)), card.slice(0, 400));
  check(tag, 'просмотр карточки записан в журнал (кто, кого)', Number(one(`select count(*) from gimmi_v156_private.card_views where target_id = ${q(d.buyer.id)} and admin_id = ${q(people.owner.id)}`)) === before + 1);
  // 962: открыть чужую сделку через обычное окно основания, затем увидеть одну строку обоих участников.
  const reason = 'Проверка основания просмотра сделки ' + d.buyer.name + ' ' + size.key;
  await p.evaluate(id => { void growthRpc('deal_context',{deal_id:id}).then(() => {window.__a66viewDone = true}).catch(() => {window.__a66viewDone = false}); }, d.deal);
  await p.locator('dialog.g-ask[open] input').fill(reason);
  await p.locator('dialog.g-ask[open] button[value="ok"]').click();
  await p.waitForFunction(() => window.__a66viewDone === true);
  await p.click('#adminControlV156 [data-c156-act="views"]');
  await p.waitForFunction(() => (document.querySelector('#adminControlV156 [data-c156-users]')?.innerText || '').includes('Журнал просмотров'), null, { timeout: 8000 }).catch(() => {});
  check(tag, 'журнал просмотров показывает запись', (await text(p, '#adminControlV156 [data-c156-users]')).includes('Тест ' + d.buyer.name));
  const viewRow = p.locator('#adminControlV156 .c156-views tbody tr', { hasText: reason });
  check(tag, '962: один просмотр сделки, оба участника, причина и выравнивание столбцов', await viewRow.count() === 1 && (await viewRow.innerText()).includes('Сделка') && (await viewRow.innerText()).includes('Тест ' + d.buyer.name) && (await viewRow.innerText()).includes('Тест ' + d.s1.name) && (await viewRow.evaluate(row => {
    const table = row.closest('table'), wrap = table.closest('.c156-wrap');
    if (innerWidth <= 640) return wrap.scrollWidth <= wrap.clientWidth + 1 && row.cells[2].dataset.th === 'Что' && row.cells[4].dataset.th === 'Причина';
    return [...table.querySelectorAll('th'), ...row.cells].every(n => getComputedStyle(n).textAlign === 'left');
  })));
  check(tag, 'раздел пользователей без горизонтальной прокрутки', await noScroll(p));
  await shot(p, `${size.key}-control-users`);
  /* Панель владельца: список пользователей — серверный поиск, без загрузки 500 человек. */
  await p.evaluate(() => navigate('owner'));
  const mounted = await p.waitForSelector('#ownerUsersList [data-c156-users]', { timeout: 15000 }).then(() => true).catch(() => false);
  check(tag, 'панель владельца: поиск пользователей на сервере', mounted);
  check(tag, 'панель владельца не загружает список 500 пользователей', !o.st.log.includes('RPC hochu_owner_users_v12'));
  check(tag, 'хаб CONTROL: карточка «Метрики и система»', (await text(p, '#owner')).includes('Метрики и система') || (await p.locator('button', { hasText: 'Здоровье системы' }).count()) > 0);
  check(tag, 'нет ошибок страницы и консоли (владелец)', !errsOf(o).length && !ownErr(o.st).length, [errsOf(o), ownErr(o.st)]);
  await o.st.ctx.close();

  /* ---------- модератор ---------- */
  const a = await open(browser, people.moder, size), pa = a.page;
  await pa.evaluate(() => { sessionStorage.setItem('gimmi_control_v156', 'flags'); adminSection = 'control156'; navigate('admin'); });
  const ok = await pa.waitForSelector('#adminControlV156 [data-c156-pick]', { timeout: 15000 }).then(() => true).catch(() => false);
  await pa.waitForFunction(() => !document.querySelector('#adminControlV156 [data-c156-body] .loader'), null, { timeout: 12000 }).catch(() => {});
  check(tag, 'модератор видит «Метрики и система»', ok);
  check(tag, 'модератор не может менять переключатели', await pa.locator('#adminControlV156 [data-c156-act="flag"]').count() === 0 && (await text(pa, '#adminControlV156')).includes('только владелец'));
  const set = await pa.evaluate(async () => { const r = await db.rpc('gimmi_flags_admin_v156', { p_action: 'set', p_data: { key: 'buyer_badges', enabled: false } }); return r.error ? r.error.code : 'изменено'; });
  check(tag, 'смена переключателя модератором отклоняется сервером', set === '42501', set);
  check(tag, 'нет ошибок страницы (модератор)', !errsOf(a).length, errsOf(a));
  await a.st.ctx.close();
}

async function plainUser(browser, people) {
  const tag = 'обычный пользователь';
  const u = await open(browser, people.plain, SIZES[0]), pu = u.page;
  await pu.evaluate(() => navigate('admin')); await S.settle(pu, 800);
  check(tag, 'вкладки CONTROL нет', !(await pu.locator('#adminControlV156').count()));
  const codes = await pu.evaluate(async () => {
    const out = [];
    for (const [fn, args] of [['gimmi_control', { p_action: 'health', p_data: {} }], ['gimmi_admin_users_v156', { p_action: 'search', p_data: { q: 'Тест' } }], ['gimmi_flags_admin_v156', { p_action: 'list', p_data: {} }], ['gimmi_control', { p_action: 'funnel', p_data: {} }]]) {
      const r = await db.rpc(fn, args); out.push(r.error ? r.error.code : 'данные');
    }
    return out;
  });
  check(tag, 'RPC CONTROL, поиска и переключателей отклоняются (42501)', codes.every(c => c === '42501'), codes);
  check(tag, 'код CONTROL не загружается', !(await pu.evaluate(() => [...document.scripts].some(s => /control-v156/.test(s.src)))));
  await u.st.ctx.close();
}

async function main() {
  const n = Date.now() % 1e7;
  const people = { owner: S.addUser('v156o' + n, { moderator: true }), moder: S.addUser('v156a' + n, { moderator: true }), plain: S.addUser('v156u' + n) };
  admin(`insert into public.hochu_owners (user_id) values (${q(people.owner.id)}) on conflict do nothing`);
  admin(`insert into gimmi_ops_v151.backups (kind, bytes, ok, note) values ('db', 5242880, true, null), ('restore_check', null, false, ${q(RESTORE_NOTE)})`);
  admin(`update gimmi_v156_private.flags set enabled = (key <> 'admin_mfa_required' and not needs_edition)`); // CL2-SEC-01: обязательный второй фактор не включаем
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    for (const size of SIZES) {
      const d = await userScreens(browser, size);
      await control(browser, size, people, d);
    }
    await plainUser(browser, people);
  } finally {
    await browser.close(); server.close();
    admin(`update gimmi_v156_private.flags set enabled = (key <> 'admin_mfa_required' and not needs_edition)`); // CL2-SEC-01: обязательный второй фактор не включаем
    admin(`delete from public.hochu_owners where user_id = ${q(people.owner.id)}; delete from public.hochu_admins where user_id in (${q(people.owner.id)}, ${q(people.moder.id)})`);
  }
  console.log(`\nИтого: ${passed} ok, ${failed} ошибок`);
  process.exitCode = failed ? 1 : 0;
}
main().catch(e => { console.error(e); process.exit(1); });
