async function toolsRpcV41(action, data = {}) {
  const { data: result, error } = await db.rpc('hochu_tools_v41', { p_action: action, p_data: data });
  if (error) throw error;
  return result;
}
const purchaseChoicesV41 = ['Сегодня', 'На этой неделе', 'Не спешу'];
function localDateV41() {
  return dayV149();
}
const requestFormBaseV41 = requestFormMarkup,
  requestDescriptionBaseV41 = requestDescription,
  requestPrefillBaseV41 = requestEditPrefill;
requestFormMarkup = function (p = {}) {
  const field = `<label class="fieldset"><span class="fieldlabel">Когда планируешь покупку?</span><select class="field" name="purchase_timing" data-action-change="purchase-timing"><option value="">Не указано</option>${purchaseChoicesV41.map(v => `<option ${p.purchase_timing === v ? 'selected' : ''}>${v}</option>`).join('')}</select><input type="hidden" name="purchase_timing_date" value="${esc(p.purchase_timing_date || localDateV41())}"></label>`;
  return requestFormBaseV41(p).replace(
    '<div class="fieldset"><span class="fieldlabel">Категория</span>',
    field + '<div class="fieldset"><span class="fieldlabel">Категория</span>'
  );
};
requestDescription = function (f, c) {
  const body = requestDescriptionBaseV41(f, c),
    v = String(f.get('purchase_timing') || '');
  if (!v) return body;
  if (!purchaseChoicesV41.includes(v)) throw Error('Проверь срок покупки');
  const date = String(f.get('purchase_timing_date') || localDateV41());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Проверь дату срока покупки');
  const text = 'Срок покупки: ' + v + '\nДата выбора срока: ' + date + '\n' + body;
  if (text.length > 2000) throw Error('Сократи описание с учётом срока покупки до 2000 символов');
  return text;
};
requestEditPrefill = function (r) {
  const { timing, timing_date } = gimmiCore.wishAttrs(r);
  // Срок и дата его выбора — первые две строки; в форме для них свои поля.
  return timing && timing_date
    ? {
        ...requestPrefillBaseV41({ ...r, description: String(r.description).split('\n').slice(2).join('\n') }),
        purchase_timing: timing,
        purchase_timing_date: timing_date
      }
    : requestPrefillBaseV41(r);
};
function timingMarkupV41(r) {
  const { timing, timing_date } = gimmiCore.wishAttrs(r);
  if (!timing || !timing_date) return '';
  let label = timing;
  if (label !== 'Не спешу') {
    const d = new Date(timing_date + 'T12:00:00');
    if (!Number.isFinite(d.getTime())) return '';
    if (label === 'На этой неделе') d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
    const date =
      d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    label =
      date < localDateV41()
        ? 'Хотели купить до ' + d.toLocaleDateString('ru-RU')
        : label === 'Сегодня' && date === localDateV41()
          ? 'Покупка сегодня'
          : 'Покупка до ' + d.toLocaleDateString('ru-RU');
  }
  return `<p class="purchase-timing-v41">◷ ${esc(label)}</p>`;
}

