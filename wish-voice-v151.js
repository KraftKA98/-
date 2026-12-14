/* ГИММИ 151 (CL-042): желание голосом — кнопки микрофона (строка «Хочу» на главной и форма желания).
   Сам мастер (wish-voice-core-v151.js) и разбор фразы (voice-parse-v151.js) весят ~30 КБ и нужны только после нажатия,
   поэтому загружаются по требованию, а не на старте. */
(() => {
  'use strict';
  if (window.openWishVoiceV151) return;
  const MIC = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 0 0-7 0v6A3.5 3.5 0 0 0 12 15Zm6-3.6a1 1 0 1 0-2 0 4 4 0 0 1-8 0 1 1 0 1 0-2 0 6 6 0 0 0 5 5.9V20H8.5a1 1 0 1 0 0 2h7a1 1 0 1 0 0-2H13v-2.7a6 6 0 0 0 5-5.9Z"/></svg>';
  let loading = null;
  function load() {
    if (window.__wishVoiceCoreV151) return Promise.resolve();
    if (!loading) {
      const one = file => new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = './' + file + '?v=151';
        el.onload = () => resolve();
        el.onerror = () => { el.remove(); reject(new Error('Не удалось загрузить голосовой ввод. Проверь интернет и попробуй ещё раз.')); };
        document.head.append(el);
      });
      loading = (typeof window.parseWishSpeechV151 === 'function' ? Promise.resolve() : one('voice-parse-v151.js'))
        .then(() => one('wish-voice-core-v151.js'))
        .catch(e => { loading = null; throw e; });
    }
    return loading;
  }
  // Safari разрешает включить распознавание речи только прямо в ответ на нажатие: если мастер уже загружен,
  // он открывается синхронно, в том же обработчике нажатия.
  function openVoice(opts = {}) {
    if (window.__wishVoiceCoreV151) return window.__wishVoiceCoreV151.open(opts);
    return load().then(() => window.__wishVoiceCoreV151.open(opts), e => { if (typeof toast === 'function') toast(e.message); });
  }
  // Как только кнопка микрофона появилась на экране, мастер подгружается в фоне, когда браузер свободен
  // (после первой отрисовки, не раньше чем через 3 с) — к нажатию он обычно уже готов.
  let preloadAsked = false;
  function preloadSoon() {
    if (preloadAsked) return; preloadAsked = true;
    const go = () => load().catch(() => { preloadAsked = false; });
    const idle = () => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 5000 }) : go());
    const later = () => setTimeout(idle, 3000);
    document.readyState === 'complete' ? later() : addEventListener('load', later, { once: true });
  }

  /* ---------- Кнопки микрофона: форма желания и строка «Хочу» на главной ---------- */
  function paint() {
    const bar = document.getElementById('wishBarV64');
    if (bar && !bar.querySelector('[data-wv-bar]')) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'wv-barmic-v151'; b.dataset.wvBar = ''; b.setAttribute('aria-label', 'Сказать желание голосом'); b.title = 'Сказать голосом'; b.innerHTML = MIC;
      b.addEventListener('click', () => { const t = document.getElementById('wishInputV64')?.value.trim(); openVoice({ source: 'home', text: t && t.length >= 8 ? t : '' }); });
      bar.querySelector('button[type="submit"]')?.before(b);
    }
    if (document.querySelector('[data-wv-bar],[data-wv-form]')) preloadSoon();
    const form = document.querySelector('#modal form[onsubmit*="createRequest"]');
    if (form && !form.querySelector('[data-wv-form]') && !(typeof requestEditorState !== 'undefined' && requestEditorState?.editing)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'wv-formmic-v151'; b.dataset.wvForm = '';
      b.innerHTML = MIC + '<span>Заполнить голосом</span>';
      b.addEventListener('click', () => openVoice({ source: 'form', form }));
      form.prepend(b);
    }
  }
  let timer = 0;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(paint, 80); }).observe(document.documentElement, { childList: true, subtree: true });
  paint();
  window.openWishVoiceV151 = openVoice;
  window.closeWishVoiceV151 = () => window.__wishVoiceCoreV151?.close();
  window.preloadWishVoiceV151 = load;
})();
