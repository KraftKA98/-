// ГИММИ 151 (поток biz). Стартовая часть — маленькая: кнопка «Интеграции» в кабинете продавца, подсказка «есть у тебя на
// складе» в форме предложения и вход в партнёрскую админку (под «Похожее в магазинах»). Экраны грузятся по требованию:
//   biz-integrations-v151.js — раздел «Интеграции» (CL-069), biz-partners-v151.js — партнёры в админке (CL-075).
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.gimmiBizV151) return;
  const E = v => (typeof esc === 'function' ? esc(v) : String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]));
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const say = t => { if (typeof toast === 'function') toast(t); };

  /* ---------- Ленивая загрузка экранов (свой список: общий lazyScriptV138 принимает только свои файлы) ---------- */
  const FILES = ['biz-integrations-v151.js', 'biz-partners-v151.js'], loading = new Map();
  function load(file) {
    if (!FILES.includes(file)) return Promise.reject(new Error('Неизвестный раздел'));
    if (!loading.has(file)) loading.set(file, new Promise((resolve, reject) => {
      const s = document.createElement('script'); s.src = './' + file + '?v=151'; s.async = true;
      s.onload = () => resolve(); s.onerror = () => { s.remove(); loading.delete(file); reject(new Error('Проверь интернет и повтори.')); };
      document.head.append(s);
    }));
    return loading.get(file);
  }
  async function openIntegrations() {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    try { await load('biz-integrations-v151.js'); window.gimmiIntegrationsV151.open(); }
    catch (e) { say('Раздел не загрузился. ' + (e?.message || '')); }
  }
  window.gimmiBizV151 = { load, openIntegrations };

  /* ---------- Кабинет продавца: карточка «Интеграции» ---------- */
  const entry = () => `<button type="button" class="biz-entry-v151" data-biz-open-v151>
    <span class="biz-entry-ico-v151" aria-hidden="true">⇄</span>
    <span class="biz-entry-text-v151"><b>Интеграции</b><small>1С, МойСклад, amoCRM, Битрикс24</small></span>
    <span class="biz-entry-go-v151" aria-hidden="true">›</span></button>`;
  if (typeof openSellerCabinetV36 === 'function' && !openSellerCabinetV36.bizV151) {
    const base = openSellerCabinetV36;
    openSellerCabinetV36 = function () {
      const r = base.apply(this, arguments);
      const sec = document.querySelector('#modal section[data-workspace-private]');
      if (sec && !sec.querySelector('[data-biz-open-v151]')) (sec.querySelector('p') || sec.firstChild)?.insertAdjacentHTML?.('afterend', entry());
      return r;
    };
    openSellerCabinetV36.bizV151 = true;
  }
  document.addEventListener('click', e => { if (e.target.closest?.('[data-biz-open-v151]')) openIntegrations(); });

  /* ---------- Форма предложения: «есть у тебя на складе» (только своё, только если подключён учёт) ---------- */
  const hints = new Map();
  const rub = v => (Number(v) || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 }).replace(/ | /g, ' ') + ' ₽';
  const qty = v => (v === null || v === undefined ? '' : Number(v).toLocaleString('ru-RU', { maximumFractionDigits: 3 }) + ' шт.');
  const when = v => v ? new Date(v).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  async function stockHint(id, form) {
    if (!me() || typeof db === 'undefined' || !db || form.dataset.bizHintV151) return;
    form.dataset.bizHintV151 = '1';
    let data = hints.get(id);
    if (!data || Date.now() - data.at > 120000) {
      const actor = me(); let r; try { r = await db.rpc('gimmi_biz_stock_hint_v151', { p_request: id }); } catch { r = { error: true }; }
      if (r.error || me() !== actor) return;
      data = { at: Date.now(), value: r.data }; hints.set(id, data);
    }
    const items = data.value?.items || [];
    if (!items.length || !form.isConnected || form.querySelector('.biz-hint-v151')) return;
    const box = document.createElement('div');
    box.className = 'biz-hint-v151'; box.setAttribute('role', 'note');
    box.innerHTML = `<b class="biz-hint-title-v151">Есть у тебя на складе</b>
      <ul>${items.map((i, n) => `<li><span><span class="biz-hint-name-v151">${E(i.name)}</span><small>${[i.price ? rub(i.price) : '', qty(i.quantity), E(i.source) + (i.synced_at ? ', на ' + E(when(i.synced_at)) : '')].filter(Boolean).join(' · ')}</small></span>
        <button type="button" class="btn ghost biz-hint-fill-v151" data-biz-fill-v151="${n}">Подставить</button></li>`).join('')}</ul>
      <p class="small muted">Это видишь только ты. Проверь цену и наличие перед отправкой.</p>`;
    box._items = items;
    // Над ценой: подсказка нужна до того, как продавец её впишет.
    const anchor = [...form.children].find(n => n.matches('[name=price],[name=offer_unit]') || n.querySelector('[name=price],[name=offer_unit]')) || form.querySelector('[type=submit]');
    anchor?.insertAdjacentElement('beforebegin', box);
  }
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-biz-fill-v151]'); if (!b) return;
    const box = b.closest('.biz-hint-v151'), form = b.closest('form'), it = box?._items?.[Number(b.dataset.bizFillV151)];
    if (!it || !form) return;
    const price = form.querySelector('[name=price]'), text = form.querySelector('[name=description]');
    const many = /Цена за все (\d+)/.exec(price?.previousElementSibling?.textContent || '');
    if (price && it.price) { price.value = String(Math.round(Number(it.price) * (many ? Number(many[1]) : 1))); price.dispatchEvent(new Event('input', { bubbles: true })); }
    if (text && !text.value.trim()) { text.value = `${it.name}.${it.quantity > 0 ? ' В наличии: ' + qty(it.quantity) : ''}`; text.dispatchEvent(new Event('input', { bubbles: true })); }
    say('Подставили из склада — проверь и дополни');
  });
  if (typeof openOffer === 'function' && !openOffer.bizV151) {
    const base = openOffer;
    openOffer = function (id) {
      const r = base.apply(this, arguments);
      // Форму могут дорисовывать другие модули (и асинхронно) — несколько коротких попыток найти её и вставить подсказку.
      let tries = 0;
      const look = () => {
        const form = typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) ? document.querySelector(`#modal form[onsubmit*="${id}"]`) : null;
        if (form && !form.querySelector('.biz-hint-v151')) stockHint(id, form).catch(() => {});
        if (++tries < 12) setTimeout(look, 250);
      };
      look();
      return r;
    };
    openOffer.bizV151 = true;
  }

  /* ---------- Админка: раздел партнёров под «Похожее в магазинах» ---------- */
  let adminBusy = false;
  async function admin() {
    const shops = document.getElementById('adminShopsV148');
    if (!shops || document.getElementById('adminPartnersV151') || adminBusy) return;
    if (typeof isAdmin === 'undefined' || !isAdmin) return;
    const host = document.createElement('div'); host.id = 'adminPartnersV151'; host.className = 'biz-partners-v151';
    host.innerHTML = '<div class="biz-skel-v151" aria-hidden="true"></div><div class="biz-skel-v151" aria-hidden="true"></div>';
    shops.insertAdjacentElement('afterend', host);
    adminBusy = true;
    try { await load('biz-partners-v151.js'); if (host.isConnected) window.gimmiPartnersV151.mount(host); }
    catch { if (host.isConnected) host.innerHTML = '<div class="empty">Раздел партнёров не загрузился. Обнови страницу.</div>'; }
    finally { adminBusy = false; }
  }
  let t = 0;
  new MutationObserver(() => { clearTimeout(t); t = setTimeout(admin, 80); }).observe(document.getElementById('adminContent'), { childList: true, subtree: true });
})();
