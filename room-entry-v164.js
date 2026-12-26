/* ГИММИ (новый аудит, п. 453): «Комната сделки» — файл по требованию room-v161.js. Нужна только тому, у кого на своё желание
   уже пришли предложения и продавец ещё не выбран: загружаем заранее, как только это видно по данным, чтобы к открытию
   желания всё было готово. Не загрузилась — желание открывается прежними карточками. Модуль — в коде кабинета (build.mjs). */
{
  const wake = () => {
    if (user && offers.some(o => !gimmiCore.dealOf(o.request_id) && requests.some(r => r.id === o.request_id && r.buyer_id === user.id)))
      gimmiCore.lazy('room-v161.js').catch(e => gimmiCore.report('lazy_failed', 'room-entry-v164', e));
  };
  for (const at of ['refresh:done', 'request:shown']) gimmiCore.hooks.on(at, wake);
  wake();
}
