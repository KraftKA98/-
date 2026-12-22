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
      quotaMarkupV58(s) +
      `<button type="button" class="btn ghost" onclick="openBuyerSubscriptionV58()">${s.plan === 'paid' ? 'Моя подписка' : 'Подписка покупателя · 199 ₽'}</button>`;
  } catch {
    if (accountCurrentV29(stamp) && host.isConnected)
      host.innerHTML =
        '<p>Не удалось получить лимит. При публикации сервер проверит доступные места.</p><button type="button" class="mini-link" onclick="loadQuotaIntoV58(this.parentElement)">Повторить</button>';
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
async function openBuyerSubscriptionV58() {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  enterViewV50('buyer-subscription', () => openBuyerSubscriptionV58());
  modal({
    title: 'Подписка покупателя',
    body: '<section id="buyerSubscriptionV58" data-workspace-private>Загрузка…</section>'
  });
  const host = $('buyerSubscriptionV58');
  try {
    const [s, billing] = await Promise.all([buyerRpcV58(), paymentCallV35('status').catch(() => ({ enabled: false }))]);
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    host.innerHTML = `<div class="buyer-quota-v58">${quotaMarkupV58(s)}</div><h3>199 ₽ · 25 новых публикаций на 30 дней</h3><p>Без автопродления и автоматических списаний. Все три типа объявлений используют общий лимит.</p><p class="small muted">Подключение выполняется после проверки реальной оплаты владельцем площадки.</p><p class="small muted">25 публикаций считаются с момента подключения оплаченной подписки. Во время подписки бесплатный лимит не используется. После окончания снова действует бесплатный календарный месяц. Неиспользованные платные публикации не переносятся.</p>${billing.enabled ? '<p class="small muted">Заказ и условия подключения будут показаны до оплаты.</p>' : '<p class="notice">Приём оплаты пока не подключён. Можно оставить заявку; деньги сейчас не списываются.</p>'}<button type="button" class="btn block" data-main-action-v51 onclick="createBuyerOrderV58(this)" ${!s.plan_enabled || (s.plan === 'paid' && s.remaining > 0) ? 'disabled' : ''}>${s.plan === 'paid' && s.remaining > 0 ? 'Подписка уже активна' : billing.enabled ? 'Оформить подписку за 199 ₽' : 'Оставить заявку на подписку'}</button><button type="button" class="btn ghost block" onclick="openBuyerOrdersV58()">Мои заказы и оплаты</button>`;
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected) host.textContent = e.message || 'Не удалось получить подписку';
  }
}
async function createBuyerOrderV58(button) {
  return workspaceBusy(button, async actor => {
    const data = await buyerRpcV58('order');
    if (user?.id === actor) await openTariffOrderV35(data.id);
  });
}
async function openBuyerOrdersV58() {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  enterViewV50('buyer-orders', () => openBuyerOrdersV58());
  modal({ title: 'Заказы подписки', body: '<section id="buyerOrdersV58">Загрузка…</section>' });
  const host = $('buyerOrdersV58');
  try {
    const s = await tariffRpcV35('load');
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    const orders = s.orders.filter(o => o.snapshot?.lines?.some(l => l.code === 'buyer_month'));
    host.innerHTML =
      orders
        .map(
          o =>
            `<article class="card"><b>${esc(tariffStatusesV35[o.status] || o.status)}</b><p>199 ₽ · 25 публикаций на 30 дней</p><button type="button" class="btn ghost" onclick="openTariffOrderV35('${o.id}')">Открыть заказ</button></article>`
        )
        .join('') || '<p class="empty">Заказов подписки пока нет.</p>';
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected) host.textContent = e.message;
  }
}
// Keep the buyer product out of the seller's custom tariff selector; orders remain visible.
const tariffBaseV58 = tariffRpcV35;
tariffRpcV35 = async function (action, data = {}) {
  const result = await tariffBaseV58(action, data);
  if (action === 'load' && Array.isArray(result?.catalog))
    return { ...result, catalog: result.catalog.filter(c => c.code !== 'buyer_month') };
  return result;
};
