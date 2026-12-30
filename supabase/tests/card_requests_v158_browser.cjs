// ГИММИ 158 (AUDIT-025): открытие карточки желания не делает одинаковых запросов дважды (кэш db.rpc не сбрасывают
// читающие вызовы) и укладывается в бюджет запросов. Покупатель открывает своё желание с двумя предложениями,
// продавец — чужое желание. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
// До 158.5: покупатель 34 запроса, продавец с предложением 34 (с повторами). После: 29 и 26.
const BUDGET = { buyer: 30, seller: 26 };
(async () => {
  const port = Number(process.env.STAND_PORT || 8973), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('crb' + n), seller = S.addUser('crs' + n), other = S.addUser('cro' + n), q = S.q;
  const rid = S.admin(`set session_replication_role=replica;
    with r as (insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values (${q(buyer.id)},'Велосипед ${n}','Городской','Спорт','Екатеринбург',20000,now()+interval '30 days','open') returning id),
    o as (insert into public.offers (request_id,seller_id,price,description) select r.id,s,18000,'Есть' from r, unnest(array[${q(other.id)}::uuid,${q(seller.id)}::uuid]) s returning id)
    select (select id from r);set session_replication_role=origin`).trim().split('\n').find(x => /^[0-9a-f-]{36}$/.test(x));
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra).slice(0, 600))); if (!ok) failed++; };
  async function measure(who) {
    const st = await S.openBrowser(browser, { origin, startAs: who, context: { viewport: { width: 390, height: 844 } } });
    const p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    // Ждём настоящей тишины в сети: networkidle срабатывает один раз за загрузку страницы, и хвост refreshAll
    // (например, gimi_states_v121) то попадал в счёт, то нет — отсюда были случайные 31/32.
    await S.settle(p, 10000, 1000);
    const reqs = [];
    // Фоновые вызовы запуска (учёт визита и UTM, флаги, согласия — через 3,5 с после загрузки) к открытию карточки не относятся.
    const BACKGROUND = /rpc\/(?:gimmi_visit_v156|gimmi_utm_attach_v156|gimmi_flags_v156|gimmi_consent_status_v157)\b/;
    p.on('request', r => { const u = r.url(); if (/\/rest\/v1\//.test(u) && !BACKGROUND.test(u)) reqs.push(r.method() + ' ' + u.replace(/^.*\/rest\/v1\//, '') + ' ' + (r.postData() || '')); });
    await p.evaluate(id => showRequest(id), rid);
    await p.waitForSelector('#modal .request-detail, #modal [data-request-id], #overlay.show', { timeout: 15000 });
    await S.settle(p, 10000, 1000);
    const seen = new Map(); for (const r of reqs) seen.set(r, (seen.get(r) || 0) + 1);
    const dup = [...seen].filter(([k, v]) => v > 1 && !/hochu_tools_v41.*heartbeat/.test(k)).map(([k, v]) => v + '× ' + k.slice(0, 160));
    // При повторах печатаем все вызовы окна (имя и действие) — чтобы в CI было видно, какая запись сбросила кэш.
    if (dup.length) console.log('  вызовы:', [...new Set(reqs.map(r => r.split(' ')[1].split('?')[0] + ((r.match(/"p_action":"([a-z_]+)/) || [])[1] ? ':' + r.match(/"p_action":"([a-z_]+)/)[1] : '')))].join(' '));
    const total = reqs.length;
    // Force a real old response to remain in flight during a redraw/cache invalidation.
    // The existing network-budget assertions above are unchanged.
    const race = await p.evaluate(async () => {
      const original = outcomesRpcV33;
      let calls = 0, release, sent;
      const held = new Promise(r => { release = r; }), started = new Promise(r => { sent = r; });
      outcomesRpcV33 = async (action, data) => {
        if (action !== 'prior') return original(action, data);
        calls++;
        const result = await original(action, data);
        if (calls === 1) { sent(); await held; }
        return result;
      };
      try {
        priorOffersV33.clear();
        gData.invalidate('hochu_outcomes_v33');
        if (!document.querySelector('[data-prior-v33]')) return { calls, badges: false };
        const reading = loadPriorV33();
        await Promise.race([started, new Promise((_, reject) => setTimeout(() => reject(Error('history request did not start')), 10000))]);
        gData.invalidate('hochu_outcomes_v33');
        await loadPriorV33();
        release();
        await reading;
        return { calls, badges: [...document.querySelectorAll('[data-prior-v33]')].every(n => priorOffersV33.has(n.dataset.priorV33)) };
      } finally { release(); outcomesRpcV33 = original; }
    });
    await st.ctx.close();
    check('при перерисовке незавершённый запрос истории не дублируется', race.calls === 1 && race.badges, race);
    return { total, dup };
  }
  try {
    const b = await measure(buyer);
    console.log('  покупатель: запросов', b.total);
    check('покупатель: одинаковые запросы не повторяются', !b.dup.length, b.dup);
    check(`покупатель: не больше ${BUDGET.buyer} запросов при открытии`, b.total <= BUDGET.buyer, b.total);
    const s = await measure(seller);
    console.log('  продавец: запросов', s.total);
    check('продавец: одинаковые запросы не повторяются', !s.dup.length, s.dup);
    check(`продавец: не больше ${BUDGET.seller} запросов при открытии`, s.total <= BUDGET.seller, s.total);
  } finally { await browser.close(); server.close(); }
  console.log(failed ? `card_requests_v158: не пройдено ${failed}` : 'card_requests_v158: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
