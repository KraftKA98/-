/* Новый аудит, п. 505: главное число крупно, одна шкала «отправил — выбрали — завершил», ниже строки, которые открывают список.
   Пока решённых предложений меньше пяти, доля ничего не говорит — вместо «0 %» пишем, сколько ждут решения. */
function offersWaitingV164() {
  return offers.filter(o => o.seller_id === user?.id && !gimmiCore.dealOf(o.request_id) && requests.find(r => r.id === o.request_id)?.status === 'open').length;
}
function sellerStatsMarkupV164(s, waiting) {
  const H = gimmiCore.html,
    n = key => Number(s[key]) || 0,
    sent = n('offers'),
    decided = Math.max(n('selected'), sent - waiting),
    comma = x => String(x).replace('.', ','),
    offersWord = x => gimmiCore.pluralWord(x, 'предложение', 'предложения', 'предложений');
  const big =
    decided >= 5
      ? [`${Math.round((n('selected') / sent) * 100)} %`, `выбрали ${n('selected')} из ${sent}`]
      : waiting
        ? [String(waiting), `${offersWord(waiting)} ${gimmiCore.pluralWord(waiting, 'ждёт', 'ждут', 'ждут')} решения`]
        : [String(sent), sent ? `${offersWord(sent)} отправлено` : 'предложений: отправь первое из каталога'];
  const bar = (label, value) =>
    H`<li><span>${label}</span><b>${value}</b><span class="stat-line-v164" aria-hidden="true"><i data-part="${sent ? Math.round((value / sent) * 100) : 0}"></i></span></li>`;
  const row = (label, value, action) =>
    action
      ? H`<li><button type="button" class="stat-row-v164" data-action="${action}"><span>${label}</span><b>${value}</b></button></li>`
      : H`<li><span class="stat-row-v164"><span>${label}</span><b>${value}</b></span></li>`;
  return H`<p class="stat-big-v164"><b>${big[0]}</b><span>${big[1]}</span></p>
    <ul class="stat-bars-v164" aria-label="Путь предложений">${bar('Отправил', sent)}${bar('Выбрали', n('selected'))}${bar('Завершил', n('completed'))}</ul>
    <ul class="stat-rows-v164">${waiting && decided >= 5 ? row('Ждут решения', waiting, 'stat-offers') : ''}${row('Сделки в работе', n('active'), 'stat-deals')}${
      n('cancelled') ? row('Отменено сделок', n('cancelled')) : ''}${
      row('Оценка', n('reviews') ? `${comma(s.average_rating)} ★ · ${n('reviews')} ${reviewWordV47(n('reviews'))}` : 'отзывов пока нет', 'my-seller-page')}</ul>
    <p class="small muted">За всё время. «Выбрали» считает и сделки, которые потом отменили.</p>`;
}
gimmiCore.style(
  'seller-stats',
  '.stat-big-v164{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 12px;margin:0 0 16px}.stat-big-v164>b{font-size:var(--fs-40);font-weight:750;line-height:1.1}.stat-big-v164>span{color:var(--g-muted)}' +
    '.stat-bars-v164,.stat-rows-v164{list-style:none;margin:0 0 16px;padding:0}.stat-bars-v164{display:grid;gap:12px}.stat-bars-v164>li{display:grid;grid-template-columns:1fr auto;gap:4px 12px}' +
    '.stat-line-v164{grid-column:1/-1;height:8px;border-radius:var(--g-radius-pill,999px);background:var(--g-moss);overflow:hidden}.stat-line-v164>i{display:block;width:0;height:100%;border-radius:inherit;background:var(--g-green)}' +
    '.stat-row-v164{display:flex;justify-content:space-between;align-items:center;gap:12px;box-sizing:border-box;width:100%;min-height:48px;padding:8px 0;border:0;border-top:1px solid var(--g-line);background:none;color:inherit;font:inherit;text-align:left}' +
    '.stat-row-v164>b{margin-left:auto;text-align:right}button.stat-row-v164{cursor:pointer}button.stat-row-v164::after{content:"›";color:var(--g-muted);font-size:var(--fs-22);line-height:1}',
  'screens'
);
for (const tab of ['offers', 'deals'])
  gimmiCore.actions.on('stat-' + tab, () => {
    closeModal();
    activityFocusV164 = true;
    navigate('activity');
    setActivityV34(tab);
  });
