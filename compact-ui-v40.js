const sectionsV40 = [
  ['home', '⌂', 'Главная'],
  ['catalog', '▦', 'Каталог'],
  ['social', '◎', 'Лента и сообщества'],
  ['crowd', '👥', 'Совместные покупки'],
  ['activity', '♡', 'Мои дела'],
  ['inbox', '☰', 'Чаты'],
  ['profile', '◉', 'Профиль']
];
function openSectionsV40() {
  modal({
    title: 'Все разделы',
    body: `<div class="sections-grid-v40">${sectionsV40.map(([id, icon, label]) => `<button class="btn ${mode === id ? '' : 'ghost'}" ${mode === id ? 'aria-current="page"' : ''} onclick="closeModal();navigate('${id}')"><span aria-hidden="true">${icon}</span> ${label}</button>`).join('')}</div>`
  });
}
function callButtonV38(kind, id) {
  return `<button type="button" class="call-button-v38" aria-label="Позвонить" aria-expanded="false" title="Выбрать способ звонка" onclick="toggleCallChoiceV40('${kind}','${id}',this)">☎</button>`;
}
function phoneButtonV39(kind, id) {
  return `<section id="callChoiceV40" class="call-choice-v40 phone-contact-v39" hidden><div class="call-choice-actions-v40"><button type="button" class="btn ghost" onclick="startChosenCallV40('${kind}','${id}')">Позвонить через интернет</button><button type="button" class="btn ghost" onclick="showPhoneContactV39('${kind}','${id}',this)">Позвонить по номеру</button></div><div id="phoneContactV39" data-workspace-private hidden aria-live="polite"></div></section>`;
}
function toggleCallChoiceV40(kind, id, button) {
  const panel = $('callChoiceV40');
  if (!panel) return;
  panel.hidden = !panel.hidden;
  const contact = $('phoneContactV39');
  if (contact) {
    contact.innerHTML = '';
    contact.hidden = true;
  }
  button.setAttribute('aria-expanded', String(!panel.hidden));
}
function startChosenCallV40(kind, id) {
  $('callChoiceV40').hidden = true;
  document.querySelector('.call-button-v38')?.setAttribute('aria-expanded', 'false');
  return startCallV38(kind, id);
}
function callToolsV38(kind, id) {
  return `<button type="button" class="btn ghost block" onclick="openCallHistoryV38('${kind}','${id}')">${uiIcon('phone')}История звонков</button><button type="button" class="btn ghost block" onclick="openCommunicationV40()">Связь и приватность</button>`;
}
function openCommunicationV40() {
  if (!requireAuth()) return;
  modal({
    title: 'Связь и приватность',
    body: `<section data-workspace-private><section id="communicationPhoneV40" class="communication-section-v40"></section><section id="communicationCallsV40" class="communication-section-v40"></section><section class="communication-section-v40"><h3>Подтверждение телефона</h3><p class="small muted">Проверка номера аккаунта по SMS выполняется отдельно от контактного номера. Доступность зависит от подключения SMS-сервиса.</p><button class="btn ghost block" onclick="openPhoneVerification()">Подтверждение телефона</button></section></section>`
  });
  loadCommunicationV40('phone');
  loadCommunicationV40('calls');
}
async function loadCommunicationV40(section) {
  const host = $(section === 'phone' ? 'communicationPhoneV40' : 'communicationCallsV40'),
    stamp = accountStampV29();
  if (!host) return;
  host.innerHTML = '<p class="loader">Загружаем настройки…</p>';
  try {
    const p = section === 'phone' ? await phoneRpcV39('settings') : await callRpcV38('preferences');
    if (!host.isConnected || !accountCurrentV29(stamp)) return;
    if (section === 'phone')
      host.innerHTML = `<h3>Мой контактный номер</h3><form data-autosave-v164 onsubmit="saveCommunicationV40(event,'phone')"><label class="fieldset"><span>Телефон для обычных звонков</span><input class="field" type="tel" name="phone" maxlength="40" autocomplete="tel" placeholder="+79991234567" value="${esc(p.phone || '')}"></label><label class="fieldset"><span><input type="checkbox" name="hidden" ${p.hidden !== false ? 'checked' : ''}> Скрыть номер телефона от покупателей и других собеседников</span></label><p class="small muted">Если разрешить показ, номер увидят участники твоих переписок. Номер для входа не меняется. Ранее сообщённый номер нельзя удалить у собеседника.</p><p role="status" class="small" data-save-status></p><button class="btn block" type="submit">Сохранить номер</button></form>`;
    else
      host.innerHTML = `<h3>Интернет-звонки</h3><form data-autosave-v164 onsubmit="saveCommunicationV40(event,'calls')"><label class="fieldset"><span><input type="checkbox" name="incoming" ${p.incoming !== false ? 'checked' : ''}> Разрешить входящие аудиозвонки</span></label><p class="small muted">Для входящего звонка сайт должен быть открыт. При заблокированном экране вызов может не поступить. Заблокированные пользователи звонить не смогут.</p><p role="status" class="small" data-save-status></p><button hidden type="submit">Сохранить</button></form>`;
  } catch (e) {
    if (host.isConnected && accountCurrentV29(stamp))
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p><button class="btn ghost" onclick="loadCommunicationV40('${section}')">Повторить загрузку</button>`;
  }
}
async function saveCommunicationV40(event, section) {
  event.preventDefault();
  const form = event.currentTarget,
    button = form.querySelector('[type=submit]'),
    status = form.querySelector('[data-save-status]'),
    stamp = accountStampV29();
  if (button.disabled) return;
  button.disabled = true;
  status.textContent = 'Сохраняем…';
  try {
    if (section === 'phone') {
      const p = await phoneRpcV39('save', { phone: form.elements.phone.value, hidden: form.elements.hidden.checked });
      if (!accountCurrentV29(stamp) || !form.isConnected) return;
      form.elements.phone.value = p.phone || '';
      form.elements.hidden.checked = p.hidden !== false;
    } else await callRpcV38('preferences', { incoming: form.elements.incoming.checked });
    if (accountCurrentV29(stamp) && form.isConnected) status.textContent = 'Сохранено';
  } catch (e) {
    if (accountCurrentV29(stamp) && form.isConnected) status.textContent = workspaceError(e);
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

/* 164.3.1 (аудит, п. 080): галочки приватности сохраняются сразу; кнопка остаётся только у номера телефона. */
document.addEventListener('change', e => {
  const f = e.target?.type === 'checkbox' && e.target.closest('form[data-autosave-v164]');
  if (f) f.requestSubmit();
});