// Existing requirement checks stay authoritative; the summary exposes their result.
const fitMarkupBaseV41 = offerFitMarkup;
offerFitMarkup = function (r, o) {
  const f = offerFit(r, o),
    counts = { match: 0, mismatch: 0, unknown: 0 };
  for (const c of f.checks) counts[c.state]++;
  return (
    `<div class="fit-summary-v41"><span>✓ Совпало: ${counts.match}</span><span>✕ Отличается: ${counts.mismatch}</span><span>? Уточнить: ${counts.unknown}</span></div>` +
    fitMarkupBaseV41(r, o)
  );
};
const sortingExplanationsV41 = {
  new: 'Выше предложения, отправленные позже.',
  total:
    'Выше меньшая известная сумма товара и доставки. Неизвестная стоимость — в конце. Способ получения проверяй отдельно.',
  days: 'Выше меньший указанный продавцом срок. Предложения без срока — в конце.',
  price_asc: 'Сортировка по цене товара: доставка в эту цену не включена.',
  price_desc: 'Сортировка по цене товара по убыванию; доставка отдельно.',
  rating: 'Выше рейтинг по завершённым сделкам, затем число оценок. Без доступных оценок — в конце.'
};
const renderOffersBaseV41 = drawDetailedRequestOffers;
drawDetailedRequestOffers = function (id, target) {
  renderOffersBaseV41(id, target);
  const host = target || $('requestOffers'),
    sort = offerSortByRequest.get(id) || 'new';
  if (!host) return;
  const select = host.querySelector('select[aria-label="Порядок предложений"]');
  if (select && sort !== 'new')
    select
      .closest('label')
      .insertAdjacentHTML(
        'afterend',
        `<p class="sort-explanation-v41 small">${sortingExplanationsV41[sort] || ''}</p>`
      );
  host.querySelectorAll('[data-offer-id]').forEach((card, index) => {
    const o = offers.find(o => o.id === card.dataset.offerId);
    if (!o) return;
    let reason =
      sort === 'total'
        ? offerTotalV33(o) == null
          ? 'Итог неизвестен; среди таких предложений порядок по дате.'
          : 'Известный итог: ' + money(offerTotalV33(o))
        : sort === 'days'
          ? offerDaysTextV33(o)
          : sort === 'rating'
            ? offerRatingText(o)
            : sort.startsWith('price_')
              ? 'Цена товара: ' + money(o.price)
              : 'Отправлено ' +
                new Date(o.created_at).toLocaleString('ru-RU', {
                  day: 'numeric',
                  month: 'long',
                  hour: '2-digit',
                  minute: '2-digit'
                });
    card.insertAdjacentHTML('afterbegin', `<p class="offer-rank-v41 small muted"> ${esc(reason)}</p>`);
  });
};
const simplifyBaseV41 = simplifyWishFormV36;
simplifyWishFormV36 = function (form) {
  simplifyBaseV41(form);
  const label = form.elements.purchase_timing?.closest('label'),
    advanced = form.querySelector('#wishAdvancedV36');
  if (label && advanced) form.insertBefore(label, advanced);
};
const clarifyBaseV41 = clarifyOffer;
clarifyOffer = async function (id) {
  await clarifyBaseV41(id);
  const host = $('chatMessages');
  if (!host || host.dataset.offerId !== id) return;
  const o = offers.find(x => x.id === id),
    r = requests.find(x => x.id === o?.request_id);
  if (!o || !r || $('quickQuestionsV41')) return;
  const block = document.createElement('div');
  block.id = 'quickQuestionsV41';
  block.className = 'quick-questions-v41';
  block.innerHTML =
    '<span class="small">Добавить вопрос в черновик:</span>' +
    (offerGoodsCategory(r.category)
      ? [
          'Есть ли товар в наличии?',
          'Какова полная стоимость с доставкой?',
          'Какая гарантия и на какой срок?',
          'Когда можно получить товар?'
        ]
      : [
          'Когда сможешь начать работу?',
          'Какова полная стоимость работы?',
          'Какая гарантия на результат?',
          'В какой срок выполни работу?'
        ]
    )
      .map((q, i) => `<button class="btn ghost" type="button" data-question="${i}">${q}</button>`)
      .join('');
  host.closest('.chat-scroll').before(block);
  for (const b of block.querySelectorAll('button'))
    b.onclick = () => {
      const input = $('modal').querySelector('.chat-composer [name=body]');
      if (!input) return;
      const addition = b.textContent,
        body = input.value.trim();
      if (!body.includes(addition)) {
        const next = (body ? body + '\n' : '') + addition;
        if (next.length > 2000) return toast('Сократи черновик до 2000 символов');
        input.value = next;
      }
      input.focus();
    };
};
function presenceMarkupV41(id, compact = false) {
  if (!/^[a-f\d-]{36}$/i.test(String(id || ''))) return '';
  return `<span class="presence-v41" data-presence-v41="${esc(id)}" ${compact ? 'data-presence-compact="true"' : ''}></span>`;
}
let presenceStampV41 = null,
  presenceBusyV41 = false,
  presenceAtV41 = 0;
