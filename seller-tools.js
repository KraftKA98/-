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
    const rows = [
      ['Отправлено предложений', s.offers],
      ['Предложение выбрано', s.selected],
      ['В работе', s.active],
      ['Завершено', s.completed],
      ['Отменено', s.cancelled],
      ['Отзывы', s.reviews],
      ['Средняя оценка', s.average_rating ?? '—'],
      ['Доля выбранных предложений', s.offers ? Math.round((s.selected / s.offers) * 100) + '%' : '—']
    ];
    host.innerHTML =
      '<div class="workspace-grid">' +
      rows
        .map(
          ([label, value]) =>
            `<div class="card"><b>${esc(String(value))}</b><p class="small muted">${esc(label)}</p></div>`
        )
        .join('') +
      '</div><p class="small muted">За всё время по твоему аккаунту, включая записи за пределами загруженной ленты. Выбранные предложения включают позднее отменённые сделки.</p>';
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
