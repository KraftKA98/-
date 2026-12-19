// Keep navigation, links and notification routing available before the meeting screen is loaded.
(() => {
  const home = document.getElementById('home');
  const page = document.createElement('section');
  page.id='meet';page.className='page meet-v101';
  home.after(page);
  const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const icon=()=>'<svg class="meet-icon-v101" viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2.5 20c0-4 2-6 5.5-6s5.5 2 5.5 6M15 15c4-1 6.5 1 6.5 5"/></svg>';
  async function load(method,args){
    const stamp=accountStampV29();
    if(!method)page.innerHTML='<div class="loader" role="status">Загрузка встреч…</div>';
    try{await lazyScriptV138('meet-v101.js')}
    catch{
      if(method)return toast('Не удалось загрузить встречу. Повтори попытку.');
      page.innerHTML='<button class="btn ghost" type="button">Повторить загрузку встреч</button>';
      page.firstChild.onclick=()=>load();
      return;
    }
    if(method && accountCurrentV29(stamp) && window.gimiMeetV101!==entry)return window.gimiMeetV101[method](...args);
  }
  const entry={open:(...a)=>load('open',a),openCreate:(...a)=>load('openCreate',a),reload:()=>load()};
  window.gimiMeetV101=entry;
  /* ГИММИ 159 (AUDIT-023): подписчик navigate:after вместо обёртки navigate. */
  gimmiCore.hooks.on('navigate:after',({page})=>{if(page==='meet' && window.gimiMeetV101===entry)void load()},{order:120,module:'meet-entry'});
  document.getElementById('modal')?.addEventListener('click',e=>{
    const btn=e.target.closest('[data-meet-notice-v101]');
    if(btn && !btn.disabled && window.gimiMeetV101===entry)void load('openNotice',[btn.dataset.meetNoticeV101]);
  });
  try{
    if(new URLSearchParams(location.search).has('meet') || localStorage.getItem('gimi_meet_return_v106')) lazyScriptV138('meet-v101.js').catch(()=>toast('Не удалось загрузить встречу'));
  }catch{}
  if (typeof notificationActionMarkup === 'function') {
    const noticeBase = notificationActionMarkup;
    notificationActionMarkup = function (n) {
      if ((n?.title || '') === 'Идём вместе: новый сбор' && UUID.test(String(n.id))) return `<button class="btn ghost" data-meet-notice-v101="${n.id}">Открыть встречу</button>`;
      return noticeBase(n);
    };
  }

  /* ---------- Входы в раздел: плитка на главной, «Все разделы», переключатель каталога ---------- */
  const paths = document.querySelector('.home-paths-v32');
  if (paths && !paths.querySelector('[data-meet-entry-v101]')) {
    const tile = document.createElement('button');
    tile.type = 'button'; tile.className = 'home-path-v32 meet-entry-v101'; tile.dataset.meetEntryV101 = ''; tile.dataset.lineV56 = 'meet';
    tile.innerHTML = `<span class="home-line-v56 line-icon-v56">${typeof lineIconV56 === 'function' ? lineIconV56('route') : icon('other')}</span><strong>Идём вместе</strong><small>Найти компанию</small>`;
    tile.onclick = () => navigate('meet');
    paths.insertBefore(tile, paths.querySelector('[data-corp-open-v145]'));
  }
  if (typeof sectionsV40 !== 'undefined' && Array.isArray(sectionsV40) && !sectionsV40.some(item => item[0] === 'meet')) {
    const at = sectionsV40.findIndex(item => item[0] === 'crowd');
    sectionsV40.splice(at < 0 ? sectionsV40.length : at + 1, 0, ['meet', '', 'Идём вместе']);
  }
  for (const bar of document.querySelectorAll('.extra-sections-v40')) {
    if (bar.querySelector('[data-meet-entry-v101]')) continue;
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'btn ghost'; button.dataset.meetEntryV101 = ''; button.textContent = 'Идём вместе';
    button.onclick = () => navigate('meet');
    (bar.querySelector('.mini-link') || bar.lastChild).before(button);
  }

  /* Каталог: рядом с «Желания» и «Вместе» — третья кнопка, ведёт в раздел «Идём вместе». */
  if (typeof prepareCatalogKindsV60 === 'function') {
    const baseKinds = prepareCatalogKindsV60;
    prepareCatalogKindsV60 = function () {
      const result = baseKinds.apply(this, arguments), bar = $('catalogKindsV60');
      if (bar) {
        let button = bar.querySelector('[data-meet-kind-v101]');
        if (!button) {
          button = document.createElement('button');
          button.type = 'button'; button.dataset.meetKindV101 = ''; button.textContent = 'Идём вместе';
          button.setAttribute('aria-label', 'Идём вместе — собрать компанию на встречу');
          button.addEventListener('click', () => navigate('meet'));
          bar.append(button);
        }
        button.setAttribute('aria-pressed', 'false');
      }
      return result;
    };
  }
})();
