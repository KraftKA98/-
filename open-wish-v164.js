/* ГИММИ 164.3.89 (аудит, п. 275): страница open/ — ссылка на желание без отдельной страницы. Превью в мессенджере нейтральное,
   а человеку сразу открывается само желание в приложении. */
(function () {
  /* Новый аудит, п. 509: метка share=1 («пришёл по ссылке из „Поделиться“») доходит до приложения — и с этой страницы,
     и со страницы желания wish/<id>/, где её получает кнопка «Открыть в ГИММИ». Личных данных в метке нет. */
  var share = /[?&]share=1(?:&|$)/.test(location.search) ? '&share=1' : '';
  var m = location.search.match(/[?&]wish=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:&|$)/i);
  if (!m) {
    if (share) document.querySelectorAll('a[href*="?wish="]').forEach(function (a) { a.setAttribute('href', a.getAttribute('href') + share); });
    return;
  }
  var link = document.getElementById('openWish');
  link.href = '../?wish=' + m[1].toLowerCase() + share;
  location.replace(link.href);
})();
