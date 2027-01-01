// Gimmi usability: keep state per account and never queue payments/messages offline.
let populationChannelV57 = null,
  populationStampV57 = null,
  populationDataV57 = null,
  populationBusyV57 = false,
  populationLiveV57 = false,
  undoV57 = null;
function populationMarkupV57() {
  return '<section class="population-v57" aria-label="Сообщество ГИММИ"><h3>Сообщество ГИММИ</h3><div><p><strong data-population-users-v57>—</strong><span>Пользователей</span></p><p><strong data-population-sellers-v57>—</strong><span>Продавцов</span></p></div><p class="small muted" data-population-status-v57 role="status">Получаем данные…</p><details><summary>Как считаем</summary><p>Пользователи — зарегистрированные аккаунты без блокировки и запроса удаления. Продавцы — пользователи с предложением или активным магазином. Это общее число, не число людей онлайн.</p></details><button class="mini-link" type="button" data-on-click="loadPopulationV57()">Обновить счётчики</button></section>';
}
function paintPopulationV57() {
  const host = document.querySelector('.population-v57');
  if (!host) return;
  /* ГИММИ 158 (AUDIT-095): маленькие числа не показываем всем — только владельцу, пока не наберётся 1000 пользователей и 100 продавцов */ host.hidden =
    !(typeof isOwner !== 'undefined' && isOwner) &&
    !(Number(populationDataV57?.users_count) >= 1000 && Number(populationDataV57?.sellers_count) >= 100);
  for (const [key, value] of [
    ['users', populationDataV57?.users_count],
    ['sellers', populationDataV57?.sellers_count]
  ])
    host.querySelector('[data-population-' + key + '-v57]').textContent =
      Number.isSafeInteger(Number(value)) && value != null ? Number(value).toLocaleString('ru-RU') : '—';
  host.querySelector('[data-population-status-v57]').textContent =
    navigator.onLine === false
      ? 'Нет сети · значения могут быть неактуальны'
      : populationDataV57
        ? populationLiveV57
          ? 'Пересчитываются раз в 5 минут'
          : 'Последние полученные данные · пересчитываются раз в 5 минут'
        : populationBusyV57
          ? 'Получаем данные…'
          : 'Не удалось получить значения. Попробуй обновить.';
}
async function loadPopulationV57() {
  if (!user || !db || mode !== 'profile' || document.hidden || populationBusyV57 || navigator.onLine === false) return;
  const stamp = accountStampV29();
  populationBusyV57 = stamp;
  try {
    const { data, error } = await db
      .from('gimi_population_v57')
      .select('users_count,sellers_count,updated_at')
      .eq('id', true)
      .single();
    if (error) throw error;
    if (!accountCurrentV29(stamp)) return;
    if (data && Number.isSafeInteger(Number(data.users_count)) && Number.isSafeInteger(Number(data.sellers_count))) {
      if (!populationDataV57 || Date.parse(data.updated_at) >= Date.parse(populationDataV57.updated_at))
        populationDataV57 = data;
    }
  } catch {
    if (accountCurrentV29(stamp)) populationLiveV57 = false;
  } finally {
    if (populationBusyV57 === stamp) populationBusyV57 = false;
    if (accountCurrentV29(stamp)) paintPopulationV57();
  }
}
function stopPopulationV57() {
  const channel = populationChannelV57;
  populationChannelV57 = null;
  populationStampV57 = null;
  populationDataV57 = null;
  populationBusyV57 = false;
  populationLiveV57 = false;
  if (channel && db?.removeChannel) void Promise.resolve(db.removeChannel(channel)).catch(() => {});
}
// This counter is profile-only. Messages, offers and notices have an independent account channel.
function startPopulationV57() {
  if (!user || !db || mode !== 'profile' || document.hidden) return;
  const stamp = accountStampV29();
  if (populationStampV57 === stamp) {
    paintPopulationV57();
    if (!populationDataV57) void loadPopulationV57();
    return;
  }
  stopPopulationV57();
  populationStampV57 = stamp;
  try {
    const channel = db.channel('gimi-population-v57-' + user.id);
    populationChannelV57 = channel;
    const current = () => populationChannelV57 === channel && accountCurrentV29(stamp);
    channel
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'gimi_population_v57', filter: 'id=eq.true' },
        () => {
          if (current()) void loadPopulationV57();
        }
      )
      .subscribe(status => {
        if (!current()) return;
        populationLiveV57 = status === 'SUBSCRIBED';
        paintPopulationV57();
        if (populationLiveV57) void loadPopulationV57();
      });
  } catch {
    populationLiveV57 = false;
  }
  void loadPopulationV57();
}
document.addEventListener('visibilitychange', () => {
  if (mode === 'profile' && !document.hidden) {
    if (!populationStampV57) startPopulationV57();
    else void loadPopulationV57();
  }
});
gimmiCore.hooks.on('profile:drawn', () => {
  if (user && configured && $('profileContent') && !$('profileContent').querySelector('.population-v57')) {
    $('profileContent').insertAdjacentHTML('beforeend', populationMarkupV57());
    startPopulationV57();
    paintPopulationV57();
  }
}, { module: 'gimi-v57' });
let restoredContextV57 = '';
function contextKeyV57() {
  return 'gimi_context_v57_' + (user?.id || 'guest');
}
function saveContextV57() {
  if (restoredContextV57 !== contextKeyV57()) return false;
  try {
    const positions = {};
    for (const page of ['home', 'catalog', 'activity']) {
      const state = pageMemoryV36.get(accountStampV29() + ':' + page);
      if (state) positions[page] = state;
    }
    sessionStorage.setItem(
      contextKeyV57(),
      JSON.stringify({
        at: Date.now(),
        home: filterStateV54('home'),
        // Restore the typed query, not a transient automatic spelling/keyboard correction.
        catalog: { ...filterStateV54('catalog'), query: $('search')?.value || '' },
        positions,
        limit: homeFeedLimitV29,
        auction: auctionFeedFilters,
        activity: { tab: activityPickedV164 || !['requests', 'offers'].includes(activityMode) ? activityMode : '', archive: activityArchiveV34, role: activityRoleV34, offset: activityPageV34 }
      })
    );
    return true;
  } catch {
    /* Browsing still works without session storage. */
    return false;
  }
}
function readContextV57() {
  try {
    const s = JSON.parse(sessionStorage.getItem(contextKeyV57()) || 'null');
    return s && Date.now() - s.at < 24 * 3600000 ? s : null;
  } catch {
    return null;
  }
}
function restoreContextV57() {
  const s = readContextV57();
  restoredContextV57 = contextKeyV57();
  if (!s) return;
  const h = s.home || {},
    c = s.catalog || {};
  if (['requests', 'offers', 'deals', 'favorites', 'crowd'].includes(s.activity?.tab)) {
    activityMode = s.activity.tab;
    activityPickedV164 = true;
  }
  if (typeof s.activity?.archive === 'boolean') activityArchiveV34 = s.activity.archive;
  if (['buyer', 'seller'].includes(s.activity?.role)) activityRoleV34 = s.activity.role;
  if (Number.isInteger(s.activity?.offset) && s.activity.offset >= 0 && s.activity.offset < 10000)
    activityPageV34 = s.activity.offset;
  for (const [id, key] of [
    ['homeFeedSearch', 'query'],
    ['homeCityV231', 'city'],
    ['homeMinV231', 'min'],
    ['homeMaxV231', 'max']
  ])
    if ($(id) && typeof h[key] === 'string') $(id).value = h[key].slice(0, 200);
  homeCategorySelectedV232 = typeof h.category === 'string' ? h.category : '';
  homeBrandFilter = typeof h.brand === 'string' ? h.brand : '';
  homeModelFilter = typeof h.model === 'string' ? h.model : '';
  homeSortSelectedV232 = ['new', 'cheap', 'expensive'].includes(h.sort) ? h.sort : 'new';
  for (const key of ['category', 'city', 'brand', 'model', 'min', 'max', 'sort'])
    if (typeof c[key] === 'string') catalogFilterV2321[key] = c[key].slice(0, 200);
  if (c.details && typeof c.details === 'object') catalogFilterV2321.details = c.details;
  if ($('search') && typeof c.query === 'string') $('search').value = c.query.slice(0, 200);
  if (Number.isInteger(s.limit) && s.limit >= 20 && s.limit <= 1000) homeFeedLimitV29 = s.limit;
  for (const page of ['home', 'catalog', 'activity'])
    if (s.positions?.[page] && Number.isFinite(s.positions[page].y))
      pageMemoryV36.set(accountStampV29() + ':' + page, s.positions[page]);
  for (const source of ['home', 'catalog'])
    for (const key of ['only', 'soon'])
      if (typeof s.auction?.[source]?.[key] === 'boolean') auctionFeedFilters[source][key] = s.auction[source][key];
}
const rememberBaseV57 = rememberPageV36;
rememberPageV36 = function (page) {
  rememberBaseV57(page);
  saveContextV57();
};
const accountBaseV57 = setAccountV29;
setAccountV29 = function (next) {
  const changed = (next?.id || null) !== (user?.id || null);
  if (changed) {
    rememberPageV36(mode);
    stopPopulationV57();
    clearUndoV57();
  }
  const result = accountBaseV57(next);
  if (changed) {
    clearContextFieldsV57();
    restoreContextV57();
  }
  return result;
};
/* back — другое действие вместо «Вернуть»: п. 715, «Открыть», когда человек уже ушёл на другой экран */
function offerUndoV57(message, work, back, duration = 10000) {
  clearUndoV57();
  const host = document.createElement('aside');
  host.className = 'undo-v57';
  host.setAttribute('role', 'status');
  const label = document.createElement('span');
  label.textContent = message;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn ghost';
  button.textContent = back || 'Вернуть'; // новый аудит, п. 426: так называется обратное действие и у «Скрыть», и у избранного
  host.append(label, button);
  document.body.append(host);
  const item = (undoV57 = {
    host,
    stamp: accountStampV29(),
    timer: setTimeout(() => {
      if (undoV57 === item) clearUndoV57();
    }, duration)
  });
  button.onclick = async () => {
    if (button.disabled || !accountCurrentV29(item.stamp)) return;
    button.disabled = true;
    try {
      await work();
      if (accountCurrentV29(item.stamp) && undoV57 === item) {
        clearUndoV57();
        if (!back) toast('Действие отменено');
      }
    } catch (e) {
      if (accountCurrentV29(item.stamp)) {
        button.disabled = false;
        label.textContent = gimmiCore.humanError(e.message || 'Не удалось отменить. Попробуй ещё раз.');
      }
    }
  };
}
function clearUndoV57() {
  if (!undoV57) return;
  clearTimeout(undoV57.timer);
  undoV57.host.remove();
  undoV57 = null;
}
const favoriteBaseV57 = socialToggleFavorite;
socialToggleFavorite = async function (id, open = true) {
  const stamp = accountStampV29(),
    saved = favorites.has(id);
  await favoriteBaseV57(id, open);
  if (saved && accountCurrentV29(stamp) && !favorites.has(id))
    offerUndoV57('Удалено из избранного', async () => {
      if (favorites.has(id)) return;
      if (user) await socialRpc('favorite_set', { id, saved: true });
      if (!accountCurrentV29(stamp)) return;
      favorites.add(id);
      localStorage.setItem('hochu_favorites_' + (user?.id || 'guest'), JSON.stringify([...favorites]));
      renderHomeFeed();
      renderCatalog();
      if (mode === 'activity') renderActivity();
    });
};
const crowdFavoriteBaseV57 = toggleCrowdFavoriteV45;
toggleCrowdFavoriteV45 = async function (id) {
  const stamp = accountStampV29(),
    saved = crowdSavedV45.has(id);
  await crowdFavoriteBaseV57(id);
  if (saved && accountCurrentV29(stamp) && !crowdSavedV45.has(id))
    offerUndoV57('Группа удалена из избранного', async () => {
      if (crowdSavedV45.has(id)) return;
      if (user) await crowdFavoritesRpcV45('set', { id, saved: true });
      if (!accountCurrentV29(stamp)) return;
      crowdSavedV45.add(id);
      if (!user) localStorage.setItem('hochu_crowd_favorites_guest_v45', JSON.stringify([...crowdSavedV45]));
      paintCrowdFavoritesV45();
      if (mode === 'activity') renderActivity();
    });
};
const hideBaseV57 = hideDiscoveryRequest;
hideDiscoveryRequest = async function (id, button) {
  const stamp = accountStampV29(),
    hidden = workspaceHidden.has(id);
  await hideBaseV57(id, button);
  if (!hidden && accountCurrentV29(stamp) && workspaceHidden.has(id))
    offerUndoV57('Желание скрыто', async () => {
      await workspaceRpc('hide_set', { request_id: id, hidden: false });
      if (!accountCurrentV29(stamp)) return;
      workspaceHidden.delete(id);
      renderHomeFeed();
      renderCatalog();
      renderMatches();
    });
};
/* Новый аудит, п. 404: одна тонкая полоса о связи вместо двух. На экране она под шапкой сайта; в открытом окне —
   строкой в его заголовке, под «Назад» и «×» (прежняя connectionV33 лежала поверх этих кнопок). Про введённый текст
   говорим только в окне, где форма начата (у чата своя строка над полем). Связь вернулась — две секунды «Снова на
   связи», данные обновляются сами. Сбой обновления ленты (feedFailureV57) показывает та же полоса на экране. */
