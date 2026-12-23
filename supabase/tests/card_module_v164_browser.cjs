// ГИММИ 164.3.87 (аудит, п. 041): карточка желания собирается сразу целиком, и после показа её меняет один модуль.
// 1) Повторная отрисовка главной и каталога: на готовых карточках не меняется ничего, кроме появления (premium-v64), присутствия и фото.
// 2) Данные пришли позже: часть появляется на своём месте одна, обновляется и убирается; фокус на карточке не теряется.
// 3) Сбой одного источника не оставляет без ленты.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8995), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('cm1b' + n), seller = S.addUser('cm1s' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status)
      select ${q(buyer.id)},'Карточка '||g||' ${n}','Описание',(array['Спорт','Электроника','Мебель','Услуги'])[g],'Екатеринбург',1000*g,now()+interval '10 days','open' from generate_series(1,4) g;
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
  try {
    for (const [who, person] of [['покупатель', buyer], ['продавец', seller]]) {
      const st = await S.openBrowser(browser, { origin, startAs: person }), p = await st.open();
      await p.waitForSelector('#homeRequests .wish-card[data-wish-id]', { timeout: 20000 }); await S.settle(p, 12000, 1200);
      await watch(p); await p.evaluate(() => renderHomeFeed()); await S.settle(p, 8000, 900);
      const home = await changes(p), whole = await p.evaluate(() => [...document.querySelectorAll('#homeRequests .wish-card')].every(c => c.querySelector('.state-chip-v121') && c.querySelector('.ring-v76') && c.querySelector('.wish-footer .action-icon svg') && c.querySelector('.empty-cover-v56 svg')));
      check(who + ', главная: карточка собрана целиком и после показа не меняется', whole && !home.length, { whole, home: home.slice(0, 12), n: home.length });
      await p.evaluate(() => navigate('catalog')); await p.waitForSelector('#catalogRequests .g-wish--row', { timeout: 20000 }); await S.settle(p, 12000, 1200);
      await watch(p); await p.evaluate(() => renderCatalog()); await S.settle(p, 8000, 900);
      const rows = await changes(p);
      check(who + ', каталог: строка собрана целиком и после показа не меняется', !rows.length, { n: rows.length, rows: rows.slice(0, 12) });
      if (person === buyer) {
        await p.evaluate(() => { navigate('activity'); activityMode = 'requests'; renderActivity(); }); await p.waitForSelector('#activityContent .g-wish--full'); await S.settle(p, 8000, 900);
        const full = await p.evaluate(() => [...document.querySelectorAll('#activityContent .g-wish--full')].map(c => [c.querySelector('h3').textContent.slice(0, 10), c.querySelector('.state-chip-v121')?.dataset.stateV121, c.querySelector('.wish-footer > .btn.block').textContent.trim(), c.dataset.whoV160]));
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
    check('сбой одного источника не оставляет без ленты', broken.calls > 0 && broken.cards >= 4 && /\d/.test(broken.price || ''), broken);
    await st.ctx.close();
  } catch (e) { console.error(e); failed++; } finally { await browser.close(); server.close(); }
  console.log(failed ? `card_module_v164: не пройдено ${failed}` : 'card_module_v164: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
