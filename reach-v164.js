// ГИММИ 164.3.1 (аудит, п. 263): после публикации — скольким продавцам уйдёт оповещение о желании.
// Подгружается только после публикации желания (gimmiCore.lazy), в стартовый объём не входит.
window.gimmiReachV164 = async function ({ id }) {
  // Оба чтения — сразу: тогда они уходят одним общим запросом (164.3.82, п. 114).
  const [{ data, error }, pub] = await Promise.all([db.rpc('gimmi_wish_reach', { p_request: id }), db.rpc('gimmi_publicity_v157')]);
  if (error) throw error;
  if (data == null) return; // желание на проверке или уже закрыто — число не показываем
  // Блок «Готово» ставит соседний подписчик после своего запроса — ждём его недолго (до 4 с), без постоянного опроса.
  let box = null;
  for (let i = 0; i < 10 && !(box = document.querySelector('#modal [data-published-v158]')); i++) await new Promise(r => setTimeout(r, 400));
  if (!box || box.querySelector('[data-reach-v164]')) return;
  const note = document.createElement('p');
  note.className = 'small'; note.dataset.reachV164 = '';
  const n = Number(data), word = typeof countWordV37 === 'function' ? countWordV37(n, 'продавец', 'продавца', 'продавцов') : n + ' продавцов';
  // Новый аудит, п. 549: сразу зовём не больше 250 продавцов, остальных — через час и через сутки, пока нет предложений.
  note.textContent = n > 250
    ? 'О желании узнают подписанные на эту категорию: ' + word + '. Часть — сразу, остальные — через час и через сутки, если предложений ещё не будет.'
    : n > 0
    ? 'Оповещение о желании получат подписанные на эту категорию: ' + word + '.'
    : // Новый аудит, п. 511: честно и без спора с заголовком — подписанных нет, ждать можно дольше, вот что сделать самому.
      'Продавцов с подпиской на эту категорию в твоём городе пока нет, поэтому предложения могут прийти не сразу. Желание видно в каталоге всем. Быстрее будет, если отправить ссылку магазину или знакомому продавцу — кнопка «Поделиться».';
  box.querySelector('.published-acts-v158')?.before(note);
  // 164.3.3 (п. 270): показ в поиске — заметным шагом публикации; выбор не предрешён, согласие даётся в отдельном окне.
  try {
    if (pub.error) throw pub.error;
    if (pub.data && pub.data.seo !== true && box.isConnected) {
      const ask = document.createElement('p');
      ask.className = 'small'; ask.dataset.seoAskV164 = '';
      ask.innerHTML = 'Показывать твои открытые желания в поиске Яндекса и Google — без имени и контактов? Так их найдёт больше продавцов. <button type="button" class="mini-link" data-publicity-open-v157>Выбрать</button>';
      note.after(ask);
    }
  } catch (e) { gimmiCore.report('reach-seo', 'reach-v164', e); }
};
