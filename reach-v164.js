// ГИММИ 164.3.1 (аудит, п. 263): после публикации — скольким продавцам уйдёт оповещение о желании.
// Подгружается только после публикации желания (gimmiCore.lazy), в стартовый объём не входит.
window.gimmiReachV164 = async function ({ id }) {
  const { data, error } = await db.rpc('gimmi_wish_reach', { p_request: id });
  if (error) throw error;
  if (data == null) return; // желание на проверке или уже закрыто — число не показываем
  // Блок «Готово» ставит соседний подписчик после своего запроса — ждём его недолго (до 4 с), без постоянного опроса.
  let box = null;
  for (let i = 0; i < 10 && !(box = document.querySelector('#modal [data-published-v158]')); i++) await new Promise(r => setTimeout(r, 400));
  if (!box || box.querySelector('[data-reach-v164]')) return;
  const note = document.createElement('p');
  note.className = 'small'; note.dataset.reachV164 = '';
  const n = Number(data), word = typeof countWordV37 === 'function' ? countWordV37(n, 'продавец', 'продавца', 'продавцов') : n + ' продавцов';
  note.textContent = n > 0
    ? 'Оповещение о желании получат подписанные на эту категорию: ' + word + '.'
    : 'На эту категорию в твоём городе пока никто из продавцов не подписан. Желание видно всем в каталоге — позови знакомого продавца кнопкой ниже.';
  box.querySelector('.published-acts-v158')?.before(note);
};
