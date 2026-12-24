/* Гимми v125 — «Ответить на несколько».
   В личном чате, в переписке по предложению и в диалоге сделки у сотрудника магазина (v120) человек отмечает
   до 10 входящих сообщений, видит их короткие цитаты, пишет ответ под каждой и отправляет ОДНО сообщение.
   • Права, принадлежность сообщений переписке, «входящее/не входящее», количество и длину проверяет сервер
     (gimi_multi_reply_v125); здесь только показ и сбор ответов. Сообщение создаётся прежним путём отправки и
     считается одним в лимитах частоты.
   • Цитата не хранится: сервер читает её из исходного сообщения при показе. Если исходное сообщение удалено,
     вместо цитаты — «Исходное сообщение удалено», ответ остаётся.
   • Только текст: файлы и голосовые отправляются обычным сообщением (об этом сказано в форме ответов).
   • Ответы до отправки сохраняются на этом устройстве отдельно для аккаунта и переписки (до 7 дней); при выходе
     из аккаунта и при входе в другой аккаунт они стираются. Метка отправки хранится вместе с черновиком:
     повтор после сбоя связи и после перезагрузки страницы не создаёт второе сообщение.
   • Обычная отправка, одиночный ответ и разметка сообщений не переписываются: модуль дорисовывает своё рядом.
   • Пока серверная функция не установлена (или после отката), действие не показывается, а уже отправленные
     ответы видны обычным текстом. */