async function openSellerStatisticsV138() {
  if (!requireAuth()) return;
  const actor = user.id;
  modal({
    title: 'Статистика продавца',
    body: '<section id="sellerStatsV25" data-workspace-private>Загрузка…</section>'
  });
  const host = $('sellerStatsV25');
  try {
    const s = await workspaceRpc('stats');
    if (user?.id !== actor || !host.isConnected) return;
    host.innerHTML = String(sellerStatsMarkupV164(s, offersWaitingV164()));
    host.querySelectorAll('[data-part]').forEach(i => (i.style.width = i.dataset.part + '%')); // адресом, а не в разметке: политика содержимого
  } catch (e) {
    if (user?.id === actor && host.isConnected) host.textContent = workspaceError(e);
  }
}
async function openReplyTemplatesV138(target = null) {
  if (!requireAuth()) return;
  const actor = user.id;
  if (target && !target.draft) {
    const form = $('modal').querySelector('form');
    if (form)
      target.draft = [...form.elements]
        .filter(f => f.name)
        .map(f => ({ name: f.name, value: f.value, type: f.type, files: f.type === 'file' ? f.files : null }));
  }
  modal({
    title: 'Шаблоны ответов',
    body: '<section id="replyTemplatesV25" data-workspace-private>Загрузка…</section>'
  });
  const host = $('replyTemplatesV25');
  try {
    const rows = await workspaceRpc('templates_get');
    if (user?.id !== actor || !host.isConnected) return;
    host.innerHTML = `<p class="small muted">Личные шаблоны синхронизируются с аккаунтом. До 20 шаблонов. Шаблон не отправляется автоматически.</p><div id="templateRowsV25"></div><form id="templateSaveFormV25"><label class="fieldlabel">Название</label><input class="field" name="title" maxlength="80" required><label class="fieldlabel">Текст</label><textarea class="field" name="body" minlength="4" maxlength="1500" required></textarea><p role="alert" class="qa-error"></p><button class="btn block" type="submit">Сохранить новый шаблон</button></form>`;
    const list = $('templateRowsV25');
    for (const t of rows) {
      const card = document.createElement('article');
      card.className = 'card';
      card.innerHTML = `<b>${esc(t.title)}</b><p class="qa-text">${esc(t.body)}</p><div class="row"><button type="button" class="btn ghost" data-use-template>Использовать</button><button type="button" class="btn gray" data-delete-template>Удалить</button></div>`;
      card.querySelector('[data-use-template]').onclick = () => useReplyTemplate(t.body, target, actor);
      card.querySelector('[data-delete-template]').onclick = event =>
        workspaceBusy(event.currentTarget, async owner => {
          await workspaceRpc('templates_delete', { id: t.id });
          if (user?.id === owner && card.isConnected) card.remove();
        });
      list.append(card);
    }
    $('templateSaveFormV25').addEventListener('submit', e =>
      workspaceAction(e, async (owner, form) => {
        const f = new FormData(form);
        await workspaceRpc('templates_save', gimmiCore.once(form, { title: f.get('title'), body: f.get('body') })); // п. 525
        if (user?.id === owner && form.isConnected) openReplyTemplates(target);
      })
    );
  } catch (e) {
    if (user?.id === actor && host.isConnected) host.textContent = workspaceError(e);
  }
}
async function useReplyTemplate(body, target, actor) {
  if (user?.id !== actor) return;
  if (!target) {
    const same = gimmiCore.same(); // новый аудит, п. 533
    try {
      await navigator.clipboard.writeText(body);
      toast('Шаблон скопирован');
    } catch {
      if (same()) modal({ title: 'Текст шаблона', body: `<textarea class="field" readonly>${esc(body)}</textarea>` });
    }
    return;
  }
  if (target.kind === 'offer') openOffer(target.id);
  else if (target.kind === 'chat') await openChat(target.id);
  else if (target.kind === 'direct') await openDirectChatV237(target.id);
  if (user?.id !== actor) return;
  const restoredForm = $('modal').querySelector('form');
  if (restoredForm && target.draft) {
    for (const saved of target.draft) {
      const input = restoredForm.elements.namedItem(saved.name);
      if (!input) continue;
      if (saved.type === 'file') {
        if (saved.files?.length) input.files = saved.files;
      } else input.value = saved.value;
    }
    if (target.kind === 'offer') {
      syncOfferTermFields(restoredForm);
      const photos = restoredForm.querySelector('[name=photos]');
      if (photos?.files.length) previewPhotoCount(photos);
    }
  }
  const field = $('modal').querySelector('[name="' + (target.kind === 'offer' ? 'description' : 'body') + '"]');
  if (field) {
    field.value = body;
    field.focus();
    if (target.kind !== 'offer') updateLinkWarning(field);
  }
}
async function openPrivateFloorV138(id) {
  if (!requireAuth()) return;
  const actor = user.id;
  modal({
    title: 'Личный предел цены',
    body: '<section id="privateFloorV25" data-workspace-private>Загрузка…</section>'
  });
  const host = $('privateFloorV25');
  try {
    const data = await workspaceRpc('floor_get', { offer_id: id });
    if (user?.id !== actor || !host.isConnected) return;
    host.innerHTML = `<form id="privateFloorFormV25"><label class="fieldlabel">Ниже этой цены запрещать твои ставки, ₽</label><input class="field" type="number" name="amount" min="1" max="1000000000" step="0.01" value="${esc(data.amount ?? '')}"><p class="small muted">Предел виден только тебе. Он не делает ставки автоматически. Пустое поле снимает ограничение. Установить предел выше текущей цены нельзя.</p><p role="alert" class="qa-error"></p><button class="btn block" type="submit">Сохранить предел</button><button type="button" class="btn ghost block" data-on-click="openChat('${id}')">Вернуться в переписку</button></form>`;
    $('privateFloorFormV25').addEventListener('submit', e =>
      workspaceAction(e, async (owner, form) => {
        await workspaceRpc('floor_set', { offer_id: id, amount: new FormData(form).get('amount') || null });
        if (user?.id === owner && form.isConnected) toast('Личный предел цены сохранён');
      })
    );
  } catch (e) {
    if (user?.id === actor && host.isConnected) host.textContent = workspaceError(e);
  }
}
