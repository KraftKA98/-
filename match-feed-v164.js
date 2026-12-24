/* ГИММИ 164.3.90 (аудит, п. 279): «Подходит тебе» в кабинете продавца — желания по его специализации с объяснением, почему показаны.
   Подбирает сервер (gimmi_match_feed): по совпавшим словам, а при включённом match_meaning — ещё и по смыслу. Файл по требованию (assist-entry-v164.js). */
(() => {
  'use strict';
  const E = gimmiCore.esc, SHOWN = 5;
  gimmiCore.style('match-feed-v164', `@layer screens{
    .match-feed-v164{margin:0 0 14px;scroll-margin-top:84px}
    #matches .match-feed-v164 h2{margin:0 0 8px;font-size:18px}
    .match-feed-v164 ul{list-style:none;margin:0;padding:0}
    .match-feed-item-v164{display:grid;gap:4px;padding:10px 0;border-top:1px solid var(--g-line)}
    .match-about-v164 span{overflow-wrap:anywhere}
    .match-feed-v164 [role=status]:empty{display:none}
    .has-feed-v164 :is(.match-ai-v159,.seller-ai-v159){display:none}
  }`);
  let feed = null, all = false, edit = false, work = null;
  const words = text => String(text || '').split(/[^\p{L}\p{N}]+/u);
  /* Сервер возвращает основы слов («ремонт», «iphon») — показываем слово целиком, как его написал покупатель или сам продавец. */
  function whole(stem, title) {
    const near = w => w.toLowerCase().replace(/ё/g, 'е').startsWith(stem.slice(0, Math.max(4, stem.length - 1)));
    return (words(title).find(near) || words(feed.about).find(near) || '').toLowerCase();
  }
  function reasons(item) {
    const found = [...new Set(item.words.map(s => whole(s, item.r.title)).filter(Boolean))].slice(0, 4);
    return [found.length ? 'Совпало: ' + found.join(', ') : 'Похоже по смыслу', item.city ? 'Твой город' : ''].filter(Boolean);
  }
  const card = item => gimmiCore.html`<li class="match-feed-item-v164"><button type="button" class="match-title-v159" data-action="match-open-v159" data-id="${item.r.id}">${item.r.title}</button>
    <span class="small muted">${[item.r.city, money(item.r.budget)].filter(Boolean).join(' · ')}</span><span class="match-tags">${reasons(item).map(t => gimmiCore.html`<span class="chip">${t}</span>`)}</span></li>`;
  function draw(note = '') {
    const page = document.getElementById('matches'), before = page?.querySelector('.match-controls');
    if (!before || !feed?.on) { document.getElementById('matchFeedV164')?.remove(); page?.classList.remove('has-feed-v164'); return; }
    page.classList.add('has-feed-v164'); // ручная «Проверка с ИИ» не нужна: подбор уже показан
    let box = document.getElementById('matchFeedV164');
    if (!box) { box = document.createElement('section'); box.id = 'matchFeedV164'; box.className = 'g-card g-card--flat match-feed-v164'; box.setAttribute('aria-label', 'Подходит тебе'); before.before(box); }
    const items = (feed.items || []).filter(i => typeof workspaceRequestVisible !== 'function' || workspaceRequestVisible(i.r));
    const field = document.getElementById('sellerSpecialization'); // прежнее поле: его текст хранился только на устройстве
    box.innerHTML = '<h2>Подходит тебе</h2>' + (edit || !feed.about
      ? `<form data-action-submit="match-about"><label class="fieldlabel" for="matchAboutV164">Чем ты занимаешься</label>
        <textarea class="field" id="matchAboutV164" name="about" rows="2" maxlength="400" placeholder="Например: ремонтирую телефоны и ноутбуки, продаю аксессуары">${E(feed.about || field?.value || '')}</textarea>
        <p class="small muted">Подберём открытые желания по этим словам. Описание видишь только ты; пустое поле отключает подбор.</p>
        <div class="row"><button type="submit" class="g-btn g-btn--s">Подобрать</button>${feed.about ? '<button type="button" class="g-btn g-btn--ghost g-btn--s" data-action="match-about-edit">Отмена</button>' : ''}</div></form>`
      : `<p class="small muted match-about-v164"><span>${E(feed.about)}</span> <button type="button" class="mini-link" data-action="match-about-edit">Изменить</button></p>
        ${items.length ? `<ul>${items.slice(0, all ? 20 : SHOWN).map(card).join('')}</ul>${items.length > SHOWN ? `<button type="button" class="g-btn g-btn--ghost g-btn--s" data-action="match-feed-more" aria-expanded="${all}">${all ? 'Свернуть' : 'Показать ещё ' + (items.length - SHOWN)}</button>` : ''}`
          : '<p class="small">Пока подходящих желаний нет. Как только появятся — покажем здесь.</p>'}`)
      + `<p class="small" role="status">${E(note)}</p>`;
  }
  async function load() {
    const stamp = accountStampV29(), { data, error } = await db.rpc('gimmi_match_feed');
    if (error) throw error;
    if (accountCurrentV29(stamp)) feed = data;
  }
  async function open() {
    if (work) return work;
    try { work = load(); await work; draw(); }
    finally { work = null; }
  }
  gimmiCore.actions.on('match-about', async (form, event) => {
    event.preventDefault();
    const text = form.elements.about.value.trim(), button = form.querySelector('[type=submit]');
    if (text && text.length < 8) { toast('Опиши подробнее — хотя бы 8 знаков'); return form.elements.about.focus(); }
    button.disabled = true;
    try {
      const { error } = await db.rpc('gimmi_seller_about', { p_text: text });
      if (error) throw error;
      const field = document.getElementById('sellerSpecialization');
      if (field) { field.value = ''; saveSellerSpecialization(); } // теперь текст — в аккаунте
      edit = false; all = false;
      await load();
      draw(text ? '' : 'Подбор отключён');
      document.getElementById('matchFeedV164')?.scrollIntoView({ block: 'start' }); // форма короче списка: без этого начало списка уходит под шапку
    } catch (e) { button.disabled = false; toast('Не удалось сохранить: ' + gimmiCore.humanError(e)); }
  });
  gimmiCore.actions.on('match-about-edit', () => { edit = !edit; draw(); document.getElementById('matchAboutV164')?.focus(); });
  gimmiCore.actions.on('match-feed-more', () => { all = !all; draw(); document.querySelector('#matchFeedV164 [data-action="match-feed-more"]')?.focus(); });
  document.addEventListener('gimmi:account', () => { feed = null; edit = false; all = false; draw(); });
  window.gimmiAssist = { ...window.gimmiAssist, match_feed: open };
})();
