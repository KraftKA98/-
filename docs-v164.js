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
      ['Согласие на обработку персональных данных', 'consent.html'],
      ['Согласие на распространение персональных данных', 'consent.html#distribution']]],
    ['О площадке', [
      ['Правила применения рекомендательных технологий', 'recommendations.html'],
      ['Сведения о владельце площадки', 'recommendations.html#contacts'],
      ['Все документы и прежние редакции', 'docs.html']]]
  ];
  const arrow = '<svg class="pdocs-go-v164" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  const item = ([name, href, hint]) => `<li><a href="./${esc(href)}" target="_blank" rel="noopener"><span>${esc(name)}${hint ? `<small>${esc(hint)}</small>` : ''}</span>${arrow}</a></li>`;
  const group = ([title, items]) => `<section class="pdocs-group-v164"><h4>${esc(title)}</h4><ul>${items.map(item).join('')}</ul></section>`;
  window.gimmiDocsV164 = box => { const html = GROUPS.map(group).join(''); if (box) box.innerHTML = html; return html; };
})();
