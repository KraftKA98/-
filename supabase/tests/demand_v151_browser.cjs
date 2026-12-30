// ГИММИ 151 в браузере: CL-042 «желание голосом» и CL-018 «Мои покупки». Изолированный стенд (stand.cjs), синтетические данные.
// Распознавание речи эмулируется: window.SpeechRecognition подменяется фейком, который «произносит» заданную фразу.
// Запуск: STAND_DB=gimi_demand node supabase/tests/demand_v151_browser.cjs [папка для скриншотов]
//   SIZES=m,d (m — телефон 390, d — компьютер 1280), THEMES=light,dark
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PORT = Number(process.env.PORT || 8706), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
const SIZES = (process.env.SIZES || 'm,d').split(','), THEMES = (process.env.THEMES || 'light,dark').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0, tag = '';
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + tag + ' · ' + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600))); };
const one = sql => admin(sql);
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} };
const PHRASE = 'Хочу купить чёрный iPhone 15 Pro на 256 гигабайт до 70 тысяч рублей в Екатеринбурге';
const TERMS = 'Условия предложения:\nПолучение товара: Самовывоз\nГарантия: Продавца\nГарантия, месяцев: 12\n\nНовый, с чеком';

// Хранилище на стенде: как в Supabase, вошедший работает с storage.objects через RLS.
admin(`grant usage on schema storage to authenticated, anon; grant select, insert, update, delete on storage.objects to authenticated; grant select on storage.objects to anon; alter table storage.objects alter column id set default gen_random_uuid()`);
// Сохранённые поиски: на рабочем проекте вошедшему выданы права на столбцы (insert/select/update enabled); на стенде их нет — повторяем как на рабочем.
admin(`grant insert (brand, brand_keys, categories, category, city, enabled, max_budget, min_budget, model, model_keys, name, query, query_keys, user_id) on public.saved_searches to authenticated; grant select on public.saved_searches to authenticated`);

