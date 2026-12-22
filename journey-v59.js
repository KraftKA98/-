async function journeyRpcV59(action, data = {}) {
  const r = await db.rpc('gimi_journey_v59', { p_action: action, p_data: data });
  if (r.error) throw r.error;
  return r.data;
}
const buyerBaseV59 = buyerRpcV58;
buyerRpcV58 = function (action = 'quota') {
  return action === 'quota' ? journeyRpcV59('quota') : buyerBaseV59(action);
};
quotaMarkupV58 = function (s) {
  const b = s.by_kind,
    valid =
      b &&
      ['wish', 'crowd'].every(k => Number.isSafeInteger(Number(b[k])) && Number(b[k]) >= 0) &&
      Number(b.wish) + Number(b.crowd) === Number(s.used),
    date = new Date(s.period_end).toLocaleString('ru-RU', {
      timeZone: 'Asia/Yekaterinburg',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  return `<strong>Использовано ${Number(s.used)} из ${Number(s.limit)}</strong><p>Осталось ${Number(s.remaining)} публикаций · ${s.plan === 'paid' ? 'подписка' : 'бесплатно'}</p>${valid ? `<dl class="quota-breakdown-v59"><div><dt>Покупки</dt><dd>${Number(b.wish)}</dd></div><div><dt>Совместные покупки</dt><dd>${Number(b.crowd)}</dd></div></dl>` : '<p class="small muted">Подробная разбивка пока недоступна.</p>'}<p>${s.plan === 'paid' ? 'Пакет действует до' : 'Бесплатный лимит обновится'} ${esc(date)} · Екатеринбург</p>${s.remaining > 0 && s.remaining <= 2 ? `<p class="quota-warning-v59" role="status">Осталось ${Number(s.remaining)} ${Number(s.remaining) === 1 ? 'место' : 'места'}. Можно сохранить черновик и опубликовать позже.</p>` : s.remaining === 0 ? '<p class="quota-warning-v59">Свободных мест нет. Черновики и работа с уже опубликованными записями доступны.</p>' : ''}<p class="small muted">Желания и совместные покупки используют общий лимит. Закрытие и удаление не возвращают место, редактирование его не расходует.</p>`;
};
async function loadReminderPreferencesV59(host) {
  const stamp = accountStampV29();
  try {
    const s = await profileReadV138('preferences', () => journeyRpcV59('preferences'));
    if (typeof s?.enabled !== 'boolean') throw Error('Настройка недоступна');
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    host.innerHTML = `<label><input type="checkbox" ${s.enabled ? 'checked' : ''}> Напоминать о незавершённой сделке</label><p class="small muted">В колокольчике сайта — одно уведомление на сделку после трёх суток без смены этапа. Напоминания о согласованной дате остаются отдельными.</p><p role="status"></p>`;
    const input = host.querySelector('input');
    input.onchange = async () => {
      input.disabled = true;
      try {
        await journeyRpcV59('preferences_set', { enabled: input.checked });
        if (accountCurrentV29(stamp) && host.isConnected)
          host.querySelector('[role=status]').textContent = 'Настройка сохранена';
      } catch (e) {
        if (accountCurrentV29(stamp) && host.isConnected) {
          input.checked = !input.checked;
          host.querySelector('[role=status]').textContent = e.message || 'Не удалось сохранить';
        }
      } finally {
        if (input.isConnected) input.disabled = false;
      }
    };
  } catch {
    if (accountCurrentV29(stamp) && host.isConnected) {
      host.textContent = 'Не удалось получить настройку напоминаний. ';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mini-link';
      b.textContent = 'Повторить';
      b.onclick = () => loadReminderPreferencesV59(host);
      host.append(b);
    }
  }
}
const profileBaseV59 = renderProfile;
renderProfile = function () {
  const result = profileBaseV59();
  if (user && configured && mode === 'profile') {
    const host = document.createElement('section');
    host.className = 'reminder-preferences-v59';
    host.setAttribute('aria-label', 'Напоминания о сделках');
    host.textContent = 'Получаем настройку напоминаний…';
    $('profileContent').append(host);
    void loadReminderPreferencesV59(host);
  }
  return result;
};
const needsReplyBaseV59 = noticeNeedsReplyV36;
noticeNeedsReplyV36 = n => (!n.read_at && n.title === 'Сделка ждёт следующего шага') || needsReplyBaseV59(n);
let draftViewV59 = false,
  draftSequenceV59 = 0;
const accountDraftsV59 = new Map();
function localDraftsV59() {
  if (!user) return [];
  return ['wish', 'crowd']
    .map(kind => {
      const d = readLocalDraftV52(kind, user.id);
      return d ? { ...d, kind } : null;
    })
    .filter(Boolean);
}
function draftCardV59(d, remote = false) {
  const title = remote ? d.data?.title : d.fields?.title,
    label = remote ? 'Покупка · в аккаунте' : { wish: 'Покупка', crowd: 'Совместная покупка' }[d.kind];
  return `<article class="card draft-card-v59"><span class="chip">Черновик · ${esc(label)}</span><h3>${esc(title || 'Без названия')}</h3><p class="small muted">${esc(new Date(remote ? d.updated_at : d.updated).toLocaleString('ru-RU'))}</p><div class="row"><button type="button" class="btn" data-main-action-v51 onclick="${remote ? `continueAccountDraftV59('${d.id}',this)` : `continueLocalDraftV59('${d.kind}',this)`}">Продолжить</button><button type="button" class="btn ghost" onclick="${remote ? `deleteAccountDraftV59('${d.id}',this)` : `deleteDeviceDraftV59('${d.kind}')`}">${remote ? 'Удалить из аккаунта' : 'Удалить с устройства'}</button></div></article>`;
}
async function loadAccountDraftsV59(host, seq, localId) {
  const stamp = accountStampV29();
  try {
    const rows = await socialRpc('drafts');
    if (!accountCurrentV29(stamp) || seq !== draftSequenceV59 || !host.isConnected || !draftViewV59) return;
    if (!Array.isArray(rows)) throw Error('Некорректный ответ');
    const localIds = new Set(
      localDraftsV59()
        .filter(local => local.kind === 'wish')
        .map(local => local.id)
    );
    const filtered = rows.filter(d => !localIds.has(d.id) && !requests.some(r => r.id === d.id));
    for (const d of filtered) accountDraftsV59.set(d.id, d);
    host.innerHTML = filtered.length
      ? '<h3>В аккаунте</h3><p class="small muted">Фото восстанавливаются на устройстве, где они были добавлены.</p>' +
        filtered.map(d => draftCardV59(d, true)).join('')
      : '<p class="small muted">Других черновиков в аккаунте нет.</p>';
  } catch {
    if (accountCurrentV29(stamp) && seq === draftSequenceV59 && host.isConnected) {
      host.innerHTML =
        '<p class="small muted">Не удалось загрузить черновики аккаунта.</p><button class="mini-link" type="button" onclick="renderActivity()">Повторить</button>';
    }
  }
}
function renderDraftsV59() {
  const seq = ++draftSequenceV59,
    rows = localDraftsV59(),
    host = $('activityContent');
  host.innerHTML =
    '<h3>На этом устройстве</h3><p class="small muted">Черновики не расходуют лимит и не публикуются автоматически.</p>' +
    (rows.length
      ? rows.map(d => draftCardV59(d)).join('')
      : '<div class="empty">На устройстве пока нет черновиков.<p class="small muted">Начни новое желание — незавершённую запись можно будет продолжить здесь.</p><button class="btn ghost" type="button" onclick="openRequest()">Создать желание</button></div>') +
    '<section id="accountDraftListV59">Загружаем черновики аккаунта…</section>';
  void loadAccountDraftsV59($('accountDraftListV59'), seq, rows.find(d => d.kind === 'wish')?.id);
}
function draftToggleV59() {
  let bar = $('draftViewToggleV59');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'draftViewToggleV59';
    bar.className = 'activity-view-v59';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Опубликованное и черновики');
    bar.innerHTML =
      '<button type="button" onclick="setDraftViewV59(false)">Опубликованные</button><button type="button" onclick="setDraftViewV59(true)">Черновики</button>';
  }
  /* CL2-UX-08: черновики — фильтр внутри вкладки «Желания», под вкладками, а не второй ряд вкладок над ними. */ const tabsV157 =
    $('activity').querySelector('.activity-tabs-v34');
  if (bar.previousElementSibling !== tabsV157) tabsV157.after(bar);
  bar.hidden = !user || (!draftViewV59 && activityMode !== 'requests');
  bar.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(draftViewV59 === !!i)));
}
const activityBaseV59 = renderActivityV34;
renderActivityV34 = function () {
  if (!user) draftViewV59 = false;
  if (draftViewV59) {
    activitySequenceV34++;
    $('activityToolsV34').replaceChildren();
    renderDraftsV59();
  } else {
    draftSequenceV59++;
    activityBaseV59();
  }
  $('activity').querySelector('.activity-tabs-v34').hidden = false;
  draftToggleV59();
  window.activityTrimV164?.();
};
function setDraftViewV59(value) {
  draftViewV59 = !!value;
  renderActivity();
}
const setActivityBaseV59 = setActivityV34;
setActivityV34 = function (value) {
  draftViewV59 = false;
  return setActivityBaseV59(value);
};
const pageBaseV59 = pageViewV50;
pageViewV50 = function (page) {
  const v = pageBaseV59(page),
    drafts = draftViewV59;
  if (page === 'activity') {
    const open = v.open;
    v.open = () => {
      draftViewV59 = drafts;
      return open();
    };
  }
  return v;
};
const accountBaseV59 = setAccountV29;
setAccountV29 = function (next) {
  if ((next?.id || null) !== (user?.id || null)) {
    draftViewV59 = false;
    draftSequenceV59++;
    accountDraftsV59.clear();
  }
  return accountBaseV59(next);
};
async function continueLocalDraftV59(kind, button) {
  if (!user || button?.disabled) return;
  const stamp = accountStampV29();
  if (button) button.disabled = true;
  try {
    const saved = readLocalDraftV52(kind, user.id);
    if (!saved) return toast('Черновик уже удалён');
    kind === 'wish' ? openRequest() : newCrowdV200();
    const binding = localDraftBindingsV52.get(kind);
    if (!binding) return;
    const restored = await restoreLocalDraftV52(binding, kind, saved);
    if (!accountCurrentV29(stamp) || !binding.form.isConnected || restored === false) return;
    binding.form.querySelector('.draft-actions-v52')?.remove();
    showWizardStepV59(binding.form, 1);
  } finally {
    if (button?.isConnected) button.disabled = false;
  }
}
function deleteDeviceDraftV59(kind) {
  if (!user) return;
  deleteLocalDraftV52(kind, user.id);
  renderActivity();
}
async function continueAccountDraftV59(id, button) {
  return workspaceBusy(button, async () => {
    const stamp = accountStampV29(),
      d = accountDraftsV59.get(id);
    if (!d) return;
    const result = await db.from('requests').select('id').eq('id', id).maybeSingle();
    if (result.error) throw result.error;
    if (!accountCurrentV29(stamp)) return;
    if (result.data) {
      toast('Желание уже опубликовано');
      return growthOpenRequest(id);
    }
    const details = {};
    for (const [key, value] of Object.entries(d.data || {}))
      if (key.startsWith('detail_')) details[key.slice(7)] = value;
    openRequest({
      title: d.data.title,
      category: d.data.category,
      city: d.data.city,
      budget: d.data.budget,
      description: d.data.description,
      details
    });
    requestEditorState.id = id;
    const form = $('modal').querySelector('form');
    socialBindDraft(form);
    for (const [name, value] of Object.entries(d.data || {})) {
      const field = form.elements.namedItem(name);
      if (!field || field.type === 'file' || ['categoryParent', 'categoryChild'].includes(name)) continue;
      if (field.type === 'checkbox') field.checked = value === true || value === 'on' || value === 'true';
      else if (typeof value === 'string' || typeof value === 'number') field.value = String(value);
    }
    refreshRequestBudget(form);
    form.dispatchEvent(new Event('input', { bubbles: true }));
    showWizardStepV59(form, 1);
  });
}
async function deleteAccountDraftV59(id, button) {
  return workspaceBusy(button, async () => {
    const stamp = accountStampV29();
    await socialRpc('draft_delete', { id });
    if (accountCurrentV29(stamp)) {
      accountDraftsV59.delete(id);
      renderActivity();
    }
  });
}

