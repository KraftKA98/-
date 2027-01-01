/* MIG-012: страница старого адреса отдаёт черновики новому сайту — сообщением между двумя окнами, без сервера.
   Что уходит: текст черновиков желаний и их фото. Что не уходит: сеанс и ключи входа, зашифрованные черновики сообщений.
   Получатель один — новый адрес: он записан в странице, и браузер не доставит сообщение никому другому. Здесь ничего не
   стирается: если переезд отменят, черновики останутся на месте. */
(function () {
  'use strict';
  var NEW = document.querySelector('meta[name="gimmi-new"]').content, TO = new URL(NEW).origin;
  var KEY = /^(hochu_draft_v52_[0-9a-f-]{36}_(wish|crowd|meet)|gimi_draft_archive_v59_[0-9a-f-]{36}_(wish|crowd|meet)_[0-9a-f-]{36}|gimi_guest_wish_v121(_prev)?)$/i;
  var $ = function (id) { return document.getElementById(id); }, say = function (text) { $('state').textContent = text; };
  var drafts = [], opened = null, timer = 0;

  function texts() {
    var out = [];
    try {
      Object.keys(localStorage).forEach(function (key) {
        if (!KEY.test(key)) return;
        try {
          var value = JSON.parse(localStorage.getItem(key));
          if (value && value.fields && typeof value.fields === 'object') out.push({ key: key, value: value });
        } catch (e) { /* ignore: испорченная запись — не черновик */ }
      });
    } catch (e) { /* ignore: хранилище закрыто — черновиков нет */ }
    return out;
  }
  function media(keys) { // фото — байтами: File и Blob часть браузеров в хранилище и между окнами теряет
    return new Promise(function (done) {
      var request;
      try { request = indexedDB.open('hochu-device-drafts-v54', 1); } catch (e) { return done({}); }
      request.onupgradeneeded = function () { request.transaction.abort(); }; // хранилища не было — не создаём
      request.onerror = function () { done({}); };
      request.onsuccess = function () {
        var base = request.result, rows = {}, tx;
        try { tx = base.transaction('media', 'readonly'); } catch (e) { base.close(); return done({}); }
        keys.forEach(function (key) { var one = tx.objectStore('media').get(key); one.onsuccess = function () { if (one.result) rows[key] = one.result; }; });
        tx.oncomplete = function () { base.close(); done(rows); };
        tx.onerror = tx.onabort = function () { base.close(); done(rows); };
      };
    });
  }
  function bytes(file) {
    if (file && file.bytes instanceof ArrayBuffer) return Promise.resolve({ name: String(file.name || 'photo'), type: String(file.type || ''), modified: Number(file.modified) || 0, bytes: file.bytes });
    if (!(file instanceof Blob) || !file.size) return Promise.resolve(null);
    return file.arrayBuffer().then(function (body) { return { name: file.name || 'photo', type: file.type, modified: file.lastModified || 0, bytes: body }; }, function () { return null; });
  }
  async function pack() {
    var rows = await media(drafts.map(function (d) { return d.key; })), out = [];
    for (var i = 0; i < drafts.length; i++) {
      var d = drafts[i], row = rows[d.key], own = row && row.id === d.value.id ? row : { files: [], docs: [] };
      var files = (await Promise.all((own.files || []).map(bytes))).filter(Boolean);
      var docs = (await Promise.all((own.docs || []).map(function (x) { return bytes(x.file).then(function (f) { return f && { kind: String(x.kind || ''), file: f }; }); }))).filter(Boolean);
      out.push({ key: d.key, value: d.value, files: files, docs: docs });
    }
    return out;
  }
  function failed() {
    clearTimeout(timer);
    $('take').disabled = false;
    $('own').hidden = false; $('own').open = true;
    say('Передать черновики не получилось: новый сайт не ответил. Попробуй ещё раз или скопируй текст ниже. Здесь всё осталось на месте.');
  }

  drafts = texts();
  if (drafts.length) {
    $('drafts').hidden = false;
    $('count').textContent = 'Здесь остались черновики: ' + drafts.length;
    $('plain').className = 'btn ghost'; $('plain').textContent = 'Перейти без черновиков';
    drafts.forEach(function (d) {
      var f = d.value.fields, box = document.createElement('div');
      box.className = 'draft';
      box.textContent = [f.title, f.description, f.city, f.budget].filter(function (x) { return typeof x === 'string' && x.trim(); }).join('\n') || 'Черновик без текста';
      $('list').appendChild(box);
    });
  }
  $('take').addEventListener('click', function () {
    opened = window.open(NEW + 'zabrat/', 'gimmi-zabrat'); // без noopener: новому окну нужно ответить этому
    if (!opened) return failed();
    $('take').disabled = true;
    say('Открываем новый сайт…');
    clearTimeout(timer);
    timer = setTimeout(failed, 20000);
  });
  window.addEventListener('message', function (event) {
    if (event.origin !== TO || !opened || event.source !== opened || !event.data) return;
    if (event.data.type === 'gimmi-drafts-ready') {
      say('Передаём черновики…');
      pack().then(function (list) { opened.postMessage({ type: 'gimmi-drafts', v: 1, drafts: list }, TO); }).catch(function (e) { console.error(e); failed(); });
    } else if (event.data.type === 'gimmi-drafts-done') {
      clearTimeout(timer);
      $('take').disabled = false;
      say('Готово: новый сайт забрал черновики — ' + Number(event.data.saved) + '. Эту страницу можно закрыть.');
    }
  });
})();
