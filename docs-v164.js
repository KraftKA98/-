/* ГИММИ 164: профиль → «Документы и правила». Ленивый модуль: грузится при первом раскрытии пункта (pure-v153.js).
   Документы сгруппированы, каждый — один раз; открываются в новой вкладке (введённое в формах не теряется)
   и доступны без входа — это обычные публичные страницы сайта. */
(() => {
  const esc = gimmiCore.esc;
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
      text: 'Без согласия мы не можем вести твой аккаунт. После отзыва ты выйдешь из аккаунта, твои открытые желания сразу встанут на паузу, а при следующем входе сайт снова попросит согласие. Примешь его — желания вернутся. Чтобы данные удалили совсем — удали аккаунт в настройках.' });
    if (!yes) return;
    button.disabled = true;
    try {
      const { error } = await db.rpc('gimmi_consent_revoke');
      if (error) throw error;
      toast('Согласие отозвано. Выходим из аккаунта');
      await signOut();
    } catch (e) { gimmiCore.report('consent-revoke', 'docs-v164', e); toast('Не удалось отозвать согласие. Повтори позже или напиши в поддержку.'); if (button.isConnected) button.disabled = false; }
  });
  window.gimmiDocsV164 = box => { const html = GROUPS.map(group).join('') + revoke(); if (box) box.innerHTML = html; return html; };
})();
