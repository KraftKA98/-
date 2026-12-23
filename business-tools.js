let businessShops = [],
  businessShop = null;
function openBusinessHub() {
  return growthView(
    'Бизнес-инструменты ГИММИ',
    () => Promise.all([socialRpc('business_shops'), socialRpc('plans'), socialRpc('team_invitations')]),
    ([shops, plan, invites]) => {
      businessShops = shops;
      return `<p class="notice small">Твой тариф: ${['Бесплатно', 'PRO', 'Для бизнеса'][plan.level]}. Оплата не подключена, деньги не списываются.</p><button class="btn ghost block" data-on-click="openBusinessPlans()">Тарифы</button>${invites.map(i => `<article class="card"><b>Приглашение: ${esc(i.name)}</b><p>${i.role === 'manager' ? 'Менеджер' : 'Наблюдатель'}</p><button class="btn" data-on-click="socialDo(this,'team_accept',{shop_id:'${i.shop_id}',accept:true},()=>openBusinessHub())">Принять</button><button class="btn gray" data-on-click="socialDo(this,'team_accept',{shop_id:'${i.shop_id}',accept:false},()=>openBusinessHub())">Отклонить</button></article>`).join('')}<button class="btn ghost block" data-on-click="openShopsHub()">Подключить или настроить магазин</button>${
        shops
          .map(
            s =>
              `<article class="card"><b>${esc(s.name)}</b><p class="small muted">${{ 3: 'Владелец', 2: 'Менеджер', 1: 'Наблюдатель' }[s.role]} · тариф владельца: ${['Бесплатно', 'PRO', 'Для бизнеса'][s.level]}</p><div class="workspace-actions">${[
                ['Импорт CSV / XML / YML', 'openCatalogImport'],
                ['Брендированная витрина', 'openStorefrontSettings'],
                ['Команда и показатели', 'openShopTeam'],
                ['Заявки команды', 'openShopTasks'],
                ['Автопродавец · ИИ и черновики', 'openAiSeller'],
                ['Правила и мониторинг', 'openBusinessRules'],
                ['Квалифицированные заявки', 'openQualifiedLeads'],
                ['Постоянные клиенты', 'openRecurringCustomers'],
                ['Спонсируемые предложения', 'openCampaigns']
              ]
                .map(([label, fn]) => `<button class="btn ghost" data-on-click="${fn}('${s.id}')">${label}</button>`)
                .join('')}</div></article>`
          )
          .join('') || '<p class="empty">Магазин ещё не подключён, приглашение в команду не принято.</p>'
      }<button class="btn ghost block" data-on-click="openManufacturerReport()">Отчёт для производителя · PRO</button><p class="small muted">Команда не получает доступ к личным чатам владельца. Менеджеры готовят задачи и предложения, публикация отклика от магазина выполняется владельцем.</p>`;
    }
  );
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
function openShopTeam(...args) {
  return sellerScreen153('openShopTeam', args);
}
function inviteShopMember(...args) {
  return sellerScreen153('inviteShopMember', args);
}
function openShopTasks(...args) {
  return sellerScreen153('openShopTasks', args);
}
function openStorefrontSettings(...args) {
  return sellerScreen153('openStorefrontSettings', args);
}
function openPublicStore(...args) {
  return sellerScreen153('openPublicStore', args);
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
  if (!actor || !host) return;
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
