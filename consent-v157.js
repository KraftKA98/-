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
  let checking = null, checkedFor = '', consentState = '';
  const state = (closedNotice = false) => {
    const current = checkedFor === accountStampV29() ? consentState : '';
    return closedNotice ? ({revoked:'На паузе — нужно согласие',resuming:'Обнови данные после принятия согласия',active:'Желание закрыто'})[current] || '' : current;
  };
  window.gimmiConsentStateV157 = state;
  function repaintNotices() {
    if (document.getElementById('noticePanelV36')) renderNotificationsV36();
    else window.gimmiNoticePast?.read();
  }

  const later = id => { try { return sessionStorage.getItem(LATER) === id; } catch { return false; } };
  const setLater = id => { try { sessionStorage.setItem(LATER, id); } catch { /* хранилище недоступно */ } };

  /* Регистрация по телефону и через VK ID: галочки поставлены в форме — фиксируем их на сервере после входа. */
  window.gimmiConsentAcceptV157 = async source => {
    try { await db.rpc('gimmi_consent_accept_v157', { p_docs: DOCS, p_source: source }); } catch { /* окно при следующем входе */ }
  };

  async function check(openRevoked = false) {
    const id = user?.id, stamp = accountStampV29();
    if (!id || checking?.stamp === stamp || (checkedFor === stamp && !openRevoked) || typeof db === 'undefined' || !db) return;
    const run = checking = { stamp };
    try {
      const { data, error } = await db.rpc('gimmi_consent_status_v157');
      if (error || !accountCurrentV29(stamp) || checking !== run) return;
      checkedFor = stamp;
      consentState = data?.revoked ? 'revoked' : 'active';
      repaintNotices();
      const notices = Array.isArray(data?.notices) ? data.notices : [];
      if (data?.revoked) {
        dropBar();
        bar(id, data.pending || [], true, notices, true);
        if (openRevoked) showDocsV157(id, data.pending || [], true, notices, true);
      } else if (later(id)) return;
      else if (Array.isArray(data?.pending) && data.pending.length) bar(id, data.pending, data.never === true, notices);
      else if (notices.length) noticeBar(id, notices);
    } catch { /* сеть: проверим при следующем обновлении */ }
    finally { if (checking === run) checking = null; }
  }

  /* Уведомление под шапкой, окно открывается по кнопке. */
  // ГИММИ 158 (AUDIT-049): у аккаунта без единого согласия кнопки «Позже» нет — без согласия обработка не может продолжаться.
  function strip(text, closeLabel) {
    if (document.querySelector('[data-consent-bar-v157]')) return null;
    const header = document.querySelector('body > header, header');
    if (!header) return null;
    // Если нижнюю полосу заняла капсула или подсказка, переносим уведомление
    // под шапку в поток, а не поверх заголовков и вкладок. Без них прежний
    // нижний вариант не сдвигает первый экран при поздней загрузке согласия.
    const above = 'body:has(.pwa-install:not([hidden]),.push-offer-v72:not([hidden]),.g-cap:not([hidden]):not(.is-away))';
    gimmiCore.style('consent-placement-v157',
      '.consent-bar-v157{z-index:11;pointer-events:none}.consent-bar-v157 button{pointer-events:auto}' +
      'html:has(.consent-bar-v157):not([data-deal-capsule]){scroll-padding-bottom:calc(var(--dock-h) + 154px + env(safe-area-inset-bottom))}.app:has(>.consent-bar-v157){padding-bottom:calc(var(--dock-h) + 154px + env(safe-area-inset-bottom))}' +
      '@media(min-width:1024px){.consent-bar-v157{bottom:24px}.app:has(>.consent-bar-v157){padding-bottom:144px}}' +
      above+' .consent-bar-v157{position:relative;z-index:auto;inset:auto;transform:none;margin:12px auto;pointer-events:auto}' +
      '@media(min-width:1280px){'+above+':has(#workNav:not([hidden])) .consent-bar-v157{left:auto;bottom:auto;width:min(calc(100% - 320px),1280px);max-width:none;margin-left:max(288px,calc(50% - 520px));margin-right:0}}', 'screens');
    const box = document.createElement('div');
    box.className = 'consent-bar-v157'; box.dataset.consentBarV157 = ''; box.setAttribute('role', 'status');
    box.innerHTML = gimmiCore.html`<span>${text}</span><button type="button" class="btn" data-consent-open-v157>Посмотреть</button><button type="button" class="consent-x-v157" data-consent-later-v157 aria-label="${closeLabel}">×</button>`;
    header.after(box);
    return box;
  }
  function bar(id, pending, never = false, notices = [], revoked = false) {
    const box = strip(revoked ? 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' : 'Мы обновили документы ГИММИ. Посмотри и прими новую редакцию.', 'Напомнить позже');
    if (!box) return;
    box.querySelector('[data-consent-open-v157]').addEventListener('click', () => showDocsV157(id, pending, never, notices, revoked));
    if (never) box.querySelector('[data-consent-later-v157]')?.remove();
    else box.querySelector('[data-consent-later-v157]')?.addEventListener('click', () => { setLater(id); box.remove(); });
  }
  const dropBar = () => document.querySelector('[data-consent-bar-v157]')?.remove();

  /* ---------- Сообщение о новой редакции: ничего принимать не нужно ---------- */
  const NAMES = { terms: 'соглашение', rules: 'правила площадки', privacy: 'Политику обработки данных', consent: 'согласие на обработку', 'posting-rules': 'Правила размещения', prohibited: 'Запрещённый контент', recommendations: 'Правила рекомендаций', paid: 'условия платных услуг' };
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
    box.querySelector('[data-consent-open-v157]').addEventListener('click', () => loadView(id, 'notice', notices, seen));
  }

  function loadView(id, name, ...args) {
    const same = gimmiCore.same();
    return gimmiCore.lazy('docs-v164.js', () => window.gimmiDocsV164)
      .then(m => { if (id && user?.id === id && same()) return m[name](...args); })
      .catch(e => { if (user?.id === id) { gimmiCore.report('consent-view', 'consent-v157', e); toast('Не удалось открыть документы. Попробуй ещё раз'); } });
  }
  const showDocsV157 = (id, pending, never, notices, revoked) => loadView(id, 'consentForm', id, pending, never, notices, revoked, dropBar, setLater);

  // Настройки публичности открываются редко, форма в ленивом модуле документов.
  window.openPublicityV157 = () => loadView(user?.id, 'openPublicity');
  document.addEventListener('click', event => { if (event.target.closest?.('[data-publicity-open-v157]')) void window.openPublicityV157(); });

  window.gimmiConsentRevokedV157 = stamp => {
    if (!accountCurrentV29(stamp)) return;
    checkedFor = stamp; consentState = 'revoked';
    checking = null; repaintNotices();
  };
  document.addEventListener('gimmi:access', event => {
    if (event.detail === 'consent_revoked') {
      window.gimmiConsentRevokedV157(accountStampV29());
      void check(true);
    }
  });
  // Acceptance resumes wishes on the server. Do not mark anything read against the old snapshot.
  window.gimmiConsentResumedV157 = (stamp, refreshed) => {
    if (!accountCurrentV29(stamp)) return;
    checking = null;
    if (refreshed) { checkedFor = stamp; consentState = 'active'; repaintNotices(); }
    else { checkedFor = stamp; consentState = 'resuming'; }
  };
  /* ГИММИ 159 (AUDIT-023): подписчик refresh:done вместо обёртки refreshAll. */
  gimmiCore.hooks.on('refresh:done', ({ result } = {}) => {
    if (!user || (checkedFor && checkedFor !== accountStampV29())) { dropBar(); checkedFor = ''; consentState = ''; }
    if (result && state() === 'resuming') { consentState = 'active'; repaintNotices(); }
    if (!state()) void check();
  }, { order: 180, module: 'consent-v157' });
})();
