const sectionsV40 = [
  // Аудит 116, п. 693: второе — имя значка из набора, те же рисунки, что в нижнем меню.
  ['home', 'home', 'Главная'],
  ['catalog', 'grid', 'Каталог'],
  ['social', 'people', 'Лента и сообщества'],
  ['crowd', 'bag', 'Совместные покупки'],
  ['activity', 'heart', 'Мои дела'],
  ['inbox', 'chat', 'Чаты'],
  ['profile', 'user', 'Профиль']
];
function openSectionsV40() {
  modal({
    title: 'Все разделы',
    body: `<div class="sections-grid-v40">${sectionsV40.map(([id, icon, label]) => `<button class="btn ${mode === id ? '' : 'ghost'}" ${mode === id ? 'aria-current="page"' : ''} data-icon="${icon}" data-on-click="closeModal();navigate('${id}')">${label}</button>`).join('')}</div>`
  });
}
async function phoneRpcV39(action, data = {}) {
  const { data: result, error } = await db.rpc('hochu_phone_v39', { p_action: action, p_data: data });
  if (error) throw error;
  return result;
}
function callToolsV38(kind, id) {
  return `<button type="button" class="btn ghost block" data-action="call-history" data-kind="${kind}" data-id="${id}">${uiIcon('phone')}История звонков</button><button type="button" class="btn ghost block" data-on-click="openCommunicationV40()">Связь и приватность</button>`;
}
function openCommunicationV40() {
  if (!requireAuth()) return;
  modal({
    title: 'Связь и приватность',
    body: `<section data-workspace-private><section id="communicationPhoneV40" class="communication-section-v40"></section><section id="communicationCallsV40" class="communication-section-v40"></section><section class="communication-section-v40"><h3>Подтверждение телефона</h3><p class="small muted">Проверка номера аккаунта по SMS выполняется отдельно от контактного номера. Доступность зависит от подключения SMS-сервиса.</p><button class="btn ghost block" data-on-click="openPhoneVerification()">Подтверждение телефона</button></section></section>`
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
    const p = section === 'phone' ? await phoneRpcV39('settings') : await gimmiCallsEntry.rpc('preferences');
    if (!host.isConnected || !accountCurrentV29(stamp)) return;
    if (section === 'phone')
      host.innerHTML = `<h3>Мой контактный номер</h3><form data-autosave-v164 data-on-submit="saveCommunicationV40(event,'phone')"><label class="fieldset"><span>Телефон для обычных звонков</span><input class="field" type="tel" name="phone" maxlength="40" autocomplete="tel" placeholder="+79991234567" value="${esc(p.phone || '')}"></label><label class="fieldset"><span><input type="checkbox" name="hidden" ${p.hidden !== false ? 'checked' : ''}> Скрыть номер телефона от покупателей и других собеседников</span></label><p class="small muted">Если разрешить показ, номер увидят участники твоих переписок. Номер для входа не меняется. Ранее сообщённый номер нельзя удалить у собеседника.</p><p class="small muted" data-crm-note-v157>Продавец может сохранить твоё имя и номер в своей учётной системе (CRM). <a href="./terms.html" target="_blank" rel="noopener">Подробнее — Соглашение, п. 9.8.1</a></p>${gimmiCore.pdNote()}<p role="status" class="small" data-save-status></p><button class="btn block" type="submit">Сохранить номер</button></form>`;
    else
      host.innerHTML = `<h3>Интернет-звонки</h3><form data-autosave-v164 data-on-submit="saveCommunicationV40(event,'calls')"><label class="fieldset"><span><input type="checkbox" name="incoming" ${p.incoming !== false ? 'checked' : ''}> Разрешить входящие аудиозвонки</span></label><p class="small muted">Пока сайт открыт, вызов появится поверх страницы. Если он закрыт, придёт уведомление на устройство — когда уведомления включены и сейчас не тихие часы. Заблокированные пользователи звонить не смогут.</p><p role="status" class="small" data-save-status></p><button hidden type="submit">Сохранить</button></form>`;
  } catch (e) {
    if (host.isConnected && accountCurrentV29(stamp))
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p><button class="btn ghost" data-on-click="loadCommunicationV40('${section}')">Повторить загрузку</button>`;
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
    } else await gimmiCallsEntry.rpc('preferences', { incoming: form.elements.incoming.checked });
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
