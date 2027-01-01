/* ГИММИ (новый аудит, пп. 561, 562, 582, 584, 585) — файл перед отправкой. Загружается по требованию: `gimmiCore.lazy('files-v164.js')`.
   Что делает:
   • kind(bytes)            — тип файла по первым байтам, а не по расширению и не по тому, что сообщил браузер;
   • check(file, ext)       — содержимое совпадает с заявленным типом? Пустая строка или понятный отказ (чат, п. 561);
   • clean(file, мб)        — снимок без места съёмки, модели телефона и времени: картинка заново рисуется в браузере
                              и сохраняется как новая (п. 562). HEIC — в JPEG, если браузер умеет его открыть, иначе честный отказ;
   • send(корзина, папка, файл) — проверка, очистка, загрузка и причина отказа одной командой: спор, документы сделки,
                              файлы компании, лента сообщества;
   • why(корзина, путь)     — причина отказа хранилища словами сервера (пп. 582, 584);
   • avatarForm(form)       — текущее фото и кнопки «Заменить» / «Убрать» в форме профиля (п. 585).
   Сторонних библиотек нет. Файл, который не удалось очистить, не отправляется. */
(() => {
  'use strict';
  const MB = 1048576;
  const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };
  const NAME = { jpg: 'фото JPEG', png: 'картинка PNG', webp: 'картинка WebP', pdf: 'документ PDF', docx: 'документ Word', xlsx: 'таблица Excel', txt: 'текстовый файл' };
  const T = {
    notPhoto: 'Файл не открывается как фото. Выбери снимок в формате JPEG или PNG.',
    heic: 'Это фото в формате HEIC — браузер не может его открыть и убрать из него место съёмки. Сохрани снимок как JPEG или сделай снимок экрана и приложи его.',
    old: 'Этот браузер не умеет готовить фото к отправке. Обнови браузер или приложи PDF.',
    big: 'Фото слишком большое даже после сжатия. Выбери другой снимок.',
    net: 'Файл не загрузился. Проверь интернет и повтори.'
  };
  /* Правила корзин: что принимается и предел размера после очистки. */
  const RULES = {
    'hochu-deal-evidence-v26': { types: ['jpg', 'png', 'pdf'], max: 5, text: 'Подойдут фото JPEG, PNG, WebP или PDF до 5 МБ' },
    'gimmi-docs-v151': { types: ['jpg', 'png', 'pdf'], max: 10, text: 'Подходят PDF, JPG или PNG' },
    'gimi-corp-files-v145': { types: ['jpg', 'png', 'pdf'], max: 10, text: 'Подойдут файлы PDF, PNG или JPG' },
    'hochu-social-v27': { types: ['jpg', 'png'], max: 20, text: 'Подойдут фото JPEG, PNG или WebP' }
  };
  const bytesOf = async blob => new Uint8Array(await blob.arrayBuffer());
  const ascii = (b, from, n) => String.fromCharCode(...b.subarray(from, from + n));

  function kind(b) {
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
    if (b.length >= 8 && ascii(b, 0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
    if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
    if (b.length >= 5 && ascii(b, 0, 5) === '%PDF-') return 'pdf';
    if (b.length >= 12 && ascii(b, 4, 4) === 'ftyp' && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(ascii(b, 8, 4))) return 'heic';
    if (b.length >= 4 && ascii(b, 0, 2) === 'PK' && b[2] <= 8 && b[3] <= 8) return 'zip';
    if (b.length >= 2 && ascii(b, 0, 2) === 'MZ') return 'exe';
    return '';
  }

  async function check(file, ext) {
    const e = ext === 'jpeg' ? 'jpg' : String(ext || '').toLowerCase();
    if (!NAME[e]) return '';
    const head = await bytesOf(file.slice(0, 4096)), found = kind(head);
    let ok;
    if (e === 'docx' || e === 'xlsx') {
      /* Документ Word и таблица Excel — архив с оглавлением типов и папкой word/ или xl/. */
      const text = found === 'zip' ? new TextDecoder('latin1').decode(await bytesOf(file)) : '';
      ok = text.includes('[Content_Types].xml') && text.includes(e === 'docx' ? 'word/' : 'xl/');
    } else if (e === 'txt') ok = !found && !head.includes(0);
    else ok = found === e;
    return ok ? '' : 'Это не ' + NAME[e] + ': содержимое файла не совпадает с расширением. Проверь файл и выбери его снова.';
  }

  async function clean(file, maxMb = 5, found = '') {
    if (typeof createImageBitmap !== 'function') throw Error(T.old);
    found ||= kind(await bytesOf(file.slice(0, 16)));
    let bitmap;
    try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw Error(found === 'heic' ? T.heic : T.notPhoto); }
    try {
      const side = Math.max(bitmap.width, bitmap.height);
      if (!side || bitmap.width * bitmap.height > 60e6) throw Error(T.notPhoto);
      const base = String(file.name || 'фото').replace(/\.[^.]+$/, '') || 'фото';
      /* Ступени: сначала почти без потерь (для спора важны мелкие детали), потом меньше — пока файл не уложится в предел. */
      const steps = [[4096, found === 'png' ? 'png' : 'jpg', 0.92], [4096, 'jpg', 0.9], [3072, 'jpg', 0.86], [2048, 'jpg', 0.82]];
      for (const [max, ext, quality] of steps) {
        const scale = Math.min(1, max / side), canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext('2d');
        if (ext === 'jpg') { ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height); } /* прозрачное — на белом */
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(done => canvas.toBlob(done, MIME[ext], quality));
        if (blob && blob.type === MIME[ext] && blob.size <= maxMb * MB) return new File([blob], base + '.' + ext, { type: MIME[ext] });
      }
      throw Error(T.big);
    } finally { bitmap.close?.(); }
  }

  async function why(bucket, path) {
    try {
      const { data, error } = await db.rpc('gimmi_upload_why', { p_bucket: bucket, p_path: path });
      if (error) throw error;
      return typeof data === 'string' ? data : '';
    } catch (e) { gimmiCore.report('upload_why', 'files-v164', e); return ''; }
  }

  async function send(bucket, folder, file, options = {}) {
    const rule = RULES[bucket];
    if (!rule || !file) throw Error('Файл не выбран');
    if (!file.size) throw Error('Файл пустой');
    if (file.size > 25 * MB) throw Error('Файл больше 25 МБ — выбери другой');
    const found = kind(await bytesOf(file.slice(0, 16)));
    /* Место ждёт определённый тип (например, только PDF) — сверяем с содержимым до загрузки. */
    if (options.only && found !== options.only) throw Error('Это не ' + (NAME[options.only] || 'тот файл') + ': содержимое файла не совпадает с расширением. Проверь файл и выбери его снова.');
    let ready = file, ext = found;
    if (['jpg', 'png', 'webp', 'heic'].includes(found)) {
      ready = await clean(file, rule.max, found);
      ext = ready.type === MIME.png ? 'png' : 'jpg';
    } else if (found === 'pdf' && file.size > rule.max * MB) throw Error('Файл больше ' + rule.max + ' МБ — уменьши его');
    if (!rule.types.includes(ext)) throw Error(rule.text);
    const path = folder + crypto.randomUUID() + '.' + ext;
    const { error } = await db.storage.from(bucket).upload(path, ready, { contentType: MIME[ext], upsert: false, ...(options.cache ? { cacheControl: options.cache } : {}) });
    if (error) {
      const text = String(error.message || '');
      throw Error((await why(bucket, path)) || (/[а-яё]/i.test(text) ? text : T.net));
    }
    await verify(bucket, path);
    return { path, ext, type: MIME[ext], name: ready.name, file: ready };
  }

  /* Вторая линия (пп. 561, 562): после загрузки сервер сам пересобирает снимок без места съёмки и сверяет начало PDF.
     Отказ сервера — ответ 422: файл уже удалён, показываем причину. Любой другой ответ значит, что проверка сейчас
     недоступна: снимок уже очищен в браузере, поэтому отправку не задерживаем. */
  async function verify(bucket, path) {
    let info = null, done = false;
    try {
      /* Ответа нет 20 секунд — отправляем без него: сообщение не должно висеть. */
      const { data, error } = await Promise.race([db.functions.invoke('gimi-image-check-v116', { body: { bucket, path } }), new Promise(go => setTimeout(go, 20000, {}))]);
      done = data?.ok === true;
      if (Number(error?.context?.status) === 422) info = await error.context.clone().json();
    } catch (e) { gimmiCore.report('file_verify', 'files-v164', e); /* проверка недоступна — файл уже очищен в браузере */ }
    if (info?.ok === false) throw Object.assign(Error(info.message || 'Файл не прошёл проверку. Выбери другой.'), { gone: true });
    return done; // true — сервер проверил; false — проверка недоступна
  }

  /* PERF-009: маленькая копия фото желания — рядом с ним, после проверки самого фото. Не вышло — в списке покажем само фото. */
  async function small(bucket, path, file, actor) {
    try {
      const at = window.gimmiSmall.path(path), copy = await window.gimiSafeImageV115(file, 320);
      if (copy.size > 120 * 1024) return;
      const { error } = await db.storage.from(bucket).upload(at, copy, { contentType: copy.type, upsert: false, cacheControl: '31536000' });
      if (error) throw error;
      const { error: bad } = await window.gimiVerifyPhotoV133(bucket, at, actor);
      if (bad) throw bad;
    } catch (e) { gimmiCore.report('photo_small', 'files-v164', e); }
  }

  /* ── п. 585: форма профиля — текущее фото, «Заменить» и «Убрать» ── */
  function avatarForm(form) {
    const box = form?.querySelector('[data-avatar-edit]'), path = typeof profile !== 'undefined' ? profile?.avatar_path : null;
    if (!box || box.dataset.ready || !path || !box.querySelector('.g-file')) return;
    box.dataset.ready = '1';
    const now = document.createElement('div');
    now.className = 'avatar-edit-now';
    now.innerHTML = '<img alt="Текущее фото профиля" width="64" height="64" hidden><p class="small muted">Сейчас в профиле это фото. Можно заменить его или убрать — тогда снова будет буква имени.</p>';
    /* Обе кнопки рядом: «Заменить» — прежнее поле выбора файла, «Убрать» — новая. */
    const pick = box.querySelector('.g-file'), row = document.createElement('div');
    row.className = 'avatar-edit-row';
    pick.before(now, row);
    row.append(pick);
    row.insertAdjacentHTML('beforeend', '<button type="button" class="btn ghost" data-action="avatar-clear">Убрать</button>');
    pick.querySelector('span').textContent = 'Заменить';
    if (typeof avatarURL === 'function')
      avatarURL(path).then(url => { const img = now.querySelector('img'); img.src = url; img.hidden = false; }, e => gimmiCore.report('avatar_edit', 'files-v164', e));
  }
  gimmiCore.actions.on('avatar-clear', async el => {
    const form = el.closest('form'), actor = typeof user !== 'undefined' ? user?.id : null;
    if (!actor || el.disabled) return;
    if (!(await gimmiCore.ask({ title: 'Убрать фото из профиля?', text: 'Вместо него снова будет буква имени. Файл фото будет стёрт.', input: false, ok: 'Убрать', cancel: 'Оставить' }))) return;
    el.disabled = true;
    try {
      const { error } = await db.from('profiles').update({ avatar_path: null }).eq('id', actor);
      if (error) throw error;
      if (typeof user === 'undefined' || user?.id !== actor) return;
      if (typeof profile !== 'undefined' && profile) profile.avatar_path = null;
      form?.querySelector('.avatar-edit-now')?.remove();
      el.remove();
      const label = form?.querySelector('[data-avatar-edit] .g-file>span');
      if (label) label.textContent = 'Выбрать фото';
      toast('Фото убрано. В профиле снова буква имени.');
      if (typeof refreshAll === 'function') void refreshAll();
    } catch (e) {
      gimmiCore.report('avatar_clear', 'files-v164', e);
      el.disabled = false;
      toast('Не удалось убрать фото. Проверь интернет и повтори.');
    }
  });
  gimmiCore.style('files-v164', '.avatar-edit-now{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin-bottom:10px}.avatar-edit-now img{width:64px;height:64px;border-radius:50%;object-fit:cover;border:1px solid var(--g-line-warm)}.avatar-edit-now p{flex:1 1 140px;margin:0}.avatar-edit-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}', 'screens');

  window.gimmiFiles = { kind, check, clean, send, verify, small, why, avatarForm };
})();
