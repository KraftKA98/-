// ГИММИ 164.3.81 (аудит, п. 286) на закрытом стенде, Chromium: вопрос «Как прошла встреча?» из уведомления, ответ, счётчик у организатора.
// Запуск: STAND_DB=gimi_ci node supabase/tests/meet_outcomes_v164_browser.cjs
const pw = require('playwright');
const path = require('path');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8741), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.env.SHOTS;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const q = t => "'" + String(t).replace(/'/g, "''") + "'";
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const text = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.replace(/\s+/g, ' ') || '');
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, org = S.addUser('mo' + n), a = S.addUser('ma' + n), b = S.addUser('mb' + n);
    const ids = S.admin(`with m as (insert into gimi_meet_private.meets (author_id, title, format, city, needed, status, terms_version) values (${q(org.id)}, ${q('Футбол во дворе ' + n)}, 'football', 'Пермь', 3, 'booked', 1) returning id),
      p as (insert into gimi_meet_private.proposals (meet_id, proposer_id, starts_at, address, price_per_person, confirm_deadline, status) select id, ${q(org.id)}, now() - interval '7 hours', 'Поле у школы', 0, now() - interval '1 day', 'accepted' from m returning id, meet_id),
      c as (insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) select m.id, u, 1, 'confirmed' from m, unnest(array[${[org, a, b].map(x => q(x.id)).join(',')}]::uuid[]) u)
      select meet_id || '|' || id from p`).trim().split('|');
    S.admin(`update gimi_meet_private.meets set chosen_proposal_id = ${q(ids[1])} where id = ${q(ids[0])}; select gimi_meet_private.close_due();`);
    const meet = ids[0];

    for (const [who, desktop] of [[a, false], [b, true]]) {
      const tag = desktop ? 'компьютер' : 'телефон';
      const st = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: who }), page = await st.open('');
      await until(page, () => !!user && notifications.some(x => x.title === 'Как прошла встреча?'));
      await page.evaluate(() => openNotificationsV36());
      const open = page.locator('#modal [data-meet-notice-v101]').first();
      await open.waitFor({ state: 'attached', timeout: 10000 });
      const row = page.locator('#notificationsList .notif', { has: page.locator('[data-meet-notice-v101]') }).first();
      check(`${tag}: в списке — строка «Как прошла встреча?»`, /Как прошла встреча\?/.test(await row.locator('.notice-row-v164').innerText()), await text(page));
      await row.locator('.notice-row-v164').click(); // п. 494: открывает вся строка
      check(`${tag}: открыта эта встреча с вопросом`, await until(page, id => !!document.querySelector(`#modal [data-meet-detail-v101="${id}"] .meet-outcome-v164`), meet), await text(page));
      const t = await text(page);
      check(`${tag}: два ответа и пояснение, что организатор их не видит`, /Встреча состоялась/.test(t) && /Организатор не пришёл/.test(t) && /Организатор не видит, кто как ответил/.test(t), t);
      const box = await page.evaluate(() => { const m = document.querySelector('#modal'), list = [...document.querySelectorAll('.meet-outcome-v164 button')].map(x => Math.round(x.getBoundingClientRect().height)); return { wide: m.scrollWidth > m.clientWidth + 1, list }; });
      check(`${tag}: кнопки не меньше 44 px, окно не шире экрана`, !box.wide && box.list.every(h => h >= 44), box);
      await page.locator('.meet-outcome-v164').scrollIntoViewIfNeeded(); await shot(page, `meet-outcome-${desktop ? 'd' : 'm'}-ask`);
      await page.click('.meet-outcome-v164 [data-happened="false"]');
      check(`${tag}: ответ записан и отмечен`, await until(page, () => document.querySelector('.meet-outcome-v164 [data-happened="false"]')?.getAttribute('aria-pressed') === 'true'), await text(page));
      const after = await text(page);
      if (who === a) check(`${tag}: один ответ «не пришёл» ничего не решает`, !/по ответам участников/i.test(after) && /провёл встреч: 1/.test(after), after);
      else {
        check(`${tag}: два ответа — встреча отмечена как несостоявшаяся, у организатора счётчик`, /По ответам участников встреча не состоялась/.test(after) && /не пришёл: 1/.test(after) && !/провёл встреч/.test(after), after);
        await shot(page, 'meet-outcome-d-missed');
        await page.click('.meet-outcome-v164 [data-happened="true"]');
        check(`${tag}: ответ можно изменить`, await until(page, () => document.querySelector('.meet-outcome-v164 [data-happened="true"]')?.getAttribute('aria-pressed') === 'true' && !/По ответам участников/.test(document.querySelector('#modal').innerText)), await text(page));
      }
      check(`${tag}: ошибок страницы нет`, st.pageErrors.length === 0, st.pageErrors);
      await st.ctx.close();
    }

    const O = await S.openBrowser(browser, { origin: ORIGIN, startAs: org }), o = await O.open('');
    await until(o, () => !!user);
    await o.evaluate(id => gimiMeetV101.open(id), meet);
    await until(o, id => !!document.querySelector(`#modal [data-meet-detail-v101="${id}"]`), meet);
    const mine = await text(o);
    check('организатор: вопроса и чужих ответов не видит', !/Как прошла встреча\?/.test(mine) && !/не пришёл/.test(mine), mine);
    const G = await S.openBrowser(browser, { origin: ORIGIN }), g = await G.open('');
    await g.evaluate(id => gimiMeetV101.open(id), meet);
    await until(g, id => !!document.querySelector(`#modal [data-meet-detail-v101="${id}"]`), meet);
    const guest = await text(g);
    check('гость: счётчик организатора виден, вопроса нет', /провёл встреч: 1/.test(guest) && !/Как прошла встреча\?/.test(guest), guest);
    check('ошибок страницы нет', !O.pageErrors.length && !G.pageErrors.length, [O.pageErrors, G.pageErrors]);
  } catch (e) { check('сценарий без исключений', false, String(e.stack || e)); }
  await browser.close(); server.close();
  console.log(`meet_outcomes_v164_browser: ${passed} ok, ${failed} FAIL`);
  process.exit(failed ? 1 : 0);
})();
