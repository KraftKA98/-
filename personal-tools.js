let socialDraftContext = null;
const gimmiFavoriteTransferV164 = (() => {
  let socialIdentity = null;
  const guestWishFavoritesV164 = 'hochu_favorites_guest';
  const guestCrowdFavoritesV164 = 'hochu_crowd_favorites_guest_v45';
  function favoriteIdsV164(key) {
    try {
      const ids = JSON.parse(localStorage.getItem(key) || '[]');
      return new Set(Array.isArray(ids) ? ids.filter(id => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id)) : []);
    } catch { /* ignore: недоступное хранилище не мешает входу */ return new Set(); }
  }
  function restoreGuestFavoriteV164(key, id) {
    try { const ids = favoriteIdsV164(key); ids.add(id); localStorage.setItem(key, JSON.stringify([...ids])); }
    catch (e) { gimmiCore.report('guest-favorite-storage', 'personal-tools', e); }
  }
  function clearGuestFavoriteV164(key, id) {
    try {
      // Не перезаписываем свежие отметки в другой вкладке снимком старого списка.
      const remaining = favoriteIdsV164(key);
      remaining.delete(id);
      if (remaining.size) localStorage.setItem(key, JSON.stringify([...remaining]));
      else localStorage.removeItem(key);
    } catch (e) { gimmiCore.report('guest-favorite-storage', 'personal-tools', e); }
  }
  async function mergeGuestFavoritesV164(key, merged, put, stamp) {
    const added = [];
    for (const id of favoriteIdsV164(key)) {
      if (!accountCurrentV29(stamp)) break;
      if (!merged.has(id)) {
        try {
          await put(id);
          if (!accountCurrentV29(stamp)) break;
          merged.add(id);
          added.push(id);
        } catch (e) {
          // Предел в аккаунте или обрыв сети: этот номер останется гостевым для следующего входа.
          gimmiCore.report('guest-favorite-save', 'personal-tools', e);
          continue;
        }
      }
      clearGuestFavoriteV164(key, id); // сохранён или уже был в аккаунте
    }
    return added;
  }
  async function mergeWishFavoritesV164(actor, stamp) {
    const localIds = [...favorites];
    const ids = await socialRpc('favorites');
    if (!accountCurrentV29(stamp) || !Array.isArray(ids)) return [];
    const merged = new Set(ids);
    for (const id of localIds) {
      if (!accountCurrentV29(stamp)) return [];
      if (merged.has(id)) continue;
      try {
        await socialRpc('favorite_set', { id, saved: true });
        merged.add(id);
      } catch (e) { reportError('caught_error', 'personal-tools', 'mergeFavorites', e); }
    }
    const added = await mergeGuestFavoritesV164(guestWishFavoritesV164, merged, id => socialRpc('favorite_set', { id, saved: true }), stamp);
    if (!accountCurrentV29(stamp)) return [];
    favorites = merged;
    try { localStorage.setItem('hochu_favorites_' + actor, JSON.stringify([...favorites])); }
    catch (e) { gimmiCore.report('favorite-storage', 'personal-tools', e); }
    try { await includeRequestsV138([...merged], () => accountCurrentV29(stamp)); }
    catch (e) { gimmiCore.report('favorite-requests', 'personal-tools', e); }
    if (accountCurrentV29(stamp)) {
      renderHomeFeed(); renderCatalog(); renderActivity();
    }
    return added;
  }
  function favoriteTransferNoticeV164(wishes, groups, stamp) {
    if (!accountCurrentV29(stamp) || !wishes.length && !groups.length) return;
    const labels = [wishes.length && gimmiCore.plural(wishes.length, 'желание', 'желания', 'желаний'), groups.length && gimmiCore.plural(groups.length, 'группу', 'группы', 'групп')].filter(Boolean);
    const wording = 'Сохранили ' + labels.join(' и ') + ' в избранное';
    offerUndoV57(wording, async () => {
      for (const id of wishes) {
        if (!accountCurrentV29(stamp)) return;
        if (favorites.has(id)) await socialRpc('favorite_set', { id, saved: false });
        if (!accountCurrentV29(stamp)) return;
        favorites.delete(id);
        restoreGuestFavoriteV164(guestWishFavoritesV164, id);
        localStorage.setItem('hochu_favorites_' + user.id, JSON.stringify([...favorites]));
      }
      for (const id of groups) {
        if (!accountCurrentV29(stamp)) return;
        if (crowdSavedV45.has(id)) await crowdFavoritesRpcV45('set', { id, saved: false });
        if (!accountCurrentV29(stamp)) return;
        crowdSavedV45.delete(id);
        restoreGuestFavoriteV164(guestCrowdFavoritesV164, id);
      }
      paintCrowdFavoritesV45(); renderHomeFeed(); renderCatalog(); renderActivity();
      toast('Перенос избранного отменён');
    }, 'Отменить', 30000);
  }
  function sync() {
    const actor = user?.id || null;
    if (actor === socialIdentity) return;
    socialIdentity = actor;
    clearTimeout(socialDraftTimer);
    socialDraftContext = null;
    window.businessImportPreview = null;
    const page = $('socialContent');
    if (page) page.innerHTML = '';
    if (!actor) return;
    const stamp = accountStampV29();
    const guarded = work => Promise.resolve(work).catch(e => {
      gimmiCore.report('favorite-transfer', 'personal-tools', e); return [];
    });
    // Группы должны переноситься даже если человек ещё не открыл «Вместе».
    return Promise.all([guarded(mergeWishFavoritesV164(actor, stamp)), guarded(syncCrowdFavoritesV45())])
      .then(([wishes, groups]) => favoriteTransferNoticeV164(wishes, Array.isArray(groups) ? groups : [], stamp));
  }
  return Object.freeze({
    sync,
    mergeGroups: (merged, stamp) => mergeGuestFavoritesV164(guestCrowdFavoritesV164, merged, id => crowdFavoritesRpcV45('set', { id, saved: true }), stamp)
  });
})();
function syncSocialIdentity() {
  return gimmiFavoriteTransferV164.sync();
}
function socialBindDraft(form) {
  if (!form || requestEditorState?.editing) return;
  if (form.dataset.socialDraftBound) {
    if (socialDraftContext?.form === form) socialDraftContext.id = requestEditorState.id;
    return;
  }
  form.dataset.socialDraftBound = '1';
  const actor = user.id,
    id = requestEditorState.id;
  socialDraftContext = { actor, id, form, data: null };
  const note = document.createElement('p');
  note.id = 'socialDraftStatus';
  note.className = 'small muted';
  note.textContent = 'Текст черновика сохраняется в аккаунте. Фото черновика сохраняются только на этом устройстве.';
  form.prepend(note);
  const changed = () => {
    if (user?.id !== actor || !form.isConnected) return;
    socialDraftContext = {
      actor,
      id: requestEditorState?.id || id,
      form,
      data: Object.fromEntries([...new FormData(form)].filter(([key, value]) => typeof value === 'string'))
    };
    clearTimeout(socialDraftTimer);
    socialDraftTimer = setTimeout(socialFlushDraft, 3000); // 164.3.82 (п. 114): копия на устройстве пишется сразу, в аккаунт — после паузы
  };
  form.addEventListener('input', changed);
  form.addEventListener('change', changed);
}
/* Номера черновиков, которые могли попасть в аккаунт: остальные после публикации удалять не нужно. */
const socialDraftKnown = new Set();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && socialDraftTimer) socialFlushDraft();
});
async function socialFlushDraft() {
  clearTimeout(socialDraftTimer);
  socialDraftTimer = null;
  const c = socialDraftContext;
  if (!c?.data || user?.id !== c.actor) return;
  socialDraftKnown.add(c.id);
  try {
    await socialRpc('draft_save', { id: c.id, data: c.data });
    if (user?.id === c.actor && c.form.isConnected) {
      const el = c.form.querySelector('#socialDraftStatus');
      if (el)
        el.textContent = 'Текст черновика сохранён в аккаунте. Фотографии сохраняются отдельно на этом устройстве.';
    }
  } catch (e) {
    if (c.form.isConnected && user?.id === c.actor) {
      const el = c.form.querySelector('#socialDraftStatus');
      if (el) el.textContent = 'Черновик не сохранён: ' + workspaceError(e);
    }
  }
}
function socialDraftPublished(id) {
  if (socialDraftContext?.id === id) {
    clearTimeout(socialDraftTimer);
    socialDraftTimer = socialDraftContext = null;
    if (socialDraftKnown.delete(id)) socialRpc('draft_delete', { id }).catch(() => {});
  }
}
function openRequestDrafts() {
  return growthView(
    'Черновики желаний',
    () => socialRpc('drafts'),
    rows =>
      rows
        .map(
          d =>
            `<article class="card"><b>${esc(d.data.title || 'Без названия')}</b><p class="small muted">${d.data.category ? esc(d.data.category) + ' · ' : ''}${gimmiCore.when(d.updated_at)}</p><div class="workspace-grid"><button class="btn ghost" data-restore-draft="${d.id}">Продолжить</button>
              <button class="btn gray" data-on-click="socialDo(this,'draft_delete',{id:'${d.id}'},()=>openRequestDrafts())">Удалить</button></div></article>`
        )
        .join('') || '<p class="empty">Новых незавершённых желаний пока нет</p>'
  ).then(view => {
    if (!view) return;
    for (const button of view.host.querySelectorAll('[data-restore-draft]'))
      button.onclick = () => {
        const d = view.data.find(x => x.id === button.dataset.restoreDraft),
          details = {};
        for (const [key, value] of Object.entries(d.data)) if (key.startsWith('detail_')) details[key.slice(7)] = value;
        openRequest({
          title: d.data.title,
          category: d.data.category,
          city: d.data.city,
          budget: d.data.budget,
          description: d.data.description,
          details
        });
        requestEditorState.id = d.id;
        socialDraftKnown.add(d.id);
        socialBindDraft($('modal').querySelector('form'));
      };
  });
}
function openViewHistory() {
  let list;
  return growthView(
    'История просмотров',
    async () => (list = await gimmiCore.lazy('rows-v164.js', () => window.gimmiRows)) && socialRpc('history'),
    rows =>
      `<p class="small muted">Последние 200 желаний, видишь только ты. Закрытые и скрытые желания остаются без названия.</p>${rows.length ? '<button class="btn gray block" data-on-click="socialDo(this,\'history_clear\',{},()=>openViewHistory())">Очистить историю</button><div data-history></div>' : '<p class="empty">История пуста</p>'}`
  ).then(view => view?.data.length && list.history(view.host.querySelector('[data-history]'), [...view.data]));
}
async function socialToggleFavorite(id, open = true) {
  if (!user) {
    favorites.has(id) ? favorites.delete(id) : favorites.add(id);
    localStorage.setItem('hochu_favorites_guest', JSON.stringify([...favorites]));
    if (open) showRequest(id);
    else {
      renderHomeFeed();
      renderCatalog();
      renderActivity();
    }
    return;
  }
  const actor = user.id,
    saved = !favorites.has(id);
  if (!startAction('social-favorite:' + id)) return;
  try {
    await socialRpc('favorite_set', { id, saved });
    if (user?.id !== actor) return;
    saved ? favorites.add(id) : favorites.delete(id);
    localStorage.setItem('hochu_favorites_' + actor, JSON.stringify([...favorites]));
    if (open) showRequest(id);
    else {
      renderHomeFeed();
      renderCatalog();
      renderActivity();
    }
  } catch (e) {
    if (user?.id === actor) toast(workspaceError(e));
  } finally {
    endAction('social-favorite:' + id);
  }
}
function openNearbyWishes() {
  return growthView(
    'Желания рядом по городам',
    () => Promise.resolve(null),
    () =>
      `<form data-on-submit="findNearbyWishes(event)">${growthField('Мой город', 'city', 'text', `maxlength="100" required value="${esc(profile?.city || '')}"`)}${growthField('Радиус по центрам городов, км', 'radius', 'number', 'min="1" max="5000" value="100" required')}<select class="field" name="category"><option value="">Все категории</option>${categoryTree.map(([, name]) => `<option>${esc(name)}</option>`).join('')}</select>${growthAlert()}<button class="btn block" type="submit">Найти рядом</button></form><p class="small muted">Оценка по центрам городов, а не GPS покупателя или маршруту. До 100 ближайших желаний. Неоднозначные названия без координат не участвуют.</p><div id="nearbyResults"></div>`
  );
}
function findNearbyWishes(e) {
  return workspaceAction(e, async (actor, form) => {
    const f = new FormData(form);
    const rows = await socialRpc('nearby', {
      city: f.get('city'),
      radius: f.get('radius'),
      category: f.get('category')
    });
    if (user?.id !== actor || !form.isConnected) return;
    $('nearbyResults').innerHTML =
      rows
        .map(
          r =>
            `<article class="card"><b>${esc(r.title)}</b><p class="small muted">${esc(r.city)} · примерно ${Number(r.distance_km)} км</p><p>${money(r.budget)}</p><button class="btn ghost" data-on-click="growthOpenRequest('${r.id}')">Открыть желание</button></article>`
        )
        .join('') || '<p class="empty">В этом радиусе подходящих желаний нет</p>';
  });
}
setInterval(() => {
  if (!user || !db || document.visibilityState !== 'visible') return;
  socialRpc('heartbeat').catch(() => {});
}, 60000);