function archiveKeyV59(kind, id, actor = user?.id) {
  if (!['wish', 'crowd'].includes(kind) || !/^[a-f0-9-]{36}$/i.test(String(id))) throw Error('Некорректный черновик');
  return 'gimi_draft_archive_v59_' + actor + '_' + kind + '_' + id;
}
const localDraftBaseV59 = localDraftsV59;
localDraftsV59 = function () {
  const rows = localDraftBaseV59();
  if (!user) return rows;
  const prefix = 'gimi_draft_archive_v59_' + user.id + '_';
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key.startsWith(prefix)) continue;
      const d = JSON.parse(localStorage.getItem(key));
      if (
        d?.actor === user.id &&
        ['wish', 'crowd'].includes(d.kind) &&
        /^[a-f0-9-]{36}$/i.test(String(d.id)) &&
        d.fields &&
        !rows.some(x => x.kind === d.kind && x.id === d.id)
      )
        rows.push({ ...d, archived: true });
    }
  } catch {
    /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
  }
  return rows.sort((a, b) => (Number(b.updated) || 0) - (Number(a.updated) || 0));
};
async function archiveCurrentDraftV59(kind, nextId) {
  if (!user) return;
  const stamp = accountStampV29(),
    actor = user.id,
    saved = readLocalDraftV52(kind, actor);
  if (!saved || saved.id === nextId) return;
  const key = draftKeyV52(kind, actor),
    archiveKey = archiveKeyV59(kind, saved.id, actor);
  await (draftMediaQueuesV54.get(key) || Promise.resolve());
  let record,
    readFailed = false;
  try {
    record = await draftMediaTransactionV54('readonly', store => store.get(key));
  } catch {
    readFailed = true;
  }
  if (!accountCurrentV29(stamp)) throw Error('Аккаунт изменился');
  if (readFailed && globalThis.indexedDB && !localDraftPhotosV52.has(key))
    throw Error('Не удалось проверить сохранённые фото. Повтори попытку перед переключением черновика.');
  const files =
    record?.id === saved.id && Array.isArray(record.files) ? record.files : localDraftPhotosV52.get(key) || [];
  const docs = record?.id === saved.id ? record.docs || [] : [];
  if (files.length || docs.length) {
    await putDraftMedia153(archiveKey, saved.id, files, docs);
    localDraftPhotosV52.set(archiveKey, files);
  }
  if (!accountCurrentV29(stamp)) throw Error('Аккаунт изменился');
  localStorage.setItem(
    archiveKey,
    JSON.stringify({ ...saved, actor, kind, archived: true, photo_count: files.length })
  );
}
continueLocalDraftV59 = async function (kind, button, id = null) {
  if (!user || button?.disabled) return;
  const stamp = accountStampV29(),
    actor = user.id;
  if (button) button.disabled = true;
  try {
    id ||= button?.closest('.draft-card-v59')?.dataset.deviceIdV59;
    const saved = localDraftsV59().find(d => d.kind === kind && (!id || d.id === id));
    if (!saved) return toast('Черновик уже удалён');
    await archiveCurrentDraftV59(kind, saved.id);
    let files;
    if (saved.archived) {
      const key = archiveKeyV59(kind, saved.id, actor);
      let record;
      try {
        record = await draftMediaTransactionV54('readonly', store => store.get(key));
      } catch (e) {
        gimmiCore.report('silent_1', 'journey-v59', e);
      }
      files = record?.id === saved.id ? record.files : localDraftPhotosV52.get(key);
      if (saved.photo_count > 0 && !files?.length)
        throw Error('Фото черновика пока не удалось восстановить. Повтори попытку.');
    }
    if (!accountCurrentV29(stamp)) return;
    kind === 'wish' ? openRequest() : newCrowdV200();
    const binding = localDraftBindingsV52.get(kind);
    if (!binding) return;
    if (Array.isArray(files)) localDraftPhotosV52.set(draftKeyV52(kind, actor), files);
    const restored = await restoreLocalDraftV52(binding, kind, saved);
    if (!accountCurrentV29(stamp) || !binding.form.isConnected || restored === false) return;
    binding.form.querySelector('.draft-actions-v52')?.remove();
    binding.status.textContent =
      'Черновик восстановлен. Фотографий: ' +
      (kind === 'wish' ? requestEditorState.files.length : crowdDraftV43.photos.length) +
      '. Проверь его перед публикацией.';
    showWizardStepV59(binding.form, 1);
  } catch (e) {
    if (accountCurrentV29(stamp)) toast(e.message || 'Не удалось восстановить черновик');
  } finally {
    if (button?.isConnected) button.disabled = false;
  }
};
function removeArchiveV59(kind, id, actor) {
  const key = archiveKeyV59(kind, id, actor);
  localStorage.removeItem(key);
  localDraftPhotosV52.delete(key);
  void queueDraftMediaV54(key, () => draftMediaTransactionV54('readwrite', store => store.delete(key))).catch(() => {});
}
const deleteLocalBaseV59 = deleteLocalDraftV52;
deleteLocalDraftV52 = function (kind, actor) {
  const saved = readLocalDraftV52(kind, actor),
    binding = localDraftBindingsV52.get(kind),
    id = binding?.form.isConnected ? binding.state.id || binding.state.token : saved?.id;
  deleteLocalBaseV59(kind, actor);
  if (id)
    try {
      removeArchiveV59(kind, id, actor);
    } catch (e) {
      gimmiCore.report('silent_2', 'journey-v59', e);
    }
};
const deleteDeviceBaseV59 = deleteDeviceDraftV59;
deleteDeviceDraftV59 = function (kind, id = null) {
  if (!user) return;
  if (id && typeof id === 'object') id = id.closest('.draft-card-v59')?.dataset.deviceIdV59;
  const current = readLocalDraftV52(kind, user.id);
  if (id && id !== current?.id) {
    try {
      removeArchiveV59(kind, id, user.id);
      renderActivity();
    } catch {
      toast('Не удалось удалить черновик');
    }
    return;
  }
  return deleteDeviceBaseV59(kind);
};

const draftCardBaseV59 = draftCardV59;
draftCardV59 = function (d, remote = false) {
  return draftCardBaseV59(d, remote)
    .replace('class="card draft-card-v59"', 'class="card draft-card-v59" data-device-id-v59="' + esc(d.id || '') + '"')
    .replace("deleteDeviceDraftV59('" + d.kind + "')", "deleteDeviceDraftV59('" + d.kind + "',this)");
};
const accountContinueBaseV59 = continueAccountDraftV59;
continueAccountDraftV59 = async function (id, button) {
  if (button.disabled || button.dataset.archiveOpeningV59) return;
  const stamp = accountStampV29();
  button.dataset.archiveOpeningV59 = 'true';
  button.disabled = true;
  try {
    await archiveCurrentDraftV59('wish', id);
    if (!accountCurrentV29(stamp)) return;
    button.disabled = false;
    return await accountContinueBaseV59(id, button);
  } catch (e) {
    if (accountCurrentV29(stamp)) toast(e.message || 'Не удалось сохранить текущий черновик');
  } finally {
    delete button.dataset.archiveOpeningV59;
    if (button.isConnected) button.disabled = false;
  }
};
