// ГИММИ 159.3 (AUDIT-039, AUDIT-102): слои каскада, библиотека компонентов и шкала шрифтов.
// Проверяем: все стили сайта лежат в слоях (legacy — прежние, components — новые), стили модулей через gimmiCore.style
// тоже в слое; на ключевых экранах (телефон 390 и компьютер 1440) не больше 8 разных кеглей, только ступени шкалы,
// не больше 3 насыщенностей; каталог компонентов design.html: кнопки 36/44/52, компонент побеждает старое правило
// без пометки important. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
const SCALE = [13, 14, 16, 18, 22, 28, 40, 56], WEIGHTS = ['400', '600', '750'];
(async () => {
  const port = Number(process.env.STAND_PORT || 8977), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('t9b' + n), q = S.q;
  const rid = S.admin(`set session_replication_role=replica; insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status)
    values (${q(buyer.id)},'Велосипед ${n}','Городской, 7 скоростей, крылья и багажник','Велосипеды','Екатеринбург',40000,now()+interval '10 days','open') returning id; set session_replication_role=origin`).trim().split('\n').find(x => /^[0-9a-f-]{36}$/.test(x));
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 600))); if (!ok) failed++; };
  const measure = p => p.evaluate(() => {
    const scope = document.querySelector('.overlay.show .modal') || document.body;
    const vis = el => { const r = el.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight * 3) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05; };
    const sizes = {}, weights = {}; const w = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT); let t; const seen = new Set();
    while ((t = w.nextNode())) { if (!t.data.trim()) continue; const el = t.parentElement; if (!el || seen.has(el) || el.closest('svg,script,style,noscript,[aria-hidden=true]') || !vis(el)) continue; seen.add(el);
      const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize); (sizes[fs] ||= []).push(el.tagName + '.' + String(el.className).split(' ')[0] + ' «' + t.data.trim().slice(0, 18) + '»'); weights[cs.fontWeight] = 1; }
    return { sizes: Object.fromEntries(Object.entries(sizes).map(([k, v]) => [k, v.slice(0, 2)])), weights: Object.keys(weights) };
  });
  try {
    for (const [W, H, mobile] of [[390, 844, true], [1440, 900, false]]) {
      const st = await S.openBrowser(browser, { origin, desktop: !mobile, context: mobile ? { viewport: { width: W, height: H }, isMobile: true, hasTouch: true } : { viewport: { width: W, height: H } } });
      const p = await st.open();
      await p.waitForFunction(id => Array.isArray(requests) && requests.some(r => r.id === id), rid, { timeout: 20000 });
      await p.waitForFunction(() => [...document.querySelectorAll('link[data-late-v151]')].every(l => l.media === 'all'), null, { timeout: 10000 }).catch(() => {});
      if (W === 390) {
        // Слои: первое правило страницы задаёт порядок, все файлы стилей сайта — внутри слоёв.
        const layers = await p.evaluate(() => {
          const out = { order: null, unlayered: [], names: new Set() };
          for (const sheet of document.styleSheets) { let rules; try { rules = [...sheet.cssRules]; } catch { continue; }
            for (const r of rules) { if (r instanceof CSSLayerStatementRule) { out.order ||= [...r.nameList].join(','); continue; } if (r instanceof CSSLayerBlockRule) { out.names.add(r.name); continue; }
              if (r instanceof CSSStyleRule || r instanceof CSSMediaRule) out.unlayered.push((sheet.ownerNode?.id || sheet.href || 'style') + ' ' + String(r.cssText).slice(0, 60)); } }
          return { order: out.order, unlayered: out.unlayered.slice(0, 5), names: [...out.names] };
        });
        check('порядок слоёв: reset, tokens, legacy, components, screens', layers.order === 'reset,tokens,legacy,components,screens', layers.order);
        check('слои legacy и components есть', layers.names.includes('legacy') && layers.names.includes('components'), layers.names);
        check('правил вне слоёв нет', layers.unlayered.length === 0, layers.unlayered);
        const own = await p.evaluate(() => { const s = gimmiCore.style('t159css', '.t159{color:red}'); const again = gimmiCore.style('t159css', '.x{}'); const ok = s === again && s.textContent.startsWith('@layer legacy{'); s.remove(); return ok; });
        check('gimmiCore.style: стиль модуля в слое legacy, один раз на id', own);
      }
      const screens = [['главная', () => navigate('home')], ['каталог', () => navigate('catalog')], ['желание', id => showRequest(id)], ['новое желание', () => { closeModal(); openRequest(); }]];
      for (const [name, fn] of screens) {
        await p.evaluate(fn, rid);
        // Ждём, пока экран дорисуется: текст страницы не меняется 400 мс и нет индикатора загрузки.
        await p.evaluate(() => new Promise(done => { let last = '', since = performance.now(); const t0 = performance.now();
          const tick = () => { const now = document.body.innerText.length + ':' + !!document.querySelector('.overlay.show .loader, #modal .loader');
            if (now !== last) { last = now; since = performance.now(); }
            if (performance.now() - since > 400 || performance.now() - t0 > 8000) done(); else requestAnimationFrame(tick); };
          requestAnimationFrame(tick); }));
        const m = await measure(p);
        const sizes = Object.keys(m.sizes).map(Number), off = sizes.filter(s => !SCALE.includes(s));
        check(`${W}: ${name} — не больше 8 кеглей (${sizes.sort((a, b) => a - b).join(' ')})`, sizes.length <= 8, m.sizes);
        check(`${W}: ${name} — только ступени шкалы, без дробных`, off.length === 0, Object.fromEntries(off.map(s => [s, m.sizes[s]])));
        check(`${W}: ${name} — насыщенности 400/600/750`, m.weights.every(x => WEIGHTS.includes(x)), m.weights);
      }
      await p.evaluate(() => { try { closeModal(); } catch { /* ignore: окно уже закрыто */ } });
      check(`${W}: нет ошибок на странице`, st.pageErrors.length === 0, st.pageErrors);
      await st.context?.close?.();
    }
    // Каталог компонентов
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 900 } }); const p = await ctx.newPage();
    await p.goto(origin + 'design.html');
    const d = await p.evaluate(() => {
      const h = sel => Math.round(document.querySelector(sel).getBoundingClientRect().height);
      const probe = document.createElement('div'); probe.innerHTML = '<style>@layer legacy{main button.g-btn{min-height:61px;background:#eaf0e7}}</style><button class="g-btn g-btn--primary">x</button>'; document.querySelector('main').append(probe);
      const won = Math.round(probe.querySelector('button').getBoundingClientRect().height); probe.remove();
      return { l: h('.g-btn--l'), m: h('.g-btn--primary:not(.g-btn--l):not(.g-btn--s)'), s: h('.g-btn--s'), robots: document.querySelector('meta[name=robots]')?.content, won };
    });
    check('design.html: кнопки 52/44/36', d.l === 52 && d.m === 44 && d.s === 36, d);
    check('design.html: закрыт от поиска', /noindex/.test(d.robots || ''), d.robots);
    check('компонент сильнее старого правила с большей специфичностью (слой components)', d.won === 44, d.won);
    await ctx.close();
  } catch (error) { failed++; console.log('FAIL исключение', error.stack || error); }
  await browser.close(); server.close();
  console.log(failed ? `Не пройдено: ${failed}` : 'Все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