/* ---------- Синтетические данные ---------- */
const seedWish = (who, title, f = {}) => { calm(); const d = { title, description: '', category: 'Телефоны и аксессуары', city: 'Екатеринбург', budget: 90000, ...f }, c = Object.keys(d); return S.runAs(who, `insert into public.requests (buyer_id, ${c.join(', ')}) values (${q(who.id)}, ${c.map(k => q(d[k])).join(', ')}) returning id`).trim(); };
const seedOffer = (who, wish, price, text = TERMS) => { calm(); return S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(who.id)}, ${price}, ${q(text)}) returning id`).trim(); };
const stepAs = (who, deal, step) => S.rpc(who, 'hochu_workspace_v25', { p_action: 'deal_step', p_data: { deal_id: deal, step, revision: Number(one(`select revision from hochu_workspace_private.flow where deal_id = ${q(deal)}`)) } });
function makeDeal(buyer, seller, wish, offer, price, text, complete) {
  S.rpc(buyer, 'stand_select_offer', { p_offer_id: offer, p_expected_price: price, p_expected_description: text });
  const deal = one(`select id from public.deals where request_id = ${q(wish)}`); if (!deal) throw Error('сделка не создана');
  if (complete) { stepAs(buyer, deal, 'agree'); stepAs(seller, deal, 'agree'); stepAs(seller, deal, 'ready'); stepAs(buyer, deal, 'received'); stepAs(buyer, deal, 'complete'); }
  return deal;
}
const B = S.addUser('buyer151'), SE = S.addUser('seller151'), S2 = S.addUser('seller151b'), S3 = S.addUser('seller151c'), X = S.addUser('stranger151'), N = S.addUser('newbie151'), V = S.addUser('voice151');
// ГИММИ 156 (AUD-063): после завершённой сделки всплывает вопрос «Порекомендуете ГИММИ другу?» (его проверяет market_v156_browser).
// Здесь проверяется «Мои покупки»: считаем, что участники уже ответили, чтобы карточка оценки не перекрывала кнопки.
admin(`do $nps$ begin if to_regclass('gimmi_v156_private.nps') is not null then
  insert into gimmi_v156_private.nps (user_id, role, score, answered_at) select u.id, 'buyer', 9, now() from auth.users u where u.id in (${[B, SE, S2, S3, X, N, V].map(u => q(u.id)).join(', ')}); end if; end $nps$`);
// 1) iPhone: три предложения, выбрано самое дешёвое — экономия подтверждена медианой двух других
const w1 = seedWish(B, 'iPhone 15 Pro 256 ГБ, чёрный'), o1 = seedOffer(SE, w1, 70000); seedOffer(S2, w1, 80000, 'Новый'); seedOffer(S3, w1, 90000, 'Новый');
const d1 = makeDeal(B, SE, w1, o1, 70000, TERMS, true);
// 2) Диван: одно предложение — экономия не показывается
const w2 = seedWish(B, 'Диван в гостиную', { category: 'Диваны и кресла', budget: 40000 }), o2 = seedOffer(SE, w2, 35000, 'Диван, гарантия 2 года');
const d2 = makeDeal(B, SE, w2, o2, 35000, 'Диван, гарантия 2 года', true);
// 3) Велосипед: сделка в процессе
const w3 = seedWish(B, 'Велосипед для города', { category: 'Велосипеды', budget: 30000 }), o3 = seedOffer(SE, w3, 28000, 'Велосипед');
const d3 = makeDeal(B, SE, w3, o3, 28000, 'Велосипед', false);
// Открытое желание другого покупателя на такой же товар — для «Продать»
const wx = seedWish(X, 'Куплю iPhone 15 Pro 128 ГБ', { budget: 60000 });
one(`update public.deals set completed_at = now() - interval '40 days' where id = ${q(d2)}`);
check('стенд: две завершённые сделки и одна в процессе', one(`select count(*) filter (where status = 'completed') || '/' || count(*) from public.deals where buyer_id = ${q(B.id)}`) === '2/3');

/* ---------- Браузер ---------- */
function fakeSpeech() {
  window.__sr = { phrases: [], error: null, starts: 0 };
  class FakeSR {
    start() {
      window.__sr.starts++;
      const me = this, ph = window.__sr.phrases.shift() || '', err = window.__sr.error; window.__sr.error = null;
      setTimeout(() => {
        me.onstart?.(); me.onaudiostart?.();
        if (err) { me.onerror?.({ error: err }); me.onend?.(); return; }
        me.onspeechstart?.();
        const mk = (t, fin) => { const r = [{ transcript: t, confidence: 0.9 }]; r.isFinal = fin; return r; };
        const half = ph.split(' ').slice(0, Math.ceil(ph.split(' ').length / 2)).join(' ');
        setTimeout(() => me.onresult?.({ resultIndex: 0, results: [mk(half, false)] }), 60);
        setTimeout(() => me.onresult?.({ resultIndex: 0, results: [mk(ph, true)] }), 140);
        setTimeout(() => { me.onspeechend?.(); me.onend?.(); }, 240);
      }, 30);
    }
    stop() {} abort() { this.onerror?.({ error: 'aborted' }); this.onend?.(); }
  }
  window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR;
  // Компьютер: «микрофон» — синтетический сигнал, чтобы проверить индикатор громкости через AnalyserNode.
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { const c = new AudioContext(), o = c.createOscillator(), d = c.createMediaStreamDestination(); o.connect(d); o.start(); return d.stream; };
}
const noScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.body.scrollWidth <= window.innerWidth + 1);
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${tag.replace(/\s+/g, '-')}-${name}.png`) }); };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function open(browser, who, size, theme, extra) {
  const st = await S.openBrowser(browser, { desktop: size === 'd', origin: ORIGIN, startAs: who, context: size === 'd' ? { viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1 } : { deviceScaleFactor: SHOTS ? 2 : 1 } });
  await st.ctx.addInitScript(fakeSpeech);
  if (extra) await st.ctx.addInitScript(extra);
  await st.ctx.addInitScript(t => { try { localStorage.setItem('gimi-theme-v78', t); } catch {} }, theme);
  // Подписанные ссылки: как Storage API — только если вошедший видит объект по RLS.
  await st.ctx.route(/\/storage\/v1\/object\/sign\//, async route => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.split('/object/sign/')[1] || '').replace(/^gimmi-docs-v151\//, '');
    if (!/gimmi-docs-v151/.test(route.request().url())) return route.fallback();
    const n = Number(S.runAs(st.who, `select count(*) from storage.objects where bucket_id = 'gimmi-docs-v151' and name = ${q(name)}`));
    st.signs = (st.signs || []).concat([{ name, ok: n === 1 }]);
    if (n !== 1) return route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ statusCode: '404', error: 'not_found', message: 'Object not found' }) });
    return route.fallback();
  });
  st.consoleErrors = [];
  st.ctx.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR/.test(m.text())) st.consoleErrors.push(m.text().slice(0, 200)); });
  const page = await st.open();
  await page.waitForFunction(() => typeof user !== 'undefined' && (!!user || true), null, { timeout: 15000 }).catch(() => {});
  await S.settle(page, 600);
  return { st, page };
}
const closeAll = page => page.evaluate(() => { window.closeWishVoiceV151?.(); if (document.querySelector('.overlay.show')) closeModal(); });
const say = (page, phrase, error) => page.evaluate(([p, e]) => { window.__sr.phrases.push(p); window.__sr.error = e || null; }, [phrase, error]);
const chips = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.wv-chip-v151')].map(c => [c.querySelector('small').textContent.trim(), c.querySelector('b').textContent.replace(/\s+/g, ' ').trim()])));

