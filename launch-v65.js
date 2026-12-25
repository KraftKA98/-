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

async function shareWish(id) {
  const wish = requests.find(item => item.id === id);
  if (!wish || wish.is_hidden || wish.status !== 'open' || !requestIsCurrent(wish))
    return toast('Ссылка доступна только для открытого желания');
  const link = await window.publicWishLink(id);
  try {
    if (navigator.share) await navigator.share({ title: 'Желание в ГИММИ', url: link });
    else if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(link);
      toast('Ссылка скопирована');
    } else gimmiCore.ask({ title: 'Ссылка на желание', value: link, readonly: true, ok: 'Закрыть', cancel: null });
  } catch (error) {
    if (error.name !== 'AbortError') toast('Не удалось поделиться ссылкой');
  }
}
