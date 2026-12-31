// ГИММИ 164.3.70 (аудит, п. 238): одна страница «Тарифы» вместо трёх витрин цен. Проверяется: вход из кабинета продавца,
// три тарифа и подписка покупателя на одном экране, заявка и её отзыв, заказ, уровень PRO, инструменты владельца
// (продавцу конструктор не открывается), загрузка кода только при открытии. Только закрытый стенд (stand.cjs).
const pw = require('playwright'), S = require('./stand.cjs');
const port = Number(process.env.STAND_PORT || 8964), origin = 'http://localhost:' + port + '/';
let passed = 0, failed = 0;
const check = (name, ok, extra) => { ok ? passed++ : failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(extra ?? null))); };
const OLD = /гипотез|ориентир|Собрать свой тариф/i;

(async () => {
  const server = await S.serve(port), browser = await pw.chromium.launch();
  const seller = S.addUser('tf-seller'), pro = S.addUser('tf-pro'), owner = S.addUser('tf-owner');
  S.admin(`insert into public.hochu_owners (user_id) values ('${owner.id}') on conflict do nothing;
    insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values ('${pro.id}', 'pro', now() + interval '30 days', 'проверка страницы тарифов')`);
  const start = async (who, options = {}, path = '', sale = true, failedFlags = false) => {
    const st = await S.openBrowser(browser, { origin, startAs: who, ...options }), p = await st.ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
    if (failedFlags) { await S.noBatch(p); await p.route('**/rest/v1/rpc/gimmi_flags_v156', r => r.fulfill({ status:503, contentType:'application/json', headers:{'access-control-allow-origin':'*'}, body:'{"message":"flag read failed"}' })); }
    await p.goto(origin + path, { waitUntil: 'load' });
    await p.waitForFunction(w => typeof openBusinessPlans === 'function' && !!db && (!w || !!user), !!who, { timeout: 30000 });
    if (who && sale) await p.waitForFunction(() => paidSaleV164(), null, {timeout: 15000});
    return { st, p, errors };
  };
  const lazyLoaded = p => p.evaluate(() => typeof gimmiTariffs === 'function' || typeof paymentCallV35 === 'function');
  const ready = p => p.waitForSelector('#modal .tariffs-v164', { timeout: 15000 });
  const text = p => p.evaluate(() => document.getElementById('modal').innerText);
  /* Окно уходит с анимацией (новый аудит, п. 431) и до её конца хранит прежнее содержимое: ждём, иначе примем его за новое. */
  const shut = async p => { await p.evaluate(() => closeModal()); await p.waitForFunction(() => !document.querySelector('.overlay.show,.overlay.is-leaving')); };
  const act = (p, name, value) => p.locator(`#modal [data-action="${name}"]${value ? `[data-value="${value}"]` : ''}`);
  try {
    S.admin(`update gimmi_v156_private.flags set enabled=false,needs_edition=true where key='platform_paid_sale'`);
    const oldOrder = crypto.randomUUID();
    S.admin(`insert into hochu_guidance_private.tariff_orders (id,user_id,items,snapshot,note,status,amount_minor,terms,expires_at) values ('${oldOrder}','${pro.id}','{"seller_pro":1}','{"lines":[{"code":"seller_pro","title":"Существующий заказ PRO","qty":1,"unit_minor":99000}]}','','approved',99000,'Доступ на 30 дней',now()+interval '7 days')`);
    for (const [label, who, width, failedFlags] of [['телефон, флаг выключен',seller,320,false],['ПК, ошибка получения флага',seller,1280,true],['ПК, ранее выданный PRO и заказ',pro,1280,false],['ПК, владелец',owner,1280,false]]) {
      const {st,p,errors} = await start(who,{desktop:width>700,context:{viewport:{width,height:844},isMobile:width<700,hasTouch:width<700}},'',false,failedFlags);
      await p.evaluate(() => openSellerCabinetV36());
      await p.waitForSelector('#modal .desk-all-v164');
      await p.evaluate(() => {document.querySelector('.desk-all-v164').open=true; document.querySelectorAll('.desk-all-v164 details').forEach(x=>x.open=true);});
      const cabinet = await text(p);
      check(label + ': в кабинете нет предложений платных услуг', !/Умные оповещения|Рекламные кампании магазинов|PRO · Аналитика|Тарифы и мои заказы/.test(cabinet), cabinet);
      check(label + ': подписки на желания и бесплатные предложения остались', /Подписки|Подходящие желания/.test(cabinet) && /Предложения/.test(cabinet), cabinet);
      await shut(p); await p.evaluate(() => openProPlansV19()); await ready(p);
      const page = await text(p);
      check(label + ': прямой старый вход ведёт к лимиту и истории без новых услуг', /Лимит публикаций/.test(page) && !/990 ₽ за 30 дней|199 ₽|Оставить заявку|Подключить за|Продлить на/.test(page) && await p.locator('#modal :is([data-action=tariffs-ask],[data-action=tariffs-pro],[data-action=tariffs-buyer])').count()===0, page);
      check(label + ': без горизонтальной прокрутки', await p.evaluate(() => {const m=document.getElementById('modal');return m.scrollWidth<=m.clientWidth+1;}));
      if (who===pro) {
        check(label + ': выданный доступ и история заказа сохранились', /Текущий доступ/.test(page) && /Существующий заказ PRO/.test(page), page);
        await p.locator('#modal [data-action=tariffs-order]').first().click(); await p.waitForSelector('#tariffOrderV35 h3');
        check(label + ': условия и возврат старого заказа доступны, оплату не предлагают', await p.locator('#tariffOrderV35 [data-tariff-pay-v164]').count()===0 && await p.locator('#tariffOrderV35 a[href="./paid.html#refund"]').count()===1);
      }
      if(who===owner) check(label + ': настройки владельца сохранены', await p.locator('#modal [data-action=tariffs-open][data-value=openTariffOwnerV35]').count()===1);
      check(label + ': ошибок страницы нет', !errors.length, errors); await st.ctx.close();
    }
    S.admin(`update gimmi_v156_private.flags set enabled=true,needs_edition=false where key='platform_paid_sale'`);
    { // 1. Гость: просим войти, код страницы не загружается.
      const { st, p, errors } = await start(null);
      await p.evaluate(() => openBusinessPlans());
      check('гость: открывается вход, страница тарифов не загружается', !(await lazyLoaded(p)) && await p.evaluate(() => !!document.querySelector('.overlay.show')));
      check('гость: без ошибок', errors.length === 0, errors); await st.ctx.close();
    }
    { // 2. Продавец на телефоне: вход из кабинета, три тарифа, заявка, отзыв.
      const { st, p, errors } = await start(seller);
      check('на старте код тарифов и оплаты не загружен', !(await lazyLoaded(p)));
      await p.evaluate(() => openSellerCabinetV36());
      const entries = await p.evaluate(() => [...document.querySelectorAll('#modal [data-on-click*="openBusinessPlans"],#modal [data-on-click*="openLegacyBusinessPlans"],#modal [data-on-click*="openTariffBuilder"]')].map(b => b.textContent.trim()));
      check('в кабинете продавца одна точка входа', entries.length === 1 && /^Тарифы/.test(entries[0]), entries);
      await p.evaluate(() => document.querySelector('#modal [data-on-click*="openBusinessPlans"]').click());
      await ready(p);
      const cards = await p.evaluate(() => [...document.querySelectorAll('#modal [data-plan]')].map(c => [c.dataset.plan, c.querySelector('h3').textContent, c.querySelector('.tariffs-price-v164').textContent.replace(/\s+/g, ' '), !!c.querySelector('.g-badge')]));
      check('три тарифа: бесплатно, PRO с одной ценой, для бизнеса по запросу', cards.length === 3 && cards[0][3] && /^0 ₽/.test(cards[0][2]) && /^990 ₽ за 30 дней$/.test(cards[1][2]) && cards[2][2] === 'По запросу' && !cards[1][3], cards);
      const all = await text(p);
      check('нет слов «гипотезы», «ориентир» и старого конструктора', !OLD.test(all), all.match(OLD));
      check('сказано, что оплата не подключена', /оплата не подключена и деньги не списываются/.test(all));
      check('подписка покупателя — на той же странице', /Подписка покупателя/.test(all) && /199 ₽/.test(all) && /Осталось 30 из 30 бесплатных публикаций\. Лимит обновится 1 /.test(all), all.slice(-600));
      check('продавцу не видны инструменты владельца', !/Для владельца площадки/.test(all) && await act(p, 'tariffs-open', 'openTariffBuilderV35').count() === 0);
      const small = await p.evaluate(() => [...document.querySelectorAll('#modal .tariffs-v164 :is(button,summary)')].filter(b => b.getClientRects().length && b.getBoundingClientRect().height < 43.5).map(b => b.textContent));
      check('кнопки не ниже 44 px', small.length === 0, small);
      for (const width of [320, 390]) {
        await p.setViewportSize({ width, height: 800 });
        check(`${width} px: без горизонтальной прокрутки`, await p.evaluate(() => { const m = document.getElementById('modal'); return m.scrollWidth <= m.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth; }));
      }
      const ask = p.locator('#modal [data-plan="pro"] details');
      await ask.locator('summary').click(); await ask.locator('textarea').fill('Нужна витрина');
      await act(p, 'tariffs-ask', 'pro').click();
      await p.waitForSelector('#modal [data-plan="pro"] [role=status]');
      const queue = S.admin(`select plan || ':' || note || ':' || status from hochu_social_private.plan_requests where user_id = '${seller.id}'`).trim();
      check('заявка на PRO сохранена с комментарием', queue === 'pro:Нужна витрина:pending', queue);
      check('на странице видно, что заявка отправлена; вторую отправить нельзя', await p.locator('#modal details').count() === 0 && /Сначала дождись ответа/.test(await p.locator('#modal [data-plan="business"]').innerText()));
      await act(p, 'tariffs-cancel').click();
      await p.waitForSelector('#modal [data-plan="pro"] details');
      check('заявка отозвана, форма вернулась', S.admin(`select status from hochu_social_private.plan_requests where user_id = '${seller.id}'`).trim() === 'cancelled');

      // 3. Старые входы ведут на ту же страницу; конструктор продавцу не открывается.
      for (const name of ['openProPlansV19', 'openTariffBuilderV35']) {
        await shut(p);
        await p.evaluate(n => { window[n](); }, name); await ready(p);
        check(`${name} открывает «Тарифы»`, await p.evaluate(() => !document.getElementById('tariffFormV35') && document.querySelectorAll('#modal [data-plan]').length === 3));
      }
      // 4. Подписка покупателя: заказ и возврат к тарифам.
      await p.evaluate(() => { closeModal(); openBuyerSubscriptionV58(); }); await ready(p);
      await p.waitForFunction(() => { const r = document.getElementById('tariffsBuyerV164').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 2; }, null, { timeout: 5000 }).then(() => check('ссылка из лимита открывает раздел подписки', true), () => check('ссылка из лимита открывает раздел подписки', false));
      await act(p, 'tariffs-buyer').click();
      await p.waitForFunction(() => /На согласовании/.test(document.getElementById('tariffOrderV35')?.textContent || ''), null, { timeout: 15000 });
      check('заказ открыт, деньги не списывались', /Деньги не списывались/.test(await text(p)));
      await p.locator('#tariffOrderV35 button', { hasText: 'К тарифам' }).click(); await ready(p);
      check('заказ виден в «Моих заказах»', /На согласовании/.test(await p.locator('#tariffsOrdersV164').innerText()));
      await act(p, 'tariffs-order').first().click();
      await p.waitForSelector('#tariffOrderV35 h3');
      check('продавец: без ошибок', errors.length === 0, errors); await st.ctx.close();
    }
    { // 5. Действующий PRO: срок и быстрый вход в инструменты.
      const { st, p, errors } = await start(pro, { desktop: true });
      await p.evaluate(() => openBusinessPlans()); await ready(p);
      const card = await p.locator('#modal [data-plan="pro"]').innerText();
      check('PRO: метка «Твой тариф» и срок', /Твой тариф/.test(card) && /Действует до \d+ [а-я]+ 20\d\d/.test(card), card);
      check('PRO: на компьютере карточки в один ряд', await p.evaluate(() => new Set([...document.querySelectorAll('#modal [data-plan]')].map(c => Math.round(c.getBoundingClientRect().top))).size === 1));
      await act(p, 'tariffs-open', 'openProDemandAnalyticsV191').click();
      await p.waitForFunction(() => /Аналитика спроса/.test(document.querySelector('#modal h2,#modal .modalhead')?.textContent || ''), null, { timeout: 15000 });
      check('PRO: аналитика открывается со страницы тарифов', true);
      check('PRO: без ошибок', errors.length === 0, errors); await st.ctx.close();
    }
    { // 6. Владелец: заявки, цены и набор для индивидуального договора.
      S.admin(`insert into hochu_social_private.plan_requests (user_id, plan, note) values ('${seller.id}', 'business', 'Три магазина')`);
      const { st, p, errors } = await start(owner, { desktop: true });
      await p.evaluate(() => openBusinessPlans()); await ready(p);
      await act(p, 'tariffs-open', 'openTariffBuilderV35').click();
      await p.waitForSelector('#tariffFormV35');
      const builder = await text(p);
      check('владелец: набор для индивидуального договора открывается, слов «ориентир» нет', /для договора с конкретным магазином/.test(builder) && !OLD.test(builder), builder.match(OLD));
      await p.locator('#tariffFormV35 [name=pick]').first().check();
      check('набор считает вилку', /Выбрано инструментов: 1/.test(await p.locator('#tariffTotalV35').innerText()));
      await p.locator('.preset-card-v36').first().click();
      check('готовый набор подставляется', /Выбрано инструментов: 2/.test(await p.locator('#tariffTotalV35').innerText()) && await p.locator('#tariffPresetUndoV36 button').count() === 1);
      await p.evaluate(() => { openPlanRequests(); });
      await p.waitForFunction(() => /Три магазина/.test(document.getElementById('growthPanel')?.textContent || ''), null, { timeout: 15000 });
      check('владелец видит заявку «Для бизнеса»', true);
      await p.evaluate(() => { openTariffOwnerV35(); });
      await p.waitForFunction(() => /Настроить точные цены/.test(document.getElementById('growthPanel')?.textContent || ''), null, { timeout: 15000 });
      check('владелец: цены и заказы открываются', true);
      check('способы оплаты: СБП первой, карта второй', await p.evaluate(() => { const box = document.createElement('div'); box.innerHTML = tariffMethodsV144({ enabled: true, methods: ['bank_card', 'sbp'] }, {}); const all = [...box.querySelectorAll('input')]; return all.length === 2 && all.find(i => i.checked)?.value === 'sbp'; }));
      check('владелец: без ошибок', errors.length === 0, errors); await st.ctx.close();
    }
    { // 6а. 164.3.88 (п. 241): продажа PRO включена — вместо заявки покупка; заказ сразу согласован, деньги без приёма оплаты не берутся.
      S.admin(`update gimmi_v156_private.flags set enabled = true where key = 'seller_pro_sale'`);
      const buyer = S.addUser('tf-buypro'), { st, p, errors } = await start(buyer);
      await p.evaluate(() => { openBusinessPlans(); }); await ready(p);
      const card = await p.locator('#modal [data-plan="pro"]').innerText(), all = await text(p);
      check('PRO можно подключить самому: цена, срок, без автопродления; плашки «ничего не продаёт» нет', /Подключить за 990 ₽/.test(card) && /На 30 дней, без автопродления/.test(card) && !/ничего не продаёт/.test(all) && !/Оставить заявку/.test(card), card);
      await act(p, 'tariffs-pro').click();
      await p.waitForFunction(() => /PRO для продавца · 30 дней/.test(document.getElementById('modal')?.textContent || ''), null, { timeout: 15000 }).catch(() => null);
      const order = await text(p);
      check('открыт заказ: состав, исполнитель, срок и возврат', /PRO для продавца · 30 дней/.test(order) && /Подписка включится сразу/.test(order) && /Отказ, возврат/.test(order), order.slice(0, 400));
      check('приём оплаты выключен: кнопка оплаты не нажимается', await p.locator('#modal [data-tariff-pay-v164]').isDisabled() && /Оплата пока не подключена/.test(order), order.slice(-400));
      check('заказ согласован без владельца', S.admin(`select status || ':' || amount_minor from hochu_guidance_private.tariff_orders where user_id = '${buyer.id}'`).trim() === 'approved:99000');
      check('покупка PRO: без ошибок', errors.length === 0, errors); await st.ctx.close();
      S.admin(`update gimmi_v156_private.flags set enabled = false where key = 'seller_pro_sale'`);
    }
    { // 7. Возврат с платёжной страницы.
      const { st, p, errors } = await start(seller, {}, '?payment_order=00000000-0000-4000-a000-000000000001');
      await p.waitForFunction(() => /Проверка оплаты/.test(document.getElementById('modal')?.textContent || ''), null, { timeout: 15000 }).then(() => check('возврат с оплаты: окно «Проверка оплаты»', true), () => check('возврат с оплаты: окно «Проверка оплаты»', false));
      check('номер заказа убран из адреса', !/payment_order/.test(p.url()), p.url());
      check('возврат: без ошибок', errors.length === 0, errors); await st.ctx.close();
    }
  } catch (e) { failed++; console.log('FAIL сценарий прерван: ' + (e.stack || e)); }
  finally { S.admin(`update gimmi_v156_private.flags set enabled = false where key = 'seller_pro_sale';update gimmi_v156_private.flags set enabled=false,needs_edition=true where key='platform_paid_sale'`); await browser.close(); server.close(); }
  console.log(`tariffs_v164: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