async function voiceFlow(browser, size, theme) {
  calm(); one(`delete from public.requests where buyer_id = ${q(V.id)}`);
  const { st, page } = await open(browser, V, size, theme);
  // 1. Главная: кнопка микрофона в строке «Хочу»
  check('на главной есть кнопка микрофона рядом с «Хочу»', await page.locator('#wishBarV64 [data-wv-bar]').count() === 1);
  await say(page, PHRASE);
  await page.click('#wishBarV64 [data-wv-bar]'); await page.waitForSelector('.wv-chip-v151', { timeout: 15000 }).catch(() => null); await S.settle(page, 900);
  let c = await chips(page);
  check('мастер: «Я понял так» — название, категория, бюджет, город', c['Что'] === 'iPhone 15 Pro 256 ГБ, чёрный' && c['Категория'] === 'Телефоны и аксессуары' && c['Бюджет'] === 'до 70 000 ₽' && c['Город'] === 'Екатеринбург', c);
  check('при полном наборе данных вопросов нет', await page.locator('.wv-ask-v151').count() === 0);
  check('мастер без горизонтальной прокрутки', await noScroll(page));
  if (theme === 'light' || size === 'm') await shot(page, 'voice-summary');
  // Правка чипа
  await page.click('.wv-chip-v151[data-wv-edit="budget"]'); await page.fill('#wvEditV151', '65000'); await page.click('.wv-edit-v151 button[type=submit]'); await S.settle(page, 1500, 100);
  check('правка распознанного бюджета по нажатию на чип', (await chips(page))['Бюджет'] === 'до 65 000 ₽');
  await page.click('[data-wv-apply]'); await S.settle(page, 1500, 500);
  const form = await page.evaluate(() => { const f = document.querySelector('#modal form[data-on-submit*="createRequest"]'); if (!f) return null; const v = n => f.elements[n]?.value; return { title: v('title'), category: v('category'), budget: v('budget'), city: v('city'), storage: v('detail_storage'), model: v('detail_model'), brand: v('detail_brand'), specs: v('detail_specs'), note: !!f.querySelector('.wv-filled-v151') }; });
  check('форма желания заполнена из речи', form && form.title === 'iPhone 15 Pro 256 ГБ, чёрный' && form.category === 'Телефоны и аксессуары' && form.budget === '65000' && form.city === 'Екатеринбург', form);
  check('характеристики разложены по полям (память, модель, бренд, цвет)', form && form.storage === '256 ГБ' && form.model === 'iPhone 15 Pro' && /Apple/.test(form.brand || '') && /чёрный/.test(form.specs || ''), form);
  check('ничего не опубликовано до подтверждения', one(`select count(*) from public.requests where buyer_id = ${q(V.id)}`) === '0');
  if (theme === 'light') await shot(page, 'voice-form');
  // Обычная отправка формы → предпросмотр → подтверждение
  // Пошаговая форма: «Далее: условия» → «Проверить желание» → предпросмотр
  const FORM = '#modal form[data-on-submit*="createRequest"]';
  for (let i = 0; i < 3 && !await page.locator(`${FORM} [type=submit]`).isVisible(); i += 1) { const b = page.locator(`${FORM} .wizard-actions-v59 button[data-main-action-v51]:visible`).first(); if (!await b.count()) break; await b.scrollIntoViewIfNeeded(); await b.click(); await S.settle(page, 500); }
  const sub = page.locator(`${FORM} [type=submit]`).first(); await sub.scrollIntoViewIfNeeded(); await sub.click(); await S.settle(page, 1500);
  const preview = await page.locator('#wishPublishConfirmV42').count();
  check('после «Опубликовать» — предпросмотр с подтверждением, без публикации', preview === 1 && one(`select count(*) from public.requests where buyer_id = ${q(V.id)}`) === '0', { preview });
  if (preview) { const c = page.locator('#wishPublishConfirmV42'); await c.scrollIntoViewIfNeeded(); await c.click(); await S.settle(page, 3000); }
  check('публикация только после «Подтвердить и опубликовать»', one(`select count(*) from public.requests where buyer_id = ${q(V.id)} and title = 'iPhone 15 Pro 256 ГБ, чёрный' and budget = 65000 and city = 'Екатеринбург'`) === '1', st.errors.slice(-3));

  // 2. Нет бюджета → уточняющий вопрос; ответ голосом
  await closeAll(page); await S.settle(page, 1500, 100);
  await say(page, 'Нужен диван в Перми');
  await page.evaluate(() => window.openWishVoiceV151({ source: 'home' })); await S.settle(page, 800);
  check('без бюджета появляется вопрос «Какой бюджет?» с подсказками', await page.locator('.wv-ask-v151[data-ask="budget"] .wv-s-v151[data-wv-budget]').count() >= 3 && /Какой бюджет/.test(await page.locator('.wv-ask-q-v151').innerText()));
  await say(page, 'сорок тысяч');
  await page.click('[data-wv-say="budget"]'); await S.settle(page, 800);
  c = await chips(page);
  check('ответ голосом «сорок тысяч» → бюджет 40 000 ₽', c['Бюджет'] === 'до 40 000 ₽' && c['Город'] === 'Пермь', c);
  // 3. Без города → кнопка-подсказка
  await say(page, 'хочу велосипед до 20 тысяч');
  await page.click('[data-wv-again]'); await S.settle(page, 800);
  check('без города — вопрос «В каком городе?»', await page.locator('.wv-ask-v151[data-ask="city"]').count() === 1);
  await page.locator('.wv-ask-v151 [data-wv-city]').first().click(); await S.settle(page, 1500, 100);
  check('город выбран кнопкой-подсказкой', !!(await chips(page))['Город'] && await page.locator('.wv-ask-v151').count() === 0);
  // 4. Ошибка доступа к микрофону → текстовый ввод
  await say(page, '', 'not-allowed');
  await page.click('[data-wv-again]'); await S.settle(page, 600);
  check('нет доступа к микрофону — понятное сообщение', /Нет доступа к микрофону/.test(await page.locator('.wv-msg-v151').innerText().catch(() => '')));
  await page.click('[data-wv-text]'); await page.fill('#wvTextV151', 'нужна стиральная машина бош до 40 тысяч в Казани можно бу'); await page.click('.wv-textform-v151 button[type=submit]'); await S.settle(page, 1500, 100);
  c = await chips(page);
  check('резервный текстовый ввод разбирается так же', c['Категория'] === 'Стиральные машины' && c['Бюджет'] === 'до 40 000 ₽' && c['Город'] === 'Казань' && c['Состояние'] === 'Не имеет значения', c);
  // 5. Ошибка «ничего не слышно»
  await closeAll(page); await say(page, '', 'no-speech');
  await page.evaluate(() => window.openWishVoiceV151({ source: 'home' })); await S.settle(page, 600);
  check('«ничего не услышал» — предложить повтор', /Ничего не услышал/.test(await page.locator('.wv-msg-v151').innerText().catch(() => '')) && await page.locator('[data-wv-retry]').count() === 1);
  await page.keyboard.press('Escape'); await S.settle(page, 1500, 100);
  check('Esc закрывает мастер', await page.locator('#wishVoiceV151').count() === 0);
  // 6. Кнопка в форме желания
  await page.evaluate(() => openRequest()); await S.settle(page, 900);
  check('в форме желания есть «Заполнить голосом»', await page.locator('#modal [data-wv-form]').count() === 1);
  await say(page, 'ищу кроссовки найк 43 размера новые до 12000 в Самаре');
  await page.click('#modal [data-wv-form]'); await S.settle(page, 800); await page.click('[data-wv-apply]'); await S.settle(page, 800);
  const f2 = await page.evaluate(() => { const f = document.querySelector('#modal form[data-on-submit*="createRequest"]'); return f && { title: f.elements.title.value, category: f.elements.category.value, size: f.elements.detail_size?.value, cond: f.elements.detail_condition?.value, city: f.elements.city.value, budget: f.elements.budget.value }; });
  check('мастер заполняет уже открытую форму (размер, состояние)', f2 && f2.title === 'Кроссовки Nike' && f2.category === 'Обувь' && f2.size === '43' && f2.cond === 'Новое' && f2.city === 'Самара' && f2.budget === '12000', f2);
  if (theme === 'light') await shot(page, 'voice-form-filled');
  // 7. Анимация уровня громкости (компьютер — AnalyserNode)
  await closeAll(page);
  if (size === 'd') {
    await page.evaluate(() => { window.__sr.phrases.push('хочу диван'); const R = window.SpeechRecognition; window.SpeechRecognition = window.webkitSpeechRecognition = class extends R { start() { window.__sr.starts++; setTimeout(() => { this.onaudiostart?.(); }, 20); } }; window.openWishVoiceV151({ source: 'home' }); });
    await S.settle(page, 900);
    const lvl = await page.evaluate(() => ({ metered: document.getElementById('wishVoiceV151')?.classList.contains('metered'), lvl: document.getElementById('wishVoiceV151')?.style.getPropertyValue('--lvl') }));
    check('живая волна: уровень громкости из AnalyserNode', lvl.metered && Number(lvl.lvl) > 0, lvl);
    await shot(page, 'voice-listen');
    await page.evaluate(() => window.closeWishVoiceV151());
  }
  check('нет ошибок страницы', !st.pageErrors.length && !st.consoleErrors.length, st.pageErrors.concat(st.consoleErrors).slice(0, 3));
  await st.ctx.close();
}

