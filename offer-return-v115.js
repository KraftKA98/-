/* Гимми 115 — продавец, пришедший по ссылке на желание, после входа возвращается в ту же карточку.
   Запоминается только идентификатор желания (в этом браузере, не в адресе). Предложение отправляет человек сам. */
(() => {
  'use strict';
  const KEY = 'gimi_offer_return_v115', TTL = 2 * 3600 * 1000, WAIT_TTL = 24 * 3600 * 1000;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const signedIn = () => typeof user !== 'undefined' && !!user;
  const overlayOpen = () => !!document.getElementById('overlay')?.classList.contains('show');
  const safe = gimmiCore.esc;
  const preview = title => { const text = String(title || '').replace(/\s+/g, ' ').trim(); return text.length > 60 ? text.slice(0, 57).trimEnd() + '…' : text; };
  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!saved) return null;
      const age = Date.now() - Number(saved.at);
      if (!UUID.test(String(saved.id)) || !(age >= -60000 && age < (saved.wait ? WAIT_TTL : TTL))) { localStorage.removeItem(KEY); return null; }
      return saved;
    } catch { return null; }
  }
  function write(saved) { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* хранилище недоступно */ } }
  function drop() { try { localStorage.removeItem(KEY); } catch { /* хранилище недоступно */ } }
  async function emailMark(email) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('gimi115:' + String(email || '').trim().toLowerCase()));
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    } catch { return ''; }
  }
  const waiting = key => { try { return !!localStorage.getItem(key); } catch { return false; } };

  /* Гость нажал «Предложить вариант»: запоминаем желание и объясняем, зачем вход. */
  /* ГИММИ 159 (AUDIT-023): подписчики offer:open / offer:opened вместо обёртки openOffer. */
  gimmiCore.hooks.on('offer:open', ctx => {
    if (signedIn() || !UUID.test(String(ctx.id))) return;
    ctx.guestV115 = true;
    write({ id: ctx.id, at: Date.now(), wait: '' });
  }, { order: 110, module: 'offer-return-v115' });
  gimmiCore.hooks.on('offer:opened', ({ id, guestV115 }) => {
    if (!guestV115) return;
    const wish = typeof requests !== 'undefined' ? requests.find(item => item.id === id) : null;
    const lead = document.querySelector('#modal .auth-lead-v65');
    if (lead) {
      lead.dataset.offerReturnV115 = '1';
      lead.textContent = wish?.title ? 'Войди, чтобы предложить вариант по желанию “' + preview(wish.title) + '”' : 'Войди, чтобы предложить вариант';
      let note = lead.parentNode.querySelector('.auth-draft-v113');
      if (!note) { note = document.createElement('p'); note.className = 'auth-draft-v113'; lead.after(note); }
      note.textContent = 'После входа вернём тебя в эту карточку. Предложение отправляешь ты сам.';
    }
  }, { order: 110, module: 'offer-return-v115' });

  /* Регистрация с подтверждением почты: объясняем, как вернуться. */
  let actedHere = /[#&]access_token=/.test(location.hash);
  const authSubmitBase = authSubmit;
  authSubmit = async function (event) {
    const signup = event?.submitter?.value === 'signup';
    const email = signup ? String(new FormData(event.target).get('email') || '') : '';
    if (!signup) actedHere = true;
    const result = await authSubmitBase.apply(this, arguments);
    if (signup && signedIn()) actedHere = true;
    const saved = read();
    if (signup && saved && !signedIn()) {
      write({ ...saved, wait: await emailMark(email), at: Date.now() });
      if (!overlayOpen()) modal({
        title: 'Подтверди почту',
        body: `<p>Мы отправили письмо со ссылкой для подтверждения.</p>
<p>Открой ссылку из письма <strong>на этом же устройстве и в этом же браузере</strong> — вернём тебя в карточку желания, чтобы ты мог предложить свой вариант.</p>
<p class="small muted">На другом устройстве карточку нужно будет открыть заново по той же ссылке.</p>
<button class="btn block" type="button" onclick="closeModal()">Понятно</button>`
      });
    }
    return result;
  };

  function gone() {
    modal({
      title: 'Желание недоступно',
      body: `<p>Это желание закрыто, скрыто или удалено — предложить вариант по нему уже нельзя.</p>
<button class="btn block" type="button" data-main-action-v51 onclick="closeModal();navigate('catalog')">Смотреть другие желания</button>`
    });
  }
  window.gimiWishGoneV115 = gone;

  let lastUser = null, timer = 0;
  async function restore(expected, tries = 0) {
    clearTimeout(timer);
    if (!signedIn() || user.id !== expected) return;
    const saved = read();
    if (!saved) return;
    if (saved.wait && saved.wait !== await emailMark(user.email)) { drop(); return; } /* карточку ждал другой аккаунт */
    if (!signedIn() || user.id !== expected) return;
    const again = () => { if (tries < 600) timer = setTimeout(() => restore(expected, tries + 1), 500); };
    const ready = typeof profile !== 'undefined' && profile && profile.id === expected && typeof requests !== 'undefined';
    /* Черновик своего желания и «Хочу такое же» открываются первыми; карточка — после них. */
    /* Если открыто несколько вкладок, карточку возвращает та, где человек вошёл (форма входа или ссылка из письма); остальные ждут пару секунд. */
    if ((!actedHere && tries < 6) || document.visibilityState === 'hidden') return again();
    if (overlayOpen() || waiting('gimi_first_wish_v113') || waiting('gimi_same_return_v108') || (!ready && tries < 16)) return again();
    let wish = requests.find(item => item.id === saved.id);
    if (!wish && typeof db !== 'undefined' && db) {
      try { const { data } = await db.from('requests').select('*').eq('id', saved.id).maybeSingle(); if (data && !data.is_hidden) { requests.push(data); wish = data; } } catch { /* сообщение ниже */ }
      if (!signedIn() || user.id !== expected) return;
      if (overlayOpen()) return again();
    }
    drop();
    if (!wish || wish.is_hidden) return gone();
    navigate('catalog');
    showRequest(saved.id);
    const own = wish.buyer_id === user.id;
    const accepts = wish.status === 'open' && (typeof requestIsCurrent !== 'function' || requestIsCurrent(wish));
    if (own || !accepts) {
      const body = document.querySelector('#modal .modalbody') || document.querySelector('#modal');
      const note = document.createElement('div');
      note.className = 'notice'; note.dataset.offerNoteV115 = '';
      note.textContent = own ? 'Это твоё желание: предложения по нему присылают продавцы.' : 'Это желание уже закрыто — новые предложения по нему не принимаются.';
      const head = document.querySelector('#modal .modalhead');
      if (head) head.after(note); else body?.prepend(note);
      return;
    }
    /* Открываем форму ответа. Ничего не отправляется, пока человек сам не нажмёт кнопку. */
    setTimeout(() => { if (signedIn() && user.id === expected) openOffer(saved.id); }, 400);
  }
  /* ГИММИ 157.5 (CL2-PERF-05): смена аккаунта — по событию gimmi:account, редкий опрос остаётся страховкой. */
  const tickV157 = () => {
    const id = signedIn() ? user.id : null;
    if (id === lastUser) return;
    lastUser = id;
    clearTimeout(timer);
    if (id) restore(id);
  };
  document.addEventListener('gimmi:account', () => setTimeout(tickV157, 0));
  setInterval(tickV157, 10000); /* ГИММИ 158 (AUDIT-027): смена аккаунта — по событию, опрос только страховка */
})();