const connectionBarV57 = (() => {
  let backUntil = 0,
    failed = false,
    typedForm = null;
  const host = document.createElement('aside');
  host.id = 'connectionV57';
  host.className = 'connection-v57';
  host.setAttribute('role', 'status');
  host.hidden = true;
  const windowOpen = () => !!$('overlay')?.classList.contains('show');
  function syncOffset() {
    const height = !host.hidden && host.previousElementSibling?.matches('header') ? host.getBoundingClientRect().height : 0;
    document.documentElement.style.setProperty('--connection-h-v57', height + 'px');
  }
  if ('ResizeObserver' in window) new ResizeObserver(syncOffset).observe(host);
  function place() {
    if (host.hidden) { syncOffset(); return; }
    // О сбое обновления ленты говорим на экране; о связи — и в открытом окне: экран под ним не виден.
    const head = host.dataset.state !== 'failed' && windowOpen() && $('modal').querySelector('.modalhead');
    if (head) {
      if (host.parentNode !== head) head.append(host);
    } else {
      const header = document.querySelector('header');
      if (header.nextElementSibling !== host) header.after(host);
    }
    syncOffset();
  }
  function update() {
    const off = navigator.onLine === false,
      back = !off && backUntil > Date.now(),
      state = off ? 'off' : back ? 'back' : failed ? 'failed' : '';
    const typed =
      off &&
      windowOpen() &&
      !!typedForm?.closest('#modal:not(.chat-modal)') &&
      [...typedForm.elements].some(f => f.matches('textarea,input:not([type=hidden],[type=checkbox],[type=radio],[type=file])') && f.value.trim());
    const text =
      { off: 'Нет интернета' + (typed ? '. Не закрывай окно — текст останется' : ''), back: 'Снова на связи', failed: requestsReadyV138 ? 'Не удалось обновить. Показаны последние загруженные данные.' : 'Не удалось загрузить данные.' }[state] || '';
    host.hidden = !text;
    host.dataset.state = state;
    // Разметку меняем только вместе с текстом: экранный диктор не повторяет одно и то же.
    if (text && host.dataset.text !== text) {
      host.dataset.text = text;
      host.innerHTML = `${uiIcon(back ? 'check' : 'alert')}<span>${text}</span>${back ? '' : '<button type="button" class="mini-link" data-action="connection-retry">Повторить</button>'}`;
    }
    place();
    paintPopulationV57();
  }
  // Полоса в заголовке окна уезжает вместе с ним при прокрутке — тогда о перемене связи говорит ещё и короткая подсказка.
  function changed() {
    update();
    const box = host.getBoundingClientRect();
    if (!host.hidden && (box.bottom <= 0 || box.top >= innerHeight)) toast(host.dataset.state === 'off' ? 'Нет интернета' : 'Снова на связи');
  }
  window.addEventListener('offline', changed);
  window.addEventListener('online', () => {
    backUntil = Date.now() + 2000;
    changed();
    setTimeout(update, 2050);
    void loadPopulationV57();
    const pending = !!refreshFlightV601, stamp = accountStampV29();
    Promise.resolve(refreshAll()).then(result => {
      // Возврат сети во время старого прохода: его ответ может быть из копии или с обрывом. После него читаем заново.
      if (pending && navigator.onLine !== false && accountCurrentV29(stamp) && (result === false || $('offlineFeedV156'))) return refreshAll();
    }).catch(e => gimmiCore.report('online_refresh', 'gimi-v57', e));
  });
  // Начатая форма: по ней полоса решает, говорить ли про введённый текст.
  document.addEventListener('input', e => {
    if (!e.target?.form) return;
    typedForm = e.target.form;
    if (navigator.onLine === false && !/текст/.test(host.dataset.text || '')) update();
  });
  gimmiCore.hooks.on('modal:closed', place);
  gimmiCore.actions.on('connection-retry', () => (navigator.onLine === false ? toast('Подключись к интернету и повтори') : refreshAll()));
  return {
    place,
    update,
    fail(now) {
      failed = now;
      update();
    }
  };
})();
function enhanceEmptyV57() {
  for (const empty of document.querySelectorAll(
    '#homeRequests>.empty,#catalogRequests>.empty,#activityContent>.empty'
  )) {
    if (
      empty.dataset.guidedV57 ||
      empty.dataset.feedStateV116 ||
      empty.classList.contains('page-more-v138')
    )
      continue;
    empty.dataset.guidedV57 = 'true';
    if (empty.querySelector('button,a')) continue;
    const where = empty.closest('.page')?.id;
    const hint = document.createElement('p');
    hint.className = 'small muted';
    hint.textContent =
      where === 'home' || where === 'catalog'
        ? 'Попробуй изменить условия поиска или опубликовать своё желание.'
        : typeof activityMode !== 'undefined' && activityMode === 'deals'
          ? activityRoleV34 === 'buyer'
            ? 'Сделка появится, когда выберешь продавца по своему желанию.'
            : 'Сделка появится, когда покупатель выберет твоё предложение. Покупки — на соседней вкладке.'
          : typeof activityMode !== 'undefined' && activityMode === 'requests'
            ? 'Опиши, что хочешь купить, — продавцы сами предложат цену.'
            : 'Здесь появятся твои желания, предложения и сохранённые варианты.';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn ghost';
    if (where === 'home' || where === 'catalog') {
      button.textContent = 'Сбросить поиск';
      button.onclick = () => (where === 'home' ? resetHomeFiltersV231() : clearCatalogSearchV57());
    } else if (
      typeof activityMode !== 'undefined' &&
      (activityMode === 'requests' || (activityMode === 'deals' && activityRoleV34 === 'buyer')) &&
      typeof wantV64 === 'function'
    ) {
      /* ГИММИ 158 (AUDIT-143): покупателю нужен шаг «Создать желание», а не каталог */ button.className = 'btn';
      button.textContent = 'Создать желание';
      button.onclick = () => wantV64();
    } else {
      button.textContent = 'Открыть каталог';
      button.onclick = () => navigate('catalog');
    }
    empty.append(hint, button);
  }
}
window.addEventListener('pagehide', () => {
  rememberPageV36(mode);
  saveContextV57();
});
setInterval(() => {
  if (user && mode === 'profile' && !populationLiveV57 && document.visibilityState === 'visible')
    void loadPopulationV57();
}, 30000);
let emptyQueuedV57 = false;
gimmiCore.dom.on((records, seek) => {
  connectionBarV57.place(); // окно открылось, закрылось или перерисовалось — полоса о связи переезжает в его заголовок
  if (emptyQueuedV57 || !seek('.empty').length) return;
  emptyQueuedV57 = true;
  queueMicrotask(() => {
    emptyQueuedV57 = false;
    enhanceEmptyV57();
  });
}, { match: '.empty,.modalhead,#modal>*', inside: '#modal:empty,.modalhead' });
// History/route can navigate before DOMContentLoaded; hydrate the context before that can overwrite it.
restoreContextV57();
function startGimiV57() {
  connectionBarV57.update();
  enhanceEmptyV57();
  if (user && configured && !document.querySelector('.population-v57')) renderProfile();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startGimiV57, { once: true });
