// The first request may finish before this script runs. Its state belongs to the data loader.
(() => {
  const empty = emptyWishMarkup;
  emptyWishMarkup = function (...args) {
    if (feedLoadErrorV601) return ''; // showLoadFailureV601 owns the single retry panel
    if (requestsReadyV138) return empty.apply(this, args);
    return '<div class="empty" data-feed-state-v116="loading" role="status"><span class="g-load" aria-hidden="true"></span><h3>Загружаем желания…</h3><p>Обычно это занимает пару секунд.</p></div>';
  };
})();
