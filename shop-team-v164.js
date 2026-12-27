/* Новый аудит, пп. 506 и 592: команда магазина. Сотрудники — строками, удаление и смена роли — за нажатием на строку,
   приглашение — одной кнопкой с готовой ссылкой. Сотрудник видит только своё и сам выходит из команды.
   Ссылка — ?team=<код>: одноразовая, 7 дней; в базе хранится только отпечаток кода (gimmi_team).
   Файл по требованию: openShopTeam (business-tools.js) и вход по ссылке (index.src.html). */
(() => {
  'use strict';
  const { html, actions } = gimmiCore, OWNER = 3;
  const ROLE = { manager: 'Менеджер', viewer: 'Наблюдатель' };
  const ABOUT = { manager: 'ведёт назначенные сделки и заявки магазина', viewer: 'только смотрит заявки и показатели' };
  const day = value => new Date(value).toLocaleDateString('ru-RU');
  gimmiCore.style('shop-team-v164', `
    .crew-v164{display:grid;gap:10px}
    .crew-row-v164{border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface)}
    .crew-row-v164>summary{display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:48px;padding:6px 14px;cursor:pointer;list-style:none}
    .crew-row-v164>summary::-webkit-details-marker{display:none}
    .crew-row-v164>summary b{overflow-wrap:anywhere}
    .crew-row-v164>summary span{flex:none;font-weight:400;font-size:13px;color:var(--g-muted)}
    .crew-row-v164>div{display:grid;gap:8px;padding:0 14px 12px}
    .crew-row-v164 p{margin:0}
    .crew-link-v164{display:grid;gap:8px}
    .crew-pass-v164{display:flex;justify-content:space-between;align-items:center;gap:10px}
    .crew-pass-v164 .btn{flex:none}
    .crew-roles-v164{display:grid;gap:4px;margin:0;padding:0;border:0}
    .crew-roles-v164 label{display:flex;align-items:flex-start;gap:8px;min-height:44px;padding:8px 0}`, 'screens');
  const team = (action, data) => gimmiCore.rpc('gimmi_team', { p_action: action, p_data: data });
  const linkOf = token => { const u = new URL('./', location.href); u.search = '?team=' + token; return u.href; };
  const state = m => m.status === 'pending' ? 'ждёт ответа' : m.status === 'active' ? (m.asked_role ? ROLE[m.role] + ' → ' + ROLE[m.asked_role] : ROLE[m.role]) : m.status === 'declined' ? 'отказ или выход' : 'удалён';
  const score = m => Number(m.assigned) ? `Назначено ${Number(m.assigned)} · выбрано покупателем ${Number(m.won)} · ${Math.round(Number(m.won) / Number(m.assigned) * 100)}%` : 'Заявок пока не назначали';

  function row(m, shop, owner) {
    const active = m.status === 'active', other = m.role === 'manager' ? 'viewer' : 'manager';
    const again = m.status === 'declined' && m.decided_at ? new Date(new Date(m.decided_at).getTime() + 30 * 864e5) : null;
    return html`<details class="crew-row-v164"><summary><b>${m.name}</b><span>${state(m)}</span></summary><div>
      <p class="small muted">${ROLE[m.role]} ${ABOUT[m.role]}.</p>${active ? html`<p class="small">${score(m)}</p>` : ''}
      ${m.asked_role ? html`<p class="small muted">Новая роль ждёт согласия. До ответа действует прежняя.</p>` : ''}
      ${again && again > new Date() ? html`<p class="small muted">Позвать снова можно с ${day(again)}.</p>` : ''}
      ${owner && active ? html`<button type="button" class="btn ghost" data-action="crew-role" data-shop="${shop}" data-user="${m.user_id}" data-role="${other}">${other === 'viewer' ? 'Сделать наблюдателем' : 'Предложить роль менеджера'}</button>` : ''}
      ${owner && (active || m.status === 'pending') ? html`<button type="button" class="btn gray" data-action="crew-remove" data-shop="${shop}" data-user="${m.user_id}" data-name="${m.name}">${active ? 'Удалить из команды' : 'Отменить приглашение'}</button>` : ''}</div></details>`;
  }
  const invite = shop => html`<section class="card crew-link-v164"><h3>Позвать в команду</h3>
      <fieldset class="crew-roles-v164" aria-label="Роль">${['manager', 'viewer'].map(r => html`<label><input type="radio" name="crew_role" value="${r}" ${r === 'manager' ? 'checked' : ''}><span><b>${ROLE[r]}</b> — ${ABOUT[r]}</span></label>`)}</fieldset>
      <button type="button" class="btn block" data-action="crew-link" data-shop="${shop}">Получить ссылку-приглашение</button><div data-crew-link hidden></div>
      <details><summary>Позвать по профилю</summary><form data-action-submit="crew-invite" data-shop="${shop}"><label class="fieldset"><span class="fieldlabel">Ссылка на профиль человека в ГИММИ</span><input class="field" name="user" required autocomplete="off"></label><p class="qa-error" role="alert"></p><button class="btn ghost block" type="submit">Пригласить</button></form></details></section>`;

  /* Аудит 116, п. 704: действующие ссылки — на виду, с отзывом. Прежняя база такого действия не знает — раздела просто нет. */
  let links = [];
  const listOf = async shop => {
    links = [];
    try { links = await team('links', { shop_id: shop }) || []; } catch (e) { if (e?.code !== '42501' && e?.code !== '22023') gimmiCore.report('crew-links', 'shop-team-v164', e); }
  };
  const waitingLinks = shop => links.length ? html`<section class="card crew-link-v164" data-crew-links><h3>Действующие ссылки</h3><p class="small muted">Каждая сработает один раз. Отправил не туда — отзови.</p>
      ${links.map(l => html`<div class="crew-pass-v164"><span><b>${ROLE[l.role]}</b> · до ${day(l.expires_at)}</span><button type="button" class="btn ghost" data-action="crew-revoke" data-shop="${shop}" data-id="${l.id}" aria-label="Отозвать ссылку: ${ROLE[l.role].toLowerCase()}, до ${day(l.expires_at)}">Отозвать</button></div>`)}</section>` : '';

  function open(shop) {
    return growthView('Команда', () => Promise.all([socialRpc('team_get', { shop_id: shop }), gimmiCore.rpc('gimmi_seller_desk'), listOf(shop)]), ([rows, desk]) => {
      const mine = desk.shops.find(s => s.id === shop), owner = mine?.role === OWNER, me = rows.find(m => m.user_id === user.id);
      const now = rows.filter(m => ['active', 'pending'].includes(m.status)), past = rows.filter(m => !now.includes(m));
      return html`<section class="crew-v164"><p class="small muted">${mine ? 'Магазин «' + mine.name + '». ' : ''}${owner ? 'Нажми на человека, чтобы сменить роль или удалить его из команды.' : 'Личная переписка владельца тебе не видна.'}</p>
        ${me ? html`<section class="card"><b>${ROLE[me.role]} · в команде</b><p class="small">${score(me)}</p><button type="button" class="btn gray" data-action="crew-leave" data-shop="${shop}">Выйти из команды</button></section>` : ''}
        ${now.filter(m => m !== me).map(m => row(m, shop, owner))}${now.length ? '' : html`<p class="empty">В команде пока только ты.</p>`}
        ${owner ? html`${invite(shop)}${waitingLinks(shop)}` : ''}${owner && past.length ? html`<details><summary>Раньше были в команде или отказались · ${past.length}</summary><div class="crew-v164">${past.map(m => row(m, shop, owner))}</div></details>` : ''}</section>`.toString();
    });
  }

  /* Сервер отвечает понятными русскими отказами («Позвать снова можно с …») — показываем их как есть. */
  async function act(button, work) {
    if (!requireAuth() || button.disabled) return;
    const actor = user.id; button.disabled = true;
    try { await work(actor); } catch (e) { if (user?.id === actor) toast(workspaceError(e)); } finally { button.disabled = false; }
  }
  actions.on('crew-link', b => act(b, async actor => {
    const box = b.closest('.crew-link-v164'), role = box.querySelector('[name=crew_role]:checked').value;
    const made = await team('link', { shop_id: b.dataset.shop, role });
    if (user?.id !== actor || !box.isConnected) return;
    const host = box.querySelector('[data-crew-link]');
    host.hidden = false;
    host.innerHTML = html`<p class="small">Отправь эту ссылку сотруднику. Она сработает один раз и действует до ${day(made.expires_at)}. Роль: ${ROLE[made.role].toLowerCase()}.</p><input class="field" readonly aria-label="Ссылка-приглашение" value="${linkOf(made.token)}"><div class="workspace-actions"><button type="button" class="btn" data-action="crew-copy">Скопировать ссылку</button>${navigator.share ? html`<button type="button" class="btn ghost" data-action="crew-share">Поделиться</button>` : ''}</div>`.toString();
    b.textContent = 'Получить ещё одну ссылку';
    await listOf(b.dataset.shop);
    if (!box.isConnected) return;
    box.parentNode.querySelector('[data-crew-links]')?.remove();
    box.insertAdjacentHTML('afterend', String(waitingLinks(b.dataset.shop)));
  }));
  const shown = b => b.closest('[data-crew-link]').querySelector('input');
  actions.on('crew-copy', async b => {
    try { await navigator.clipboard.writeText(shown(b).value); toast('Ссылка скопирована'); } catch { shown(b).select(); toast('Скопируй выделенную ссылку'); }
  });
  actions.on('crew-share', b => navigator.share({ title: 'Приглашение в команду магазина', url: shown(b).value }).catch(e => { if (e?.name !== 'AbortError') gimmiCore.report('crew-share', 'shop-team-v164', e); }));
  actions.on('crew-role', b => act(b, async () => { await team('invite', { shop_id: b.dataset.shop, user_id: b.dataset.user, role: b.dataset.role }); toast(b.dataset.role === 'viewer' ? 'Роль изменена: теперь наблюдатель' : 'Предложение отправлено — роль сменится после согласия'); await open(b.dataset.shop); }));
  actions.on('crew-remove', async b => {
    if (await gimmiCore.ask({ title: 'Убрать из команды?', text: b.dataset.name + ': доступ к магазину закроется, назначенные сделки и заявки вернутся к тебе.', input: false, ok: 'Убрать', danger: true })) socialDo(b, 'team_remove', { shop_id: b.dataset.shop, user_id: b.dataset.user }, async () => {
      const shop = b.dataset.shop, actor = user.id;
      await open(shop);
      /* Убранного прежние ссылки не вернут. Остальные могли быть обещаны новым людям — решает владелец. */
      if (links.length && user?.id === actor && await gimmiCore.ask({ title: 'Отозвать и остальные ссылки?', text: `Действующих ссылок в команду: ${links.length}. ${b.dataset.name} по ним уже не войдёт, а другие люди — смогут.`, input: false, ok: 'Отозвать все', cancel: 'Оставить' }) && user?.id === actor) {
        await team('link_revoke', { shop_id: shop, all: true });
        toast('Ссылки отозваны'); await open(shop);
      }
    });
  });
  actions.on('crew-revoke', b => act(b, async () => { await team('link_revoke', { shop_id: b.dataset.shop, id: b.dataset.id }); toast('Ссылка отозвана: по ней больше не войти'); await open(b.dataset.shop); }));
  actions.on('crew-leave', async b => {
    if (!await gimmiCore.ask({ title: 'Выйти из команды?', text: 'Доступ к магазину закроется сразу. Твои сделки и заявки вернутся владельцу, он и покупатели получат уведомление. Переписка сохранится у магазина.', input: false, ok: 'Выйти', danger: true })) return;
    act(b, async () => { await team('leave', { shop_id: b.dataset.shop }); toast('Ты больше не в команде'); await openBusinessHub(); });
  });
  actions.on('crew-invite', (form, event) => workspaceAction({ currentTarget: form, preventDefault: () => event.preventDefault() }, async () => {
    const id = form.elements.user.value.match(/[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}/i)?.[0];
    if (!id) throw Error('Нужна ссылка на профиль: открой профиль человека и нажми «Поделиться»');
    const sent = await team('invite', { shop_id: form.dataset.shop, user_id: id, role: form.closest('.crew-link-v164').querySelector('[name=crew_role]:checked').value });
    toast(sent?.already ? 'Уже приглашён: ждём ответа' : 'Приглашение отправлено'); await open(form.dataset.shop);
  }));

  /* ---------- Вход по ссылке: сначала показываем, куда зовут и что откроется, потом человек соглашается ---------- */
  let waiting = '';
  const forget = () => { waiting = ''; const u = new URL(location.href); u.searchParams.delete('team'); history.replaceState(history.state, '', u); };
  async function join(token) {
    waiting = token;
    if (!user) {
      openAuth();
      const lead = document.querySelector('#modal .auth-lead-v65');
      if (lead) lead.textContent = 'Тебя зовут в команду магазина. Войди — покажем, в какой и с какой ролью.';
      return;
    }
    const same = gimmiCore.same(); // п. 533: пока шёл ответ, человек мог открыть другое окно
    waiting = '';
    try {
      const info = await team('link_view', { token });
      if (!same()) return;
      modal({ title: 'Приглашение в команду', body: html`<section data-workspace-private><h3>${info.name}</h3>${info.own ? html`<p>Это твой магазин. Отправь ссылку сотруднику — она сработает один раз.</p>` : info.member ? html`<p>Ты уже в этой команде.</p>` : html`<p>Роль: <b>${ROLE[info.role].toLowerCase()}</b> — ${ABOUT[info.role]}.</p><p class="small muted">Твоё имя увидят владелец и команда, а по назначенным сделкам — и покупатели. Выйти из команды можно в любой момент.</p><button type="button" class="btn block" data-main-action-v51 data-action="crew-join" data-token="${token}">Вступить в команду</button>`}<button type="button" class="btn ghost block" data-action="crew-later">Закрыть</button></section>`.toString() });
    } catch (e) {
      if (!same()) return;
      forget();
      modal({ title: 'Приглашение не открылось', body: html`<p>${workspaceError(e)}</p><button type="button" class="btn block" data-on-click="closeModal()">Понятно</button>`.toString() });
    }
  }
  actions.on('crew-later', () => { forget(); closeModal(); });
  actions.on('crew-join', b => act(b, async () => { await team('link_accept', { token: b.dataset.token }); forget(); toast('Ты в команде'); await openBusinessHub(); }));
  document.addEventListener('gimmi:refreshed', () => { if (user && waiting) void join(waiting); });
  window.gimmiCrewV164 = { open, join };
})();
