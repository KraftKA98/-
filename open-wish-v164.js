/* ГИММИ 164.3.89 (аудит, п. 275): страница open/ — ссылка на желание без отдельной страницы. Превью в мессенджере нейтральное,
   а человеку сразу открывается само желание в приложении. */
(function () {
  var m = location.search.match(/[?&]wish=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:&|$)/i);
  if (!m) return;
  var link = document.getElementById('openWish');
  link.href = '../?wish=' + m[1].toLowerCase();
  location.replace(link.href);
})();