(() => {
  'use strict';
  if (
    typeof currentVisibleChatV54 !== 'function' ||
    typeof accountStampV29 !== 'function' ||
    typeof accountCurrentV29 !== 'function'
  )
    return;

  const RPC = 'gimi_multi_reply_v125';
  const STORE = 'gimi_multi_v125:'; // + id аккаунта
  const OWNER = 'gimi_multi_v125_owner'; // чей черновик лежит на устройстве
  const TTL = 7 * 24 * 3600 * 1000,
    MAX_CHATS = 20,
    QUOTE = 180;
  const limits = { items: 10, answer: 600, total: 1800 };
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const HEAD = /^Ответ на \d{1,2} сообщени[еяй]:\s*1\) /;

  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const say = text => {
    if (typeof toast === 'function') toast(text);
  };
  const plural = gimmiCore.pluralWord; // аудит, п. 099: общий помощник ядра
  const msgWord = n => plural(n, 'сообщение', 'сообщения', 'сообщений');
  const chars = text => [...String(text || '')].length;
  const norm = text =>
    String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/^[ \t\n]+|[ \t\n]+$/g, '');
  const brief = (text, max = QUOTE) => {
    const list = [
      ...String(text || '')
        .replace(/\s+/g, ' ')
        .trim()
    ];
    return list.length > max ? list.slice(0, max).join('').trimEnd() + '…' : list.join('');
  };
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids) if (kid != null) el.append(kid);
    return el;
  };
  const missing = error =>
    ['PGRST202', '42883'].includes(error?.code) ||
    /Could not find the function|does not exist/i.test(error?.message || '');
  const offline = error => {
    const text = String(error?.message || error || '');
    return (
      /Failed to fetch|NetworkError|Load failed|network|ERR_|timeout|aborted/i.test(text) ||
      (!error?.code && !/[а-яё]/i.test(text))
    );
  };
  async function rpc(action, data) {
    const { data: result, error } = await db.rpc(RPC, { p_action: action, p_data: data });
    if (error) throw error;
    return result;
  }

  /* ---------- Хранилище устройства: отдельная запись на аккаунт, внутри — по переписке ---------- */
  const memory = new Map();
  const readRaw = key => {
    try {
      return localStorage.getItem(key);
    } catch {
      return memory.get(key) ?? null;
    }
  };
  const writeRaw = (key, value) => {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      memory.delete(key);
    } catch {
      if (value == null) memory.delete(key);
      else memory.set(key, value);
    }
  };
  function tidyDraft(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return null;
    const at = Number(raw.at),
      now = Date.now();
    if (!Number.isFinite(at) || now - at > TTL || at - now > 86400000) return null;
    const seen = new Set(),
      items = [];
    for (const it of raw.items) {
      if (!it || typeof it !== 'object' || !UUID.test(it.id) || seen.has(it.id) || items.length >= limits.items)
        continue;
      seen.add(it.id);
      items.push({
        id: it.id,
        quote: typeof it.q === 'string' ? it.q.slice(0, 400) : '',
        answer: typeof it.a === 'string' ? it.a.slice(0, 4000) : '',
        bad: false
      });
    }
    if (!items.length) return null;
    return {
      at,
      items,
      token: UUID.test(raw.token) ? raw.token : null,
      sig: typeof raw.sig === 'string' ? raw.sig : null
    };
  }
  function loadAll(owner) {
    if (!owner) return {};
    try {
      const data = JSON.parse(readRaw(STORE + owner) || 'null');
      return data && data.v === 1 && data.chats && typeof data.chats === 'object' ? data.chats : {};
    } catch {
      return {};
    }
  }
  function storeAll(owner, chats) {
    if (!owner) return;
    const rows = Object.entries(chats)
      .filter(([, d]) => d && Array.isArray(d.items) && d.items.length)
      .sort((a, b) => Number(b[1].at) - Number(a[1].at))
      .slice(0, MAX_CHATS);
    writeRaw(STORE + owner, rows.length ? JSON.stringify({ v: 1, chats: Object.fromEntries(rows) }) : null);
  }
  const getDraft = (owner, key) => tidyDraft(loadAll(owner)[key]);
  function putDraft(owner, key, state) {
    if (!owner || !key) return;
    const chats = loadAll(owner);
    if (!state || !state.items.length) delete chats[key];
    else
      chats[key] = {
        at: Date.now(),
        token: state.token || null,
        sig: state.sig || null,
        items: state.items.map(i => ({ id: i.id, q: i.bad ? '' : i.quote, a: i.answer }))
      };
    storeAll(owner, chats);
  }
  const purge = owner => {
    if (owner) writeRaw(STORE + owner, null);
  };

  /* ---------- Текущая переписка на экране ---------- */
  function context() {
    const modal = document.getElementById('modal');
    if (!modal || !document.getElementById('overlay')?.classList.contains('show') || !me()) return null;
    let s = null;
    try {
      s = currentVisibleChatV54();
    } catch {
      s = null;
    }
    if (s && s.host?.isConnected) {
      const form = modal.querySelector('form.chat-composer');
      if (!form) return null;
      return {
        key: s.kind + ':' + s.id,
        api: { kind: s.kind, context_id: s.id },
        kind: s.kind,
        id: s.id,
        s,
        team: false,
        modal,
        list: s.host,
        form,
        sel: '.bubble[data-chat-message-v37]',
        idOf: el => el.dataset.chatMessageV37
      };
    }
    const box = modal.querySelector('[data-team-chat-v120]');
    if (box) {
      const deal = box.dataset.teamChatV120,
        list = box.querySelector('[data-team-chat-list]'),
        form = box.querySelector('form.chat-composer');
      if (!UUID.test(deal || '') || !list || !form || form.hidden) return null;
      return {
        key: 'team:' + deal,
        api: { kind: 'offer', deal_id: deal },
        kind: 'offer',
        id: deal,
        s: null,
        team: true,
        modal,
        list,
        form,
        sel: '.bubble[data-team-message]',
        idOf: el => el.dataset.teamMessage
      };
    }
    return null;
  }
  const bubbles = ctx => [...ctx.list.querySelectorAll(ctx.sel)].filter(el => UUID.test(ctx.idOf(el) || ''));
  const incoming = el => el.classList.contains('other');
  const ownText = el => {
    let text = '';
    for (const node of el.childNodes) if (node.nodeType === 3) text += node.nodeValue;
    return text.trim();
  };
  function bodyOf(ctx, el) {
    const id = ctx.idOf(el),
      row = ctx.s?.rows?.find(r => r.id === id);
    if (row && typeof row.body === 'string') return row.body;
    const block = el.querySelector(':scope > .multi-v125');
    return block ? block.dataset.fallbackV125 || '' : ownText(el) || 'Вложение';
  }

  /* ---------- Показ структурированных ответов ---------- */
  const metas = new Map(); // ключ переписки → { stamp, map, sig, at, busy, again }
  let off = false,
    ready = false,
    probing = null,
    probeStamp = null;
  function probe() {
    const stamp = accountStampV29();
    if (off || (ready && probeStamp === stamp) || probing) return;
    probing = rpc('limits', {})
      .then(data => {
        if (!accountCurrentV29(stamp)) return;
        for (const key of ['items', 'answer', 'total'])
          if (Number.isInteger(data?.[key]) && data[key] > 0) limits[key] = data[key];
        ready = true;
        probeStamp = stamp;
      })
      .catch(error => {
        if (missing(error)) off = true;
      })
      .finally(() => {
        probing = null;
        schedule();
      });
  }
  function ensureMeta(ctx) {
    if (off || !ready) return;
    const stamp = accountStampV29(),
      ids = [],
      wanted = [];
    let redrawn = false;
    let meta = metas.get(ctx.key);
    for (const el of bubbles(ctx)) {
      const id = ctx.idOf(el);
      ids.push(id);
      if (el.querySelector(':scope > .multi-v125')) wanted.push(id);
      else if (HEAD.test(ownText(el))) {
        wanted.push(id);
        if (meta?.map.has(id)) redrawn = true;
      } /* список перерисован (обновление переписки) */
    }
    if (!meta || meta.stamp !== stamp) {
      meta = { stamp, map: new Map(), sig: '', at: 0, busy: false, again: false };
      metas.set(ctx.key, meta);
    }
    if (meta.list !== ctx.list) {
      meta.list = ctx.list;
      meta.at = 0;
    } /* переписку открыли заново — цитаты сверяем сразу */
    if (!wanted.length) return;
    const sig = ids.join(',');
    if (meta.busy) {
      if (meta.sig !== sig) meta.again = true;
      return;
    }
    if (meta.sig === sig && Date.now() - meta.at < (redrawn ? 5000 : 30000)) {
      if (redrawn && !meta.timer)
        meta.timer = setTimeout(
          () => {
            meta.timer = null;
            meta.at = 0;
            schedule();
          },
          5000 - (Date.now() - meta.at)
        );
      return;
    }
    meta.busy = true;
    meta.sig = sig;
    meta.at = Date.now();
    rpc('meta', { ...ctx.api, ids: wanted.slice(-200) })
      .then(data => {
        if (!accountCurrentV29(stamp) || metas.get(ctx.key) !== meta) return;
        const got = new Map((data?.messages || []).map(m => [m.message_id, Array.isArray(m.items) ? m.items : []]));
        for (const id of wanted.slice(-200)) {
          if (got.has(id) && got.get(id).length) meta.map.set(id, got.get(id));
          else meta.map.delete(id);
        }
      })
      .catch(error => {
        if (missing(error)) off = true;
        meta.at = Date.now() - 24000; /* следующая попытка не раньше чем через несколько секунд */
      })
      .finally(() => {
        meta.busy = false;
        if (meta.again) {
          meta.again = false;
          meta.at = 0;
        }
        schedule();
      });
  }
  function buildBlock(items, fallback) {
    const n = items.length,
      list = h('ol', { class: 'multi-list-v125' });
    for (const it of items) {
      const quote = it.source
        ? h(
            'blockquote',
            { class: 'message-quote-v54 multi-quote-v125' },
            h('span', { class: 'multi-sr-v125' }, 'Сообщение: '),
            String(it.source.body || 'Вложение') + (it.source.long ? '…' : '')
          )
        : h('p', { class: 'multi-gone-v125' }, 'Исходное сообщение удалено');
      list.append(
        h(
          'li',
          {},
          quote,
          h(
            'p',
            { class: 'multi-answer-v125' },
            h('span', { class: 'multi-arrow-v125', 'aria-hidden': 'true' }, '↳ '),
            h('span', { class: 'multi-sr-v125' }, 'Ответ: '),
            String(it.answer || '')
          )
        )
      );
    }
    const block = h(
      'div',
      { class: 'multi-v125', role: 'group', 'aria-label': 'Ответ на ' + n + ' ' + msgWord(n) },
      h('div', { class: 'multi-head-v125' }, 'Ответ на ' + n + ' ' + msgWord(n)),
      list
    );
    block.dataset.sigV125 = items.map(it => (it.source ? it.source.id : '-')).join(',');
    block.dataset.fallbackV125 = fallback;
    return block;
  }
  function paintStructure(ctx) {
    const meta = metas.get(ctx.key);
    if (!meta || !meta.map.size || meta.stamp !== accountStampV29()) return;
    for (const el of bubbles(ctx)) {
      const items = meta.map.get(ctx.idOf(el));
      if (!items) continue;
      const have = el.querySelector(':scope > .multi-v125'),
        sig = items.map(it => (it.source ? it.source.id : '-')).join(',');
      if (have) {
        if (have.dataset.sigV125 !== sig) have.replaceWith(buildBlock(items, have.dataset.fallbackV125 || ''));
        continue;
      }
      const texts = [...el.childNodes].filter(node => node.nodeType === 3 && node.nodeValue.trim());
      if (!texts.length) continue;
      texts[0].before(
        buildBlock(
          items,
          texts
            .map(t => t.nodeValue)
            .join('')
            .trim()
        )
      );
      for (const node of texts) node.remove();
    }
  }

  /* ---------- Режим выбора и ответов ---------- */
  let mode = null; // { key, stamp, owner, step: 'select' | 'edit', items: [{ id, quote, answer, bad }], stash, token, sig, busy, note, opener, focus }
  let saveTimer = null;
  const persist = () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (mode && accountCurrentV29(mode.stamp)) putDraft(mode.owner, mode.key, mode);
  };
  const persistSoon = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 350);
  };
  const composerBusy = ctx =>
    (typeof hasVoiceDraftV55 === 'function' && hasVoiceDraftV55(ctx.form)) ||
    (typeof chatDraftV30 !== 'undefined' && chatDraftV30 && chatDraftV30.form === ctx.form);

  function start(ctx, { pick = null, draft = null, opener = null } = {}) {
    if (!ctx || off || !ready) return;
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    if (composerBusy(ctx)) return say('Сначала отправь или убери выбранный файл или запись голоса');
    for (const menu of ctx.modal.querySelectorAll('.chat-menu-v37[open]')) menu.open = false;
    if (ctx.s?.searchOpen && typeof closeChatSearchV37 === 'function') closeChatSearchV37(ctx.kind, ctx.id);
    const saved = draft || getDraft(me(), ctx.key);
    const pane = paneOf(ctx),
      bottom = ctx.s ? !!ctx.s.followBottom : pane.scrollHeight - pane.scrollTop - pane.clientHeight < 60;
    mode = {
      key: ctx.key,
      stamp: accountStampV29(),
      owner: me(),
      step: 'select',
      items: saved ? saved.items : [],
      stash: {},
      token: saved?.token || null,
      sig: saved?.sig || null,
      busy: false,
      note: '',
      opener,
      focus: 'bar',
      scroll: pane.scrollTop
    };
    if (pick) toggle(ctx, pick, true);
    if (draft && mode.items.length) {
      order(ctx);
      mode.step = 'edit';
      mode.focus = 'answer';
      verify(ctx);
    }
    persist();
    paint();
    /* Панель выбора выше поля сообщения: если человек был внизу переписки, последние сообщения остаются видны. */
    if (mode && mode.step === 'select' && bottom) pane.scrollTop = pane.scrollHeight;
  }
  /* Окно со списком сообщений: у обычной переписки прокручивается обёртка, у диалога сотрудника — сам список. */
  const paneOf = ctx => ctx.s?.scroller || ctx.list;
  /* Пока идёт выбор, переписка не «прилипает» к последнему сообщению: иначе список сдвигается под пальцем в момент нажатия. */
  const freeze = ctx => {
    if (mode && mode.step === 'select' && ctx?.s && ctx.s.followBottom) ctx.s.followBottom = false;
  };
  const thaw = ctx => {
    if (ctx?.s && typeof chatAtBottomV37 === 'function') {
      try {
        ctx.s.followBottom = chatAtBottomV37(ctx.s);
      } catch {
        /* состояние переписки сменилось */
      }
    }
  };
  function toggle(ctx, id, on) {
    if (!mode || mode.busy || !UUID.test(id)) return false;
    const at = mode.items.findIndex(i => i.id === id);
    if (on === undefined) on = at < 0;
    if (!on) {
      if (at >= 0) {
        mode.stash[id] = mode.items[at].answer;
        mode.items.splice(at, 1);
      }
      mode.note = '';
      return true;
    }
    if (at >= 0) return true;
    if (mode.items.length >= limits.items) {
      mode.note =
        'Можно выбрать не больше ' +
        limits.items +
        ' сообщений: ответ уходит одним сообщением. Сними отметку с одного из выбранных или отправь этот ответ и начни следующий.';
      return false;
    }
    const el = bubbles(ctx).find(node => ctx.idOf(node) === id);
    if (!el || !incoming(el)) {
      mode.note = 'Ответить так можно только на входящие сообщения.';
      return false;
    }
    mode.items.push({ id, quote: brief(bodyOf(ctx, el)), answer: mode.stash[id] || '', bad: false });
    mode.note = '';
    return true;
  }
  function order(ctx) {
    const index = new Map(bubbles(ctx).map((el, n) => [ctx.idOf(el), n]));
    mode.items = mode.items
      .map((item, n) => ({ item, n, at: index.has(item.id) ? index.get(item.id) : -1 }))
      .sort((a, b) => a.at - b.at || a.n - b.n)
      .map(x => x.item);
  }
  /* Сервер подтверждает, что выбранные сообщения ещё можно цитировать; недоступные помечаются до отправки. */
  function verify(ctx) {
    const m = mode;
    if (!m || !m.items.length) return;
    rpc('check', { ...ctx.api, ids: m.items.map(i => i.id) })
      .then(data => {
        if (mode !== m || !accountCurrentV29(m.stamp)) return;
        const bad = new Set(data?.bad || []);
        let changed = false;
        for (const item of m.items) {
          const now = bad.has(item.id);
          if (item.bad !== now) {
            item.bad = now;
            if (now) item.quote = '';
            changed = true;
          }
        }
        if (changed) {
          persist();
          schedule();
        }
      })
      .catch(() => {
        /* отправку всё равно проверит сервер */
      });
  }
  function toEdit(ctx) {
    if (!mode || mode.busy) return;
    if (!mode.items.length) {
      mode.note = 'Отметь хотя бы одно входящее сообщение.';
      return paint();
    }
    order(ctx);
    mode.scroll = paneOf(ctx).scrollTop;
    mode.step = 'edit';
    mode.note = '';
    mode.focus = 'answer';
    mode.error = '';
    verify(ctx);
    persist();
    paint();
  }
  function toSelect() {
    if (!mode || mode.busy) return;
    mode.step = 'select';
    mode.note = '';
    mode.focus = 'bar';
    persist();
    paint();
    const ctx = context();
    if (ctx && mode) {
      freeze(ctx);
      paneOf(ctx).scrollTop = mode.scroll || 0;
    }
  }
  function leave({ drop = false, focus = true } = {}) {
    if (!mode || mode.busy) return;
    const m = mode;
    clearTimeout(saveTimer);
    saveTimer = null;
    if (drop || !m.items.length) putDraft(m.owner, m.key, null);
    else putDraft(m.owner, m.key, m);
    mode = null;
    paint();
    {
      const ctx = context();
      if (ctx && ctx.key === m.key) {
        if (m.step === 'edit') paneOf(ctx).scrollTop = m.scroll || 0;
        thaw(ctx);
      }
    }
    if (focus) {
      const ctx = context(),
        target = m.opener?.isConnected && m.opener.offsetParent ? m.opener : ctx?.form?.elements?.body;
      try {
        target?.focus({ preventScroll: true });
      } catch {
        /* нечего фокусировать */
      }
    }
  }
  function cancel() {
    if (!mode || mode.busy) return;
    if (mode.items.some(i => norm(i.answer)) && !confirm('Удалить набранные ответы?')) return;
    leave({ drop: true });
  }
  function stepBack() {
    if (!mode || mode.busy) return;
    if (mode.step === 'edit') toSelect();
    else leave();
  }

  function problems() {
    const list = [];
    let total = 0;
    mode.items.forEach((item, n) => {
      const text = norm(item.answer),
        size = chars(text);
      total += size;
      if (item.bad) list.push({ n, text: 'Это сообщение удалено или недоступно — убери его из ответа.' });
      else if (!size) list.push({ n, text: 'Напиши ответ или убери это сообщение.' });
      else if (size > limits.answer)
        list.push({
          n,
          text:
            'Ответ длиннее на ' +
            (size - limits.answer) +
            ' ' +
            plural(size - limits.answer, 'символ', 'символа', 'символов') +
            '. Предел — ' +
            limits.answer +
            '.'
        });
    });
    return { list, total, over: Math.max(0, total - limits.total) };
  }
  async function send(ctx) {
    const m = mode;
    if (!m || m.busy || m.step !== 'edit') return;
    const state = problems();
    m.touched = true;
    if (state.list.length || state.over) {
      m.error = state.list.length
        ? 'Проверь отмеченные ответы.'
        : 'Все ответы вместе длиннее на ' +
          state.over +
          ' ' +
          plural(state.over, 'символ', 'символа', 'символов') +
          ': они уходят одним сообщением до ' +
          limits.total +
          ' символов. Сократи текст или убери одно из сообщений.';
      m.focus = state.list.length ? 'bad' : 'error';
      return paint();
    }
    const items = m.items.map(i => ({ id: i.id, answer: norm(i.answer) }));
    if (typeof approveMessageText === 'function' && !approveMessageText(items.map(i => i.answer).join('\n'))) return;
    /* Метка отправки живёт вместе с черновиком: тот же текст после сбоя уходит с той же меткой. */
    const sig = JSON.stringify(items);
    if (m.sig !== sig || !m.token) {
      m.sig = sig;
      m.token = crypto.randomUUID();
    }
    persist();
    m.busy = true;
    m.error = '';
    paint();
    try {
      await rpc('send', { ...ctx.api, token: m.token, items });
      if (!accountCurrentV29(m.stamp)) return;
      putDraft(m.owner, m.key, null);
      if (mode === m) {
        m.busy = false;
        mode = null;
        paint();
        say('Ответ на ' + items.length + ' ' + msgWord(items.length) + ' отправлен одним сообщением');
      }
      const now = context();
      if (now && now.key === m.key) {
        if (now.s) {
          if (typeof followChatAfterSendV37 === 'function') followChatAfterSendV37(now.kind, now.id);
          if (typeof reloadChatAfterSendV94 === 'function') reloadChatAfterSendV94(now.kind, now.id);
          try {
            now.form.elements.body?.focus({ preventScroll: true });
          } catch {
            /* поле недоступно */
          }
        } else {
          const note = h(
            'div',
            { class: 'bubble multi-sent-v125', role: 'status' },
            'Ответ на ' +
              items.length +
              ' ' +
              msgWord(items.length) +
              ' отправлен. Он появится в переписке через несколько секунд.'
          );
          now.list.append(note);
          now.list.scrollTop = now.list.scrollHeight;
        }
      }
      schedule();
    } catch (error) {
      if (!accountCurrentV29(m.stamp)) return;
      const text = String(error?.message || '');
      let shown;
      if (missing(error)) {
        off = true;
        shown = 'Ответ на несколько сообщений сейчас недоступен. Ответы сохранены на этом устройстве.';
      } else if (offline(error))
        shown = 'Нет связи с сервером. Ответы сохранены. Нажми «Повторить отправку» — второе сообщение не появится.';
      else if (/выбранные сообщения недоступны/i.test(text)) {
        shown = 'Часть выбранных сообщений удалена или недоступна — они отмечены. Убери их и отправь снова.';
        if (mode === m) verify(ctx);
      } else if (/другим содержимым/i.test(text)) {
        m.token = null;
        m.sig = null;
        shown =
          'Похоже, этот ответ уже был отправлен раньше. Обнови переписку и проверь; если его нет — отправь снова.';
      } else if (/Слишком много|limit exceeded|лимит/i.test(text))
        shown = 'Слишком много сообщений за короткое время. Ответы сохранены — повтори отправку позже.';
      else if (/Переписка недоступна|ограничена|ограничено|Назначение снято|не назначена/i.test(text))
        shown = (/[а-яё]/i.test(text) ? text : 'Переписка недоступна') + '. Ответы сохранены на этом устройстве.';
      else
        shown =
          (/[а-яё]/i.test(text) ? text.replace(/\.$/, '') : 'Не удалось отправить') +
          '. Ответы сохранены — можно повторить.';
      m.error = shown;
      m.failed = true;
      m.focus = 'error';
      persist();
    } finally {
      m.busy = false;
      if (mode === m) paint();
    }
  }

  /* ---------- Отрисовка (повторный вызов ничего не меняет, если всё уже на месте) ---------- */
  const setText = (el, text) => {
    if (el && el.textContent !== text) el.textContent = text;
  };
  const setAttr = (el, name, value) => {
    if (!el) return;
    if (value == null || value === false) {
      if (el.hasAttribute(name)) el.removeAttribute(name);
    } else if (el.getAttribute(name) !== String(value)) el.setAttribute(name, String(value));
  };
  function paintEntries(ctx) {
    if (ctx.team) {
      if (!ctx.form.parentElement.querySelector(':scope > [data-multi-start-v125]'))
        ctx.form.before(
          h(
            'button',
            {
              type: 'button',
              class: 'mini-link multi-start-v125',
              'data-multi-start-v125': true,
              'data-multi-ui-v125': true
            },
            'Ответить на несколько'
          )
        );
    } else {
      const menu = ctx.modal.querySelector('.chat-menu-v37 > div');
      if (menu && !menu.querySelector('[data-multi-start-v125]'))
        menu.prepend(
          h(
            'button',
            { type: 'button', class: 'btn ghost block', 'data-multi-start-v125': true, 'data-multi-ui-v125': true },
            'Ответить на несколько'
          )
        );
      for (const el of bubbles(ctx)) {
        const row = el.querySelector(':scope > .message-actions-v54');
        if (row && incoming(el) && !row.querySelector('[data-multi-choose-v125]'))
          row.append(
            h(
              'button',
              {
                type: 'button',
                class: 'mini-link',
                'data-multi-choose-v125': ctx.idOf(el),
                'aria-label': 'Выбрать это сообщение, чтобы ответить на несколько сразу',
                title: 'Ответить на несколько сообщений'
              },
              'Выбрать'
            )
          );
      }
    }
    /* Неотправленный ответ: напоминание над полем сообщения. */
    const draft = mode ? null : getDraft(me(), ctx.key);
    let banner = ctx.form.parentElement.querySelector(':scope > [data-multi-resume-v125]');
    if (!draft) {
      banner?.remove();
      return;
    }
    const n = draft.items.length,
      text = 'Не отправлен ответ на ' + n + ' ' + msgWord(n) + '. Он сохранён на этом устройстве.';
    if (!banner) {
      banner = h(
        'section',
        { class: 'multi-resume-v125', 'data-multi-resume-v125': true, 'data-multi-ui-v125': true, role: 'status' },
        h('span', {}),
        h(
          'div',
          {},
          h('button', { type: 'button', class: 'mini-link', 'data-multi-continue-v125': true }, 'Продолжить'),
          h(
            'button',
            {
              type: 'button',
              class: 'mini-link',
              'data-multi-drop-v125': true,
              'aria-label': 'Удалить неотправленный ответ на несколько сообщений'
            },
            'Удалить'
          )
        )
      );
      ctx.form.before(banner);
    }
    setText(banner.firstElementChild, text);
  }
  function paintPicks(ctx, on) {
    const full = !!mode && mode.items.length >= limits.items;
    for (const el of bubbles(ctx)) {
      let pick = el.querySelector(':scope > .multi-pick-v125');
      if (!on || !incoming(el)) {
        pick?.remove();
        if (el.classList.contains('multi-picked-v125')) el.classList.remove('multi-picked-v125');
        continue;
      }
      const id = ctx.idOf(el),
        at = mode.items.findIndex(i => i.id === id);
      if (!pick) {
        const box = h('input', {
          type: 'checkbox',
          'data-multi-pick-v125': id,
          'aria-label': 'Выбрать сообщение: «' + brief(bodyOf(ctx, el), 60) + '»'
        });
        pick = h('label', { class: 'multi-pick-v125', 'data-multi-ui-v125': true }, box, h('span', {}));
        el.prepend(pick);
      }
      const box = pick.firstElementChild;
      if (box.checked !== at >= 0) box.checked = at >= 0;
      setAttr(box, 'aria-disabled', at < 0 && full ? 'true' : null);
      setText(pick.lastElementChild, at >= 0 ? 'Выбрано' : 'Выбрать');
      pick.classList.toggle('multi-full-v125', at < 0 && full);
      el.classList.toggle('multi-picked-v125', at >= 0);
    }
  }
  function paintBar(ctx) {
    let bar = ctx.form.parentElement.querySelector(':scope > [data-multi-bar-v125]');
    if (!mode || mode.step !== 'select') {
      bar?.remove();
      return;
    }
    if (!bar) {
      bar = h(
        'section',
        {
          class: 'multi-bar-v125',
          'data-multi-bar-v125': true,
          'data-multi-ui-v125': true,
          role: 'region',
          'aria-label': 'Ответить на несколько сообщений'
        },
        h(
          'p',
          { class: 'multi-bar-text-v125' },
          h('b', { 'data-multi-count-v125': true, role: 'status', tabindex: '-1' }),
          h(
            'span',
            { class: 'small muted' },
            'Отметь входящие сообщения — под каждым можно написать свой ответ. Всё уйдёт одним сообщением.'
          )
        ),
        h('p', { class: 'multi-note-v125', 'data-multi-note-v125': true, role: 'alert', hidden: true }),
        h(
          'div',
          { class: 'multi-actions-v125' },
          h('button', { type: 'button', class: 'btn', 'data-multi-next-v125': true }, 'Написать ответы'),
          h('button', { type: 'button', class: 'btn ghost', 'data-multi-cancel-v125': true }, 'Отмена')
        )
      );
      ctx.form.before(bar);
    }
    const n = mode.items.length;
    setText(
      bar.querySelector('[data-multi-count-v125]'),
      'Выбрано ' + n + ' из ' + limits.items + (n >= limits.items ? ' — это предел для одного ответа' : '')
    );
    const note = bar.querySelector('[data-multi-note-v125]');
    setText(note, mode.note || '');
    if (note.hidden !== !mode.note) note.hidden = !mode.note;
    if (mode.focus === 'bar') {
      mode.focus = null;
      try {
        bar.querySelector('[data-multi-count-v125]').focus({ preventScroll: true });
      } catch {
        /* фокус недоступен */
      }
    }
  }
  function buildEditor(ctx) {
    const list = h('ol', { class: 'multi-items-v125' }),
      n = mode.items.length;
    mode.items.forEach((item, at) => {
      const id = 'multi-answer-v125-' + at;
      const area = h('textarea', {
        class: 'field',
        rows: '2',
        id,
        maxlength: '4000',
        'data-multi-answer-v125': item.id,
        placeholder: 'Ответ…',
        'aria-label':
          'Ответ на сообщение ' + (at + 1) + ' из ' + n + (item.quote ? ': «' + brief(item.quote, 60) + '»' : ''),
        'aria-describedby': id + '-len ' + id + '-err'
      });
      area.value = item.answer;
      list.append(
        h(
          'li',
          { 'data-multi-item-v125': item.id },
          item.bad
            ? h('p', { class: 'multi-gone-v125' }, 'Сообщение удалено или недоступно')
            : h('blockquote', { class: 'message-quote-v54 multi-quote-v125' }, item.quote || 'Сообщение'),
          area,
          h('span', { class: 'field-error-v54', id: id + '-err', role: 'alert', hidden: true }),
          h(
            'div',
            { class: 'multi-foot-v125' },
            h('span', { class: 'small muted', id: id + '-len', 'data-multi-len-v125': true }),
            h(
              'button',
              {
                type: 'button',
                class: 'mini-link',
                'data-multi-remove-v125': item.id,
                'aria-label': 'Убрать сообщение ' + (at + 1) + ' из ответа'
              },
              'Убрать'
            )
          )
        )
      );
    });
    const box = h(
      'form',
      {
        class: 'multi-edit-v125',
        'data-multi-edit-v125': true,
        'data-multi-ui-v125': true,
        novalidate: true,
        'aria-label': 'Ответы на выбранные сообщения'
      },
      h('h3', { class: 'multi-title-v125', tabindex: '-1' }, 'Ответ на ' + n + ' ' + msgWord(n)),
      h(
        'p',
        { class: 'small muted multi-rules-v125' },
        'До ' +
          limits.items +
          ' сообщений. Каждый ответ — до ' +
          limits.answer +
          ' символов, все вместе — до ' +
          limits.total +
          ': получится одно сообщение. Только текст; файл или голосовое отправь обычным сообщением.'
      ),
      list,
      h(
        'div',
        { class: 'multi-end-v125' },
        h('p', { class: 'small multi-total-v125', 'data-multi-total-v125': true, role: 'status' }),
        h('p', {
          class: 'notice submit-error-v52 multi-error-v125',
          'data-multi-error-v125': true,
          role: 'alert',
          tabindex: '-1',
          hidden: true
        }),
        h(
          'div',
          { class: 'multi-actions-v125' },
          h('button', { type: 'submit', class: 'btn', 'data-multi-send-v125': true }, 'Отправить одним сообщением'),
          h('button', { type: 'button', class: 'btn ghost', 'data-multi-back-v125': true }, 'Выбрать ещё'),
          h('button', { type: 'button', class: 'btn ghost', 'data-multi-cancel-v125': true }, 'Отмена')
        )
      )
    );
    box.dataset.sigV125 = mode.items.map(i => i.id + (i.bad ? '!' : '')).join(',');
    return box;
  }
  function grow(area) {
    if (!area?.isConnected) return;
    area.style.height = 'auto';
    area.style.height = Math.min(180, Math.max(64, area.scrollHeight + 2)) + 'px';
  }
  function paintEditor(ctx) {
    let box = ctx.form.parentElement.querySelector(':scope > [data-multi-edit-v125]');
    if (!mode || mode.step !== 'edit') {
      box?.remove();
      return;
    }
    const sig = mode.items.map(i => i.id + (i.bad ? '!' : '')).join(',');
    if (!box || box.dataset.sigV125 !== sig) {
      const active = document.activeElement?.dataset?.multiAnswerV125 || null,
        fresh = buildEditor(ctx);
      if (box) box.replaceWith(fresh);
      else ctx.form.before(fresh);
      box = fresh;
      for (const area of box.querySelectorAll('textarea')) grow(area);
      if (active && !mode.focus) {
        const again = [...box.querySelectorAll('textarea')].find(a => a.dataset.multiAnswerV125 === active);
        try {
          again?.focus({ preventScroll: true });
        } catch {
          /* поле пропало */
        }
      }
    }
    const state = problems(),
      areas = [...box.querySelectorAll('textarea[data-multi-answer-v125]')];
    areas.forEach((area, at) => {
      const item = mode.items[at];
      if (!item) return;
      const size = chars(norm(area.value)),
        over = size > limits.answer,
        issue = state.list.find(p => p.n === at),
        show = !!issue && (item.bad || over || mode.touched);
      setText(box.querySelector('#' + area.id + '-len'), size + ' из ' + limits.answer);
      const err = box.querySelector('#' + area.id + '-err');
      setText(err, show ? issue.text : '');
      if (err.hidden === show) err.hidden = !show;
      setAttr(area, 'aria-invalid', show ? 'true' : null);
      if (area.disabled !== !!mode.busy) area.disabled = !!mode.busy;
    });
    const total = box.querySelector('[data-multi-total-v125]');
    setText(
      total,
      state.over
        ? 'Всего ' +
            state.total +
            ' из ' +
            limits.total +
            ' символов — длиннее на ' +
            state.over +
            '. Сократи ответы или убери одно из сообщений.'
        : 'Всего ' + state.total + ' из ' + limits.total + ' символов'
    );
    total.classList.toggle('multi-over-v125', !!state.over);
    const error = box.querySelector('[data-multi-error-v125]');
    setText(error, mode.error || '');
    if (error.hidden !== !mode.error) error.hidden = !mode.error;
    const sendButton = box.querySelector('[data-multi-send-v125]');
    setText(sendButton, mode.busy ? 'Отправляем…' : mode.failed ? 'Повторить отправку' : 'Отправить одним сообщением');
    for (const button of box.querySelectorAll('button'))
      if (button.disabled !== !!mode.busy) button.disabled = !!mode.busy;
    setAttr(box, 'aria-busy', mode.busy ? 'true' : null);
    if (mode.focus && !mode.busy) {
      const what = mode.focus;
      mode.focus = null;
      const target =
        what === 'error'
          ? error
          : what === 'bad'
            ? areas[state.list[0]?.n]
            : areas.find(a => !norm(a.value)) || areas[0] || box.querySelector('.multi-title-v125');
      try {
        target?.focus({ preventScroll: false });
      } catch {
        /* фокус недоступен */
      }
    }
  }
  function clearUi() {
    const modal = document.getElementById('modal');
    if (!modal) return;
    for (const el of modal.querySelectorAll(
      '[data-multi-bar-v125],[data-multi-edit-v125],.multi-pick-v125,[data-multi-resume-v125],.multi-start-v125'
    ))
      el.remove();
    for (const el of modal.querySelectorAll('.multi-picked-v125')) el.classList.remove('multi-picked-v125');
    if (modal.classList.contains('multi-on-v125')) modal.classList.remove('multi-on-v125');
    if (modal.dataset.multiStepV125) delete modal.dataset.multiStepV125;
  }
  let scheduled = false,
    painting = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    Promise.resolve().then(paint);
  }
  function paint() {
    scheduled = false;
    if (painting) return;
    painting = true;
    try {
      const ctx = context();
      if (mode && (!ctx || ctx.key !== mode.key || !accountCurrentV29(mode.stamp))) {
        if (mode.busy) {
          /* запрос завершится сам; черновик уже сохранён */
        }
        clearTimeout(saveTimer);
        saveTimer = null;
        mode = null;
      }
      if (!ctx) return clearUi();
      probe();
      ensureMeta(ctx);
      paintStructure(ctx);
      if (off || !ready) {
        clearUi();
        for (const el of ctx.modal.querySelectorAll('[data-multi-start-v125],[data-multi-choose-v125]')) el.remove();
        return;
      }
      paintEntries(ctx);
      if (ctx.modal.classList.contains('multi-on-v125') !== !!mode) ctx.modal.classList.toggle('multi-on-v125', !!mode);
      if (mode) {
        if (ctx.modal.dataset.multiStepV125 !== mode.step) ctx.modal.dataset.multiStepV125 = mode.step;
      } else if (ctx.modal.dataset.multiStepV125) delete ctx.modal.dataset.multiStepV125;
      freeze(ctx);
      paintPicks(ctx, !!mode && mode.step === 'select');
      paintBar(ctx);
      paintEditor(ctx);
    } catch (error) {
      if (typeof console !== 'undefined') console.warn('gimi v125', error);
    } finally {
      painting = false;
    }
  }

  /* ---------- События ---------- */
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const hit = selector => target.closest(selector);
    let el;
    if (hit('.chat-refresh-compact-v36')) {
      /* 164.3.93: «Обновить» сверяет и цитаты: удалённое собеседником сообщение исчезает из ответа сразу, а не через 30 секунд */
      const meta = metas.get(context()?.key);
      if (meta) {
        meta.at = 0;
        meta.again = meta.busy;
        schedule();
      }
      return;
    }
    if ((el = hit('[data-multi-start-v125]'))) {
      event.preventDefault();
      const ctx = context();
      if (ctx) start(ctx, { opener: ctx.team ? el : ctx.modal.querySelector('.chat-menu-v37 > summary') });
      return;
    }
    if ((el = hit('[data-multi-choose-v125]'))) {
      event.preventDefault();
      const ctx = context();
      if (ctx) {
        const id = el.dataset.multiChooseV125;
        start(ctx, { pick: id });
        if (mode) {
          mode.focus = null;
          const box = [...ctx.list.querySelectorAll('[data-multi-pick-v125]')].find(
            b => b.dataset.multiPickV125 === id
          );
          try {
            box?.focus({ preventScroll: true });
          } catch {
            /* фокус недоступен */
          }
        }
      }
      return;
    }
    if (hit('[data-multi-continue-v125]')) {
      event.preventDefault();
      const ctx = context(),
        draft = ctx && getDraft(me(), ctx.key);
      if (ctx && draft) start(ctx, { draft });
      return;
    }
    if (hit('[data-multi-drop-v125]')) {
      event.preventDefault();
      const ctx = context();
      if (ctx && confirm('Удалить неотправленный ответ?')) {
        putDraft(me(), ctx.key, null);
        paint();
        try {
          ctx.form.elements.body?.focus({ preventScroll: true });
        } catch {
          /* поле недоступно */
        }
      }
      return;
    }
    if (!mode) return;
    if ((el = hit('[data-multi-pick-v125]'))) {
      const ctx = context();
      if (!ctx || ctx.key !== mode.key) return;
      const ok = toggle(ctx, el.dataset.multiPickV125, el.checked);
      if (!ok) event.preventDefault();
      persist();
      schedule();
      return;
    }
    if (hit('[data-multi-next-v125]')) {
      event.preventDefault();
      const ctx = context();
      if (ctx) toEdit(ctx);
      return;
    }
    if (hit('[data-multi-back-v125]')) {
      event.preventDefault();
      toSelect();
      return;
    }
    if (hit('[data-multi-cancel-v125]')) {
      event.preventDefault();
      cancel();
      return;
    }
    if ((el = hit('[data-multi-remove-v125]'))) {
      event.preventDefault();
      if (mode.busy) return;
      const ctx = context(),
        id = el.dataset.multiRemoveV125,
        at = mode.items.findIndex(i => i.id === id);
      if (at < 0 || !ctx) return;
      if (norm(mode.items[at].answer) && !confirm('Убрать сообщение вместе с набранным ответом?')) return;
      toggle(ctx, id, false);
      if (!mode.items.length) {
        mode.step = 'select';
        mode.focus = 'bar';
        mode.note = 'Выбранных сообщений не осталось. Отметь входящие сообщения заново или нажми «Отмена».';
      } else mode.focus = 'answer';
      mode.error = '';
      persist();
      paint();
    }
  });
  document.addEventListener('input', event => {
    const area = event.target;
    if (!mode || !(area instanceof HTMLTextAreaElement) || !area.dataset.multiAnswerV125) return;
    const item = mode.items.find(i => i.id === area.dataset.multiAnswerV125);
    if (!item) return;
    item.answer = area.value;
    mode.failed = false;
    if (mode.error) mode.error = '';
    grow(area);
    persistSoon();
    schedule();
  });
  document.addEventListener('submit', event => {
    if (!(event.target instanceof HTMLFormElement) || !event.target.matches('[data-multi-edit-v125]')) return;
    event.preventDefault();
    const ctx = context();
    if (ctx && mode && ctx.key === mode.key) void send(ctx);
  });
  document.addEventListener(
    'keydown',
    event => {
      if (!mode) return;
      if (event.key === 'Escape') {
        if (document.querySelector('.chat-menu-v37[open],.catalog-menu-v37[open]')) return;
        const ctx = context();
        if (!ctx || ctx.key !== mode.key) return;
        event.preventDefault();
        event.stopPropagation();
        stepBack();
        return;
      }
      if (
        event.key === 'Enter' &&
        (event.ctrlKey || event.metaKey) &&
        event.target instanceof HTMLTextAreaElement &&
        event.target.dataset.multiAnswerV125
      ) {
        event.preventDefault();
        event.target.form?.requestSubmit();
      }
    },
    true
  );
  /* Фокус на отметке или на «Выбрать» не должен прокручивать переписку к последнему сообщению (это делает общий обработчик фокуса). */
  document.addEventListener(
    'focusin',
    event => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (mode && mode.step === 'select') {
        if (target.closest('#modal')) freeze(context());
        return;
      }
      if (!mode && target.matches('[data-multi-choose-v125]')) {
        const ctx = context(),
          s = ctx?.s;
        if (!s || !s.followBottom) return;
        s.followBottom = false;
        setTimeout(() => {
          if (!mode) thaw(ctx);
        }, 0);
      }
    },
    true
  );
  window.addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') persist();
  });

  /* «Назад» в шапке диалога: сначала выходим из режима, переписка остаётся открытой. */
  if (typeof arrowBackV50 === 'function') {
    const base = arrowBackV50;
    arrowBackV50 = function () {
      if (mode && !mode.busy) {
        const ctx = context();
        if (ctx && ctx.key === mode.key) {
          stepBack();
          return Promise.resolve();
        }
      }
      return base.apply(this, arguments);
    };
  }

  /* Смена аккаунта и выход: режим закрывается, черновики прежнего аккаунта стираются с устройства. */
  function accountChanged(before, after) {
    if (before === after) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    mode = null;
    metas.clear();
    ready = false;
    probeStamp = null;
    if (before) purge(before);
    const last = readRaw(OWNER);
    if (after) {
      if (last && last !== after) purge(last);
      writeRaw(OWNER, after);
    } else if (before) {
      if (last && last !== before) purge(last);
      writeRaw(OWNER, null);
    }
    clearUi();
    schedule();
  }
  if (typeof setAccountV29 === 'function') {
    const base = setAccountV29;
    setAccountV29 = function () {
      const before = me(),
        result = base.apply(this, arguments);
      try {
        accountChanged(before, me());
      } catch {
        /* хранилище недоступно */
      }
      return result;
    };
  }
  try {
    const now = me(),
      last = readRaw(OWNER);
    if (now) {
      if (last && last !== now) purge(last);
      writeRaw(OWNER, now);
    }
  } catch {
    /* хранилище недоступно */
  }

  /* Следим за окном переписки: список сообщений перерисовывается целиком, свои элементы возвращаем на место. */
  function watch() {
    const modal = document.getElementById('modal'),
      overlay = document.getElementById('overlay');
    if (!modal || !overlay) return;
    new MutationObserver(schedule).observe(modal, { childList: true, subtree: true });
    new MutationObserver(schedule).observe(overlay, { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(schedule).observe(modal, { attributes: true, attributeFilter: ['class'] });
    schedule();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else watch();

  window.gimiMultiReplyV125 = { limits: () => ({ ...limits }), active: () => (mode ? mode.step : null) };
})();
