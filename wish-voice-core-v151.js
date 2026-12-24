/* ГИММИ 151 (CL-042): желание голосом — окно мастера. Загружается при первом нажатии на микрофон (см. wish-voice-v151.js).
   Пользователь говорит «Хочу купить чёрный iPhone 15 Pro на 256 гигабайт до 70 тысяч рублей в Екатеринбурге» — мастер
   распознаёт речь, разбирает фразу (voice-parse-v151.js), показывает «Я понял так:» с чипами-полями, задаёт уточняющие
   вопросы (бюджет, город, что именно, категория) и заполняет обычную форму желания. Публикует только сам пользователь —
   обычной отправкой формы с предпросмотром и подтверждением (confirmWishV42).
   Распознавание: Web Speech API (Chrome, Safari) → иначе локальная модель Whisper (только по согласию, ~70 МБ) → иначе текст. */
(() => {
  'use strict';
  if (window.__wishVoiceCoreV151) return;
  const ACCEPT = 'gimi_local_speech_download_v135'; // то же согласие, что у расшифровки голосовых в чатах
  const MIC =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 0 0-7 0v6A3.5 3.5 0 0 0 12 15Zm6-3.6a1 1 0 1 0-2 0 4 4 0 0 1-8 0 1 1 0 1 0-2 0 6 6 0 0 0 5 5.9V20H8.5a1 1 0 1 0 0 2h7a1 1 0 1 0 0-2H13v-2.7a6 6 0 0 0 5-5.9Z"/></svg>';
  const SRClass = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const reduced = () => {
    try {
      return matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  };
  const mobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  const secure = () => window.isSecureContext !== false;
  const canWhisper = () =>
    secure() && !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && window.WebAssembly && window.Worker);
  const rub = gimmiCore.rub;
  const dateRu = v =>
    v ? new Date(v + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : '';
  const escH = gimmiCore.esc;
  const parse = t =>
    window.parseWishSpeechV151
      ? window.parseWishSpeechV151(t)
      : { text: t, title: t, missing: ['budget', 'city', 'category'], specs: [], quantity: 1 };
  const ERR = {
    'not-allowed':
      'Нет доступа к микрофону. Разреши микрофон для этого сайта в настройках браузера — или напиши текстом.',
    'service-not-allowed': 'Браузер не разрешил распознавание речи. Разреши микрофон для сайта или напиши текстом.',
    'no-speech': 'Ничего не услышал. Говори чуть ближе к микрофону — или напиши текстом.',
    'audio-capture': 'Микрофон не найден или занят другим приложением.',
    network:
      'Распознавание речи в этом браузере работает через интернет, а связь прервалась. Попробуй ещё раз или напиши текстом.',
    'language-not-supported': 'Браузер не распознаёт русскую речь. Напиши текстом — разберём так же.',
    insecure: 'Микрофон работает только на защищённом соединении (https). Напиши текстом — разберём так же.',
    whisper: 'Не получилось распознать запись на устройстве. Попробуй ещё раз или напиши текстом.',
    start: 'Не удалось включить микрофон. Попробуй ещё раз или напиши текстом.'
  };
  let ui = null,
    s = null;

  /* ---------- Окно мастера ---------- */
  function mount() {
    const root = document.createElement('div');
    root.className = 'wv-v151';
    root.id = 'wishVoiceV151';
    root.innerHTML =
      '<div class="wv-backdrop-v151" data-wv-close></div><section class="wv-sheet-v151" role="dialog" aria-modal="true" aria-labelledby="wvTitleV151"><div class="wv-head-v151"><h2 id="wvTitleV151">Желание голосом</h2><button type="button" class="wv-x-v151" data-wv-close aria-label="Закрыть">×</button></div><div class="wv-body-v151" id="wvBodyV151"></div></section>';
    document.body.append(root);
    root.addEventListener('click', e => {
      if (e.target.closest('[data-wv-close]')) close();
    });
    root.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== 'Tab') return;
      const f = [...root.querySelectorAll('button,input,select,textarea,[tabindex="0"]')].filter(
        n => !n.disabled && n.offsetParent !== null
      );
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) {
        e.preventDefault();
        f[f.length - 1].focus();
      } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) {
        e.preventDefault();
        f[0].focus();
      }
    });
    requestAnimationFrame(() => root.classList.add('in'));
    return { root, body: root.querySelector('#wvBodyV151'), title: root.querySelector('#wvTitleV151') };
  }
  function open(opts = {}) {
    if (ui) close();
    s = {
      source: opts.source || 'home',
      form: opts.form || null,
      parsed: null,
      transcript: '',
      opener: document.activeElement,
      voice: false,
      rec: null,
      meter: null,
      whisper: null,
      timers: []
    };
    ui = mount();
    document.documentElement.classList.add('wv-lock-v151');
    const seed = String(opts.text || '').trim();
    if (seed) {
      s.transcript = seed;
      s.parsed = parse(seed);
      return summary();
    }
    start('wish');
  }
  function close() {
    if (!ui) return;
    stopAll();
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* нет синтеза речи */
    }
    const { root } = ui,
      opener = s?.opener;
    ui = null;
    root.classList.remove('in');
    setTimeout(() => root.remove(), reduced() ? 0 : 220);
    document.documentElement.classList.remove('wv-lock-v151');
    if (opener && opener.isConnected)
      try {
        opener.focus({ preventScroll: true });
      } catch {
        /* элемент исчез */
      }
  }
  function view(html, title) {
    if (!ui) return;
    if (title) ui.title.textContent = title;
    ui.body.innerHTML = html;
    const first = ui.body.querySelector('[data-wv-focus]') || ui.body.querySelector('button,input,select,textarea');
    if (first)
      setTimeout(() => {
        try {
          first.focus({ preventScroll: true });
        } catch {
          /* окно закрыто */
        }
      }, 30);
  }
  const later = (fn, ms) => {
    const t = setTimeout(fn, ms);
    s?.timers.push(t);
    return t;
  };

  /* ---------- Выбор способа: речь браузера → локальная модель → текст ---------- */
  function start(mode) {
    if (!secure()) return failure('insecure', mode);
    if (SRClass()) return listen(mode);
    if (canWhisper()) {
      let agreed = false;
      try {
        agreed = localStorage.getItem(ACCEPT) === '1';
      } catch {
        /* приватный режим */
      }
      return agreed ? whisperRecord(mode) : whisperConsent(mode);
    }
    textMode('В этом браузере нет распознавания речи. Напиши, что хочешь купить, — разберём фразу так же.');
  }
  const QUESTION = {
    wish: 'Скажи, что хочешь купить',
    budget: 'Какой бюджет?',
    city: 'В каком городе?',
    title: 'Что именно ищешь?'
  };
  const EXAMPLE = {
    wish: '«Хочу купить чёрный iPhone 15 Pro на 256 гигабайт до 70 тысяч рублей в Екатеринбурге»',
    budget: '«До семидесяти тысяч»',
    city: '«Екатеринбург»',
    title: '«Детский велосипед на 6 лет»'
  };
  function listenMarkup(mode, status) {
    return `<div class="wv-listen-v151" data-mode="${mode}">
      <div class="wv-orb-v151" aria-hidden="true"><i></i><i></i><i></i><span class="wv-core-v151">${MIC}</span></div>
      <div class="wv-wave-v151" aria-hidden="true">${'<b></b>'.repeat(9)}</div>
      <p class="wv-q-v151">${escH(QUESTION[mode])}</p>
      <p class="wv-live-v151" aria-live="polite" data-wv-live>${escH(status || 'Слушаю…')}</p>
      <p class="wv-hint-v151">Например: ${escH(EXAMPLE[mode])}</p>
      <p class="wv-hint-v151 wv-privacy-v157">Речь распознаёт сервис твоего браузера (Google или Apple). <a href="./privacy.html" target="_blank" rel="noopener">Политика</a></p>
      <div class="wv-row-v151"><button type="button" class="btn" data-wv-stop data-wv-focus>Готово</button><button type="button" class="btn ghost" data-wv-text>Написать текстом</button></div>
    </div>`;
  }
  function bindListen(stop) {
    ui.body.querySelector('[data-wv-stop]').addEventListener('click', stop);
    ui.body.querySelector('[data-wv-text]').addEventListener('click', () => {
      stopAll();
      textMode();
    });
  }
  function listen(mode) {
    stopAll();
    const SR = SRClass();
    let rec;
    try {
      rec = new SR();
    } catch {
      return failure('start', mode);
    }
    s.voice = true;
    rec.lang = 'ru-RU';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let finals = '',
      interim = '',
      error = '',
      silence = 0;
    view(listenMarkup(mode), mode === 'wish' ? 'Желание голосом' : 'Уточнение');
    bindListen(() => {
      try {
        rec.stop();
      } catch {
        /* уже остановлен */
      }
    });
    const live = () => ui?.body.querySelector('[data-wv-live]');
    const quiet = () => {
      clearTimeout(silence);
      silence = later(() => {
        try {
          rec.stop();
        } catch {
          /* уже остановлен */
        }
      }, 2200);
    };
    rec.onaudiostart = () => meterStart(null);
    rec.onspeechstart = () => {
      ui?.root.classList.add('speaking');
      quiet();
    };
    rec.onresult = e => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i],
          t = r[0]?.transcript || '';
        if (r.isFinal) finals += (finals ? ' ' : '') + t.trim();
        else interim += t;
      }
      const el = live();
      if (el) el.textContent = (finals + ' ' + interim).trim() || 'Слушаю…';
      quiet();
    };
    rec.onerror = e => {
      error = e.error || 'start';
    };
    rec.onend = () => {
      clearTimeout(silence);
      meterStop();
      ui?.root.classList.remove('speaking');
      if (!s || s.rec !== rec) return;
      s.rec = null;
      const text = (finals || interim).trim();
      if (text) heard(text, mode);
      else if (error === 'aborted') return;
      else failure(error || 'no-speech', mode);
    };
    s.rec = rec;
    later(() => {
      if (s?.rec === rec)
        try {
          rec.stop();
        } catch {
          /* уже остановлен */
        }
    }, 20000); // не дольше 20 секунд
    try {
      rec.start();
    } catch {
      s.rec = null;
      failure('start', mode);
    }
  }
  function failure(code, mode) {
    stopAll();
    const msg = ERR[code] || 'Не получилось распознать речь. Попробуй ещё раз или напиши текстом.';
    const retry = !['not-allowed', 'service-not-allowed', 'insecure', 'language-not-supported'].includes(code);
    const local = code === 'network' && canWhisper();
    view(
      `<div class="wv-msg-v151" role="alert"><p>${escH(msg)}</p></div><div class="wv-row-v151">${retry ? '<button type="button" class="btn" data-wv-retry data-wv-focus>Попробовать ещё раз</button>' : ''}${local ? '<button type="button" class="btn ghost" data-wv-local>Распознать на устройстве (~70 МБ)</button>' : ''}<button type="button" class="btn ghost" data-wv-text>Написать текстом</button>${s?.parsed ? '<button type="button" class="btn ghost" data-wv-back>Назад к сводке</button>' : ''}</div>`,
      'Желание голосом'
    );
    ui.body.querySelector('[data-wv-retry]')?.addEventListener('click', () => listen(mode));
    ui.body.querySelector('[data-wv-local]')?.addEventListener('click', () => whisperConsent(mode));
    ui.body.querySelector('[data-wv-text]').addEventListener('click', () => textMode());
    ui.body.querySelector('[data-wv-back]')?.addEventListener('click', summary);
  }

  /* ---------- Индикатор громкости: AnalyserNode (на компьютере и при записи для локальной модели) ---------- */
  async function meterStart(stream) {
    if (!ui || reduced()) return;
    const box = ui.root;
    const bars = [...box.querySelectorAll('.wv-wave-v151 b')];
    let own = false;
    try {
      // На телефонах второй захват микрофона мешает распознаванию браузера — там волна идёт от событий речи.
      if (!stream) {
        if (mobile() || !navigator.mediaDevices?.getUserMedia) return;
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true }
        });
        own = true;
      }
      if (!ui || !s) {
        if (own) stream.getTracks().forEach(t => t.stop());
        return;
      }
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx(),
        src = ctx.createMediaStreamSource(stream),
        an = ctx.createAnalyser();
      an.fftSize = 256;
      an.smoothingTimeConstant = 0.7;
      src.connect(an);
      const time = new Uint8Array(an.fftSize),
        freq = new Uint8Array(an.frequencyBinCount);
      const m = { ctx, stream: own ? stream : null, raf: 0, level: 0 };
      s.meter = m;
      box.classList.add('metered');
      const tick = () => {
        if (s?.meter !== m) return;
        an.getByteTimeDomainData(time);
        an.getByteFrequencyData(freq);
        let sum = 0;
        for (const v of time) {
          const x = (v - 128) / 128;
          sum += x * x;
        }
        const rms = Math.sqrt(sum / time.length);
        m.level = m.level * 0.6 + Math.min(1, rms * 5) * 0.4;
        box.style.setProperty('--lvl', m.level.toFixed(3));
        const mid = (bars.length - 1) / 2; // симметричная волна: низкие частоты в центре, высокие — к краям
        bars.forEach((b, i) => {
          const d = Math.abs(i - mid),
            v = freq[2 + Math.round(d * 4)] / 255;
          b.style.setProperty('--b', Math.max(0.12, v * 0.75 + m.level * (1 - d / (mid + 1)) * 0.5).toFixed(2));
        });
        m.raf = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      if (own && stream) stream.getTracks().forEach(t => t.stop());
    }
  }
  function meterStop() {
    const m = s?.meter;
    if (!m) return;
    s.meter = null;
    cancelAnimationFrame(m.raf);
    m.stream?.getTracks().forEach(t => t.stop());
    m.ctx.close?.().catch?.(() => {});
    ui?.root.classList.remove('metered');
    ui?.root.style.removeProperty('--lvl');
  }
  function stopAll() {
    if (!s) return;
    s.timers.forEach(clearTimeout);
    s.timers = [];
    if (s.rec) {
      const r = s.rec;
      s.rec = null;
      try {
        r.abort();
      } catch {
        /* уже остановлен */
      }
    }
    meterStop();
    if (s.whisper) {
      const w = s.whisper;
      s.whisper = null;
      w.cancelled = true;
      try {
        w.recorder?.state === 'recording' && w.recorder.stop();
      } catch {
        /* уже остановлен */
      }
      w.stream?.getTracks().forEach(t => t.stop());
    }
  }

  /* ---------- Локальная модель Whisper (если браузер не распознаёт речь сам) ---------- */
  function whisperConsent(mode) {
    stopAll();
    view(
      `<div class="wv-msg-v151"><p><b>В этом браузере нет встроенного распознавания речи.</b></p><p>Можно распознать речь прямо на устройстве: один раз загрузится модель около <b>70 МБ</b> (лучше по Wi‑Fi), дальше она хранится в браузере. Запись никуда не отправляется.</p></div>
      <div class="wv-row-v151"><button type="button" class="btn" data-wv-agree data-wv-focus>Скачать модель и говорить</button><button type="button" class="btn ghost" data-wv-text>Написать текстом</button></div>`,
      'Желание голосом'
    );
    ui.body.querySelector('[data-wv-agree]').addEventListener('click', () => {
      try {
        localStorage.setItem(ACCEPT, '1');
      } catch {
        /* согласие только на эту вкладку */
      }
      whisperRecord(mode);
    });
    ui.body.querySelector('[data-wv-text]').addEventListener('click', () => textMode());
  }
  async function whisperRecord(mode) {
    stopAll();
    const w = { cancelled: false, chunks: [] };
    s.whisper = w;
    s.voice = true;
    view(listenMarkup(mode, 'Говори — запись остановится после паузы'), 'Желание голосом');
    bindListen(() => {
      try {
        w.recorder?.state === 'recording' && w.recorder.stop();
      } catch {
        /* уже остановлен */
      }
    });
    try {
      w.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true }
      });
      if (w.cancelled) {
        w.stream.getTracks().forEach(t => t.stop());
        return;
      }
      const type =
        ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find(t =>
          window.MediaRecorder.isTypeSupported?.(t)
        ) || '';
      w.recorder = new MediaRecorder(w.stream, type ? { mimeType: type } : undefined);
      w.recorder.ondataavailable = e => {
        if (e.data?.size) w.chunks.push(e.data);
      };
      const done = new Promise(r => {
        w.recorder.onstop = r;
      });
      w.recorder.start(250);
      meterStart(w.stream);
      // Остановка по тишине: после начала речи 1,8 с тихо — стоп; без речи 8 с — стоп; максимум 20 с.
      let spoke = false,
        quietSince = 0;
      const t0 = Date.now();
      const watch = setInterval(() => {
        const lvl = s?.meter?.level ?? 0.2,
          now = Date.now();
        if (lvl > 0.08) {
          spoke = true;
          quietSince = 0;
        } else if (!quietSince) quietSince = now;
        if ((spoke && quietSince && now - quietSince > 1800) || (!spoke && now - t0 > 8000) || now - t0 > 20000) {
          clearInterval(watch);
          try {
            w.recorder.state === 'recording' && w.recorder.stop();
          } catch {
            /* уже остановлен */
          }
        }
      }, 150);
      s.timers.push(watch);
      await done;
      clearInterval(watch);
      meterStop();
      w.stream.getTracks().forEach(t => t.stop());
      if (w.cancelled || s?.whisper !== w) return;
      const blob = new Blob(w.chunks, { type: w.recorder.mimeType || type || 'audio/webm' });
      if (blob.size < 800) return failure('no-speech', mode);
      view(
        `<div class="wv-busy-v151" role="status"><span class="wv-spin-v151" aria-hidden="true"></span><p data-wv-progress>Готовим запись…</p></div><div class="wv-row-v151"><button type="button" class="btn ghost" data-wv-cancel>Отмена</button></div>`,
        'Распознаём на устройстве'
      );
      ui.body.querySelector('[data-wv-cancel]').addEventListener('click', () => {
        w.cancelled = true;
        w.client?.stop();
        textMode();
      });
      const mod = await import('./stt/client-v135.js?v=164');
      if (w.cancelled) return;
      const samples = await mod.decodeVoice(await blob.arrayBuffer());
      w.client = new mod.LocalSpeechClient();
      const text = await w.client.transcribe(samples, p => {
        const el = ui?.body.querySelector('[data-wv-progress]');
        if (!el) return;
        const pct = p.phase === 'model' && p.fileTotal > 0 ? Math.round((p.fileLoaded / p.fileTotal) * 100) : null;
        el.textContent =
          p.phase === 'model' ? 'Загружаем модель' + (pct != null ? ' · ' + pct + '%' : '') + '…' : 'Распознаём речь…';
      });
      w.client.stop();
      if (w.cancelled || s?.whisper !== w) return;
      s.whisper = null;
      const clean = String(text || '').trim();
      clean ? heard(clean, mode) : failure('no-speech', mode);
    } catch (e) {
      if (w.cancelled) return;
      w.stream?.getTracks().forEach(t => t.stop());
      failure(
        e?.name === 'NotAllowedError' ? 'not-allowed' : e?.name === 'NotFoundError' ? 'audio-capture' : 'whisper',
        mode
      );
    }
  }

  /* ---------- Текстовый ввод (резервный вариант всегда доступен) ---------- */
  function textMode(note) {
    stopAll();
    view(
      `${note ? `<p class="wv-note-v151">${escH(note)}</p>` : ''}<form class="wv-textform-v151" novalidate><label class="fieldlabel" for="wvTextV151">Напиши, что хочешь</label>
      <textarea class="field" id="wvTextV151" rows="3" maxlength="400" data-wv-focus placeholder="Например: хочу чёрный iPhone 15 Pro на 256 ГБ до 70 тысяч в Екатеринбурге">${escH(s.transcript)}</textarea>
      <div class="wv-row-v151"><button type="submit" class="btn">Разобрать</button>${(SRClass() || canWhisper()) && secure() ? '<button type="button" class="btn ghost" data-wv-voice>' + uiIcon('mic') + 'Сказать голосом</button>' : ''}</div></form>`,
      'Желание словами'
    );
    const form = ui.body.querySelector('form');
    form.addEventListener('submit', e => {
      e.preventDefault();
      const t = form.querySelector('textarea').value.trim();
      if (t.length < 3) {
        toast('Напиши хотя бы пару слов о желании');
        return;
      }
      heard(t, 'wish', true);
    });
    ui.body.querySelector('[data-wv-voice]')?.addEventListener('click', () => start('wish'));
  }

  /* ---------- Разбор услышанного ---------- */
  function heard(text, mode, typed) {
    if (!s) return;
    if (typed) s.voice = false;
    if (mode === 'wish' || !s.parsed) {
      s.transcript = text;
      s.parsed = parse(text);
    } else if (mode === 'budget') {
      const b = window.parseBudgetV151?.(text);
      if (b?.budget) {
        s.parsed.budget = b.budget;
        s.parsed.budgetMin = b.budgetMin;
      } else toast('Не расслышал сумму — выбери вариант или введи цифрами');
    } else if (mode === 'city') {
      const c = window.parseCityV151?.(text);
      if (c) s.parsed.city = c;
      else toast('Не узнал город — выбери вариант или впиши его');
    } else if (mode === 'title') {
      const p = parse(text);
      s.parsed.title = p.title || text.slice(0, 120);
      s.parsed.model = p.model || s.parsed.title;
      if (!s.parsed.category && p.category) s.parsed.category = p.category;
    }
    refreshMissing();
    summary();
  }
  function refreshMissing() {
    const p = s.parsed,
      m = [];
    if (!p.title || p.title.length < 3) m.push('title');
    if (!p.budget) m.push('budget');
    if (!p.city) m.push('city');
    if (!p.category) m.push('category');
    p.missing = m;
  }

  /* ---------- Сводка «Я понял так:» ---------- */
  const LABEL = {
    title: 'Что',
    category: 'Категория',
    budget: 'Бюджет',
    city: 'Город',
    condition: 'Состояние',
    deadline: 'Срок',
    quantity: 'Количество',
    specs: 'Характеристики'
  };
  function chipValue(k, p) {
    switch (k) {
      case 'title':
        return p.title;
      case 'category':
        return p.category;
      case 'budget':
        return p.budget
          ? p.budgetMin
            ? 'от ' + rub(p.budgetMin) + ' до ' + rub(p.budget)
            : 'до ' + rub(p.budget)
          : '';
      case 'city':
        return p.city;
      case 'condition':
        return p.condition;
      case 'deadline':
        return p.deadlineDate ? (p.urgent ? 'срочно · ' : '') + 'до ' + dateRu(p.deadlineDate) : '';
      case 'quantity':
        return Number(p.quantity) > 1 ? p.quantity + ' шт.' : '';
      case 'specs':
        return (p.specs || [])
          .filter(x => !/ [ГТ]Б$/.test(x) || /ОЗУ/.test(x))
          .filter(x => !x.startsWith('цвет: ') || !p.title.includes(x.slice(6)))
          .join(', ');
    }
    return '';
  }
  function ask(p) {
    const k = p.missing.find(x => ['title', 'budget', 'city', 'category'].includes(x));
    if (!k) return '';
    const voice = (SRClass() || canWhisper()) && secure();
    if (k === 'title')
      return `<div class="wv-ask-v151" data-ask="title"><p class="wv-ask-q-v151">Что именно ищешь?</p><div class="wv-sugg-v151"><button type="button" class="wv-s-v151" data-wv-edit="title">Вписать</button>${voice ? `<button type="button" class="wv-s-v151 mic" data-wv-say="title">${MIC}<span>Ответить голосом</span></button>` : ''}</div></div>`;
    if (k === 'budget') {
      const base = [5000, 15000, 30000, 70000, 150000];
      return `<div class="wv-ask-v151" data-ask="budget"><p class="wv-ask-q-v151">Какой бюджет?</p><div class="wv-sugg-v151" role="group" aria-label="Варианты бюджета">${base.map(v => `<button type="button" class="wv-s-v151" data-wv-budget="${v}">до ${rub(v)}</button>`).join('')}<button type="button" class="wv-s-v151" data-wv-edit="budget">Своя сумма</button>${voice ? `<button type="button" class="wv-s-v151 mic" data-wv-say="budget">${MIC}<span>Голосом</span></button>` : ''}</div></div>`;
    }
    if (k === 'city') {
      const list = [
        ...new Set(
          [
            typeof profile !== 'undefined' && profile?.city,
            'Москва',
            'Санкт-Петербург',
            'Екатеринбург',
            'Новосибирск',
            'Казань'
          ].filter(Boolean)
        )
      ].slice(0, 5);
      return `<div class="wv-ask-v151" data-ask="city"><p class="wv-ask-q-v151">В каком городе?</p><div class="wv-sugg-v151" role="group" aria-label="Варианты города">${list.map(c => `<button type="button" class="wv-s-v151" data-wv-city="${escH(c)}">${escH(c)}</button>`).join('')}<button type="button" class="wv-s-v151" data-wv-edit="city">Другой</button>${voice ? `<button type="button" class="wv-s-v151 mic" data-wv-say="city">${MIC}<span>Голосом</span></button>` : ''}</div></div>`;
    }
    return `<div class="wv-ask-v151" data-ask="category"><p class="wv-ask-q-v151">В какой категории искать?</p><div class="wv-sugg-v151"><button type="button" class="wv-s-v151" data-wv-edit="category">Выбрать категорию</button></div></div>`;
  }
  function summary() {
    if (!ui || !s?.parsed) return;
    stopAll();
    refreshMissing();
    const p = s.parsed,
      important = ['title', 'category', 'budget', 'city'];
    const chips = Object.keys(LABEL)
      .map(k => {
        const v = chipValue(k, p),
          miss = !v && important.includes(k);
        if (!v && !miss) return '';
        return `<button type="button" class="wv-chip-v151${miss ? ' miss' : ''}" data-wv-edit="${k}" aria-label="${escH(LABEL[k])}: ${escH(v || 'не указано')}. Изменить"><small>${LABEL[k]}</small><b>${escH(v || 'Добавить')}</b></button>`;
      })
      .join('');
    const optional = ['condition', 'deadline', 'quantity']
      .filter(k => !chipValue(k, p))
      .map(k => `<button type="button" class="wv-add-v151" data-wv-edit="${k}">＋ ${LABEL[k].toLowerCase()}</button>`)
      .join('');
    view(
      `<div class="wv-sum-v151">
      ${s.transcript ? `<p class="wv-heard-v151"><span>Ты ${s.voice ? 'сказал' : 'написал'}:</span> «${escH(s.transcript)}»</p>` : ''}
      <h3 class="wv-got-v151">Я понял так:</h3>
      <div class="wv-chips-v151">${chips}</div>
      ${optional ? `<div class="wv-more-v151">${optional}</div>` : ''}
      <div data-wv-editor hidden></div>
      ${ask(p)}
      <div class="wv-row-v151 wv-final-v151"><button type="button" class="btn primary-v56" data-wv-apply ${p.title ? '' : 'disabled'} data-wv-focus>Заполнить форму желания</button><button type="button" class="btn ghost" data-wv-again>${s.voice ? 'Сказать заново' : 'Изменить текст'}</button></div>
      <p class="wv-safe-v151">Ничего не публикуется само: дальше ты проверишь форму и подтвердишь публикацию.</p>
    </div>`,
      'Проверь желание'
    );
    const b = ui.body;
    b.querySelectorAll('[data-wv-edit]').forEach(x => x.addEventListener('click', () => editor(x.dataset.wvEdit)));
    b.querySelectorAll('[data-wv-budget]').forEach(x =>
      x.addEventListener('click', () => {
        p.budget = Number(x.dataset.wvBudget);
        p.budgetMin = null;
        summary();
      })
    );
    b.querySelectorAll('[data-wv-city]').forEach(x =>
      x.addEventListener('click', () => {
        p.city = x.dataset.wvCity;
        summary();
      })
    );
    b.querySelectorAll('[data-wv-say]').forEach(x => x.addEventListener('click', () => start(x.dataset.wvSay)));
    b.querySelector('[data-wv-apply]').addEventListener('click', apply);
    b.querySelector('[data-wv-again]').addEventListener('click', () => (s.voice ? start('wish') : textMode()));
    // Уточняющий вопрос голосом — только если человек сам начал говорить, и без анимаций/звука в «меньше движения» нет нужды отключать.
    const q = b.querySelector('.wv-ask-q-v151');
    if (q && s.voice && s.lastAsked !== q.textContent && window.speechSynthesis && window.SpeechSynthesisUtterance) {
      s.lastAsked = q.textContent;
      try {
        const u = new SpeechSynthesisUtterance(q.textContent);
        u.lang = 'ru-RU';
        u.rate = 1.05;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      } catch {
        /* синтез речи недоступен */
      }
    }
  }
  function categoryOptionsMarkup(selected) {
    if (typeof categoryTree === 'undefined') return '';
    return (
      '<option value="">Выбери категорию</option>' +
      categoryTree
        .map(
          ([icon, name, kids]) =>
            `<optgroup label="${escH(icon + ' ' + name)}"><option value="${escH(name)}"${selected === name ? ' selected' : ''}>${escH(name)} — весь раздел</option>${kids.map(k => `<option value="${escH(k)}"${selected === k ? ' selected' : ''}>${escH(k)}</option>`).join('')}</optgroup>`
        )
        .join('')
    );
  }
  function editor(k) {
    const host = ui?.body.querySelector('[data-wv-editor]');
    if (!host) return;
    const p = s.parsed;
    const today = new Date();
    const min = today.toISOString().slice(0, 10);
    const field = {
      title: `<input class="field" name="v" maxlength="120" minlength="4" value="${escH(p.title)}" required>`,
      category: `<select class="field" name="v" required>${categoryOptionsMarkup(p.category)}</select>`,
      budget: `<input class="field" name="v" type="number" inputmode="numeric" min="1" max="1000000000" step="1" value="${escH(p.budget || '')}" placeholder="Например, 70000" required>`,
      city: `<input class="field" name="v" maxlength="100" value="${escH(p.city)}" required>`,
      condition: `<select class="field" name="v"><option value="">Не указано</option>${['Новое', 'Б/у', 'Не имеет значения'].map(v => `<option${p.condition === v ? ' selected' : ''}>${v}</option>`).join('')}</select>`,
      deadline: `<input class="field" name="v" type="date" min="${min}" value="${escH(p.deadlineDate || '')}">`,
      quantity: `<input class="field" name="v" type="number" min="1" max="10000" step="1" value="${escH(p.quantity || 1)}">`,
      specs: `<input class="field" name="v" maxlength="120" value="${escH(chipValue('specs', p))}">`
    }[k];
    host.hidden = false;
    host.innerHTML = `<form class="wv-edit-v151"><label class="fieldlabel" for="wvEditV151">${escH(LABEL[k])}</label>${field.replace('name="v"', 'name="v" id="wvEditV151"')}<div class="wv-row-v151"><button class="btn" type="submit">Сохранить</button><button class="btn ghost" type="button" data-wv-cancel>Отмена</button></div></form>`;
    const form = host.querySelector('form'),
      input = form.elements.v;
    form.querySelector('[data-wv-cancel]').addEventListener('click', () => {
      host.hidden = true;
      host.innerHTML = '';
    });
    form.addEventListener('submit', e => {
      e.preventDefault();
      const v = String(input.value || '').trim();
      if (k === 'title') {
        if (v.length < 4) return toast('Название — от 4 символов');
        p.title = v;
        p.model = v;
        if (!p.category) p.category = window.guessWishCategoryV151?.(v) || '';
      } else if (k === 'category') p.category = v;
      else if (k === 'budget') {
        const n = Math.round(Number(v));
        if (!(n >= 1 && n <= 1e9)) return toast('Проверь сумму');
        p.budget = n;
        p.budgetMin = null;
      } else if (k === 'city') {
        if (v.length < 2) return toast('Впиши город');
        p.city = window.parseCityV151?.(v) || v;
      } else if (k === 'condition') p.condition = v;
      else if (k === 'deadline') {
        p.deadlineDate = v;
        p.deadlineDays = v ? Math.max(1, Math.round((new Date(v + 'T12:00:00') - today) / 864e5)) : null;
        p.urgent = false;
      } else if (k === 'quantity') {
        const n = Math.round(Number(v));
        if (!(n >= 1 && n <= 10000)) return toast('Количество — от 1 до 10 000');
        p.quantity = n;
      } else if (k === 'specs') {
        p.specs = v ? [v] : [];
        p.extraSpecs = v;
      }
      summary();
    });
    setTimeout(() => {
      try {
        input.focus();
      } catch {
        /* окно закрыто */
      }
    }, 20);
  }

  /* ---------- Перенос в обычную форму желания ---------- */
  function setField(form, name, value) {
    const el = form.elements[name];
    if (!el || el.disabled || value == null || value === '') return false;
    if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === String(value))) return false;
    el.value = String(value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  function fillForm(form, p) {
    setField(form, 'title', p.title);
    setWishCategory(form, p.category);
    setField(form, 'budget', p.budget);
    setField(form, 'city', p.city);
    if (Number(p.quantity) > 1) setField(form, 'quantity', p.quantity);
    if (p.deadlineDays) setField(form, 'valid_for_days', [7, 14, 30, 90].find(n => n >= p.deadlineDays) || 90);
    const extra = [],
      specsLeft = [];
    const phone = typeof isPhoneModelCategory === 'function' && isPhoneModelCategory(p.category);
    if (!setField(form, 'detail_condition', p.condition) && p.condition)
      extra.push('Состояние: ' + p.condition.toLowerCase());
    if (!setField(form, 'detail_deadline', p.deadlineDate) && p.deadlineDate)
      extra.push('Нужно до ' + dateRu(p.deadlineDate));
    if (p.urgent) extra.push('Нужно срочно');
    // Модель — только когда в речи есть бренд («iPhone 15 Pro», «Toyota Камри»): «стиральная машина» моделью не станет.
    if (p.brand) {
      setField(form, 'detail_brand', p.brand);
      setField(
        form,
        'detail_model',
        String(p.model || '')
          .replace(new RegExp('^' + p.brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+', 'i'), '')
          .slice(0, 120)
      );
    }
    if (p.storage && !(phone && setField(form, 'detail_storage', p.storage))) specsLeft.push(p.storage);
    if (p.ram) specsLeft.push('ОЗУ ' + p.ram);
    if (p.color) specsLeft.push('цвет ' + p.color);
    if (p.diagonal) specsLeft.push('диагональ ' + p.diagonal);
    if (p.tire) specsLeft.push(p.tire);
    if (p.extraSpecs) specsLeft.push(p.extraSpecs);
    if (!setField(form, 'detail_size', p.size) && p.size) specsLeft.push('размер ' + p.size);
    if (!setField(form, 'detail_year', p.year) && p.year) specsLeft.push('год выпуска от ' + p.year);
    if (!setField(form, 'detail_mileage', p.mileage) && p.mileage) specsLeft.push('пробег до ' + p.mileage + ' км');
    const specs = [...new Set(specsLeft)].join(', ').slice(0, 120);
    if (specs && !setField(form, 'detail_specs', specs)) extra.push('Характеристики: ' + specs);
    if (p.budgetMin) extra.push('Рассматриваю варианты от ' + rub(p.budgetMin));
    if (Number(p.quantity) > 1 && !form.elements.quantity?.value) extra.push('Количество: ' + p.quantity + ' шт.');
    const desc = form.elements.description;
    if (desc && extra.length) {
      const lines = extra.filter(x => !desc.value.includes(x));
      if (lines.length) setField(form, 'description', [desc.value.trim(), lines.join('\n')].filter(Boolean).join('\n'));
    }
    const adv = form.querySelector('#wishAdvancedV36');
    if (adv) adv.open = true;
    form.querySelector('.wv-filled-v151')?.remove();
    const note = document.createElement('div');
    note.className = 'wv-filled-v151';
    note.setAttribute('role', 'status');
    note.innerHTML = `<b>${uiIcon('mic')}Заполнено по фразе</b><span>«${escH((s.transcript || p.title).slice(0, 160))}». Проверь поля — опубликуем только после твоего подтверждения.</span>`;
    form.prepend(note);
    return true;
  }
  function apply() {
    const p = s.parsed;
    if (!p?.title) return editor('title');
    let form = s.form && s.form.isConnected ? s.form : null;
    const keep = { ...p },
      transcript = s.transcript;
    if (!form) {
      const prefill = {
        title: p.title,
        category: p.category,
        city: p.city,
        budget: p.budget,
        quantity: p.quantity > 1 ? p.quantity : 1
      };
      close();
      if (typeof openRequest !== 'function') return;
      openRequest(prefill);
      form = document.querySelector('#modal form[data-on-submit*="createRequest"]');
      if (!form) return; // нужен вход — форма откроется после него
      s = { parsed: keep, transcript, timers: [] };
      fillForm(form, keep);
      s = null;
    } else {
      fillForm(form, p);
      close();
    }
    toast('Форма заполнена. Проверь поля — опубликуем только после подтверждения');
    try {
      form.elements.title.focus({ preventScroll: true });
      form.scrollIntoView?.({ block: 'start' });
    } catch {
      /* форма закрыта */
    }
  }

  window.__wishVoiceCoreV151 = { open, close };
  window.closeWishVoiceV151 = close;
})();
