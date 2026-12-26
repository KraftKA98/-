// ГИММИ (новый аудит, п. 409): приглашение в группу «Вместе дешевле» для гостя. Загружается по требованию из stars-v151.js.
(() => {
  'use strict';
  /* Новый аудит, п. 409: гость по точной ссылке видит, куда его зовут: товар, город, число людей и сколько осталось. Цен, имён и
     бюджетов в ответе сервера нет; закрытая группа — прежнее общее окно. */
  const WISH_KEY = 'gimmi-star-wish-v164', UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, plural = gimmiCore.pluralWord;
  async function preview(id) {
    const box = document.querySelector('#modal .sv151-guest');
    const s = await gimmiCore.rpc('gimmi_star_preview', { p_id: id }).catch(e => void gimmiCore.report('star-preview', 'stars-guest', e));
    if (!s || !box?.isConnected || user) return;
    const H = gimmiCore.html,
      n = Number(s.people) || 0,
      goal = Number(s.goal) || 0,
      days = Math.max(1, Number(s.days) || 1),
      buyers = k => k + ' ' + plural(k, 'покупатель', 'покупателя', 'покупателей');
    const line = n
      ? `Уже вместе: ${buyers(n)}.` + (goal > n ? ` Ещё ${goal - n} — и продавец снизит цену для каждого.` : '')
      : goal
        ? `Соберётся ${buyers(goal)} — и продавец снизит цену для каждого.`
        : 'Группа только собирается.';
    gimmiCore.style('star-guest-v164', '.sv151-guest>:is(h3,p){margin:0}', 'screens');
    box.innerHTML = String(H`<h3>${s.title}</h3><p class="muted">${s.category} · ${s.city}</p>
      <p><b data-star-people>${line}</b></p>
      <p class="small muted">Осталось ${days} ${plural(days, 'день', 'дня', 'дней')}${s.verified == null ? '' : s.verified ? ' · продавец проверен' : ' · продавец пока не проверен'}. Цены увидишь после входа.</p>
      <form class="sv151-me" data-star-want="${id}"><h3>Хочу такой же</h3><p class="small muted">Создадим твоё желание с этим товаром и добавим тебя в группу. Участие не обязывает покупать.</p><div class="sv151-grid2"><label class="fieldset"><span class="fieldlabel">Бюджет за штуку, ₽</span><input class="field" name="budget" type="number" inputmode="numeric" min="1" step="1" required></label><label class="fieldset"><span class="fieldlabel">Количество, шт.</span><input class="field" name="quantity" type="number" inputmode="numeric" min="1" max="100" step="1" value="1" required></label></div><button type="submit" class="btn block">Хочу такой же</button></form>
      <button type="button" class="mini-link" data-sv151-login="${id}">У меня уже есть аккаунт — войти</button>`);
  }
  document.addEventListener('submit', event => {
    const form = event.target.closest('[data-star-want]');
    if (!form) return;
    event.preventDefault();
    const f = new FormData(form);
    try {
      /* вход по ссылке из письма открывается в новой вкладке, поэтому не sessionStorage; живёт час и стирается при входе */
      localStorage.setItem(WISH_KEY, JSON.stringify({ id: form.dataset.starWant, budget: Number(f.get('budget')), quantity: Number(f.get('quantity')), at: Date.now() }));
    } catch (e) {
      gimmiCore.report('star-want', 'stars-guest', e); // без хранилища после входа откроется группа с той же формой
    }
    closeModal();
    openAuth();
  });
  /* Вошёл — желание создаётся и человек сразу в группе. Отказ сервера показываем и открываем группу с той же формой. */
  async function finish(text) {
    localStorage.removeItem(WISH_KEY);
    sessionStorage.removeItem('gimmi-star-v151');
    const w = JSON.parse(text);
    if (!w || !UUID.test(w.id) || !(w.budget > 0) || Date.now() - w.at > 3600000) return false;
    try {
      await gimmiCore.rpc('gimmi_stars_v151', { p_action: 'join', p_data: { id: w.id, new_wish: { budget: w.budget, quantity: w.quantity || 1 } } }, { retry: 0, module: 'stars-guest' });
      toast('Желание создано, ты в группе');
    } catch (e) {
      toast(e.message || 'Не удалось присоединиться');
    }
    void window.starsV151.open(w.id);
    return true;
  }

  window.starsGuestV164 = Object.freeze({ preview, finish });
})();
