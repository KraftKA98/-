/* Гимми 70 — быстрые фото в ленте.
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
  /* ---------- Сжатие фото перед отправкой: длинная сторона до 1600 px ---------- */
  const SHRINK_BUCKETS = new Set(['hochu-request-images', 'hochu-offer-images', 'hochu-crowd-images-v43']);
  async function shrinkImage(file, max = 1600, quality = 0.82) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== 'function') return file;
    let bitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      if (scale === 1 && file.size <= 400 * 1024) return file;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, file.type, quality));
      if (!blob || blob.type !== file.type || blob.size >= file.size) return file;
      return new File([blob], file.name, { type: file.type, lastModified: file.lastModified });
    } catch {
      return file; /* не получилось сжать — отправляем оригинал, как раньше */
    } finally {
      bitmap?.close?.();
    }
  }
  window.gimiShrinkImageV70 = shrinkImage;
  /* Гимми 115: в хранилище фото уходит только то, что браузер смог открыть как картинку, и только пересохранённым
     через canvas (JPEG/PNG/WebP). Повреждённый файл или текст с расширением .jpg не загружается. */
  const NOT_PHOTO = 'Файл не открывается как фото. Выбери снимок в формате JPEG, PNG или WebP.';
  async function safeImage(file) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw Error(NOT_PHOTO);
    if (typeof createImageBitmap !== 'function') return file; /* очень старый браузер: остаётся проверка типа и размера */
    let bitmap;
    try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw Error(NOT_PHOTO); }
    try {
      if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 60e6) throw Error(NOT_PHOTO);
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, file.type, 0.82));
      /* Браузер открыл файл как картинку, но не умеет сохранять в этом формате (например, WebP в Safari):
         отправляем исходный файл — это настоящее изображение, а метаданные уберёт серверная проверка. */
      if (!blob || blob.type !== file.type) return file;
      return new File([blob], file.name, { type: file.type, lastModified: file.lastModified });
    } finally { bitmap.close?.(); }
  }
  window.gimiSafeImageV115 = safeImage;
  if (typeof uploadFileV54 === 'function') {
    const uploadBase = uploadFileV54;
    uploadFileV54 = async function (bucket, path, file, ...rest) {
      if (!SHRINK_BUCKETS.has(bucket)) return uploadBase.call(this, bucket, path, file, ...rest);
      let prepared;
      try { prepared = await safeImage(file); } catch (error) { return { data: null, error }; }
      const uploaded = await uploadBase.call(this, bucket, path, prepared, ...rest);
      /* Гимми 116: серверная проверка содержимого. Включается флагом imageCheck в config.js после выкладки функции. */
      if (uploaded?.error || !window.HOCHU_CONFIG?.imageCheck || typeof db === 'undefined' || !db?.functions) return uploaded;
      /* Отказ — только когда сервер сам отклонил файл (422) или сказал, что файл чужой либо пропал (403, 404).
         Если проверка недоступна (нет связи, сбой или обновление функции), фото остаётся загруженным, как до её появления:
         обязательной её делает отдельный серверный флаг, и тогда непроверенное фото не даст привязать сама база. */
      try {
        const { data, error } = await db.functions.invoke('gimi-image-check-v116', { body: { bucket, path } });
        if (!error) return data?.ok === false && data?.code ? { data: null, error: Error(data.message || 'Фото не прошло проверку. Попробуй другой файл') } : uploaded;
        const response = error.context, status = Number(response?.status) || 0;
        if (![403, 404, 422].includes(status)) return uploaded;
        let info = null;
        try { info = await response.clone().json(); } catch { /* ответ без тела */ }
        /* 403 и 404 считаем отказом только с ответом самой функции: если функции нет на сервере, шлюз тоже отвечает 404. */
        if (status !== 422 && !(info?.ok === false && ['forbidden', 'not_found'].includes(info.code))) return uploaded;
        return { data: null, error: Error(info?.message || 'Фото не прошло проверку. Попробуй другой файл') };
      } catch { return uploaded; }
    };
  }
  /* Проверка сразу при выборе фото в желании: неподходящий файл убираем и объясняем почему. */
  if (typeof addRequestPhotos === 'function') {
    const addBase = addRequestPhotos;
    addRequestPhotos = function (input) {
      const state = typeof requestEditorState !== 'undefined' ? requestEditorState : null, before = new Set(state?.files || []);
      const result = addBase.apply(this, arguments);
      if (state && typeof createImageBitmap === 'function') for (const item of state.files.filter(entry => !before.has(entry))) {
        createImageBitmap(item.file).then(bitmap => bitmap.close?.(), () => {
          if (requestEditorState !== state) return;
          const index = state.files.indexOf(item);
          if (index < 0) return;
          state.files.splice(index, 1);
          try { URL.revokeObjectURL(item.url); } catch { /* уже освобождён */ }
          if (typeof renderRequestPhotoDraft === 'function') renderRequestPhotoDraft();
          toast('«' + String(item.file.name).slice(0, 40) + '»: ' + NOT_PHOTO);
        });
      }
      return result;
    };
  }

  if (typeof requestPhotoCache === 'undefined') return;
  /* Хранилище фото желаний открытое: у каждого фото постоянный адрес, запрашивать ссылку не нужно. */
  const PUBLIC_BASE = window.HOCHU_CONFIG?.supabaseUrl ? window.HOCHU_CONFIG.supabaseUrl.replace(/\/$/, '') + '/storage/v1/object/public/hochu-request-images/' : '';
  if (PUBLIC_BASE) {
    const publicUrl = path => PUBLIC_BASE + String(path).split('/').map(encodeURIComponent).join('/');
    requestPhotoCache.get = function (path) { return { url: publicUrl(path), expires: Date.now() + 86400000 }; };
    requestPhotoCache.has = function () { return true; };
  }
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

  /* Подпись «Загружаем фото…» не должна висеть бесконечно: если за 20 секунд в галерее не появилось ни одного фото,
     показываем заглушку с кнопкой повтора (её рисует markRequestPhotoV51). */
  if (typeof queueRequestPhotos === 'function' && typeof markRequestPhotoV51 === 'function') {
    const baseQueue = queueRequestPhotos;
    let sweep = 0;
    queueRequestPhotos = function () {
      const result = baseQueue.apply(this, arguments);
      clearTimeout(sweep);
      sweep = setTimeout(() => {
        for (const gallery of document.querySelectorAll('.request-photo-gallery')) {
          if ([...gallery.querySelectorAll('a[data-request-photo-link]')].some(link => !link.hidden)) continue;
          for (const image of gallery.querySelectorAll('img[data-request-photo]')) if (image.dataset.photoStateV51 !== 'unavailable') markRequestPhotoV51(image, false);
        }
      }, 20000);
      return result;
    };
  }

  /* Если ссылки уже известны, показываем фото, не дожидаясь первой загрузки ленты. */
  if (typeof queueRequestPhotos === 'function') setTimeout(() => queueRequestPhotos(), 0);
})();
