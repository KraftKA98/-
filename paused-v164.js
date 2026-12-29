/* ГИММИ · новый аудит, п. 588: «вторая сторона пока не может отвечать».
   Модератор ограничил аккаунт — сайт говорит об этом второй стороне нейтрально, причину не называет:
     • продавцу, который уже ответил, — «Автор пока не может отвечать» (желание на паузе, вернётся само);
     • покупателю — «Недоступно» у предложения такого продавца (выбрать его нельзя, оно в конце списка);
     • участнику идущей сделки — «Вторая сторона пока не может отвечать» и кнопка «Поддержка».
   Новый аудит, п. 461: продавец задал вопрос, а ответа нет — рамка своего желания говорит «Твой шаг · Ответь на вопрос»
   и показывает вопрос с полем ответа; несколько вопросов — по одному, «ещё 2». После ответа рамка возвращается к
   прежнему состоянию. Скрытые вопросы и вопросы с уводом в мессенджер сервер сюда не отдаёт.
   Данные — из public.gimi_states_v121 (paused, seller_off, other_off, asked). Подписи статусов рисует clarity-v121.js,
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
      const s = S.make('deal_off', 'Вторая сторона пока не может отвечать', 'none', 'Сделка не отменена. Когда вторая сторона вернётся, пришлём уведомление.', { kind: 'support', id: '', label: 'Поддержка' }, 'unclear', 'Пока нет ответа');
      s.why = 'Уже заплатил, ждёшь товар или что-то идёт не так?';
      return s;
    }
    if (kind === 'offer') {
      const h = item.seller_id === uid && S.hidden(item.request_id); // аудит 119, п. 832
      if (h?.check) return S.make('wish_check', 'Желание на проверке', 'none', 'Модератор проверяет желание. Ответ придёт в уведомлении.');
      if (h) return S.make('wish_banned', 'Желание скрыто', 'none', 'Модератор скрыл это желание. Твоё предложение не действует, отвечать не нужно.', null, 'stop');
      if (item.seller_id === uid) return S.paused().includes(item.request_id) ? paused() : null;
      return row && row.seller_off
        ? S.make('offer_off', 'Недоступно', 'none', 'Этот продавец сейчас не может продолжить. Выбери другое предложение.', null, 'stop')
        : null;
    }
    if (kind === 'wish') {
      if (item.buyer_id !== uid) return S.paused().includes(item.id) ? paused() : null;
      const q = S.asked().find(x => x.request_id === item.id);
      if (q) {
        const s = S.make('wish_answer', 'Ответь на вопрос', 'you', 'Продавец ждёт ответ, чтобы предложить подходящий вариант.');
        s.more = gimmiCore.html`<form class="state-ask-v164" data-action-submit="wish-answer" data-id="${q.id}" data-wish="${item.id}"><p><b>Вопрос продавца${q.more ? ` · ещё ${q.more}` : ''}:</b> ${q.body}</p>` +
          gimmiCore.html`<textarea class="field" name="answer_${q.id}" required minlength="2" maxlength="1500" rows="2" aria-label="Ответ продавцу" placeholder="Ответ увидят все"></textarea>` +
          '<p class="small qa-error" role="alert"></p><button type="submit" class="btn block">Ответить</button></form>';
        return s;
      }
      // Своё желание: все предложения — от недоступных продавцов. Не зовём «выбрать», ждём новых.
      const own = (typeof offers !== 'undefined' ? offers : []).filter(o => o.request_id === item.id);
      return own.length && own.every(o => (S.row(o.id) || {}).seller_off)
        ? S.make('wish_wait_offers', 'Ждём предложений', 'sellers', 'Продавец, который ответил, сейчас недоступен. Новые предложения появятся в уведомлениях.', { kind: 'share', id: item.id, label: 'Поделиться желанием' })
        : null;
    }
    return null;
  });
  /* Ответ из рамки уходит той же функцией, что и ответ в списке вопросов; после него состояния перечитываются. */
  gimmiCore.actions.on('wish-answer', (form, event) => {
    void submitQuestionAnswer({ preventDefault: () => event.preventDefault(), currentTarget: form }, form.dataset.id, form.dataset.wish).then(() => S.refresh());
  });
  gimmiCore.style('state-ask-v164', '.state-ask-v164{display:grid;gap:var(--g-space-2);margin-top:var(--g-space-3)}.state-ask-v164>p{margin:0;overflow-wrap:anywhere}.state-ask-v164>p:empty{display:none}', 'screens');
})();
