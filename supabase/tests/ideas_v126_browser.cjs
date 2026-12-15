// Гимми v126 в браузере: раздел «Идеи для Гимми».
// Кнопками, на изолированном стенде (stand.cjs): телефон 390, 320 и 430 пикселей, компьютер 1440.
// Гость (чтение, вход по требованию и возврат к действию) → автор (похожие идеи, отказ проверки, двойное нажатие, потеря ответа, лимит)
// → голоса (повтор, потеря ответа, смена аккаунта), поиск, сортировка, фильтр, страницы, стрелка «назад»
// → правка, удаление, жалоба → администрация (статус, ответ, версия, скрытие) и уведомление автору.
// Запуск: STAND_DB=gimi_v126 node supabase/tests/ideas_v126_browser.cjs [папка для скриншотов]   (MODE=m|s|l|d, ONLY=1,2,…)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = 8610, BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
const ONLY = (process.env.ONLY || '1,2,3,4,5').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900))); };
const M = '.overlay.show .modal', FORM = M + ' [data-idea-form-v126]';
const DESC = 'Подробное описание идеи: что изменить на площадке и чем это поможет покупателям и продавцам.';
const NO_PROMISE = /не означает обещанного срока/;
const flat = text => String(text || '').replace(/ /g, ' ').replace(/\s*\n+\s*/g, ' / ').replace(/\s+/g, ' ').trim();
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText || '').then(flat);
const modalHtml = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerHTML || '');
const toastText = page => page.evaluate(() => document.getElementById('toast')?.innerText || '');
const shot = async (page, name) => { if (!SHOTS) return; await page.waitForTimeout(250); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const fits = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return document.documentElement.scrollWidth <= window.innerWidth + 1 && (!m || m.scrollWidth <= m.clientWidth + 1); });
const wide = page => page.evaluate(() => [...document.querySelectorAll('.overlay.show .modal *, #profileContent [data-ideas-entry-v126], #profileContent [data-ideas-guest-v126] *')].filter(e => e.offsetParent && (e.getBoundingClientRect().right > window.innerWidth + 1 || e.getBoundingClientRect().left < -1)).map(e => e.tagName + '.' + e.className).slice(0, 5));
const layout = async (page, name, file) => { const w = await wide(page); check(name + ': без горизонтальной прокрутки, ничего не выходит за экран', (await fits(page)) && w.length === 0, w); if (file) await shot(page, file); };
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд */
const num = sql => Number(admin(sql));
const idea = (who, action, data = {}) => { try { return S.rpc(who, 'gimi_ideas_v126', { p_action: action, p_data: data }); } catch (e) { return { error: e.message, code: e.code }; } };
const seed = (who, title, description = DESC) => { calm(); const r = idea(who, 'create', { token: crypto.randomUUID(), title, description }); if (!r.created) throw Error('посев идеи не удался: ' + JSON.stringify(r)); return r.idea; };
const votesOf = id => num(`select count(*) from gimi_v126_private.votes where idea_id = ${q(id)}`);
const counter = id => num(`select coalesce((select votes_count from gimi_v126_private.ideas where id = ${q(id)}), -1)`);
const titled = title => num(`select count(*) from gimi_v126_private.ideas where title = ${q(title)}`);
const idOf = title => admin(`select id from gimi_v126_private.ideas where title = ${q(title)}`);
const ready = page => page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db && !!window.gimiIdeasV126, null, { timeout: 30000 }).then(() => page.waitForTimeout(1200));
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const listReady = page => page.waitForFunction(() => { const l = document.querySelector('.overlay.show [data-ideas-list]'); return !!l && !l.querySelector('.loader') && !l.hasAttribute('aria-busy'); }, null, { timeout: 15000 }).then(() => page.waitForTimeout(300)).catch(() => {});
const ideaReady = (page, id = null) => page.waitForFunction(id => { const h = document.querySelector('.overlay.show [data-idea-view-v126]'); return !!h && (!id || h.dataset.ideaViewV126 === id) && !h.querySelector('.loader'); }, id, { timeout: 20000 }).then(() => page.waitForTimeout(300)).catch(() => {});
const formReady = page => page.waitForSelector(FORM + ' [name=title]', { timeout: 20000 }).then(() => page.waitForTimeout(350)).catch(() => {});
const authReady = page => page.waitForSelector(M + ' .auth-lead-v65', { timeout: 10000 }).then(() => page.waitForTimeout(300)).catch(() => {});
const profile = async page => { await page.evaluate(() => navigate('profile')); await page.waitForTimeout(700); };
const enter = async page => { await profile(page); const b = page.locator('#profileContent [data-ideas-entry-v126]').first(); await b.scrollIntoViewIfNeeded(); await b.click(); await listReady(page); };
const login = async (page, who) => { await page.fill('.overlay.show input[name=email]', who.email); await page.fill('.overlay.show input[name=password]', 'secret-password'); await page.click('.overlay.show button[type=submit][value=login]'); };
const logout = async page => { await page.evaluate(() => signOut()); await page.waitForTimeout(2500); };
const loginFresh = async (page, who) => { await page.evaluate(() => openAuth()); await authReady(page); await login(page, who); await page.waitForFunction(id => typeof profile !== 'undefined' && profile && profile.id === id, who.id, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(1200); };
const cards = page => page.evaluate(() => [...document.querySelectorAll('.overlay.show [data-ideas-list] [data-idea-card-v126]')].map(c => c.dataset.ideaCardV126));
const countText = page => page.evaluate(() => document.querySelector('.overlay.show [data-ideas-count]')?.textContent || '');
const rangeText = page => page.evaluate(() => { const p = document.querySelector('.overlay.show [data-ideas-pager]'); return p && !p.hidden ? p.querySelector('[data-ideas-range]')?.textContent || '' : ''; });
const vote = (page, id) => page.evaluate(id => { const root = document.querySelector('.overlay.show .modal'), b = root?.querySelector(`[data-idea-vote="${id}"]`), v = root?.querySelector(`[data-idea-votes="${id}"]`), n = root?.querySelector(`[data-idea-note="${id}"]`);
  return b ? { pressed: b.getAttribute('aria-pressed'), text: b.innerText.replace(/\s+/g, ' ').trim(), label: b.getAttribute('aria-label'), votes: (v?.innerText || '').replace(/\s+/g, ' ').trim(), note: n?.textContent || '', bad: !!n?.classList.contains('bad'), height: Math.round(b.getBoundingClientRect().height), focused: document.activeElement === b } : null; }, id);
const press = async (page, id) => { const b = page.locator(`${M} [data-idea-vote="${id}"]`).first(); await b.scrollIntoViewIfNeeded(); await b.click(); };
const settled = (page, id, value) => page.waitForFunction(([id, value]) => { const b = document.querySelector(`.overlay.show .modal [data-idea-vote="${id}"]`); return !!b && !b.dataset.busy && (value === null || b.getAttribute('aria-pressed') === value); }, [id, value === null ? null : String(value)], { timeout: 12000 }).then(() => page.waitForTimeout(200)).catch(() => {});
const noted = (page, id, re) => page.waitForFunction(([id, source]) => new RegExp(source).test(document.querySelector(`.overlay.show .modal [data-idea-note="${id}"]`)?.textContent || ''), [id, re.source], { timeout: 12000 }).then(() => page.waitForTimeout(150)).catch(() => {});
const values = page => page.evaluate(() => { const f = document.querySelector('.overlay.show [data-idea-form-v126]'); return f ? { title: f.elements.title.value, description: f.elements.description.value, button: f.querySelector('[type=submit]').innerText.replace(/\s+/g, ' ').trim(), error: (f.querySelector('[data-idea-error]').hidden ? '' : f.querySelector('[data-idea-error]').innerText).replace(/\s+/g, ' ').trim(), similar: f.querySelector('[data-idea-similar]').hidden ? '' : f.querySelector('[data-idea-similar]').innerText.replace(/\s+/g, ' ').trim() } : null; });
const fillIdea = async (page, title, description) => { await page.fill(FORM + ' [name=title]', title); if (description !== undefined) await page.fill(FORM + ' [name=description]', description); await page.waitForTimeout(1100); };
const send = async page => { const b = page.locator(FORM + ' [type=submit]'); await b.scrollIntoViewIfNeeded(); await b.click(); };
const errorShown = (page, re) => page.waitForFunction(source => { const e = document.querySelector('.overlay.show [data-idea-form-v126] [data-idea-error]'); return !!e && !e.hidden && new RegExp(source).test(e.innerText); }, re.source, { timeout: 12000 }).then(() => page.waitForTimeout(200)).catch(() => {});
const back = async page => { await page.locator('.overlay.show .back-arrow-v50').first().click(); await page.waitForTimeout(900); };
/* Обрыв связи на одном запросе раздела. execute: запрос дошёл до сервера и выполнен, а ответ не вернулся. */
const cut = async (page, st, action, execute) => {
  let used = false;
  await page.route('**/rest/v1/rpc/gimi_ideas_v126*', async route => {
    const request = route.request(); let args = {};
    try { args = JSON.parse(request.postData() || '{}'); } catch { /* не наш запрос */ }
    if (used || request.method() !== 'POST' || args.p_action !== action) return route.fallback();
    used = true;
    if (execute) { try { S.rpc(st.who, 'gimi_ideas_v126', args); } catch (e) { console.log('    (стенд) запрос не выполнен: ' + e.message); } }
    await route.abort('internetdisconnected');
  });
  return () => used;
};

async function flow(browser, mode) {
  const { tag, pre, desktop = false, context = {} } = mode;
  const n = Date.now() % 1000000, word = 'проверка' + pre + n;
  const open = (extra = {}) => S.openBrowser(browser, { desktop, origin: ORIGIN, context, ...extra });
  const has = id => ONLY.includes(String(id));
  admin('delete from gimi_v126_private.ideas'); /* только стенд: списки и страницы считаются с чистого листа */
  const a = S.addUser('ia' + n + pre), b = S.addUser('ib' + n + pre), c = S.addUser('ic' + n + pre), mod = S.addUser('im' + n + pre, { moderator: true });

  // ───────────────────────── 1. Гость ─────────────────────────
  if (has(1)) {
    console.log(`\n— ${tag}: 1. Гость читает идеи, вход предлагается по действию и возвращает к нему`);
    calm();
    const T = `Тёмная тема оформления ${word}`;
    const i1 = seed(a, T, 'Хочется тёмную тему для вечернего просмотра ленты желаний.\nИ чтобы она включалась по расписанию.');
    const i2 = seed(a, `Сверхдлинноеназваниебезпробеловчтобыпроверитьпереносывкарточкеидеи ${word}`, 'Описание с оченьдлиннымсловомбезпробеловкотороедолжнопереноситьсявнутрикарточкиинеломатьвёрстку на узком экране телефона.');
    idea(mod, 'vote', { id: i1.id, on: true }); idea(mod, 'admin_set', { id: i1.id, status: 'reviewing', reply: 'Изучаем идею, вернёмся с ответом.' });
    const st = await open(), page = await st.open(''); await ready(page);
    await profile(page);
    const guestCard = await page.evaluate(() => document.querySelector('#profileContent [data-ideas-guest-v126]')?.innerText || '');
    check(`${tag}: гость видит вход в раздел в профиле`, /Идеи для Гимми/.test(guestCard) && /Читать можно без входа/.test(guestCard), guestCard);
    await layout(page, `${tag}: профиль гостя`, `${pre}-1-guest-profile`);
    await enter(page);
    const text = await modalText(page), html = await modalHtml(page);
    check(`${tag}: гость читает список: идеи, статус, ответ администрации, имя автора`, /Идеи для Гимми/.test(text) && text.includes(T) && text.includes('Рассматриваем') && text.includes('Есть ответ администрации') && text.includes('Тест ' + a.name) && text.includes('1 голос'), text);
    check(`${tag}: в списке есть пояснение, что голоса — не обещание срока`, NO_PROMISE.test(text));
    check(`${tag}: гостю не отдаются идентификаторы авторов и служебные списки`, !html.includes(a.id) && await page.evaluate(() => document.querySelector('.overlay.show [data-ideas-scopes]').hidden));
    await layout(page, `${tag}: список идей (гость, длинное слово в названии)`, `${pre}-1-guest-list`);
    await page.locator(`${M} [data-idea-card-v126="${i1.id}"] .idea-more-v126`).click(); await ideaReady(page, i1.id);
    const view = await modalText(page);
    check(`${tag}: гость открывает идею: описание, официальный ответ, без кнопок автора и администрации`, view.includes('включалась по расписанию') && view.includes('Ответ администрации') && view.includes('Изучаем идею, вернёмся с ответом.') && NO_PROMISE.test(view)
      && await page.evaluate(() => !document.querySelector('.overlay.show [data-idea-admin], .overlay.show [data-idea-edit], .overlay.show [data-idea-delete]')), view);
    await layout(page, `${tag}: карточка идеи (гость)`, `${pre}-1-guest-idea`);
    await press(page, i1.id); await authReady(page);
    const lead = await page.evaluate(() => [document.querySelector('.overlay.show .auth-lead-v65')?.textContent || '', document.querySelector('.overlay.show .auth-ideas-v126')?.textContent || '']);
    check(`${tag}: «Поддержать» без входа открывает вход с пояснением; голос не записан`, lead[0] === `Войди, чтобы поддержать идею «${T}»` && /После входа откроется эта идея/.test(lead[1]) && votesOf(i1.id) === 1, lead);
    await layout(page, `${tag}: окно входа с названием идеи`, `${pre}-1-auth`);
    await back(page); await ideaReady(page, i1.id);
    check(`${tag}: стрелка «назад» из окна входа возвращает к идее`, (await modalText(page)).includes('включалась по расписанию'));
    await press(page, i1.id); await authReady(page); await login(page, b); await ideaReady(page, i1.id);
    const returned = await vote(page, i1.id);
    check(`${tag}: после входа открыта та же идея; голос сам не отдаётся, фокус на кнопке`, returned && returned.pressed === 'false' && /Вход выполнен\. Нажми «Поддержать»/.test(returned.note) && returned.focused && votesOf(i1.id) === 1, returned);
    await press(page, i1.id); await settled(page, i1.id, true);
    const voted = await vote(page, i1.id);
    check(`${tag}: вошедший поддерживает идею одним нажатием`, voted.pressed === 'true' && voted.text === 'Снять голос' && voted.votes === '2 голоса' && /Голос учтён\. Всего: 2 голоса\./.test(voted.note) && votesOf(i1.id) === 2 && counter(i1.id) === 2, voted);
    check(`${tag}: отложенное действие после входа забыто`, await page.evaluate(() => sessionStorage.getItem('gimi_ideas_return_v126')) === null);
    await logout(page); await enter(page);
    await page.locator(`${M} [data-ideas-new]`).click(); await authReady(page);
    const leadNew = await page.evaluate(() => document.querySelector('.overlay.show .auth-lead-v65')?.textContent || '');
    await login(page, b); await formReady(page);
    check(`${tag}: «Предложить идею» без входа → вход → открыта форма новой идеи`, leadNew === 'Войди, чтобы предложить идею' && /Новая идея/.test(await modalText(page)) && !!(await values(page)), leadNew);
    await logout(page);
    await page.evaluate(id => gimiIdeasV126.openIdea(id), i2.id); await ideaReady(page, i2.id);
    await page.locator(`${M} [data-idea-report]`).click(); await authReady(page);
    const leadReport = await page.evaluate(() => document.querySelector('.overlay.show .auth-lead-v65')?.textContent || '');
    await login(page, b); await ideaReady(page, i2.id); await page.waitForTimeout(400);
    check(`${tag}: «Пожаловаться» без входа → вход → открыта идея с формой жалобы`, leadReport === 'Войди, чтобы пожаловаться на идею' && await page.evaluate(() => { const f = document.querySelector('.overlay.show [data-idea-report-form]'); return !!f && !f.hidden; })
      && num(`select count(*) from gimi_v126_private.reports where idea_id = ${q(i2.id)}`) === 0, leadReport);
    check(`${tag}: сценарий гостя без ошибок страницы`, pageErrs(st).length === 0 && st.unhandled.length === 0, [pageErrs(st), st.unhandled]);
    await st.ctx.close();
  }

  // ───────────────────────── 2. Автор создаёт идею ─────────────────────────
  if (has(2)) {
    console.log(`\n— ${tag}: 2. Новая идея: предупреждение, похожие идеи, отказ проверки, двойное нажатие, потеря ответа, лимит`);
    admin('delete from gimi_v126_private.ideas'); calm();
    const T = `Напоминания о новых предложениях ${word}`;
    const other = seed(b, T, 'Хочется получать напоминание, когда по желанию пришло новое предложение, чтобы не пропускать ответы продавцов.');
    const st = await open({ startAs: a }), page = await st.open(''); await ready(page);
    await profile(page);
    check(`${tag}: вход в раздел — кнопка в нижнем блоке профиля рядом с «Поддержкой» (154.1)`, await page.evaluate(() => { const foot = document.querySelector('#profileContent > .profile-help-v154'), b = foot?.querySelector('[data-ideas-entry-v126]'); return !!b && foot === foot.parentElement.lastElementChild && b.innerText.trim() === 'Идеи для Гимми' && b.getBoundingClientRect().height >= 44 && !!foot.querySelector('[data-help-v154="support"]') && !document.querySelector('#profileContent .profile-shortcuts [data-ideas-entry-v126]'); }));
    await layout(page, `${tag}: профиль с кнопкой раздела`, `${pre}-2-profile`);
    await enter(page);
    await page.locator(`${M} [data-ideas-new]`).click(); await formReady(page);
    const formText = await modalText(page);
    check(`${tag}: перед отправкой сказано, что текст увидят все, и что идеи не расходуют лимит желаний`, /Название и описание увидят все посетители Гимми, в том числе без входа/.test(formText) && formText.includes('«Тест ' + a.name + '»') && /Почта и телефон не показываются/.test(formText)
      && /Не больше 3 идей в сутки\. Идеи и голоса не расходуют лимит желаний/.test(formText) && NO_PROMISE.test(formText), formText);
    await fillIdea(page, 'Мало', 'Коротко'); await send(page); await page.waitForTimeout(400);
    const short = await values(page);
    check(`${tag}: слишком короткое название не отправляется, поле отмечено`, /Название — от 5 до 120 символов/.test(short.error) && await page.evaluate(() => document.querySelector('.overlay.show [data-idea-form-v126] [name=title]').getAttribute('aria-invalid') === 'true') && num(`select count(*) from gimi_v126_private.ideas where author_id = ${q(a.id)}`) === 0, short);
    await fillIdea(page, `Сделайте напоминание о предложениях ${word}`, DESC);
    const hinted = await values(page);
    check(`${tag}: по мере ввода названия показаны похожие идеи с кнопкой «Поддержать»`, /Возможно, такая идея уже есть/.test(hinted.similar) && hinted.similar.includes(T) && /Поддержать/.test(hinted.similar), hinted);
    await layout(page, `${tag}: форма идеи с похожими`, `${pre}-2-form-similar`);
    await send(page); await page.waitForTimeout(900);
    const asked = await values(page);
    check(`${tag}: первое нажатие «Отправить» при похожих идеях не публикует, а предлагает поддержать существующую`, /Похожие идеи уже есть/.test(asked.similar) && asked.button === 'Всё равно отправить мою идею' && num(`select count(*) from gimi_v126_private.ideas where author_id = ${q(a.id)}`) === 0, asked);
    await press(page, other.id); await settled(page, other.id, true);
    check(`${tag}: существующую идею можно поддержать прямо из формы`, (await vote(page, other.id)).pressed === 'true' && votesOf(other.id) === 1 && (await values(page)).title === `Сделайте напоминание о предложениях ${word}`);
    /* точное совпадение названия: сервер не публикует вторую идею */
    await fillIdea(page, T.toLowerCase() + '!', DESC); await send(page); await page.waitForTimeout(900); await send(page); await errorShown(page, /уже есть/);
    const dup = await values(page);
    check(`${tag}: идея с тем же названием не публикуется — показана существующая`, /Идея с таким названием уже есть — поддержи её вместо новой/.test(dup.error) && dup.error.includes(T) && titled(T) === 1 && num(`select count(*) from gimi_v126_private.ideas where author_id = ${q(a.id)}`) === 0, dup);
    /* личные данные: понятный отказ, текст остаётся */
    const T1 = `Экспорт списка желаний в таблицу ${word}`, bad = 'Хочу выгружать желания в таблицу. Подробности расскажу по телефону +7 (912) 345-67-89.';
    await fillIdea(page, T1, bad); await send(page); await errorShown(page, /телефон/);
    const refused = await values(page);
    check(`${tag}: телефон в описании: понятный отказ до публикации, текст остался в форме`, /Уберите номер телефона из описания: идею увидят все посетители/.test(refused.error) && refused.title === T1 && refused.description === bad && titled(T1) === 0, refused);
    await layout(page, `${tag}: форма с отказом проверки`, `${pre}-2-form-refused`);
    /* черновик на устройстве */
    await page.locator(FORM + ' [data-idea-form-back]').click(); await listReady(page);
    await page.locator(`${M} [data-ideas-new]`).click(); await formReady(page);
    const restored = await values(page);
    check(`${tag}: несохранённый текст восстановлен при возврате в форму`, restored.title === T1 && restored.description === bad && /Восстановлен несохранённый текст/.test(await modalText(page)), restored);
    /* двойное нажатие */
    const good = 'Хочу выгружать свои желания и полученные предложения в таблицу, чтобы сравнивать цены и условия продавцов.';
    await fillIdea(page, T1, good);
    await page.evaluate(() => { const f = document.querySelector('.overlay.show [data-idea-form-v126]'), b = f.querySelector('[type=submit]'); b.click(); b.click(); f.requestSubmit(b); });
    await ideaReady(page); await page.waitForTimeout(500);
    const created = await modalText(page), id1 = idOf(T1);
    check(`${tag}: двойное нажатие «Отправить» публикует одну идею и открывает её`, titled(T1) === 1 && created.includes(T1) && created.includes('Идея опубликована. Её видят все посетители.') && created.includes('Новое') && created.includes('Твоя идея')
      && await page.evaluate(id => document.querySelector('.overlay.show [data-idea-view-v126]')?.dataset.ideaViewV126 === id, id1), created);
    check(`${tag}: после публикации черновик на устройстве удалён, лимит желаний не тронут`, await page.evaluate(id => localStorage.getItem('gimi_idea_draft_v126:' + id), a.id) === null && num(`select count(*) from public.requests where buyer_id = ${q(a.id)}`) === 0);
    await layout(page, `${tag}: карточка своей идеи`, `${pre}-2-own-idea`);
    /* потеря ответа: сервер выполнил запрос, ответ не дошёл */
    const T2 = `Сравнение цен рядом на одном экране ${word}`;
    await page.evaluate(() => gimiIdeasV126.openForm()); await formReady(page);
    await fillIdea(page, T2, good);
    const lost = await cut(page, st, 'create', true);
    await send(page); await errorShown(page, /Нет связи/);
    const afterLost = await values(page);
    check(`${tag}: ответ потерян: показана ошибка связи и «Повторить», текст сохранён`, lost() && /Нет связи с сервером.*повтор безопасен.*Текст сохранён в форме/.test(afterLost.error) && /Повторить/.test(afterLost.error) && afterLost.title === T2 && afterLost.description === good && titled(T2) === 1, afterLost);
    await layout(page, `${tag}: форма с ошибкой связи`, `${pre}-2-form-offline`);
    await page.locator(FORM + ' [data-idea-resend]').click(); await ideaReady(page); await page.waitForTimeout(500);
    check(`${tag}: «Повторить» после потери ответа не создаёт вторую идею и открывает первую`, titled(T2) === 1 && (await modalText(page)).includes(T2) && await page.evaluate(id => document.querySelector('.overlay.show [data-idea-view-v126]')?.dataset.ideaViewV126 === id, idOf(T2)));
    /* обрыв до сервера */
    const T3 = `Подсказки при заполнении формы ${word}`;
    await page.evaluate(() => gimiIdeasV126.openForm()); await formReady(page);
    await fillIdea(page, T3, good);
    const dropped = await cut(page, st, 'create', false);
    await send(page); await errorShown(page, /Нет связи/);
    check(`${tag}: обрыв связи до сервера: идея не создана, текст сохранён`, dropped() && titled(T3) === 0 && (await values(page)).title === T3);
    await page.locator(FORM + ' [data-idea-resend]').click(); await ideaReady(page); await page.waitForTimeout(500);
    check(`${tag}: «Повторить» после обрыва публикует идею один раз`, titled(T3) === 1 && (await modalText(page)).includes(T3));
    /* суточный лимит */
    const T4 = `Четвёртая идея за сутки ${word}`;
    await page.evaluate(() => gimiIdeasV126.openForm()); await formReady(page);
    await fillIdea(page, T4, good); await send(page); await errorShown(page, /не больше 3 идей/);
    const capped = await values(page);
    check(`${tag}: четвёртая идея за сутки: понятный отказ со сроком, текст остался`, /Можно предложить не больше 3 идей за сутки\. Повторите/.test(capped.error) && capped.title === T4 && titled(T4) === 0 && num(`select count(*) from gimi_v126_private.ideas where author_id = ${q(a.id)}`) === 3, capped);
    await page.locator(FORM + ' [data-idea-form-back]').click(); await page.waitForTimeout(600);
    await page.evaluate(() => gimiIdeasV126.open()); await listReady(page);
    await page.locator(`${M} [data-ideas-scope="mine"]`).click(); await listReady(page);
    const mine = await cards(page);
    check(`${tag}: «Мои идеи» показывает три свои идеи`, mine.length === 3 && /Твоих идей: 3/.test(await countText(page)) && await page.evaluate(() => document.querySelector('.overlay.show [data-ideas-scope="mine"]').getAttribute('aria-pressed') === 'true' && document.querySelector('.overlay.show [data-ideas-scope="all"]').getAttribute('aria-pressed') === 'false'), mine);
    await layout(page, `${tag}: мои идеи`, `${pre}-2-mine`);
    check(`${tag}: сценарий автора без ошибок страницы`, pageErrs(st).length === 0 && st.unhandled.length === 0, [pageErrs(st), st.unhandled]);
    await st.ctx.close();
  }

  // ───────────────────────── 3. Голоса и список ─────────────────────────
  if (has(3)) {
    console.log(`\n— ${tag}: 3. Голоса, поиск, сортировка, фильтр, страницы, смена аккаунта, стрелка «назад»`);
    admin('delete from gimi_v126_private.ideas'); calm();
    const list = []; for (let k = 0; k < 12; k += 1) list.push(seed([a, c, mod][k % 3], `Идея номер ${k + 1} про ${word}`, k === 6 ? `В этом описании есть редкое слово квазимодо${n}, по нему проверяется поиск.` : DESC));
    calm();
    idea(a, 'vote', { id: list[5].id, on: true }); idea(c, 'vote', { id: list[5].id, on: true }); idea(mod, 'vote', { id: list[2].id, on: true });
    idea(mod, 'admin_set', { id: list[0].id, status: 'reviewing' }); idea(mod, 'admin_set', { id: list[1].id, status: 'done', release_note: 'v126' });
    calm();
    const st = await open({ startAs: b }), page = await st.open(''); await ready(page);
    await enter(page);
    const firstPage = await cards(page);
    check(`${tag}: список: новые сверху, по десять на странице`, firstPage.length === 10 && firstPage[0] === list[11].id && firstPage[9] === list[2].id && /Идей: 12/.test(await countText(page)) && (await rangeText(page)) === '1–10 из 12', [firstPage.length, await countText(page), await rangeText(page)]);
    await layout(page, `${tag}: список идей`, `${pre}-3-list`);
    await page.locator(`${M} [data-ideas-pager] button`).last().click(); await listReady(page);
    const secondPage = await cards(page);
    check(`${tag}: «Дальше» открывает вторую страницу`, secondPage.join() === [list[1].id, list[0].id].join() && (await rangeText(page)) === '11–12 из 12' && await page.evaluate(() => document.querySelector('.overlay.show [data-ideas-pager] button:last-child').disabled), secondPage);
    await layout(page, `${tag}: вторая страница со статусами`, `${pre}-3-page2`);
    await page.locator(`${M} [data-ideas-pager] button`).first().click(); await listReady(page);
    check(`${tag}: «Назад» возвращает первую страницу`, (await cards(page)).join() === firstPage.join());
    await page.selectOption(`${M} [data-ideas-sort]`, 'votes'); await listReady(page);
    const byVotes = await cards(page);
    check(`${tag}: сортировка по числу голосов`, byVotes[0] === list[5].id && byVotes[1] === list[2].id && byVotes[2] === list[11].id, byVotes.slice(0, 3));
    await page.selectOption(`${M} [data-ideas-status]`, 'done'); await listReady(page);
    const done = await cards(page);
    check(`${tag}: фильтр по статусу «Готово»`, done.join() === list[1].id && /Найдено идей: 1/.test(await countText(page)) && (await rangeText(page)) === '' && (await modalText(page)).includes('Готово'), done);
    await page.selectOption(`${M} [data-ideas-status]`, ''); await page.selectOption(`${M} [data-ideas-sort]`, 'new'); await listReady(page);
    await page.fill(`${M} [data-ideas-search] [name=q]`, `КВАЗИМОДО${n}`); await page.locator(`${M} [data-ideas-find]`).click(); await listReady(page);
    check(`${tag}: поиск кнопкой «Найти» — по слову из описания, без учёта регистра`, (await cards(page)).join() === list[6].id && /Найдено идей: 1/.test(await countText(page)));
    await page.fill(`${M} [data-ideas-search] [name=q]`, 'такогословаточнонет'); await page.press(`${M} [data-ideas-search] [name=q]`, 'Enter'); await listReady(page);
    check(`${tag}: поиск клавишей «Ввод»; пустой результат объяснён`, (await cards(page)).length === 0 && /По этому запросу идей нет\. Измени поиск или предложи свою идею/.test(await modalText(page)));
    await page.fill(`${M} [data-ideas-search] [name=q]`, ''); await page.locator(`${M} [data-ideas-find]`).click(); await listReady(page);
    check(`${tag}: очищенный поиск возвращает все идеи`, (await cards(page)).length === 10);
    /* голос */
    const X = list[11].id, Y = list[10].id, Z = list[9].id, W = list[8].id;
    const before = await vote(page, X);
    await press(page, X); await settled(page, X, true);
    const on = await vote(page, X);
    check(`${tag}: «Поддержать» → «Снять голос»: состояние, счётчик с сервера, доступное имя`, before.pressed === 'false' && before.text === 'Поддержать' && before.label === `Поддержать идею «Идея номер 12 про ${word}»` && on.pressed === 'true' && on.text === 'Снять голос' && on.label === `Снять голос с идеи «Идея номер 12 про ${word}»`
      && on.votes === '1 голос' && /Голос учтён\. Всего: 1 голос\./.test(on.note) && votesOf(X) === 1 && counter(X) === 1, [before, on]);
    check(`${tag}: кнопка голоса не ниже 44 пикселей`, on.height >= 44, on.height);
    await layout(page, `${tag}: список с отданным голосом`, `${pre}-3-voted`);
    await page.evaluate(id => { const b = document.querySelector(`.overlay.show [data-idea-vote="${id}"]`); b.click(); b.click(); b.click(); }, Y);
    await settled(page, Y, null); await page.waitForTimeout(700);
    const twice = await vote(page, Y);
    check(`${tag}: тройное быстрое нажатие даёт один голос, экран совпадает с сервером`, votesOf(Y) === 1 && counter(Y) === 1 && twice.pressed === 'true' && twice.votes === '1 голос', twice);
    const lost = await cut(page, st, 'vote', true);
    await press(page, Z); await noted(page, Z, /нет связи/);
    const afterLost = await vote(page, Z);
    check(`${tag}: ответ на голос потерян: сказано, что повтор безопасен; голос на сервере один`, lost() && afterLost.bad && /Голос не сохранён: нет связи\. Нажми ещё раз — повтор безопасен/.test(afterLost.note) && afterLost.pressed === 'false' && votesOf(Z) === 1, afterLost);
    await press(page, Z); await settled(page, Z, true);
    const retried = await vote(page, Z);
    check(`${tag}: повторное нажатие после потери ответа не добавляет второй голос`, retried.pressed === 'true' && retried.votes === '1 голос' && votesOf(Z) === 1 && counter(Z) === 1 && !retried.bad, retried);
    const dropped = await cut(page, st, 'vote', false);
    await press(page, X); await noted(page, X, /нет связи/);
    const stillOn = await vote(page, X);
    check(`${tag}: обрыв при снятии голоса: голос остаётся, кнопка не врёт`, dropped() && stillOn.pressed === 'true' && stillOn.bad && votesOf(X) === 1, stillOn);
    await press(page, X); await settled(page, X, false);
    const off = await vote(page, X);
    check(`${tag}: голос снят: счётчик с сервера`, off.pressed === 'false' && off.text === 'Поддержать' && off.votes === '0 голосов' && /Голос снят\. Всего: 0 голосов\./.test(off.note) && votesOf(X) === 0 && counter(X) === 0, off);
    await page.locator(`${M} [data-idea-vote="${W}"]`).focus(); await page.keyboard.press('Enter'); await settled(page, W, true);
    check(`${tag}: голос с клавиатуры`, (await vote(page, W)).pressed === 'true' && votesOf(W) === 1 && (await vote(page, W)).focused);
    /* карточка идеи и стрелка «назад» */
    await page.locator(`${M} [data-idea-card-v126="${Z}"] .idea-title-v126`).click(); await ideaReady(page, Z);
    const inView = await vote(page, Z);
    check(`${tag}: в карточке идеи тот же голос`, inView.pressed === 'true' && inView.votes === '1 голос' && NO_PROMISE.test(await modalText(page)), inView);
    await press(page, Z); await settled(page, Z, false);
    check(`${tag}: голос снимается из карточки идеи`, (await vote(page, Z)).pressed === 'false' && votesOf(Z) === 0);
    await layout(page, `${tag}: карточка чужой идеи`, `${pre}-3-idea`);
    await back(page); await listReady(page);
    const backState = await vote(page, Z);
    check(`${tag}: стрелка «назад» возвращает в список; голос перечитан с сервера, фокус на открытой идее`, (await cards(page)).length === 10 && backState.pressed === 'false' && backState.votes === '0 голосов'
      && await page.evaluate(id => document.activeElement?.closest('[data-idea-card-v126]')?.dataset.ideaCardV126 === id, Z), backState);
    await back(page);
    check(`${tag}: ещё раз «назад» закрывает раздел и возвращает фокус на кнопку в профиле`, await page.evaluate(() => !document.getElementById('overlay').classList.contains('show') && document.activeElement?.hasAttribute('data-ideas-entry-v126')));
    /* смена аккаунта на одном устройстве */
    await logout(page); await enter(page);
    const asGuest = await vote(page, W);
    check(`${tag}: после выхода «мой голос» не показывается, число голосов прежнее`, asGuest.pressed === 'false' && asGuest.votes === '1 голос' && await page.evaluate(() => document.querySelector('.overlay.show [data-ideas-scopes]').hidden), asGuest);
    await page.evaluate(() => closeModal()); await loginFresh(page, c); await enter(page);
    const asOther = await vote(page, W), fives = await vote(page, list[5].id);
    check(`${tag}: другой аккаунт на том же устройстве видит свои голоса, а не чужие`, asOther.pressed === 'false' && asOther.votes === '1 голос' && fives.pressed === 'true' && fives.votes === '2 голоса' && /Мои идеи · 4/.test(await modalText(page)), [asOther, fives]);
    await press(page, W); await settled(page, W, true);
    check(`${tag}: второй аккаунт добавляет свой голос`, (await vote(page, W)).votes === '2 голоса' && votesOf(W) === 2);
    await logout(page); await loginFresh(page, b); await enter(page);
    const again = await vote(page, W);
    check(`${tag}: вернувшийся первый аккаунт видит свой голос и общий счётчик`, again.pressed === 'true' && again.votes === '2 голоса' && /Мои идеи/.test(await modalText(page)) && !/Мои идеи ·/.test(await modalText(page)), again);
    check(`${tag}: сценарий голосов без ошибок страницы`, pageErrs(st).length === 0 && st.unhandled.length === 0, [pageErrs(st), st.unhandled]);
    await st.ctx.close();
  }

  // ───────────────────────── 4. Правка, удаление, жалоба ─────────────────────────
  if (has(4)) {
    console.log(`\n— ${tag}: 4. Автор меняет и убирает идею; другой пользователь жалуется`);
    admin('delete from gimi_v126_private.ideas'); calm();
    const E = seed(a, `Идея для правки ${word}`), D = seed(a, `Идея для удаления ${word}`), X = seed(b, `Чужая идея для жалобы ${word}`);
    idea(b, 'vote', { id: D.id, on: true });
    const st = await open({ startAs: a }), page = await st.open(''); await ready(page);
    await enter(page);
    await page.locator(`${M} [data-idea-card-v126="${E.id}"] .idea-title-v126`).click(); await ideaReady(page, E.id);
    const own = await modalText(page);
    check(`${tag}: автор видит «Изменить» и «Убрать идею», жалобы на свою идею нет`, /Изменить/.test(own) && /Убрать идею/.test(own) && /пока у неё статус «Новое» и нет ответа администрации/.test(own) && await page.evaluate(() => !document.querySelector('.overlay.show [data-idea-report]')), own);
    await page.locator(`${M} [data-idea-edit]`).click(); await formReady(page);
    const editing = await values(page), editTitle = await modalText(page);
    const newText = DESC + ' Уточнение: важно для мобильной версии.';
    await page.fill(FORM + ' [name=description]', newText); await page.waitForTimeout(500); await send(page); await ideaReady(page, E.id); await page.waitForTimeout(600);
    const edited = await modalText(page);
    check(`${tag}: правка: форма с прежним текстом, после сохранения — обновлённая идея с отметкой «изменено»`, /Изменить идею/.test(editTitle) && editing.title === E.title && editing.description === DESC && editing.button === 'Сохранить изменения'
      && edited.includes('Уточнение: важно для мобильной версии.') && /изменено/.test(edited) && /Изменения сохранены/.test(await toastText(page)) && admin(`select description from gimi_v126_private.ideas where id = ${q(E.id)}`) === newText, [editing, edited]);
    await layout(page, `${tag}: своя идея после правки`, `${pre}-4-edited`);
    await back(page); await listReady(page);
    await page.locator(`${M} [data-idea-card-v126="${D.id}"] .idea-title-v126`).click(); await ideaReady(page, D.id);
    await page.locator(`${M} [data-idea-delete]`).click(); await page.waitForTimeout(400);
    const armed = await page.evaluate(() => document.querySelector('.overlay.show [data-idea-delete]')?.innerText.replace(/\s+/g, ' ').trim());
    check(`${tag}: «Убрать идею» сначала просит подтверждение`, armed === 'Подтвердить: убрать идею' && titled(D.title) === 1, armed);
    await page.locator(`${M} [data-idea-delete]`).click(); await listReady(page); await page.waitForTimeout(500);
    check(`${tag}: после подтверждения идея убрана вместе с голосами, открыт список`, titled(D.title) === 0 && votesOf(D.id) === 0 && /Идея убрана/.test(await toastText(page)) && !(await cards(page)).includes(D.id) && (await cards(page)).includes(E.id));
    idea(mod, 'admin_set', { id: E.id, status: 'reviewing' });
    await page.evaluate(id => gimiIdeasV126.openIdea(id), E.id); await ideaReady(page, E.id);
    const locked = await modalText(page);
    check(`${tag}: после смены статуса кнопок правки и удаления нет, причина объяснена`, /Рассматриваем/.test(locked) && /текст больше не меняется/.test(locked) && await page.evaluate(() => !document.querySelector('.overlay.show [data-idea-edit], .overlay.show [data-idea-delete]')), locked);
    await page.evaluate(id => gimiIdeasV126.openForm(id), E.id); await page.waitForTimeout(1500);
    check(`${tag}: форма правки для такой идеи не открывается`, /Администрация уже рассматривает идею или ответила на неё: текст больше не меняется/.test(await modalText(page)) && !(await values(page)));
    /* жалоба на чужую идею */
    await page.evaluate(id => gimiIdeasV126.openIdea(id), X.id); await ideaReady(page, X.id);
    await page.locator(`${M} [data-idea-report]`).click(); await page.waitForTimeout(300);
    const reportForm = `${M} [data-idea-report-form]`;
    await page.locator(reportForm + ' [type=submit]').click(); await page.waitForTimeout(300);
    const noReason = await page.evaluate(() => document.querySelector('.overlay.show [data-idea-report-error]')?.innerText || '');
    await page.check(reportForm + ' input[value=other]'); await page.locator(reportForm + ' [type=submit]').click(); await page.waitForTimeout(300);
    const noDetails = await page.evaluate(() => document.querySelector('.overlay.show [data-idea-report-error]')?.innerText || '');
    check(`${tag}: жалоба: без причины и без пояснения к «Другое» не отправляется`, /Выбери причину жалобы/.test(noReason) && /коротко опиши, что не так/.test(noDetails) && num(`select count(*) from gimi_v126_private.reports where idea_id = ${q(X.id)}`) === 0, [noReason, noDetails]);
    await layout(page, `${tag}: форма жалобы`, `${pre}-4-report`);
    await page.check(reportForm + ' input[value=spam]'); await page.fill(reportForm + ' [name=details]', 'Похоже на рекламу');
    await page.evaluate(() => { const f = document.querySelector('.overlay.show [data-idea-report-form]'), b = f.querySelector('[type=submit]'); b.click(); b.click(); });
    await noted(page, X.id, /Жалоба отправлена/);
    const reported = await modalText(page);
    check(`${tag}: жалоба отправлена один раз (двойное нажатие), вместо формы — отметка`, /Жалоба отправлена\. Модератор её рассмотрит/.test(reported) && /Жалоба отправлена\. Модератор рассмотрит жалобу/.test(reported) && await page.evaluate(() => !document.querySelector('.overlay.show [data-idea-report-form]'))
      && admin(`select reason || '|' || details from gimi_v126_private.reports where idea_id = ${q(X.id)}`) === 'spam|Похоже на рекламу', reported);
    check(`${tag}: сценарий правки и жалобы без ошибок страницы`, pageErrs(st).length === 0 && st.unhandled.length === 0, [pageErrs(st), st.unhandled]);
    await st.ctx.close();
  }

  // ───────────────────────── 5. Администрация и уведомление автору ─────────────────────────
  if (has(5)) {
    console.log(`\n— ${tag}: 5. Администрация: статус, ответ, версия, жалобы, скрытие; уведомление автору`);
    admin('delete from gimi_v126_private.ideas'); calm();
    admin(`delete from public.notifications where recipient_id = ${q(a.id)}`);
    const P = seed(a, `Идея для администрации ${word}`), Q = seed(c, `Вторая идея для списка ${word}`);
    idea(b, 'report', { id: P.id, reason: 'spam', details: 'Похоже на рекламу' }); idea(b, 'vote', { id: P.id, on: true });
    const st = await open({ startAs: mod }), page = await st.open(''); await ready(page);
    await enter(page);
    const scopes = await page.evaluate(() => [...document.querySelectorAll('.overlay.show [data-ideas-scope]')].map(x => x.innerText.replace(/\s+/g, ' ').trim()));
    check(`${tag}: у администрации в том же разделе есть очередь жалоб и скрытые идеи`, scopes.join('|') === 'Все идеи|Мои идеи|Жалобы · 1|Скрытые', scopes);
    await page.locator(`${M} [data-ideas-scope="reported"]`).click(); await listReady(page);
    check(`${tag}: очередь жалоб показывает идею с числом жалоб`, (await cards(page)).join() === P.id && /Жалобы: 1/.test(await modalText(page)));
    await layout(page, `${tag}: очередь жалоб`, `${pre}-5-queue`);
    await page.locator(`${M} [data-idea-card-v126="${P.id}"] .idea-title-v126`).click(); await ideaReady(page, P.id);
    const adminForm = `${M} [data-idea-admin-form]`;
    check(`${tag}: в карточке — блок администрации; поле версии появляется только для «Готово»`, /Управление · администрация/.test(await modalText(page)) && await page.evaluate(() => document.querySelector('.overlay.show [data-idea-release]').hidden));
    await page.selectOption(adminForm + ' [name=status]', 'done'); await page.waitForTimeout(200);
    const releaseShown = await page.evaluate(() => !document.querySelector('.overlay.show [data-idea-release]').hidden);
    await page.fill(adminForm + ' [name=reply]', 'Сделали: теперь это есть в профиле.\nСпасибо за идею!'); await page.fill(adminForm + ' [name=release_note]', 'v126');
    await layout(page, `${tag}: блок администрации`, `${pre}-5-admin`);
    await page.evaluate(() => { const b = document.querySelector('.overlay.show [data-idea-admin-form] [type=submit]'); b.scrollIntoView({ block: 'center' }); b.click(); b.click(); });
    await noted(page, P.id, /Сохранено/);
    const saved = await modalText(page);
    check(`${tag}: статус «Готово», версия и официальный ответ сохранены и показаны`, releaseShown && /Сохранено\. Автор получит уведомление/.test(saved) && saved.includes('Готово') && saved.includes('Выпущено: v126') && saved.includes('Ответ администрации') && saved.includes('Сделали: теперь это есть в профиле.')
      && admin(`select status || '|' || release_note || '|' || revision from gimi_v126_private.ideas where id = ${q(P.id)}`) === 'done|v126|2', saved);
    await page.locator(`${M} [data-idea-dismiss]`).click(); await noted(page, P.id, /Жалобы отклонены/);
    check(`${tag}: жалобы отклонены, идея остаётся`, admin(`select status from gimi_v126_private.reports where idea_id = ${q(P.id)}`) === 'dismissed' && /Жалобы отклонены/.test(await modalText(page)) && await page.evaluate(() => !document.querySelector('.overlay.show [data-idea-dismiss]')));
    const hideForm = `${M} [data-idea-hide-form]`;
    await page.locator(hideForm + ' [type=submit]').click(); await page.waitForTimeout(300);
    const noWhy = await page.evaluate(() => document.querySelector('.overlay.show [data-idea-moderation-error]')?.innerText || '');
    await page.fill(hideForm + ' [name=reason]', 'Реклама стороннего сервиса'); await page.locator(hideForm + ' [type=submit]').click(); await noted(page, P.id, /Идея скрыта/);
    const hidden = await modalText(page);
    check(`${tag}: скрытие требует причину; скрытая идея помечена, голосовать за неё нельзя`, /Укажи причину скрытия/.test(noWhy) && /Идея скрыта\. Автор получит уведомление с причиной/.test(hidden) && hidden.includes('Скрыта модератором') && hidden.includes('Реклама стороннего сервиса')
      && await page.evaluate(() => !document.querySelector('.overlay.show [data-idea-vote]') && !!document.querySelector('.overlay.show [data-idea-unhide]')) && admin(`select hidden_reason from gimi_v126_private.ideas where id = ${q(P.id)}`) === 'Реклама стороннего сервиса', [noWhy, hidden]);
    await layout(page, `${tag}: скрытая идея у администрации`, `${pre}-5-hidden`);
    /* гость и обычный пользователь не видят скрытую идею */
    const gs = await open(), guest = await gs.open(''); await ready(guest);
    await guest.evaluate(id => gimiIdeasV126.openIdea(id), P.id); await ideaReady(guest, P.id);
    const guestGone = await modalText(guest);
    await guest.evaluate(() => gimiIdeasV126.open()); await listReady(guest);
    check(`${tag}: гость не видит скрытую идею ни по ссылке из уведомления, ни в списке`, /Идея недоступна: её скрыли или удалили/.test(guestGone) && (await cards(guest)).join() === Q.id, guestGone);
    await gs.ctx.close();
    await page.locator(`${M} [data-idea-unhide]`).click(); await noted(page, P.id, /снова видна/);
    check(`${tag}: идея возвращена в список`, admin(`select hidden_at is null from gimi_v126_private.ideas where id = ${q(P.id)}`) === 't' && await page.evaluate(() => !!document.querySelector('.overlay.show [data-idea-vote]')));
    await page.evaluate(() => document.querySelector('.overlay.show .idea-events-v126').open = true);
    const history = await modalText(page);
    check(`${tag}: журнал изменений виден администрации`, /Статус: Новое → Готово/.test(history) && /Идея скрыта: Реклама стороннего сервиса/.test(history) && /Идея возвращена в список/.test(history) && /Жалобы отклонены/.test(history), history);
    check(`${tag}: сценарий администрации без ошибок страницы`, pageErrs(st).length === 0 && st.unhandled.length === 0, [pageErrs(st), st.unhandled]);
    await st.ctx.close();
    /* обычный пользователь: блока администрации нет */
    const us = await open({ startAs: b }), userPage = await us.open(''); await ready(userPage);
    await userPage.evaluate(id => gimiIdeasV126.openIdea(id), P.id); await ideaReady(userPage, P.id);
    const userHtml = await modalHtml(userPage);
    check(`${tag}: обычный пользователь не видит блок администрации, жалобы и идентификатор автора`, !/data-idea-admin|Управление · администрация|Служебно/.test(userHtml) && !userHtml.includes(a.id) && userHtml.includes('Выпущено:'));
    await us.ctx.close();
    /* автор: уведомление ведёт к идее */
    const as = await open({ startAs: a }), authorPage = await as.open(''); await ready(authorPage);
    const unread = num(`select count(*) from public.notifications where recipient_id = ${q(a.id)} and title like 'Идеи для Гимми%' and read_at is null`);
    await authorPage.evaluate(() => openNotifications()); await authorPage.waitForSelector('#noticePanelV36 #notificationsList', { timeout: 15000 }).catch(() => {}); await authorPage.waitForTimeout(600);
    let button = authorPage.locator('#noticePanelV36 button', { hasText: 'Открыть идею' });
    if (!await button.count()) { await authorPage.locator('#noticePanelV36 .notice-tabs-v36 button[aria-pressed=false]').click(); await authorPage.waitForTimeout(400); button = authorPage.locator('#noticePanelV36 button', { hasText: 'Открыть идею' }); }
    const noticeText = await modalText(authorPage);
    check(`${tag}: автор получил одно уведомление об идее с кнопкой «Открыть идею»`, unread === 1 && (await button.count()) === 1 && /Идеи для Гимми · идея снова опубликована/.test(noticeText), [unread, noticeText]);
    await layout(authorPage, `${tag}: уведомление об идее`, `${pre}-5-notice`);
    await button.first().click(); await ideaReady(authorPage, P.id);
    const opened = await modalText(authorPage);
    check(`${tag}: уведомление открывает идею со статусом и ответом и отмечается прочитанным`, opened.includes(P.title) && opened.includes('Готово') && opened.includes('Сделали: теперь это есть в профиле.') && /текст больше не меняется/.test(opened)
      && await authorPage.evaluate(() => !document.querySelector('.overlay.show [data-idea-edit], .overlay.show [data-idea-delete], .overlay.show [data-idea-admin]'))
      && num(`select count(*) from public.notifications where recipient_id = ${q(a.id)} and title like 'Идеи для Гимми%' and read_at is null`) === 0, opened);
    await layout(authorPage, `${tag}: идея с ответом администрации у автора`, `${pre}-5-author-idea`);
    await back(authorPage); await authorPage.waitForTimeout(600);
    check(`${tag}: стрелка «назад» из идеи возвращает к уведомлениям`, await authorPage.evaluate(() => !!document.querySelector('.overlay.show #noticePanelV36')));
    check(`${tag}: сценарий автора с уведомлением без ошибок страницы`, pageErrs(as).length === 0 && as.unhandled.length === 0, [pageErrs(as), as.unhandled]);
    await as.ctx.close();
  }
}

(async () => {
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    const modes = [{ tag: 'телефон 390', pre: 'm' }, { tag: 'телефон 320', pre: 's', context: { viewport: { width: 320, height: 640 } } }, { tag: 'телефон 430', pre: 'l', context: { viewport: { width: 430, height: 932 } } }, { tag: 'компьютер 1440', pre: 'd', desktop: true }]
      .filter(m => !process.env.MODE || process.env.MODE.split(',').includes(m.pre));
    for (const mode of modes) { try { await flow(browser, mode); } catch (error) { check(`${mode.tag}: сценарий прерван`, false, String(error.stack || error).split('\n').slice(0, 4).join(' | ')); } }
  } finally { await browser.close(); server.close(); calm(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
