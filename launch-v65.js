/* Гимми 65 — прямые ссылки на желания, лента для гостей. Права и данные проверяет сервер, как и раньше. */
(() => {
  /* ---------- Ссылка на желание ----------
     Если автор разрешил показ и страница собрана (wish/pages.json, build-seo.mjs) — wish/<id>/: в мессенджере видны название,
     цена и город. Иначе — open/?wish=<id> с нейтральным превью «Желание на ГИММИ» (аудит, п. 275). Прежние ссылки wish/<id>/
     без страницы по-прежнему открывает 404.html. Список берётся при открытии желания, чтобы «Поделиться» не ждал сеть. */
  const site = path => new URL(path, location.origin + location.pathname.replace(/[^/]*$/, '')).href;
  let pages = null;
  function wishPages() {
    if (pages && Date.now() - pages.at < 300000) return pages.list;
    const list = fetch(site('wish/pages.json'), { cache: 'no-cache', credentials: 'omit', signal: AbortSignal.timeout(2500) })
      .then(r => (r.ok ? r.json() : Promise.reject(Error('wish/pages.json: ' + r.status))))
      .then(ids => new Set(ids))
      .catch(e => {
        gimmiCore.report('wish-pages', 'launch-v65', e);
        pages = null;
        return new Set();
      });
    pages = { at: Date.now(), list };
    return list;
  }
  gimmiCore.hooks.on('request:shown', () => void wishPages());
  window.publicWishLink = async id => site((await wishPages()).has(id) ? `wish/${id}/` : `open/?wish=${id}`);
  /* Новый аудит, п. 401: желание по ссылке ?wish= открывает route-v164.js — вместе с остальными экранами из адреса. */
  /* ---------- Лента для гостей: объясняем раздел вместо окна входа ---------- */
  const loadSocialBase = loadSocialFeed;
  loadSocialFeed = function () {
    if (user) return loadSocialBase.apply(this, arguments);
    const host = $('socialContent');
    if (!host) return;
    host.innerHTML = `<section class="guest-v65"><h3>Лента сообщества</h3><p>Здесь покупатели и продавцы делятся находками, отзывами и историями сделок. Читать и публиковать могут участники ГИММИ.</p><ul><li>Публикации и Stories по твоим интересам</li><li>Сообщества по категориям</li><li>Реакции и обсуждения желаний</li></ul><button class="btn block" type="button" data-main-action-v51 data-on-click="openAuth()">Войти или создать аккаунт</button><button class="btn ghost block" type="button" data-on-click="navigate('catalog')">Смотреть желания без входа</button></section>`;
  };
})();

/* Новый аудит, п. 509: окно «Отправить желание» с готовым текстом — в файле по требованию wish-share-v164.js. */
function shareWish(id) {
  return gimmiCore
    .lazy('wish-share-v164.js', () => window.gimmiWishShare)
    .then(m => m.open(id))
    .catch(e => {
      gimmiCore.report('wish-share', 'launch-v65', e);
      toast('Проверь интернет и повтори загрузку.');
    });
}
