/* ГИММИ, новый аудит, п. 513: открытая страница «Проверить сообщение» (guide/check/).
   Текст проверяется здесь же, на устройстве: запросов с ним страница не делает. Правила — копия правил чата ГИММИ,
   вставлена в страницу при сборке (build-seo.mjs, docs-src/safety-rules.json); сама проверка — safety-v151.js. */
(function () {
  'use strict';
  var form = document.getElementById('checkForm'),
    field = document.getElementById('checkText'),
    out = document.getElementById('checkResult'),
    safety = window.gimmiSafetyV151,
    ready = false;
  if (!form || !field || !out) return;
  try {
    ready = !!safety && safety.setRules(JSON.parse(document.getElementById('checkRules').content.textContent));
  } catch (error) {
    ready = false; /* ignore: ниже человеку сказано, что проверка не загрузилась */
  }
  function safe(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function show(level, title, body) {
    out.className = 'check-result check-' + level;
    out.innerHTML = '<h2>' + safe(title) + '</h2>' + body;
    out.hidden = false;
    out.focus();
  }
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var text = field.value.trim();
    if (!ready) return show('warn', 'Проверка не загрузилась', '<p>Обнови страницу и попробуй ещё раз. А пока — главное правило: не плати заранее и никому не называй коды.</p>');
    if (text.length < 5) return show('warn', 'Вставь сообщение', '<p>Скопируй сюда текст, который тебе прислали, целиком — вместе со ссылками.</p>');
    var hits = safety.scan(text),
      high = hits.some(function (h) { return h.severity === 'high'; });
    if (!hits.length)
      return show('calm', 'Явных признаков обмана нет', '<p>Это не гарантия: мы знаем не все уловки. <b>Не плати заранее</b>, не называй коды из SMS и данные карты, а товар проверяй при получении.</p>');
    show(
      high ? 'bad' : 'warn',
      high ? 'Похоже на обман' : 'Будь внимательнее',
      '<p>' + (high ? 'В сообщении есть признаки, по которым обычно узнают мошенников.' : 'Само по себе это не обман, но так часто начинают.') + '</p><ul>' +
        hits.map(function (h) {
          return '<li><b>' + safe(h.title) + '</b>' + (h.fragment ? ' <mark>' + safe(h.fragment.trim().slice(0, 80)) + '</mark>' : '') + '<br>' + safe(h.advice || h.message) + '</li>';
        }).join('') + '</ul>'
    );
  });
  document.getElementById('checkClear').addEventListener('click', function () {
    field.value = '';
    out.hidden = true;
    field.focus();
  });
})();
