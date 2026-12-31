/* Новый аудит, п. 504: «Бизнес-инструменты» и «Интернет-магазины · API» — одно окно «Мой магазин» (seller-desk-v164.js). */
function openBusinessHub() {
  return openSellerCabinetV36('stores');
}
/* ГИММИ 164.3.70 (аудит, п. 238): одна страница «Тарифы» (tariffs-v164.js); заказы, оплата, цены владельца и набор
   для индивидуального договора — в tariff-builder-v35.js. Оба файла загружаются при первом открытии. */
async function tariffScreen(file, name, args) {
  if (!requireAuth()) return;
  const actor = user.id;
  try {
    await gimmiCore.lazy(file);
  } catch {
    return toast('Проверь соединение и открой раздел ещё раз.');
  }
  if (user?.id === actor) return window[name](...args);
}
function openBusinessPlans(...args) {
  return tariffScreen('tariffs-v164.js', 'gimmiTariffs', args);
}
for (const name of ['openTariffOrderV35', 'openTariffOwnerV35', 'openTariffBuilderV35'])
  window[name] = (...args) => tariffScreen('tariff-builder-v35.js', name, args);
if (/[?&]payment_order=/.test(location.search))
  document.addEventListener('DOMContentLoaded', () =>
    gimmiCore
      .lazy('tariff-builder-v35.js')
      .then(() => paymentReturnV35())
      .catch(e => gimmiCore.report('payment_return', 'business-tools', e))
  );
function openPlanRequests(...args) {
  return sellerScreen153('openPlanRequests', args);
}
/* Новый аудит, пп. 506, 592, 612: команда и витрина — свои файлы по требованию. Витрина открывается и гостю. */
function shopWindow(file, key, what, ...args) {
  return gimmiCore
    .lazy(file, () => window[key])
    .then(m => m[what](...args))
    .catch(e => {
      gimmiCore.report('shop-window', 'business-tools', e);
      toast('Проверь соединение и открой раздел ещё раз.');
    });
}
function openShopTeam(shop) {
  if (requireAuth()) return shopWindow('shop-team-v164.js', 'gimmiCrewV164', 'open', shop);
}
function openShopTasks(...args) {
  return sellerScreen153('openShopTasks', args);
}
function openStorefrontSettings(shop) {
  if (requireAuth()) return shopWindow('store-v164.js', 'gimmiStoreV164', 'settings', shop);
}
function openPublicStore(slug) {
  return shopWindow('store-v164.js', 'gimmiStoreV164', 'open', slug);
}
function openBusinessRules(...args) {
  return sellerScreen153('openBusinessRules', args);
}
function openAiSeller(...args) {
  return sellerScreen153('openAiSeller', args);
}
function prepareAiReply(...args) {
  return sellerScreen153('prepareAiReply', args);
}
function openQualifiedLeads(...args) {
  return sellerScreen153('openQualifiedLeads', args);
}
function openBuyerQualification(...args) {
  return sellerScreen153('openBuyerQualification', args);
}
function openContactInbox(...args) {
  return sellerScreen153('openContactInbox', args);
}
function openRecurringPurchases(...args) {
  return sellerScreen153('openRecurringPurchases', args);
}
function openRecurringCustomers(...args) {
  return sellerScreen153('openRecurringCustomers', args);
}
let manufacturerReportData = [];
function openManufacturerReport(...args) {
  return sellerScreen153('openManufacturerReport', args);
}
function downloadManufacturerCSV(...args) {
  return sellerScreen153('downloadManufacturerCSV', args);
}
function openCampaigns(...args) {
  return sellerScreen153('openCampaigns', args);
}
function openCampaignReview(...args) {
  return sellerScreen153('openCampaignReview', args);
}
async function loadSponsoredOffer(requestId, host) {
  const actor = user?.id;
  if (!paidSaleV164() || !actor || !host) return;
  try {
    const ad = await socialRpc('ad_get', { request_id: requestId });
    if (!ad?.id || user?.id !== actor || !host.isConnected) return;
    host.innerHTML = `<article class="card sponsored-offer"><span class="chip">Реклама</span><h3>${esc(ad.title)}</h3><p class="qa-text">${esc(ad.body)}</p><p class="small muted">Рекламодатель: ${esc(ad.advertiser)} · ИНН ${esc(ad.inn)} · ERID ${esc(ad.erid)}</p><button class="btn ghost" data-on-click="openSponsoredChat('${ad.id}','${ad.offer_id}',this)">Открыть предложение</button></article>`;
  } catch (e) {
    reportError('caught_error', 'business-tools', 'renderSponsored', e);
  }
}
function openSponsoredChat(campaign, offer, button) {
  socialDo(button, 'ad_click', { campaign_id: campaign }, () => openChat(offer));
}

function openLicenseHistory(...args) {
  return sellerScreen153('openLicenseHistory', args);
}
