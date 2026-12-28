/* ГИММИ 164.3.118: форма «Включить торги» — из auction.js, загружается по кнопке. Сами торги, ставки и часы — в auction.js. */
(() => {
  'use strict';
  function open(id) {
    if (!requireAuth()) return;
    const request = requests.find(r => r.id === id);
    if (!request || request.buyer_id !== user.id) return;
    modal({
      title: 'Включить торги',
      body: `<p>${esc(request.title)} · бюджет ${money(request.budget)}</p><form id="auctionSetupForm"><label class="fieldset"><span class="fieldlabel">Продолжительность</span><select class="field" name="hours"><option value="1">1 час</option><option value="6">6 часов</option><option value="24" selected>24 часа</option><option value="48">48 часов</option><option value="72">3 дня</option><option value="168">7 дней</option></select></label><label class="fieldset"><span class="fieldlabel">Минимальный шаг снижения, ₽</span><input class="field" name="step" type="number" min="0.01" max="${esc(Number(request.budget) - 0.01)}" step="0.01" value="${Math.min(100, Math.max(0.01, Math.floor(Number(request.budget) / 100)))}" required></label><p class="small"><b>Торги запускаются один раз; после них новые предложения не принимаются.</b></p><p class="small muted">Включается до первого предложения. Первую цену ограничивает бюджет, следующие должны быть ниже лучшей минимум на шаг. После запуска срок, шаг и условия желания нельзя изменить. Выбрать продавца можно после окончания. Покупатель может досрочно завершить торги, сохранив предложения.</p><p class="small muted">Соревнуются цены предложений. Доставка, состояние и гарантия сравниваются отдельно. Победитель не назначается автоматически.</p><p class="small" role="alert"></p><button type="submit" class="btn block">Начать торги</button></form>`
    });
    const form = $('auctionSetupForm');
    if (typeof requestLifetimeConstrainAuction === 'function') requestLifetimeConstrainAuction(form, request);
    if (form) form.addEventListener('submit', event => start(event, id));
  }
  async function start(event, id) {
    event.preventDefault();
    const form = event.currentTarget;
    if (form.dataset.busy || !requireAuth()) return;
    const owner = user.id,
      button = form.querySelector('[type=submit]'),
      alert = form.querySelector('[role=alert]');
    form.dataset.busy = 'true';
    button.disabled = true;
    alert.textContent = '';
    try {
      const f = new FormData(form),
        { data, error } = await db.rpc('hochu_auction_start_v244', {
          p_request_id: id,
          p_hours: Number(f.get('hours')),
          p_min_step: Number(f.get('step'))
        });
      if (error) throw error;
      if (user?.id !== owner) return;
      auctionStore(data, owner);
      if (form.isConnected) {
        closeModal();
        showRequest(id);
      }
      toast('Торги начались');
    } catch (error) {
      if (form.isConnected) alert.textContent = auctionError(error);
    } finally {
      delete form.dataset.busy;
      if (form.isConnected) button.disabled = false;
    }
  }
  window.gimmiAuctionSetup = open;
})();
