/* ГИММИ 151 · безопасность.
   CL-045: предупреждения о мошенничестве в чатах. Правила и словари — из базы ГИММИ (gimmi_v151_safety), проверка
   идёт в браузере и на сервере одними и теми же выражениями; текст переписки никуда наружу не отправляется.
   Получатель видит предупреждение под опасным сообщением, отправитель — мягкий вопрос перед отправкой (отправка не блокируется).
   CL-048: статус проверки публикаций («На проверке», «Отклонено», обжалование) в «Моих делах», карточке желания и предложения.
   Расширяет общие suspiciousMessage / updateLinkWarning / approveMessageText (trust-tools.js) обёртками, не дублируя их.
   Админ-часть — safety-admin-v151.js, подгружается только когда открыта панель модерации. */
(() => {
  'use strict';
  const G = typeof window !== 'undefined' ? window : globalThis;
  if (G.gimmiSafetyV151) return;

  /* ---------- Нормализация: зеркало gimmi_v151_safety.norm ---------- */
  const RUN = /(?:^|[^а-яa-z0-9])((?:[а-яa-z0-9][ ._*·,-]{1,3}){3,}[а-яa-z0-9])(?![а-яa-z0-9])/;
  const LAT = 'abcehkmnoprtxy',
    CYR = 'авсенкмпоргтху';
  function norm(p) {
    if (p == null) return '';
    let t = String(p)
      .slice(0, 6000)
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[­​-‏⁠﻿]/g, '')
      .replace(/\s/g, ' ');
    for (let i = 0; i <= 30; i++) {
      const m = t.match(RUN);
      if (!m) break;
      let tok = m[1].replace(/ {2,}/g, '|');
      if (/[._*·,-]/.test(tok)) tok = tok.replace(/ /g, '|');
      tok = tok.replace(/[ ._*·,-]/g, '').replace(/\|/g, ' ');
      t = t.split(m[1]).join(tok);
    }
    t = t.replace(/ +/g, ' ');
    const seen = new Set();
    for (const [tok] of t.matchAll(/[а-яa-z0-9]*[а-я][а-яa-z0-9]*/g)) {
      if (seen.has(tok) || !/[a-z0-9]/.test(tok)) continue;
      seen.add(tok);
      let fixed = [...tok]
        .map(c => {
          const i = LAT.indexOf(c);
          return i < 0 ? c : CYR[i];
        })
        .join('');
      fixed = fixed
        .replace(/([а-я])0(?=[а-я])/g, '$1о')
        .replace(/([а-я])3(?=[а-я])/g, '$1з')
        .replace(/([а-я])6(?=[а-я])/g, '$1б')
        .replace(/^3(?=[а-я]{2})/, 'з')
        .replace(/^0(?=[а-я]{2})/, 'о');
      if (fixed !== tok) t = t.replace(new RegExp('(^|[^а-яa-z0-9])' + tok + '(?![а-яa-z0-9])', 'g'), '$1' + fixed);
    }
    return t.replace(/\s+/g, ' ').trim();
  }

  /* ---------- Правила чата ---------- */
  const compile = (src, flags) => {
    try {
      return src ? new RegExp(src, flags) : null;
    } catch {
      return null;
    }
  };
  let rules = null;
  function setRules(data) {
    if (!data || !Array.isArray(data.rules)) return false;
    const list = data.rules
      .map(r => ({ ...r, re: compile('(' + r.pattern + ')'), allowRe: compile(r.allow, 'g') }))
      .filter(r => r.re)
      .sort((a, b) => (a.severity === 'high' ? 0 : 1) - (b.severity === 'high' ? 0 : 1) || (a.code < b.code ? -1 : 1));
    rules = { list, allow: (data.allow || []).map(a => compile(a, 'g')).filter(Boolean) };
    return true;
  }
  function scan(text) {
    if (!rules) return [];
    let t = norm(text);
    if (!t) return [];
    for (const a of rules.allow) t = t.replace(a, ' ');
    const out = [];
    for (const r of rules.list) {
      const s = r.allowRe ? t.replace(r.allowRe, ' ') : t,
        m = s.match(r.re);
      if (m)
        out.push({
          code: r.code,
          kind: r.kind,
          severity: r.severity,
          title: r.title,
          message: r.message,
          advice: r.advice,
          fragment: m[1].slice(0, 200)
        });
    }
    return out;
  }
  const api = (G.gimmiSafetyV151 = { norm, scan, setRules, ready: () => !!rules });
  if (typeof document === 'undefined') return;

  /* ---------- Общее ---------- */
  const h = v =>
    String(v ?? '').replace(
      /[&<>"']/g,
      c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  const me = () => {
    try {
      return typeof user !== 'undefined' && user ? user.id : null;
    } catch {
      return null;
    }
  };
  const client = () => {
    try {
      return typeof db !== 'undefined' && db ? db : null;
    } catch {
      return null;
    }
  };
  const say = text => {
    if (typeof toast === 'function') toast(text);
  };
  async function rpc(action, data = {}) {
    const c = client();
    if (!c) throw Error('Нет соединения');
    const { data: out, error } = await c.rpc('gimmi_safety_v151', { p_action: action, p_data: data });
    if (error) throw error;
    return out;
  }
  /* Обёртка сохраняет свойства исходной функции (флаги других модулей, toast.timer) и отмечает нашу. */
  const keep = (wrapper, base) => Object.assign(wrapper, base, { gimmiV151: true });
  const errText = e => (e && e.message) || 'Не удалось выполнить действие';

  /* Правила кэшируются на устройстве на 6 часов: они не личные, а проверка нужна и при плохой связи. */
  const RULES_KEY = 'gimmi-safety-rules-v151';
  try {
    const c = JSON.parse(localStorage.getItem(RULES_KEY) || 'null');
    if (c && c.data) setRules(c.data);
  } catch {
    /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
  }
  let rulesAt = 0,
    rulesBusy = null;
  function loadRules(force) {
    if (!me() || rulesBusy) return rulesBusy;
    try {
      const c = JSON.parse(localStorage.getItem(RULES_KEY) || 'null');
      if (!force && c && Date.now() - c.at < 6 * 3600e3) {
        rulesAt = c.at;
        return null;
      }
    } catch {
      /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
    }
    if (!force && Date.now() - rulesAt < 60e3) return null;
    rulesAt = Date.now();
    rulesBusy = rpc('chat_rules')
      .then(data => {
        if (setRules(data))
          try {
            localStorage.setItem(RULES_KEY, JSON.stringify({ at: Date.now(), data }));
          } catch {
            /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
          }
      })
      .catch(() => {})
      .finally(() => {
        rulesBusy = null;
      });
    return rulesBusy;
  }

  /* ---------- Перед отправкой: расширяем trust-tools.js ---------- */
  const levelOf = hits => (hits.some(x => x.severity === 'high') ? 'high' : hits.length ? 'medium' : '');
  if (typeof suspiciousMessage === 'function' && !suspiciousMessage.gimmiV151) {
    const base = suspiciousMessage;
    suspiciousMessage = keep(function (text) {
      return scan(text).length > 0 || base.apply(this, arguments);
    }, base);
  }
  if (typeof updateLinkWarning === 'function' && !updateLinkWarning.gimmiV151) {
    const base = updateLinkWarning;
    updateLinkWarning = keep(function (input) {
      const result = base.apply(this, arguments),
        host = input && input.form && input.form.querySelector('[data-link-warning]');
      if (!host) return result;
      if (!('baseTextV151' in host.dataset)) host.dataset.baseTextV151 = host.textContent;
      const hits = scan(input.value),
        level = levelOf(hits);
      host.classList.toggle('safety-warn-v151', !!level);
      host.dataset.levelV151 = level;
      if (level) {
        host.hidden = false;
        const top = hits[0];
        host.innerHTML = `<b>${h(level === 'high' ? 'Похоже на схему обмана: ' : 'Проверь: ')}${h(top.title.toLowerCase())}.</b> ${h(top.advice || top.message)}`;
        host.setAttribute('role', 'status');
      } else if (host.dataset.baseTextV151 && host.textContent !== host.dataset.baseTextV151)
        host.textContent = host.dataset.baseTextV151;
      return result;
    }, base);
  }
  if (typeof approveMessageText === 'function' && !approveMessageText.gimmiV151) {
    const base = approveMessageText;
    /* Вопрос задаём только при явном риске (high). Отправка никогда не блокируется: человек может отправить сообщение как есть. */
    approveMessageText = keep(function (text) {
      if (!rules) return base.apply(this, arguments);
      const high = scan(text).filter(x => x.severity === 'high');
      if (!high.length) return true;
      const top = high[0],
        more =
          high.length > 1
            ? ` (и ещё: ${high
                .slice(1, 3)
                .map(x => x.title.toLowerCase())
                .join(', ')})`
            : '';
      return confirm(
        `Проверь сообщение перед отправкой.\n\nПохоже на: ${top.title.toLowerCase()}${more}.\n${top.advice || top.message}\n\nСобеседник увидит предупреждение под этим сообщением. Отправить всё равно?`
      );
    }, base);
  }

  /* ---------- В переписке: предупреждение под опасным сообщением ---------- */
  const flags = new Map(); // ключ kind:id → пометка сервера или null
  const pending = new Set();
  let serverOff = false; // функции нет или она недоступна — показываем проверку на устройстве, без кнопок
  const key = (kind, id) => kind + ':' + id;
  const disputes = new Set(); // открытые формы «Оспорить» (переживают перерисовку переписки)
  const disputeForm = (kind, id) =>
    `<form class="safety-dispute-v151" data-kind="${h(kind)}" data-id="${h(id)}"><label class="fieldlabel" for="sd-${h(id)}">Почему пометка ошибочна</label><textarea id="sd-${h(id)}" class="field" name="text" rows="2" minlength="5" maxlength="500" required placeholder="Например: это ссылка на официальный сайт магазина"></textarea><div class="safety-row-v151"><span class="small muted" data-count-v151>0/500</span><button type="submit" class="btn">Отправить модератору</button></div><p class="small" role="alert"></p></form>`;
  function flagMarkup(kind, id, f, other) {
    const items = (f.items || []).filter(Boolean);
    if (!items.length) return '';
    const titles = [...new Set(items.map(x => x.title))]
      .slice(0, 3)
      .map(t => h(t.toLowerCase()))
      .join(', ');
    const top = items.find(x => x.level === 'high') || items[0],
      tone = f.level === 'high' ? 'high' : 'medium';
    if (other) {
      if (f.recipient_ok)
        return `<div class="safety-flag-v151 tone-ok" data-safety-flag-v151="${h(id)}" role="note"><span>Ты отметил: не мошенничество.</span></div>`;
      return `<div class="safety-flag-v151 tone-${tone}" data-safety-flag-v151="${h(id)}" role="note" aria-label="Предупреждение о сообщении">
<b>${tone === 'high' ? 'Осторожно: похоже на схему обмана' : 'Будь внимательнее'}</b>
<p>${h(top.message)}</p>${top.advice ? `<p class="safety-advice-v151">${h(top.advice)}</p>` : ''}
${items.length > 1 ? `<p class="safety-more-v151">Также: ${titles}.</p>` : ''}
<div class="safety-actions-v151">${serverOff ? '' : `<button type="button" class="btn ghost" data-safety-act-v151="not_fraud" data-kind="${h(kind)}" data-id="${h(id)}" aria-label="Отметить сообщение как не мошенничество">Это не мошенничество</button>`}<a class="mini-link" href="./rules.html#safety" target="_blank" rel="noopener">Как не попасться</a></div></div>`;
    }
    const state =
      f.status === 'confirmed'
        ? 'Модератор подтвердил пометку.'
        : f.disputed
          ? 'Пометка оспорена — модератор проверит.'
          : '';
    return `<div class="safety-flag-v151 tone-own" data-safety-flag-v151="${h(id)}" role="note">
<span>Собеседник видит предупреждение: ${titles}.</span>${state ? ` <span class="safety-state-v151">${h(state)}</span>` : ''}
${!f.disputed && f.status !== 'confirmed' && !serverOff ? (disputes.has(key(kind, id)) ? disputeForm(kind, id) : `<button type="button" class="mini-link" data-safety-act-v151="dispute" data-kind="${h(kind)}" data-id="${h(id)}" aria-expanded="false">Оспорить пометку</button>`) : ''}</div>`;
  }
  function paintBubbles(s) {
    if (!s || !s.host || !s.host.isConnected) return;
    for (const node of s.host.querySelectorAll(':scope > [data-chat-message-v37]')) {
      const id = node.dataset.chatMessageV37,
        k = key(s.kind, id);
      let f = flags.get(k);
      const other = node.classList.contains('other');
      if (f === undefined || (f === null && serverOff)) {
        if (!serverOff || !other) continue;
        const row = (s.rows || []).find(r => r.id === id),
          hits = row ? scan(row.body) : [];
        f = hits.length
          ? {
              level: levelOf(hits),
              items: hits.map(x => ({ title: x.title, message: x.message, advice: x.advice, level: x.severity }))
            }
          : null;
      }
      const html = f ? flagMarkup(s.kind, id, f, other) : '',
        sig = html
          ? String(html.length) +
            (f.recipient_ok ? 'o' : '') +
            (f.disputed ? 'd' : '') +
            (disputes.has(k) ? 'f' : '') +
            f.status
          : '';
      const old = node.querySelector(':scope > .safety-flag-v151');
      if ((old ? old.dataset.sigV151 : '') === sig) continue;
      if (old) old.remove();
      if (!html) continue;
      const tpl = document.createElement('template');
      tpl.innerHTML = html.trim();
      const el = tpl.content.firstElementChild;
      el.dataset.sigV151 = sig;
      const time = node.querySelector(':scope > .small.muted');
      node.insertBefore(el, time || null);
    }
  }
  async function loadFlags(s) {
    if (!s || !['offer', 'direct'].includes(s.kind) || !me()) return;
    const ids = (s.rows || [])
      .map(r => r.id)
      .filter(id => id && !flags.has(key(s.kind, id)) && !pending.has(key(s.kind, id)))
      .slice(-200);
    if (ids.length && !serverOff) {
      ids.forEach(id => pending.add(key(s.kind, id)));
      try {
        const out = await rpc('chat_flags', { kind: s.kind, ids });
        ids.forEach(id => flags.set(key(s.kind, id), null));
        for (const f of out || []) flags.set(key(s.kind, f.id), f);
      } catch (e) {
        if (/gimmi_safety_v151|function|404|not found/i.test(String(e && (e.message || e.code)))) serverOff = true;
        /* Временная ошибка (сессия ещё восстанавливается, нет связи): повторим, переписка сама не перерисуется без новых сообщений. */ else if (
          (s.safetyRetryV151 = (s.safetyRetryV151 || 0) + 1) <= 5
        )
          setTimeout(() => {
            if (s.host && s.host.isConnected) void loadFlags(s);
          }, 1500 * s.safetyRetryV151);
      } finally {
        ids.forEach(id => pending.delete(key(s.kind, id)));
      }
    }
    paintBubbles(s);
  }
  if (typeof patchChatRowsV137 === 'function' && !patchChatRowsV137.gimmiV151) {
    const base = patchChatRowsV137;
    patchChatRowsV137 = keep(function (s) {
      const result = base.apply(this, arguments);
      try {
        if (s) states.add(s);
        paintBubbles(s);
        void loadFlags(s);
      } catch (e) {
        reportError('caught_error', 'safety-v151', 'patchChatRows', e);
      }
      return result;
    }, base);
  }
  /* Открытые переписки: после отметки перерисовываем ту, где стоит сообщение. */
  const states = new Set();
  function repaint() {
    for (const s of [...states]) {
      if (s.host && s.host.isConnected) paintBubbles(s);
      else states.delete(s);
    }
  }
  document.addEventListener('click', async event => {
    const button = event.target.closest && event.target.closest('[data-safety-act-v151]');
    if (!button) return;
    const act = button.dataset.safetyActV151,
      kind = button.dataset.kind,
      id = button.dataset.id,
      k = key(kind, id);
    if (act === 'not_fraud') {
      button.disabled = true;
      try {
        await rpc('chat_feedback', { kind, id, action: 'not_fraud' });
        const f = flags.get(k);
        if (f) f.recipient_ok = true;
        say('Спасибо: пометка будет учтена при проверке');
      } catch (e) {
        say(errText(e));
        button.disabled = false;
      }
      repaint();
    } else if (act === 'dispute') {
      disputes.add(k);
      repaint();
      const area = document.getElementById('sd-' + id);
      if (area) area.focus();
    }
  });
  document.addEventListener('input', event => {
    const t = event.target;
    if (!t.closest || !t.matches('textarea')) return;
    const form = t.closest('.safety-dispute-v151,.safety-appeal-v151');
    if (!form) return;
    const c = form.querySelector('[data-count-v151]');
    if (c) c.textContent = t.value.length + '/500';
  });
  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.matches && form.matches('.safety-dispute-v151')) {
      event.preventDefault();
      const kind = form.dataset.kind,
        id = form.dataset.id,
        text = form.elements.text.value.trim(),
        alert = form.querySelector('[role=alert]'),
        b = form.querySelector('[type=submit]');
      if (text.length < 5) {
        alert.textContent = 'Напиши хотя бы пару слов (от 5 символов)';
        return;
      }
      b.disabled = true;
      try {
        await rpc('chat_feedback', { kind, id, action: 'dispute', text });
        const f = flags.get(key(kind, id));
        if (f) {
          f.disputed = true;
          if (f.status === 'new') f.status = 'review';
        }
        disputes.delete(key(kind, id));
        say('Пометка оспорена: модератор проверит');
        repaint();
      } catch (e) {
        alert.textContent = errText(e);
        b.disabled = false;
      }
    } else if (form.matches && form.matches('.safety-appeal-v151')) {
      event.preventDefault();
      const id = form.dataset.target,
        text = form.elements.text.value.trim(),
        alert = form.querySelector('[role=alert]'),
        b = form.querySelector('[type=submit]');
      if (text.length < 10) {
        alert.textContent = 'Опиши подробнее (от 10 символов)';
        return;
      }
      b.disabled = true;
      try {
        await rpc('appeal', { target_id: id, text });
        say('Обжалование отправлено. Решение придёт в уведомлениях');
        await loadMine(true);
      } catch (e) {
        alert.textContent = errText(e);
        b.disabled = false;
      }
    }
  });

  /* ---------- Публикации на проверке ---------- */
  let mine = new Map(),
    mineAt = 0,
    mineBusy = null,
    mineOff = false,
    mineLoaded = false,
    mineAgain = false;
  const announced = new Set();
  function loadMine(force) {
    if (!me() || mineOff) {
      mine = new Map();
      return Promise.resolve();
    }
    if (mineBusy) {
      if (force) mineAgain = true;
      return mineBusy;
    }
    if (!force && Date.now() - mineAt < 20e3) return Promise.resolve();
    mineAt = Date.now();
    const owner = me();
    mineBusy = rpc('mine')
      .then(out => {
        if (!owner || owner !== me()) return;
        const next = new Map((out || []).map(x => [x.target_id, x]));
        const fresh = [...next.values()].find(
          x =>
            x.status === 'pending' &&
            !mine.has(x.target_id) &&
            !announced.has(x.target_id) &&
            (mineLoaded || Date.now() - Date.parse(x.updated_at) < 120e3)
        );
        for (const id of next.keys()) announced.add(id);
        const moved = [...new Set([...mine.keys(), ...next.keys()])].some(
          id => reviewing(mine.get(id)) !== reviewing(next.get(id))
        );
        mine = next;
        mineLoaded = true;
        schedule();
        if (moved && typeof mode !== 'undefined' && mode === 'activity' && activityMode === 'requests')
          renderActivityV34();
        /* Публикация ушла на проверку: говорим об этом вместо «Опубликовано» (после общего сообщения формы). */
        if (fresh)
          setTimeout(
            () =>
              say(
                fresh.kind === 'request'
                  ? 'Желание отправлено на проверку: пока его видишь только ты. Результат придёт в уведомлениях.'
                  : 'Предложение отправлено на проверку: покупатель увидит его после модератора.'
              ),
            400
          );
      })
      .catch(e => {
        if (/function|404|not found/i.test(String(e && (e.message || e.code)))) mineOff = true;
      })
      .finally(() => {
        mineBusy = null;
        if (mineAgain) {
          mineAgain = false;
          void loadMine(true);
        }
      });
    return mineBusy;
  }
  const STATUS = {
    pending: ['На проверке', 'wait'],
    appealed: ['Обжалование на рассмотрении', 'wait'],
    rejected: ['Отклонено модератором', 'stop']
  };
  function reasonsMarkup(item) {
    const list = (item.reasons || [])
      .map(
        r =>
          `<li><b>${h(r.title)}</b>${r.section_title ? ` — <a href="./prohibited.html#${h(r.section)}" target="_blank" rel="noopener">раздел ${h(r.section_title)}</a>` : ''}</li>`
      )
      .join('');
    return list ? `<ul class="safety-reasons-v151">${list}</ul>` : '';
  }
  function appealMarkup(item) {
    if (!item.can_appeal) return '';
    return `<details class="safety-appeal-box-v151"><summary>${item.status === 'rejected' ? 'Обжаловать решение' : 'Объяснить модератору'}</summary>
<form class="safety-appeal-v151" data-target="${h(item.target_id)}"><label class="fieldlabel" for="sa-${h(item.target_id)}">Почему публикацию стоит разрешить</label><textarea id="sa-${h(item.target_id)}" class="field" name="text" rows="3" minlength="10" maxlength="500" required placeholder="Например: это детская игрушка, а не настоящий предмет"></textarea><div class="safety-row-v151"><span class="small muted" data-count-v151>0/500</span><button type="submit" class="btn">Отправить на пересмотр</button></div><p class="small" role="alert"></p></form></details>`;
  }
  function holdMarkup(item) {
    const [label, tone] = STATUS[item.status] || STATUS.pending,
      req = item.kind === 'request';
    const lead =
      item.status === 'rejected'
        ? req
          ? 'Желание скрыто: модератор решил, что оно нарушает правила.'
          : 'Покупатель не видит это предложение: модератор решил, что оно нарушает правила.'
        : item.status === 'appealed'
          ? 'Модератор пересмотрит решение. Ответ придёт в уведомлениях.'
          : req
            ? 'Желание пока видишь только ты. Его проверит модератор — обычно в течение суток; результат придёт в уведомлениях.'
            : 'Покупатель увидит предложение после проверки модератором. Результат придёт в уведомлениях.';
    return `<section class="safety-hold-v151 tone-${tone}" data-safety-hold-v151="${h(item.target_id)}" aria-label="${h(label)}">
<div class="safety-hold-head-v151"><span class="chip safety-chip-v151" data-tone="${tone}">${h(label)}</span></div>
<p>${h(lead)}</p>${item.status === 'rejected' && item.reason ? `<p class="safety-reason-v151"><b>Причина:</b> ${h(item.reason)}</p>` : ''}
${item.status !== 'rejected' && (item.reasons || []).length ? '<p class="small muted">Что насторожило проверку:</p>' : ''}${reasonsMarkup(item)}
${item.status === 'appealed' && item.appeal_text ? `<p class="small muted">Твоё обращение: «${h(item.appeal_text)}»</p>` : ''}${appealMarkup(item)}</section>`;
  }
  const sigOf = item =>
    item.status + '|' + (item.reason || '') + '|' + (item.can_appeal ? 1 : 0) + '|' + (item.updated_at || '');
  function paintCards() {
    for (const card of document.querySelectorAll('article.wish-card[data-wish-id]')) {
      const item = mine.get(card.dataset.wishId),
        top = card.querySelector('.wish-top');
      const old = card.querySelector('.safety-chip-v151');
      if (!item || !top) {
        if (old) old.remove();
        delete card.dataset.safetyV151;
        continue;
      }
      const [label, tone] = STATUS[item.status] || STATUS.pending;
      card.dataset.safetyV151 = item.status;
      if (old && old.textContent === label) continue;
      if (old) old.remove();
      top.insertAdjacentHTML(
        'beforeend',
        `<span class="chip safety-chip-v151" data-tone="${tone}" aria-label="Статус проверки: ${h(label)}">${h(label)}</span>`
      );
    }
  }
  function paintDetail() {
    const modalNode = document.querySelector('.overlay.show .modal');
    if (!modalNode) return;
    let view = '';
    try {
      view = String((typeof viewCurrentV50 !== 'undefined' && viewCurrentV50 && viewCurrentV50.key) || '');
    } catch {
      /* ignore: необязательный модуль не загружен — шаг пропускаем */
    }
    const id = view.startsWith('request:') ? view.slice(8) : '',
      item = id ? mine.get(id) : null,
      old = modalNode.querySelector('.safety-hold-v151[data-safety-hold-v151]:not(.in-offer-v151)');
    if (!item) {
      if (old) old.remove();
      delete modalNode.dataset.safetyV151;
      return;
    }
    modalNode.dataset.safetyV151 = item.status;
    if (old && old.dataset.safetyHoldV151 === id && old.dataset.sigV151 === sigOf(item)) return;
    if (old) {
      if (old.querySelector('textarea:focus')) return;
      old.remove();
    }
    const tpl = document.createElement('template');
    tpl.innerHTML = holdMarkup(item).trim();
    const el = tpl.content.firstElementChild;
    el.dataset.sigV151 = sigOf(item);
    const anchor = modalNode.querySelector('aside.next-step-v58');
    if (anchor) anchor.before(el);
    else {
      const head = modalNode.querySelector('h2,h3');
      if (head) head.after(el);
      else modalNode.prepend(el);
    }
  }
  function paintOffers() {
    for (const card of document.querySelectorAll('[data-offer-id]')) {
      const item = mine.get(card.dataset.offerId),
        old = card.querySelector(':scope > .safety-hold-v151.in-offer-v151');
      if (!item || item.kind !== 'offer') {
        if (old) old.remove();
        continue;
      }
      if (old && old.dataset.sigV151 === sigOf(item)) continue;
      if (old) {
        if (old.querySelector('textarea:focus')) continue;
        old.remove();
      }
      const tpl = document.createElement('template');
      tpl.innerHTML = holdMarkup(item).trim();
      const el = tpl.content.firstElementChild;
      el.classList.add('in-offer-v151');
      el.dataset.sigV151 = sigOf(item);
      card.append(el);
    }
  }
  let frame = 0;
  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      try {
        paintCards();
        paintDetail();
        paintOffers();
      } catch (e) {
        reportError('caught_error', 'safety-v151', 'paint', e);
      }
    });
  }

  /* ---------- Подключение ---------- */
  let installed = false,
    adminLoading = false;
  function install() {
    if (installed) return;
    installed = true;
    /* Форма желания и отклика зовёт исходные функции напрямую, поэтому слушаем их итоговое сообщение и сразу сверяем статус проверки. */
    if (typeof toast === 'function' && !toast.gimmiV151) {
      const base = toast;
      const wrapped = function (text) {
        const r = base.apply(this, arguments);
        if (/^(Желание опубликовано|Изменения сохранены|Предложение отправлено|Отклик отправлен)/.test(String(text)))
          void loadMine(true);
        return r;
      };
      try {
        toast = keep(wrapped, base);
      } catch (e) {
        gimmiCore.report('silent_1', 'safety-v151', e);
      }
    }
    /* ГИММИ 159 (AUDIT-023): подписчик refresh:done вместо обёртки refreshAll. */
    gimmiCore.hooks.on(
      'refresh:done',
      () => {
        void loadMine();
        void loadRules();
      },
      { order: 195, module: 'safety-v151' }
    );
  }
  function loadAdmin() {
    if (adminLoading || G.gimmiSafetyAdminV151) return;
    adminLoading = true;
    gimmiCore.lazy('safety-admin-v151.js').catch(() => {
      adminLoading = false;
    });
  }
  let lastUser = null;
  gimmiCore.dom.on(() => {
    const uid = me();
    if (uid !== lastUser) {
      lastUser = uid;
      mine = new Map();
      flags.clear();
      announced.clear();
      mineAt = 0;
      mineLoaded = false;
      if (uid) {
        void loadRules();
        void loadMine(true);
      }
    }
    schedule();
    const adminEl = document.getElementById('adminContent');
    if (adminEl && adminEl.querySelector('button[data-on-click^="adminSwitchSection("]')) {
      let adm = false;
      try {
        adm = typeof isAdmin !== 'undefined' && !!isAdmin;
      } catch {
        /* ignore: необязательный модуль не загружен — шаг пропускаем */
      }
      if (adm) loadAdmin();
    }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
  function reviewing(item) {
    return item?.kind === 'request' && ['pending', 'appealed'].includes(item.status);
  }
  api.reviewing = id => reviewing(mine.get(id));
  api.loadMine = loadMine;
  api.loadRules = loadRules;
  api.flags = flags;
})();
