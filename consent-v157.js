/* ГИММИ 157.3.0 · CL2-LAW-02, CL2-LAW-10
   1) После входа — строка о новых редакциях. 164.3.85 (аудит, п. 205): действие просим только там, где оно нужно.
      `pending` (существенно изменилось соглашение или правила, изменилось Согласие, старый аккаунт) — окно с нужными
      отметками, запись «принял»; `notices` (Политика, мелкие правки) — только сообщение, запись «уведомлён».
   2) В настройках профиля — «Распространение персональных данных»: фото профиля гостям и показ желаний
      на страницах для поисковиков. Каждое изменение пишется в журнал согласий. */
(() => {
  'use strict';
  const LATER = 'gimmi-consent-later-v157';
  const DOCS = ['terms', 'rules', 'consent', 'privacy'];
  let checking = false, checkedFor = '';

  const later = id => { try { return sessionStorage.getItem(LATER) === id; } catch { return false; } };
  const setLater = id => { try { sessionStorage.setItem(LATER, id); } catch { /* хранилище недоступно */ } };

  /* Регистрация по телефону и через VK ID: галочки поставлены в форме — фиксируем их на сервере после входа. */
  window.gimmiConsentAcceptV157 = async source => {
    try { await db.rpc('gimmi_consent_accept_v157', { p_docs: DOCS, p_source: source }); } catch { /* окно при следующем входе */ }
  };

  async function check() {
    const id = user?.id;
    if (!id || checking || checkedFor === id || later(id) || typeof db === 'undefined' || !db) return;
    checking = true;
    try {
      const { data, error } = await db.rpc('gimmi_consent_status_v157');
      if (error || user?.id !== id) return;
      checkedFor = id;
      const notices = Array.isArray(data?.notices) ? data.notices : [];
      if (Array.isArray(data?.pending) && data.pending.length) bar(id, data.pending, data.never === true, notices);
      else if (notices.length) noticeBar(id, notices);
    } catch { /* сеть: проверим при следующем обновлении */ }
    finally { checking = false; }
  }

  /* Не перекрываем работу окном: сверху появляется строка, окно открывается по кнопке. */
  // ГИММИ 158 (AUDIT-049): у аккаунта без единого согласия кнопки «Позже» нет — без согласия обработка не может продолжаться.
  function strip(text, closeLabel) {
    if (document.querySelector('[data-consent-bar-v157]')) return null;
    const header = document.querySelector('body > header, header');
    if (!header) return null;
    const box = document.createElement('div');
    box.className = 'consent-bar-v157'; box.dataset.consentBarV157 = ''; box.setAttribute('role', 'status');
    box.innerHTML = gimmiCore.html`<span>${text}</span><button type="button" class="btn" data-consent-open-v157>Посмотреть</button><button type="button" class="consent-x-v157" data-consent-later-v157 aria-label="${closeLabel}">×</button>`;
    header.after(box);
    return box;
  }
  function bar(id, pending, never = false, notices = []) {
    const box = strip('Мы обновили документы ГИММИ. Посмотри и прими новую редакцию.', 'Напомнить позже');
    if (!box) return;
    box.querySelector('[data-consent-open-v157]').addEventListener('click', () => showDocsV157(id, pending, never, notices));
    if (never) box.querySelector('[data-consent-later-v157]')?.remove();
    else box.querySelector('[data-consent-later-v157]')?.addEventListener('click', () => { setLater(id); box.remove(); });
  }
  const dropBar = () => document.querySelector('[data-consent-bar-v157]')?.remove();

  /* ---------- Сообщение о новой редакции: ничего принимать не нужно ---------- */
  const NAMES = { terms: 'соглашение', rules: 'правила площадки', privacy: 'Политику обработки данных', consent: 'согласие на обработку' };
  const day = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? new Date(d + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const link = d => gimmiCore.html`<a href="./${d.doc}.html" target="_blank" rel="noopener">${d.title}</a>`;
  function noticeBar(id, notices) {
    const box = strip('Мы обновили ' + notices.map(d => NAMES[d.doc] || d.title).join(', ') + '. Принимать ничего не нужно.', 'Понятно, скрыть');
    if (!box) return;
    box.dataset.consentNoticeV164 = '';
    const seen = () => {
      dropBar();
      db.rpc('gimmi_consent_seen', { p_docs: notices.map(d => d.doc) })
        .then(({ error }) => { if (error) throw error; })
        .catch(e => gimmiCore.report('consent-seen', 'consent-v157', e)); // не записалось — сообщение придёт при следующем входе
    };
    box.querySelector('[data-consent-later-v157]').addEventListener('click', seen);
    box.querySelector('[data-consent-open-v157]').addEventListener('click', () => {
      modal({
        title: 'Мы обновили документы',
        body: gimmiCore.html`<div class="consent-v157" data-consent-notice-v164><p>Это сообщение для сведения: принимать ничего не нужно. Что изменилось — в начале документа.</p>
<ul>${gimmiCore.html.raw(notices.map(d => gimmiCore.html`<li>${link(d)} — редакция от ${day(d.revision)}${d.effective && d.effective !== d.revision ? ', действует с ' + day(d.effective) : ''}</li>`).join(''))}</ul>
<button class="btn block" type="button" data-consent-seen-v164>Понятно</button></div>`.toString()
      });
      document.querySelector('#modal [data-consent-seen-v164]')?.addEventListener('click', () => { closeModal(); seen(); });
    });
  }

  function showDocsV157(id, pending, never = false, notices = []) {
    const need = new Set(pending.map(d => d.doc)), rules = need.has('terms') || need.has('rules');
    const when = day(pending.map(d => d.revision).sort().pop());
    const start = day(pending.map(d => d.effective).filter(d => d && d > new Date().toISOString().slice(0, 10)).sort().pop());
    const also = notices.filter(d => d.doc !== 'privacy');
    modal({
      title: 'Мы обновили документы',
      body: `<form class="consent-v157" data-consent-form-v157>
<p>Редакция${when ? ' от ' + when : ''}${start ? ', действует с ' + start : ''}${when || start ? '' : '.'} Что изменилось — в начале каждого документа.</p>
${rules ? '<label class="auth-consent-v65"><input type="checkbox" name="terms" required><span>Принимаю <a href="./terms.html" target="_blank" rel="noopener">пользовательское соглашение</a> и <a href="./rules.html" target="_blank" rel="noopener">правила площадки</a>; мне исполнилось 18 лет</span></label>' : ''}
${need.has('consent') ? '<label class="auth-consent-v65"><input type="checkbox" name="consent" required><span>Даю согласие на обработку моих персональных данных на условиях <a href="./consent.html" target="_blank" rel="noopener">Согласия</a></span></label>' : ''}
<p class="auth-policy-v157">Как мы обрабатываем данные — <a href="./privacy.html" target="_blank" rel="noopener">Политика обработки персональных данных</a>${also.length ? '. Ещё обновили: ' + also.map(link).join(', ') : ''}</p>
<button class="btn block" type="submit">Принять</button>
<button class="btn ghost block" type="button" data-consent-later-v157>Напомнить позже</button>
</form>`
    });
    const form = document.querySelector('#modal [data-consent-form-v157]');
    form?.addEventListener('submit', async event => {
      event.preventDefault();
      if (user?.id !== id) return;
      const button = form.querySelector('[type=submit]');
      button.disabled = true;
      try {
        const { error } = await db.rpc('gimmi_consent_accept_v157', { p_docs: [...(rules ? ['terms', 'rules'] : []), ...(need.has('consent') ? ['consent'] : [])], p_source: 'prompt' });
        if (error) throw error;
        if (user?.id === id) { dropBar(); closeModal(); toast('Спасибо! Документы приняты'); }
      } catch (error) { toast(error.message || 'Не удалось сохранить. Попробуй ещё раз'); button.disabled = false; }
    });
    if (never) form?.querySelector('[data-consent-later-v157]')?.remove();
    else form?.querySelector('[data-consent-later-v157]')?.addEventListener('click', () => { setLater(id); dropBar(); closeModal(); });
  }

  /* ---------- Распространение персональных данных ---------- */
  async function openPublicity() {
    if (!requireAuth()) return;
    const id = user.id;
    let state = { photo_guests: false, seo: false };
    const same = gimmiCore.same('Распространение персональных данных'); // новый аудит, п. 533
    try { const { data, error } = await db.rpc('gimmi_publicity_v157'); if (error) throw error; if (data) state = data; }
    catch (error) { same(1); toast(error.message || 'Не удалось загрузить настройки'); return; }
    if (!same()) return;
    modal({
      title: 'Распространение персональных данных',
      body: `<form class="consent-v157" data-publicity-form-v157>
<p>Выбери, что разрешаешь показывать всем. Без отметок оба разрешения отключены. Для отзыва сними отметку и сохрани выбор.</p>
<label class="auth-consent-v65"><input type="checkbox" name="photo"${state.photo_guests ? ' checked' : ''}><span>Разрешаю показывать фото профиля гостям</span></label>
<label class="auth-consent-v65"><input type="checkbox" name="seo"${state.seo ? ' checked' : ''}><span>Разрешаю страницы моих открытых желаний для поисковиков без имени и фото</span></label>
<p class="auth-policy-v157"><a href="./publicity.html" target="_blank" rel="noopener">Согласие на распространение, условия и запреты</a>. Отказ не скрывает желание из ленты. Поиск обновляется с задержкой.</p>
<button class="btn block" type="submit">Сохранить выбор</button>
</form>`
    });
    const form = document.querySelector('#modal [data-publicity-form-v157]');
    form?.addEventListener('submit', async event => {
      event.preventDefault();
      if (user?.id !== id) return;
      const button = form.querySelector('[type=submit]');
      button.disabled = true;
      try {
        const { error } = await db.rpc('gimmi_publicity_save', { p_photo_guests: form.elements.photo.checked, p_seo: form.elements.seo.checked, p_revision: '2026-12-20' });
        if (error) throw error;
        if (user?.id === id) { closeModal(); toast('Настройки сохранены'); }
      } catch (error) { toast(error.message || 'Не удалось сохранить'); button.disabled = false; }
    });
  }
  window.openPublicityV157 = openPublicity;

  const baseSettings = openProfileSettingsV36;
  openProfileSettingsV36 = function () {
    const result = baseSettings.apply(this, arguments);
    const box = document.querySelector('#modal .security-v144');
    if (user && box && !box.querySelector('[data-publicity-open-v157]')) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'btn ghost block'; button.dataset.publicityOpenV157 = '';
      button.textContent = '👁️ Что видно без входа';
      box.append(button);
    }
    if (user) groupSettings();
    return result;
  };
  /* 164.3.21 (аудит, п. 076): настройки — три группы («Профиль», «Приватность и безопасность», «Аккаунт»),
     технические кнопки (проверка подключения, очистка вложений) — в «О приложении». Кнопки переносятся как есть,
     их обработчики не меняются; незнакомые элементы остаются на своих местах. */
  const groupSettings = () => {
    const m = document.getElementById('modal'), sec = m?.querySelector('[data-workspace-private]');
    if (!sec || sec.dataset.groupsV164) return;
    sec.dataset.groupsV164 = '1';
    const pick = sel => [...m.querySelectorAll(sel)];
    const group = (title, nodes) => {
      if (!nodes.length) return null;
      const box = document.createElement('section'), h = document.createElement('h3'), list = document.createElement('div');
      box.className = 'settings-account-v157 settings-group-v164'; box.setAttribute('aria-label', title); h.textContent = title;
      list.className = 'profile-menu-grid'; list.append(...nodes); box.append(h, list); return box;
    };
    const profile = group('Профиль', [...pick('[data-on-click^="openEditProfile"]'), ...pick('[data-corp-seller-v145]')]);
    const privacy = group('Приватность и безопасность', pick('[data-mfa-open-v144],[data-action="sec-open"],[data-publicity-open-v157],[data-on-click^="openCommunicationV40"],[data-on-click^="openBlockedUsers"]'));
    sec.prepend(...[profile, privacy].filter(Boolean));
    const account = sec.querySelector('.settings-account-v157:not(.settings-group-v164)');
    if (account) {
      const grid = account.querySelector('.profile-menu-grid') || account;
      const exp = m.querySelector('[data-export-v144]'), out = m.querySelector('.profile-footer [data-on-click^="signOut"]');
      grid.prepend(...[exp, out].filter(Boolean));
      for (const n of [m.querySelector('.profile-footer'), m.querySelector('[data-last-login-v164]')]) if (n) account.append(n);
      (privacy || profile || sec.firstChild)?.after?.(account);
    }
    const about = m.querySelector('[data-about-v156]');
    if (about) about.append(...pick('[data-on-click^="cleanUnsentFilesV30"]'), ...pick(':scope > button.btn'));
    for (const n of sec.querySelectorAll('.security-v144,.profile-menu-grid')) if (!n.children.length) n.remove();
  };
  document.addEventListener('click', event => { if (event.target.closest?.('[data-publicity-open-v157]')) void openPublicity(); });

  /* ГИММИ 159 (AUDIT-023): подписчик refresh:done вместо обёртки refreshAll. */
  gimmiCore.hooks.on('refresh:done', () => { if (!user || checkedFor && checkedFor !== user.id) { dropBar(); checkedFor = ''; } setTimeout(() => void check(), 1200); }, { order: 180, module: 'consent-v157' });
})();
