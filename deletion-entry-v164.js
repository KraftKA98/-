/* ГИММИ 164 (аудит 119, п. 819) · Вход в удаление аккаунта. Окна, ход удаления и подтверждение новым входом — в файлах по
   требованию (account-deletion-v31.js, deletion-reauth-v133.js): нужны раз в жизни аккаунта, при обычном открытии их не скачиваем.
   После загрузки настоящие функции заменяют эти две. */
const deletionLoadV164 = () => gimmiCore.lazy('account-deletion-v31.js').then(() => gimmiCore.lazy('deletion-reauth-v133.js'));
function openAccountDeletionV31() {
  deletionLoadV164().then(() => openAccountDeletionV31(), error => toast(gimmiCore.humanError(error)));
}
/* При открытии сайта: идёт удаление (квитанция на устройстве) или его подтверждают новым входом. */
function deletionLandingV31() {
  let receipt, intent;
  try {
    receipt = localStorage.getItem('hochu_deletion_receipt_v31');
    intent = sessionStorage.getItem('gimi_delete_intent_v133');
  } catch {
    /* ignore: хранилище недоступно — продолжать нечего */
  }
  if (!receipt && !intent) return false;
  deletionLoadV164().then(() => deletionLandingV31(), error => gimmiCore.report('deletion_load', 'deletion-entry-v164', error));
  return !!receipt || (!!user && intent.includes(user.id));
}
/* Вошёл, а своего профиля сервер не отдаёт: возможно, аккаунт уже удаляется — спросим и скажем об этом вместо «не загрузилось». */
gimmiCore.hooks.on('refresh:done', () => {
  if (user && !profile) return deletionLoadV164().then(() => gimmiDeletion.check(), error => gimmiCore.report('deletion_load', 'deletion-entry-v164', error));
}, { order: 129, module: 'deletion-entry-v164' });
