// ГИММИ 151 (CL-053) в браузере: вкладка админки «Фоновые задачи» на стенде (stand.cjs).
// Владелец площадки: видит задачи и очередь, выключает/включает задачу, «Повторить» задачу и задание, журнал.
// Администратор: только просмотр. Обычный пользователь: вкладки нет, RPC отклоняется.
// Телефон 390 и компьютер 1280, светлая и тёмная тема: нет ошибок в консоли, нет горизонтальной прокрутки.
// Запуск: STAND_DB=gimi_ops node supabase/tests/ops_v151_browser.cjs [папка для скриншотов]
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8702), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (tag, name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + tag + ' · ' + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600))); };
const one = sql => admin(sql).split('\n').pop();

const SIZES = [
  { tag: 'телефон 390', context: { ...devices['iPhone 13'], deviceScaleFactor: 2 } },
  { tag: 'компьютер 1280', desktop: true, context: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 } },
];

async function open(browser, who, size, dark) {
  const st = await S.openBrowser(browser, { desktop: !!size.desktop, origin: ORIGIN, startAs: who, context: size.context });
  if (dark) await st.ctx.addInitScript(() => { try { localStorage.setItem('gimi-theme-v78', 'dark'); } catch {} });
  const consoleErrors = [];
  st.ctx.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
  const page = await st.open();
  return { st, page, consoleErrors };
}
const noScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
async function openTab(page) {
  await page.evaluate(() => navigate('admin'));
  await page.waitForSelector('#adminContent [data-ops-admin-tab-v151]', { timeout: 15000 });
  await page.click('#adminContent [data-ops-admin-tab-v151]');
  await page.waitForSelector('#adminOpsV151 .ops151-head', { timeout: 15000 });
  await page.waitForTimeout(500);
}
/* Ошибки стенда по чужим RPC (hochu_matching_requests_v9 — нет прав на схему auth в заглушке, gimi_launch_v62 — диагностика)
   были и до этой правки; здесь проверяем только запросы своего раздела. */
const opsErr = st => st.errors.filter(e => /gimmi_ops/.test(e));
const card = (page, name) => page.locator(`#adminOpsV151 [data-ops-task="${name}"]`);

