/* пп. 638, 639: на компьютере переписка — не одно окно, а рабочее место. Слева — список чатов (личные и по предложениям),
   посередине — переписка, справа — сделка по этому предложению, если она есть. Список виден от 1024 px, сделка — от 1280 px.
   Окно переписки прежнее: боковые панели стоят рядом с ним и исчезают, как только открылось другое окно.
   Файл по требованию: его загружает chat-head-v157.js, когда на широком экране открыли переписку. */
(() => {
  'use strict';
  const { html, hooks, actions } = gimmiCore, watch = { module: 'chat-desk-v164' };
  const LIST = matchMedia('(min-width:1024px)'), DEAL = matchMedia('(min-width:1280px)');
  gimmiCore.style('chat-desk-v164', `
.overlay.desk-v164{gap:12px;padding-inline:16px}
.overlay.desk-v164>#modal.chat-modal{flex:1 1 0;width:auto;min-width:0;max-width:760px;height:min(88dvh,900px);max-height:min(88dvh,900px)}
.desk-side-v164{display:flex;flex-direction:column;flex:0 1 300px;min-width:0;height:min(88dvh,900px);padding:16px;border-radius:var(--g-radius-lg,20px);background:var(--milk-2);box-shadow:var(--g-shadow-2,var(--shadow-1))}
.desk-side-v164.is-deal{flex-basis:380px}
.desk-side-v164 h2{margin:0 0 12px;font-size:22px}
.desk-side-v164 .tabs{margin:0 0 8px}.desk-side-v164 .tabs .tab{flex:1;padding-inline:8px}
.desk-side-v164>div:last-child{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;margin-inline:-6px;padding-inline:6px}
.desk-side-v164 .inbox-row-v158{width:100%}
.desk-side-v164 .inbox-row-v158[aria-current=true]{background:var(--g-soft);outline:2px solid var(--g-green);outline-offset:-2px}
.desk-side-v164 .inbox-top-v158>.muted{display:none}
/* сделка уже рядом: кнопка «Сделка и история» внутри переписки и «Чат» внутри сделки ни к чему */
.desk-side-v164.is-deal [data-action=deal-chat],.desk-v164:has(>.is-deal) #modal.chat-modal button[data-on-click^="openDealFlow("]{display:none}`, 'screens');
  let list = null, deal = null, chat = null, tab = '';
  const overlay = $('overlay'), box = $('modal');
  const parse = () => { const m = /^(offer|direct)-chat:(.+)$/.exec(viewCurrentV50?.key || ''); return m && user && overlay.classList.contains('show') ? { kind: m[1], id: m[2] } : null; };
  /* Панели — часть того же окна: читалка с экрана должна видеть их вместе с перепиской. */
  function frame(on) {
    overlay.classList.toggle('desk-v164', on);
    if (on) { overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', 'Чаты'); box.setAttribute('role', 'region'); box.removeAttribute('aria-modal'); }
    else { for (const name of ['role', 'aria-modal', 'aria-label']) overlay.removeAttribute(name); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); }
  }
  function dropDeal() { deal?.remove(); deal = null; }
  function hide() {
    if (!list) return;
    dropDeal(); list.remove(); list = null; chat = null; tab = '';
    frame(false);
  }
  /* Окно сузили, а фокус был в исчезнувшей панели: возвращаем его в переписку, а не в начало страницы (аудит 164.3.109, п. 9). */
  function resize() {
    const side = document.activeElement?.closest?.('.desk-side-v164');
    sync();
    if (side && !side.isConnected && parse()) box.querySelector('textarea')?.focus({ preventScroll: true });
  }
  const side = (name, label, body) => { const el = document.createElement('aside'); el.className = 'desk-side-v164 ' + name; el.setAttribute('aria-label', label); el.innerHTML = body.toString(); return el; };

  /* ---------- Список: те же строки, что на странице «Чаты» ---------- */
  const source = () => $(tab === 'offer' ? 'chatList' : 'directChatListV237');
  function draw() {
    if (!list || !chat) return;
    for (const b of list.querySelectorAll('.tab')) { const on = b.dataset.kind === tab; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }
    const host = list.lastElementChild, top = host.scrollTop, focused = document.activeElement?.closest?.('.desk-side-v164 .inbox-row-v158')?.dataset.id;
    host.innerHTML = source().innerHTML;
    host.scrollTop = top;
    const now = tab === chat.kind && host.querySelector(`.inbox-row-v158[data-id="${CSS.escape(chat.id)}"]`);
    if (now) { now.setAttribute('aria-current', 'true'); if (!top) now.scrollIntoView({ block: 'nearest' }); }
    if (focused) host.querySelector(`.inbox-row-v158[data-id="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    queueRequestPhotos();
  }
  function load() { draw(); if (tab === 'offer') renderInbox(); else void loadDirectInboxV237(true); }

  /* ---------- Сделка по этому предложению ---------- */
  async function showDeal() {
    const offer = chat.kind === 'offer' && DEAL.matches && offers.find(o => o.id === chat.id), d = offer && gimmiCore.dealOf(offer.request_id, offer.id);
    if (!d || d.offer_id !== offer.id) return dropDeal();
    if (deal?.dataset.deal === d.id) return;
    dropDeal();
    deal = side('is-deal', 'Сделка', html`<h2>Сделка</h2><div><section data-workspace-private id="dealFlowPanel" class="loader">Загрузка…</section></div>`);
    deal.dataset.deal = d.id;
    box.after(deal);
    await fillDealFlow(d.id, $('dealFlowPanel'));
  }
  /* Аудит 164.3.109, п. 8: шаг второй стороны виден без закрытия переписки. Перечитывает сделку её экран (deal-screen-v164.js, reread),
     а если первая загрузка не удалась — начинаем её заново. */
  const reread = () => { const host = $('dealFlowPanel'); return host.dealShown ? window.gimmiDealScreen.reread(true) : fillDealFlow(deal.dataset.deal, host); };

  function sync() {
    const next = LIST.matches ? parse() : null;
    if (!next) return hide();
    const fresh = !list, same = chat?.id === next.id;
    chat = next;
    if (fresh) {
      list = side('is-list', 'Список чатов', html`<h2>Чаты</h2><div class="tabs"><button type="button" class="tab" data-action="desk-tab" data-kind="direct">Личные</button><button type="button" class="tab" data-action="desk-tab" data-kind="offer">По предложениям</button></div><div></div>`);
      overlay.prepend(list);
      frame(true);
    }
    if (tab !== next.kind || fresh) { tab = next.kind; load(); } else if (!same) draw();
    void showDeal();
  }
  actions.on('desk-tab', el => { tab = el.dataset.kind; list.lastElementChild.scrollTop = 0; load(); });
  hooks.on('modal:opened', sync, watch);
  hooks.on('modal:closed', hide, watch);
  /* Открывается другое окно — панели убираем до него: у сделки и её окна одна и та же метка на странице. */
  hooks.on('view:entered', ({ key }) => { if (!/^(offer|direct)-chat:/.test(key)) hide(); }, watch);
  hooks.on('inbox:drawn', draw, watch);
  hooks.on('chat:seen', ({ id }) => { const row = list?.querySelector(`.inbox-row-v158.is-unread[data-id="${CSS.escape(id)}"]`); if (row) { row.classList.remove('is-unread'); row.querySelector('.attention-count-v97')?.remove(); } }, watch);
  hooks.on('refresh:done', () => { if (chat) void showDeal(); }, watch);
  for (const m of [LIST, DEAL]) m.addEventListener('change', resize);
  /* true — эта сделка открыта рядом с перепиской, отдельное окно не нужно */
  const renew = id => { if (deal?.dataset.deal !== id) return false; void reread(); return true; };
  window.gimmiDesk = { sync, renew };
})();
