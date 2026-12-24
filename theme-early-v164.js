// 164.3.57 (аудит, п. 002): тёмный экран ставится до первой отрисовки. Сборка вставляет этот код в head страницы
// сразу после ссылки на файл тёмной темы, до основных стилей (иначе скрипт ждал бы их загрузки). Выбор — тот же ключ, что у кнопки в шапке (theme-v78.js) и у документов (docs.js);
// пока человек сам не выбрал, экран следует настройке системы.
(() => {
  const stored = () => { try { return localStorage.getItem('gimi-theme-v78'); } catch { return null; } }; // без хранилища — по системе
  const choice = stored();
  const dark = choice ? choice === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  if (!dark) return;
  document.documentElement.dataset.themeV78 = 'dark';
  const sheet = document.querySelector('link[data-dark-v164]');
  if (sheet) sheet.media = 'all';
})();
