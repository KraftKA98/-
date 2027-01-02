/* ГИММИ 164 (аудит 164.3.136, DEV-005 и PERF-005): «код окон» — windows-v164.js.
   Модули, которые нужны только в открытом окне (карточка желания, предложения, чат, сравнение, кабинет), build.mjs вынимает
   из стартовых файлов и собирает в один файл по требованию (список windows в build.mjs). Он загружается сам, как только
   главная готова; на медленной сети и в экономии трафика — по первому нажатию. Вошедшему — до отрисовки его данных.
   Пока файла нет, вместо его функций, которые зовёт остальной сайт, стоят заглушки (имена пишет сборка):
   open — загрузить код и выполнить вызов; text — разметка или значение: пустая строка и загрузка; quiet — уборка, нечего делать.
   Функции-обёртки других модулей держат заглушку как основу, поэтому порядок дополнений прежний.
   Экран, которому нужен этот код, начинается с `if(!gimmiLate.ready)return gimmiLate.wait(()=>экран(…))`. Экраны, которые
   дополняют другие модули (список GATES), ждут код целиком, вместе с дополнениями. */
(W => {
  'use strict';
  const FILE = 'windows-v164.js', { need: NEED, ...NAMES } = { open: '', text: '', quiet: '', need: '' }, real = {}, GATES = ['openRequest', 'openRequestEditor', 'showCrowdV200', 'showSeller'];
  let ready = false, turn = 0;
  const load = () => (ready ? Promise.resolve(true) : W.gimmiCore.lazy(FILE, () => ready));
  const failed = error => { W.toast?.(W.gimmiCore.humanError(error)); throw error; };
  /* Последнее нажатие важнее прежних; ушёл на другой экран или открыл другое окно — опоздавший экран не показываем. */
  const place = () => (typeof mode === 'undefined' ? '' : mode) + !!document.getElementById('overlay')?.classList.contains('show');
  function wait(go) {
    const mine = ++turn, from = place(), slow = setTimeout(() => W.toast?.('Открываем…'), 700);
    return load().catch(failed).finally(() => clearTimeout(slow)).then(() => (mine === turn && place() === from ? go() : undefined));
  }
  const needs = file => !ready && NEED.split(' ').includes(file); // раздел по требованию зовёт код окон: gimmiCore.lazy отдаст его вместе с этим кодом
  const late = { load, needs, wait, get ready() { return ready; }, take(found) { Object.assign(real, found); ready = true; } };
  for (const [kind, list] of Object.entries(NAMES)) for (const name of list.split(' ').filter(Boolean))
    W[name] = function (...args) {
      if (ready) return real[name].apply(this, args);
      if (kind === 'quiet') return '';
      if (kind === 'open') return load().catch(failed).then(() => real[name].apply(this, args));
      W.gimmiCore.report('late_sync', 'late-v164', Error(name));
      load().catch(() => { /* ignore: о сбое скажет экран, который откроет человек */ });
      return '';
    };
  /* Экраны из списка закрываются, когда все стартовые дополнения уже на месте. */
  late.gate = () => {
    for (const name of ready ? [] : GATES.splice(0)) {
      const full = W[name];
      W[name] = (...args) => (ready ? full(...args) : wait(() => W[name](...args))); // window[name]: код окон мог дополнить экран
    }
  };
  W.gimmiLate = late;
  document.addEventListener('DOMContentLoaded', () => {
    late.gate();
    if (!ready && !W.gimmiCore.slowNet()) W.gimmiCore.preload(FILE); // скачать сейчас, выполнить в простое: первое окно откроется без ожидания
  }, { once: true });
  const soon = () => {
    if (W.gimmiCore.slowNet()) return;
    const go = () => void load().catch(() => { /* ignore: загрузится по нажатию */ });
    typeof requestIdleCallback === 'function' ? requestIdleCallback(go, { timeout: 1500 }) : setTimeout(go, 300);
  };
  if (document.readyState === 'complete') soon(); else addEventListener('load', soon, { once: true });
})(window);
