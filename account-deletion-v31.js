let deletionPollV31 = null,
  deletionReceiptV31 = null;
const deletionStagesV31 = {
  prepare: 'Составляем список связанных данных',
  files: 'Удаляем файлы',
  data: 'Удаляем связанные данные',
  auth: 'Удаляем учётную запись',
  done: 'Аккаунт удалён'
};
function openAccountDeletionV31() {
  if (!requireAuth()) return;
  modal({
    title: '🗑️ Удаление аккаунта',
    body: `<p class="notice">Удаление необратимо. Будут удалены аккаунт, профиль, желания, отклики, публикации, файлы и связанные с аккаунтом сделки, переписки и групповые покупки. Другие участники также потеряют связанную историю: у второй стороны незаконченной сделки останутся только название, сумма и дата — без твоего имени. Независимые данные других аккаунтов сохранятся.</p><p class="small muted">Процесс продолжится на сервере, даже если ты закроешь сайт. При большом количестве файлов это может занять несколько минут. Отменить подтверждённое удаление нельзя.</p><form data-on-submit="submitAccountDeletionV31(event)">${growthField('Текущий пароль', 'password', 'password', 'required autocomplete="current-password" maxlength="256"')}${growthField('Введи слово УДАЛИТЬ', 'confirmation', 'text', 'required autocomplete="off" pattern="УДАЛИТЬ"')}<label class="growth-check"><input type="checkbox" name="understood" required> Понимаю последствия и хочу навсегда удалить аккаунт и связанные данные</label>${growthAlert()}<button class="btn warn block" type="submit">Удалить аккаунт навсегда</button></form><button class="btn ghost block" data-on-click="closeModal()">Отмена</button>`
  });
}
async function deletionInvokeV31(body) {
  const { data, error } = await db.functions.invoke('hochu-delete-account-v31', { body });
  if (error) {
    let text = 'Не удалось выполнить запрос. Проверь соединение и попробуй позже.';
    try {
      const detail = await error.context?.json();
      if (detail?.error) text = detail.error;
    } catch {
      /* ignore: в ответе нет текста ошибки — показываем общий текст */
    }
    throw Error(text);
  }
  return data;
}
async function submitAccountDeletionV31(e) {
  e.preventDefault();
  const form = e.currentTarget,
    button = form.querySelector('[type=submit]'),
    stamp = accountStampV29(),
    actor = user?.id;
  if (!actor || button.disabled) return;
  const f = new FormData(form);
  if (f.get('confirmation') !== 'УДАЛИТЬ' || f.get('understood') !== 'on') return;
  button.disabled = true;
  try {
    const result = await deletionInvokeV31({ op: 'begin', password: f.get('password'), confirmation: 'УДАЛИТЬ' });
    if (!accountCurrentV29(stamp) || !form.isConnected) return;
    if (!result?.accepted || !/^[a-f\d-]{36}$/i.test(result.id || '') || !/^[a-f\d]{64}$/.test(result.token || ''))
      throw Error('Не удалось получить подтверждение начала удаления.');
    deletionReceiptV31 = { id: result.id, token: result.token };
    void gimmiCore.drafts.forgetAccount(actor);
    try {
      localStorage.setItem('hochu_deletion_receipt_v31', JSON.stringify(deletionReceiptV31));
    } catch {
      /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
    }
    setAccountV29(null);
    try {
      await db.auth.signOut({ scope: 'local' });
    } catch (e) {
      gimmiCore.report('silent_1', 'account-deletion-v31', e);
    }
    openDeletionProgressV31();
  } catch (err) {
    if (form.isConnected && accountCurrentV29(stamp)) form.querySelector('[role=alert]').textContent = err.message;
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}
function deletionLandingV31() {
  if (!deletionReceiptV31)
    try {
      deletionReceiptV31 = JSON.parse(localStorage.getItem('hochu_deletion_receipt_v31') || 'null');
    } catch {
      /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
    }
  if (!deletionReceiptV31) return false;
  openDeletionProgressV31();
  return true;
}
function openDeletionProgressV31() {
  if (!deletionReceiptV31) return;
  clearTimeout(deletionPollV31);
  modal({
    title: '🗑️ Удаление аккаунта',
    body: '<section id="deletionProgressV31"><p class="notice">Удаление начато. Проверяем состояние…</p><p class="small muted">Можно закрыть сайт — сервер продолжит обработку. При следующем открытии этой вкладки состояние проверится снова.</p></section>'
  });
  pollDeletionV31($('deletionProgressV31'));
}
async function pollDeletionV31(host) {
  if (!host?.isConnected || !deletionReceiptV31) return;
  const receipt = { ...deletionReceiptV31 };
  try {
    const state = await deletionInvokeV31({ op: 'status', ...receipt });
    if (!host.isConnected) return;
    if (state?.finished) {
      clearTimeout(deletionPollV31);
      deletionReceiptV31 = null;
      try {
        localStorage.removeItem('hochu_deletion_receipt_v31');
      } catch {
        /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
      }
      host.innerHTML =
        '<p class="notice">Аккаунт и связанные данные удалены. Вернуть их через вход или восстановление пароля нельзя.</p><button class="btn block" data-on-click="closeModal();navigate(\'home\')">На главную</button>';
      return;
    }
    host.innerHTML =
      '<p class="notice">' +
      esc(state?.delayed ? 'Удаление задерживается, мы уже разбираемся.' : deletionStagesV31[state?.stage] || 'Удаление выполняется') +
      '</p>' +
      /* Новый аудит, п. 537: заявка ждёт больше часа — говорим об этом и даём адрес поддержки (человек уже вышел из аккаунта). */
      (state?.delayed ? '<p class="small">Нужна помощь — напиши в поддержку: <a href="mailto:гими@гими.рф">гими@гими.рф</a></p>' : '') +
      '<p class="small muted">Фоновая обработка продолжится после закрытия сайта. Большой объём данных может потребовать нескольких запусков.</p>';
  } catch {
    if (!host.isConnected) return;
    host.innerHTML =
      '<p class="notice">Не удалось проверить состояние. Это не означает, что удаление остановилось. Проверка повторится автоматически.</p>';
  }
  deletionPollV31 = setTimeout(() => pollDeletionV31(host), 5000);
}
