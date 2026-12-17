/* Гимми 113 — первое желание гостя переживает вход и регистрацию.
   Текст и выбранные поля лежат только в этом браузере (localStorage): не в адресе, не в журналах, не на сервере.
   После входа открывается обычная форма нового желания; публикует человек сам. */
(() => {
  'use strict';
  const KEY = 'gimi_first_wish_v113', TTL = 24 * 3600 * 1000, SAME_KEY = 'gimi_same_return_v108';
  const signedIn = () => typeof user !== 'undefined' && !!user;
  const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const overlayOpen = () => !!document.getElementById('overlay')?.classList.contains('show');
  const heroInput = () => document.getElementById('wishInputV64');

  function read() {
    try {
      const draft = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!draft) return null;
      const age = Date.now() - Number(draft.at);
      if (typeof draft.title !== 'string' || !(age >= -60000 && age < TTL)) { localStorage.removeItem(KEY); return null; }
      return draft;
    } catch { return null; }
  }
  function write(draft) { try { localStorage.setItem(KEY, JSON.stringify(draft)); return true; } catch { return false; } }
  function drop() { try { localStorage.removeItem(KEY); } catch { /* хранилище недоступно */ } }
  function fromPrefill(prefill) {
    const budget = Number(prefill?.budget);
    const draft = {
      title: clean(prefill?.title, 120),
      category: typeof isKnownCategory === 'function' && isKnownCategory(prefill?.category) ? String(prefill.category) : '',
      city: clean(prefill?.city, 80),
      budget: Number.isFinite(budget) && budget > 0 && budget <= 1e9 ? Math.round(budget) : 0
    };
    return draft.title || draft.category || draft.city || draft.budget ? draft : null;
  }
  const preview = title => { const text = clean(title, 120); return text.length > 60 ? text.slice(0, 57).trimEnd() + '…' : text; };
  async function emailMark(email) {
    try {
      const bytes = new TextEncoder().encode('gimi113:' + String(email || '').trim().toLowerCase());
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    } catch { return ''; }
  }

  /* ---------- Экран входа объясняет, зачем он открылся ---------- */
  function paintLead() {
    const draft = signedIn() ? null : read();
    const lead = document.querySelector('#modal .auth-lead-v65');
    if (!draft || !lead || lead.dataset.firstWishV113) return;
    lead.dataset.firstWishV113 = '1';
    lead.textContent = draft.title ? 'Войди, чтобы опубликовать желание “' + preview(draft.title) + '”' : 'Войди, чтобы опубликовать желание';
    const note = document.createElement('p');
    note.className = 'auth-draft-v113';
    note.textContent = 'Черновик сохранён в этом браузере. После входа откроем его — публикуешь ты сам.';
    lead.after(note);
  }
  const openAuthBase = openAuth;
  openAuth = function () { const result = openAuthBase.apply(this, arguments); paintLead(); return result; };

  /* Гость открывает форму желания: запоминаем введённое и показываем вход. */
  const openEditorBase = openRequestEditor;
  let restoring = false, blocked = '';
  openRequestEditor = function (id = null, prefill = {}) {
    if (!signedIn() && !id) {
      const draft = fromPrefill(prefill);
      if (draft) write({ ...draft, at: Date.now(), wait: '' });
    } else if (signedIn() && !id && !restoring) {
      /* Прежний механизм главной открывает форму только с текстом и раньше, чем загрузится профиль.
         Пока черновик ждёт восстановления, форму с этим же текстом открывает только restore(). */
      const draft = read();
      if (draft && draft.title && clean(prefill?.title, 120) === draft.title) { restore(user.id); return; }
      /* Текст, который ждал другой аккаунт, этому пользователю не подставляем. */
      if (blocked && clean(prefill?.title, 120) === blocked) { blocked = ''; return; }
    }
    return openEditorBase.apply(this, arguments);
  };

  /* Строка желания на главной: правка обновляет черновик, очистка удаляет его; после обновления страницы текст на месте. */
  function bindHero() {
    const input = heroInput();
    if (!input || input.dataset.firstWishV113) return;
    input.dataset.firstWishV113 = '1';
    input.addEventListener('input', () => {
      if (signedIn()) return;
      const draft = read();
      if (!draft) return;
      const text = clean(input.value, 120);
      if (!text && !draft.category && !draft.city && !draft.budget) drop();
      else write({ ...draft, title: text, at: Date.now() });
    });
    const draft = read();
    if (draft?.title && !input.value) input.value = draft.title;
  }

  /* ---------- Регистрация с подтверждением почты ---------- */
  const authSubmitBase = authSubmit;
  authSubmit = async function (event) {
    const signup = event?.submitter?.value === 'signup';
    const email = signup ? String(new FormData(event.target).get('email') || '') : '';
    const result = await authSubmitBase.apply(this, arguments);
    if (signedIn()) actedHere = true; /* вход выполнен в этой вкладке */
    const draft = read();
    /* Окно закрылось, но входа нет: Supabase ждёт подтверждения почты. */
    if (signup && draft && !signedIn() && !overlayOpen()) {
      write({ ...draft, wait: await emailMark(email), at: Date.now() });
      const safe = typeof esc === 'function' ? esc : (s => String(s).replace(/[&<>"']/g, ''));
      modal({
        title: 'Подтверди почту',
        body: `<p>Мы отправили письмо со ссылкой для подтверждения.</p>
<p>Черновик желания${draft.title ? ' “' + safe(preview(draft.title)) + '”' : ''} сохранён в этом браузере. Открой ссылку из письма <strong>на этом же устройстве и в этом же браузере</strong> — черновик откроется сам, а публиковать его будешь ты.</p>
<p class="small muted">На другом устройстве или в другом браузере черновика не будет: там желание нужно ввести заново.</p>
<button class="btn block" type="button" onclick="closeModal()">Понятно</button>`
      });
    }
    return result;
  };

  /* ---------- После входа возвращаем человека в черновик ---------- */
  /* v116: после подтверждения почты вход «видят» все открытые вкладки сайта. Черновик открывает та, где человек вошёл
     (вкладка из письма или вкладка с формой входа); остальные ждут несколько секунд и не перехватывают его. */
  let actedHere = /[#&]access_token=/.test(location.hash);
  let lastUser = null, timer = 0;
  async function restore(expected, tries = 0) {
    clearTimeout(timer);
    if (!signedIn() || user.id !== expected) return;
    const draft = read();
    if (!draft) return;
    if ((!actedHere && tries < 8) || document.visibilityState === 'hidden') { timer = setTimeout(() => restore(expected, tries + 1), 500); return; }
    if (draft.wait && draft.wait !== await emailMark(user.email)) { blocked = draft.title; drop(); return; } /* черновик ждал другой аккаунт */
    if (!signedIn() || user.id !== expected) return;
    let sameWaiting = false;
    try { sameWaiting = !!localStorage.getItem(SAME_KEY); } catch { /* хранилище недоступно */ }
    /* Ждём профиль (из него форма берёт город), но не дольше нескольких секунд. */
    const profileReady = typeof profile !== 'undefined' && profile && profile.id === expected;
    if (overlayOpen() || sameWaiting || (!profileReady && tries < 12) || typeof requestEditorState !== 'undefined' && requestEditorState?.busy) {
      if (tries < 1200) timer = setTimeout(() => restore(expected, tries + 1), 500);
      return;
    }
    const prefill = { title: draft.title };
    if (draft.category) prefill.category = draft.category;
    if (draft.city) prefill.city = draft.city;
    if (draft.budget) prefill.budget = draft.budget;
    restoring = true;
    try { openRequestEditor(null, prefill); } finally { restoring = false; }
    const field = document.querySelector('#modal form input[name=title]');
    if (!field) { if (tries < 1200) timer = setTimeout(() => restore(expected, tries + 1), 500); return; }
    drop(); /* дальше черновик живёт в форме этого аккаунта */
    const input = heroInput();
    if (input && clean(input.value, 120) === draft.title) input.value = '';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    if (typeof toast === 'function') toast('Черновик восстановлен. Проверь его и опубликуй, когда будешь готов');
  }
  /* ГИММИ 157.5 (CL2-PERF-05): смена аккаунта — по событию gimmi:account, редкий опрос остаётся страховкой. */
  const tickV157 = () => {
    bindHero();
    const id = signedIn() ? user.id : null;
    if (id === lastUser) return;
    lastUser = id;
    clearTimeout(timer);
    if (id) restore(id);
    else { const input = heroInput(), draft = read(); if (input && draft?.title && !input.value) input.value = draft.title; }
  };
  document.addEventListener('gimmi:account', () => setTimeout(tickV157, 0));
  setInterval(tickV157, 1000);
  bindHero();
})();