async function fallbackFlow(browser, size, theme) {
  // Браузер без Web Speech API
  const noSR = () => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true }); Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true }); };
  let { st, page } = await open(browser, V, size, theme, noSR);
  await page.click('#wishBarV64 [data-wv-bar]'); await page.waitForSelector('#wishVoiceV151 [data-wv-agree], #wvTextV151', { timeout: 15000 }).catch(() => null);
  const consent = await page.locator('#wishVoiceV151 [data-wv-agree]').count(), txt = await page.locator('#wishVoiceV151').innerText();
  check('без Web Speech — предложение локальной модели с предупреждением о 70 МБ', consent === 1 && /70 МБ/.test(txt));
  check('модель не скачивается без согласия', !st.log.some(x => /stt|onnx|huggingface/.test(x)));
  await page.click('#wishVoiceV151 [data-wv-text]'); await page.fill('#wvTextV151', PHRASE); await page.click('.wv-textform-v151 button[type=submit]'); await S.settle(page, 1500, 100);
  check('без Web Speech — текстовый ввод с тем же разбором', (await chips(page))['Город'] === 'Екатеринбург');
  await st.ctx.close();
  ({ st, page } = await open(browser, V, size, theme, () => { Object.defineProperty(window, 'SpeechRecognition', { value: undefined }); Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined }); Object.defineProperty(window, 'MediaRecorder', { value: undefined }); }));
  await page.click('#wishBarV64 [data-wv-bar]'); await page.waitForSelector('#wishVoiceV151 [data-wv-agree], #wvTextV151', { timeout: 15000 }).catch(() => null);
  check('без распознавания и записи — сразу «Напиши, что хочешь»', await page.locator('#wvTextV151').count() === 1);
  await st.ctx.close();
}

