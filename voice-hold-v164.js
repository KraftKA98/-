// ГИММИ (новый аудит, п. 434): голосовое сообщение удержанием — зажал, сказал, отпустил.
//  · удержание микрофона (дольше 220 мс) — запись: круг растёт под пальцем и дышит от громкости, рядом время;
//  · отпустил — сообщение встаёт в переписку, 5 секунд есть «Отменить отправку»; до их конца на сервер ничего не уходит;
//  · влево — отмена, микрофон сразу выключен; вверх — запись закреплена: «Удалить», «Прослушать», «Отправить»;
//  · короткое нажатие и клавиатура — прежний путь: запись, «Остановить», прослушивание (voice-v55.js);
//  · короче секунды не уходит; входящий звонок, прерванное касание — запись остаётся и ждёт прослушивания;
//    нет сети — сообщение ждёт в переписке: «Повторить» или само, когда связь вернётся (пока страница открыта).
// Сама запись, пределы, пути и функция сервера — прежние (voice-v55.js). Загружается с открытой перепиской.
(() => {
  'use strict';
  const M = window.gimmiMotion, H = gimmiCore.html, HOLD = 220, WAIT = 5000, SIZE = 240; // SIZE — «размер» жеста для общего порога
  const BUCKET = 'hochu-voice-v55', BODY = '\u{1F3A4} Голосовое сообщение'; // та же подпись, что ставит сервер
  gimmiCore.style('voice-hold-v164',
    '[data-voice-start-v55]{touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}' +
      '.g-hold{position:fixed;z-index:30;box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-height:52px;padding:4px 12px;border-radius:var(--g-radius-md,14px);background:var(--g-surface);color:var(--g-ink);box-shadow:0 0 0 1px var(--g-line)}' +
      '.g-hold-time{font-weight:600;font-variant-numeric:tabular-nums}.g-hold-time::before{content:"";display:inline-block;width:10px;height:10px;margin-inline-end:8px;border-radius:50%;background:var(--g-danger)}' +
      '.g-hold-hint{flex:1;color:var(--g-muted);font-size:var(--fs-14)}.g-hold-lock{position:absolute;right:46px;bottom:calc(100% + 52px);padding:8px 12px;border-radius:var(--g-radius-md,14px);background:var(--g-surface);box-shadow:0 0 0 1px var(--g-line);font-size:var(--fs-14)}' +
      '.g-hold-dot{position:absolute;width:44px;height:44px;display:grid;place-items:center;border-radius:50%;background:var(--g-green);color:var(--g-surface);font-size:var(--fs-22)}' +
      '.g-hold.is-locked{padding:10px 12px}.g-hold.is-locked .g-hold-hint{flex:1 0 60%}.g-hold.is-locked .btn{flex:1 1 auto;min-height:44px;padding:0 10px}' +
      '.g-hold-wait{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px}.g-hold-wait .mini-link{min-height:44px}.g-hold-line{height:3px;margin-top:4px;border-radius:3px;background:currentColor;opacity:.7;transform-origin:0 50%}', 'screens');

  /* ---------- Запись ---------- */
  let now = null; // текущее удержание: { d, held, how, pane }
  const tell = text => toast(text);
  const live = h => now === h && voiceDraftV55 === h.d && h.d?.phase === 'recording';
  function close(h) {
    h.pane?.remove();
    h.pane = null;
    if (now === h) now = null;
  }
  const drop = (h, why) => {
    close(h);
    if (voiceDraftV55 && voiceDraftV55 === h.d) cleanupVoiceV55();
    if (why) tell(why);
  };
  const stop = (h, how) => { h.how = how; stopVoiceV55(h.d); };
  function begin(h) {
    h.held = true;
    now = h;
    navigator.vibrate?.(12);
    void startVoiceV55(h.kind, h.id, h.form, d => phase(h, d));
  }
  /* voice-v55.js сообщает о каждом шаге записи вместо своей панели. */
  function phase(h, d) {
    h.d = d;
    if (d.phase === 'permission') return;
    if (d.phase === 'recording') {
      /* Телефон спросил разрешение и прервал удержание: микрофон выключаем и объясняем, что делать теперь. */
      if (!h.held) return drop(h, 'Микрофон разрешён. Теперь зажми кнопку и говори');
      return show(h);
    }
    close(h);
    if (h.how === 'send') return queue(h, d);
    /* «Прослушать», звонок, прерванное касание — прежняя панель с готовой записью */
    d.held = null;
    voicePanelV55(d);
    if (h.how !== 'listen') tell('Запись прервалась, но сохранилась — прослушай и отправь');
  }
  function place(h) {
    const b = h.button.parentElement.getBoundingClientRect(), s = h.pane.style;
    s.left = b.left + 'px';
    s.width = b.width + 'px';
    s.bottom = innerHeight - b.bottom - 4 + 'px';
    /* круг — ровно под пальцем, где бы ни стояла кнопка */
    const at = h.button.getBoundingClientRect(), box = h.pane.getBoundingClientRect(), dot = h.pane.querySelector('.g-hold-dot').style;
    dot.left = at.left + at.width / 2 - box.left - 22 + 'px';
    dot.top = at.top + at.height / 2 - box.top - 22 + 'px';
  }
  function show(h) {
    const pane = (h.pane = document.createElement('section'));
    pane.className = 'g-hold';
    pane.setAttribute('aria-label', 'Запись голосового');
    pane.innerHTML = String(H`<span class="g-hold-time" aria-hidden="true">0:00</span><span class="g-hold-hint" role="status">‹ Отмена</span><span class="g-hold-lock" aria-hidden="true">↑ Закрепить</span><span class="g-hold-dot" aria-hidden="true"></span>`);
    pane.querySelector('.g-hold-dot').innerHTML = h.button.innerHTML;
    h.form.append(pane);
    place(h);
    const time = pane.querySelector('.g-hold-time'), dot = pane.querySelector('.g-hold-dot'), loud = meter(h.d.stream), calm = M.still();
    h.dx = h.dy = 0;
    let size = 1;
    const frame = () => {
      if (!live(h)) {
        loud.off();
        if (voiceDraftV55 !== h.d) close(h); // запись убрали снаружи: закрыли переписку, вышли из аккаунта
        return;
      }
      const text = voiceFormatV55(performance.now() - h.d.started);
      if (time.textContent !== text) time.textContent = text;
      if (dot.isConnected) {
        size += (1.5 + (calm ? 0 : loud.get() * 1.1) - size) * 0.25;
        dot.style.transform = `translate(${Math.min(0, h.dx)}px,${Math.min(0, h.dy)}px) scale(${size.toFixed(3)})`;
      }
      requestAnimationFrame(frame);
    };
    frame();
  }
  /* Громкость 0…1. Нет звукового анализа — круг просто больше, запись от этого не зависит. */
  function meter(stream) {
    try {
      const audio = new AudioContext(), look = audio.createAnalyser(), data = new Uint8Array((look.fftSize = 512));
      audio.createMediaStreamSource(stream).connect(look);
      return {
        get() { look.getByteTimeDomainData(data); let sum = 0; for (const x of data) sum += ((x - 128) / 128) ** 2; return Math.min(1, Math.sqrt(sum / data.length) * 4); },
        off() { void audio.close(); }
      };
    } catch (error) {
      gimmiCore.report('voice-meter', 'voice-hold-v164', error);
      return { get: () => 0, off() {} };
    }
  }
  function lock(h) {
    h.locked = true;
    navigator.vibrate?.(12);
    const pane = h.pane;
    pane.classList.add('is-locked');
    pane.querySelector('.g-hold-lock').remove();
    pane.querySelector('.g-hold-dot').remove();
    pane.querySelector('.g-hold-hint').textContent = 'Запись закреплена — говори';
    pane.insertAdjacentHTML('beforeend', String(H`<button type="button" class="btn ghost" data-action="voice-hold" data-do="drop">Удалить</button><button type="button" class="btn ghost" data-action="voice-hold" data-do="listen">Прослушать</button><button type="button" class="btn primary-v56" data-action="voice-hold" data-do="send">Отправить</button>`));
    pane.querySelector('[data-do=send]').focus({ preventScroll: true });
  }
  gimmiCore.actions.on('voice-hold', el => {
    const h = now, what = el.dataset.do;
    if (!h) return;
    if (what === 'drop') drop(h, 'Запись удалена');
    else if (what === 'send' && short(h)) drop(h, 'Слишком коротко — скажи хотя бы слово');
    else stop(h, what);
  });
  const short = h => performance.now() - h.d.started < 1000;

  /* ---------- Кнопка ---------- */
  function bind(button, kind, id, form) {
    let h = null, timer = 0;
    button.title = 'Зажми и говори — отпустишь, и сообщение уйдёт. Короткое нажатие — запись с прослушиванием';
    button.addEventListener('contextmenu', e => { if (h) e.preventDefault(); });
    M.drag(button, {
      now: true, mouse: true,
      can: () => !voiceDraftV55 && chatDraftV30?.form !== form && !button.disabled,
      start() {
        h = { kind, id, form, button, held: false };
        const mine = h;
        timer = setTimeout(() => begin(mine), HOLD);
      },
      move(dx, dy) {
        if (!h?.pane || h.locked || now !== h) return;
        h.dx = Math.abs(dx) > Math.abs(dy) ? dx : 0;
        h.dy = h.dx ? 0 : dy;
        if (gimmiCore.flung(-h.dx, 0, SIZE)) { drop(h, 'Запись отменена'); h = null; }
        else if (gimmiCore.flung(-h.dy, 0, SIZE)) lock(h);
      },
      end({ dx, vx, lost }) {
        const own = h;
        h = null;
        clearTimeout(timer);
        if (!own) return true;
        if (!own.held) return false; // короткое нажатие — прежняя запись по кнопке
        own.held = false;
        if (own.locked || !live(own)) return true;
        if (lost && !short(own)) stop(own, '');
        else if (!lost && gimmiCore.flung(-dx, -vx, SIZE)) drop(own, 'Запись отменена');
        else if (short(own)) drop(own, 'Слишком коротко: держи кнопку, пока говоришь');
        else stop(own, 'send');
        return true;
      }
    });
    for (const x of waits) if (x.kind === kind && x.id === id) draw(x);
  }

  /* ---------- Пять секунд на отмену и отправка ---------- */
  const waits = new Set();
  const chat = x => { const s = getChatStateV37(x.kind, x.id); return s && validChatV37(s) ? s : null; };
  function queue(h, d) {
    const s = getChatStateV37(h.kind, h.id);
    const x = { kind: h.kind, id: h.id, stamp: d.stamp, file: d.file, mime: d.format.mime, duration: d.duration, token: gimmiCore.uuid(),
      path: `${user.id}/${h.kind}/${h.id}/${gimmiCore.uuid()}.${d.format.ext}`, reply: s?.replyV54?.id || null, state: 'wait', until: Date.now() + WAIT };
    cleanupVoiceV55();
    if (s?.replyV54) { s.replyV54 = null; showReplyDraftV54(s, h.form); }
    waits.add(x);
    x.timer = setTimeout(() => void send(x), WAIT);
    draw(x, true);
  }
  function draw(x, first) {
    const s = chat(x);
    if (!s) return;
    if (!x.item?.node.isConnected || !s.pendingV94?.has(x.item)) x.item = pendingBubbleV94(s, BODY);
    const node = x.item.node, left = Math.max(0, x.until - Date.now());
    const [note, act, label] = x.state === 'wait' ? ['Отправится через 5 секунд', 'undo', 'Отменить отправку'] : x.state === 'fail' ? [x.why, 'retry', 'Повторить'] : ['Отправляется…'];
    node.classList.add('is-voice');
    node.innerHTML = String(H`<span>Голосовое · ${voiceFormatV55(x.duration)}</span><div class="small g-hold-wait"><span role="status">${note}</span>${act ? H`<button type="button" class="mini-link" data-action="voice-wait" data-do="${act}">${label}</button>` : ''}${x.state === 'fail' ? H`<button type="button" class="mini-link" data-action="voice-wait" data-do="undo">Удалить</button>` : ''}</div>`);
    node.gimmiVoice = x;
    if (x.state === 'wait') {
      const line = document.createElement('div');
      line.className = 'g-hold-line';
      node.append(line);
      if (!M.still()) line.animate([{ transform: `scaleX(${left / WAIT})` }, { transform: 'scaleX(0)' }], { duration: left, fill: 'forwards' });
      if (first) void M.come(node, 'left');
    }
    s.scroller.scrollTop = s.scroller.scrollHeight;
  }
  function gone(x) {
    clearTimeout(x.timer);
    waits.delete(x);
    const s = chat(x);
    if (s && x.item) dropPendingV94(s, x.item);
  }
  async function send(x) {
    clearTimeout(x.timer);
    if (!waits.has(x) || x.state === 'busy') return;
    if (!accountCurrentV29(x.stamp)) return gone(x);
    x.state = 'busy';
    draw(x);
    try {
      const store = db.storage.from(BUCKET);
      /* прошлая попытка могла дойти: второй раз файл не передаём */
      if (x.tried && !x.up) x.up = !(await store.createSignedUrl(x.path, 30)).error;
      x.tried = true;
      if (!x.up) {
        const r = await store.upload(x.path, x.file, { contentType: x.mime, upsert: false, cacheControl: '86400' });
        if (r.error) throw r.error;
        x.up = true;
      }
      await (await gimmiCore.lazy('files-v164.js', () => window.gimmiFiles)).verify(BUCKET, x.path); /* SEC-003 */
      if (!accountCurrentV29(x.stamp)) return gone(x);
      await tradeRpcV55('voice_send', { kind: x.kind, context_id: x.id, path: x.path, duration_ms: x.duration, token: x.token, reply_id: x.reply, body: '' });
      waits.delete(x);
      const s = chat(x);
      if (!s) return;
      if (x.item) { x.item.node.innerHTML = String(H`<span>Голосовое · ${voiceFormatV55(x.duration)}</span><div class="small muted"></div>`); settlePendingV94(x.item); }
      reloadChatAfterSendV94(x.kind, x.id);
    } catch (error) {
      x.state = 'fail';
      if (error.gone) x.up = x.tried = false; // проверка стёрла файл: «Повторить» передаст его заново
      x.why = navigator.onLine === false || /fetch|network|load failed/i.test(error.message) ? 'Нет связи — отправим, когда она вернётся' : 'Не отправилось: ' + (error.message || 'ошибка сервера');
      x.net = navigator.onLine === false || /fetch|network|load failed/i.test(error.message);
      if (chat(x)) draw(x);
      else tell('Голосовое не отправилось — оно ждёт в переписке');
    }
  }
  gimmiCore.actions.on('voice-wait', el => {
    const x = el.closest('.bubble')?.gimmiVoice;
    if (!x || !waits.has(x) || x.state === 'busy') return;
    if (el.dataset.do === 'retry') return void send(x);
    gone(x);
    /* файл мог успеть загрузиться, а сообщение — нет: убираем его из хранилища */
    if (x.tried) void db.storage.from(BUCKET).remove([x.path]).then(r => { if (r.error) gimmiCore.report('voice-remove', 'voice-hold-v164', r.error); });
    tell('Отправка отменена');
  });
  addEventListener('online', () => { for (const x of waits) if (x.state === 'fail' && x.net) void send(x); });
  /* Свернул сайт или закрывает вкладку — ждать нечего: сообщение уходит сразу. */
  document.addEventListener('visibilitychange', () => { if (document.hidden) for (const x of waits) if (x.state === 'wait') void send(x); });
  document.addEventListener('gimmi:account', () => { for (const x of waits) if (!accountCurrentV29(x.stamp)) gone(x); });

  window.gimmiVoiceHold = Object.freeze({ bind });
})();
