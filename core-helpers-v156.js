/* ГИММИ 156 (AUD-021): общие помощники ядра. Подключается в <head> до всех модулей.
   gimmiCore.esc(value)        — экранирование HTML (& < > " '), как прежний esc главной;
   gimmiCore.money(n)          — цена как на главной и в карточке желания: «12 000 ₽» (разделитель разрядов ru-RU);
   gimmiCore.rpc(name, args, { timeout, retry, module, fn }) — вызов функции Supabase: таймаут (12 с), один повтор при
                                 сетевой ошибке (retry: 0 — без повтора, для изменяющих вызовов), ошибка → reportError;
                                 возвращает data или бросает ошибку;
   gimmiCore.lazy(file, ready) — ленивая загрузка скрипта: один запрос на файл, адрес с номером сборки (?v=…),
                                 после ошибки можно повторить; ready() — проверка, что раздел появился.
   Имена верхнего уровня (esc, money, lazyScriptV138 и обработчики onclick) остаются: они ссылаются сюда. */
(function () {
  'use strict';
  const W = window;
  const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ENTITIES[ch]);
  const money = n => Number(n).toLocaleString('ru-RU') + ' ₽';

  const build = () => { try { return document.querySelector('meta[name=gimmi-build]')?.content || '156'; } catch { return '156'; } };
  const loading = new Map();
  function lazy(file, ready) {
    if (!/^[\w.-]+\.js$/.test(String(file))) return Promise.reject(new Error('Неизвестный раздел'));
    if (!loading.has(file)) {
      loading.set(file, new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = './' + file + '?v=' + build();
        script.onload = () => resolve();
        script.onerror = () => { script.remove(); loading.delete(file); reject(new Error('Проверь интернет и повтори загрузку.')); };
        document.head.append(script);
      }));
    }
    const work = loading.get(file);
    return typeof ready === 'function' ? work.then(() => { const value = ready(); if (!value) throw new Error('Раздел не загрузился'); return value; }) : work;
  }

  const network = error => !!error && !error.code && (error instanceof TypeError || /Failed to fetch|NetworkError|Load failed|network/i.test(String(error.message || error)));
  function deadline(promise, ms) {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('Сервер отвечает слишком долго'), { name: 'TimeoutError' })), ms); })])
      .finally(() => clearTimeout(timer));
  }
  async function rpc(name, args = {}, options = {}) {
    const { timeout = 12000, retry = 1, module = 'core-helpers-v156', fn = name } = options;
    for (let attempt = 0; ; attempt++) {
      let error;
      try {
        if (typeof db === 'undefined' || !db) throw new Error('Подключение недоступно');
        const result = await deadline(Promise.resolve(db.rpc(name, args)), timeout);
        if (!result?.error) return result?.data;
        error = result.error;
      } catch (thrown) { error = thrown; }
      if (attempt < retry && network(error) && W.navigator?.onLine !== false) { await new Promise(r => setTimeout(r, 600)); continue; }
      if (typeof W.reportError === 'function' && error?.name !== 'AbortError' && !error?.code) W.reportError(network(error) ? 'network_error' : 'caught_error', module, fn, error);
      throw error;
    }
  }
  W.gimmiCore = Object.freeze({ esc, money, rpc, lazy, version: 156 });
})();
