// ГИММИ v147: проверка подлинности фото продавцов. Пометки под фото в отклике, «Попросить фото», подсказка продавцу, раздел админки.
// Проверка никогда не мешает загрузке: любая ошибка = фото без пометки, всё работает как раньше.
(function () {
  'use strict';
  const BUCKET = 'hochu-offer-images',
    WISHES = 'hochu-request-images',
    FN = 'gimi-photo-auth-v147';
  const ASK = 'Сфотографируйте, пожалуйста, товар рядом с листком, где написано „ГИММИ“ и сегодняшняя дата';
  const RANK = { own: 1, web: 2, ads: 3, dup: 4 };

  /* ---------- Чистая логика (проверяется тестами) ---------- */
  /* gimi-print-start */
  const N = 32,
    K = 8,
    SIG = 16;
  const COS = (() => {
    const t = new Float64Array(N * N);
    for (let u = 0; u < N; u++)
      for (let x = 0; x < N; x++) t[u * N + x] = Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N));
    return t;
  })();
  function grayGrid(rgba, width, height, size) {
    const out = new Float64Array(size * size);
    for (let gy = 0; gy < size; gy++) {
      const y0 = Math.floor((gy * height) / size),
        y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / size));
      for (let gx = 0; gx < size; gx++) {
        const x0 = Math.floor((gx * width) / size),
          x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / size));
        let sum = 0,
          n = 0;
        const sy = Math.max(1, Math.floor((y1 - y0) / 8)),
          sx = Math.max(1, Math.floor((x1 - x0) / 8));
        for (let y = y0; y < y1 && y < height; y += sy)
          for (let x = x0; x < x1 && x < width; x += sx) {
            const i = (y * width + x) * 4,
              a = rgba[i + 3] / 255;
            sum += (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) * a + 255 * (1 - a);
            n++;
          }
        out[gy * size + gx] = n ? sum / n : 0;
      }
    }
    return out;
  }
  /* Тот же расчёт, что на сервере (photo-core.mjs): нужен только для WebP, который сервер не раскодирует. */
  function printOfPixels(rgba, width, height) {
    if (!rgba || width < 8 || height < 8 || rgba.length < width * height * 4) return null;
    const g = grayGrid(rgba, width, height, N),
      rows = new Float64Array(N * K),
      coef = new Float64Array(K * K);
    for (let y = 0; y < N; y++)
      for (let u = 0; u < K; u++) {
        let s = 0;
        for (let x = 0; x < N; x++) s += g[y * N + x] * COS[u * N + x];
        rows[y * K + u] = s;
      }
    for (let v = 0; v < K; v++)
      for (let u = 0; u < K; u++) {
        let s = 0;
        for (let y = 0; y < N; y++) s += rows[y * K + u] * COS[v * N + y];
        coef[v * K + u] = s;
      }
    const rest = Array.from(coef.slice(1)).sort((a, b) => a - b),
      median = (rest[31] + rest[30]) / 2;
    let hash = '';
    for (let i = 0; i < 64; i += 4) {
      let nib = 0;
      for (let b = 0; b < 4; b++) nib = (nib << 1) | (coef[i + b] > median ? 1 : 0);
      hash += nib.toString(16);
    }
    const s = grayGrid(rgba, width, height, SIG);
    let mean = 0;
    for (const v of s) mean += v;
    mean /= s.length;
    let dev = 0;
    for (const v of s) dev += (v - mean) ** 2;
    dev = Math.sqrt(dev / s.length) || 1;
    let sig = '';
    for (const v of s) sig += Math.max(0, Math.min(15, Math.round(((v - mean) / dev) * 3 + 7.5))).toString(16);
    return { hash, sig };
  }
  /* gimi-print-end */
  const core = {
    ASK,
    printOfPixels,
    /* Самая серьёзная пометка среди фото одного отклика. */
    worst(list) {
      let best = null;
      for (const m of list || []) if (m && RANK[m.level] && (!best || RANK[m.level] > RANK[best.level])) best = m;
      return best;
    },
    kindWord: kind =>
      kind === 'ad'
        ? 'объявление'
        : kind === 'shop'
          ? 'магазин или производитель'
          : kind === 'site'
            ? 'другой сайт'
            : '',
    /* Что показать под фото. mine — смотрит сам продавец. Ссылок здесь нет и быть не может: сервер отдаёт только уровень и тип. */
    view(mark, mine) {
      if (!mark || !RANK[mark.level]) return null;
      const where = core.kindWord(mark.kind),
        found = where ? ` Где найдено: ${where}.` : '';
      const base = {
        own: {
          tone: 'own',
          icon: '🟢',
          title: 'Своё фото',
          text: 'Мы поискали это фото в интернете и не нашли его на других сайтах.',
          why: 'Это не гарантия, но хороший знак: скорее всего, продавец сфотографировал товар сам.'
        },
        web: {
          tone: 'web',
          icon: '🟡',
          title: 'Фото есть в интернете',
          text:
            'Возможно, это фото производителя или с другого сайта. Попроси продавца сфотографировать товар сейчас.' +
            found,
          why: 'Это не значит, что продавец обманывает: многие берут снимок с сайта производителя или магазина. Просто по такому фото не видно, как выглядит именно этот товар.'
        },
        ads: {
          tone: 'ads',
          icon: '🟠',
          title: 'Фото найдено в чужом объявлении',
          text: 'Такое же фото есть в объявлении на другом сайте. Попроси продавца сфотографировать товар сейчас.',
          why: 'Это не обязательно обман: продавец мог сам разместить то объявление. Но свежий снимок с листком и датой быстро снимет вопрос.'
        },
        dup: {
          tone: 'dup',
          icon: '🔴',
          title: 'Это фото уже использовал другой продавец на ГИММИ',
          text: 'Одно и то же фото у двух разных продавцов. Попроси свежий снимок товара, прежде чем договариваться.',
          why: 'Это не обязательно мошенничество: продавцы могут работать вместе или взять одно фото у поставщика. Но настоящий товар легко сфотографировать ещё раз — рядом с листком и датой.'
        }
      }[mark.level];
      const warn = mark.level !== 'own';
      if (mine) {
        return {
          ...base,
          ask: false,
          report: false,
          replace: warn,
          text: !warn
            ? base.text
            : (mark.level === 'dup'
                ? 'Это фото уже использовал другой продавец на ГИММИ.'
                : 'Это фото найдено в интернете.') +
              ' Покупатели больше доверяют оригинальным снимкам. Добавь своё фото товара.',
          why: !warn
            ? base.why
            : 'Покупатель видит под фото такую же пометку. Загрузке она не мешает, отклик работает как обычно.'
        };
      }
      return { ...base, ask: warn, report: mark.level === 'dup', replace: false };
    },
    domains: text => [
      ...new Set(
        String(text || '')
          .toLowerCase()
          .split(/[\s,;]+/)
          .map(v =>
            v
              .replace(/^https?:\/\//, '')
              .replace(/^www\./, '')
              .replace(/\/.*$/, '')
          )
          .filter(v => /^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(v))
      )
    ],
    statusWord: s =>
      ({
        new: 'Новый',
        confirmed: 'Подтверждён',
        false_positive: 'Ложное срабатывание',
        replaced: 'Фото заменено продавцом'
      })[s] || s,
    levelWord: l =>
      ({
        dup: '🔴 Повтор у другого продавца',
        ads: '🟠 Чужое объявление',
        web: '🟡 Есть в интернете',
        own: '🟢 Своё фото'
      })[l] || l
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = core;
    return;
  }
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.gimiPhotoAuthV147 = core;

  const E = v =>
    typeof esc === 'function'
      ? esc(v)
      : String(v ?? '').replace(
          /[&<>"']/g,
          c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
        );
  const say = text => {
    try {
      if (typeof toast === 'function') toast(text);
    } catch {
      /* без уведомления */
    }
  };
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const ready = () => typeof db !== 'undefined' && db && me();
  const imagesOf = id =>
    typeof offerImages !== 'undefined' && Array.isArray(offerImages) ? offerImages.filter(i => i.offer_id === id) : [];

  /* ---------- Проверка после загрузки (не ждём её и не показываем ошибок) ---------- */
  async function clientPrint(bucket, path) {
    const signed = await db.storage.from(bucket).createSignedUrl(path, 60);
    if (signed.error) return null;
    const blob = await (await fetch(signed.data.signedUrl)).blob(),
      bitmap = await createImageBitmap(blob);
    try {
      const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height)),
        canvas = document.createElement('canvas');
      canvas.width = Math.max(8, Math.round(bitmap.width * scale));
      canvas.height = Math.max(8, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return printOfPixels(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    } finally {
      bitmap.close?.();
    }
  }
  async function check(bucket, path) {
    try {
      if (!ready() || !db.functions) return;
      const actor = me();
      let print = null;
      if (/\.webp$/i.test(path) && typeof createImageBitmap === 'function')
        print = await clientPrint(bucket, path).catch(() => null);
      const { data, error } = await db.functions.invoke(FN, {
        body: print ? { bucket, path, print } : { bucket, path }
      });
      if (error || !data || me() !== actor || bucket !== BUCKET) return;
      cache.delete(path);
      schedule();
      if (data.level && data.level !== 'own') hint(path, data.level);
    } catch {
      /* проверка необязательна */
    }
  }
  if (typeof window.gimiVerifyPhotoV133 === 'function') {
    const verifyBase = window.gimiVerifyPhotoV133;
    window.gimiVerifyPhotoV133 = async function (bucket, path) {
      const result = await verifyBase.apply(this, arguments);
      if (result && !result.error && (bucket === BUCKET || bucket === WISHES)) setTimeout(() => check(bucket, path), 0);
      return result;
    };
  }

  /* ---------- Пометки под фото ---------- */
  const cache = new Map(); /* путь → { at, mark } */
  const asked = new Set();
  let timer = 0,
    busy = false,
    again = false;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(refresh, 250);
  }
  function hosts() {
    const map = new Map(),
      add = (id, el, kind) => {
        if (!/^[0-9a-f-]{36}$/i.test(id || '')) return;
        if (!map.has(id)) map.set(id, []);
        map.get(id).push({ el, kind });
      };
    document.querySelectorAll('[id^="gallery-"]').forEach(el => add(el.id.slice(8), el, 'gallery'));
    const chat = document.getElementById('chatMessages');
    if (chat?.dataset.offerId) add(chat.dataset.offerId, chat.closest('.chat-scroll') || chat, 'chat');
    return map;
  }
  async function refresh() {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      const map = ready() ? hosts() : new Map(),
        now = Date.now(),
        need = [];
      for (const id of map.keys())
        for (const img of imagesOf(id)) {
          const c = cache.get(img.path);
          if (!c || now - c.at > 120000) need.push(img.path);
        }
      if (need.length) {
        const actor = me(),
          { data, error } = await db.rpc('gimi_photo_marks_v147', { p_paths: need.slice(0, 200) });
        if (me() !== actor) return;
        if (!error) {
          const found = new Map((Array.isArray(data) ? data : []).map(m => [m.path, m]));
          for (const p of need) cache.set(p, { at: Date.now(), mark: found.get(p) || null });
        } else
          for (const p of need)
            cache.set(p, { at: Date.now() - 90000, mark: null }); /* ошибка: без пометки, повтор через полминуты */
      }
      const live = new Set();
      for (const [id, list] of map) {
        const mark = core.worst(imagesOf(id).map(i => cache.get(i.path)?.mark)),
          view = mark ? core.view(mark, !!mark.mine) : null;
        for (const { el, kind } of list) {
          const prior = kind === 'chat' ? el.previousElementSibling : el.nextElementSibling,
            old = prior?.matches?.('[data-photo-mark-v147]') ? prior : null;
          if (!view) {
            old?.remove();
            continue;
          }
          const sig = [id, mark.level, mark.kind, mark.mine ? 1 : 0, asked.has(id) ? 1 : 0].join(':');
          if (old?.dataset.sigV147 === sig) {
            live.add(old);
            continue;
          }
          const box = old || document.createElement('div');
          box.className = 'photo-mark-v147 tone-' + view.tone + (kind === 'chat' ? ' in-chat-v147' : '');
          box.dataset.photoMarkV147 = id;
          box.dataset.sigV147 = sig;
          box.dataset.pathV147 = mark.path;
          box.innerHTML = markup(view, id);
          if (!old) el.insertAdjacentElement(kind === 'chat' ? 'beforebegin' : 'afterend', box);
          live.add(box);
        }
      }
      document.querySelectorAll('[data-photo-mark-v147]').forEach(n => {
        if (!live.has(n)) n.remove();
      });
    } catch {
      /* пометки необязательны */
    } finally {
      busy = false;
      if (again) {
        again = false;
        schedule();
      }
    }
  }
  function markup(view, id) {
    const actions = [
      view.ask
        ? `<button type="button" class="btn ghost" data-pm-act="${asked.has(id) ? 'chat' : 'ask'}">${asked.has(id) ? 'Открыть чат' : 'Попросить фото'}</button>`
        : '',
      view.replace ? '<button type="button" class="btn ghost" data-pm-act="replace">Заменить фото</button>' : '',
      view.report ? '<button type="button" class="mini-link" data-pm-act="report">Пожаловаться</button>' : ''
    ].join('');
    return (
      `<button type="button" class="photo-mark-head-v147" data-pm-act="toggle" aria-expanded="false"><span class="photo-mark-icon-v147" aria-hidden="true">${view.icon}</span><b>${E(view.title)}</b><i aria-hidden="true">?</i><span class="sr-only-v147">Что это значит</span></button>` +
      `<p class="photo-mark-text-v147">${E(view.text)}</p><p class="photo-mark-why-v147" hidden>${E(view.why)}</p>${actions ? `<div class="photo-mark-actions-v147">${actions}</div>` : ''}`
    );
  }
  async function ask(id, button) {
    if (!ready() || button.disabled) return;
    button.disabled = true;
    try {
      const { error } = await db.from('messages').insert({ offer_id: id, sender_id: me(), body: ASK });
      if (error) throw error;
      asked.add(id);
      say('Просьба отправлена продавцу');
      schedule();
      if (typeof openChat === 'function') openChat(id);
    } catch (e) {
      say(e?.message || 'Не удалось отправить. Напиши продавцу в чате.');
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }
  /* Замена фото продавцом: новое фото проходит ту же загрузку и проверку файла, затем подменяет старое в отклике. */
  function replace(id, oldPath) {
    if (!ready() || !oldPath) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const actor = me();
      try {
        if (typeof validateImage === 'function') validateImage(file, 5);
        const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type] || 'jpg',
          path = actor + '/' + id + '/' + crypto.randomUUID() + '.' + ext;
        say('Загружаем новое фото…');
        const form = document.createElement('form'),
          up = await uploadFileV54(BUCKET, path, file, form);
        if (up?.error) throw up.error;
        const { data, error } = await db.rpc('gimi_photo_replace_v147', { p_old: oldPath, p_new: path });
        if (error || !data?.ok) {
          await db.storage
            .from(BUCKET)
            .remove([path])
            .catch(() => null);
          throw error || Error('Не удалось заменить фото');
        }
        await db.storage
          .from(BUCKET)
          .remove([oldPath])
          .catch(() => null);
        if (typeof offerImages !== 'undefined') for (const i of offerImages) if (i.path === oldPath) i.path = path;
        cache.delete(oldPath);
        cache.delete(path);
        document.getElementById('photoHintV147')?.remove();
        say('Фото заменено');
        if (typeof refreshAll === 'function') await refreshAll();
        schedule();
      } catch (e) {
        if (me() === actor) say(e?.message || 'Не удалось заменить фото');
      }
    };
    input.click();
  }
  /* Подсказка продавцу сразу после загрузки. Ничего не блокирует. */
  function hint(path, level) {
    const id = path.split('/')[1];
    document.getElementById('photoHintV147')?.remove();
    const view = core.view({ level, kind: '' }, true);
    if (!view) return;
    const box = document.createElement('aside');
    box.id = 'photoHintV147';
    box.className = 'photo-hint-v147 tone-' + view.tone;
    box.setAttribute('role', 'status');
    box.dataset.photoHintOfferV147 = id;
    box.dataset.pathV147 = path;
    box.innerHTML = `<p><span class="photo-mark-icon-v147" aria-hidden="true">${view.icon}</span> ${E(view.text)}</p><div class="photo-mark-actions-v147"><button type="button" class="btn" data-pm-act="replace">Заменить фото</button><button type="button" class="btn ghost" data-pm-act="close-hint">Понятно</button></div>`;
    document.body.append(box);
  }
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-pm-act]');
    if (!button) return;
    const box = button.closest('[data-photo-mark-v147],[data-photo-hint-offer-v147]'),
      act = button.dataset.pmAct;
    if (act === 'admin-status' || act === 'admin-seller') return adminClick(button, act);
    if (!box) return;
    const id = box.dataset.photoMarkV147 || box.dataset.photoHintOfferV147;
    event.preventDefault();
    event.stopPropagation();
    if (act === 'toggle') {
      const why = box.querySelector('.photo-mark-why-v147');
      if (why) {
        why.hidden = !why.hidden;
        button.setAttribute('aria-expanded', String(!why.hidden));
      }
    } else if (act === 'ask') ask(id, button);
    else if (act === 'chat') {
      if (typeof openChat === 'function') openChat(id);
    } else if (act === 'report') {
      const offer = typeof offers !== 'undefined' ? offers.find(o => o.id === id) : null;
      if (offer && typeof openReport === 'function') openReport('seller', offer.seller_id);
    } else if (act === 'replace') replace(id, box.dataset.pathV147);
    else if (act === 'close-hint') box.remove();
  });
  gimmiCore.dom.on(list => {
    for (const m of list) {
      if (m.target.closest?.('[data-photo-mark-v147]')) continue;
      schedule();
      return;
    }
  }); // аудит, п. 090
  schedule();

  /* ---------- Админка: «Проверка фото» ---------- */
  const admin = { level: '', status: '', info: null, rows: [], error: '' };
  const isAdm = () => typeof isAdmin !== 'undefined' && isAdmin && me();
  async function adminRpc(action, data) {
    const r = await db.rpc('gimi_photo_admin_v147', { p_action: action, p_data: data || {} });
    if (r.error) throw r.error;
    return r.data;
  }
  async function adminLoad() {
    if (!isAdm()) return;
    try {
      [admin.info, admin.rows] = await Promise.all([
        adminRpc('settings'),
        adminRpc('list', { level: admin.level, status: admin.status })
      ]);
      admin.error = '';
    } catch (e) {
      admin.error = e?.message || 'Не удалось загрузить';
    }
    adminRender();
    adminThumbs();
  }
  function adminHost() {
    const el = document.getElementById('adminContent');
    if (!el) return null;
    let host = document.getElementById('adminPhotosV147');
    if (!host) {
      host = document.createElement('div');
      host.id = 'adminPhotosV147';
      el.append(host);
    }
    return host;
  }
  const opt = (value, label, current) =>
    `<option value="${value}"${value === current ? ' selected' : ''}>${label}</option>`;
  function adminCase(row, index) {
    const pages = Array.isArray(row.pages) ? row.pages : [],
      date = new Date(row.created_at).toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
    const who = (label, id, name) =>
      id
        ? `<p class="small">${label}: <b>${E(name || 'без имени')}</b> <button type="button" class="mini-link" data-pm-act="admin-seller" data-seller="${E(id)}">Перейти к продавцу →</button></p>`
        : '';
    return `<article class="card photo-case-v147"><div class="row between"><b>${core.levelWord(row.level)}</b><span class="chip">${E(core.statusWord(row.status))}${row.silent ? ' · старое фото, покупателю не показано' : ''}</span></div>
      <p class="small muted">${E(date)}</p><div class="photo-case-pics-v147"><figure><img alt="Проверяемое фото" data-admin-photo-v147="${E(row.bucket)}|${E(row.path)}"><figcaption>Проверяемое фото</figcaption></figure>${row.match_path ? `<figure><img alt="Фото, с которым совпало" data-admin-photo-v147="${E(row.match_bucket)}|${E(row.match_path)}"><figcaption>С ним совпало</figcaption></figure>` : ''}</div>
      ${who('Продавец', row.owner_id, row.owner_name)}${who(row.match_bucket === WISHES ? 'Автор желания с тем же фото' : 'Первый продавец с этим фото', row.match_owner, row.match_name)}
      ${row.match_path ? `<p class="small muted">Отличие отпечатков: ${Number(row.distance) || 0} из 64 · сходство ${Number(row.similarity) || 0}</p>` : ''}
      ${
        pages.length
          ? `<p class="small"><b>Найденные страницы</b></p><ul class="photo-case-pages-v147">${pages
              .slice(0, 12)
              .map(
                p =>
                  `<li>${E(core.kindWord(p.kind) || 'сайт')}: ${/^https?:\/\//i.test(p.page || '') ? `<a href="${E(p.page)}" target="_blank" rel="noopener noreferrer nofollow">${E(p.host || p.page)}</a>` : E(p.host || '')}${p.title ? ' — ' + E(p.title) : ''}</li>`
              )
              .join('')}</ul>`
          : ''
      }
      <div class="photo-mark-actions-v147" data-case="${index}">${row.status !== 'false_positive' ? '<button type="button" class="btn ghost" data-pm-act="admin-status" data-status="false_positive">Ложное срабатывание</button>' : ''}${row.status !== 'confirmed' ? '<button type="button" class="btn ghost" data-pm-act="admin-status" data-status="confirmed">Подтвердить</button>' : ''}${row.status !== 'new' ? '<button type="button" class="mini-link" data-pm-act="admin-status" data-status="new">Вернуть в новые</button>' : ''}</div></article>`;
  }
  function adminRender() {
    const host = adminHost();
    if (!host) return;
    const s = admin.info,
      off = s && !s.can_save ? ' disabled' : '';
    host.innerHTML = `<h2>Проверка фото</h2>${admin.error ? `<div class="notice">${E(admin.error)}</div>` : ''}${
      s
        ? `<div class="card"><b>Отпечатков: ${Number(s.prints) || 0} · открытых случаев: ${Number(s.open_cases) || 0}</b>
      <p class="small muted">Запросы к поиску Яндекса: сегодня ${Number(s.used_today) || 0} из ${Number(s.daily_limit) || 0}, за месяц ${Number(s.used_month) || 0}. Поиск в интернете ${s.layer2 ? 'включён' : 'выключен'}.</p></div>`
        : ''
    }
      <div class="row photo-admin-filter-v147"><label class="small">Что показать <select class="field" id="photoAdminLevelV147">${opt('', 'Красные и оранжевые', admin.level)}${opt('dup', 'Красные: повтор на ГИММИ', admin.level)}${opt('ads', 'Оранжевые: чужое объявление', admin.level)}${opt('web', 'Жёлтые: есть в интернете', admin.level)}</select></label>
      <label class="small">Статус <select class="field" id="photoAdminStatusV147">${opt('', 'Все', admin.status)}${opt('new', 'Новые', admin.status)}${opt('confirmed', 'Подтверждённые', admin.status)}${opt('false_positive', 'Ложные срабатывания', admin.status)}${opt('replaced', 'Фото заменено', admin.status)}</select></label></div>
      ${admin.rows.length ? admin.rows.map(adminCase).join('') : '<div class="empty">Случаев нет</div>'}
      ${
        s
          ? `<h2>Настройки проверки</h2><form class="card" id="photoAdminFormV147">${s.can_save ? '' : '<p class="small muted">Настройки меняет владелец площадки.</p>'}
      <label class="photo-admin-check-v147"><input type="checkbox" name="layer2"${s.layer2 ? ' checked' : ''}${off}> Искать фото в интернете (поиск Яндекса по картинке)</label>
      <p class="small muted">Работает только когда в секретах функции заданы YANDEX_SEARCH_API_KEY и YANDEX_FOLDER_ID. Без ключа запросы не уходят и лимит не тратится.</p>
      <div class="fieldset"><label class="fieldlabel">Запросов к Яндексу в день, не больше</label><input class="field" type="number" name="daily_limit" min="0" max="100000" value="${Number(s.daily_limit) || 0}"${off}></div>
      <div class="fieldset"><label class="fieldlabel">Порог повтора: отличие отпечатков не больше (из 64)</label><input class="field" type="number" name="max_distance" min="0" max="16" value="${Number(s.max_distance) || 0}"${off}></div>
      <div class="fieldset"><label class="fieldlabel">Порог повтора: сходство не меньше (0.80–0.99)</label><input class="field" type="number" name="min_similarity" min="0.8" max="0.99" step="0.005" value="${Number(s.min_similarity) || 0.93}"${off}></div>
      <div class="fieldset"><label class="fieldlabel">Сайты объявлений (по одному в строке)</label><textarea class="field" name="ads" rows="5"${off}>${E((s.ads || []).join('\n'))}</textarea></div>
      <div class="fieldset"><label class="fieldlabel">Магазины и производители (по одному в строке)</label><textarea class="field" name="shops" rows="6"${off}>${E((s.shops || []).join('\n'))}</textarea></div>
      ${s.can_save ? '<button class="btn" type="submit">Сохранить настройки</button>' : ''}</form>`
          : ''
      }`;
  }
  async function adminThumbs() {
    for (const img of document.querySelectorAll('img[data-admin-photo-v147]:not([src])')) {
      const [bucket, path] = img.dataset.adminPhotoV147.split('|');
      try {
        const { data, error } = await db.storage.from(bucket).createSignedUrl(path, 600);
        if (error) throw error;
        if (img.isConnected) img.src = data.signedUrl;
      } catch {
        if (img.isConnected) {
          const note = document.createElement('span');
          note.className = 'small muted';
          note.textContent = 'Фото удалено или недоступно';
          img.replaceWith(note);
        }
      }
    }
  }
  async function adminClick(button, act) {
    if (!isAdm()) return;
    if (act === 'admin-seller') {
      if (typeof showSeller === 'function') showSeller(button.dataset.seller);
      return;
    }
    const row = admin.rows[Number(button.parentElement?.dataset.case)];
    if (!row || button.disabled) return;
    button.disabled = true;
    try {
      await adminRpc('status', { bucket: row.bucket, path: row.path, status: button.dataset.status });
      say(button.dataset.status === 'false_positive' ? 'Пометка снята' : 'Статус обновлён');
      cache.clear();
      await adminLoad();
    } catch (e) {
      say(e?.message || 'Не удалось сохранить');
      if (button.isConnected) button.disabled = false;
    }
  }
  document.addEventListener('change', event => {
    if (event.target.id === 'photoAdminLevelV147') {
      admin.level = event.target.value;
      adminLoad();
    }
    if (event.target.id === 'photoAdminStatusV147') {
      admin.status = event.target.value;
      adminLoad();
    }
  });
  document.addEventListener('submit', async event => {
    if (event.target.id !== 'photoAdminFormV147') return;
    event.preventDefault();
    const f = new FormData(event.target),
      button = event.target.querySelector('button[type=submit]');
    if (button) button.disabled = true;
    try {
      admin.info = await adminRpc('save', {
        layer2: f.get('layer2') === 'on',
        daily_limit: Math.max(0, Math.round(Number(f.get('daily_limit')) || 0)),
        max_distance: Math.min(16, Math.max(0, Math.round(Number(f.get('max_distance')) || 0))),
        min_similarity: Math.min(0.99, Math.max(0.8, Number(f.get('min_similarity')) || 0.93)),
        ads: core.domains(f.get('ads')),
        shops: core.domains(f.get('shops'))
      });
      say('Настройки сохранены');
      adminRender();
      adminThumbs();
    } catch (e) {
      say(e?.message || 'Не удалось сохранить');
      if (button?.isConnected) button.disabled = false;
    }
  });
  /* Встраиваемся в прежнюю админку обёртками: её файл не меняется. Он подгружается только при открытии админки, поэтому ждём его появления. */
  const tabButton = () =>
    `<button class="btn ${typeof adminSection !== 'undefined' && adminSection === 'photos' ? '' : 'ghost'}" data-photo-admin-tab-v147 data-on-click="adminSwitchSection('photos')">${uiIcon('image')}Проверка фото</button>`;
  function installAdmin() {
    if (
      typeof adminSectionTabs !== 'function' ||
      typeof adminSwitchSection !== 'function' ||
      typeof renderAdminPanel !== 'function'
    )
      return;
    if (!adminSectionTabs.gimiV147) {
      const tabsBase = adminSectionTabs,
        switchBase = adminSwitchSection,
        renderBase = renderAdminPanel;
      adminSectionTabs = function () {
        const html = tabsBase.apply(this, arguments),
          at = html.lastIndexOf('</div>');
        return at < 0 ? html + tabButton() : html.slice(0, at) + tabButton() + html.slice(at);
      };
      /* Метки других обёрток (ops, магазины, безопасность) переносим, чтобы они не обернули функцию повторно — порядок модулей не важен. */
      Object.assign(adminSectionTabs, tabsBase);
      adminSectionTabs.gimiV147 = true;
      renderAdminPanel = function () {
        const result = renderBase.apply(this, arguments);
        if (adminSection === 'photos' && isAdm()) {
          adminRender();
          adminThumbs();
        }
        return result;
      };
      adminSwitchSection = function (section) {
        if (section !== 'photos') return switchBase.apply(this, arguments);
        if (!isAdm()) return;
        adminSection = 'photos';
        renderAdminPanel();
        adminLoad();
      };
    }
    /* Админка уже нарисована до встраивания — добавляем кнопку в её ряд вкладок. */
    const first = document.querySelector('#adminContent button[data-on-click^="adminSwitchSection("]');
    if (first && !first.parentElement.querySelector('[data-photo-admin-tab-v147]'))
      first.parentElement.insertAdjacentHTML('beforeend', tabButton());
  }
  gimmiCore.dom.on(() => {
    if (document.getElementById('adminContent')?.querySelector('button[data-on-click^="adminSwitchSection("]'))
      installAdmin();
  });
})();
