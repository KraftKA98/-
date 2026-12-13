/* Гимми 142 — цифры на главной под строкой желания: сколько желаний сейчас, сколько исполнено, сколько продавцов.
   «Сейчас» — то же число, что в строке над заголовком (его считает лента). «Исполнено» и «продавцов» приходят
   одной функцией gimi_trust_stats_v142 и запоминаются на 10 минут. Пока чисел нет, блок скрыт — выдуманных значений нет. */
(() => {
  'use strict';
  const KEY = 'gimi_trust_v142', TTL = 600000;
  const form = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
  const fmt = n => Number(n).toLocaleString('ru-RU');
  let stats = null, asked = false;
  try { const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (saved && Date.now() - saved.at < TTL) stats = saved; } catch { /* нет сохранённого */ }
  function paint() {
    const box = document.getElementById('trustV142'); if (!box) return;
    const now = Number(document.getElementById('countRequests')?.textContent);
    if (!stats || !Number.isFinite(now)) return;
    const rows = [
      [now, form(now, 'желание сейчас', 'желания сейчас', 'желаний сейчас')],
      [stats.done, form(stats.done, 'желание исполнено', 'желания исполнено', 'желаний исполнено')],
      [stats.sellers, form(stats.sellers, 'продавец', 'продавца', 'продавцов')],
    ];
    const html = rows.map(([n, word]) => `<div><dt>${word}</dt><dd>${fmt(n)}</dd></div>`).join('');
    if (box.dataset.sign !== html) { box.innerHTML = html; box.dataset.sign = html; }
    if (box.hidden) box.hidden = false;
  }
  async function load() {
    if (stats || asked || typeof db === 'undefined' || !db) return;
    asked = true;
    try {
      const { data, error } = await db.rpc('gimi_trust_stats_v142');
      if (error) throw error;
      const done = Number(data?.done), sellers = Number(data?.sellers);
      if (!Number.isFinite(done) || !Number.isFinite(sellers)) return;
      stats = { done, sellers, at: Date.now() };
      try { sessionStorage.setItem(KEY, JSON.stringify(stats)); } catch { /* хранилище недоступно */ }
      paint();
    } catch { setTimeout(() => { asked = false; }, 60000); }
  }
  function start() {
    const count = document.getElementById('countRequests');
    if (count) new MutationObserver(() => { void load(); paint(); }).observe(count, { childList: true, characterData: true, subtree: true });
    let tries = 0; const timer = setInterval(() => { void load(); paint(); if (stats || ++tries > 40) clearInterval(timer); }, 500);
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start); else start();
})();
