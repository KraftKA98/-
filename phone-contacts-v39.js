async function phoneRpcV39(action, data = {}) {
  const { data: result, error } = await db.rpc('hochu_phone_v39', { p_action: action, p_data: data });
  if (error) throw error;
  return result;
}
function phoneButtonV39(kind, id) {
  return `<section class="phone-contact-v39"><button type="button" class="btn ghost" onclick="showPhoneContactV39('${kind}','${id}',this)">${uiIcon('phone')}Позвонить по номеру</button><div id="phoneContactV39" data-workspace-private hidden aria-live="polite"></div></section>`;
}
async function showPhoneContactV39(kind, id, button) {
  if (!requireAuth() || button.disabled) return;
  const host = $('phoneContactV39'),
    stamp = accountStampV29();
  if (!host) return;
  button.disabled = true;
  host.hidden = false;
  host.textContent = 'Проверяем доступность номера…';
  try {
    const data = await phoneRpcV39('contact', { kind, context_id: id });
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    if (data.status === 'available' && /^\+[1-9]\d{7,14}$/.test(data.phone)) {
      host.innerHTML = `<a class="btn" href="tel:${data.phone}">Позвонить ${esc(data.phone)}</a><p class="small muted">Обычный звонок через оператора. Стоимость зависит от твоего тарифа. Контактный номер указан пользователем.</p>`;
    } else
      host.textContent =
        data.status === 'need_reply'
          ? 'Номер откроется, когда собеседник ответит тебе в этом чате. Так мы защищаем от сбора номеров.'
          : data.status === 'hidden'
            ? 'Собеседник скрыл номер телефона. Можно написать ему или позвонить через интернет.'
            : 'Собеседник пока не указал контактный номер. Можно написать ему или позвонить через интернет.';
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected) host.textContent = workspaceError(e);
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}
async function openPhoneSettingsV39() {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  try {
    const settings = await phoneRpcV39('settings');
    if (!accountCurrentV29(stamp)) return;
    modal({
      title: '☎ Телефон и видимость номера',
      body: `<form onsubmit="savePhoneSettingsV39(event)"><label class="fieldset"><span>Контактный номер телефона</span><input class="field" type="tel" name="phone" maxlength="40" autocomplete="tel" placeholder="+79991234567" value="${esc(settings.phone || '')}"></label><label class="fieldset"><span><input type="checkbox" name="hidden" ${settings.hidden ? 'checked' : ''}> Скрыть номер телефона от покупателей и других собеседников</span><small class="muted">Если номер не скрыт, его видят только те, с кем у тебя есть предложение или переписка, где собеседник уже ответил.</small></label><p class="small muted">Если снять галочку, участники твоих переписок смогут увидеть номер и позвонить. Номер для входа в аккаунт не меняется; подтверждение по SMS выполняется отдельно. Уже сообщённый номер нельзя удалить у собеседника.</p><p class="small muted" data-crm-note-v157>Продавец может сохранить твоё имя и номер в своей учётной системе (CRM). <a href="./terms.html" target="_blank" rel="noopener">Подробнее — Соглашение, п. 9.8.1</a></p>${gimmiCore.pdNote()}<p role="alert" class="small"></p><button class="btn block" type="submit">Сохранить</button></form>`
    });
  } catch (e) {
    if (accountCurrentV29(stamp)) toast(workspaceError(e));
  }
}
async function savePhoneSettingsV39(event) {
  event.preventDefault();
  const form = event.currentTarget,
    button = form.querySelector('[type=submit]'),
    stamp = accountStampV29();
  if (button.disabled) return;
  button.disabled = true;
  try {
    await phoneRpcV39('save', { phone: form.elements.phone.value, hidden: form.elements.hidden.checked });
    if (accountCurrentV29(stamp) && form.isConnected) {
      closeModal();
      toast('Контактный номер и видимость сохранены');
    }
  } catch (e) {
    if (accountCurrentV29(stamp) && form.isConnected)
      form.querySelector('[role=alert]').textContent = workspaceError(e);
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}
