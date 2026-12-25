(() => {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .catch(error => console.warn('PWA: регистрация недоступна', error));
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
  // CL2-DES-13: светлая полоса 56px один раз — со второго визита; не поверх форм, переписки и окон.
  // ГИММИ 158 (AUDIT-070): надпись полосы — в одну строку (в WebKit и Firefox с другим шрифтом полоса вырастала до 69 px).
  gimmiCore.style(
    'pwaCssV159',
    '.pwa-install{position:fixed;z-index:18;left:50%;transform:translateX(-50%);bottom:calc(var(--dock-h,72px) + 12px + env(safe-area-inset-bottom));width:min(92vw,480px);min-height:56px;box-sizing:border-box;display:flex;align-items:center;gap:8px;padding:6px 6px 6px 14px;background:var(--g-paper,#fffdf8);color:var(--g-green,#2f4a3a);border:1px solid var(--g-line,#dce4da);border-radius:var(--g-radius-md,14px);box-shadow:0 4px 18px #1b2a2014;font:14px Manrope,system-ui,sans-serif}.pwa-install strong{flex:1;min-width:0;font-weight:600;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pwa-install.pwa-open strong{white-space:normal}.pwa-install p{margin:0;flex-basis:100%;line-height:1.45;color:var(--g-muted,#5f6b60)}.pwa-install.pwa-open{flex-wrap:wrap;padding-bottom:12px;max-height:calc(100dvh - var(--dock-h,72px) - 40px);overflow:auto}.pwa-install>div{flex-basis:100%}.pwa-install button{min-height:44px;border:0;border-radius:var(--g-radius-md,14px);font:inherit;cursor:pointer}.pwa-install .pwa-accept{background:var(--g-moss,#e3ead7);color:var(--g-green,#2f4a3a);padding:0 14px;font-weight:600}.pwa-install .pwa-close{background:transparent;color:var(--g-muted,#5f6b60);font-size:22px;min-width:44px}'
  ); // AUDIT-039: в слой legacy
  let promptEvent, panel, timer;
  const pwaStoreV157 = (k, v) => {
    try {
      return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v);
    } catch {
      return null; /* ignore: хранилище недоступно (приватный режим) */
    }
  };
  const pwaDoneV157 = () => pwaStoreV157('hochu-pwa-dismissed') === '1' || pwaStoreV157('gimmi-pwa-shown-v157') === '1';
  // Визиты считаем по сессиям вкладки: подсказка появляется не раньше второго визита.
  let visits = Number(pwaStoreV157('gimmi-pwa-visits-v157')) || 0;
  try {
    if (!sessionStorage.getItem('gimmi-pwa-visit-v157')) {
      sessionStorage.setItem('gimmi-pwa-visit-v157', '1');
      pwaStoreV157('gimmi-pwa-visits-v157', String(++visits));
    }
  } catch {
    /* ignore: sessionStorage недоступен */
  }
  const pwaBusyV157 = () => {
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
    if (document.querySelector('.overlay.show, dialog[open]')) return true;
    const page = document.querySelector('.page.active');
    return !page || page.id === 'inbox' || !!page.querySelector('form:focus-within');
  };
  const pwaHideV157 = () => {
    panel?.remove();
    panel = null;
  };
  function show(ios) {
    if (panel || pwaDoneV157() || (visits < 2 && !promptEvent)) return;
    if (pwaBusyV157()) {
      pwaScheduleV157(ios, 8000);
      return;
    }
    panel = document.createElement('aside');
    panel.className = 'pwa-install';
    panel.setAttribute('aria-label', 'Установка приложения');
    panel.innerHTML =
      '<strong>ГИММИ на главном экране</strong><button type="button" class="pwa-accept">' +
      (ios ? 'Как установить' : 'Установить') +
      '</button><button type="button" class="pwa-close" aria-label="Закрыть подсказку">×</button>';
    pwaStoreV157('gimmi-pwa-shown-v157', '1');
    panel.querySelector('.pwa-close').addEventListener('click', () => {
      pwaHideV157();
      pwaStoreV157('hochu-pwa-dismissed', '1');
    });
    const accept = panel.querySelector('.pwa-accept');
    accept.addEventListener('click', async () => {
      if (ios) {
        /* Новый аудит, п. 439: три шага со значками — один текст на все места (ios-install-v164.js, по требованию). */
        if (panel.querySelector('div')) return;
        panel.classList.add('pwa-open');
        const host = panel.appendChild(document.createElement('div'));
        gimmiCore
          .lazy('ios-install-v164.js', () => gimmiCore.hooks.count('ios:guide'))
          .then(() => {
            gimmiCore.hooks.run('ios:guide', { host });
            accept.hidden = true; // шаги уже открыты — кнопка больше не нужна
          })
          .catch(e => {
            host.remove();
            gimmiCore.report('ios-guide', 'pwa', e);
          });
        return;
      }
      if (!promptEvent) return;
      accept.disabled = true;
      try {
        await promptEvent.prompt();
        await promptEvent.userChoice;
      } catch (error) {
        console.warn('PWA: установка отменена', error);
      } finally {
        promptEvent = null;
        pwaHideV157();
      }
    });
    document.body.append(panel);
  }
  function pwaScheduleV157(ios, ms) {
    clearTimeout(timer);
    timer = setTimeout(() => show(ios), ms);
  }
  // Если открыли форму или переписку — полоса уходит и больше не появляется.
  document.addEventListener('focusin', () => {
    if (panel && pwaBusyV157()) pwaHideV157();
  });
  addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    promptEvent = event;
    if (visits >= 2) pwaScheduleV157(false, 1500);
  });
  addEventListener('appinstalled', () => {
    pwaHideV157();
    promptEvent = null;
    pwaStoreV157('gimmi-pwa-shown-v157', '1');
  });
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) pwaScheduleV157(true, 30000);
})();
