/* Новый аудит, п. 612: витрина магазина по ссылке ?store=<адрес> видна всем, без входа; вход — только чтобы написать магазину.
   Сервер отдаёт гостю название, город, описание, цвет, сайт и товары — без людей и контактов (hochu_social_v27 → public_store).
   Здесь же настройки витрины: готовая ссылка, «Скопировать ссылку», «Поделиться» и закрытие витрины.
   Файл по требованию: openPublicStore и openStorefrontSettings (business-tools.js). */
(() => {
  'use strict';
  const { html, actions, money } = gimmiCore;
  gimmiCore.style('store-v164', `
    .store-v164{display:grid;gap:12px;padding-top:12px;border-top:5px solid var(--g-green)}
    .store-v164 :is(h3,p){margin:0;overflow-wrap:anywhere}
    .store-v164 .qa-text{white-space:pre-line}
    .store-goods-v164{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:8px;margin:0;padding:0;list-style:none}
    .store-goods-v164 li{display:grid;align-content:space-between;gap:8px;padding:12px 14px;border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface)}
    .store-goods-v164 b{overflow-wrap:anywhere}
    .store-goods-v164 span{white-space:nowrap}
    .store-goods-v164 .store-pic-v164{display:grid;place-items:center;height:96px;border-radius:var(--g-radius-sm,10px);background:var(--g-soft);color:var(--g-green)}
    .store-pic-v164 svg{width:44px;height:44px}
    .store-link-v164{display:grid;gap:8px;margin:12px 0}`, 'screens');
  const linkOf = slug => { const u = new URL('./open/store/', location.href); u.search = '?store=' + encodeURIComponent(slug); return u.href; };
  const linkBox = slug => html`<div class="store-link-v164"><label class="fieldset"><span class="fieldlabel">Ссылка на витрину</span><input class="field" readonly value="${linkOf(slug)}"></label><div class="workspace-actions"><button type="button" class="btn" data-action="store-copy">Скопировать ссылку</button>${navigator.share ? html`<button type="button" class="btn ghost" data-action="store-share">Поделиться</button>` : ''}</div></div>`;

  let shown = null, waiting = '', held = false;
  const off = () => html`<p><b>Витрина выключена</b></p><p class="muted">Магазин её закрыл, или в ссылке ошибка. В каталоге — желания покупателей и предложения продавцов.</p><button type="button" class="btn block" data-on-click="closeModal();navigate('catalog')">Открыть каталог</button>`;
  const view = s => html`<section class="store-v164"><h3>${s.name}</h3><p class="small muted">${s.city || 'Все города'}</p>${s.about ? html`<p class="qa-text">${s.about}</p>` : ''}
      ${s.own ? html`<p class="notice small">Так витрину видит любой, у кого есть ссылка.</p>${linkBox(s.slug)}` : html`<button type="button" class="btn block" data-main-action-v51 data-action="store-write" data-slug="${s.slug}">Написать магазину</button>`}
      ${html.raw(growthExternal(s.url, 'Сайт магазина'))}
      ${s.items.length ? html`<ul class="store-goods-v164">${s.items.map((p, i) => html`<li><span class="store-pic-v164" aria-hidden="true">${html.raw(gimmiWishArtV159(p.category, p.title))}</span><b>${p.title}</b><span>${money(p.price)} · в наличии</span><div class="workspace-actions">${s.own ? '' : html`<button type="button" class="btn ghost" data-action="store-want" data-i="${i}">Хочу такой</button>`}${html.raw(growthExternal(p.url, 'На сайте магазина'))}</div></li>`)}</ul>` : html`<p class="empty">${s.own ? 'Товаров на витрине нет: сюда попадают только товары в наличии, обновлённые за последние сутки.' : 'Товаров на витрине сейчас нет. Напиши магазину, что ищешь.'}</p>`}</section>`;
  async function open(slug) {
    slug = String(slug || '').trim().toLowerCase();
    enterViewV50('store:' + slug, () => open(slug));
    setTimeout(() => gimmiCore.hooks.run('view:address', { name: 'store', value: slug }), 0); // п. 401: адрес окна — ?store=
    modal({ title: 'Витрина магазина', body: '<section id="storeV164" class="loader">Загрузка…</section>' });
    const host = $('storeV164');
    try {
      const s = await gimmiCore.rpc('hochu_social_v27', { p_action: 'public_store', p_data: { slug } });
      if (!host.isConnected) return;
      shown = s ? { ...s, slug } : null; host.className = '';
      host.innerHTML = (s ? view(shown) : off()).toString();
      if (s && /^#[0-9a-f]{6}$/i.test(s.color)) host.firstElementChild.style.borderTopColor = s.color;
    } catch (e) {
      if (!host.isConnected) return;
      host.className = ''; gimmiCore.report('store', 'store-v164', e);
      host.innerHTML = html`<p class="notice" role="alert">Не удалось открыть витрину. ${gimmiCore.humanError(e)}</p><button type="button" class="btn block" data-action="store-again" data-slug="${slug}">Попробовать ещё раз</button>`.toString();
    }
  }
  async function write(slug) {
    waiting = '';
    if (!user) {
      openAuth(); waiting = slug; held = false;
      const lead = document.querySelector('#modal .auth-lead-v65');
      if (lead) lead.textContent = 'Войди, чтобы написать магазину' + (shown?.slug === slug ? ' «' + shown.name + '»' : '') + '. После входа откроется переписка с ним.';
      return;
    }
    const actor = user.id;
    try {
      const chat = await gimmiCore.rpc('gimmi_store_chat', { p_slug: slug });
      if (user?.id === actor) await openDirectChatV237(chat);
    } catch (e) { if (user?.id === actor) toast(workspaceError(e)); }
  }
  actions.on('store-again', b => open(b.dataset.slug));
  actions.on('store-write', b => write(b.dataset.slug));
  actions.on('store-want', b => { const p = shown?.items[Number(b.dataset.i)]; if (p) openRequest({ title: p.title, category: p.category }); });
  /* Окно входа закрылось. Вошёл — сразу показываем витрину: место занято, и черновик желания, начатый до входа, не откроется
     вместо переписки, а подождёт. Закрыл, не входя, — просьба «написать» больше не ждёт. */
  gimmiCore.hooks.on('modal:closed', () => {
    if (!waiting) return;
    if (!user || held) { waiting = ''; return; }
    held = true; setTimeout(() => { if (user && waiting) void open(waiting); });
  }, { order: 180, module: 'store-v164' });
  document.addEventListener('gimmi:refreshed', () => { if (user && waiting) void write(waiting); });

  /* ---------- Настройки витрины ---------- */
  const field = b => b.closest('.store-link-v164').querySelector('input');
  actions.on('store-copy', async b => { try { await navigator.clipboard.writeText(field(b).value); toast('Ссылка скопирована'); } catch { field(b).select(); toast('Скопируй выделенную ссылку'); } });
  actions.on('store-share', b => navigator.share({ title: 'Витрина магазина в ГИММИ', url: field(b).value }).catch(e => { if (e?.name !== 'AbortError') gimmiCore.report('store-share', 'store-v164', e); }));
  function settings(shop) {
    return growthView('Витрина магазина', () => socialRpc('storefront_get', { shop_id: shop }), s => html`${s.slug && s.enabled ? html`<p class="notice small">Витрина открыта: её видит любой, у кого есть ссылка.</p>${linkBox(s.slug)}` : s.slug ? html`<p class="notice small">Витрина закрыта: по ссылке написано, что она выключена.</p>` : ''}
      <form data-action-submit="store-save" data-shop="${shop}"><label class="fieldset"><span class="fieldlabel">Адрес витрины: латиница, цифры, дефис</span><input class="field" name="slug" pattern="[a-z0-9\\-]{3,60}" required value="${s.slug || ''}"></label>
      <label class="fieldset"><span class="fieldlabel">Описание магазина</span><textarea class="field" name="about" maxlength="1000">${s.about || ''}</textarea></label>
      <label class="fieldset"><span class="fieldlabel">Фирменный цвет</span><input class="field" name="color" type="color" value="${s.color || '#526f5b'}"></label>
      <label class="growth-check"><input type="checkbox" name="enabled" ${s.enabled ? 'checked' : ''}> Открыть витрину по ссылке</label>
      <p class="small muted">Открытую витрину увидит любой, даже без входа: название, город, описание, сайт и товары с ценами. Почту, телефон и сотрудников не показываем, поэтому не пиши их в описании, если не хочешь открыть всем. Закрыть витрину можно в любой момент — сними отметку и сохрани.</p>
      <p class="qa-error" role="alert"></p><button class="btn block" type="submit">Сохранить витрину</button></form>
      ${s.slug && s.enabled ? html`<button type="button" class="btn ghost block" data-action="store-again" data-slug="${s.slug}">Посмотреть витрину</button>` : ''}<p class="small muted">На витрине — только товары в наличии, обновлённые за последние сутки.</p>`.toString());
  }
  actions.on('store-save', (form, event) => socialMutate({ currentTarget: form, preventDefault: () => event.preventDefault() }, 'storefront_save', f => ({ shop_id: form.dataset.shop, slug: f.get('slug'), about: f.get('about'), color: f.get('color'), enabled: f.get('enabled') === 'on' }), async () => {
    toast(form.elements.enabled.checked ? 'Витрина открыта — ссылка готова' : 'Сохранено: витрина закрыта'); await settings(form.dataset.shop);
  }));
  window.gimmiStoreV164 = { open, settings };
})();