async function demandFlow(browser, size, theme) {
  const { st, page } = await open(browser, B, size, theme);
  // Вход из профиля
  await page.evaluate(() => navigate('profile')); await S.settle(page, 900);
  /* 154.2: в режиме «Покупатель» — плитка «Мои покупки» вверху профиля, повтор в сетке разделов скрыт; видна ровно одна кнопка */
  // 164.3.60 (п. 013): от 1280 px пункт «Мои покупки» — в боковом меню профиля (#workNav)
  const demandEntry = ':is(#profile .actions153 [data-work="demand"], #profile .profile-shortcuts [data-demand-open-v151], #workNav > [data-work="demand"]):visible';
  check('в профиле есть кнопка «Мои покупки» — ровно одна видимая', await page.locator(demandEntry).count() === 1);
  const menu = await page.evaluate(() => fullProfileMenuV36((l, a) => `<button data-on-click="${a}">${l}</button>`).includes('openDemandV151()'));
  check('пункт «Мои покупки» в группе «Покупки» меню профиля', menu);
  await page.locator(demandEntry).click(); await S.settle(page, 2200);
  check('маршрут #demand', await page.evaluate(() => location.hash === '#demand' && mode === 'demand'));
  const tiles = await page.evaluate(() => [...document.querySelectorAll('.dm-tile-v151')].map(t => t.querySelector('.dm-num-v151').textContent.replace(/\s/g, ' ')));
  check('сводка: потрачено 105 000 ₽, экономия 15 000 ₽, гарантии', tiles[0] === '105 000 ₽' && tiles[1] === '15 000 ₽' && Number(tiles[2]) >= 1, tiles);
  check('лента: три покупки-карточки', await page.locator('.dm-card-v151[data-dm-deal]').count() === 3);
  /* Аудит 116, п. 691: покупки — строками; гарантия, чеки и действия раскрываются по нажатию и остаются раскрытыми после записи */
  const rows = await page.evaluate(() => [...document.querySelectorAll('.dm-card-v151[data-dm-deal]')].map(d => ({ open: d.open, high: Math.round(d.getBoundingClientRect().height), text: d.querySelector('summary').innerText.replace(/\s+/g, ' '), art: !!d.querySelector('summary .g-line-pic svg') })));
  check('691: покупка — одна строка до 100 точек: рисунок, название, продавец, дата, цена и состояние', rows.every(x => !x.open && x.high >= 60 && x.high <= 100 && x.art && /₽/.test(x.text) && / · \d/.test(x.text)), rows);
  await shot(page, 'demand-rows');
  const card1 = `.dm-card-v151[data-dm-deal="${d1}"]`, card2 = `.dm-card-v151[data-dm-deal="${d2}"]`;
  for (const c of [card1, card2, `.dm-card-v151[data-dm-deal="${d3}"]`]) { await page.locator(c + '>summary').click(); await page.waitForSelector(c + '[open] [data-dm-deal-open]'); }
  const small = await page.evaluate(() => [...document.querySelectorAll('.dm-card-v151[open] :is(button,summary,.dm-file-v151,select)')].filter(b => b.getClientRects().length).map(b => [b.innerText.slice(0, 20), Math.round(b.offsetHeight), Math.round(b.offsetWidth)]).filter(x => x[1] < 44 || x[2] < 44));
  check('691: гарантия, чек и связь по сделке — за одно нажатие на строку; кнопки не меньше 44×44', !small.length && await page.locator(card1 + ' [data-dm-file]').count() === 1 && await page.locator(card1 + ' [data-dm-warranty]').count() === 1, small);
  check('экономия по iPhone подтверждена медианой', /Экономия 15 000 ₽/.test((await page.locator(card1).innerText()).replace(/\s/g, ' ')));
  check('по дивану экономия не показана и объяснено почему', /не с чем честно сравнить/.test(await page.locator(card2).innerText()) && !/Экономия \d/.test(await page.locator(card2).innerText()));
  check('гарантия из условий: 12 мес. с индикатором', /Гарантия · 12 мес\./.test(await page.locator(card1).innerText()) && await page.locator(`${card1} .dm-meter-v151`).count() === 1);
  check('расходы по месяцам и категориям', await page.locator('.dm-chart-v151 .dm-col-v151').count() === 12 && await page.locator('.dm-cats-v151 li').count() === 2);
  check('«Мои покупки» без горизонтальной прокрутки', await noScroll(page));
  await shot(page, 'demand');
  // Загрузка чека
  await page.locator(`${card1} [data-dm-file]`).setInputFiles({ name: 'Кассовый чек.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% test\n') });
  await S.settle(page, 2200);
  check('чек загружен и виден в карточке, строка осталась раскрытой', await page.locator(card1).evaluate(d => d.open) && /Кассовый чек/.test(await page.locator(card1).innerText()), st.errors.slice(-3));
  check('файл лежит по пути <сделка>/<uuid>.pdf', one(`select count(*) from storage.objects where bucket_id = 'gimmi-docs-v151' and name ~ '^${d1}/[0-9a-f-]{36}\\.pdf$'`) === '1');
  check('продавцу пришло уведомление о документе', one(`select count(*) from public.notifications where recipient_id = ${q(SE.id)} and title like 'Покупатель приложил%'`) !== '0');
  // Открыть документ — подписанная ссылка
  const popup = page.context().waitForEvent('page', { timeout: 5000 }).catch(() => null);
  await page.locator(`${card1} [data-dm-open]`).first().click(); const pg = await popup; await S.settle(page, 800);
  check('документ открывается по подписанной ссылке участнику', (st.signs || []).some(x => x.ok), st.signs);
  if (pg) await pg.close();
  // Гарантия вручную для сделки в процессе
  const card3 = `.dm-card-v151[data-dm-deal="${d3}"]`;
  await page.locator(`${card3} [data-dm-warranty]`).click(); await S.settle(page, 1500, 100);
  // Аудит 116, п. 691: срок, который скоро кончится, виден в свёрнутой строке
  const soonDay = await page.evaluate(() => { const d = new Date(Date.now() + 9 * 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); });
  await page.locator(`${card3} .dm-wform-v151 [name=ends]`).fill(soonDay); await page.locator(`${card3} .dm-wform-v151 button[type=submit]`).click(); await page.waitForSelector(`${card3} summary .is-you`).catch(() => null);
  check('691: гарантия кончается через девять дней — это видно в строке', /Гарантия: осталось (8|9|10) д/.test(await page.locator(`${card3}>summary`).innerText()), await page.locator(`${card3}>summary`).innerText());
  await page.locator(`${card3} [data-dm-warranty]`).click(); await S.settle(page, 1500, 100);
  await page.locator(`${card3} .dm-chips-v151 button`).nth(2).click(); await page.locator(`${card3} .dm-wform-v151 button[type=submit]`).click(); await S.settle(page, 1800);
  check('гарантия указана вручную', /указана тобой/.test(await page.locator(card3).innerText()));
  await shot(page, 'demand-card');
  // Повторить желание
  await page.locator(`${card2} [data-dm-repeat]`).click(); await S.settle(page, 1000);
  check('«Повторить желание» открывает форму с предзаполнением', await page.evaluate(() => { const f = document.querySelector('#modal form[data-on-submit*="createRequest"]'); return !!f && f.elements.title.value === 'Диван в гостиную' && f.elements.category.value === 'Диваны и кресла'; }));
  await closeAll(page); await S.settle(page, 1500, 100);
  // CL2-UX-12: «Купить снова у продавца» — форма повтора, после публикации продавцу прошлой сделки приходит уведомление
  check('кнопка «Купить снова у <продавец>» в завершённой сделке', /Купить снова у/.test(await page.locator(`${card2} [data-dm-rebuy]`).innerText().catch(() => '')));
  await page.locator(`${card2} [data-dm-rebuy]`).click();
  await page.waitForSelector('#modal form[data-on-submit*="createRequest"]', { timeout: 5000 }).catch(() => null);
  for (let i = 0; i < 5; i++) {
    const before = await page.evaluate(() => { const f = document.querySelector('#modal form[data-on-submit*="createRequest"]'); const s = (document.querySelector('#modal')?.innerText.match(/Шаг \d из \d/) || [''])[0]; f?.requestSubmit(); return s; });
    const moved = await page.waitForFunction(s => /Желание опубликовано/.test(document.body.innerText) || !document.querySelector('#modal form[data-on-submit*="createRequest"]') || (document.querySelector('#modal')?.innerText.match(/Шаг \d из \d/) || [''])[0] !== s, before, { timeout: 4000 }).then(() => true, () => false);
    if (!moved || !(await page.$('#modal form[data-on-submit*="createRequest"]'))) break;
  }
  const confirmV42 = page.locator('#wishPublishConfirmV42');
  if (await confirmV42.count()) { await confirmV42.scrollIntoViewIfNeeded().catch(() => {}); await confirmV42.dblclick({ delay: 30 }).catch(() => {}); }
  await page.waitForFunction(() => /Желание опубликовано/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => null);
  await page.waitForFunction(() => /получит уведомление первым/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => null);
  check('продавцу прошлой сделки пришло «Покупатель снова зовёт тебя»', one(`select count(*) from public.notifications where recipient_id = ${q(SE.id)} and title = 'Покупатель снова зовёт тебя' and request_id = (select id from public.requests where buyer_id = ${q(B.id)} and status = 'open' order by created_at desc limit 1)`) === '1', [one(`select count(*) from public.requests where buyer_id = ${q(B.id)} and status = 'open'`), await page.evaluate(() => [...document.querySelectorAll('.toast, [role=status], .field-error, .notice')].map(x => x.textContent.trim()).filter(Boolean).slice(-4)), st.errors.slice(-3)]);
  await closeAll(page);
  // Продать ранее купленное
  await page.locator(`${card1} [data-dm-sell]`).click(); await S.settle(page, 1500);
  check('«Продать»: показано открытое желание другого покупателя', /Куплю iPhone 15 Pro 128 ГБ/.test(await page.locator('#modal').innerText()));
  check('«Продать»: доски объявлений нет — есть «Предложить цену» и подписка', await page.locator('#modal [data-dm-offer]').count() >= 1 && await page.locator('#modal [data-dm-subscribe]').count() === 1);
  await page.locator('#modal .dm-subs-v151 summary').click(); await page.locator('#modal [data-dm-subscribe] button[type=submit]').click(); await S.settle(page, 1200);
  check('подписка на такие желания — сохранённый поиск', one(`select count(*) from public.saved_searches where user_id = ${q(B.id)} and query = 'iPhone 15 Pro'`) === '1', one(`select string_agg(query, '|') from public.saved_searches where user_id = ${q(B.id)}`) + ' ' + st.errors.slice(-2) + await page.locator('#modal').innerText().catch(() => ''));
  await page.locator('#modal [data-dm-saved]').count() && closeAll(page);
  await S.settle(page, 1500, 100);
  await page.evaluate(() => openDemandV151()); await S.settle(page, 1500);
  await page.locator('[data-dm-tab="fulfilled"]').click(); await S.settle(page, 1500, 100);
  check('вкладка «Исполненные желания»', await page.locator('#dmPanelV151 .dm-card-v151').count() === 2);
  check('нет ошибок страницы', !st.pageErrors.length && !st.consoleErrors.length, st.pageErrors.concat(st.consoleErrors).slice(0, 3));
  await st.ctx.close();
  one(`delete from public.saved_searches where user_id = ${q(B.id)}`);
}

