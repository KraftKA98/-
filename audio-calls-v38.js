// Audio stays in WebRTC. The authenticated RPC carries temporary signalling only.
let callV38 = null,
  callPollBusyV38 = false,
  callPollAtV38 = 0,
  callViewerV38 = null,
  callSoundV38 = null;
const callTokenV38 = crypto.randomUUID();
const callStatesV38 = {
  ringing: 'Вызываем…',
  accepted: 'Соединяем…',
  ended: 'Звонок завершён',
  declined: 'Вызов отклонён',
  missed: 'Нет ответа',
  failed: 'Не удалось соединиться'
};
function callButtonV38(kind, id) {
  return `<button type="button" class="call-button-v38" aria-label="Позвонить через интернет" title="Аудиозвонок" onclick="startCallV38('${kind}','${id}')">☎</button>`;
}
function callToolsV38(kind, id) {
  return `<button type="button" class="btn ghost block" onclick="openCallHistoryV38('${kind}','${id}')">${uiIcon('phone')}История звонков</button><button type="button" class="btn ghost block" onclick="openCallPreferencesV38()">Настройки звонков</button><button type="button" class="btn ghost block" onclick="openPhoneSettingsV39()">Телефон и видимость номера</button>`;
}
async function callRpcV38(action, data = {}) {
  const { data: result, error } = await db.rpc('hochu_calls_v38', {
    p_action: action,
    p_data: { ...data, token: callTokenV38 }
  });
  if (error) throw error;
  return result;
}
function validCallV38(s) {
  return !!s && callV38 === s && !s.disposed && accountCurrentV29(s.stamp);
}
function callHostV38() {
  let h = $('callPanelV38');
  if (!h) {
    h = document.createElement('aside');
    h.id = 'callPanelV38';
    h.setAttribute('aria-label', 'Аудиозвонок');
    document.body.append(h);
  }
  return h;
}
function showCallV38(s) {
  if (!validCallV38(s)) return;
  const h = callHostV38();
  h.hidden = false;
  const incoming = s.row.incoming && s.row.state === 'ringing',
    connected = s.pc?.connectionState === 'connected';
  h.innerHTML = `<div class="call-heading-v38"><b>☎ ${esc(s.row.peer_name || 'Аудиозвонок')}</b><span id="callStatusV38" role="status">${incoming ? 'Входящий аудиозвонок' : connected ? 'Разговор' : callStatesV38[s.row.state] || 'Подготовка звонка…'}</span></div><p class="small muted">${incoming ? 'Собеседник сможет слышать тебя после принятия вызова.' : 'Номер телефона не передаётся. Запись разговора не ведётся.'}</p><div class="call-actions-v38">${incoming ? '<button class="btn" onclick="acceptCallV38()">Принять</button><button class="btn warn" onclick="finishCallV38(\'decline\')">Отклонить</button>' : `<button class="btn ghost" id="callMuteV38" aria-pressed="${!!s.muted}" onclick="muteCallV38()">${s.muted ? 'Включить микрофон' : 'Выключить микрофон'}</button><button class="btn warn" onclick="finishCallV38('end')">Завершить</button>`}<button class="btn ghost" id="callPlayV38" ${s.needsPlay ? '' : 'hidden'} onclick="playCallV38()">Включить звук</button></div><p class="small" id="callHintV38" role="status"></p>`;
  if (s.busy) h.querySelectorAll('button:not(.btn.warn)').forEach(b => (b.disabled = true));
  updateCallTimerV38(s);
}
function updateCallTimerV38(s) {
  if (!validCallV38(s)) return;
  if (s.pc?.connectionState === 'connected' && s.connectedAt) {
    const elapsed = Math.floor((Date.now() - s.connectedAt) / 1000),
      h = $('callStatusV38');
    if (h) h.textContent = 'Разговор · ' + Math.floor(elapsed / 60) + ':' + String(elapsed % 60).padStart(2, '0');
  }
}
function stopCallMediaV38(s) {
  if (!s) return;
  s.disposed = true;
  clearInterval(s.ringTimer);
  clearTimeout(s.connectTimer);
  clearTimeout(s.disconnectTimer);
  s.pc?.close();
  s.stream?.getTracks().forEach(t => t.stop());
  if (s.audio) {
    s.audio.pause();
    s.audio.srcObject = null;
    s.audio.remove();
  }
  s.pc = null;
  s.stream = null;
}
function resetCallsV38() {
  const s = callV38;
  callV38 = null;
  stopCallMediaV38(s);
  $('callPanelV38')?.remove();
  callPollAtV38 = 0;
}
function callErrorV38(e) {
  if (e?.name === 'NotAllowedError') return 'Разреши доступ к микрофону в настройках браузера и попробуй снова.';
  if (e?.name === 'NotFoundError') return 'Микрофон не найден. Подключи его и повтори звонок.';
  if (e?.name === 'NotReadableError') return 'Микрофон занят другим приложением.';
  return workspaceError(e);
}
async function getCallMicV38(s) {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
    throw Error('Для звонков нужен современный браузер и HTTPS.');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
    video: false
  });
  if (!validCallV38(s)) {
    stream.getTracks().forEach(t => t.stop());
    throw Error('Звонок отменён');
  }
  s.stream = stream;
  return stream;
}
function callIceConfigV38() {
  // Only short-lived, restricted TURN credentials may be supplied by a deployment.
  const configured = window.HOCHU_CONFIG?.callIceServers;
  return {
    iceServers: Array.isArray(configured)
      ? configured
      : [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }],
    iceCandidatePoolSize: 0
  };
}
function makeCallPeerV38(s) {
  const pc = new RTCPeerConnection(s.iceConfig || callIceConfigV38());
  s.pc = pc;
  for (const track of s.stream.getTracks()) pc.addTrack(track, s.stream);
  const audio = document.createElement('audio');
  audio.autoplay = true;
  audio.setAttribute('playsinline', '');
  audio.hidden = true;
  document.body.append(audio);
  s.audio = audio;
  pc.ontrack = e => {
    if (!validCallV38(s)) return;
    audio.srcObject = e.streams[0] || new MediaStream([e.track]);
    playCallV38();
  };
  pc.onconnectionstatechange = () => {
    if (!validCallV38(s)) return;
    if (pc.connectionState === 'connected') {
      s.connectedAt ||= Date.now();
      clearTimeout(s.connectTimer);
      clearTimeout(s.disconnectTimer);
      showCallV38(s);
    } else if (pc.connectionState === 'failed') {
      failCallV38(s, 'Связь не установлена. Попробуй другую сеть или напиши в чат.');
    } else if (pc.connectionState === 'disconnected') {
      if ($('callHintV38')) $('callHintV38').textContent = 'Связь прервалась, пытаемся восстановить…';
      clearTimeout(s.disconnectTimer);
      s.disconnectTimer = setTimeout(() => {
        if (validCallV38(s) && pc.connectionState !== 'connected')
          failCallV38(s, 'Соединение потеряно. Повтори звонок.');
      }, 15000);
    }
  };
  return pc;
}
async function prepareCallIceV38(s) {
  if (Array.isArray(window.HOCHU_CONFIG?.callIceServers)) return;
  if (!db.functions?.invoke) return;
  const { data, error } = await db.functions.invoke('hochu-call-ice-v38', {
    body: { kind: s.row.kind, context_id: s.row.context_id }
  });
  if (error) throw Error('Не удалось подготовить соединение. Повтори звонок позже.');
  if (!validCallV38(s)) return;
  if (!Array.isArray(data?.iceServers)) throw Error('Сервер звонков вернул некорректные настройки.');
  s.iceConfig = { iceServers: data.iceServers };
}
async function localDescriptionV38(s, type) {
  const pc = s.pc;
  await pc.setLocalDescription(await (type === 'offer' ? pc.createOffer() : pc.createAnswer()));
  if (pc.iceGatheringState !== 'complete')
    await new Promise(resolve => {
      const done = () => {
          clearTimeout(timer);
          pc.removeEventListener('icegatheringstatechange', change);
          resolve();
        },
        change = () => {
          if (pc.iceGatheringState === 'complete') done();
        },
        timer = setTimeout(done, 10000);
      pc.addEventListener('icegatheringstatechange', change);
    });
  if (!validCallV38(s)) throw Error('Звонок отменён');
  return pc.localDescription.sdp;
}
async function startCallV38(kind, id) {
  if (!requireAuth()) return;
  if (callV38) {
    callHostV38().scrollIntoView({ block: 'nearest' });
    return toast('Сначала заверши текущий звонок');
  }
  callViewerV38 = accountStampV29();
  const s = {
    stamp: accountStampV29(),
    row: { id: crypto.randomUUID(), kind, context_id: id, state: 'preparing', incoming: false },
    busy: true
  };
  callV38 = s;
  showCallV38(s);
  let requested = false;
  try {
    await getCallMicV38(s);
    await prepareCallIceV38(s);
    if (!validCallV38(s)) return;
    makeCallPeerV38(s);
    const sdp = await localDescriptionV38(s, 'offer');
    requested = true;
    const row = await callRpcV38('start', { id: s.row.id, kind, context_id: id, sdp });
    if (!validCallV38(s)) {
      callRpcV38('end', { id: row.id }).catch(() => {});
      return;
    }
    s.row = row;
    s.busy = false;
    showCallV38(s);
    callPollAtV38 = 0;
  } catch (e) {
    if (requested) callRpcV38('end', { id: s.row.id }).catch(() => {});
    if (validCallV38(s)) {
      resetCallsV38();
      toast(callErrorV38(e));
    } else stopCallMediaV38(s);
  }
}
async function acceptCallV38() {
  const s = callV38;
  if (!s || s.busy || s.row.state !== 'ringing' || !s.row.incoming) return;
  s.busy = true;
  showCallV38(s);
  try {
    await getCallMicV38(s);
    const row = await callRpcV38('accept', { id: s.row.id });
    if (!validCallV38(s)) return;
    s.row = row;
    clearInterval(s.ringTimer);
    await prepareCallIceV38(s);
    if (!validCallV38(s)) return;
    const pc = makeCallPeerV38(s);
    await pc.setRemoteDescription({ type: 'offer', sdp: row.offer });
    const sdp = await localDescriptionV38(s, 'answer');
    s.row = await callRpcV38('answer', { id: s.row.id, sdp });
    if (!validCallV38(s)) return;
    s.busy = false;
    showCallV38(s);
    startConnectDeadlineV38(s);
    callPollAtV38 = 0;
  } catch (e) {
    if (validCallV38(s)) {
      await finishCallV38('fail');
      toast(callErrorV38(e));
    } else stopCallMediaV38(s);
  }
}
function startConnectDeadlineV38(s) {
  if (s.connectTimer) return;
  s.connectTimer = setTimeout(() => {
    if (validCallV38(s) && s.pc?.connectionState !== 'connected')
      failCallV38(s, 'Не удалось соединиться. Попробуй другую сеть.');
  }, 35000);
}
async function finishCallV38(action = 'end') {
  const s = callV38;
  if (!s) return;
  const id = s.row.id;
  resetCallsV38();
  if (s.row.state === 'preparing') return;
  try {
    await callRpcV38(action, { id });
  } catch {
    if (accountCurrentV29(s.stamp)) toast('Звонок закрыт на этом устройстве. Сервер завершит его по тайм-ауту.');
  }
}
function failCallV38(s, message) {
  if (!validCallV38(s)) return;
  finishCallV38('fail');
  toast(message);
}
function muteCallV38() {
  const s = callV38;
  if (!s?.stream) return;
  s.muted = !s.muted;
  s.stream.getAudioTracks().forEach(t => (t.enabled = !s.muted));
  const b = $('callMuteV38');
  if (b) {
    b.textContent = s.muted ? 'Включить микрофон' : 'Выключить микрофон';
    b.setAttribute('aria-pressed', String(s.muted));
  }
}
async function playCallV38() {
  const s = callV38;
  if (!s?.audio) return;
  try {
    await s.audio.play();
    s.needsPlay = false;
    if (validCallV38(s) && $('callPlayV38')) $('callPlayV38').hidden = true;
  } catch {
    s.needsPlay = true;
    if (validCallV38(s) && $('callPlayV38')) $('callPlayV38').hidden = false;
  }
}
function ringCallV38(s) {
  const pulse = () => {
    if (!validCallV38(s) || s.row.state !== 'ringing' || !s.row.incoming || callSoundV38?.state !== 'running') return;
    const oscillator = callSoundV38.createOscillator(),
      gain = callSoundV38.createGain();
    oscillator.frequency.value = 480;
    gain.gain.value = 0.06;
    oscillator.connect(gain);
    gain.connect(callSoundV38.destination);
    oscillator.start();
    oscillator.stop(callSoundV38.currentTime + 0.25);
  };
  pulse();
  s.ringTimer = setInterval(pulse, 2500);
}
async function pollCallsV38(force = false) {
  if (typeof user === 'undefined' || !user || typeof db === 'undefined' || !db) return;
  if (callViewerV38 !== accountStampV29()) {
    resetCallsV38();
    callViewerV38 = accountStampV29();
  }
  if (
    callPollBusyV38 ||
    (!force && Date.now() - callPollAtV38 < (callV38 ? 2000 : 8000)) ||
    (!callV38 && document.visibilityState !== 'visible')
  )
    return;
  callPollBusyV38 = true;
  callPollAtV38 = Date.now();
  const stamp = accountStampV29(),
    s = callV38;
  try {
    if (s) {
      if (s.busy) return;
      const row = await callRpcV38('sync', { id: s.row.id });
      if (!validCallV38(s)) return;
      if (!['ringing', 'accepted'].includes(row.state)) {
        const message = callStatesV38[row.state] || 'Звонок завершён';
        resetCallsV38();
        toast(message);
        return;
      }
      if (row.owned === false) {
        resetCallsV38();
        toast('Звонок принят на другом устройстве');
        return;
      }
      s.row = row;
      if (!row.incoming && row.answer && !s.pc.remoteDescription) {
        await s.pc.setRemoteDescription({ type: 'answer', sdp: row.answer });
        startConnectDeadlineV38(s);
      }
      if (row.state === 'accepted' && $('callStatusV38')?.textContent === 'Входящий аудиозвонок') showCallV38(s);
      updateCallTimerV38(s);
    } else {
      const result = await callRpcV38('inbox');
      if (!accountCurrentV29(stamp) || callV38) return;
      const row = result?.call;
      if (row?.incoming && row.state === 'ringing') {
        callV38 = { stamp, row, busy: false };
        showCallV38(callV38);
        ringCallV38(callV38);
      }
    }
  } catch (e) {
    if (s && validCallV38(s) && ['42501', 'PGRST301'].includes(e?.code)) {
      resetCallsV38();
      toast('Звонок недоступен');
    } else if (s && validCallV38(s) && $('callHintV38'))
      $('callHintV38').textContent = 'Нет связи с сервером. Пытаемся восстановить…';
  } finally {
    callPollBusyV38 = false;
  }
}
async function openCallPreferencesV38() {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  try {
    const p = await callRpcV38('preferences');
    if (!accountCurrentV29(stamp)) return;
    modal({
      title: '☎ Настройки звонков',
      body: `<form onsubmit="saveCallPreferencesV38(event)"><label class="fieldset"><span><input type="checkbox" name="incoming" ${p.incoming ? 'checked' : ''}> Разрешить входящие аудиозвонки</span></label><p class="small muted">Вызовы приходят, пока сайт открыт и устройство подключено к интернету. При закрытом сайте или заблокированном экране звонок может не поступить. Заблокированные пользователи звонить не смогут.</p><p role="alert"></p><button class="btn block" type="submit">Сохранить</button></form>`
    });
  } catch (e) {
    if (accountCurrentV29(stamp)) toast(workspaceError(e));
  }
}
async function saveCallPreferencesV38(event) {
  event.preventDefault();
  const form = event.currentTarget,
    button = form.querySelector('button'),
    stamp = accountStampV29();
  if (button.disabled) return;
  button.disabled = true;
  try {
    await callRpcV38('preferences', { incoming: form.elements.incoming.checked });
    if (accountCurrentV29(stamp) && form.isConnected) {
      closeModal();
      toast('Настройки звонков сохранены');
    }
  } catch (e) {
    if (form.isConnected) form.querySelector('[role=alert]').textContent = workspaceError(e);
  } finally {
    button.disabled = false;
  }
}
async function openCallHistoryV38(kind, id) {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  try {
    const result = await callRpcV38('history', { kind, context_id: id });
    if (!accountCurrentV29(stamp)) return;
    modal({
      title: '☎ Последние звонки',
      body:
        (result.rows || [])
          .map(
            ({ call: c }) =>
              `<article class="card"><b>${c.incoming ? 'Входящий' : 'Исходящий'} · ${esc(c.peer_name)}</b><p>${esc(callStatesV38[c.state] || c.state)}</p><p class="small muted">${esc(new Date(c.created_at).toLocaleString('ru-RU'))}</p></article>`
          )
          .join('') || '<p class="empty">Звонков пока нет.</p>'
    });
  } catch (e) {
    if (accountCurrentV29(stamp)) toast(workspaceError(e));
  }
}
document.addEventListener(
  'pointerdown',
  () => {
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (C) {
        callSoundV38 ||= new C();
        callSoundV38.resume().catch(() => {});
      }
    } catch {
      /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
    }
  },
  { once: true }
);
setInterval(() => {
  updateCallTimerV38(callV38);
  pollCallsV38();
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') pollCallsV38(true);
});
window.addEventListener('pagehide', () => {
  if (callV38) {
    const id = callV38.row.id;
    resetCallsV38();
    callRpcV38('end', { id }).catch(() => {});
  }
});
