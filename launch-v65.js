/* Гимми 65 — прямые ссылки на желания, лента для гостей. Права и данные проверяет сервер, как и раньше. */
(() => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  async function openLinkedWish() {
    const id = new URLSearchParams(location.search).get('wish');
    if (!id || !UUID.test(id)) return;
    const clean = new URL(location.href);
    clean.searchParams.delete('wish');
    history.replaceState(history.state, '', clean.pathname + clean.search + clean.hash);
    /* Ждём первую загрузку ленты, затем при необходимости дозагружаем само желание. */
    for (let tries = 0; tries < 40 && !(db && requestsReadyV138); tries += 1)
      await new Promise(resolve => setTimeout(resolve, 250));
    if (!db) return;
    if (!requests.some(item => item.id === id)) {
      try {
        const stamp = accountStampV29();
        const { data } = await db.from('requests').select(requestSelectV164()).eq('id', id).maybeSingle();
        if (!accountCurrentV29(stamp)) return;
        if (data && !data.is_hidden) mergeRowsV138([data]);
      } catch {
        /* покажем понятное сообщение ниже */
      }
    }
    if (requests.some(item => item.id === id)) {
      navigate('catalog');
      showRequest(id);
    } else await openMissingWishV138(id); // закрыто, просрочено или скрыто — окно с похожими желаниями
  }

  /* ---------- Лента для гостей: объясняем раздел вместо окна входа ---------- */
  const loadSocialBase = loadSocialFeed;
  loadSocialFeed = function () {
    if (user) return loadSocialBase.apply(this, arguments);
    const host = $('socialContent');
    if (!host) return;
    host.innerHTML = `<section class="guest-v65"><h3>Лента сообщества</h3><p>Здесь покупатели и продавцы делятся находками, отзывами и историями сделок. Читать и публиковать могут участники ГИММИ.</p><ul><li>Публикации и Stories по твоим интересам</li><li>Сообщества по категориям</li><li>Реакции и обсуждения желаний</li></ul><button class="btn block" type="button" data-main-action-v51 data-on-click="openAuth()">Войти или создать аккаунт</button><button class="btn ghost block" type="button" data-on-click="navigate('catalog')">Смотреть желания без входа</button></section>`;
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openLinkedWish);
  else openLinkedWish();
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
