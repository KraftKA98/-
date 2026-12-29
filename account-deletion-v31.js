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
/* Аудит 119, п. 819: что с аккаунтом на самом деле. active — работает; deleting — заявка принята; ended — сеанс уже закрыт;
   '' — сервер не ответил. У ограниченного модератором аккаунта профиль на месте, у удаляемого — уже не отдаётся. */
async function deletionStateV164() {
  try {
    const active = await db.rpc('hochu_account_active_v10');
    if (active.error?.hint === 'session_ended' || active.error?.code === 'PGRST301') return 'ended';
    if (active.error) return '';
    if (active.data !== false) return 'active';
    const own = await db.from('profiles').select('id').eq('id', user?.id).maybeSingle();
    return own.error ? '' : own.data ? 'active' : 'deleting';
  } catch {
    return ''; /* ignore: нет связи — спросим ещё раз */
  }
}
/* Заявка на удаление. Возвращает квитанцию; null — удаление идёт, а квитанцию получить не удалось.
   Ответ потерян — не говорим «не удалось», а спрашиваем сервер. Заявка есть — тот же запрос вернёт её квитанцию, второй не будет. */
async function deletionBeginV164(body, form) {
  const begin = async () => {
    const result = await deletionInvokeV31(body);
    if (!result?.accepted || !/^[a-f\d-]{36}$/i.test(result.id || '') || !/^[a-f\d]{64}$/.test(result.token || ''))
      throw Error('Не удалось получить подтверждение начала удаления.');
    return { id: result.id, token: result.token };
  };
  try {
    return await begin();
  } catch (error) {
    if (!error.lost) throw error;
  }
  form.querySelector('[role=alert]').textContent = 'Связь оборвалась. Удаление могло уже начаться. Проверяем…';
  for (let turn = 0, calm = 0, sure = 0; turn < 40 && form.isConnected; turn++) {
    const state = await deletionStateV164();
    if (state === 'ended') return null;
    if (state === 'deleting')
      try {
        return await begin();
      } catch (error) {
        if (!error.lost || ++sure > 1) return null; /* удаление точно идёт, хватит и окна без хода */
      }
    /* Запрос мог ещё идти: «не началось» говорим после второй проверки подряд. */
    calm = state === 'active' ? calm + 1 : 0;
    if (calm > 1) throw Error('Удаление не началось: сервер не получил запрос. Проверь связь и нажми ещё раз.');
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  throw Error('Связи нет. Удаление могло уже начаться — открой сайт позже: если аккаунт удаляется, мы это покажем.');
}
/* Удаление идёт: выходим из аккаунта на этом устройстве и показываем ход. */
async function deletionLeaveV164(receipt, actor) {
  void gimmiCore.drafts.forgetAccount(actor);
  if (receipt) {
    deletionReceiptV31 = receipt;
    try {
      localStorage.setItem('hochu_deletion_receipt_v31', JSON.stringify(receipt));
    } catch {
      /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
    }
  }
  setAccountV29(null);
  try {
    await db.auth.signOut({ scope: 'local' });
  } catch (e) {
    gimmiCore.report('silent_1', 'account-deletion-v31', e);
  }
  if (receipt) return openDeletionProgressV31();
  modal({
    title: 'Аккаунт удаляется',
    body: '<section data-deletion-notice-v164><p class="notice">Удаление аккаунта уже идёт, отменить его нельзя. Мы вышли из аккаунта на этом устройстве.</p><p class="small muted">Обычно это занимает несколько минут, при большом числе файлов — дольше. Сервер закончит сам, даже если ты закроешь сайт. Вопросы — <a class="mini-link" href="mailto:гими@гими.рф">гими@гими.рф</a>.</p><button type="button" class="btn block" data-main-action-v51 data-on-click="closeModal();navigate(\'home\')">На главную</button></section>'
  });
}
/* Открыли сайт, а аккаунт удаляется (заявку оставили на другом устройстве или ответ потерялся). */
async function deletionCheckV164() {
  const actor = user?.id,
    stamp = accountStampV29();
  if (!actor || (await deletionStateV164()) !== 'deleting' || !accountCurrentV29(stamp)) return;
  clearLoadFailureV601();
  await deletionLeaveV164(null, actor);
  void refreshAll();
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
    const receipt = await deletionBeginV164({ op: 'begin', password: f.get('password'), confirmation: 'УДАЛИТЬ' }, form);
    if (!accountCurrentV29(stamp)) return;
    await deletionLeaveV164(receipt, actor);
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
