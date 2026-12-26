/* ГИММИ 164 (новый аудит, п. 518): проверенная строка об отзывах продавца с другой площадки.
   Файл по требованию (вход — repute-entry-v164.js, только при включённом переключателе outside_reviews).
   • Профиль продавца: строка «На Авито с 2019 года: 4,8, 132 отзыва. Проверено 24 декабря». Через 90 дней без новой
     проверки сервер её не отдаёт. В рейтинг и уровень доверия ГИММИ она не входит — так и написано рядом.
   • Предложения к своему желанию: та же короткая строка — в списке («комната», room-v161.js) и в открытом предложении.
   • Свой профиль: ссылка на свою страницу → код → вставить код на день в описание той страницы → ждать модератора.
   • Модерация: список заявок; модератор открывает ссылку сам, вводит код, который увидел, год, оценку и число отзывов.
     Без кода сервер не подтверждает.
   Сайт на другую площадку не ходит. Сервер — public.gimmi_repute. */
(() => {
  'use strict';
  if (window.gimmiRepute) return;
  const core = window.gimmiCore, H = core.html;
  core.style(
    'repute-v164',
    '.g-repute{margin:var(--g-space-3,12px) 0;padding:var(--g-space-3,12px) var(--g-space-4,16px);border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface)}' +
      '.g-repute p{margin:0 0 var(--g-space-2,8px);overflow-wrap:anywhere}.g-repute>:last-child{margin-bottom:0}.g-repute h3{margin:0 0 var(--g-space-2,8px)}' +
      '.g-repute-acts{display:flex;flex-wrap:wrap;align-items:center;gap:var(--g-space-2,8px) var(--g-space-4,16px)}.g-repute .field{margin:0 0 var(--g-space-2,8px)}' +
      '.g-room-repute{display:block;font-size:var(--fs-13);color:var(--g-muted);overflow-wrap:anywhere}.g-room-card [data-repute-line]{display:none}' +
      '.g-repute-code{font-size:var(--fs-18);font-weight:750;letter-spacing:.04em;user-select:all}' +
      '.g-repute-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:var(--g-space-2,8px)}.g-repute-row label{font-weight:600}.g-repute-item{margin:0 0 var(--g-space-4,16px);padding:0 0 var(--g-space-4,16px);border-bottom:1px solid var(--g-line)}',
    'screens'
  );
  async function rpc(action, data = {}) {
    const { data: out, error } = await db.rpc('gimmi_repute', { p_action: action, p_data: data });
    if (error) throw error;
    return out;
  }
  const day = value => new Date(value).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  const num = value => String(value).replace('.', ',');
  const line = x => `На ${x.platform === 'Авито' ? 'Авито' : x.platform === 'Юла' ? 'Юле' : x.platform === 'Озон' ? 'Озоне' : 'площадке ' + x.platform} с ${x.since_year} года: ${num(x.rating)}, ${core.plural(x.reviews, 'отзыв', 'отзыва', 'отзывов')}. Проверено ${day(x.checked_at)}`;
  const say = (error, where) => { core.report('repute-' + where, 'repute-v164', error); toast(core.humanError(error)); };

  function place(id, inner) {
    const card = document.querySelector('#modal .public-seller-v234');
    document.querySelector('#modal [data-repute]')?.remove();
    if (!card || !inner) return;
    const box = document.createElement('section');
    box.className = 'g-repute';
    box.dataset.repute = id;
    box.innerHTML = String(inner);
    card.after(box);
  }
  function own(s) {
    const head = '<h3>Отзывы с другой площадки</h3>', again = H`<label class="small" for="reputeUrlV164">Ссылка на твою страницу продавца: Авито, Юла, Озон, Wildberries, Яндекс Маркет или ВКонтакте</label>
      <input class="field" id="reputeUrlV164" inputmode="url" maxlength="300" placeholder="https://www.avito.ru/user/…" value="${s.url || ''}">
      <div class="g-repute-acts"><button type="button" class="btn ghost" data-action="repute-claim">${s.status === 'none' ? 'Получить код' : 'Получить новый код'}</button>${s.status === 'none' ? '' : H`<button type="button" class="mini-link" data-action="repute-drop">Убрать</button>`}</div>`;
    if (s.status === 'pending')
      return head + H`<p>Вставь этот код на день в описание своей страницы на площадке ${s.platform}:</p><p class="g-repute-code">${s.code}</p>
        <p class="small muted">Модератор откроет твою ссылку, увидит код и внесёт оценку и число отзывов. Когда придёт уведомление, код можно убрать. В рейтинг ГИММИ эти отзывы не входят.</p>
        <div class="g-repute-acts"><button type="button" class="mini-link" data-action="repute-drop">Отменить заявку</button></div>`;
    if (s.status === 'verified')
      return head + H`<p>${line(s)}</p><p class="small muted">Покупатели видят эту строку до ${day(s.until)}. Потом нужна новая проверка.</p>` + again;
    return head + (s.status === 'rejected' ? H`<p class="small">Не подтверждено: ${s.note || 'модератор не нашёл код на странице'}.</p>` : s.status === 'expired' ? '<p class="small">Прошло 90 дней: строка больше не показывается. Пройди проверку снова.</p>'
      : '<p class="small muted">Есть отзывы на другой площадке? Покажи их покупателям: после проверки в профиле появится строка с оценкой и числом отзывов. В рейтинг ГИММИ они не входят.</p>') + again;
  }
  /* Профиль продавца открыт: чужой — строка, свой — заявка. */
  async function seller({ id } = {}) {
    if (!id || !user) return;
    const mine = user.id === id;
    try {
      if (mine) {
        const s = await rpc('mine');
        if (!s.off && document.querySelector('#modal .public-seller-v234')) place(id, own(s));
      } else {
        const x = (await rpc('lines', { ids: [id] })).items?.[id];
        place(id, x ? H`<p>${line(x)}</p><p class="small muted">Модератор ГИММИ видел страницу продавца на этой площадке. В рейтинг ГИММИ эти отзывы не входят.</p>` : '');
      }
    } catch (error) { core.report('repute-seller', 'repute-v164', error); }
  }
  const mineAgain = () => user && seller({ id: user.id });
  core.actions.on('repute-claim', async button => {
    const url = document.getElementById('reputeUrlV164')?.value.trim() || '';
    button.disabled = true;
    try { await rpc('claim', { url }); await mineAgain(); } catch (error) { say(error, 'claim'); button.disabled = false; }
  });
  core.actions.on('repute-drop', async button => {
    button.disabled = true;
    try { await rpc('drop'); toast('Убрано'); await mineAgain(); } catch (error) { say(error, 'drop'); button.disabled = false; }
  });

  /* Модерация: заявки на проверку. */
  async function admin() {
    const host = document.getElementById('adminContent');
    if (!host) return;
    let items;
    try { items = (await rpc('queue')).items || []; } catch (error) { return core.report('repute-queue', 'repute-v164', error); }
    document.querySelector('[data-repute-queue]')?.remove();
    if (!items.length) return;
    const box = document.createElement('section');
    box.className = 'g-repute';
    box.dataset.reputeQueue = '';
    box.innerHTML = String(H`<h3>Отзывы с других площадок: ${core.plural(items.length, 'заявка', 'заявки', 'заявок')}</h3>
      <p class="small muted">Открой ссылку сам, найди в описании страницы код вида ГИММИ-123456 и введи его вместе с тем, что видишь: год, оценку и число отзывов. Без кода подтвердить нельзя.</p>
      ${items.map(x => H`<form class="g-repute-item" data-action-submit="repute-verify" data-user="${x.user_id}"><p><b>${x.name}</b> · ${x.platform} · ${core.ago(x.created_at)}</p><p class="small">${x.url}</p>
        <div class="g-repute-row"><label>Код со страницы<input class="field" name="code" maxlength="20" required></label><label>С какого года<input class="field" name="since_year" inputmode="numeric" maxlength="4" required></label>
        <label>Оценка<input class="field" name="rating" inputmode="decimal" maxlength="3" required></label><label>Отзывов<input class="field" name="reviews" inputmode="numeric" maxlength="7" required></label></div>
        <div class="g-repute-acts"><button class="btn">Подтвердить</button><button type="button" class="mini-link" data-action="repute-reject" data-user="${x.user_id}">Кода на странице нет</button></div></form>`)}`);
    host.before(box);
  }
  core.actions.on('repute-verify', async (form, event) => {
    event.preventDefault();
    const f = form.elements, button = form.querySelector('button.btn');
    button.disabled = true;
    try {
      await rpc('verify', { user_id: form.dataset.user, code: f.code.value, since_year: f.since_year.value, rating: f.rating.value, reviews: f.reviews.value });
      toast('Подтверждено: строка появилась в профиле продавца');
      await admin();
    } catch (error) { say(error, 'verify'); button.disabled = false; }
  });
  core.actions.on('repute-reject', async button => {
    button.disabled = true;
    try { await rpc('reject', { user_id: button.dataset.user, note: 'Кода на странице нет' }); toast('Заявка отклонена, продавец получил уведомление'); await admin(); } catch (error) { say(error, 'reject'); button.disabled = false; }
  });
  /* Предложения: строка в прежней карточке предложения; в списке «комнаты» и в открытом листе её рисует room-v161.js (в листе прежняя карточка свёрнута, её строка там скрыта). Спрашиваем пачкой, один раз. */
  const known = new Map();
  let busy = false, queued = false;
  const short = id => { const x = known.get(id); return x ? line(x) : ''; };
  async function paint() {
    queued = false;
    if (!user || busy) return;
    const nodes = [...document.querySelectorAll('#modal [data-offer-id] > [data-offer-rating]')], fresh = [...new Set(nodes.map(n => n.dataset.offerRating))].filter(id => !known.has(id)).slice(0, 100);
    if (fresh.length) {
      const actor = user.id;
      busy = true;
      fresh.forEach(id => known.set(id, null));
      try {
        const items = (await rpc('lines', { ids: fresh })).items || {};
        if (user?.id === actor) for (const id of fresh) known.set(id, items[id] || null);
      } catch (error) { core.report('repute-offers', 'repute-v164', error); }
      busy = false;
    }
    for (const node of nodes) {
      const text = short(node.dataset.offerRating), card = node.parentElement;
      if (!text || !card || card.querySelector(':scope > [data-repute-line]')) continue;
      const p = document.createElement('p');
      p.className = 'small';
      p.dataset.reputeLine = '';
      p.textContent = text + '. В рейтинг ГИММИ не входит.';
      (card.querySelector(':scope > [data-trust-chip-v151]') || node).after(p);
    }
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(() => void paint()); } };
  core.dom.on(queue);
  document.addEventListener('gimmi:account', () => known.clear());
  window.gimmiRepute = { seller, admin, offers: queue, line: short };
})();
