function chatMessageActionsV54(s, m) {
  const pinned = (s.pinsV54 || []).some(p => p.id === m.id);
  return `<div class="message-actions-v54"><button type="button" class="mini-link" data-on-click="replyToMessageV54('${s.kind}','${s.id}','${m.id}')">Ответить</button><button type="button" class="mini-link" data-on-click="pinChatMessageV54('${s.kind}','${s.id}','${m.id}',${!pinned},this)">${pinned ? 'Открепить' : 'Закрепить'}</button>${m.body && !/^\u{1F3A4}/u.test(m.body) ? `<button type="button" class="mini-link" data-action="msg-copy">Копировать</button>` : ''}${m.sender_id && m.sender_id !== user?.id && (s.kind === 'offer' || s.kind === 'direct') ? `<button type="button" class="mini-link" data-action="report-message-v158" data-kind="${s.kind}-message" data-id="${m.id}">Пожаловаться</button>` : ''}</div>`;
}
function chatQuoteSlotV54(s, m) {
  return `<div data-quote-v54="${m.id}"></div>`;
}
function replyToMessageV54(kind, id, mid) {
  const s = getChatStateV37(kind, id),
    m = s?.rows.find(x => x.id === mid) || (s?.pinsV54 || []).find(p => p.id === mid)?.message;
  if (!s || !m) return;
  const form = document.getElementById('modal').querySelector('.chat-composer');
  if (!form) return;
  s.replyV54 = { id: mid, body: m.body, sender_id: m.sender_id };
  showReplyDraftV54(s, form);
  form.elements.body.focus();
  if (s.followBottom) positionChatV37(s, null, true);
}
function showReplyDraftV54(s, form) {
  let box = form.querySelector('[data-reply-draft-v54]');
  if (!s.replyV54) {
    box?.remove();
    return;
  }
  if (!box) {
    box = document.createElement('section');
    box.dataset.replyDraftV54 = '';
    box.className = 'reply-draft-v54';
    form.prepend(box);
  }
  box.innerHTML = `<span><b>Ответ ${s.replyV54.sender_id === user.id ? 'себе' : 'собеседнику'}</b><br>${esc(String(s.replyV54.body || 'Вложение').slice(0, 180))}</span><button type="button" aria-label="Отменить ответ на сообщение">×</button>`;
  box.querySelector('button').onclick = () => {
    s.replyV54 = null;
    box.remove();
  };
}
async function loadChatMetaV54(s, force = false) {
  if (!validChatV37(s)) return;
  const signature = s.rows.map(m => m.id).join(','),
    now = Date.now();
  if (!force && s.metaSignatureV54 === signature && now - (s.metaAtV54 || 0) < 30000) return;
  const seq = (s.metaSequenceV54 = (s.metaSequenceV54 || 0) + 1);
  s.metaSignatureV54 = signature;
  s.metaAtV54 = now;
  try {
    const ids = s.rows.map(m => m.id),
      replies = [];
    let pins = [];
    for (let i = 0; i < Math.max(1, ids.length); i += 200) {
      const data = await comfortRpcV54('chat_meta', { kind: s.kind, context_id: s.id, ids: ids.slice(i, i + 200) });
      if (!validChatV37(s) || s.metaSequenceV54 !== seq) return;
      replies.push(...data.replies);
      pins = data.pins;
    }
    if (!validChatV37(s)) return;
    s.pinsV54 = pins;
    s.replyMetadataV54 = new Map(replies.map(r => [r.message_id, r]));
    renderChatMetaV54(s);
  } catch {
    if (validChatV37(s)) {
      s.metaAtV54 = 0;
      let note = s.host.parentElement.querySelector('[data-meta-error-v54]');
      if (!note) {
        note = document.createElement('p');
        note.dataset.metaErrorV54 = '';
        note.className = 'small muted';
        s.host.before(note);
      }
      note.textContent = 'Не удалось обновить ответы и закрепления. Сообщения доступны; обнови переписку.';
    }
  }
}
function renderChatMetaV54(s) {
  if (!validChatV37(s)) return;
  const anchor = captureChatPositionV37(s),
    bottom = s.followBottom;
  document.getElementById('modal').querySelector('[data-meta-error-v54]')?.remove();
  for (const slot of s.host.querySelectorAll('[data-quote-v54]')) {
    const r = s.replyMetadataV54?.get(slot.dataset.quoteV54);
    slot.innerHTML = r
      ? `<blockquote class="message-quote-v54"><b>В ответ на сообщение</b><br>${esc(r.message ? String(r.message.body || 'Вложение').slice(0, 240) : 'Исходное сообщение недоступно')}</blockquote>`
      : '';
  }
  const bubbles = new Map(
    [...s.host.querySelectorAll('[data-chat-message-v37]')].map(n => [n.dataset.chatMessageV37, n])
  );
  for (const m of s.rows) {
    const bubble = bubbles.get(m.id),
      actions = bubble?.querySelector('.message-actions-v54');
    if (actions) actions.outerHTML = chatMessageActionsV54(s, m);
  }
  let host = document.getElementById('chatPinsV54');
  if (!host) {
    host = document.createElement('details');
    host.id = 'chatPinsV54';
    host.className = 'chat-pins-v54';
    const form = document.getElementById('modal').querySelector('.chat-composer'),
      scroller = s.host.closest('.chat-scroll');
    if (scroller) scroller.before(host);
    else form?.before(host);
  }
  const opened = host.open;
  host.hidden = !s.pinsV54.length;
  host.innerHTML = `<summary>${uiIcon('pin')}Закреплённые сообщения (${s.pinsV54.length})</summary>${s.pinsV54.map(p => `<article><p class="qa-text">${esc(p.message?.body || 'Сообщение недоступно')}</p><div class="row"><button type="button" class="mini-link" data-on-click="replyToMessageV54('${s.kind}','${s.id}','${p.id}')">Ответить</button><button type="button" class="mini-link" data-on-click="pinChatMessageV54('${s.kind}','${s.id}','${p.id}',false,this)">Открепить</button></div></article>`).join('')}`;
  host.open = opened;
  positionChatV37(s, anchor, bottom);
}
async function pinChatMessageV54(kind, id, mid, enabled, button) {
  const s = getChatStateV37(kind, id);
  if (!s || button.disabled) return;
  button.disabled = true;
  try {
    await comfortRpcV54('pin', { kind, context_id: id, message_id: mid, enabled });
    if (validChatV37(s)) await loadChatMetaV54(s, true);
  } catch (e) {
    if (validChatV37(s)) toast(e.message || 'Не удалось изменить закрепление');
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}
function growChatTextV54(input) {
  if (!input?.matches('textarea[name=body]')) return;
  input.style.height = 'auto';
  input.style.height = Math.min(160, Math.max(47, input.scrollHeight)) + 'px';
}
function showChatPreviewV54(draft) {
  if (!draft?.form?.isConnected) return;
  let host = draft.form.querySelector('[data-attachment-preview-v54]');
  if (!host) {
    host = document.createElement('section');
    host.dataset.attachmentPreviewV54 = '';
    host.className = 'attachment-preview-v54';
    draft.form.prepend(host);
  }
  host.replaceChildren();
  if (draft.mime.startsWith('image/')) {
    draft.previewURLV54 ||= URL.createObjectURL(draft.file);
    const image = document.createElement('img');
    image.src = draft.previewURLV54;
    image.alt = draft.name;
    host.append(image);
  }
  const label = document.createElement('span');
  label.textContent = draft.name + ' · ' + Math.ceil(draft.file.size / 1024) + ' КБ';
  host.append(label);
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'mini-link';
  remove.textContent = '×';
  remove.setAttribute('aria-label', 'Убрать вложение');
  remove.onclick = () => removeChatFileV30(draft.form);
  host.append(remove);
  const s = currentVisibleChatV54();
  if (s?.followBottom) positionChatV37(s, null, true);
}
function clearChatPreviewV54(draft) {
  if (draft?.previewURLV54) {
    URL.revokeObjectURL(draft.previewURLV54);
    draft.previewURLV54 = null;
  }
  draft?.form?.querySelector('[data-attachment-preview-v54]')?.remove();
}
// Гимми 94: отправленное сообщение видно сразу, переписка дозагружается в фоне и не держит поле ввода.
function pendingBubbleV94(s, body) {
  const node = document.createElement('div'),
    note = document.createElement('div');
  node.className = 'bubble pending-v94';
  node.setAttribute('aria-hidden', 'true'); // диктор прочтёт само сообщение, когда оно встанет в переписку
  node.textContent = body;
  note.className = 'small muted';
  note.textContent = 'Отправляется…';
  node.append(note);
  const item = { node, body, settledAt: 0, known: new Set(s.rows.map(r => r.id)) };
  (s.pendingV94 ||= new Set()).add(item);
  const empty = s.host.querySelector(':scope > .empty');
  if (empty) empty.hidden = true;
  s.host.append(node);
  if (s.scroller) s.scroller.scrollTop = s.scroller.scrollHeight;
  return item;
}
function settlePendingV94(item) {
  if (!item) return;
  item.settledAt = performance.now();
  item.node.classList.add('sent-v94');
  item.node.lastElementChild.textContent = gimmiCore.clock(Date.now());
}
function dropPendingV94(s, item) {
  item.node.remove();
  s.pendingV94?.delete(item);
  const empty = s.host.querySelector(':scope > .empty');
  if (empty && !s.pendingV94?.size) empty.hidden = false;
}
// После перерисовки истории: если сообщение уже пришло с сервера (или отправлено до начала этой загрузки), временная копия убирается;
// остальные возвращаются в конец. Каждая строка истории закрывает только одну копию — два одинаковых текста подряд не теряются.
function restorePendingV94(s, started) {
  if (!s.pendingV94?.size) return;
  const claimed = (s.claimedV94 ||= new Set());
  let kept = false;
  for (const item of [...s.pendingV94]) {
    const row = s.rows.find(
      r =>
        r.sender_id === user.id &&
        !item.known.has(r.id) &&
        !claimed.has(r.id) &&
        String(r.body || '').trim() === item.body
    );
    if (row || (item.settledAt && item.settledAt < started)) {
      if (row) claimed.add(row.id);
      s.pendingV94.delete(item);
      item.node.remove(); // новых строк могло не быть — перерисовка её не снимет
      continue;
    }
    s.host.append(item.node);
    kept = true;
  }
  if (kept) {
    const empty = s.host.querySelector(':scope > .empty');
    if (empty) empty.hidden = true;
  }
}
function reloadChatAfterSendV94(kind, id) {
  const s = getChatStateV37(kind, id);
  if (!s) return;
  const run = () => {
    if (!validChatV37(s)) return;
    followChatAfterSendV37(kind, id);
    Promise.resolve(kind === 'direct' ? loadDirectMessagesV237(id) : loadMessages(id))
      .then(() => {
        if (kind === 'direct') dmRefreshBadgeV237();
      })
      .catch(() => {});
  };
  if (!s.busy) return run();
  if (s.reloadWaitV94) return;
  let tries = 0;
  s.reloadWaitV94 = setInterval(() => {
    if (!validChatV37(s) || ++tries > 100) {
      clearInterval(s.reloadWaitV94);
      s.reloadWaitV94 = null;
      return;
    }
    if (!s.busy) {
      clearInterval(s.reloadWaitV94);
      s.reloadWaitV94 = null;
      run();
    }
  }, 150);
}
/* Метка отправки: пока сервер не подтвердил, повтор того же текста — из чата или из листа предложения — идёт с прежней меткой,
   и второго сообщения не появится. Помним одну на переписку и не дольше десяти минут: позже тот же текст — новое сообщение. */
const sendMarksV164 = new Map();
gimmiChat.mark = (kind, id, body, more = '') => {
  const key = user.id + kind + id,
    text = JSON.stringify([body, more]);
  let mark = sendMarksV164.get(key);
  if (mark?.text !== text || Date.now() - mark.at > 6e5) sendMarksV164.set(key, (mark = { text, at: Date.now(), token: crypto.randomUUID() }));
  return { token: mark.token, done: () => sendMarksV164.delete(key) };
};
async function sendChatComfortV54(event, kind, id) {
  event.preventDefault();
  if (typeof hasVoiceDraftV55 === 'function' && hasVoiceDraftV55(event.target)) return sendVoiceV55(event, kind, id);
  if (!requireAuth()) return;
  const form = event.currentTarget?.matches?.('form') ? event.currentTarget : event.target,
    input = form.elements.body,
    draft = kind === 'direct' && chatDraftV30?.form === form ? chatDraftV30 : null,
    s = getChatStateV37(kind, id),
    body = input.value.trim(),
    stamp = accountStampV29(),
    actor = user.id;
  if (!s || (!body && !draft)) return toast('Напиши сообщение или выбери файл');
  if (body.length > 2000) return fieldErrorV54(input, 'До 2000 символов');
  if (body && !approveMessageText(body)) return;
  if (!startAction('chat54:' + kind + ':' + id)) return;
  if (draft) draft.sendKeyV54 ||= crypto.randomUUID();
  const mark = gimmiChat.mark(kind, id, body, [s.replyV54?.id, draft?.sendKeyV54].filter(Boolean).join());
  const controls = [...form.querySelectorAll('input,textarea,button')].map(el => [el, el.disabled]),
    reply = s.replyV54,
    feedback = beginSubmitV52(form, 'Отправляем…');
  controls.forEach(([el]) => (el.disabled = true));
  let sent = false;
  // Гимми 94: текст появляется в переписке сразу, поле освобождается; при ошибке текст возвращается в поле.
  const raw = input.value,
    pending = !draft && body ? pendingBubbleV94(s, body) : null;
  if (pending) {
    input.value = '';
    growChatTextV54(input);
  }
  try {
    const payload = { kind, context_id: id, body, reply_id: reply?.id || null, token: mark.token };
    if (draft) {
      draft.sending = true;
      if (!draft.uploadAttempted && !draft.checkedV561) {
        /* п. 561: по первым байтам — «не PDF, значит не отправлять» */
        const bad = await (await gimmiCore.lazy('files-v164.js', () => window.gimmiFiles)).check(draft.file, draft.ext);
        if (!accountCurrentV29(stamp) || draft.cancelled || !form.isConnected) return;
        if (bad) throw Error(bad);
        draft.checkedV561 = true;
      }
      if (draft.mime?.startsWith('image/') && !draft.uploadAttempted && !draft.sanitized) {
        const clean = await window.gimiSafeImageV115(draft.file);
        if (!accountCurrentV29(stamp) || draft.cancelled || !form.isConnected) return;
        if (clean === draft.file || clean.type !== draft.mime)
          throw Error('Не удалось проверить фото. Выбери JPG или PNG.');
        draft.file = clean;
        draft.sanitized = true;
      }
      draft.path ||= actor + '/' + id + '/' + crypto.randomUUID() + '.' + draft.ext;
      if (!draft.uploaded) {
        if (draft.uploadAttempted) {
          const probe = await db.storage.from('hochu-chat-files-v30').createSignedUrl(draft.path, 30);
          if (!probe.error) {
            draft.uploaded = true;
            showUploadProgressV54(form, draft.file.name, draft.file.size, draft.file.size, 'done');
          }
        }
        if (!draft.uploaded) {
          draft.uploadAttempted = true;
          const result = await uploadFileV54('hochu-chat-files-v30', draft.path, draft.file, form, draft.mime);
          if (result.error) throw result.error;
          draft.uploaded = true;
        }
      }
      /* SEC-003: сервер сверяет содержимое. Отказал — файл уже стёрт, следующая попытка начнёт с нового имени. */
      draft.verified ||= await (await gimmiCore.lazy('files-v164.js', () => window.gimmiFiles)).verify('hochu-chat-files-v30', draft.path).catch(e => {
        Object.assign(draft, { path: null, uploaded: false, uploadAttempted: false });
        throw e;
      });
      if (!accountCurrentV29(stamp) || !form.isConnected || draft.cancelled) return;
      Object.assign(payload, { path: draft.path, name: draft.name });
    }
    await comfortRpcV54('send', payload);
    sent = true;
    mark.done();
    window.gimmiDrafts?.clear(form);
    if (!accountCurrentV29(stamp) || !form.isConnected || !validChatV37(s)) return;
    input.value = '';
    growChatTextV54(input);
    s.replyV54 = null;
    showReplyDraftV54(s, form);
    form.querySelector('[data-upload-progress-v54]')?.remove();
    if (draft) {
      clearChatPreviewV54(draft);
      draft.path = null;
      chatDraftV30 = null;
      form.elements.attachment.value = '';
      form.querySelector('[data-chat-file-label]').textContent = 'Фото или файл до 10 МБ';
      form.querySelector('[data-chat-file-remove]').hidden = true;
    }
    settlePendingV94(pending);
    reloadChatAfterSendV94(kind, id);
    gimmiCore.hooks.run('seller:answered', {});
  } catch (e) {
    if (pending) {
      dropPendingV94(s, pending);
      if (form.isConnected && !input.value) {
        input.value = raw;
        growChatTextV54(input);
      }
    }
    if (accountCurrentV29(stamp) && form.isConnected)
      failSubmitV52(form, e.message || 'Не удалось отправить сообщение');
  } finally {
    if (draft) {
      draft.sending = false;
      if (!sent && (draft.cancelled || !form.isConnected) && draft.path && accountCurrentV29(stamp))
        void db.storage
          .from('hochu-chat-files-v30')
          .remove([draft.path])
          .catch(() => {});
    }
    endSubmitV52(feedback, !sent);
    controls.forEach(([el, disabled]) => {
      if (el.isConnected) el.disabled = disabled;
    });
    endAction('chat54:' + kind + ':' + id);
  }
}
function viewportComfortV54() {
  const viewport = window.visualViewport,
    height = viewport?.height || window.innerHeight,
    top = viewport?.offsetTop || 0;
  // 164.3.64 (аудит, п. 064): размер видимой области нужен, только пока открыта клавиатура — курсор в текстовом поле
  // (ux-v87 в остальное время всё равно снимает эти переменные). Любая запись в стиль <html> пересчитывает стили всей
  // страницы (~1000 элементов, до 100 мс на слабом телефоне), поэтому без клавиатуры не пишем и не снимаем ничего,
  // и окно с полем проверяем, только когда фокус на самом поле, а не на окне.
  const field = document.activeElement,
    rootStyle = document.documentElement.style;
  const typing =
    !!field &&
    (field.matches?.('textarea,[contenteditable="true"]') ||
      (field.matches?.('input') && !/^(checkbox|radio|file|range|button|submit|reset|color|image)$/.test(field.type || '')));
  if (typing) {
    if (rootStyle.getPropertyValue('--viewport-height-v54') !== height + 'px') rootStyle.setProperty('--viewport-height-v54', height + 'px');
    if (rootStyle.getPropertyValue('--viewport-top-v54') !== top + 'px') rootStyle.setProperty('--viewport-top-v54', top + 'px');
  }
  // Текстовое поле поправляем даже без :focus-visible (WebKit при программном фокусе).
  // Галочки и списки не двигаем между нажатием и отпусканием указателя.
  const box = typing || field?.matches?.('input:focus-visible,select:focus-visible,[contenteditable]') ? field.closest('.mobile-filter-content,#modal:not(.chat-modal)') : null;
  if (box) {
    const r = field.getBoundingClientRect(),
      m = box.getBoundingClientRect(),
      floor = Math.min(m.bottom, top + height);
    // WebKit может вернуть прежний hit-test после уменьшения visualViewport.
    // Высоту закреплённого мастера берём из геометрии, остальные полосы — по нижнему краю.
    const wizard = box.querySelector('.wizard-actions-v59')?.getBoundingClientRect();
    let bar = wizard?.height && wizard.bottom > floor - 68 && wizard.top < floor ? floor - wizard.top : 0;
    for (const dy of [12, 40, 68])
      for (let e = document.elementFromPoint(r.left + r.width / 2, floor - dy); e && e !== box && box.contains(e) && !e.contains(field); e = e.parentElement) {
        const look = getComputedStyle(e);
        if (look.position !== 'sticky' || look.bottom === 'auto') continue;
        bar = Math.max(bar, floor - e.getBoundingClientRect().top);
        break;
      }
    const start = Math.max(m.top, top) + 24,
      end = floor - Math.max(24, bar + 12);
    let a = r.top,
      b = r.bottom;
    if (b - a > end - start && field.matches('textarea')) {
      // Длинное поле целиком не помещается — держим на виду строку с курсором (оценка по числу строк до курсора).
      const look = getComputedStyle(field),
        line = parseFloat(look.lineHeight) || 22,
        perLine = Math.max(8, field.clientWidth / (parseFloat(look.fontSize) * 0.55));
      const lines = field.value.slice(0, field.selectionStart).split('\n').reduce((n, l) => n + 1 + Math.floor(l.length / perLine), 0);
      b = Math.min(r.bottom, r.top + parseFloat(look.paddingTop) + lines * line - field.scrollTop + 8);
      a = Math.max(r.top, b - line - 16);
    }
    if (b - a <= end - start) box.scrollTop += Math.min(0, a - start) + Math.max(0, b - end);
  }
  const state = currentVisibleChatV54();
  // 164.3.65: если фокус внутри самой переписки (форма жалобы под сообщением), к последнему сообщению не прокручиваем:
  // список сдвигался между касанием и отпусканием пальца, и нажатие на причину жалобы не срабатывало.
  if (state?.followBottom && !state.host.contains(field)) positionChatV37(state, null, true);
}
window.visualViewport?.addEventListener('resize', viewportComfortV54);
window.visualViewport?.addEventListener('scroll', viewportComfortV54);
window.addEventListener('resize', viewportComfortV54);
document.addEventListener('input', e => {
  growChatTextV54(e.target);
  // п. 437: в длинном поле новая строка не уходит под кнопку внизу окна
  if (e.target.matches?.('#modal:not(.chat-modal) textarea')) requestAnimationFrame(viewportComfortV54);
});
document.addEventListener('focusin', e => {
  growChatTextV54(e.target);
  if (e.target.matches('input,textarea,select,[contenteditable]')) viewportComfortV54();
});
document.addEventListener('keydown', e => {
  if (e.target.matches?.('textarea[name=body]') && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    if (!e.target.disabled) e.target.form.requestSubmit();
  }
});

function currentVisibleChatV54() {
  if (
    !document.getElementById('overlay')?.classList.contains('show') ||
    !document.getElementById('modal')?.classList.contains('chat-modal')
  )
    return null;
  const direct = document.getElementById('directMessagesV237'),
    offer = document.getElementById('chatMessages');
  return direct
    ? getChatStateV37('direct', direct.dataset.chatId)
    : offer
      ? getChatStateV37('offer', offer.dataset.offerId)
      : null;
}
