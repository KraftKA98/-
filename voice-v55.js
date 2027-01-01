let voiceDraftV55 = null;
function voiceFormatV55(ms) {
  const n = Math.max(0, Math.round(Number(ms) / 1000));
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}
function recordingFormatV55() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return null;
  for (const type of ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'])
    if (MediaRecorder.isTypeSupported(type)) {
      const mime = type.split(';')[0];
      return { type, mime, ext: mime === 'audio/mp4' ? 'm4a' : mime === 'audio/ogg' ? 'ogg' : 'webm' };
    }
  return null;
}
function prepareVoiceButtonV55() {
  const s = currentVisibleChatV54(),
    form = $('modal')?.querySelector('.chat-composer');
  if (!s || !form || form.querySelector('[data-voice-start-v55]')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mini-link voice-start-v55';
  button.dataset.voiceStartV55 = '';
  button.textContent = '🎤';
  button.setAttribute('aria-label', 'Записать голосовое сообщение');
  button.title = 'Записать голосовое сообщение';
  const supported = !!recordingFormatV55() && !!navigator.mediaDevices?.getUserMedia;
  if (!supported) {
    button.disabled = true;
    button.title = 'Запись голоса недоступна в этом браузере. Текстовые сообщения работают.';
  } else {
    button.onclick = () => startVoiceV55(s.kind, s.id, form);
    /* Новый аудит, п. 434: удержание — файл по требованию; без него работает короткое нажатие. */
    gimmiCore.lazy('motion-v164.js', () => window.gimmiMotion).then(() => gimmiCore.lazy('voice-hold-v164.js', () => window.gimmiVoiceHold))
      .then(m => m.bind(button, s.kind, s.id, form), e => gimmiCore.report('voice-hold', 'voice-v55', e));
  }
  form.append(button);
}
function voicePanelV55(d) {
  if (d.held) return d.held(d); // запись удержанием показывает себя сама (voice-hold-v164.js)
  if (!d.form.isConnected) return;
  let host = d.form.querySelector('[data-voice-panel-v55]');
  if (!host) {
    host = document.createElement('section');
    host.dataset.voicePanelV55 = '';
    host.className = 'voice-panel-v55';
    d.form.prepend(host);
  }
  host.replaceChildren();
  const label = document.createElement('span');
  label.setAttribute('role', 'status');
  label.textContent =
    d.phase === 'recording'
      ? '● Идёт запись · ' + voiceFormatV55(performance.now() - d.started)
      : d.phase === 'permission'
        ? 'Разреши доступ к микрофону…'
        : 'Голосовое · ' + voiceFormatV55(d.duration) + ' · прослушай перед отправкой';
  host.append(label);
  if (d.phase === 'recording') {
    const stop = document.createElement('button');
    stop.type = 'button';
    stop.className = 'btn ghost';
    stop.textContent = 'Остановить';
    stop.onclick = () => stopVoiceV55(d);
    host.append(stop);
  }
  if (d.url) {
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.src = d.url;
    audio.preload = 'metadata';
    audio.setAttribute('aria-label', 'Прослушать запись перед отправкой');
    host.append(audio);
  }
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'mini-link';
  remove.textContent = d.busy ? 'Отправляем…' : 'Удалить запись';
  remove.disabled = !!d.busy;
  remove.onclick = () => cleanupVoiceV55();
  host.append(remove);
}
async function startVoiceV55(kind, id, form, held) {
  if (voiceDraftV55) return toast('Сначала отправь или удали текущую запись');
  if (chatDraftV30?.form === form) return toast('Убери выбранный файл перед записью голоса');
  const format = recordingFormatV55();
  if (!format || !navigator.mediaDevices?.getUserMedia) return toast('Запись голоса недоступна');
  const d = (voiceDraftV55 = {
    kind,
    id,
    form,
    stamp: accountStampV29(),
    phase: 'permission',
    format,
    chunks: [],
    busy: false,
    cancelled: false,
    held
  });
  voicePanelV55(d);
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (voiceDraftV55 !== d || !accountCurrentV29(d.stamp) || !form.isConnected) {
      stream.getTracks().forEach(t => t.stop());
      return;
    }
    d.stream = stream;
    d.recorder = new MediaRecorder(stream, { mimeType: format.type });
    d.started = performance.now();
    d.phase = 'recording';
    d.recorder.ondataavailable = e => {
      if (e.data.size) d.chunks.push(e.data);
    };
    d.recorder.onerror = () => {
      if (voiceDraftV55 === d) {
        toast('Не удалось записать звук');
        cleanupVoiceV55();
      }
    };
    d.recorder.onstop = () => finishVoiceRecordingV55(d);
    d.recorder.start();
    d.timer = setTimeout(() => stopVoiceV55(d), 180000);
    d.clock = setInterval(() => {
      if (voiceDraftV55 === d && d.phase === 'recording') {
        const label = form.querySelector('[data-voice-panel-v55] [role=status]');
        if (label) label.textContent = '● Идёт запись · ' + voiceFormatV55(performance.now() - d.started);
      }
    }, 1000);
    voicePanelV55(d);
  } catch {
    if (voiceDraftV55 === d) {
      cleanupVoiceV55();
      toast('Микрофон недоступен. Проверь разрешение браузера на запись звука.');
    }
  }
}
function stopVoiceV55(d = voiceDraftV55) {
  if (!d || d.phase !== 'recording') return;
  d.phase = 'stopping';
  clearTimeout(d.timer);
  clearInterval(d.clock);
  if (d.recorder.state !== 'inactive') d.recorder.stop();
  d.stream?.getTracks().forEach(t => t.stop());
}
function finishVoiceRecordingV55(d) {
  clearTimeout(d.timer);
  clearInterval(d.clock);
  d.stream?.getTracks().forEach(t => t.stop());
  if (voiceDraftV55 !== d || d.cancelled || !accountCurrentV29(d.stamp)) return;
  const elapsed = Math.round(performance.now() - d.started),
    blob = new Blob(d.chunks, { type: d.format.mime });
  if (!blob.size || blob.size > 10485760 || elapsed > 181000 || elapsed < 200) {
    cleanupVoiceV55();
    return toast('Нужна запись от короткой фразы до трёх минут, не больше 10 МБ');
  }
  d.duration = Math.min(180000, elapsed);
  d.file = new File([blob], 'voice.' + d.format.ext, { type: d.format.mime });
  d.url = URL.createObjectURL(d.file);
  d.phase = 'ready';
  d.form.elements.body.required = false;
  voicePanelV55(d);
}
function hasVoiceDraftV55(form) {
  return !!voiceDraftV55 && voiceDraftV55.form === form;
}
function cleanupVoiceV55() {
  const d = voiceDraftV55;
  if (!d) return;
  voiceDraftV55 = null;
  d.cancelled = true;
  clearTimeout(d.timer);
  clearInterval(d.clock);
  if (d.recorder?.state === 'recording') d.recorder.stop();
  d.stream?.getTracks().forEach(t => t.stop());
  if (d.url) URL.revokeObjectURL(d.url);
  d.form?.querySelector('[data-voice-panel-v55]')?.remove();
  if (d.form?.isConnected && d.kind === 'offer') d.form.elements.body.required = true;
  if (d.path && !d.sent && !d.busy && accountCurrentV29(d.stamp))
    void db.storage
      .from('hochu-voice-v55')
      .remove([d.path])
      .catch(() => {});
}
async function sendVoiceV55(e, kind, id) {
  e.preventDefault();
  const d = voiceDraftV55,
    form = e.target;
  if (!d || d.form !== form || d.kind !== kind || d.id !== id) return;
  if (d.phase !== 'ready') return toast('Сначала останови запись и прослушай её');
  if (d.busy || !requireAuth() || !startAction('voice:' + kind + ':' + id)) return;
  const s = getChatStateV37(kind, id),
    body = form.elements.body.value.trim(),
    stamp = d.stamp;
  if (!s) {
    endAction('voice:' + kind + ':' + id);
    return;
  }
  if (body.length > 2000) {
    endAction('voice:' + kind + ':' + id);
    return fieldErrorV54(form.elements.body, 'До 2000 символов');
  }
  if (body && !approveMessageText(body)) {
    endAction('voice:' + kind + ':' + id);
    return;
  }
  const signature = JSON.stringify([body, s.replyV54?.id]);
  if (d.signature !== signature) {
    d.signature = signature;
    d.token = crypto.randomUUID();
  }
  d.busy = true;
  const controls = [...form.querySelectorAll('input,textarea,button')].map(c => [c, c.disabled]);
  const feedback = beginSubmitV52(form, 'Отправляем голосовое…');
  controls.forEach(([c]) => (c.disabled = true));
  voicePanelV55(d);
  try {
    d.path ||= user.id + '/' + kind + '/' + id + '/' + crypto.randomUUID() + '.' + d.format.ext;
    if (!d.uploaded) {
      if (d.attempted) {
        const probe = await db.storage.from('hochu-voice-v55').createSignedUrl(d.path, 30);
        if (!probe.error) d.uploaded = true;
      }
      if (!d.uploaded) {
        d.attempted = true;
        const result = await uploadFileV54('hochu-voice-v55', d.path, d.file, form, d.format.mime);
        if (result.error) throw result.error;
        d.uploaded = true;
      }
    }
    /* SEC-003: сервер сверяет, что это запись звука */
    await (await gimmiCore.lazy('files-v164.js', () => window.gimmiFiles)).verify('hochu-voice-v55', d.path).catch(e => {
      Object.assign(d, { path: null, uploaded: false, attempted: false });
      throw e;
    });
    if (d.cancelled || voiceDraftV55 !== d || !accountCurrentV29(stamp) || !form.isConnected) return;
    await tradeRpcV55('voice_send', {
      kind,
      context_id: id,
      path: d.path,
      duration_ms: d.duration,
      token: d.token,
      reply_id: s.replyV54?.id || null,
      body
    });
    d.sent = true;
    if (!accountCurrentV29(stamp) || !form.isConnected || voiceDraftV55 !== d) return;
    form.elements.body.value = '';
    s.replyV54 = null;
    showReplyDraftV54(s, form);
    cleanupVoiceV55();
    form.querySelector('[data-upload-progress-v54]')?.remove();
    reloadChatAfterSendV94(kind, id);
  } catch (error) {
    if (accountCurrentV29(stamp) && form.isConnected)
      failSubmitV52(form, error.message || 'Не удалось отправить запись');
  } finally {
    d.busy = false;
    endSubmitV52(feedback, !d.sent);
    controls.forEach(([c, disabled]) => {
      if (c.isConnected) c.disabled = disabled;
    });
    if (voiceDraftV55 === d) voicePanelV55(d);
    if (d.cancelled && !d.sent && d.path && accountCurrentV29(stamp))
      void db.storage
        .from('hochu-voice-v55')
        .remove([d.path])
        .catch(() => {});
    endAction('voice:' + kind + ':' + id);
  }
}
function voiceSlotV55(m) {
  return `<div data-voice-message-v55="${m.id}"></div>`;
}
async function loadVoiceMessagesV55(s) {
  if (!validChatV37(s)) return;
  const signature = s.rows.map(m => m.id).join(',');
  if (s.voiceSignatureV55 === signature && Date.now() - (s.voiceAtV55 || 0) < 30000) return;
  s.voiceSignatureV55 = signature;
  s.voiceAtV55 = Date.now();
  const seq = (s.voiceSeqV55 = (s.voiceSeqV55 || 0) + 1);
  try {
    // Текст голосового в личном чате — файл по требованию (аудит 164.3.136, DEV-005): нужен, только когда голосовое есть.
    if (s.kind === 'direct' && s.host.querySelector('[data-voice-message-v55]'))
      await gimmiCore.lazy('transcript-local-v135.js').catch(e => gimmiCore.report('transcript', 'voice-v55', e));
    if (!validChatV37(s) || s.voiceSeqV55 !== seq) return;
    const rows = [];
    for (let i = 0; i < Math.max(1, s.rows.length); i += 200) {
      const data = await tradeRpcV55('voice_meta', {
        kind: s.kind,
        context_id: s.id,
        ids: s.rows.slice(i, i + 200).map(m => m.id)
      });
      if (!validChatV37(s) || s.voiceSeqV55 !== seq) return;
      rows.push(...data);
    }
    const cells = new Map(
      [...s.host.querySelectorAll('[data-voice-message-v55]')].map(el => [el.dataset.voiceMessageV55, el])
    );
    for (const row of rows) {
      const cell = cells.get(row.message_id);
      if (!cell) continue;
      if (cell.querySelector(':scope > audio')) continue;
      cell.innerHTML = `<button class="btn ghost" type="button">▶ Загрузить запись · ${voiceFormatV55(row.duration_ms)}</button><span class="small muted">${Math.ceil(row.size / 1024)} КБ</span>`;
      cell.querySelector('button').onclick = () => playVoiceMessageV55(row, cell, s);
    }
  } catch {
    if (validChatV37(s)) s.voiceAtV55 = 0;
  }
}
async function playVoiceMessageV55(row, cell, s) {
  const button = cell.querySelector('button');
  button.disabled = true;
  try {
    const { data, error } = await db.storage.from('hochu-voice-v55').createSignedUrl(row.path, 120);
    if (error) throw error;
    if (!validChatV37(s) || !cell.isConnected) return;
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.preload = 'metadata';
    audio.src = data.signedUrl;
    audio.setAttribute('aria-label', 'Голосовое сообщение ' + voiceFormatV55(row.duration_ms));
    audio.onerror = () => voicePlaybackErrorV55(row, cell, s);
    cell.replaceChildren(audio);
  } catch {
    if (cell.isConnected) button.textContent = 'Повторить загрузку записи';
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

function voicePlaybackErrorV55(row, cell, s) {
  if (!validChatV37(s) || !cell.isConnected) return;
  cell.innerHTML =
    '<p class="small">Не удалось воспроизвести запись в браузере.</p><button class="mini-link" type="button">Скачать запись</button>';
  cell.querySelector('button').onclick = async () => {
    try {
      const { data, error } = await db.storage
        .from('hochu-voice-v55')
        .createSignedUrl(row.path, 120, { download: 'voice.' + row.path.split('.').pop() });
      if (error) throw error;
      if (!validChatV37(s)) return;
      const a = document.createElement('a');
      a.href = data.signedUrl;
      a.target = '_blank';
      a.rel = 'noopener';
      a.click();
    } catch {
      if (validChatV37(s)) toast('Не удалось загрузить запись. Обнови переписку.');
    }
  };
}
