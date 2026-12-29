function iconActionV49(label, action, glyph, attrs = '') {
  return `<button type="button" class="card-icon-v45 ${attrs.includes('aria-pressed="true"') ? 'is-saved' : ''}" aria-label="${esc(label)}" title="${esc(label)}" data-on-click="${esc(action)}" ${attrs}><span aria-hidden="true">${glyph}</span></button>`;
}
function requestFavoriteIconsV49(r) {
  const saved = favorites.has(r.id);
  /* п. 750: у автора — «Редактировать» под бюджетом, «Поделиться» — в строке с ним (место — wish-own-v164.js); своё сердечко — только если желание уже в избранном */
  const mine = r.buyer_id === user?.id;
  return `<div class="quick-card-actions-v45">${mine && !saved ? '' : iconActionV49(saved ? 'Убрать из избранного' : 'В избранное', `toggleFavorite('${r.id}')`, saved ? '♥' : '♡', `aria-pressed="${saved}"`)}<button type="button" class="card-icon-v45" aria-label="Поделиться желанием" title="Поделиться желанием" data-on-click="shareWish('${r.id}')">${shareIconV45()}</button>
    ${mine && editableWish(r) ? `<button type="button" class="btn ghost wedit-v164" data-action="wish-edit" data-id="${r.id}" data-auction-edit="${r.id}">${uiIcon('edit')}Редактировать</button>` : ''}</div>`;
}
function requestActionIconsV49(r, deal) {
  const mine = r.buyer_id === user?.id;
  let actions = '';
  if (!mine) {
    actions += textActionV50(
      'Чат с покупателем',
      `openBuyerChatV50('${r.id}')`,
      '💬',
      myOfferForRequest(r.id) || r.status !== 'open' || r.is_hidden || !requestIsCurrent(r)
        ? 'data-main-action-v51'
        : ''
    );
  }
  if (mine && deal)
    actions += textActionV50(
      deal.status === 'completed' ? 'Детали сделки' : 'Управление сделкой',
      `showDeal('${deal.id}')`,
      '🤝',
      'data-main-action-v51'
    );
  if (!mine && editableWish(r))
    actions += textActionV50('Редактировать', `openRequestEditor('${r.id}')`, '✎', `data-auction-edit="${r.id}"`);
  if (mine && !deal && !(r.status === 'closed' && r.expired_at))
    actions += textActionV50(
      r.status === 'open' ? 'Закрыть желание' : 'Открыть желание снова',
      `toggleStatus('${r.id}','${r.status === 'open' ? 'closed' : 'open'}')`,
      r.status === 'open' ? '⏹' : '▶'
    );
  /* Новый аудит, п. 474: удалить можно только желание без сделки (остальное проверит сервер и объяснит). */
  if (mine && !deal) actions += `<button type="button" class="btn ghost" data-action="wish-delete" data-id="${r.id}">Удалить желание</button>`;
  if (!mine && r.status === 'open' && !r.is_hidden && requestIsCurrent(r)) {
    if (!myOfferForRequest(r.id))
      actions += textActionV50('Предложить вариант', `openOffer('${r.id}')`, '＋', 'data-main-action-v51' + (window.gimmiAuctionOfferAllowedV164(r) ? '' : ' hidden'));
  }
  if (!mine && user)
    actions +=
      textActionV50('Похожие желания', `openDiscovery('${r.id}')`, '▦') +
      textActionV50('Скрыть: неинтересно', `hideDiscoveryRequest('${r.id}',this)`, '⊘');
  actions += textActionV50('Реакции и комментарии', `openSocialDiscussion('wish','${r.id}')`, '💬');
  return `<div class="request-actions-v49" data-request-actions-id="${r.id}" role="group" aria-label="Действия с желанием">${actions}</div>`;
}
function addSharingFieldsV49(form, requestId = null) {
  if (form.querySelector('[name=sharing_enabled_v49]')) return;
  const box = document.createElement('details');
  box.className = 'sharing-options-v49';
  box.innerHTML =
    '<summary>Магазины, сеть магазинов и район — необязательно</summary><label class="growth-check"><input type="checkbox" name="sharing_enabled_v49"> Разрешить магазинам и их партнёрам получать это желание</label><p class="small muted">Передаются только название, публичное описание, категория, город и бюджет. Телефон и переписка не передаются. Согласие можно отозвать при редактировании желания.</p><label class="fieldlabel">Район для обезличенной аналитики<input class="field" name="district_v49" maxlength="80" placeholder="Необязательно, без адреса"></label><p class="small muted">На карте показываются агрегаты минимум трёх покупателей, а не твоё местоположение.</p>';
  (form.querySelector('#wishAdvancedV36') || form).append(box);
  if (requestId) loadEditingSharingV50(form, box, requestId);
}
async function saveCreationSharingV49(id, values, actor) {
  if (user?.id !== actor) return '';
  const editing = values.get('sharing_edit_loaded_v50') === 'on',
    enabled = values.get('sharing_enabled_v49') === 'on',
    district = String(values.get('district_v49') || '').trim();
  const setEnabled = editing ? String(enabled) !== values.get('sharing_original_enabled_v50') : enabled,
    setDistrict = editing ? district !== values.get('sharing_original_district_v50') : !!district;
  if (!setEnabled && !setDistrict) return '';
  try {
    if (setDistrict) await growthRpc('district_set', { request_id: id, district });
    if (user?.id !== actor) return '';
    if (setEnabled) await growthRpc('sharing_set', { request_id: id, enabled });
    return '';
  } catch {
    return (
      (editing ? 'Изменения желания сохранены' : 'Желание опубликовано') +
      ', но дополнительные параметры магазинов, сети или района не сохранены. Открой редактирование желания и повтори настройку.'
    );
  }
}

