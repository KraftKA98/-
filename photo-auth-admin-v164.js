/* ГИММИ 164.3.89: раздел «Проверка фото» в панели модерации. Прежде — часть photo-auth-v147.js; покупателю и продавцу он не нужен.
   Загружается из photo-auth-v147.js, когда открыта панель модерации. */
(() => {
  'use strict';
  const core = window.gimiPhotoAuthV147, WISHES = 'hochu-request-images', E = esc, say = toast;
  const admin = { level: '', status: '', info: null, rows: [], error: '' };
  const isAdm = () => typeof isAdmin !== 'undefined' && isAdmin && user;
  async function adminRpc(action, data) {
    const r = await db.rpc('gimi_photo_admin_v147', { p_action: action, p_data: data || {} });
    if (r.error) throw r.error;
    return r.data;
  }
  async function adminLoad() {
    if (!isAdm()) return;
    try {
      [admin.info, admin.rows] = await Promise.all([
        adminRpc('settings'),
        adminRpc('list', { level: admin.level, status: admin.status })
      ]);
      admin.error = '';
    } catch (e) {
      admin.error = e?.message || 'Не удалось загрузить';
    }
    adminRender();
    adminThumbs();
  }
  function adminHost() {
    const el = document.getElementById('adminContent');
    if (!el) return null;
    let host = document.getElementById('adminPhotosV147');
    if (!host) {
      host = document.createElement('div');
      host.id = 'adminPhotosV147';
      el.append(host);
    }
    return host;
  }
  const opt = (value, label, current) =>
    `<option value="${value}"${value === current ? ' selected' : ''}>${label}</option>`;
  function adminCase(row, index) {
    const pages = Array.isArray(row.pages) ? row.pages : [],
      date = new Date(row.created_at).toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
    const who = (label, id, name) =>
      id
        ? `<p class="small">${label}: <b>${E(name || 'без имени')}</b> <button type="button" class="mini-link" data-pm-act="admin-seller" data-seller="${E(id)}">Перейти к продавцу →</button></p>`
        : '';
    return `<article class="card photo-case-v147"><div class="row between"><b>${core.levelWord(row.level)}</b><span class="chip">${E(core.statusWord(row.status))}${row.silent ? ' · старое фото, покупателю не показано' : ''}</span></div>
      <p class="small muted">${E(date)}</p><div class="photo-case-pics-v147"><figure><img alt="Проверяемое фото" data-admin-photo-v147="${E(row.bucket)}|${E(row.path)}"><figcaption>Проверяемое фото</figcaption></figure>${row.match_path ? `<figure><img alt="Фото, с которым совпало" data-admin-photo-v147="${E(row.match_bucket)}|${E(row.match_path)}"><figcaption>С ним совпало</figcaption></figure>` : ''}</div>
      ${who('Продавец', row.owner_id, row.owner_name)}${who(row.match_bucket === WISHES ? 'Автор желания с тем же фото' : 'Первый продавец с этим фото', row.match_owner, row.match_name)}
      ${row.match_path ? `<p class="small muted">Отличие отпечатков: ${Number(row.distance) || 0} из 64 · сходство ${Number(row.similarity) || 0}</p>` : ''}
      ${
        pages.length
          ? `<p class="small"><b>Найденные страницы</b></p><ul class="photo-case-pages-v147">${pages
              .slice(0, 12)
              .map(
                p =>
                  `<li>${E(core.kindWord(p.kind) || 'сайт')}: ${/^https?:\/\//i.test(p.page || '') ? `<a href="${E(p.page)}" target="_blank" rel="noopener noreferrer nofollow">${E(p.host || p.page)}</a>` : E(p.host || '')}${p.title ? ' — ' + E(p.title) : ''}</li>`
              )
              .join('')}</ul>`
          : ''
      }
      <div class="photo-mark-actions-v147" data-case="${index}">${row.status !== 'false_positive' ? '<button type="button" class="btn ghost" data-pm-act="admin-status" data-status="false_positive">Ложное срабатывание</button>' : ''}${row.status !== 'confirmed' ? '<button type="button" class="btn ghost" data-pm-act="admin-status" data-status="confirmed">Подтвердить</button>' : ''}${row.status !== 'new' ? '<button type="button" class="mini-link" data-pm-act="admin-status" data-status="new">Вернуть в новые</button>' : ''}</div></article>`;
  }
  /* Новый аудит, п. 536: фото, которые сервер трижды не смог прочитать, — сколько их и почему. */
  const MISS = { flat: 'однотонные', format: 'формат не читается', download: 'файл не найден', empty: 'пустой файл', size: 'больше 6 МБ', storage: 'хранилище не ответило', error: 'сбой проверки' };
  function missLine(s) {
    const n = Number(s.unreadable) || 0;
    if (!n) return '';
    const why = Object.entries(s.misses || {}).map(([k, v]) => `${E(MISS[k] || k)} — ${Number(v) || 0}`).join(', ');
    return `<p class="small muted" data-photo-miss>Не удалось проверить: ${n}${why ? ' (' + why + ')' : ''}. Эти фото остаются без пометки, очередь новых они не задерживают.</p>`;
  }
  function adminRender() {
    const host = adminHost();
    if (!host) return;
    const s = admin.info,
      off = s && !s.can_save ? ' disabled' : '';
    host.innerHTML = `<h2>Проверка фото</h2>${admin.error ? `<div class="notice">${E(admin.error)}</div>` : ''}${
      s
        ? `<div class="card"><b>Отпечатков: ${Number(s.prints) || 0} · открытых случаев: ${Number(s.open_cases) || 0}</b>${missLine(s)}
      <p class="small muted">Запросы к поиску Яндекса: сегодня ${Number(s.used_today) || 0} из ${Number(s.daily_limit) || 0}, за месяц ${Number(s.used_month) || 0}. Поиск в интернете ${s.layer2 ? 'включён' : 'выключен'}.</p></div>`
        : ''
    }
      <div class="row photo-admin-filter-v147"><label class="small">Что показать <select class="field" id="photoAdminLevelV147">${opt('', 'Красные и оранжевые', admin.level)}${opt('dup', 'Красные: повтор на ГИММИ', admin.level)}${opt('ads', 'Оранжевые: чужое объявление', admin.level)}${opt('web', 'Жёлтые: есть в интернете', admin.level)}</select></label>
      <label class="small">Статус <select class="field" id="photoAdminStatusV147">${opt('', 'Все', admin.status)}${opt('new', 'Новые', admin.status)}${opt('confirmed', 'Подтверждённые', admin.status)}${opt('false_positive', 'Ложные срабатывания', admin.status)}${opt('replaced', 'Фото заменено', admin.status)}</select></label></div>
      ${admin.rows.length ? admin.rows.map(adminCase).join('') : '<div class="empty">Случаев нет</div>'}
      ${
        s
          ? `<h2>Настройки проверки</h2><form class="card" id="photoAdminFormV147">${s.can_save ? '' : '<p class="small muted">Настройки меняет владелец площадки.</p>'}
      <label class="photo-admin-check-v147"><input type="checkbox" name="layer2"${s.layer2 ? ' checked' : ''}${off}> Искать фото в интернете (поиск Яндекса по картинке)</label>
      <p class="small muted">Работает только когда в секретах функции заданы YANDEX_SEARCH_API_KEY и YANDEX_FOLDER_ID. Без ключа запросы не уходят и лимит не тратится.</p>
      <div class="fieldset"><label class="fieldlabel">Запросов к Яндексу в день, не больше</label><input class="field" type="number" name="daily_limit" min="0" max="100000" value="${Number(s.daily_limit) || 0}"${off}></div>
      <div class="fieldset"><label class="fieldlabel">Порог повтора: отличие отпечатков не больше (из 64)</label><input class="field" type="number" name="max_distance" min="0" max="16" value="${Number(s.max_distance) || 0}"${off}></div>
      <div class="fieldset"><label class="fieldlabel">Порог повтора: сходство не меньше (0.80–0.99)</label><input class="field" type="number" name="min_similarity" min="0.8" max="0.99" step="0.005" value="${Number(s.min_similarity) || 0.93}"${off}></div>
      <div class="fieldset"><label class="fieldlabel">Сайты объявлений (по одному в строке)</label><textarea class="field" name="ads" rows="5"${off}>${E((s.ads || []).join('\n'))}</textarea></div>
      <div class="fieldset"><label class="fieldlabel">Магазины и производители (по одному в строке)</label><textarea class="field" name="shops" rows="6"${off}>${E((s.shops || []).join('\n'))}</textarea></div>
      ${s.can_save ? '<button class="btn" type="submit">Сохранить настройки</button>' : ''}</form>`
          : ''
      }`;
  }
  async function adminThumbs() {
    for (const img of document.querySelectorAll('img[data-admin-photo-v147]:not([src])')) {
      const [bucket, path] = img.dataset.adminPhotoV147.split('|');
      try {
        const { data, error } = await db.storage.from(bucket).createSignedUrl(path, 600);
        if (error) throw error;
        if (img.isConnected) img.src = data.signedUrl;
      } catch {
        if (img.isConnected) {
          const note = document.createElement('span');
          note.className = 'small muted';
          note.textContent = 'Фото удалено или недоступно';
          img.replaceWith(note);
        }
      }
    }
  }
  async function adminClick(button, act) {
    if (!isAdm()) return;
    if (act === 'admin-seller') {
      if (typeof showSeller === 'function') showSeller(button.dataset.seller);
      return;
    }
    const row = admin.rows[Number(button.parentElement?.dataset.case)];
    if (!row || button.disabled) return;
    button.disabled = true;
    try {
      await adminRpc('status', { bucket: row.bucket, path: row.path, status: button.dataset.status });
      say(button.dataset.status === 'false_positive' ? 'Пометка снята' : 'Статус обновлён');
      core.forget();
      await adminLoad();
    } catch (e) {
      say(e?.message || 'Не удалось сохранить');
      if (button.isConnected) button.disabled = false;
    }
  }
  document.addEventListener('change', event => {
    if (event.target.id === 'photoAdminLevelV147') {
      admin.level = event.target.value;
      adminLoad();
    }
    if (event.target.id === 'photoAdminStatusV147') {
      admin.status = event.target.value;
      adminLoad();
    }
  });
  document.addEventListener('submit', async event => {
    if (event.target.id !== 'photoAdminFormV147') return;
    event.preventDefault();
    const f = new FormData(event.target),
      button = event.target.querySelector('button[type=submit]');
    if (button) button.disabled = true;
    try {
      admin.info = await adminRpc('save', {
        layer2: f.get('layer2') === 'on',
        daily_limit: Math.max(0, Math.round(Number(f.get('daily_limit')) || 0)),
        max_distance: Math.min(16, Math.max(0, Math.round(Number(f.get('max_distance')) || 0))),
        min_similarity: Math.min(0.99, Math.max(0.8, Number(f.get('min_similarity')) || 0.93)),
        ads: core.domains(f.get('ads')),
        shops: core.domains(f.get('shops'))
      });
      say('Настройки сохранены');
      adminRender();
      adminThumbs();
    } catch (e) {
      say(e?.message || 'Не удалось сохранить');
      if (button?.isConnected) button.disabled = false;
    }
  });
  /* Встраиваемся в прежнюю админку обёртками: её файл не меняется. */
  const tabButton = () =>
    `<button class="btn ${typeof adminSection !== 'undefined' && adminSection === 'photos' ? '' : 'ghost'}" data-photo-admin-tab-v147 data-on-click="adminSwitchSection('photos')">${uiIcon('image')}Проверка фото</button>`;
  function installAdmin() {
    if (
      typeof adminSectionTabs !== 'function' ||
      typeof adminSwitchSection !== 'function' ||
      typeof renderAdminPanel !== 'function'
    )
      return;
    if (!adminSectionTabs.gimiV147) {
      const tabsBase = adminSectionTabs,
        switchBase = adminSwitchSection,
        renderBase = renderAdminPanel;
      adminSectionTabs = function () {
        const html = tabsBase.apply(this, arguments),
          at = html.lastIndexOf('</div>');
        return at < 0 ? html + tabButton() : html.slice(0, at) + tabButton() + html.slice(at);
      };
      /* Метки других обёрток (ops, магазины, безопасность) переносим, чтобы они не обернули функцию повторно — порядок модулей не важен. */
      Object.assign(adminSectionTabs, tabsBase);
      adminSectionTabs.gimiV147 = true;
      renderAdminPanel = function () {
        const result = renderBase.apply(this, arguments);
        if (adminSection === 'photos' && isAdm()) {
          adminRender();
          adminThumbs();
        }
        return result;
      };
      adminSwitchSection = function (section) {
        if (section !== 'photos') return switchBase.apply(this, arguments);
        if (!isAdm()) return;
        adminSection = 'photos';
        renderAdminPanel();
        adminLoad();
      };
    }
    /* Админка уже нарисована до встраивания — добавляем кнопку в её ряд вкладок. */
    const first = document.querySelector('#adminContent button[data-on-click^="adminSwitchSection("]');
    if (first && !first.parentElement.querySelector('[data-photo-admin-tab-v147]'))
      first.parentElement.insertAdjacentHTML('beforeend', tabButton());
  }
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-pm-act^="admin-"]');
    if (button) void adminClick(button, button.dataset.pmAct);
  });
  gimmiCore.dom.on(() => {
    if (document.getElementById('adminContent')?.querySelector('button[data-on-click^="adminSwitchSection("]')) installAdmin();
  }, { match: 'button[data-on-click^="adminSwitchSection("]' });
  installAdmin();
})();
