// ГИММИ 164.3.77 (аудит, п. 063): «Поделиться → ГИММИ». Служебный скрипт (sw.js, takeShare) положил фото и подпись во временный
// кэш устройства; здесь они переходят в форму нового желания и сразу стираются из кэша. На сервер ничего не уходит до публикации.
(() => {
  'use strict';
  const SHARE = 'gimmi-share',
    at = name => new URL('./share/' + name, location.href).href;
  // Ссылки из подписи не переносим: в объявлении их всё равно нельзя публиковать.
  const clean = text =>
    String(text || '')
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/[ \t]+/g, ' ')
      .trim();
  async function take() {
    const cache = await caches.open(SHARE);
    try {
      const note = await cache.match(at('text'));
      if (!note) return null;
      const meta = await note.json(),
        files = [];
      for (let i = 0; i < Math.min(5, Number(meta.photos) || 0); i += 1) {
        const photo = await cache.match(at(i));
        if (!photo) continue;
        const blob = await photo.blob();
        files.push(new File([blob], `photo-${i + 1}.${imageExt(blob)}`, { type: blob.type }));
      }
      return { title: clean(meta.title), text: clean(meta.text), files, lost: files.length < (Number(meta.photos) || 0) };
    } finally {
      await caches.delete(SHARE);
    }
  }
  window.gimmiShareIn = async () => {
    const got = await take();
    const lines = [got?.title, ...(got?.text || '').split('\n')].map(clean).filter(Boolean),
      title = (lines[0] || '').slice(0, 100);
    openRequest({ title, description: lines.slice(1).join('\n') });
    if (got?.files.length) addRequestPhotos({ files: got.files, value: '' });
    else if (got?.lost) toast('Фото не передалось. Добавь его в форме.');
  };
})();