async function refreshPresenceV41() {
  if (typeof user === 'undefined' || !user || !db || document.visibilityState !== 'visible' || presenceBusyV41) return;
  const stamp = accountStampV29();
  presenceBusyV41 = true;
  try {
    /* ГИММИ 158 (AUDIT-131): своё присутствие — не чаще раза в 20 с; новые узлы только обновляют чужие статусы. */ if (
      refreshPresenceV41.beatFor !== user.id ||
      Date.now() - (refreshPresenceV41.beatAt || 0) > 20000
    ) {
      refreshPresenceV41.beatFor = user.id;
      refreshPresenceV41.beatAt = Date.now();
      await toolsRpcV41('heartbeat');
    }
    const nodes = [...document.querySelectorAll('[data-presence-v41]')].filter(
        n => n.parentElement?.getClientRects().length
      ),
      ids = [...new Set(nodes.map(n => n.dataset.presenceV41))];
    if (!ids.length) return;
    /* ГИММИ 158 (AUDIT-131): статусы, полученные меньше 5 с назад, не запрашиваем повторно для новых узлов. */ const memo =
        refreshPresenceV41.memo && refreshPresenceV41.memo.stamp === stamp
          ? refreshPresenceV41.memo
          : (refreshPresenceV41.memo = { stamp, at: new Map(), rows: new Map() }),
      now = Date.now(),
      need = ids.filter(id => !(now - (memo.at.get(id) || 0) < 5000));
    for (let i = 0; i < need.length; i += 100) {
      const part = need.slice(i, i + 100),
        batch = await toolsRpcV41('presence', { ids: part });
      if (!accountCurrentV29(stamp)) return;
      for (const id of part) {
        memo.at.set(id, Date.now());
        memo.rows.delete(id);
      }
      if (Array.isArray(batch)) for (const r of batch) memo.rows.set(r.id, r);
    }
    if (memo.at.size > 500) {
      memo.at.clear();
      memo.rows.clear();
    }
    if (!accountCurrentV29(stamp)) return;
    const byId = memo.rows;
    for (const n of nodes) {
      const r = byId.get(n.dataset.presenceV41);
      if (!n.isConnected) continue;
      if (!r) {
        n.textContent = '';
        n.classList.remove('online-v41');
        continue;
      }
      n.textContent =
        r.state === 'online'
          ? '● В сети'
          : r.state === 'offline' && r.last_seen
            ? 'Был(а) в сети ' +
              new Date(r.last_seen).toLocaleString('ru-RU', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit'
              })
            : r.state === 'recent'
              ? 'Был(а) недавно'
              : r.state === 'hidden'
                ? 'Статус активности скрыт'
                : 'Нет данных об активности';
      /* ГИММИ 158 (AUDIT-103): «статус скрыт» и «нет данных» не занимают строку в шапке переписки */ if (
        ['hidden', 'unknown'].includes(r.state)
      )
        n.textContent = '';
      n.classList.toggle('online-v41', r.state === 'online');
    }
  } catch {
    if (accountCurrentV29(stamp))
      document.querySelectorAll('[data-presence-v41]').forEach(n => {
        n.textContent = n.dataset.presenceCompact ? '' : 'Статус временно недоступен';
        n.classList.remove('online-v41');
      });
  } finally {
    presenceBusyV41 = false;
    presenceAtV41 = Date.now();
  }
}
setInterval(() => {
  if (typeof user === 'undefined') return;
  const stamp = accountStampV29();
  if (stamp !== presenceStampV41) {
    presenceStampV41 = stamp;
    presenceAtV41 = 0;
    document.querySelectorAll('[data-presence-v41]').forEach(n => (n.textContent = ''));
  }
  if (Date.now() - presenceAtV41 > 20000) refreshPresenceV41();
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshPresenceV41();
});
window.addEventListener('offline', () => {
  document.querySelectorAll('[data-presence-v41]').forEach(n => {
    n.textContent = '';
    n.classList.remove('online-v41');
  });
  presenceAtV41 = 0;
});
window.addEventListener('online', () => refreshPresenceV41());
let presenceScheduleV41 = null;
gimmiCore.dom.on(records => {
  if (
    records.some(r =>
      [...r.addedNodes].some(
        n => n.nodeType === 1 && (n.matches?.('[data-presence-v41]') || n.querySelector?.('[data-presence-v41]'))
      )
    ) &&
    !presenceScheduleV41
  ) {
    presenceScheduleV41 = setTimeout(() => {
      presenceScheduleV41 = null;
      refreshPresenceV41();
    }, 400);
  }
});
const communicationBaseV41 = openCommunicationV40;
openCommunicationV40 = function () {
  communicationBaseV41();
  const host = $('communicationCallsV40');
  if (!host) return;
  const section = document.createElement('section');
  section.id = 'presenceSettingsV41';
  section.className = 'communication-section-v40';
  host.after(section);
  loadPresenceSettingsV41(section);
};
async function loadPresenceSettingsV41(host) {
  const stamp = accountStampV29();
  try {
    const p = await toolsRpcV41('presence_settings');
    if (!host.isConnected || !accountCurrentV29(stamp)) return;
    host.innerHTML = `<h3>Статус присутствия</h3><form data-autosave-v164 data-on-submit="savePresenceV41(event)"><label><input type="checkbox" name="visible" ${p.visible ? 'checked' : ''}> Показывать «В сети» и время последней активности</label><p class="small muted">Обновляется примерно каждые 20 секунд, пока сайт открыт и виден. При закрытии сайта статус меняется с задержкой. Точное время показывается только после включения этой настройки.</p><p role="status"></p><button hidden type="submit">Сохранить</button></form>`;
  } catch (e) {
    if (host.isConnected) host.textContent = workspaceError(e);
  }
}
async function savePresenceV41(e) {
  e.preventDefault();
  const f = e.currentTarget,
    b = f.querySelector('button'),
    stamp = accountStampV29();
  if (b.disabled) return;
  b.disabled = true;
  try {
    await toolsRpcV41('presence_save', { visible: f.elements.visible.checked });
    if (f.isConnected && accountCurrentV29(stamp)) {
      f.querySelector('[role=status]').textContent = 'Сохранено';
      presenceAtV41 = 0;
      refreshPresenceV41();
    }
  } catch (err) {
    if (f.isConnected) f.querySelector('[role=status]').textContent = workspaceError(err);
  } finally {
    b.disabled = false;
  }
}
const missedCallsV41 = new Map();
function missedKeyV41(s) {
  return s.stamp + ':' + s.kind + ':' + s.id;
}
async function loadMissedV41(s) {
  try {
    const r = await gimmiCallsEntry.rpc('history', { kind: s.kind, context_id: s.id });
    if (!validChatV37(s) || !Array.isArray(r.rows)) return;
    missedCallsV41.set(
      missedKeyV41(s),
      r.rows
        .map(x => x.call)
        .filter(c => c.incoming && !c.accepted_at && ['missed', 'ended', 'failed'].includes(c.state))
    );
  } catch (e) {
    reportError('caught_error', 'selection-chat-v41', 'loadMissedCalls', e);
  }
}
function chatTimelineV41(s) {
  return [...s.rows, ...(missedCallsV41.get(missedKeyV41(s)) || []).map(c => ({ ...c, call_v41: true }))].sort(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id)
  );
}
function missedMarkupV41(c, s) {
  return `<div class="missed-call-v41" data-chat-message-v37="call-${c.id}"><b>${uiIcon('phone')}Пропущенный аудиозвонок</b><span class="small muted">${esc(new Date(c.created_at).toLocaleString('ru-RU'))}</span><button class="mini-link" type="button" data-action="call-start" data-kind="${s.kind}" data-id="${s.id}">Перезвонить через интернет</button></div>`;
}
const loadChatBaseV41 = loadChatHistoryV37;
loadChatHistoryV37 = async function (kind, id, options = {}) {
  const s = getChatStateV37(kind, id);
  if (s && !s.busy) await loadMissedV41(s);
  return loadChatBaseV41(kind, id, options);
};
const openSearchBaseV41 = openChatSearchV37,
  closeSearchBaseV41 = closeChatSearchV37;
