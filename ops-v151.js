// ГИММИ 151 (CL-053): вкладка админки «Фоновые задачи». Здесь только встраивание вкладки в панель модерации;
// сам раздел (ops-admin-v151.js) загружается лишь при первом открытии вкладки, на стартовую загрузку не влияет.
(() => {
  if (window.gimmiOpsV151) return;
  const S = window.gimmiOpsV151 = { load: null };
  const isAdm = () => typeof isAdmin !== 'undefined' && !!isAdmin && typeof user !== 'undefined' && !!user;
  function part() {
    if (window.gimmiOpsAdminV151) return Promise.resolve(window.gimmiOpsAdminV151);
    if (!S.load) S.load = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = './ops-admin-v151.js?v=151';
      s.onload = () => window.gimmiOpsAdminV151 ? resolve(window.gimmiOpsAdminV151) : reject(Error('Раздел не загрузился.'));
      s.onerror = () => { s.remove(); S.load = null; reject(Error('Проверь интернет и повтори загрузку.')); };
      document.head.append(s);
    });
    return S.load;
  }
  function host() {
    const el = document.getElementById('adminContent'); if (!el) return null;
    let h = document.getElementById('adminOpsV151');
    if (!h) { h = document.createElement('div'); h.id = 'adminOpsV151'; h.innerHTML = '<div class="loader">Загрузка раздела…</div>'; el.append(h); }
    return h;
  }
  async function show() {
    const h = host(); if (!h) return;
    try { (await part()).open(h); }
    catch (e) {
      if (!h.isConnected) return;
      h.innerHTML = '<div class="empty">Раздел не загрузился. <button type="button" class="btn ghost" data-ops-retry-v151>Повторить</button></div>';
      h.querySelector('[data-ops-retry-v151]').onclick = show;
    }
  }
  S.show = show;
  const tabButton = () => `<button class="btn ${typeof adminSection !== 'undefined' && adminSection === 'ops' ? '' : 'ghost'}" data-ops-admin-tab-v151 onclick="adminSwitchSection('ops')">${uiIcon('settings')}Фоновые задачи</button>`;
  function installAdmin() {
    if (typeof adminSectionTabs !== 'function' || typeof adminSwitchSection !== 'function' || typeof renderAdminPanel !== 'function') return;
    if (!adminSectionTabs.gimmiOpsV151) {
      const tabsBase = adminSectionTabs, switchBase = adminSwitchSection, renderBase = renderAdminPanel;
      adminSectionTabs = function () { const html = tabsBase.apply(this, arguments), at = html.lastIndexOf('</div>'); return at < 0 ? html + tabButton() : html.slice(0, at) + tabButton() + html.slice(at); };
      /* Метки прежних обёрток (v147, v148 и др.) переносим, чтобы они не обернули функцию повторно. */
      for (const key of Object.keys(tabsBase)) adminSectionTabs[key] = tabsBase[key];
      adminSectionTabs.gimmiOpsV151 = true;
      renderAdminPanel = function () { const r = renderBase.apply(this, arguments); if (adminSection === 'ops' && isAdm()) show(); return r; };
      adminSwitchSection = function (section) { if (section !== 'ops') return switchBase.apply(this, arguments); if (!isAdm()) return; adminSection = 'ops'; renderAdminPanel(); };
    }
    const first = document.querySelector('#adminContent button[onclick^="adminSwitchSection("]');
    if (first && !first.parentElement.querySelector('[data-ops-admin-tab-v151]')) first.parentElement.insertAdjacentHTML('beforeend', tabButton());
  }
  new MutationObserver(() => { if (document.getElementById('adminContent')?.querySelector('button[onclick^="adminSwitchSection("]')) installAdmin(); })
    .observe(document.body, { childList: true, subtree: true });
})();
