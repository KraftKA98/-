/* ГИММИ 164.3.74 (аудит, п. 089): звонок через сайт. Загружается по требованию (calls-entry.js).
   Голос идёт напрямую между устройствами (WebRTC). Через сервер проходят только временные сведения о соединении —
   функция hochu_calls_v38; она же проверяет права, занятость и лимиты. Запись не ведётся, номер телефона не передаётся.
   Сервер спрашиваем только во время звонка: вызов и соединение — раз в 2 секунды, разговор — раз в 5
   (по этим отметкам сервер узнаёт, что обе стороны на связи). */
(() => {
  'use strict';
  const { rpc, token } = window.gimmiCallsEntry;
  const RINGING_MS = 2000,
    TALK_MS = 5000,
    CONNECT_MS = 35000,
    LOST_MS = 15000,
    NOTE = 'gimmi-call-note-v157';
  const STATES = {
    preparing: 'Подготовка звонка…',
    ringing: 'Вызываем…',
    accepted: 'Соединяем…',
    ended: 'Звонок завершён',
    declined: 'Вызов отклонён',
    missed: 'Нет ответа',
    failed: 'Не удалось соединиться'
  };
  let call = null; // текущий звонок этой вкладки: { stamp, row, busy, pc, stream, audio, since, muted, … }

  const valid = c => !!c && call === c && accountCurrentV29(c.stamp);
  const talking = c => c.pc?.connectionState === 'connected';
  const report = (code, error) => gimmiCore.report(code, 'calls-v164', error);
  function explain(error) {
    if (error?.name === 'NotAllowedError') return 'Разреши доступ к микрофону в настройках браузера и попробуй снова.';
    if (error?.name === 'NotFoundError') return 'Микрофон не найден. Подключи его и повтори звонок.';
    if (error?.name === 'NotReadableError') return 'Микрофон занят другим приложением.';
    return workspaceError(error);
  }

  /* ---------- Панель звонка ---------- */
  const clock = c => {
    const seconds = Math.floor((Date.now() - c.since) / 1000);
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  };
  const button = (action, text, look = 'ghost', off = false, extra = '') =>
    `<button type="button" class="btn ${look}" data-action="${action}" ${off ? 'disabled' : ''} ${extra}>${text}</button>`;
  function show(c) {
    if (!valid(c)) return;
    let host = document.getElementById('callPanelV38');
    if (!host) {
      host = document.createElement('aside');
      host.id = 'callPanelV38';
      host.setAttribute('aria-label', 'Аудиозвонок');
      document.body.append(host);
    }
    const incoming = c.row.incoming && c.row.state === 'ringing',
      state = incoming ? 'Входящий звонок' : talking(c) ? 'Разговор · ' + clock(c) : STATES[c.row.state] || STATES.preparing;
    host.innerHTML = `<div class="call-heading-v38"><b>${uiIcon('phone')} ${gimmiCore.esc(c.row.peer_name || 'Аудиозвонок')}</b><span data-call-state role="status">${state}</span></div>
<p class="small muted">${incoming ? 'Собеседник услышит тебя после того, как ты примешь вызов.' : 'Номер телефона не передаётся. Запись разговора не ведётся.'}</p>
<div class="call-actions-v38">${
      incoming
        ? button('call-accept', 'Принять', 'g-btn--primary', c.busy) +
          button('call-decline', 'Отклонить', 'warn') +
          (c.row.stranger ? button('call-never', 'Больше не звонить') : '') // новый аудит, п. 571: ты этому человеку ещё не отвечал
        : button('call-mute', c.muted ? 'Включить микрофон' : 'Выключить микрофон', 'ghost', c.busy, `aria-pressed="${!!c.muted}"`) +
          button('call-end', 'Завершить', 'warn') +
          (c.silent ? button('call-sound', 'Включить звук') : '')
    }</div><p class="small" data-call-hint role="status"></p>`;
  }
  const part = name => document.querySelector(`#callPanelV38 [data-call-${name}]`);
  const hint = text => {
    const el = part('hint');
    if (el && el.textContent !== text) el.textContent = text;
  };

  /* ---------- Звонок закончен на этом устройстве ---------- */
  function release(c) {
    for (const name of ['syncTimer', 'clockTimer', 'ringTimer', 'connectTimer', 'lostTimer']) clearTimeout(c[name]);
    c.stopRing?.();
    c.pc?.close();
    for (const track of c.stream?.getTracks() || []) track.stop();
    c.audio?.remove();
    c.pc = c.stream = c.audio = null;
  }
  function reset() {
    const c = call;
    call = null;
    if (c) release(c);
    document.getElementById('callPanelV38')?.remove();
  }
  async function finish(action, message = '') {
    const c = call;
    if (!c) return;
    reset();
    if (message) toast(message);
    if (c.row.incoming) closeNotice(c.row.id);
    if (c.row.state === 'preparing') return;
    try {
      await rpc(action, { id: c.row.id });
    } catch (error) {
      report('call_finish', error); // сервер завершит звонок сам: обе стороны перестали отмечаться
    }
  }
  /* Ответили или отклонили: уведомление о вызове больше не нужно ни в колокольчике, ни на экране устройства. */
  function closeNotice(id) {
    const at = notifications.findIndex(n => n.id === id);
    if (at >= 0) {
      notifications.splice(at, 1);
      updateBadge();
    }
    navigator.serviceWorker
      ?.getRegistration()
      .then(found => found?.getNotifications({ tag: id }))
      .then(shown => shown?.forEach(n => n.close()))
      .catch(() => {}); // уведомлений на устройстве может не быть
  }

  /* ---------- Соединение ---------- */
  async function microphone(c) {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
      throw Error('Для звонков нужен современный браузер и защищённое соединение.');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    if (!valid(c)) {
      for (const track of stream.getTracks()) track.stop();
      return false;
    }
    c.stream = stream;
    return true;
  }
  async function servers(c) {
    const own = window.HOCHU_CONFIG?.callIceServers;
    if (Array.isArray(own)) return own;
    const { data, error } = await db.functions.invoke('hochu-call-ice-v38', {
      body: { kind: c.row.kind, context_id: c.row.context_id }
    });
    if (error || !Array.isArray(data?.iceServers)) throw Error('Не удалось подготовить соединение. Повтори звонок позже.');
    return data.iceServers;
  }
  async function connect(c) {
    const iceServers = await servers(c);
    if (!valid(c)) return false;
    const pc = new RTCPeerConnection({ iceServers, iceCandidatePoolSize: 0 }),
      audio = document.createElement('audio');
    c.pc = pc;
    for (const track of c.stream.getTracks()) pc.addTrack(track, c.stream);
    audio.autoplay = true;
    audio.hidden = true;
    audio.setAttribute('playsinline', '');
    document.body.append(audio);
    c.audio = audio;
    pc.addEventListener('track', event => {
      if (!valid(c)) return;
      audio.srcObject = event.streams[0] || new MediaStream([event.track]);
      void play(c);
    });
    pc.addEventListener('connectionstatechange', () => {
      if (!valid(c)) return;
      if (pc.connectionState === 'connected') {
        clearTimeout(c.connectTimer);
        clearTimeout(c.lostTimer);
        c.since ||= Date.now();
        show(c);
        tick(c);
      } else if (pc.connectionState === 'failed') {
        void finish('fail', 'Связь не установлена. Попробуй другую сеть или напиши в чат.');
      } else if (pc.connectionState === 'disconnected') {
        hint('Связь прервалась, пытаемся восстановить…');
        plan(c, 0); // собеседник мог просто завершить разговор
        clearTimeout(c.lostTimer);
        c.lostTimer = setTimeout(() => {
          if (valid(c) && !talking(c)) void finish('fail', 'Соединение потеряно. Повтори звонок.');
        }, LOST_MS);
      }
    });
    return true;
  }
  async function describe(c, type) {
    const pc = c.pc;
    await pc.setLocalDescription(await (type === 'offer' ? pc.createOffer() : pc.createAnswer()));
    if (pc.iceGatheringState !== 'complete')
      await new Promise(resolve => {
        const wait = setTimeout(resolve, 10000);
        pc.addEventListener('icegatheringstatechange', () => {
          if (pc.iceGatheringState !== 'complete') return;
          clearTimeout(wait);
          resolve();
        });
      });
    return pc.localDescription.sdp;
  }
  function deadline(c) {
    c.connectTimer ||= setTimeout(() => {
      if (valid(c) && !talking(c)) void finish('fail', 'Не удалось соединиться. Попробуй другую сеть.');
    }, CONNECT_MS);
  }
  async function play(c) {
    let silent = false;
    try {
      await c.audio.play();
    } catch {
      silent = true; // браузер ждёт нажатия: показываем кнопку «Включить звук»
    }
    if (!valid(c) || !!c.silent === silent) return;
    c.silent = silent;
    show(c);
  }
  function tick(c) {
    clearTimeout(c.clockTimer);
    if (!valid(c) || !talking(c)) return;
    const el = part('state');
    if (el) el.textContent = 'Разговор · ' + clock(c);
    c.clockTimer = setTimeout(() => tick(c), 1000);
  }

  /* ---------- Сверка с сервером, пока идёт звонок ---------- */
  function plan(c, wait = talking(c) ? TALK_MS : RINGING_MS) {
    clearTimeout(c.syncTimer);
    c.syncTimer = setTimeout(() => void sync(c), wait);
  }
  async function sync(c) {
    if (!valid(c)) return;
    try {
      await remember(c);
      if (!c.busy) {
        const row = await rpc('sync', { id: c.row.id });
        if (!valid(c) || c.busy) return;
        if (!['ringing', 'accepted'].includes(row.state)) {
          reset();
          return toast(row.state === 'missed' && row.incoming ? 'Вызов пропущен' : STATES[row.state] || STATES.ended);
        }
        if (row.owned === false) {
          reset();
          return toast('Звонок принят на другом устройстве');
        }
        const changed = row.state !== c.row.state;
        c.row = row;
        if (changed) show(c);
        if (!row.incoming && row.answer && !c.pc.remoteDescription) {
          await c.pc.setRemoteDescription({ type: 'answer', sdp: row.answer });
          deadline(c);
        }
      }
    } catch (error) {
      if (!valid(c)) return;
      if (['42501', 'PGRST301'].includes(error?.code)) {
        reset();
        return toast('Звонок недоступен');
      }
      hint('Нет связи с сервером. Пытаемся восстановить…');
    }
    if (valid(c)) plan(c);
  }

  /* ---------- Исходящий ---------- */
  /* Перед первым звонком — что узнаёт собеседник и к каким серверам обращается браузер (CL2-LAW-16). */
  let told = false; // хранилище недоступно — помним до закрытия вкладки
  function informed(kind, id) {
    try {
      told ||= localStorage.getItem(NOTE) === '1';
    } catch {
      /* ignore: без хранилища окно показывается один раз за вкладку */
    }
    if (told) return true;
    if (typeof enterViewV50 === 'function') enterViewV50('call-note:' + id, () => informed(kind, id)); // «назад» ведёт туда, откуда звонили
    modal({
      title: 'Перед первым звонком',
      body: `<div class="consent-v157"><p>При звонке через сайт может использоваться прямое соединение между устройствами. В этом случае собеседнику технически может стать известен IP-адрес твоего устройства.</p>
<p>Чтобы установить соединение, браузер обращается к серверам Google LLC и Cloudflare, Inc. Подробнее — <a href="./terms.html" target="_blank" rel="noopener">Соглашение, п. 11.5</a> и <a href="./privacy.html" target="_blank" rel="noopener">Политика</a>.</p>
<button class="btn block" type="button" data-action="call-informed" data-kind="${gimmiCore.esc(kind)}" data-id="${gimmiCore.esc(id)}">Понятно, позвонить</button>
<button class="btn ghost block" type="button" data-action="call-cancel">Не звонить</button></div>`
    });
    return false;
  }
  async function start(kind, id) {
    if (call) {
      document.getElementById('callPanelV38')?.scrollIntoView({ block: 'nearest' });
      return toast('Сначала заверши текущий звонок');
    }
    if (!informed(kind, id)) return;
    const c = (call = {
      stamp: accountStampV29(),
      row: { id: crypto.randomUUID(), kind, context_id: id, state: 'preparing', incoming: false },
      busy: true
    });
    show(c);
    let sent = false;
    try {
      await remember(c);
      if (!(await microphone(c)) || !(await connect(c))) return;
      const sdp = await describe(c, 'offer');
      if (!valid(c)) return;
      sent = true;
      const row = await rpc('start', { id: c.row.id, kind, context_id: id, sdp });
      if (!valid(c)) return void rpc('end', { id: row.id }).catch(error => report('call_cancel', error));
      c.row = row;
      c.busy = false;
      show(c);
      plan(c);
    } catch (error) {
      if (sent) rpc('end', { id: c.row.id }).catch(() => {}); // вызов мог не дойти до сервера — завершать нечего
      if (!valid(c)) return release(c);
      reset();
      toast(explain(error));
    }
  }

  /* ---------- Входящий ---------- */
  function incoming(row) {
    if (call || !row?.incoming || row.state !== 'ringing') return;
    const c = (call = { stamp: accountStampV29(), row, busy: false });
    show(c);
    ring(c);
    plan(c);
  }
  /* Звук — в одной вкладке, даже если открыто несколько. */
  function ring(c) {
    const pulse = () => {
      if (!valid(c) || c.row.state !== 'ringing') return;
      const sound = window.gimmiCallSound;
      if (sound?.state === 'running') {
        const tone = sound.createOscillator(),
          gain = sound.createGain();
        tone.frequency.value = 480;
        gain.gain.value = 0.06;
        tone.connect(gain).connect(sound.destination);
        tone.start();
        tone.stop(sound.currentTime + 0.25);
      }
      c.ringTimer = setTimeout(pulse, 2500);
    };
    if (!navigator.locks) return pulse();
    navigator.locks
      .request('gimmi-call-ring', { ifAvailable: true }, lock => {
        if (!lock) return;
        pulse();
        return new Promise(done => (c.stopRing = done));
      })
      .catch(error => report('call_ring', error));
  }
  async function accept() {
    const c = call;
    if (!c || c.busy || c.row.state !== 'ringing' || !c.row.incoming) return;
    c.busy = true;
    show(c);
    try {
      await remember(c);
      if (!(await microphone(c))) return;
      let row;
      try {
        row = await rpc('accept', { id: c.row.id });
      } catch (error) {
        /* Вызов уже приняли на другом устройстве или отменили: чужой разговор не трогаем. */
        if (!valid(c)) return;
        reset();
        return toast(explain(error));
      }
      if (!valid(c)) return;
      c.row = row;
      clearTimeout(c.ringTimer);
      c.stopRing?.();
      closeNotice(row.id);
      show(c);
      if (!(await connect(c))) return;
      await c.pc.setRemoteDescription({ type: 'offer', sdp: row.offer });
      const sdp = await describe(c, 'answer');
      if (!valid(c)) return;
      c.row = await rpc('answer', { id: row.id, sdp });
      if (!valid(c)) return;
      c.busy = false;
      show(c);
      if (!talking(c)) deadline(c);
      plan(c);
    } catch (error) {
      if (!valid(c)) return release(c);
      void finish('fail', explain(error));
    }
  }

  /* ---------- Уведомление и журнал ---------- */
  async function notice(id) {
    const row = await rpc('sync', { id });
    if (row.incoming && row.state === 'ringing') return incoming(row);
    if (call?.row.id === id) return;
    await attentionCallsRpcV53('seen', { id }); // отмечает просмотренным и само уведомление
    const seen = notifications.find(n => n.id === id);
    if (seen) seen.read_at ||= new Date().toISOString();
    updateBadge();
    if (row.kind === 'offer') return goFromNotification(row.context_id, id);
    closeModal();
    return openDirectChatV237(row.context_id);
  }
  async function history(kind, id) {
    const same = gimmiCore.same(), // новый аудит, п. 533
      { rows = [] } = await rpc('history', { kind, context_id: id });
    if (!same()) return;
    modal({
      title: 'Последние звонки',
      body:
        rows
          .map(
            ({ call: c }) =>
              `<article class="card"><b>${c.incoming ? 'Входящий' : 'Исходящий'} · ${gimmiCore.esc(c.peer_name)}</b><p>${STATES[c.state] || ''}</p><p class="small muted">${gimmiCore.esc(new Date(c.created_at).toLocaleString('ru-RU'))}</p></article>`
          )
          .join('') || '<p class="empty">Звонков пока нет.</p>'
    });
  }

  const on = gimmiCore.actions.on;
  on('call-accept', () => void accept());
  on('call-decline', () => void finish('decline'));
  on('call-never', () => void finish('mute', 'Этот человек больше не сможет тебе звонить. Позвонишь ему сам — запрет снимется.'));
  on('call-end', () => void finish('end'));
  on('call-sound', () => call && void play(call));
  on('call-mute', () => {
    if (!call?.stream) return;
    call.muted = !call.muted;
    for (const track of call.stream.getAudioTracks()) track.enabled = !call.muted;
    show(call);
  });
  /* 164.3.79: предупреждение открывается поверх желания или сделки — после него возвращаем туда же. */
  const back = () => (typeof arrowBackV50 === 'function' ? arrowBackV50() : closeModal());
  on('call-cancel', () => back());
  on('call-informed', el => {
    told = true;
    try {
      localStorage.setItem(NOTE, '1');
    } catch {
      /* ignore: хранилище недоступно */
    }
    const { kind, id } = el.dataset;
    back();
    void start(kind, id);
  });
  /* Страницу закрыли во время звонка: собеседник не должен ждать тайм-аута. Обычный запрос браузер вместе со страницей
     отменяет, поэтому последний отправляем с keepalive и с заранее взятым пропуском входа. */
  async function remember(c) {
    const { data } = await db.auth.getSession(); // из памяти клиента, без запроса
    c.pass = data?.session?.access_token || '';
  }
  function farewell(c) {
    const { supabaseUrl, supabaseKey } = window.HOCHU_CONFIG;
    fetch(supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/hochu_calls_v38', {
      method: 'POST',
      keepalive: true,
      headers: { apikey: supabaseKey, Authorization: 'Bearer ' + c.pass, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_action: 'end', p_data: { id: c.row.id, token } })
    }).catch(() => {}); // страницы уже нет; без ответа сервер завершит звонок сам
  }
  window.addEventListener('pagehide', () => {
    const c = call;
    reset();
    if (!c?.pass || (c.row.incoming && c.row.state === 'ringing')) return; // вызов ещё ждёт в другой вкладке или на телефоне
    farewell(c);
  });

  window.gimmiCalls = Object.freeze({
    start,
    incoming,
    history,
    notice,
    reset,
    get active() {
      return !!call;
    }
  });
})();
