function countWordV37(n, one, few, many) {
  const v = Math.abs(Number(n) || 0),
    t = v % 100;
  return n + ' ' + (t >= 11 && t <= 14 ? many : v % 10 === 1 ? one : v % 10 >= 2 && v % 10 <= 4 ? few : many);
}
async function chatToolsRpcV37(action, data) {
  const { data: result, error } = await db.rpc('hochu_chat_tools_v37', { p_action: action, p_data: data });
  if (error) throw error;
  return result;
}
function chatMenuV37(kind, id, actions) {
  return `<details class="chat-menu-v37"><summary aria-label="Действия чата">${uiIcon('more', 'only')}</summary><div><button type="button" class="btn ghost block" data-on-click="openChatSearchV37('${kind}','${id}','messages')">Поиск по переписке</button><button type="button" class="btn ghost block" data-on-click="openChatGalleryV41('${kind}','${id}')">Фото и файлы</button>${actions}${typeof callToolsV38 === 'function' ? callToolsV38(kind, id) : ''}${kind === 'offer' || kind === 'direct' ? `<button type="button" class="btn ghost block" data-action="report-chat-v158" data-kind="${kind}" data-id="${id}">⚑ Пожаловаться</button>` : ''}</div></details>`;
}
function chatExploreMarkupV37(kind, id) {
  return `<section id="chatExploreV37" class="chat-explore-v37" data-workspace-private hidden><form data-on-submit="searchChatV37(event,'${kind}','${id}')"><label class="small" for="chatQueryV37">Поиск по всей доступной истории${kind === 'direct' ? ' и названиям вложений' : ''}</label><div class="chat-search-row-v37"><input class="field" id="chatQueryV37" name="query" type="search" maxlength="100" autocomplete="off" placeholder="Найти сообщение${kind === 'direct' ? ' или файл' : ''}"><button class="btn" type="submit">Найти</button></div>${kind === 'direct' ? '<select class="field" name="mode" aria-label="Где искать"><option value="messages">Сообщения и вложения</option><option value="files">Только вложения</option></select>' : '<input type="hidden" name="mode" value="messages">'}</form><button class="mini-link" type="button" data-on-click="closeChatSearchV37('${kind}','${id}')">Вернуться к сообщениям</button><div id="chatSearchResultsV37" role="status"></div></section>`;
}
function chatNewMarkupV37(kind, id) {
  return `<button type="button" id="chatNewV37" class="chat-new-v37" hidden data-on-click="jumpChatLatestV37('${kind}','${id}')">↓ К новым сообщениям</button>`;
}
function cleanupChatV37() {
  if (typeof cleanupVoiceV55 === 'function') cleanupVoiceV55();
  for (const state of messageWindowsV29.values()) {
    state.resizeObserver?.disconnect();
    state.disposed = true;
  }
  messageWindowsV29.clear();
}
function getChatStateV37(kind, id) {
  const stamp = accountStampV29(),
    key = kind + ':' + id,
    host = $(kind === 'direct' ? 'directMessagesV237' : 'chatMessages');
  if (!host || host.dataset[kind === 'direct' ? 'chatId' : 'offerId'] !== id) return null;
  let s = messageWindowsV29.get(key);
  if (s?.stamp === stamp && s.host === host && !s.disposed) return s;
  s?.resizeObserver?.disconnect();
  s = {
    stamp,
    key,
    kind,
    id,
    host,
    scroller: host.closest('.chat-scroll') || host,
    rows: [],
    busy: false,
    more: false,
    moreKnown: false,
    probeId: null,
    followBottom: true,
    first: true,
    waiting: false,
    gap: false,
    searchOpen: false,
    searchSequence: 0,
    files: new Map(),
    restoring: false,
    disposed: false
  };
  messageWindowsV29.set(key, s);
  s.scroller.addEventListener(
    'scroll',
    () => {
      if (s.restoring || s.disposed || s.searchOpen) return;
      s.followBottom = chatAtBottomV37(s);
      s.position = captureChatPositionV37(s);
      if (s.followBottom && !s.gap) {
        s.waiting = false;
        updateChatNewV37(s);
        markChatReadV37(s);
      }
    },
    { passive: true }
  );
  if (typeof ResizeObserver === 'function') {
    s.resizeObserver = new ResizeObserver(() => {
      if (!validChatV37(s) || s.first || s.searchOpen) return;
      if (s.followBottom) positionChatV37(s, null, true);
      else if (s.position) positionChatV37(s, s.position, false);
    });
    s.resizeObserver.observe(host);
  }
  return s;
}
function validChatV37(s) {
  return !!s && !s.disposed && accountCurrentV29(s.stamp) && s.host.isConnected && messageWindowsV29.get(s.key) === s;
}
function chatAtBottomV37(s) {
  return s.scroller.scrollHeight - s.scroller.clientHeight - s.scroller.scrollTop < 60;
}
function captureChatPositionV37(s) {
  const box = s.scroller.getBoundingClientRect(),
    item = [...s.host.querySelectorAll('[data-chat-message-v37]')].find(n => {
      const r = n.getBoundingClientRect();
      return r.bottom > box.top + 3 && r.top < box.bottom;
    });
  return {
    top: s.scroller.scrollTop,
    id: item?.dataset.chatMessageV37,
    offset: item ? item.getBoundingClientRect().top - box.top : null
  };
}
function positionChatV37(s, position, bottom) {
  if (!validChatV37(s) || s.searchOpen) return;
  s.restoring = true;
  if (bottom) s.scroller.scrollTop = s.scroller.scrollHeight;
  else if (position) {
    const item =
      position.id &&
      [...s.host.querySelectorAll('[data-chat-message-v37]')].find(n => n.dataset.chatMessageV37 === position.id);
    s.scroller.scrollTop = item
      ? s.scroller.scrollTop +
        item.getBoundingClientRect().top -
        s.scroller.getBoundingClientRect().top -
        position.offset
      : position.top;
  }
  s.position = captureChatPositionV37(s);
  requestAnimationFrame(() => {
    s.restoring = false;
  });
}
function updateChatNewV37(s) {
  if (!validChatV37(s)) return;
  const b = $('chatNewV37');
  if (b) b.hidden = !(s.waiting || s.gap);
}
/* Новый аудит, п. 490: день — одной строкой между сообщениями, время — внутри пузыря, подряд от одного человека — плотнее.
   Действия с сообщением скрыты до «⋯», долгого нажатия или правой кнопки (chat-message-v164.js). */
