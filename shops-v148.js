// ГИММИ v148: «Пока продавцы думают — похожее в магазинах». Видит только автор открытого желания, на которое за сутки
// не пришло откликов (подбор делает база раз в час). Когда появляется отклик, блок уходит под отклики и сворачивается.
// Это реклама: пометка «Реклама», по «i» — рекламодатель и erid. Ссылки ведут через gimi-go-v148 и не содержат данных пользователя.
(function () {
  'use strict';
  const core = {
    price(v) { const n = Number(v) || 0, whole = Number.isInteger(n); return n.toLocaleString('ru-RU', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).replace(/ | /g, ' ') + ' ₽'; },
    goUrl: (base, item, wish) => String(base || '').replace(/\/$/, '') + '/functions/v1/gimi-go-v148?i=' + encodeURIComponent(item) + '&w=' + encodeURIComponent(wish),
    adInfo: i => `Реклама. ${i.advertiser}. erid: ${i.erid}`,
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = core; return; }
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.gimiShopsV148 = core;

  const E = v => (typeof esc === 'function' ? esc(v) : String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]));
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const cache = new Map(), viewed = new Set();
  let current = null, timer = 0, busy = false;

  /* ГИММИ 159 (AUDIT-023): подписчик хука вместо обёртки showRequest. */
  gimmiCore.hooks.on('request:shown', ({ id }) => { current = id; schedule(); }, { order: 170, module: 'shops-v148' });
  function schedule() { clearTimeout(timer); timer = setTimeout(render, 300); }
  const hasOffers = id => typeof offers !== 'undefined' && Array.isArray(offers) && offers.some(o => o.request_id === id);

  async function load(id) {
    const c = cache.get(id);
    if (c && Date.now() - c.at < 300000) return c.data;
    const actor = me(), view = !viewed.has(id);
    const { data, error } = await db.rpc('gimi_shops_for_v148', { p_request: id, p_view: view });
    if (error || me() !== actor) return null;
    if (view && data?.show) viewed.add(id);
    cache.set(id, { at: Date.now(), data });
    // ГИММИ 158 (AUDIT-132): не больше 100 желаний в памяти — самые старые записи уходят первыми.
    while (cache.size > 100) cache.delete(cache.keys().next().value);
    return data;
  }
  function cards(data, id) {
    const base = window.HOCHU_CONFIG?.supabaseUrl || '';
    return data.items.map(i => `<li><a class="shops-card-v148" href="${E(core.goUrl(base, i.id, id))}" target="_blank" rel="sponsored noopener noreferrer">
      <span class="shops-pic-v148">${/^https?:\/\//i.test(i.picture || '') ? `<img src="${E(i.picture)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-on-error="this.remove()">` : ''}</span>
      <span class="shops-name-v148">${E(i.name)}</span><b class="shops-price-v148">${E(core.price(i.price))}</b><span class="shops-shop-v148">${E(i.shop)}</span></a></li>`).join('');
  }
  function markup(data, id, folded) {
    const ads = [...new Map(data.items.map(i => [i.advertiser + '|' + i.erid, i])).values()];
    // В свёрнутом виде заголовок и «Реклама» уже в строке сворачивания — внутри остаётся только «i».
    const head = `<div class="shops-head-v148">${folded ? '<span class="small muted shops-head-note-v148">О рекламе</span>' : '<h3>Пока продавцы думают — похожее в магазинах</h3><span class="shops-ad-v148">Реклама</span>'}
      <button type="button" class="shops-info-v148" data-shops-act="info" aria-expanded="false" aria-label="О рекламе">i</button></div>
      <p class="shops-about-v148" hidden>${ads.map(i => E(core.adInfo(i))).join('<br>')}</p>`;
    const body = `<p class="small muted shops-lead-v148">${folded ? 'Это подобрали, пока ждали откликов. Цены и наличие — на сайте магазина.' : 'Откликов пока нет — вот что есть в магазинах под твоё желание. Цены и наличие — на сайте магазина.'} Ссылки партнёрские: за покупку по ним магазин может заплатить ГИММИ вознаграждение. Это не предложения продавцов ГИММИ.</p>
      <ul class="shops-row-v148">${cards(data, id)}</ul><button type="button" class="mini-link shops-hide-v148" data-shops-act="hide">Не показывать</button>`;
    return folded ? `<details class="shops-fold-v148"><summary>Похожее в магазинах <span class="shops-ad-v148">Реклама</span></summary>${head}${body}</details>` : head + body;
  }
  async function render() {
    if (busy) { schedule(); return; }
    const section = document.querySelector('#modal .wish-offers-v132'), id = current;
    if (!section || !id || !me() || typeof db === 'undefined') { document.querySelectorAll('[data-shops-v148]').forEach(n => n.remove()); return; }
    const req = typeof requests !== 'undefined' ? requests.find(r => r.id === id) : null;
    if (req && req.buyer_id !== me()) return;
    busy = true;
    try {
      const data = await load(id);
      const old = document.querySelector('[data-shops-v148]');
      if (!data?.show || !Array.isArray(data.items) || !data.items.length || !section.isConnected || current !== id) { old?.remove(); return; }
      const folded = hasOffers(id) || !!data.has_offers, sig = id + ':' + (folded ? 1 : 0);
      if (old?.dataset.sigV148 === sig && (folded ? section.nextElementSibling === old : section.previousElementSibling === old)) return;
      old?.remove();
      const box = document.createElement('section');
      box.className = 'shops-v148'; box.dataset.shopsV148 = id; box.dataset.sigV148 = sig; box.setAttribute('aria-label', 'Похожее в магазинах, реклама');
      box.innerHTML = markup(data, id, folded);
      section.insertAdjacentElement(folded ? 'afterend' : 'beforebegin', box);
    } catch { /* блок необязателен */ } finally { busy = false; }
  }
  document.addEventListener('click', async event => {
    const b = event.target.closest?.('[data-shops-act]'); if (!b) return;
    const box = b.closest('[data-shops-v148]'); if (!box) return;
    if (b.dataset.shopsAct === 'info') { const p = box.querySelector('.shops-about-v148'); p.hidden = !p.hidden; b.setAttribute('aria-expanded', String(!p.hidden)); return; }
    if (b.dataset.shopsAct === 'hide' && !b.disabled) {
      b.disabled = true; const id = box.dataset.shopsV148;
      try { const { error } = await db.rpc('gimi_shops_hide_v148', { p_request: id }); if (error) throw error; cache.set(id, { at: Date.now(), data: { show: false } }); box.remove(); if (typeof toast === 'function') toast('Больше не покажем для этого желания'); }
      catch { b.disabled = false; if (typeof toast === 'function') toast('Не получилось. Попробуй ещё раз'); }
    }
  });
  new MutationObserver(list => {
    for (const m of list) { if (m.target.closest?.('[data-shops-v148]')) continue; if (document.querySelector('#modal .wish-offers-v132')) { schedule(); return; } }
    if (document.querySelector('[data-shops-v148]') && !document.querySelector('#modal .wish-offers-v132')) document.querySelectorAll('[data-shops-v148]').forEach(n => n.remove());
  }).observe(document.getElementById('modal'), { childList: true, subtree: true });
  /* ---------- Админка: «Похожее в магазинах» ---------- */
  const adm = { info: null, stats: null, days: 7, cats: null, catsFeed: '', error: '' };
  const isAdm = () => typeof isAdmin !== 'undefined' && isAdmin && me();
  async function admRpc(action, data) { const r = await db.rpc('gimi_shops_admin_v148', { p_action: action, p_data: data || {} }); if (r.error) throw r.error; return r.data; }
  async function admLoad() {
    if (!isAdm()) return;
    try { [adm.info, adm.stats] = await Promise.all([admRpc('settings'), admRpc('stats', { days: adm.days })]); if (adm.catsFeed) adm.cats = await admRpc('cats', { feed: adm.catsFeed }); adm.error = ''; }
    catch (e) { adm.error = e?.message || 'Не удалось загрузить'; }
    admRender();
  }
  const when = v => v ? new Date(v).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'ещё не было';
  function feedForm(f, off) {
    const v = k => E(f ? f[k] : k === 'subid_param' ? 'subid' : '');
    return `<form class="card shops-feed-form-v148" data-feed-id="${f ? E(f.id) : ''}">
      ${f ? `<div class="row between"><b>${E(f.shop)}</b>${f.needs_marking ? '<span class="chip shops-mark-v148">Нужна маркировка</span>' : '<span class="chip green">Маркировка заполнена</span>'}</div>
      <p class="small muted">Импорт: ${E(when(f.last_import_at))}${f.last_status ? ' · ' + E(f.last_status) : ''}<br>Товаров: ${Number(f.items) || 0} · категорий фида: ${Number(f.cats) || 0}, сопоставлено: ${Number(f.mapped) || 0}</p>` : '<b>Новый фид</b>'}
      <label class="fieldlabel">Адрес фида (YML, https)<input class="field" name="url" type="url" required value="${v('url')}"${off}></label>
      <label class="fieldlabel">Название магазина<input class="field" name="shop" required maxlength="80" value="${v('shop')}"${off}></label>
      <label class="fieldlabel">Рекламодатель (наименование и ИНН)<input class="field" name="advertiser" maxlength="300" value="${v('advertiser')}"${off}></label>
      <label class="fieldlabel">erid (токен маркировки рекламы)<input class="field" name="erid" maxlength="100" value="${v('erid')}"${off}></label>
      <label class="fieldlabel">Имя параметра для номера желания в ссылке<input class="field" name="subid_param" maxlength="31" value="${v('subid_param')}"${off}></label>
      <label class="photo-admin-check-v147"><input type="checkbox" name="enabled"${!f || f.enabled ? ' checked' : ''}${off}> Фид включён</label>
      ${off ? '' : `<div class="photo-mark-actions-v147"><button class="btn" type="submit">${f ? 'Сохранить' : 'Добавить фид'}</button>${f ? `<button type="button" class="btn ghost" data-shops-adm="cats" data-feed="${E(f.id)}">Категории</button><button type="button" class="mini-link" data-shops-adm="delete" data-feed="${E(f.id)}">Удалить фид</button>` : ''}</div>`}
    </form>`;
  }
  function catsMarkup(off) {
    if (!adm.cats || !adm.catsFeed) return '';
    const site = adm.cats.site || [], opts = cur => `<option value="">— не показывать —</option>` + site.map(n => `<option${n === cur ? ' selected' : ''}>${E(n)}</option>`).join('');
    return `<div class="card"><h3>Категории фида</h3><p class="small muted">Товары берутся только из сопоставленных категорий. Подкатегория без своего выбора наследует выбор родителя. Изменения применятся при следующем импорте.</p>
      ${adm.cats.cats.length ? `<div class="shops-cats-v148">${adm.cats.cats.map(c => `<label class="fieldlabel">${E(c.name)} <span class="small muted">№${E(c.id)}${!c.gimi && c.effective ? ' · сейчас: ' + E(c.effective) : ''}</span>
        <select class="field" data-shops-map="${E(c.id)}"${off}>${opts(c.gimi)}</select></label>`).join('')}</div>` : '<p class="small">Категории появятся после первого импорта фида.</p>'}</div>`;
  }
  function admRender() {
    const host = document.getElementById('adminShopsV148') || (() => { const el = document.getElementById('adminContent'); if (!el) return null; const h = document.createElement('div'); h.id = 'adminShopsV148'; el.append(h); return h; })();
    if (!host) return;
    const s = adm.info, off = s && !s.can_save ? ' disabled' : '', st = adm.stats;
    const table = (rows, key, label) => rows?.length ? `<table class="shops-stats-v148"><thead><tr><th>${label}</th><th>Показы</th><th>Переходы</th></tr></thead><tbody>${rows.map(r => `<tr><td>${E(r[key])}</td><td>${Number(r.views) || 0}</td><td>${Number(r.clicks) || 0}</td></tr>`).join('')}</tbody></table>` : '<p class="small muted">Пока нет данных.</p>';
    host.innerHTML = `<h2>Похожее в магазинах (реклама)</h2>${adm.error ? `<div class="notice">${E(adm.error)}</div>` : ''}
      ${s ? `<div class="card"><b>Блок ${s.enabled ? 'включён' : 'выключен'} · товаров: ${Number(s.items) || 0} из ${Number(s.cap) || 0}</b>
        <p class="small muted">Товары занимают ${E(s.items_size)}, вся база — ${E(s.db_size)} (на бесплатном плане Supabase предел 500 МБ). Импорт фидов — раз в сутки задачей GitHub «Gimmi shops import v148», подбор — раз в час.</p></div>
      <form class="card" id="shopsSettingsV148">${s.can_save ? '' : '<p class="small muted">Настройки меняет владелец площадки.</p>'}
        <label class="photo-admin-check-v147"><input type="checkbox" name="enabled"${s.enabled ? ' checked' : ''}${off}> Показывать блок «Похожее в магазинах»</label>
        <label class="fieldlabel">Предел числа товаров<input class="field" type="number" name="cap" min="1000" max="1000000" step="1000" value="${Number(s.cap) || 0}"${off}></label>
        <label class="fieldlabel">Показывать, если подобрано не меньше (1–6)<input class="field" type="number" name="min_cards" min="1" max="6" value="${Number(s.min_cards) || 3}"${off}></label>
        <label class="fieldlabel">Слова-исключения: товары с ними не показываются (по одному в строке)<textarea class="field" name="stop_words" rows="5"${off}>${E((s.stop_words || []).join('\n'))}</textarea></label>
        ${s.can_save ? '<button class="btn" type="submit">Сохранить</button>' : ''}</form>
      <h3>Фиды</h3><p class="small muted">Фид без рекламодателя и erid не показывается вообще. Адреса фидов, рекламодателя и erid даёт CPA-сеть или магазин.</p>
      ${(s.feeds || []).map(f => feedForm(f, off)).join('')}${s.can_save ? feedForm(null, '') : ''}${catsMarkup(off)}
      <h3>Статистика</h3><div class="row"><button type="button" class="btn ${adm.days === 7 ? '' : 'ghost'}" data-shops-adm="days" data-days="7">7 дней</button><button type="button" class="btn ${adm.days === 30 ? '' : 'ghost'}" data-shops-adm="days" data-days="30">30 дней</button></div>
      <h4>По магазинам</h4>${table(st?.shops, 'shop', 'Магазин')}<h4>По категориям</h4>${table(st?.categories, 'category', 'Категория')}` : ''}`;
  }
  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id !== 'shopsSettingsV148' && !form.classList?.contains('shops-feed-form-v148')) return;
    event.preventDefault(); const f = new FormData(form), button = form.querySelector('button[type=submit]'); if (button) button.disabled = true;
    try {
      if (form.id === 'shopsSettingsV148') await admRpc('save', { enabled: f.get('enabled') === 'on', cap: Number(f.get('cap')) || 100000, min_cards: Number(f.get('min_cards')) || 3, stop_words: String(f.get('stop_words') || '').split(/[\n,;]+/).map(w => w.trim()).filter(Boolean) });
      else await admRpc('feed_save', { id: form.dataset.feedId || null, url: f.get('url'), shop: f.get('shop'), advertiser: f.get('advertiser'), erid: f.get('erid'), subid_param: f.get('subid_param'), enabled: f.get('enabled') === 'on' });
      if (typeof toast === 'function') toast('Сохранено'); await admLoad();
    } catch (e) { if (typeof toast === 'function') toast(e?.message || 'Не удалось сохранить'); if (button?.isConnected) button.disabled = false; }
  });
  document.addEventListener('click', async event => {
    const b = event.target.closest?.('[data-shops-adm]'); if (!b || !isAdm()) return;
    const act = b.dataset.shopsAdm;
    if (act === 'days') { adm.days = Number(b.dataset.days) === 30 ? 30 : 7; return admLoad(); }
    if (act === 'cats') { adm.catsFeed = b.dataset.feed; return admLoad(); }
    if (act === 'delete' && confirm('Удалить фид вместе с его товарами и статистикой?')) { try { await admRpc('feed_delete', { id: b.dataset.feed }); if (adm.catsFeed === b.dataset.feed) { adm.catsFeed = ''; adm.cats = null; } await admLoad(); } catch (e) { if (typeof toast === 'function') toast(e?.message || 'Не удалось удалить'); } }
  });
  document.addEventListener('change', async event => {
    const sel = event.target.closest?.('[data-shops-map]'); if (!sel || !adm.catsFeed) return;
    try { await admRpc('map', { feed: adm.catsFeed, cat: sel.dataset.shopsMap, gimi: sel.value }); if (typeof toast === 'function') toast('Сопоставление сохранено'); adm.cats = await admRpc('cats', { feed: adm.catsFeed }); }
    catch (e) { if (typeof toast === 'function') toast(e?.message || 'Не удалось сохранить'); }
  });
  /* Встраиваемся в админку (она подгружается по требованию), как раздел «Проверка фото». */
  const tabButton = () => `<button class="btn ${typeof adminSection !== 'undefined' && adminSection === 'shops' ? '' : 'ghost'}" data-shops-admin-tab-v148 data-on-click="adminSwitchSection('shops')">${uiIcon('bag')}Магазины</button>`;
  function installAdmin() {
    if (typeof adminSectionTabs !== 'function' || typeof adminSwitchSection !== 'function' || typeof renderAdminPanel !== 'function') return;
    if (!adminSectionTabs.gimiV148) {
      const tabsBase = adminSectionTabs, switchBase = adminSwitchSection, renderBase = renderAdminPanel;
      adminSectionTabs = function () { const html = tabsBase.apply(this, arguments), at = html.lastIndexOf('</div>'); return at < 0 ? html + tabButton() : html.slice(0, at) + tabButton() + html.slice(at); };
      Object.assign(adminSectionTabs, tabsBase); adminSectionTabs.gimiV148 = true; // метки всех прежних обёрток (v147, ops v151 и др.)
      renderAdminPanel = function () { const r = renderBase.apply(this, arguments); if (adminSection === 'shops' && isAdm()) admRender(); return r; };
      adminSwitchSection = function (section) { if (section !== 'shops') return switchBase.apply(this, arguments); if (!isAdm()) return; adminSection = 'shops'; renderAdminPanel(); admLoad(); };
    }
    const first = document.querySelector('#adminContent button[data-on-click^="adminSwitchSection("]');
    if (first && !first.parentElement.querySelector('[data-shops-admin-tab-v148]')) first.parentElement.insertAdjacentHTML('beforeend', tabButton());
  }
  new MutationObserver(() => { if (document.getElementById('adminContent')?.querySelector('button[data-on-click^="adminSwitchSection("]')) installAdmin(); })
    .observe(document.getElementById('adminContent'), { childList: true, subtree: true });
})();
