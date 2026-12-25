/* Гимми 63.0 — системная кнопка «Назад» (браузер, жест Android, PWA) возвращает на предыдущий экран приложения.
   Новый аудит, п. 401: у каждого экрана свой адрес; записи истории и названия вкладки ведёт route-v164.js (по требованию,
   сразу после основного кода). Адрес, с которым страница открыта, запоминаем здесь: входные модули ниже его очищают. */
(() => {
  const entry = location.href, load = again => gimmiCore.lazy('route-v164.js', () => window.gimmiRoute).then(route => route.start(entry),
    error => (again ? setTimeout(load, 4000) : gimmiCore.report('route', 'history-v63', error)));
  load(true);
})();