async function main() {
  const n = Date.now() % 1e7;
  const owner = S.addUser('opso' + n, { moderator: true }), moder = S.addUser('opsa' + n, { moderator: true }), plain = S.addUser('opsu' + n);
  admin(`insert into public.hochu_owners (user_id) values (${q(owner.id)}) on conflict do nothing`);
  /* Данные раздела: пульс диспетчера, задача с ошибкой, задания в очереди (только тестовые виды). */
  admin(`delete from gimmi_ops_v151.jobs where kind like 'ops-browser-%'; delete from gimmi_ops_v151.tasks where name like 'ops-browser-%'`);
  admin(`insert into gimmi_ops_v151.tasks (name, fn, every, priority, description) values ('ops-browser-broken', 'public.ops_browser_missing()', interval '5 minutes', 5, 'Проверка: задача с ошибкой')`);
  admin(`insert into gimmi_ops_v151.jobs (kind, status, attempts, max_attempts, finished_at, last_error) values ('ops-browser-dead', 'dead', 5, 5, now(), 'P0001: проверка ошибки задания')`);
  admin(`insert into gimmi_ops_v151.jobs (kind, run_at) values ('ops-browser-later', now() + interval '1 hour')`);
  admin(`select gimmi_ops_v151.tick_at(now())`);
  const tasksTotal = Number(one('select count(*) from gimmi_ops_v151.tasks'));

  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  const shots = [];
  try {
    for (const size of SIZES) for (const dark of [false, true]) {
      const tag = `${size.tag} · ${dark ? 'тёмная' : 'светлая'}`;
      console.log(`\n=== ${tag.toUpperCase()} ===`);
      /* ---------- владелец ---------- */
      const o = await open(browser, owner, size, dark), p = o.page;
      await openTab(p);
      const cards = await p.locator('#adminOpsV151 [data-ops-task]').count();
      check(tag, `владелец видит все задачи (${tasksTotal})`, cards === tasksTotal, cards);
      check(tag, 'пульс диспетчера: «Диспетчер работает»', (await p.locator('#adminOpsV151 .ops151-pulse').innerText()).includes('Диспетчер работает'));
      const broken = card(p, 'ops-browser-broken');
      check(tag, 'задача с ошибкой показана первой, с текстом ошибки', (await p.locator('#adminOpsV151 [data-ops-task]').first().getAttribute('data-ops-task')) === 'ops-browser-broken'
        && (await broken.innerText()).includes('Функция задачи не найдена'));
      check(tag, 'перенесённая задача показывает период и описание', (await card(p, 'hochu-calls-clean-v38').innerText()).includes('каждые 10 мин')); // 158 (AUDIT-127): очистка звонков — раз в 10 минут
      check(tag, 'очередь: невыполненное и ожидающее задания', await p.locator('#adminOpsV151 [data-ops-job]').count() >= 2);
      check(tag, 'нет горизонтальной прокрутки', await noScroll(p));
      if (SHOTS) { const f = path.join(SHOTS, `${size.desktop ? 'd1280' : 'm390'}-${dark ? 'dark' : 'light'}-owner.png`); await p.screenshot({ path: f, fullPage: false }); shots.push(f); }
      /* Выключить → включить (подтверждение принимается стендом) */
      await card(p, 'gimmi-ops-cleanup-v151').locator('[data-ops-act="toggle"]').click();
      await p.waitForFunction(() => document.querySelector('#adminOpsV151 [data-ops-task="gimmi-ops-cleanup-v151"] [data-ops-act="toggle"]')?.textContent === 'Включить', null, { timeout: 8000 }).catch(() => {});
      check(tag, '«Выключить» выключает задачу в базе', one(`select enabled from gimmi_ops_v151.tasks where name = 'gimmi-ops-cleanup-v151'`) === 'f');
      await card(p, 'gimmi-ops-cleanup-v151').locator('[data-ops-act="toggle"]').click();
      await p.waitForFunction(() => document.querySelector('#adminOpsV151 [data-ops-task="gimmi-ops-cleanup-v151"] [data-ops-act="toggle"]')?.textContent === 'Выключить', null, { timeout: 8000 }).catch(() => {});
      check(tag, '«Включить» включает обратно', one(`select enabled from gimmi_ops_v151.tasks where name = 'gimmi-ops-cleanup-v151'`) === 't');
      /* Повторить задачу */
      admin(`update gimmi_ops_v151.tasks set next_run_at = now() + interval '1 hour' where name = 'ops-browser-broken'`);
      await card(p, 'ops-browser-broken').locator('[data-ops-act="run"]').click(); await p.waitForTimeout(900);
      check(tag, '«Повторить» ставит задачу на ближайший проход', one(`select next_run_at <= now() from gimmi_ops_v151.tasks where name = 'ops-browser-broken'`) === 't');
      /* Повторить невыполненное задание */
      const dead = one(`select id from gimmi_ops_v151.jobs where kind = 'ops-browser-dead' order by id desc limit 1`);
      await p.locator(`#adminOpsV151 [data-ops-job="${dead}"] [data-ops-act="retry"]`).click(); await p.waitForTimeout(900);
      check(tag, '«Повторить» задание возвращает его в очередь', one(`select status from gimmi_ops_v151.jobs where id = ${dead}`) === 'pending');
      admin(`update gimmi_ops_v151.jobs set status = 'dead', attempts = 5, finished_at = now() where id = ${dead}`);
      /* Журнал */
      await card(p, 'ops-browser-broken').locator('[data-ops-act="log"]').click(); await p.waitForTimeout(700);
      check(tag, '«Журнал» показывает записи запусков', (await card(p, 'ops-browser-broken').locator('.ops151-log').innerText()).includes('error'));
      check(tag, 'после действий нет горизонтальной прокрутки', await noScroll(p));
      if (SHOTS && !dark) { await card(p, 'ops-browser-broken').scrollIntoViewIfNeeded(); const f = path.join(SHOTS, `${size.desktop ? 'd1280' : 'm390'}-light-log.png`); await p.screenshot({ path: f }); shots.push(f); }
      const errs = [...o.st.pageErrors, ...o.consoleErrors.filter(e => !/Failed to load resource/.test(e))];
      check(tag, 'нет ошибок страницы и консоли, запросы раздела без ошибок (владелец)', !errs.length && !opsErr(o.st).length, [errs, opsErr(o.st)]);
      await o.st.ctx.close();

      /* ---------- администратор: только просмотр ---------- */
      const a = await open(browser, moder, size, dark), pa = a.page;
      await openTab(pa);
      check(tag, 'администратор видит задачи', await pa.locator('#adminOpsV151 [data-ops-task]').count() === tasksTotal);
      check(tag, 'у администратора нет кнопок «Выключить», «Повторить»', await pa.locator('#adminOpsV151 [data-ops-act="toggle"], #adminOpsV151 [data-ops-act="run"], #adminOpsV151 [data-ops-act="retry"]').count() === 0);
      check(tag, 'администратору объяснено, кто меняет задачи', (await pa.locator('#adminOpsV151').innerText()).includes('только владелец площадки'));
      check(tag, 'нет горизонтальной прокрутки (администратор)', await noScroll(pa));
      if (SHOTS && size.desktop === undefined && !dark) { const f = path.join(SHOTS, 'm390-light-admin.png'); await pa.screenshot({ path: f }); shots.push(f); }
      const errsA = [...a.st.pageErrors, ...a.consoleErrors.filter(e => !/Failed to load resource/.test(e))];
      check(tag, 'нет ошибок страницы и консоли, запросы раздела без ошибок (администратор)', !errsA.length && !opsErr(a.st).length, [errsA, opsErr(a.st)]);
      await a.st.ctx.close();
    }

    /* ---------- обычный пользователь ---------- */
    const u = await open(browser, plain, SIZES[0], false), pu = u.page;
    await pu.evaluate(() => navigate('admin')); await pu.waitForTimeout(800);
    check('пользователь', 'панель модерации и вкладка недоступны', !(await pu.locator('#admin.page.active').count()) && !(await pu.locator('[data-ops-admin-tab-v151]').count()));
    const res = await pu.evaluate(async () => { const r = await db.rpc('gimmi_ops_admin_v151', { p_action: 'list', p_data: {} }); return r.error ? r.error.code || 'error' : 'данные'; });
    check('пользователь', 'RPC «Фоновых задач» отклоняется', res === '42501', res);
    const lazy = await pu.evaluate(() => [...document.scripts].some(s => /ops-admin-v151/.test(s.src)));
    check('пользователь', 'код раздела не загружается без админки (ленивая загрузка)', !lazy);
    await u.st.ctx.close();
  } finally {
    await browser.close(); server.close();
    admin(`delete from gimmi_ops_v151.jobs where kind like 'ops-browser-%'; delete from gimmi_ops_v151.tasks where name like 'ops-browser-%'; delete from gimmi_ops_v151.log where name like 'ops-browser-%'`);
    admin(`delete from public.hochu_owners where user_id = ${q(owner.id)}; delete from public.hochu_admins where user_id in (${q(owner.id)}, ${q(moder.id)})`);
  }
  console.log(`\nИтого: ${passed} ok, ${failed} ошибок${shots.length ? '\nСкриншоты: ' + shots.join(', ') : ''}`);
  process.exitCode = failed ? 1 : 0;
}
main().catch(e => { console.error(e); process.exit(1); });
