/* ГИММИ 164.3.90 (аудит, п. 292): «Заполнить по фото» — название и приметы вещи со снимка как подсказка в форме желания.
   Снимок уменьшается на устройстве (вместе с этим пропадает геометка) и уходит функции gimmi-photo-draft только после согласия человека.
   В форму ничего не попадает, пока человек не нажмёт «Вставить». Файл по требованию (assist-entry-v164.js). */
(() => {
  'use strict';
  const SIDE = 1024;
  const NO = {
    people: 'На снимке человек. Выбери фото самой вещи — без людей.',
    document: 'На снимке документ, карта или переписка. Такие снимки не обрабатываем — выбери фото вещи.',
    unclear: 'Не получилось понять, что на снимке. Опиши вещь словами.'
  };
  /* Примета → поле формы; остальное дописывается в пожелания. */
  const FIELDS = [[/^(марка|бренд)/i, 'detail_brand'], [/^модел/i, 'detail_model'], [/^размер/i, 'detail_size']];
  gimmiCore.style('photo-draft-v164', `@layer screens{
    .photo-draft-v164{margin:10px 0 0}
    .photo-draft-v164 p{margin:0 0 6px;overflow-wrap:anywhere}
    .photo-draft-v164 .row{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
  }`);
  let found = null, busy = false;
  const box = () => document.getElementById('photoDraftV164');

  async function small(file) {
    const image = await createImageBitmap(file), k = Math.min(1, SIDE / Math.max(image.width, image.height)), canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * k)); canvas.height = Math.max(1, Math.round(image.height * k));
    const area = canvas.getContext('2d');
    area.fillStyle = '#fff'; area.fillRect(0, 0, canvas.width, canvas.height); area.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close?.();
    for (const quality of [0.82, 0.6, 0.4]) {
      const text = canvas.toDataURL('image/jpeg', quality).split(',')[1];
      if (text.length < 850000) return text;
    }
    throw Error('Снимок слишком большой');
  }
  function draw(html) { const node = box(); if (node) node.innerHTML = html; }
  const start = () => draw('<button type="button" class="g-btn g-btn--ghost g-btn--s" data-action="photo-draft-ask">Заполнить по фото</button>');
  const refuse = text => { draw(gimmiCore.html`<p class="small" role="status">${text}</p>`); };

  function paint({ host, state }) {
    const can = state && !state.editing && state.files.length && user;
    if (!can) return void box()?.remove();
    if (box()?.previousElementSibling === host) return;
    box()?.remove();
    const node = document.createElement('div');
    node.id = 'photoDraftV164'; node.className = 'photo-draft-v164';
    host.after(node);
    found = null;
    start();
  }
  gimmiCore.actions.on('photo-draft-ask', () => {
    draw(`<div class="g-banner"><div><p class="small">Первое фото уйдёт модели Яндекса (ООО «Яндекс.Облако»), она подскажет название и приметы. Геометку уберём, снимок не сохраним. Не отправляй фото людей и документов.</p>
      <div class="row"><button type="button" class="g-btn g-btn--s" data-action="photo-draft-send">Отправить</button><button type="button" class="g-btn g-btn--ghost g-btn--s" data-action="photo-draft-cancel">Не надо</button></div></div></div>`);
    box().querySelector('button').focus();
  });
  gimmiCore.actions.on('photo-draft-cancel', () => { start(); box()?.querySelector('button').focus(); });
  gimmiCore.actions.on('photo-draft-send', async () => {
    const state = requestEditorState, file = state?.files[0]?.file;
    if (!file || busy) return;
    busy = true;
    draw('<p class="small" role="status">Смотрим на снимок…</p>');
    try {
      const { data, error } = await db.functions.invoke('gimmi-photo-draft', { body: { image: await small(file) } });
      let text = error?.message;
      if (error?.context) text = (await error.context.json().catch(() => ({}))).error || text;
      if (error) throw Error(text);
      if (requestEditorState !== state) return; // форму закрыли
      if (data.code !== 'ok') return refuse(NO[data.code] || NO.unclear);
      found = data;
      draw(gimmiCore.html`<div class="g-banner"><div><p class="small muted">${data.sure ? 'Похоже, это' : 'Не уверены, но похоже на'}:</p><p><b>${data.title}</b></p>
        ${data.facts.length ? gimmiCore.html`<p class="small">${data.facts.map(f => f.join(': ')).join(' · ')}</p>` : ''}<p class="small muted">Проверь: модель может ошибиться.</p>
        <div class="row"><button type="button" class="g-btn g-btn--s" data-action="photo-draft-use">Вставить</button><button type="button" class="g-btn g-btn--ghost g-btn--s" data-action="photo-draft-cancel">Не подходит</button></div></div></div>`);
      box()?.querySelector('button').focus();
    } catch (e) { refuse(gimmiCore.humanError(e)); }
    finally { busy = false; }
  });
  gimmiCore.actions.on('photo-draft-use', () => {
    const form = box()?.closest('form');
    if (!form || !found) return;
    const put = (field, value) => { field.value = value; field.dispatchEvent(new Event('input', { bubbles: true })); field.dispatchEvent(new Event('change', { bubbles: true })); };
    const title = form.elements.title, note = form.elements.description, rest = [];
    const kept = title.value.trim() && title.value.trim() !== found.title;
    if (!kept) put(title, found.title); // своё название человека не заменяем
    for (const [name, value] of found.facts) {
      const field = form.elements[FIELDS.find(([re]) => re.test(name))?.[1]];
      if (field?.tagName === 'INPUT' && !field.value && value.length <= (field.maxLength > 0 ? field.maxLength : 60)) put(field, value);
      else rest.push(name + ': ' + value);
    }
    const extra = rest.filter(line => !note.value.includes(line)).join('. ');
    if (extra && note.value.length + extra.length + 2 <= 2000) put(note, [note.value.trim(), extra].filter(Boolean).join('\n'));
    refuse(kept ? 'Приметы добавлены, твоё название не меняли.' : 'Готово. Проверь название и приметы перед публикацией.');
    title.focus();
  });
  window.gimmiAssist = { ...window.gimmiAssist, photo_draft: paint };
})();
