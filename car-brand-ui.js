let carLogoBundle = null,
  carLogoLoading = null;
function loadCarLogos() {
  if (!carLogoLoading)
    carLogoLoading = fetch('./car-logos.json')
      .then(response => {
        if (!response.ok) throw Error('Logo bundle unavailable');
        return response.json();
      })
      .then(bundle => {
        carLogoBundle = bundle;
        applyCarLogos();
        return true;
      })
      .catch(() => {
        carLogoLoading = null;
        return false;
      });
  return carLogoLoading;
}
function applyCarLogos() {
  if (!carLogoBundle) return;
  document.querySelectorAll('[data-car-logo]').forEach(host => {
    if (host.dataset.logoReady || host.dataset.logoLoading) return;
    const source = carLogoBundle[host.dataset.carLogo];
    if (typeof source !== 'string' || !/^data:image\/(?:png|svg\+xml);base64,/.test(source)) return;
    host.dataset.logoLoading = 'true';
    const image = document.createElement('img');
    image.alt = '';
    image.decoding = 'async';
    image.addEventListener('load', () => {
      host.replaceChildren(image);
      host.dataset.logoReady = 'true';
    });
    image.addEventListener('error', () => {
      delete host.dataset.logoLoading;
    });
    image.src = source;
  });
}
function carBrandBadge(brand, category) {
  if (categoryGroup(category)?.[1] !== 'Авто' || ['Водный транспорт', 'Мотоциклы и мототехника'].includes(category))
    return '';
  const record = carBrandByName.get(canonicalBrand(brand));
  if (!record) return '';
  loadCarLogos().then(() => applyCarLogos());
  return `<span class="car-brand-badge" role="img" aria-label="${categoryEscape(record.name)}" data-car-logo="${categoryEscape(record.slug)}">${categoryEscape(record.name.slice(0, 2))}</span>`;
}