function chatStepV164(m, prev) {
  const day = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
  return {
    day: day ? `<div class="chat-day-v164">${gimmiCore.dayName(m.created_at)}</div>` : '',
    next: !day && !m.call_v41 && !prev.call_v41 && prev.sender_id === m.sender_id && Date.parse(m.created_at) - Date.parse(prev.created_at) < 3e5
  };
}
function chatMetaV164(s, m, mine) {
  const read = s.kind === 'direct' && mine ? `<span class="dm-message-state-v238">${m.read_at ? '✓✓ Прочитано' : '✓ Отправлено'}</span>` : '';
  const more = typeof chatMessageActionsV54 === 'function' && !m.pending_v94
    ? '<button type="button" class="msg-more-v164" data-action="msg-menu" aria-label="Действия с сообщением" aria-expanded="false">' + uiIcon('more', 'only') + '</button>' : '';
  return `<div class="msg-meta-v164"><time class="small muted" datetime="${esc(m.created_at)}">${gimmiCore.clock(m.created_at)}</time>${read}${more}</div>`;
}
/* Чьё сообщение — словами, для экранного диктора: «Ты:» или имя собеседника. Имя дописывает шапка чата (chat-head-v157.js). */
const gimmiChat = { peers: new Map() }; // peers: id человека → имя; who: скрытая подпись пузыря; mark: метка отправки (chat-comfort-v54.js)
gimmiChat.who = (s, from) => {
  const name = from === user.id ? 'Ты'
    : gimmiChat.peers.get(from) || (s.kind === 'direct' ? directInboxV237.find(c => c.chat_id === s.id)?.other_name || 'Собеседник'
      : offers.find(o => o.id === s.id)?.seller_id === from ? 'Продавец' : 'Покупатель');
  return `<span class="sr-only" data-who="${esc(from)}">${esc(name)}: </span>`;
};
function chatRowsMarkupV37(s) {
  const actor = user.id;
  return (
    (s.more
      ? `<div class="chat-older-v37"><button type="button" aria-label="Загрузить более ранние сообщения" data-load-older-v37 data-on-click="loadChatWindowV29('${s.kind}','${s.id}',{older:true})">↑ Предыдущие сообщения</button></div>`
      : '') +
    (chatTimelineV41(s).length
      ? chatTimelineV41(s)
          .map((m, i, all) => {
            const step = chatStepV164(m, all[i - 1]);
            return step.day + (m.call_v41
              ? missedMarkupV41(m, s)
              : `<div class="bubble ${m.sender_id === actor ? '' : 'other'}${step.next ? ' is-next-v164' : ''}" data-chat-message-v37="${m.id}">${gimmiChat.who(s, m.sender_id)}${typeof chatQuoteSlotV54 === 'function' ? chatQuoteSlotV54(s, m) : ''}${esc(m.body)}${typeof voiceSlotV55 === 'function' ? voiceSlotV55(m) : ''}${s.kind === 'direct' ? `<div data-dm-files="${m.id}"></div>` : ''}${chatMetaV164(s, m, m.sender_id === actor)}${typeof chatMessageActionsV54 === 'function' ? chatMessageActionsV54(s, m) : ''}</div>`);
          })
          .join('')
      : '<div class="empty">Напиши первое сообщение</div>')
  );
}
async function loadChatHistoryV37(kind, id, { older = false, silent = false } = {}) {
  if (!user) return;
  const s = getChatStateV37(kind, id);
  if (!s || (older && !s.more)) return;
  /* Новый аудит, п. 527: сообщение пришло, пока переписка читалась, — не пропускаем, а читаем ещё раз после этого чтения. */
  if (s.busy) return void (older || gimmiCore.again(s));
  s.busy = true;
  const oldButton = s.host.querySelector('[data-load-older-v37]');
  if (oldButton) oldButton.disabled = true;
  const startedV94 = performance.now();
  try {
    let query = db
      .from(kind === 'direct' ? 'hochu_direct_messages_v237' : 'messages')
      .select(kind === 'direct' ? 'id,sender_id,body,created_at,read_at' : 'id,sender_id,body,created_at')
      .eq(kind === 'direct' ? 'chat_id' : 'offer_id', id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(50);
    if (older && s.rows.length) query = query.or(cursorBeforeV29(s.rows[0]));
    const { data, error } = await query;
    if (!validChatV37(s)) return;
    if (error) throw error;
    const incoming = data || [],
      position = captureChatPositionV37(s),
      bottom = (s.first || s.followBottom) && !older && !s.searchOpen,
      previous = new Set(s.rows.map(r => r.id)),
      fresh = incoming.some(r => !previous.has(r.id)),
      overlap = incoming.some(r => previous.has(r.id));
    if (!older && s.rows.length && incoming.length && !overlap && !bottom && !s.forceLatest) {
      s.gap = true;
      s.waiting = true;
      updateChatNewV37(s);
      return;
    }
    if (!older && (!incoming.length || s.forceLatest || (s.rows.length && !overlap))) {
      s.rows = [];
      s.probeId = null;
      s.forceLatest = false;
      s.gap = false;
    }
    const merged = new Map(s.rows.map(m => [m.id, m]));
    for (const row of incoming) merged.set(row.id, row);
    s.rows = [...merged.values()].sort(
      (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id)
    );
    if (!bottom && !older && fresh) s.waiting = true;
    if (bottom) {
      s.waiting = false;
      s.gap = false;
    }
    if (older && !incoming.length) {
      s.more = false;
      s.moreKnown = true;
    } else if (s.rows.length && s.probeId !== s.rows[0].id) {
      try {
        const meta = await chatToolsRpcV37('older', { kind, id, before_id: s.rows[0].id });
        if (!validChatV37(s)) return;
        if (typeof meta?.more === 'boolean') {
          s.more = meta.more;
          s.moreKnown = true;
        } else {
          s.more = incoming.length > 0;
          s.moreKnown = false;
        }
        s.probeId = s.rows[0].id;
      } catch {
        if (!validChatV37(s)) return;
        s.more = incoming.length > 0;
        s.moreKnown = false;
      }
    } else if (!s.rows.length) s.more = false;
    const signature =
      s.rows.map(m => m.id + ':' + (m.read_at || '')).join('|') +
      ':' +
      s.more +
      ':' +
      (missedCallsV41.get(missedKeyV41(s)) || []).map(c => c.id).join(',');
    if (s.host.dataset.messageState !== signature) {
      s.host.dataset.messageState = signature;
      patchChatRowsV137(s, chatRowsMarkupV37(s));
      gimmiCore.hooks.run('chat:rows', { state: s }); // переписка нарисована или дополнилась
      s.host.dataset.filesReady = '0';
    }
    // и без новых строк: повтор мог подтвердить сообщение, которое уже на экране, — временная копия лишняя
    if (typeof restorePendingV94 === 'function') restorePendingV94(s, startedV94);
    s.first = false;
    if (typeof loadVoiceMessagesV55 === 'function') void loadVoiceMessagesV55(s);
    if (typeof loadChatMetaV54 === 'function') {
      void loadChatMetaV54(s, !!s.forceMetaNextV54);
      s.forceMetaNextV54 = false;
    }
    if (kind === 'direct' && s.host.dataset.filesReady !== '1') await loadChatFilesV30(id, s.host, s.rows, s.stamp);
    if (!validChatV37(s)) return;
    positionChatV37(s, position, bottom);
    s.followBottom = bottom ? true : chatAtBottomV37(s) && !s.searchOpen;
    updateChatNewV37(s);
    await markChatReadV37(s);
  } catch (e) {
    if (validChatV37(s) && !silent) toast('Не удалось загрузить историю: ' + gimmiCore.humanError(e));
  } finally {
    s.busy = false;
    gimmiCore.again(s, () => validChatV37(s) && loadChatHistoryV37(kind, id, { silent: true }));
    if (oldButton?.isConnected) oldButton.disabled = false;
    if (s.queuedJump && validChatV37(s)) {
      s.queuedJump = false;
      jumpChatLatestV37(kind, id);
    }
  }
}
async function markChatReadV37(s) {
  if (!validChatV37(s) || s.searchOpen || s.gap || !s.followBottom || document.visibilityState !== 'visible' || s.readBusy) return;
  const last = s.rows[s.rows.length - 1]?.id;
  if (!last || s.markedThrough === last) return;
  /* Новый аудит, п. 454: переписку по предложению дочитали до последнего сообщения — отметку ставит подписчик chat:seen. */
  if (s.kind !== 'direct') {
    s.markedThrough = last;
    return void (s.kind === 'offer' && gimmiCore.hooks.run('chat:seen', { id: s.id }));
  }
  if (!s.rows.some(m => m.sender_id !== user.id && !m.read_at)) return;
  s.readBusy = true;
  try {
    const { error } = await db.rpc('hochu_direct_mark_read_v237', { p_chat: s.id });
    if (!validChatV37(s)) return;
    if (!error) {
      s.markedThrough = last;
      dmRefreshBadgeV237();
    }
  } catch (e) {
    reportError('caught_error', 'chat-catalog-v37', 'markDirectRead', e);
  } finally {
    s.readBusy = false;
  }
}
function followChatAfterSendV37(kind, id) {
  const s = getChatStateV37(kind, id);
  if (!s) return;
  if (s.searchOpen) closeChatSearchV37(kind, id);
  s.followBottom = true;
  if (s.gap) s.forceLatest = true;
  s.waiting = false;
}
function jumpChatLatestV37(kind, id) {
  const s = getChatStateV37(kind, id);
  if (!s) return;
  if (s.searchOpen) closeChatSearchV37(kind, id);
  if (s.busy) {
    s.queuedJump = true;
    return;
  }
  s.followBottom = true;
  s.waiting = false;
  if (s.gap) {
    s.forceLatest = true;
    return loadChatHistoryV37(kind, id);
  }
  positionChatV37(s, null, true);
  updateChatNewV37(s);
  markChatReadV37(s);
}
function cacheChatFilesV37(id, host, files, stamp) {
  const s = messageWindowsV29.get('direct:' + id);
  if (!s || s.host !== host || s.stamp !== stamp || !validChatV37(s)) return;
  for (const file of files) s.files.set(file.message_id, file);
}
function openChatSearchV37(kind, id, mode = 'messages') {
  const s = getChatStateV37(kind, id),
    panel = $('chatExploreV37');
  if (!s || !panel) return;
  document.querySelectorAll('.chat-menu-v37[open]').forEach(n => (n.open = false));
  if (!s.searchOpen) {
    s.beforeSearch = captureChatPositionV37(s);
    s.beforeSearchFollow = s.followBottom;
  }
  s.searchOpen = true;
  s.followBottom = false;
  s.host.hidden = true;
  panel.hidden = false;
  panel.querySelector('[name=mode]').value = mode;
  panel.querySelector('[name=query]').focus();
  if (mode === 'files') loadChatSearchV37(kind, id, 0);
  else $('chatSearchResultsV37').textContent = 'Введи текст для поиска по всей доступной истории.';
}
function closeChatSearchV37(kind, id) {
  const s = getChatStateV37(kind, id),
    panel = $('chatExploreV37');
  if (!s || !panel) return;
  s.searchSequence++;
  s.searchOpen = false;
  s.host.hidden = false;
  panel.hidden = true;
  const follow = s.beforeSearchFollow && !s.waiting && !s.gap;
  s.followBottom = follow;
  positionChatV37(s, s.beforeSearch, follow);
  updateChatNewV37(s);
  markChatReadV37(s);
}
function searchChatV37(event, kind, id) {
  event.preventDefault();
  return loadChatSearchV37(kind, id, 0);
}
async function loadChatSearchV37(kind, id, offset = 0) {
  const s = getChatStateV37(kind, id),
    panel = $('chatExploreV37'),
    host = $('chatSearchResultsV37');
  if (!s || !panel || !s.searchOpen || !host) return;
  const sequence = ++s.searchSequence,
    query = panel.querySelector('[name=query]').value.trim(),
    mode = panel.querySelector('[name=mode]').value;
  if (query.length > 100) return;
  if (offset && (query !== s.searchQuery || mode !== s.searchMode)) offset = 0;
  s.searchQuery = query;
  s.searchMode = mode;
  host.innerHTML = '<p class="loader">Ищем по истории…</p>';
  try {
    const result = await chatToolsRpcV37('search', { kind, id, mode, query, offset });
    if (!validChatV37(s) || !s.searchOpen || sequence !== s.searchSequence || !host.isConnected) return;
    host.innerHTML =
      (result.rows || [])
        .map(
          m =>
            `<article class="chat-search-result-v37"><b>${m.sender_id === user.id ? 'Ты' : 'Собеседник'}</b><span class="small muted"> · ${gimmiCore.when(m.created_at)}</span><p class="qa-text">${esc(m.body || '')}</p>${m.file ? `<div class="dm-file"><b>📎 ${esc(m.file.name)}</b><p class="small muted">${Math.ceil(Number(m.file.size) / 1024)} КБ</p><button type="button" class="btn ghost" data-search-download-v37="${m.id}">Скачать файл</button></div>` : ''}</article>`
        )
        .join('') || '<p class="empty">По этим условиям ничего не найдено.</p>';
    host.insertAdjacentHTML(
      'beforeend',
      '<div class="chat-search-pager-v37">' +
        (offset
          ? `<button type="button" class="btn ghost" data-on-click="loadChatSearchV37('${kind}','${id}',${Math.max(0, offset - 30)})">Назад</button>`
          : '') +
        (result.more
          ? `<button type="button" class="btn ghost" data-on-click="loadChatSearchV37('${kind}','${id}',${offset + 30})">Дальше</button>`
          : '') +
        '</div>'
    );
    // Bind after the pager is appended without replacing result nodes.
    for (const m of result.rows || [])
      if (m.file) {
        const button = [...host.querySelectorAll('[data-search-download-v37]')].find(
          b => b.dataset.searchDownloadV37 === m.id
        );
        if (button) button.onclick = () => downloadChatFileV30(m.file, s.stamp);
      }
  } catch (e) {
    if (validChatV37(s) && s.searchOpen && sequence === s.searchSequence && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p><button class="btn ghost" data-on-click="loadChatSearchV37('${kind}','${id}',${offset})">Повторить поиск</button>`;
  }
}
document.addEventListener('click', e => {
  for (const menu of document.querySelectorAll('.catalog-menu-v37[open],.chat-menu-v37[open]'))
    if (!menu.contains(e.target)) menu.open = false;
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  for (const menu of document.querySelectorAll('.catalog-menu-v37[open],.chat-menu-v37[open]')) {
    menu.open = false;
    menu.querySelector('summary').focus();
  }
});
