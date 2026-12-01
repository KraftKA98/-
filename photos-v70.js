/* Гими 70 — быстрые фото в ленте.
   1) Обложка берёт уже подписанную ссылку сразу, без второго запроса за «уменьшенной копией».
   2) Подписанные ссылки запоминаются на устройстве до истечения срока: при повторном открытии фото
      показываются без запроса ссылок, а браузер может взять сам файл из своего кэша. */
(() => {
  const KEY = 'gimi-photo-links-v70', MAX = 300;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
  let saveTimer = 0;
  const stored = load();
  function restore() {
    const now = Date.now() + 60000;
    for (const [path, record] of Object.entries(stored)) {
      if (!record || record.expires < now) { delete stored[path]; continue; }
      if (!requestPhotoCache.has(path)) Map.prototype.set.call(requestPhotoCache, path, { url: record.url, expires: record.expires });
    }
  }
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const entries = Object.entries(stored).sort((a, b) => b[1].expires - a[1].expires).slice(0, MAX);
      try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries))); } catch { /* хранилище недоступно или переполнено */ }
    }, 400);
  }
  if (typeof requestPhotoCache === 'undefined') return;
  /* Новые ссылки попадают в постоянное хранилище; очистка при смене аккаунта не теряет действующие ссылки. */
  requestPhotoCache.set = function (path, record) {
    if (record?.url && record.expires) { stored[path] = { url: record.url, expires: record.expires }; persist(); }
    return Map.prototype.set.call(this, path, record);
  };
  requestPhotoCache.clear = function () { Map.prototype.clear.call(this); restore(); };
  restore();

  if (typeof setRequestPhotoSourceV58 === 'function') {
    setRequestPhotoSourceV58 = function (image, record) {
      image.dataset.originalSrcV58 = record.url;
      const cover = image.closest('.request-cover');
      if (!cover) { image.src = record.url; return; }
      if (image.dataset.coverObservedV58 === record.url) return;
      image.dataset.coverObservedV58 = record.url;
      const show = () => { if (!image.isConnected) return; image.decoding = 'async'; image.src = record.url; image.hidden = false; };
      if (typeof IntersectionObserver === 'undefined') return void show();
      const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); show(); } }, { rootMargin: '600px' });
      observer.observe(cover);
    };
  }
  /* Запомненная ссылка перестала работать — забываем её и один раз запрашиваем новую. */
  const retried = new Set();
  document.addEventListener('error', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.dataset.requestPhoto) return;
    const path = image.dataset.requestPhoto;
    if (retried.has(path)) return;
    retried.add(path);
    delete stored[path];
    Map.prototype.delete.call(requestPhotoCache, path);
    delete image.dataset.coverObservedV58;
    persist();
    if (typeof queueRequestPhotos === 'function') queueRequestPhotos();
  }, true);

  /* Если ссылки уже известны, показываем фото, не дожидаясь первой загрузки ленты. */
  if (typeof queueRequestPhotos === 'function') setTimeout(() => queueRequestPhotos(), 0);
})();
