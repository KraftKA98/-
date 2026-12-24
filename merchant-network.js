let growthShops = [],
  growthNetwork = { search: '' };
function openShopsHub(...args) {
  return sellerScreen153('openShopsHub', args);
}
function editGrowthShop(...args) {
  return sellerScreen153('editGrowthShop', args);
}
function saveGrowthShop(...args) {
  return sellerScreen153('saveGrowthShop', args);
}
function issueShopKey(...args) {
  return sellerScreen153('issueShopKey', args);
}
function revokeShopKey(...args) {
  return sellerScreen153('revokeShopKey', args);
}
function openShopCatalog(...args) {
  return sellerScreen153('openShopCatalog', args);
}
function pageGrowthShopCatalog(...args) {
  return sellerScreen153('pageGrowthShopCatalog', args);
}
function openCatalogQuotes(...args) {
  return sellerScreen153('openCatalogQuotes', args);
}
async function openRequestSharing(id) {
  if (user) enterViewV50('sharing:' + id, () => openRequestSharing(id));
  return growthView(
    'Магазины, Network и район',
    () => Promise.all([growthRpc('sharing_get', { request_id: id }), growthRpc('district_get', { request_id: id })]),
    ([sharing, location]) =>
      `<form data-on-submit="saveRequestSharing(event,'${id}')"><label class="growth-check"><input type="checkbox" name="enabled" ${sharing.enabled ? 'checked' : ''}> Разрешить магазинам и их партнёрам получать это желание</label><p class="small muted">В API передаются название, публичное описание, категория, город и бюджет. Телефон, профиль и переписка не передаются. Не включай адрес и контакты в публичное описание. Согласие можно отозвать.</p>${growthField('Район для обезличенной аналитики, без адреса', 'district', 'text', `maxlength="80" value="${esc(location.district)}"`)}<p class="small muted">Район вводится добровольно. На карте используются центр города и агрегаты минимум трёх покупателей, а не твоё местоположение.</p>${growthAlert()}<button class="btn block" type="submit">Сохранить настройки желания</button></form>`
  );
}
function saveRequestSharing(event, id) {
  return workspaceAction(event, async (actor, form) => {
    const f = new FormData(form);
    await growthRpc('district_set', { request_id: id, district: f.get('district') });
    if (user?.id !== actor) return;
    await growthRpc('sharing_set', { request_id: id, enabled: f.get('enabled') === 'on' });
    if (user?.id === actor && form.isConnected) toast('Настройки желания сохранены');
  });
}
function openNetworkHub(...args) {
  return sellerScreen153('openNetworkHub', args);
}
function inviteNetworkPartner(...args) {
  return sellerScreen153('inviteNetworkPartner', args);
}
function closeNetworkPartner(...args) {
  return sellerScreen153('closeNetworkPartner', args);
}
function openNetworkLead(...args) {
  return sellerScreen153('openNetworkLead', args);
}