async function sellerAndStranger(browser, size, theme) {
  // Продавец: документ для покупателя из окна сделки
  let { st, page } = await open(browser, SE, size, theme);
  await page.evaluate(async id => { await openDealFlow(id); document.querySelector('#dealFlowPanel [data-deal-row="docs"]').open = true; /* новый аудит, п. 460: чеки — в строке «Чеки и гарантия» */ }, d1); await S.settle(page, 3000);
  check('окно сделки продавца: раздел «Чеки и документы» с загрузкой', await page.locator('#dealFlowPanel [data-deal-docs-v151] [data-dm-file]').count() === 1);
  await page.locator('#dealFlowPanel [data-deal-docs-v151] [data-dm-kind]').selectOption('warranty');
  await page.locator('#dealFlowPanel [data-deal-docs-v151] [data-dm-file]').setInputFiles({ name: 'Гарантийный талон.png', mimeType: 'image/png', buffer: PNG_1X1 }); /* настоящая картинка: с п. 562 фото перед отправкой заново сохраняется в браузере */
  /* пересохранение снимка идёт без запросов к серверу, поэтому ждём саму запись о документе, а не тишину в сети */
  for (let i = 0; i < 80 && one(`select count(*) from gimmi_v151_demand.documents where deal_id = ${q(d1)} and kind = 'warranty'`) === '0'; i++) await new Promise(r => setTimeout(r, 100));
  await S.settle(page, 2200);
  check('продавец загрузил гарантийный талон для покупателя', /Гарантийный талон/.test(await page.locator('#dealFlowPanel').innerText()));
  check('продавец видит чек покупателя (участник сделки)', /Кассовый чек/.test(await page.locator('#dealFlowPanel').innerText()));
  check('окно сделки без горизонтальной прокрутки', await page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return document.documentElement.scrollWidth <= innerWidth + 1 && (!m || m.scrollWidth <= m.clientWidth + 1); }));
  await shot(page, 'deal-docs-seller');
  check('покупателю пришло уведомление о документе продавца', one(`select count(*) from public.notifications where recipient_id = ${q(B.id)} and title like 'Продавец приложил%'`) !== '0');
  check('нет ошибок страницы (продавец)', !st.pageErrors.length && !st.consoleErrors.length, st.pageErrors.concat(st.consoleErrors).slice(0, 3));
  await st.ctx.close();
  // Посторонний
  ({ st, page } = await open(browser, X, size, theme));
  await page.evaluate(() => openDemandV151()); await S.settle(page, 1800);
  check('посторонний: «Мои покупки» пуст, чужих покупок не видно', await page.locator('.dm-card-v151').count() === 0 && !/iPhone 15 Pro 256/.test(await page.locator('#demand').innerText()));
  const path1 = one(`select name from storage.objects where bucket_id = 'gimmi-docs-v151' and name like '${d1}/%' limit 1`);
  const res = await page.evaluate(async ([deal, p]) => {
    const a = await db.rpc('gimmi_demand_deal_docs_v151', { p_deal_id: deal });
    const b = await db.storage.from('gimmi-docs-v151').createSignedUrl(p, 120);
    const c = await db.rpc('gimmi_demand_overview_v151');
    return { docs: a.error?.code || 'no-error', sign: b.error ? 'denied' : 'GOT ' + b.data?.signedUrl, purchases: c.data?.purchases?.length };
  }, [d1, path1]);
  check('посторонний: список документов сделки — отказ', res.docs === '42501', res);
  check('посторонний: скачать документ нельзя (подписанная ссылка не выдаётся)', res.sign === 'denied', res);
  check('посторонний: в ответе «Мои покупки» нет чужих покупок', res.purchases === 0, res);
  await st.ctx.close();
  // Новичок: пустое состояние
  ({ st, page } = await open(browser, N, size, theme));
  await page.evaluate(() => openDemandV151()); await S.settle(page, 1800);
  check('новичок: понятное пустое состояние с кнопкой «Создать желание»', /Здесь будут твои покупки/.test(await page.locator('#demand').innerText()) && await page.locator('[data-dm-new]').count() === 1);
  check('пустое состояние без горизонтальной прокрутки', await noScroll(page));
  await shot(page, 'demand-empty');
  await page.click('[data-dm-new]'); await S.settle(page, 800);
  check('«Создать желание» открывает форму', await page.locator('#modal form[data-on-submit*="createRequest"]').count() === 1);
  check('нет ошибок страницы (посторонний/новичок)', !st.pageErrors.length && !st.consoleErrors.length, st.pageErrors.concat(st.consoleErrors).slice(0, 3));
  await st.ctx.close();
  // Гость
  ({ st, page } = await open(browser, null, size, theme));
  const guest = await page.evaluate(async () => { const r = await db.rpc('gimmi_demand_overview_v151'); return r.error ? 'denied' : 'GOT'; });
  check('гость: «Мои покупки» недоступен через API', guest === 'denied');
  await st.ctx.close();
}

