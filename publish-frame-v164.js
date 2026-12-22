/* ГИММИ 164.3.62 (аудит, п. 070): «Рамка желания» — фирменный момент публикации. Название желания сжимается и влетает
   в рамку логотипа, уголки защёлкиваются (по 80 мс), золотая точка загорается — затем виден экран желания.
   Всё длится 0,9 с, движутся только transform и opacity. Касание, клавиша или Escape пропускают показ.
   Ленивый модуль: загружает его подписчик request:published (fixes-v158.js), только когда анимации включены;
   полный показ — первые три публикации. Запросов к серверу нет. Знак — свой класс, а не brand-g-v74: иначе к нему
   применились бы анимации и заливка шапочного логотипа. */
(() => {
  const C = window.gimmiCore;
  if (!C || window.gimmiPublishFrameV164) return;
  C.style('publish-frame-v164', `
    .g-pubframe{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:var(--g-bg,#f4f1e8);cursor:pointer}
    .g-pubframe-box{position:relative;width:min(132px,36vw);aspect-ratio:1}
    .g-pubframe-box svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
    .g-pubframe-box path,.g-pubframe-box circle{transform-box:fill-box;transform-origin:center}
    .g-pubframe-title{position:absolute;left:50%;top:50%;width:max-content;max-width:min(320px,80vw);padding:8px 16px;
      border-radius:999px;background:var(--g-surface,#fff);color:var(--g-ink,#1b221d);box-shadow:var(--g-shadow-sm,0 2px 8px rgba(0,0,0,.08));
      font-size:var(--fs-18,18px);font-weight:600;line-height:1.3;text-align:center;overflow:hidden;text-overflow:ellipsis;
      white-space:nowrap;transform:translate(-50%,-50%)}
    .g-pubframe-ring{fill:none;stroke:var(--g-turn,#c9a25a);stroke-width:3}
    [data-theme-v78="dark"] .g-pubframe-mark path[fill="#2f4a3a"]{fill:#e6ebe3}
    [data-theme-v78="dark"] .g-pubframe-mark path[fill="#86a58c"]{fill:#a9d1b4}
  `, 'components');

  const ease = 'cubic-bezier(.2,.8,.2,1)', spring = 'cubic-bezier(.3,1.3,.5,1)';
  // Полный показ — только первые три публикации на устройстве, чтобы не надоедал.
  function due() {
    try {
      const shown = Number(localStorage.getItem('gimmi-pubframe-v164')) || 0;
      localStorage.setItem('gimmi-pubframe-v164', String(shown + 1));
      return shown < 3;
    } catch {
      return false;
    }
  }
  function play(request) {
    if (document.querySelector('.g-pubframe') || !due()) return Promise.resolve(false);
    const box = document.createElement('div');
    box.className = 'g-pubframe';
    box.setAttribute('aria-hidden', 'true'); // для экранного диктора о публикации сообщает обычное уведомление
    const mark =
      '<svg class="g-pubframe-mark" viewBox="15 15 90 90"><path d="M15 105V18Q15 15 18 15H78V33H33V105Z" fill="#2f4a3a"/>' +
      '<path d="M105 15V102Q105 105 102 105H42V87H87V15Z" fill="#86a58c"/>' +
      '<circle class="g-pubframe-ring" cx="60" cy="60" r="10"/><circle cx="60" cy="60" r="10" fill="#c9a25a"/></svg>';
    const name = String(request?.title || 'Твоё желание').slice(0, 80);
    box.innerHTML = C.html`<div class="g-pubframe-box">${C.html.raw(mark)}<span class="g-pubframe-title">${name}</span></div>`.toString();
    document.body.append(box);
    const [left, right] = box.querySelectorAll('path');
    const [ring, dot] = box.querySelectorAll('circle');
    const title = box.querySelector('.g-pubframe-title');
    const run = [
      box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: ease, fill: 'both' }),
      title.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(.18)', opacity: 0 }], { delay: 80, duration: 260, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'both' }),
      left.animate([{ transform: 'translate(-22%,-22%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { delay: 260, duration: 80, easing: spring, fill: 'both' }),
      right.animate([{ transform: 'translate(22%,22%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { delay: 340, duration: 80, easing: spring, fill: 'both' }),
      dot.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.3)', offset: .6 }, { transform: 'scale(1)' }], { delay: 420, duration: 220, easing: ease, fill: 'both' }),
      ring.animate([{ transform: 'scale(1)', opacity: 0 }, { transform: 'scale(1)', opacity: .9, offset: .05 }, { transform: 'scale(2.6)', opacity: 0 }], { delay: 520, duration: 260, easing: ease, fill: 'both' }),
      box.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 760, duration: 140, easing: ease, fill: 'forwards' })
    ];
    let done;
    const finished = new Promise(resolve => (done = resolve));
    const end = () => {
      if (!box.isConnected) return;
      for (const a of run) a.cancel();
      box.remove();
      removeEventListener('keydown', end, true);
      done(true);
    };
    box.addEventListener('pointerdown', end);
    addEventListener('keydown', end, true);
    run[run.length - 1].finished.then(end, end);
    return finished;
  }
  window.gimmiPublishFrameV164 = play;
})();