else startGimiV57();

function feedFailureV57() {
  connectionBarV57.fail(true);
}
function feedHealthyV57() {
  connectionBarV57.fail(false);
}

function clearCatalogSearchV57(category = '') {
  resetCatalogExtrasV138();
  Object.assign(catalogFilterV2321, {
    category,
    city: '',
    brand: '',
    model: '',
    min: '',
    max: '',
    sort: 'new',
    details: {}
  });
  if ($('search')) $('search').value = '';
  auctionFeedFilters.catalog.only = false;
  auctionFeedFilters.catalog.soon = false;
  renderCatalog();
}

const specsBaseV57 = compactSpecsV5101;
compactSpecsV5101 = function (rows) {
  const seen = new Set();
  return specsBaseV57(
    rows.filter(([label, value]) => {
      const key =
        String(label).trim().toLocaleLowerCase('ru') + '\u0000' + String(value).trim().toLocaleLowerCase('ru');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
  );
};

function clearContextFieldsV57() {
  for (const id of ['homeFeedSearch', 'homeCityV231', 'homeMinV231', 'homeMaxV231', 'search'])
    if ($(id)) $(id).value = '';
  homeCategorySelectedV232 = '';
  homeBrandFilter = '';
  homeModelFilter = '';
  homeSortSelectedV232 = 'new';
  homeFeedLimitV29 = 20;
  catalogDraftV2321 = null;
  Object.assign(catalogFilterV2321, {
    category: '',
    city: '',
    brand: '',
    model: '',
    min: '',
    max: '',
    sort: 'new',
    details: {}
  });
  for (const source of ['home', 'catalog']) {
    auctionFeedFilters[source].only = false;
    auctionFeedFilters[source].soon = false;
  }
}