async function hourlyFlow(browser) {
  const b=S.addUser('hourbuyer972'+Date.now()), se=S.addUser('hourseller972'+Date.now());
  const text='Условия предложения:\nЕдиница цены: за час\nЦена за единицу, ₽: 900\n\nРабота';
  const w=seedWish(b,'Почасовой ремонт',{category:'Ремонт техники'}),o=seedOffer(se,w,900,text);
  const d=makeDeal(b,se,w,o,900,text,false);
  const fixed=seedWish(b,'Историческая покупка',{category:'Велосипеды'}),fo=seedOffer(se,fixed,35000,'Велосипед');
  makeDeal(b,se,fixed,fo,35000,'Велосипед',true);
  for(const who of [b,se]) {
    const {st,page}=await open(browser,who,'m','light');
    await page.evaluate(id=>openDealFlow(id),d);
    await page.waitForSelector('#dealFlowPanel .g-deal-price');
    const dealText=(await page.locator('#dealFlowPanel').innerText()).replace(/\s/g,' ');
    check('972: ставка и неизвестная сумма в сделке обеих сторон',dealText.includes('900 ₽ за час')&&dealText.includes('Сумма не определена: часы не согласованы'),dealText);
    await closeAll(page);
    await page.evaluate(id=>openChat(id),o);
    await page.waitForSelector('.chat-pin-v157');
    check('972: ставка в закреплённом предложении чата обеих сторон',(await page.locator('.chat-pin-v157').first().innerText()).replace(/\s/g,' ').includes('900 ₽ за час'));
    await st.ctx.close();
  }
  // Историческая завершённая почасовая сделка: итог не был указан. Моделируем только в изолированной базе.
  one("set session_replication_role=replica; update public.deals set status='completed',completed_at=now() where id="+q(d)+"; set session_replication_role=origin");
  const {st,page}=await open(browser,b,'m','light');
  await page.evaluate(()=>openDemandV151());
  await page.waitForSelector('.dm-card-v151[data-dm-deal="'+d+'"]');
  check('972: почасовая покупка не входит в итог расходов', (await page.locator('.dm-tile-v151').first().innerText()).replace(/\s/g,' ').includes('35 000 ₽'));
  check('972: список покупок не выдаёт ставку за сумму', (await page.locator('.dm-card-v151[data-dm-deal="'+d+'"] summary').innerText()).replace(/\s/g,' ').includes('900 ₽ за час · итог не указан'));
  check('972: отдельная категория без известного итога исключена', !(await page.locator('.dm-cats-v151').innerText()).includes('Ремонт техники'));
  await st.ctx.close();
}
(async () => {
  const server = await S.serve(PORT); const browser = await chromium.launch();
  try {
    tag='972'; await hourlyFlow(browser);
    for (const size of SIZES) for (const theme of THEMES) {
      tag = (size === 'd' ? 'компьютер 1280' : 'телефон 390') + ' · ' + (theme === 'dark' ? 'тёмная' : 'светлая');
      // Документы и уведомления каждого прогона — с чистого листа
      one(`delete from gimmi_v151_demand.documents; delete from storage.objects where bucket_id = 'gimmi-docs-v151'; delete from public.notifications where title like '%приложил%'; delete from gimmi_v151_demand.warranties`);
      await voiceFlow(browser, size, theme);
      await fallbackFlow(browser, size, theme);
      await demandFlow(browser, size, theme);
      await sellerAndStranger(browser, size, theme);
    }
  } catch (e) { failed++; console.log('FAIL  ' + tag + ' · сбой теста: ' + (e.stack || e).toString().split('\n').slice(0, 4).join(' | ')); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
