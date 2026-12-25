/* ГИММИ 164 (новый аудит, п. 509): «Поделиться» желанием — окно с готовым текстом вместо голой ссылки.
   Файл загружается по требованию из shareWish (launch-v65.js): одна кнопка «Поделиться» на странице желания, в каталоге,
   в «Паспорте желания» и после публикации ведёт сюда.
   • В окне «Отправить желание» — готовый текст: что ищут, бюджет, город и просьба ответить по ссылке. Автор выбирает,
     кому пишет: «Друзьям», «В чат дома» или «Магазину» — меняется обращение. Текст можно поправить.
   • В тексте только то, что и так видно на странице желания: название, бюджет и город. Имени, телефона и почты нет.
   • В адресе ссылки — только номер желания и метка share=1 (чтобы посчитать, сколько людей пришло по ссылкам);
     личных данных в адресе нет.
   • «Отправить» открывает системное окно телефона, «Скопировать текст» кладёт текст со ссылкой в буфер.
   • Шаг «поделился» — в общий счётчик шагов (gimmi-v156.js, точка wish:shared): считается только число, без человека. */
(() => {
  'use strict';
  if (window.gimmiWishShare) return;
  const core = window.gimmiCore;
  const TO = [
    ['friends', 'Друзьям', (what, tail) => `Ищу: ${what}.${tail} Если знаешь, у кого есть, — ответь по ссылке:`],
    ['house', 'В чат дома', (what, tail) => `Соседи, ищу: ${what}.${tail} Если у кого-то есть или знаете, где взять, — ответьте по ссылке:`],
    ['shop', 'Магазину', (what, tail) => `Здравствуйте! Ищу: ${what}.${tail} Если у вас есть — предложите цену и условия по ссылке:`]
  ];
  /* Чужое желание: человек пересылает его, а не ищет сам. */
  const other = (what, tail) => `На ГИММИ ищут: ${what}.${tail} Если у тебя есть — предложи свою цену по ссылке:`;

  core.style(
    'wish-share-v164',
    '.wsend-v164 .wsend-to{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 4px}.wsend-v164 textarea{min-height:120px;resize:vertical}.wsend-v164 .wsend-note{margin:-6px 0 14px;overflow-wrap:anywhere}',
    'components'
  );

  function text(wish, make) {
    const what = String(wish.title || '').trim().replace(/[.!?…\s]+$/, ''),
      budget = Number(wish.budget) > 0 ? ' Бюджет до ' + core.rub(Number(wish.budget), { space: true }) + '.' : '',
      city = wish.city ? ' ' + String(wish.city).trim() + '.' : '';
    return make(what, budget + city);
  }
  const marked = link => link + (link.includes('?') ? '&' : '?') + 'share=1';
  const done = (id, message) => {
    toast(message);
    core.hooks.run('wish:shared', { id });
  };

  async function open(id) {
    const wish = requests.find(item => item.id === id);
    if (!wish || wish.is_hidden || wish.status !== 'open' || !requestIsCurrent(wish)) return toast('Ссылка доступна только для открытого желания');
    const link = marked(await window.publicWishLink(id)),
      mine = !!user && wish.buyer_id === user.id,
      d = document.createElement('dialog');
    d.className = 'g-ask wsend-v164';
    d.setAttribute('aria-labelledby', 'wsendTitleV164');
    d.innerHTML =
      '<form method="dialog"><h3 id="wsendTitleV164">Отправить желание</h3>' +
      (mine
        ? '<div class="wsend-to" role="group" aria-label="Кому отправляешь">' +
          TO.map(([key, label], i) => core.html`<button type="button" class="chip" data-share-to="${key}" aria-pressed="${i === 0}">${label}</button>`).join('') +
          '</div>'
        : '') +
      '<textarea class="field" rows="5" maxlength="600" aria-label="Текст сообщения"></textarea>' +
      core.html`<p class="small muted wsend-note">Текст можно поправить. В конце добавится ссылка: ${link.replace(/^https?:\/\//, '')}. Имени, телефона и почты в нём нет.</p>` +
      '<div class="g-ask-actions">' +
      (navigator.share ? '<button type="button" class="btn g-btn--primary" data-share-go="send">Отправить</button>' : '') +
      `<button type="button" class="btn ${navigator.share ? 'ghost' : 'g-btn--primary'}" data-share-go="copy">Скопировать текст</button>` +
      '<button class="btn ghost" value="cancel" formnovalidate>Закрыть</button></div></form>';
    const field = d.querySelector('textarea');
    field.value = text(wish, mine ? TO[0][2] : other);
    d.addEventListener('click', async event => {
      const to = event.target.closest('[data-share-to]'),
        go = event.target.closest('[data-share-go]');
      if (to) {
        for (const chip of d.querySelectorAll('[data-share-to]')) chip.setAttribute('aria-pressed', String(chip === to));
        field.value = text(wish, TO.find(row => row[0] === to.dataset.shareTo)[2]);
        return;
      }
      if (!go) return;
      const message = field.value.trim();
      try {
        if (go.dataset.shareGo === 'send') {
          /* Ссылка — в самом тексте: часть приложений из пары «текст + адрес» берёт только адрес и теряет слова. */
          await navigator.share({ title: 'Желание в ГИММИ', text: (message + '\n' + link).trim() });
          d.close();
          done(id, 'Отправлено');
        } else if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText((message + ' ' + link).trim());
          d.close();
          done(id, 'Текст и ссылка скопированы');
        } else {
          /* Буфер недоступен: показываем текст со ссылкой выделенным — его можно скопировать самому. */
          field.value = (message + ' ' + link).trim();
          field.focus();
          field.select();
          toast('Выдели текст и скопируй его');
        }
      } catch (error) {
        if (error.name !== 'AbortError') {
          core.report('wish-share', 'wish-share-v164', error);
          toast('Не удалось поделиться — скопируй текст');
        }
      }
    });
    d.addEventListener('close', () => d.remove(), { once: true });
    document.body.append(d);
    d.showModal();
  }
  window.gimmiWishShare = { open, text, TO };
})();
