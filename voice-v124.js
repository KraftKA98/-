/* Гимми v124 — голосовые сообщения: скорость 1× / 1,5× / 2× и продолжение с места остановки.
   Плеер остаётся прежним (voice-v55.js: кнопка «Загрузить запись» и обычный <audio>). Этот файл добавляет рядом
   переключатель скорости, запоминает место остановки и восстанавливает плеер после истёкшей ссылки.
   • Место остановки и выбранная скорость хранятся только на этом устройстве, отдельно для аккаунта;
     ключ — id сообщения, а не временная ссылка на файл. Данные другого аккаунта не читаются.
   • Звук сам не запускается: «Продолжить с 0:42» и «Слушать сначала» срабатывают только по нажатию.
   • Доступ к записи по-прежнему проверяет сервер (voice_meta и подписанная ссылка): сохранённое место ничего не открывает.
     Если запись удалена или недоступна, сохранённое место стирается.
   • Если хранилище браузера недоступно, место остановки помнится до закрытия вкладки. */
(() => {
  'use strict';
  if (typeof playVoiceMessageV55 !== 'function' || typeof loadVoiceMessagesV55 !== 'function') return;

  const SPEEDS = [1, 1.5, 2];
  const STORE = 'gimi_voice_v124:'; // + id аккаунта
  const LIMIT = 200; // не больше стольких сообщений на аккаунт
  const TTL = 60 * 24 * 3600 * 1000; // место остановки хранится не дольше 60 дней
  const SAVE_EVERY = 4000; // при воспроизведении — раз в 4 секунды; ещё при паузе, перемотке и закрытии
  const LINK_SECONDS = 120; // срок подписанной ссылки — как в voice-v55.js
  const BUCKET = 'hochu-voice-v55';
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const clock = seconds => {
    const n = Math.max(0, Math.floor(Number(seconds) || 0));
    return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  };
  const speedText = rate => String(rate).replace('.', ',') + '×';
  const nearEnd = (t, d) => d > 0 && t >= d - Math.min(1.5, d * 0.15);

  /* ---------- Хранилище устройства: отдельная запись на аккаунт ---------- */
  const memory = new Map();
  let disk = null;
  function diskOk() {
    if (disk !== null) return disk;
    try {
      const probe = STORE + 'probe';
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      disk = true;
    } catch {
      disk = false;
    }
    return disk;
  }
  const blank = () => ({ v: 1, rate: 1, items: {} });
  function tidy(raw) {
    const out = blank(),
      now = Date.now(),
      rows = [];
    if (!raw || typeof raw !== 'object') return out;
    if (SPEEDS.includes(raw.rate)) out.rate = raw.rate;
    for (const [id, e] of Object.entries(raw.items && typeof raw.items === 'object' ? raw.items : {})) {
      if (!/^[0-9a-f-]{36}$/i.test(id) || !e || typeof e !== 'object') continue;
      const t = Number(e.t),
        d = Number(e.d),
        at = Number(e.at);
      if (!Number.isFinite(t) || t < 0 || t > 10800 || !Number.isFinite(at) || at > now + 86400000 || now - at > TTL)
        continue;
      rows.push([
        id,
        {
          t,
          d: Number.isFinite(d) && d > 0 ? d : 0,
          at,
          done: e.done ? 1 : 0,
          c: typeof e.c === 'string' ? e.c.slice(0, 60) : ''
        }
      ]);
    }
    rows.sort((a, b) => b[1].at - a[1].at);
    for (const [id, e] of rows.slice(0, LIMIT)) out.items[id] = e;
    return out;
  }
  function load(owner) {
    if (!owner) return blank();
    if (diskOk()) {
      let text = null;
      try {
        text = localStorage.getItem(STORE + owner);
      } catch {
        disk = false;
        return tidy(memory.get(owner));
      }
      try {
        return tidy(JSON.parse(text || 'null'));
      } catch {
        return blank();
      }
    }
    return tidy(memory.get(owner));
  }
  function store(owner, data) {
    if (!owner) return;
    const clean = tidy(data);
    if (diskOk()) {
      try {
        localStorage.setItem(STORE + owner, JSON.stringify(clean));
        return;
      } catch {
        disk = false;
      }
    }
    memory.set(owner, clean);
  }
  /* Перед записью данные читаются заново: правки из другой вкладки не теряются. */
  const update = (owner, change) => {
    if (!owner) return;
    const data = load(owner);
    change(data);
    store(owner, data);
  };
  const entry = (owner, id) => (owner && id ? load(owner).items[id] || null : null);
  const remember = (owner, id, e) =>
    update(owner, data => {
      if (e) data.items[id] = e;
      else delete data.items[id];
    });
  const rateOf = owner => (owner ? load(owner).rate : 1);
  /* Можно ли предложить «Продолжить»: число, не начало, не за пределами длительности, не самый конец. */
  function resumable(e, known) {
    if (!e || e.done || !(e.t >= 1)) return false;
    const d = known || e.d || 0;
    return !(d > 0 && (e.t > d + 1.5 || nearEnd(e.t, d)));
  }
  function finished(e, known) {
    if (!e) return false;
    if (e.done) return true;
    const d = known || e.d || 0;
    return d > 0 && e.t <= d + 1.5 && nearEnd(e.t, d);
  }

  /* ---------- Сведения о записях (ответ voice_meta) и стирание недоступного ---------- */
  const meta = new Map(); // «аккаунт|сообщение» → строка voice_meta
  const cellNotes = new WeakMap(); // ячейка без плеера → сообщение об ошибке загрузки
  const players = new Map(); // «переписка|сообщение» → плеер
  const intents = new WeakMap(); // ячейка → что сделать, когда прежний код загрузит запись
  const pkey = (s, id) => s.key + '|' + id;
  const alive = s => {
    try {
      return !!s && (typeof validChatV37 === 'function' ? validChatV37(s) : !!s.host?.isConnected);
    } catch {
      return false;
    }
  };
  const stale = p => players.get(p.key) !== p || me() !== p.owner || !alive(p.s);
  function forget(owner, id, s) {
    if (entry(owner, id)) remember(owner, id, null);
    const p = s ? players.get(pkey(s, id)) : null;
    if (p) {
      p.state = 'gone';
      p.touched = false;
      try {
        p.audio.pause();
      } catch {
        /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
      }
    }
  }
  if (typeof tradeRpcV55 === 'function') {
    const base = tradeRpcV55;
    tradeRpcV55 = async function (action, data) {
      if (action !== 'voice_meta') return base.apply(this, arguments);
      const owner = me(),
        chat = data ? data.kind + ':' + data.context_id : '';
      let rows;
      try {
        rows = await base.apply(this, arguments);
      } catch (error) {
        /* Переписка стала недоступна: сохранённые места остановки этой переписки больше не нужны. */
        if (owner && me() === owner && error?.code === '42501')
          update(owner, state => {
            for (const [id, e] of Object.entries(state.items)) if (e.c === chat) delete state.items[id];
          });
        throw error;
      }
      try {
        if (owner && me() === owner && Array.isArray(rows)) {
          const got = new Set();
          for (const row of rows)
            if (row?.message_id) {
              got.add(row.message_id);
              meta.set(owner + '|' + row.message_id, row);
            }
          const s = typeof messageWindowsV29 !== 'undefined' ? messageWindowsV29.get(chat) : null;
          /* Сообщение есть, а записи к нему сервер не отдал (удалена или закрыта): место остановки стираем. */
          for (const id of Array.isArray(data?.ids) ? data.ids : [])
            if (!got.has(id)) {
              meta.delete(owner + '|' + id);
              forget(owner, id, s);
            }
        }
      } catch {
        /* учёт не должен мешать загрузке переписки */
      }
      return rows;
    };
  }

  /* ---------- Плеер ---------- */
  const duration = p =>
    Number.isFinite(p.audio.duration) && p.audio.duration > 0
      ? p.audio.duration
      : p.row?.duration_ms > 0
        ? p.row.duration_ms / 1000
        : 0;
  /* Значок «▶» с кнопки сайт снимает сам (design-v56.js заменяет его рисованным), поэтому узнаём кнопку по словам. */
  const isLoader = node =>
    node.tagName === 'BUTTON' &&
    !node.dataset.voiceActV124 &&
    /^(?:▶\s*)?(?:Загрузить запись|Повторить загрузку записи)/.test(node.textContent.trim());
  const isSize = node => node.tagName === 'SPAN' && /^\d+\sКБ$/.test(node.textContent.trim());
  const loaderOf = cell => [...cell.children].find(isLoader) || null;
  const audioOf = cell => [...cell.children].find(node => node.tagName === 'AUDIO') || null;
  function stateOf(cell) {
    const host = cell?.closest?.('#chatMessages, #directMessagesV237');
    if (!host || typeof messageWindowsV29 === 'undefined') return null;
    const direct = host.id === 'directMessagesV237',
      s = messageWindowsV29.get(
        (direct ? 'direct:' : 'offer:') + (direct ? host.dataset.chatId : host.dataset.offerId)
      );
    return s && s.host === host && alive(s) ? s : null;
  }
  function visibleChat() {
    if (!document.getElementById('overlay')?.classList.contains('show')) return null;
    const host = document.querySelector('#modal #directMessagesV237, #modal #chatMessages');
    return host ? stateOf(host) : null;
  }
  function setRate(p) {
    const rate = rateOf(p.owner);
    try {
      p.audio.defaultPlaybackRate = rate;
      if (p.audio.playbackRate !== rate) p.audio.playbackRate = rate;
    } catch {
      /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
    }
  }
  function unmute(p) {
    if (p.unmute) {
      p.unmute = false;
      clearTimeout(p.unmuteTimer);
      try {
        p.audio.muted = false;
      } catch {
        /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
      }
    }
  }
  /* Точное место берём у самого плеера, если он в порядке: событие о ходе записи приходит раз в четверть секунды. */
  function sample(p) {
    const audio = p.audio;
    if (p.done || p.state !== 'ready' || audio.seeking || audio.readyState < 1 || audio.error) return;
    const t = audio.currentTime;
    if (Number.isFinite(t) && t >= 0) p.last = t;
  }
  function save(p, force) {
    if (!p.touched || p.pending || p.state === 'gone') return;
    if (!force && Date.now() - p.savedAt < SAVE_EVERY) return;
    sample(p);
    const d = duration(p),
      t = Math.max(0, Number(p.last) || 0),
      at = Date.now();
    p.savedAt = at;
    if (p.done || nearEnd(t, d)) remember(p.owner, p.id, { t: 0, d, at, done: 1, c: p.s.key });
    else if (t < 1) remember(p.owner, p.id, null);
    else remember(p.owner, p.id, { t: Math.round(t * 10) / 10, d, at, done: 0, c: p.s.key });
  }
  function retire(p) {
    try {
      save(p, true);
    } catch (e) {
      gimmiCore.report('silent_1', 'voice-v124', e);
    }
    players.delete(p.key);
    unmute(p);
    try {
      if (!p.audio.paused) p.audio.pause();
    } catch {
      /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
    }
  }
  const shutdown = () => {
    for (const p of [...players.values()]) retire(p);
  };
  function start(p) {
    let result;
    try {
      result = p.audio.play();
    } catch (error) {
      result = Promise.reject(error);
    }
    if (result && typeof result.catch === 'function')
      result.catch(error => {
        if (stale(p) || error?.name !== 'NotAllowedError') return;
        unmute(p);
        p.note =
          p.last >= 1
            ? `Нажми ▶ в плеере — запись продолжится с ${clock(p.last)}`
            : 'Нажми ▶ в плеере, чтобы начать прослушивание';
        paint(p);
      });
  }
  /* Место выставляется только после того, как браузер узнал длительность записи; значение проверяется ещё раз. */
  function applyPending(p) {
    const pend = p.pending;
    if (!pend) return;
    p.pending = null;
    const audio = p.audio,
      d = duration(p);
    let t = Number(pend.t),
      offerRestart = false;
    if (!Number.isFinite(t) || t < 0 || (d > 0 ? t > d + 1.5 : t > 10800)) {
      t = 0;
      if (entry(p.owner, p.id)) remember(p.owner, p.id, null);
    } else if (t > 0 && nearEnd(t, d)) {
      t = 0;
      offerRestart = true;
    }
    try {
      if (Math.abs((audio.currentTime || 0) - t) > 0.25) audio.currentTime = t;
    } catch {
      /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
    }
    p.last = t;
    unmute(p);
    if (offerRestart) {
      p.done = true;
      p.touched = false;
      remember(p.owner, p.id, { t: 0, d, at: Date.now(), done: 1, c: p.s.key });
      try {
        if (!audio.paused) audio.pause();
      } catch {
        /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
      }
    } else if (pend.play && audio.paused) start(p);
    paint(p);
  }
  function hushOthers(p) {
    for (const other of players.values())
      if (other !== p) {
        try {
          if (!other.audio.paused) other.audio.pause();
        } catch {
          /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
        }
      }
    for (const audio of document.querySelectorAll('#modal audio'))
      if (audio !== p.audio) {
        try {
          if (!audio.paused) audio.pause();
        } catch {
          /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
        }
      }
  }
  function bind(p) {
    const audio = p.audio;
    const on = (name, handler) =>
      audio.addEventListener(name, () => {
        if (players.get(p.key) !== p) return;
        try {
          handler();
        } catch (e) {
          reportError('caught_error', 'voice-v124', 'audioEvent', e);
        }
      });
    on('loadedmetadata', () => {
      p.tries = 0;
      if (p.state === 'refresh') p.state = 'ready';
      setRate(p);
      applyPending(p);
      paint(p);
    });
    on('play', () => {
      p.playing = true;
      p.touched = true;
      p.done = false;
      p.note = '';
      if (p.state === 'error') p.state = 'ready';
      hushOthers(p);
      paint(p);
    });
    on('playing', () => {
      p.tries = 0;
    });
    /* Пауза из-за того, что переписку перерисовали (узел вынут из страницы), паузой пользователя не считается. */
    on('pause', () => {
      if (!audio.isConnected) return;
      p.playing = false;
      save(p, true);
      paint(p);
    });
    on('ended', () => {
      p.playing = false;
      p.done = true;
      p.last = 0;
      p.touched = true;
      save(p, true);
      paint(p);
    });
    /* Перемотка, которую оборвала ошибка загрузки, не теряется: после новой ссылки запись встанет туда, куда перематывали. */
    on('seeking', () => {
      if (!p.pending) p.target = audio.currentTime;
    });
    on('seeked', () => {
      p.target = null;
      if (p.pending) return;
      p.last = audio.currentTime || 0;
      p.touched = true;
      if (p.done && !nearEnd(p.last, duration(p))) p.done = false;
      save(p, true);
      paint(p);
    });
    on('timeupdate', () => {
      if (audio.seeking || audio.readyState < 1 || p.pending) return;
      p.last = audio.currentTime || 0;
      if (p.playing) save(p, false);
      paint(p);
    });
    on('ratechange', () => {
      /* Скорость сменили в меню самого плеера: запоминаем её так же, как выбранную кнопкой. */
      const rate = audio.playbackRate;
      if (SPEEDS.includes(rate) && rate !== rateOf(p.owner) && me() === p.owner) {
        update(p.owner, data => {
          data.rate = rate;
        });
        syncRate();
      }
      paint(p);
    });
  }
  function adopt(row, cell, s, audio, intent) {
    const owner = me(),
      key = pkey(s, row.message_id),
      old = players.get(key);
    if (old && old.audio === audio) return old;
    if (old) retire(old);
    const p = {
      key,
      id: row.message_id,
      row,
      s,
      owner,
      audio,
      playing: false,
      touched: false,
      done: false,
      last: 0,
      savedAt: 0,
      issued: Date.now(),
      state: 'ready',
      pending: null,
      target: null,
      tries: 0,
      attempts: [],
      note: '',
      message: '',
      missing: 0
    };
    players.set(key, p);
    cellNotes.delete(cell);
    bind(p);
    setRate(p);
    const saved = entry(owner, p.id);
    if (intent === 'resume' && resumable(saved, row.duration_ms / 1000)) p.pending = { t: saved.t, play: true };
    else if (intent === 'restart' || intent === 'resume') p.pending = { t: 0, play: true };
    if (p.pending && audio.readyState >= 1) applyPending(p);
    paint(p);
    return p;
  }

  /* ---------- Истёкшая ссылка и ошибки загрузки ---------- */
  const signedUrl = path => db.storage.from(BUCKET).createSignedUrl(path, LINK_SECONDS);
  const missing = error => {
    const code = String(error?.statusCode || error?.status || '');
    return (
      ['400', '403', '404'].includes(code) ||
      /not.?found|не найден|unauthorized|row-level/i.test(String(error?.message || ''))
    );
  };
  /* Проверка свежей ссылки: файл на месте («ok»), удалён или закрыт («gone»), не дошли до сервера («down»). */
  async function probe(url) {
    const stop = typeof AbortController === 'function' ? new AbortController() : null;
    try {
      const response = await fetch(url, { cache: 'no-store', signal: stop?.signal });
      const status = response.status,
        ok = response.ok;
      try {
        stop?.abort();
      } catch {
        /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
      }
      return ok ? 'ok' : [400, 403, 404, 410].includes(status) ? 'gone' : 'down';
    } catch {
      return 'down';
    }
  }
  function broken(p, message) {
    p.state = 'error';
    p.message = message;
    paint(p);
  }
  function lost(p) {
    remember(p.owner, p.id, null);
    p.state = 'gone';
    p.touched = false;
    p.pending = null;
    try {
      p.audio.pause();
      p.audio.hidden = true;
    } catch {
      /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
    }
    paint(p);
  }
  const OFFLINE =
    'Не удалось загрузить запись. Проверь соединение и нажми «Повторить» — место остановки и скорость сохранены.';
  async function recover(p, manual) {
    if (p.recovering || stale(p) || p.state === 'gone') return;
    const audio = p.audio,
      code = audio.error ? audio.error.code : 0,
      now = Date.now(),
      young = now - p.issued < 100000;
    const resume = manual ? !!p.resume : p.playing || !!(p.pending && p.pending.play);
    if (!p.pending && Number.isFinite(p.target) && p.target >= 0) {
      p.last = p.target;
      p.touched = true;
      if (p.done && !nearEnd(p.last, duration(p))) p.done = false;
    }
    p.target = null;
    const at = p.pending ? p.pending.t : p.last;
    unmute(p);
    if (p.touched && !p.pending) save(p, true);
    p.resume = resume;
    p.playing = false;
    p.pending = null;
    p.note = '';
    if (manual) {
      p.tries = 0;
      p.attempts = [];
    }
    p.attempts = p.attempts.filter(time => now - time < 60000);
    if (!manual && p.attempts.length >= 3) return broken(p, OFFLINE);
    p.attempts.push(now);
    p.recovering = true;
    p.state = 'refresh';
    paint(p);
    try {
      const { data, error } = await signedUrl(p.row.path);
      if (stale(p)) return;
      if (error || !data?.signedUrl) return missing(error) ? lost(p) : broken(p, OFFLINE);
      const reach = await probe(data.signedUrl);
      if (stale(p)) return;
      if (reach === 'gone') return lost(p);
      if (reach !== 'ok') return broken(p, OFFLINE);
      /* Ссылка была свежей и файл доступен, а браузер его не понял: формат не поддерживается — прежнее «Скачать запись». */
      const type = p.row.mime || '',
        unplayable = !!type && typeof audio.canPlayType === 'function' && audio.canPlayType(type) === '';
      if (!manual && young && (code === 3 || code === 4) && (unplayable || p.tries >= 1)) {
        const cell = audio.parentElement;
        players.delete(p.key);
        if (cell && typeof baseError === 'function') baseError(p.row, cell, p.s);
        return;
      }
      p.tries += 1;
      p.issued = Date.now();
      p.pending = { t: at, play: resume };
      audio.src = data.signedUrl;
      setRate(p);
      try {
        audio.load();
      } catch {
        /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
      }
    } catch {
      if (!stale(p)) broken(p, OFFLINE);
    } finally {
      p.recovering = false;
    }
  }
  const baseError = typeof voicePlaybackErrorV55 === 'function' ? voicePlaybackErrorV55 : null;
  if (baseError) {
    voicePlaybackErrorV55 = function (row, cell, s) {
      const p = s && row ? players.get(pkey(s, row.message_id)) : null;
      if (p && !stale(p)) {
        recover(p, false);
        return;
      }
      return baseError.apply(this, arguments);
    };
  }

  /* ---------- Загрузка записи прежним кодом; здесь — только то, что после неё ---------- */
  const basePlay = playVoiceMessageV55;
  playVoiceMessageV55 = async function (row, cell, s) {
    const intent = intents.get(cell) || null,
      owner = me();
    intents.delete(cell);
    const result = await basePlay.apply(this, arguments);
    try {
      if (!row || !cell?.isConnected || me() !== owner || !alive(s)) return result;
      const audio = audioOf(cell);
      if (audio) {
        adopt(row, cell, s, audio, intent);
        decorate(s);
        return result;
      }
      /* Ссылку получить не удалось. Выясняем, запись недоступна или просто нет связи. */
      const { error } = await signedUrl(row.path).catch(problem => ({ error: problem }));
      if (!cell.isConnected || me() !== owner || !alive(s)) return result;
      if (error && missing(error)) {
        forget(owner, row.message_id, s);
        cellNotes.set(cell, { gone: true });
      } else
        cellNotes.set(cell, {
          alert: 'Не удалось загрузить запись. Проверь соединение и повтори — место остановки сохранено.'
        });
      decorate(s);
    } catch {
      /* прежний плеер остаётся как есть */
    }
    return result;
  };

  /* ---------- Кнопки рядом с плеером ---------- */
  function toolsOf(cell) {
    let box = [...cell.children].find(node => node.dataset && 'voiceToolsV124' in node.dataset);
    if (box) return box;
    box = document.createElement('div');
    box.className = 'voice-tools-v124';
    box.dataset.voiceToolsV124 = '';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Скорость и место остановки голосового сообщения');
    box.innerHTML =
      '<button type="button" class="voice-speed-v124" data-voice-act-v124="speed"></button><span class="voice-actions-v124" data-voice-part-v124="actions"></span><span class="voice-status-v124" data-voice-part-v124="status" role="status"></span><details class="voice-info-v136" hidden><summary aria-label="Как сохраняется место остановки" title="Как сохраняется место остановки"><span aria-hidden="true">ⓘ</span></summary><p class="voice-hint-v124" data-voice-part-v124="hint"></p></details><p class="voice-alert-v124" data-voice-part-v124="alert" role="alert" hidden></p>';
    cell.append(box);
    const main = document.createElement('div');
    main.className = 'voice-main-v137';
    main.innerHTML =
      '<button type="button" class="voice-play-v137" data-voice-act-v124="toggle" aria-label="Воспроизвести запись"></button><input type="range" class="voice-seek-v137" min="0" max="100" value="0" step="0.1" aria-label="Позиция в голосовом сообщении"><output class="voice-time-v137" aria-hidden="true"></output>';
    main.append(box.querySelector('[data-voice-act-v124="speed"]'));
    box.prepend(main);
    return box;
  }
  const HINT = 'Место остановки запоминается только на этом устройстве.';
  const HINT_TAB = 'Хранилище браузера недоступно: место остановки запомнится до закрытия этой вкладки.';
  const actionButton = (act, text) =>
    `<button type="button" class="btn ghost voice-go-v124" data-voice-act-v124="${act}" aria-label="${text}" title="${text}">${act === 'restart' ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1 8M4 4v6h6"/></svg>' : text}</button>`;
  function draw(cell, s) {
    const id = cell.dataset.voiceMessageV55,
      owner = me(),
      p = players.get(pkey(s, id)) || null,
      note = cellNotes.get(cell) || null;
    const box = toolsOf(cell),
      part = name => box.querySelector(`[data-voice-part-v124="${name}"]`);
    const saved = entry(owner, id),
      row = meta.get(owner + '|' + id),
      known = row ? row.duration_ms / 1000 : 0;
    let actions = '',
      status = '',
      alert = '',
      hint = false,
      speed = true;
    if ((p && p.state === 'gone') || note?.gone) {
      alert = 'Запись недоступна: сообщение удалено или доступ к нему закрыт.';
      speed = false;
    } else if (p && p.state === 'error') {
      alert = p.message;
      actions = actionButton('retry', 'Повторить');
    } else if (p && p.state === 'refresh') status = 'Обновляем ссылку на запись…';
    else if (!p) {
      if (note?.alert) alert = note.alert;
      if (finished(saved, known)) {
        actions = actionButton('restart', 'Слушать сначала');
        status = 'Прослушано';
        hint = true;
      } else if (resumable(saved, known)) {
        actions = actionButton('resume', 'Продолжить с ' + clock(saved.t));
        hint = true;
      }
    } else {
      const t = p.audio.currentTime || 0,
        d = duration(p);
      if (p.note) {
        status = p.note;
        hint = true;
      } else if (p.done) {
        actions = actionButton('restart', 'Слушать сначала');
        status = 'Прослушано';
        hint = true;
      } else if (!p.touched && !p.pending && finished(saved, d)) {
        actions = actionButton('restart', 'Слушать сначала');
        status = 'Прослушано';
        hint = true;
      } else if (!p.touched && !p.pending && resumable(saved, d)) {
        actions = actionButton('resume', 'Продолжить с ' + clock(saved.t));
        hint = true;
      } else if (p.touched && p.audio.paused && !p.playing && t >= 1) {
        status = 'Пауза на ' + clock(t);
        hint = true;
      }
    }
    const rate =
      p && p.state !== 'gone' && Number.isFinite(p.audio.playbackRate) && p.audio.playbackRate > 0
        ? p.audio.playbackRate
        : rateOf(owner);
    const custom = box.querySelector('.voice-main-v137'),
      toggle = custom.querySelector('button'),
      seek = custom.querySelector('input');
    cell.classList.add('voice-enhanced-v137');
    const playing = !!p && !p.audio.paused && !p.done,
      seconds = p ? duration(p) : known;
    const time = p ? p.audio.currentTime || 0 : saved?.done ? 0 : saved?.t || 0;
    const playLabel = playing ? 'Пауза' : 'Воспроизвести запись';
    if (toggle.getAttribute('aria-label') !== playLabel) {
      toggle.setAttribute('aria-label', playLabel);
      toggle.innerHTML = playing
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7Z"/></svg>';
    }
    toggle.disabled = !speed || p?.state === 'refresh' || !!loaderOf(cell)?.disabled;
    seek.disabled = !p || p.state !== 'ready' || !(seconds > 0);
    seek.max = String(seconds || 1);
    if (document.activeElement !== seek) seek.value = String(Math.min(time, seconds || 0));
    seek.setAttribute('aria-valuetext', clock(time) + ' из ' + clock(seconds));
    const timeLabel = clock(time) + ' / ' + clock(seconds);
    const output = custom.querySelector('output');
    if (output.textContent !== timeLabel) output.textContent = timeLabel;
    const next = SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length] || 1;
    const button = box.querySelector('[data-voice-act-v124="speed"]');
    const label = `Скорость воспроизведения: ${speedText(rate)}. Нажми, чтобы включить ${speedText(next)}`;
    if (button.textContent !== speedText(rate)) button.textContent = speedText(rate);
    if (button.getAttribute('aria-label') !== label) {
      button.setAttribute('aria-label', label);
      button.title = 'Скорость воспроизведения';
    }
    if (button.hidden !== !speed) button.hidden = !speed;
    const set = (name, html, text) => {
      const node = part(name);
      if (text) {
        if (node.textContent !== html) node.textContent = html;
      } else if (node.dataset.html !== html) {
        node.dataset.html = html;
        node.innerHTML = html;
      }
      if ('hidden' in node && name !== 'actions' && name !== 'status') node.hidden = !html;
    };
    set('actions', actions, false);
    set('status', status, true);
    set('alert', alert, true);
    set('hint', hint ? (diskOk() ? HINT : HINT_TAB) : '', true);
    const info = box.querySelector('.voice-info-v136');
    if (info.hidden !== !hint) info.hidden = !hint;
    if (!hint && info.open) info.open = false;
  }
  function paint(p) {
    const cell = p.audio.parentElement;
    if (cell && cell.dataset && cell.dataset.voiceMessageV55 === p.id && !stale(p)) draw(cell, p.s);
  }
  /* Прежний код перерисовал ячейку (новые сообщения, обновление списка): возвращаем тот же плеер на место,
     чтобы прослушивание не обрывалось и место не терялось. */
  function reattach(p, cell) {
    for (const node of [...cell.children]) if (isLoader(node) || isSize(node)) node.remove();
    cell.prepend(p.audio);
    p.missing = 0;
    if (p.playing) start(p);
  }
  function decorate(s) {
    if (!alive(s)) return;
    const owner = me();
    for (const cell of s.host.querySelectorAll('[data-voice-message-v55]')) {
      const id = cell.dataset.voiceMessageV55;
      let p = players.get(pkey(s, id)) || null;
      if (p && (p.s !== s || p.owner !== owner)) {
        retire(p);
        p = null;
      }
      if (p && !p.audio.isConnected) reattach(p, cell);
      const audio = audioOf(cell);
      if (!audio && !loaderOf(cell)) {
        cell.classList.remove('voice-enhanced-v137');
        [...cell.children].find(node => node.dataset && 'voiceToolsV124' in node.dataset)?.remove();
        continue;
      }
      if (audio && (!p || p.audio !== audio)) {
        const row = meta.get(owner + '|' + id);
        if (row) p = adopt(row, cell, s, audio, null);
      }
      draw(cell, s);
    }
    /* Вся история загружена, а сообщения с сохранённым местом в ней нет: оно удалено — запись о нём стираем. */
    if (s.moreKnown && !s.more && owner) {
      const ids = new Set(s.rows.map(m => m.id)),
        gone = Object.entries(load(owner).items)
          .filter(([id, e]) => e.c === s.key && !ids.has(id))
          .map(([id]) => id);
      if (gone.length)
        update(owner, data => {
          for (const id of gone) delete data.items[id];
        });
    }
  }
  const baseLoad = loadVoiceMessagesV55;
  loadVoiceMessagesV55 = async function (s) {
    try {
      /* После перерисовки списка ячейки пустые, а прежний код обновляет их не чаще раза в 30 секунд: просим обновить сразу. */
      const owner = me();
      if (
        alive(s) &&
        [...s.host.querySelectorAll('[data-voice-message-v55]')].some(
          cell => !cell.firstElementChild && meta.has(owner + '|' + cell.dataset.voiceMessageV55)
        )
      )
        s.voiceAtV55 = 0;
      decorate(s);
    } catch (e) {
      reportError('caught_error', 'voice-v124', 'decorate', e);
    }
    const result = await baseLoad.apply(this, arguments);
    try {
      decorate(s);
    } catch (e) {
      reportError('caught_error', 'voice-v124', 'decorate', e);
    }
    return result;
  };

  function syncRate() {
    for (const p of players.values()) setRate(p);
    const s = visibleChat();
    if (s)
      for (const cell of s.host.querySelectorAll('[data-voice-message-v55]'))
        if (audioOf(cell) || loaderOf(cell)) draw(cell, s);
  }
  function go(p, act) {
    const saved = entry(p.owner, p.id);
    p.note = '';
    if (act === 'restart') p.done = false;
    p.pending = { t: act === 'resume' && resumable(saved, duration(p)) ? saved.t : 0, play: true };
    if (p.audio.readyState >= 1) applyPending(p);
    else {
      /* Нажатие пользователя: запускаем сразу (так требуют телефоны), место выставится, когда придут данные о записи. */
      if (!p.audio.muted && p.pending.t > 0) {
        p.audio.muted = true;
        p.unmute = true;
        clearTimeout(p.unmuteTimer);
        p.unmuteTimer = setTimeout(() => unmute(p), 4000);
      }
      start(p);
    }
    try {
      p.audio.focus({ preventScroll: true });
    } catch {
      /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
    }
  }
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-voice-act-v124]');
    if (!button || button.disabled) return;
    const cell = button.closest('[data-voice-message-v55]'),
      s = stateOf(cell);
    if (!cell || !s) return;
    event.preventDefault();
    const act = button.dataset.voiceActV124,
      p = players.get(pkey(s, cell.dataset.voiceMessageV55)) || null,
      owner = me();
    if (act === 'toggle') {
      if (p && p.state === 'error') {
        recover(p, true);
        return;
      }
      if (p && p.state === 'ready') {
        if (!p.audio.paused) p.audio.pause();
        else if (p.done) go(p, 'restart');
        else if (!p.touched && resumable(entry(owner, p.id), duration(p))) go(p, 'resume');
        else start(p);
      } else {
        const loader = loaderOf(cell);
        if (loader && !loader.disabled) {
          intents.set(cell, 'resume');
          loader.click();
        }
      }
      return;
    }
    if (act === 'speed') {
      const current = p && Number.isFinite(p.audio.playbackRate) ? p.audio.playbackRate : rateOf(owner);
      const next = SPEEDS[(SPEEDS.indexOf(current) + 1) % SPEEDS.length] || 1;
      update(owner, data => {
        data.rate = next;
      });
      syncRate();
      return;
    }
    if (act === 'retry') {
      if (p) recover(p, true);
      return;
    }
    if (act !== 'resume' && act !== 'restart') return;
    if (p && p.audio.isConnected && p.state !== 'gone') return go(p, act);
    const loader = loaderOf(cell);
    if (!loader || loader.disabled) return;
    intents.set(cell, act);
    cellNotes.delete(cell);
    loader.click();
  });
  document.addEventListener('input', event => {
    if (!event.target.matches?.('.voice-seek-v137')) return;
    const cell = event.target.closest('[data-voice-message-v55]'),
      s = stateOf(cell),
      p = s && players.get(pkey(s, cell.dataset.voiceMessageV55));
    if (!p || stale(p) || p.state !== 'ready') return;
    const value = Number(event.target.value);
    if (Number.isFinite(value)) p.audio.currentTime = Math.max(0, Math.min(value, duration(p)));
    paint(p);
  });
  /* Одновременно звучит одно: чужой звук на странице (предпрослушивание записи, звонок) ставит голосовые на паузу. */
  document.addEventListener(
    'play',
    event => {
      const target = event.target;
      if (!target || typeof target.pause !== 'function') return;
      for (const p of players.values()) if (p.audio === target) return;
      for (const p of players.values()) {
        try {
          if (!p.audio.paused) p.audio.pause();
        } catch {
          /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
        }
      }
    },
    true
  );

  /* ---------- Закрытие переписки, страницы и смена аккаунта ---------- */
  if (typeof cleanupChatV37 === 'function') {
    const base = cleanupChatV37;
    cleanupChatV37 = function () {
      try {
        shutdown();
      } catch (e) {
        reportError('caught_error', 'voice-v124', 'shutdown', e);
      }
      return base.apply(this, arguments);
    };
  }
  const flush = () => {
    for (const p of players.values()) {
      try {
        save(p, true);
      } catch (e) {
        gimmiCore.report('silent_2', 'voice-v124', e);
      }
    }
  };
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  let lastOwner = me();
  setInterval(() => {
    try {
      const owner = me();
      if (owner !== lastOwner) {
        lastOwner = owner;
        shutdown();
        meta.clear();
      }
      const s = visibleChat();
      for (const p of [...players.values()]) {
        if (p.owner !== owner || p.s !== s) {
          retire(p);
          continue;
        }
        if (!p.audio.isConnected) {
          p.missing += 1;
          if (p.missing > 4) retire(p);
          continue;
        }
        if (p.playing) save(p, false);
      }
      if (s) decorate(s);
    } catch {
      /* следующая проверка — через секунду */
    }
  }, 1000);

  window.gimiVoiceV124 = {
    speeds: SPEEDS.slice(),
    get persistent() {
      return diskOk();
    },
    entry: id => entry(me(), id),
    rate: () => rateOf(me())
  };
})();
