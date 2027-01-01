let crowdSavedV45 = new Set(),
  crowdFavoriteActorV45 = undefined,
  crowdFavoritePromiseV45 = null;
const crowdFavoriteBusyV45 = new Set();
function resetCrowdFavoritesV45() {
  crowdSavedV45 = new Set();
  crowdFavoriteActorV45 = undefined;
  crowdFavoritePromiseV45 = null;
  crowdFavoriteBusyV45.clear();
  paintCrowdFavoritesV45();
}
function shareIconV45() {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M6 10H4v11h16V10h-2"/></svg>';
}
function quickCardActionsV45(kind, id, saved) {
  return `<div class="quick-card-actions-v45"><button class="card-icon-v45 ${saved ? 'is-saved' : ''}" data-favorite-kind-v45="${kind}" data-favorite-id-v45="${id}" aria-label="${saved ? 'Убрать из избранного' : 'В избранное'}" aria-pressed="${saved}" data-on-click="${kind === 'crowd' ? 'toggleCrowdFavoriteV45' : 'toggleFavoriteFromFeed'}('${id}')"><span aria-hidden="true">${saved ? '♥' : '♡'}</span><span class="favorite-symbol-v56 line-icon-v56" aria-hidden="true">${lineIconV56('heart')}</span></button><button class="card-icon-v45" aria-label="${kind === 'crowd' ? 'Поделиться группой' : 'Поделиться желанием'}" data-on-click="${kind === 'crowd' ? 'inviteCrowdV44' : 'shareWish'}('${id}')">${shareIconV45()}</button></div>`;
}
function paintCrowdFavoritesV45() {
  for (const b of document.querySelectorAll('[data-favorite-kind-v45="crowd"]')) {
    const saved = crowdSavedV45.has(b.dataset.favoriteIdV45);
    b.classList.toggle('is-saved', saved);
    b.setAttribute('aria-pressed', String(saved));
    b.setAttribute('aria-label', saved ? 'Убрать из избранного' : 'В избранное');
    b.querySelector('span').textContent = saved ? '♥' : '♡';
    b.disabled = crowdFavoriteBusyV45.has(b.dataset.favoriteIdV45);
  }
}
async function crowdFavoritesRpcV45(action, data = {}) {
  const r = await db.rpc('hochu_crowd_favorites_v45', { p_action: action, p_data: data });
  if (r.error) throw r.error;
  return r.data;
}
function syncCrowdFavoritesV45() {
  const actor = user?.id || null;
  if (actor === crowdFavoriteActorV45) return crowdFavoritePromiseV45 || Promise.resolve();
  crowdFavoriteActorV45 = actor;
  crowdSavedV45 = new Set();
  if (!actor) {
    try {
      const ids = JSON.parse(localStorage.getItem('hochu_crowd_favorites_guest_v45') || '[]');
      if (Array.isArray(ids))
        crowdSavedV45 = new Set(ids.filter(id => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id)));
    } catch {
      /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
    }
    return Promise.resolve();
  }
  const stamp = accountStampV29();
  crowdFavoritePromiseV45 = (async () => {
    try {
      const ids = await crowdFavoritesRpcV45('ids');
      if (!accountCurrentV29(stamp)) return;
      if (!Array.isArray(ids)) throw Error('Не удалось загрузить избранное');
      const merged = new Set(ids);
      const added = await gimmiFavoriteTransferV164.mergeGroups(merged, stamp);
      if (!accountCurrentV29(stamp)) return [];
      crowdSavedV45 = merged;
      paintCrowdFavoritesV45();
      return added;
    } catch (e) {
      if (accountCurrentV29(stamp)) {
        crowdFavoriteActorV45 = undefined;
        throw e;
      }
    }
  })();
  crowdFavoritePromiseV45.catch(e => gimmiCore.report('crowd-favorite-sync', 'compact-favorites-v45', e));
  return crowdFavoritePromiseV45;
}
async function toggleCrowdFavoriteV45(id) {
  if (crowdFavoriteBusyV45.has(id)) return;
  const stamp = accountStampV29();
  crowdFavoriteBusyV45.add(id);
  try {
    await syncCrowdFavoritesV45();
    if (!accountCurrentV29(stamp)) return;
    const saved = !crowdSavedV45.has(id);
    paintCrowdFavoritesV45();
    if (user) await crowdFavoritesRpcV45('set', { id, saved });
    if (!accountCurrentV29(stamp)) return;
    saved ? crowdSavedV45.add(id) : crowdSavedV45.delete(id);
    if (!user) localStorage.setItem('hochu_crowd_favorites_guest_v45', JSON.stringify([...crowdSavedV45]));
    paintCrowdFavoritesV45();
    if (mode === 'activity' && activityMode === 'favorites') renderActivity();
    toast(saved ? 'Группа добавлена в избранное' : 'Группа удалена из избранного');
  } catch (e) {
    if (accountCurrentV29(stamp)) toast(e.message || 'Не удалось изменить избранное');
  } finally {
    if (accountCurrentV29(stamp)) {
      crowdFavoriteBusyV45.delete(id);
      paintCrowdFavoritesV45();
    }
  }
}
async function loadAllFavoritesV45(host, serial) {
  const stamp = accountStampV29(),
    tools = $('activityToolsV34');
  tools.innerHTML =
    '<div class="activity-filter-v34"><button class="btn ghost" data-on-click="openSavedSellers()">♥ Избранные продавцы</button></div>';
  const wishes = requests.filter(r => favorites.has(r.id));
  host.innerHTML =
    (wishes.length ? `<section class="fav-wishes-v164"><div class="view-row-v69"><h3>Желания</h3>${gimmiLook.toggle('Вид избранного')}</div><div id="favoriteWishesV164" class="social-feed">${wishes.map(requestCard).join('')}</div></section>` : '') +
    '<div id="favoriteCrowdListV45"><p class="small muted">Загружаем избранные группы…</p></div>';
  gimmiLook.paint();
  queueRequestPhotos();
  scheduleWishActivityV32();
  try {
    await syncCrowdFavoritesV45();
    const r = await crowdFavoritesRpcV45('list', { offset: activityPageV34 });
    if (
      !accountCurrentV29(stamp) ||
      serial !== activitySequenceV34 ||
      activityMode !== 'favorites' ||
      !host.isConnected
    )
      return;
    if (!Array.isArray(r?.items)) throw Error('Не удалось загрузить избранные группы');
    const list = $('favoriteCrowdListV45');
    list.innerHTML = r.items.length
      ? '<h3>Группы</h3>' + r.items.map(crowdCardV43).join('')
      : wishes.length
        ? ''
        : '<p class="empty">Нажми сердечко на желании или группе, чтобы сохранить их здесь.</p>';
    list.innerHTML += `<div class="row">${activityPageV34 ? '<button class="btn ghost" data-on-click="pageCrowdFavoritesV45(-30)">Назад</button>' : ''}${r.more ? '<button class="btn ghost" data-on-click="pageCrowdFavoritesV45(30)">Далее</button>' : ''}</div>`;
    queueCrowdPhotosV43(list);
  } catch (e) {
    if (accountCurrentV29(stamp) && serial === activitySequenceV34) {
      const list = $('favoriteCrowdListV45');
      if (list)
        list.innerHTML = `<p role="alert">${esc(gimmiCore.humanError(e.message || e))}</p><button class="btn ghost" data-on-click="renderActivity()">Повторить загрузку групп</button>`;
    }
  }
}
function pageCrowdFavoritesV45(step) {
  activityPageV34 = Math.max(0, activityPageV34 + step);
  renderActivity();
}
function updateHomeFilterCountV45() {
  const n = [
    homeCategorySelectedV232,
    homeBrandFilter,
    homeModelFilter,
    $('homeCityV231')?.value,
    $('homeMinV231')?.value,
    $('homeMaxV231')?.value,
    homeSortSelectedV232 !== 'new',
    auctionFeedFilters.home.only,
    auctionFeedFilters.home.soon
  ].filter(Boolean).length;
  const b = $('homeFiltersToggle');
  if (b) b.textContent = 'Фильтры' + (n ? ' · ' + n : '');
}
