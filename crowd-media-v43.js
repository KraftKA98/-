// Crowd media remains private until its campaign is published. All writes use the server API.
let crowdDraftV43 = null,
  crowdHomeV43 = [],
  crowdHomeTimeV43 = 0,
  crowdHomeBusyV43 = false,
  crowdEpochV43 = 0;
const crowdBucketV43 = 'hochu-crowd-images-v43';
async function crowdRpcV43(action, data = {}) {
  const r = await db.rpc('hochu_crowd_v43', { p_action: action, p_data: data });
  if (r.error) throw r.error;
  return r.data;
}
function resetCrowdV43() {
  crowdEpochV43++;
  if (crowdDraftV43) crowdDraftV43.busy = false;
  clearCrowdDraftV43();
  crowdHomeV43 = [];
  crowdHomeTimeV43 = 0;
  crowdHomeBusyV43 = false;
  crowdV200 = [];
  crowdMineV164 = null;
}
function clearCrowdDraftV43() {
  const d = crowdDraftV43;
  if (!d) return true;
  if (d.busy) return false;
  gimmiDrafts.save('crowd');
  crowdDraftV43 = null;
  for (const p of d.photos) URL.revokeObjectURL(p.url);
  if (!d.published && d.photos.some(p => p.path))
    void db.storage
      .from(crowdBucketV43)
      .remove(d.photos.filter(p => p.path).map(p => p.path))
      .catch(() => {});
  return true;
}
function startCrowdDraftV43() {
  crowdDraftV43 = { token: crypto.randomUUID(), photos: [], busy: false, published: false, stamp: accountStampV29() };
}
function addCrowdPhotosV43(input) {
  const d = crowdDraftV43;
  if (!d || d.busy) return;
  for (const file of input.files) {
    if (d.photos.length >= 5) {
      toast('Можно добавить до пяти фото');
      break;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size < 1 || file.size > 26214400) {
      toast('Нужны JPG, PNG или WebP до 25 МБ');
      continue;
    }
    d.photos.push({ file, url: URL.createObjectURL(file), id: crypto.randomUUID(), path: null });
  }
  input.value = '';
  renderCrowdDraftV43();
}
function renderCrowdDraftV43() {
  const host = $('crowdPhotoDraftV43');
  gimmiDrafts.save('crowd');
  if (host)
    host.innerHTML = (crowdDraftV43?.photos || [])
      .map(
        (p, i) =>
          `<figure class="ordered-photo-v54"><img src="${p.url}" alt="Фото товара"><button type="button" class="btn ghost" data-on-click="removeCrowdPhotoV43('${p.id}')" aria-label="Удалить фото">×</button>${typeof photoOrderButtonsV54 === 'function' ? photoOrderButtonsV54('crowd', i, crowdDraftV43.photos.length) : ''}</figure>`
      )
      .join('');
}
function removeCrowdPhotoV43(id) {
  const d = crowdDraftV43;
  if (!d || d.busy) return;
  const p = d.photos.find(x => x.id === id);
  if (!p) return;
  d.photos = d.photos.filter(x => x !== p);
  URL.revokeObjectURL(p.url);
  if (p.path) void db.storage.from(crowdBucketV43).remove([p.path]);
  renderCrowdDraftV43();
}
async function submitCrowdV43(event) {
  event.preventDefault();
  const d = crowdDraftV43,
    form = event.target;
  if (!d || d.busy || !requireAuth() || !form.reportValidity()) return;
  const f = new FormData(form),
    category = String(f.get('category'));
  let description;
  try {
    description = descriptionWithBrand(f, category, 1000);
  } catch (e) {
    toast(e.message);
    return;
  }
  const payload = {
    token: d.token,
    title: String(f.get('title')).trim(),
    category,
    city: String(f.get('city')).trim(),
    description,
    target: Number(f.get('target')),
    days: Number(f.get('days')),
    wanted_price: f.get('wanted_price') || null,
    image_paths: []
  };
  d.busy = true;
  const controls = [...form.elements].map(el => [el, el.disabled]);
  const feedback = typeof beginSubmitV52 === 'function' ? beginSubmitV52(form, 'Публикуем…') : null;
  controls.forEach(([el]) => (el.disabled = true));
  try {
    for (const p of d.photos) {
      if (!p.path) {
        const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[p.file.type];
        p.path = user.id + '/' + d.token + '/' + p.id + '.' + ext;
      }
      if (!p.uploaded) {
        const r =
          typeof uploadFileV54 === 'function'
            ? await uploadFileV54(crowdBucketV43, p.path, p.file, form)
            : await db.storage.from(crowdBucketV43).upload(p.path, p.file, { contentType: p.file.type, upsert: false });
        if (r.error) {
          const probe = await db.storage.from(crowdBucketV43).createSignedUrl(p.path, 60);
          if (probe.error) throw r.error;
          if (typeof showUploadProgressV54 === 'function')
            showUploadProgressV54(form, p.file.name, p.file.size, p.file.size, 'done');
        }
        p.uploaded = true;
      }
      if (crowdDraftV43 !== d || !accountCurrentV29(d.stamp)) return;
      payload.image_paths.push(p.path);
    }
    const result = await crowdRpcV43('create', payload);
    if (crowdDraftV43 !== d || !accountCurrentV29(d.stamp)) return;
    d.published = true;
    gimmiDrafts.remove('crowd', user.id, d.token);
    d.busy = false;
    closeModal();
    navigate('activity');
    setActivityV34('crowd');
    crowdHomeTimeV43 = 0;
    void loadCrowdHomeV43();
    toast(
      result.submitted_data_changed
        ? 'Группа уже опубликована ранее. Повторные изменения не применены.'
        : 'Группа создана и добавлена в «Мои дела → Мои группы»'
    );
    const madeV164 = result?.id || payload.id;
    if (madeV164 && !result.submitted_data_changed) void inviteCrowdV44(madeV164);
  } catch (e) {
    if (crowdDraftV43 === d && accountCurrentV29(d.stamp)) {
      failSubmitV52(form, 'Не удалось создать: ' + (e.message || e)); // причина — один раз, в форме (аудит 116, п. 678)
    }
  } finally {
    if (typeof endSubmitV52 === 'function') endSubmitV52(feedback, !d.published);
    d.busy = false;
    controls.forEach(([el, disabled]) => (el.disabled = disabled));
  }
}
async function queueCrowdPhotosV43(host) {
  if (!host) return;
  const epoch = crowdEpochV43;
  await Promise.all(
    [...host.querySelectorAll('[data-crowd-photo-v43]')].map(async node => {
      const path = node.dataset.crowdPhotoV43;
      try {
        const r = await db.storage.from(crowdBucketV43).createSignedUrl(path, 300);
        if (epoch !== crowdEpochV43 || !node.isConnected) return;
        if (r.error) throw r.error;
        const link = document.createElement('a');
        link.href = r.data.signedUrl;
        link.target = '_blank';
        link.rel = 'noopener';
        const img = document.createElement('img');
        if (typeof setCrowdCoverV58 !== 'function') img.src = r.data.signedUrl;
        img.alt = 'Фотография товара';
        img.loading = 'lazy';
        link.append(img);
        node.replaceChildren(link);
        if (typeof setCrowdCoverV58 === 'function') void setCrowdCoverV58(img, path, r.data.signedUrl);
      } catch {
        if (node.isConnected) node.textContent = 'Фото недоступно';
      }
    })
  );
}
gimmiCore.actions.on('group-open', el => openCrowdV43(el.dataset.id));
/* 164.3.112: одна карточка на оба вида. Плитка показывает фото, название, цену и город; список — ещё статус, цену продавца,
   заполнение группы и действия. Цена и число участников стоят в карточке по одному разу. */
