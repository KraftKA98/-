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
    .store-cta-v164{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px}
    .store-cta-v164>.btn{margin:0;text-decoration:none}.store-cta-v164>a:only-child{grid-column:1/-1}
    .store-goods-v164{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:8px;margin:0;padding:0;list-style:none}
    .store-goods-v164 li{display:grid;grid-template:"p t t" "p c a" "p l a"/52px minmax(0,1fr) auto;align-content:center;align-items:center;column-gap:12px;min-height:112px;padding:9px 12px;border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface)}
    .store-goods-v164 b{grid-area:t;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;line-height:1.25;overflow-wrap:anywhere}
    .store-goods-v164 strong{grid-area:c;font-size:18px;line-height:1.5;white-space:nowrap}
    .store-goods-v164 .mini-link{grid-area:l;justify-self:start;min-height:0}
    .store-goods-v164 .btn{grid-area:a;align-self:end;width:auto;min-height:44px;margin:0;padding:0 14px;white-space:nowrap}
    .store-goods-v164 .store-pic-v164{grid-area:p;align-self:start;display:grid;place-items:center;width:52px;height:52px;border-radius:var(--g-radius-sm,10px);background:var(--g-soft);color:var(--g-green)}
    .store-pic-v164 svg{width:32px;height:32px}
    @media(max-width:360px){.store-cta-v164>.btn{padding-inline:10px}.store-goods-v164 li{grid-template-columns:36px minmax(0,1fr) auto;column-gap:8px;padding-inline:10px}.store-goods-v164 .store-pic-v164{width:36px;height:36px}.store-pic-v164 svg{width:24px;height:24px}.store-goods-v164 strong{font-size:16px}.store-goods-v164 .btn{padding:0 10px}}
    @media(min-width:860px){#modal:has(.store-goods-v164 li:nth-child(2)){max-width:820px}}
    .store-link-v164{display:grid;gap:8px;margin:12px 0}`, 'screens');
  const linkOf = slug => { const u = new URL('./open/store/', location.href); u.search = '?store=' + encodeURIComponent(slug); return u.href; };
  const linkBox = slug => html`<div class="store-link-v164"><label class="fieldset"><span class="fieldlabel">Ссылка на витрину</span><input class="field" readonly value="${linkOf(slug)}"></label><div class="workspace-actions"><button type="button" class="btn" data-action="store-copy">Скопировать ссылку</button>${navigator.share ? html`<button type="button" class="btn ghost" data-action="store-share">Поделиться</button>` : ''}</div></div>`;

  let shown = null, waiting = '', held = false;
  const off = () => html`<p><b>Витрина выключена</b></p><p class="muted">Магазин её закрыл, или в ссылке ошибка. В каталоге — желания покупателей и предложения продавцов.</p><button type="button" class="btn block" data-on-click="closeModal();navigate('catalog')">Открыть каталог</button>`;
  /* Аудит 116, п. 662: товар — строка. Фотографий товаров в базе витрин нет, поэтому рисунок раздела маленький, а цена крупная. */
  const row = (p, i) => html`<li><span class="store-pic-v164" aria-hidden="true">${html.raw(gimmiWishArtV159(p.category, p.title))}</span><b title="${p.title}">${p.title}</b><strong>${money(p.price)}</strong>${html.raw(growthExternal(p.url, 'На сайте').replace('btn ghost', 'mini-link'))}${shown.own ? '' : html`<button type="button" class="btn ghost" data-action="store-want" data-i="${i}">Хочу такой</button>`}</li>`;
  /* Аудит 119, п. 835: товары — порциями по 40, число на витрине настоящее. База без порций (до обновления) поля total не даёт — тогда всё как раньше. */
  const PART = 40;
  let find = '', asked = 0, timer = 0;
  const goods = s => html`${find ? html`<p class="small muted" role="status">${s.found ? 'Нашлось: ' + s.found : 'С таким названием ничего нет. Напиши магазину — возможно, найдётся.'}</p>` : ''}<ul class="store-goods-v164">${s.items.map(row)}</ul>
      ${s.found > s.items.length ? html`<button type="button" class="btn ghost block" data-action="store-more">Показать ещё ${Math.min(PART, s.found - s.items.length)}</button>` : ''}`;
  const ask = (slug, offset, q) => gimmiCore.rpc('hochu_social_v27', { p_action: 'public_store', p_data: { slug, offset, ...(q ? { q } : {}) } });
  /* Порция или новый поиск; пришёл ответ на прежний запрос — не показываем. */
  async function goodsLoad(more) {
    const now = ++asked, was = shown, host = $('storeGoodsV164'), button = host?.querySelector('[data-action="store-more"]');
    if (!was || !host) return;
    if (button) button.disabled = true;
    try {
      const s = await ask(was.slug, more ? was.items.length : 0, find);
      if (now !== asked || shown !== was || !host.isConnected) return;
      if (!s) { host.innerHTML = off().toString(); return; }
      const from = more ? was.items.length : 0;
      Object.assign(was, { total: s.total, found: s.found, items: more ? [...was.items, ...s.items] : s.items });
      host.innerHTML = goods(was).toString();
      if (more) { const next = host.querySelectorAll('li')[from]; if (next) { next.tabIndex = -1; next.focus({ preventScroll: true }); } }
    } catch (e) {
      if (now !== asked || !host.isConnected) return;
      if (button) button.disabled = false;
      toast('Не удалось загрузить товары. ' + gimmiCore.humanError(e));
    }
  }
  actions.on('store-more', () => goodsLoad(true));
  actions.on('store-find', input => { clearTimeout(timer); timer = setTimeout(() => { find = input.value.trim(); void goodsLoad(false); }, 300); });
  const view = s => html`<section class="store-v164"><h3>${s.name}</h3><p class="small muted">${s.city || 'Все города'}</p>${s.about ? html`<p class="qa-text">${s.about}</p>` : ''}
      ${s.own ? html`<p class="notice small">Так витрину видит любой, у кого есть ссылка.</p>${linkBox(s.slug)}` : ''}
      <div class="store-cta-v164">${s.own ? '' : html`<button type="button" class="btn" data-main-action-v51 data-action="store-write" data-slug="${s.slug}">Написать магазину</button>`}${html.raw(growthExternal(s.url, s.own ? 'Сайт магазина' : 'Сайт'))}</div>
      ${s.items.length ? html`<p class="small muted">Товары в наличии: ${s.total ?? s.items.length}</p>${s.total > PART
        ? html`<label class="fieldset"><span class="fieldlabel">Найти товар по названию</span><input class="field" type="search" id="storeFindV164" maxlength="80" enterkeyhint="search" autocomplete="off" data-action-input="store-find"></label>` : ''}
      <div id="storeGoodsV164">${goods(s)}</div>` : html`<p class="empty">${s.own ? 'Товаров на витрине нет: сюда попадают только товары в наличии, обновлённые за последние сутки.' : 'Товаров на витрине сейчас нет. Напиши магазину, что ищешь.'}</p>`}</section>`;
  async function open(slug) {
    slug = String(slug || '').trim().toLowerCase();
    enterViewV50('store:' + slug, () => open(slug));
    setTimeout(() => gimmiCore.hooks.run('view:address', { name: 'store', value: slug }), 0); // п. 401: адрес окна — ?store=
    modal({ title: 'Витрина магазина', body: '<section id="storeV164" class="loader">Загрузка…</section>' });
    const host = $('storeV164');
    try {
      find = '';
      const s = await ask(slug, 0);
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
