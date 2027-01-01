// ГИММИ 158 (AUDIT-036, 037, 087, 093, 097): своё желание — предложения на первом экране; «Мои покупки» из «Моих дел»;
// список переписок показывает собеседника и последнюю реплику; значки по смыслу («Скачать» — не чат, «задать» — не часы, явный data-icon); на компьютере у гостя желание слева.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8975), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('d8b' + n), q = S.q, sellers = [1, 2, 3].map(i => S.addUser('d8s' + i + n));
  S.admin(`update public.profiles set display_name = 'Велолавка ${n}' where id = ${q(sellers[1].id)}`);
  const rid = S.admin(`set session_replication_role=replica;
    with r as (insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values (${q(buyer.id)},'Велосипед ${n}','Городской, рама M, до 15 кг','Спорт','Екатеринбург',20000,now()+interval '30 days','open') returning id),
    o as (insert into public.offers (request_id,seller_id,price,description) select r.id,s,18000,'Есть в наличии' from r, unnest(array[${sellers.map(s => q(s.id) + '::uuid').join(',')}]) s returning id, seller_id)
    , m as (insert into public.messages (offer_id,sender_id,body) select o.id, o.seller_id, 'Могу привезти завтра' from o where o.seller_id = ${q(sellers[1].id)} returning 1)
    select (select id from r);set session_replication_role=origin`).trim().split('\n').find(x => /^[0-9a-f-]{36}$/.test(x));
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra).slice(0, 400))); if (!ok) failed++; };
  async function openWish(who, width, height) {
    const st = await S.openBrowser(browser, { origin, startAs: who || undefined, context: { viewport: { width, height } } });
    const p = await st.open();
    if (who) { await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll()); await p.waitForFunction(id => offers.filter(o => o.request_id === id).length === 3, rid); }
    else await p.waitForFunction(() => typeof showRequest === 'function' && Array.isArray(requests) && requests.length > 0);
    await p.evaluate(id => showRequest(id), rid);
    await p.waitForFunction(() => document.querySelector('#modal .wish-side-v157') && document.querySelector('#modal .request-questions'));
    return { st, p };
  }
  try {
    // AUDIT-036: автор, 390×844 — первое предложение не ниже 700 px от верха окна.
    {
      const { st, p } = await openWish(buyer, 390, 844);
      await p.waitForFunction(() => document.querySelector('#modal .detailed-offer'));
      const r = await p.evaluate(() => { const m = document.getElementById('modal'), top = m.getBoundingClientRect().top - m.scrollTop; return { cls: m.className, y: Math.round(document.querySelector('#modal .detailed-offer').getBoundingClientRect().top - top) }; });
      check('автор 390: окно размечено как «своё желание с предложениями»', /wish-owner-v158/.test(r.cls), r.cls);
      check('автор 390: первое предложение не ниже 700 px', r.y <= 700, r.y);
      check('автор 390: нет ошибок на странице', st.pageErrors.length === 0, st.pageErrors);
      // AUDIT-037: «Чаты → По предложениям» — у каждой строки собеседник, последняя реплика сверху.
      await p.evaluate(() => closeModal()); await p.evaluate(() => { navigate('inbox'); switchInboxV237('offers'); });
      const rows = await p.waitForFunction(() => { const r = [...document.querySelectorAll('#chatList .inbox-list-v158:not([aria-busy]) .inbox-row-v158')]; return r.length === 3 && r.map(x => x.innerText.replace(/\s+/g, ' ')); }, null, { timeout: 10000 }).then(h => h.jsonValue(), () => null);
      check('переписки: три строки с именем собеседника и ролью', !!rows && rows.every(t => /продавец/.test(t)), rows);
      check('переписки: сверху — с последней репликой, видно имя и текст', !!rows && /Велолавка \d+/.test(rows[0]) && /Могу привезти завтра/.test(rows[0]), rows && rows[0]);
      await p.locator('#chatList .inbox-row-v158').first().click();
      check('переписки: строка открывает переписку', await p.waitForFunction(() => !!document.querySelector('#modal form.chat-composer')).then(() => true, () => false));
      // AUDIT-087: «Мои покупки» в «Моих делах» открывает «Мои покупки».
      await p.evaluate(() => closeModal()); await p.evaluate(() => navigate('activity'));
      await p.click('#activityMoreV164 > summary'); // UX-009
      await p.locator('#activity [data-action="open-demand-v158"]').click();
      check('«Мои дела» → «Мои покупки» открывает «Мои покупки»', await p.waitForFunction(() => /Мои покупки/.test(document.getElementById('demandTitleV151')?.textContent || ''), null, { timeout: 8000 }).then(() => true, () => false));
      // AUDIT-093: значки по смыслу и явный data-icon.
      const icons = await p.evaluate(() => {
        const host = document.createElement('div'); host.hidden = true; document.body.append(host);
        host.innerHTML = ['Скачать мои данные', 'Войти и задать вопрос', 'Начать', 'Написать продавцу'].map(t => `<button class="btn">${t}</button>`).join('') + '<button class="btn" data-icon="star">Что угодно</button><button class="btn" data-icon="none">Без значка</button>';
        decorateActionIcons(host);
        const out = [...host.querySelectorAll('button')].map(b => { const i = b.querySelector('.action-icon'); return i ? (i.dataset.lineV56 || i.dataset.icon) : '-'; });
        host.remove(); return out;
      });
      check('значки по смыслу: скачать, войти, «начать» без чата, написать — чат', JSON.stringify(icons.slice(0, 4)) === JSON.stringify(['down', 'key', 'grid', 'chat']), icons);
      check('явный data-icon важнее подбора, data-icon="none" — без значка', icons[4] === 'star' && icons[5] === '-', icons);
      await st.ctx.close();
    }
    // AUDIT-097: гость на 1440×900 — желание слева, заголовок не меньше 28 px, описание на первом экране.
    {
      const { st, p } = await openWish(null, 1440, 900);
      const r = await p.evaluate(() => { const m = document.getElementById('modal'), side = m.querySelector('.wish-side-v157'), main = m.querySelector('.wish-main-v157'), d = m.querySelector('.request-details-v51'), h = m.querySelector('.modalhead h2');
        return { cls: m.className, sideLeft: side.getBoundingClientRect().left < main.getBoundingClientRect().left, sideWide: side.getBoundingClientRect().width > main.getBoundingClientRect().width, h2: parseFloat(getComputedStyle(h).fontSize), descBottom: d ? Math.round(d.getBoundingClientRect().bottom) : null }; });
      check('гость 1440: желание в широкой левой колонке', r.sideLeft && r.sideWide && /wish-reader-v158/.test(r.cls), r);
      check('гость 1440: название не меньше 28 px', r.h2 >= 28, r.h2);
      check('гость 1440: описание на первом экране', r.descBottom !== null && r.descBottom <= 900, r.descBottom);
      check('гость 1440: нет ошибок на странице', st.pageErrors.length === 0, st.pageErrors);
      await st.ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  console.log(failed ? `design_v158: не пройдено ${failed}` : 'design_v158: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