function crowdCardV43(c) {
  syncCrowdFavoritesV45();
  const H = gimmiCore.html,
    active = c.status === 'open' && new Date(c.ends_at) > new Date(),
    members = Math.max(0, Number(c.members) || 0),
    target = Math.max(1, Number(c.target_size) || 1),
    pricing = crowdPricingV201(c),
    best = c.best_price != null ? Number(c.best_price) : pricing.best,
    next = Object.prototype.hasOwnProperty.call(c, 'next_discount') ? c.next_discount : pricing.next,
    role = c.creator ? 'Ты собираешь' : c.joined ? (c.aside || (c.done && c.bought === false) ? 'Ты в группе' : 'Ты участвуешь') : active ? 'Совместная покупка' : 'Группа',
    offer = [
      best != null ? H`Продавец: <b>${money(best)}/шт.</b>` : '',
      active && next ? H`ещё ${Number(next.missing)} ${crowdPeopleWordV201(Number(next.missing))} до <b>${money(next.unit_price)}/шт.</b>` : ''
    ].filter(Boolean);
  return String(H`<article class="card crowd-card-v44" data-crowd-card-v43="${c.id}"${c.creator ? H.raw(' data-own') : ''}><div class="row between${role === 'Совместная покупка' ? ' is-plain' : ''}"><span class="chip ${active ? 'green' : ''}">${H.raw(uiIcon('people'))}${role}${active ? '' : ' · завершена'}</span></div>${H.raw(crowdPhotosV44(c, true) || gimmiCard.emptyCover(c.title, c.category, c.title))}<h3>${c.title}</h3><p class="small muted wish-meta"><span><i class="ic-pin-v65" aria-hidden="true"></i>${c.city || 'Город не указан'}</span><span>${c.category}</span></p><button title="Открыть группу" class="wish-budget" data-action="group-open" data-id="${c.id}">${c.wanted_price != null ? H`<strong>${money(c.wanted_price)}</strong><small>желаемая за штуку</small>` : H`<strong class="calm-v164">Цена обсуждается</strong>`}<span class="unit-near-v122" aria-label="Участников: ${members} из ${target}">${H.raw(uiIcon('people'))}${members} из ${target}</span></button>${offer.length ? H`<p class="crowd-next-v44">${H.raw(offer.join(' · '))}</p>` : ''}<div class="crowd-fill-v164"><progress value="${Math.min(members, target)}" max="${target}" aria-label="Участники группы: ${members} из ${target}"></progress><span><b>${members} из ${target}</b> · ${active ? 'до ' + gimmiCore.until(c.ends_at) : H`закончилась ${gimmiCore.when(c.ends_at)}`}</span></div><div class="crowd-foot-v164">${H.raw(quickCardActionsV45('crowd', c.id, crowdSavedV45.has(c.id)))}<button class="btn" data-action="group-open" data-id="${c.id}">Открыть группу</button></div></article>`);
}
async function openCrowdV43(id) {
  const stamp = accountStampV29();
  enterViewV50('crowd:' + id, () => openCrowdV43(id));
  try {
    const c = await crowdRpcV43('detail', { id });
    if (!accountCurrentV29(stamp) || viewCurrentV50?.key !== 'crowd:' + id) return;
    crowdV200 = crowdV200.filter(x => x.id !== id);
    crowdV200.push(c);
    showCrowdV200(id);
  } catch (e) {
    if (accountCurrentV29(stamp)) {
      navigationFailedOpenV50('crowd:' + id);
      toast(e.message || 'Не удалось открыть группу');
    }
  }
}
/* Группы ленты без тех, которые человек скрыл (164.3.115). */
const crowdShownV164 = () => crowdHomeV43.filter(c => !workspaceHiddenCards.has(c.id));
async function loadCrowdHomeV43() {
  if (!configured || !db || crowdHomeBusyV43 || Date.now() - crowdHomeTimeV43 < 60000) return;
  const epoch = crowdEpochV43;
  crowdHomeBusyV43 = true;
  crowdHomeTimeV43 = Date.now();
  try {
    let rows = [],
      offset = 0;
    for (;;) {
      const r = await crowdRpcV43('feed', { offset });
      if (epoch !== crowdEpochV43 || !Array.isArray(r?.items)) return;
      rows.push(...r.items);
      if (!r.more || !r.items.length) break;
      offset += r.items.length;
    }
    crowdHomeV43 = [...new Map(rows.map(c => [c.id, c])).values()];
    renderHomeFeed();
    {
      const c = $('countRequests');
      if (c) c.textContent = totalWishesV138() + crowdHomeV43.length;
    }
    void queueCrowdPhotosV43($('homeRequests'));
  } catch (e) {
    console.warn('Не удалось обновить коллективные запросы', e.message);
  } finally {
    if (epoch === crowdEpochV43) crowdHomeBusyV43 = false;
  }
}
async function loadMyCrowdV43(host, serial) {
  const stamp = accountStampV29(),
    offset = activityPageV34;
  host.innerHTML = '<p class="loader">Загружаем твои группы…</p>';
  try {
    const r = await crowdRpcV43('my', { archive: activityArchiveV34, offset });
    if (!accountCurrentV29(stamp) || serial !== activitySequenceV34 || activityMode !== 'crowd') return;
    if (!Array.isArray(r?.items)) throw Error('Не удалось загрузить группы');
    host.innerHTML =
      '<button class="btn ghost block" data-on-click="newCrowdV200()">' +
      uiIcon('people') +
      'Создать группу</button>' +
      (r.items.map(crowdCardV43).join('') || '<p class="empty">В этом разделе пока нет твоих групп</p>') +
      `<div class="row">${offset ? '<button class="btn ghost" data-on-click="pageCrowdV43(-30)">Назад</button>' : ''}${r.more ? '<button class="btn ghost" data-on-click="pageCrowdV43(30)">Далее</button>' : ''}</div>`;
    void queueCrowdPhotosV43(host);
  } catch (e) {
    if (accountCurrentV29(stamp) && serial === activitySequenceV34)
      host.innerHTML = `<p role="alert">${esc(gimmiCore.humanError(e.message || e))}</p><button class="btn ghost" data-on-click="renderActivity()">Повторить</button>`;
  }
}
function pageCrowdV43(step) {
  activityPageV34 = Math.max(0, activityPageV34 + step);
  renderActivity();
}

