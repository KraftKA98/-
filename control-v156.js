// ГИММИ 156: CONTROL — метрики и система. Загружается лениво (lazyScriptV138) только администраторам и владельцу.
// Разделы: воронка (AUD-076), источники (AUD-080), оценка ГИММИ (AUD-063), пользователи (AUD-077), совпадения фото (AUD-064),
// здоровье системы (AUD-078), переключатели (AUD-079); 157.9 — без предложений (CL2-ADM-02), продавцы и удержание (CL2-ADM-05). Все данные считает сервер с проверкой прав; здесь только показ.
(() => {
  'use strict';
  if (window.gimmiControlV156) return;
  gimmiCore.style('control-back-v164', `@media(min-width:900px){
    /* CONTROL шире обычной страницы; область стрелки повторяет его ширину. */
    .page-back-row-v50:has(~#main>#admin.active .c156){width:min(calc(100% - 64px),1440px);max-width:none}
    .page-back-row-v50:has(~#main>#admin.active .c156)>button{left:0}
    @media(min-width:1280px){#workNav:not([hidden])~.page-back-row-v50:has(~#main>#admin.active .c156){width:min(calc(100% - 320px),1440px);max-width:none}}
}`, 'screens');
  const E = s =>
    typeof esc === 'function'
      ? esc(s)
      : String(s ?? '').replace(
          /[&<>"']/g,
          c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
        );
  const say = t => {
    try {
      if (typeof toast === 'function') toast(t);
    } catch {
      /* без уведомления */
    }
  };
  const num = v => Number(v || 0).toLocaleString('ru-RU');
  const pct = (a, b) => (Number(b) > 0 ? Math.round((Number(a) * 100) / Number(b)) + '%' : '—');
  const day = v => (v ? new Date(v).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : '—');
  const when = v =>
    v
      ? new Date(v).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      : '—';
  const size = b => {
    b = Number(b) || 0;
    return b >= 1073741824
      ? (b / 1073741824).toFixed(2) + ' ГБ'
      : b >= 1048576
        ? (b / 1048576).toFixed(1) + ' МБ'
        : Math.max(1, Math.round(b / 1024)) + ' КБ';
  };
  const mins = m =>
    m == null
      ? '—'
      : m < 60
        ? Math.round(m) + ' мин'
        : m < 2880
          ? (m / 60).toLocaleString('ru-RU', { maximumFractionDigits: m < 600 ? 1 : 0 }) + ' ч'
          : Math.round(m / 1440) + ' дн';
  const stamp = () => (typeof accountStampV29 === 'function' ? accountStampV29() : null);
  const alive = (s, el) => (typeof accountCurrentV29 !== 'function' || accountCurrentV29(s)) && (!el || el.isConnected);
  const maintenance = () => gimmiCore.lazy('maintenance-v164.js', () => window.gimmiMaintenanceV164);
  async function rpc(name, action, data) {
    const { data: d, error } = await db.rpc(name, { p_action: action, p_data: data || {} });
    if (error) throw error;
    return d;
  }
  const control = (a, d) => rpc('gimmi_control', a, d),
    owner = (a, d) => rpc('gimmi_owner_v157', a, d),
    people = (a, d) => rpc('gimmi_admin_users_v156', a, d);

  const css = `
.c156{display:grid;gap:12px;min-width:0}
.c156-tabs{display:flex;flex-wrap:wrap;gap:6px}
.c156-tabs .btn{min-height:40px;padding:8px 12px}
.c156-card{padding:14px;border-radius:var(--g-radius-md,14px);border:1px solid var(--line,#e2ddcf);background:var(--g-paper);min-width:0;display:grid;gap:8px}
.c156-card h3,.c156-card h4{margin:0}
.c156-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}
.c156-stat{padding:10px 12px;border-radius:var(--g-radius-md,14px);background:var(--moss,#e3ead7);color:var(--forest,#2f4a3a);min-width:0}
.c156-stat b{display:block;font-size:22px;line-height:1.2;overflow-wrap:anywhere}
.c156-stat span{font-size:13px;opacity:.85}
.c156-bar{display:grid;grid-template-columns:minmax(0,9.5em) minmax(0,1fr) auto;gap:8px;align-items:center;font-size:14px}
.c156-bar i{display:block;height:10px;border-radius:var(--g-radius-sm,10px);background:var(--forest,#2f4a3a);opacity:.75;min-width:2px}
.c156-bar span:first-child{overflow-wrap:break-word}
.c156-meter{height:12px;border-radius:var(--g-radius-sm,10px);background:var(--milk-2,#ece8dc);overflow:hidden}
.c156-meter i{display:block;height:100%;background:var(--g-sage,#86a58c)}
.c156-meter i.warn{background:var(--g-amber,#c9a25a)}.c156-meter i.bad{background:#b5543c}
:is(.c156-wrap,.c156-scroll){overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch;background:linear-gradient(to left,var(--g-paper) 40%,transparent) right/36px 100% local,linear-gradient(to left,rgba(0,0,0,.2),transparent) right/12px 100% scroll;background-repeat:no-repeat}
.c156 table{border-collapse:collapse;width:100%;font-size:13px}
.c156 th,.c156 td{padding:6px 8px;border-bottom:1px solid var(--line,#e2ddcf);text-align:right;white-space:nowrap}
.c156 th{white-space:normal;overflow-wrap:break-word}
.c156 th:first-child,.c156 td:first-child{text-align:left}
.c156 td.wrap{white-space:normal;overflow-wrap:anywhere;text-align:left}
.c156-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.c156-scroll{overflow-x:auto}.c156-scroll th,.c156-scroll td{padding:6px 10px;text-align:left;white-space:nowrap}.c156-scroll th{white-space:normal}
.c156-row .btn{min-height:40px;padding:8px 14px}
.c156-note{font-size:13px;color:var(--muted,#6f6a5f)}
.c157-uhead{display:none}.c157-urow .c157-uname{display:grid;gap:2px}.c157-uid{font-size:13px;word-break:break-all}.c157-urow>[data-c156-card]{grid-column:1/-1}
@media (min-width:900px){.c157-uhead,.c157-urow{display:grid;grid-template-columns:minmax(0,1fr) 206px 72px 128px 226px;gap:12px;align-items:center}.c157-uhead{padding:6px 14px;font-size:13px;font-weight:750;color:var(--g-muted,#5f6b60);border-bottom:1px solid var(--g-line,#dce4da)}.c157-urow{margin:0;border-radius:0;border-width:0 0 1px}.c157-urow .c156-row{margin:0}}
.c157-use{margin:8px 0}.c157-bar{height:8px;border-radius:999px;background:var(--moss,#e3ead7);overflow:hidden;margin-top:4px}.c157-bar i{display:block;height:100%;background:var(--forest,#2f6b4f)}.c157-tips{flex:1 1 100%}.c157-tips summary{cursor:pointer}
.c156-chip{display:inline-block;font-size:13px;font-weight:750;padding:3px 9px;border-radius:999px;background:var(--moss,#e3ead7);color:var(--forest,#2f4a3a)}
.c156-chip.off{background:var(--milk-2,#ece8dc);color:var(--muted,#6f6a5f)}.c156-chip.err{background:#f6e1da;color:#8a3420}
.c156-user{display:grid;gap:6px;padding:12px;border-radius:var(--g-radius-md,14px);border:1px solid var(--line,#e2ddcf);background:var(--g-paper);min-width:0}
.c156-user .muted{overflow-wrap:anywhere}
.c156-photos{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.c156-photos figure{margin:0;min-width:0}
.c156-photos img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:var(--g-radius-md,14px);background:var(--milk-2,#ece8dc)}
.c156-photos figcaption{font-size:13px;color:var(--muted,#6f6a5f);overflow-wrap:anywhere}
.c156 ul{margin:0;padding-left:18px}
.c156 details>summary{cursor:pointer;font-weight:750}
`;
  gimmiCore.style('c156css', css); // AUDIT-039: в слой legacy
  /* Новый аудит, пп. 418, 408: заголовок-выбор раздела, шаги воронки, строки «Без предложений», таблицы строками на телефоне —
     в слое экранов: здесь меняются место и размер, цвета — из токенов. */
  gimmiCore.style(
    'c164css',
    `.c164-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0;min-width:0}
.page-back-row-v50:has(button:not([hidden]))~#main .c164-head{padding-left:52px}
.c164-pick{font:inherit;font-size:22px;font-weight:750;color:inherit;background:none;border:0;padding:0;min-height:44px;min-width:0;max-width:100%;cursor:pointer}
.c164-pick option{font-size:16px;font-weight:400;color:var(--g-text);background:var(--g-paper)}
.c156-tabs{display:none}
.c156-card,.c156-user{background:var(--g-paper);border-color:var(--g-line)}
.c156-stat small{display:block;font-size:13px;opacity:.7}
.c164-step small{display:block;font-size:13px;color:var(--g-muted)}
.c164-step.is-loss i{background:var(--g-amber);opacity:1}
.c164-step.is-loss small{color:var(--g-warn-ink);font-weight:600}
.c164-wish{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 8px;align-items:center;padding:5px 0;border-bottom:1px solid var(--g-line)}
.c164-wish-main{display:grid;gap:2px;min-width:0;min-height:44px;padding:0;border:0;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer}
.c164-wish-main b,.c164-wish-main span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.c164-wish-main span{font-size:13px;color:var(--g-muted)}
[data-stalled] span{white-space:normal}
.c164-wish.is-called .c164-wish-main span{color:var(--g-green);font-weight:600}
.c164-wish>.btn{min-height:44px;padding:8px 14px}
.c164-wish-more{grid-column:1/-1;display:grid;gap:8px;padding:6px 0 10px}
.c164-wish-more[hidden]{display:none}
.c164-filter select{flex:1 1 140px;min-width:0}
@media (min-width:1024px){.c156-tabs{display:flex}}
.c165-act span+span::before{content:" · "}
@media (min-width:900px){
/* Аудит 116, п. 667: CONTROL — на ту же ширину, что модерация (п. 636); в строке человека всё на своих местах, кнопки внутри */
#admin.active:has(.c156){width:min(calc(100% - 64px),1440px);max-width:none}
@media(min-width:1280px){#workNav:not([hidden])~#main>#admin.active:has(.c156){width:min(calc(100% - 320px),1440px)}}
.c156-bar,.c156-meter,.c156-note{max-width:820px}
.c157-urow{gap:6px 12px;padding:12px 14px}
.c157-urow .c157-uname,.c157-urow .c157-uid{min-width:0;overflow:hidden}
.c157-urow .c157-uid{white-space:nowrap;text-overflow:ellipsis;word-break:normal}
.c157-urow .c157-cell:nth-child(2){display:flex;gap:4px;white-space:nowrap}
.c165-act span{display:block;white-space:nowrap}.c165-act span+span::before{content:none}
.c157-urow>.c156-row{flex-wrap:nowrap;justify-content:flex-end;position:relative}
.c157-urow .c156-more>summary{white-space:nowrap}
.c157-urow .c156-more[open]>.c156-row{position:absolute;z-index:3;right:0;top:100%;display:grid;gap:6px;margin-top:4px;padding:10px;border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-paper);box-shadow:var(--g-shadow-2)}
}
@media (min-width:900px) and (max-width:1199px){
.c157-uhead,.c157-urow{grid-template-columns:minmax(0,1fr) 110px 72px 122px}
.c157-uhead>:last-child{display:none}.c157-urow .c157-cell:nth-child(2){flex-direction:column;align-items:flex-start}
.c157-urow>.c156-row{grid-column:1/-1}
}
.c165-turn{display:none}
@media (min-width:641px){.c156 .c156-views th,.c156 .c156-views td{text-align:left}}
@media (max-width:640px){
.c156 .c156-views{min-width:0}
.c156 table,.c156 tbody,.c156 tr,.c156 td{display:block}
.c156 thead{display:none}
.c156 tr{padding:8px 0;border-bottom:1px solid var(--g-line)}
.c156 td{display:flex;justify-content:space-between;gap:12px;padding:2px 0;border:0;white-space:normal;text-align:right;overflow-wrap:anywhere}
.c156 td::before{content:attr(data-th);flex:none;max-width:60%;color:var(--g-muted);text-align:left}
.c156 td:first-child{font-weight:750;text-align:left}
.c156 td:first-child::before{content:none}
.c156 :is(table[data-turn],table[data-fold]){display:none}
.c165-turn{display:block}
.c165-top{display:flex;justify-content:flex-end;gap:12px;margin:0;padding-bottom:6px;font-size:13px;color:var(--g-muted)}
.c165-top span:last-child,.c165-turn summary b{width:78px;text-align:right}
.c165-turn details{border-top:1px solid var(--g-line)}
.c156 .c165-turn summary{display:grid;grid-template-columns:minmax(0,1fr) 112px 78px;gap:10px;align-items:center;min-height:46px;font-size:14px;font-weight:400;list-style:none}
.c156 .is-fold summary{grid-template-columns:minmax(0,1fr) 78px 78px;overflow-wrap:anywhere}
.c165-turn summary::-webkit-details-marker{display:none}
.c165-turn summary b{font-size:16px;overflow-wrap:anywhere}
.c165-bars{display:flex;align-items:flex-end;gap:3px;height:28px}
.c165-bars.is-many{gap:1px}
.c165-bars i{flex:1;box-sizing:border-box;border-radius:2px 2px 0 0;background:var(--g-sage)}
.c165-bars .is-going{border:1px dashed var(--g-green);border-bottom:0;background:none}
.c165-turn dl{margin:0;padding:0 0 10px;font-size:14px}
.c165-turn dl div{display:flex;justify-content:space-between;gap:12px;padding:3px 0}
.c165-turn dt{color:var(--g-muted)}.c165-turn dd{margin:0}
}
`,
    'screens'
  );

  const SECTIONS = [
    ['funnel', 'Воронка'],
    /* 164.3.76 (аудит, п. 272): шаги на сайте, воронка продавца, стоимость привлечения */ ['growth', 'Рост'],
    ['sources', 'Источники'],
    ['nps', 'Оценка ГИММИ'],
    ['users', 'Пользователи'],
    ['photos', 'Совпадения фото'],
    ['health', 'Здоровье'],
    ['flags', 'Функции'],
    /* CL2-ADM-02, 05 (157.9): ранний рынок */ ['concierge', 'Без предложений'],
    ['sellers', 'Продавцы'],
    ['retention', 'Удержание'],
    /* ГИММИ 158 (AUDIT-110): North Star и ликвидность */ ['market', 'Рынок'],
    /* 164.3.13 (аудит, п. 242): доход и затраты на активного пользователя — только владельцу */ ...(typeof isOwner !==
      'undefined' && isOwner
      ? [['money', 'Доход и затраты']]
      : [])
  ];
  const remember = s => {
    try {
      sessionStorage.setItem('gimmi_control_v156', s);
    } catch {
      /* без памяти */
    }
  };
  const recall = () => {
    try {
      const v = sessionStorage.getItem('gimmi_control_v156');
      return v || 'funnel';
    } catch {
      return 'funnel';
    }
  };

  /* Новый аудит, п. 418: раздел — свой экран. Название раздела стоит в заголовке и само выбирает раздел; под ним — срок
     и сразу содержимое. Входящие модерации остались на экране «Модерация» (admin-tools-v138.js), сюда ведёт ссылка. */
  function open(host, section) {
    if (!host) return;
    /* «concierge:day» — с отбором «дольше суток»: так открывает плитка «Сегодня» (ADM-003). */
    const [want, pick0] = String(section || recall()).split(':');
    const sec = SECTIONS.some(x => x[0] === want) ? want : 'funnel';
    remember(sec);
    const back =
      host.id === 'adminControlV156'
        ? '<button type="button" class="mini-link" data-action="admin-section-v158" data-target="reports">Модерация</button>'
        : '';
    const pick = SECTIONS.map(([k, t]) => `<option value="${k}"${k === sec ? ' selected' : ''}>${t}</option>`).join('');
    const tabs = SECTIONS.map(
      ([k, t]) =>
        `<button type="button" role="tab" aria-selected="${k === sec}" class="btn ${k === sec ? '' : 'ghost'}" data-c156-tab="${k}">${t}</button>`
    ).join('');
    host.innerHTML = `<div class="c156" data-c156="${sec}"><h2 class="c164-head"><select class="c164-pick" data-c156-pick aria-label="Раздел">${pick}</select>${back}</h2>
      <div class="c156-tabs" role="tablist" aria-label="Разделы">${tabs}</div><p class="notice" role="status" data-maintenance-control hidden></p><div data-c156-body><div class="loader">Загрузка…</div></div></div>`;
    const root = host.firstElementChild;
    root.addEventListener('click', e => {
      const t = e.target.closest('[data-c156-tab]');
      if (t) {
        open(host, t.dataset.c156Tab);
        return;
      }
      const a = e.target.closest('[data-c156-act]');
      if (a && !a.disabled) void act(root, a);
    });
    root.addEventListener('submit', e => {
      const f = e.target.closest('[data-c156-form]');
      if (f) {
        e.preventDefault();
        void submit(root, f);
      }
    });
    root.addEventListener('change', e => {
      const p = e.target.closest('[data-c156-pick]');
      if (p) return open(host, p.value);
      const s = e.target.closest('[data-c156-period]');
      if (s) return void load(root, sec, { period: Number(s.value) });
      // п. 408: отбор желаний по городу и категории
      const f = e.target.closest('[data-c164-filter]');
      if (f) void load(root, 'concierge', { ...calls.filter, [f.dataset.c164Filter]: f.value });
    });
    void maintenance().then(m => m.bindControl(root), error => gimmiCore.report('maintenance', 'control', error));
    void load(root, sec, pick0 === 'day' ? { older: '1' } : {});
  }
  /* п. 418: на телефоне таблица читается строками «название — число»: подпись столбца берётся из заголовка. */
  function fill(el, html) {
    el.innerHTML = html;
    for (const table of el.querySelectorAll('table')) {
      const heads = [...table.querySelectorAll('thead th')].map(th => th.textContent.trim());
      for (const tr of table.querySelectorAll('tbody tr'))
        [...tr.children].forEach((td, i) => {
          if (td.colSpan === 1 && heads[i]) td.dataset.th = heads[i];
        });
      if (table.dataset.turn) turn(table, heads);
      if (table.dataset.fold) fold(table, heads);
    }
  }
  /* Аудит 116, п. 682: на телефоне таблица по неделям повёрнута: строка — показатель, в ней столбики по неделям и число за последнюю;
     нажатие раскрывает точные числа — те же ячейки, что в таблице на компьютере. Неделя, которая ещё идёт, — пунктиром. */
  const weigh = text => {
    const n = parseFloat(text.replace(/\s/g, '').replace(',', '.')) || 0;
    return n * (/^[\d,.\s]+ч/.test(text) ? 60 : /^[\d,.\s]+дн/.test(text) ? 1440 : 1);
  };
  const weeksOf = (list, key, unit) => { // порядок строк и подпись последнего срока
    const at = x => String(x?.[key] || ''), newest = at(list[0]) > at(list[list.length - 1]) ? list[0] : list[list.length - 1];
    const going = unit === 'неделя' ? Date.parse(at(newest)) + 7 * 864e5 > Date.now() : at(newest) === new Date().toISOString().slice(0, 7);
    return `data-turn="${newest === list[0] && list.length > 1 ? 'desc' : 'asc'}" data-going="${going ? (unit === 'неделя' ? 'эта неделя' : 'этот месяц') : ''}"`;
  };
  function turn(table, heads) {
    const rows = [...table.querySelectorAll('tbody tr')].map(tr => [...tr.children].map(td => td.textContent.trim()));
    if (!rows.length) return;
    if (table.dataset.turn === 'desc') rows.reverse();
    const last = rows[rows.length - 1], going = table.dataset.going;
    const lines = heads.slice(1).map((name, k) => {
      const cells = rows.map(r => r[k + 1] || '—'), sizes = cells.map(weigh);
      const top = cells.some(c => /^[\d,.]+%$/.test(c)) ? 100 : Math.max(1, ...sizes);
      const bars = sizes.map((n, i) => `<i${i === rows.length - 1 && going ? ' class="is-going"' : ''} style="height:${Math.max(7, Math.round((n * 100) / top))}%"></i>`).join('');
      return `<details><summary><span>${E(name)}</span><span class="c165-bars${rows.length > 13 ? ' is-many' : ''}" aria-hidden="true">${bars}</span><b>${E(last[k + 1])}</b></summary>
        <dl>${rows.map((r, i) => `<div><dt>${E(r[0])}${i === rows.length - 1 && going ? ' · ещё идёт' : ''}</dt><dd>${E(cells[i])}</dd></div>`).join('')}</dl></details>`;
    });
    const wrap = table.parentElement;
    wrap.insertAdjacentHTML('afterend', `<div class="c165-turn"><p class="c165-top"><span>${E(rows[0][0])} — ${E(last[0])}</span><span>${going || E(last[0])}</span></p>${lines.join('')}
      <p class="c156-note">У каждой строки свой масштаб: строки между собой не сравнивай. Проценты — от 0 до 100.${going ? ' Пунктир — срок ещё не закончился.' : ''} Нажми на строку — точные числа.</p></div>`);
  }
  /* п. 682: источники на телефоне — строкой: открыли сайт и оставили желания; остальные шаги — по нажатию. */
  function fold(table, heads) {
    const at = [heads.indexOf('Сайт'), heads.indexOf('Желание')];
    const lines = [...table.querySelectorAll('tbody tr')].map(tr => {
      const c = [...tr.children].map(td => E(td.textContent.trim()));
      return `<details><summary><span>${c[0]}</span><b>${c[at[0]]}</b><b>${c[at[1]]}</b></summary><dl>${c.slice(1).map((v, i) => `<div><dt>${E(heads[i + 1])}</dt><dd>${v}</dd></div>`).join('')}</dl></details>`;
    });
    table.parentElement.insertAdjacentHTML('afterend', `<div class="c165-turn is-fold"><p class="c165-top"><span>Сайт</span><span>Желание</span></p>${lines.join('')}</div>`);
  }
  const body = root => root.querySelector('[data-c156-body]');
  async function load(root, sec, opts) {
    const el = body(root),
      s = stamp();
    el.innerHTML = '<div class="loader">Загрузка…</div>';
    try {
      let html = '';
      if (sec === 'funnel') html = funnel(await control('funnel', { weeks: opts.period || 8 }), opts.period || 8);
      else if (sec === 'growth')
        html = growth(await rpc('gimmi_growth', 'get', { weeks: opts.period || 4 }), opts.period || 4);
      else if (sec === 'sources')
        html = sources(await control('sources', { days: opts.period || 90 }), opts.period || 90);
      else if (sec === 'nps') html = nps(await control('nps', { days: opts.period || 90 }), opts.period || 90);
      else if (sec === 'users') html = usersForm();
      else if (sec === 'photos')
        html = photos(await control('photos', { status: opts.status || 'new' }), opts.status || 'new');
      else if (sec === 'health')
        html =
          usage(await owner('usage').catch(() => null)) +
          health(await control('health')) +
          ops(await rpc('gimmi_ops_admin', 'state').catch(() => null));
      else if (sec === 'flags') {
        const d = await rpc('gimmi_flags_admin_v156', 'list');
        html = flags(d, await (await maintenance()).adminCard(d.can_manage, when));
      }
      else if (sec === 'concierge') {
        const filter = { city: opts.city || '', category: opts.category || '', older: opts.older || '' };
        html = concierge(await control('concierge', { ...filter, older: !!filter.older }), (await owner('niche').catch(() => null))?.niche || '', filter);
      }
      else if (sec === 'sellers') html = sellers(await control('sellers'));
      else if (sec === 'retention') html = retention(await control('retention'));
      else if (sec === 'market')
        html = stalled(await control('stalled').catch(e => { gimmiCore.report('stalled-deals', 'control', e); return null; })) + northStar(
          await db.rpc('gimmi_northstar_v158', { p_weeks: 8 }).then(({ data, error }) => {
            if (error) throw error;
            return data;
          })
        );
      else if (sec === 'money') html = moneyView(await rpc('gimmi_money', 'get'));
      if (!alive(s, el)) return;
      fill(el, html);
      if (sec === 'users') { void revoked(root); void search(root, false); }
      if (sec === 'photos') void thumbs(el);
    } catch (err) {
      if (!alive(s, el)) return;
      el.innerHTML = `<div class="notice" role="alert">Раздел не загрузился: ${E(err?.message || 'нет связи')}. <button type="button" class="btn ghost" data-c156-tab="${sec}">Повторить</button></div>`;
    }
  }
  const period = (value, items) =>
    `<label class="c156-row small">Период <select class="field" data-c156-period style="width:auto">${items.map(([v, t]) => `<option value="${v}"${v === value ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
  // Новый аудит, п. 412: под числом — срок, за который оно посчитано («за 8 недель», «за эту неделю»).
  const stat = (v, label, per) =>
    `<div class="c156-stat"><b>${v}</b><span>${E(label)}</span>${per ? `<small>${E(per)}</small>` : ''}</div>`;
  const term = w => (Number(w) === 1 ? 'за эту неделю' : Number(w) === 26 ? 'за полгода' : `за ${Number(w)} ${Number(w) < 5 ? 'недели' : 'недель'}`);
  // Одни и те же три числа о скорости ответа — в «Воронке», «Продавцах» и «Рынке» (сервер: gimmi_core.first_offer).
  const firstStats = (f, per) =>
    stat(mins(f.median_minutes), 'Первое предложение', per) +
    (f.wishes == null ? '' : stat(pct(f.waiting, f.wishes), 'Желаний ждут ответа', `${num(f.waiting)} из ${num(f.wishes)} · ${per}`));

  /* ---------- AUD-076: воронка ---------- */
  /* Новый аудит, п. 418: воронка начинается с желаний. У каждого шага — доля от прошлого, самая большая потеря выделена;
     посещения и регистрации — отдельной строкой: рядом с ними остальные шаги выглядели одинаковой точкой. */
  function funnel(d, weeks) {
    const t = d.total || {},
      f = t.first_offer || { median_minutes: t.median_mins },
      per = term(weeks);
    const steps = [
      ['Желания', t.wishes],
      ['Получили предложение', t.with_offer],
      ['Выбран продавец', t.chosen],
      ['Сделка завершена', t.completed],
      ['Оставлен отзыв', t.reviewed]
    ].map(([k, v]) => [k, Number(v) || 0]);
    const share = i => (i && steps[i - 1][1] > 0 ? steps[i][1] / steps[i - 1][1] : null);
    let loss = 0;
    steps.forEach((x, i) => {
      if (share(i) != null && (!loss || share(i) < share(loss))) loss = i;
    });
    const top = Math.max(1, steps[0][1]);
    const bar = ([k, v], i) => {
      const part = share(i) == null ? '—' : Math.round(share(i) * 100) + '%';
      const note = i ? `<small>${part} от прошлого шага${i === loss ? ' — самая большая потеря' : ''}</small>` : '';
      const width = Math.min(100, Math.max(1, Math.round((v * 100) / top)));
      return `<div class="c156-bar c164-step${i === loss ? ' is-loss' : ''}" data-step="${v}"><span>${k}${note}</span><i style="width:${width}%"></i><b>${num(v)}</b></div>`;
    };
    const rows = (d.cohorts || [])
      .map(c => {
        const w = c.first_offer || { median_minutes: c.median_mins };
        return `<tr><td>${day(c.week)}</td><td>${num(c.visits)}</td><td>${num(c.signups)}</td><td>${num(c.wishes)}</td>
          <td>${pct(c.offer24, c.mature24)}</td><td>${pct(c.offer48, c.mature48)}</td><td>${mins(w.median_minutes)}</td><td>${w.waiting == null ? '—' : num(w.waiting)}</td>
          <td>${num(c.chosen)}</td><td>${num(c.completed)}</td><td>${num(c.reviewed)}</td><td>${pct(c.repeat_buyers, c.buyers)}</td></tr>`;
      })
      .join('');
    const heads = ['Неделя', 'Новые браузеры', 'Регистрации', 'Желания', 'За 24 ч', 'За 48 ч', 'Первое предложение', 'Ждут ответа', 'Выбор', 'Сделка', 'Отзыв', 'Повторные'];
    return `${period(weeks, [
      [4, '4 недели'],
      [8, '8 недель'],
      [12, '12 недель'],
      [26, 'полгода']
    ])}
      <section class="c156-card" aria-label="Воронка"><h3>От желания до отзыва, ${per}</h3>${steps.map(bar).join('')}
      <p class="small" data-c164-visits>До желания: новых браузеров ${num(t.visits)} · регистраций ${num(t.signups)} · посещений: новых ${num(d.sessions?.fresh)}, повторных ${num(d.sessions?.back)}</p></section>
      <div class="c156-grid">${firstStats(f, per)}${stat(pct(t.offer24, t.mature24), 'С предложением за 24 ч', per)}${stat(pct(t.offer48, t.mature48), 'За 48 ч', per)}${stat(pct(t.repeat_buyers, t.buyers), 'Повторные покупатели', per)}</div>
      <p class="c156-note">«Первое предложение» — сколько обычно ждёт желание до первого ответа другого человека; скрытые желания не считаются.
${d.counted_since ? ` Желания команды и ограниченных аккаунтов тоже: с ${day(d.counted_since)} правило одно для всех сводок, поэтому числа прошлых недель могли измениться.` : ''}
      Доля «за 24/48 ч» считается по желаниям старше суток / двух суток.
      «Новые браузеры» — первые открытия сайта на устройстве, учитываются с ${d.visits_since ? day(d.visits_since) : 'выхода версии 156'}.
      «Посещения»${d.sessions?.since ? ' (считаются с ' + day(d.sessions.since) + ')' : ''} — один раз в день с браузера: новое или повторное.
      Повторный покупатель — уже публиковал желание раньше. Только суммы, без личных данных.</p>
      <section class="c156-card"><h3>По неделям публикации желания</h3><div class="c156-wrap"><table ${weeksOf(d.cohorts || [], 'week', 'неделя')}><thead><tr>${heads.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }

  /* ---------- 164.3.76 (аудит, п. 272): рост ---------- */
  const STEPS = [
    // шаг, название в списке, заголовок столбца
    ['open', 'Открыли сайт', 'Сайт'],
    ['look', 'Посмотрели раздел или желание', 'Просмотр'],
    ['form', 'Открыли форму желания', 'Форма'],
    ['ask', 'Увидели уточняющие вопросы', 'Вопросы'],
    ['asked', 'Ответили хотя бы на один', 'Ответ'],
    ['login', 'Открыли вход', 'Вход'], // аудит 119, п. 862
    ['signup', 'Регистрация', 'Регистрация'],
    ['publish', 'Опубликовали желание', 'Желание'],
    ['chat', 'Открыли переписку', 'Переписка'],
    ['offer', 'Отправили предложение', 'Предложение'],
    ['choose', 'Выбрали продавца', 'Выбор'],
    ['share', 'Поделились желанием', 'Поделились'], // новый аудит, п. 509
    ['shared', 'Пришли по ссылке из «Поделиться»', 'По ссылке']
  ];
  const bars = list => {
    const max = Math.max(1, ...list.map(x => Number(x[1]) || 0));
    return list
      .map(
        ([title, n, more]) =>
          `<div class="c156-bar"><span>${title}${more ? `<br><small class="muted">${more}</small>` : ''}</span><i style="width:${Math.max(1, Math.round(((Number(n) || 0) * 100) / max))}%"></i><b>${num(n)}</b></div>`
      )
      .join('');
  };
  const stepTable = (rows, first, cell, attrs = '') =>
    `<div class="c156-wrap"><table ${attrs}><thead><tr><th>${first}</th>${STEPS.map(x => `<th>${x[2]}</th>`).join('')}<th>Ушли сразу</th></tr></thead><tbody>${rows
      .map(
        r =>
          `<tr><td class="wrap">${cell(r)}</td>${STEPS.map(x => `<td>${num(r.steps?.[x[0]])}</td>`).join('')}<td>${left(r.steps?.open, r.steps?.look)}</td></tr>`
      )
      .join('')}</tbody></table></div>`;
  /* 164.3.86 (п. 258): готовый текст для городского сообщества — только открытые желания, без имён авторов. */
  const cityWishes = () => {
    const from = Date.now() - 7 * 864e5,
      map = new Map();
    for (const r of requests)
      if (r.status === 'open' && !r.is_hidden && r.city && Date.parse(r.created_at) > from && requestIsCurrent(r))
        map.set(r.city, [...(map.get(r.city) || []), r]);
    return [...map].sort((a, b) => b[1].length - a[1].length);
  };
  /* Аудит 119, п. 865: ссылка ведёт сразу в каталог этого города, а город в метке кампании разделяет посты разных групп. */
  const LATIN = Object.fromEntries('а-a б-b в-v г-g д-d е-e ё-e ж-zh з-z и-i й-y к-k л-l м-m н-n о-o п-p р-r с-s т-t у-u ф-f х-h ц-c ч-ch ш-sh щ-sch ы-y э-e ю-yu я-ya'.split(' ').map(x => x.split('-')));
  const latin = city => city.toLowerCase().replace(/[а-яё]/g, x => LATIN[x] || '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const cityLink = city => new URL('./?' + new URLSearchParams({ go: 'catalog', city, utm_source: 'community', utm_medium: 'post', utm_campaign: latin(city) }), location.href).href;
  const cityText = ([city, list]) =>
    [
      `Что ищут в ГИММИ на этой неделе — ${city}:`,
      '',
      ...list.slice(0, 7).map(r => `• ${r.title}${Number(r.budget) > 0 ? ' — до ' + money(r.budget) : ''}`),
      '',
      'Есть что предложить? Назови свою цену: ' + cityLink(city)
    ].join('\n');
  function cityColumn() {
    const all = cityWishes();
    if (!all.length) return '<p class="c156-note">За последние 7 дней новых открытых желаний с городом нет.</p>';
    return `<label class="fieldlabel" for="c164City">Город</label><select id="c164City" class="field" data-action-change="city-column-v164">${all.map(([city, list]) => `<option value="${E(city)}">${E(city)} · ${num(list.length)}</option>`).join('')}</select>
      <textarea class="field" rows="9" readonly aria-label="Текст рубрики" data-city-text-v164>${E(cityText(all[0]))}</textarea><button type="button" class="btn ghost" data-action="city-copy-v164">Скопировать текст</button>
      <p class="c156-note"><b>Куда отправлять:</b> ВКонтакте, MAX, Дзен, городские сайты. <b>Не отправляй в Telegram и на YouTube:</b> с 1 января 2027 года реклама там запрещена, а считается ли рубрика рекламой, юрист ещё не ответил. Публикуй в день, когда скопировал: желания закрываются.</p>`;
  }
  gimmiCore.actions.on('city-column-v164', el => {
    const found = cityWishes().find(x => x[0] === el.value);
    if (found) el.parentElement.querySelector('[data-city-text-v164]').value = cityText(found);
  });
  gimmiCore.actions.on('city-copy-v164', async el => {
    try {
      await navigator.clipboard.writeText(el.parentElement.querySelector('[data-city-text-v164]').value);
      toast('Текст скопирован');
    } catch (e) {
      gimmiCore.report('city-copy', 'control-v156', e);
      toast('Не получилось скопировать. Выдели текст вручную');
    }
  });
  const left = (open, look) => pct(Math.max(0, (Number(open) || 0) - (Number(look) || 0)), Number(open) || 0);
  /* Аудит 119, п. 863: источник записан только у тех, кто разрешил аналитику, — цена регистрации границами, а не одной цифрой. */
  const CONSENTED = 'Считаются только те, кто разрешил аналитику.';
  const price = c => {
    if (c.rub == null) return '—';
    if (c.registered == null) return c.cac == null ? '—' : cost164(c.cac);
    const blind = Math.max(0, c.registered - c.known), sum = n => num(Math.round(c.rub / n));
    if (!c.signups && !blind) return '—';
    const text = !blind ? cost164(c.cac) : c.signups ? `от ${sum(c.signups + blind)} до ${sum(c.signups)} ₽` : `от ${sum(blind)} ₽`;
    return text + (c.known * 2 < c.registered ? '<br><small class="muted">данных мало для вывода</small>' : '');
  };
  function growth(d, weeks) {
    const s = d.steps || {},
      n = k => Number(s[k]?.n) || 0,
      seller = d.sellers || {};
    const list = STEPS.map(([k, title]) => [
      title,
      n(k),
      [
        ['телефон', 'phone'],
        ['компьютер', 'desktop'],
        ['приложение', 'app']
      ]
        .filter(([, kind]) => Number(s[k]?.[kind]) > 0)
        .map(([label, kind]) => `${label} ${num(s[k][kind])}`)
        .join(' · ')
    ]);
    const channels = (d.channels || [])
      .map(
        c =>
          `<tr><td>${E(c.month)}</td><td class="wrap">${E(c.source)}${c.campaign ? ' · ' + E(c.campaign) : ''}</td><td>${c.rub == null ? '—' : cost164(c.rub)}</td><td>${num(c.signups)}</td><td>${num(c.wishers)}</td><td>${c.registered == null ? '—' : `${num(c.known)} из ${num(c.registered)}`}</td><td class="wrap"><span>${price(c)}</span></td></tr>`
      )
      .join('');
    const month = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Yekaterinburg', year: 'numeric', month: '2-digit' });
    return `${period(weeks, [
      [1, 'эта неделя'],
      [4, '4 недели'],
      [12, '12 недель'],
      [26, 'полгода']
    ])}
      <div class="c156-grid">${stat(left(n('open'), n('look')), 'Ушли с первого экрана')}${stat(pct(n('form'), n('open')), 'Открыли форму желания')}${stat(pct(n('publish'), n('form')), 'Из формы — опубликовали')}${stat(pct(n('signup'), n('login')), 'Из окна входа — зарегистрировались')}</div>
      <section class="c156-card" aria-label="Шаги на сайте"><h3>Шаги на сайте</h3>${bars(list)}
      <p class="c156-note"><b>${CONSENTED}</b> Подтверждение почты открывает сайт заново: такое посещение считается дважды.</p>
      <p class="c156-note">Каждый шаг — один раз за открытие сайта${d.since ? `, считается с ${day(d.since)}` : ''}.
      Посещения короче четырёх секунд могут не попасть в счёт. Владелец и модераторы не считаются. Хранятся только суммы за день: кто именно сделал шаг, узнать нельзя.</p></section>
      ${(d.by_week || []).length ? `<section class="c156-card"><h3>По неделям</h3>${stepTable(d.by_week, 'Неделя', r => day(r.week), weeksOf(d.by_week, 'week', 'неделя'))}</section>` : ''}
      ${(d.by_source || []).length ? `<section class="c156-card"><h3>По источникам</h3>${stepTable(d.by_source, 'Источник', r => E(r.source), 'data-fold="1"')}<p class="c156-note"><b>${CONSENTED}</b> Источник — первая метка utm_source или сайт, с которого пришли; «direct» — без метки.</p></section>` : ''}
      ${d.invites ? `<section class="c156-card" aria-label="Приглашения продавцов"><h3>Приглашения продавцов</h3><p>Желаний за период: ${num(d.invites.wishes)}, к ${num(d.invites.invited)} из них звали продавцов (${pct(d.invites.invited, d.invites.wishes)}).</p>
      <p class="c156-note">Ссылок отправлено: ${num(d.invites.sent)} · открыто: ${num(d.invites.opened)} · с ответом: ${num(d.invites.answered)}. Источник таких посещений — invite.</p></section>` : ''}
      ${
        d.points
          ? `<section class="c156-card" aria-label="Таблички магазинов"><h3>Таблички магазинов</h3><p>Табличек сделано: ${num(d.points.signs)} · дали желания за период: ${num(d.points.active)} · желаний: ${num(d.points.wishes)} · с предложением: ${num(d.points.offered)}.</p>
      <p class="c156-note">Продавец делает табличку сам: «Кабинет продавца → Продвижение». Источник таких посещений — point.</p></section>
      <section class="c156-card" aria-label="Рубрика для городских сообществ"><h3>Рубрика «Что ищут в городе»</h3>${cityColumn()}</section>`
          : ''
      }
      ${
        d.digest
          ? `<section class="c156-card" aria-label="Недельная сводка продавцам"><h3>Недельная сводка продавцам</h3><p>Отправлено: ${num(d.digest.sent)} · продавцов: ${num(d.digest.sellers)} · вернулись за 48 часов: ${num(d.digest.returned)} (${pct(d.digest.returned, d.digest.sent)}).</p>
      <p class="c156-note">Уходит тем, кто выбрал разделы и не заходил 7 дней, — только если в этих разделах есть новые желания. После трёх сводок подряд без захода отправка прекращается.</p></section>`
          : ''
      }
      <section class="c156-card" aria-label="Воронка продавца"><h3>Воронка продавца</h3>${bars([
        ['Регистрации', seller.registered],
        ['Из них продавцы', seller.sellers],
        ['Отправили предложение', seller.offered],
        ['Их выбрали', seller.chosen],
        ['Завершили сделку', seller.completed]
      ])}<p class="c156-note">Те, кто зарегистрировался за период.
      Продавец — подписался на категорию, указал в профиле компанию или отправил предложение.${seller.median_hours == null ? '' : ` До первого предложения — обычно ${E(String(seller.median_hours).replace('.', ','))} ч.`} Удержание по неделям — во вкладке «Удержание».</p></section>
      ${
        d.can_manage
          ? `<section class="c156-card"><h3>Стоимость привлечения</h3><p class="c156-note">Расход на рекламу за месяц ÷ регистрации с этой меткой. Расход без кампании делится на все регистрации источника.
      <b>${CONSENTED}</b> Поэтому вместо одной цены — границы: нижняя, если все регистрации месяца без источника пришли с этой рекламы, верхняя — если ни одна.</p>
      ${channels ? `<div class="c156-wrap"><table><thead><tr>${['Месяц', 'Источник', 'Расход', 'Регистрации', 'Создали желание', 'Источник известен', 'Одна регистрация'].map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${channels}</tbody></table></div>` : '<p class="c156-note">Регистраций с метками и расходов пока нет</p>'}</section>
      <form class="c156-card" data-c156-form="growth"><h3>Расход на рекламу</h3>
      <div class="c156-row"><label>Месяц<input class="field" type="month" name="month" required value="${month}" max="${month}"></label>
      <label>Источник (utm_source)<input class="field" name="source" required maxlength="60" autocapitalize="none" placeholder="vk"></label>
      <label>Кампания (utm_campaign)<input class="field" name="campaign" maxlength="60" autocapitalize="none" placeholder="можно не указывать"></label>
      <label>Сумма, ₽<input class="field" type="number" name="rub" required min="0" step="1" inputmode="decimal"></label></div>
      <p class="c156-note">Чтобы убрать запись, укажи 0.</p><button class="btn" type="submit">Сохранить</button></form>`
          : ''
      }`;
  }

  /* ---------- AUD-080: источники ---------- */
  function sources(d, days) {
    const rows = (d.rows || [])
      .map(
        r =>
          `<tr><td class="wrap">${E(r.source)}${r.medium ? ' <span class="c156-note">· ' + E(r.medium) + '</span>' : ''}</td><td>${num(r.visits)}</td><td>${num(r.users)}</td><td>${num(r.wishes)}</td><td>${num(r.deals)}</td><td>${pct(r.deals, r.users)}</td></tr>`
      )
      .join('');
    const camps = (d.campaigns || []).map(c => `<li>${E(c.source)} · ${E(c.campaign)} — ${num(c.users)}</li>`).join('');
    return `${period(days, [
      [30, '30 дней'],
      [90, '90 дней'],
      [365, 'год']
    ])}
      <section class="c156-card"><h3>Источник → пользователи → желания → сделки</h3><div class="c156-wrap"><table><thead><tr><th>Источник</th><th>Визиты</th><th>Пользователи</th><th>Желания</th><th>Сделки</th><th>Сделки на польз.</th></tr></thead><tbody>${rows || '<tr><td colspan="6">Пока нет данных</td></tr>'}</tbody></table></div>
      <p class="c156-note">Пользователи — зарегистрированные за период; желания и завершённые сделки — их (как покупателей). «direct» — без метки и без сайта-источника, «не определён» — зарегистрировались до версии 156 или на другом устройстве. <b>${CONSENTED}</b> Источник берётся из меток utm_source/utm_medium/utm_campaign или домена сайта, с которого пришли.</p></section>
      ${camps ? `<section class="c156-card"><h3>Кампании</h3><ul>${camps}</ul></section>` : ''}`;
  }

  /* ---------- AUD-063: оценка ГИММИ ---------- */
  function nps(d, days) {
    const scores = Array.isArray(d.scores) ? d.scores : [],
      max = Math.max(1, ...scores.map(Number));
    const role = k => (d.by_role?.[k] ? `${d.by_role[k].nps ?? '—'} (${num(d.by_role[k].total)})` : '—');
    return `${period(days, [
      [30, '30 дней'],
      [90, '90 дней'],
      [365, 'год']
    ])}
      <div class="c156-grid">${stat(d.nps ?? '—', 'Индекс NPS (−100…100)')}${stat(num(d.total), 'Ответов')}${stat(pct(d.promoters, d.total), 'Сторонники (9–10)')}${stat(pct(d.detractors, d.total), 'Критики (0–6)')}${stat(num(d.dismissed), '«Не сейчас»')}</div>
      <section class="c156-card"><h3>Оценки 0–10</h3>${scores.map((n, i) => `<div class="c156-bar"><span>${i}</span><i style="width:${Math.max(1, Math.round((Number(n) * 100) / max))}%"></i><b>${num(n)}</b></div>`).join('')}
      <p class="c156-note">Покупатели: ${role('buyer')} · Продавцы: ${role('seller')}. Вопрос задаётся после завершённой сделки, не чаще раза в 30 дней.</p></section>
      <section class="c156-card"><h3>Что улучшить</h3>${(d.comments || []).length ? `<ul>${d.comments.map(c => `<li><b>${Number(c.score)}</b> · ${c.role === 'seller' ? 'продавец' : 'покупатель'} · ${day(c.day)}<br>${E(c.comment)}</li>`).join('')}</ul>` : '<p class="c156-note">Пока нет комментариев</p>'}<p class="c156-note">Без имён: только оценка, роль и дата.</p></section>`;
  }

  /* ---------- AUD-077: пользователи ---------- */
  const userState = new WeakMap();
  function usersForm() {
    return `<form class="c156-card" data-c156-form="search"><label class="fieldlabel" for="c156q">Имя, телефон, почта или id</label><input id="c156q" class="field" name="q" maxlength="120" autocomplete="off" placeholder="Например, Анна или +7 900 123-45-67"><div class="c156-row"><button class="btn" type="submit">Найти</button><button class="btn ghost" type="button" data-c156-act="views">Журнал просмотров</button></div><p class="c156-note">Поиск выполняется на сервере, по 20 человек. Телефон и почта показываются частично. Каждый просмотр карточки записывается в журнал: кто, кого и когда.</p></form><div data-c156-revoked></div><div data-c156-users></div>`;
  }
  /* Аудит 164.3.117, п. 791: кто отозвал согласие и до какого дня владельцу решить, что делать с данными. */
  async function revoked(root, params = {}) {
    const box = root.querySelector('[data-c156-revoked]');
    if (!box || typeof isOwner === 'undefined' || !isOwner) return;
    const s = stamp();
    try {
      const list = await gimmiCore.rpc('gimmi_consent_cases', params, { retry: 0, module: 'control-v156' });
      if (!alive(s, box)) return;
      const open = list.filter(x => !x.closed_at), done = list.length - open.length;
      box.innerHTML = list.length ? `<section class="c156-card"><h3>Отозвали согласие${open.length ? ' · ' + num(open.length) : ''}</h3>
        <p class="c156-note">Открытые желания этих людей на паузе. Реши до срока, что делать с данными, и запиши решение.</p>
        ${open.map(x => `<form class="c156-row" data-c156-form="revoked" data-id="${E(x.user_id)}"><p><b>${E(x.name || 'Без имени')}</b> · отозвано ${day(x.revoked_at)} ·
          <span class="c156-chip ${x.days <= 7 ? 'err' : ''}">${x.days < 0 ? 'срок вышел' : 'решить до'} ${day(x.decide_by)}</span> · желаний на паузе: ${num(x.paused)}</p>
          <label class="fieldlabel">Что решено<input class="field" name="note" minlength="4" maxlength="500" required></label><button type="submit" class="btn">Решено</button></form>`).join('') || '<p>Открытых записей нет.</p>'}
        ${done ? `<p class="c156-note">Решено: ${num(done)}</p>` : ''}</section>` : '';
      if (params.p_done) say('Решение записано');
    } catch (err) {
      if (params.p_done) return say(gimmiCore.humanError(err));
      if (alive(s, box)) box.innerHTML = `<div class="notice" role="alert">Список «Отозвали согласие» не загрузился: ${E(gimmiCore.humanError(err))}</div>`;
    }
  }
  /* CL2-DES-11: «Ограничить» и «Модератор» — в меню «⋯ Действия» строки пользователя, не на виду у каждой карточки;
     ограничение по-прежнему спрашивает причину и подтверждение. */
  /* 157.11 · CL2-DES-11: строка пользователя — таблица «Имя · Роль · Дата · Активность · ⋯» на широком экране,
     карточкой на телефоне (одна разметка, раскладка — стилями .c157-urow). */
  function userCard(u, manage) {
    const role = u.is_owner ? 'Владелец' : u.is_admin ? 'Модератор' : 'Пользователь';
    return `<article class="c156-user c157-urow" data-c156-user="${E(u.id)}"><div class="c157-cell c157-uname"><b>${E(u.display_name)}</b><small class="muted">${E(u.city || '')}${u.city ? ' · ' : ''}${E(u.phone || 'телефон не указан')}${u.phone_confirmed ? ' ✓' : ''} · ${E(u.email || 'почта не указана')}</small><small class="muted c157-uid" title="${E(u.id)}">${E(u.id)}</small></div>
      <div class="c157-cell"><span class="c156-chip ${u.is_owner || u.is_admin ? '' : 'off'}">${role}</span><span class="c156-chip ${u.is_suspended ? 'err' : ''}">${u.is_suspended ? 'Ограничен' : 'Активен'}</span></div>
      <div class="c157-cell small">с ${day(u.created_at)}</div>
      <div class="c157-cell small c165-act"><span>Желаний: ${num(u.requests_count)}</span><span>Предложений: ${num(u.offers_count)}</span><span>Сделок: ${num(u.deals_count)}</span></div>
      <div class="c156-row c157-cell"><button type="button" class="btn ghost" data-c156-act="card" data-id="${E(u.id)}">Карточка</button>${manage && !u.is_owner && typeof ownerToggleSuspension === 'function' ? `<details class="c156-more"><summary>${uiIcon('more')}Действия</summary><div class="c156-row"><button type="button" class="btn ghost c156-danger" data-c156-act="suspend" data-id="${E(u.id)}" data-on="${u.is_suspended ? 1 : 0}">${u.is_suspended ? 'Разблокировать' : 'Ограничить'}</button><button type="button" class="btn gray" data-c156-act="moder" data-id="${E(u.id)}" data-name="${E(u.display_name)}" data-on="${u.is_admin ? 1 : 0}">${u.is_admin ? 'Снять модератора' : 'Назначить модератором'}</button><button type="button" class="btn ghost" data-c156-act="mfa-reset" data-id="${E(u.id)}">Снять вход с кодом…</button></div></details>` : ''}</div><div data-c156-card></div></article>`;
  }
  async function search(root, more) {
    const box = root.querySelector('[data-c156-users]');
    if (!box) return;
    const st = userState.get(root) || { q: '', items: [], offset: 0 };
    if (!more) {
      st.q = String(root.querySelector('[data-c156-form] [name=q]')?.value || '').trim();
      st.items = [];
      st.offset = 0;
      box.innerHTML = '<div class="loader">Ищем…</div>';
    }
    const s = stamp();
    try {
      const d = await people('search', { q: st.q, limit: 20, offset: st.offset });
      if (!alive(s, box)) return;
      st.items = st.items.concat(d.items || []);
      st.offset += (d.items || []).length;
      st.manage = !!d.can_manage;
      st.more = !!d.has_more;
      userState.set(root, st);
      box.innerHTML = st.items.length
        ? `<p class="c156-note">Показано: ${st.items.length}</p><div class="c157-uhead" aria-hidden="true"><span>Имя</span><span>Роль</span><span>Дата</span><span>Активность</span><span></span></div>${st.items.map(u => userCard(u, st.manage)).join('')}${st.more ? '<button type="button" class="btn ghost block" data-c156-act="more">Показать ещё</button>' : ''}`
        : '<div class="empty">Никого не нашли</div>';
    } catch (err) {
      if (alive(s, box))
        box.innerHTML = `<div class="notice" role="alert">${E(err?.message || 'Поиск не удался')}</div>`;
    }
  }
  /* Аудит 116, п. 680: после «Ограничить», «Разблокировать» и смены прав перечитываем эту же строку: метка и меню — новые,
     поиск, место в списке и открытая карточка остаются. */
  async function again(root, id) {
    const row = root.querySelector(`[data-c156-user="${CSS.escape(id)}"]`),
      st = userState.get(root),
      s = stamp();
    if (!row || !st) return;
    try {
      const fresh = (await people('search', { q: id, limit: 1 })).items?.[0];
      if (!fresh || !alive(s, row)) return;
      st.items = st.items.map(u => (u.id === id ? fresh : u));
      const opened = row.querySelector('[data-c156-card]').childElementCount;
      row.insertAdjacentHTML('afterend', userCard(fresh, st.manage));
      const next = row.nextElementSibling;
      row.remove();
      if (opened) next.querySelector('[data-c156-act=card]').click();
    } catch (err) {
      gimmiCore.report('user-again', 'control-v156', err);
      void search(root, false);
    }
  }
  const STATUS = {
    open: 'активно',
    closed: 'закрыто',
    completed: 'завершено',
    selected: 'выбран продавец',
    cancelled: 'отменена'
  };
  function cardMarkup(d) {
    const c = d.counts || {},
      u = d.user || {};
    const li = (items, f) =>
      items && items.length ? `<ul>${items.map(f).join('')}</ul>` : '<p class="c156-note">Нет</p>';
    return `<div class="c156-card"><div class="c156-grid">${stat(num(c.requests), 'Желаний')}${stat(num(c.offers), 'Предложений')}${stat(num(c.deals_completed) + ' / ' + num(c.deals), 'Сделок завершено')}${stat(num(c.reports_against), 'Жалоб на него')}${stat(num(c.reports_by), 'Его жалоб')}</div>
      <p class="small">Зарегистрирован ${when(u.created_at)} · последний вход ${when(u.last_sign_in_at)} · ${u.seller_type === 'business' ? 'бизнес' : 'частное лицо'}</p>
      ${d.suspension ? `<p class="notice small">Ограничен с ${when(d.suspension.created_at)}: ${E(d.suspension.reason)}</p>` : ''}
      <details><summary>Желания · ${num(c.requests)}</summary>${li(d.requests, r => `<li>${E(r.title)} · ${STATUS[r.status] || E(r.status)}${r.is_hidden ? ' · скрыто' : ''} · ${day(r.created_at)}${typeof adminViewRequest === 'function' ? ` <button type="button" class="mini-link" data-c156-act="wish" data-id="${E(r.id)}">Открыть</button>` : ''}</li>`)}</details>
      <details><summary>Предложения · ${num(c.offers)}</summary>${li(d.offers, o => `<li>${E(o.request_title || 'желание')} · ${num(o.price)} ₽ · ${day(o.created_at)}</li>`)}</details>
      <details><summary>Сделки · ${num(c.deals)}</summary>${li(d.deals, x => `<li>${x.role === 'buyer' ? 'покупатель' : 'продавец'} · ${E(x.request_title || 'желание')} · ${STATUS[x.status] || E(x.status)} · ${day(x.selected_at)}</li>`)}</details>
      <details><summary>Жалобы · ${num(Number(c.reports_against) + Number(c.reports_by))}</summary>${li(d.reports, h => `<li>${h.direction === 'by' ? 'подал' : 'на него'} · ${E(h.reason)} · ${h.status === 'new' ? 'открыта' : h.status === 'resolved' ? 'рассмотрена' : 'отклонена'} · ${day(h.created_at)}</li>`)}</details>
      <details><summary>Блокировки</summary>${li(d.suspension_history, a => `<li>${/unsuspend/.test(a.action) ? 'снято' : 'ограничен'} · ${when(a.created_at)}${a.reason ? ' · ' + E(a.reason) : ''}${a.admin_name ? ' · ' + E(a.admin_name) : ''}</li>`)}</details>
      <p class="c156-note">Просмотры карточки: ${(d.views || []).map(v => E(v.admin_name || 'администратор') + ' ' + when(v.at)).join(', ') || '—'}</p></div>`;
  }
  async function act(root, a) {
    const kind = a.dataset.c156Act,
      id = a.dataset.id;
    if (kind === 'more') {
      a.disabled = true;
      return search(root, true);
    }
    if (kind === 'card') {
      const host = a.closest('[data-c156-user]')?.querySelector('[data-c156-card]');
      if (!host) return;
      if (host.childElementCount) {
        host.replaceChildren();
        return;
      }
      host.innerHTML = '<div class="loader">Загрузка карточки…</div>';
      try {
        const d = await people('card', { id });
        if (host.isConnected) host.innerHTML = cardMarkup(d);
      } catch (err) {
        if (host.isConnected)
          host.innerHTML = `<div class="notice" role="alert">${E(err?.message || 'Карточка недоступна')}</div>`;
      }
      return;
    }
    if (kind === 'views') {
      const box = root.querySelector('[data-c156-users]');
      if (!box) return;
      box.innerHTML = '<div class="loader">Загрузка журнала…</div>';
      try {
        const rows = await people('views');
        if (box.isConnected)
          fill(box, `<section class="c156-card"><h3>Журнал просмотров</h3>${(rows || []).length ? `<div class="c156-wrap"><table class="c156-views"><thead><tr><th>Когда</th><th>Кто смотрел</th><th>Что</th><th>Участники / карточка</th><th>Причина</th></tr></thead><tbody>${rows.map(v => `<tr><td>${when(v.at)}</td><td class="wrap">${E(v.admin_name || v.admin_id)}</td><td>${v.kind === 'legacy' ? 'Сделка · прежняя запись' : v.kind === 'deal' ? 'Сделка' : 'Карточка'}</td><td class="wrap">${E(v.target_name || v.target_id)}</td><td class="wrap">${E(v.reason || '—')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="c156-note">Пока пусто</p>'}</section>`);
      } catch (err) {
        if (box.isConnected)
          box.innerHTML = `<div class="notice" role="alert">${E(err?.message || 'Журнал недоступен')}</div>`;
      }
      return;
    }
    if (kind === 'wish' && typeof adminViewRequest === 'function') return adminViewRequest(id);
    if (kind === 'suspend' && typeof ownerToggleSuspension === 'function')
      return ownerToggleSuspension(id, a.dataset.on === '1', () => again(root, id));
    if (kind === 'moder' && typeof ownerToggleModerator === 'function')
      return ownerToggleModerator(id, a.dataset.on === '1', { name: a.dataset.name, done: () => again(root, id) });
    if (kind === 'photo-status') return load(root, 'photos', { status: a.dataset.status });
    if (kind === 'review') {
      a.disabled = true;
      try {
        await control('photo_review', { id: Number(id), status: a.dataset.status });
        say(a.dataset.status === 'ok' ? 'Отмечено: не копия' : 'Отмечено: копия подтверждена');
        a.closest('[data-c156-flag]')?.remove();
      } catch (err) {
        a.disabled = false;
        say(err?.message || 'Не удалось сохранить решение');
      }
      return;
    }
    /* Новый аудит, п. 593: человек потерял устройство с кодами и написал в поддержку. Защита снимается не сразу, а через
       72 часа; владелец аккаунта получает уведомление и может отменить. Что проверить до нажатия — памятка у владельца. */
    if (kind === 'mfa-reset') {
      a.disabled = true;
      try {
        const reset = (action, data) => gimmiCore.rpc('gimmi_mfa_reset', { p_action: action, p_data: { user: id, ...data } }, { retry: 0, module: 'control-v156' });
        const now = await reset('state');
        if (now?.pending) {
          const cancel = await gimmiCore.ask({ title: 'Просьба уже есть', text: `Вход с кодом снимется ${when(now.due_at)}. Отменить просьбу?`, input: false, ok: 'Отменить просьбу', cancel: 'Оставить' });
          if (cancel) { await reset('cancel'); say('Просьба отменена: вход с кодом остаётся'); }
        } else if (!now?.enabled) say('У этого аккаунта вход с кодом не включён');
        else {
          const recent = (now.recent || []).map(e => `${e.title} — ${when(e.at)}`).join('; ');
          const text = `Сначала проверь по памятке поддержки, что пишет владелец аккаунта. Он получит уведомление и сможет отменить. ${recent ? `За 30 дней в аккаунте: ${recent}. Если почту или пароль меняли на этой неделе — не снимай, спроси владельца площадки. ` : ''}Запиши, как проверил.`;
          const send = note => reset('request', { note });
          const done = await gimmiCore.ask({ title: 'Снять вход с кодом через 72 часа?', text, ok: 'Снять через 72 часа', min: 5, short: 'Запиши, как проверил человека', send });
          if (done) say(`Готово: вход с кодом снимется ${when(done.due_at)}`);
        }
      } catch (err) {
        say(gimmiCore.humanError(err));
      } finally {
        a.disabled = false;
      }
      return;
    }
    if (kind === 'mfa') {
      if (typeof window.openSecurityV144 === 'function') return window.openSecurityV144();
      return say('Раздел защиты недоступен');
    }
    if (kind === 'signout-all') {
      if (!confirm('Выйти из аккаунта на всех устройствах, включая это?')) return;
      a.disabled = true;
      try {
        await db.auth.signOut({ scope: 'global' });
        location.reload();
      } catch (err) {
        a.disabled = false;
        say(err?.message || 'Не удалось выйти');
      }
      return;
    }
    if (kind === 'retention') {
      const next = a.dataset.on !== '1';
      if (
        !confirm(
          next
            ? 'Включить автоматическое удаление по этому сроку? Записи старше срока будут удаляться каждый день. Сначала согласуй срок с юристом.'
            : 'Выключить удаление по этому сроку?'
        )
      )
        return;
      a.disabled = true;
      try {
        await rpc('gimmi_ops_admin', 'rule', { key: id, enabled: next });
        say('Сохранено');
        load(root, 'health', {});
      } catch (err) {
        a.disabled = false;
        say(err?.message || 'Не удалось сохранить');
      }
      return;
    }
    if (kind === 'copy') {
      const text = a.dataset.text || '';
      try {
        await navigator.clipboard.writeText(text);
        say('Скопировано — вставь в сообщение');
      } catch (err) {
        gimmiCore.ask({
          title: 'Скопируй текст',
          value: text,
          readonly: true,
          ok: 'Закрыть',
          cancel: null
        }); /* ignore: буфер обмена недоступен — показали текст для ручного копирования */
      }
      return;
    }
    if (kind === 'wish-more') {
      const more = a.parentElement.querySelector('.c164-wish-more'),
        w = wishOf(id);
      if (!more || !w) return;
      more.hidden = !more.hidden;
      a.setAttribute('aria-expanded', String(!more.hidden));
      if (!more.hidden) more.innerHTML = wishMore(w);
      return;
    }
    if (kind === 'call') {
      const w = wishOf(id);
      return w ? callOut(root, a, [w]) : undefined;
    }
    if (kind === 'call-all') return calls.items.length ? callOut(root, a, calls.items.slice(0, 10)) : undefined;
    if (kind === 'call-undo') {
      const u = a.undo164;
      if (!u) return;
      clearTimeout(u.timer);
      a.disabled = true;
      try {
        await control('concierge_undo', { ids: String(a.dataset.ids || '').split(',').filter(Boolean).map(Number) });
        for (const w of u.list) {
          w.invited = Math.max(0, Number(w.invited || 0) - 1);
          repaint(root, w);
        }
        say('Отметка отменена');
      } catch (err) {
        say(gimmiCore.humanError(err));
      } finally {
        a.disabled = false;
        u.back();
      }
      return;
    }
    if (kind === 'clog') {
      const box = a.closest('[data-c157-wish]'),
        w = wishOf(id);
      if (!box || !w) return;
      const n = Math.max(0, Math.min(100, Math.round(Number(box.querySelector('[name=sellers]')?.value || 0)))),
        channel = box.querySelector('[name=channel]')?.value || 'other';
      a.disabled = true;
      try {
        await control('concierge_log', { request_id: id, kind: a.dataset.kind, sellers: n, channel });
        // п. 408: строка обновляется на месте — список не загружается заново
        if (a.dataset.kind === 'invited') w.invited = Number(w.invited || 0) + n;
        w.last_at = new Date().toISOString();
        repaint(root, w);
        say('Записано в журнал');
      } catch (err) {
        a.disabled = false;
        say(err?.message || 'Не удалось записать');
      }
      return;
    }
    if (kind === 'remind') {
      a.disabled = true;
      try {
        await control('stalled_remind', { deal_id: id });
        a.textContent = 'Напомнили';
        say('Напоминание отправлено');
      } catch (err) {
        a.disabled = false;
        say(gimmiCore.humanError(err));
      }
      return;
    }
    if (kind === 'maintenance') return (await maintenance()).adminAct(a,say,()=>load(root,'flags',{}));
    if (kind === 'flag') {
      const next = a.dataset.on !== '1';
      /* ADM-004: вопрос называет функцию и последствия; у защиты причина обязательна и остаётся в журнале. */
      const say4 = FLAG_SAY[id] || [], guard = GUARD.includes(id);
      const note = await gimmiCore.ask({
        title: `${next ? 'Включить' : 'Выключить'} «${say4[0] || id}»?`, text: say4[next ? 1 : 2] || 'Изменится сразу у всех пользователей.', input: guard, ok: next ? 'Включить' : 'Выключить',
        danger: guard && !next, ...(guard && { min: 5, short: 'Напиши причину — хотя бы пять знаков: она останется в журнале' })
      });
      if (!note) return;
      a.disabled = true;
      try {
        await rpc('gimmi_flags_admin_v156', 'set', { key: id, enabled: next, ...(guard && { note }) });
        say('Сохранено');
        if (window.gimmiV156) {
          window.gimmiV156.flags = null;
        }
        load(root, 'flags', {});
      } catch (err) {
        a.disabled = false;
        say(err?.message || 'Не удалось сохранить');
      }
    }
  }
  async function submit(root, f) {
    if (f.dataset.c156Form === 'revoked') return revoked(root, { p_done: f.dataset.id, p_note: f.elements.note.value });
    if (f.dataset.c156Form === 'niche') {
      try {
        await owner('niche_set', { niche: f.elements.niche.value });
        say('Пилотная ниша сохранена');
        load(root, 'concierge', {});
      } catch (err) {
        say(err?.message || 'Не удалось сохранить');
      }
      return;
    }
    if (f.dataset.c156Form === 'money') {
      try {
        el164(
          root,
          moneyView(
            await rpc('gimmi_money', 'set', {
              month: f.elements.month.value,
              infra_rub: Number(f.elements.infra.value || 0),
              ai_call_rub: Number(String(f.elements.ai.value || 0).replace(',', '.'))
            })
          )
        );
        say('Затраты сохранены');
      } catch (err) {
        say(gimmiCore.humanError(err));
      }
      return;
    }
    if (f.dataset.c156Form === 'growth') {
      try {
        const { error } = await db.rpc('gimmi_growth_cost', {
          p_month: f.elements.month.value,
          p_source: f.elements.source.value,
          p_campaign: f.elements.campaign.value,
          p_rub: Number(f.elements.rub.value || 0)
        });
        if (error) throw error;
        say('Расход сохранён');
        load(root, 'growth', {});
      } catch (err) {
        say(gimmiCore.humanError(err));
      }
      return;
    }
    if (f.dataset.c156Form === 'search') {
      const q = String(f.elements.q.value || '').trim();
      if (q.length === 1) return say('Введи хотя бы 2 символа');
      return search(root, false);
    }
  }

  /* ---------- AUD-064: совпадения фото ---------- */
  function photos(d, status) {
    const c = d.counts || {},
      tabs = [
        ['new', 'Новые', c.new],
        ['ok', 'Не копия', c.ok],
        ['confirmed', 'Копия подтверждена', c.confirmed]
      ];
    const items = (d.items || [])
      .map(
        f => `<article class="c156-card" data-c156-flag="${Number(f.id)}"><div class="c156-photos">
        <figure><img alt="Фото предложения" data-c156-img="${E(f.path)}"><figcaption>${E(f.owner_name || 'Продавец')} · загружено ${f.match_older ? 'позже' : 'раньше'}</figcaption></figure>
        <figure><img alt="Похожее фото другого продавца" data-c156-img="${E(f.match_path)}"><figcaption>${E(f.match_owner_name || 'Продавец')}</figcaption></figure></div>
        <p class="small">Отличие: ${Number(f.distance)} из 64 · ${when(f.created_at)}</p>
        <div class="c156-row">${f.request_id && typeof adminViewRequest === 'function' ? `<button type="button" class="btn ghost" data-c156-act="wish" data-id="${E(f.request_id)}">Желание</button>` : ''}${status === 'new' ? `<button type="button" class="btn gray" data-c156-act="review" data-status="ok" data-id="${Number(f.id)}">Не копия</button><button type="button" class="btn warn" data-c156-act="review" data-status="confirmed" data-id="${Number(f.id)}">Копия</button>` : ''}</div></article>`
      )
      .join('');
    return `<div class="c156-row">${tabs.map(([k, t, n]) => `<button type="button" class="btn ${k === status ? '' : 'ghost'}" data-c156-act="photo-status" data-status="${k}">${t} · ${num(n)}</button>`).join('')}</div>
      <p class="c156-note">Отпечаток каждого фото предложения считается в браузере продавца при загрузке. Почти одинаковые фото разных продавцов (отличие до 6 из 64) попадают сюда. Это пометка для проверки, а не блокировка: продавец и покупатели её не видят.</p>${items || '<div class="empty">Нет пометок</div>'}`;
  }
  async function thumbs(el) {
    for (const img of el.querySelectorAll('img[data-c156-img]')) {
      try {
        const { data, error } = await db.storage.from('hochu-offer-images').createSignedUrl(img.dataset.c156Img, 600);
        if (error) throw error;
        if (img.isConnected) img.src = data.signedUrl;
      } catch {
        img.alt = 'Фото недоступно';
      }
    }
  }

  /* ---------- AUD-078: здоровье ---------- */
  function meter(p) {
    const v = Math.min(100, Number(p) || 0);
    return `<div class="c156-meter" role="img" aria-label="${v}%"><i class="${v >= 90 ? 'bad' : v >= 70 ? 'warn' : ''}" style="width:${Math.max(1, v)}%"></i></div>`;
  }
  const LABEL = {
    catalog: 'Открытие каталога',
    photo: 'Загрузка фото',
    message: 'Сохранение сообщения',
    app: 'Ошибки приложения',
    ios: 'iPhone и iPad',
    android: 'Android',
    desktop: 'Компьютеры',
    other: 'Другие'
  };
  /* CL2-ADM-07: место к лимитам бесплатного тарифа и вызовы функций с сервера. */
  function usage(u) {
    if (!u) return '';
    const usageBarV157 = (v, lim, t) => {
      const p = v == null ? null : Math.round((Number(v) * 100) / Number(lim));
      return `<div class="c157-use"><div class="c156-row"><b>${t}</b><span class="c156-chip ${p >= 70 ? 'err' : ''}">${p == null ? 'нет данных' : size(v) + ' из ' + size(lim) + ' · ' + p + '%'}</span></div><div class="c157-bar"><i style="width:${Math.min(100, p || 0)}%"></i></div></div>`;
    };
    /* Новый аудит, п. 526: строка на каждую серверную функцию, которую вызывает база, — последний успех или причина отказа. */
    const fnRow = f => {
      const bad = Number(f.fails) > 0;
      const t = bad ? `не отвечает: ${f.why || 'отказ'} · подряд ${num(f.fails)} · ${when(f.fail_at)}` : f.ok_at ? `работает · ${when(f.ok_at)}` : 'вызовов ещё не было';
      return `<div class="c156-row" data-c164-fn="${E(f.fn)}"><b>${E(f.title)}</b><span class="c156-chip ${bad ? 'err' : f.ok_at ? '' : 'off'}">${E(t)}</span></div>`;
    };
    /* Новый аудит, п. 537: очередь удаления аккаунтов — сколько заявок ждёт и сколько из них с ошибкой. */
    const q = u.deletion;
    const gone = q
      ? `<div class="c156-row" data-c164-deletion><b>Удаление аккаунтов: в очереди ${num(q.queue)}, с ошибкой ${num(q.failed)}</b>${Number(q.queue) ? `<span class="c156-chip ${Number(q.failed) ? 'err' : ''}">${E((Number(q.failed) ? 'причина ' + (q.last_error || 'не записана') + ' · ' : '') + 'самая старая с ' + when(q.oldest_at))}</span>` : ''}</div>`
      : '';
    const fns = (Array.isArray(u.functions) && u.functions.length) || gone ? `<section class="c156-card"><h3>Серверные функции</h3>${(u.functions || []).map(fnRow).join('')}${gone}</section>` : '';
    return `${fns}<section class="c156-card"><h3>Лимиты бесплатного тарифа</h3>${usageBarV157(u.db_bytes, u.db_limit, 'База данных')}${usageBarV157(u.storage_bytes, u.storage_limit, 'Хранилище фото')}
      <p class="small">Вызовы функций с сервера за последние ~6 часов: <b>${num(u.http_calls)}</b>${Number(u.http_errors) ? ` · с ошибкой: <b>${num(u.http_errors)}</b>` : ''} · ошибок фоновых задач за сутки: <b>${num(u.task_errors_24h)}</b></p>
      <p class="c156-note">При 70% и выше раз в сутки приходит уведомление. Вызовы функций из браузера и трафик видны только в панели Supabase: <a href="https://supabase.com/dashboard/project/vpgzqrwjttyasympoxjm/usage" target="_blank" rel="noopener">Supabase → Usage</a>.</p></section>`;
  }
  function health(d) {
    const cron = (d.cron || [])
      .map(
        j =>
          `<tr><td class="wrap">${E(j.name)}</td><td>${E(j.schedule || '')}</td><td>${j.active === false ? '<span class="c156-chip off">выкл.</span>' : j.last_status === 'failed' ? '<span class="c156-chip err">сбой</span>' : j.last_status ? '<span class="c156-chip">успех</span>' : '—'}</td><td>${when(j.last_ok)}</td><td>${when(j.last_fail)}</td><td>${j.runs_24h == null ? '—' : num(j.fails_24h) + ' / ' + num(j.runs_24h)}</td></tr>${j.last_error ? `<tr><td class="wrap" colspan="6"><span class="c156-note">Последняя ошибка: ${E(j.last_error)}</span></td></tr>` : ''}`
      )
      .join('');
    const errs = (d.client_errors || [])
      .map(
        x =>
          `<tr><td class="wrap">${E(x.code)}</td><td>${E(x.phase)}</td><td class="wrap">${E([x.module, x.fn].filter(Boolean).join(' · ') || '—')}</td><td>${E(x.version)}</td><td>${num(x.hits)}</td><td>${when(x.last_seen)}</td></tr>`
      )
      .join('');
    const perf = (d.perf || [])
      .map(
        p =>
          `<tr><td>${E(LABEL[p.task] || p.task)}</td><td>${E(LABEL[p.device] || p.device)}</td><td>${p.task === 'app' ? '—' : p.ms == null ? '—' : num(p.ms) + ' мс'}</td><td>${num(p.failed)} / ${num(p.n)}</td></tr>`
      )
      .join('');
    const disp = d.dispatcher
      ? `<p class="small">Диспетчер фоновых задач: последний проход ${when(d.dispatcher.last_tick_at)}${d.dispatcher.last_tick_ms != null ? ' · ' + num(d.dispatcher.last_tick_ms) + ' мс' : ''} · ошибок за сутки: ${num(d.dispatcher.errors_24h)}</p>`
      : '';
    /* Новый аудит, п. 530: уведомления на устройство за сутки — сколько отправлено и сколько потеряно. */
    const push = d.push
      ? `<section class="c156-card" data-push-health><h3>Уведомления на устройство за сутки</h3>
        <p class="small">Отправлено: <b>${num(d.push.sent)}</b> · потеряно: <b>${num(d.push.lost)}</b> · адрес устарел: ${num(d.push.gone)} · ждут повтора: ${num(d.push.wait)}</p>
        <p class="c156-note">«Потеряно» — служба доставки не приняла уведомление за три попытки; событие осталось в колокольчике. «Адрес устарел» — устройство отписалось, его запись удалена.</p></section>`
      : '';
    const gate = d.auth_gate;
    const gateFault = gate?.flag === true && !['gimmi_access.pre_request','gimmi_access.pre_request()'].includes(gate.pre_request);
    const gateHealth = gateFault ? '<section class="c156-card" role="alert" data-gate-health><h3>Критическая ошибка проверки сеансов</h3><p class="c156-chip err">Защита включена, но PostgREST не вызывает проверку. Публикацию и восстановление необходимо остановить.</p></section>' : '';
    return `${gateHealth}${push}<section class="c156-card"><h3>Использование лимитов</h3>
        <div><div class="c156-row small"><b>База данных</b> ${size(d.db_bytes)} из ${size(d.db_limit)} · ${Number(d.db_percent)}%</div>${meter(d.db_percent)}</div>
        <div><div class="c156-row small"><b>Хранилище файлов</b> ${size(d.storage_bytes)} из ${size(d.storage_limit)} · ${Number(d.storage_percent)}%</div>${meter(d.storage_percent)}</div>
        <p class="c156-note">Лимиты бесплатного тарифа, проверь свой тариф. Это ориентир: база 500 МБ, хранилище 1 ГБ.</p>
        ${(d.buckets || []).length ? `<details><summary>Файлы по разделам</summary><ul>${d.buckets.map(b => `<li>${E(b.bucket)} — ${size(b.bytes)} · ${num(b.files)} файлов</li>`).join('')}</ul></details>` : ''}</section>
      <section class="c156-card"><h3>10 крупнейших таблиц</h3><div class="c156-wrap"><table><thead><tr><th>Таблица</th><th>Размер</th><th>Строк (оценка)</th></tr></thead><tbody>${(d.tables || []).map(t => `<tr><td class="wrap">${E(t.name)}</td><td>${size(t.bytes)}</td><td>${num(t.rows)}</td></tr>`).join('')}</tbody></table></div></section>
      <section class="c156-card"><h3>Задания по расписанию (pg_cron)</h3>${disp}${d.cron_state !== 'ok' ? `<p class="c156-note">${d.cron_state === 'нет pg_cron' ? 'Расширение pg_cron недоступно.' : 'Журнал запусков недоступен — показан только список заданий.'}</p>` : ''}
        ${cron ? `<div class="c156-wrap"><table><thead><tr><th>Задание</th><th>Расписание</th><th>Последний запуск</th><th>Успех</th><th>Сбой</th><th>Сбоев за сутки</th></tr></thead><tbody>${cron}</tbody></table></div>` : '<p class="c156-note">Заданий нет</p>'}</section>
      <section class="c156-card"><h3>Ошибки в приложении за 7 дней</h3>${errs ? `<div class="c156-wrap"><table><thead><tr><th>Вид</th><th>Экран</th><th>Модуль</th><th>Версия</th><th>Раз</th><th>Последняя</th></tr></thead><tbody>${errs}</tbody></table></div>` : '<p class="c156-note">Ошибок не было</p>'}<p class="c156-note">Только категории ошибок, без текстов, адресов и пользователей.</p></section>
      <section class="c156-card"><h3>Скорость за 24 часа</h3>${perf ? `<div class="c156-wrap"><table><thead><tr><th>Действие</th><th>Устройства</th><th>Среднее</th><th>Ошибок</th></tr></thead><tbody>${perf}</tbody></table></div>` : '<p class="c156-note">Пока нет замеров</p>'}
        ${(d.checks || []).length ? `<p class="small">Проверки каждые 5 минут: ${d.checks.map(c => E(c.component) + ' — ' + (c.ok ? 'работает' : c.ok === false ? 'сбой' : 'нет данных')).join(' · ')}</p>` : ''}</section>`;
  }

  /* ---------- AUD-079: переключатели ---------- */
  /* CL2-FIX-13: связанные фоновые задачи и предупреждение, если флаг включён, а задача выключена. */
  function flagTasks(f) {
    const tasks = Array.isArray(f.tasks) ? f.tasks : [];
    if (!tasks.length) return '';
    const off = tasks.filter(x => !x.enabled);
    const warn =
      f.enabled && off.length
        ? `<p class="notice small" role="status">Работает частично: флаг включён, а фоновая задача выключена (${off.map(x => E(x.name)).join(', ')}). Включается во вкладке «Фоновые задачи».</p>`
        : '';
    return `${warn}<p class="c156-note">Фоновые задачи: ${tasks.map(x => `${E(x.name)} — ${x.enabled ? 'включена' : 'выключена'}, запусков ${num(x.runs || 0)}${x.last_status ? ', последний: ' + E(x.last_status) : ''}`).join('; ')}</p>`;
  }
  /* CL2-DB-01, CL2-DB-02: резервные копии и сроки хранения. */
  function ops(d) {
    if (!d) return '';
    const age = b => (b ? (Date.now() - new Date(b.made_at).getTime()) / 86400000 : null);
    const dbAge = age(d.last_db), filesAge = age(d.last_storage),
      mb = b => (b && b.bytes != null ? (b.bytes / 1048576).toFixed(1) + ' МБ' : '');
    /* ADM-006: один срок с оповещением (gimmi_alerts.backup_scan) — 36 часов для копий и для пробного восстановления. */
    const late = v => v == null || !Number.isFinite(v) || v > 1.5;
    const stale = late(dbAge), filesStale = late(filesAge);
    const agoDays = v => (v < 1 ? `${Math.max(0, Math.floor(v * 24))} ч` : `${Math.floor(v)} дн.`) + ' назад';
    const rc = d.last_restore_check, checkBad = late(age(rc)) || !rc.ok;
    const size = b => (b < 104858 ? Math.ceil(b / 1024) + ' КБ' : (b / 1048576).toFixed(1).replace('.', ',') + ' МБ');
    const rules = (d.rules || [])
      .map(
        r =>
          `<tr><td class="wrap">${E(r.label)}</td><td>${num(r.keep_days)} дн.</td><td${r.bytes == null ? '' : ' data-c156-bytes'}>${r.candidates == null ? '—' : num(r.candidates)}${r.candidates && r.bytes != null ? ' · ' + size(r.bytes) : ''}</td><td>${r.enabled ? 'удаляется' : r.needs_edition ? 'после новой Политики' : r.deletes ? 'выключено' : 'только подсчёт'}</td><td>${d.can_manage && r.deletes && (r.enabled || !r.needs_edition) ? `<button type="button" class="btn ${r.enabled ? 'gray' : 'ghost'}" data-c156-act="retention" data-id="${E(r.key)}" data-on="${r.enabled ? 1 : 0}">${r.enabled ? 'Выключить' : 'Включить'}</button>` : ''}</td></tr>`
      )
      .join('');
    return `<section class="c156-card" data-c157-ops><h3>Резервные копии</h3>
      <p${stale ? ' class="notice small" role="alert"' : ''}>${d.last_db ? `Последняя копия базы: <b>${when(d.last_db.made_at)}</b> (${E(mb(d.last_db))}, ${agoDays(dbAge)})` : 'Копий базы ещё нет'}${stale ? ' — копия старше 36 часов или её нет: проверь секреты SUPABASE_DB_URL и BACKUP_PASSPHRASE и запуск «Backup weekly v156».' : '.'} Копирование — каждый день.</p>
      <p${filesStale ? ' class="notice small" role="alert"' : ' class="c156-note"'}>Файлы: ${d.last_storage ? `${when(d.last_storage.made_at)}, ${E(mb(d.last_storage))}${d.last_storage.note ? ', ' + E(d.last_storage.note) : ''}` : 'копии нет'}${filesStale ? ' — копия старше 36 часов или её нет: проверь SUPABASE_S3_KEY_ID и SUPABASE_S3_SECRET.' : '.'}</p>
      <p${checkBad ? ' class="notice small" role="alert"' : ' class="c156-note"'}
        data-restore-check>Пробное восстановление: ${rc ? `${when(rc.made_at)} — ${rc.ok ? 'совпало с рабочей базой' : 'НЕ совпало'}${rc.note ? ' (' + E(rc.note) + ')' : ''}, ${agoDays(age(rc))}` : 'ещё не проводилось'}${checkBad && rc?.ok !== false ? ' — проверки не было дольше 36 часов: посмотри запуск «Backup weekly v156»' : ''}.</p></section>
      <section class="c156-card"><h3>Сроки хранения</h3><p class="c156-note">Каждый день считается, сколько записей старше срока. Удаление включает владелец после согласования сроков с юристом; пока правило выключено, ничего не удаляется.</p>
      ${rules ? `<div class="c156-wrap"><table><thead><tr><th>Данные</th><th>Срок</th><th>Старше срока</th><th>Состояние</th><th></th></tr></thead><tbody>${rules}</tbody></table></div>` : ''}</section>`;
  }
  /* CL2-SEC-01: двухфакторная защита команды: сводка, настройка своего фактора, выход на всех устройствах. */
  function mfaCard(m) {
    if (!m) return '';
    const staff = m.staff == null ? '—' : num(m.staff),
      prot = m.protected == null ? '—' : num(m.protected);
    const mine = m.current_aal === 'aal2' ? 'Ты вошёл с кодом из приложения.' : 'Ты вошёл без второго фактора.';
    return `<section class="c156-card"><h3>Защита входа команды</h3>
      <p>Двухфакторная защита у владельцев и модераторов: <b>${prot} из ${staff}</b>. ${E(mine)}</p>
      <p class="c156-note">${m.required ? 'CONTROL открывается только со вторым фактором, сессия — до 12 часов.' : 'Переключатель «Вход команды с кодом» ниже включает обязательный второй фактор для CONTROL. Включить его можно только после входа с кодом — так доступ не потеряется.'}</p>
      <div class="c156-row"><button type="button" class="btn ghost" data-c156-act="mfa">Настроить защиту</button><button type="button" class="btn gray" data-c156-act="signout-all">Выйти на всех устройствах</button></div></section>`;
  }
  /* ADM-004: ключ → [название, что станет при включении, что станет при выключении]. Нового ключа нет в списке — показываем описание из базы. */
  const FLAG_SAY = {
    auth_gate: ['Проверка сеанса и кода входа', 'Каждый запрос проверяется: сеанс не закрыт и второй код введён.', 'После «Выйти» и без второго кода старый сеанс снова сможет читать и менять данные. Выключай только при сбое входа.'],
    admin_mfa_required: ['Вход команды с кодом', 'Центр управления откроется только после входа с кодом из приложения.', 'Владелец и модераторы войдут в центр управления без кода: хватит почты и пароля.'],
    buyer_badges: ['Признаки надёжного покупателя', 'В карточке желания видны положительные признаки автора.', 'Признаки пропадут из карточек желаний.'],
    choice_reason: ['Почему выбрали продавца', 'Покупатель отмечает причину выбора, остальные продавцы видят общий итог без имён.', 'Вопрос о причине и итог для продавцов пропадут.'],
    decision_day: ['День решения', 'Покупатель назначает день, когда выберет продавца; продавцы видят срок.', 'Назначить день решения будет нельзя.'],
    match_feed: ['Раздел «Подходит тебе»', 'Продавец видит желания по своей специализации.', 'Раздел пропадёт из кабинета продавца.'],
    match_meaning: ['Подбор желаний по смыслу', 'Тексты желаний без контактов уходят модели Яндекса.', 'Останется подбор по словам.'],
    messenger_notify: ['Уведомления в Telegram', 'Человек может привязать Telegram и получать туда уведомления без имён и цен.', 'Сообщения в Telegram перестанут уходить.'],
    moderate_items: ['Скрытие отдельных предложений, отзывов и фото', 'Модератор может скрыть один материал, не трогая остальное.', 'Скрывать можно будет только желание целиком.'],
    no_offer_nudge: ['Подсказка автору без предложений', 'Через сутки без ответов автор получает уведомление и кнопку «Позвать продавцов».', 'Автор не узнает, что можно позвать продавцов.'],
    nps_after_deal: ['Вопрос «Порекомендуете ГИММИ другу?»', 'После завершённой сделки задаётся один вопрос с оценкой.', 'Оценки перестанут собираться.'],
    other_recipient: ['Получает другой человек', 'В желании можно указать, что товар заберёт другой человек.', 'Указать другого получателя будет нельзя.'],
    outside_reviews: ['Отзывы с другой площадки', 'В профиле продавца видна ссылка на отзывы, которые проверил модератор.', 'Ссылки на чужие отзывы пропадут из профилей.'],
    phone_steps: ['Телефон для важных шагов', 'Четвёртое предложение, встреча и совместная покупка — только с подтверждённым телефоном. Сначала подключи SMS: иначе подтвердить его нечем.', 'Эти шаги будут доступны без телефона.'],
    photo_dhash: ['Поиск чужих фото в предложениях', 'Похожие фото разных продавцов попадают в «Совпадения фото».', 'Новые совпадения перестанут находиться.'],
    photo_draft: ['Заполнить желание по фото', 'Снимок без места съёмки уходит модели Яндекса и заполняет форму.', 'Кнопка «Заполнить по фото» пропадёт.'],
    platform_paid_sale: ['Платные услуги ГИММИ', 'Открываются тарифы, заказы и продвижение за деньги.', 'Новые платные заказы остановятся.'],
    purchase_plan: ['Планы покупок', 'Человек собирает несколько желаний в личный план.', 'Раздел планов пропадёт; сами планы сохранятся.'],
    seller_pro_sale: ['Продажа PRO продавцам', 'Продавец сам покупает PRO на 30 дней.', 'Купить PRO будет нельзя; оплаченный срок сохранится.'],
    seller_response_time: ['Как быстро отвечает продавец', 'В карточке продавца видно «Обычно отвечает за … ч».', 'Строка о скорости ответа пропадёт.'],
    shop_handoff: ['Замена владельца магазина', 'Владелец магазина передаёт дела менеджеру на время отсутствия.', 'Назначить замену будет нельзя.'],
    standing_wishes: ['Желание «Беру постоянно»', 'После выбора продавца такое же желание публикуется снова. Сначала покажи правила юристу.', 'Новые желания не будут повторяться сами.'],
    utm_sources: ['Откуда пришли люди', 'Сохраняется метка ссылки или сайт, с которого пришли.', 'Источники новых посещений перестанут записываться.']
  };
  const GUARD = ['auth_gate', 'admin_mfa_required'];
  const flagName = f => FLAG_SAY[f.key]?.[0] || String(f.description || f.key).replace(/^[A-Z][A-Z0-9]*(-[A-Z0-9]+)+: /, '');
  const FLAG_GROUPS = [
    ['Защита и остановка сайта', f => GUARD.includes(f.key)],
    ['Ждут документов', f => f.needs_edition && !f.enabled],
    ['Обычные функции', () => true]
  ];
  function flags(d, stop = '') {
    const manage = !!d.can_manage;
    const row =
        f => `<article class="c156-user"><div class="c156-row"><b>${E(flagName(f))}</b><span class="c156-chip ${f.enabled ? '' : 'off'}">${f.enabled ? ((f.tasks || []).some(x => !x.enabled) ? 'Включено частично' : 'Включено') : 'Выключено'}</span></div>
      ${FLAG_SAY[f.key] ? `<p class="small">${E(FLAG_SAY[f.key][1])}</p>` : ''}
      <p class="small muted">${E(f.key)} · изменено ${when(f.updated_at)}${f.updated_by_name ? ' · ' + E(f.updated_by_name) : ''}</p>${flagTasks(f)}
      ${f.needs_edition && !f.enabled ? '<p class="c156-note">Включить можно после новой редакции документов: в ней должно быть сказано об этой функции.</p>' : manage ? `<div class="c156-row"><button type="button" class="btn ${f.enabled ? 'gray' : ''}" data-c156-act="flag" data-id="${E(f.key)}" data-on="${f.enabled ? 1 : 0}">${f.enabled ? 'Выключить' : 'Включить'}</button></div>` : ''}</article>`;
    const all = (d.flags || []).slice(), groups = FLAG_GROUPS.map(([title, fits], i) => {
      const own = all.filter(fits);
      for (const f of own) all.splice(all.indexOf(f), 1);
      const top = i ? '' : stop + mfaCard(d.mfa);
      return own.length || top ? `<section class="c156-card" data-flag-group="${i}"><h3>${title}</h3>${top}${own.map(row).join('')}</section>` : '';
    }).join('');
    const legacy = (d.legacy || [])
      .map(
        l =>
          `<li><b>${E(l.title)}</b> — ${l.items ? l.items.map(i => E(i.title) + ': ' + (i.enabled ? 'вкл.' : 'выкл.')).join(', ') : l.total != null ? `включено ${num(l.on)} из ${num(l.total)}` : l.enabled ? 'включено' : 'выключено'}<br><span class="c156-note">${E(l.where)}</span></li>`
      )
      .join('');
    const log = (d.log || [])
      .map(
        l =>
          `<tr><td>${when(l.at)}</td><td class="wrap">${E(FLAG_SAY[l.key]?.[0] || l.key)}</td><td>${l.enabled ? 'включил' : 'выключил'}</td><td class="wrap">${E(l.actor_name || '—')}</td><td class="wrap">${E(l.note || '')}</td></tr>`
      )
      .join('');
    return `${manage ? '' : '<p class="notice small">Менять переключатели может только владелец площадки.</p>'}${groups}
      <section class="c156-card"><h3>Журнал изменений</h3>${log ? `<div class="c156-wrap"><table><thead><tr><th>Когда</th><th>Ключ</th><th>Действие</th><th>Кто</th><th>Заметка</th></tr></thead><tbody>${log}</tbody></table></div>` : '<p class="c156-note">Изменений пока не было</p>'}</section>
      ${legacy ? `<section class="c156-card"><h3>Другие настройки (только просмотр)</h3><ul>${legacy}</ul><p class="c156-note">У этих функций свои настройки — меняются в своих разделах, чтобы не изменилось их поведение.</p></section>` : ''}`;
  }

  /* ---------- CL2-ADM-02: желания без предложений (консьерж) ---------- */
  const age = v => mins((Date.now() - new Date(v).getTime()) / 60000);
  const CHANNELS = [
    ['phone', 'Звонок'],
    ['messenger', 'Мессенджер'],
    ['email', 'Почта'],
    ['site', 'Через сайт'],
    ['other', 'Другое']
  ];
  /* CL2-ADM-02: готовые тексты для ручной работы с желанием без предложений. */
  const SITE = new URL('./', location.origin + location.pathname).href; // MIG-014
  const inviteText = w =>
    `Привет! На ГИММИ покупатель ищет: «${w.title}»${w.city ? ', ' + w.city : ''}${w.budget != null ? ', бюджет до ' + num(w.budget) + ' ₽' : ''}. Если есть что предложить — ответь прямо на желание: ${SITE}?wish=${w.id}`;
  const TIPS = [
    [
      'Уточни модель',
      'Продавцам проще ответить, когда понятна точная модель или артикул. Допиши в желание модель, цвет и объём памяти — и предложения придут быстрее.'
    ],
    ['Добавь фото', 'Добавь в желание фото или ссылку-пример того, что ищешь: так продавцы сразу поймут, о чём речь.'],
    [
      'Проверь бюджет',
      'Сейчас бюджет ниже средних цен в этой категории. Если готов немного поднять бюджет или рассмотреть б/у — напиши об этом в желании.'
    ],
    [
      'Шире город',
      'Если доставка подходит, отметь в желании «можно из другого города» — так его увидит больше продавцов.'
    ]
  ];
  const inNiche = (w, niche) =>
    !!niche &&
    (w.category === niche || (typeof categoryGroup === 'function' && categoryGroup(w.category)?.[1] === niche));
  function nicheForm(niche) {
    const opts =
      typeof categoryTree !== 'undefined'
        ? categoryTree
            .map(([, n]) => `<option value="${E(n)}"${n === niche ? ' selected' : ''}>${E(n)}</option>`)
            .join('')
        : '';
    return `<form class="c156-row" data-c156-form="niche"><label class="small">Пилотная ниша <select class="field" name="niche" style="width:auto"><option value="">не выбрана</option>${opts}</select></label><button class="btn ghost" type="submit">Сохранить</button></form>`;
  }
  /* Новый аудит, п. 408: желания без ответа — коротким списком. Строка: название, сколько ждёт, город, бюджет и «Позвать».
     «Позвать» открывает «Поделиться» телефона с готовым текстом и ссылкой (на компьютере — копирует текст) и после отправки
     само пишет отметку в журнал; пять секунд её можно отменить. Способ связи, число продавцов и подсказки покупателю —
     внутри строки. Отбор по городу и категории: одного продавца можно позвать сразу на несколько желаний.
     Уведомления на сайте здесь не рассылаются: подходящих продавцов сайт зовёт сам (волны gimmi_outbox.wish_calls,
     с учётом чёрного списка) — в строке видно, скольких он уже позвал. */
  const calls = { items: [], filter: {}, niche: '' };
  const budget = w => (w.budget != null ? 'до ' + num(w.budget) + ' ₽' : 'бюджет не указан');
  const wishOf = id => calls.items.find(w => w.id === id);
  const wishMeta = w =>
    `${inNiche(w, calls.niche) ? 'пилотная ниша · ' : ''}ждёт ${age(w.created_at)} · ${E(w.city || 'город не указан')} · ${budget(w)}${Number(w.invited) ? ' · позвали ' + num(w.invited) : ''}`;
  const wishRow = w =>
    `<article class="c164-wish${Number(w.invited) ? ' is-called' : ''}" data-c157-wish="${E(w.id)}">
      <button type="button" class="c164-wish-main" data-c156-act="wish-more" data-id="${E(w.id)}" aria-expanded="false"><b>${E(w.title)}</b><span>${wishMeta(w)}</span></button>
      <button type="button" class="btn" data-c156-act="call" data-id="${E(w.id)}">Позвать</button><div class="c164-wish-more" hidden></div></article>`;
  const wishMore = w =>
    `<p class="small">${E(w.category || 'Без категории')}<br>
      Просмотров: <b>${num(w.views)}</b> · подписано на категорию: <b>${num(w.subscribed)}</b>${w.called == null ? '' : ` · сайт позвал сам: <b>${num(w.called)}</b>`} · позвали вручную: <b>${num(w.invited)}</b>${w.last_at ? ' · последняя отметка ' + when(w.last_at) : ''}</p>
      <div class="c156-row"><label class="small">Как звал <select class="field" name="channel" style="width:auto">${CHANNELS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
      <label class="small">Продавцов <input class="field" name="sellers" type="number" min="0" max="100" value="1" inputmode="numeric" style="width:5em"></label>
      <button type="button" class="btn ghost" data-c156-act="clog" data-kind="invited" data-id="${E(w.id)}">Записать</button></div>
      <div class="c156-row"><button type="button" class="btn ghost" data-c156-act="wish" data-id="${E(w.id)}">Открыть желание</button>
      <button type="button" class="btn ghost" data-c156-act="copy" data-text="${E(inviteText(w))}">Скопировать приглашение</button>
      <button type="button" class="btn gray" data-c156-act="clog" data-kind="hinted" data-id="${E(w.id)}">Подсказал покупателю</button></div>
      <details class="c157-tips"><summary class="small">Подсказки покупателю</summary>${TIPS.map(([t, x]) => `<p class="small"><b>${E(t)}.</b> ${E(x)} <button type="button" class="btn ghost" data-c156-act="copy" data-text="${E(x)}">Скопировать</button></p>`).join('')}</details>`;
  const inviteMany = list =>
    [
      `Привет! На ГИММИ покупатели ищут${calls.filter.category ? ' в разделе «' + calls.filter.category + '»' : ''}${calls.filter.city ? ', ' + calls.filter.city : ''}:`,
      ...list.map(w => `• «${w.title}»${w.budget != null ? ' — до ' + num(w.budget) + ' ₽' : ''}: ${SITE}?wish=${w.id}`),
      'Если есть что предложить — ответь прямо на желание.'
    ].join('\n');
  const facet = (name, label, list, value) =>
    `<select class="field" data-c164-filter="${name}" aria-label="${label}"><option value="">${label}</option>${(list || [])
      .map(x => `<option value="${E(x.name)}"${x.name === value ? ' selected' : ''}>${E(x.name)} · ${num(x.n)}</option>`)
      .join('')}</select>`;
  function concierge(d, niche, filter = {}) {
    calls.items = (d?.items || []).slice().sort((a, b) => inNiche(b, niche) - inNiche(a, niche));
    calls.filter = filter;
    calls.niche = niche;
    const n = calls.items.length,
      total = d?.total ?? n,
      picked = !!(filter.city || filter.category),
      late = !!d?.older;
    const many =
      picked && n > 1
        ? `<button type="button" class="btn ghost block" data-c156-act="call-all">Позвать на ${n > 10 ? 'первые 10' : 'все ' + n} одним сообщением</button>`
        : '';
    return `<div class="c156-row c164-filter">${facet('city', 'Все города', d?.cities, filter.city)}
${facet('category', 'Все категории', d?.categories, filter.category)}${d?.counted ? `<select class="field" data-c164-filter="older" aria-label="Сколько ждут"><option value="">Любой срок</option><option value="1"${late ? ' selected' : ''}>Дольше суток</option></select>` : ''}</div>
      <p class="c156-note" data-c164-count>Без предложений${late ? ' дольше суток' : ''}: ${num(total)}${total > n ? ` · показаны ${num(n)} самых старых` : ''}</p>
      ${calls.items.map(wishRow).join('') || '<p class="c156-note">Здесь все открытые желания уже с предложениями</p>'}${many}
      <details class="c156-card"><summary>Как работать с разделом и пилотная ниша</summary><p class="c156-note">Открытые желания, на которые ещё никто не ответил, — от самых старых.
      «Позвать» открывает «Поделиться» с готовым текстом и ссылкой, на компьютере — копирует текст. После отправки отметка ставится сама, пять секунд её можно отменить.
      Нажми на название, чтобы записать другой способ связи, число продавцов или подсказать покупателю. Контакты продавцов в журнал не записываются.</p>${nicheForm(niche)}</details>`;
  }
  /* «Поделиться» телефона; на компьютере и там, где его нет, — копирование. Возвращает способ связи или null, если человек
     закрыл окно, ничего не отправив: тогда отметки не будет. */
  async function shareOut(text) {
    if (navigator.share && matchMedia('(pointer:coarse)').matches) {
      try {
        await navigator.share({ text });
        return 'messenger';
      } catch (err) {
        if (err?.name === 'AbortError') return null;
        gimmiCore.report('call-share', 'control-v156', err);
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      say('Приглашение скопировано — отправь его продавцу');
      return 'other';
    } catch (err) {
      /* ignore: буфер обмена недоступен — показываем текст, человек копирует сам */
      const ok = await gimmiCore.ask({ title: 'Скопируй приглашение', value: text, readonly: true, ok: 'Скопировал', cancel: 'Не отправлял' });
      return ok === null ? null : 'other';
    }
  }
  const repaint = (root, w) => {
    const row = root.querySelector(`[data-c157-wish="${CSS.escape(w.id)}"]`);
    if (!row) return;
    row.classList.toggle('is-called', Number(w.invited) > 0);
    row.querySelector('.c164-wish-main span').innerHTML = wishMeta(w);
    const more = row.querySelector('.c164-wish-more');
    if (!more.hidden) more.innerHTML = wishMore(w);
  };
  /* Отметка «позвал» без перезагрузки списка: место в нём не теряется. Пять секунд кнопка говорит «Отменить». */
  async function callOut(root, a, list) {
    const channel = await shareOut(list.length > 1 ? inviteMany(list) : inviteText(list[0]));
    if (!channel || !a.isConnected) return;
    const label = a.textContent;
    a.disabled = true;
    try {
      const d = await control('concierge_log', { request_ids: list.map(w => w.id), kind: 'invited', sellers: 1, channel });
      for (const w of list) {
        w.invited = Number(w.invited || 0) + 1;
        repaint(root, w);
      }
      const back = () => {
        a.textContent = label;
        a.dataset.c156Act = list.length > 1 ? 'call-all' : 'call';
        delete a.dataset.ids;
      };
      a.textContent = 'Отменить';
      a.dataset.c156Act = 'call-undo';
      a.dataset.ids = (d.ids || []).join(',');
      a.undo164 = { list, back, timer: setTimeout(back, 5000) };
      say(list.length > 1 ? `Отмечено: позвал на ${list.length} желаний` : 'Отмечено: позвал');
    } catch (err) {
      say(gimmiCore.humanError(err));
    } finally {
      a.disabled = false;
    }
  }

  /* ---------- CL2-ADM-05: продавцы, удержание, карта ниш ---------- */
  function sellers(d) {
    const silent = (d.silent || [])
      .map(
        s =>
          `<article class="c156-user" data-c156-user="${E(s.id)}"><div class="c156-row"><b>${E(s.name)}</b><span class="c156-note">последний ответ ${day(s.last_at)}</span><button type="button" class="btn ghost" data-c156-act="card" data-id="${E(s.id)}">Карточка</button></div><div data-c156-card></div></article>`
      )
      .join('');
    // Новый аудит, п. 412: скорость ответа — по первому предложению на желание, тем же расчётом, что «Воронка» и «Рынок».
    const f = d.first_offer || { median_minutes: d.median_minutes },
      per = term(f.weeks || 8);
    const since = d.first_offer_since
      ? ` С ${new Date(d.first_offer_since).toLocaleDateString('ru-RU')} скорость ответа считается по первому предложению на каждое желание — так же, как в «Воронке» и «Рынке». Раньше считались все предложения подряд, поэтому число было больше.`
      : '';
    return `<section class="c156-card"><h3>Продавцы</h3><div class="c156-grid">${firstStats(f, per)}${
      f.mature_2h == null ? '' : stat(pct(f.answered_2h, f.mature_2h), 'Желаний с ответом за 2 часа', per)
    }${stat(num(d.active_7d), 'Отвечали', 'за 7 дней')}${stat(num(d.active_30d), 'Отвечали', 'за 30 дней')}${stat(num(d.offers_7d), 'Предложений', 'за 7 дней')}${stat(
      d.win_share == null ? '—' : d.win_share + '%',
      'Предложений выбрано',
      'за 30 дней'
    )}${stat(num(d.subscribed), 'Подписаны на категории', 'сейчас')}</div>
      <p class="c156-note">Ответы на свои желания не считаются.${since}</p></section>
      <section class="c156-card"><h3>Перестали отвечать</h3><p class="c156-note">Отвечали раньше, но молчат больше 7 дней (до 60 дней).</p>${silent || '<p class="c156-note">Таких нет</p>'}</section>`;
  }
  // ADM-002: сделки, где этап не менялся дольше трёх дней: желание, этап, чей шаг, сколько стоит. Без имён, цен и переписки.
  const STAGE = { selected: 'продавец выбран', agreed: 'условия согласованы', ready: 'готово к передаче', shipped: 'отправлено', started: 'работа начата', work_done: 'работа сделана', received: 'получено' };
  const STEP = { buyer: 'шаг покупателя', seller: 'шаг продавца', both: 'оба ещё не согласовали условия' };
  function stalled(d) {
    if (!d) return '';
    const row = x => {
      const told = x.reminded_at && Date.now() - Date.parse(x.reminded_at) < 3 * 864e5;
      return `<article class="c164-wish" data-stalled="${E(x.deal_id)}"><button type="button" class="c164-wish-main" data-c156-act="wish" data-id="${E(x.request_id)}"><b>${E(x.title)}</b><span>стоит ${age(x.idle_at)} · ${E(STAGE[x.stage] || x.stage)} · ${STEP[x.step] || ''}</span></button>
        <button type="button" class="btn ghost" data-c156-act="remind" data-id="${E(x.deal_id)}"${told ? ' disabled' : ''}>${told ? 'Напомнили' : 'Напомнить'}</button></article>`;
    };
    return `<section class="c156-card"><h3>Сделки без движения${d.total ? ': ' + num(d.total) : ''}</h3>${d.items.map(row).join('')}
      <p class="c156-note">${d.total ? `Этап не менялся дольше трёх дней${d.total > d.items.length ? `, показаны ${num(d.items.length)} самых старых` : ''}.
«Напомнить» отправляет обычное уведомление тому, чей сейчас шаг, — не чаще раза в три дня.` : 'Все сделки двигаются: нет таких, где этап не менялся дольше трёх дней.'}</p></section>`;
  }
  // ГИММИ 158 (AUDIT-110): главная метрика — желания с предложением другого человека за 24 часа.
  function northStar(d) {
    const weeks = d?.weeks || [],
      last = weeks[weeks.length - 1] || {};
    const pct = v => (v == null ? '—' : v + '%');
    // Новый аудит, п. 412: время до первого предложения — общим расчётом и в том же виде, что в «Воронке» и «Продавцах».
    const f = d?.first_offer || {},
      per = term(f.weeks || weeks.length || 8);
    const rows = weeks
      .map(
        w =>
          `<tr><td>${day(w.week)}</td><td>${num(w.wishes)}</td><td><b>${num(w.answered_24h)}</b> (${pct(w.answered_pct)})</td><td>${mins(w.median_first_min)}</td><td>${w.waiting == null ? '—' : num(w.waiting)}</td>
          <td>${w.offers_per_wish == null ? '—' : String(w.offers_per_wish).replace('.', ',')}</td><td>${pct(w.chosen_pct)}</td><td>${num(w.active_sellers)}</td><td>${num(w.returning_buyers)} из ${num(w.buyers)}</td></tr>`
      )
      .join('');
    const heads = ['Неделя', 'Желаний', 'С предложением за 24 ч', 'Первое предложение', 'Ждут ответа', 'Предложений на желание', 'Выбран продавец', 'Активные продавцы', 'Вернувшиеся покупатели'];
    return `<section class="c156-card"><h3>Главный показатель: желания с предложением за 24 часа</h3>
      <div class="c156-grid">${stat(`${num(last.answered_24h)} из ${num(last.wishes)}`, 'Желаний с предложением за сутки', 'за эту неделю')}${stat(mins(last.median_first_min), 'Первое предложение', 'за эту неделю')}${f.wishes == null ? '' : firstStats(f, per)}</div>
      <p class="c156-note">Неделя — с понедельника по Екатеринбургу. Скрытые желания и предложения самому себе не считаются.</p>
      <div class="c156-wrap"><table ${weeksOf(weeks, 'week', 'неделя')}><thead><tr>${heads.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }
  /* 164.3.13 (аудит, п. 242): доход и затраты на одного активного пользователя по месяцам. */
  const cost164 = v => (v == null ? '—' : Number(v).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ₽');
  const el164 = (root, html) => {
    const b = body(root);
    if (b) fill(b, html);
  };
  function moneyView(d) {
    const list = d?.months || [],
      cur = list[0] || {};
    const rows = list
      .map(
        m =>
          `<tr><td>${E(m.month)}</td><td>${num(m.active)}</td><td>${num(m.paying)}</td><td>${cost164(m.revenue_rub)}</td><td>${num(m.ai_calls)}${m.entered === false ? '' : ' · ' + cost164(m.ai_rub)}</td>
            <td>${m.entered === false ? 'не введено' : cost164(m.infra_rub)}</td><td>${m.entered === false ? 'не введено' : cost164(m.cost_rub)}</td><td>${cost164(m.revenue_per_active)}</td><td>${cost164(m.cost_per_active)}</td></tr>`
      )
      .join('');
    return `<section class="c156-card"><h3>Доход и затраты на активного пользователя</h3><p class="c156-note">Активный — тот, кто за месяц создал желание, предложение или написал сообщение. Выручка — оплаченные заказы тарифов за вычетом возвратов, тестовые оплаты не считаются. Затраты на ИИ — число обращений из журнала × цена одного обращения, которую ты вводишь ниже; затраты на серверы и сервисы — вводятся вручную.</p><div class="c156-scroll"><table class="c156-table" ${weeksOf(list, 'month', 'месяц')}><thead><tr><th>Месяц</th><th>Активные</th><th>Платящие</th><th>Выручка</th><th>ИИ: обращений · ₽</th><th>Серверы и сервисы</th><th>Затраты всего</th><th>Выручка на активного</th><th>Затраты на активного</th></tr></thead><tbody>${rows || '<tr><td colspan="9">Данных пока нет</td></tr>'}</tbody></table></div></section>
    <form class="c156-card" data-c156-form="money"><h3>Затраты за месяц</h3><div class="c156-row"><label>Месяц<input class="field" type="month" name="month" required value="${E(cur.month || '')}" max="${E(cur.month || '')}"></label><label>Серверы и сервисы, ₽<input class="field" type="number" name="infra" min="0" step="1" inputmode="decimal" value="${E(cur.infra_rub ?? 0)}"></label><label>Цена одного обращения к ИИ, ₽<input class="field" name="ai" inputmode="decimal" maxlength="10" value="${E(cur.ai_call_rub ?? 0)}"></label></div><button class="btn" type="submit">Сохранить</button></form>`;
  }

  // Неделя «дозрела», когда у последнего зарегистрированного в ней закончился срок наблюдения; раньше показывался 0 %.
  const ripe = (c, week, value) =>
    Date.now() < Date.parse(c.week) + (7 + 7 * week + 7) * 864e5 ? 'рано' : value + '%';
  // Новый аудит, п. 553: итог считает ночная задача, экран показывает готовое — и говорит, когда посчитано.
  function countedAt(v) {
    const t = v ? new Date(v) : null;
    if (!t || Number.isNaN(+t)) return '';
    const today = t.toDateString() === new Date().toDateString();
    const hm = t.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    return (
      (today ? (t.getHours() < 7 ? 'Посчитано сегодня ночью' : 'Посчитано сегодня в ' + hm) : 'Посчитано ' + day(v)) +
      '. Обновляется раз в сутки, ночью.'
    );
  }
  function retention(d) {
    const when = countedAt(d?.computed_at);
    const rows = (d?.cohorts || [])
      .map(
        c =>
          `<tr><td>${day(c.week)}</td><td>${num(c.users)}</td><td>${num(c.sellers)}</td><td>${ripe(c, 1, c.w1)}</td><td>${ripe(c, 2, c.w2)}</td><td>${ripe(c, 4, c.w4)}</td><td>${c.s_w1 == null ? '—' : ripe(c, 1, c.s_w1) + ' / ' + ripe(c, 4, c.s_w4)}</td></tr>`
      )
      .join('');
    return `<section class="c156-card"><h3>Удержание по неделе регистрации</h3><p class="c156-note">Повторных предложений за 7 дней: ${d?.reoffers_7d == null ? '—' : num(d.reoffers_7d)}.</p><p class="c156-note">Доля людей, которые вернулись и что-то сделали (желание, предложение или сообщение) через 1, 2 и 4 недели после регистрации. «Рано» — срок ещё не прошёл.${when ? ' ' + E(when) : ''}</p>${rows ? `<div class="c156-wrap"><table><thead><tr><th>Неделя</th><th>Новых</th><th>Из них продавцов</th><th>Неделя 1</th><th>Неделя 2</th><th>Неделя 4</th><th>Продавцы: 1 / 4</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="c156-note">За 10 недель регистраций не было</p>'}</section>`;
  }

  // Поиск пользователей в панели владельца (вместо загрузки 500 человек в браузер).
  function mountUsers(host) {
    if (!host) return;
    host.innerHTML = `<div class="c156" data-c156="users"><div data-c156-body>${usersForm()}</div></div>`;
    const root = host.firstElementChild;
    root.addEventListener('click', e => {
      const a = e.target.closest('[data-c156-act]');
      if (a && !a.disabled) void act(root, a);
    });
    root.addEventListener('submit', e => {
      const f = e.target.closest('[data-c156-form]');
      if (f) {
        e.preventDefault();
        void submit(root, f);
      }
    });
    void search(root, false);
  }

  window.gimmiControlV156 = { open, mountUsers, flagName, sections: SECTIONS.map(x => x[0]) };
})();
