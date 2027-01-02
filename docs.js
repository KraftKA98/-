/* Гимми — страницы документов: тема как в приложении (тот же ключ на устройстве), оглавление и кнопка «Наверх». */
(() => {
  const KEY = 'gimi-theme-v78', root = document.documentElement;
  /* 164.3.57 (аудит, п. 002): пока человек сам не выбрал, документы следуют настройке системы — как приложение. */
  const read = () => { const choice = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })(); return choice ? choice === 'dark' : !!window.matchMedia?.('(prefers-color-scheme: dark)').matches; };
  const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4l1.4-1.4M17 7l1.4-1.4"/></svg>';
  let button = null;
  function apply(dark) {
    root.dataset.theme = dark ? 'dark' : 'light'; // 164.3.58: явный «light» — иначе общий слой brand-v164.css взял бы тёмную палитру системы
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = dark ? '#0f1512' : '#f4f1e8';
    if (button) { button.setAttribute('aria-pressed', String(dark)); button.setAttribute('aria-label', dark ? 'Светлый экран' : 'Тёмный экран'); button.title = dark ? 'Светлый экран' : 'Тёмный экран'; button.innerHTML = dark ? SUN : MOON; }
  }
  apply(read());                                   /* до отрисовки — без вспышки светлой темы */
  root.classList.add('doc-js');                    /* п. 615: стили чтения на телефоне включаются только вместе со скриптом */
  document.addEventListener('DOMContentLoaded', () => {
    button = document.getElementById('docTheme');
    if (button) { button.hidden = false; button.addEventListener('click', () => { const dark = root.dataset.theme !== 'dark'; apply(dark); try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch { /* без хранилища выбор живёт до перезагрузки */ } }); }
    apply(read());
    /* Оглавление: на широком экране всегда раскрыто сбоку, на телефоне — сворачивается и закрывается после перехода. */
    const toc = document.querySelector('details.toc'), wide = window.matchMedia('(min-width:1080px)');
    if (toc) {
      const sync = () => { if (wide.matches) toc.open = true; };
      sync(); wide.addEventListener?.('change', sync);
      toc.addEventListener('click', event => { if (event.target.closest('a') && !wide.matches) toc.open = false; });
      window.addEventListener('beforeprint', () => { toc.open = true; });
    }
    const older = document.querySelector('details.older');
    if (older) window.addEventListener('beforeprint', () => { older.open = true; });
    /* LAW-005: какая редакция действует сегодня (день — московский). */
    const line = document.querySelector('.doc-today');
    if (line) {
      const day = d => new Date(d + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
      const now = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Moscow' }), from = line.dataset.from, soon = now < from;
      const old = JSON.parse(line.dataset.before).filter(e => e.from <= now).pop();
      if (!soon) line.textContent = `Сегодня действует эта редакция — с ${day(from)}`;
      else if (old) {
        const link = document.createElement('a'); link.href = './' + old.pdf; link.textContent = `редакция от ${day(old.of)}`;
        if ('newAtOnce' in line.dataset) line.append('Для новых согласий сегодня действует этот текст. Для данных, переданных раньше, — ', link, ` до ${day(from)} или до твоего нового согласия`);
        else line.append('Сегодня действует ', link, ` Ниже — новая, она начнёт действовать ${day(from)}`);
      }
      line.hidden = !line.textContent;
    }
    const nav = document.querySelector('nav.docs'), more = document.getElementById('docMore');
    if (nav && more) more.addEventListener('click', () => { const all = nav.classList.toggle('all'); more.setAttribute('aria-expanded', String(all)); more.textContent = all ? 'Свернуть' : 'Другие документы'; });
    const article = document.querySelector('article'), heads = article ? [...article.querySelectorAll('h2[id]')] : [];
    if (heads.length) reader(article, heads, toc);
    const top = document.getElementById('docTop');
    if (top) {
      const show = () => { top.hidden = window.scrollY < 600; };
      window.addEventListener('scroll', show, { passive: true }); show();
      top.addEventListener('click', () => window.scrollTo({ top: 0 }));
    }
  });
  /* Новый аудит, п. 615: длинный документ на телефоне. Сверху полоса «Раздел 9 из 20 · название» с поиском и кнопкой «Разделы»
     (список снизу, текущий отмечен). Полоса уходит, пока человек листает вниз, и возвращается, когда он остановился или листает вверх.
     Текст документа не меняется: найденное подсвечивается метками, которые убираются при закрытии поиска и перед печатью.
     Видна полоса только на узком экране — это решает docs.css. */
  function reader(article, heads, toc) {
    const phone = window.matchMedia('(max-width:666px)');
    const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text) node.textContent = text; return node; };
    const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    const btn = (cls, label, html) => { const b = el('button', cls); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; b.innerHTML = html; return b; };
    const bar = el('div', 'doc-bar off'), at = el('div', 'doc-bar-at'), small = el('small'), name = el('b');
    const findBtn = btn('', 'Поиск по документу', icon('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16.5 16.5 20 20')), tocBtn = el('button', 'doc-bar-toc', 'Разделы');
    const form = el('form', 'doc-find'), input = el('input'), count = el('span', 'doc-find-n');
    const prev = btn('', 'Предыдущее место', icon('M6 15l6-6 6 6')), next = btn('', 'Следующее место', icon('M6 9l6 6 6-6')), shut = btn('', 'Закрыть поиск', icon('M6 6l12 12M18 6 6 18'));
    bar.id = 'docBar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Разделы и поиск по документу');
    tocBtn.type = 'button'; form.setAttribute('role', 'search'); count.setAttribute('aria-live', 'polite');
    Object.assign(input, { type: 'search', id: 'docQuery', placeholder: 'Поиск', autocomplete: 'off', enterKeyHint: 'search' }); input.setAttribute('aria-label', 'Поиск по документу');
    at.append(small, name); form.append(input, count, prev, next, shut); bar.append(at, findBtn, tocBtn, form); (document.querySelector('main') || document.body).append(bar);

    /* Номер раздела — тот же, что в заголовке документа; «из» — номер последнего раздела. Раздел без номера (например, «Термины») показан названием. */
    const number = h => (h.textContent.trim().match(/^(\d+)\./) || [])[1], last = Math.max(0, ...heads.map(h => Number(number(h)) || 0));
    const docName = document.querySelector('nav.docs a[aria-current]')?.textContent || 'Документ', title = document.querySelector('h1')?.textContent || docName;
    const label = i => { if (i < 0) return [docName, title]; const text = heads[i].textContent.trim(), n = number(heads[i]);
      return last ? (n ? [`Раздел ${n} из ${last}`, text.replace(/^\d+\.\s*/, '')] : [docName, text]) : [`Раздел ${i + 1} из ${heads.length}`, text]; };
    const line = () => Math.max(116, bar.offsetHeight + 14);        /* заголовок выше этой черты — раздел уже читают (отступ якоря в docs.css — 114 px) */
    let aim = -1, shown = -2, lastY = window.scrollY, pin = 0, idle = 0, queued = false, finding = false, dialog = null;
    function current() {
      let i = -1; for (let k = 0; k < heads.length && heads[k].getBoundingClientRect().top <= line(); k++) i = k;
      /* Короткий последний раздел не может подняться к полосе: если пришли по ссылке на него и он виден — показываем его. */
      if (aim > i && window.innerHeight + window.scrollY >= root.scrollHeight - 2 && heads[aim].getBoundingClientRect().top < window.innerHeight) i = aim;
      return i;
    }
    function update() {
      queued = false; if (!phone.matches) return;
      const y = window.scrollY, past = article.getBoundingClientRect().top <= line(), i = current();
      if (i !== shown) { shown = i; [small.textContent, name.textContent] = label(i); }
      if (!past && !finding) bar.classList.add('off');
      else if (finding || performance.now() < pin || y < lastY - 4) bar.classList.remove('off');
      else if (y > lastY + 4) bar.classList.add('off');
      lastY = y;
    }
    const jump = () => { aim = heads.findIndex(h => '#' + h.id === decodeURIComponent(location.hash)); pin = performance.now() + 1200; update(); if (phone.matches && aim >= 0) { const top = heads[aim].getBoundingClientRect().top; if (top >= 0 && top < bar.offsetHeight + 6) window.scrollBy(0, top - bar.offsetHeight - 6); } };
    window.addEventListener('scroll', () => {
      if (!queued) { queued = true; requestAnimationFrame(update); }
      clearTimeout(idle); idle = setTimeout(() => { pin = performance.now() + 50; update(); }, 350);   /* остановился — полоса снова под рукой */
    }, { passive: true });
    window.addEventListener('hashchange', jump); window.addEventListener('resize', update);
    jump(); window.addEventListener('load', jump);

    /* «Разделы»: список снизу, текущий раздел отмечен. Где нет окна <dialog> — раскрываем обычное оглавление. */
    tocBtn.addEventListener('click', () => {
      if (!window.HTMLDialogElement) { if (toc) { toc.open = true; toc.scrollIntoView(); } return; }
      if (!dialog) {
        const head = el('div', 'doc-sheet-top'), close = btn('', 'Закрыть', icon('M6 6l12 12M18 6 6 18')), list = el('ol');
        dialog = el('dialog', 'doc-sheet'); dialog.setAttribute('aria-label', 'Разделы документа');
        heads.forEach(h => { const li = el('li'), a = el('a', '', h.textContent.trim()); a.href = '#' + h.id; li.append(a); list.append(li); });
        head.append(el('b', '', 'Разделы'), close); dialog.append(head, list); document.body.append(dialog);
        close.addEventListener('click', () => dialog.close());
        dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); else if (event.target.closest('a')) { dialog.close(); pin = performance.now() + 1200; } });
      }
      const now = current();
      dialog.querySelectorAll('a').forEach((a, i) => { if (i === now) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
      dialog.showModal(); dialog.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
    });

    /* Поиск: «е» и «ё» — одна буква, регистр не важен. Метки ставятся с конца текстового узла, чтобы не сбить позиции. */
    const norm = text => text.toLowerCase().replace(/ё/g, 'е');
    let hits = [], on = -1, typing = 0;
    function clear() {
      const parents = new Set();
      hits.forEach(m => { if (m.parentNode) { parents.add(m.parentNode); m.replaceWith(document.createTextNode(m.textContent)); } });
      parents.forEach(p => p.normalize()); hits = []; on = -1;
    }
    function go(i) {
      hits[on]?.classList.remove('on'); on = hits.length ? (i + hits.length) % hits.length : -1;
      prev.disabled = next.disabled = hits.length < 2;
      count.textContent = hits.length ? `${on + 1} из ${hits.length}` : norm(input.value.trim()).length > 1 ? 'Не найдено' : '';
      if (on >= 0) { hits[on].classList.add('on'); hits[on].scrollIntoView({ block: 'center' }); }
    }
    function find() {
      clear(); const q = norm(input.value.trim());
      if (q.length > 1) {
        const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT), nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        for (const node of nodes) {
          const text = norm(node.data), found = [];
          if (text.length !== node.data.length) continue;
          for (let from = text.lastIndexOf(q); from >= 0; from = from >= q.length ? text.lastIndexOf(q, from - q.length) : -1) {
            const part = node.splitText(from), mark = el('mark', 'doc-hit'); part.splitText(q.length); part.replaceWith(mark); mark.append(part); found.unshift(mark);
          }
          hits.push(...found);
        }
      }
      go(Math.max(0, hits.findIndex(m => m.getBoundingClientRect().top >= line())));   /* начинаем с места, где человек читает */
    }
    function closeFind() { if (!finding) return; finding = false; clearTimeout(typing); clear(); input.value = ''; count.textContent = ''; bar.classList.remove('find'); }
    findBtn.addEventListener('click', () => { finding = true; bar.classList.add('find'); prev.disabled = next.disabled = true; input.focus(); });
    input.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(find, 200); });
    input.addEventListener('keydown', event => { if (event.key === 'Escape') { closeFind(); findBtn.focus(); } });
    form.addEventListener('submit', event => { event.preventDefault(); clearTimeout(typing); if (hits.length && norm(input.value.trim()) === norm(hits[0].textContent)) go(on + 1); else find(); });
    prev.addEventListener('click', () => go(on - 1)); next.addEventListener('click', () => go(on + 1));
    shut.addEventListener('click', () => { closeFind(); findBtn.focus(); });
    /* Печать и широкий экран: без меток поиска и без открытого списка. */
    const reset = () => { closeFind(); if (dialog?.open) dialog.close(); };
    window.addEventListener('beforeprint', reset); phone.addEventListener?.('change', () => { if (!phone.matches) reset(); });
  }
  window.addEventListener('storage', event => { if (event.key === KEY) apply(read()); });
})();

// Та же панель и настройка, что на главной.
if(document.currentScript?.src){
 const vision=document.createElement('script');
 vision.src=new URL('vision-v164.js',document.currentScript.src).href;
 document.addEventListener('DOMContentLoaded',()=>document.body.append(vision),{once:true});
}
