/* ГИММИ 164 (новый аудит, п. 419): разбор жалоб по одной.
   Одна жалоба на экране: причина и сколько она ждёт, слова жалобщика, сам материал с фото (и каким он был в момент жалобы,
   если автор его исправил), автор и его прошлые меры. Внизу два решения — «Нарушения нет» и мера («Скрыть желание»,
   «Скрыть отзыв», «Ограничить автора»), третьей строкой — «Другие меры и история». Пункт правил и пояснение нужны только
   для меры: форма — общая, из окна «Материал и меры» (moderation-v164.js).
   После решения сразу открывается следующая жалоба, а решение пять секунд ждёт: «Отменить» возвращает жалобу, и на сервер
   ничего не уходит — значит, автор не получает уведомления раньше времени. Через пять секунд, при следующем решении или
   при закрытии окна решение записывают прежние функции: hochu_admin_action_v10('dismiss_report') и gimmi_moderate
   (одна жалоба — одно решение, п. 486). Права проверяет только сервер.
   Файл по требованию: загружает admin-tools-v138.js (adminModV158.review). gimmiReportReview.open({ report, done }). */
(() => {
  'use strict';
  if (window.gimmiReportReview) return;
  const { html } = gimmiCore;
  const WAIT = 5000,
    TITLE = 'Разбор жалоб';
  gimmiCore.style(
    'report-review-v164',
    `.rr-v164{display:grid;gap:12px;min-width:0}
.rr-v164 h3,.rr-v164 p,.rr-v164 blockquote{margin:0}
.rr-said-v164{padding:10px 12px;border-left:3px solid var(--g-sage);background:var(--g-soft);border-radius:var(--g-radius-sm);overflow-wrap:anywhere;white-space:pre-wrap}
.rr-box-v164{display:grid;gap:8px;padding:12px;border:1px solid var(--g-line);border-radius:var(--g-radius-md);min-width:0}
.rr-box-v164 h3{font-size:18px;overflow-wrap:anywhere}
.rr-undo-v164{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;border-radius:var(--g-radius-md);background:var(--g-warn-bg);color:var(--g-warn-ink);border:1px solid var(--g-warn-line);font-size:14px}
.rr-undo-v164 .btn{min-height:40px;padding:6px 14px;flex:none}
.rr-actions-v164{position:sticky;bottom:0;display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:10px 0 calc(10px + env(safe-area-inset-bottom));background:var(--milk-2);border-top:1px solid var(--g-line)}
.rr-actions-v164 .btn{min-height:52px}
.rr-actions-v164>.btn:only-of-type{grid-column:1/-1}
.rr-more-v164{grid-column:1/-1;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
.rr-more-v164 .mini-link{min-height:40px}`,
    'components'
  );
  let q = null;

  const rpc = async (name, args) => {
    const { data, error } = await db.rpc(name, args);
    if (error) throw error;
    return data;
  };
  const when = at => new Date(at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  const waiting = () => (q.pending ? 1 + q.pending.also.length : 0);
  /* Главная мера зависит от того, на что жалоба: желание и отзыв скрывают, профиль и автора переписки — ограничивают. */
  function measureOf(d) {
    const c = d.card,
      type = d.report.target_type;
    // Материал уже скрыт (по другой жалобе или автоматически): остаётся закрыть жалобу как верную.
    if (c?.hidden && (type === 'request' || type === 'review' || type === 'meet' || type === 'crowd'))
      return { resolve: true, label: 'Закрыть: уже скрыто', note: 'Это уже скрыто. Если нарушения всё-таки нет — сначала верни публикацию в «Другие меры и история».' };
    if (c && type === 'request') return { kind: 'request', id: c.id, step: 'request', label: 'Скрыть желание' };
    if (c && type === 'meet') return { kind: 'meet', id: c.id, step: 'meet', label: 'Скрыть встречу' };
    if (c && type === 'crowd') return { kind: 'crowd', id: c.id, step: 'crowd', label: 'Скрыть группу' };
    if (c && type === 'review' && d.items_on) return { kind: 'review', id: c.id, step: 'review', label: 'Скрыть отзыв' };
    if (d.author && !d.author.limited) return { kind: 'seller', id: d.author.id, step: 'user', label: type === 'seller' ? 'Ограничить аккаунт' : 'Ограничить автора' };
    // Аудит 118, п. 804: мера к автору уже действует (или аккаунта больше нет) — жалоба верная, её закрывают так же.
    return d.author
      ? { resolve: true, label: 'Закрыть: автор уже ограничен', note: 'Автор уже ограничен. Если и здесь он нарушил правила — закрой жалобу как верную: тому, кто пожаловался, придёт «приняты меры».' }
      : { resolve: true, label: 'Закрыть: автора уже нет', note: 'Автор удалил аккаунт, меры к нему нет. Если он нарушил правила — закрой жалобу как верную: тому, кто пожаловался, придёт «приняты меры».' };
  }
  const undoBar = () =>
    q.pending
      ? html`<div class="rr-undo-v164" data-rr-undo role="status"><span>${q.pending.label} — запишем через 5 секунд</span><button type="button" class="btn ghost" data-action="rr-undo">Отменить</button></div>`
      : '';
  function material(d) {
    const c = d.card,
      r = d.report,
      kind = r.target_type === 'request' ? 'Желание' : ADMIN_REPORT_KINDS_V158[r.target_type] || 'Материал';
    const chat = ['offer', 'message', 'direct', 'direct_message'].includes(r.target_type);
    const quote =
      r.evidence && r.target_type !== 'review'
        ? html`<blockquote class="admin-evidence-v158"><span class="small muted">${chat ? 'Текст из переписки (снят при жалобе)' : 'Текст в момент жалобы'}</span><br>${r.evidence}</blockquote>`
        : '';
    const was = d.was
      ? html`<details open><summary>В момент жалобы было иначе</summary><p><b>${d.was.title}</b></p>${d.was.text ? html`<p class="mod-text-v164">${d.was.text}</p>` : ''}
        ${(d.was.photos || []).length ? html`<p class="small muted">Фото тогда: ${d.was.photos.length}</p>` : ''}</details>`
      : '';
    const body = c
      ? html`<h3>${c.title}</h3>${c.text ? html`<p class="mod-text-v164">${c.text}</p>` : ''}
        ${(c.photos || []).length ? html`<div class="mod-photos-v164">${c.photos.map((x, i) => html`<figure class="${x.hidden ? 'is-hidden' : ''}"><img alt="Фото ${i + 1}" data-rr-photo="${x.path}"></figure>`)}</div>` : ''}`
      : chat || quote
        ? ''
        : html`<p class="notice small">Самого материала уже нет: автор удалил его после жалобы.</p>`;
    return html`<section class="rr-box-v164" data-rr-material><p class="muted small">${kind}${c?.hidden && c.kind !== 'seller' ? html` <span class="chip">скрыто</span>` : ''}${c?.deal ? html` <span class="chip">есть сделка</span>` : ''}</p>${body}${quote}${was}</section>`;
  }
  /* Аудит 116, п. 706: прежние жалобы того же человека на это же и решения по ним. */
  const before = list =>
    (list || []).length
      ? html`<details class="rr-box-v164" data-rr-prev><summary>Жаловался на это раньше · ${list.length}</summary>${list.map(
          x => html`<p class="small">${when(x.created_at)} — ${reasons[x.reason] || x.reason}. <b>${x.status === 'resolved' ? 'Принята' : 'Отклонена'}${x.reviewed_at ? ' ' + when(x.reviewed_at) : ''}</b>${x.details ? html`<br>${x.details}` : ''}</p>`
        )}</details>`
      : '';
  function author(d) {
    const a = d.author;
    if (!a) return html`<section class="rr-box-v164"><p class="small muted">Автор удалил аккаунт.</p></section>`;
    const list = a.measures || [];
    return html`<section class="rr-box-v164" data-rr-author><p class="muted small">Автор</p><p><b>${a.name}</b>${a.limited ? html` <span class="chip">аккаунт ограничен</span>` : ''}${a.staff ? html` <span class="chip">модератор</span>` : ''}</p>
      <p class="small muted">${a.since ? 'На сайте с ' + when(a.since) + ' · ' : ''}подтверждённых жалоб: ${a.confirmed}</p>
      ${list.length
        ? html`<details><summary>Прошлые меры · ${list.length}</summary>${list.map(m => html`<p class="small">${when(m.at)} — ${NAMES[m.action] || m.action}${m.rule ? html`<br>${m.rule}` : ''}${m.reason ? html`<br>${m.reason}` : ''}</p>`)}</details>`
        : html`<p class="small muted">Мер к автору раньше не было.</p>`}</section>`;
  }
  const NAMES = { hide_request: 'скрыто желание', hide_offer: 'скрыто предложение', hide_review: 'скрыт отзыв', hide_photo: 'скрыто фото', hide_meet: 'скрыта встреча', hide_crowd: 'скрыта группа', suspend_user: 'аккаунт ограничен' };
  function view(d) {
    const r = d.report,
      m = measureOf(d);
    const head = html`<p data-rr-why><b>${reasons[r.reason] || r.reason}</b> <span class="muted small">· ждёт ${adminModV158.wait(r.created_at)}${r.same ? ' · ещё жалоб на это же: ' + r.same : ''}</span></p>`;
    const decided =
      r.status !== 'new'
        ? html`<p class="notice small">По этой жалобе уже есть решение: ${r.status === 'resolved' ? 'принята' : 'отклонена'}.</p>`
        : r.own
          ? html`<p class="notice small" data-rr-own>${r.own}</p>`
          : m.resolve
            ? html`<p class="notice small">${m.note}</p>`
            : '';
    // Аудит 118, п. 844: жалобу на себя и свою решает другой модератор — здесь только причина и «Дальше».
    const mine = r.status === 'new' && !r.own;
    const buttons =
      mine
        ? html`<button type="button" class="btn gray" data-action="rr-clean">Нарушения нет</button>
          <button type="button" class="btn warn" data-action="rr-measure">${m.label}</button>`
        : html`<button type="button" class="btn" data-action="${r.status === 'new' ? 'rr-other' : 'rr-next'}">Дальше</button>`;
    return html`<div class="rr-v164" data-rr="${r.id}">${undoBar()}${head}${decided}
      <blockquote class="rr-said-v164" data-rr-said>${r.details || 'Жалобщик ничего не дописал.'}</blockquote>${before(r.prev)}${material(d)}${author(d)}
      <div class="rr-actions-v164">${buttons}${r.own ? '' : html`<div class="rr-more-v164"><button type="button" class="mini-link" data-action="rr-more">Другие меры и история</button>
      ${mine ? html`<button type="button" class="mini-link" data-action="rr-later">Отложить</button>` : ''}</div>`}</div></div>`;
  }
  async function photos(card) {
    const nodes = [...document.querySelectorAll('[data-rr-photo]')];
    if (!nodes.length || !card?.bucket) return;
    try {
      const { data, error } = await db.storage.from(card.bucket).createSignedUrls(nodes.map(n => n.dataset.rrPhoto), 600);
      if (error) throw error;
      const by = new Map((data || []).map(x => [x.path, x.signedUrl]));
      for (const n of nodes) if (by.get(n.dataset.rrPhoto)) n.src = by.get(n.dataset.rrPhoto);
    } catch (e) {
      gimmiCore.report('review-photos', 'report-review-v164', e);
    }
  }
  function show(d) {
    q.data = d;
    if (!d.report) {
      const later = q.later.length,
        other = q.other.length,
        rest = d.open - waiting() - later - other;
      modal({
        title: 'Жалобы разобраны',
        body: String(html`<div class="rr-v164">${undoBar()}<p>${later ? 'Отложено: ' + later + '. ' : ''}${other ? 'Решит другой модератор или владелец: ' + other + ' — ты в них участник. ' : ''}${rest > 0 ? 'Остальные жалобы сейчас разбирает другой модератор или они появились только что.' : other ? 'Остальные разобраны.' : 'Открытых жалоб больше нет.'}</p>
          ${later ? html`<button type="button" class="btn block" data-action="rr-again">Показать отложенные</button>` : ''}<button type="button" class="btn gray block" data-action="rr-close">Готово</button></div>`)
      });
      return;
    }
    const at = q.committed + waiting() + q.other.length + 1;
    modal({ title: `Жалоба ${at} из ${Math.max(at, q.committed + d.open)}`, body: String(view(d)) });
    void photos(d.card);
  }
  /* Следующая открытая жалоба (или названная). Мера, которая ждёт свои пять секунд, закроет и другие жалобы на то же
     самое — их не показываем. */
  async function next(report) {
    if (!q) return;
    const here = gimmiCore.same(TITLE);
    let d;
    try {
      for (;;) {
        d = await rpc('gimmi_report_review', { p_report: report || null, p_skip: [...q.skip, ...q.later] });
        const p = q?.pending,
          was = p?.data.report;
        if (report || !d.report || p?.kind !== 'measure' || d.report.target_id !== was.target_id || d.report.target_type !== was.target_type) break;
        p.also.push(d.report.id);
        q.skip.push(d.report.id);
      }
    } catch (e) {
      if (here(1)) toast(e.message || 'Не удалось открыть жалобу');
      return;
    }
    if (!q || !here()) return;
    show(d);
  }
  /* Записать отложенное решение. Отказ «жалобу уже решил другой модератор» — не ошибка разбора: идём дальше. */
  async function flush() {
    const p = q?.pending,
      s = q;
    if (!p) return;
    s.pending = null;
    clearTimeout(p.timer);
    document.querySelector('[data-rr-undo]')?.remove();
    try {
      if (p.kind === 'measure') await rpc('gimmi_moderate', p.args);
      else await rpc('hochu_admin_action_v10', { p_action: p.kind === 'clean' ? 'dismiss_report' : 'resolve_report', p_target: p.data.report.id, p_reason: '' });
      s.committed += 1 + p.also.length;
      s.dirty = true;
    } catch (e) {
      const taken = e.hint === 'report_decided';
      if (taken) s.committed += 1;
      else s.skip = s.skip.filter(x => x !== p.data.report.id && !p.also.includes(x));
      toast((taken ? '' : 'Решение не записано: ') + (e.message || e));
    }
  }
  /* Новое решение: прошлое, если оно ещё ждёт, записывается сразу — отменить можно только последнее. */
  async function decide(kind, args, label) {
    const d = q.data,
      s = q;
    if (s.busy) return;
    s.busy = true;
    try {
      await flush();
      if (q !== s) return;
      s.pending = { kind, args, label, data: d, also: [], timer: setTimeout(() => void flush(), WAIT) };
      s.skip.push(d.report.id);
      await next();
    } finally {
      s.busy = false;
    }
  }
  function undo() {
    const p = q?.pending;
    if (!p) return;
    clearTimeout(p.timer);
    q.pending = null;
    q.skip = q.skip.filter(x => x !== p.data.report.id && !p.also.includes(x));
    show(p.data);
    toast('Отменено: жалоба снова открыта, автору ничего не ушло');
  }
  /* Окно закрыли — отложенное решение записывается сразу, список жалоб за окном обновляется. */
  async function close() {
    const s = q;
    if (!s) return;
    await flush();
    q = null;
    if (s.dirty && s.done) await s.done();
  }
  async function open(o = {}) {
    await gimmiCore.lazy('moderation-v164.js', () => window.gimmiModeration);
    q = { skip: [], later: [], other: [], committed: 0, pending: null, data: null, dirty: false, busy: false, done: o.done };
    gimmiCore.hooks.once('modal:closed', () => void close(), { module: 'report-review-v164' });
    return next(o.report);
  }
  const current = () => (q?.data?.report?.status === 'new' && !q.data.report.own ? q.data : null);
  gimmiCore.actions.on('rr-clean', () => current() && decide('clean', null, 'Нарушения нет'));
  gimmiCore.actions.on('rr-measure', () => {
    const d = current(),
      m = d && measureOf(d);
    if (!m) return;
    if (m.resolve) return decide('resolve', null, 'Жалоба закрыта: меры приняты');
    return gimmiModeration.open({
      kind: m.kind, id: m.id, step: m.step, report: d.report.id, why: d.report.reason,
      defer: (args, label) => decide('measure', args, label),
      back: () => q && show(d)
    });
  });
  gimmiCore.actions.on('rr-more', () => {
    const d = q?.data,
      c = d?.card;
    if (!d?.report || (!c && !d.author)) return toast('Автор удалил аккаунт: мер к нему нет');
    return gimmiModeration.open({
      kind: c ? c.kind : 'seller', id: c ? c.id : d.author.id, report: d.report.status === 'new' ? d.report.id : '', why: d.report.reason,
      done: () => { if (q) q.dirty = true; },
      // вернулись из окна мер: жалобу могли уже решить там — тогда ведём дальше
      back: async () => {
        if (!q) return;
        let now = null;
        try {
          now = await rpc('gimmi_report_review', { p_report: d.report.id, p_skip: [] });
        } catch (e) {
          gimmiCore.report('review-back', 'report-review-v164', e);
        }
        if (!q) return;
        if (now && now.report.status !== 'new' && d.report.status === 'new') {
          q.committed += 1;
          q.skip.push(d.report.id);
          return next();
        }
        show(now || d);
      }
    });
  });
  gimmiCore.actions.on('rr-later', () => {
    const d = current();
    if (!d) return;
    q.later.push(d.report.id);
    return next();
  });
  gimmiCore.actions.on('rr-other', () => {
    const id = q?.data?.report?.id;
    if (!id) return;
    q.other.push(id);
    q.skip.push(id);
    return next();
  });
  gimmiCore.actions.on('rr-again', () => {
    q.later = [];
    return next();
  });
  gimmiCore.actions.on('rr-next', () => next());
  gimmiCore.actions.on('rr-undo', undo);
  gimmiCore.actions.on('rr-close', () => closeModal());
  // Вкладку свернули, человек уходит с экрана или выходит из аккаунта — не ждём пять секунд: решение не должно потеряться.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void flush();
  });
  gimmiCore.hooks.on('navigate:before', () => void flush(), { module: 'report-review-v164' });
  gimmiCore.hooks.on('auth:leave', () => flush(), { module: 'report-review-v164' });
  window.gimmiReportReview = { open };
})();
