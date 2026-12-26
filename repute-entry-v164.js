/* ГИММИ 164 (новый аудит, п. 518): вход в «Отзывы с другой площадки». Пока владелец не включил переключатель
   outside_reviews, файл функции не скачивается и на экране ничего не меняется. Модуль — в коде кабинета. */
(() => {
  'use strict';
  async function run(name, ctx) {
    try {
      const flags = await window.gimmiV156?.loadFlags();
      if (!user || !flags?.has('outside_reviews')) return;
      (await gimmiCore.lazy('repute-v164.js', () => window.gimmiRepute))[name](ctx);
    } catch (e) { gimmiCore.report('repute-' + name, 'repute-entry-v164', e); }
  }
  gimmiCore.hooks.on('seller:shown', ctx => void run('seller', ctx));
  gimmiCore.hooks.on('request:shown', ctx => { if (user && ctx.request?.buyer_id === user.id) void run('offers', ctx); });
  gimmiCore.hooks.on('view:entered', ctx => { if (ctx.key === 'page:admin' && isAdmin) void run('admin', ctx); });
})();
