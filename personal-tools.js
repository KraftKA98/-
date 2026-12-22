let socialDraftContext = null,
  socialIdentity = null;
function syncSocialIdentity() {
  const actor = user?.id || null;
  if (actor === socialIdentity) return;
  socialIdentity = actor;
  clearTimeout(socialDraftTimer);
  socialDraftContext = null;
  window.businessImportPreview = null;
  const page = $('socialContent');
  if (page) page.innerHTML = '';
  if (actor) {
    const localIds = [...favorites];
    socialRpc('favorites')
      .then(async ids => {
        if (user?.id !== actor || !Array.isArray(ids)) return;
        const merged = new Set(ids);
        for (const id of localIds) {
          if (user?.id !== actor) return;
          if (merged.has(id)) continue;
          try {
            await socialRpc('favorite_set', { id, saved: true });
            merged.add(id);
          } catch (e) {
            reportError('caught_error', 'personal-tools', 'mergeFavorites', e);
          }
        }
        if (user?.id !== actor) return;
        favorites = merged;
        await includeRequestsV138([...merged], () => user?.id === actor);
        if (user?.id !== actor) return;
        localStorage.setItem('hochu_favorites_' + actor, JSON.stringify([...favorites]));
        renderHomeFeed();
        renderCatalog();
        renderActivity();
      })
      .catch(() => {});
  }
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
    socialDraftTimer = setTimeout(socialFlushDraft, 1000);
  };
  form.addEventListener('input', changed);
  form.addEventListener('change', changed);
}
async function socialFlushDraft() {
  clearTimeout(socialDraftTimer);
  const c = socialDraftContext;
  if (!c?.data || user?.id !== c.actor) return;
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
    socialDraftContext = null;
    socialRpc('draft_delete', { id }).catch(() => {});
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
            `<article class="card"><b>${esc(d.data.title || 'Без названия')}</b><p class="small muted">${esc(d.data.category || '')} · ${esc(new Date(d.updated_at).toLocaleString('ru-RU'))}</p><button class="btn ghost" data-restore-draft="${d.id}">Продолжить</button><button class="btn gray" onclick="socialDo(this,'draft_delete',{id:'${d.id}'},()=>openRequestDrafts())">Удалить</button></article>`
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
        socialBindDraft($('modal').querySelector('form'));
      };
  });
}
function openViewHistory() {
  return growthView(
    'История просмотров',
    () => socialRpc('history'),
    rows =>
      `<p class="small muted">Последние 200 желаний только для твоего аккаунта. Закрытые или скрытые желания не раскрываются через историю.</p><button class="btn gray block" onclick="socialDo(this,'history_clear',{},()=>openViewHistory())">Очистить историю</button>${rows.map(r => `<article class="card"><b>${esc(r.title)}</b><p class="small muted">${esc(new Date(r.seen_at).toLocaleString('ru-RU'))}</p>${r.available ? `<button class="btn ghost" onclick="growthOpenRequest('${r.request_id}')">Открыть снова</button>` : ''}</article>`).join('') || '<p class="empty">История пуста</p>'}`
  );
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
      `<form onsubmit="findNearbyWishes(event)">${growthField('Мой город', 'city', 'text', `maxlength="100" required value="${esc(profile?.city || '')}"`)}${growthField('Радиус по центрам городов, км', 'radius', 'number', 'min="1" max="5000" value="100" required')}<select class="field" name="category"><option value="">Все категории</option>${categoryTree.map(([, name]) => `<option>${esc(name)}</option>`).join('')}</select>${growthAlert()}<button class="btn block" type="submit">Найти рядом</button></form><p class="small muted">Оценка по центрам городов, а не GPS покупателя или маршруту. До 100 ближайших желаний. Неоднозначные названия без координат не участвуют.</p><div id="nearbyResults"></div>`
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
            `<article class="card"><b>${esc(r.title)}</b><p class="small muted">${esc(r.city)} · примерно ${Number(r.distance_km)} км</p><p>${money(r.budget)}</p><button class="btn ghost" onclick="growthOpenRequest('${r.id}')">Открыть желание</button></article>`
        )
        .join('') || '<p class="empty">В этом радиусе подходящих желаний нет</p>';
  });
}
/* Гимми 140: ссылка ведёт на отдельную страницу желания (wish/<id>/, собирает build-seo.mjs) — у неё своё превью с названием, ценой и фото.
   Пока страница нового желания не собрана, по этой же ссылке 404.html сразу открывает желание в приложении. */
async function shareWish(id) {
  const app = new URL(window.location.href);
  app.search = '';
  app.hash = '';
  const link = new URL('wish/' + encodeURIComponent(id) + '/', app.origin + app.pathname.replace(/[^/]*$/, '')).href;
  try {
    if (navigator.share) await navigator.share({ title: 'Желание в ГИММИ', url: link });
    else if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(link);
      toast('Ссылка скопирована');
    } else
      gimmiCore.ask({ title: 'Ссылка на публичное желание', value: link, readonly: true, ok: 'Закрыть', cancel: null });
  } catch (e) {
    if (e.name !== 'AbortError') toast('Не удалось поделиться ссылкой');
  }
}
async function openSharedWish() {
  const id = new URLSearchParams(location.search).get('wish');
  if (!id || !/^[a-f\d-]{36}$/i.test(id)) return;
  try {
    const data = await socialRpc('public_wish', { id });
    const { data: row, error } = await db.from('requests').select(requestSelectV164()).eq('id', id).maybeSingle();
    if (error) throw error;
    if (!row) throw Error('Желание недоступно');
    const r = guestRowsV164([row])[0];
    const old = requests.findIndex(x => x.id === id);
    if (old >= 0) requests[old] = r;
    else requests.push(r);
    if (open) showRequest(id);
    else {
      renderHomeFeed();
      renderCatalog();
      renderActivity();
    }
  } catch (e) {
    toast(workspaceError(e));
  }
}
setInterval(() => {
  if (!user || !db || document.visibilityState !== 'visible') return;
  socialRpc('heartbeat').catch(() => {});
}, 60000);
