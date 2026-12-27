/* п. 642: «Недавно просмотренные» — желания, которые открывали в этот раз: строка на главной над лентой.
   Список живёт в памяти страницы: на сервер не уходит и в хранилище браузера не пишется (в Политике, раздел 9, такой записи нет),
   при выходе и смене аккаунта стирается. Свои желания не показываем — они в «Моих делах». */
(() => {
  'use strict';
  const MAX = 12, seen = [];
  gimmiCore.style('recent-v164', `
.recent-v164{margin:0 0 20px}.recent-v164[hidden]{display:none}
.recent-v164 ul{display:flex;gap:10px;margin:0;padding:2px 0 8px;overflow-x:auto;list-style:none;scroll-snap-type:x proximity;overscroll-behavior-x:contain}
.recent-v164 li{flex:0 0 132px;min-width:0;scroll-snap-align:start}
.recent-v164 li>button{display:grid;align-content:start;gap:4px;width:100%;height:100%;padding:8px;border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface);color:inherit;font:inherit;text-align:start;cursor:pointer}
.recent-v164 li>button:focus-visible{outline:3px solid var(--g-green);outline-offset:-3px}
.recent-pic-v164{position:relative;display:grid;place-items:center;aspect-ratio:4/3;border-radius:var(--g-radius-sm,10px);overflow:hidden;background:var(--g-soft);color:var(--g-green)}
.recent-pic-v164 svg{width:40px;height:40px}.recent-pic-v164 img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.recent-pic-v164 img[hidden]{display:none}
.recent-v164 li b{display:-webkit-box;overflow:hidden;-webkit-box-orient:vertical;-webkit-line-clamp:2;font-size:14px;font-weight:600;line-height:1.3;overflow-wrap:anywhere}
.recent-v164 li span:last-child{font-size:14px;color:var(--g-muted);white-space:nowrap}`, 'screens');
  const host = document.createElement('section');
  host.className = 'recent-v164';
  host.hidden = true;
  host.setAttribute('aria-label', 'Недавно просмотренные желания');
  document.querySelector('#home .social-heading:has(+.social-intro)')?.before(host);
  /* закрытое, просроченное, скрытое (модератором или самим человеком), своё и от человека из чёрного списка из строки уходит */
  const fits = r => r.status === 'open' && !r.is_hidden && requestIsCurrent(r) && (!user || r.buyer_id !== user.id) && !workspaceHidden.has(r.id) && !workspaceBlocks.has(r.buyer_id);
  function paint() {
    /* снимок и строка общего списка могут разойтись: показываем то, что новее */
    const rows = seen.map(r => { const now = requests.find(x => x.id === r.id); return now && (now.revision || 0) >= (r.revision || 0) ? now : r; }).filter(fits);
    host.hidden = !rows.length;
    host.innerHTML = rows.length ? gimmiCore.html`<div class="social-heading"><h2>Недавно просмотренные</h2><button type="button" class="mini-link" data-action="recent-clear">Очистить</button></div><ul>${rows.map(r => gimmiCore.html`<li><button type="button" data-action="recent-open" data-id="${r.id}"><span class="recent-pic-v164" aria-hidden="true">${gimmiCore.html.raw(gimmiWishArtV159(r.category, r.title))}${r.image_paths?.[0] ? gimmiCore.html`<img data-request-photo="${r.image_paths[0]}" alt="" loading="lazy" hidden>` : ''}</span><b>${r.title}</b><span>${r.budget ? 'до ' + money(r.budget) : 'Цена обсуждается'}</span></button></li>`)}</ul>`.toString() : '';
    if (rows.length) queueRequestPhotos();
  }
  /* Аудит 164.3.109, п. 7: перечитываем именно эти желания по номерам. Сервер отдаёт только доступное, поэтому «нет в ответе» —
     удалено, скрыто или закрыто; а «нет в очередной порции ленты» ничего не значит. true — ответ получен и список обновлён. */
  async function read(ids) {
    const stamp = accountStampV29();
    const { data, error } = await db.from('requests').select(requestSelectV164()).in('id', ids);
    if (error) throw error;
    if (!accountCurrentV29(stamp)) return false;
    const fresh = new Map(guestRowsV164(data || []).map(r => [r.id, r]));
    for (const id of ids) {
      const row = fresh.get(id), mine = seen.findIndex(r => r.id === id), shared = requests.findIndex(r => r.id === id);
      if (!row) { if (mine >= 0) seen.splice(mine, 1); if (shared >= 0) requests.splice(shared, 1); continue; }
      if (mine >= 0) seen[mine] = row;
      if (shared >= 0) mergeRowsV138([row]);
    }
    return true;
  }
  let flight = null;
  function renew() {
    if (!seen.length || mode !== 'home' || !db || flight) return;
    flight = read(seen.map(r => r.id)).then(ok => { if (ok) paint(); }, e => gimmiCore.report('recent', 'recent-v164', e)).finally(() => { flight = null; }); // нет связи — строка остаётся прежней
  }
  const clear = () => { seen.length = 0; paint(); };
  gimmiCore.actions.on('recent-open', async el => {
    const id = el.dataset.id;
    if (el.getAttribute('aria-busy')) return;
    el.setAttribute('aria-busy', 'true');
    try {
      if (!(await read([id]))) return;
      const row = seen.find(r => r.id === id);
      if (row) mergeRowsV138([row]); // желания могло не быть в загруженной части ленты
      paint();
      if (!row || !fits(row)) return openMissingWishV138(id); // «Желание недоступно» и похожие, а не старая карточка
    } catch (e) {
      gimmiCore.report('recent-open', 'recent-v164', e); // нет связи: карточка откроется из памяти, как и из ленты
    } finally {
      el.removeAttribute('aria-busy');
    }
    showRequest(id);
  });
  gimmiCore.actions.on('recent-clear', () => { clear(); toast('Список просмотренных очищен'); });
  const watch = { module: 'recent-v164' };
  gimmiCore.hooks.on('request:shown', ({ id, request }) => {
    if (!request) return;
    const at = seen.findIndex(r => r.id === id);
    if (at >= 0) seen.splice(at, 1);
    seen.unshift(request);
    seen.length = Math.min(seen.length, MAX);
    paint();
  }, watch);
  const again = () => { if (mode === 'home' && seen.length) { paint(); renew(); } };
  for (const point of ['navigate:after', 'modal:closed', 'refresh:done', 'user:blocked']) gimmiCore.hooks.on(point, again, watch);
  let who = user?.id || '';
  document.addEventListener('gimmi:account', () => { const next = user?.id || ''; if (who && next !== who) clear(); who = next; });
})();
