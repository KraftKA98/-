// ГИММИ 164.3.87 (аудит, п. 041): карточка желания собирается сразу целиком, и после показа её меняет один модуль.
// 1) Повторная отрисовка главной и каталога: на готовых карточках не меняется ничего, кроме появления (premium-v64), присутствия и фото.
// 2) Данные пришли позже: часть появляется на своём месте одна, обновляется и убирается; фокус на карточке не теряется.
// 3) Сбой одного источника не оставляет без ленты.
// 4) Новый аудит, пп. 402 и 411: число предложений — метка словами; плитки ленты одной высоты (фото → название → цена → город).
// 5) Новый аудит, п. 413: кнопки продавца под карточкой подборки — не ниже 44 px, значок часов виден.
// 6) Новый аудит, п. 601: у фото, которое ждёт прокрутки, блик не бежит; после прокрутки загружены все фото.
// 7) Новый аудит, п. 543: цена на карточке (главная и «Мои дела») — та, что в базе; значки разметки в названии — обычный текст.
// 8) Аудит 116, п. 683: на плитке «до 4 000 ₽» — бюджет, а не цена товара; без бюджета — «Бюджет не указан».
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8995), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('cm1b' + n), seller = S.addUser('cm1s' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status)
      select ${q(buyer.id)},'Карточка '||g||' <b>${n}</b>','Описание',(array['Спорт','Электроника','Мебель','Услуги'])[g],'Екатеринбург',1000*g,now()+interval '10 days','open' from generate_series(1,4) g;
    insert into public.offers (request_id,seller_id,price,description) select id,${q(seller.id)},900,'Есть в наличии' from public.requests where buyer_id=${q(buyer.id)} and title like 'Карточка 1 %';
    set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 900))); if (!ok) failed++; };
  /* Что изменилось на уже показанных карточках. Появление ставит класс, стиль и отметку; присутствие и фото — живые данные. */
  const watch = p => p.evaluate(() => {
    window.cardChanges = []; window.cardWatch?.disconnect();
    window.cardWatch = new MutationObserver(list => { for (const r of list) {
      const el = r.target.nodeType === 1 ? r.target : r.target.parentElement, card = el?.closest?.('.wish-card');
      if (!card?.isConnected || el.closest('.presence-v41,.request-cover')) continue;
      if (el === card && ['data-reveal-v64', 'class', 'style'].includes(r.attributeName)) continue;
      window.cardChanges.push(r.type + ' ' + (r.attributeName || '') + ' ' + (el.getAttribute('class') || el.tagName));
    } });
    window.cardWatch.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  const changes = p => p.evaluate(() => window.cardChanges);
  /* Новый аудит, п. 543: что стоит на карточках этого покупателя — цена и название как текст. Сверяем с базой. */
  const real = Object.fromEntries(S.admin(`select id || '=' || budget::numeric::bigint || '=' || title from public.requests where buyer_id=${q(buyer.id)}`).split('\n').map(x => { const [id, sum, ...t] = x.split('='); return [id, { price: 'до ' + Number(sum).toLocaleString('ru-RU') + ' ₽', title: t.join('=') }]; }));
  const cards = (p, box) => p.evaluate(sel => [...document.querySelectorAll(sel + ' .wish-card[data-wish-id]')].map(c => ({ id: c.dataset.wishId, price: c.querySelector('.wish-budget strong')?.textContent.replace(/\s/g, ' '), title: c.querySelector('h3').textContent, tags: c.querySelector('h3').children.length })), box);
  const exact = list => list.filter(c => real[c.id]).map(c => ({ ...c, want: real[c.id].price.replace(/\s/g, ' '), name: real[c.id].title }));
  try {
    for (const [who, person] of [['покупатель', buyer], ['продавец', seller]]) {
      const st = await S.openBrowser(browser, { origin, startAs: person }), p = await st.open();
      await p.waitForSelector('#homeRequests .wish-card[data-wish-id]', { timeout: 20000 }); await S.settle(p, 12000, 1200);
      await watch(p); await p.evaluate(() => renderHomeFeed()); await S.settle(p, 8000, 900);
      const home = await changes(p), whole = await p.evaluate(() => [...document.querySelectorAll('#homeRequests .wish-card')].every(c => c.querySelector('.state-chip-v121') && !c.querySelector('.ring-v76,.first-v77') && c.querySelector('.wish-footer .action-icon svg') && c.querySelector('.empty-cover-v56[role=img][aria-label] svg')));
      check(who + ', главная: карточка собрана целиком и после показа не меняется', whole && !home.length, { whole, home: home.slice(0, 12), n: home.length });
      const front = exact(await cards(p, '#homeRequests'));
      check(who + ', главная: цена на карточке — та, что указал покупатель (п. 543)', front.length > 0 && front.every(c => c.price === c.want), front);
      check(who + ', главная: значки разметки в названии — обычный текст (п. 543)', front.length > 0 && front.every(c => c.title === c.name && /<b>\d+<\/b>$/.test(c.title) && c.tags === 0), front);
      await p.evaluate(() => navigate('catalog')); await p.waitForSelector('#catalogRequests .g-wish--row', { timeout: 20000 }); await S.settle(p, 12000, 1200);
      await watch(p); await p.evaluate(() => renderCatalog()); await S.settle(p, 8000, 900);
      const rows = await changes(p);
      check(who + ', каталог: строка собрана целиком и после показа не меняется', !rows.length, { n: rows.length, rows: rows.slice(0, 12) });
      if (person === buyer) {
        await p.evaluate(() => { navigate('activity'); activityMode = 'requests'; renderActivity(); }); await p.waitForSelector('#activityContent .offer-rows-v164'); await p.evaluate(() => { document.getElementById('activityContent').innerHTML = requests.filter(r => r.buyer_id === user.id).map(requestCard).join(''); gimmiCard.paint(); }); /* «Мои дела» — строками (аудит 116, п. 689); полная карточка — запасной вид, если строки не загрузились */ await p.waitForSelector('#activityContent .g-wish--full'); await S.settle(p, 8000, 900);
        const full = await p.evaluate(() => [...document.querySelectorAll('#activityContent .g-wish--full')].map(c => [c.querySelector('h3').textContent.slice(0, 10), c.querySelector('.state-chip-v121')?.dataset.stateV121, c.querySelector('.wish-footer > .btn.block').textContent.trim(), c.dataset.whoV160]));
        const own = exact(await cards(p, '#activityContent'));
        check('«Мои дела»: цена на каждой карточке — та, что в базе (п. 543)', own.length === 4 && own.every(c => c.price === c.want) && new Set(own.map(c => c.price)).size === 4, own);
        check('«Мои дела»: значки разметки в названии — обычный текст (п. 543)', own.length === 4 && own.every(c => c.title === c.name && c.tags === 0), own);
        check('«Мои дела»: у желания с предложением — «Выбери предложение» и своя кнопка', full.length === 4 && full.some(x => x[1] === 'wish_choose' && x[3] === 'you' && !/Открыть/.test(x[2])) && full.filter(x => x[1] === 'wish_wait' || x[3] === 'sellers').length === 3, full);
      }
      check(who + ': ошибок страницы нет', !st.pageErrors.length && !st.unhandled.length, st.pageErrors.concat(st.unhandled));
      await st.ctx.close();
    }

    /* ---------- данные приходят позже показа ---------- */
    const st = await S.openBrowser(browser, { origin, startAs: seller }), p = await st.open();
    await p.waitForSelector('#homeRequests .wish-card[data-wish-id]', { timeout: 20000 }); await S.settle(p, 12000, 1200);
    const late = await p.evaluate(async () => {
      const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), card = document.querySelector('#homeRequests .wish-card'), id = card.dataset.wishId, out = {};
      const plaque = text => r => (r.id === id ? `<button type="button" data-sv151-plaque="${id}">${text}</button>` : '');
      card.focus();
      gimmiCard.from('group', plaque('Ещё 2 покупателя')); await frame();
      const first = card.querySelector('[data-sv151-plaque]'); out.place = first?.previousElementSibling?.className; out.text = first?.textContent; out.all = document.querySelectorAll('#homeRequests [data-sv151-plaque]').length;
      gimmiCard.paint(); await frame(); out.same = card.querySelector('[data-sv151-plaque]') === first;
      gimmiCard.from('group', plaque('Ещё 3 покупателя')); await frame(); out.next = [...card.querySelectorAll('[data-sv151-plaque]')].map(x => x.textContent);
      gimmiCard.from('group', () => ''); await frame(); out.gone = !card.querySelector('[data-sv151-plaque]');
      out.focus = document.activeElement === card && card.isConnected;
      return out;
    });
    check('данные пришли позже: часть на своём месте, одна, обновляется и убирается, фокус на карточке цел', late.place === 'wish-meta' && late.text === 'Ещё 2 покупателя' && late.all === 1 && late.same && late.next.join() === 'Ещё 3 покупателя' && late.gone && late.focus, late);
    const broken = await p.evaluate(async () => {
      let calls = 0;
      gimmiCard.from('unit', () => { calls++; throw new Error('проверка'); });
      renderHomeFeed(); await new Promise(r => setTimeout(r, 300));
      return { calls, cards: document.querySelectorAll('#homeRequests .wish-card h3').length, price: document.querySelector('#homeRequests .wish-budget strong')?.textContent };
    });
    const none = await p.evaluate(() => { const r = { ...requests[0], budget: null }, text = html => { const t = document.createElement('div'); t.innerHTML = html; return t.querySelector('.wish-budget').textContent; }; return [gimmiCard.html(r, 'tile'), gimmiCard.html(r, 'row'), gimmiCard.early(r, null)].map(text); });
    check('без бюджета плитка, строка и ранняя карточка пишут одно: «Бюджет не указан»', none.every(x => /Бюджет не указан$/.test(x)), none);
    check('сбой одного источника не оставляет без ленты', broken.calls > 0 && broken.cards >= 4 && /\d/.test(broken.price || ''), broken);
    await st.ctx.close();

    /* ---------- новый аудит, пп. 402 и 411: метка словами и одинаковые плитки ---------- */
    {
      const crypto = require('crypto'), calm = () => { try { S.admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch { /* ignore: таблиц счётчиков на стенде может не быть */ } };
      S.admin(`update auth.users set created_at = now() - interval '30 days' where id = ${q(buyer.id)}`);
      const corp = S.admin(`set session_replication_role=replica; insert into public.requests (buyer_id,title,description,category,city,budget,quantity,expires_at,status)
        values (${q(buyer.id)},'Карточка заказ компании ${n} с очень длинным названием на три строки текста','Описание','Подарки и сувениры','Екатеринбург',12500000,50,now()+interval '10 days','open') returning id`).split('\n')[0];
      S.admin(`set session_replication_role=replica; insert into gimi_v145_private.corp_requests (request_id,buyer_id,quantity,budget_mode,need_by,need_invoice,vat,need_upd,company_name,inn,contact_name)
        values (${q(corp)},${q(buyer.id)},50,'total',current_date+20,true,'with',true,'ООО Проверка','7707083893','Иван'); set session_replication_role=origin`);
      calm();
      const group = S.rpc(buyer, 'hochu_crowd_v43', { p_action: 'create', p_data: { token: crypto.randomUUID(), title: 'Карточка вместе ' + n, category: 'Электроника', city: 'Екатеринбург', description: 'Бренд / марка: Apple', target: 8, days: 14, wanted_price: null, image_paths: [] } }).id;
      calm();
      const measure = page => page.evaluate(tag => {
        const box = el => { const r = el?.getBoundingClientRect(); return r && r.width && r.height ? { x: r.left, y: r.top, r: r.right, b: r.bottom, h: r.height } : null; };
        const shown = el => !!el && getComputedStyle(el).display !== 'none' && !!box(el);
        return [...document.querySelectorAll('#homeRequests > .card')].map(c => {
          const mark = c.querySelector(':scope > .wmark-v164'), cover = c.querySelector(':scope > :is(.request-cover,.crowd-cover-v44,.empty-cover-v56)'), h3 = c.querySelector('h3'), price = c.querySelector('.wish-budget'), city = c.querySelector('.wish-meta');
          const others = [...c.querySelectorAll('.request-cover *, :scope > *')].filter(x => x !== mark && getComputedStyle(x).position === 'absolute' && shown(x) && !x.contains(mark));
          const m = box(mark), hit = m && others.some(x => { const o = box(x); return o.x < m.r - 1 && o.r > m.x + 1 && o.y < m.b - 1 && o.b > m.y + 1; });
          return { title: h3?.textContent.slice(0, 26), own: (h3?.textContent || '').includes(tag), h: c.offsetHeight, mark: shown(mark) ? mark.textContent : '', inside: !m || (m.x >= box(c).x && m.r <= box(c).r + 0.5 && m.y >= box(cover).y - 1 && m.b <= box(cover).b), cut: !!mark && mark.scrollWidth > mark.clientWidth + 1, hit: !!hit,
            order: [cover, h3, price, city].map(x => Math.round(box(x)?.y)), price: price?.textContent.trim().replace(/\s+/g, ' '), priceRows: price?.offsetHeight || 0,
            /* аудит 116, п. 683: «до» перед бюджетом, сумма целиком в плитке */
            sumOut: c.matches('.wish-card') && box(price?.querySelector('strong'))?.r > box(c).r - 8,
            hidden: [...c.querySelectorAll('.corp-card-v145,.ring-v76,.first-v77')].filter(shown).length, crowd: c.classList.contains('crowd-card-v44'),
            /* вся плитка совместной покупки по-прежнему нажимается: её накрывает кнопка с ценой */
            press: !c.classList.contains('crowd-card-v44') || document.elementFromPoint((box(cover).x + box(cover).r) / 2, (box(cover).y + box(cover).b) / 2)?.closest('.wish-budget,.card') === price || box(cover).y < 0 || box(cover).b > innerHeight };
        });
      }, String(n));
      const even = list => Math.max(...list.map(x => x.h)) - Math.min(...list.map(x => x.h)) <= 1;
      const sorted = list => list.every(x => x.order.every((y, i) => !i || y > x.order[i - 1]));
      for (const [width, dark] of [[390, false], [320, true], [820, false], [1280, false]]) {
        const st2 = await S.openBrowser(browser, { origin, startAs: seller, desktop: width > 900, context: { viewport: { width, height: 844 } } });
        if (dark) await st2.ctx.addInitScript(() => { try { localStorage.setItem('gimi-theme-v78', 'dark'); } catch { /* ignore: хранилище закрыто — тема останется светлой */ } });
        const p2 = await st2.open();
        await p2.waitForSelector('#homeRequests .wish-card[data-wish-id]', { timeout: 20000 }); await S.settle(p2, 12000, 1200);
        await p2.evaluate(() => { document.querySelector('#homeRequests').scrollIntoView({ block: 'start' }); for (const c of document.querySelectorAll('#homeRequests > .card')) { c.style.animation = 'none'; c.style.transform = 'none'; } });
        await p2.waitForFunction(() => document.querySelectorAll('#homeRequests > .crowd-card-v44').length > 0, null, { timeout: 15000 }); await S.settle(p2, 6000, 600);
        const tiles = await measure(p2), mine = tiles.filter(x => x.own), marks = mine.filter(x => !x.crowd).map(x => x.mark).sort();
        check(`плитки, ${width} px: предложения — метка словами, без предложений — «Будь первым»`, marks.join('|') === ['1 предложение', 'Будь первым', 'Будь первым', 'Будь первым', 'Будь первым'].join('|'), marks);
        check(`плитки, ${width} px: метка на фото, не обрезана и ни на что не наезжает`, tiles.every(x => x.inside && !x.cut && !x.hit), tiles.filter(x => !x.inside || x.cut || x.hit));
        check(`плитки, ${width} px: все одной высоты — желание, заказ компании и совместная покупка`, mine.length >= 6 && mine.some(x => x.crowd) && even(tiles), tiles.map(x => [x.title, x.h]));
        check(`плитки, ${width} px: фото → название → цена → город`, sorted(tiles), tiles.filter(x => !sorted([x])).map(x => [x.title, x.order]));
        check(`плитки, ${width} px: цена и её единица не обрезаны (до двух строк); срок, счёт и НДС заказа компании и старые метки не показаны`, tiles.every(x => x.priceRows <= 46 && !x.hidden), tiles.filter(x => x.priceRows > 46 || x.hidden));
        check(`плитки, ${width} px: без цены — «Цена обсуждается»`, mine.some(x => x.crowd && /^Цена обсуждается/.test(x.price)) && !tiles.some(x => /Не указана/.test(x.price)) && tiles.every(x => x.press), mine.filter(x => x.crowd));
        check(`плитки, ${width} px: у желания «до 1 000 ₽», у группы «до» нет, миллионы не обрезаны (п. 683)`, mine.filter(x => !x.crowd).every(x => /^(Общий бюджет|Бюджет покупателя)?до \d/.test(x.price)) && mine.some(x => /до 12 500 000 ₽/.test(x.price)) && !tiles.some(x => x.sumOut || (x.crowd && /до \d/.test(x.price))), mine.map(x => [x.price, x.sumOut]));
        if (width === 320) {
          /* сотня предложений: на самой узкой плитке метка читается целиком */
          const many = await p2.evaluate(async () => {
            const card = document.querySelector('#homeRequests .wish-card[data-wish-id]'), id = card.dataset.wishId;
            wishActivityV32.set(id, { ...wishActivityV32.get(id), offer_count: 150 }); gimmiCard.paint();
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            const mark = card.querySelector(':scope > .wmark-v164'), a = mark.getBoundingClientRect(), b = card.getBoundingClientRect();
            return { text: mark.textContent, fits: mark.scrollWidth <= mark.clientWidth + 1 && a.right <= b.right, one: card.querySelectorAll('.wmark-v164').length };
          });
          check('плитки, 320 px: «99+ предложений» помещается целиком', many.text === '99+ предложений' && many.fits && many.one === 1, many);
        }
        if (width === 390) {
          /* число на плитке — то же, что внутри желания */
          const same = await p2.evaluate(async () => {
            const card = [...document.querySelectorAll('#homeRequests .wish-card[data-wish-id]')].find(c => /^\d/.test(c.querySelector(':scope > .wmark-v164')?.textContent || ''));
            const tile = card.querySelector(':scope > .wmark-v164').textContent; showRequest(card.dataset.wishId);
            for (let i = 0; i < 60 && !/предложени/.test(document.querySelector('[data-wish-activity]:not(.wish-card *)')?.textContent || ''); i++) await new Promise(r => setTimeout(r, 100));
            return { tile, inside: [...document.querySelectorAll('[data-wish-activity]')].filter(x => !x.closest('.wish-card')).map(x => x.querySelector('b')?.textContent.trim())[0] };
          });
          check('плитка и окно желания показывают одно и то же число предложений', same.tile === '1 предложение' && same.inside === same.tile, same);
        }
        if (width === 390 || width === 320) {
          /* 164.3.112: списком карточка группы и желания — компактная, цена и участники по одному разу, нажимается целиком */
          await p2.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); gimmiLook.set('list'); });
          await p2.waitForFunction(() => getComputedStyle(document.querySelector('#homeRequests > .crowd-card-v44 .crowd-foot-v164')).display === 'flex', null, { timeout: 5000 }).catch(() => null);
          const list = await p2.evaluate(tag => [...document.querySelectorAll('#homeRequests > .card')].filter(c => c.querySelector('h3')?.textContent.includes(tag)).map(c => {
            const seen = x => !!x && x.getClientRects().length > 0, price = c.querySelector('.wish-budget'), style = getComputedStyle(price), text = c.innerText;
            const cover = c.querySelector(':scope > :is(.request-cover,.crowd-cover-v44,.empty-cover-v56)').getBoundingClientRect();
            return { title: c.querySelector('h3').textContent.slice(0, 22), crowd: c.classList.contains('crowd-card-v44'), h: c.offsetHeight, cover: [Math.round(cover.width), Math.round(cover.height)], over: c.scrollWidth > c.clientWidth + 1,
              plain: style.backgroundColor === 'rgba(0, 0, 0, 0)', left: style.textAlign, strong: parseFloat(getComputedStyle(price.querySelector('strong')).fontSize), prices: (text.match(/Цена обсуждается|Не указана/g) || []).length, people: (text.match(/1 из 8/g) || []).length,
              corp: !!c.querySelector('.corp-card-v145'), small: [...c.querySelectorAll('button')].filter(b => seen(b) && b !== price && b.offsetHeight < 40).length,
              /* кнопки не наезжают друг на друга */
              hit: [...c.querySelectorAll('button')].filter(b => seen(b) && b !== price).some((b, i, all) => all.slice(i + 1).some(o => { const p = b.getBoundingClientRect(), q = o.getBoundingClientRect(); return p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1; })) };
          }), String(n));
          check(`список, ${width} px: карточки не выше 300 px (заказ компании — 370), картинка 72 × 72, кнопки не наезжают`, list.length >= 6 && list.every(x => x.h <= (x.corp ? 370 : 300) && !x.hit && x.cover.join() === '72,72' && !x.over && !x.small), list);
          check(`список, ${width} px: у группы «Цена обсуждается» и участники — по одному разу, без серой полосы`, list.filter(x => x.crowd).every(x => x.plain && ['left', 'start'].includes(x.left) && x.strong <= 18 && x.prices === 1 && x.people === 1) && list.some(x => x.crowd), list.filter(x => x.crowd));
          /* завершённая группа и группа последнего дня: срок словами, без разметки в тексте; метка не заходит под картинку */
          const ends = await p2.evaluate(() => {
            const c0 = crowdHomeV43[0], box = document.createElement('div'); box.style.width = document.querySelector('#homeRequests').clientWidth + 'px'; document.body.append(box);
            box.innerHTML = [{ status: 'closed', creator: false, joined: false, ends_at: new Date(Date.now() - 864e5).toISOString() }, { ends_at: new Date(Date.now() + 5 * 36e5).toISOString() }].map(x => crowdCardV43({ ...c0, ...x })).join('');
            const out = [...box.children].map(c => ({ text: c.querySelector('.crowd-fill-v164').innerText, chip: c.querySelector('.chip').innerText.trim(), apart: c.querySelector('.chip').getBoundingClientRect().right <= c.querySelector('.empty-cover-v56,.crowd-cover-v44').getBoundingClientRect().left })); box.remove(); return out;
          });
          check(`список, ${width} px: срок группы словами, метка не заходит под картинку`, ends.every(x => !/[<>]/.test(x.text) && x.apart) && /закончилась вчера/.test(ends[0].text) && /завершена/.test(ends[0].chip) && /ещё \d+ ч/.test(ends[1].text), ends);
          const press = await p2.evaluate(async () => {
            const wait = async f => { for (let i = 0; i < 60; i++) { const r = f(); if (r) return r; await new Promise(r => setTimeout(r, 100)); } return ''; };
            const card = document.querySelector('#homeRequests > .wish-card[data-wish-id]'); card.querySelector('h3').click();
            const wish = await wait(() => document.querySelector('.overlay.show #modal')?.innerText.includes(card.querySelector('h3').firstChild.textContent.slice(0, 12)));
            return { wish: !!wish };
          });
          check(`список, ${width} px: желание открывается нажатием на карточку`, press.wish, press);
        }
        check(`плитки, ${width} px: ошибок страницы нет`, !st2.pageErrors.length && !st2.unhandled.length, st2.pageErrors.concat(st2.unhandled));
        await st2.ctx.close();
      }
      S.admin(`delete from public.requests where id = ${q(corp)}`); void group;
    }

    /* ---------- новый аудит, п. 413: «Предложить» и «Напомнить позже» под карточкой подборки ---------- */
    for (const width of [390, 320]) {
      const st3 = await S.openBrowser(browser, { origin, startAs: seller, context: { viewport: { width, height: 844 } } });
      if (width === 320) await st3.ctx.addInitScript(() => { try { localStorage.setItem('gimi-theme-v78', 'dark'); } catch { /* ignore: хранилище закрыто — тема останется светлой */ } });
      const p3 = await st3.open();
      await p3.waitForSelector('#homeRequests .wish-card[data-wish-id]', { timeout: 20000 }); await S.settle(p3, 12000, 1200);
      await p3.evaluate(() => openDiscovery());
      await p3.waitForSelector('#discoveryResultsV25 .wish-card .respond149', { timeout: 15000 }); await S.settle(p3, 6000, 600);
      const pair = await p3.evaluate(() => [...document.querySelectorAll('#discoveryResultsV25 .respond149')].map(box => {
        const [offer, later] = box.querySelectorAll('button'), r = el => el.getBoundingClientRect(), icon = later.querySelector('svg'), card = box.closest('.wish-card');
        const paint = getComputedStyle(offer), ink = getComputedStyle(later).color;
        return { offer: [Math.round(r(offer).width), Math.round(r(offer).height)], later: [Math.round(r(later).width), Math.round(r(later).height)], icon: [Math.round(r(icon).width), Math.round(r(icon).height)],
          drawn: icon.querySelectorAll('circle,path').length, ink, styled: paint.borderTopWidth !== '0px' && paint.borderRadius !== '0px' && paint.fontWeight >= 600, text: offer.textContent.trim(), name: later.getAttribute('aria-label'),
          inside: r(offer).left >= r(card).left && r(later).right <= r(card).right + 0.5 && r(offer).right <= r(later).left };
      }));
      check(`подборка, ${width} px: «Предложить» и «Напомнить позже» не ниже 44 px, оформлены и стоят в ряд внутри карточки`,
        pair.length > 0 && pair.every(x => x.offer[1] >= 44 && x.offer[0] >= 120 && x.later[0] === 44 && x.later[1] === 44 && x.styled && x.inside && x.text === 'Предложить'), pair.slice(0, 3));
      check(`подборка, ${width} px: значок часов не пустой и подписан для чтения с экрана`, pair.every(x => x.icon[0] >= 18 && x.icon[1] >= 18 && x.drawn >= 2 && x.name === 'Напомнить позже' && !/rgba\(0, 0, 0, 0\)|transparent/.test(x.ink)), pair.slice(0, 3));
      await p3.locator('#discoveryResultsV25 .respond149 .g-icon-btn').first().click();
      await p3.waitForSelector('#modal input[name="at"][type="datetime-local"]', { timeout: 8000 });
      check(`подборка, ${width} px: часы открывают выбор даты напоминания`, await p3.evaluate(() => /Напомнить/.test(document.querySelector('#modal h2, #modalTitle')?.textContent || document.querySelector('#modal').textContent)));
      await p3.evaluate(() => openDiscovery());
      await p3.waitForSelector('#discoveryResultsV25 .wish-card .respond149', { timeout: 15000 });
      await p3.locator('#discoveryResultsV25 .respond149 .g-btn').first().click();
      await p3.waitForSelector('#modal form[data-on-submit*="sendOffer"]', { timeout: 8000 });
      check(`подборка, ${width} px: «Предложить» открывает форму предложения`, true);
      check(`подборка, ${width} px: ошибок страницы нет`, !st3.pageErrors.length && !st3.unhandled.length, st3.pageErrors.concat(st3.unhandled));
      await st3.ctx.close();
    }

    /* ---------- новый аудит, п. 601: фото ждёт прокрутки — блик не бежит ---------- */
    {
      const crypto = require('crypto'), owner = S.addUser('cm1p' + n);
      const made = S.admin(`set session_replication_role=replica;
        insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status)
          select ${q(owner.id)},'Фото '||g||' ${n}','Описание','Спорт','Екатеринбург',1000*g,now()+interval '10 days','open' from generate_series(1,8) g returning id`).split('\n').filter(x => /^[0-9a-f-]{36}$/.test(x));
      try {
        for (const id of made) {
          const path = `${owner.id}/${id}/${crypto.randomUUID()}.jpg`;
          S.admin(`insert into storage.objects (id, bucket_id, name, owner) values (gen_random_uuid(), 'hochu-request-images', ${q(path)}, ${q(owner.id)}) on conflict do nothing`);
          S.admin(`set session_replication_role=replica; update public.requests set image_paths = array[${q(path)}] where id = ${q(id)}; set session_replication_role=origin`);
        }
        const st4 = await S.openBrowser(browser, { origin, startAs: owner, context: { reducedMotion: 'no-preference' } }), p4 = await st4.open();
        await p4.waitForSelector('#homeRequests .card', { timeout: 20000 });
        await p4.evaluate(() => { navigate('activity'); activityMode = 'requests'; renderActivity(); });
        await p4.waitForSelector('#activityContent .offer-rows-v164'); await p4.evaluate(() => { document.getElementById('activityContent').innerHTML = requests.filter(r => r.buyer_id === user.id).map(requestCard).join(''); gimmiCard.paint(); });
        await p4.evaluate(() => queueRequestPhotos()); await p4.waitForSelector('#activityContent .g-wish--full .request-cover'); await S.settle(p4, 10000, 1200);
        const still = await p4.evaluate(() => {
          const seen = el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; };
          const moving = document.getAnimations().filter(a => a.playState === 'running' && a.effect?.target && a.effect.getComputedTiming().iterations === Infinity);
          const covers = [...document.querySelectorAll('#activityContent .request-cover')], waiting = covers.filter(c => c.querySelector('img[data-cover-observed-v58][hidden]'));
          return { covers: covers.length, waiting: waiting.length, motion: document.documentElement.dataset.motionV64 || '', away: moving.filter(a => !seen(a.effect.target)).map(a => (a.animationName || '') + ' ' + a.effect.target.className).slice(0, 6),
            running: waiting.filter(c => getComputedStyle(c).animationName !== 'none').length, calm: waiting.every(c => getComputedStyle(c).backgroundColor !== 'rgba(0, 0, 0, 0)'),
            /* заглушка по-прежнему работает там, где ссылки на фото ещё нет */
            alive: (() => { const d = document.createElement('div'); d.className = 'request-cover'; d.innerHTML = '<img hidden alt="">'; document.querySelector('#activityContent').append(d); const name = getComputedStyle(d).animationName; d.remove(); return name; })() };
        });
        check('фото ждёт прокрутки: у невидимого нет движения, спокойный фон на месте', still.covers === 8 && still.waiting >= 3 && !still.away.length && !still.running && still.calm, still);
        check('заглушка загрузки без ссылки на фото по-прежнему с бликом (если анимации включены)', still.alive === 'g-skel' || still.motion === 'off', still);
        const loaded = await p4.evaluate(async () => {
          for (let y = 0; y < document.documentElement.scrollHeight; y += 400) { scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); }
          for (let i = 0; i < 50 && [...document.querySelectorAll('#activityContent .request-cover img')].some(x => !x.complete || !x.naturalWidth); i++) await new Promise(r => setTimeout(r, 100));
          return [...document.querySelectorAll('#activityContent .request-cover img')].map(x => !x.hidden && !!x.getAttribute('src') && x.naturalWidth > 0);
        });
        check('после прокрутки загружены все фото', loaded.length === 8 && loaded.every(Boolean), loaded);
        check('фото и блик: ошибок страницы нет', !st4.pageErrors.length && !st4.unhandled.length, st4.pageErrors.concat(st4.unhandled));
        await st4.ctx.close();
      } finally { S.admin(`delete from public.requests where id in (${made.map(q).join(',') || 'null'})`); }
    }
  } catch (e) { console.error(e); failed++; } finally { await browser.close(); server.close(); }
  console.log(failed ? `card_module_v164: не пройдено ${failed}` : 'card_module_v164: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