openChatSearchV37 = function (kind, id, mode = 'messages') {
  gallerySequenceV41++;
  const state = getChatStateV37(kind, id);
  if (state) state.searchSequence++;
  const panel = $('chatExploreV37');
  if (panel?.querySelector('form')) panel.querySelector('form').hidden = false;
  return openSearchBaseV41(kind, id, mode);
};
closeChatSearchV37 = function (kind, id) {
  gallerySequenceV41++;
  const panel = $('chatExploreV37');
  if (panel?.querySelector('form')) panel.querySelector('form').hidden = false;
  return closeSearchBaseV41(kind, id);
};
let gallerySequenceV41 = 0;
async function openChatGalleryV41(kind, id, filter = 'all', offset = 0) {
  const s = getChatStateV37(kind, id);
  if (!s) return;
  openChatSearchV37(kind, id);
  const panel = $('chatExploreV37'),
    host = $('chatSearchResultsV37');
  panel.querySelector('form').hidden = true;
  const seq = ++gallerySequenceV41;
  host.innerHTML = '<p>Загружаем вложения…</p>';
  try {
    const data = await toolsRpcV41('attachments', { kind, context_id: id, filter, offset });
    if (!validChatV37(s) || !s.searchOpen || seq !== gallerySequenceV41 || !host.isConnected) return;
    host.innerHTML = `<div class="gallery-tabs-v41">${[
      ['all', 'Все'],
      ['photos', 'Фото'],
      ['files', 'Файлы']
    ]
      .map(
        ([v, label]) =>
          `<button class="btn ${filter === v ? '' : 'ghost'}" data-on-click="openChatGalleryV41('${kind}','${id}','${v}')">${label}</button>`
      )
      .join(
        ''
      )}</div>${data.note ? `<p class="small muted">${esc(data.note)}</p>` : ''}<div class="chat-gallery-v41">${data.rows.map((f, i) => `<article><div data-gallery-preview="${i}"></div><b>${esc(f.name)}</b>${f.size ? `<p class="small muted">${Math.ceil(f.size / 1024)} КБ</p>` : ''}<button class="mini-link" data-gallery-download="${i}">Скачать</button></article>`).join('') || '<p>Вложений по этим условиям нет.</p>'}</div><div class="row">${offset ? `<button class="btn ghost" data-on-click="openChatGalleryV41('${kind}','${id}','${filter}',${Math.max(0, offset - 30)})">Назад</button>` : ''}${data.more ? `<button class="btn ghost" data-on-click="openChatGalleryV41('${kind}','${id}','${filter}',${offset + 30})">Дальше</button>` : ''}</div>`;
    const photos = data.rows.filter(f => ['image/jpeg', 'image/png', 'image/webp'].includes(f.mime));
    for (let i = 0; i < data.rows.length; i++) {
      if (!validChatV37(s) || seq !== gallerySequenceV41) break;
      const f = data.rows[i];
      host.querySelector(`[data-gallery-download="${i}"]`).onclick = () => downloadGalleryV41(f, s.stamp);
      if (photos.includes(f)) {
        const target = host.querySelector(`[data-gallery-preview="${i}"]`);
        const { data: link, error } = await db.storage.from(f.bucket).createSignedUrl(f.path, 120);
        if (error || !validChatV37(s) || seq !== gallerySequenceV41 || !target.isConnected) continue;
        const button = document.createElement('button'),
          img = document.createElement('img');
        button.type = 'button';
        button.setAttribute('aria-label', 'Открыть фото ' + f.name);
        img.src = link.signedUrl;
        img.alt = f.name;
        img.loading = 'lazy';
        button.append(img);
        button.onclick = () => openGalleryPhotoV41(photos, photos.indexOf(f), s.stamp);
        target.append(button);
      }
    }
  } catch (e) {
    if (validChatV37(s) && s.searchOpen && seq === gallerySequenceV41) host.textContent = workspaceError(e);
  }
}
async function downloadGalleryV41(f, stamp) {
  if (!accountCurrentV29(stamp)) return;
  if (f.bucket === 'hochu-chat-files-v30') return downloadChatFileV30(f, stamp);
  try {
    const { data, error } = await db.storage.from(f.bucket).createSignedUrl(f.path, 60, { download: f.name });
    if (error) throw error;
    if (!accountCurrentV29(stamp)) return;
    const a = document.createElement('a');
    a.href = data.signedUrl;
    a.target = '_blank';
    a.rel = 'noopener';
    a.download = f.name;
    document.body.append(a);
    a.click();
    a.remove();
  } catch {
    toast('Файл недоступен');
  }
}
let photoSequenceV41 = 0;
async function openGalleryPhotoV41(files, index, stamp) {
  if (!accountCurrentV29(stamp)) return;
  const seq = ++photoSequenceV41;
  let box = $('galleryPhotoV41');
  if (!box) {
    box = document.createElement('section');
    box.id = 'galleryPhotoV41';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Просмотр фотографии');
    document.body.append(box);
  }
  box.innerHTML =
    '<p>Загружаем фото…</p><button class="btn ghost" data-on-click="closeGalleryPhotoV41()">Закрыть фото</button>';
  try {
    const f = files[index],
      { data, error } = await db.storage.from(f.bucket).createSignedUrl(f.path, 120);
    if (error) throw error;
    if (!box.isConnected || !accountCurrentV29(stamp) || seq !== photoSequenceV41) return;
    box.innerHTML = `<button class="btn ghost" data-on-click="closeGalleryPhotoV41()">Закрыть фото</button><p>${index + 1} / ${files.length}</p><img alt="${esc(f.name)}"><div class="row"><button class="btn ghost" data-photo-prev ${index ? '' : 'disabled'}>Предыдущее</button><button class="btn ghost" data-photo-next ${index < files.length - 1 ? '' : 'disabled'}>Следующее</button></div>`;
    box.querySelector('img').src = data.signedUrl;
    box.querySelector('[data-photo-prev]').onclick = () => openGalleryPhotoV41(files, index - 1, stamp);
    box.querySelector('[data-photo-next]').onclick = () => openGalleryPhotoV41(files, index + 1, stamp);
    box.querySelector('button').focus();
  } catch {
    if (box.isConnected) box.querySelector('p').textContent = 'Фото недоступно';
  }
}
function closeGalleryPhotoV41() {
  photoSequenceV41++;
  $('galleryPhotoV41')?.remove();
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeGalleryPhotoV41();
});
const cleanupChatBaseV41 = cleanupChatV37;
cleanupChatV37 = function () {
  cleanupChatBaseV41();
  gallerySequenceV41++;
  closeGalleryPhotoV41();
  missedCallsV41.clear();
};
/* 164.3.84 (п. 135): действия вместо встроенных обработчиков. */
gimmiCore.actions.on('purchase-timing', el => { el.form.elements.purchase_timing_date.value = localDateV41(); });
