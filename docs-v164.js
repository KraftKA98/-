/* ГИММИ 164: профиль → «Документы и правила». Ленивый модуль: грузится при первом раскрытии пункта (pure-v153.js).
   Документы сгруппированы, каждый — один раз; открываются в новой вкладке (введённое в формах не теряется)
   и доступны без входа — это обычные публичные страницы сайта. */
(() => {
  const esc = gimmiCore.esc;
  const changes = /* DOC_NOTICE_CHANGES */ {};
  const GROUPS = [
    ['Условия', [
      ['Пользовательское соглашение', 'terms.html'],
      ['Правила площадки', 'rules.html'],
      ['Правила размещения желаний и предложений', 'posting-rules.html'],
      ['Запрещённый контент', 'prohibited.html'],
      ['Правила модерации', 'rules.html#moderation']]],
    ['Персональные данные', [
      ['Политика обработки персональных данных', 'privacy.html', 'Она же политика конфиденциальности'],
      ['Файлы cookie и локальное хранилище', 'privacy.html#s9'],
      ['Согласие на обработку персональных данных', 'consent.html'],
      ['Согласие на распространение персональных данных', 'publicity.html']]],
    ['О площадке', [
      ['Правила применения рекомендательных технологий', 'recommendations.html'],
      ['Сведения о владельце площадки', 'recommendations.html#contacts'],
      ['Лицензии и источники данных', 'licenses.html'],
      ['Все документы и прежние редакции', 'docs.html']]]
  ];
  const arrow = '<svg class="pdocs-go-v164" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  const item = ([name, href, hint]) => `<li><a href="./${esc(href)}" target="_blank" rel="noopener"><span>${esc(name)}${hint ? `<small>${esc(hint)}</small>` : ''}</span>${arrow}</a></li>`;
  const group = ([title, items]) => `<section class="pdocs-group-v164"><h4>${esc(title)}</h4><ul>${items.map(item).join('')}</ul></section>`;
  /* 164.3.1 (аудит, п. 199): отзыв согласия на обработку данных — кнопкой, с объяснением последствий. */
  const revoke = () => typeof user !== 'undefined' && user ? '<p><button type="button" class="btn ghost" data-action="consent-revoke-v164">Отозвать согласие на обработку данных</button></p>' : '';
  gimmiCore.actions.on('consent-revoke-v164', async button => {
    const yes = await gimmiCore.ask({ input: false, danger: true, title: 'Отозвать согласие?', ok: 'Отозвать',
      text: 'Без согласия мы не можем вести твой аккаунт. После отзыва ты выйдешь из аккаунта, твои открытые желания, встречи, группы и предложения сразу встанут на паузу, а при следующем входе сайт снова попросит согласие. Примешь его — они вернутся. Чтобы данные удалили совсем — удали аккаунт в настройках.' });
    if (!yes) return;
    button.disabled = true;
    const stamp = accountStampV29();
    window.gimmiConsentTransitionV157?.(stamp, 'revoking');
    try {
      const { error } = await db.rpc('gimmi_consent_revoke');
      if (error) throw error;
      if (!accountCurrentV29(stamp)) return;
      window.gimmiConsentTransitionV157?.(stamp, 'revoked');
      toast('Согласие отозвано. Выходим из аккаунта');
      await signOut();
    } catch (e) { if (window.gimmiConsentStateV157?.() === 'revoking') window.gimmiConsentTransitionV157?.(stamp); gimmiCore.report('consent-revoke', 'docs-v164', e); toast('Не удалось отозвать согласие. Повтори позже или напиши в поддержку.'); if (button.isConnected) button.disabled = false; }
  });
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
  const day = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? gimmiCore.day(d + 'T12:00:00', 'full') : '';
  const link = d => gimmiCore.html`<a href="./${d.doc}.html" target="_blank" rel="noopener">${d.title}</a>`;
  function edition(d) {
    const summary = changes[d.doc];
    return gimmiCore.html`<li data-doc-edition="${d.doc}">${link(d)} — редакция от ${day(d.revision)}${d.effective && d.effective !== d.revision ? ', действует с ' + day(d.effective) : ''}${summary?.revision === d.revision ? gimmiCore.html`<br><small>Что нового: ${summary.text}</small>` : ''}</li>`;
  }
  const editions = docs => docs.length ? '<ul>' + docs.map(edition).join('') + '</ul>' : '';
  function notice(notices, seen) {
      modal({
        title: 'Мы обновили документы',
        body: gimmiCore.html`<div class="consent-v157" data-consent-notice-v164><p>Это сообщение для сведения: принимать ничего не нужно. </p>
<ul>${gimmiCore.html.raw(notices.map(edition).join(''))}</ul>
<button class="btn block" type="button" data-consent-seen-v164>Понятно</button></div>`.toString()
      });
      document.querySelector('#modal [data-consent-seen-v164]')?.addEventListener('click', () => { closeModal(); seen(); });
  }
  function consentForm(id, pending, never, notices, revoked, dropBar, setLater) {
    const need = new Set(pending.map(d => d.doc)), rules = need.has('terms') || need.has('rules');
    const also = notices.filter(d => !need.has(d.doc));
    modal({
      title: revoked ? 'Ты отозвал согласие' : 'Мы обновили документы',
      body: `<form class="consent-v157" data-consent-form-v157>
${revoked ? '<p>Чтобы продолжить, прими согласие снова или удали аккаунт в настройках.</p>' : ''}
<p>Проверь, что изменилось в каждом обновлённом документе.</p>
${rules ? '<label class="auth-consent-v65"><input type="checkbox" name="terms" required><span>Принимаю <a href="./terms.html" target="_blank" rel="noopener">пользовательское соглашение</a> и <a href="./rules.html" target="_blank" rel="noopener">правила площадки</a>; мне исполнилось 18 лет</span></label>' + editions(pending.filter(d => d.doc === 'terms' || d.doc === 'rules')) : ''}
${need.has('consent') ? '<label class="auth-consent-v65"><input type="checkbox" name="consent" required><span>Даю согласие на обработку моих персональных данных на условиях <a href="./consent.html" target="_blank" rel="noopener">Согласия</a></span></label>' + editions(pending.filter(d => d.doc === 'consent')) : ''}
<p class="auth-policy-v157">Как мы обрабатываем данные — <a href="./privacy.html" target="_blank" rel="noopener">Политика обработки персональных данных</a></p>
${also.length ? '<p>Другие обновлённые документы (принимать не нужно):</p>' + editions(also) : ''}
<button class="btn block" type="submit">Принять</button>
<button class="btn ghost block" type="button" data-consent-later-v157>Напомнить позже</button>
</form>`
    });
    const form = document.querySelector('#modal [data-consent-form-v157]');
    form?.addEventListener('submit', async event => {
      event.preventDefault();
      if (user?.id !== id) return;
      const button = form.querySelector('[type=submit]'), stamp = accountStampV29();
      button.disabled = true;
      try {
        const { error } = await db.rpc('gimmi_consent_accept_v157', { p_docs: [...(rules ? ['terms', 'rules'] : []), ...(need.has('consent') ? ['consent'] : [])], p_source: 'prompt' });
        if (error) throw error;
        if (!accountCurrentV29(stamp)) return;
        dropBar(); closeModal();
        if (revoked) {
          const refreshed = await refreshAll();
          if (!accountCurrentV29(stamp)) return;
          window.gimmiConsentTransitionV157?.(stamp, refreshed === true ? 'active' : 'resuming');
          toast(refreshed === true ? 'Спасибо! Твои желания снова открыты' : 'Согласие сохранено. Не удалось обновить желания — повтори загрузку.');
        } else toast('Спасибо! Документы приняты');
      } catch (error) { toast(error.message || 'Не удалось сохранить. Попробуй ещё раз'); button.disabled = false; }
    });
    if (never) form?.querySelector('[data-consent-later-v157]')?.remove();
    else form?.querySelector('[data-consent-later-v157]')?.addEventListener('click', () => { setLater(id); dropBar(); closeModal(); });
  }

  window.gimmiDocsV164 = box => { const html = GROUPS.map(group).join('') + revoke(); if (box) box.innerHTML = html; return html; };
  Object.assign(window.gimmiDocsV164, { openPublicity, notice, consentForm });
})();
