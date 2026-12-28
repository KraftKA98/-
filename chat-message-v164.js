/* ГИММИ 164 (новый аудит, п. 490): действия с одним сообщением в обоих чатах.
   «⋯» в пузыре (на компьютере видно при наведении и с клавиатуры), долгое нажатие пальцем или правая кнопка мыши
   раскрывают строку «Ответить · Закрепить · Копировать · …» под этим сообщением; сдвиг пальцем вправо — сразу ответ.
   Сами действия прежние (chat-comfort-v54.js, multireply-v125.js, safety-v151.js) — здесь только показ. */
(() => {
  'use strict';
  const HOLD = 450, HINT = 'gimmi-chat-hint-v164', SIZE = 150; // SIZE — «размер» жеста для общего порога «довёл или передумал»
  const SKIP = 'button,a,input,textarea,select,audio,video,summary,label,img', ROW = '#modal .chat .bubble';
  /* Оформление — в features-v164.css: пузыри видны раньше, чем загрузится этот файл. */

  const able = bubble => !!bubble?.querySelector(':scope>.message-actions-v54') && !document.querySelector('#modal.multi-on-v125,#modal [data-chat-closed]');
  const find = bubble => {
    const s = currentVisibleChatV54();
    return { s, m: s?.rows.find(x => x.id === bubble?.dataset.chatMessageV37) };
  };
  function show(bubble, on) {
    for (const old of document.querySelectorAll('.bubble.is-open-v164')) if (old !== bubble || !on) {
      old.classList.remove('is-open-v164');
      old.querySelector('.msg-more-v164')?.setAttribute('aria-expanded', 'false');
    }
    if (!on || !able(bubble)) return;
    bubble.classList.add('is-open-v164');
    bubble.querySelector('.msg-more-v164')?.setAttribute('aria-expanded', 'true');
    bubble.querySelector('.message-actions-v54').scrollIntoView({ block: 'nearest' });
  }
  gimmiCore.actions.on('msg-menu', el => {
    const bubble = el.closest('.bubble');
    show(bubble, !bubble.classList.contains('is-open-v164'));
  });
  gimmiCore.actions.on('msg-copy', async el => {
    const { m } = find(el.closest('.bubble'));
    if (!m) return;
    try {
      await navigator.clipboard.writeText(m.body);
      toast('Скопировано');
      show(null, false);
    } catch (error) {
      gimmiCore.report('msg-copy', 'chat-message-v164', error);
      toast('Скопировать не получилось');
    }
  });

  /* ---------- Долгое нажатие, правая кнопка, Escape, нажатие мимо ---------- */
  let wait = null, held = false; // held — палец только что удержали: его отрыв не считается нажатием мимо
  const drop = () => { clearTimeout(wait?.timer); wait = null; };
  document.addEventListener('pointerdown', e => {
    drop();
    held = false;
    const at = e.target instanceof Element ? e.target : null, bubble = at?.closest(ROW);
    if (!bubble || e.pointerType === 'mouse' || at.closest(SKIP) || !able(bubble)) return;
    swipe(bubble.closest('.chat'));
    wait = { x: e.clientX, y: e.clientY, timer: setTimeout(() => {
      wait = null;
      held = true;
      navigator.vibrate?.(12);
      show(bubble, true);
    }, HOLD) };
  }, true);
  document.addEventListener('pointermove', e => { if (wait && Math.hypot(e.clientX - wait.x, e.clientY - wait.y) > 8) drop(); }, { passive: true });
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, drop);
  document.addEventListener('contextmenu', e => {
    const bubble = e.target instanceof Element && !e.target.closest(SKIP) && e.target.closest(ROW);
    /* выделил текст мышью — оставляем обычное меню браузера */
    if (!bubble || !able(bubble) || !getSelection()?.isCollapsed) return;
    e.preventDefault();
    drop();
    show(bubble, true);
  });
  document.addEventListener('keydown', e => {
    const bubble = e.key === 'Escape' && document.querySelector('.bubble.is-open-v164');
    if (!bubble) return;
    e.preventDefault();
    e.stopPropagation();
    show(null, false);
    bubble.querySelector('.msg-more-v164')?.focus({ preventScroll: true });
  }, true);
  /* Закрываем после нажатия, а не при касании: иначе переписка сдвинулась бы под пальцем и нажатие ушло бы мимо. */
  document.addEventListener('click', e => {
    const at = e.target instanceof Element ? e.target : null, open = document.querySelector('.bubble.is-open-v164');
    if (!open || at?.closest('[data-action="msg-menu"],[data-action="msg-copy"]') || held) return void (held = false);
    if (!open.contains(at) || at.closest('.message-actions-v54 button')) setTimeout(show, 0, null, false);
  });

  /* ---------- Сдвиг вправо — ответить ---------- */
  const bound = new WeakSet();
  function swipe(host) {
    const M = window.gimmiMotion; // файл движения просим, когда переписка нарисована (ниже)
    if (!M || !host || bound.has(host)) return;
    bound.add(host);
    let bubble = null, armed = false;
    M.drag(host, {
      axis: 'x', dir: 1, hold: true,
      can: e => {
        bubble = e.target.closest(ROW);
        return !!bubble && !e.target.closest(SKIP) && able(bubble);
      },
      start: () => { drop(); armed = false; },
      move: dx => {
        const x = Math.max(0, dx);
        bubble.style.transform = `translateX(${M.rubber(x, 90)}px)`;
        if (!armed && x > SIZE / 2) { armed = true; navigator.vibrate?.(8); }
      },
      end: ({ dx, vx, lost }) => {
        const el = bubble;
        M.spring(M.rubber(Math.max(0, dx), 90), 0, 0, x => { el.style.transform = x ? `translateX(${x}px)` : ''; }, () => { el.style.transform = ''; });
        if (lost || dx <= 0 || !gimmiCore.flung(dx, vx, SIZE)) return;
        const { s, m } = find(el);
        if (m) replyToMessageV54(s.kind, s.id, m.id);
      }
    });
  }

  /* ---------- Подсказка — один раз на устройстве ---------- */
  const drawn = () => {
    if (!matchMedia('(hover:none)').matches || !document.querySelector(ROW)) return;
    gimmiCore.lazy('motion-v164.js', () => window.gimmiMotion).catch(e => gimmiCore.report('chat-swipe', 'chat-message-v164', e));
    try {
      if (localStorage.getItem(HINT)) return;
      localStorage.setItem(HINT, '1');
    } catch { return; /* ignore: память браузера закрыта — подсказка только мешала бы каждый раз */ }
    /* Аудит 116, п. 697: строка над полем ввода, а не всплывающая поверх сообщений; живёт в самом чате — ушёл из него, ушла и она. */
    const list = document.querySelector('#modal .chat-scroll'), form = document.querySelector('#modal .chat-composer');
    if (!form) return;
    const tip = document.createElement('p'), low = list && list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    tip.className = 'chat-network-v137';
    tip.dataset.chatHint = '';
    tip.setAttribute('role', 'status');
    tip.textContent = 'Удержи сообщение — ответить или закрепить';
    form.prepend(tip);
    if (low) list.scrollTop = list.scrollHeight;
    setTimeout(() => tip.remove(), 8000);
  };
  gimmiCore.hooks.on('chat:rows', drawn, { module: 'chat-message-v164' });
  window.gimmiMessage = true;
  drawn(); // первая переписка уже на экране: из-за неё файл и загрузили
})();
