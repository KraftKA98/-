/* The feed updates countRequests directly. Cache the two independent totals for ten minutes. */
(() => {
  'use strict';
  const KEY = 'gimi_trust_v142', TTL = 600000;
  const fmt = n => Number(n).toLocaleString('ru-RU');
  let stats = null, asked = false;
  try { const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (saved && Date.now() - saved.at < TTL) stats = saved; } catch { /* нет сохранённого */ }
  function paint() {
    document.getElementById('doneV142').textContent = fmt(stats.done);
    document.getElementById('sellersV142').textContent = fmt(stats.sellers);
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
    if (!document.getElementById('trustV142')) return;
    if (stats) return paint();
    const count = document.getElementById('countRequests');
    const observer = new MutationObserver(() => { if (stats) observer.disconnect(); else void load(); });
    observer.observe(count, { childList: true });
    void load();
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start); else start();
})();
