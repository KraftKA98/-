/* ГИММИ 164 (новый аудит, п. 520): вход в «Беру постоянно» для вошедшего. Пока владелец не включил переключатель
   standing_wishes, файл функции не скачивается и на экране ничего не меняется. Модуль — в коде кабинета. */
(() => {
  'use strict';
  async function run(name, ctx) {
    try {
      const flags = await window.gimmiV156?.loadFlags();
      if (!user || !flags?.has('standing_wishes')) return;
      (await gimmiCore.lazy('standing-v164.js', () => window.gimmiStanding))[name](ctx);
    } catch (e) { gimmiCore.report('standing-' + name, 'standing-entry-v164', e); }
  }
  gimmiCore.hooks.on('request:shown', ctx => { if (user && ctx.request?.buyer_id === user.id) void run('show', ctx); });
  for (const [hook, name] of [['seller:chosen', 'renew'], ['wish:photos', 'form'], ['request:published', 'published']]) gimmiCore.hooks.on(hook, ctx => void run(name, ctx));
})();
