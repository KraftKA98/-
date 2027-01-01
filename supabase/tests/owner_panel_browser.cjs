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
      await st.ctx.close();
    }
  } catch (e) { console.error(e); failed++; }
  finally { gate(false); S.admin(`delete from public.hochu_owners where user_id = ${q(owner.id)}`); await browser.close(); server.close(); }
  console.log(failed ? `${failed} проверок не прошли` : 'Все проверки прошли');
  process.exit(failed ? 1 : 0);
})();
