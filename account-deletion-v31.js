/* Файл по требованию (deletion-entry-v164.js). */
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
    let text = '';
    try {
      const detail = await error.context?.json();
      if (detail?.error) text = detail.error;
    } catch {
      /* ignore: в ответе нет текста ошибки — показываем общий текст */
    }
    const failure = Error(text || 'Не удалось выполнить запрос. Проверь соединение и попробуй позже.');
    /* Ответа с понятным отказом нет: связь оборвалась или функция не успела — что сделал сервер, неизвестно (п. 819). */
    failure.lost = !text || /Попробуй позже\.$/.test(text);
    throw failure;
  }
  return data;
}
/* Аудит 119, п. 819: ответ на заявку потерялся — сначала узнаём у сервера, что с аккаунтом, и только потом говорим человеку. */
window.gimmiDeletion = (() => {
  /* active — работает (или ограничен модератором); deleting — удаляется; ended — сеанс закрыт; '' — ответа нет. */
  async function state() {
    try {
      const { data, error } = await db.rpc('gimmi_account_state');
      if (error) return error.hint === 'session_ended' || error.code === 'PGRST301' ? 'ended' : '';
      return data?.deleting ? 'deleting' : data ? 'active' : '';
    } catch {
      return ''; /* ignore: нет связи — спросим ещё раз */
    }
  }
  async function send(body) {
    const result = await deletionInvokeV31(body);
    if (!result?.accepted || !/^[a-f\d-]{36}$/i.test(result.id || '') || !/^[a-f\d]{64}$/.test(result.token || ''))
      throw Error('Не удалось получить подтверждение начала удаления.');
    return { id: result.id, token: result.token };
  }
  /* Возвращает квитанцию или, если получить её не удалось, { sure: true } — удаление идёт; { sure: false } — сервер закрыл вход, похоже на удаление.
     Заявка уже есть — тот же запрос вернёт её квитанцию, второй заявки не будет. */
  async function begin(body, form) {
    try {
      return await send(body);
    } catch (error) {
      if (!error.lost) throw error;
    }
    form.querySelector('[role=alert]').textContent = 'Связь оборвалась. Удаление могло уже начаться. Проверяем…';
    for (let turn = 0, calm = 0, sure = 0; turn < 40 && form.isConnected; turn++) {
      const now = await state();
      if (now === 'ended') return { sure: false };
      if (now === 'deleting')
        try {
          return await send(body);
        } catch (error) {
          if (!error.lost || ++sure > 1) return { sure: true }; /* удаление точно идёт, хватит и окна без хода */
        }
      /* Запрос мог ещё идти: «не началось» говорим после второй проверки подряд. */
      calm = now === 'active' ? calm + 1 : 0;
      if (calm > 1) throw Error('Удаление не началось: сервер не получил запрос. Проверь связь и нажми ещё раз.');
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
    throw Error('Связи нет. Удаление могло уже начаться — открой сайт позже: если аккаунт удаляется, мы это покажем.');
  }
  /* Удаление идёт: выходим из аккаунта на этом устройстве и показываем ход. */
  async function leave(receipt, actor) {
    void gimmiCore.drafts.forgetAccount(actor);
    gimmiCore.hooks.run('account:forget-private-views', {actor});
    if (receipt.token) {
      deletionReceiptV31 = receipt;
      try {
        localStorage.setItem('hochu_deletion_receipt_v31', JSON.stringify(receipt));
      } catch {
        /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
      }
    }
    setAccountV29(null);
    // При обычном выходе сохраняем избранное и контекст; при удалении очищаем ключи этого аккаунта.
    try { localStorage.removeItem('hochu_favorites_' + actor); } catch (e) { gimmiCore.report('local_storage', 'account-deletion-v31', e); }
    try {
      sessionStorage.removeItem('gimi_context_v57_' + actor);
      sessionStorage.removeItem('gimi_upload_v127:' + actor);
      if (sessionStorage.getItem('gimmi-consent-later-v157') === actor) sessionStorage.removeItem('gimmi-consent-later-v157');
    } catch (e) { gimmiCore.report('local_storage', 'account-deletion-v31', e); }
    /* Окно — до выхода: человек видит объяснение сразу, а не после ответа сервера. */
    if (!receipt.token) notice(receipt.sure);
    try {
      await db.auth.signOut({ scope: 'local' });
    } catch (e) {
      gimmiCore.report('silent_1', 'account-deletion-v31', e);
    }
    if (receipt.token) openDeletionProgressV31();
  }
  function notice(sure) {
    const text = sure
      ? 'Удаление аккаунта уже идёт, отменить его нельзя. Мы вышли из аккаунта на этом устройстве.'
      : 'Похоже, удаление уже идёт: сервер закрыл вход в аккаунт. Если через час получится войти с прежним паролем, удаление не началось — повтори его.';
    modal({
      title: 'Аккаунт удаляется',
      body: `<section data-deletion-notice-v164><p class="notice">${text}</p>
<p class="small muted">Обычно это занимает несколько минут, при большом числе файлов — дольше. Сервер закончит сам, даже если ты закроешь сайт.
Вопросы — <a class="mini-link" href="mailto:гими@гими.рф">гими@гими.рф</a>.</p>
<button type="button" class="btn block" data-main-action-v51 data-action="deletion-home">На главную</button></section>`
    });
  }
  /* Открыли сайт, а аккаунт удаляется: заявку оставили на другом устройстве или ответ потерялся. */
  async function check() {
    const actor = user?.id,
      stamp = accountStampV29();
    if (!actor || (await state()) !== 'deleting' || !accountCurrentV29(stamp)) return;
    clearLoadFailureV601();
    await leave({ sure: true }, actor);
    void refreshAll();
  }
  gimmiCore.actions.on('deletion-home', () => {
    closeModal();
    navigate('home');
  });
  return { begin, leave, check };
})();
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
    const receipt = await gimmiDeletion.begin({ op: 'begin', password: f.get('password'), confirmation: 'УДАЛИТЬ' }, form);
    if (!accountCurrentV29(stamp)) return;
    await gimmiDeletion.leave(receipt, actor);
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
      (state?.delayed ? '<p class="small">Поддержка: <a class="mini-link" href="mailto:гими@гими.рф">гими@гими.рф</a></p>' : '') +
      '<p class="small muted">Фоновая обработка продолжится после закрытия сайта. Большой объём данных может потребовать нескольких запусков.</p>';
  } catch {
    if (!host.isConnected) return;
    host.innerHTML =
      '<p class="notice">Не удалось проверить состояние. Это не означает, что удаление остановилось. Проверка повторится автоматически.</p>';
  }
  deletionPollV31 = setTimeout(() => pollDeletionV31(host), 5000);
}
