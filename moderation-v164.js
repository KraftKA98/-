/* ГИММИ 164.3.88 (аудит, пп. 170 и 179): «Материал и меры» — одно окно модератора.
   Скрыть и вернуть можно желание, предложение, отзыв и отдельное фото, ограничить — аккаунт. У каждой меры — пункт правил
   и пояснение; сервер (gimmi_moderate) отправляет их автору уведомлением и пишет в журнал.
   Файл по требованию: загружает admin-tools-v138.js. Вызов — data-action="moderate" data-kind data-id [data-step data-report]
   или gimmiModeration.open({ kind, id, step, report, done }).
   Новый аудит, п. 419: разбор жалоб по одной (report-review-v164.js) берёт эту же форму меры. defer(данные, подпись) —
   мера не отправляется сразу, а отдаётся разбору: он выполнит её через пять секунд, если модератор не отменит;
   back() — куда вернуться кнопкой «Назад» и «Вернуться к жалобе». */
(() => {
  'use strict';
  const { html } = gimmiCore;
  gimmiCore.style(
    'moderation-v164',
    `.mod-photos-v164{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:10px;margin:10px 0}
.mod-photos-v164 figure{margin:0;display:grid;gap:6px}
.mod-photos-v164 img{width:100%;height:110px;object-fit:cover;border-radius:var(--g-r-s,12px);background:var(--g-milk)}
.mod-photos-v164 .is-hidden img{opacity:.45}
.mod-text-v164{white-space:pre-wrap;overflow-wrap:anywhere}`
  );
  const NAMES = {
    request: ['Желание', 'Скрыть желание', 'Вернуть желание'],
    offer: ['Предложение', 'Скрыть предложение', 'Вернуть предложение'],
    review: ['Отзыв', 'Скрыть отзыв', 'Вернуть отзыв'],
    seller: ['Профиль', '', ''],
    photo: ['Фото', 'Скрыть фото', 'Вернуть фото'],
    meet: ['Встреча', 'Скрыть встречу', 'Вернуть встречу'], // аудит 119, п. 837
    crowd: ['Совместная покупка', 'Скрыть группу', 'Вернуть группу'], // п. 838
    user: ['Аккаунт', 'Ограничить аккаунт', 'Снять ограничение']
  };
  const DONE = {
    hide_request: 'Желание скрыто', show_request: 'Желание возвращено', hide_offer: 'Предложение скрыто', show_offer: 'Предложение возвращено',
    hide_review: 'Отзыв скрыт', show_review: 'Отзыв возвращён', hide_photo: 'Фото скрыто', show_photo: 'Фото возвращено', hide_meet: 'Встреча скрыта', show_meet: 'Встреча возвращена',
    hide_crowd: 'Группа скрыта', show_crowd: 'Группа возвращена',
    suspend_user: 'Аккаунт ограничен', unsuspend_user: 'Ограничение снято'
  };
  // С какого пункта начать по причине жалобы; модератор может выбрать другой.
  const RULE = { prohibited: 'forbidden', fraud: 'safety', prepay: 'safety', offsite: 'safety', abuse: 'talk', spam: 'talk', underage: 'meets' };
  const AFTER_EDITION = 'Скрыть отдельное предложение, отзыв или фото можно после новой редакции соглашения. Владелец включает это в «Метрики и система» → «Переключатели»: moderate_items.';
  let state = null;

  const needsSwitch = step => ['offer', 'review', 'photo'].includes(step);
  const button = (step, hide, label, cls = '', path = '') =>
    html`<button type="button" class="btn ${cls || (hide ? 'warn' : 'gray')}" data-action="moderate-step" data-step="${step}" data-hide="${hide ? 1 : 0}" data-path="${path}" ${hide && needsSwitch(step) && !state.card.items_on ? html.raw('disabled') : ''}>${label}</button>`;

  function overview() {
    const c = state.card, own = c.kind === 'seller';
    const off = !c.items_on && (needsSwitch(c.kind) || c.photos.length > 0);
    return html`<p class="muted small">${NAMES[c.kind][0]} · автор: <b>${c.author_name}</b>${c.author_limited ? html` <span class="chip">аккаунт ограничен</span>` : ''}${!own && c.hidden ? html` <span class="chip">скрыто</span>` : ''}${c.deal ? html` <span class="chip">есть сделка</span>` : ''}</p>
 <h3>${c.title}</h3>${c.text ? html`<p class="mod-text-v164">${c.text}</p>` : ''}
 ${off ? html`<p class="notice small">${AFTER_EDITION}</p>` : ''}
 ${c.photos.length ? html`<div class="mod-photos-v164">${c.photos.map((x, i) => html`<figure class="${x.hidden ? 'is-hidden' : ''}"><img alt="Фото ${i + 1}" data-mod-photo="${x.path}">${button('photo', !x.hidden, x.hidden ? 'Вернуть' : 'Скрыть фото', '', x.path)}</figure>`)}</div>` : ''}
 <div class="row" style="flex-wrap:wrap">${own ? '' : button(c.kind, !c.hidden, NAMES[c.kind][c.hidden ? 2 : 1])}${c.author_id ? button('user', !c.author_limited, c.author_limited ? NAMES.user[2] : own ? NAMES.user[1] : 'Ограничить автора', own ? '' : 'ghost') : ''}
 ${c.organizer ? button('organizer', !c.organizer.limited, c.organizer.limited ? 'Снять ограничение с организатора' : 'Ограничить организатора', 'ghost') : ''}</div>
 ${c.organizer ? html`<p class="small muted">Организует: <b>${c.organizer.name}</b>${c.organizer.limited ? ' — аккаунт ограничен' : ''}</p>` : ''}
 ${state.back ? html`<button class="btn gray block" type="button" data-action="moderate-back">Вернуться к жалобе</button>` : ''}
 ${c.history.length ? html`<details><summary>Прежние меры · ${c.history.length}</summary>${c.history.map(a => html`<p class="small">${new Date(a.at).toLocaleString('ru-RU')} — ${DONE[a.action] || a.action}${a.rule ? html`<br>${a.rule}` : ''}${a.reason ? html`<br>${a.reason}` : ''}</p>`)}</details>` : ''}`;
  }
  function form() {
    const c = state.card, s = state.step, again = s.name === 'user' && !s.who && c.author_limited;
    const picked = c.kind === 'review' ? 'reviews' : RULE[state.why] || (s.name === 'photo' ? 'photos' : '');
    return html`<p class="muted small">${s.who ? c.organizer.name : s.name === 'user' ? c.author_name : c.title}</p>
 <form data-moderate-v164="${s.name}" data-action-submit="moderate-send"><label class="fieldlabel" for="modRuleV164">Нарушенный пункт</label>
 <select id="modRuleV164" class="field" name="rule" required><option value="">Выбери пункт</option>${c.rules.map(r => html`<option value="${r.code}" ${r.code === picked ? html.raw('selected') : ''}>${r.title}</option>`)}</select>
 <label class="fieldlabel" for="modReasonV164">Пояснение — его увидит автор (8–500 символов)</label>
 <textarea id="modReasonV164" class="field" name="reason" rows="3" minlength="8" maxlength="500" required placeholder="Что именно нарушено и что можно исправить"></textarea>
 <p class="small muted">Не указывай имён и данных того, кто пожаловался.${s.name === 'user' ? ' Срока у ограничения нет: через 90 дней оно появится во входящих для пересмотра.' : ''}${state.report ? ' Открытые жалобы на это будут закрыты.' : ''}</p>
 ${s.name === 'user' && !s.who && c.author_staff ? html`<p class="notice small">Это модератор. Права модератора тоже приостановятся: пока действует ограничение, он не сможет скрывать материалы, ограничивать людей и видеть заявки продавцов.</p>` : ''}
 <button class="btn warn block" type="submit">${again ? 'Оставить ограничение' : NAMES[s.name][1]}</button>
 <button class="btn gray block" type="button" data-action="moderate-back">Назад</button></form>`;
  }
  function render() {
    const s = state.step;
    modal({ title: s ? (s.name === 'user' && !s.who && state.card.author_limited ? 'Пересмотр ограничения' : NAMES[s.name][1]) : 'Материал и меры', body: String(s ? form() : overview()) });
    if (!s) photos();
  }
  async function photos() {
    const nodes = [...document.querySelectorAll('[data-mod-photo]')];
    if (!nodes.length) return;
    try {
      const { data, error } = await db.storage.from(state.card.bucket).createSignedUrls(nodes.map(n => n.dataset.modPhoto), 600);
      if (error) throw error;
      const by = new Map((data || []).map(x => [x.path, x.signedUrl]));
      for (const n of nodes) if (by.get(n.dataset.modPhoto)) n.src = by.get(n.dataset.modPhoto);
    } catch (e) {
      gimmiCore.report('moderate-photos', 'moderation-v164', e);
    }
  }
  async function send(step, hide, rule = null, reason = '') {
    const c = state.card, user = step.name === 'user';
    const name = DONE[(user ? (hide ? 'suspend_' : 'unsuspend_') : hide ? 'hide_' : 'show_') + step.name];
    const args = {
      p_kind: step.name, p_target: user ? step.who || c.author_id : c.id, p_hide: hide, p_rule: rule, p_reason: reason,
      // Решение по жалобе и мера — одним действием: скрыли — жалоба принята, вернули саму публикацию — отклонена (новый аудит, п. 486).
      p_path: step.path || null, p_report: hide || step.name === c.kind ? state.report || null : null
    };
    if (state.defer) return state.defer(args, name);
    const { error } = await db.rpc('gimmi_moderate', args);
    if (error) {
      if (error.hint === 'report_decided' && state.done) { closeModal(); await state.done(); }
      throw error;
    }
    toast(name + '. Автор получил уведомление');
    const { kind, id, done, direct, why, back } = state, report = hide || step.name === c.kind ? '' : state.report;
    if (direct) closeModal();
    if (done) await done();
    if (!direct) await open({ kind, id, done, report, why, back });
  }
  async function open(o) {
    const stamp = accountStampV29();
    try {
      const { data, error } = await db.rpc('gimmi_moderation_card', { p_kind: o.kind, p_target: o.id });
      if (error) throw error;
      if (!accountCurrentV29(stamp)) return;
      state = { ...o, card: data, step: null, direct: false };
      if (o.step) { state.direct = true; return pick(o.step, o.hide !== false, ''); }
      render();
    } catch (e) {
      toast(e.message || 'Не удалось открыть материал');
    }
  }
  async function pick(name, hide, path) {
    const step = { name, path };
    if (name === 'organizer') { name = step.name = 'user'; step.who = state.card.organizer.id; } // во встрече организатор — не всегда автор
    if (hide) { state.step = step; return render(); }
    if (!(await gimmiCore.ask({ title: NAMES[name][2] + '?', text: 'Автор получит уведомление, что решение отменено.' + (state.report && name === state.card.kind ? ' Жалоба будет отклонена.' : ''), input: false, ok: NAMES[name][2] }))) return;
    try { await send(step, false); } catch (e) { toast('Ошибка модерации: ' + (e.message || e)); }
  }
  gimmiCore.actions.on('moderate-step', el => pick(el.dataset.step, el.dataset.hide === '1', el.dataset.path));
  gimmiCore.actions.on('moderate-back', () => {
    if (state.back && (state.direct || !state.step)) return state.back();
    if (state.direct) return closeModal();
    state.step = null;
    render();
  });
  gimmiCore.actions.on('moderate-send', async (f, event) => {
    event.preventDefault();
    const b = f.querySelector('[type=submit]'), reason = f.elements.reason.value.trim();
    if (!f.elements.rule.value) return toast('Выбери нарушенный пункт');
    if (reason.length < 8) return toast('Поясни решение: 8–500 символов');
    b.disabled = true;
    try { await send(state.step, true, f.elements.rule.value, reason); } catch (e) {
      b.disabled = false;
      toast('Ошибка модерации: ' + (e.message || e));
    }
  });
  window.gimmiModeration = { open };
})();
