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
  const SHRINK_BUCKETS = new Set(['hochu-request-images', 'hochu-offer-images', 'hochu-crowd-images-v43', 'hochu-avatars']);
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
  async function safeImage(file, maxSide = 1600) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw Error(NOT_PHOTO);
    if (typeof createImageBitmap !== 'function') return file; /* очень старый браузер: остаётся проверка типа и размера */
    let bitmap;
    try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw Error(NOT_PHOTO); }
    try {
      if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 60e6) throw Error(NOT_PHOTO);
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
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
  /* ГИММИ 156 (AUD-017, частично): фото желаний, откликов и «Вместе дешевле» сохраняются с длинной стороной до 1280 px
     (было 1600) — этого хватает для полноэкранного просмотра на телефоне и компьютере, файл меньше примерно на треть.
     Уже загруженные фото не меняются. */
  const PHOTO_SIDE_V156 = 1280;
  /* PERF-009: рядом с фото желания лежит копия до 320 px «<номер>-s.jpg» для списков. Есть ли она, видно по самому номеру: цифра
     версии 8 (RFC 9562 — «свой вид номера») вместо 4, лишних запросов нет. Копия не загрузилась или стёрта — показываем само фото.
     Стирает копию база вместе с фото (gimmi_files.small_gone). Выключатель — photo_small. */
  const noSmall = new Set();
  const smallPath = path => /^[^/]+\/[^/]+\/[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f-]{21}\.[a-z]+$/.test(path) && !noSmall.has(path) ? path.replace(/(\.[a-z]+)$/, '-s$1') : '';
  window.gimmiSmall = {
    id: () => (window.gimmiV156?.flags?.has('photo_small') ? crypto.randomUUID().replace(/^(.{14})4/, '$18') : ''),
    path: smallPath
  };
  async function sendSmall(bucket, path, file, actor) {
    const small = bucket === 'hochu-request-images' && smallPath(path);
    if (!small) return;
    try {
      const copy = await safeImage(file, 320);
      if (copy.size > 120 * 1024) return;
      const { error } = await db.storage.from(bucket).upload(small, copy, { contentType: copy.type, upsert: false, cacheControl: '31536000' });
      if (error) throw error;
      const { error: bad } = await window.gimiVerifyPhotoV133(bucket, small, actor);
      if (bad) throw bad;
    } catch (e) { gimmiCore.report('photo_small', 'photos-v70', e); }
  }
  window.gimiVerifyPhotoV133 = async (bucket, path, actor = typeof user !== 'undefined' ? user?.id : null) => {
    if (!actor || !SHRINK_BUCKETS.has(bucket)) return { error: Error('Фотография недоступна') };
    try {
      /* Новый аудит, п. 538: проверку ждём не дольше 20 секунд; опоздала — следующие фото той же отправки ждут секунду. */
      const verify = window.gimiVerifyPhotoV133;
      let timer;
      const answer = await Promise.race([db.functions.invoke('gimi-image-check-v116', { body: { bucket, path } }),
        new Promise(done => { timer = setTimeout(done, Date.now() - (verify.hurry || 0) < 30000 ? 1000 : 20000); })]);
      clearTimeout(timer);
      if (!answer) { verify.hurry = Date.now(); return { late: true, error: Error('Фото ещё проверяется. Повтори чуть позже.') }; }
      const { data, error } = answer;
      if (typeof user === 'undefined' || user?.id !== actor) return { error: Error('Аккаунт изменился. Войди заново') };
      if (!error && data?.ok === true) return { gimiVerifiedV133: true };
      let info = data;
      try { if (error?.context) info = await error.context.clone().json(); } catch { /* no response body */ }
      const status = Number(error?.context?.status) || 0;
      /* 164.3.81 (п. 094): текст показываем только из ответа самой проверки (ok: false) — у шлюза он английский. */
      return { rejected: [403, 404, 422].includes(status) && info?.ok === false,
        error: Error((info?.ok === false && info.message) || 'Не удалось проверить фотографию. Повтори загрузку — файл передавать заново не нужно.') };
    } catch { return { error: Error('Не удалось проверить фотографию. Проверь соединение и повтори загрузку.') }; }
  };
  if (typeof uploadFileV54 === 'function') {
    const uploadBase = uploadFileV54;
    const pending = new Map();
    uploadFileV54 = async function (bucket, path, file, ...rest) {
      if (!SHRINK_BUCKETS.has(bucket)) return uploadBase.call(this, bucket, path, file, ...rest);
      const actor = typeof user !== 'undefined' ? user?.id : null;
      if (!actor || typeof db === 'undefined' || !db?.functions) return { error: Error('Войди, чтобы загрузить фотографию') };
      // Keep a successful transfer while a transient check is retried; never upload it twice.
      const key = actor + ':' + bucket + ':' + path;
      for (const k of pending.keys()) if (!k.startsWith(actor + ':')) pending.delete(k);
      let staged = pending.get(key);
      if (staged && staged.file !== file) return { error: Error('Добавь фотографию заново') };
      if (!staged) {
        let prepared;
        try { prepared = await safeImage(file, bucket==='hochu-avatars'?512:PHOTO_SIDE_V156); } catch (error) { return { error }; }
        /* 164.3.1 (п. 054): исходник принимается до 25 МБ, лимит хранилища проверяем уже после сжатия. */
        if (prepared.size > (bucket === 'hochu-avatars' ? 3 : 5) * 1048576) return { error: Error('Фото слишком большое даже после сжатия. Выбери другой снимок.') };
        const uploaded = await uploadBase.call(this, bucket, path, prepared, ...rest);
        if (uploaded?.error) return uploaded;
        staged = { file, uploaded }; pending.set(key, staged);
        if (pending.size > 20) pending.delete(pending.keys().next().value);
      }
      const checked = await window.gimiVerifyPhotoV133(bucket, path, actor);
      if (checked.error) { if (checked.rejected) pending.delete(key); return checked; }
      pending.delete(key); void sendSmall(bucket, path, file, actor);
      return { ...staged.uploaded, gimiVerifiedV133: true };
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

  // One observer for all visible lists. Release detached cards after each feed render.
  const pendingCovers = new Map();
  const covers = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting && target.isConnected)continue;
      const show=pendingCovers.get(target);
      pendingCovers.delete(target);
      covers.unobserve(target);
      if(isIntersecting)show?.();
    }
  },{rootMargin:navigator.connection?.saveData?'80px':'320px'});
  if (typeof setRequestPhotoSourceV58 === 'function') {
    setRequestPhotoSourceV58 = function (image, record) {
      image.dataset.originalSrcV58 = record.url;
      const cover = image.closest('.request-cover');
      /* В рамке, где на точки экрана хватает 340 px, — маленькая копия. Ширина 0 — ещё не разложено: берём само фото. */
      const wide = (cover || image.parentElement)?.clientWidth || 999, small = wide * devicePixelRatio <= 340 && PUBLIC_BASE ? smallPath(image.dataset.requestPhoto || '') : '';
      if (small) record = { url: PUBLIC_BASE + small };
      if (!cover) { if(image.getAttribute('src')!==record.url)image.src = record.url; return; }
      if (image.dataset.coverObservedV58 === record.url) return;
      image.dataset.coverObservedV58 = record.url;
      const show = () => { if (!image.isConnected) return; image.decoding = 'async'; image.src = record.url; image.hidden = false; };
      if (!covers) return show();
      pendingCovers.set(cover,show);
      covers.observe(cover);
    };
  }
  /* Запомненная ссылка перестала работать — забываем её и один раз запрашиваем новую. */
  const retried = new Set();
  document.addEventListener('error', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.dataset.requestPhoto) return;
    const path = image.dataset.requestPhoto;
    if (smallPath(path) && image.src.includes(smallPath(path))) { noSmall.add(path); delete image.dataset.coverObservedV58; image.src = image.dataset.originalSrcV58; return; }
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
      for(const cover of pendingCovers.keys())if(!cover.isConnected){
        covers.unobserve(cover);
        pendingCovers.delete(cover);
      }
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
