async function buyerRpcV58(action = 'quota') {
  const { data, error } = await db.rpc('gimi_buyer_v58', { p_action: action });
  if (error) throw error;
  return data;
}
function quotaMarkupV58(s) {
  return `<strong>${Number(s.remaining)} из ${Number(s.limit)} публикаций осталось</strong><p>${s.plan === 'paid' ? 'Подписка · 25 публикаций на 30 дней' : 'Бесплатно · ' + Number(s.limit) + ' публикаций в календарный месяц'}</p><p>Желания и совместные покупки считаются вместе. Закрытие и удаление не возвращают лимит; редактирование не расходует его.</p><p>Период до ${esc(new Date(s.period_end).toLocaleString('ru-RU', { timeZone: 'Asia/Yekaterinburg', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))} · Екатеринбург</p>`;
}
async function loadQuotaIntoV58(host) {
  if (!host || !user) return;
  const stamp = accountStampV29();
  host.textContent = 'Проверяем доступные публикации…';
  try {
    const s = await profileReadV138('quota', buyerRpcV58);
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    if (!s || !Number.isFinite(Number(s.remaining))) throw Error('Данные недоступны');
    host.innerHTML =
      quotaMarkupV58(s, !host.closest('form')) +
      `<button type="button" class="btn ghost" data-on-click="openBuyerSubscriptionV58()">${s.plan === 'paid' ? 'Моя подписка' : paidSaleV164() ? 'Тарифы' : 'Мои публикации'}</button>`;
  } catch {
    if (accountCurrentV29(stamp) && host.isConnected)
      host.innerHTML =
        '<p>Не удалось получить лимит. При публикации сервер проверит доступные места.</p><button type="button" class="mini-link" data-on-click="loadQuotaIntoV58(this.parentElement)">Повторить</button>';
  }
}
function attachQuotaV58() {
  if (!user) return;
  const form = $('modal')?.querySelector('form');
  if (!form || !form.elements.title || !form.elements.city || form.querySelector('.buyer-quota-v58')) return;
  const box = document.createElement('aside');
  box.className = 'buyer-quota-v58';
  form.prepend(box);
  void loadQuotaIntoV58(box);
}
for (const name of ['openRequestEditor', 'newCrowdV200']) {
  const original = window[name];
  window[name] = function (...args) {
    const result = original(...args);
    if (name !== 'openRequestEditor' || !args[0]) attachQuotaV58();
    return result;
  };
}
const profileBaseV58 = renderProfile;
renderProfile = function () {
  const result = profileBaseV58();
  if (user && mode === 'profile' && configured && $('profileContent')) {
    const box = document.createElement('section');
    box.className = 'buyer-quota-v58';
    box.setAttribute('aria-label', 'Мой лимит публикаций');
    $('profileContent').append(box);
    void loadQuotaIntoV58(box);
  }
  return result;
};
/* ГИММИ 164.3.70 (аудит, п. 238): подписка и заказы — на общей странице «Тарифы» (tariffs-v164.js). */
function openBuyerSubscriptionV58() {
  return openBusinessPlans('buyer');
}
