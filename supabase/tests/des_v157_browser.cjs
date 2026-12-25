// ГИММИ 157.7 (CL2-DES-05): на основных экранах в подписях интерфейса (кнопки, заголовки, вкладки, метки, меню)
// нет эмодзи — только линейные значки. Пользовательское содержимое не проверяется. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8959), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const u = S.addUser('des157'), b = S.addUser('desb157');
  S.admin(`set session_replication_role=replica;insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values ('${b.id}','Кофемашина','Рожковая','Бытовая техника','Екатеринбург',30000,now()+interval '30 days','open');set session_replication_role=origin`);
  // Своё желание с выбранным продавцом — кнопка «Управление сделкой» (раньше с эмодзи 🤝).
  const s1 = S.addUser('dess157');
  const rid = S.admin(`set session_replication_role=replica;
    with r as (insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values ('${u.id}','Велосипед','Городской','Спорт и отдых','Екатеринбург',40000,now()+interval '30 days','open') returning id),
    o as (insert into public.offers (request_id,seller_id,price,description) select id,'${s1.id}',38000,'Новый' from r returning id, request_id),
    d as (insert into public.deals (request_id,offer_id,buyer_id,seller_id,status,selected_at) select request_id,id,'${u.id}','${s1.id}','selected',now() from o returning id)
    select id from r;set session_replication_role=origin`).trim().split('\n').find(x => /^[0-9a-f-]{36}$/.test(x));
  S.admin(`insert into public.notifications (recipient_id,title,body) values ('${u.id}','Новое сообщение','Тебе написали')`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  try {
    for (const desktop of [false, true]) {
      const st = await S.openBrowser(browser, { origin, startAs: u, desktop });
      const p = await st.open();
      await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
      const screens = [['Главная', () => navigate('home')], ['Каталог', () => navigate('catalog')], ['Мои дела', () => navigate('activity')], ['Чаты', () => navigate('inbox')], ['Профиль', () => navigate('profile')],
        ['Уведомления', () => openNotificationsV36()], ['Продавцам', () => { closeModal(); navigate('home'); document.querySelector('[data-on-click*="openSellerLanding"], [data-seller-entry]')?.click(); }],
        ['Желание со сделкой', id => { closeModal(); showRequest(id); }, rid], ['Страница продавца', id => { closeModal(); showSeller(id); }, s1.id],
        ['Восстановление пароля', () => { closeModal(); return securityV164('recover'); }], // окно — в security-v164.js (по требованию)
        ['Безопасность', () => { closeModal(); return securityV164('open'); }], ['Сменить пароль', () => { closeModal(); return securityV164('password'); }], ['Выйти', () => { closeModal(); return securityV164('exit'); }]];
      for (const [name, go, arg] of screens) {
        await p.evaluate(go, arg).catch(() => {});
        await p.waitForFunction(() => !document.querySelector('#modal .loader'), null, { timeout: 5000 }).catch(() => null);
        // Значки ставятся после отрисовки (микрозадача наблюдателя) — ждём, пока подписи устоятся.
        await p.waitForFunction(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
        const found = await p.evaluate(() => {
          const scope = 'button,a.btn,a.mini-link,.tab,.chip,summary,h1,h2,h3,h4,legend,.fieldlabel,.modalhead,.nav,label';
          const skip = '.msg,.bubble,.dm-msg,.chat-msg,.message,.wish-card h3,.detailed-offer h3,[data-user-text],input,textarea,[contenteditable]';
          const out = [];
          for (const el of document.querySelectorAll(scope)) {
            if (el.closest(skip) || !el.getClientRects().length) continue;
            const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('');
            const m = own.match(/\p{Extended_Pictographic}/gu);
            if (m) out.push(m.join('') + ' ' + own.trim().slice(0, 40));
          }
          return [...new Set(out)].slice(0, 8);
        });
        check(`${desktop ? 'компьютер' : 'телефон'} · ${name}: в подписях нет эмодзи`, found.length === 0, found);
      }
      if (!desktop) {
        const mark = await p.evaluate(() => ({ s: ['wish_wait_offers', 'wish_choose', 'deal_work', 'deal_completed', 'deal_cancelled'].map(k => gimmiCore.stageOf(k)).join(','),
          act: /<circle/.test(gimmiCore.statusMark(2, true)) && !/<circle/.test(gimmiCore.statusMark(2, false)),
          chips: [...document.querySelectorAll('.state-chip-v121')].every(c => c.querySelector('.status-mark-v157') || !gimmiCore.stageOf(c.dataset.stateV121)) }));
        check('DES-14: стадии 1/2/3/4, у отменённой нет значка; золотая точка только при «твоём шаге»; значок в метках состояния', mark.s === '1,2,3,4,0' && mark.act && mark.chips, mark);
      }
      check(`${desktop ? 'компьютер' : 'телефон'}: без ошибок на странице`, st.pageErrors.length === 0, st.pageErrors.slice(-3));
      await st.ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
