/* ГИММИ · новый аудит, п. 588: «вторая сторона пока не может отвечать».
   Модератор ограничил аккаунт — сайт говорит об этом второй стороне нейтрально, причину не называет:
     • продавцу, который уже ответил, — «Автор пока не может отвечать» (желание на паузе, вернётся само);
     • покупателю — «Недоступно» у предложения такого продавца (выбрать его нельзя, оно в конце списка);
     • участнику идущей сделки — «Вторая сторона пока не может отвечать» и кнопка «Поддержка».
   Данные — из public.gimi_states_v121 (paused, seller_off, other_off). Подписи статусов рисует clarity-v121.js,
   сюда вынесены только тексты: гостю они не нужны, поэтому файл в списке account (build.mjs). */
(() => {
  'use strict';
  const S = window.gimiStatesV121;
  if (!S || typeof S.extend !== 'function') return;
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const paused = () =>
    S.make('wish_paused', 'Автор пока не может отвечать', 'none', 'Твоё предложение сохранено. Желание вернётся в каталог, когда автор снова сможет отвечать.', null, 'stop');

  S.extend((kind, item, row) => {
    const uid = me();
    if (!uid || !item) return null;
    if (kind === 'deal') {
      if (!item.other_off || item.status !== 'selected') return null;
      const s = S.make('deal_off', 'Вторая сторона пока не может отвечать', 'none', 'Сделка не отменена. Когда вторая сторона вернётся, пришлём уведомление.', { kind: 'support', id: '', label: 'Поддержка' }, 'unclear');
      s.why = 'Уже заплатил, ждёшь товар или что-то идёт не так?';
      return s;
    }
    if (kind === 'offer') {
      if (item.seller_id === uid) return S.paused().includes(item.request_id) ? paused() : null;
      return row && row.seller_off
        ? S.make('offer_off', 'Недоступно', 'none', 'Этот продавец сейчас не может продолжить. Выбери другое предложение.', null, 'stop')
        : null;
    }
    if (kind === 'wish') {
      if (item.buyer_id !== uid) return S.paused().includes(item.id) ? paused() : null;
      // Своё желание: все предложения — от недоступных продавцов. Не зовём «выбрать», ждём новых.
      const own = (typeof offers !== 'undefined' ? offers : []).filter(o => o.request_id === item.id);
      return own.length && own.every(o => (S.row(o.id) || {}).seller_off)
        ? S.make('wish_wait_offers', 'Ждём предложений', 'sellers', 'Продавец, который ответил, сейчас недоступен. Новые предложения появятся в уведомлениях.', { kind: 'share', id: item.id, label: 'Поделиться желанием' })
        : null;
    }
    return null;
  });
})();
