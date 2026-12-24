/* ГИММИ 164.3.90 (аудит, пп. 279, 290, 292): вход в три функции, которые владелец включает переключателями.
   Пока переключатель выключен, файл функции не скачивается и на экране ничего не меняется. Модуль — в коде кабинета. */
(() => {
  'use strict';
  const FILES = { match_feed: 'match-feed-v164.js', messenger_notify: 'messenger-v164.js', photo_draft: 'photo-draft-v164.js' };
  async function open(flag, ctx) {
    try {
      const flags = await window.gimmiV156?.loadFlags();
      if (!user || !flags?.has(flag)) return; // S.on() не годится: до ответа сервера он считает функцию включённой
      const run = () => window.gimmiAssist?.[flag];
      await gimmiCore.lazy(FILES[flag], run);
      await run()(ctx);
    } catch (e) { gimmiCore.report('assist-' + flag, 'assist-entry-v164', e); }
  }
  gimmiCore.hooks.on('view:entered', ({ key }) => { if (key === 'page:matches') void open('match_feed'); });
  gimmiCore.hooks.on('notices:settings', ctx => void open('messenger_notify', ctx));
  gimmiCore.hooks.on('wish:photos', ctx => void open('photo_draft', ctx));
})();
