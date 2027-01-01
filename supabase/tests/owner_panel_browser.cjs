// Аудит 164.3.136: панель владельца — «Сегодня» первым экраном (ADM-001), переключатели группами с причиной для защиты (ADM-004),
// возраст проверки восстановления (ADM-006). Телефон и компьютер, светлая и тёмная тема (снимки — SHOTS=<папка>).
//   STAND_DB=<стенд> STAND_PORT=<порт> node supabase/tests/owner_panel_browser.cjs
const S = require('./stand.cjs'), pw = require('playwright'), path = require('path');
const { q } = S, n = Date.now() % 1e8, one = s => S.admin(s).trim();
let failed = 0;
const check = (name, ok, more) => { console.log((ok ? 'ok    ' : 'FAIL  ') + name + (ok ? '' : ' ' + JSON.stringify(more ?? '').slice(0, 500))); if (!ok) failed++; };
(async () => {
  const owner = S.addUser('op-owner' + n, { moderator: true });
  S.admin(`insert into public.hochu_owners (user_id) values (${q(owner.id)}) on conflict do nothing;
    delete from gimmi_ops_v151.backups;
    insert into gimmi_ops_v151.backups (kind, made_at, ok, bytes) values ('db', now() - interval '20 hours', true, 1048576), ('storage', now() - interval '20 hours', true, 1048576), ('restore_check', now() - interval '120 days', true, null);`);
  // Миграция 20270201100100 может быть ещё не применена: тогда плиток и раздела нет, а остальное работает как прежде.
  const fresh = one(`select to_regprocedure('gimmi_core.stalled_deals()') is not null`) === 't';
  const buyer = S.addUser('op-buyer' + n), seller = S.addUser('op-seller' + n);
  S.admin(`set session_replication_role = replica; delete from public.hochu_admins where user_id = ${q(buyer.id)}; do $$ declare r uuid; o uuid; begin
    insert into public.requests (buyer_id, title, category, city, budget, created_at, expires_at) values (${q(buyer.id)}, 'Дубовый стол ${n}', 'Мебель', 'Пермь', 9000, now() - interval '20 days', now() + interval '20 days') returning id into r;
    insert into public.offers (request_id, seller_id, price, description, created_at) values (r, ${q(seller.id)}, 8000, 'Есть', now() - interval '19 days') returning id into o;
    insert into public.deals (request_id, offer_id, buyer_id, seller_id, selected_at, offer_price) values (r, o, ${q(buyer.id)}, ${q(seller.id)}, now() - interval '9 days', 8000); end $$`);
  const port = Number(process.env.STAND_PORT || 9510), origin = `http://localhost:${port}/`, server = await S.serve(port);
  const browser = await pw.chromium.launch(process.env.PW_EXECUTABLE ? { executablePath: process.env.PW_EXECUTABLE, args: ['--no-sandbox'] } : {});
  const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, name + '.png') }); };
  const gate = on => S.admin(`update gimmi_v156_private.flags set enabled = ${on} where key = 'admin_mfa_required'; update gimmi_v156_private.flags set enabled = true where key = 'auth_gate'`);
  try {
    for (const [w, h, dark] of [[390, 844, false], [320, 640, true], [1280, 900, false]]) {
      const tag = `${w}${dark ? ' тёмная' : ''}: `;
      const st = await S.openBrowser(browser, { origin, startAs: owner, context: { viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light' } });
      const p = await st.open();
      if (dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
      await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
      await p.waitForFunction(() => typeof isOwner !== 'undefined' && isOwner && isAdmin, null, { timeout: 15000 });
      await p.evaluate(() => navigate('profile'));
      const today = p.locator('#profile [data-action="go-admin-v158"][data-page="owner"]');
      await today.waitFor({ timeout: 15000 });
      check(tag + 'ADM-001: в профиле «Сегодня» — сразу под «Модерация»', await today.innerText() === 'Сегодня' && await p.evaluate(() => document.querySelector('#profile [data-page="owner"]').previousElementSibling?.textContent.trim()) === 'Модерация');
      await shot(p, `profile-${w}`);
      await today.click();
      await p.waitForSelector('#todayV157 .today-tile-v157', { timeout: 20000 }); await p.waitForSelector('.control154');
      await p.waitForFunction(() => /версия/.test(document.getElementById('todaySite')?.textContent || ''), null, { timeout: 15000 }).catch(() => null);
      const at = await p.evaluate(() => { const top = s => Math.round(document.querySelector(s).getBoundingClientRect().top + scrollY); return { today: top('#todayV157'), hub: top('.control154'), site: document.getElementById('todaySite').textContent, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
      check(tag + 'ADM-001: «Сегодня» — первый блок, перечень разделов ниже, версия видна', at.today < h / 2 && at.hub > at.today && /^Сайт отвечает · версия \d/.test(at.site), at);
      check(tag + 'панель без горизонтальной прокрутки', at.wide <= 1, at.wide);
      await shot(p, `owner-${w}`);

      await p.evaluate(() => showControlV156('flags'));
      await p.waitForSelector('[data-flag-group="2"]', { timeout: 20000 });
      const g = await p.evaluate(() => [...document.querySelectorAll('[data-flag-group]')].map(x => [x.querySelector('h3').textContent, x.querySelectorAll('article.c156-user').length, !!x.querySelector('[data-id="auth_gate"]')]));
      check(tag + 'ADM-004: три группы, защита — первая', g.length === 3 && g[0][0] === 'Защита и остановка сайта' && g[0][1] === 2 && g[0][2] && g[1][0] === 'Ждут документов' && g[2][0] === 'Обычные функции', g);
      const names = await p.evaluate(() => [...document.querySelectorAll('article.c156-user')].map(x => x.querySelector('b').textContent));
      check(tag + 'ADM-004: в названиях нет номеров пунктов', names.length > 15 && names.every(x => !/(^|\s)пп?\.|[A-Z]{3}-\d/i.test(x)), names);
      await shot(p, `flags-${w}`);
      // Защитный ключ: без причины не отправляется, с причиной — записывается в журнал.
      S.admin(`delete from gimmi_v156_private.flag_log where key = 'auth_gate'`);
      await p.locator('[data-c156-act="flag"][data-id="auth_gate"]').click();
      const ask = p.locator('dialog.g-ask[open]');
      check(tag + 'ADM-004: вопрос называет защиту и последствия', /Выключить «Проверка сеанса и кода входа»\?/.test(await ask.innerText()) && /старый сеанс/.test(await ask.innerText()), await ask.innerText());
      await ask.locator('button[value=ok]').click();
      check(tag + 'ADM-004: без причины защита не выключается', /Напиши причину/.test(await ask.innerText()) && one(`select enabled from gimmi_v156_private.flags where key = 'auth_gate'`) === 't');
      await shot(p, `ask-${w}`);
      await ask.locator('input').fill('Проверка выключателя'); await ask.locator('button[value=ok]').click();
      await p.waitForFunction(() => document.querySelector('[data-c156-act="flag"][data-id="auth_gate"]')?.dataset.on === '0', null, { timeout: 10000 }).catch(() => null);
      check(tag + 'ADM-004: причина записана в журнал', one(`select enabled || ' ' || coalesce(note, '') from gimmi_v156_private.flag_log where key = 'auth_gate' order by at desc limit 1`) === 'false Проверка выключателя');
      gate(false);

      await p.evaluate(() => showControlV156('health'));
      const line = p.locator('[data-restore-check]'); await line.waitFor({ timeout: 20000 });
      check(tag + 'ADM-006: давняя проверка восстановления выделена, возраст виден; свежие копии — нет', await line.getAttribute('role') === 'alert' && /120 дн\. назад/.test(await line.innerText()) && await p.locator('[data-c157-ops] [role=alert]').count() === 1, await line.innerText());
      await line.scrollIntoViewIfNeeded(); await shot(p, `backup-${w}`);
      const tiles = await p.evaluate(async () => { closeModal?.(); await navigate('owner'); for (let i = 0; i < 80 && !document.querySelector('#todayV157 .today-tile-v157'); i++) await new Promise(r => setTimeout(r, 100)); return [...document.querySelectorAll('#todayV157 .today-tile-v157')].map(t => t.innerText.replace(/\s+/g, ' ')); });
      if (!fresh) check(tag + 'старая база: «Сегодня» прежняя — шесть чисел', tiles.length === 6, tiles);
      else {
        check(tag + 'ADM-001: сделки без движения, копии и сбои — в «Сегодня»', tiles.length === 9 && tiles.some(x => /сделок без движения дольше 3 дней, самая старая — \d+ дн/.test(x)) && tiles.some(x => /^20 ч копии базы и файлов; восстановление проверено: 120 дн/.test(x)) && tiles.some(x => /сбоев/.test(x)), tiles);
        check(tag + 'BIZ-001: письма в очереди и доля авторов со связью вне сайта', /придёт уведомление вне сайта: \d+ из \d+.*Писем в очереди: \d+/.test(await p.innerText('#todayV157')), await p.innerText('#todayV157'));
        await shot(p, `tiles-${w}`);
        await p.evaluate(() => showControlV156('market'));
        const row = p.locator('[data-stalled]', { hasText: 'Дубовый стол ' + n }); await row.waitFor({ timeout: 20000 });
        check(tag + 'ADM-002: желание, этап, чей шаг, сколько стоит — без имён и цен', /стоит 9 дн · продавец выбран · оба ещё не согласовали условия/.test(await row.innerText()) && !/op-buyer|8 000/.test(await row.innerText()), await row.innerText());
        if (w === 390) { await row.locator('[data-c156-act=remind]').click(); await p.waitForFunction(() => [...document.querySelectorAll('[data-stalled] [data-c156-act=remind]')].some(b => b.textContent === 'Напомнили'), null, { timeout: 10000 }).catch(() => null); check('ADM-002: напоминание ушло обеим сторонам', one(`select count(*) from public.notifications where recipient_id in (${q(buyer.id)}, ${q(seller.id)}) and title = 'Сделка ждёт следующего шага'`) === '2'); }
        else check(tag + 'ADM-002: недавно напомнили — кнопка выключена', await row.locator('[data-c156-act=remind]').isDisabled());
        await row.scrollIntoViewIfNeeded(); await shot(p, `stalled-${w}`);
        await p.evaluate(() => showControlV156('concierge:day')); await p.waitForSelector('[data-c164-filter=older]', { timeout: 20000 });
        check(tag + 'ADM-003: плитка открывает тот же отбор — «дольше суток»', await p.locator('[data-c164-filter=older]').inputValue() === '1' && /дольше суток/.test(await p.innerText('[data-c164-count]')));
      }
      await p.evaluate(async () => { closeModal?.(); await navigate('admin'); adminSwitchSection('audit'); });
      const pick = p.locator('#adminAuditKind'); await pick.waitFor({ state: 'attached', timeout: 20000 });
      await p.evaluate(() => { const el = document.getElementById('adminAuditKind'); el.value = 'settings'; el.dispatchEvent(new Event('change', { bubbles: true })); });
      await p.waitForFunction(f => { const x = document.getElementById('adminAuditResults')?.textContent || ''; return f ? /функция: Проверка сеанса/.test(x) : x && !/Загрузка/.test(x); }, fresh, { timeout: 10000 }).catch(() => null);
      const journal = await p.evaluate(() => document.getElementById('adminAuditResults')?.textContent || '');
      check(tag + 'ADM-005: «Права и настройки» в «Истории»', fresh ? /Выключена функция: Проверка сеанса/.test(journal) && /Проверка выключателя/.test(journal) : journal.length > 0 && !/Загрузка|Не удалось/.test(journal), journal.slice(0, 300));
      await shot(p, `journal-${w}`);
      await st.ctx.close();
    }
  } catch (e) { console.error(e); failed++; }
  finally { gate(false); S.admin(`delete from public.hochu_owners where user_id = ${q(owner.id)}`); await browser.close(); server.close(); }
  console.log(failed ? `${failed} проверок не прошли` : 'Все проверки прошли');
  process.exit(failed ? 1 : 0);
})();
