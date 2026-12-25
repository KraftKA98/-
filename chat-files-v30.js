const chatFileTypesV30 = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
  txt: 'text/plain',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};
let chatDraftV30 = null;
function chatFilePickerV30() {
  return `<div class="dm-attachment-row"><label><span aria-hidden="true">📎</span><span class="chat-sr-v137">Прикрепить фото или файл до 10 МБ</span><input type="file" name="attachment" accept=".jpg,.jpeg,.png,.webp,.pdf,.txt,.docx,.xlsx" data-on-change="chooseChatFileV30(this)"></label><span data-chat-file-label>Фото или файл до 10 МБ</span><button type="button" class="mini-link" data-chat-file-remove hidden data-on-click="removeChatFileV30(this.form)">Убрать</button></div>`;
}
function validateChatFileV30(file) {
  const ext = file.name.split('.').pop().toLowerCase(),
    mime = chatFileTypesV30[ext];
  if (!mime || !file.size || file.size > 10485760)
    throw Error('Допустимы JPG, PNG, WebP, PDF, TXT, DOCX и XLSX до 10 МБ.');
  return {
    ext: ext === 'jpeg' ? 'jpg' : ext,
    mime,
    name: file.name.replace(/[\x00-\x1f\x7f/\\]/g, '_').slice(0, 120) || 'Файл'
  };
}
function chooseChatFileV30(input) {
  if (typeof hasVoiceDraftV55 === 'function' && hasVoiceDraftV55(input.form)) {
    input.value = '';
    return toast('Сначала отправь или удали голосовую запись');
  }
  try {
    const file = input.files[0];
    if (!file) return;
    const meta = validateChatFileV30(file);
    discardChatDraftV30();
    chatDraftV30 = { form: input.form, file, ...meta, stamp: accountStampV29(), path: null, sending: false };
    input.form.querySelector('[data-chat-file-label]').textContent =
      meta.name + ' · ' + Math.ceil(file.size / 1024) + ' КБ';
    input.form.querySelector('[data-chat-file-remove]').hidden = false;
    if (typeof showChatPreviewV54 === 'function') showChatPreviewV54(chatDraftV30);
  } catch (e) {
    input.value = '';
    if (typeof fieldErrorV54 === 'function') fieldErrorV54(input, e.message);
    toast(e.message);
  }
}
function removeChatFileV30(form) {
  if (chatDraftV30?.sending) return;
  discardChatDraftV30();
  if (form?.isConnected) {
    form.elements.attachment.value = '';
    form.querySelector('[data-chat-file-label]').textContent = 'Фото или файл до 10 МБ';
    form.querySelector('[data-chat-file-remove]').hidden = true;
  }
}
function discardChatDraftV30() {
  const draft = chatDraftV30;
  if (typeof clearChatPreviewV54 === 'function') clearChatPreviewV54(draft);
  if (!draft) return;
  if (draft.sending) {
    draft.cancelled = true;
    chatDraftV30 = null;
    return;
  }
  chatDraftV30 = null;
  if (draft.path && accountCurrentV29(draft.stamp))
    db.storage
      .from('hochu-chat-files-v30')
      .remove([draft.path])
      .catch(() => {});
}
async function sendChatWithFileV30(event, id) {
  if (typeof sendChatComfortV54 === 'function') return sendChatComfortV54(event, 'direct', id);
  event.preventDefault();
  if (!requireAuth()) return;
  const form = event.currentTarget,
    input = form.elements.body,
    draft = chatDraftV30?.form === form ? chatDraftV30 : null,
    body = input.value.trim(),
    stamp = accountStampV29();
  if (!body && !draft) return toast('Напиши сообщение или выбери файл');
  if (body.length > 2000) return toast('До 2000 символов');
  if (body && !approveMessageText(body)) return;
  if (!startAction('dm:send:' + id)) return;
  const controls = [...form.querySelectorAll('input,button')];
  controls.forEach(c => (c.disabled = true));
  let sent = false;
  try {
    if (draft) {
      draft.sending = true;
      if (!draft.path) draft.path = user.id + '/' + id + '/' + crypto.randomUUID() + '.' + draft.ext;
      if (!draft.uploaded) {
        if (draft.uploadAttempted) {
          const probe = await db.storage.from('hochu-chat-files-v30').createSignedUrl(draft.path, 30);
          if (!probe.error) draft.uploaded = true;
        }
        if (!draft.uploaded) {
          draft.uploadAttempted = true;
          const { error } = await db.storage
            .from('hochu-chat-files-v30')
            .upload(draft.path, draft.file, { contentType: draft.mime, upsert: false });
          if (error) throw error;
          draft.uploaded = true;
        }
      }
      if (!accountCurrentV29(stamp) || !form.isConnected || draft.cancelled) return;
      await serviceRpcV30('file_send', { chat_id: id, path: draft.path, name: draft.name, body });
    } else {
      const { error } = await db.rpc('hochu_direct_send_v237', { p_chat: id, p_body: body });
      if (error) throw error;
    }
    sent = true;
    if (!accountCurrentV29(stamp) || !form.isConnected) return;
    input.value = '';
    if (draft) {
      draft.path = null;
      chatDraftV30 = null;
      form.elements.attachment.value = '';
      form.querySelector('[data-chat-file-label]').textContent = 'Фото или файл до 10 МБ';
      form.querySelector('[data-chat-file-remove]').hidden = true;
    }
    if (typeof followChatAfterSendV37 === 'function') followChatAfterSendV37('direct', id);
    await loadDirectMessagesV237(id);
    dmRefreshBadgeV237();
  } catch (e) {
    if (accountCurrentV29(stamp) && form.isConnected)
      toast('Не удалось отправить: ' + workspaceError(e) + (draft ? ' Вложение сохранено для повторной попытки.' : ''));
  } finally {
    if (draft) {
      draft.sending = false;
      if (!sent && (draft.cancelled || !form.isConnected) && draft.path && accountCurrentV29(stamp))
        db.storage
          .from('hochu-chat-files-v30')
          .remove([draft.path])
          .catch(() => {});
    }
    controls.forEach(c => {
      if (c.isConnected) c.disabled = false;
    });
    endAction('dm:send:' + id);
  }
}
async function loadChatFilesV30(chat, host, messages, stamp) {
  const ids = messages.map(m => m.id);
  if (!ids.length) return;
  try {
    const files = [];
    for (let i = 0; i < ids.length; i += 250) {
      const rows = await serviceRpcV30('chat_files', { chat_id: chat, message_ids: ids.slice(i, i + 250) });
      if (!accountCurrentV29(stamp) || !host.isConnected) return;
      files.push(...(rows || []));
      if (typeof cacheChatFilesV37 === 'function') cacheChatFilesV37(chat, host, rows || [], stamp);
    }
    for (const f of files) {
      const cell = [...host.querySelectorAll('[data-dm-files]')].find(el => el.dataset.dmFiles === f.message_id);
      if (!cell) continue;
      cell.innerHTML = `<div class="dm-file"><b>📎 ${esc(f.name)}</b><p class="small muted">${{ pdf: 'Документ PDF', docx: 'Документ Word', xlsx: 'Таблица Excel', txt: 'Текст', jpg: 'Фото JPEG', png: 'Картинка PNG', webp: 'Картинка WebP' }[String(f.path).split('.').pop()] || 'Файл'} · ${Math.ceil(Number(f.size) / 1024)} КБ</p>${f.mime.startsWith('image/') ? '<div data-dm-preview></div>' : ''}<button class="btn ghost" data-dm-download>Скачать файл</button><p class="dm-file-note">${/zip|officedocument/.test(f.mime) ? 'Архивы и офисные файлы могут содержать вирусы и макросы. Открывай только от того, кому доверяешь, и не включай макросы.' : 'Файл пользователя. Автоматическая проверка на вирусы не выполнялась.'}</p></div>`;
      cell.querySelector('[data-dm-download]').onclick = () => downloadChatFileV30(f, stamp);
      if (f.mime.startsWith('image/')) {
        const target = cell.querySelector('[data-dm-preview]');
        db.storage
          .from('hochu-chat-files-v30')
          .createSignedUrl(f.path, 300)
          .then(({ data, error }) => {
            if (error || !accountCurrentV29(stamp) || !target.isConnected) return;
            const img = document.createElement('img');
            img.src = data.signedUrl;
            img.alt = f.name;
            img.loading = 'lazy';
            target.append(img);
          })
          .catch(() => {});
      }
    }
    host.dataset.filesReady = '1';
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected) host.dataset.filesReady = '0';
  }
}
async function downloadChatFileV30(file, stamp) {
  if (!accountCurrentV29(stamp)) return;
  try {
    const { data, error } = await db.storage
      .from('hochu-chat-files-v30')
      .createSignedUrl(file.path, 60, { download: file.name });
    if (!accountCurrentV29(stamp)) return;
    if (error) throw error;
    const a = document.createElement('a');
    a.href = data.signedUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.download = file.name;
    document.body.append(a);
    a.click();
    a.remove();
  } catch (e) {
    if (accountCurrentV29(stamp)) toast('Файл недоступен. Обнови переписку.');
  }
}
async function cleanUnsentFilesV30(button) {
  return workspaceBusy(button, async () => {
    const stamp = accountStampV29(),
      rows = await serviceRpcV30('file_orphans');
    if (!accountCurrentV29(stamp)) return;
    const paths = (rows || []).filter(p => p !== chatDraftV30?.path);
    if (!paths.length) return toast('Неотправленных файлов нет');
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await db.storage.from('hochu-chat-files-v30').remove(paths.slice(i, i + 100));
      if (!accountCurrentV29(stamp)) return;
      if (error) throw error;
    }
    toast('Неотправленные файлы удалены');
  });
}
