/* ГИММИ 164 (аудит 117, п. 8): та же мягкая подсказка «название и модель расходятся» — на странице уже опубликованного
   желания, только его автору. Сама ничего не меняет: открывает форму правки. Модуль — в коде кабинета, проверка — файл по требованию. */
gimmiCore.hooks.on('request:shown', ({ id, request: r }) => {
  if (!r || !user || r.buyer_id !== user.id || r.status !== 'open' || !/^Бренд \/ марка: /m.test(r.description || '')) return;
  gimmiCore.lazy('wish-match-v164.js', () => window.gimmiWishMatch).then(m => m.own(id)).catch(e => gimmiCore.report('wish-match', 'wish-match-entry-v164', e));
}, { order: 190, module: 'wish-match-entry-v164' });