function crowdPhotosV44(c, compact = false) {
  const paths = Array.isArray(c.image_paths) ? c.image_paths : [];
  if (!paths.length) return '';
  return `<div class="crowd-photos-v43 ${compact ? 'crowd-cover-v44' : ''}">${(compact ? paths.slice(0, 1) : paths).map(path => `<span data-crowd-photo-v43="${esc(path)}">Загрузка фото…</span>`).join('')}${compact && paths.length > 1 ? `<button class="crowd-photo-more-v44" data-action="group-open" data-id="${c.id}" aria-label="Все фотографии: ${paths.length}">+${paths.length - 1} фото</button>` : ''}</div>`;
}
function crowdPricePanelV44(c, full = false) {
  const pricing = crowdPricingV201(c),
    best = c.best_price != null ? Number(c.best_price) : pricing.best;
  const next = Object.prototype.hasOwnProperty.call(c, 'next_discount') ? c.next_discount : pricing.next;
  const active = c.status === 'open' && new Date(c.ends_at) > new Date();
  const missing = next ? Number(next.missing) : 0;
  return `<div class="crowd-prices-v44"><div class="wish-price-row-v49 crowd-primary-price-v49"><div><small>Желаемая цена</small><strong>${c.wanted_price != null ? money(c.wanted_price) + '/шт.' : 'Не указана'}</strong></div>${quickCardActionsV45('crowd', c.id, crowdSavedV45.has(c.id))}</div><dl><div><dt>${best != null ? (active ? 'Цена продавца за штуку' : 'Цена по предложениям продавцов') : active ? 'Предложение продавца' : 'Предложения продавцов'}</dt><dd>${best != null ? money(best) + '/шт.' : active ? (next ? 'Цена пока недоступна' : 'Предложения пока нет') : pricing.bids?.length ? 'Нет доступной цены' : 'Предложений не было'}</dd></div></dl>${active && next ? `<p class="crowd-next-v44">Ещё <b>${missing} ${crowdPeopleWordV201(missing)}</b> до цены <b>${money(next.unit_price)}/шт.</b></p>${full ? `<progress max="${Number(next.min_buyers)}" value="${Math.min(Number(c.members) || 0, Number(next.min_buyers))}" aria-label="Участники до следующей цены"></progress>` : ''}${full && best != null ? `<p class="small muted">Возможная экономия: ${money(best - Number(next.unit_price))}/шт. от доступной цены</p>` : ''}` : active && full ? '<p class="small muted">Следующей скидки пока нет</p>' : ''}${full ? '<details class="information-v51"><summary>Как считается цена</summary><p class="small muted">Желаемая цена — ориентир покупателя. Цена продавца доступна при достижении указанного числа участников. Участие в группе не оформляет покупку.</p></details>' : ''}</div>`;
}
async function inviteCrowdV44(id) {
  const stamp = accountStampV29();
  enterViewV50('crowd-invite:' + id, () => inviteCrowdV44(id));
  let c = crowdV200.find(x => x.id === id) || crowdHomeV43.find(x => x.id === id);
  try {
    if (!c) c = await crowdRpcV43('detail', { id });
    if (!accountCurrentV29(stamp) || viewCurrentV50?.key !== 'crowd-invite:' + id) return;
    const url = crowdInviteUrlV201(id);
    let qr = '';
    try {
      await lazyScriptV138('qrcode-generator-1.4.4.js');
      const code = qrcode(0, 'M');
      code.addData(url);
      code.make();
      qr = code.createSvgTag({ cellSize: 5, margin: 20, scalable: true });
    } catch {
      qr = '<p class="notice">Не удалось построить QR-код. Используй ссылку ниже.</p>';
    }
    if (!accountCurrentV29(stamp) || viewCurrentV50?.key !== 'crowd-invite:' + id) return;
    document.querySelectorAll('.card-menu-v34[open]').forEach(menu => (menu.open = false));
    modal({
      title: 'Пригласить в группу',
      body: `<h3>${esc(c.title)}</h3><p class="small muted">Отправь ссылку или покажи QR-код. Ссылка открывает группу без автоматического присоединения.</p><div class="crowd-qr-v44" role="img" aria-label="QR-код приглашения в группу">${qr}</div><label class="fieldlabel">Ссылка на группу<input id="crowdInviteLinkV44" class="field" readonly value="${esc(url)}" data-on-click="this.select()"></label><p id="crowdInviteStatusV44" class="small" role="status"></p><div class="crowd-invite-actions-v44"><button class="btn" data-on-click="copyCrowdLinkV44('${id}',this)">Скопировать ссылку</button>${navigator.share ? `<button class="btn ghost" data-on-click="nativeShareCrowdV44('${id}')">Поделиться</button>` : ''}</div><button class="btn ghost block" data-on-click="openCrowdV43('${id}')">Вернуться к группе</button>`
    });
  } catch (e) {
    if (accountCurrentV29(stamp)) {
      navigationFailedOpenV50('crowd-invite:' + id);
      toast(e.message || 'Не удалось открыть приглашение');
    }
  }
}
async function copyCrowdLinkV44(id, button) {
  const url = crowdInviteUrlV201(id);
  try {
    if (!navigator.clipboard?.writeText) throw Error('Недоступен буфер обмена');
    await navigator.clipboard.writeText(url);
    if (button?.isConnected) {
      button.textContent = '✓ Ссылка скопирована';
      button.setAttribute('aria-label', 'Ссылка скопирована');
    }
    const status = $('crowdInviteStatusV44');
    if (status) status.textContent = 'Ссылка скопирована';
    toast('Ссылка на группу скопирована');
  } catch {
    const input = $('crowdInviteLinkV44');
    if (input) {
      input.focus();
      input.select();
      $('crowdInviteStatusV44').textContent = 'Выдели и скопируй ссылку вручную';
    } else await inviteCrowdV44(id);
  }
}
async function nativeShareCrowdV44(id) {
  try {
    await navigator.share({
      title: 'ГИММИ · Коллективная покупка',
      text: 'Присоединяйся к группе в ГИММИ',
      url: crowdInviteUrlV201(id)
    });
  } catch (e) {
    if (e.name !== 'AbortError') toast('Не удалось поделиться. Скопируй ссылку.');
  }
}
