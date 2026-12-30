/* Корпоративные вложения — редкое действие, загружаем только по запросу. */
(()=>{
  'use strict';
  const C=corpCoreV145,BUCKET='gimi-corp-files-v145';
    async function download(path, name) {
      const stamp=accountStampV29();
      try {
        const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, 300, { download: name || true });
        if (!accountCurrentV29(stamp)) return;
        if (error || !data?.signedUrl) throw Error();
        const link = document.createElement('a');
        link.href = data.signedUrl;
        link.rel = 'noopener';
        link.target = '_blank';
        document.body.append(link);
        link.click();
        link.remove();
      } catch {
        toast('Не удалось открыть файл. Попробуй ещё раз.');
      }
    }
    async function checkFile(file, kinds) {
      const kind = C.fileKind(file);
      if (!kind || !kinds.includes(kind))
        throw Error(kinds.length === 1 ? 'Подойдёт только файл PDF' : 'Подойдут файлы PDF, PNG, JPG или SVG');
      if (!file.size || file.size > 10 * 1024 * 1024) throw Error('Файл — до 10 МБ и не пустой');
      if (kind === 'svg' && !C.svgSafe(await file.text()))
        throw Error(
          'Этот SVG содержит скрипты или внешние ссылки. Сохрани логотип как «простой SVG» или приложи PNG / PDF.'
        );
      return kind;
    }
    // ГИММИ 158 (AUDIT-118): хранилище больше не принимает SVG — проверенный логотип превращаем в PNG прямо в браузере.
    async function svgToPng(file) {
      const url = URL.createObjectURL(new Blob([await file.text()], { type: 'image/svg+xml' }));
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const w0 = img.naturalWidth || 1024,
          h0 = img.naturalHeight || 1024,
          k = 1024 / Math.max(w0, h0);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w0 * k));
        canvas.height = Math.max(1, Math.round(h0 * k));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(done => canvas.toBlob(done, 'image/png'));
        if (!blob) throw Error('empty');
        return new File([blob], file.name.replace(/\.svg$/i, '') + '.png', { type: 'image/png' });
      } catch (e) {
        gimmiCore.report('svg_to_png', 'corp-v145', e);
        throw Error('Не удалось подготовить SVG-логотип. Приложи его как PNG или PDF.');
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    async function upload(file, kind, requestId, actor) {
      if (user?.id!==actor) throw Error('Аккаунт изменился');
      if (kind === 'svg') {
        file = await svgToPng(file);
        kind = 'png';
      }
      /* пп. 561, 562: тип — по содержимому, картинка — без места съёмки и данных телефона (files-v164.js) */
      const files=await gimmiCore.lazy('files-v164.js', () => window.gimmiFiles);
      if(user?.id!==actor) throw Error('Аккаунт изменился');
      const sent = await files.send(BUCKET, `${actor}/${requestId}/`, file, { only: kind });
      return { path: sent.path, name: file.name };
    }

  window.corpFilesV164={download,checkFile,upload};
})();
