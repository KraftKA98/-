/* CL2-DES-09: страница желания раскладывается на две части — «главное» (предложения продавцов и вопросы) и «сбоку»
   (паспорт, бюджет, срок, действия). На телефоне обе части прозрачны (display: contents) и порядок прежний;
   на широком экране предложения слева, карточка желания справа и прилипает при прокрутке (features-v164.css). */
(() => {
  const box = document.getElementById('modal');
  if (!box) return;
  const MAIN = ':scope > .wish-offers-v132, :scope > .request-questions';
  function layout() {
    if (!box.querySelector(':scope > .wish-offers-v132, :scope > .wish-main-v157')) return;
    let side = box.querySelector(':scope > .wish-side-v157'), main = box.querySelector(':scope > .wish-main-v157');
    if (!side) { side = document.createElement('div'); side.className = 'wish-side-v157'; }
    if (!main) { main = document.createElement('div'); main.className = 'wish-main-v157'; }
    const loose = [...box.children].filter((el) => el !== side && el !== main && !el.matches('.modalhead, [data-published-v158]'));
    const mains = new Set(box.querySelectorAll(MAIN));
    for (const el of loose) (mains.has(el) ? main : side).append(el);
    if (side.parentNode !== box) box.append(side);
    if (main.parentNode !== box) box.append(main);
    // ux-v138 размечает окно по содержимому; из-за плашек страница желания получала «confirm» (узкое окно 440 px).
    box.dataset.layout = 'wish';
    box.classList.add('wish-2col-v157');
  }
  /* ГИММИ 158 (AUDIT-097): гостю и продавцу главное — само желание: оно слева в широкой колонке, предложения и вопросы — справа.
     У автора — как раньше: предложения слева. */
  gimmiCore.hooks.on('request:shown', ({ request } = {}) => {
    try {
      layout();
      /* п. 774: длинное название на телефоне и планшете — под кнопками, во всю ширину; больше трёх строк — «ещё». */
      const head = box.querySelector(':scope > .modalhead'),
        title = head?.querySelector('h2'),
        long = !!title && title.textContent.trim().length > 40;
      head?.classList.toggle('is-long-v164', long);
      head?.querySelector('.title-more-v164')?.remove();
      if (long && title.scrollHeight > title.clientHeight + 2) title.insertAdjacentHTML('afterend', '<button type="button" class="mini-link title-more-v164" data-action="title-more" aria-expanded="false">ещё</button>');
      const me = typeof user !== 'undefined' && user ? user.id : null;
      const reader = !!request && request.buyer_id !== me;
      box.classList.toggle('wish-reader-v158', reader);
      /* Новый аудит, п. 463: порядок страницы для гостя и продавца — в файле по требованию. */
      if (reader) gimmiCore.lazy('wish-reader-v164.js', () => window.gimmiWishReader).then((m) => m.paint(request)).catch((e) => gimmiCore.report('wish-reader', 'wish-desktop-v157', e));
      /* ГИММИ 158 (AUDIT-036): у автора с предложениями на телефоне сначала статус, затем предложения и вопросы, всё остальное — ниже. */
      box.classList.toggle('wish-owner-v158', !!request && !!me && request.buyer_id === me && typeof offers !== 'undefined' && offers.some((o) => o.request_id === request.id));
    } catch (e) { gimmiCore.report('wish-2col', 'wish-desktop-v157', e); }
  });
  gimmiCore.actions.on('title-more', el => {
    const open = el.closest('.modalhead').classList.toggle('is-open-v164');
    el.setAttribute('aria-expanded', String(open));
    el.textContent = open ? 'свернуть' : 'ещё';
  });
  /* Модули, дорисовывающие окно позже, добавляют блоки прямо в окно — переносим их в нужную часть. Когда окно
     открывает другой экран, раскладку снимаем. */
  new MutationObserver(() => {
    if (!box.classList.contains('wish-2col-v157')) return;
    if (!box.querySelector(':scope > .wish-side-v157')) { box.classList.remove('wish-2col-v157', 'wish-reader-v158', 'wish-owner-v158'); return; }
    if ([...box.children].some((el) => !el.matches('.modalhead, [data-published-v158], .wish-side-v157, .wish-main-v157'))) layout();
  }).observe(box, { childList: true });
})();
