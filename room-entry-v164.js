/* ГИММИ (новый аудит, п. 453): «Комната сделки» — файл по требованию room-v161.js. Нужна только тому, у кого на своё желание
   уже пришли предложения и продавец ещё не выбран: загружаем заранее, как только это видно по данным, чтобы к открытию
   желания всё было готово. Не загрузилась — желание открывается прежними карточками. Модуль — в коде кабинета (build.mjs). */
(() => {
  const wake = () => {
    if (typeof user === 'undefined' || !user) return;
    const mine = requests.some(
      r => r.buyer_id === user.id && !deals.some(d => d.request_id === r.id) && offers.some(o => o.request_id === r.id)
    );
    if (mine) gimmiCore.lazy('room-v161.js').catch(e => gimmiCore.report('lazy_failed', 'room-entry-v164', e));
  };
  gimmiCore.hooks.on('refresh:done', wake);
  gimmiCore.hooks.on('request:shown', wake);
  wake();
})();
