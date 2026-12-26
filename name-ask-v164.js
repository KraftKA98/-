/* Новый аудит, п. 570: «Как тебя называть?» — один раз, перед первой публикацией или первым сообщением.
   Спрашиваем того, у кого имя поставил сайт: нейтральное «Покупатель 4821» или (у прежних людей) начало почты. Имя без ответа не меняется.
   Отметка «спросили» — в профиле (name_asked_at), поэтому на другом устройстве вопрос не повторится. Модуль — в коде кабинета. */
(() => {
  'use strict';
  const PLACES = 'form.chat-composer:not([data-team-chat-form]), form[data-recover^="offer-"]';
  let busy = false;
  const mail = () => String(user?.email || '').split('@')[0].toLowerCase();
  const given = name => /^Покупатель \d{4}$/.test(name) || name === 'Пользователь' || (!!mail() && name.toLowerCase() === mail());
  // null — ещё не спрашивали; undefined — база пока без отметки, спрашивать нельзя: вопрос повторялся бы каждый раз.
  const need = () => typeof user !== 'undefined' && !!user && !!profile && profile.name_asked_at === null && given(String(profile.display_name || '').trim());

  /* Пустое имя — только отметка «спросили». Возвращает ошибку сервера или null. */
  async function save(name, id = user.id) {
    const at = new Date().toISOString(), { error } = await db.from('profiles').update({ name_asked_at: at, ...(name ? { display_name: name } : {}) }).eq('id', id);
    if (profile?.id === id && (!error || !name)) Object.assign(profile, { name_asked_at: at }, name && { display_name: name });
    return error;
  }
  async function ask() {
    const id = user.id, now = profile.display_name, stamp = accountStampV29();
    const about = now.toLowerCase() === mail() ? ' Это начало твоей почты: по нему можно угадать адрес.' : '';
    let value = '', wrong = ''; // отказ — в самом окне: подсказка внизу экрана под ним не видна
    for (;;) {
      const answer = await gimmiCore.ask({
        title: 'Как тебя называть?', value, ok: 'Сохранить и продолжить', cancel: 'Оставить как есть',
        text: (wrong && wrong + '. ') + 'Имя увидят продавцы и покупатели — в желаниях, предложениях, переписке и сделках. Сейчас ты — «' + now + '».' + about + ' Подойдёт имя или название магазина. Изменить его можно в профиле.'
      });
      if (!accountCurrentV29(stamp)) return false;
      value = String(answer ?? '').trim();
      if (answer !== null && !value) { wrong = 'Впиши имя или нажми «Оставить как есть»'; continue; }
      const error = await save(value, id);
      if (!accountCurrentV29(stamp)) return false;
      if (error && value) { wrong = gimmiCore.humanError(error).replace(/\.$/, ''); continue; }
      if (error) gimmiCore.report('name-ask', 'name-ask-v164', error);
      return true;
    }
  }
  /* Останавливаем отправку до ответа и повторяем её сами: набранный текст остаётся в форме. */
  function gate(event, again) {
    if (!need()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (busy) return;
    busy = true;
    ask().then(ok => { busy = false; if (ok) again(); }, e => { busy = false; gimmiCore.report('name-ask', 'name-ask-v164', e); toast('Не получилось: ' + gimmiCore.humanError(e)); });
  }
  addEventListener('submit', event => {
    const form = event.target, by = event.submitter;
    if (form.matches?.(PLACES)) gate(event, () => form.isConnected && form.requestSubmit(by?.isConnected ? by : null));
  }, true);
  addEventListener('click', event => {
    const button = event.target.closest?.('[data-on-click^="confirmWishV42("]');
    if (button) gate(event, () => button.isConnected && button.click());
  }, true);
  window.gimmiName = { unset: () => given(String(profile?.display_name || '').trim()), save }; // п. 501: карточка «Предложение отправлено»
})();
