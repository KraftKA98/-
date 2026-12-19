// ГИММИ 158 (AUDIT-106): первый экран продавца «Что ты продаёшь и где».
// 1–3 раздела и город (или вся Россия) — сразу подписки; затем 3–5 подходящих открытых желаний с кнопкой «Предложить».
// Подписка на раздел получает и желания его подкатегорий (сервер: gimmi_category_keys_v158).
(() => {
  const MAX = 3, SHOW = 5;
  const sections = () => (typeof categoryTree !== 'undefined' ? categoryTree : []).map(([icon, name]) => [icon, name]);

  function open() {
    if (!requireAuth()) return;
    const city = String(profile?.city || '').trim();
    modal({
      title: 'Что ты продаёшь и где',
      body: gimmiCore.html`<form class="seller-start-v158" data-seller-start-v158 novalidate>
        <p class="small muted">Выбери до трёх разделов — новые желания покупателей из них будут приходить тебе в «Подходящие желания» и в уведомления. Изменить можно в любой момент.</p>
        <fieldset class="seller-start-cats-v158"><legend class="fieldlabel">Разделы</legend>
          ${sections().map(([icon, name]) => gimmiCore.html`<label class="chip"><input type="checkbox" name="cat" value="${name}"> ${icon} ${name}</label>`)}
        </fieldset>
        <div class="fieldset"><label class="fieldlabel" for="sellerStartCityV158">Город</label>
          <input class="field" id="sellerStartCityV158" name="city" maxlength="100" autocomplete="address-level2" placeholder="Например, Екатеринбург" value="${city}"></div>
        <label class="seller-start-all-v158"><input type="checkbox" name="all" ${city ? '' : 'checked'}> По всей России — отправляю или работаю удалённо</label>
        <p class="small seller-error-v101" role="alert" data-seller-start-error hidden></p>
        <button class="btn block" type="submit" data-main-action-v51>Сохранить и показать желания</button>
        <button class="btn ghost block" type="button" data-action="seller-start-skip-v158">Пропустить</button>
      </form>`
    });
    const form = document.querySelector('[data-seller-start-v158]'); if (!form) return;
    const sync = () => {
      const picked = form.querySelectorAll('[name=cat]:checked').length;
      for (const box of form.querySelectorAll('[name=cat]')) box.disabled = !box.checked && picked >= MAX;
      form.elements.city.disabled = form.elements.all.checked;
    };
    form.addEventListener('change', sync); sync();
    form.addEventListener('submit', event => { event.preventDefault(); void save(form); });
  }

  async function save(form) {
    const button = form.querySelector('[type=submit]'), error = form.querySelector('[data-seller-start-error]');
    const cats = [...form.querySelectorAll('[name=cat]:checked')].map(x => x.value).slice(0, MAX);
    const city = form.elements.all.checked ? '' : String(form.elements.city.value || '').trim();
    const fail = text => { error.textContent = text; error.hidden = false; };
    error.hidden = true;
    if (!cats.length) return fail('Отметь хотя бы один раздел — или нажми «Пропустить».');
    if (!form.elements.all.checked && !city) return fail('Укажи город или отметь «По всей России».');
    if (!user || button.disabled) return;
    const actor = user.id; button.disabled = true;
    try {
      const rows = cats.map(category => ({ seller_id: actor, category, city }));
      const { error: e } = await db.from('seller_subscriptions').upsert(rows, { onConflict: 'seller_id,category,city', ignoreDuplicates: true });
      if (e) throw e;
      if (user?.id !== actor) return;
      if (typeof loadSellerSubscriptions === 'function') await loadSellerSubscriptions();
      const { data, error: e2 } = await db.rpc('hochu_matching_requests_v9');
      if (e2) throw e2;
      if (user?.id !== actor || !form.isConnected) return;
      showFound(form, (data || []).filter(r => r.buyer_id !== actor).slice(0, SHOW), cats);
    } catch (e) {
      gimmiCore.report('seller-start', 'seller-start-v158', e);
      if (form.isConnected) { fail('Не удалось сохранить: ' + (e?.message || 'ошибка связи') + '. Попробуй ещё раз.'); button.disabled = false; }
    }
  }

  function showFound(form, list, cats) {
    form.outerHTML = String(gimmiCore.html`<section class="seller-start-v158" data-seller-start-done-v158>
      <p class="seller-start-ok-v158"><b>Готово — подписка на ${cats.join(', ')}.</b> Новые желания придут в уведомления.</p>
      ${list.length ? gimmiCore.html`<h3>Уже ждут ответа</h3><ul class="seller-start-list-v158">${list.map(r => gimmiCore.html`<li>
          <button type="button" class="seller-start-wish-v158" data-action="seller-start-open-v158" data-id="${r.id}"><b>${r.title}</b><span class="small muted">${r.city || 'Вся Россия'} · бюджет ${gimmiCore.money(r.budget)}</span></button>
          <button type="button" class="btn" data-action="seller-start-offer-v158" data-id="${r.id}">Предложить</button></li>`)}</ul>`
        : gimmiCore.html`<p class="small muted">Сейчас открытых желаний в этих разделах нет — как только покупатель напишет, ты узнаешь первым.</p>`}
      <button class="btn ghost block" type="button" data-action="seller-start-skip-v158">Все подходящие желания</button>
    </section>`);
  }

  window.gimmiSellerStartV158 = { open };
})();
