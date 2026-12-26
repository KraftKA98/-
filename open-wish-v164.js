/* ГИММИ 164.3.89 (аудит, п. 275): страница open/ — ссылка на желание без отдельной страницы. Превью в мессенджере нейтральное,
   а человеку сразу открывается само желание в приложении. */
(function () {
  /* Новый аудит, п. 613: общие страницы open/meet, open/crowd, open/seller, open/store, open/invite. Дальше уходит только то,
     что узнали: номер, адрес витрины или код приглашения. Группа «Вместе дешевле» открывается прежней меткой #star/. */
  var ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', place = document.querySelector('#openWish[data-kind]');
  if (place) {
    var rules = { meet: ['meet', ID], crowd: ['crowd', ID, 'star', ID], seller: ['seller', ID, 'social', ID], store: ['store', '[a-z0-9-]{1,80}'], invite: ['wish', ID] }[place.dataset.kind] || [];
    for (var i = 0; i < rules.length; i += 2) {
      var found = location.search.match(new RegExp('[?&]' + rules[i] + '=(' + rules[i + 1] + ')(?:&|$)', 'i'));
      if (!found) continue;
      var id = found[1].toLowerCase(), code = place.dataset.kind === 'invite' && location.search.match(/[?&]invite=([a-z0-9]{12})(?:&|$)/);
      place.href = '../../' + (rules[i] === 'star' ? '#star/' + id : '?' + rules[i] + '=' + id + (code ? '&invite=' + code[1] : ''));
      location.replace(place.href);
      return;
    }
    return;
  }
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
