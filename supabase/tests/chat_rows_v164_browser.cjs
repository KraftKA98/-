// Новый аудит, пп. 490, 631: переписка и список чатов как в мессенджере.
// День одной строкой, время внутри пузыря; действия — по «⋯», долгому нажатию и правой кнопке; сдвиг вправо — ответ;
// подсказка один раз; шапка у обоих чатов одна; список: кто, время, последнее сообщение, число.
const { chromium } = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8743), ORIGIN = `http://localhost:${PORT}/`, q = S.q;
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('FAIL  ' + name + ' — ' + JSON.stringify(extra)); } };
(async () => {
  const server = await S.serve(PORT), browser = await chromium.launch();
  const buyer = S.addUser('row490b'), seller = S.addUser('row490s');
  S.admin(`update public.profiles set display_name='Марина Белова' where id=${q(buyer.id)}; update public.profiles set display_name='Олег Седов' where id=${q(seller.id)}`);
  const wish = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, 'Велосипед городской', 'Нужен в хорошем состоянии', 'Электроника', 'Екатеринбург', 30000) returning id`).trim();
  const offer = S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(seller.id)}, 25000, 'Новый, гарантия год') returning id`).trim();
  const say = (who, body, ago) => { const id = S.runAs(who, `insert into public.messages (offer_id, sender_id, body) values (${q(offer)}, ${q(who.id)}, ${q(body)}) returning id`).trim(); S.admin(`update public.messages set created_at = now() - interval '${ago}' where id = ${q(id)}`); };
  say(seller, 'Добрый день! Велосипед в наличии', '1 day'); say(seller, 'Рама 19 дюймов', '23 hours 59 minutes'); say(buyer, 'Подойдёт. Гарантия есть?', '4 minutes'); say(seller, 'Гарантия год', '3 minutes'); say(seller, 'Могу привезти вечером', '2 minutes');
  const dm = S.runAs(seller, `select public.hochu_direct_chat_open_v237(${q(buyer.id)})`).trim();
  S.runAs(seller, `select public.hochu_direct_send_v237(${q(dm)}, 'Напишу, когда выеду')`);
  const open = async (who, context) => { const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop: !context.isMobile, context }), p = await st.open(); await p.waitForFunction(() => typeof offers !== 'undefined' && offers.length > 0 && !!user, null, { timeout: 30000 }); await S.settle(p, 8000, 600); return { st, p }; };
  const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 12000 }).then(() => true, () => false);
  const bubble = text => `#modal .bubble:has-text("${text}")`;
  const menu = p => p.evaluate(() => { const b = document.querySelectorAll('.bubble.is-open-v164'); return { n: b.length, text: b[0]?.firstChild ? b[0].innerText : '', buttons: b[0] ? [...b[0].querySelectorAll('.message-actions-v54 button')].map(x => ({ t: x.innerText.trim(), h: Math.round(x.getBoundingClientRect().height) })) : [] }; });
  /* Аудит 116, п. 643: ссылка, мессенджер и предоплата — предупреждение строкой над полем, а само поле остаётся на месте. */
  const steady = async (p, open, sizes) => {
    const bad = [];
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height });
      for (const [kind, id] of [['offer', offer], ['direct', dm]]) {
        await p.evaluate(open, [kind, id]); await until(p, k => !!document.querySelector((k === 'offer' ? '#chatMessages' : '#directMessagesV237') + ' .bubble') && !!document.querySelector('.chat-input-row-v137 textarea'), kind);
        for (const text of ['Смотри: https://example.com/lamp', 'Напиши мне в телеграм @ivan', 'Нужна предоплата на карту']) {
          await p.evaluate(t => { const f = document.querySelector('.chat-composer textarea[name=body]'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); f.focus(); document.execCommand('insertText', false, t); }, text);
          const shown = await until(p, () => !document.querySelector('.chat-composer [data-link-warning]').hidden);
          const at = await p.evaluate(() => { const r = e => e.getBoundingClientRect(), f = document.querySelector('.chat-composer'), t = r(f.querySelector('textarea[name=body]')), row = r(f.querySelector('.chat-input-row-v137')), w = r(f.querySelector('[data-link-warning]')), m = r(document.getElementById('modal')), b = r(f);
            return { side: Math.round(row.left - b.left), inside: t.left >= m.left && t.right <= m.right && t.top >= b.top && t.bottom <= Math.min(m.bottom, innerHeight), above: w.top < t.top && w.left >= b.left - 1 && w.right <= b.right + 1, scroll: f.scrollLeft, wide: f.scrollWidth - f.clientWidth, t: [t.left, t.right, t.top, t.bottom].map(Math.round) }; });
          if (!shown || at.side !== 0 || !at.inside || !at.above || at.scroll || at.wide > 0) bad.push([width, height, kind, text, shown, at]);
        }
      }
    }
    check(`п. 643: ${sizes.map(x => x.join('×')).join(', ')} — предупреждение над полем, поле с текстом целиком в окне в обоих чатах`, !bad.length, bad.slice(0, 3));
  };
  const openEither = ([kind, id]) => { closeModal(); return kind === 'offer' ? openChat(id) : openDirectChatV237(id); };
  try {
    /* ---------- телефон ---------- */
    let { st, p } = await open(buyer, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await p.evaluate(() => { navigate('inbox'); switchInboxV237('direct'); });
    await until(p, () => !!document.querySelector('#directChatListV237 .inbox-row-v158'));
    const row = await p.evaluate(() => { const r = document.querySelector('#directChatListV237 .inbox-row-v158'); return { t: r.innerText.replace(/\s+/g, ' ').trim(), n: r.querySelector('.attention-count-v97')?.textContent, h: Math.round(r.getBoundingClientRect().height), wide: document.documentElement.scrollWidth > innerWidth }; });
    check('п. 631: личный чат — строка: имя, время, последнее сообщение, число', /Олег Седов/.test(row.t) && /\d\d:\d\d/.test(row.t) && /Напишу, когда выеду/.test(row.t) && row.n === '1' && row.h < 90 && !row.wide, row);
    await p.evaluate(() => switchInboxV237('offers')); await until(p, () => !!document.querySelector('#chatList .inbox-row-v158'));
    const thing = await p.evaluate(() => { const r = document.querySelector('#chatList .inbox-row-v158'); return { art: !!r.querySelector('.inbox-av-v158.is-thing :is(svg,img)'), t: r.innerText.replace(/\s+/g, ' ') }; });
    check('п. 631: чат по предложению — картинка вещи, имя, товар и последняя реплика', thing.art && /Олег Седов/.test(thing.t) && /Велосипед городской/.test(thing.t) && /Могу привезти вечером/.test(thing.t), thing);

    await p.evaluate(id => openChat(id), offer); await until(p, () => document.querySelectorAll('#chatMessages .bubble').length === 5);
    const look = await p.evaluate(() => ({
      days: [...document.querySelectorAll('.chat-day-v164')].map(x => x.textContent), times: [...document.querySelectorAll('.bubble time')].map(x => x.textContent),
      links: [...document.querySelectorAll('.message-actions-v54')].filter(x => x.offsetParent).length, next: [...document.querySelectorAll('.bubble')].map(x => x.classList.contains('is-next-v164')),
      head: document.querySelector('.chat-head-v157')?.innerText.replace(/\s+/g, ' '), wide: document.getElementById('modal').scrollWidth > document.getElementById('modal').clientWidth }));
    check('п. 490: дни строками «Вчера», «Сегодня»; в пузыре только время', look.days.join() === 'Вчера,Сегодня' && look.times.length === 5 && look.times.every(t => /^\d\d:\d\d$/.test(t)), look);
    check('под сообщениями нет ссылок, подряд от одного человека — плотнее', look.links === 0 && look.next.join() === 'false,true,false,false,true', look);
    const tip = await until(p, () => /Удержи сообщение/.test(document.querySelector('#modal .chat-composer [data-chat-hint]')?.innerText || '')) && await p.evaluate(() => {
      const box = s => document.querySelector(s).getBoundingClientRect(), t = box('[data-chat-hint]'), f = box('#modal .chat-composer textarea[name=body]'), last = [...document.querySelectorAll('#modal .chat .bubble')].pop().getBoundingClientRect();
      return t.height > 0 && t.bottom <= f.top + 1 && last.bottom <= t.top + 1 && !/Удержи/.test(document.querySelector('.toast')?.innerText || ''); });
    check('подсказка про удержание — над полем ввода и под последним сообщением (п. 697)', tip);
    /* долгое нажатие */
    const frames = (n = 2) => p.evaluate(n => new Promise(r => { const go = () => (n-- > 0 ? requestAnimationFrame(go) : r()); go(); }), n);
    const still = text => p.locator(bubble(text)).evaluate(x => new Promise(r => { let was = '', same = 0; const go = () => { const b = x.getBoundingClientRect(), now = b.top + '/' + b.left; same = now === was ? same + 1 : 0; was = now; if (same > 5) r(); else requestAnimationFrame(go); }; go(); }));
    const longer = () => p.evaluate(() => new Promise(r => setTimeout(r, 520))); // дольше порога удержания: проверяем, что НЕ произошло
    const spot = async text => { await p.locator(bubble(text)).evaluate(x => x.scrollIntoView({ block: 'center' })); await still(text); const b = await p.locator(bubble(text)).boundingBox(); return { x: b.x + 30, y: b.y + 18 }; };
    const cdp = await st.ctx.newCDPSession(p), touch = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
    await until(p, () => !!window.gimmiMessage && !!window.gimmiMotion); let at = await spot('Гарантия год'); await touch('touchStart', at); await until(p, () => !!document.querySelector('.bubble.is-open-v164')); await touch('touchEnd'); await still('Гарантия год');
    let m = await menu(p);
    check('удержал сообщение — действия под ним: «Ответить», «Закрепить», «Копировать», «Пожаловаться», по 44 px', m.n === 1 && /Гарантия год/.test(m.text) && ['Ответить', 'Закрепить', 'Копировать', 'Пожаловаться'].every(t => m.buttons.some(b => b.t === t && b.h >= 44)), m);
    await p.locator(bubble('Гарантия год') + ' .message-actions-v54 button', { hasText: 'Ответить' }).click();
    check('«Ответить» — цитата над полем, действия закрылись', await until(p, () => /Гарантия год/.test(document.querySelector('[data-reply-draft-v54]')?.innerText || '') && !document.querySelector('.bubble.is-open-v164')));
    await p.evaluate(() => document.querySelector('[data-reply-draft-v54] button').click());
    await p.waitForFunction(() => !document.querySelector('.toast.show'), null, { timeout: 9000 }).catch(() => null); // подсказка лежит поверх нижних сообщений
    /* короткое касание ничего не раскрывает, сдвиг вправо — ответ */
    at = await spot('Рама 19'); await touch('touchStart', at); await touch('touchEnd'); await longer();
    check('короткое касание ничего не раскрывает', (await menu(p)).n === 0);
    at = await spot('Могу привезти'); await touch('touchStart', at); for (let i = 1; i <= 12; i++) { await touch('touchMove', { x: at.x + i * 10, y: at.y }); await frames(1); } await touch('touchEnd');
    check('сдвинул вправо — ответ на это сообщение, пузырь вернулся на место', await until(p, () => /Могу привезти вечером/.test(document.querySelector('[data-reply-draft-v54]')?.innerText || '') && ![...document.querySelectorAll('.bubble')].some(b => b.style.transform)), await p.evaluate(() => document.querySelector('[data-reply-draft-v54]')?.innerText));
    await p.evaluate(() => document.querySelector('[data-reply-draft-v54] button')?.click());
    at = await spot('Могу привезти'); await touch('touchStart', at); for (let i = 1; i <= 3; i++) { await touch('touchMove', { x: at.x + i * 8, y: at.y }); await frames(3); } await frames(10); await touch('touchEnd'); await longer();
    check('чуть сдвинул и отпустил — ответа нет', await p.evaluate(() => !document.querySelector('[data-reply-draft-v54]')));
    /* второй чат: та же шапка, подсказки больше нет */
    await p.evaluate(() => { document.querySelector('.toast')?.remove(); closeModal(); }); await p.evaluate(id => openDirectChatV237(id), dm); await until(p, () => !!document.querySelector('#directMessagesV237 .bubble') && !!document.querySelector('.chat-head-v157'));
    check('личный чат: у кнопки со стрелкой есть имя «Отправить сообщение»; подсказка прошлого чата не осталась (п. 697)', await until(p, () => document.querySelector('#modal .chat-composer [type=submit]')?.getAttribute('aria-label') === 'Отправить сообщение') && !(await p.$('[data-chat-hint]')));
    const second = await p.evaluate(() => ({ head: document.querySelector('.chat-head-v157')?.innerText.replace(/\s+/g, ' ').trim(), profile: !!document.querySelector('.chat-head-v157 .dm-profile-link'), toast: /Удержи/.test(document.querySelector('.toast.show')?.innerText || ''),
      order: [...document.querySelectorAll('.chat-composer :is(.dm-attachment-row,textarea,.voice-start-v55,[type=submit])')].filter(x => x.offsetParent).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map(x => x.matches('textarea') ? 'поле' : x.matches('[type=submit]') ? 'отправить' : x.matches('.voice-start-v55') ? 'голос' : 'файл') }));
    check('личный чат: имя в шапке открывает профиль; порядок у поля — файл, поле, голос, отправить; подсказки второй раз нет', /^Олег Седов/.test(second.head) && second.profile && second.order.join() === 'файл,поле,голос,отправить' && !second.toast, second);
    await p.locator('#modal [data-safe-open-v143]').click();
    const safety = await p.evaluate(() => {
      const button = document.querySelector('#modal [data-safe-fold-v143]'), panel = document.querySelector('#modal .safe-body-v143');
      const a=button.getBoundingClientRect(), r=panel.getBoundingClientRect();
      return { top:a.bottom<=r.top+1, full:panel.scrollHeight<=panel.clientHeight+1, compact:r.height<=170, list:panel.querySelectorAll('li').length, name:button.textContent };
    });
    check('личный чат: кнопка сворачивания над компактной памяткой', safety.top&&safety.full&&safety.compact&&safety.list===4&&safety.name==='Понятно, свернуть', safety);
    await p.locator('#modal [data-safe-fold-v143]').click();
    check('личный чат: памятка свернулась', await p.locator('#modal .safe-body-v143').isHidden());
    await steady(p, openEither, [[390, 844], [360, 640], [390, 430]]);
    await p.evaluate(id => openDirectChatV237(id), dm); await until(p, () => !!document.querySelector('#modal .chat-composer textarea[name=body]')); await st.ctx.setOffline(true);
    await p.fill('#modal .chat-composer textarea[name=body]', 'Буду к шести'); await p.click('#modal .chat-composer [type=submit]');
    const lost = await until(p, () => !!document.querySelector('#modal [data-chat-retry-v137]')) && await p.evaluate(() => document.querySelector('#modal [data-chat-network-v137]').innerText + (document.querySelector('#modal .chat-composer [data-submit-feedback-v52]')?.innerText || ''));
    check('без сети: одна фраза без повторов и двойной точки (п. 660, UX-012)', /^Нет сети\. Текст сохранён на этом устройстве\.\s*Повторить$/.test(lost) && !/\.\./.test(lost), lost); await st.ctx.setOffline(false);
    check('телефон: ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();

    /* ---------- аудит 164.3.118, п. 850: список всегда одного вида, видно загрузку и сбой ---------- */
    for (const context of [{ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, { viewport: { width: 1366, height: 860 } }]) {
      const w = context.viewport.width, slow = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer, desktop: w > 700, context }); let delay = 1500, down = false;
      await slow.ctx.route(/\/rest\/v1\//, async route => { if (down) return route.abort(); if (delay && route.request().method() !== 'OPTIONS') await new Promise(r => setTimeout(r, delay)); await route.fallback(); });
      /* каждый вид списка, пока он на экране: пусто, загрузка, строки, прежняя карточка */
      await slow.ctx.addInitScript(() => { window.seenList = []; const look = () => { const l = document.getElementById('chatList'); if (l && !l.hidden && l.checkVisibility()) { const t = l.innerText.trim(), s = /Открыть переписку →|Заявка/.test(t) ? 'старый' : !t ? 'пусто' : l.querySelector('.inbox-wait-v164') ? 'заготовка' : l.querySelector('.inbox-row-v158') ? (/Не удалось/.test(t) ? 'строки и сбой' : 'строки') : /Загружаем/.test(t) ? 'загрузка' : /Не удалось/.test(t) ? 'сбой' : t.slice(0, 60); if (window.seenList.at(-1) !== s) window.seenList.push(s); } requestAnimationFrame(look); }; requestAnimationFrame(look); });
      const page = await slow.open(), told = () => page.evaluate(() => window.seenList.splice(0)), full = /Олег Седов[^]*Могу привезти вечером/;
      const list = () => page.evaluate(() => document.getElementById('chatList').innerText), has = re => until(page, r => new RegExp(r).test(document.getElementById('chatList').innerText), re.source);
      await until(page, () => typeof switchInboxV237 === 'function' && !!user); await page.evaluate(() => { navigate('inbox'); switchInboxV237('offers'); });
      const first = await has(full), way = await told();
      check(`п. 850, ${w}: первый вход, ответ через 1,5 с — загрузка и строки, без пустоты и старых карточек`, first && way.includes('строки') && way.some(x => ['загрузка', 'заготовка'].includes(x)) && !way.includes('пусто') && !way.includes('старый'), { way, text: first ? '' : await list() });
      await page.evaluate(() => navigate('home')); await S.settle(page, 9000, 600); await told();
      await page.evaluate(() => { gData.invalidate('messages'); navigate('inbox'); switchInboxV237('offers'); }); await S.settle(page, 9000, 600); const again = await told();
      check(`п. 850, ${w}: повторный вход — прежний список держится, пока не придёт новый`, again.join() === 'строки', again);
      await page.evaluate(() => navigate('home')); await S.settle(page, 6000, 500); down = true; delay = 0; await told(); await page.evaluate(() => { gData.invalidate('messages'); navigate('inbox'); switchInboxV237('offers'); });
      const lostNow = await has(/Не удалось обновить чаты/), lostText = await list(), lostWay = await told();
      check(`п. 850, ${w}: связи нет — прежние строки, «Не удалось обновить чаты» и «Повторить»`, lostNow && full.test(lostText) && /Повторить/.test(lostText) && !lostWay.includes('старый') && !lostWay.includes('пусто'), { lostWay, lostText });
      if (process.argv[2]) await page.screenshot({ path: `${process.argv[2]}/850-fail-${w}.png` });
      down = false; await page.click('#chatList [data-action="inbox-retry"]');
      check(`п. 850, ${w}: «Повторить» убирает строку о сбое, строки на месте`, await until(page, () => !/Не удалось/.test(document.getElementById('chatList').innerText)) && full.test(await list()));
      /* с самого начала сервер не отвечает: загрузка, через 8 секунд — слова о сбое, а не пустая страница */
      down = true; await page.reload().catch(() => null); await until(page, () => typeof switchInboxV237 === 'function' && !!user); await page.evaluate(() => { navigate('inbox'); switchInboxV237('offers'); });
      check(`п. 850, ${w}: свои данные не пришли — строка о сбое с кнопкой`, await has(/Не удалось обновить чаты[^]*Повторить/) && !(await told()).includes('пусто'), await list());
      down = false; await page.click('#chatList [data-action="inbox-retry"]');
      check(`п. 850, ${w}: связь вернулась, «Повторить» — список на месте`, await has(full), await list());
      await slow.ctx.close();
    }

    /* ---------- компьютер ---------- */
    ({ st, p } = await open(seller, { viewport: { width: 1280, height: 860 } }));
    await p.evaluate(id => openChat(id), offer); await until(p, () => document.querySelectorAll('#chatMessages .bubble').length === 5);
    const dots = bubble('Подойдёт') + ' [data-action="msg-menu"]', shade = () => p.locator(dots).evaluate(x => Number(getComputedStyle(x).opacity));
    const before = await shade(); await p.locator(bubble('Подойдёт')).hover(); const seen = await p.waitForFunction(q => Number(getComputedStyle(q).opacity) > 0.5, await p.locator(dots).elementHandle(), { timeout: 3000 }).then(() => true, () => false);
    check('компьютер: «⋯» появляется при наведении', before === 0 && seen, { before });
    await p.locator(dots).click(); m = await menu(p); const label = await p.locator(dots).getAttribute('aria-expanded');
    check('«⋯» раскрывает действия, об этом знает экранный чтец', m.n === 1 && label === 'true', { m, label });
    await p.keyboard.press('Escape');
    check('Escape закрывает действия, а не переписку', (await menu(p)).n === 0 && await p.evaluate(() => document.getElementById('overlay').classList.contains('show') && document.activeElement.classList.contains('msg-more-v164')));
    await p.locator(bubble('Подойдёт')).click({ button: 'right', position: { x: 20, y: 12 } });
    check('правая кнопка открывает те же действия', (await menu(p)).n === 1);
    await p.locator(bubble('Подойдёт') + ' [data-action="msg-copy"]').click();
    check('«Копировать» кладёт текст в буфер', await p.evaluate(async () => { for (let n = 0; n < 60; n++) { if ((await navigator.clipboard.readText()) === 'Подойдёт. Гарантия есть?') return true; await new Promise(r => setTimeout(r, 100)); } return false; }));
    await p.locator(bubble('Подойдёт')).hover(); await p.locator(dots).click(); await p.locator(bubble('Подойдёт') + ' .message-actions-v54 button', { hasText: 'Закрепить' }).click();
    check('«Закрепить» закрепляет сообщение', await until(p, () => /Закреплённые сообщения \(1\)/.test(document.getElementById('chatPinsV54')?.innerText || '')));
    await steady(p, openEither, [[1280, 860]]);
    check('компьютер: ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();
  } finally { await browser.close(); server.close?.(); }
  console.log(`chat_rows_v164: пройдено ${pass}, не пройдено ${fail}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