function textActionV50(label, action, glyph, attrs = '') {
  return `<button type="button" class="btn ${attrs.includes('data-main-action-v51') ? '' : 'ghost'}" aria-label="${esc(label)}" title="${esc(label)}" data-on-click="${esc(action)}" ${attrs}><span aria-hidden="true">${glyph}</span> ${esc(label)}</button>`;
}

function openBuyerChatV50(requestId) {
  if (!requireAuth()) return;
  const r = requests.find(r => r.id === requestId);
  if (!r || r.buyer_id === user.id) return;
  const offer = myOfferForRequest(requestId);
  return offer ? openChat(offer.id) : startDirectSellerV237(r.buyer_id);
}

async function loadEditingSharingV50(form, box, id) {
  const stamp = accountStampV29();
  if (!box.dataset.editLayout) {
    const group = document.createElement('fieldset');
    group.className = 'sharing-edit-fields-v50';
    while (box.children.length > 1) group.append(box.children[1]);
    box.append(group);
    const status = document.createElement('p');
    status.className = 'small muted';
    status.setAttribute('role', 'status');
    box.append(status);
    box.dataset.editLayout = 'true';
  }
  const group = box.querySelector('fieldset'),
    status = box.querySelector('[role=status]');
  group.disabled = true;
  status.textContent = 'Загружаем текущие настройки…';
  try {
    const [sharing, location] = await Promise.all([
      growthRpc('sharing_get', { request_id: id }),
      growthRpc('district_get', { request_id: id })
    ]);
    if (!accountCurrentV29(stamp) || !box.isConnected || !form.isConnected) return;
    if (typeof sharing?.enabled !== 'boolean' || typeof location?.district !== 'string')
      throw Error('Настройки недоступны');
    form.elements.sharing_enabled_v49.checked = sharing.enabled;
    form.elements.district_v49.value = location.district;
    for (const [name, value] of Object.entries({
      sharing_edit_loaded_v50: 'on',
      sharing_original_enabled_v50: String(sharing.enabled),
      sharing_original_district_v50: location.district.trim()
    })) {
      let input = group.querySelector(`[name="${name}"]`);
      if (!input) {
        input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        group.append(input);
      }
      input.value = value;
    }
    group.disabled = false;
    status.textContent = 'Текущие настройки. Изменения применятся при сохранении желания.';
  } catch {
    if (!accountCurrentV29(stamp) || !box.isConnected) return;
    status.innerHTML =
      'Настройки не загрузились. Остальные изменения желания можно сохранить. <button type="button" class="mini-link">Повторить</button>';
    status.querySelector('button').onclick = () => loadEditingSharingV50(form, box, id);
  }
}
gimmiCore.actions.on('wish-edit', el => openRequestEditor(el.dataset.id));
