let businessShops = [],
  businessShop = null;
function openBusinessHub() {
  return growthView(
    'Бизнес-инструменты ГИММИ',
    () => Promise.all([socialRpc('business_shops'), socialRpc('plans'), socialRpc('team_invitations')]),
    ([shops, plan, invites]) => {
      businessShops = shops;
      return `<p class="notice small">Тариф: ${['Free', 'PRO', 'Business'][plan.level]}. Реальные платежи не подключены; цены — предложения для согласования. Доступ выдаёт владелец площадки на указанный срок.</p><button class="btn ghost block" onclick="openBusinessPlans()">Собрать свой тариф</button>${invites.map(i => `<article class="card"><b>Приглашение: ${esc(i.name)}</b><p>${i.role === 'manager' ? 'Менеджер' : 'Наблюдатель'}</p><button class="btn" onclick="socialDo(this,'team_accept',{shop_id:'${i.shop_id}',accept:true},()=>openBusinessHub())">Принять</button><button class="btn gray" onclick="socialDo(this,'team_accept',{shop_id:'${i.shop_id}',accept:false},()=>openBusinessHub())">Отклонить</button></article>`).join('')}<button class="btn ghost block" onclick="openShopsHub()">Подключить или настроить магазин</button>${
        shops
          .map(
            s =>
              `<article class="card"><b>${esc(s.name)}</b><p class="small muted">${{ 3: 'Владелец', 2: 'Менеджер', 1: 'Наблюдатель' }[s.role]} · тариф владельца: ${['Free', 'PRO', 'Business'][s.level]}</p><div class="workspace-actions">${[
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
                .map(([label, fn]) => `<button class="btn ghost" onclick="${fn}('${s.id}')">${label}</button>`)
                .join('')}</div></article>`
          )
          .join('') || '<p class="empty">Магазин ещё не подключён, приглашение в команду не принято.</p>'
      }<button class="btn ghost block" onclick="openManufacturerReport()">Отчёт для производителя · PRO</button><p class="small muted">Команда не получает доступ к личным чатам владельца. Менеджеры готовят задачи и предложения, публикация отклика от магазина выполняется владельцем.</p>`;
    }
  );
}
function openLegacyBusinessPlansV35(...args) {
  return sellerScreen153('openLegacyBusinessPlansV35', args);
}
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
    host.innerHTML = `<article class="card sponsored-offer"><span class="chip">Реклама</span><h3>${esc(ad.title)}</h3><p class="qa-text">${esc(ad.body)}</p><p class="small muted">Рекламодатель: ${esc(ad.advertiser)} · ИНН ${esc(ad.inn)} · ERID ${esc(ad.erid)}</p><button class="btn ghost" onclick="openSponsoredChat('${ad.id}','${ad.offer_id}',this)">Открыть предложение</button></article>`;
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
