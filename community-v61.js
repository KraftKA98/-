// Presentation uses the existing group, support and population APIs.
const catalogChoicesBaseV61 = drawCatalogFilterChoicesV2321;
drawCatalogFilterChoicesV2321 = function () {
  catalogChoicesBaseV61();
  if (catalogKindV60 !== 'crowd' || !catalogDraftV2321) return;
  const host = $('catalogSortChoicesV2321');
  for (const [value, label] of [
    ['ending', 'Скоро завершатся'],
    ['collected', 'Почти собраны']
  ]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'g-chip';
    b.dataset.sort = value;
    b.textContent = label;
    b.classList.toggle('selected', catalogDraftV2321.sort === value);
    b.setAttribute('aria-pressed', String(catalogDraftV2321.sort === value));
    b.onclick = () => chooseCatalogSortV2321(value);
    host.append(b);
  }
};
/* 163: подписи панели разделов и сброс сортировки групп — в самом prepareCatalogKindsV60 (catalog-v60). */
function supportContextV61(kind, id) {
  if (!requireAuth()) return;
  openSupportCreateV30();
  const form = $('modal').querySelector('form');
  if (!form) return;
  const names = { request: 'Желание', crowd: 'Совместная покупка', deal: 'Сделка' };
  form.elements.namedItem('subject').value = 'Проблема: ' + (names[kind] || 'Объявление');
  form.elements.namedItem('body').value =
    (names[kind] || 'Объявление') + ': ' + String(id) + '\nВерсия сайта: 151.0.0\n\nЧто произошло: ';
  form.elements.namedItem('body').focus();
}
function supportButtonV61(kind, id, host) {
  if (!host || host.querySelector('[data-support-v61]')) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'mini-link support-context-v61';
  b.dataset.supportV61 = 'true';
  b.textContent = 'Сообщить о проблеме';
  b.onclick = () => supportContextV61(kind, id);
  host.append(b);
}
/* ГИММИ 157.6 (CL2-DEV-02): кнопка поддержки в карточке желания — подписчик хука request:shown, а не обёртка showRequest. */
gimmiCore.hooks.on('request:shown', ({ id }) => supportButtonV61('request', id, $('modal')), {
  module: 'community-v61'
});
const crowdBaseV61 = showCrowdV200;
showCrowdV200 = function (id) {
  const result = crowdBaseV61.apply(this, arguments);
  const host = $('modal').querySelector('.crowd-detail-v52'),
    c = crowdV200.find(x => x.id === id);
  if (host && c) {
    const status = document.createElement('p');
    status.className = 'participation-v61';
    status.textContent = c.creator ? 'Ты организатор' : c.joined ? 'Ты участвуешь' : 'Вместе — совместные покупки';
    host.prepend(status);
    supportButtonV61('crowd', id, host);
  }
  return result;
};
const dealBaseV61 = openDealFlow;
openDealFlow = async function (id) {
  const actor = user?.id,
    promise = dealBaseV61.apply(this, arguments),
    host = $('dealFlowPanel');
  await promise;
  if (user?.id === actor && host?.isConnected) supportButtonV61('deal', id, host);
};
const crowdDealBaseV61 = crowdLoadDealV213;
crowdLoadDealV213 = async function (id) {
  await crowdDealBaseV61.apply(this, arguments);
  if (crowdOpenDialogId !== id) return;
  const host = $('crowdDealPanelV213'),
    status = $('modal').querySelector('.participation-v61');
  if (status && host?.querySelector('[data-crowd-respond]')) {
    status.replaceChildren();
    const b = document.createElement('button');
    b.className = 'btn ghost';
    b.type = 'button';
    b.textContent = 'Нужно подтвердить условия';
    b.onclick = () => {
      host.closest('details').open = true;
      host.scrollIntoView({ block: 'start', behavior: 'smooth' });
      host.querySelector('[data-crowd-respond]')?.focus();
    };
    status.append(b);
  }
};
const profileBaseV61 = renderProfile;
renderProfile = function () {
  const result = profileBaseV61.apply(this, arguments),
    host = $('profileContent'),
    count = host?.querySelector('.population-v57');
  if (count) host.append(count);
  return result;
};
