function trustContactMarkup(id) {
  return id && id !== user?.id && user
    ? `<button class="btn gray" data-contact-user="${id}" data-on-click="toggleContactBlock('${id}',this)">${workspaceBlocks.has(id) ? 'Разблокировать пользователя' : 'Заблокировать пользователя'}</button>`
    : '';
}
async function toggleContactBlock(id, button) {
  if (!requireAuth()) return;
  return workspaceBusy(button, async actor => {
    const blocked = !workspaceBlocks.has(id);
    if (
      blocked &&
      !confirm(
        'Заблокировать пользователя? Новые сообщения и предложения между вами будут запрещены. История сохранится, а идущую сделку можно будет завершить или отменить.'
      )
    )
      return;
    await workspaceRpc('block_set', { user_id: id, blocked });
    if (user?.id !== actor) return;
    blocked ? workspaceBlocks.add(id) : workspaceBlocks.delete(id);
    for (const b of document.querySelectorAll('[data-contact-user]'))
      if (b.dataset.contactUser === id)
        b.textContent = blocked ? 'Разблокировать пользователя' : 'Заблокировать пользователя';
    toast(blocked ? 'Пользователь заблокирован' : 'Блокировка снята');
    renderHomeFeed();
    renderCatalog();
    if ($('blockedUsersV25')) openBlockedUsers();
    if (blocked) void gimmiCore.hooks.run('user:blocked', { id });
    document.dispatchEvent(new Event('gimmi:states')); // строки предложений: пометка появилась или снята
  });
}
async function openBlockedUsers() {
  if (!requireAuth()) return;
  const actor = user.id;
  modal({ title: 'Чёрный список', body: '<section id="blockedUsersV25" data-workspace-private>Загрузка…</section>' });
  const host = $('blockedUsersV25');
  try {
    const rows = await workspaceRpc('block_list');
    if (user?.id !== actor || !host.isConnected) return;
    workspaceBlocks = new Set(rows.map(x => x.user_id));
    host.innerHTML = rows.length
      ? rows
          .map(
            x =>
              `<article class="card"><b>${esc(x.name)}</b><button class="btn ghost block" data-on-click="toggleContactBlock('${x.user_id}',this)">Разблокировать</button></article>`
          )
          .join('')
      : '<p class="empty">Заблокированных пользователей нет</p>';
  } catch (e) {
    if (user?.id === actor && host.isConnected) host.textContent = workspaceError(e);
  }
}
async function loadTrustExtras(id, host) {
  const actor = user?.id || null;
  try {
    const data = await workspaceRpc('trust', { seller_id: id });
    if ((user?.id || null) !== actor || !host?.isConnected) return;
    host.innerHTML = `<p class="small muted">На сайте с ${esc(new Date(data.registered_at).toLocaleDateString('ru-RU', { month: '2-digit', year: 'numeric' }))}</p><span class="chip ${data.phone_verified ? 'green' : ''}">${data.phone_verified ? '✓ Телефон подтверждён' : 'Телефон не подтверждён'}</span><p class="small muted">Отзывы привязаны к завершённым сделкам. Номер телефона не публикуется.</p>${trustContactMarkup(id)}`;
  } catch (e) {
    if (host?.isConnected && (user?.id || null) === actor)
      host.textContent = 'Дополнительные сведения временно недоступны';
  }
}
function suspiciousMessage(text) {
  return (
    /(?:https?:\/\/|www\.|t\.me\/|bit\.ly\/|tinyurl\.|clck\.ru\/|xn--|\b(?:\d{1,3}\.){3}\d{1,3}\b)/i.test(text) ||
    /(?:код.{0,20}(?:смс|sms)|(?:смс|sms).{0,20}код|cvv|cvc|предоплат.{0,30}ссылк)/i.test(text)
  );
}
function updateLinkWarning(input) {
  const host = input.form?.querySelector('[data-link-warning]');
  if (host) host.hidden = !suspiciousMessage(input.value);
}
function approveMessageText(text) {
  return (
    !suspiciousMessage(text) ||
    confirm(
      'В сообщении есть ссылка или запрос платёжных данных. Проверь адрес; не сообщай коды из SMS и данные карты. Всё равно отправить?'
    )
  );
}
function linkWarningMarkup() {
  return '<p data-link-warning class="notice small" hidden>Проверь ссылку. Не переводи деньги по незнакомым адресам и не сообщай коды из SMS.</p>';
}
async function phoneProviderAvailable() {
  const c = window.HOCHU_CONFIG;
  const response = await fetch(c.supabaseUrl + '/auth/v1/settings', { headers: { apikey: c.supabaseKey } });
  if (!response.ok) throw Error('Не удалось проверить доступность SMS');
  const settings = await response.json();
  return settings.external?.phone === true;
}
async function openPhoneVerification() {
  if (!requireAuth()) return;
  const actor = user.id;
  modal({
    title: 'Подтверждение телефона',
    body: '<section id="phoneVerifyV25" data-workspace-private>Проверяем доступность SMS…</section>'
  });
  const host = $('phoneVerifyV25');
  try {
    const available = await phoneProviderAvailable();
    if (user?.id !== actor || !host.isConnected) return;
    if (!available) {
      host.innerHTML =
        '<p class="notice">Подтвердить телефон пока нельзя: коды по SMS ещё не отправляются. Когда они заработают, кнопка появится здесь.</p>';
      return;
    }
    host.innerHTML =
      '<form id="phoneSendFormV25"><label class="fieldlabel">Телефон в международном формате</label><input class="field" type="tel" name="phone" placeholder="+79991234567" autocomplete="tel" required><p class="small muted">Телефон не показывается в публичном профиле.</p>' +
      gimmiCore.pdNote() +
      '<p role="alert" class="qa-error"></p><button class="btn block" type="submit">Получить SMS-код</button></form>';
    $('phoneSendFormV25').addEventListener('submit', e =>
      workspaceAction(e, async (owner, form) => {
        const phone = String(new FormData(form).get('phone')).replace(/[\s()-]/g, '');
        if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw Error('Введи телефон в формате +79991234567');
        const { error } = await db.auth.updateUser({ phone });
        if (error) throw error;
        if (user?.id !== owner || !form.isConnected) return;
        host.innerHTML = `<form id="phoneCodeFormV25"><label class="fieldlabel">Код из SMS</label><input class="field" name="token" inputmode="numeric" autocomplete="one-time-code" minlength="4" maxlength="10" required><p role="alert" class="qa-error"></p><button class="btn block" type="submit">Подтвердить телефон</button><button type="button" class="btn ghost block" data-on-click="openPhoneVerification()">Другой номер / повторить отправку</button></form>`;
        $('phoneCodeFormV25').addEventListener('submit', event =>
          workspaceAction(event, async (viewer, codeForm) => {
            const token = String(new FormData(codeForm).get('token')).trim();
            const { error } = await db.auth.verifyOtp({ phone, token, type: 'phone_change' });
            if (error) throw error;
            if (user?.id !== viewer || !codeForm.isConnected) return;
            const { data, error: checkError } = await db.auth.getUser();
            if (checkError) throw checkError;
            if (!data.user?.phone_confirmed_at) throw Error('Сервер ещё не подтвердил номер');
            host.innerHTML = '<p class="notice">✓ Телефон подтверждён</p>';
            toast('Телефон подтверждён');
          })
        );
      })
    );
  } catch (e) {
    if (user?.id === actor && host.isConnected) host.textContent = workspaceError(e);
  }
}
