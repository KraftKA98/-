/* ГИММИ 164 (новый аудит, п. 420): ограниченный аккаунт узнаёт об этом сразу и может возразить.
   Файл по требованию: tasks-v164.js загружает его, только когда gimmi_account_state() ответила «ограничен».
   • На главной, в «Моих делах», чатах и профиле — спокойная полоса «Публиковать и писать пока нельзя. Подробнее».
   • «Хочу», «Предложить», «Написать» и отправка сообщения сразу открывают окно: причина, пункт правил, дата, когда пересмотр,
     что осталось доступно, и «Возразить» — готовое обращение в поддержку одним нажатием.
   • Кто пожаловался и кто из модераторов решил, сайт не получает и не показывает.
   • Ограничение сняли — полоса исчезает при следующем обновлении данных. */
(() => {
  'use strict';
  if (window.gimmiLimited) return;
  const PAGES = ['home', 'activity', 'inbox', 'profile'], KEY = 'gimmi_appeal_v164_';
  /* окна, которые ограниченному открывать незачем: сервер откажет при отправке */
  const FORMS = /^(editor:|offer-form:|crowd-create$)/, WRITE = /^(contactSellerV236|startDirectSellerV237)\(/;
  let state = null, owner = '';
  const on = () => !!state?.restricted && !!user && owner === user.id;
  const day = value => new Date(value).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.?$/, '');
  const appeal = () => { const a = gimmiCore.drafts.read(KEY + owner); return a && a.since === state?.since ? a : null; };
  const H = gimmiCore.html;

  gimmiCore.style('limited-v164', '.g-limited-bar{align-items:center;justify-content:space-between;margin:0 0 var(--g-space-3,12px)}' +
    '.g-limited dl{display:grid;gap:var(--g-space-2,8px);margin:var(--g-space-3,12px) 0}.g-limited dt{font-size:var(--fs-13);color:var(--g-muted)}' +
    '.g-limited dd{margin:0;overflow-wrap:anywhere}.g-limited textarea{min-height:120px}', 'screens');

  function bars() {
    for (const id of PAGES) {
      const page = $(id), bar = page?.querySelector(':scope > .g-limited-bar');
      if (!page) continue;
      if (!on()) { bar?.remove(); continue; }
      if (bar) continue;
      const node = document.createElement('aside');
      node.className = 'g-banner g-banner--warn g-limited-bar';
      node.setAttribute('role', 'status');
      node.innerHTML = '<span>Публиковать и писать пока нельзя.</span><button type="button" class="g-link" data-action="limited-open">Подробнее</button>';
      page.prepend(node);
    }
  }
  function ready() {
    const sent = appeal();
    if (sent) return H`<p class="g-banner" role="status">Возражение отправлено ${day(sent.at)} — обращение ${ticketNumberV30(sent.number)}. Ответ придёт в «Поддержку».</p>
      <button type="button" class="btn ghost block" data-action="limited-ticket" data-id="${sent.id}">Открыть обращение</button>`;
    const text = `Прошу пересмотреть ограничение аккаунта от ${day(state.since)}.${state.reason ? ` В решении указано: «${state.reason}».` : ''} Считаю его ошибочным, потому что `;
    return H`<form data-action-submit="limited-appeal"><label class="fieldset"><span class="fieldlabel">Возражение — можно дописать своими словами</span>
      <textarea class="field" name="body" minlength="10" maxlength="4000" required>${text}</textarea></label>
      <p class="small" role="alert" data-limited-error hidden></p>${gimmiCore.pdNote()}<button type="submit" class="btn block">Возразить</button></form>`;
  }
  function open() {
    if (!on()) return;
    const link = /^[\w.-]+\.html$/.test(state.rule_url || '') ? H`<a class="g-link" href="./${state.rule_url}" target="_blank" rel="noopener">${state.rule}</a>` : state.rule;
    modal({
      title: 'Аккаунт ограничен',
      body: String(H`<section class="g-limited" data-workspace-private>
        <p>Публиковать желания, отправлять предложения и писать сообщения пока нельзя. Смотреть каталог, свои желания, сделки и переписку можно.</p>
        <dl>${state.reason ? H`<div><dt>Причина</dt><dd>${state.reason}</dd></div>` : ''}${state.rule ? H`<div><dt>Пункт правил</dt><dd>${link}</dd></div>` : ''}
        <div><dt>Ограничен</dt><dd>${day(state.since)}</dd></div>
        <div><dt>Пересмотр</dt><dd>Модератор вернётся к решению не позже ${day(state.review_at)}. Возражение рассмотрим раньше.</dd></div></dl>${ready()}</section>`)
    });
  }
  async function send(form) {
    const button = form.querySelector('[type=submit]'), error = form.querySelector('[data-limited-error]'), actor = owner, since = state.since;
    if (button.disabled) return;
    button.disabled = true;
    error.hidden = true;
    try {
      const { data, error: failed } = await db.rpc('hochu_service_v30', { p_action: 'ticket_create',
        p_data: { id: crypto.randomUUID(), subject: 'Возражение на ограничение аккаунта', category: 'account', body: form.elements.body.value.trim() } });
      if (failed) throw failed;
      if (!on() || owner !== actor) return;
      gimmiCore.drafts.write(KEY + actor, { since, id: data.id, number: data.number, at: new Date().toISOString() });
      toast('Возражение отправлено');
      open();
    } catch (e) {
      gimmiCore.report('limited-appeal', 'limited-v164', e);
      if (form.isConnected) { error.textContent = gimmiCore.humanError(e) || 'Не удалось отправить. Проверь интернет и повтори.'; error.hidden = false; button.disabled = false; }
    }
  }
  gimmiCore.actions.on('limited-open', () => open());
  gimmiCore.actions.on('limited-appeal', (form, event) => { event?.preventDefault(); void send(form); });
  gimmiCore.actions.on('limited-ticket', button => openSupportTicketV30(button.dataset.id));

  /* Форма желания, предложения или совместной покупки: вместо неё — окно с причиной (форма не заполняется впустую). */
  gimmiCore.hooks.on('view:entered', ({ key }) => { if (on() && FORMS.test(key)) queueMicrotask(open); }, { module: 'limited-v164' });
  /* «Написать» продавцу и отправка сообщения: сервер откажет, поэтому сразу объясняем. */
  addEventListener('click', event => {
    if (!on() || !WRITE.test(event.target.closest?.('[data-on-click]')?.dataset.onClick || '')) return;
    event.preventDefault(); event.stopImmediatePropagation();
    open();
  }, true);
  addEventListener('submit', event => {
    if (!on() || !event.target.closest?.('.chat-composer')) return;
    event.preventDefault(); event.stopImmediatePropagation();
    open();
  }, true);
  gimmiCore.hooks.on('navigate:after', bars, { order: 950, module: 'limited-v164' });

  window.gimmiLimited = {
    get on() { return on(); },
    open,
    /* ответ gimmi_account_state() для аккаунта actor */
    set(next, actor) { state = next && next.restricted ? next : null; owner = actor || ''; bars(); if (typeof renderActivity === 'function' && mode === 'activity') renderActivity(); }
  };
})();
