/* Гимми 116 — честные пустые состояния ленты: пока желания не загрузились, не предлагаем «Создать такое желание»,
   а показываем загрузку; если база не ответила — сообщение об ошибке с повтором. */
(() => {
  'use strict';
  if (typeof emptyWishMarkup !== 'function' || typeof loadReadableRequestsV29 !== 'function') return;
  let loaded = false;
  const loadBase = loadReadableRequestsV29;
  loadReadableRequestsV29 = async function () {
    const rows = await loadBase.apply(this, arguments);
    if (rows) loaded = true;
    return rows;
  };
  const failed = () => { try { return typeof feedLoadErrorV601 !== 'undefined' && !!feedLoadErrorV601; } catch { return false; } };
  const emptyBase = emptyWishMarkup;
  emptyWishMarkup = function () {
    if (loaded && !failed()) return emptyBase.apply(this, arguments);
    if (failed()) return '<div class="empty" data-feed-state-v116="error" role="status"><h3>Не удалось загрузить желания</h3><p>Проверь соединение и повтори попытку — созданные желания никуда не делись.</p><div class="row" style="justify-content:center"><button class="btn" type="button" onclick="refreshAll()">Повторить</button></div></div>';
    return '<div class="empty" data-feed-state-v116="loading" role="status"><h3>Загружаем желания…</h3><p>Обычно это занимает пару секунд.</p></div>';
  };
})();
