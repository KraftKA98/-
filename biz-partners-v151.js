// ГИММИ 151 (поток biz, CL-075): партнёрские программы в админке — под разделом «Похожее в магазинах» (вкладка «Магазины»).
// Ожидание до показа, программы и сети, постбэки, формат фидов (YML/CSV), города, статистика переходов и комиссий,
// а также включение сервисов CL-069 для продавцов. Смотреть могут админы, менять — только владелец площадки (проверка в базе).
(function () {
  'use strict';
  if (window.gimmiPartnersV151) return;
  const E = v => (typeof esc === 'function' ? esc(v) : String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]));
  const say = t => { if (typeof toast === 'function') toast(t); };
  const rub = gimmiCore.rubWith({ digits: 2, space: true });
  const when = v => v ? new Date(v).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'ещё не было';
  const S = { info: null, stats: null, days: 7, error: '', secret: null, host: null, signed: null };
  const COLS = [['id', 'Номер товара'], ['name', 'Название'], ['price', 'Цена'], ['url', 'Ссылка'], ['picture', 'Картинка'], ['category', 'Категория'], ['available', 'В наличии (да/нет)'], ['stock', 'Остаток'], ['currency', 'Валюта']];
  const STATUS = { pending: 'Ожидают', approved: 'Подтверждены', declined: 'Отклонены', returned: 'Возвраты' };

  async function rpc(action, data) {
    const r = await db.rpc('gimmi_partners_admin_v151', { p_action: action, p_data: data || {} });
    if (r.error) throw Error(r.error.message || 'Не удалось выполнить');
    return r.data;
  }
  // Новый аудит, п. 594: у каких сетей задан секрет подписи, знает только функция приёма сообщений — спрашиваем её.
  // Ответа нет (функция не обновлена или недоступна) — S.signed остаётся null, в карточке «не удалось узнать».
  async function signedNetworks() {
    try {
      const { data, error } = await db.functions.invoke('gimmi-partners-v151', { body: { action: 'signed' } });
      S.signed = !error && Array.isArray(data?.signed) ? new Set(data.signed) : null;
    } catch (e) { S.signed = null; gimmiCore.report('partners-signed', 'biz-partners', e); }
  }
  const signNote = p => (!S.signed ? 'подпись: не удалось узнать' : S.signed.has(p.network) ? '<b>Подпись включена</b>' : 'Только ключ в адресе');
  const signHelp = p =>
    !S.signed ? 'Не удалось узнать, проверяется ли подпись сообщений этой сети.'
    : S.signed.has(p.network) ? 'Подпись включена: сообщение сети без верной подписи не принимается.'
    : 'Только ключ в адресе: подпись не проверяется. Если сеть умеет подписывать сообщения, задай её секрет в настройках функции — тогда сообщения без подписи приниматься не будут.';
  async function load() {
    try { [S.info, S.stats] = await Promise.all([rpc('overview'), rpc('stats', { days: S.days }), signedNetworks()]); S.error = ''; }
    catch (e) { S.error = e.message; }
    render();
  }
  const postbackUrl = (p, key) => {
    const base = (window.HOCHU_CONFIG?.supabaseUrl || '').replace(/\/$/, '') + '/functions/v1/gimmi-partners-v151';
    const q = `program=${p.id}&key=${key || '<секрет>'}`;
    return p.network === 'admitad'
      ? `${base}?${q}&admitad_id=[[[admitad_id]]]&payment_status=[[[payment_status]]]&payment_sum=[[[payment_sum]]]&order_sum=[[[order_sum]]]&currency=[[[currency]]]&subid=[[[subid]]]`
      : `${base}?${q}&action_id={номер действия}&status={статус}&order_sum={сумма заказа}&commission={вознаграждение}&currency={валюта}&subid={subid}`;
  };

  function programForm(p, s) {
    const off = s.can_save ? '' : ' disabled', nets = s.networks || [], net = nets.find(n => n.code === (p?.network || 'admitad'));
    return `<form class="card biz-prog-v151" data-biz-prog-v151="${p ? E(p.id) : ''}">
      ${p ? `<div class="biz-row-v151"><b>${E(p.title)}</b><span class="biz-chip-v151 ${p.enabled ? 'biz-chip-ok-v151' : 'biz-chip-soon-v151'}">${p.enabled ? 'Включена' : 'Выключена'}</span></div>
        <p class="small muted">Фидов: ${Number(p.feeds) || 0} · постбэк: ${p.has_secret ? 'секрет выдан' : 'секрета нет — конверсии не принимаются'} · ${signNote(p)}</p>` : '<b>Новая программа</b>'}
      <div class="biz-grid-v151">
        <label class="biz-field-v151"><span class="fieldlabel">Сеть</span><select class="field" name="network"${off}>${nets.map(n => `<option value="${E(n.code)}"${(p?.network || 'admitad') === n.code ? ' selected' : ''}>${E(n.title)}</option>`).join('')}</select></label>
        <label class="biz-field-v151"><span class="fieldlabel">Название</span><input class="field" name="title" required maxlength="120" value="${E(p?.title || '')}"${off}></label>
      </div>
      ${net?.note ? `<p class="small muted">${E(net.note)}</p>` : ''}
      <label class="biz-field-v151"><span class="fieldlabel">Шаблон партнёрской ссылки</span><input class="field" name="link_template" maxlength="1000" spellcheck="false" placeholder="https://ad.admitad.com/g/…/?ulp={url}&subid={subid}" value="${E(p?.link_template || '')}"${off}>
        <small class="muted">{url} — адрес товара, {subid} — номер перехода (без данных о человеке), {erid} — токен рекламы. Пусто — ссылка из фида как есть.</small></label>
      <div class="biz-grid-v151">
        <label class="biz-field-v151"><span class="fieldlabel">Параметр subid</span><input class="field" name="subid_param" maxlength="31" value="${E(p?.subid_param || 'subid')}"${off}></label>
        <label class="biz-field-v151"><span class="fieldlabel">Ставка (для себя)</span><input class="field" name="rate_note" maxlength="200" placeholder="напр. 4% от заказа" value="${E(p?.rate_note || '')}"${off}></label>
      </div>
      <label class="biz-check-v151"><input type="checkbox" name="erid_in_link"${p?.erid_in_link ? ' checked' : ''}${off}><span>Добавлять erid в ссылку</span></label>
      <label class="biz-check-v151"><input type="checkbox" name="enabled"${p?.enabled ? ' checked' : ''}${off}><span>Программа включена (только после договора с сетью и получения erid)</span></label>
      ${p ? `<details class="biz-details-v151"><summary>Адрес постбэка</summary>
        <p class="small muted">Укажи в кабинете сети. Секрет показывается один раз; в базе хранится только его хеш.</p>
        <p class="small muted" data-biz-sign-v164>${E(signHelp(p))}</p>
        <code class="biz-code-v151">${E(postbackUrl(p, S.secret?.id === p.id ? S.secret.value : ''))}</code>
        <div class="biz-actions-v151"><button type="button" class="mini-link" data-biz-copy-v151="${E(postbackUrl(p, S.secret?.id === p.id ? S.secret.value : ''))}">Скопировать</button>
        ${s.can_save ? `<button type="button" class="btn ghost biz-btn-v151" data-biz-padm-v151="secret" data-id="${E(p.id)}">${p.has_secret ? 'Выдать новый секрет' : 'Выдать секрет'}</button>` : ''}</div></details>` : ''}
      ${s.can_save ? `<div class="biz-actions-v151"><button type="submit" class="btn biz-btn-v151">${p ? 'Сохранить' : 'Добавить программу'}</button>${p ? `<button type="button" class="btn warn biz-btn-v151" data-biz-padm-v151="delete" data-id="${E(p.id)}">Удалить</button>` : ''}</div>` : ''}
    </form>`;
  }

  function feedForm(f, s) {
    const off = s.can_save ? '' : ' disabled', map = f.csv_map || {};
    return `<form class="card biz-feed-v151" data-biz-feed-v151="${E(f.id)}">
      <div class="biz-row-v151"><b>${E(f.shop)}</b><span>${f.labelled ? '<span class="biz-chip-v151 biz-chip-ok-v151">Маркировка есть</span>' : '<span class="biz-chip-v151 biz-chip-err-v151">Без erid — не показывается</span>'}
        ${f.fresh ? '<span class="biz-chip-v151 biz-chip-ok-v151">Цены свежие</span>' : '<span class="biz-chip-v151 biz-chip-pause-v151">Цены устарели — скрыто</span>'}</span></div>
      <p class="small muted">Последний удачный импорт: ${E(when(f.last_ok_at))}</p>
      <div class="biz-grid-v151">
        <label class="biz-field-v151"><span class="fieldlabel">Программа</span><select class="field" name="program_id"${off}><option value="">Без программы</option>${(s.programs || []).map(p => `<option value="${E(p.id)}"${f.program_id === p.id ? ' selected' : ''}>${E(p.title)}${p.enabled ? '' : ' (выключена)'}</option>`).join('')}</select></label>
        <label class="biz-field-v151"><span class="fieldlabel">Формат фида</span><select class="field" name="format" data-biz-format-v151${off}><option value="yml"${f.format !== 'csv' ? ' selected' : ''}>YML</option><option value="csv"${f.format === 'csv' ? ' selected' : ''}>CSV</option></select></label>
      </div>
      <fieldset class="biz-map-v151" data-biz-csv-v151${f.format === 'csv' ? '' : ' hidden'}><legend class="fieldlabel">Колонки CSV: название из первой строки или номер (1, 2, …)</legend>
        <div class="biz-grid-v151">${COLS.map(([k, l]) => `<label class="biz-field-v151"><span class="small">${l}${['id', 'name', 'price', 'url'].includes(k) ? ' *' : ''}</span><input class="field" name="map_${k}" maxlength="80" value="${E(map[k] || '')}"${off}></label>`).join('')}</div></fieldset>
      <label class="biz-field-v151"><span class="fieldlabel">Города доставки (через запятую; пусто — вся Россия)</span><input class="field" name="cities" maxlength="1000" value="${E((f.cities || []).join(', '))}"${off}></label>
      ${s.can_save ? '<button type="submit" class="btn ghost biz-btn-v151">Сохранить</button>' : ''}</form>`;
  }

  function stats() {
    const st = S.stats; if (!st) return '';
    const t = st.totals || {}, d = n => `<button type="button" class="btn ${S.days === n ? '' : 'ghost'} biz-btn-v151" data-biz-padm-v151="days" data-days="${n}" aria-pressed="${S.days === n}">${n} дней</button>`;
    const progRows = (st.programs || []).map(p => { const c = p.conversions || {}; return `<tr><td>${E(p.title)}</td><td>${Number(p.clicks) || 0}</td>${Object.keys(STATUS).map(k => `<td>${c[k] ? `${c[k].n} · ${rub(c[k].commission)}` : '—'}</td>`).join('')}</tr>`; }).join('');
    const dayRows = (st.days_rows || []).slice(0, 60).map(r => `<tr><td>${E(new Date(r.day).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }))}</td><td>${E(r.shop)}</td><td>${Number(r.clicks) || 0}</td></tr>`).join('');
    return `<h3>Статистика</h3><div class="biz-actions-v151">${d(7)}${d(30)}${d(90)}</div>
      <div class="biz-totals-v151"><div><small>Переходы</small><b>${Number(t.clicks) || 0}</b></div><div><small>Ждут подтверждения</small><b>${rub(t.pending)}</b></div><div><small>Подтверждено</small><b>${rub(t.approved)}</b></div><div><small>Отклонено / возвраты</small><b>${Number(t.declined) || 0} / ${Number(t.returned) || 0}</b></div></div>
      <p class="small muted">Только обезличенные счётчики: кто именно перешёл или купил, не хранится.</p>
      <div class="biz-table-v151"><table><thead><tr><th>Программа</th><th>Переходы</th>${Object.values(STATUS).map(v => `<th>${v}</th>`).join('')}</tr></thead><tbody>${progRows || '<tr><td colspan="6" class="muted">Пока нет данных.</td></tr>'}</tbody></table></div>
      <div class="biz-table-v151"><table><thead><tr><th>День</th><th>Магазин</th><th>Переходы</th></tr></thead><tbody>${dayRows || '<tr><td colspan="3" class="muted">Пока нет данных.</td></tr>'}</tbody></table></div>`;
  }

  function render() {
    const host = S.host; if (!host?.isConnected) return;
    const s = S.info;
    if (!s) { host.innerHTML = S.error ? `<div class="notice">${E(S.error)}</div>` : '<div class="biz-skel-v151"></div>'; return; }
    const off = s.can_save ? '' : ' disabled';
    host.innerHTML = `<h2>Партнёрские программы</h2>${S.error ? `<div class="notice">${E(S.error)}</div>` : ''}
      <p class="small muted">Партнёрские товары видит только автор желания, когда откликов нет дольше заданного времени; с первым откликом блок сворачивается. Товары без erid и рекламодателя не показываются, ссылки помечены как реклама и партнёрские. Коммерческие подключения включает владелец после договора с сетью.</p>
      ${s.can_save ? '' : '<p class="small muted">Настройки меняет владелец площадки.</p>'}
      <form class="card" data-biz-wait-v151><div class="biz-grid-v151">
        <label class="biz-field-v151"><span class="fieldlabel">Показывать через, часов без откликов</span><input class="field" type="number" name="wait_hours" min="1" max="720" value="${Number(s.wait_hours) || 24}"${off}></label>
        <label class="biz-field-v151"><span class="fieldlabel">Скрывать товары, если цены старше, дней</span><input class="field" type="number" name="stale_days" min="1" max="30" value="${Number(s.stale_days) || 3}"${off}></label></div>
        ${s.can_save ? '<button type="submit" class="btn biz-btn-v151">Сохранить</button>' : ''}</form>
      <h3>Программы</h3>${(s.programs || []).map(p => programForm(p, s)).join('')}${s.can_save ? programForm(null, s) : (s.programs || []).length ? '' : '<p class="small muted">Программ пока нет.</p>'}
      <h3>Фиды: программа, формат, города</h3>${(s.feeds || []).length ? s.feeds.map(f => feedForm(f, s)).join('') : '<p class="small muted">Сначала добавь фид выше, в разделе «Похожее в магазинах».</p>'}
      ${stats()}
      <h3>Интеграции продавцов</h3><p class="small muted">Включай сервис только после проверки на реальном аккаунте. Пока выключено — продавцы видят «Скоро», ничего не отправляется.</p>
      <form class="card" data-biz-providers-v151>${(s.providers || []).map(p => `<label class="biz-check-v151"><input type="checkbox" name="${E(p.provider)}"${p.enabled ? ' checked' : ''}${off}><span>${E(p.title)} <small class="muted">· подключено продавцов: ${Number(p.connected) || 0}</small></span></label>`).join('')}
        ${s.can_save ? '<button type="submit" class="btn ghost biz-btn-v151">Сохранить</button>' : ''}</form>`;
  }

  async function submit(form) {
    const f = new FormData(form), btn = form.querySelector('[type=submit]'); if (btn) btn.disabled = true;
    try {
      if (form.matches('[data-biz-wait-v151]')) await rpc('wait', { wait_hours: Number(f.get('wait_hours')), stale_days: Number(f.get('stale_days')) });
      else if (form.matches('[data-biz-prog-v151]')) await rpc('program_save', { id: form.dataset.bizProgV151 || null, network: f.get('network'), title: String(f.get('title') || '').trim(), link_template: String(f.get('link_template') || '').trim(), subid_param: f.get('subid_param'), rate_note: f.get('rate_note'), erid_in_link: f.get('erid_in_link') === 'on', enabled: f.get('enabled') === 'on' });
      else if (form.matches('[data-biz-feed-v151]')) {
        const csv_map = Object.fromEntries(COLS.map(([k]) => [k, String(f.get('map_' + k) || '').trim()]).filter(([, v]) => v));
        await rpc('feed_extra', { id: form.dataset.bizFeedV151, program_id: f.get('program_id') || '', format: f.get('format'), csv_map, cities: String(f.get('cities') || '').split(/[,;\n]+/).map(c => c.trim()).filter(Boolean) });
      } else if (form.matches('[data-biz-providers-v151]')) await rpc('providers_save', { providers: Object.fromEntries([...form.querySelectorAll('input[type=checkbox]')].map(i => [i.name, i.checked])) });
      say('Сохранено'); await load();
    } catch (e) { say(e.message); if (btn?.isConnected) btn.disabled = false; }
  }

  document.addEventListener('submit', e => {
    const form = e.target.closest?.('#adminPartnersV151 form'); if (!form) return;
    e.preventDefault(); submit(form);
  });
  document.addEventListener('change', e => {
    const s = e.target.closest?.('#adminPartnersV151 [data-biz-format-v151]'); if (!s) return;
    const fs = s.closest('form').querySelector('[data-biz-csv-v151]'); if (fs) fs.hidden = s.value !== 'csv';
  });
  document.addEventListener('click', async e => {
    const c = e.target.closest?.('#adminPartnersV151 [data-biz-copy-v151]');
    if (c) { navigator.clipboard?.writeText(c.dataset.bizCopyV151).then(() => say('Скопировано'), () => say('Не удалось скопировать')); return; }
    const b = e.target.closest?.('#adminPartnersV151 [data-biz-padm-v151]'); if (!b) return;
    const a = b.dataset.bizPadmV151;
    try {
      if (a === 'days') { S.days = Number(b.dataset.days) || 7; S.stats = await rpc('stats', { days: S.days }); render(); return; }
      if (a === 'secret') {
        if (b.textContent.includes('новый') && !confirm('Выдать новый секрет? Старый адрес постбэка перестанет приниматься.')) return;
        const r = await rpc('program_secret', { id: b.dataset.id }); S.secret = { id: b.dataset.id, value: r.secret };
        say('Секрет выдан — скопируй адрес постбэка сейчас'); await load();
        S.host?.querySelector(`[data-biz-prog-v151="${b.dataset.id}"] details`)?.setAttribute('open', '');
        return;
      }
      if (a === 'delete' && confirm('Удалить программу? Фиды останутся, но без программы; статистика конверсий будет удалена.')) { await rpc('program_delete', { id: b.dataset.id }); say('Удалено'); await load(); }
    } catch (err) { say(err.message); }
  });

  window.gimmiPartnersV151 = { mount(host) { S.host = host; S.secret = null; render(); load(); } };
})();
