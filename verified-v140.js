/* Гимми 140 — значок «Проверенная компания» рядом с именем продавца в предложениях, сравнении и сохранённых продавцах.
   Значок получает только продавец, чью заявку (ИНН и ОГРН) вручную одобрили в разделе проверки бизнеса.
   Сведения берутся одной функцией gimi_verified_sellers_v140 (только «да/нет»), ответы запоминаются до смены аккаунта. */
(() => {
  'use strict';
  const UUID = /^showSeller\('([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})'\)/i;
  const known = new Map(), waiting = new Set();
  let timer = 0, busy = false, queued = false;
  const TITLE = 'Компания подтверждена: ГИММИ проверил ИНН и ОГРН продавца';
  function badge() {
    const node = document.createElement('span');
    node.className = 'verified-v140'; node.dataset.verifiedV140 = ''; node.title = TITLE;
    node.innerHTML = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3.2 8.4l3 3 6.6-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Проверенная компания</span>';
    return node;
  }
  function paint() {
    for (const el of document.querySelectorAll('[onclick^="showSeller(\'"]')) {
      const id = (el.getAttribute('onclick').match(UUID) || [])[1]; if (!id) continue;
      const key = id.toLowerCase(), next = el.nextElementSibling, has = !!next?.matches?.('[data-verified-v140]');
      if (!known.has(key)) { waiting.add(key); continue; }
      if (known.get(key) && !has) el.after(badge());
      else if (!known.get(key) && has) next.remove();
    }
    if (waiting.size && !busy) void ask();
  }
  async function ask() {
    if (typeof db === 'undefined' || !db) return;
    busy = true;
    const ids = [...waiting].slice(0, 200); ids.forEach(id => waiting.delete(id));
    try {
      const { data, error } = await db.rpc('gimi_verified_sellers_v140', { p_ids: ids });
      if (error) throw error;
      const yes = new Set((Array.isArray(data) ? data : []).map(x => String(x).toLowerCase()));
      for (const id of ids) known.set(id, yes.has(id));
      // ГИММИ 161: пока шёл запрос, страница могла снова поставить тех же продавцов в очередь — второй раз не спрашиваем.
      for (const id of ids) waiting.delete(id);
    } catch { for (const id of ids) known.set(id, false); setTimeout(() => { for (const id of ids) known.delete(id); }, 60000); }
    busy = false; schedule();
  }
  function schedule() { if (timer) { queued = true; return; } timer = setTimeout(() => { timer = 0; try { paint(); } catch { /* значок необязателен */ } if (queued) { queued = false; schedule(); } }, 180); }
  window.gimiVerifiedV140 = { known, refresh: schedule };
  const start = () => { new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true }); schedule(); };
  if (document.body) start(); else addEventListener('DOMContentLoaded', start);
})();
