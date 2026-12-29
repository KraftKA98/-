/* ГИММИ: новый аудит, п. 538 — фото, проверка которого не ответила за 20 секунд.
   Желание или предложение уже опубликовано без этого снимка, сам файл загружен. Здесь он запоминается на устройстве
   (только путь файла и номер желания или предложения), а проверка повторяется — кнопкой «Повторить фото сейчас» и сама,
   когда человек снова откроет сайт. Файл заново не передаётся. Прошла проверка — фото прикрепляется.
   Файл по требованию: загружается из request-editor.js / form-photos-v164.js при опоздании проверки и из upload-v127.js,
   когда на устройстве есть запомненные фото. */
(() => {
  const KEY = 'gimmi_photo_late_v164', WEEK = 7 * 864e5, BUCKET = { wish: 'hochu-request-images', offer: 'hochu-offer-images' };
  const read = () => {
    try {
      const list = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(list) ? list.filter(x => x && BUCKET[x.kind] && Array.isArray(x.paths) && Date.now() - x.at < WEEK) : [];
    } catch {
      return []; /* ignore: хранилище браузера недоступно — работаем без запоминания */
    }
  };
  const write = list => {
    try {
      if (list.length) localStorage.setItem(KEY, JSON.stringify(list.slice(-20)));
      else localStorage.removeItem(KEY);
    } catch (e) {
      gimmiCore.report('photo_late_store', 'photo-late-v164', e); /* хранилище браузера недоступно — фото можно добавить через редактирование */
    }
  };
  const mine = () => (typeof user !== 'undefined' && user?.id ? read().filter(x => x.user === user.id) : []);
  let busy = null, last = 0;

  /* Прикрепить проверенные фото: к желанию — правкой с теми же полями, к предложению — строкой фото. */
  async function attach(entry, good) {
    if (entry.kind === 'offer') {
      for (const path of good) {
        const had = await db.from('offer_images').select('id').eq('offer_id', entry.id).eq('path', path).maybeSingle();
        if (had.error) throw had.error;
        if (!had.data) {
          const r = await db.from('offer_images').insert({ offer_id: entry.id, path });
          if (r.error) throw r.error;
        }
      }
      return;
    }
    const got = await db.from('requests').select('id,revision,title,description,category,city,budget,image_paths').eq('id', entry.id).maybeSingle();
    if (got.error) throw got.error;
    if (!got.data) throw Object.assign(Error('Желание не найдено'), { gone: true });
    const r = got.data, paths = [...new Set([...(r.image_paths || []), ...good])].slice(0, 5);
    const saved = await db.rpc('hochu_request_edit_v240', { p_request_id: r.id, p_expected_revision: r.revision, p_title: r.title, p_description: r.description, p_category: r.category, p_city: r.city, p_budget: r.budget, p_image_paths: paths });
    /* отказ по правилам (чужое, закрытое, с выбранным продавцом) — прикреплять некуда; сбой связи — повторим позже */
    if (saved.error) throw Object.assign(saved.error, { gone: ['42501', 'P0001'].includes(saved.error.code) });
  }

  /* Повторить только проверку. Возвращает { added, waiting }. */
  async function pass(manual) {
    const actor = user.id;
    let added = 0, waiting = 0;
    window.gimiVerifyPhotoV133.hurry = 0;
    for (const entry of mine()) {
      const good = [], keep = [];
      let stop = false;
      for (const path of entry.paths) {
        if (stop) { keep.push(path); continue; }
        const r = await window.gimiVerifyPhotoV133(BUCKET[entry.kind], path, actor);
        if (typeof user === 'undefined' || user?.id !== actor) return { added, waiting };
        if (!r.error) good.push(path);
        else if (!r.rejected) keep.push(path); /* проверка всё ещё не отвечает — попробуем позже; отклонённое фото забываем */
        if (r.late && !manual) stop = true; /* проверка молчит: остальные фото этого желания спросим в следующий раз */
      }
      let gone = false;
      if (good.length)
        try {
          await attach(entry, good);
          added += good.length;
        } catch (e) {
          if (e.gone) gone = true; /* желание закрыто или удалено — прикреплять некуда */
          else keep.push(...good);
          gimmiCore.report('photo_late_attach', 'photo-late-v164', e);
        }
      /* десять неудачных повторов подряд — больше не спрашиваем: фото можно добавить через редактирование */
      const rest = gone || (entry.tries || 0) >= 9 ? [] : keep;
      waiting += rest.length;
      write(read().flatMap(x => (x.user === entry.user && x.kind === entry.kind && x.id === entry.id ? (rest.length ? [{ ...x, paths: rest, tries: (x.tries || 0) + 1 }] : []) : [x])));
    }
    return { added, waiting };
  }
  function retry(manual) {
    if (busy) return manual ? busy.then(() => retry(true)) : busy; /* нажатие во время тихого повтора — повторяем после него */
    if (typeof user === 'undefined' || !user?.id || !mine().length || typeof window.gimiVerifyPhotoV133 !== 'function') return Promise.resolve({ added: 0, waiting: 0 });
    if (!manual && Date.now() - last < 60000) return Promise.resolve({ added: 0, waiting: mine().length });
    last = Date.now();
    busy = pass(manual)
      .then(async out => {
        if (out.added) {
          toast(out.added === 1 ? 'Фото проверено и добавлено' : 'Фото проверены и добавлены: ' + out.added);
          if (typeof refreshAll === 'function') await refreshAll();
        } else if (manual) toast(out.waiting ? 'Фото ещё проверяется. Попробуем снова, когда откроешь сайт.' : 'Это фото не прошло проверку. Добавь другое через редактирование.');
        paint();
        return out;
      })
      .catch(e => {
        gimmiCore.report('photo_late_retry', 'photo-late-v164', e);
        return { added: 0, waiting: mine().length };
      })
      .finally(() => {
        busy = null;
      });
    return busy;
  }

  /* Строка с кнопкой в открытом окне: человек видит, что желание уже на сайте, а фото ещё проверяется. */
  function paint() {
    const host = document.getElementById('modal'), n = mine().filter(x => x.kind === 'wish').length, old = host?.querySelector('[data-photo-late]');
    if (!n || !document.getElementById('overlay')?.classList.contains('show')) return old?.remove();
    if (old) return;
    const box = document.createElement('div');
    box.className = 'notice';
    box.dataset.photoLate = '';
    box.innerHTML = gimmiCore.html`<p>Желание опубликовано. Фото ещё проверяется, добавим сами.</p><button type="button" class="btn ghost" data-action="photo-late-retry">Повторить фото сейчас</button>`;
    host.append(box);
  }
  gimmiCore.actions.on('photo-late-retry', el => {
    if (el) el.disabled = true;
    void retry(true).finally(() => { if (el?.isConnected) el.disabled = false; });
  });
  gimmiCore.hooks.on('request:shown', () => paint());

  /* П. 912: замена существующей фотографии. Запись после того же проверенного upload; сервер решает, разрешена ли замена. */
  async function replaceOffer({ id, oldPath, file, actor, say, after }) {
    if (user?.id !== actor) return;
    if (typeof validateImage === 'function') validateImage(file, 5);
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type] || 'jpg';
    const path = actor + '/' + id + '/' + crypto.randomUUID() + '.' + ext;
    say('Загружаем новое фото…');
    const up = await uploadFileV54(BUCKET.offer, path, file, document.createElement('form'));
    if (up?.error) throw up.error;
    if (user?.id !== actor) return;
    const { data, error } = await db.rpc('gimi_photo_replace_v147', { p_old: oldPath, p_new: path });
    if (user?.id !== actor) return;
    if (error || !data?.ok) {
      await db.storage.from(BUCKET.offer).remove([path]).catch(() => null);
      throw error || Error('Не удалось заменить фото');
    }
    await db.storage.from(BUCKET.offer).remove([oldPath]).catch(() => null);
    if (user?.id !== actor) return;
    if (typeof offerImages !== 'undefined') for (const i of offerImages) if (i.path === oldPath) i.path = path;
    after(path);
    say('Фото заменено');
    if (typeof refreshAll === 'function') await refreshAll();
  }

  window.gimmiPhotoLate = {
    /* Запомнить загруженные фото, проверка которых не ответила. */
    keep(kind, id, paths) {
      if (typeof user === 'undefined' || !user?.id || !BUCKET[kind] || !paths?.length) return;
      const list = read().filter(x => !(x.user === user.id && x.kind === kind && x.id === id));
      list.push({ user: user.id, kind, id, paths: paths.slice(0, 8), at: Date.now() });
      write(list);
      if (kind === 'wish') return setTimeout(paint, 0);
      /* предложение: формы на экране уже нет — говорим отдельным окном */
      void gimmiCore.ask({ title: 'Предложение отправлено', text: 'Фото ещё проверяется, добавим сами.', input: false, ok: 'Повторить фото сейчас', cancel: 'Хорошо' }).then(yes => yes && retry(true));
    },
    retry,
    replaceOffer,
    paint
  };
})();
