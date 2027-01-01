/* MIG-012: новый сайт принимает черновики со старого адреса. Верим только окну, которое нас открыло, и только прежнему адресу.
   Каждая запись проверяется: имя ключа, вид, размер, тип файла. Уже начатый здесь черновик не заменяется — чужой ложится рядом,
   в список «Черновики». Ничего не публикуется и никуда не отправляется. Формат хранилища — как в drafts-v164.js. */
(function () {
  'use strict';
  var FROM = new URL(document.querySelector('meta[name="gimmi-old"]').content).origin, from = window.opener;
  var ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', GUEST = 'gimi_guest_wish_v121';
  var OWN = new RegExp('^hochu_draft_v52_(' + ID + ')_(wish|crowd|meet)$', 'i'), OLD = new RegExp('^gimi_draft_archive_v59_(' + ID + ')_(wish|crowd|meet)_(' + ID + ')$', 'i'), UUID = new RegExp('^' + ID + '$', 'i');
  var LIMIT = { drafts: 100, text: 200000, files: 10, docs: 5, file: 25 * 1024 * 1024 };
  var say = function (text) { document.getElementById('state').textContent = text; }, busy = false, timer;

  function read(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } }
  function store() {
    return new Promise(function (done, fail) {
      var request = indexedDB.open('hochu-device-drafts-v54', 1);
      request.onupgradeneeded = function () { request.result.createObjectStore('media', { keyPath: 'key' }); };
      request.onsuccess = function () { done(request.result); };
      request.onerror = request.onblocked = function () { fail(Error('Хранилище устройства недоступно')); };
    });
  }
  function put(base, row) {
    return new Promise(function (done, fail) {
      var tx = base.transaction('media', 'readwrite'); tx.objectStore('media').put(row);
      tx.oncomplete = done; tx.onerror = tx.onabort = function () { fail(tx.error); };
    });
  }
  var file = function (f, types) {
    return f && f.bytes instanceof ArrayBuffer && f.bytes.byteLength > 0 && f.bytes.byteLength <= LIMIT.file && types.test(String(f.type))
      ? { name: String(f.name || 'photo').slice(0, 200), type: String(f.type), modified: Number(f.modified) || 0, bytes: f.bytes } : null;
  };
  /* Куда положить: тот же ключ; занят другим черновиком — в список «Черновики» этого аккаунта. null — не черновик. */
  function place(key, value) {
    if (!value || typeof value !== 'object' || !UUID.test(value.id) || !value.fields || typeof value.fields !== 'object' || Array.isArray(value.fields)) return null;
    if (JSON.stringify(value).length > LIMIT.text) return null;
    var own = key.match(OWN), old = key.match(OLD), here = read(key);
    if (own && (value.actor !== own[1] || value.kind !== own[2])) return null;
    if (old && (value.actor !== old[1] || value.kind !== old[2] || value.id !== old[3])) return null;
    if (!own && !old && key !== GUEST && key !== GUEST + '_prev') return null;
    if (!here) return { key: key, value: value };
    if (here.id === value.id) return Number(here.updated) >= Number(value.updated) ? { same: true } : { key: key, value: value };
    if (!own) return key === GUEST && !read(GUEST + '_prev') ? { key: GUEST + '_prev', value: value } : null;
    return { key: 'gimi_draft_archive_v59_' + own[1] + '_' + own[2] + '_' + value.id, value: Object.assign({}, value, { archived: true, photo_count: Number(value.photos) || 0 }) };
  }
  async function take(list) {
    var saved = 0, photos = 0, lost = 0, base = null;
    try { base = await store(); } catch (e) { /* ignore: текст сохраним и без фото, об этом скажем ниже */ }
    for (var i = 0; i < list.length && i < LIMIT.drafts; i++) {
      var d = list[i] || {}, to = place(String(d.key), d.value);
      if (!to) { lost++; continue; }
      if (to.same) { saved++; continue; }
      var files = (Array.isArray(d.files) ? d.files : []).slice(0, LIMIT.files).map(function (f) { return file(f, /^image\//); }).filter(Boolean);
      var docs = (Array.isArray(d.docs) ? d.docs : []).slice(0, LIMIT.docs).map(function (x) { var f = file(x && x.file, /./); return f && { kind: String(x.kind || '').slice(0, 40), file: f }; }).filter(Boolean);
      if (!write(to.key, to.value)) { lost++; continue; }
      saved++;
      if (!files.length && !docs.length) continue;
      try { await put(base, { key: to.key, id: to.value.id, updated: Date.now(), files: files, docs: docs, binary153: true }); photos += files.length; }
      catch (e) { lost++; }
    }
    if (base) base.close();
    return { saved: saved, photos: photos, lost: lost };
  }

  if (!from) return say('Эта страница забирает черновики со старого адреса ГИММИ. Открой её кнопкой «Перейти и забрать черновики» на старом адресе.');
  window.addEventListener('message', function (event) {
    if (event.origin !== FROM || event.source !== from || !event.data || event.data.type !== 'gimmi-drafts' || event.data.v !== 1 || !Array.isArray(event.data.drafts) || busy) return;
    busy = true; clearTimeout(timer);
    say('Сохраняем…');
    take(event.data.drafts).then(function (r) {
      say((r.saved ? 'Забрали черновики: ' + r.saved + (r.photos ? ', фото: ' + r.photos : '') + '. Войди в ГИММИ — они в «Моих делах», раздел «Черновики». Черновик, начатый до входа, — на главной.' : 'Черновиков забрать не удалось.')
        + (r.lost ? ' Не поместилось или не прочиталось: ' + r.lost + ' — они остались на старом адресе.' : ''));
      from.postMessage({ type: 'gimmi-drafts-done', saved: r.saved }, FROM);
    });
  });
  timer = setTimeout(function () { say('Старый адрес не ответил. Вернись на его вкладку и нажми кнопку ещё раз.'); }, 20000);
  from.postMessage({ type: 'gimmi-drafts-ready' }, FROM);
})();
